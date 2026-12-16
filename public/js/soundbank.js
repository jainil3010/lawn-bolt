// Every sound in the game, worked out from scratch as plain numbers (no recordings, no browser needed).
// sound(name) returns { rate, data: [left, right?] }. Loops join up without a click, because
// everything in them is written round a circle. tools/soundtest.js checks levels and seams.

export const RATE = 32000;
const TAU = Math.PI * 2;
let seed = 1;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const span = (a, b) => a + rnd() * (b - a);
const secs = s => Math.round(s * RATE);

// ---------- building blocks ----------
const noise = n => { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = rnd() * 2 - 1; return x; };
// two-pole filter. loop: go round once first, so the end runs into the beginning
function filt(x, type, f, q = 0.7, loop = false) {
  const w = TAU * Math.min(f, RATE * 0.47) / RATE, c = Math.cos(w), a = Math.sin(w) / (2 * q), a0 = 1 + a, n = x.length, y = new Float32Array(n);
  let b0, b1, b2; if (type === 'low') { b1 = 1 - c; b0 = b2 = b1 / 2; } else if (type === 'high') { b1 = -(1 + c); b0 = b2 = -b1 / 2; } else { b0 = a; b1 = 0; b2 = -a; }
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let k = loop ? -Math.min(n, 6000) : 0; k < n; k++) { const v = x[k < 0 ? k + n : k], o = (b0 * v + b1 * x1 + b2 * x2 + 2 * c * y1 - (1 - a) * y2) / a0; x2 = x1; x1 = v; y2 = y1; y1 = o; if (k >= 0) y[k] = o; }
  return y;
}
const mix = (...list) => { const n = Math.max(...list.map(l => l[0].length)), y = new Float32Array(n); for (const [x, g] of list) for (let i = 0; i < x.length; i++) y[i] += x[i] * g; return y; };
const shape = (x, f) => { const n = x.length; for (let i = 0; i < n; i++) x[i] *= f(i / RATE, i / n); return x; };
const rms = x => { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / x.length); };
// bring a loop to an even loudness, rounding off the peaks
const even = (x, level = 0.2) => { const g = level / (rms(x) || 1); return x.map(v => Math.tanh(v * g * 1.1) / 1.1); };
const peak = (x, level = 0.9) => { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); return x.map(v => v * level / (m || 1)); };
// something solid being struck: a few ringing tones that die away
function strike(out, at, modes, amp = 1, wrap = false) {
  const n = out.length, s0 = secs(at);
  for (const [f, decay, a] of modes) { const ph = rnd() * 0.6, L = Math.min(secs(decay * 6), wrap ? n : n - s0), w = TAU * f / RATE, k = Math.exp(-1 / (decay * RATE)); let e = a * amp; for (let i = 0; i < L; i++) { out[(s0 + i) % n] += e * Math.sin(w * i + ph) * Math.min(1, i / 12); e *= k; } }
  return out;
}
// a tone that slides. f and a are functions of time (seconds)
function tone(d, f, a, wave = Math.sin) { const n = secs(d), y = new Float32Array(n); let p = 0; for (let i = 0; i < n; i++) { const t = i / RATE; p += TAU * f(t) / RATE; y[i] = wave(p) * a(t); } return y; }
const buzz = p => { let s = 0; for (let k = 1; k < 7; k++) s += Math.sin(p * k) / k; return s * 0.6; };
const fall = (t, d) => Math.exp(-t / d), rise = (t, d) => Math.min(1, t / d);

