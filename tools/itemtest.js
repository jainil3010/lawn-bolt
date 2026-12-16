// Checks what each power-up does to a car, on every track with every car, and that the things on the track
// move the same on the server (20 steps a second) and in a browser (60):  node tools/itemtest.js
import { CARS } from '../public/js/cars.js';
import { MAPS, trackFor } from '../public/js/maps.js';
import { CarSim } from '../public/js/physics.js';
import { autopilot, trackPoint, gapAt, toGap, nearest, RUN_UP } from '../public/js/trackcore.js';
import { ITEMS, SELF, RULES, rollItem, makeEnt, stepEnt, touches, aimBalloon, bumping, ahead } from '../public/js/items.js';
const REAL = process.env.REAL === '1';       // REAL=1: the four-tyre driving

const DT = 1 / 60; let bad = 0, n = 0;
const check = (ok, what) => { n++; if (!ok) { bad++; if (bad < 40) console.log('  FAIL', what); } };
const at = (T, car, m, v, lat = 0) => { const s = new CarSim(T, car.spec, REAL), i = m / T.spacing, p = trackPoint(T, i, lat); s.reset(p.x, p.z, p.h); s.vx = Math.sin(p.h) * v; s.vz = Math.cos(p.h) * v; return s; };
const drive = (T, s, car) => s.step(DT, autopilot(T, s.idx, s.x, s.z, s.h, s.vf, 0.7, 0, car.spec.ai), []);
const sane = s => [s.x, s.z, s.y, s.h, s.vx, s.vz, s.prog, s.pitch, s.roll].every(Number.isFinite) && Math.abs(s.lat) < 11;

// ---------- odds ----------
for (const id of Object.keys(ITEMS)) for (const k of ['front', 'back', 'color', 'name', 'tip']) check(ITEMS[id][k] !== undefined, `${id} has no ${k}`);
for (const total of [1, 2, 5, 8]) for (let rank = 1; rank <= total; rank++) {
  const got = {}; for (let i = 0; i < 6000; i++) { const id = rollItem(rank, total); got[id] = (got[id] || 0) + 1; }
  check(Object.keys(got).every(id => ITEMS[id]), 'unknown item rolled');
  if (rank === 1) check(!got.rocket && !got.swap && !got.drone && !got.cut, `the leader of ${total} got something meant for the back`);
  if (total > 1) check(Math.max(...Object.values(got)) < 6000 * 0.25, `one item comes up too often (place ${rank} of ${total})`);
  if (total === 8 && rank === 8) check(Object.keys(got).length >= 17, 'last place should be able to get nearly everything');
}
check(rollItem(1, 8, Math.random, id => id === 'swap') === 'swap', 'limiting the pool');

