// Checks every gap on every track with every car:  node tools/jumptest.js
// A flat-out car must clear it, also from a standstill after being put back. A slow one must get wet and come back.
import { CARS } from '../public/js/cars.js';
import { MAPS, trackFor } from '../public/js/maps.js';
import { CarSim } from '../public/js/physics.js';
import { autopilot, trackPoint, gapAt, safeSpot, RUN_UP } from '../public/js/trackcore.js';
const REAL = process.env.REAL === '1';       // REAL=1: the four-tyre driving

const DT = 1 / 60; let bad = 0, n = 0;
const check = (ok, what) => { n++; if (!ok) { bad++; console.log('  FAIL', what); } };
MAPS.forEach((M, mi) => {
  if (M.cfg.floor) return;      // open floors: see floortest.js
  const T = trackFor(mi);
  for (const g of T.gaps) {
    console.log(`== ${M.name}: gap of ${(g.b - g.a).toFixed(1)} at ${g.a.toFixed(0)}`);
    const go = (car, from, v, lane, drive) => {
      const s = new CarSim(T, car.spec, REAL), i = from / T.spacing, p = trackPoint(T, i, lane); s.reset(p.x, p.z, p.h); s.vx = Math.sin(p.h) * v; s.vz = Math.cos(p.h) * v;
      let land = null, lipV = 0, flips = 0, wasF = false, t = 0;
      for (; t < 14; t += DT) {
        const inp = autopilot(T, s.idx, s.x, s.z, s.h, s.vf, 0.8, lane, car.spec.ai); if (drive) drive(s, inp);
        const over = !!gapAt(T, s.idx), air = s.air; if (!over && s.idx * T.spacing < g.a) lipV = s.vf;
        s.step(DT, inp, []); if (s.flipT > 0 && !wasF) flips++; wasF = s.flipT > 0;
        if (land === null && air && !s.air && s.idx * T.spacing > g.b) land = s.idx * T.spacing - g.b;
        if (s.respawns || s.idx * T.spacing > g.b + 90) break;
      }
      return { s, land, lipV, flips, t, wet: s.respawns };
    };
    for (const car of CARS) {
      const start = safeSpot(T, (g.a + g.b) / 2 / T.spacing) * T.spacing, say = (what, r) => console.log(`  ${car.id.padEnd(8)} ${what.padEnd(28)} ${r.wet ? 'SPLASH' : `lands ${r.land === null ? '?' : r.land.toFixed(1)} past the edge`}, ${r.lipV.toFixed(0)} at the lip${r.flips ? `, flips ${r.flips}` : ''}`);
      let r = go(car, start, 0, 0); say('from the respawn point', r); check(!r.wet && !r.flips && r.land > 1, `${car.id} respawn`);
      r = go(car, start, 0, 0, s => { s.boostT = 0; }); say('respawn, beside the strip', r); check(!r.flips, `${car.id} beside the strip flips`);
      r = go(car, g.a - 110, 38, 0); say('flat out on the strip', r); check(!r.wet && !r.flips, `${car.id} flat out`);
      r = go(car, g.a - 110, 38, 0, s => { s.boostT = 0; }); say('flat out beside the strip', r); check(!r.wet && !r.flips, `${car.id} flat out beside the strip`);
      r = go(car, g.a - 110, 45, 0, s => { s.boostT = 1; }); say('with a Turbo Cell', r); check(!r.wet && !r.flips, `${car.id} turbo`);
      r = go(car, g.a - 110, 45, 0, s => { s.slowT = 1; }); say('slowed by a Pulse Ring', r);
      r = go(car, g.a - 110, 16, 0, (s, i) => { s.boostT = 0; if (s.vf > 16) i.throttle = 0; i.brake = 0; }); say('creeping', r); check(r.wet === 1 && Math.abs(r.s.idx * T.spacing - start) < 2 && r.s.y > 0 && r.t < 9, `${car.id} creeping should splash and go back to the run-up`);
    }
  }
  // put back from anywhere on the lap: always on the road, never in a gap
  const s = new CarSim(T, CARS[0].spec, REAL);
  for (let i = 0; i < T.n; i += 3) { const p = trackPoint(T, i, 0); s.reset(p.x, p.z, p.h); s.idx = i; s.recover(); check(!gapAt(T, s.idx) && s.y >= 0, `put back at ${(i * T.spacing).toFixed(0)}`); }
});
console.log(bad ? `${bad} problems in ${n} checks` : `all ${n} checks passed`); process.exit(bad ? 1 : 0);
