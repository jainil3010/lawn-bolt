// Plays and mixes the sounds from soundbank.js: your engine, tyres, surfaces, crashes, the other
// cars around you, the place itself and its echo.
// Mixer works on any audio context, so it can also be rendered to numbers and measured.
import { ENGINES, sound } from './soundbank.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), soft = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const HEAR = 95;                    // how far away another car can be heard
const SOUND_SPEED = 420;            // slower than real, so cars going past bend in pitch the way you expect
// what lives in each place: sound, how often it is picked, how loud
const LIFE = {
  birds: { every: [1.8, 5.5], list: [['blackbird', 4, 0.16], ['sparrow', 4, 0.1], ['tit', 3, 0.08], ['pigeon', 2, 0.1]] },
  evening: { every: [5, 13], list: [['owl', 3, 0.16], ['blackbird', 2, 0.1]] },
  indoors: { every: [9, 22], list: [['clank', 1, 0.07]] },
  city: { every: [2.5, 7], list: [['horn-car', 4, 0.035], ['horn-auto', 3, 0.03], ['horn-bus', 1, 0.03], ['crow', 4, 0.09], ['train', 1, 0.06]] },
  bazaar: { every: [2, 6], list: [['horn-auto', 6, 0.04], ['horn-car', 2, 0.03], ['chime', 2, 0.06], ['parrot', 3, 0.07], ['crow', 2, 0.07], ['laugh', 2, 0.04], ['cups', 2, 0.05]] },
  mall: { every: [4, 11], list: [['bell', 1, 0.12], ['cups', 4, 0.06], ['laugh', 3, 0.06], ['arre', 1, 0.04]] },
};
const ECHO = { birds: 0.16, evening: 0.16, indoors: 0.34, mall: 0.4, city: 0.18, bazaar: 0.24 };
// how real vehicles sound: the loop, how loud, and how fast it runs standing still and at speed
const STREET = { taxi: ['go-car', 0.3], car: ['go-car', 0.26], van: ['go-car', 0.32], auto: ['go-auto', 0.34], scooter: ['go-auto', 0.2], truck: ['go-bus', 0.5], bus: ['go-bus', 0.5], decker: ['go-bus', 0.5] };

