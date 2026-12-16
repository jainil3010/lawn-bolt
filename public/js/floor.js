// Open floors: places without a road. Walls and furniture are plain shapes, gates show the way round, and for
// every gate there is a map of how far it still is from anywhere on the floor. That map gives the progress round
// the lap, the arrow on the screen and the way for the computer drivers.
// Pure logic (no three.js): the browser, the server and the tests all use it.
import { lanesOf } from './traffic.js';

const HASH = 20, FAR = 1e6;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
// grip (1 = a hard outdoor road), drag
export const SURFACES = { tile: { hold: 0.9, slick: 0 }, carpet: { hold: 1.04, slick: 0.22 }, wet: { hold: 0.42, slick: 0 }, belt: { hold: 1, slick: 0 },
  road: { hold: 0.99, slick: 0 }, path: { hold: 0.96, slick: 0.04 }, grass: { hold: 0.8, slick: 0.3 }, dirt: { hold: 0.78, slick: 0.16 }, puddle: { hold: 0.5, slick: 0.1 }, boost: { hold: 1, slick: 0 } };
export const LOOSE = { carpet: 1, grass: 1, dirt: 1 };      // sounds and looks like the map's loose ground
export const BENCH = { half: 9, leg: 1.1, deep: 3 };

// distance from a point to the edge of a shape (below 0 inside it), and the way out
function edge(s, x, z) {
  let dx = x - s.x, dz = z - s.z;
  if (s.turn) {                                       // a box that stands at an angle
    const c = Math.cos(s.turn), k = Math.sin(s.turn), e = edge({ x: 0, z: 0, w: s.w, d: s.d }, dx * c - dz * k, dx * k + dz * c); return { d: e.d, nx: e.nx * c + e.nz * k, nz: e.nz * c - e.nx * k };
  }
  if (s.r) { const d = Math.hypot(dx, dz) || 1e-6; return { d: d - s.r, nx: dx / d, nz: dz / d }; }
  const qx = Math.abs(dx) - s.w / 2, qz = Math.abs(dz) - s.d / 2, sx = dx < 0 ? -1 : 1, sz = dz < 0 ? -1 : 1;
  if (qx > 0 && qz > 0) { const d = Math.hypot(qx, qz); return { d, nx: sx * qx / d, nz: sz * qz / d }; }
  return qx > qz ? { d: qx, nx: sx, nz: 0 } : { d: qz, nx: 0, nz: sz };
}

export class Floor {
  constructor(plan, track) {
    this.plan = plan; this.track = track; this.X = plan.size.x; this.Z = plan.size.z; this.cell = plan.cell || 4; this.base = plan.base || 'tile';
    this.solids = [...plan.solids]; this.ramps = plan.ramps || []; this.zones = plan.zones || [];
    for (const [x, z, along] of plan.benches || []) for (const e of [-1, 1]) this.solids.push({ kind: 'leg', x: x + (along ? e * BENCH.half : 0), z: z + (along ? 0 : e * BENCH.half), w: along ? BENCH.leg * 2 : BENCH.deep * 2, d: along ? BENCH.deep * 2 : BENCH.leg * 2, high: 5 });
    // which shapes are near each patch of floor
    this.hw = Math.ceil(this.X * 2 / HASH) + 2; this.hd = Math.ceil(this.Z * 2 / HASH) + 2; this.near = Array.from({ length: this.hw * this.hd }, () => []);
    for (const s of this.solids) {
      const t = s.turn || 0, a = (s.r || (Math.abs(Math.cos(t)) * s.w + Math.abs(Math.sin(t)) * s.d) / 2) + 5, b = (s.r || (Math.abs(Math.sin(t)) * s.w + Math.abs(Math.cos(t)) * s.d) / 2) + 5, i0 = this.hi(s.x - a), i1 = this.hi(s.x + a), j0 = this.hj(s.z - b), j1 = this.hj(s.z + b);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.near[j * this.hw + i].push(s);
    }
    this.gates = plan.gates.map(g => ({ ...g, fx: Math.sin(g.h), fz: Math.cos(g.h) }));
    // where the lap's middle line goes through each gate, as a share of the lap
    for (const g of this.gates) {
      g.at = -1;
      for (let i = 0; i < track.n; i++) {
        const a = this.past(g, track.px[i], track.pz[i]), j = (i + 1) % track.n, b = this.past(g, track.px[j], track.pz[j]);
        if (a < 0 && b >= 0 && Math.abs(this.across(g, track.px[i], track.pz[i])) < g.half) { g.at = ((i + a / (a - b)) / track.n) % 1; break; }
      }
      if (g.at > 0.999) g.at = 0;
    }
    this.gates.forEach((g, k) => { const n = this.gates[k + 1]; g.len = (n ? n.at : 1) - g.at; });
    this.maps = null;
  }
  hi(x) { return clamp(Math.floor((x + this.X) / HASH) + 1, 0, this.hw - 1); }
  hj(z) { return clamp(Math.floor((z + this.Z) / HASH) + 1, 0, this.hd - 1); }
  past(g, x, z) { return (x - g.x) * g.fx + (z - g.z) * g.fz; }
  across(g, x, z) { return (x - g.x) * g.fz - (z - g.z) * g.fx; }

