// Tiny synthesised sound: an engine note that follows speed, plus countdown beeps.
export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    try { this.muted = localStorage.getItem('sf_muted') === '1'; } catch { /* private mode */ }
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
      this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 500; this.filter.Q.value = 1.2;
      this.o1 = ctx.createOscillator(); this.o1.type = 'sawtooth';
      this.o2 = ctx.createOscillator(); this.o2.type = 'square';
      const g2 = ctx.createGain(); g2.gain.value = 0.45;
      this.o1.connect(this.filter); this.o2.connect(g2); g2.connect(this.filter);
      this.filter.connect(this.engGain); this.engGain.connect(this.master);
      this.o1.start(); this.o2.start();
    } catch { this.ctx = null; }
  }

  setMuted(m) {
    this.muted = m;
    try { localStorage.setItem('sf_muted', m ? '1' : '0'); } catch { /* private mode */ }
    if (this.master) this.master.gain.value = m ? 0 : 1;
  }

  // speed 0..1 of top speed; on = engine audible (racing)
  engine(speed, throttle, on) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const s = Math.max(0, Math.min(1.05, speed));
    const gear = Math.min(4, Math.floor(s * 5));
    const inGear = s * 5 - gear;
    const f = 62 + gear * 9 + inGear * 105;
    this.o1.frequency.setTargetAtTime(f, t, 0.05);
    this.o2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    this.filter.frequency.setTargetAtTime(380 + s * 1500 + throttle * 500, t, 0.08);
    this.engGain.gain.setTargetAtTime(on ? 0.035 + throttle * 0.03 : 0, t, 0.1);
  }

  beep(freq, dur = 0.16, vol = 0.12) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
}