// One car's engine: loops recorded at several speeds, faded into each other, pulling and coasting kept apart.
class Engine {
  constructor(mix, quiet) {
    this.mix = mix; this.quiet = quiet; this.kind = ''; this.rev = 0; this.load = 0; this.gear = 0; this.cut = 0; this.id = 0; this.core = null;
    const c = mix.ctx;
    this.tone = c.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 5000;
    this.out = c.createGain(); this.out.gain.value = 0; this.pan = c.createStereoPanner();
    this.tone.connect(this.out); this.out.connect(this.pan); this.pan.connect(mix.engines);
  }
  setKind(kind) {
    if (kind === this.kind) return;
    this.stop(); this.kind = kind; this.rev = 0; this.load = 0; this.gear = 0;
  }
  stop() {
    if (!this.core) return;
    const t = this.mix.ctx.currentTime; this.core.group.gain.setTargetAtTime(0, t, 0.03);
    for (const l of this.core.layers) l.src.stop(t + 0.25);
    this.core = null;
  }
  build() {
    const c = this.mix.ctx, E = ENGINES[this.kind], loads = this.quiet ? [1] : [1, 0], bufs = [];
    let all = true;
    for (let i = 0; i < E.refs.length; i++) for (const load of loads) { const b = this.mix.bank(`${this.kind}-${i}-${load}`); if (b) bufs.push([i, load, b]); else all = false; }
    if (!all) return false;
    const group = c.createGain(); group.gain.value = 0; group.gain.setTargetAtTime(1, c.currentTime, 0.05); group.connect(this.tone);
    this.core = { group, layers: bufs.map(([i, load, b]) => { const src = c.createBufferSource(), g = c.createGain(); src.buffer = b; src.loop = true; g.gain.value = 0; src.connect(g); g.connect(group); src.start(0, b.duration * 0.37 * (i + load)); return { i, load, src, g }; }) };
    return true;
  }
  // speed: share of top speed. throttle 0..1. free: the wheels are not holding the engine back (in the air, on the line)
  update(dt, { speed = 0, throttle = 0, free = false, spin = 0, level = 1, pan = 0, pitch = 1, dull = 0, on = true }) {
    if (!this.kind) return;
    const E = ENGINES[this.kind], t = this.mix.ctx.currentTime, gas = E.gears > 1, idle = gas ? 0.04 : 0;
    if (!this.core && !this.build()) return;
    let want;
    if (free) want = idle + throttle * (gas ? 0.82 : 0.9);
    else if (gas) {
      const top = g => ((g + 1) / E.gears) ** 0.8;
      if (speed > top(this.gear) * 0.97 && this.gear < E.gears - 1) { this.gear++; this.cut = 0.13; if (!this.quiet) this.mix.shot('shift', { vol: 0.22 }); }
      else if (this.gear > 0 && speed < top(this.gear - 1) * 0.72) this.gear--;
      want = Math.max(idle + throttle * 0.16, speed / top(this.gear));
    } else want = speed;
    want = Math.min(1.35, want + spin * 0.22);
    this.cut = Math.max(0, this.cut - dt);
    const pull = this.cut > 0 ? 0 : throttle;
    this.rev += (want - this.rev) * Math.min(1, E.inertia * dt * (free ? 0.45 : 1)); this.load += (pull - this.load) * Math.min(1, 16 * dt);
    const hz = E.from + (E.to - E.from) * this.rev, refs = E.refs;
    for (const l of this.core.layers) {
      const here = refs[l.i], below = refs[l.i - 1], above = refs[l.i + 1];
      // equal-power fade between the two nearest recordings
      let w = 1;
      if (hz < here && below) w = Math.sin(clamp(Math.log(hz / below) / Math.log(here / below), 0, 1) * Math.PI / 2);
      else if (hz > here && above) w = Math.cos(clamp(Math.log(hz / here) / Math.log(above / here), 0, 1) * Math.PI / 2);
      if (!this.quiet) w *= l.load ? Math.sqrt(this.load) : Math.sqrt(1 - this.load);
      l.g.gain.setTargetAtTime(w, t, 0.025); l.src.playbackRate.setTargetAtTime(clamp(hz / here * pitch, 0.2, 4), t, 0.02);
    }
    const loud = E.gain * (gas ? 0.42 + 0.3 * this.rev + 0.28 * this.load : soft(0, 0.12, this.rev) * (0.4 + 0.3 * this.rev + 0.3 * this.load));
    this.out.gain.setTargetAtTime(on ? loud * level : 0, t, 0.04);
    this.tone.frequency.setTargetAtTime(clamp((1500 + 5200 * this.rev + 3500 * this.load) * (1 - 0.75 * dull), 300, 14000), t, 0.05);
    this.pan.pan.setTargetAtTime(clamp(pan, -1, 1), t, 0.04);
  }
}

// A loop whose loudness and speed are changed all the time (tyres, wind, background)
class Loop {
  constructor(mix, bus) { this.mix = mix; this.name = ''; this.src = null; this.g = mix.ctx.createGain(); this.g.gain.value = 0; this.g.connect(bus); }
  play(name) {
    if (name !== this.name) { this.name = name; if (this.src) { this.src.stop(); this.src = null; } this.g.gain.value = 0; }
    if (this.src || !name) return;
    const b = this.mix.bank(name); if (!b) return;
    this.src = this.mix.ctx.createBufferSource(); this.src.buffer = b; this.src.loop = true; this.src.connect(this.g); this.src.start();
  }
  set(gain, rate = 1, ease = 0.05) { const t = this.mix.ctx.currentTime; this.g.gain.setTargetAtTime(gain, t, ease); if (this.src) this.src.playbackRate.setTargetAtTime(rate, t, ease); }
}

