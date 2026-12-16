// Power-up rules shared by the browser, the server and the computer drivers.
// Pure logic: no three.js and no network code in here.
import { trackPoint, nearest, groundAt, gapAt, roadY } from './trackcore.js';

// front / back: how likely the leader and the last car are to get it (cars in between get something in between).
// late: only for cars in the back part of the field. uses: how often you can press the button. alone: also makes sense with nobody else racing.
// verb: "Ann <verb> Bob" in the list of hits. tip: shown next to the name when you pick it up.
export const ITEMS = {
  turbo:   { name: 'Turbo Cell',    color: '#35c8ff', verb: '',             front: 1,   back: 3,   alone: 1, tip: 'Two seconds of extra speed' },
  triple:  { name: 'Triple Turbo',  color: '#4f8dff', verb: '',             front: 0.4, back: 3,   alone: 1, uses: 3, tip: 'Three short boosts' },
  spring:  { name: 'Spring',        color: '#ff9d3c', verb: '',             front: 2,   back: 1,   alone: 1, tip: 'Jump over cars and traps' },
  rocket:  { name: 'Rocket Ride',   color: '#ff5a3c', verb: '',             front: 0,   back: 5,   late: 1, tip: 'Flies you along the track' },
  grease:  { name: 'Grease Puddle', color: '#b58a3c', verb: 'greased',      front: 3,   back: 0.5, tip: 'Drops behind you' },
  marbles: { name: 'Marbles',       color: '#7be0d2', verb: 'tripped up',   front: 3,   back: 0.4, tip: 'Spill across the road behind you' },
  fake:    { name: 'Fake Crate',    color: '#ff6b6b', verb: 'fooled',       front: 3,   back: 0.4, tip: 'Drops behind you, then goes bang' },
  dart:    { name: 'Zap Dart',      color: '#ffe14a', verb: 'zapped',       front: 0.8, back: 2.5, tip: 'Hits the next car ahead' },
  ball:    { name: 'Bouncy Ball',   color: '#ff7ad9', verb: 'bowled over',  front: 1,   back: 2,   tip: 'Bounces off the walls' },
  balloon: { name: 'Water Balloons', color: '#5cc3ff', verb: 'soaked',      front: 1,   back: 2,   uses: 3, tip: 'Throw three. The road gets slippery' },
  bomb:    { name: 'Ticking Bomb',  color: '#ff8a3c', verb: 'blew up',      front: 0.6, back: 1.6, one: 1, tip: 'Sticks to the nearest car' },
  drone:   { name: 'Drone',         color: '#ff4d5e', verb: 'droned',       front: 0,   back: 2,   one: 1, tip: 'Flies to 1st place' },
  cut:     { name: 'Power Cut',     color: '#c9b6ff', verb: 'switched off', front: 0,   back: 1.8, tip: 'Slows every car ahead' },
  jammer:  { name: 'Signal Jammer', color: '#ff5fa2', verb: 'jammed',       front: 0.5, back: 2,   tip: 'Scrambles the car ahead' },
  pulse:   { name: 'Pulse Ring',    color: '#a678ff', verb: 'pulsed',       front: 1.3, back: 1.2, tip: 'Slows every car near you' },
  swap:    { name: 'Swap',          color: '#b6ff5c', verb: 'swapped with', front: 0,   back: 1.8, tip: 'Trade places with the car ahead' },
  ghost:   { name: 'Ghost',         color: '#e8f1ff', verb: '',             front: 1.6, back: 1,   tip: 'Nobody can see or hit you' },
  bubble:  { name: 'Bubble Guard',  color: '#6dffb8', verb: '',             front: 3.5, back: 0.6, tip: 'Blocks the next hit' },
};
// Items that only do something to your own car (see CarSim.apply)
export const SELF = new Set(['turbo', 'triple', 'spring', 'rocket', 'ghost']);

export const RULES = {
  crateRespawnMs: 6000,
  crateRadius: 2.5,
  puddleRadius: 2.4,
  puddleMs: 25000,
  dartSpeed: 66,
  dartMs: 4500,
  dartRadius: 2.3,
  pulseRadius: 30,
  bubbleMs: 8000,
  immuneMs: 2500,        // after a hit you cannot be hit again for this long
  ballSpeed: 58, ballMs: 8000, ballRadius: 2.5,
  marblesMs: 22000, marblesHalf: 4.8, marblesWide: 8.5, marblesDeep: 1.9, marblesHits: 3,     // how far they spread to each side and along the road; gone after this many cars
  fakeMs: 30000, fakeRadius: 2.4,
  balloonFlyMs: 750, wetMs: 11000, wetRadius: 3, burstRadius: 3.6,
  droneSpeed: 92, droneMs: 26000, droneHover: 1.4,      // it hangs over the leader this long (seconds) before it strikes
  fuseMs: 7000, bombRadius: 6.5, bombKeepMs: 700, bombBackMs: 1800,         // you hold a bomb at least this long; you cannot hand it straight back
  ghostMs: 5000, rocketMs: 3600,
};

