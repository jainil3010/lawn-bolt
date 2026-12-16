// The people in the mall. Everybody walks a round of their own, worked out from the race clock alone, so the server
// and every player have the same people in the same places without sending anything. On top of that people step
// out of the way of cars that come close: each computer works that out for itself, as it does for walls.
// Nobody gets hurt: a person hops aside, and it is the car that stops or tips over.
import { gridSlot, nearest } from './trackcore.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const KINDS = ['man', 'woman', 'kurta', 'saree', 'child'];
export const PERSON = { radius: 1.9, tall: 17 };
const STEP_ASIDE = 5, QUICK = 13;

function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Who there is and which rounds they walk. The same seed gives the same people everywhere.
export function makePeople(track, seed = 7, walkers = 96) {
  const F = track.floor.prepare(), rnd = random(seed), out = [], S = F.plan.size, grid = Array.from({ length: 8 }, (_, i) => gridSlot(track, i));
  const look = kind => ({ kind, size: kind === 4 ? 0.62 + rnd() * 0.14 : 0.93 + rnd() * 0.12 + (kind === 0 || kind === 2 ? 0.03 : -0.04), shade: rnd(), top: rnd(), low: rnd(), hair: rnd(), bag: kind === 4 ? 0 : rnd() < 0.42 ? (rnd() < 0.3 ? 2 : 1) : 0, phone: kind !== 4 && rnd() < 0.2 });
  const who = () => { const r = rnd(); return look(r < 0.32 ? 0 : r < 0.56 ? 1 : r < 0.7 ? 2 : r < 0.86 ? 3 : 4); };
  let on = null;                       // the footpath the last spot was on: a walk starts and ends on the same one
  const spot = (room = 9) => {
    if (F.plan.walks) for (;;) { const w = F.plan.walks[Math.floor(rnd() * F.plan.walks.length)], x = w.x + (rnd() - 0.5) * w.w, z = w.z + (rnd() - 0.5) * w.d; if (F.room(x, z, 5) >= 3.4) { on = w; return [x, z]; } }
    for (;;) { const x = (rnd() * 2 - 1) * (S.x - 10), z = (rnd() * 2 - 1) * (S.z - 10); if (F.clear[Math.round((z + F.Z) / F.cell) * F.nx + Math.round((x + F.X) / F.cell)] >= room) return [x, z]; }
  };
  const nearRamp = (a, b) => F.ramps.some(q => { const t = clamp(((q.x - a[0]) * (b[0] - a[0]) + (q.z - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1), 0, 1); return Math.hypot(a[0] + (b[0] - a[0]) * t - q.x, a[1] + (b[1] - a[1]) * t - q.z) < 15; });
  const sees = (a, b) => F.ray(a[0], a[1], b[0], b[1], 4.2) >= 1 && !nearRamp(a, b);
  let tries = 0; const keep = F.plan.start || { x: -192.5, z: 160, w: 95, d: 24 };
  while (out.length < walkers && tries++ < 8000) {
    const pts = [spot()], mine = on, n = 2 + Math.floor(rnd() * 3), again = () => { if (!mine) return spot(); const x = mine.x + (rnd() - 0.5) * mine.w, z = mine.z + (rnd() - 0.5) * mine.d; return F.room(x, z, 5) >= 3.4 ? [x, z] : null; };
    for (let k = 0; k < 40 && pts.length < n; k++) { const p = again(); if (!p) continue; const q = pts[pts.length - 1], d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d > (mine ? Math.min(45, Math.max(mine.w, mine.d) * 0.4) : 45) && d < 280 && sees(q, p)) pts.push(p); }
    if (pts.length < 2 || (pts.length > 2 && !sees(pts[pts.length - 1], pts[0]))) continue;
    const p = who(), legs = [], pace = (p.kind === 4 ? 14 : 10.5) + rnd() * 4.5; let t = 0;
    pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]), wait = rnd() < 0.45 ? 1.5 + rnd() * 5 : 0; legs.push({ a, b, t0: t, wait, go: len / pace, hx: (b[0] - a[0]) / len, hz: (b[1] - a[1]) / len }); t += wait + len / pace; });
    Object.assign(p, { legs, round: t, pace, from: rnd() * t });
    // keep the start grid, and the stretch in front of it, clear while the lights are on
    let ok = false;
    for (let k = 0; k < 14 && !ok; k++) {
      ok = true;
      for (let s = -5; s < 4.5 && ok; s += 0.5) { const q = along(p, s); if (grid.some(g => Math.hypot(g.x - q.x, g.z - q.z) < 10) || (Math.abs(q.x - keep.x) < keep.w / 2 && Math.abs(q.z - keep.z) < keep.d / 2)) ok = false; }
      if (!ok) p.from = rnd() * t;
    }
    if (ok) out.push(p);
  }
  // friends who stand and talk, away from the middle of the way
  for (let g = 0; g < 9; g++) for (let k = 0; k < 300; k++) {
    const [x, z] = spot(7), n = nearest(track, x, z);
    if (Math.abs(n.lat) < (F.plan.walks ? 13 : 17) || F.room(x, z, 7) < 6.5 && F.plan.walks || out.some(q => q.still && Math.hypot(q.x0 - x, q.z0 - z) < 40) || F.ramps.some(q => Math.hypot(q.x - x, q.z - z) < 24)) continue;
    const m = rnd() < 0.35 ? 3 : 2, a0 = rnd() * 6.28;
    for (let i = 0; i < m; i++) { const a = a0 + i * 6.283 / m; out.push(Object.assign(who(), { still: true, x0: x + Math.sin(a) * 3.4, z0: z + Math.cos(a) * 3.4, h0: a + Math.PI, bag: 0 })); }
    break;
  }
  // and some who sit on the benches. face: 1 or -1, the side of the bench their knees are on
  (F.plan.benches || []).forEach(([x, z, way, face = 1], i) => {
    for (const o of i % 3 === 0 ? [-4, 3.5] : [i % 2 ? 3 : -3]) {
      const p = who(); if (p.kind === 4) { p.kind = 1; p.size = 0.95; }
      out.push(Object.assign(p, { still: true, sit: true, bag: 0, x0: x + (way ? o : face), z0: z + (way ? face : o), h0: way ? (face > 0 ? 0 : Math.PI) : face * Math.PI / 2 }));
    }
  });
  return out;
}