export class Mixer {
  // bank(name) gives an AudioBuffer, or null while it is still being made
  constructor(ctx, bank, voices = 3) {
    this.ctx = ctx; this.bank = bank; this.air = ''; this.ground = { road: '', loose: '', off: '' }; this.ear = { x: 0, z: 0, h: 0 }; this.nextLife = 1.5; this.rattle = 0; this.pickT = 0;
    const gain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
    // everything -> volume -> a gentle limiter, so a pile-up never distorts
    this.master = gain(1); const squash = ctx.createDynamicsCompressor(); squash.threshold.value = -16; squash.knee.value = 12; squash.ratio.value = 5; squash.attack.value = 0.004; squash.release.value = 0.18;
    this.trim = gain(0.8); this.master.connect(squash); squash.connect(this.trim); this.trim.connect(ctx.destination);
    this.vol = { engines: gain(1), effects: gain(1), ambience: gain(1) }; for (const g of Object.values(this.vol)) g.connect(this.master);
    this.engines = gain(1); this.effects = gain(1); this.ambience = gain(1); this.engines.connect(this.vol.engines); this.effects.connect(this.vol.effects); this.ambience.connect(this.vol.ambience);
    // the echo of the place. Taken after the volume sliders, so they work on the echo too
    this.echoIn = gain(1); this.echoOut = gain(0); this.echo = ctx.createConvolver(); this.echoIn.connect(this.echo); this.echo.connect(this.echoOut); this.echoOut.connect(this.master);
    for (const [k, v] of [['engines', 0.55], ['effects', 0.8], ['ambience', 0.5]]) { const s = gain(v); this.vol[k].connect(s); s.connect(this.echoIn); }
    this.mine = new Engine(this, false); this.others = Array.from({ length: voices }, () => new Engine(this, true));
    this.road = new Loop(this, this.effects); this.loose = new Loop(this, this.effects); this.off = new Loop(this, this.effects);
    this.street = Array.from({ length: 4 }, () => { const pan = ctx.createStereoPanner(), dull = ctx.createBiquadFilter(); dull.type = 'lowpass'; pan.connect(dull); dull.connect(this.effects); return { loop: new Loop(this, pan), pan, dull, car: null }; });
    this.squeal = new Loop(this, this.effects); this.wind = new Loop(this, this.effects); this.back = new Loop(this, this.ambience);
  }

  setPlace(map) { this.ground = map.ground; this.air = map.air; this.room = null; this.echoOut.gain.value = 0; this.nextLife = 1.2; }

  // the echo has to be at the sound card's own rate
  loadRoom() {
    const b = this.bank('room-' + this.air); if (!b) return;
    const r = b.sampleRate / this.ctx.sampleRate, n = Math.floor(b.length / r) - 1, out = this.ctx.createBuffer(2, n, this.ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const s = b.getChannelData(c), d = out.getChannelData(c); for (let i = 0; i < n; i++) { const p = i * r, k = Math.floor(p); d[i] = s[k] + (s[k + 1] - s[k]) * (p - k); } }
    this.echo.buffer = out; this.room = out; this.echoOut.gain.setTargetAtTime(ECHO[this.air], this.ctx.currentTime, 0.1);
  }

  // where something is, for the ears: how loud, how far to one side, how dull
  place(x, z) {
    const dx = x - this.ear.x, dz = z - this.ear.z, d = Math.hypot(dx, dz), s = Math.sin(this.ear.h), c = Math.cos(this.ear.h), ahead = (dx * s + dz * c) / (d || 1), side = (-dx * c + dz * s) / (d || 1);
    return { d, level: d > HEAR ? 0 : (1 / (1 + (d / 13) ** 1.5)) * (1 - d / HEAR), pan: side * 0.85 * soft(1, 9, d), dull: clamp(d / HEAR * 0.7 + (ahead < 0 ? 0.25 * -ahead : 0), 0, 1) };
  }