// ---------- engines ----------
// Petrol and diesel: a string of bangs through an exhaust pipe. hz = bangs per second, fire = one round of
// cylinders [when, how hard]. The pipe's tones stay put while the bangs get closer together.
function exhaust({ hz, fire, rounds, pipe, hiss, rough, load, low }) {
  const per = fire.length, n = Math.round(RATE * rounds * per / hz), y = new Float32Array(n), h = new Float32Array(n), gap = RATE / hz;
  for (let r = 0; r < rounds; r++) for (let c = 0; c < per; c++) {
    const at = ((r * per + c + fire[c][0] + (rnd() - 0.5) * rough * 0.12) * gap + n) % n, amp = fire[c][1] * (1 + (rnd() - 0.5) * rough), i0 = Math.floor(at);
    for (const [f, d, a] of pipe) { const L = Math.min(n, secs(d * 5)), w = TAU * f / RATE, k = Math.exp(-1 / (d * RATE)); let e = a * amp; for (let i = 0; i < L; i++) { y[(i0 + i) % n] += e * Math.sin(w * i) * Math.min(1, i / 8); e *= k; } }
    const L = Math.min(n, Math.round(gap * 1.6)); for (let i = 0; i < L; i++) h[(i0 + i) % n] += (rnd() * 2 - 1) * Math.exp(-i / (gap * 0.28)) * amp;
    if (!load && rnd() < 0.1) for (let i = 0; i < 500; i++) h[(i0 + i) % n] += (rnd() * 2 - 1) * Math.exp(-i / 90) * 5;      // popping on the overrun
  }
  const hs = filt(filt(h, 'low', load ? 3800 : 1500, 0.7, true), 'high', 250, 0.7, true);
  // a pipe only passes pressure changes, so take out the steady push before rounding the peaks
  const out = even(filt(filt(mix([y, 1], [hs, hiss]), 'low', low, 0.6, true), 'high', 24, 0.7, true), 0.21), mean = out.reduce((q, v) => q + v, 0) / n;
  return out.map(v => v - mean);
}
const PETROL = [[0, 1], [0.05, 0.82], [-0.03, 0.95], [0.04, 0.78]], V8 = [[0, 1], [0.12, 0.62], [-0.06, 0.95], [0.1, 0.7], [0, 0.55], [-0.1, 1], [0.08, 0.66], [-0.05, 0.86]];
const petrol = (hz, load) => exhaust({ hz, fire: PETROL, rounds: Math.max(4, Math.round(hz / 12)), load, rough: load ? 0.3 : 0.5, hiss: load ? 0.75 : 0.4, low: load ? 6500 : 2100, pipe: [[118, 0.016, 1], [236, 0.011, 0.9], [410, 0.007, load ? 0.8 : 0.35], [790, 0.0045, load ? 0.6 : 0.16], [1500, 0.0028, load ? 0.42 : 0.05]] });
const diesel = (hz, load) => exhaust({ hz, fire: V8, rounds: Math.max(3, Math.round(hz / 18)), load, rough: load ? 0.35 : 0.55, hiss: load ? 0.65 : 0.45, low: load ? 4200 : 1500, pipe: [[52, 0.034, 1.25], [88, 0.026, 1], [172, 0.013, 0.8], [330, 0.008, load ? 0.65 : 0.3], [640, 0.005, load ? 0.45 : 0.12], [1900, 0.0016, load ? 0.3 : 0.16]] });
// Electric motors: stacks of steady tones with gear teeth on top. Whole turns only, so the loop closes.
function electric({ hz, turns, parts, flutter, brush, load, low }) {
  const n = Math.round(RATE * turns / hz), y = new Float32Array(n), w = TAU * turns / n;
  for (const [mult, a, wob] of parts) { const k = Math.round(mult * turns) / turns, ph = rnd() * TAU; for (let i = 0; i < n; i++) y[i] += a * Math.sin(w * i * k + ph + (wob || 0) * Math.sin(w * i / turns * 3)); }
  for (let i = 0; i < n; i++) y[i] *= 1 + flutter * Math.sin(w * i / turns * 7) + flutter * 0.7 * Math.sin(w * i / turns * 11 + 1);
  const b = noise(n); for (let i = 0; i < n; i++) b[i] *= Math.abs(Math.sin(w * i * 1.5)) ** 3;       // brushes sparking as the motor turns
  return even(filt(mix([y, 1], [filt(filt(b, 'high', 1800, 0.7, true), 'low', 7000, 0.7, true), brush * (load ? 1 : 0.5)]), 'low', load ? low : low * 0.45, 0.6, true), 0.17);
}
const brushed = (hz, load) => electric({ hz, load, turns: Math.round(hz * 0.9), flutter: 0.1, brush: 0.8, low: 6500, parts: [[1, 0.55], [2, 0.5], [3, load ? 0.62 : 0.3], [4, 0.2], [5, load ? 0.3 : 0.08], [6, load ? 0.34 : 0.1], [9, load ? 0.16 : 0.03], [0.34, 0.42, 0.2], [2.7, 0.4, 0.4], [5.4, 0.16, 0.5]] });
const brushless = (hz, load) => electric({ hz, load, turns: Math.round(hz * 0.9), flutter: 0.05, brush: 0.16, low: 9000, parts: [[1, 0.8], [2, 0.34], [3, 0.12], [6, load ? 0.3 : 0.06, 0.1], [1.51, 0.3, 0.35], [3.02, 0.12, 0.5], [0.25, 0.3, 0.3], [7.1, load ? 0.14 : 0.02, 0.8]] });

// For each engine: the pitch at tick-over and flat out, gears, and the pitches that get their own loop.
export const ENGINES = {
  brushed: { make: brushed, from: 95, to: 900, refs: [170, 520], gears: 1, gain: 1.1, inertia: 14 },
  brushless: { make: brushless, from: 130, to: 1500, refs: [260, 900], gears: 1, gain: 1.08, inertia: 22 },
  petrol: { make: petrol, from: 46, to: 236, refs: [52, 100, 185], gears: 4, gain: 1, inertia: 9 },
  diesel: { make: diesel, from: 27, to: 138, refs: [32, 62, 112], gears: 3, gain: 1.15, inertia: 6 },
};

// ---------- rolling over each surface. One loop = 4 units of ground per second at normal speed ----------
const SURFACE = {
  stone() {                                                 // paving slabs: a hum, and a double knock at each gap
    const n = secs(2), b = filt(filt(noise(n), 'low', 900, 0.7, true), 'high', 90, 0.7, true), y = mix([b, 1.5]);
    for (let k = 0; k < 8; k++) for (const o of [0, 0.034]) strike(y, k * 0.25 + o + span(0, 0.006), [[150, 0.012, 1.0], [310, 0.008, 0.7], [760, 0.004, 0.5]], span(0.5, 0.95), true); return even(y, 0.17);
  },
  concrete() { const n = secs(2); return even(mix([filt(filt(noise(n), 'low', 480, 0.7, true), 'high', 70, 0.7, true), 1.4], [filt(filt(noise(n), 'band', 2600, 0.8, true), 'low', 5000, 0.7, true), 0.16]), 0.14); },
  dirt() {                                                  // grit: thousands of little stones
    const n = secs(2.5), y = mix([filt(noise(n), 'low', 420, 0.7, true), 1.5]);
    for (let k = 0; k < 900; k++) { const f = span(900, 5200), L = secs(span(0.002, 0.009)), i0 = Math.floor(rnd() * n), a = rnd() ** 3 * 0.95; for (let i = 0; i < L; i++) y[(i0 + i) % n] += a * Math.sin(TAU * f * i / RATE) * Math.exp(-4 * i / L); }
    return even(y, 0.18);
  },
  sawdust() { const n = secs(2); return even(mix([filt(noise(n), 'low', 520, 0.7, true), 1.2], [filt(noise(n), 'band', 1900, 0.6, true), 0.28]), 0.14); },
  grass() {                                                 // blades whipping past
    const n = secs(2.5), a = filt(filt(noise(n), 'high', 1300, 0.7, true), 'low', 7500, 0.7, true), e = filt(noise(n).map(v => v * v), 'low', 22, 0.7, true); let m = 0; for (const v of e) m = Math.max(m, v);
    for (let i = 0; i < n; i++) a[i] *= 0.35 + 1.1 * (e[i] / m) ** 3; return even(mix([a, 1], [filt(noise(n), 'low', 260, 0.7, true), 0.9]), 0.16);
  },
  carpet() { const n = secs(2); return even(mix([filt(noise(n), 'low', 300, 0.7, true), 1], [filt(noise(n), 'band', 900, 0.6, true), 0.1]), 0.13); },
};
// tyres letting go on a hard floor: several squeals that drift against each other
const squeal = () => { const d = 2, n = secs(d), y = new Float32Array(n); for (const [f, a] of [[860, 1], [1130, 0.6], [1480, 0.35], [1720, 0.5], [2580, 0.2]]) { const c = Math.round(f * d), v = Math.round(span(5, 9)), ph = rnd() * 6; for (let i = 0; i < n; i++) { const p = i / n * TAU; y[i] += a * Math.sin(p * c + 2.2 * Math.sin(p * v + ph) + 1.1 * Math.sin(p * (v * 3 + 1))) * (0.7 + 0.3 * Math.sin(p * (v + 2) + ph)); } } return even(mix([y, 1], [filt(noise(n), 'band', 1300, 1.2, true), 1.3]), 0.15); };
const wind = () => { const n = secs(3); return even(mix([filt(noise(n), 'band', 420, 0.5, true), 1], [filt(noise(n), 'band', 1100, 0.6, true), 0.3]), 0.16); };

