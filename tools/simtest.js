// Headless check of the track and the handling:  node tools/simtest.js
import { buildTrack, gridSlot, autopilot } from '../public/js/trackcore.js';
import { CarSim } from '../public/js/physics.js';
const T = buildTrack();
let minR = 1e9, at = 0, minSep = 1e9, sep = '';
for (let i = 0; i < T.n; i++) {
  const r = 1 / Math.max(1e-6, Math.abs(T.curv[i])); if (r < minR) { minR = r; at = i * T.spacing; }
  for (let j = i + 60; j < T.n && j < i + T.n - 60; j++) { const d = Math.hypot(T.px[i] - T.px[j], T.pz[i] - T.pz[j]); if (d < minSep) { minSep = d; sep = `${(i * T.spacing) | 0}/${(j * T.spacing) | 0}`; } }
}
console.log('length', T.length.toFixed(0), 'min radius', minR.toFixed(1), 'at', at.toFixed(0), 'closest stretches', minSep.toFixed(1), sep);
let m = '';
for (let d = 0; d < T.length; d += 20) m += `${d}:${(1 / Math.abs(T.curv[Math.round(d / T.spacing) % T.n]) | 0)} `;
console.log('radius by distance', m);
for (const skill of [0.6, 0.75, 0.9]) {
  const c = new CarSim(T), g = gridSlot(T, 0); c.reset(g.x, g.z, g.h);
  let t = 0, laps = 0, off = 0, flips = 0, air = 0, top = 0, wasF = false, maxY = 0; const times = []; let t0 = 0;
  while (t < 200 && laps < 4) {
    c.step(1 / 60, autopilot(T, c.idx, c.x, c.z, c.h, c.vf, skill, 0), null); t += 1 / 60;
    if (c.offroad) off++; if (c.air) air++; maxY = Math.max(maxY, c.y); top = Math.max(top, c.vf);
    if (c.flipT > 0 && !wasF) flips++; wasF = c.flipT > 0;
    if (Math.floor(c.prog) > laps) { laps++; times.push((t - t0).toFixed(1)); t0 = t; }
  }
  console.log('skill', skill, 'laps', times.join(' '), 'top', top.toFixed(1), 'grass s', (off / 60).toFixed(1), 'air s', (air / 60).toFixed(1), 'maxY', maxY.toFixed(1), 'flips', flips);
}