// Crates stand in rows across the track.
export function cratePositions(track) {
  const out = [];
  for (const m of track.cfg.crateRows) {
    for (const lat of track.cfg.crateLats || [-4.4, -1.5, 1.5, 4.4]) {
      const s = m / track.spacing, p = trackPoint(track, s, lat);
      out.push({ i: out.length, s, lat, x: p.x, y: p.y, z: p.z });
    }
  }
  return out;
}

export function crateAt(crates, up, x, z, y) {
  for (const c of crates) if (Math.abs(y - c.y) <= 3 && up(c.i) && Math.hypot(c.x - x, c.z - z) < RULES.crateRadius) return c.i;
  return -1;
}

// Leaders get defensive items, cars at the back get attacks and speed. allow: says which items may come up.
export function rollItem(rank, total, rnd = Math.random, allow = () => true) {
  const k = total > 1 ? (rank - 1) / (total - 1) : 0.5;
  const w = Object.entries(ITEMS).filter(([id, t]) => allow(id) && (total > 1 || t.alone)).map(([id, t]) => [id, t.late ? t.back * Math.max(0, k * 2 - 1) : t.front + (t.back - t.front) * k]);
  let r = rnd() * w.reduce((a, e) => a + e[1], 0);
  for (const [id, v] of w) { r -= v; if (v > 0 && r <= 0) return id; }
  return w.length ? w[0][0] : 'turbo';
}

// Height of whatever lies under a point: where a puddle comes to rest.
export function floorAt(track, x, z) { if (track.floor) return track.floor.height(x, z); const n = nearest(track, x, z); return groundAt(track, n.s, n.lat); }

// Road height for something that flies or rolls: straight on across a gap, and over ramps.
const rideY = (track, s, lat) => (gapAt(track, s) ? roadY(track, s) : groundAt(track, s, lat));
const wrapS = (track, s) => ((s % track.n) + track.n) % track.n;
// Where a car is round the lap, as a sample number, from its progress. Tells two stretches apart that run close together.
export const lapSpot = (track, prog) => wrapS(track, prog * track.n);
// Distance along the track from a to b, + is ahead, the short way round.
export const ahead = (track, a, b) => { let d = wrapS(track, b - a); if (d > track.n / 2) d -= track.n; return d * track.spacing; };

// ---------- things on and above the track ----------
// The server and every browser make and move these with the same code, from the same message:
// m: { eid, x, z, h, s (lap spot of the thrower), ... }.
export function makeEnt(track, kind, m, owner) {
  const e = { eid: m.eid, kind, owner, age: 0, x: m.x, y: 0, z: m.z, h: m.h || 0 };
  if (track.floor) return placeOnFloor(track, kind, m, e);
  const n = nearest(track, m.x, m.z, m.s ?? -1, 30);
  if (kind === 'dart') { e.s = n.s + 4 / track.spacing; e.lat = n.lat; placeDart(track, e); }
  else if (kind === 'ball') { e.s = n.s; e.vx = Math.sin(e.h) * RULES.ballSpeed; e.vz = Math.cos(e.h) * RULES.ballSpeed; e.y = rideY(track, n.s, n.lat); e.bounces = 0; }
  else if (kind === 'drone') { e.s = n.s; e.lat = n.lat; e.target = m.target; e.hover = 0; e.y = roadY(track, n.s) + 3; }
  else if (kind === 'bomb') { e.on = m.on; e.from = owner; e.heldMs = 0; }
  else if (kind === 'balloon') {
    Object.assign(e, { x0: m.x, y0: m.y + 1.5, z0: m.z, x1: m.x1, z1: m.z1, down: false });
    const q = nearest(track, m.x1, m.z1, m.s1 ?? -1, 30); e.y1 = groundAt(track, q.s, q.lat); e.y = e.y0;
  } else if (kind === 'marbles') {
    const p = trackPoint(track, n.s, Math.max(-1.5, Math.min(1.5, n.lat))); e.x = p.x; e.z = p.z; e.h = p.h; e.y = groundAt(track, n.s, 0); e.hits = 0;
  } else e.y = groundAt(track, n.s, n.lat);                            // grease, fake
  return e;
}