// ---------- one-off sounds ----------
const PLASTIC = [[620, 0.012, 1], [980, 0.01, 0.8], [1530, 0.007, 0.7], [2350, 0.005, 0.5], [3600, 0.003, 0.3]], TIMBER = [[142, 0.04, 1], [268, 0.03, 0.9], [455, 0.02, 0.6], [890, 0.009, 0.4], [1700, 0.004, 0.25]], SUSPENSION = [[74, 0.07, 1.2], [128, 0.04, 0.8], [240, 0.02, 0.4]];
const blank = d => new Float32Array(secs(d)), hush = (d, f, q, a, type = 'band') => shape(filt(noise(secs(d)), type, f, q), a);
// a band of noise that sweeps from one pitch to another
function sweep(d, f0, f1, q, a) { const n = secs(d), y = new Float32Array(n); let lo = 0, bp = 0; for (let i = 0; i < n; i++) { const t = i / RATE, f = f0 * (f1 / f0) ** (i / n), g = 2 * Math.sin(Math.PI * Math.min(f, RATE / 6.5) / RATE); const hi = (rnd() * 2 - 1) - lo - q * bp; bp += g * hi; lo += g * bp; y[i] = bp * a(t); } return y; }
const SHOTS = {
  knock() { const y = blank(0.5); strike(y, 0, TIMBER, 1); strike(y, 0.004, PLASTIC, 0.6); strike(y, 0.05, PLASTIC, 0.25); return mix([y, 1], [hush(0.1, 900, 0.6, t => fall(t, 0.015)), 0.8]); },
  clack() { const y = blank(0.4); strike(y, 0, PLASTIC, 1); strike(y, 0.018, PLASTIC.map(([f, d, a]) => [f * 1.3, d, a]), 0.6); strike(y, 0, [[210, 0.02, 1]], 0.9); return mix([y, 1], [hush(0.06, 2200, 0.6, t => fall(t, 0.01)), 0.7]); },
  thud() { const y = blank(0.6); strike(y, 0, SUSPENSION, 1.2); strike(y, 0.01, PLASTIC, 0.3); for (let k = 0; k < 5; k++) strike(y, 0.05 + k * 0.035 + rnd() * 0.01, PLASTIC, 0.2 * 0.7 ** k); return mix([y, 1], [hush(0.2, 200, 0.6, t => fall(t, 0.04), 'low'), 1.6]); },
  tumble() { const y = blank(1.2); for (let k = 0, t = 0; t < 0.95; k++) { strike(y, t, rnd() < 0.4 ? TIMBER : PLASTIC, span(0.5, 1) * 0.85 ** k); strike(y, t, SUSPENSION, 0.5 * 0.8 ** k); t += span(0.06, 0.15); } return y; },
  debris() { const y = blank(1); for (let k = 0; k < 16; k++) strike(y, 0.03 + rnd() ** 1.6 * 0.8, PLASTIC.map(([f, d, a]) => [f * span(0.9, 2.2), d, a]), span(0.1, 0.4)); return y; },
  pickup() { const y = blank(0.75); [784, 988, 1319, 1976].forEach((f, k) => strike(y, k * 0.055, [[f, 0.11, 0.8], [f * 2.01, 0.06, 0.35], [f * 3.98, 0.03, 0.18]], 1)); return mix([y, 1], [sweep(0.3, 3000, 8000, 0.4, t => rise(t, 0.05) * fall(t, 0.1)), 0.12]); },
  turbo() { const a = t => rise(t, 0.05) * (t < 1.6 ? 1 : fall(t - 1.6, 0.14)); return mix([sweep(2.1, 350, 1500, 0.5, t => a(t) * 0.9), 1], [hush(2.1, 130, 0.6, t => a(t) * (0.8 + 0.2 * Math.sin(t * 90)), 'low'), 3.2], [tone(2.1, t => 260 + 620 * (1 - fall(t, 0.4)), t => a(t) * 0.12, buzz), 1], [hush(0.12, 1800, 0.5, t => fall(t, 0.02)), 1.6]); },
  grease() { const y = blank(0.9); strike(y, 0, [[95, 0.04, 1]], 1); for (let k = 0; k < 14; k++) { const s = tone(0.07, t => span(260, 330) + t * 5200, t => Math.sin(Math.min(1, t / 0.07) * Math.PI) * 0.35), o = secs(0.05 + rnd() * 0.65); for (let i = 0; i < s.length && o + i < y.length; i++) y[o + i] += s[i]; } return mix([y, 1], [hush(0.45, 900, 0.5, t => rise(t, 0.02) * fall(t, 0.1), 'low'), 1.3]); },
  dart() { return mix([sweep(0.8, 1200, 5200, 0.35, t => rise(t, 0.015) * fall(t, 0.2)), 0.9], [tone(0.8, t => 2400 - 1500 * Math.min(1, t * 1.6), t => 0.22 * rise(t, 0.01) * fall(t, 0.24)), 1], [strike(blank(0.2), 0, [[180, 0.03, 1], [420, 0.015, 0.7]]), 0.9]); },
  jammer() { const y = blank(0.9); let f = 900, hold = 0; let p = 0; for (let i = 0; i < y.length; i++) { const t = i / RATE; if (hold-- <= 0) { hold = secs(span(0.012, 0.05)); f = span(250, 2600); } p += TAU * f / RATE; const v = Math.sin(p + 3 * Math.sin(p * 1.51)); y[i] = Math.round(v * 5) / 5 * fall(t, 0.35) * rise(t, 0.004) * rise(0.9 - t, 0.2) * 0.6; } return mix([y, 1], [hush(0.9, 3200, 0.4, t => fall(t, 0.3) * rise(0.9 - t, 0.2) * (Math.sin(t * 190) > 0 ? 1 : 0.2)), 0.5]); },
  pulse() { return mix([tone(1.3, t => 38 + 150 * fall(t, 0.09), t => rise(t, 0.004) * fall(t, 0.32)), 1.3], [sweep(1.1, 2600, 160, 0.5, t => rise(t, 0.01) * fall(t, 0.22)), 0.7], [tone(0.8, t => 620 * fall(t, 0.35) + 90, t => 0.25 * fall(t, 0.2), buzz), 1]); },
  bubble() { const y = blank(0.7); for (let k = 0; k < 4; k++) { const s = tone(0.2, t => (330 + k * 120) * (1 + t * 3.2), t => Math.sin(Math.min(1, t / 0.2) * Math.PI) ** 0.7 * 0.5), o = secs(k * 0.085); for (let i = 0; i < s.length; i++) y[o + i] += s[i]; } return mix([y, 1], [strike(blank(0.6), 0.28, [[1760, 0.12, 0.3], [2640, 0.08, 0.15]]), 1]); },
  block() { return mix([strike(blank(0.9), 0, [[1245, 0.16, 1], [1868, 0.12, 0.6], [3110, 0.07, 0.4], [4400, 0.04, 0.25]]), 1], [hush(0.2, 3000, 0.5, t => fall(t, 0.03)), 0.6]); },
  hit() { const y = blank(1); strike(y, 0, SUSPENSION, 1.4); strike(y, 0, PLASTIC, 1); strike(y, 0.03, TIMBER, 0.6); return mix([y, 1], [hush(0.5, 1400, 0.4, t => fall(t, 0.07), 'low'), 1.8], [SHOTS.debris(), 0.6], [sweep(0.5, 3000, 300, 0.5, t => fall(t, 0.1)), 0.6]); },
  splash() { return mix([sweep(0.9, 2600, 300, 0.4, t => rise(t, 0.006) * fall(t, 0.16)), 1.1], [hush(1.3, 1500, 0.4, t => rise(t, 0.05) * fall(t, 0.28)), 0.8], [(() => { const y = blank(1.3); for (let k = 0; k < 16; k++) { const f = span(380, 900), s = tone(0.09, t => f * (1 + t * 7), t => Math.sin(Math.min(1, t / 0.09) * Math.PI) * 0.3), o = secs(0.18 + rnd() * 0.9); for (let i = 0; i < s.length; i++) y[o + i] += s[i]; } return y; })(), 0.6], [strike(blank(0.4), 0, [[82, 0.05, 1.2], [140, 0.03, 0.6]]), 1]); },
  boost() { return mix([sweep(0.7, 500, 2600, 0.45, t => rise(t, 0.03) * fall(t, 0.2)), 1], [tone(0.6, t => 300 + 900 * t, t => 0.3 * rise(t, 0.02) * fall(t, 0.18), buzz), 0.6]); },
  warn() { return tone(0.1, () => 1245, t => Math.min(rise(t, 0.004), rise(0.1 - t, 0.01)) * 0.6, p => Math.sin(p) + 0.3 * Math.sin(p * 3)); },
  ready() { return mix([strike(blank(0.5), 0, [[523, 0.09, 1], [1046, 0.06, 0.4], [1569, 0.03, 0.2]]), 1], [tone(0.22, () => 523, t => Math.min(rise(t, 0.005), rise(0.22 - t, 0.05)) * 0.4), 1]); },
  go() { return mix([strike(blank(1.1), 0, [[1046, 0.2, 1], [1568, 0.16, 0.6], [2092, 0.1, 0.4]]), 1], [tone(0.6, () => 1046, t => Math.min(rise(t, 0.005), rise(0.6 - t, 0.2)) * 0.4), 1], [hush(0.8, 5000, 0.3, t => fall(t, 0.16), 'high'), 0.12]); },
  lap() { const y = blank(1.1); [1046, 1318].forEach((f, k) => strike(y, k * 0.11, [[f, 0.2, 0.9], [f * 2.76, 0.07, 0.25], [f * 5.4, 0.03, 0.12]])); return y; },
  finish() { const y = blank(2.4); [[0, 523], [0.13, 659], [0.26, 784], [0.39, 1046], [0.39, 784], [0.39, 659]].forEach(([t, f]) => strike(y, t, [[f, t > 0.3 ? 0.5 : 0.16, 0.7], [f * 2, t > 0.3 ? 0.3 : 0.09, 0.35], [f * 3, 0.1, 0.16]])); return y; },
  shift() { return mix([hush(0.12, 1500, 0.5, t => fall(t, 0.016)), 1], [strike(blank(0.2), 0, [[105, 0.02, 1], [260, 0.01, 0.6]]), 0.9]); },
  // the distance
  blackbird() { const y = blank(2.3); let t = 0.03; for (let k = 0; k < 6; k++) { const d = span(0.12, 0.28), f0 = span(1800, 2700), f1 = f0 * span(0.75, 1.3), w = span(0, 0.05), s = tone(d, q => f0 + (f1 - f0) * (q / d) + f0 * w * Math.sin(q * 190), q => Math.sin(q / d * Math.PI) ** 0.6 * 0.6), o = secs(t); for (let i = 0; i < s.length && o + i < y.length; i++) y[o + i] += s[i]; t += d + span(0.02, 0.09); } return mix([y, 1], [shape(sweep(0.4, 4200, 6500, 0.2, q => Math.sin(Math.min(1, q / 0.4) * Math.PI) * (Math.sin(q * 160) > 0 ? 1 : 0.2)), () => 0.35), 1]); },
  sparrow() { const y = blank(1.5); for (let k = 0; k < 7; k++) { const f = span(3400, 4600), s = tone(0.07, t => f * (1 + 0.35 * Math.sin(t / 0.07 * Math.PI)), t => Math.sin(Math.min(1, t / 0.07) * Math.PI) * 0.5), o = secs(0.02 + k * 0.19 + rnd() * 0.05); for (let i = 0; i < s.length && o + i < y.length; i++) y[o + i] += s[i]; } return y; },
  tit() { const y = blank(1.5); for (let k = 0; k < 4; k++) for (const [o, f, d] of [[0, 4300, 0.1], [0.14, 3300, 0.13]]) { const s = tone(d, () => f, t => Math.sin(Math.min(1, t / d) * Math.PI) ** 0.5 * 0.5), i0 = secs(0.02 + k * 0.34 + o); for (let i = 0; i < s.length && i0 + i < y.length; i++) y[i0 + i] += s[i]; } return y; },
  pigeon() { const y = blank(2.9); for (const [t, d, f] of [[0.05, 0.3, 430], [0.42, 0.62, 480], [1.14, 0.5, 455], [1.8, 0.26, 430], [2.16, 0.34, 425]]) { const s = tone(d, q => f * (1 + 0.05 * Math.sin(q / d * Math.PI)), q => Math.sin(Math.min(1, q / d) * Math.PI) ** 0.7 * 0.6, p => Math.sin(p) + 0.16 * Math.sin(p * 2)), i0 = secs(t); for (let i = 0; i < s.length && i0 + i < y.length; i++) y[i0 + i] += s[i]; } return mix([y, 1], [shape(filt(noise(y.length), 'band', 450, 3), t => 0.05 * (t > 0.05 && t < 2.5 ? 1 : 0)), 1]); },
  owl() { const y = blank(3); for (const [t, d, f] of [[0.05, 0.5, 385], [1.25, 0.16, 370], [1.5, 1.2, 392]]) { const s = tone(d, q => f * (1 + 0.02 * Math.sin(q * 34) + 0.03 * Math.sin(q / d * Math.PI)), q => Math.sin(Math.min(1, q / d) * Math.PI) ** 0.6 * (1 - 0.25 * Math.sin(q * 34)) * 0.6, p => Math.sin(p) + 0.1 * Math.sin(p * 2)), i0 = secs(t); for (let i = 0; i < s.length && i0 + i < y.length; i++) y[i0 + i] += s[i]; } return y; },
  clank() { return strike(strike(blank(1.6), 0.01, [[820, 0.3, 0.7], [1370, 0.22, 0.6], [2240, 0.15, 0.4], [3710, 0.08, 0.25]]), 0.17, [[820, 0.2, 0.3], [2240, 0.1, 0.2]]); },
};

