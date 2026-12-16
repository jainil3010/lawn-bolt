// Real driving, every car on every track:  node tools/realtest.js [map] [car]
// Two drivers: the computer's smooth hand, and "fingers": only full left, full right, full gas, full brake, as on keys and phone buttons.
import { gridSlot, autopilot, trackPoint } from '../public/js/trackcore.js';
import { MAPS, trackFor } from '../public/js/maps.js';
import { CARS } from '../public/js/cars.js';
import { CarSim } from '../public/js/physics.js';
const [onlyMap, onlyCar] = process.argv.slice(2);
let bad = 0;
const fingers = (i, s) => { const on = s.k || (s.k = { steer: 0 }); const a = Math.abs(i.steer); if (a > 0.3) on.steer = Math.sign(i.steer); else if (a < 0.12 || Math.sign(i.steer) !== on.steer) on.steer = 0; return { ...i, steer: on.steer, throttle: i.throttle > 0.3 ? 1 : 0, brake: i.brake > 0.3 ? 1 : 0 }; };
function run(T, spec, real, hand, skill) {
  const c = new CarSim(T, spec, real), g = gridSlot(T, 0); c.reset(g.x, g.z, g.h); const st = {}, times = [];
  let t = 0, n = 0, t0 = 0, flips = 0, wasF = false, spins = 0, spun = false, off = 0, hits = 0, wasW = 0, odd = false;
  while (t < Math.max(200, T.length / 8) && n < 3) {
    let i = autopilot(T, c.idx, c.x, c.z, c.h, c.vf, skill, 0, spec.ai); if (hand === 'fingers') i = fingers(i, st);
    c.step(1 / 60, i, null); t += 1 / 60;
    if (![c.x, c.z, c.h, c.vx, c.vz, c.y].every(Number.isFinite)) { odd = true; break; }
    if (c.flipT > 0 && !wasF) flips++; wasF = c.flipT > 0; if (c.offroad) off++; if (c.wallHit > wasW) hits++; wasW = c.wallHit;
    const along = Math.cos(c.h - T.heading[Math.round(c.idx + T.n) % T.n]); if (along < 0 && !spun && c.flipT <= 0) { spins++; spun = true; } if (along > 0.7) spun = false;
    if (Math.floor(c.prog) > n) { n++; times.push(t - t0); t0 = t; }
  }
  return { times, flips, spins, off: off / 60, hits, wet: c.respawns, done: n >= 3 && !odd, odd };
}
const avg = r => (r.times.length > 1 ? (r.times[1] + (r.times[2] || r.times[1])) / 2 : NaN);
MAPS.forEach((M, mi) => {
  if (M.cfg.floor || (onlyMap && String(mi) !== onlyMap)) return; const T = trackFor(mi); console.log('== ' + M.name);
  for (const car of CARS) {
    if (onlyCar && onlyCar !== car.id) continue;
    const easy = run(T, car.spec, false, 'smooth', 0.75), smooth = run(T, car.spec, true, 'smooth', 0.75), keys = run(T, car.spec, true, 'fingers', 0.7), keysEasy = run(T, car.spec, false, 'fingers', 0.7);
    const say = r => `${r.done ? avg(r).toFixed(1) : 'DNF'}${r.spins ? ` spins ${r.spins}` : ''}${r.flips ? ` flips ${r.flips}` : ''}${r.hits ? ` walls ${r.hits}` : ''}${r.off > 0.5 ? ` grass ${r.off.toFixed(1)}s` : ''}${r.wet ? ` splash ${r.wet}` : ''}`;
    const ok = smooth.done && keys.done && avg(smooth) < avg(easy) * 1.1 && avg(keys) < avg(keysEasy) * 1.12 && keys.spins <= 1 && smooth.spins === 0 && keys.flips <= keysEasy.flips + 1; if (!ok) bad++;
    console.log(`${ok ? '  ok  ' : '  BAD '} ${car.id.padEnd(8)} easy ${say(easy)} | real ${say(smooth)} | keys easy ${say(keysEasy)} | keys real ${say(keys)}`);
  }
});
console.log(bad ? bad + ' to look at' : 'real driving works with every car on every track'); process.exitCode = bad ? 1 : 0;