  // ---------- walls and furniture ----------
  // Is a disc of size r touching something? Returns the deepest { deep, nx, nz, solid } or null. y: height of the thing
  touch(x, z, r, y = 0) {
    let best = null;
    for (const s of this.near[this.hj(z) * this.hw + this.hi(x)]) {
      if (y >= s.high) continue;
      const e = edge(s, x, z), deep = r - e.d;
      if (deep > 0 && (!best || deep > best.deep)) best = { deep, nx: e.nx, nz: e.nz, solid: s };
    }
    return best;
  }
  // room to the nearest solid, up to max
  room(x, z, max = 5) { let m = max; for (const s of this.near[this.hj(z) * this.hw + this.hi(x)]) m = Math.min(m, edge(s, x, z).d); return m; }
  // How far along the line from a to b you get (0..1) before something at least this high is in the way
  ray(ax, az, bx, bz, r = 0.5, y = 0) {
    const L = Math.hypot(bx - ax, bz - az); let t = 0;
    for (let n = 0; n < 900 && t < L; n++) {
      const x = ax + (bx - ax) * t / L, z = az + (bz - az) * t / L; let m = 5;
      for (const s of this.near[this.hj(z) * this.hw + this.hi(x)]) if (s.high > y) m = Math.min(m, edge(s, x, z).d);
      if (m < r) return t / L;
      t += Math.max(0.3, m - r * 0.9);
    }
    return 1;
  }

  // ---------- what is under you ----------
  ramp(x, z) {
    for (const q of this.ramps) { const s = Math.sin(q.h), c = Math.cos(q.h), dx = x - q.x, dz = z - q.z, f = dx * s + dz * c; if (f >= 0 && f <= q.len && Math.abs(dx * c - dz * s) <= q.hw) return { ...q, f }; }
    return null;
  }
  height(x, z) { const q = this.ramp(x, z); return q ? q.high * q.f / q.len : 0; }
  zone(x, z) { for (const q of this.zones) if (q.r ? Math.hypot(x - q.x, z - q.z) < q.r : Math.abs(x - q.x) < q.w / 2 && Math.abs(z - q.z) < q.d / 2) return q; return null; }