// the newer power-ups
const boing = (f, d) => tone(d, t => f * (1 + 0.9 * fall(t, 0.09)) * (1 + 0.16 * Math.sin(t * 95) * fall(t, 0.16)), t => rise(t, 0.003) * fall(t, d / 4.5), p => Math.sin(p) + 0.4 * Math.sin(p * 2.01) + 0.18 * Math.sin(p * 3.02));
const boom = d => mix([tone(d, t => 34 + 95 * fall(t, 0.06), t => rise(t, 0.002) * fall(t, d / 5)), 1.5], [hush(d, 700, 0.4, t => rise(t, 0.002) * fall(t, d / 8), 'low'), 3], [hush(d * 0.6, 2600, 0.4, t => fall(t, 0.05)), 1.1], [SHOTS.debris(), 0.5]);
const MORE = {
  triple() { return mix([sweep(0.9, 500, 2400, 0.45, t => rise(t, 0.02) * fall(t, 0.28)), 1], [tone(0.8, t => 330 + 900 * t, t => 0.3 * rise(t, 0.02) * fall(t, 0.24), buzz), 1], [hush(0.1, 1800, 0.5, t => fall(t, 0.02)), 1.2]); },
  spring() { return mix([boing(190, 0.7), 1], [strike(blank(0.4), 0, [[640, 0.05, 0.5], [1710, 0.03, 0.3]]), 0.8]); },
  rocket() { const a = t => rise(t, 0.08) * (t < 3.1 ? 1 : fall(t - 3.1, 0.18)); return mix([hush(4.2, 260, 0.5, t => a(t) * (0.85 + 0.15 * Math.sin(t * 70)), 'low'), 3], [sweep(4.2, 500, 1900, 0.5, t => a(t) * 0.75), 1], [hush(0.3, 900, 0.4, t => fall(t, 0.06)), 1.8]); },
  marbles() { const y = blank(1.5); for (let k = 0; k < 46; k++) { const f = span(2600, 5200); strike(y, 0.01 + rnd() ** 1.5 * 1.1, [[f, 0.014, 1], [f * 1.62, 0.008, 0.5]], span(0.15, 0.6)); } return y; },
  fake() { const y = blank(0.5); strike(y, 0, TIMBER, 0.8); strike(y, 0.09, TIMBER, 0.45); return mix([y, 1], [SHOTS.pickup().slice(0, secs(0.45)).map((v, i) => v * (1 - i / secs(0.45))), 0.12]); },
  ball() { const y = blank(0.9); [0, 0.2, 0.36, 0.48].forEach((t, k) => { const b = boing(150 + k * 16, 0.3); for (let i = 0; i < b.length; i++) y[secs(t) + i] += b[i] * 0.75 ** k; }); return y; },
  bounce() { return boing(170, 0.3); },
  balloon() { return mix([sweep(0.5, 500, 1500, 0.6, t => Math.sin(Math.min(1, t / 0.45) * Math.PI) * 0.6 * (t < 0.45 ? 1 : 0)), 1], [tone(0.16, t => 240 + 900 * t, t => Math.sin(Math.min(1, t / 0.16) * Math.PI) * 0.35), 1]); },
  splat() { return mix([hush(0.7, 1300, 0.4, t => rise(t, 0.003) * fall(t, 0.09)), 1.3], [sweep(0.5, 2400, 400, 0.4, t => fall(t, 0.1)), 0.9], [strike(blank(0.3), 0, [[130, 0.03, 1]]), 0.9]); },
  bomb() { const y = blank(1); [0, 0.22, 0.44, 0.66].forEach((t, k) => strike(y, t, [[k % 2 ? 1900 : 2300, 0.018, 1], [k % 2 ? 3700 : 4300, 0.01, 0.5]], 0.9)); return mix([y, 1], [hush(1, 5200, 0.5, t => 0.25 * rise(t, 0.02) * rise(1 - t, 0.2) * (0.6 + 0.4 * Math.sin(t * 230))), 1]); },
  tick() { return strike(blank(0.14), 0, [[2200, 0.012, 1], [4100, 0.007, 0.5]]); },
  boom() { return boom(1.8); },
  drone() { const a = t => rise(t, 0.1) * rise(1.9 - t, 0.9); return mix([tone(1.9, t => 168 + 30 * t + 5 * Math.sin(t * 31), t => a(t) * 0.5, buzz), 1], [tone(1.9, t => 211 + 34 * t + 4 * Math.sin(t * 27), t => a(t) * 0.45, buzz), 1], [hush(1.9, 2400, 0.5, t => a(t) * 0.2), 1]); },
  zap() { return mix([shape(sweep(0.7, 5200, 700, 0.3, t => fall(t, 0.14)), t => (Math.sin(t * 310) > -0.3 ? 1 : 0.25)), 1.1], [tone(0.6, t => 1500 - 1900 * t, t => 0.4 * fall(t, 0.12), buzz), 1]); },
  cut() { return mix([tone(1.5, t => 420 * fall(t, 0.5) + 28, t => rise(t, 0.005) * rise(1.5 - t, 0.5) * 0.6, buzz), 1], [strike(blank(0.3), 0, [[300, 0.02, 1], [1250, 0.012, 0.8]]), 1.2]); },
  swap() { return mix([tone(0.75, t => 330 + 1500 * t * t * 1.6, t => Math.sin(Math.min(1, t / 0.75) * Math.PI) * 0.4), 1], [tone(0.75, t => 1250 - 1150 * Math.sqrt(t), t => Math.sin(Math.min(1, t / 0.75) * Math.PI) * 0.4), 1], [strike(blank(0.9), 0.5, [[1570, 0.1, 0.5], [2350, 0.07, 0.3]]), 1]); },
  ghost() { return mix([tone(1.5, t => 520 - 130 * t + 26 * Math.sin(t * 36), t => Math.sin(Math.min(1, t / 1.5) * Math.PI) ** 0.8 * 0.45), 1], [tone(1.5, t => 780 - 190 * t + 34 * Math.sin(t * 33 + 1), t => Math.sin(Math.min(1, t / 1.5) * Math.PI) * 0.2), 1], [hush(1.5, 900, 1.2, t => Math.sin(Math.min(1, t / 1.5) * Math.PI) * 0.35), 1]); },
};

