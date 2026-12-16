// Real-size traffic for the street maps. Every vehicle follows a closed lane, and where it is depends on the race
// clock and nothing else: the server, the computer drivers and every player work out the same street.
// All vehicles in one lane speed up, slow down and stop together, so they never run into each other.
// Pure logic (no three.js). 1 unit = 10 cm.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// L, W, H: length, width, height. base: between the axles. under: room below the body; an RC car fits through there,
// between the wheels. wheel: radius and width of a wheel, at: how far the wheels are from the middle (across)
export const VEHICLES = {
  taxi: { L: 41, W: 16.5, H: 15.5, base: 24, under: 0, wheel: [3, 1.9], at: 7.1 },
  car: { L: 40, W: 17, H: 15, base: 25, under: 0, wheel: [3.1, 2], at: 7.3 },
  auto: { L: 27, W: 13.5, H: 17.5, base: 19, under: 0, wheel: [2.1, 1.1], at: 5.7 },
  scooter: { L: 18, W: 7, H: 16, base: 12.5, under: 0, wheel: [2.2, 1], at: 0 },
  van: { L: 39, W: 15.5, H: 19, base: 23, under: 0, wheel: [2.7, 1.7], at: 6.6 },
  truck: { L: 76, W: 23, H: 31, base: 44, under: 7.6, wheel: [5, 3], at: 9.6 },
  bus: { L: 104, W: 25, H: 31, base: 56, under: 6.2, wheel: [5, 3], at: 10.6 },
  decker: { L: 94, W: 25, H: 44, base: 52, under: 6.2, wheel: [5, 3], at: 10.6 },
};

