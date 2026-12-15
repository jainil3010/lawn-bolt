// Synthesised sound: an electric motor whine that follows speed, beeps and power-up effects.
export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    try { this.muted = localStorage.getItem('lb_muted') === '1'; } catch { /* private mode */ }
  }

  // must be called from a tap/click
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = this.ctx = new AC();
      this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 1; this.master.connect(ctx.destination);
      this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
      this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 900; this.filter.Q.value = 2;
      // motor whine plus a higher, quieter gear whine
      this.o1 = ctx.createOscillator(); this.o1.type = 'sawtooth';
      this.o2 = ctx.createOscillator(); this.o2.type = 'triangle';
      const g2 = ctx.createGain(); g2.gain.value = 0.5;
      this.o1.connect(this.filter); this.o2.connect(g2); g2.connect(this.filter);
      this.filter.connect(this.engGain); this.engGain.connect(this.master);
      this.o1.start(); this.o2.start();
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch { this.ctx = null; }
  }

  setCar() {}
  setMap() {}
  setMuted(m) {
    this.muted = m;
    try { localStorage.setItem('lb_muted', m ? '1' : '0'); } catch { /* private mode */ }
    if (this.master) this.master.gain.value = m ? 0 : 1;
  }

  // speed 0..1 of top speed; air = wheels spinning freely; on = audible (racing)
  engine(speed, throttle, on, air = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const s = Math.max(0, Math.min(1.5, speed)) + (air && throttle ? 0.25 : 0);
    const f = 110 + s * 520 + throttle * 25;
    this.o1.frequency.setTargetAtTime(f, t, 0.06);
    this.o2.frequency.setTargetAtTime(f * 3.02, t, 0.06);
    this.filter.frequency.setTargetAtTime(500 + s * 1700 + throttle * 500, t, 0.08);
    this.engGain.gain.setTargetAtTime(on ? 0.012 + s * 0.012 + throttle * 0.014 : 0, t, 0.1);
  }

  beep(freq, dur = 0.16, vol = 0.12) { this.tone('sine', freq, freq, dur, vol); }

  tone(type, f0, f1, dur, vol, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }

  hiss(f0, f1, dur, vol) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noise; s.loop = true; f.type = 'bandpass'; f.Q.value = 0.9;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + dur + 0.02);
  }

  // vol 0..1 so far-away cars are quieter
  sfx(name, vol = 1) {
    if (!this.ctx || vol < 0.04) return;
    const v = vol * 0.16;
    if (name === 'pickup') [660, 880, 1320].forEach((f, i) => this.tone('triangle', f, f, 0.13, v, i * 0.06));
    else if (name === 'turbo') { this.hiss(400, 3200, 0.9, v * 1.4); this.tone('sawtooth', 160, 700, 0.6, v * 0.4); }
    else if (name === 'grease') this.hiss(900, 220, 0.4, v * 1.6);
    else if (name === 'dart') { this.tone('square', 1500, 300, 0.3, v * 0.5); this.hiss(2500, 800, 0.25, v); }
    else if (name === 'jammer') for (let i = 0; i < 4; i++) this.tone('square', 900 - i * 120, 300, 0.09, v * 0.45, i * 0.09);
    else if (name === 'pulse') this.tone('sine', 520, 60, 0.7, v * 1.6);
    else if (name === 'bubble') this.tone('sine', 300, 900, 0.35, v);
    else if (name === 'block') this.tone('triangle', 1400, 500, 0.3, v);
    else if (name === 'hit') { this.hiss(1800, 150, 0.45, v * 2); this.tone('sawtooth', 320, 60, 0.4, v * 0.8); }
    else if (name === 'land') this.hiss(260, 90, 0.16, v * 2.2);
    else if (name === 'bump') this.hiss(700, 200, 0.12, v * 1.8);
    else if (name === 'warn') this.tone('square', 1100, 1100, 0.07, v * 0.4);
  }
}