// ---------- background loops, in stereo ----------
const breeze = (n, f) => { const x = mix([filt(noise(n), 'band', f, 0.5, true), 1], [filt(noise(n), 'band', f * 3.4, 0.5, true), 0.45]), a = span(0, 6), b = span(0, 6); for (let i = 0; i < n; i++) { const p = i / n * TAU; x[i] *= 0.55 + 0.28 * Math.sin(p + a) + 0.17 * Math.sin(p * 3 + b); } return x; };
const AIR = {
  birds() { const n = secs(9); return [0, 1].map(() => even(breeze(n, 420), 0.1)); },
  evening() {
    const n = secs(9), side = () => { const y = breeze(n, 340).map(v => v * 0.5); for (let c = 0; c < 4; c++) { const f = Math.round(span(3900, 5000) * 9), chirps = Math.round(span(1.6, 2.6) * 9), o = rnd(), a = span(0.05, 0.16); for (let k = 0; k < chirps; k++) { const i0 = Math.floor((k + o) / chirps * n), L = secs(0.11); for (let i = 0; i < L; i++) { const t = i / RATE, j = (i0 + i) % n; y[j] += a * Math.sin(j / n * TAU * f) * Math.max(0, Math.sin(t * TAU * 27)) ** 1.5 * Math.sin(i / L * Math.PI); } } } return y; };
    return [0, 1].map(() => even(side(), 0.075));
  },
  indoors() { const n = secs(8), d = n / RATE; return [0, 1].map(() => { const y = mix([filt(noise(n), 'low', 190, 0.7, true), 1.1], [filt(noise(n), 'band', 620, 0.5, true), 0.1]); for (const [f, a] of [[100, 0.06], [200, 0.045], [300, 0.02], [400, 0.02], [600, 0.01]]) { const ph = rnd() * 6; for (let i = 0; i < n; i++) y[i] += a * Math.sin(i / n * TAU * f * d + ph); } return even(y, 0.07); }); },
};
// how the place answers: [seconds, how dull it gets, first echoes]
const ROOM = {
  birds: [0.55, 2600, [[0.031, 0.5], [0.052, 0.34], [0.087, 0.2]], 0.16], evening: [0.6, 2200, [[0.036, 0.45], [0.061, 0.3], [0.1, 0.2]], 0.14],
  indoors: [1.7, 3600, [[0.011, 0.7], [0.017, 0.6], [0.026, 0.5], [0.038, 0.42], [0.051, 0.34]], 0.9],
};
const room = k => { const [d, f, taps, tail] = ROOM[k], n = secs(d); return [0, 1].map(s => { const y = filt(shape(noise(n), t => tail * rise(t, 0.012) * fall(t, d / 5.5)), 'low', f); for (const [t, a] of taps) { const i0 = secs(t * (s ? 1.13 : 1)); for (let i = 0; i < 24; i++) y[i0 + i] += a * (rnd() * 2 - 1) * fall(i, 7); } return y; }); };