MAPS.forEach((M, mi) => {
  if (M.cfg.floor) return;      // open floors: see floortest.js
  const T = trackFor(mi), start = bad;
  let far = 0, wet = 0, flips = 0, runs = 0;
  for (const car of CARS) for (let m = 0; m < T.length; m += 37) {
    // ---------- rocket: from a standstill in the grass to flat out, anywhere on the lap ----------
    for (const [v, lat] of [[0, 8], [40, -3]]) {
      const s = at(T, car, m, v, lat); if (gapAt(T, s.idx)) continue;
      const p0 = s.prog; let flipped = false, over = 0, t = 0, jump = 0, px = s.x, pz = s.z, back = 0, pp = s.prog; s.apply('rocket');
      for (; t < 9; t += DT) {
        const was = s.rocketT > 0; drive(T, s, car); if (!was) over += DT; if (s.flipT > 0) flipped = true; if (over > 2.5) break;
        if (was) { jump = Math.max(jump, Math.hypot(s.x - px, s.z - pz)); back = Math.min(back, s.prog - pp); check(s.y > (gapAt(T, s.idx) ? 0 : -0.01), 'rocket under the road'); } px = s.x; pz = s.z; pp = s.prog;
      }
      runs++; far += (s.prog - p0) * T.length; if (s.respawns) wet++; if (flipped) flips++;
      check(sane(s), `${M.id} ${car.id} rocket from ${m}: not sane`); check(jump < 2.2, `${M.id} ${car.id} rocket from ${m}: jumps ${jump.toFixed(1)} in one step`); check(back > -1e-4, `${M.id} rocket goes backwards`);
      check(!s.respawns, `${M.id} ${car.id} rocket from ${m} at ${v}: ended in the water`); check(t < 8.9, `${M.id} ${car.id} rocket from ${m} never ends`);
    }
    // ---------- spring ----------
    { const s = at(T, car, m, 36, 0); if (!gapAt(T, s.idx) && toGap(T, s.idx) > 60) {
      const y0 = s.y; let top = 0, t = 0; s.apply('spring'); for (; t < 3; t += DT) { drive(T, s, car); top = Math.max(top, s.y - y0); if (t > 0.2 && !s.air) break; }
      check(top > 2.2 && top < 8, `${M.id} ${car.id} spring at ${m}: ${top.toFixed(1)} high`); check(sane(s) && t < 2.5, `${M.id} spring at ${m} lands`); } }
    // used anywhere on the run-up, or over the gap itself, it must get the car across
    if (m < 37) for (const g of T.gaps) for (let d = 110; d > -14; d -= 2) {
      const s = at(T, car, g.a - 140, 38); let used = false, over = false; for (let t = 0; t < 8; t += DT) { if (!used && s.idx * T.spacing > g.a - d) { used = true; s.apply('spring'); } drive(T, s, car); if (s.flipT > 0) over = true; if (s.respawns || s.idx * T.spacing > g.b + 60) break; }
      check(!s.respawns, `${car.id} spring ${d} before the gap: ended in the water`); check(!over, `${car.id} spring ${d} before the gap: tipped over`);
    }
    // ---------- being hit ----------
    for (const id of Object.keys(ITEMS)) if (!SELF.has(id) && id !== 'bubble') {
      const s = at(T, car, m, 36, 0); if (gapAt(T, s.idx)) continue; s.apply(id); for (let t = 0; t < 4; t += DT) drive(T, s, car);
      check(sane(s), `${M.id} ${car.id} hit by ${id} at ${m}: not sane`); check(!(s.flags() & (2 | 4 | 8 | 16 | 512)), `${id} never wears off`);
    }
  }
  // how much does each hit cost, on the first straight
  const cost = {}; { const run = id => { const s = at(T, CARS[0], 40, 36, 0); if (id) s.apply(id); for (let t = 0; t < 4; t += DT) drive(T, s, CARS[0]); return s.prog * T.length; }, clean = run(''); for (const id of Object.keys(ITEMS)) if (id !== 'bubble' && id !== 'swap' && id !== 'ghost') cost[id] = Math.round(run(id) - clean); }
  // ---------- swap: take any place from any other ----------
  for (let i = 0; i < 400; i++) {
    const a = at(T, CARS[i % 4], Math.random() * T.length, 30), b = at(T, CARS[(i + 1) % 4], Math.random() * T.length, 30); if (gapAt(T, a.idx) || gapAt(T, b.idx)) continue;
    b.prog += 2; const pb = b.prog; a.warp([b.x, b.z, b.h, b.vf, b.prog, b.y]);
    check(Math.abs(a.prog - pb) < 0.003, `swap progress ${a.prog} ${pb}`); drive(T, a, CARS[i % 4]); check(Math.abs(a.prog - pb) < 0.003 && Math.hypot(a.x - b.x, a.z - b.z) < 1.5 && Math.abs(a.y - b.y) < 1, 'swap lands in the right place');
  }
  // ---------- balls, drones and balloons: the server and a browser must agree ----------
  let worst = 0, dist = 0, reach = 0;
  for (let i = 0; i < 120; i++) {
    const m = i / 120 * T.length, p = trackPoint(T, m / T.spacing, (i % 7) - 3); if (gapAt(T, m / T.spacing)) continue;
    const msg = JSON.parse(JSON.stringify({ eid: 1, x: p.x, z: p.z, y: p.y, h: p.h + ((i % 5) - 2) * 0.2, s: m / T.spacing }));
    const a = makeEnt(T, 'ball', msg, 1), b = makeEnt(T, 'ball', msg, 1), s0 = a.s; let gone = 0, ls = a.s;
    for (let k = 0; k < 120; k++) { stepEnt(T, a, 0.05, []); for (let j = 0; j < 3; j++) stepEnt(T, b, DT, []); gone += ahead(T, ls, a.s); ls = a.s; worst = Math.max(worst, Math.hypot(a.x - b.x, a.z - b.z)); check(Math.abs(nearest(T, a.x, a.z, a.s, 12).lat) < 10.5 && a.y > -0.5, `${M.id} ball outside the walls`); }
    dist += gone / 120;
    const tgt = trackPoint(T, m / T.spacing + T.n * 0.4, 2), cars = [{ id: 5, x: tgt.x, z: tgt.z, s: m / T.spacing + T.n * 0.4 }], d = makeEnt(T, 'drone', { ...msg, target: 5 }, 1); let t = 0, ok = false;
    while (stepEnt(T, d, 0.05, cars)) { t += 0.05; if (d.hover >= RULES.droneHover) { ok = true; break; } } reach = Math.max(reach, t); check(ok && Math.hypot(d.x - tgt.x, d.z - tgt.z) < 3, `${M.id} drone from ${m.toFixed(0)} did not arrive`);
    const aim = aimBalloon(T, { s: m / T.spacing, lat: 0, v: 30 }, [{ s: m / T.spacing + 35 / T.spacing, lat: 2, v: 30 }]), w = makeEnt(T, 'balloon', { ...msg, ...aim }, 1), top = [w.y];
    for (let k = 0; k < 20; k++) { stepEnt(T, w, 0.05, []); top.push(w.y); } check(w.down && Math.hypot(w.x - aim.x1, w.z - aim.z1) < 0.01 && Math.max(...top) > w.y0 + 3, `${M.id} balloon`);
    const mb = makeEnt(T, 'marbles', msg, 1); mb.age = 2000; const on = trackPoint(T, m / T.spacing, 0); check(touches(mb, 9, on.x, on.z, mb.y), `${M.id} marbles at ${m.toFixed(0)} do not lie on the road`); check(!touches(mb, 9, on.x, on.z, mb.y + 2.5), 'marbles can be jumped');
  }
  check(worst < 1e-6, `${M.id} ball differs by ${worst} between server and browser`);
  console.log(`${M.name}: rocket goes ${(far / runs).toFixed(0)} on average (${flips} of ${runs} tipped over afterwards, ${wet} splashes) | ball gets ${(dist).toFixed(0)} forward | drone takes up to ${reach.toFixed(1)} s | ${bad - start} faults`);
  console.log('  distance won or lost after 4 s:', Object.entries(cost).map(([k, v]) => `${k} ${v > 0 ? '+' : ''}${v}`).join(', '));
});
check(bumping({ x: 0, z: 0, h: 0, y: 0 }, { x: 0, z: 4.2, y: 0 }) && bumping({ x: 0, z: 0, h: 0, y: 0 }, { x: 2.2, z: 0, y: 0 }) && !bumping({ x: 0, z: 0, h: 0, y: 0 }, { x: 4, z: 0, y: 0 }) && !bumping({ x: 0, z: 0, h: 0, y: 6 }, { x: 0, z: 2, y: 0 }), 'passing the bomb on');
console.log(bad ? `${bad} problems in ${n} checks` : `all ${n} checks passed`); process.exit(bad ? 1 : 0);