  // ---------- the way round ----------
  // Worked out when first needed (about a tenth of a second), because the menu only needs the outline.
  prepare() {
    if (this.maps) return this;
    const nx = this.nx = Math.round(this.X * 2 / this.cell) + 1, nz = this.nz = Math.round(this.Z * 2 / this.cell) + 1, N = nx * nz, cost = new Float32Array(N), doors = new Uint8Array(N);
    this.clear = new Float32Array(N); const busy = this.busy(N);
    const gap = (s, x, z) => Math.max(Math.abs(x - s.x) - s.w / 2, Math.abs(z - s.z) - s.d / 2);
    for (let j = 0, i = 0; j < nz; j++) for (let k = 0; k < nx; k++, i++) {
      const x = k * this.cell - this.X, z = j * this.cell - this.Z; let m = 14;
      for (const a of [-5, 5]) for (const b of [-5, 5]) for (const s of this.near[this.hj(z + b) * this.hw + this.hi(x + a)]) m = Math.min(m, edge(s, x, z).d);
      for (const q of this.ramps) { const cx = q.x + Math.sin(q.h) * q.len / 2, cz = q.z + Math.cos(q.h) * q.len / 2; m = Math.min(m, Math.max(0, Math.hypot(x - cx, z - cz) - 6)); }
      this.clear[i] = m; cost[i] = m < 1.8 ? 0 : 1 + 3 * Math.max(0, (11 - m) / 11) ** 2 + (busy && busy[i] ? 0.7 : 0);
      if ((this.plan.doors || []).some(d => gap(d, x, z) < 1)) doors[i] = 1;
    }
    // one map for each gate; a second one, for those who keep out of the shops, where that makes a difference
    this.maps = this.gates.map((g, k) => { const open = this.spread(g, cost), shut = this.spread(g, cost.map((c, i) => (doors[i] ? 0 : c))); return { open, shut, full: this.mean(open, this.gates[(k + this.gates.length - 1) % this.gates.length]) }; });
    return this;
  }
  // the squares that traffic drives over: the way round keeps off them where it can
  busy(N) {
    if (!this.plan.lanes) return null;
    const out = new Uint8Array(N), c = this.cell;
    for (const l of lanesOf(this.plan)) for (let i = 0; i < l.path.N; i++) for (let a = -10; a <= 10; a += 5) for (let b = -10; b <= 10; b += 5) { const k = Math.round((l.path.x[i] + a + this.X) / c), j = Math.round((l.path.z[i] + b + this.Z) / c); if (k >= 0 && j >= 0 && k < this.nx && j < this.nz) out[j * this.nx + k] = 1; }
    return out;
  }
  // distance to gate g from everywhere: the same way a wave would spread from it
  spread(g, cost) {
    const { nx, nz } = this, T = new Float32Array(nx * nz).fill(FAR), fixed = new Uint8Array(nx * nz);
    for (let j = 0, i = 0; j < nz; j++) for (let k = 0; k < nx; k++, i++) {
      const x = k * this.cell - this.X, z = j * this.cell - this.Z, p = this.past(g, x, z);
      if (Math.abs(this.across(g, x, z)) > g.half || p < -this.cell || p > this.cell * 3) continue;
      fixed[i] = 1; if (p <= 0.01 && cost[i]) T[i] = -p;                 // just behind the gate is closed, so the wave only runs back up the lap
    }
    for (let round = 0; round < 24; round++) {
      let moved = 0;
      for (const [sj, sk] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) for (let jj = 0; jj < nz; jj++) {
        const j = sj > 0 ? jj : nz - 1 - jj;
        for (let kk = 0; kk < nx; kk++) {
          const k = sk > 0 ? kk : nx - 1 - kk, i = j * nx + k; if (fixed[i] || !cost[i]) continue;
          const a = Math.min(k > 0 ? T[i - 1] : FAR, k < nx - 1 ? T[i + 1] : FAR), b = Math.min(j > 0 ? T[i - nx] : FAR, j < nz - 1 ? T[i + nx] : FAR); if (a >= FAR && b >= FAR) continue;
          const f = cost[i] * this.cell, t = Math.abs(a - b) >= f ? Math.min(a, b) + f : (a + b + Math.sqrt(2 * f * f - (a - b) ** 2)) / 2;
          if (t < T[i] - 0.01) { T[i] = t; moved++; }
        }
      }
      if (!moved) break;
    }
    // give the edges of walls a value too, so that a car pressed against one still knows where it is
    for (let r = 0; r < 5; r++) { const was = T.slice(); for (let j = 0, i = 0; j < nz; j++) for (let k = 0; k < nx; k++, i++) if (was[i] >= FAR && !fixed[i]) { let m = FAR; if (k > 0) m = Math.min(m, was[i - 1]); if (k < nx - 1) m = Math.min(m, was[i + 1]); if (j > 0) m = Math.min(m, was[i - nx]); if (j < nz - 1) m = Math.min(m, was[i + nx]); if (m < FAR) T[i] = m + this.cell * 2; } }
    for (let i = 0; i < T.length; i++) if (fixed[i] && T[i] >= FAR) T[i] = 0;
    return T;
  }
  look(T, x, z) {
    const u = clamp((x + this.X) / this.cell, 0, this.nx - 1.001), v = clamp((z + this.Z) / this.cell, 0, this.nz - 1.001), k = Math.floor(u), j = Math.floor(v), a = u - k, b = v - j, i = j * this.nx + k, n = this.nx;
    return (T[i] * (1 - a) + T[i + 1] * a) * (1 - b) + (T[i + n] * (1 - a) + T[i + n + 1] * a) * b;
  }
  mean(T, g) { let s = 0, n = 0; for (let o = -g.half * 0.5; o <= g.half * 0.5; o += 4) { s += this.look(T, g.x + g.fz * o + g.fx * 2, g.z - g.fx * o + g.fz * 2); n++; } return s / n; }