// ---------- the list ----------
const MAKE = {};
for (const [k, e] of Object.entries(ENGINES)) e.refs.forEach((hz, i) => { for (const load of [1, 0]) MAKE[`${k}-${i}-${load}`] = () => [e.make(hz, load)]; });
for (const k of Object.keys(SURFACE)) MAKE[k] = () => [SURFACE[k]()];
MAKE.squeal = () => [squeal()]; MAKE.wind = () => [wind()];
for (const k of Object.keys(SHOTS)) MAKE['!' + k] = () => [peak(SHOTS[k]())];
for (const k of Object.keys(AIR)) { MAKE['air-' + k] = AIR[k]; MAKE['room-' + k] = () => room(k); }
for (const k of Object.keys(MORE)) MAKE['!' + k] = () => [peak(MORE[k]())];        // last, so the older sounds stay exactly as they were

// ---------- the mall. Also added at the end of the list ----------
// a voice: a buzz through two resonances. f: pitch, vowel: [first, second] resonance
const voice = (d, f, vowel, a) => { const y = tone(d, f, a, buzz); return mix([filt(y, 'band', vowel[0], 3), 1], [filt(y, 'band', vowel[1], 5), 0.6], [filt(y, 'low', 300), 0.25]); };
const join = (...parts) => { const y = blank(parts.reduce((m, [x, t]) => Math.max(m, t + x.length / RATE), 0) + 0.01); for (const [x, t] of parts) { const o = secs(t); for (let i = 0; i < x.length && o + i < y.length; i++) y[o + i] += x[i]; } return y; };
const bump = (d, k = 1) => t => Math.sin(Math.min(1, t / d) * Math.PI) ** k;
MAKE.tile = () => {                                         // hard wheels on polished stone: a thin hiss, and a tick at every joint
  const n = secs(2), y = mix([filt(filt(noise(n), 'low', 700, 0.7, true), 'high', 110, 0.7, true), 1], [filt(filt(noise(n), 'band', 3400, 0.9, true), 'low', 6000, 0.7, true), 0.2]);
  for (let k = 0; k < 4; k++) for (const o of [0, 0.045]) strike(y, k * 0.5 + o + span(0, 0.004), [[420, 0.006, 0.5], [1250, 0.004, 0.45], [2900, 0.002, 0.25]], span(0.35, 0.6), true); return [even(y, 0.13)];
};
MAKE['air-mall'] = () => {                                  // a few dozen people talking a long way off, under the hum of the cooling
  const n = secs(9); return [0, 1].map(() => {
    const y = mix([filt(noise(n), 'low', 240, 0.7, true), 0.5], [filt(noise(n), 'band', 900, 0.4, true), 0.07]), VOWELS = [[700, 1200], [420, 1900], [520, 950], [600, 1650], [350, 800]];
    for (let v = 0; v < 12; v++) { const f0 = span(95, 250), loud = span(0.25, 0.8); let at = rnd() * 9; for (let k = 0; k < 22; k++) { const d = span(0.09, 0.24), p = f0 * span(0.88, 1.16), s = voice(d, t => p * (1 - 0.25 * t), VOWELS[Math.floor(rnd() * 5)], bump(d, 0.8)), o = secs(at); for (let i = 0; i < s.length; i++) y[(o + i) % n] += s[i] * loud * 0.35; at += d + (rnd() < 0.2 ? span(0.3, 1.4) : span(0, 0.05)); } }
    return even(filt(y, 'low', 1900, 0.6, true), 0.085);
  });
};
MAKE['room-mall'] = () => { const n = secs(2.3); return [0, 1].map(s => { const y = filt(shape(noise(n), t => 0.8 * rise(t, 0.03) * fall(t, 0.46)), 'low', 3000); for (const [t, a] of [[0.029, 0.5], [0.047, 0.45], [0.071, 0.4], [0.103, 0.3], [0.148, 0.22]]) { const i0 = secs(t * (s ? 1.11 : 1)); for (let i = 0; i < 24; i++) y[i0 + i] += a * (rnd() * 2 - 1) * fall(i, 7); } return peak(y, 0.8); }); };
const FOLK = {
  hey() { return mix([voice(0.85, t => 150 + 70 * Math.sin(Math.min(1, t / 0.3) * Math.PI), [520, 1850], t => rise(t, 0.03) * fall(t, 0.16)), 1], [hush(0.1, 1600, 0.6, t => rise(t, 0.02) * fall(t, 0.03)), 0.5]); },
  arre() { return join([voice(0.16, t => 235 + 60 * t, [760, 1300], bump(0.16, 0.6)), 0], [voice(0.34, t => 290 - 190 * t, [480, 2100], t => rise(t, 0.03) * fall(t, 0.15)), 0.17]); },
  oops() { return join([voice(0.2, t => 260 + 420 * t, [380, 820], bump(0.2, 0.6)), 0], [hush(0.14, 4200, 0.5, t => rise(t, 0.02) * fall(t, 0.05)).map(v => v * 0.5), 0.24]); },
  bell() { const y = blank(2.6); [[0, 784], [0.42, 659], [0.84, 523]].forEach(([t, f]) => strike(y, t, [[f, 0.5, 0.8], [f * 2.01, 0.24, 0.3], [f * 3.02, 0.1, 0.12]])); return y; },
  cups() { const y = blank(0.7); for (let k = 0; k < 4; k++) { const f = span(2400, 4200); strike(y, rnd() * 0.35, [[f, 0.05, 0.8], [f * 1.7, 0.03, 0.4], [f * 2.6, 0.015, 0.2]], span(0.4, 1)); } return y; },
  laugh() { return join(...[0, 1, 2, 3, 4].map(k => [voice(0.11, t => 300 - k * 16 - 300 * t, [720, 1350], bump(0.11, 0.6)).map(v => v * 0.82 ** k), k * 0.15])); },
  gate() { return strike(strike(blank(0.7), 0, [[880, 0.09, 0.8], [1760, 0.05, 0.3]]), 0.085, [[1320, 0.13, 0.9], [2640, 0.07, 0.3]]); },
};
for (const k of Object.keys(FOLK)) MAKE['!' + k] = () => [peak(FOLK[k]())];

