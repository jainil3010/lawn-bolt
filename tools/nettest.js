// Three scripted players with a slow connection try every power-up on each other:  node tools/nettest.js
// (starts its own server on port 3920). It checks who is hit, who is not, and that nobody is seen in two places.
process.env.PORT = process.env.PORT || '3920'; process.env.LB_TEST = '1';
const { started } = await import('../server.js');
const port = await started;
const WebSocket = (await import('ws')).default;
const { trackFor } = await import('../public/js/maps.js');
const { trackPoint } = await import('../public/js/trackcore.js');
const { ITEMS, RULES, makeEnt, stepEnt, touches } = await import('../public/js/items.js');
const MAP = 3, T = trackFor(MAP), LAG = 90;         // LAG: milliseconds each way
let bad = 0, n = 0; const check = (ok, what) => { n++; console.log(ok ? '  ok  ' : '  FAIL', what); if (!ok) bad++; };
const wait = ms => new Promise(r => setTimeout(r, ms));

class Player {
  constructor(name) { this.name = name; this.got = []; this.seen = new Map(); this.prog = 0; this.lat = 0; this.v = 0; this.flags = 0; this.y = 0; this.t = 1; this.item = null; this.ents = new Map(); }
  join(room) { return new Promise(ok => { this.ws = new WebSocket(`ws://localhost:${port}`); this.ws.on('open', () => this.send({ t: 'join', room, name: this.name, color: 0, car: 0, map: MAP }));
    this.ws.on('message', d => setTimeout(() => this.hear(JSON.parse(d), ok), LAG)); }); }
  send(m) { const s = JSON.stringify(m); setTimeout(() => this.ws.readyState === 1 && this.ws.send(s), LAG); }
  hear(m, ok) {
    if (m.t === 'welcome') this.id = m.id; if (m.t === 'room') { this.room = m; if (ok) ok(); }
    if (m.t === 'snap') { for (const s of m.s) { const l = this.seen.get(s[0]) || []; l.push({ x: s[1], z: s[2], at: Date.now() }); this.seen.set(s[0], l); } return; }
    if (m.t === 'keep') this.item = m.item; if (m.t === 'use' && m.id === this.id && !(ITEMS[m.item].uses)) this.item = null;
    if (m.t === 'use' && m.eid) this.ents.set(m.eid, makeEnt(T, m.item, m, m.id)); if (m.eid && (m.t === 'hit' || m.t === 'gone' || m.t === 'boom')) this.ents.delete(m.eid);
    if (m.t === 'use' && m.at && m.at[this.id]) { this.prog = m.at[this.id][4]; this.v = m.at[this.id][3]; this.lat = 0; this.send({ t: 'warped' }); }
    this.got.push(m);
  }
  state() { const p = trackPoint(T, this.prog * T.n, this.lat); return [p.x, p.z, p.h, this.v, 0, this.prog, this.t, p.y + this.y, 0, 0, this.flags]; }
  tick() { this.t += 50; this.prog += this.v * 0.05 / T.length; this.send({ t: 's', d: this.state() });
    for (const e of this.ents.values()) { if (!stepEnt(T, e, 0.05, [])) this.ents.delete(e.eid); else { const s = this.state(); if (touches(e, this.id, s[0], s[1], s[7]) && !(this.flags & 384)) this.send({ t: 'hit', eid: e.eid }); } } }
  last(t, f = () => true) { return [...this.got].reverse().find(m => m.t === t && f(m)); }
}
const [A, B, C] = ['Ann', 'Bob', 'Cat'].map(x => new Player(x)), all = [A, B, C];
await A.join(''); await B.join(A.room.code); await C.join(A.room.code);
A.send({ t: 'bots', n: 0 }); A.send({ t: 'laps', laps: 9 }); await wait(300); A.send({ t: 'start' }); await wait(4600);
setInterval(() => all.forEach(p => p.tick()), 50);
// Put everyone somewhere (metres along the track), forget what was heard, hand out an item and use it.
const set = async (a, b, c, o = {}) => { [a, b, c].forEach((m, i) => Object.assign(all[i], { prog: m / T.length, v: 0, lat: 0, flags: 0, y: 0 }, o[all[i].name] || {})); await wait(2900); all.forEach(p => { p.got = []; p.seen.clear(); }); };
const use = async (p, item, ms = 450) => { p.send({ t: 'give', item }); p.send({ t: 'use' }); await wait(ms + LAG * 2); };
const hitBy = (p, item) => p.last('hit', m => m.id === p.id && m.item === item);