  // next: number of the gate you have to go through next
  away(next, x, z) { return this.look(this.prepare().maps[next].open, x, z); }
  // the way to that gate from here, as a heading. shy: keep out of the shops
  way(next, x, z, shy = false) {
    const T = this.prepare().maps[next][shy ? 'shut' : 'open'], e = 3.5, gx = this.look(T, x - e, z) - this.look(T, x + e, z), gz = this.look(T, x, z - e) - this.look(T, x, z + e);
    const g = this.gates[next]; if (this.look(T, x, z) < 7 || Math.abs(gx) + Math.abs(gz) < 1e-4) return g.h;
    return Math.atan2(gx, gz);
  }
  // share of the lap done (0..1) for someone who still has to go through gate next
  share(next, x, z) {
    const k = (next + this.gates.length - 1) % this.gates.length, g = this.gates[k], m = this.prepare().maps[next];
    return g.at + g.len * clamp(1 - this.look(m.open, x, z) / m.full, 0.002, 0.996);
  }
  // and back again: which gate comes next at this point of the lap
  nextGate(prog) { const f = ((prog % 1) + 1) % 1; let k = 0; while (k < this.gates.length - 1 && f >= this.gates[k + 1].at) k++; return (k + 1) % this.gates.length; }
  // did the way from a to b go through gate k, the right way?
  through(k, ax, az, bx, bz) {
    const g = this.gates[k], a = this.past(g, ax, az), b = this.past(g, bx, bz); if (a >= 0 || b < 0) return false;
    const t = a / (a - b); return Math.abs(this.across(g, ax + (bx - ax) * t, az + (bz - az) * t)) < g.half + 1;
  }
  // nearest place with room for a car. fine: anything else it has to be
  free(x, z, want = 4, fine = null) {
    this.prepare(); let best = null, bd = 1e9; const k0 = Math.round((x + this.X) / this.cell), j0 = Math.round((z + this.Z) / this.cell);
    for (let o = 0; o < (fine ? 22 : 14); o++) { for (let j = j0 - o; j <= j0 + o; j++) for (let k = k0 - o; k <= k0 + o; k++) { if (Math.max(Math.abs(j - j0), Math.abs(k - k0)) !== o || j < 1 || k < 1 || j >= this.nz - 1 || k >= this.nx - 1 || this.clear[j * this.nx + k] < want) continue; const px = k * this.cell - this.X, pz = j * this.cell - this.Z, d = Math.hypot(px - x, pz - z); if (d < bd && (!fine || fine(px, pz))) { bd = d; best = [px, pz]; } } if (best) return best; }
    return fine ? this.free(x, z, want) : [x, z];
  }
}