// A closed line through the points, with round corners (r), as evenly spaced samples
export function loopPath(pts, r, step = 2) {
  const n = pts.length, line = [];
  pts.forEach((p, i) => {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const ux = (a[0] - p[0]) / la, uz = (a[1] - p[1]) / la, vx = (b[0] - p[0]) / lb, vz = (b[1] - p[1]) / lb, half = Math.acos(clamp(ux * vx + uz * vz, -1, 1)) / 2;
    if (half > 1.4) { line.push(p); return; }                                         // hardly a bend
    const cut = Math.min(r / Math.tan(half), la * 0.49, lb * 0.49), R = cut * Math.tan(half), bl = Math.hypot(ux + vx, uz + vz) || 1, cx = p[0] + (ux + vx) / bl * Math.hypot(cut, R), cz = p[1] + (uz + vz) / bl * Math.hypot(cut, R);
    const a0 = Math.atan2(p[1] + uz * cut - cz, p[0] + ux * cut - cx); let da = Math.atan2(p[1] + vz * cut - cz, p[0] + vx * cut - cx) - a0; da -= Math.round(da / (2 * Math.PI)) * 2 * Math.PI;
    const k = Math.max(3, Math.ceil(Math.abs(da) * R / 3)); for (let j = 0; j <= k; j++) line.push([cx + Math.cos(a0 + da * j / k) * R, cz + Math.sin(a0 + da * j / k) * R]);
  });
  const cum = [0]; line.forEach((p, i) => { const q = line[(i + 1) % line.length]; cum.push(cum[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); });
  const L = cum[line.length], N = Math.round(L / step), x = new Float32Array(N + 1), z = new Float32Array(N + 1);
  for (let i = 0, j = 0; i <= N; i++) { const s = Math.min(L, i * L / N); while (j < line.length - 1 && cum[j + 1] < s) j++; const k = (s - cum[j]) / (cum[j + 1] - cum[j] || 1), a = line[j], b = line[(j + 1) % line.length]; x[i] = a[0] + (b[0] - a[0]) * k; z[i] = a[1] + (b[1] - a[1]) * k; }
  return { L, N, x, z, at(s, out) { const u = ((s % L) + L) % L / L * N, i = Math.min(N - 1, Math.floor(u)), k = u - i; out[0] = x[i] + (x[i + 1] - x[i]) * k; out[1] = z[i] + (z[i + 1] - z[i]) * k; return out; } };
}

// How far a lane has moved at time t, and how fast it goes. beat: seconds of driving, seconds of standing still
const EASE = 2.2;
function travel(lane, t) {
  const [go, stop] = lane.beat, P = go + stop, v = lane.v, n = Math.floor((t + lane.shift) / P), u = t + lane.shift - n * P; let d, s;
  if (u < EASE) { d = v * u * u / (2 * EASE); s = v * u / EASE; }
  else if (u < go - EASE) { d = v * (u - EASE / 2); s = v; }
  else if (u < go) { const w = go - u; d = v * (go - EASE) - v * w * w / (2 * EASE); s = v * w / EASE; }
  else { d = v * (go - EASE); s = 0; }
  return { d: d + n * v * (go - EASE), v: s, brake: u > go - EASE };
}

// The lanes of a street plan, worked out once. plan.lanes: [{ pts, r, v, beat, shift, gap, fleet: [names], seed }]
const known = new WeakMap();
export function lanesOf(plan) {
  if (!known.has(plan)) known.set(plan, (plan.lanes || []).map((l, li) => {
    const path = loopPath(l.pts, l.r), list = []; let seed = (l.seed || li + 1) * 7919, room = path.L; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    while (true) { const kind = l.fleet[Math.floor(rnd() * l.fleet.length)], gap = l.gap * (0.55 + rnd() * 0.9), L = VEHICLES[kind].L; if (room < L + gap) break; room -= L + gap; list.push({ kind, gap, paint: rnd(), seed: rnd() }); }
    let s = 0; for (const c of list) { const L = VEHICLES[c.kind].L; c.s = s + L / 2; s += L + c.gap + room / list.length; c.side = (rnd() - 0.5) * (c.kind === 'scooter' ? 5 : 1.6); }
    return { ...l, path, list, shift: l.shift || 0 };
  }));
  return known.get(plan);
}

const _a = [0, 0], _b = [0, 0];
export class Traffic {
  constructor(plan) {
    this.lanes = lanesOf(plan); this.t = 0;
    this.cars = this.lanes.flatMap((lane, li) => lane.list.map(c => ({ ...c, lane: li, T: VEHICLES[c.kind], x: 0, z: 0, h: 0, v: 0, vx: 0, vz: 0, sin: 0, cos: 1, run: 0, steer: 0, brake: false, honkAt: -9 })));
    this.move(0);
  }
  // t: seconds since GO (below 0 while the lights are on)
  move(t) {
    this.t = t; let k = 0;
    for (const lane of this.lanes) {
      const m = travel(lane, t), P = lane.path;
      for (let i = 0; i < lane.list.length; i++) {
        const c = this.cars[k++], s = c.s + m.d, half = c.T.base / 2; P.at(s + half, _a); P.at(s - half, _b);
        const dx = _a[0] - _b[0], dz = _a[1] - _b[1], l = Math.hypot(dx, dz) || 1, sin = dx / l, cos = dz / l, side = c.side + (c.kind === 'scooter' ? Math.sin(s * 0.02 + c.seed * 9) * 1.5 : 0);
        c.x = (_a[0] + _b[0]) / 2 + cos * side; c.z = (_a[1] + _b[1]) / 2 - sin * side; c.sin = sin; c.cos = cos; c.h = Math.atan2(sin, cos); c.v = m.v; c.vx = sin * m.v; c.vz = cos * m.v; c.run = s; c.brake = m.brake;
        P.at(s + half + 5, _b); const tx = _b[0] - _a[0], tz = _b[1] - _a[1]; c.steer = clamp((tx * cos - tz * sin) / 5 * 1.6, -0.6, 0.6);
      }
    }
  }
  // Is a disc touching a vehicle? Returns the deepest { deep, nx, nz, car } or null. y: height of the thing. tall: how high it is itself
  hit(x, z, r, y = 0, tall = 2.6) {
    let best = null;
    for (const c of this.cars) {
      const T = c.T, dx = x - c.x, dz = z - c.z, far = T.L / 2 + r + 2; if (dx > far || dx < -far || dz > far || dz < -far || y > T.H) continue;
      const f = dx * c.sin + dz * c.cos, s = dx * c.cos - dz * c.sin; let e = null;
      if (T.under > y + tall) for (const a of [-1, 1]) for (const b of [-1, 1]) { const q = boxEdge(f - a * T.base / 2, s - b * T.at, T.wheel[0] * 0.92, T.wheel[1] / 2 + 0.3); if (!e || q.d < e.d) e = q; }
      else e = boxEdge(f, s, T.L / 2, T.W / 2);
      const deep = r - e.d; if (deep > 0 && (!best || deep > best.deep)) best = { deep, nx: e.f * c.sin + e.s * c.cos, nz: e.f * c.cos - e.s * c.sin, front: e.f, car: c };
    }
    return best;
  }
  // distance from a point to the nearest vehicle body after `soon` seconds (they go straight on that long), up to max
  room(x, z, max = 30, soon = 0) {
    let m = max;
    for (const c of this.cars) { const dx = x - c.x - c.vx * soon, dz = z - c.z - c.vz * soon, far = c.T.L / 2 + m; if (dx > far || dx < -far || dz > far || dz < -far) continue; m = Math.min(m, boxEdge(dx * c.sin + dz * c.cos, dx * c.cos - dz * c.sin, c.T.L / 2, c.T.W / 2).d); }
    return m;
  }
  // Will this spot stay free for a moment?
  free(x, z, want = 6, secs = 1.8) { for (let t = 0; t <= secs; t += 0.3) if (this.room(x, z, want + 1, t) < want) return false; return true; }
  // How far along the line from a to b you can see (0..1), for the camera. y: its height
  ray(ax, az, bx, bz, r = 0.6, y = 4) {
    let t = 1; const L = Math.hypot(bx - ax, bz - az) || 1;
    for (const c of this.cars) {
      const T = c.T, dx = ax - c.x, dz = az - c.z, far = T.L / 2 + L + r; if (T.under > y + 0.4 || T.H < y || dx > far || dx < -far || dz > far || dz < -far) continue;
      const f = dx * c.sin + dz * c.cos, s = dx * c.cos - dz * c.sin, gf = (bx - ax) * c.sin + (bz - az) * c.cos, gs = (bx - ax) * c.cos - (bz - az) * c.sin; let a = 0, b = 1;
      for (const [p, g, h] of [[f, gf, T.L / 2 + r], [s, gs, T.W / 2 + r]]) { if (Math.abs(g) < 1e-6) { if (Math.abs(p) > h) b = -1; continue; } const u = (-h - p) / g, v = (h - p) / g; a = Math.max(a, Math.min(u, v)); b = Math.min(b, Math.max(u, v)); }
      if (b > a && a > 0) t = Math.min(t, a);
    }
    return t;
  }
}
// from a point to the edge of a box round (0, 0), in the box's own directions
function boxEdge(f, s, hf, hs) {
  const qf = Math.abs(f) - hf, qs = Math.abs(s) - hs, sf = f < 0 ? -1 : 1, ss = s < 0 ? -1 : 1;
  if (qf > 0 && qs > 0) { const d = Math.hypot(qf, qs); return { d, f: sf * qf / d, s: ss * qs / d }; }
  return qf > qs ? { d: qf, f: sf, s: 0 } : { d: qs, f: 0, s: ss };
}