  // a one-off sound. at: {x, z} in the world, or nothing when it is your own
  shot(name, { vol = 0.5, rate = 1, at = null, pan = 0, bus = this.effects } = {}) {
    let cut = 0;
    if (at) { const p = this.place(at.x, at.z); vol *= Math.sqrt(p.level); pan = p.pan; cut = p.dull; }
    const b = this.bank('!' + name); if (!b || vol < 0.01) return;
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = vol; p.pan.value = clamp(pan, -1, 1);
    if (cut > 0.05) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 12000 * (1 - cut) ** 2 + 400; s.connect(f); f.connect(g); } else s.connect(g);
    g.connect(p); p.connect(bus); s.start();
  }

  // you: { on, kind, speed, v, throttle, free, spin, slide, surface, air }; cars: [{ id, kind, x, z, vx, vz, speed, throttle }]
  update(dt, you, cars) {
    const v = Math.abs(you.v || 0), roll = you.on && !you.air ? soft(1, 34, v) : 0, hard = you.surface === 'road', slide = you.on && !you.air ? soft(3.2, 11, Math.abs(you.slide || 0)) : 0, spin = you.on && !you.air ? you.spin || 0 : 0;
    this.mine.setKind(you.kind); this.mine.update(dt, { speed: you.speed, throttle: you.throttle, free: you.free, spin, on: you.on, level: 0.42 });

    const rate = 0.55 + 0.65 * v / 40, rub = Math.max(slide, spin * 0.8);
    this.road.play(this.ground.road); this.loose.play(this.ground.loose); this.off.play(this.ground.off);
    this.road.set(hard ? roll * 0.3 : 0, rate); this.loose.set(you.surface === 'loose' ? roll * 0.4 + rub * 0.3 : 0, rate + rub * 0.15); this.off.set(you.surface === 'off' ? roll * 0.55 + rub * 0.25 : 0, rate);
    this.squeal.play('squeal'); this.squeal.set(hard ? rub ** 1.4 * 0.2 : 0, 0.86 + 0.2 * rub + v * 0.003, 0.035);
    this.wind.play('wind'); this.wind.set(you.on ? soft(14, 48, v) * (you.air ? 0.26 : 0.17) : 0, 0.7 + v / 70, 0.15);
    // the shell and suspension chatter over rough ground
    this.rattle -= dt * v * (hard ? 0.012 : 0.075);
    if (this.rattle < 0) { this.rattle = 0.5 + Math.random(); if (roll > 0.1) this.shot(Math.random() < 0.6 ? 'clack' : 'thud', { vol: (0.03 + Math.random() * 0.06) * roll * (hard ? 0.7 : 1.3), rate: 0.85 + Math.random() * 0.5 }); }

    // only the nearest few cars get a voice
    this.pickT -= dt;
    if (this.pickT <= 0) {
      this.pickT = 0.2;
      const near = cars.map(c => ({ c, d: Math.hypot(c.x - this.ear.x, c.z - this.ear.z) })).filter(e => e.d < HEAR).sort((a, b) => a.d - b.d).slice(0, this.others.length).map(e => e.c), free = this.others.filter(o => !near.some(c => c.id === o.id));
      for (const c of near) if (!this.others.some(o => o.id === c.id)) { const o = free.pop(); o.id = c.id; o.stop(); o.kind = ''; }
      for (const o of free) o.id = 0;
    }
    for (const o of this.others) {
      const c = o.id && cars.find(q => q.id === o.id);
      if (!c) { o.update(dt, { on: false }); continue; }
      o.setKind(c.kind);
      const p = this.place(c.x, c.z), away = ((c.x - this.ear.x) * (c.vx - (you.vx || 0)) + (c.z - this.ear.z) * (c.vz - (you.vz || 0))) / (p.d || 1);
      o.update(dt, { speed: c.speed, throttle: c.throttle, level: p.level * 0.5, pan: p.pan, dull: p.dull, pitch: SOUND_SPEED / (SOUND_SPEED + clamp(away, -90, 90)) });
    }

    // the nearest vehicles of the real traffic
    if (this.traffic || this.hadStreet) {
      this.hadStreet = !!this.traffic; this.nearT = (this.nearT || 0) - dt;
      if (this.nearT <= 0) {
        this.nearT = 0.25; const near = this.traffic ? this.traffic.cars.map(c => ({ c, d: Math.hypot(c.x - this.ear.x, c.z - this.ear.z) })).filter(e => e.d < HEAR + 15).sort((a, b) => a.d - b.d).slice(0, 4).map(e => e.c) : [];
        for (const v of this.street) if (!near.includes(v.car)) v.car = null;
        for (const c of near) if (!this.street.some(v => v.car === c)) { const v = this.street.find(q => !q.car); v.car = c; v.loop.play(STREET[c.kind][0]); }
      }
      for (const v of this.street) { const c = v.car; if (!c) { v.loop.set(0, 1, 0.12); continue; } const p = this.place(c.x, c.z), [n, loud] = STREET[c.kind]; v.loop.play(n); v.loop.set(loud * p.level, 0.72 + c.v * 0.018 + c.seed * 0.12, 0.08); v.pan.pan.setTargetAtTime(clamp(p.pan, -1, 1), this.ctx.currentTime, 0.05); v.dull.frequency.setTargetAtTime(7000 * (1 - p.dull) ** 2 + 300, this.ctx.currentTime, 0.05); }
    }

    // the place
    if (this.air) {
      this.back.play('air-' + this.air); this.back.set(0.24, 1, 0.6); if (!this.room) this.loadRoom();
      this.nextLife -= dt;
      if (this.nextLife <= 0) {
        const L = LIFE[this.air], sum = L.list.reduce((a, e) => a + e[1], 0); this.nextLife = L.every[0] + Math.random() * (L.every[1] - L.every[0]);
        let k = Math.random() * sum; const e = L.list.find(q => (k -= q[1]) <= 0) || L.list[0]; this.shot(e[0], { vol: e[2] * (0.25 + Math.random() * 0.35), rate: 0.94 + Math.random() * 0.12, pan: Math.random() * 1.8 - 0.9, bus: this.ambience });
      }
    }
  }
}

