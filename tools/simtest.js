// Headless check of every track with every car:  node tools/simtest.js [map id] [car id]
import { gridSlot, autopilot } from '../public/js/trackcore.js';
import { MAPS, trackFor } from '../public/js/maps.js';
import { CARS, TODAY } from '../public/js/cars.js';
import { CarSim } from '../public/js/physics.js';
const [onlyMap, onlyCar] = process.argv.slice(2);

function laps(T, spec, skill, lane = 0) {
  const c = new CarSim(T, spec), g = gridSlot(T, 0); c.reset(g.x, g.z, g.h);
  let t = 0, n = 0, off = 0, flips = 0, wet = 0, air = 0, top = 0, wasF = false, maxY = 0, t0 = 0; const times = [];
  while (t < Math.max(260, T.length / 6) && n < 4) {
    c.step(1 / 60, autopilot(T, c.idx, c.x, c.z, c.h, c.vf, skill, lane, spec.ai), null); t += 1 / 60;
    if (c.offroad) off++; if (c.air) air++; maxY = Math.max(maxY, c.y); top = Math.max(top, c.vf);
    if (c.flipT > 0 && !wasF) flips++; wasF = c.flipT > 0; wet = Math.max(wet, c.respawns);
    if (Math.floor(c.prog) > n) { n++; times.push((t - t0).toFixed(1)); t0 = t; }
  }
  return `laps ${times.join(' ')} top ${top.toFixed(1)} grass ${(off / 60).toFixed(1)}s air ${(air / 60).toFixed(1)}s maxY ${maxY.toFixed(1)} flips ${flips}${T.gaps.length ? ` splashes ${wet}` : ''}${n < 4 ? ' DID NOT FINISH' : ''}`;
}

MAPS.forEach((M, mi) => {
  if (M.cfg.floor || (onlyMap && M.id !== onlyMap)) return;      // open floors: see floortest.js
  const T = trackFor(mi);
  let minR = 1e9, at = 0, minSep = 1e9, sep = '', box = [1e9, -1e9, 1e9, -1e9];
  for (let i = 0; i < T.n; i++) {
    box = [Math.min(box[0], T.px[i]), Math.max(box[1], T.px[i]), Math.min(box[2], T.pz[i]), Math.max(box[3], T.pz[i])];
    const r = 1 / Math.max(1e-6, Math.abs(T.curv[i])); if (r < minR) { minR = r; at = i * T.spacing; }
    for (let j = i + 60; j < T.n && j < i + T.n - 60; j++) { const d = Math.hypot(T.px[i] - T.px[j], T.pz[i] - T.pz[j]); if (d < minSep) { minSep = d; sep = `${(i * T.spacing) | 0}/${(j * T.spacing) | 0}`; } }
  }
  console.log(`\n== ${M.name}: length ${T.length.toFixed(0)}, tightest bend ${minR.toFixed(1)} at ${at.toFixed(0)}, closest stretches ${minSep.toFixed(1)} at ${sep}, x ${box[0].toFixed(0)}..${box[1].toFixed(0)} z ${box[2].toFixed(0)}..${box[3].toFixed(0)}`);
  let m = ''; for (let d = 0; d < T.length; d += 20) m += `${d}:${(1 / Math.abs(T.curv[Math.round(d / T.spacing) % T.n]) | 0)} `;
  console.log('bend radius by distance', m);
  const list = [['(yardstick)', TODAY], ...CARS.map(c => [c.id, c.spec])];
  for (const [id, spec] of list) if (!onlyCar || id === onlyCar) for (const skill of [0.6, 0.75, 0.9]) console.log(id.padEnd(12), skill, laps(T, spec, skill, onlyCar ? 3 : 0));
});
