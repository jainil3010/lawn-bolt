// Checks the wrong-way countdown with every car on every track:  node tools/wrongway.js
import { CARS } from '../public/js/cars.js';
import { MAPS, trackFor } from '../public/js/maps.js';
import { CarSim } from '../public/js/physics.js';
import { autopilot, trackPoint } from '../public/js/trackcore.js';
const REAL = process.env.REAL === '1';       // REAL=1: the four-tyre driving

const DT = 1 / 60, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
let bad = 0;
const check = (ok, what) => { if (!ok) { bad++; console.log('  FAIL', what); } };
MAPS.forEach((m, mi) => CARS.forEach(car => {
  if (m.cfg.floor) return;      // open floors: see floortest.js
  const T = trackFor(mi), who = `${m.name} / ${car.name}`, off = s => Math.abs(wrap(s.h - T.heading[Math.round(s.idx) % T.n]));
  const start = flip => { const s = new CarSim(T, car.spec, REAL), p = trackPoint(T, T.n * 0.1, 0); s.reset(p.x, p.z, p.h + (flip ? Math.PI : 0)); return s; };
  const backwards = s => { const want = T.heading[(Math.round(s.idx) - 12 + T.n) % T.n] + Math.PI; return { steer: Math.max(-1, Math.min(1, wrap(want - s.h) * 3)), throttle: s.vf < 16 ? 1 : 0, brake: 0 }; };
  const run = (s, secs, drive) => { for (let t = 0; t < secs; t += DT) { s.step(DT, drive(s, t), []); if (s.respawns) return t; } return -1; };
  let s = start(true), t = run(s, 12, backwards);
  check(t > 5.5 && t < 7.5, `${who}: driving backwards, put back after ${t.toFixed(1)} s`); check(off(s) < 0.2 && !s.wrongOn, `${who}: faces the right way afterwards`);
  s = start(true); t = run(s, 12, () => ({ steer: 0, throttle: 0, brake: 0 })); check(t > 5.5 && t < 6.2, `${who}: parked backwards, put back after ${t.toFixed(1)} s`);
  s = start(true); run(s, 4, backwards); check(s.wrongOn && s.wrongLeft < 2.5, `${who}: countdown is running after 4 s`);
  { const p = trackPoint(T, s.idx, 0); s.h = p.h; s.vx = s.vz = 0; run(s, 1.5, q => autopilot(T, q.idx, q.x, q.z, q.h, q.vf, 0.7, 0, car.spec.ai)); } check(!s.wrongOn && s.wrongLeft === 5 && !s.respawns, `${who}: turning round stops and resets the countdown`);
  s = start(false); run(s, 1.2, () => ({ steer: 0, throttle: 0, brake: 1 })); check(!s.wrongOn, `${who}: a short reverse gives no warning`);
  s = start(false); t = run(s, 75, q => autopilot(T, q.idx, q.x, q.z, q.h, q.vf, 0.8, 0, car.spec.ai)); check(t < 0 && !s.wrongOn && s.prog > 1, `${who}: normal laps never set it off`);
}));
console.log(bad ? `${bad} problems` : 'wrong-way countdown works for every car on every track'); process.exit(bad ? 1 : 0);