// ---------- the streets. Also added at the end of the list ----------
MAKE['go-car'] = () => [exhaust({ hz: 27, fire: PETROL, rounds: 10, load: 0, rough: 0.5, hiss: 0.5, low: 1500, pipe: [[64, 0.03, 1], [128, 0.02, 0.8], [260, 0.01, 0.4], [900, 0.002, 0.2]] }).map(v => v * 0.6)];
MAKE['go-auto'] = () => [exhaust({ hz: 19, fire: [[0, 1], [0.09, 0.7], [-0.05, 0.9]], rounds: 12, load: 1, rough: 0.7, hiss: 0.45, low: 3600, pipe: [[150, 0.014, 1], [310, 0.01, 0.9], [620, 0.005, 0.7], [1500, 0.002, 0.35]] }).map(v => v * 0.6)];
MAKE['go-bus'] = () => [exhaust({ hz: 15, fire: V8, rounds: 5, load: 0, rough: 0.6, hiss: 0.8, low: 1300, pipe: [[44, 0.05, 1.3], [82, 0.03, 1], [165, 0.015, 0.7], [1300, 0.002, 0.2]] }).map(v => v * 0.6)];
const murmur = (n, people, loud, cut) => { const y = blank(n / RATE), V = [[700, 1200], [420, 1900], [520, 950], [600, 1650], [350, 800]], D = n / RATE; for (let v = 0; v < people; v++) { const f0 = span(95, 250), a = span(0.25, 0.8) * loud; let at = rnd() * D; for (let k = 0; k < 20; k++) { const d = span(0.09, 0.24), p = f0 * span(0.88, 1.16), s = voice(d, t => p * (1 - 0.25 * t), V[Math.floor(rnd() * 5)], bump(d, 0.8)), o = secs(at); for (let i = 0; i < s.length; i++) y[(o + i) % n] += s[i] * a; at += d + (rnd() < 0.2 ? span(0.3, 1.4) : span(0, 0.05)); } } return filt(y, 'low', cut, 0.6, true); };
MAKE['air-city'] = () => { const n = secs(10); return [0, 1].map(s => {          // waves against the sea wall, and traffic a street away
  const sea = filt(noise(n), 'low', 620, 0.6, true), far = filt(noise(n), 'low', 130, 0.7, true), o = span(0, 6); for (let i = 0; i < n; i++) { const p = i / n * TAU; sea[i] *= 0.28 + 0.72 * (0.5 + 0.5 * Math.sin(p * 2 + s * 0.9 + 0.6 * Math.sin(p + o))) ** 2; }
  return even(mix([sea, 0.8], [far, 1.3], [murmur(n, 3, 0.12, 1500), 1]), 0.09); }); };