const load = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } }, save = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
// how loud each one-off sound is when it is your own
const LOUD = { pickup: 0.28, turbo: 0.55, grease: 0.4, dart: 0.45, jammer: 0.32, pulse: 0.65, bubble: 0.3, block: 0.4, hit: 0.75, warn: 0.1, ready: 0.34, go: 0.42, lap: 0.26, finish: 0.5, tumble: 0.6, splash: 0.6, boost: 0.4,
  triple: 0.45, spring: 0.45, rocket: 0.6, marbles: 0.35, fake: 0.35, ball: 0.45, bounce: 0.3, balloon: 0.35, splat: 0.5, bomb: 0.35, tick: 0.2, boom: 0.85, drone: 0.4, zap: 0.5, cut: 0.5, swap: 0.4, ghost: 0.35, hey: 0.4, arre: 0.4, oops: 0.36, gate: 0.2, bonk: 0.6, 'horn-car': 0.34, 'horn-auto': 0.3, 'horn-bus': 0.4 };

export class GameAudio {
  constructor(phone = false) {
    this.phone = phone; this.ctx = null; this.mix = null; this.buffers = new Map(); this.asked = new Set(); this.worker = null; this.map = null; this.kind = 'brushed'; this.demo = 0;
    this.muted = load('lb_muted', '0') === '1';
    this.volume = {}; for (const k of ['engines', 'effects', 'ambience']) this.volume[k] = clamp(parseInt(load('lb_vol_' + k, '70'), 10) || 0, 0, 100);
    document.addEventListener('visibilitychange', () => this.wake());
  }

