// Runs a whole race over the network with one driving client and 7 computer cars, then
// reports what the power-ups did:  node tools/racetest.js [map 0-6] [car 0-3] [items]   (starts its own server on port 3900)
// items: only these come out of the crates, for example  swap,bomb,rocket
process.env.PORT = process.env.PORT || '3900'; process.env.LB_TEST = '1';
const { started } = await import('../server.js');
const port = await started;
const WebSocket = (await import('ws')).default;
const { gridSlot, autopilot } = await import('../public/js/trackcore.js');
const { MAPS, trackFor } = await import('../public/js/maps.js');
const { CARS } = await import('../public/js/cars.js');
const map = Number(process.argv[2]) || 0, car = Number(process.argv[3]) || 0;
const { CarSim } = await import('../public/js/physics.js');
const { floorpilot } = await import('../public/js/floor.js');
const { Crowd } = await import('../public/js/crowd.js');
const { Traffic } = await import('../public/js/traffic.js');
const { ITEMS, SELF, cratePositions, crateAt, lapSpot, makeEnt, stepEnt, touches } = await import('../public/js/items.js');
const REAL = process.env.REAL === '1';       // REAL=1: the four-tyre driving
const T = trackFor(map), crates = cratePositions(T), sim = new CarSim(T, CARS[car].spec, REAL);
const ws = new WebSocket(`ws://localhost:${port}`);
const send = o => ws.send(JSON.stringify(o));
const only = process.argv[4] ? process.argv[4].split(',') : null;
if (T.floor) sim.crowd = new Crowd(T);
if (T.floor?.plan.lanes) sim.traffic = new Traffic(T.floor.plan);
const mem = {}, n = {}, inc = k => { n[k] = (n[k] || 0) + 1; };
const cars = new Map(), faults = [], fault = w => faults.push(w), swaps = [], moved = new Map(); let uses = 0;
let id, racing = false, laps = 2, item = null, itemT = 0, simT = 1, t = 0, t0 = 0, done = false; const upAt = crates.map(() => 0), ents = new Map(), pos = new Map();
ws.on('open', () => send({ t: 'join', room: '', name: 'Check', color: 0, car, map }));
ws.on('message', d => {
  const m = JSON.parse(d);
  if (m.t === 'welcome') id = m.id;
  if (m.t === 'room') { if (m.map !== map || m.players.find(p => p.id === id)?.car !== car) { console.log('WRONG map or car', m.map); process.exit(1); } for (const p of m.players) cars.set(p.name, CARS[p.car].id); }
  if (m.t === 'room' && m.state === 'lobby' && !racing) {
    if (m.bots !== 7) send({ t: 'bots', n: 7 }); else if (m.laps !== laps) send({ t: 'laps', laps }); else { racing = true; if (only) send({ t: 'give', only }); send({ t: 'start' }); send({ t: 'crate', i: 0 }); }
  }
  if (m.t === 'countdown') { const g = gridSlot(T, m.grid.indexOf(id)); sim.reset(g.x, g.z, g.h); }
  if (m.t === 'go') { t0 = Date.now(); t = t0; setInterval(tick, 50); }
  if (m.t === 'snap') for (const s of m.s) { const q = moved.get(s[0]); if (q) { moved.delete(s[0]); if (Math.hypot(q[0] - s[1], q[1] - s[2]) > 14) fault('a swapped car was seen in its old place'); } pos.set(s[0], { id: s[0], x: s[1], z: s[2], s: lapSpot(T, s[6]) }); }
  if (m.t === 'crate') { inc('crate'); upAt[m.i] = Date.now() + m.ms; if (m.n !== (ITEMS[m.item].uses || 1)) fault('uses of ' + m.item); if (m.id === id) { item = m.item; uses = m.n; itemT = Date.now(); } }
  if (m.t === 'keep') { inc('kept: ' + m.why); item = m.item; uses = m.n; itemT = Date.now(); }
  if (m.t === 'use') {
    inc('use ' + m.item); if (m.eid) ents.set(m.eid, makeEnt(T, m.item, m, m.id)); if (m.id === id && SELF.has(m.item)) sim.apply(m.item);
    if (m.item === 'swap') { inc(m.at ? 'swapped' : 'swap blocked'); if (m.at && m.at[id]) { inc('client swapped'); const was = sim.prog; sim.warp(m.at[id]); send({ t: 'warped' }); swaps.push([+was.toFixed(3), +sim.prog.toFixed(3)]); } for (const k in m.at || {}) if (+k !== id) moved.set(+k, m.at[k]); }
  }
  if (m.t === 'gone') { inc('gone'); ents.delete(m.eid); }
  if (m.t === 'bomb') { inc('bomb passed on'); const e = ents.get(m.eid); if (e) e.on = m.on; }
  if (m.t === 'boom') { inc('boom'); ents.delete(m.eid); }
  if (m.t === 'hit') { inc((m.blocked ? 'blocked ' : 'hit ') + m.item); ents.delete(m.eid); if (m.id === id) inc('client was hit'); if (m.by === id && m.id !== id) inc('client hit others'); if (m.id === id && !m.blocked) sim.apply(m.item); }
  if (m.t === 'results' && m.done && !done) {
    done = true; console.log(MAPS[map].name + ':', m.list.map(r => `${r.place}. ${r.name} (${cars.get(r.name)}) ${r.time === null ? 'DNF' : (r.time / 1000).toFixed(1)}`).join(' | ')); console.log(n);
    const missing = Object.keys(ITEMS).filter(k => !n['use ' + k]); console.log(missing.length ? 'never used: ' + missing : 'every item was used'); if (swaps.length) console.log('client swaps (lap before, after)', swaps.join(' | ')); console.log(faults.length ? 'FAULTS ' + [...new Set(faults)].join(', ') : 'no faults'); process.exit(faults.length ? 1 : 0);
  }
});
let fin = false, lastHit = 0;
function tick() {
  const now = Date.now();
  while (t < now) {
    t += 1000 / 60; simT += 1000 / 60;
    if (sim.traffic) sim.traffic.move((t - t0) / 1000);
    if (sim.crowd) sim.crowd.move((t - t0) / 1000, 1 / 60, [...pos.values()].map(c => ({ x: c.x, z: c.z, vx: 0, vz: 0, y: 0 })).concat({ x: sim.x, z: sim.z, vx: sim.vx, vz: sim.vz, y: sim.y }));
    sim.step(1 / 60, T.floor ? floorpilot(T, sim, { skill: 0.6, ai: sim.spec.ai, crowd: sim.crowd, traffic: sim.traffic, mem }) : autopilot(T, sim.idx, sim.x, sim.z, sim.h, sim.vf, 0.6, 1.5, sim.spec.ai), null);
    for (const e of ents.values()) { if (!stepEnt(T, e, 1 / 60, [...pos.values(), { id, x: sim.x, z: sim.z }])) ents.delete(e.eid); if (!(sim.flags() & 384) && touches(e, id, sim.x, sim.z, sim.y) && now - lastHit > 300) { lastHit = now; send({ t: 'hit', eid: e.eid }); } }
    if (!item && !fin) { const c = crateAt(crates, i => now > upAt[i], sim.x, sim.z, sim.y); if (c >= 0) { upAt[c] = now + 500; send({ t: 'crate', i: c }); } }
  }
  if (item && now - itemT > 1200) { if (--uses > 0) { itemT = now; send({ t: 'use' }); } else { item = null; send({ t: 'use' }); send({ t: 'use' }); } }      // the second one must be ignored
  send({ t: 's', d: [sim.x, sim.z, sim.h, sim.vf, sim.steer, sim.prog, simT, sim.y, sim.pitch, sim.roll, sim.flags()] });
  if (!fin && sim.prog >= laps) { fin = true; send({ t: 'finish', time: now - t0, best: 30000 }); }
}
setTimeout(() => { console.log('timed out', n); process.exit(1); }, 290000);