MAKE['air-bazaar'] = () => { const n = secs(9); return [0, 1].map(() => even(mix([filt(noise(n), 'low', 150, 0.7, true), 0.9], [filt(noise(n), 'band', 1100, 0.4, true), 0.05], [murmur(n, 10, 0.33, 2400), 1]), 0.09)); };
const street = (d, taps, tail, f) => { const n = secs(d); return [0, 1].map(s => { const y = filt(shape(noise(n), t => tail * rise(t, 0.015) * fall(t, d / 5)), 'low', f); for (const [t, a] of taps) { const i0 = secs(t * (s ? 1.14 : 1)); for (let i = 0; i < 24; i++) y[i0 + i] += a * (rnd() * 2 - 1) * fall(i, 7); } return peak(y, 0.8); }); };
MAKE['room-city'] = () => street(0.9, [[0.034, 0.5], [0.059, 0.4], [0.104, 0.25], [0.16, 0.15]], 0.2, 2600);
MAKE['room-bazaar'] = () => street(1.1, [[0.016, 0.6], [0.027, 0.5], [0.041, 0.4], [0.066, 0.3]], 0.35, 2900);
const horn = (d, hz, dirt, gaps = []) => { const y = mix(...hz.map(f => [tone(d, () => f, t => rise(t, 0.012) * rise(d - t, 0.03) * 0.5 * (gaps.some(([a, b]) => t > a && t < b) ? 0 : 1), buzz), 1])); return mix([filt(y, 'band', 900 * dirt, 0.6), 1], [filt(y, 'low', 2600), 0.5]); };
const STREETS = {
  'horn-car'() { return horn(0.5, [415, 523], 1.2, [[0.16, 0.22]]); },
  'horn-auto'() { return horn(0.62, [620, 655], 1.7, [[0.12, 0.17], [0.29, 0.34]]); },
  'horn-bus'() { return join([horn(0.2, [311, 392], 0.9), 0], [horn(0.2, [370, 466], 0.9), 0.2], [horn(0.5, [311, 392], 0.9), 0.4]); },
  bonk() { return mix([strike(blank(0.7), 0, [[96, 0.06, 1], [210, 0.045, 0.7], [415, 0.07, 0.4], [1130, 0.03, 0.2]]), 1], [hush(0.2, 1300, 0.5, t => fall(t, 0.03)), 0.7]); },
  crow() { const caw = () => voice(0.26, t => 480 - 260 * t + 40 * Math.sin(t * 190), [1250, 2100], bump(0.26, 0.5)); return join([caw(), 0], [caw(), 0.36], [caw(), 0.74]); },
  parrot() { return join(...[0, 1, 2].map(k => [tone(0.13, t => 2700 + 700 * Math.sin(t * 26), bump(0.13, 0.7), buzz).map(v => v * 0.6), k * 0.19])); },
  chime() { const y = blank(1.8); for (let k = 0; k < 5; k++) strike(y, k * 0.16, [[1860, 0.3, 0.7], [2990, 0.16, 0.35], [4700, 0.07, 0.2]], 0.9 - k * 0.1); return y; },
  train() { const y = blank(2.4); for (let k = 0; k < 4; k++) for (const o of [0, 0.13]) strike(y, k * 0.56 + o, [[92, 0.05, 1], [240, 0.03, 0.5], [900, 0.012, 0.25]], 0.8); return mix([filt(y, 'low', 1400), 1], [hush(2.4, 420, 0.6, t => Math.sin(Math.min(1, t / 2.4) * Math.PI) * 0.6), 1]); },
};
for (const k of Object.keys(STREETS)) MAKE['!' + k] = () => [peak(STREETS[k]())];

const made = new Map();
export const SOUNDS = Object.keys(MAKE);
export function sound(name) {
  if (!made.has(name)) { seed = 7 + SOUNDS.indexOf(name) * 7919; made.set(name, { rate: RATE, data: MAKE[name]() }); }
  return made.get(name);
}
