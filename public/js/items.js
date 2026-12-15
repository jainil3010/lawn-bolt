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
  marblesMs: 22000, marblesHalf: 4.8, marblesDeep: 1.9, marblesHits: 3,     // how far they spread to each side and along the road; gone after this many cars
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
    for (const lat of [-4.4, -1.5, 1.5, 4.4]) {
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
export function floorAt(track, x, z) { const n = nearest(track, x, z); return groundAt(track, n.s, n.lat); }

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

// Where a water balloon should come down: on the next car ahead if there is one in reach, else a good throw up the road.
// you and cars: { s, lat, v }
export function aimBalloon(track, you, cars, rnd = Math.random) {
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
  e.x += e.vx * dt; e.z += e.vz * dt;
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
  if (e.kind === 'marbles') { const dx = x - e.x, dz = z - e.z, s = Math.sin(e.h), c = Math.cos(e.h); return Math.abs(dx * s + dz * c) < RULES.marblesDeep + 1 && Math.abs(dx * c - dz * s) < RULES.marblesHalf; }
  return d < (e.kind === 'fake' ? RULES.fakeRadius : RULES.puddleRadius);
}
