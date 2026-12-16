// Checks the open floor (the mall):  node tools/floortest.js
// The way round, the gates, every car in both ways of driving, careless drivers against the walls, and the people.
import { gridSlot, trackPoint } from '../public/js/trackcore.js';
import { MAPS, trackFor } from '../public/js/maps.js';
import { CARS } from '../public/js/cars.js';
import { CarSim } from '../public/js/physics.js';
import { Crowd, makePeople } from '../public/js/crowd.js';
import { Traffic } from '../public/js/traffic.js';
import { floorpilot } from '../public/js/floor.js';
import { cratePositions, makeEnt, stepEnt, touches, aimBalloon, RULES } from '../public/js/items.js';

let bad = 0, n = 0; const ok = (c, what) => { n++; if (!c) { bad++; if (bad < 40) console.log('  BAD ', what); } };
const say = (...a) => console.log(' ', ...a), bench = f => { const t = performance.now(); f(); return (performance.now() - t).toFixed(0) + ' ms'; };

MAPS.forEach((M, mi) => {
  if (!M.cfg.floor || (process.env.MAP && +process.env.MAP !== mi)) return;
  const T = trackFor(mi), F = T.floor; console.log(`== ${M.name}: lap ${T.length.toFixed(0)}, ${F.solids.length} solid things, ${F.gates.length} gates`);
  say('working out the way round:', bench(() => F.prepare()));

  // --- the middle line and the crates stand clear
  let least = 99, where = '';
  for (let i = 0; i < T.n; i++) { const t = F.touch(T.px[i], T.pz[i], 10); if (t && 10 - t.deep < least) { least = 10 - t.deep; where = `${T.px[i].toFixed(0)},${T.pz[i].toFixed(0)} ${t.solid.kind}`; } }
  say('room beside the middle line: at least', least === 99 ? '10' : least.toFixed(1) + ' at ' + where); ok(least > 7.4, 'the middle line is too close to ' + where);
  for (const c of cratePositions(T)) { const t = F.touch(c.x, c.z, 2.6); ok(!t, `crate ${c.i} in a ${t?.solid.kind} at ${c.x.toFixed(0)},${c.z.toFixed(0)}`); ok(!F.ramp(c.x, c.z), `crate ${c.i} on a ramp`); }
  for (let i = 0; i < 8; i++) { const g = gridSlot(T, i); ok(!F.touch(g.x, g.z, 3.5), 'grid place ' + i); }

  // --- gates
  say('gates at', F.gates.map(g => (g.at * T.length).toFixed(0)).join(' '));
  F.gates.forEach((g, k) => { ok(g.at >= 0 && g.len > 0.02, 'gate ' + k + ' is not on the line'); for (const e of [-1, 1]) ok(F.touch(g.x + g.fz * e * (g.half + 1), g.z - g.fx * e * (g.half + 1), 2), `gate ${k} does not reach the wall`); });
  // with gate k walled off, the only way on to the next gate is all the way round the other side
  F.gates.forEach((g, k) => {
    const next = F.gates[(k + 1) % F.gates.length], seen = new Uint8Array(F.nx * F.nz), q = [[Math.round((g.x - g.fx * 8 + F.X) / F.cell), Math.round((g.z - g.fz * 8 + F.Z) / F.cell), 0]]; let found = null; seen[q[0][1] * F.nx + q[0][0]] = 1;
    while (q.length && !found) {
      const [a, b, d] = q.shift();
      for (const [p, r] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const i = a + p, j = b + r, id = j * F.nx + i; if (i < 0 || j < 0 || i >= F.nx || j >= F.nz || seen[id] || F.clear[id] < 1.8) continue;
        const x = i * F.cell - F.X, z = j * F.cell - F.Z; if (Math.abs(F.past(g, x, z)) <= F.cell * 0.75 && Math.abs(F.across(g, x, z)) < g.half + F.cell) continue;
        seen[id] = 1; if (Math.abs(F.past(next, x, z)) <= F.cell * 0.75 && Math.abs(F.across(next, x, z)) < next.half) { found = d * F.cell; break; } q.push([i, j, d + 1]);
      }
    }
    const through = F.away((k + 1) % F.gates.length, g.x + g.fx * 4, g.z + g.fz * 4); ok(!found || found > through * 1.4, `gate ${k} can be skipped: ${found} round it, ${through.toFixed(0)} through it`);
  });

  // progress never jumps as you follow the line, and means the same as the place on the line
  let last = null, jump = 0, off = 0, gate = 0, lapNo = -1, from = trackPoint(T, -20);
  for (let s = -20; s < T.n * 1.2; s += 0.5) {
    const p = trackPoint(T, s); if (F.through(gate, from.x, from.z, p.x, p.z)) { if (!gate) lapNo++; gate = (gate + 1) % F.gates.length; } from = p;
    const g = lapNo + F.share(gate, p.x, p.z); if (last !== null) jump = Math.max(jump, Math.abs(g - last)); off = Math.max(off, Math.abs(g - s / T.n)); last = g; ok(F.nextGate(g) === gate, 'nextGate at ' + s);
  }
  say(`progress: biggest step ${(jump * T.length).toFixed(1)}, furthest from the line ${(off * T.length).toFixed(0)}`); ok(jump * T.length < 45, 'progress jumps'); ok(off * T.length < 95, 'progress strays');

  // --- driving
  // keys: only full left, full right, full gas and full brake, as on a keyboard or a phone
  const fingers = (i, s) => { const a = Math.abs(i.steer); if (a > 0.3) s.k = Math.sign(i.steer); else if (a < 0.12 || Math.sign(i.steer) !== s.k) s.k = 0; return { steer: s.k || 0, throttle: i.throttle > 0.3 ? 1 : 0, brake: i.brake > 0.3 ? 1 : 0 }; };
  const drive = (car, real, shy, withPeople, keys = false, skill = 0.72) => {
    const c = new CarSim(T, car.spec, real), g = gridSlot(T, 0), crowd = withPeople ? new Crowd(T) : null, traffic = withPeople && F.plan.lanes ? new Traffic(F.plan) : null, mem = {}, times = []; c.reset(g.x, g.z, g.h); c.crowd = crowd; c.traffic = traffic;
    let t = 0, laps = 0, t0 = 0, flips = 0, wf = false, walls = 0, ww = 0;
    while (t < 330 && laps < 3) {
      if (crowd) crowd.move(t, 1 / 60, [{ x: c.x, z: c.z, vx: c.vx, vz: c.vz, y: c.y }]);
      if (traffic) traffic.move(t);
      let inp = floorpilot(T, c, { skill, shy, ai: car.spec.ai, crowd, traffic, mem }); if (keys) inp = fingers(inp, mem); c.step(1 / 60, inp, null); t += 1 / 60;
      if (c.flipT > 0 && !wf) flips++; wf = c.flipT > 0; if (c.wallHit > ww) walls++; ww = c.wallHit;
      if (Math.floor(c.prog) > laps) { laps++; times.push(t - t0); t0 = t; }
    }
    return { done: laps >= 3, time: times.length > 1 ? (times[1] + (times[2] ?? times[1])) / 2 : NaN, flips, walls, ouch: c.ouch, crash: c.crash, back: c.respawns, at: [c.x | 0, c.z | 0, c.gate] };
  };
  const tell = r => `${r.done ? r.time.toFixed(1) : 'DNF at ' + r.at}${r.walls ? ` knocks ${r.walls}` : ''}${r.flips ? ` flips ${r.flips}` : ''}${r.ouch ? ` people ${r.ouch}` : ''}${r.crash ? ` traffic ${r.crash}` : ''}${r.back ? ` put back ${r.back}` : ''}`;
  for (const car of CARS) {
    const a = drive(car, false, true, false), b = drive(car, false, false, false), c = drive(car, true, true, false), d = drive(car, false, true, true), e = drive(car, true, false, true), f = drive(car, true, false, true, true), h = drive(car, false, false, true, true);
    say(car.id.padEnd(8), 'easy', tell(a), '| short cuts', tell(b), '| real', tell(c), '| easy with people', tell(d), '| real, short cuts, people', tell(e)); say('         with keys, short cuts and people: real', tell(f), '| easy', tell(h));
    for (const r of [a, b, c, d, e, f, h]) ok(r.done && r.back <= (F.plan.lanes ? 1 : 0) && r.flips <= (F.plan.lanes ? 6 : 3), car.id + ' ' + tell(r));
    if (F.plan.doors) ok(b.time < a.time, 'the short cut is no shorter'); ok(c.time < a.time * 1.12 && c.time > a.time * 0.8, 'real is too slow or too fast');
  }

  // --- careless drivers: whatever they do, nobody ends up inside or behind a wall
  let deepest = 0, odd = 0, backs = 0, bumped = 0, under = 0, longest = 0, crashes = 0, seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 24; k++) {
    const car = CARS[k % 4], c = new CarSim(T, car.spec, k % 2 === 0), g = gridSlot(T, k % 8), crowd = new Crowd(T), traffic = F.plan.lanes ? new Traffic(F.plan) : null; c.reset(g.x, g.z, g.h); c.crowd = crowd; c.traffic = traffic; let inp = { steer: 0, throttle: 1, brake: 0 };
    for (let s = 0; s < 60 * 45; s++) {
      if (s % 25 === 0) inp = { steer: Math.round(rnd() * 2 - 1), throttle: rnd() < 0.85 ? 1 : 0, brake: rnd() < 0.12 ? 1 : 0 };
      if (rnd() < 0.002) c.apply(['turbo', 'spring', 'rocket', 'dart', 'grease', 'marbles', 'balloon', 'pulse'][Math.floor(rnd() * 8)]);
      if (traffic) { traffic.move(s / 60 + k * 7); if (c.softT <= 0 && c.ghostT <= 0 && c.rocketT <= 0) { const t = traffic.hit(c.x, c.z, 0.01, c.y); under = t ? under + 1 : 0; longest = Math.max(longest, under); } }
      if (s % 3 === 0) crowd.move(s / 60, 0.05, [{ x: c.x, z: c.z, vx: c.vx, vz: c.vz, y: c.y }]);
      c.step(1 / 60, inp, null); if (![c.x, c.z, c.h, c.y, c.vx, c.vz, c.prog].every(Number.isFinite)) { odd++; break; }
      if (Math.abs(c.x) > F.X || Math.abs(c.z) > F.Z) odd++; if (c.rocketT <= 0) { const t = F.touch(c.x, c.z, 0.01, c.y); if (t) deepest = Math.max(deepest, t.deep); }
    }
    backs += c.respawns; bumped += c.ouch; crashes += c.crash;
  }
  say(`careless drivers: deepest inside something ${deepest.toFixed(2)}, put back ${backs} times, bumped into ${bumped} people${F.plan.lanes ? `, hit by traffic ${crashes} times, longest inside a vehicle ${longest} steps` : ''}`); ok(longest < 30, 'stuck inside a vehicle'); ok(odd === 0, 'left the building or broke the sums ' + odd); ok(deepest < 1, 'drove into something');

  // --- power-ups
  const rand = (a, b) => a + rnd() * (b - a), spot = () => { const s = rnd() * T.n, p = trackPoint(T, s, rand(-6, 6)); return { ...p, s }; };
  let hits = 0, out = 0, shots = 300, drones = 0, slowest = 0, wetIn = 0, stops = 0;
  for (let k = 0; k < shots; k++) {
    const a = spot(), gate = F.nextGate(a.s / T.n), s = F.share(gate, a.x, a.z) * T.n, q = trackPoint(T, a.s + rand(12, 24), rand(-5, 5)), car = { id: 2, x: q.x, z: q.z, s: a.s };
    const d = makeEnt(T, 'dart', { eid: 1, x: a.x, z: a.z, h: a.h, s, y: 0 }, 1); let hit = false; for (let i = 0; i < 300 && stepEnt(T, d, 1 / 60, [car]); i++) { if (Math.abs(d.x) > F.X || Math.abs(d.z) > F.Z) out++; if (touches(d, 2, car.x, car.z, 0)) { hit = true; break; } } if (hit) hits++;
    const b = makeEnt(T, 'ball', { eid: 2, x: a.x, z: a.z, h: rnd() * 6.28, s, y: 0 }, 1); while (stepEnt(T, b, 1 / 60, [])) { if (Math.abs(b.x) > F.X || Math.abs(b.z) > F.Z || F.touch(b.x, b.z, 0.2, 1)) { out++; break; } }
    const e = spot(), g = F.free(e.x + rand(-60, 60), e.z + rand(-60, 60)), far = { id: 3, x: g[0], z: g[1], s: e.s }, dr = makeEnt(T, 'drone', { eid: 3, x: a.x, z: a.z, h: a.h, s, target: 3 }, 1); let t = 0; while (stepEnt(T, dr, 1 / 20, [far]) && dr.hover < RULES.droneHover) t += 1 / 20; if (dr.hover >= RULES.droneHover) drones++; slowest = Math.max(slowest, t);
    const aim = aimBalloon(T, { x: a.x, z: a.z, h: a.h + rand(-1, 1), v: 30 }, [{ x: q.x, z: q.z, h: q.h, v: 10 }], rnd); if (F.touch(aim.x1, aim.z1, 0.3)) wetIn++;
  }
  say(`dart hits the car ahead ${hits} of ${shots}, drone arrives ${drones} of ${shots} (slowest ${slowest.toFixed(1)} s)`); ok(hits > shots * 0.85, 'darts miss'); ok(out === 0, 'something flew out of the building ' + out); ok(drones === shots, 'drones get lost'); ok(wetIn < 4, 'balloons land inside things ' + wetIn);
  let gained = 0, tipped = 0, tries = 0;
  for (const car of CARS) for (const real of [false, true]) for (let s = 0; s < T.n; s += 17) {
    const c = new CarSim(T, car.spec, real), p = trackPoint(T, s, rand(-6, 6)), side = F.free(p.x + rand(-40, 40), p.z + rand(-40, 40)), at = rnd() < 0.5 ? [p.x, p.z] : side, w = F.nextGate(s / T.n); c.reset(at[0], at[1], p.h); c.gate = w; c.lapN = 0; c.place(); const gw = F.gates[w]; if (F.past(gw, c.x, c.z) > 0 && F.past(gw, c.x, c.z) < 90 && Math.abs(F.across(gw, c.x, c.z)) < 90 || F.past(F.gates[(w + F.gates.length - 1) % F.gates.length], c.x, c.z) < 0 && Math.hypot(c.x - F.gates[(w + F.gates.length - 1) % F.gates.length].x, c.z - F.gates[(w + F.gates.length - 1) % F.gates.length].z) < 90) continue; const was = c.prog; c.apply('rocket'); tries++;
    let last = c.prog, back = 0; while (c.rocketT > 0) { c.step(1 / 60, { steer: 0, throttle: 1, brake: 0 }, null); back = Math.min(back, c.prog - last); last = c.prog; } gained += (c.prog - was) * T.length;
    if (F.touch(c.x, c.z, 1)) stops++; let flip = false; for (let i = 0; i < 60; i++) { c.step(1 / 60, { steer: 0, throttle: 0, brake: 0 }, null); if (c.flipT > 0) flip = true; } if (flip) tipped++; ok(c.prog > was + 0.04, `rocket from ${s} went nowhere: ${((c.prog - was) * T.length).toFixed(0)}`); ok(back > -0.03, 'rocket went back');
  }
  say(`rocket goes ${(gained / tries).toFixed(0)} on average, ${tipped} of ${tries} tipped over afterwards`); ok(stops === 0, 'rocket ends inside something ' + stops); ok(tipped < tries * 0.05, 'rocket landings tip over');

  // --- going the wrong way: the clock runs and puts you back
  for (const real of [false, true]) {
    const c = new CarSim(T, CARS[0].spec, real), p = trackPoint(T, T.n * 0.3), w = F.nextGate(0.3); c.reset(p.x, p.z, p.h + Math.PI); c.gate = w; c.lapN = 0; let t = 0;
    while (t < 25 && !c.respawns) { const d = Math.atan2(Math.sin(F.way(w, c.x, c.z) + Math.PI - c.h), Math.cos(F.way(w, c.x, c.z) + Math.PI - c.h)); c.step(1 / 60, { steer: Math.max(-1, Math.min(1, d * 2)), throttle: c.vf < 20 ? 1 : 0, brake: 0 }, null); t += 1 / 60; }
    ok(c.respawns === 1 && t > 6 && Math.cos(c.h - F.way(w, c.x, c.z)) > 0.9, `wrong way: put back after ${t.toFixed(1)} s`); say(`wrong way, ${real ? 'real' : 'easy'}: put back after ${t.toFixed(1)} s`);
  }

  // --- traffic: drives clear of everything that stands still and of each other, and the same on every computer
  if (F.plan.lanes) {
    const J = new Traffic(F.plan), K = new Traffic(F.plan), num = {}; J.cars.forEach(c => { num[c.kind] = (num[c.kind] || 0) + 1; }); say('traffic:', J.cars.length, JSON.stringify(num));
    let inSolid = 0, met = 0, ped = 0, near = 99, jerk = 0, at = '', who = ''; const crates = cratePositions(T), hitCrate = new Set(), folk = new Crowd(T), last = J.cars.map(c => [c.x, c.z]);
    const corners = c => { const o = []; for (const a of [-1, -0.5, 0, 0.5, 1]) for (const b of [-1, 1]) { const f = a * c.T.L / 2, s = b * c.T.W / 2; o.push([c.x + c.sin * f + c.cos * s, c.z + c.cos * f - c.sin * s]); } return o; };
    for (let t = -4; t < 180; t += 0.2) {
      J.move(t); folk.move(t, 0.2, []);
      J.cars.forEach((c, i) => {
        if (t > -4) jerk = Math.max(jerk, Math.hypot(c.x - last[i][0], c.z - last[i][1])); last[i] = [c.x, c.z];
        for (const [x, z] of corners(c)) { const q = F.touch(x, z, 1.5); if (q) { inSolid++; at = `${c.kind} ${q.solid.kind} ${x | 0},${z | 0}`; } for (const o of J.cars) if (o !== c && Math.abs(o.x - x) < 80 && Math.abs(o.z - z) < 80) { const dx = x - o.x, dz = z - o.z; if (Math.abs(dx * o.sin + dz * o.cos) < o.T.L / 2 && Math.abs(dx * o.cos - dz * o.sin) < o.T.W / 2) { met++; who = `${c.kind} ${o.kind} ${x | 0},${z | 0} lanes ${c.lane},${o.lane}`; } } }
      });
      for (const p of folk.people) if (!p.sit && J.room(p.x, p.z, 4) < 1.5) { ped++; at = `person ${p.x | 0},${p.z | 0}`; }
      if (t < 1) for (let i = 0; i < 8; i++) { const g = gridSlot(T, i); near = Math.min(near, J.room(g.x, g.z, 40)); }
      for (const c of crates) if (J.room(c.x, c.z, 4) < 1) hitCrate.add(c.i);
    }
    for (let t = 0; t < 90; t += 1 / 3) K.move(t * 1.7); K.move(179.8); J.move(179.8); ok(J.cars.every((c, i) => c.x === K.cars[i].x && c.z === K.cars[i].z), 'two computers have different traffic');
    say(`vehicles near things ${inSolid}, each other ${met}, people ${ped}; nearest to the grid ${near.toFixed(0)}; crates in a lane: ${[...hitCrate].join(' ') || 'none'}`); ok(!inSolid, 'a vehicle drives into ' + at); ok(!met, 'vehicles drive through each other ' + who); ok(!ped, 'traffic on the footpath ' + at); ok(near > 4, 'traffic on the grid'); ok(jerk < 8, 'a vehicle jumps ' + jerk); ok(hitCrate.size < crates.length * 0.25, 'too many crates in the traffic');
    // squeezed, run over from behind, or standing in the way: the car always gets free
    let worst = 0; for (let k = 0; k < 40; k++) { const c = new CarSim(T, CARS[k % 4].spec, k % 2 > 0), v = J.cars[(k * 7) % J.cars.length]; J.move(k * 3); const ahead = v.T.L / 2 + 3; c.reset(v.x + v.sin * ahead, v.z + v.cos * ahead, v.h + (k % 3)); c.traffic = J; let inside = 0; for (let i = 0; i < 480; i++) { J.move(k * 3 + i / 60); c.step(1 / 60, { steer: 0, throttle: 0, brake: 0 }, null); if (c.softT <= 0 && J.hit(c.x, c.z, 0.01, c.y)) inside++; } worst = Math.max(worst, inside); } ok(worst < 25, 'a standing car gets stuck in a vehicle ' + worst);
  }

  // --- people
  let made = new Crowd(T); say('people:', bench(() => makePeople(T)), made.people.length, 'of them,', made.people.filter(p => p.sit).length, 'sitting'); const other = new Crowd(T);
  let inside = 0, apart = 0, grid = 0, what = '';
  for (let t = -4; t < 240; t += 0.25) {
    made.move(t, 0.25, []);
    for (const p of made.people) { const q = p.sit ? null : F.touch(p.x, p.z, 1.5); if (q) { inside++; what = `${q.solid.kind} ${p.x | 0},${p.z | 0}`; } if (t < 2.5) for (let i = 0; i < 8; i++) { const g = gridSlot(T, i); if (Math.hypot(g.x - p.x, g.z - p.z) < 5) grid++; } }
  }
  other.move(239.75, 0.25, []); made.people.forEach((p, i) => { apart = Math.max(apart, Math.hypot(p.x - other.people[i].x, p.z - other.people[i].z)); });
  ok(inside === 0, `people walked into things ${inside} times: ${what}`); ok(apart < 0.01, 'two computers have different people'); ok(grid === 0, 'people on the grid'); ok(made.people.length > 100, 'too few people: ' + made.people.length);
});
console.log(bad ? `${bad} of ${n} checks failed` : `all ${n} checks passed`); process.exitCode = bad ? 1 : 0;
