// Power-up rules shared by the browser, the server and the computer drivers.
// Pure logic: no three.js and no network code in here.
import { trackPoint, nearest, groundAt } from './trackcore.js';

export const ITEMS = {
  turbo:  { name: 'Turbo Cell',    color: '#35c8ff', verb: '' },
  grease: { name: 'Grease Puddle', color: '#b58a3c', verb: 'greased' },
  dart:   { name: 'Zap Dart',      color: '#ffe14a', verb: 'zapped' },
  jammer: { name: 'Signal Jammer', color: '#ff5fa2', verb: 'jammed' },
  pulse:  { name: 'Pulse Ring',    color: '#a678ff', verb: 'pulsed' },
  bubble: { name: 'Bubble Guard',  color: '#6dffb8', verb: '' },
};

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

// Leaders get defensive items, cars at the back get attacks and speed.
const FRONT = { turbo: 1, grease: 4, dart: 1, jammer: 0.5, pulse: 1.5, bubble: 4 };
const BACK = { turbo: 5, grease: 0.7, dart: 4, jammer: 3, pulse: 2, bubble: 0.8 };
export function rollItem(rank, total, rnd = Math.random) {
  const k = total > 1 ? (rank - 1) / (total - 1) : 0.5;
  const w = Object.keys(ITEMS).map(id => [id, FRONT[id] + (BACK[id] - FRONT[id]) * k]);
  let r = rnd() * w.reduce((a, e) => a + e[1], 0);
  for (const [id, v] of w) { r -= v; if (r <= 0) return id; }
  return 'turbo';
}

// Height of whatever lies under a point: where a puddle comes to rest.
export function floorAt(track, x, z) { const n = nearest(track, x, z); return groundAt(track, n.s, n.lat); }

// A Zap Dart runs along the track and leans gently towards the next car ahead.
export function makeDart(track, eid, owner, x, z) {
  const n = nearest(track, x, z);
  const d = { eid, kind: 'dart', owner, s: n.s + 4 / track.spacing, lat: n.lat, age: 0, x, z, h: 0 };
  placeDart(track, d);
  return d;
}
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
  if (Math.abs(y - (e.y || 0)) > 2) return false;
  if (e.kind === 'dart') return e.owner !== carId && Math.hypot(e.x - x, e.z - z) < RULES.dartRadius;
  if (e.owner === carId && e.age < 1500) return false;      // time to drive clear of your own puddle
  return Math.hypot(e.x - x, e.z - z) < RULES.puddleRadius;
}