console.log('Swap'); await set(100, 180, 320, { Ann: { v: 20 }, Bob: { v: 30 } }); const a0 = A.prog, b0 = B.prog; await use(A, 'swap', 600);
let u = A.last('use'); check(u && u.at && u.at[A.id] && u.at[B.id], 'Ann swaps with Bob, the next car ahead');
check(A.prog > B.prog && A.prog > b0 && B.prog < a0 + 0.03, `progress is traded (Ann ${a0.toFixed(3)} to ${A.prog.toFixed(3)}, Bob ${b0.toFixed(3)} to ${B.prog.toFixed(3)})`);
{ const seen = (C.seen.get(A.id) || []); let hops = 0; for (let i = 1; i < seen.length; i++) if (Math.hypot(seen[i].x - seen[i - 1].x, seen[i].z - seen[i - 1].z) > 20) hops++; check(hops === 1, `Cat sees Ann jump once, not back and forth (${hops})`); }
await set(100, 180, 320, { Bob: { y: 3, flags: 32 } }); await use(A, 'swap'); check(A.last('keep')?.why && A.item === 'swap' && !A.last('use'), 'no swap with a car in the air; Ann keeps it');
await set(100, 180, 320); B.send({ t: 'give', item: 'bubble' }); B.send({ t: 'use' }); await wait(300); await use(A, 'swap'); check(hitBy(B, 'swap')?.blocked && !A.last('use', m => m.item === 'swap')?.at, 'a Bubble Guard stops a swap');
await set(400, 180, 320); await use(A, 'swap'); check(A.item === 'bubble', 'a swap in first place turns into a Bubble Guard');

console.log('Ghost and rocket'); await set(100, 112, 320, { Bob: { flags: 128 } }); await use(A, 'pulse'); check(!hitBy(B, 'pulse'), 'a ghost is not hit');
await set(100, 112, 320, { Bob: { flags: 256, y: 3 } }); await use(A, 'jammer'); check(!hitBy(B, 'jammer'), 'a rocket is not hit');
await set(100, 112, 320); await use(A, 'pulse'); check(hitBy(B, 'pulse') && !hitBy(C, 'pulse'), 'the same pulse hits a normal car nearby, not one far away');

console.log('Power Cut and Drone'); await set(100, 180, 320); await use(A, 'cut'); check(hitBy(B, 'cut') && hitBy(C, 'cut') && !hitBy(A, 'cut'), 'every car ahead, not yourself');
await set(100, 180, 320); await use(A, 'drone', 4600); check(hitBy(C, 'drone') && !hitBy(B, 'drone'), 'the drone takes the leader');
await set(100, 180, 320); A.send({ t: 'give', item: 'drone' }); A.send({ t: 'use' }); await wait(1500); C.flags = 128; await wait(3300); check(!hitBy(C, 'drone') && A.last('gone'), 'a ghosted leader escapes it');

console.log('Ticking Bomb'); await set(100, 110, 320); await use(A, 'bomb', 100); check(A.last('use')?.on === B.id, 'it sticks to the nearest car');
await wait(900); B.prog = 316 / T.length; await wait(1200); check(A.last('bomb')?.on === C.id, 'Bob bumps Cat and the bomb moves over'); B.prog = 250 / T.length; await wait(5200);
check(A.last('boom') && hitBy(C, 'bomb') && !hitBy(B, 'bomb') && C.last('hit').by === A.id, 'it goes off on Cat, Ann gets the credit');
await set(100, 110, 320); await use(A, 'bomb', 100); B.prog = 100 / T.length; A.prog = 101.5 / T.length; A.y = 8; await wait(1500); check(!A.last('bomb'), 'no passing it to a car on a bridge above'); A.y = 0; await wait(6500);

console.log('Traps and throws'); await set(130, 60, 320); await use(A, 'marbles'); const road = p => { B.prog = p / T.length; }; road(124); await wait(500); check(hitBy(B, 'marbles') && B.ents.size === 1, 'marbles trip Bob and stay on the road');
await set(230, 60, 320); await use(A, 'fake'); road(225.5); await wait(500); check(hitBy(B, 'fake') && B.last('hit').eid, 'the fake crate goes off and is used up');
await set(100, 140, 320); A.send({ t: 'give', item: 'balloon' }); A.send({ t: 'use' }); await wait(1300); check(hitBy(B, 'balloon'), 'a water balloon finds the car ahead'); A.send({ t: 'use' }); A.send({ t: 'use' }); A.send({ t: 'use' }); await wait(700); check(A.got.filter(m => m.t === 'use' && m.item === 'balloon').length === 3, 'three balloons, not four');
await set(100, 150, 320); await use(A, 'ball', 1600); check(hitBy(B, 'ball'), 'the ball rolls into the car ahead');
await set(100, 150, 320); await use(A, 'ball', 100); check(!hitBy(A, 'ball'), 'and not into you when you throw it');

console.log('Leaving with the bomb'); await set(100, 110, 320); await use(A, 'bomb', 100); B.ws.close(); await wait(600); check(A.last('gone'), 'the bomb goes when its car leaves');
console.log(bad ? `${bad} problems in ${n} checks` : `all ${n} checks passed`); process.exit(bad ? 1 : 0);
