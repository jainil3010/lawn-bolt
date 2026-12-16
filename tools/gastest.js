// Automatic gas (phones), every car on every map:  node tools/gastest.js
// The same thumbs drive twice: full left, full right, full brake. Once they also press GAS themselves, once the gas is automatic.
// A third run never brakes at all, as a beginner would.
import { gridSlot, autopilot } from '../public/js/trackcore.js';
import { MAPS, trackFor } from '../public/js/maps.js';
import { CARS } from '../public/js/cars.js';
import { CarSim } from '../public/js/physics.js';
import { floorpilot } from '../public/js/floor.js';
import { Crowd } from '../public/js/crowd.js';
import { Traffic } from '../public/js/traffic.js';
import { autoGas } from '../public/js/autogas.js';
let bad = 0, sum = [0, 0, 0];
const thumbs = (i, st) => { const a = Math.abs(i.steer); if (a > 0.3) st.steer = Math.sign(i.steer); else if (a < 0.12 || Math.sign(i.steer) !== st.steer) st.steer = 0; return { steer: st.steer || 0, throttle: i.throttle > 0.3 ? 1 : 0, brake: i.brake > 0.3 ? 1 : 0 }; };
function run(T, spec, real, how, late = 0) {
  const c = new CarSim(T, spec, real), g = gridSlot(T, 0); c.reset(g.x, g.z, g.h); if (T.floor) { c.crowd = new Crowd(T); if (T.floor.plan.lanes) c.traffic = new Traffic(T.floor.plan); }
  const st = {}, mem = {}; let t = 0, flips = 0, was = false, odd = false;
  while (t < 300 && c.prog < 2) {
    if (c.traffic) c.traffic.move(t + late); if (c.crowd) c.crowd.move(t + late, 1 / 60, [{ x: c.x, z: c.z, vx: c.vx, vz: c.vz, y: c.y }]);
    const i = thumbs(T.floor ? floorpilot(T, c, { skill: 0.7, ai: spec.ai, crowd: c.crowd, traffic: c.traffic, mem }) : autopilot(T, c.idx, c.x, c.z, c.h, c.vf, 0.7, 0, spec.ai), st);
    if (how === 'lazy' && !(mem.back > 0)) i.brake = 0;
    if (how !== 'own') i.throttle = autoGas(i, c);
    c.step(1 / 60, i, null); t += 1 / 60; if (c.flipT > 0 && !was) flips++; was = c.flipT > 0;
    if (![c.x, c.z, c.h, c.y, c.vx, c.vz].every(Number.isFinite)) { odd = true; break; }
  }
  return { t, flips, wet: c.respawns, done: c.prog >= 2 && !odd };
}
MAPS.forEach((M, mi) => {
  const T = trackFor(mi); console.log('== ' + M.name);
  const say = x => `${x.done ? x.t.toFixed(1) : 'DNF'}${x.flips ? ` flips ${x.flips}` : ''}${x.wet ? ` put back ${x.wet}` : ''}`;
  for (const car of CARS) for (const real of [false, true]) {
    // among people and traffic a lap is partly luck: add up three starts at different moments
    const r = ['own', 'auto', 'lazy'].map(h => (T.floor ? [0, 31, 67] : [0]).map(late => run(T, car.spec, real, h, late)).reduce((a, b) => ({ t: a.t + b.t, flips: a.flips + b.flips, wet: a.wet + b.wet, done: a.done && b.done }))), [own, auto, lazy] = r; r.forEach((x, k) => { sum[k] += x.t; });
    const ok = auto.done && lazy.done && auto.t < own.t * 1.12 && auto.flips <= own.flips + (T.floor ? 3 : 1); if (!ok) bad++;
    console.log(`${ok ? '  ok ' : '  BAD'} ${car.id.padEnd(8)} ${real ? 'real' : 'easy'}  own gas ${say(own)} | automatic ${say(auto)} | automatic, never brakes ${say(lazy)}`);
  }
});
console.log(sum.map(x => x.toFixed(0)).join(' / '), bad ? `${bad} to look at` : 'automatic gas works with every car on every map'); process.exitCode = bad ? 1 : 0;