  // browsers only allow sound after a tap, click or key press
  start() {
    if (this.ctx) { this.wake(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      this.ctx = new AC({ latencyHint: 'interactive' });
      try { this.worker = new Worker(new URL('./soundworker.js', import.meta.url), { type: 'module' }); this.worker.onmessage = e => this.keep(e.data.name, e.data); this.worker.onerror = () => this.workHere(); } catch { this.worker = null; }
      this.mix = new Mixer(this.ctx, n => this.bank(n), this.phone ? 2 : 3); this.applyVolume(); if (this.map) this.mix.setPlace(this.map); this.mix.traffic = this.traffic;
      this.mix.master.gain.value = this.muted ? 0 : 1; this.wake();
      for (const n of Object.keys(LOUD).concat('knock', 'clack', 'thud', 'debris', 'shift')) this.bank('!' + n);
    } catch { this.ctx = this.mix = null; }
  }
  wake() { if (!this.ctx) return; if (this.muted || document.hidden) this.ctx.suspend(); else if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); }

  bank(name) {
    const b = this.buffers.get(name); if (b) return b;
    if (!this.asked.has(name)) { this.asked.add(name); if (this.worker) this.worker.postMessage(name); else setTimeout(() => this.keep(name, sound(name)), 0); }
    return null;
  }
  keep(name, { rate, data }) { const b = this.ctx.createBuffer(data.length, data[0].length, rate); data.forEach((d, c) => b.getChannelData(c).set(d)); this.buffers.set(name, b); }
  workHere() { this.worker = null; for (const n of this.asked) if (!this.buffers.has(n)) setTimeout(() => this.keep(n, sound(n)), 0); }     // no workers here: make the sounds in between frames

  setCar(car, show = false) { this.kind = car.sound; if (show) this.demo = 1.5; }        // show: let the new engine rev once
  setMap(map) { this.map = map; if (this.mix) this.mix.setPlace(map); }
  setTraffic(t) { this.traffic = t; if (this.mix) this.mix.traffic = t; }
  setMuted(m) { this.muted = m; save('lb_muted', m ? '1' : '0'); if (this.mix) this.mix.master.gain.value = m ? 0 : 1; this.wake(); }
  setVolume(kind, v) { this.volume[kind] = v; save('lb_vol_' + kind, String(v)); this.applyVolume(); }
  applyVolume() { if (this.mix) for (const k in this.volume) this.mix.vol[k].gain.setTargetAtTime((this.volume[k] / 70) ** 1.6, this.ctx.currentTime, 0.03); }

  sfx(name, at = null, rate = 1) { if (this.mix && !this.muted) this.mix.shot(name, { vol: LOUD[name] ?? 0.4, rate, at }); }
  // something hit something. hard: speed of the knock
  knock(hard) {
    if (!this.mix || this.muted) return;
    const k = clamp(hard / 26, 0.06, 1), rate = 1.12 - k * 0.25 + Math.random() * 0.1;
    this.mix.shot(hard < 6 ? 'clack' : 'knock', { vol: 0.12 + 0.6 * k, rate }); if (hard > 13) this.mix.shot('debris', { vol: 0.35 * k });
  }
  land(hard) { if (this.mix && !this.muted) this.mix.shot('thud', { vol: clamp(0.15 + hard / 30, 0, 0.75), rate: 0.95 + Math.random() * 0.1 }); }
  tick() { if (this.mix && !this.muted) this.mix.shot('clack', { vol: 0.09, rate: 1.5 }); }

  // once per frame. ear: { x, z, h }
  frame(dt, you, cars, ear) {
    if (!this.mix || this.muted) return;
    this.mix.ear = ear; you.kind = this.kind;
    if (this.demo > 0 && !you.on) { this.demo -= dt; you = { ...you, on: true, free: true, throttle: this.demo > 1.35 ? 0 : this.demo > 0.85 ? 0.9 : 0, v: 0, speed: 0, surface: 'road', air: true }; }
    this.mix.update(dt, you, cars);
  }
}