// ---------- computer drivers on an open floor ----------
// c: the car ({ x, z, h, vf, gate }). say: { skill, lane, shy, ai, crowd, mem }. Follows the way to the next gate, keeps
// to its own side, slows for bends and steers round people. mem: an empty object the driver keeps between calls.
export function floorpilot(track, c, { skill = 0.7, lane = 0, shy = false, ai = { lat: 40, brake: 26 }, crowd = null, traffic = null, mem = {}, aim: goal = null, dt = 1 / 60 } = {}) {
  const F = track.floor, sp = Math.max(0, c.vf), STEP = 5, reach = 34 + sp * 1.1;
  // look ahead: walk down the way to the gate, and on to the one after it
  let x = c.x, z = c.z, k = c.gate, h = F.way(k, x, z, shy), lastH = h, want = 80, aim = null, d = 0;
  const near = 8 + sp * 0.36, hold = ai.lat * 0.9 * skill;
  const pts = [[x, z, h]];
  while (d < reach) {
    const nx = x + Math.sin(h) * STEP, nz = z + Math.cos(h) * STEP; if (F.through(k, x, z, nx, nz)) k = (k + 1) % F.gates.length;
    x = nx; z = nz; d += STEP; lastH = h; h += clamp(wrap(F.way(k, x, z, shy) - h), -0.6, 0.6); pts.push([x, z, h]);
    const j = pts.length - 1; if (j >= 3) { const turn = Math.abs(wrap(h - pts[j - 3][2])) / (3 * STEP); if (turn > 0.004) want = Math.min(want, Math.sqrt(hold / turn + 2 * ai.brake * Math.max(0, d - 10))); }
    if (!aim && d >= near) aim = [x, z, h];
  }
  mem.slow = want < 34;
  if (goal) { const r = Math.hypot(goal[0] - c.x, goal[1] - c.z); if (r > 3) aim = [goal[0], goal[1], Math.atan2(goal[0] - c.x, goal[1] - c.z)]; }
  // keep to your own side of the way, as far as there is room
  mem.side = (mem.side ?? 0) + (clamp(lane, -14, 14) - (mem.side ?? 0)) * Math.min(1, dt * 1.2);
  let off = goal ? 0 : mem.side;
  const about = [...(crowd ? crowd.people : []), ...(mem.traps || [])];
  if (traffic) { const w = weave(F, c, aim, off, sp, traffic, about); off = w.off; want = Math.min(want, w.want); }
  else if (about.length) {
    // people in the way: pick the side that needs the smaller move, and slow down if it gets tight
    const fx = Math.sin(aim[2]), fz = Math.cos(aim[2]), ax = aim[0] + fz * off, az = aim[1] - fx * off, ux = ax - c.x, uz = az - c.z, L = Math.hypot(ux, uz) || 1, sx = ux / L, sz = uz / L; let dodge = 0, worst = 99;
    for (const q of about) {
      const dx0 = q.x - c.x, dz0 = q.z - c.z; if (Math.abs(dx0) > 60 || Math.abs(dz0) > 60) continue;
      const f0 = dx0 * sx + dz0 * sz; if (f0 < -1 || f0 > 12 + sp * 1.2) continue;
      const t = f0 / Math.max(12, sp), px = dx0 + q.vx * t, pz = dz0 + q.vz * t, f = px * sx + pz * sz, side = px * sz - pz * sx, clear = q.clear || 5.4;      // side > 0: to the left
      if (Math.abs(side) < clear && f < worst) { worst = f; const go = side > 0 ? side - clear : side + clear; dodge = mem.go && Math.sign(mem.go) !== Math.sign(go) && mem.goT > 0 ? (side > 0 ? side + clear : side - clear) : go; }
    }
    mem.goT = Math.max(0, (mem.goT || 0) - dt);
    if (worst < 99) { mem.go = dodge; mem.goT = 0.5; off += clamp(dodge, -13, 13) * 1.15; if (worst < 5 + sp * 0.35 && Math.abs(dodge) > 3.4) want = Math.min(want, 12 + worst * 0.9); }
  }
  let tx = aim[0] + Math.cos(aim[2]) * off, tz = aim[1] - Math.sin(aim[2]) * off;
  for (let n = 0; n < 5 && (F.room(tx, tz, 4) < 3.2 || F.ray(c.x, c.z, tx, tz, 1.5) < 0.98); n++) { off *= 0.6; tx = aim[0] + Math.cos(aim[2]) * off; tz = aim[1] - Math.sin(aim[2]) * off; }
  const turn = wrap(Math.atan2(tx - c.x, tz - c.z) - c.h); let steer = clamp(turn * 2.4, -1, 1), throttle = 0, brake = 0;
  if (Math.abs(turn) > 1.2) want = Math.min(want, 9);
  if (c.vf < want - 1) throttle = 1; else if (c.vf > want + 2) brake = Math.min(1, (c.vf - want) / 6);
  // nose against something: back out, turning the other way
  mem.stuck = Math.abs(c.vf) < 2.5 ? (mem.stuck || 0) + dt : Math.max(0, (mem.stuck || 0) - dt * 2);
  if (mem.stuck > 0.7 && !(mem.back > 0)) { mem.back = 0.8; mem.stuck = 0; }
  if (mem.back > 0) { mem.back -= dt; return { steer: -Math.sign(turn || 1), throttle: 0, brake: 1 }; }
  return { steer, throttle, brake };
}