// Where a walker is at race time t (seconds)
export function along(p, t) {
  if (p.still) return { x: p.x0, z: p.z0, hx: Math.sin(p.h0), hz: Math.cos(p.h0), v: 0 };
  let u = (((t + p.from) % p.round) + p.round) % p.round, k = p.legs.length - 1; while (k > 0 && u < p.legs[k].t0) k--;
  const L = p.legs[k]; u -= L.t0; if (u < L.wait) return { x: L.a[0], z: L.a[1], hx: L.hx, hz: L.hz, v: 0 };
  const f = Math.min(1, (u - L.wait) / L.go); return { x: L.a[0] + (L.b[0] - L.a[0]) * f, z: L.a[1] + (L.b[1] - L.a[1]) * f, hx: L.hx, hz: L.hz, v: p.pace };
}

const casts = new WeakMap();
export class Crowd {
  constructor(track) {
    if (!casts.has(track)) casts.set(track, makePeople(track, track.cfg.crowd?.seed, track.cfg.crowd?.walkers));
    this.floor = track.floor;
    this.people = casts.get(track).map(p => ({ ...p, x: 0, z: 0, vx: 0, vz: 0, h: 0, ox: 0, oz: 0, wx: 0, wz: 0, calm: 0, hop: 0, v: 0, walked: 0, fresh: true }));
    this.move(0, 0, []);
  }
  // t: seconds since GO (below 0 while the lights are on). cars: [{ x, z, vx, vz, y }]
  move(t, dt, cars) {
    for (const p of this.people) {
      const b = along(p, t); p.hop = Math.max(0, p.hop - dt); p.calm -= dt;
      if (!p.sit) for (const c of cars) {
        const dx = p.x - c.x, dz = p.z - c.z; if (Math.abs(dx) > 42 || Math.abs(dz) > 42 || (c.y || 0) > 12) continue;
        const rx = c.vx - b.hx * b.v, rz = c.vz - b.hz * b.v, s2 = rx * rx + rz * rz; if (s2 < 30) continue;
        const near = (dx * rx + dz * rz) / s2, miss = Math.hypot(dx - rx * near, dz - rz * near); if (near < 0 || near > (p.phone ? 0.42 : 0.72) || miss > 5) continue;
        const s = Math.sqrt(s2), side = (dx * rz - dz * rx) / s >= 0 ? 1 : -1, w = STEP_ASIDE + 1.5 - miss * 0.5;      // step to the side they are already on
        for (const g of [side, -side]) { const x = g * rz / s * w, z = -g * rx / s * w; if (this.floor.room(b.x + x, b.z + z, 4) < 2.4) continue; p.wx = x; p.wz = z; p.calm = 1.1; break; }
        if (!p.hop) p.hop = 0.5;
      }
      if (p.calm <= 0) { p.wx = p.wz = 0; }
      const gx = p.wx - p.ox, gz = p.wz - p.oz, d = Math.hypot(gx, gz), go = Math.min(d, (p.calm > 0 ? QUICK : 3.5) * dt); if (d > 1e-4) { p.ox += gx / d * go; p.oz += gz / d * go; }
      const x = b.x + p.ox, z = b.z + p.oz;
      if (p.fresh || Math.hypot(x - p.x, z - p.z) > 12) { p.vx = b.hx * b.v; p.vz = b.hz * b.v; p.h = Math.atan2(b.hx, b.hz); p.fresh = false; }
      else if (dt > 0) { p.vx = (x - p.x) / dt; p.vz = (z - p.z) / dt; }
      p.x = x; p.z = z; p.v = b.v;
      if (dt > 0 && !p.still) { let a = Math.atan2(b.hx, b.hz) - p.h; a -= Math.round(a / 6.28319) * 6.28319; p.h += a * Math.min(1, 6 * dt); }
      p.walked += p.sit ? 0 : Math.min(20, Math.hypot(p.vx, p.vz)) * dt;
    }
  }
  // somebody was bumped: they skip away from the car
  bump(p, nx, nz) {
    p.hop = 0.7; if (p.sit) return;
    if (this.floor.room(p.x + nx * 5, p.z + nz * 5, 4) > 2) { p.wx = p.ox + nx * 5; p.wz = p.oz + nz * 5; p.calm = 1.4; }
  }
}
