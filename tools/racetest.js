// Runs a whole race over the network with one driving client and 7 computer cars, then
// reports what the power-ups did:  node tools/racetest.js [map 0-3] [car 0-3]   (starts its own server on port 3900)
process.env.PORT = '3900';
const { started } = await import('../server.js');
const port = await started;
const WebSocket = (await import('ws')).default;
const { gridSlot, autopilot } = await import('../public/js/trackcore.js');
const { MAPS, trackFor } = await import('../public/js/maps.js');
const { CARS } = await import('../public/js/cars.js');
const map = Number(process.argv[2]) || 0, car = Number(process.argv[3]) || 0;
const { CarSim } = await import('../public/js/physics.js');
const { ITEMS, cratePositions, crateAt, makeDart, floorAt, stepDart, touches } = await import('../public/js/items.js');
const T = trackFor(map), crates = cratePositions(T), sim = new CarSim(T, CARS[car].spec);
const ws = new WebSocket(`ws://localhost:${port}`);
const send = o => ws.send(JSON.stringify(o));
const n = {}, inc = k => { n[k] = (n[k] || 0) + 1; };
const cars = new Map();
let id, racing = false, laps = 2, item = null, itemT = 0, simT = 1, t = 0, t0 = 0, done = false; const upAt = crates.map(() => 0), ents = new Map(), pos = new Map();
ws.on('open', () => send({ t: 'join', room: '', name: 'Check', color: 0, car, map }));
ws.on('message', d => {
  const m = JSON.parse(d);
  if (m.t === 'welcome') id = m.id;
  if (m.t === 'room') { if (m.map !== map || m.players.find(p => p.id === id)?.car !== car) { console.log('WRONG map or car', m.map); process.exit(1); } for (const p of m.players) cars.set(p.name, CARS[p.car].id); }
  if (m.t === 'room' && m.state === 'lobby' && !racing) {
    if (m.bots !== 7) send({ t: 'bots', n: 7 }); else if (m.laps !== laps) send({ t: 'laps', laps }); else { racing = true; send({ t: 'start' }); send({ t: 'crate', i: 0 }); }
  }
  if (m.t === 'countdown') { const g = gridSlot(T, m.grid.indexOf(id)); sim.reset(g.x, g.z, g.h); }
  if (m.t === 'go') { t0 = Date.now(); t = t0; setInterval(tick, 50); }
  if (m.t === 'snap') for (const s of m.s) pos.set(s[0], { id: s[0], x: s[1], z: s[2] });
  if (m.t === 'crate') { inc('crate'); upAt[m.i] = Date.now() + m.ms; if (m.id === id) { item = m.item; itemT = Date.now(); } }
  if (m.t === 'use') { inc('use ' + m.item); if (m.item === 'dart') ents.set(m.eid, makeDart(T, m.eid, m.id, m.x, m.z)); if (m.item === 'grease') ents.set(m.eid, { eid: m.eid, kind: 'grease', owner: m.id, x: m.x, y: floorAt(T, m.x, m.z), z: m.z, age: 0 }); if (m.id === id && m.item === 'turbo') sim.apply('turbo'); }
  if (m.t === 'hit') { inc((m.blocked ? 'blocked ' : 'hit ') + m.item); ents.delete(m.eid); if (m.id === id) inc('client was hit'); if (m.by === id && m.id !== id) inc('client hit others'); if (m.id === id && !m.blocked) sim.apply(m.item); }
  if (m.t === 'results' && m.done && !done) {
    done = true; console.log(MAPS[map].name + ':', m.list.map(r => `${r.place}. ${r.name} (${cars.get(r.name)}) ${r.time === null ? 'DNF' : (r.time / 1000).toFixed(1)}`).join(' | ')); console.log(n);
    const missing = Object.keys(ITEMS).filter(k => !n['use ' + k]); console.log(missing.length ? 'never used: ' + missing : 'every item was used'); process.exit(0);
  }
});
let fin = false, lastHit = 0;
function tick() {
  const now = Date.now();
  while (t < now) {
    t += 1000 / 60; simT += 1000 / 60;
    sim.step(1 / 60, autopilot(T, sim.idx, sim.x, sim.z, sim.h, sim.vf, 0.6, 1.5, sim.spec.ai), null);
    for (const e of ents.values()) { if (e.kind === 'dart') { if (!stepDart(T, e, 1 / 60, [...pos.values(), { id, x: sim.x, z: sim.z }])) ents.delete(e.eid); } else e.age += 16.7; if (touches(e, id, sim.x, sim.z, sim.y) && now - lastHit > 300) { lastHit = now; send({ t: 'hit', eid: e.eid }); } }
    if (!item && !fin) { const c = crateAt(crates, i => now > upAt[i], sim.x, sim.z, sim.y); if (c >= 0) { upAt[c] = now + 500; send({ t: 'crate', i: c }); } }
  }
  if (item && now - itemT > 1200) { item = null; send({ t: 'use' }); send({ t: 'use' }); }      // the second one must be ignored
  send({ t: 's', d: [sim.x, sim.z, sim.h, sim.vf, sim.steer, sim.prog, simT, sim.y, sim.pitch, sim.roll, sim.flags()] });
  if (!fin && sim.prog >= laps) { fin = true; send({ t: 'finish', time: now - t0, best: 30000 }); }
}
setTimeout(() => { console.log('timed out', n); process.exit(1); }, 230000);