// The same things on an open floor, where there is no road to follow: e.gate is the gate they go to next.
function placeOnFloor(track, kind, m, e) {
  const F = track.floor; e.s = m.s ?? 0; e.gate = F.nextGate(e.s / track.n); e.y = F.height(e.x, e.z);
  if (kind === 'dart') { e.x += Math.sin(e.h) * 4; e.z += Math.cos(e.h) * 4; if (F.touch(e.x, e.z, 0.7, 1)) { e.x = m.x; e.z = m.z; } }
  else if (kind === 'ball') { e.vx = Math.sin(e.h) * RULES.ballSpeed; e.vz = Math.cos(e.h) * RULES.ballSpeed; e.bounces = 0; if (F.touch(e.x, e.z, 1.1, 1)) { e.x = m.x - Math.sin(e.h) * 4; e.z = m.z - Math.cos(e.h) * 4; } }
  else if (kind === 'drone') { e.lat = 0; e.s = nearest(track, e.x, e.z, e.s, 45).s; e.target = m.target; e.hover = 0; e.y = 3; }
  else if (kind === 'bomb') { e.on = m.on; e.from = e.owner; e.heldMs = 0; }
  else if (kind === 'balloon') { Object.assign(e, { x0: m.x, y0: m.y + 1.5, z0: m.z, x1: m.x1, z1: m.z1, down: false }); e.y1 = F.height(m.x1, m.z1); e.y = e.y0; }
  else if (kind === 'marbles') { e.hits = 0; e.half = RULES.marblesWide; }              // nothing to stop them: they roll far on the tiles
  return e;
}
const passGate = (F, e, x, z) => { if (F.through(e.gate, x, z, e.x, e.z)) e.gate = (e.gate + 1) % F.gates.length; };
const turnTo = (h, to, most) => h + Math.max(-most, Math.min(most, Math.atan2(Math.sin(to - h), Math.cos(to - h))));

// A dart on an open floor: follows the way to the next gate, and turns towards a car it can see in front of it.
function dartOnFloor(track, d, dt, cars) {
  const F = track.floor; d.age += dt * 1000; let near = 60, want = F.way(d.gate, d.x, d.z);
  for (const c of cars) {
    if (c.id === d.owner) continue;
    const dx = c.x - d.x, dz = c.z - d.z, r = Math.hypot(dx, dz);
    if (r >= near || (dx * Math.sin(d.h) + dz * Math.cos(d.h)) / (r || 1) < 0.6 || F.ray(d.x, d.z, c.x, c.z, 0.3, 1) < 0.97) continue;
    near = r; want = Math.atan2(dx, dz);
  }
  d.h = turnTo(d.h, want, 4.2 * dt); const x = d.x, z = d.z, go = RULES.dartSpeed * dt; d.x += Math.sin(d.h) * go; d.z += Math.cos(d.h) * go;
  const t = F.touch(d.x, d.z, 0.7, 1);
  if (t) {                                           // skims along a wall, breaks when it hits one head-on
    d.x += t.nx * t.deep; d.z += t.nz * t.deep; if (Math.sin(d.h) * t.nx + Math.cos(d.h) * t.nz < -0.75) return false;
    const side = Math.atan2(t.nz, -t.nx); d.h = turnTo(d.h, Math.cos(side - d.h) < 0 ? side + Math.PI : side, 9 * dt);
  }
  passGate(F, d, x, z); d.y = F.height(d.x, d.z); d.s = F.share(d.gate, d.x, d.z) * track.n;
  return d.age < RULES.dartMs;
}