// In traffic: try a fan of lines, left to right, see where everything will be when the car gets there, and take the
// line with the least in the way that is closest to the one it wanted. Nothing free? Then slow down.
const FAN = [0, 4, -4, 8, -8, 12, -12, 17, -17, 23, -23, 30, -30], WHEN = [0.15, 0.35, 0.6, 0.9, 1.25, 1.7];
function weave(F, c, aim, off, sp, traffic, about) {
  const lx = Math.cos(aim[2]), lz = -Math.sin(aim[2]), v = Math.max(9, sp), reach = 26 + v * 2.2, cars = traffic.cars.filter(q => Math.abs(q.x - c.x) < reach + q.T.L / 2 && Math.abs(q.z - c.z) < reach + q.T.L / 2), folk = about.filter(q => Math.abs(q.x - c.x) < reach && Math.abs(q.z - c.z) < reach);
  if (!cars.length && !folk.length) return { off, want: 99 };
  let best = null;
  for (const o of FAN) {
    const go = off + o, tx = aim[0] + lx * go, tz = aim[1] + lz * go, dx = tx - c.x, dz = tz - c.z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L, fx = Math.sin(aim[2]), fz = Math.cos(aim[2]);
    if (F.room(tx, tz, 4) < 2.6 || F.ray(c.x, c.z, tx, tz, 1.5) < 0.97) continue;
    let bad = Math.abs(o) * 0.05 + Math.abs(go) * 0.012, first = 9;
    for (const t of WHEN) {
      const d = v * t, x = d < L ? c.x + ux * d : tx + fx * (d - L), z = d < L ? c.z + uz * d : tz + fz * (d - L); let near = 9;
      for (const q of cars) { const ex = x - q.x - q.vx * t, ez = z - q.z - q.vz * t, a = Math.abs(ex * q.sin + ez * q.cos) - q.T.L / 2, b = Math.abs(ex * q.cos - ez * q.sin) - q.T.W / 2; near = Math.min(near, a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b)); }
      for (const q of folk) near = Math.min(near, Math.hypot(x - q.x - q.vx * t, z - q.z - q.vz * t) - (q.clear ? q.clear - 2.4 : 2.6));
      if (near < 2.8) { bad += (2.8 - near) * 4 / (0.3 + t); if (near < 1.6) first = Math.min(first, t); } else if (near < 5) bad += (5 - near) * 0.1;
    }
    if (!best || bad < best.bad) best = { bad, off: go, first };
  }
  if (!best) return { off: off * 0.5, want: 14 };
  return { off: best.off, want: best.first < 9 ? Math.max(3, best.first * 16 - 2) : 99 };
}