// Where a water balloon should come down: on the next car ahead if there is one in reach, else a good throw up the road.
// you and cars: { s, lat, v }
export function aimBalloon(track, you, cars, rnd = Math.random) {
  if (track.floor) {                                 // you and cars: { x, z, h, v }
    const T = RULES.balloonFlyMs / 1000, F = track.floor, far = Math.max(22, you.v * T + 24); let x1 = you.x + Math.sin(you.h) * far, z1 = you.z + Math.cos(you.h) * far, near = 72;
    for (const c of cars) {
      const dx = c.x - you.x, dz = c.z - you.z, r = Math.hypot(dx, dz);
      if (r < near && r > 6 && (dx * Math.sin(you.h) + dz * Math.cos(you.h)) / r > 0.5) { near = r; x1 = c.x + Math.sin(c.h) * c.v * T; z1 = c.z + Math.cos(c.h) * c.v * T; }
    }
    x1 += (rnd() - 0.5) * 2; z1 += (rnd() - 0.5) * 2; const k = Math.max(0, F.ray(you.x, you.z, x1, z1, 1, 8) - 0.02); return { x1: you.x + (x1 - you.x) * k, z1: you.z + (z1 - you.z) * k, s1: 0 };
  }
  const T = RULES.balloonFlyMs / 1000; let d = Math.max(22, you.v * T + 24), lat = you.lat + (rnd() - 0.5) * 3, near = 72;
  for (const c of cars) { const g = ahead(track, you.s, c.s); if (g > 8 && g < near) { near = g; d = g + Math.max(0, c.v) * T; lat = c.lat + (rnd() - 0.5) * 1.6; } }
  const s1 = wrapS(track, you.s + d / track.spacing), p = trackPoint(track, s1, Math.max(-6, Math.min(6, lat)));
  return { x1: p.x, z1: p.z, s1 };
}

const LASTS = { grease: RULES.puddleMs, fake: RULES.fakeMs, marbles: RULES.marblesMs, dart: RULES.dartMs, ball: RULES.ballMs, drone: RULES.droneMs, bomb: RULES.fuseMs + 1500, balloon: RULES.balloonFlyMs + RULES.wetMs };
// Move one thing on by dt seconds. cars: [{ id, x, z, s }]. Returns false when it is used up.
export function stepEnt(track, e, dt, cars) {
  if (e.kind === 'dart') return stepDart(track, e, dt, cars);
  e.age += dt * 1000;
  if (e.kind === 'ball') for (let k = Math.max(1, Math.round(dt * 60)); k > 0; k--) rollBall(track, e, 1 / 60);       // always the same small steps, so it bounces the same everywhere
  else if (e.kind === 'drone') return flyDrone(track, e, dt, cars);
  else if (e.kind === 'bomb') e.heldMs += dt * 1000;
  else if (e.kind === 'balloon' && !e.down) {
    const k = Math.min(1, e.age / RULES.balloonFlyMs);
    e.x = e.x0 + (e.x1 - e.x0) * k; e.z = e.z0 + (e.z1 - e.z0) * k; e.y = e.y0 + (e.y1 - e.y0) * k + 7 * 4 * k * (1 - k);
    if (k >= 1) { e.down = e.burst = true; e.y = e.y1; }
  }
  return e.age < LASTS[e.kind];
}

function rollBall(track, e, dt) {
  const ox = e.x, oz = e.z; e.x += e.vx * dt; e.z += e.vz * dt;
  if (track.floor) {
    const F = track.floor, t = F.touch(e.x, e.z, 1.1, 1);
    if (t) { e.x += t.nx * t.deep; e.z += t.nz * t.deep; const vn = e.vx * t.nx + e.vz * t.nz; if (vn < 0) { e.vx -= 2 * vn * t.nx; e.vz -= 2 * vn * t.nz; e.bounces++; } }
    passGate(F, e, ox, oz); e.h = Math.atan2(e.vx, e.vz); e.y = F.height(e.x, e.z); e.s = F.share(e.gate, e.x, e.z) * track.n; return;
  }
  const n = nearest(track, e.x, e.z, e.s, 12), lim = track.cfg.wallOffset - 1.1;
  if (Math.abs(n.lat) > lim) {
    const g = Math.sign(n.lat), ax = track.nx[n.i] * g, az = track.nz[n.i] * g, over = Math.abs(n.lat) - lim, vn = e.vx * ax + e.vz * az;
    e.x -= ax * over; e.z -= az * over;
    if (vn > 0) { e.vx -= 2 * vn * ax; e.vz -= 2 * vn * az; e.bounces++; }
  }
  e.s = n.s; e.h = Math.atan2(e.vx, e.vz); e.y = rideY(track, n.s, n.lat);
}

// A drone takes the short way along the track to its target, then hangs over it for a moment.
function flyDrone(track, e, dt, cars) {
  const c = cars.find(q => q.id === e.target); if (!c) return false;
  if (track.floor) {                                 // high up along the middle line, then straight at the car
    const dx = c.x - e.x, dz = c.z - e.z, r = Math.hypot(dx, dz), go = RULES.droneSpeed * dt;
    if (r < 80 || e.direct) { e.direct = true; const k = Math.min(1, go / (r || 1)); e.x += dx * k; e.z += dz * k; if (r > 1) e.h = Math.atan2(dx, dz); e.hover = r < 6 ? e.hover + dt : 0; if (r > 190) { e.direct = false; e.s = nearest(track, e.x, e.z).s; } }
    else { const d = ahead(track, e.s, c.s ?? 0); if (Math.abs(d) < 12) e.direct = true; e.s = wrapS(track, e.s + Math.sign(d || 1) * go / track.spacing); const p = trackPoint(track, e.s, 0); e.x = p.x; e.z = p.z; e.h = p.h + (d < 0 ? Math.PI : 0); }
    e.y += ((e.hover > 0 ? 5 : r < 30 && e.hover + r < 14 ? 7 : track.floor.plan.rocketHigh || 22) - e.y) * Math.min(1, 5 * dt); return e.age < RULES.droneMs && e.hover < RULES.droneHover + 0.8;
  }
  const n = nearest(track, c.x, c.z, c.s ?? -1, 30), d = ahead(track, e.s, n.s), go = RULES.droneSpeed * dt;
  if (Math.abs(d) <= Math.max(3, go)) { e.s = n.s; e.hover += dt; } else { e.s = wrapS(track, e.s + Math.sign(d) * go / track.spacing); e.hover = 0; }
  e.lat += (n.lat - e.lat) * Math.min(1, 6 * dt);
  const p = trackPoint(track, e.s, e.lat); e.h = p.h + (d < -3 ? Math.PI : 0); e.x = p.x; e.z = p.z; e.y += (p.y + (e.hover > 0 ? 5 : 6.5) - e.y) * Math.min(1, 5 * dt);
  return e.age < RULES.droneMs && e.hover < RULES.droneHover + 0.8;        // the server strikes before this runs out
}

// Is the car with the bomb touching this one? a, b: { x, z, h, y }
export function bumping(a, b) {
  if (Math.abs(a.y - b.y) > 1.8) return false;
  const dx = b.x - a.x, dz = b.z - a.z, s = Math.sin(a.h), c = Math.cos(a.h);
  return Math.abs(dx * s + dz * c) < 5 && Math.abs(dx * c - dz * s) < 2.8;
}

// A Zap Dart runs along the track and leans gently towards the next car ahead.
function placeDart(track, d) { const p = trackPoint(track, d.s, d.lat); d.x = p.x; d.y = p.y; d.z = p.z; d.h = p.h; }

// cars: [{ id, x, z }]
export function stepDart(track, d, dt, cars) {
  if (track.floor) return dartOnFloor(track, d, dt, cars);
  d.age += dt * 1000;
  d.s += RULES.dartSpeed * dt / track.spacing;
  const lim = track.cfg.wallOffset - 1.5;
  d.lat = Math.max(-lim, Math.min(lim, d.lat));
  let gap = 45, want = null;
  for (const c of cars) {
    if (c.id === d.owner) continue;
    const dx = c.x - d.x, dz = c.z - d.z;
    const f = dx * Math.sin(d.h) + dz * Math.cos(d.h);
    if (f > 0 && f < gap && Math.hypot(dx, dz) < 45) { gap = f; want = d.lat + dx * Math.cos(d.h) - dz * Math.sin(d.h); }
  }
  if (want !== null) { const e = want - d.lat; d.lat += Math.sign(e) * Math.min(Math.abs(e), 9 * dt); }
  placeDart(track, d);
  return d.age < RULES.dartMs;
}

// Does this thing touch the car? Jumping over it counts as a miss.
export function touches(e, carId, x, z, y) {
  if (e.kind === 'drone' || e.kind === 'bomb' || (e.kind === 'balloon' && !e.down)) return false;      // the server works these out
  if (Math.abs(y - (e.y || 0)) > 2) return false;
  const d = Math.hypot(e.x - x, e.z - z);
  if (e.kind === 'dart') return e.owner !== carId && d < RULES.dartRadius;
  if (e.kind === 'balloon') return e.owner !== carId && d < RULES.wetRadius;
  if (e.owner === carId && e.age < 1500) return false;      // time to drive clear of your own trap
  if (e.kind === 'ball') return d < RULES.ballRadius;
  if (e.kind === 'marbles') { const dx = x - e.x, dz = z - e.z, s = Math.sin(e.h), c = Math.cos(e.h); return Math.abs(dx * s + dz * c) < RULES.marblesDeep + 1 && Math.abs(dx * c - dz * s) < (e.half || RULES.marblesHalf); }
  return d < (e.kind === 'fake' ? RULES.fakeRadius : RULES.puddleRadius);
}
