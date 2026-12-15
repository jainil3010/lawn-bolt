// Pure track maths (no three.js) so the browser game and the Node test bot share it.
// Coordinates: x/z ground plane in metres. Heading h: forward = (sin h, cos h).
// "Left" of travel = (cos h, -sin h). Lateral offsets are positive to the left.

function catmull(p0, p1, p2, p3, t) {
  // Centripetal Catmull-Rom (Barry-Goldman), avoids overshoot with uneven spacing.
  const d = (a, b) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5) || 1e-4;
  const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
  const tt = t1 + (t2 - t1) * t;
  const mix = (a, b, ta, tb) => {
    const k = (tt - ta) / (tb - ta);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  };
  const a1 = mix(p0, p1, t0, t1), a2 = mix(p1, p2, t1, t2), a3 = mix(p2, p3, t2, t3);
  const b1 = mix(a1, a2, t0, t2), b2 = mix(a2, a3, t1, t3);
  return mix(b1, b2, t1, t2);
}

// cfg: see maps.js
export function buildTrack(cfg) {
  const pts = cfg.points, m = pts.length, n = cfg.samples;
  // 1. dense sampling
  const dense = [];
  const STEPS = 80;
  for (let i = 0; i < m; i++) {
    const p0 = pts[(i - 1 + m) % m], p1 = pts[i], p2 = pts[(i + 1) % m], p3 = pts[(i + 2) % m];
    for (let s = 0; s < STEPS; s++) dense.push(catmull(p0, p1, p2, p3, s / STEPS));
  }
  // 2. cumulative length of the dense polyline
  const dn = dense.length;
  const cum = new Float64Array(dn + 1);
  for (let i = 0; i < dn; i++) {
    const a = dense[i], b = dense[(i + 1) % dn];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = cum[dn];
  // 3. resample evenly by arc length
  const px = new Float32Array(n), pz = new Float32Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const target = (i / n) * length;
    while (cum[j + 1] < target) j++;
    const k = (target - cum[j]) / (cum[j + 1] - cum[j] || 1);
    const a = dense[j], b = dense[(j + 1) % dn];
    px[i] = a[0] + (b[0] - a[0]) * k;
    pz[i] = a[1] + (b[1] - a[1]) * k;
  }
  // 4. tangents, left normals, heading, signed curvature
  const tx = new Float32Array(n), tz = new Float32Array(n);
  const nx = new Float32Array(n), nz = new Float32Array(n);
  const heading = new Float32Array(n), curv = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n, b = (i + 1) % n;
    let dx = px[b] - px[a], dz = pz[b] - pz[a];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    tx[i] = dx; tz[i] = dz;
    nx[i] = dz; nz[i] = -dx;            // left of travel
    heading[i] = Math.atan2(dx, dz);
  }
  const spacing = length / n;
  for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n, b = (i + 1) % n;
    let dh = heading[b] - heading[a];
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    curv[i] = dh / (2 * spacing);        // >0 turns left
  }
  const track = { n, px, pz, tx, tz, nx, nz, heading, curv, length, spacing, cfg };
  // 5. height. Gaps begin and end exactly on a sample, so what you see is what you drive on
  const snap = m => Math.round(m / spacing) * spacing;
  track.gaps = (cfg.gaps || []).map(([a, b]) => ({ a: snap(a), b: snap(b) }));
  const inside = (list, m) => (list || []).some(([a, b]) => m >= a && m <= b);
  track.y = new Float32Array(n); track.kind = new Uint8Array(n); track.open = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const m = i * spacing;
    track.y[i] = roadY(track, i);
    track.kind[i] = inside(cfg.decks, m) ? 1 : inside(cfg.mounds, m) ? 2 : 0;      // 1: plank deck, 2: earth. Both are driveable from edge to edge
    track.open[i] = track.gaps.some(g => m > g.a - spacing / 2 && m < g.b - spacing / 2) ? 1 : 0;      // no road between this sample and the next
  }
  // a ledge, where the road drops to a lower one, is open too
  for (let i = 0; i < n; i++) if (Math.abs(track.y[(i + 1) % n] - track.y[i]) > 2) track.open[i] = 1;
  return track;
}

const wrapM = (track, m) => ((m % track.length) + track.length) % track.length;

// Height of the road itself at sample s: hills, bridges and bumps, carried straight across any gap.
// cfg.heights: [distance, height] points, eased from one to the next. Two points at the same distance make a ledge.
export function roadY(track, s) {
  const c = track.cfg, H = c.heights, W = c.whoops;
  if (!H && !W) return 0;
  const m = wrapM(track, s * track.spacing);
  let y = 0;
  if (H) for (let k = 1; k < H.length; k++) {
    const [a, ya, style] = H[k - 1], [b, yb] = H[k];
    if (m < a || m >= b) continue;
    const t = (m - a) / (b - a);
    y = ya + (yb - ya) * (style === 'straight' ? t : t * t * (3 - 2 * t)); break;
  }
  if (W) for (const w of W) if (m > w.m && m < w.m + w.n * w.len) { const q = Math.sin(Math.PI * (m - w.m) / w.len); y += w.h * q * q; }
  return y;
}
// The gap at this point of the lap, if there is one.
export function gapAt(track, s) {
  if (!track.gaps.length) return null;
  const m = wrapM(track, s * track.spacing);
  for (const g of track.gaps) if (m > g.a + 0.01 && m < g.b - 0.01) return g;
  return null;
}
// Distance to the next gap ahead (Infinity if there is none on this track).
export function toGap(track, s) {
  let best = Infinity;
  for (const g of track.gaps) best = Math.min(best, wrapM(track, g.a - s * track.spacing));
  return best;
}
// Is the whole width good to drive on here (a deck or an earth bank, with no grass beside it)?
export const kindAt = (track, s) => track.kind[((Math.round(s) % track.n) + track.n) % track.n];
// Where a car is put back after a spell on its roof or in the water: never so close to a jump that it cannot get up to speed.
export function safeSpot(track, s) {
  const m = wrapM(track, s * track.spacing);
  for (const g of track.gaps) if (m > g.a - RUN_UP && m < g.b + 1) return (g.a - RUN_UP) / track.spacing;
  return s;
}
export const RUN_UP = 62, WATER = -1.2;      // metres of run-up; how far a car sinks

// Height of the driving surface at sample s and lateral offset: the road, plus any ramp standing on it.
export function groundAt(track, s, lat) {
  if (gapAt(track, s)) return WATER;
  const r = rampAt(track, s, lat);
  return roadY(track, s) + (r ? r.h * (wrapM(track, s * track.spacing) - r.m) / r.len : 0);
}
export function rampAt(track, s, lat) {
  const m = wrapM(track, s * track.spacing);
  for (const r of track.cfg.ramps) if (m >= r.m && m <= r.m + r.len && Math.abs(lat - r.lat) <= r.hw) return r;
  return null;
}

export function isDirt(track, s) {
  const k = kindAt(track, s); if (k) return k === 2;
  const m = wrapM(track, s * track.spacing);
  for (const [a, b] of track.cfg.dirt) if (m >= a && m <= b) return true;
  return false;
}

// Nearest centre-line sample. With a hint, only a window around it is searched
// (cheap, and it stops progress jumping across to another part of the circuit).
export function nearest(track, x, z, hint = -1, win = 30) {
  const { n, px, pz } = track;
  let best = 0, bestD = Infinity;
  if (hint < 0) {
    for (let i = 0; i < n; i++) {
      const dx = x - px[i], dz = z - pz[i], d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
  } else {
    const h = Math.round(hint);
    for (let o = -win; o <= win; o++) {
      const i = ((h + o) % n + n) % n;
      const dx = x - px[i], dz = z - pz[i], d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
  }
  const dx = x - px[best], dz = z - pz[best];
  const along = dx * track.tx[best] + dz * track.tz[best];
  const lat = dx * track.nx[best] + dz * track.nz[best];
  return { i: best, s: best + along / track.spacing, lat };
}

// World position/heading for a (fractional) sample index and a lateral offset.
export function trackPoint(track, s, lat = 0) {
  const n = track.n;
  const f = ((s % n) + n) % n;
  const i0 = Math.floor(f), i1 = (i0 + 1) % n, k = f - i0;
  const x = track.px[i0] + (track.px[i1] - track.px[i0]) * k;
  const z = track.pz[i0] + (track.pz[i1] - track.pz[i0]) * k;
  const nxv = track.nx[i0] + (track.nx[i1] - track.nx[i0]) * k;
  const nzv = track.nz[i0] + (track.nz[i1] - track.nz[i0]) * k;
  return { x: x + nxv * lat, z: z + nzv * lat, h: track.heading[i0], i: i0, y: track.y[i0] + (track.y[i1] - track.y[i0]) * k };
}

// Starting grid slot (0 = pole). Two columns, staggered, behind the line.
export function gridSlot(track, slot) {
  const back = 9 + Math.floor(slot / 2) * 9 + (slot % 2) * 4.5;   // metres behind the line
  const lat = slot % 2 === 0 ? 3.2 : -3.2;
  const s = -back / track.spacing;
  const p = trackPoint(track, s, lat);
  return { x: p.x, z: p.z, h: p.h, s };
}

// Simple centre-line driver used by the computer cars, ?auto=1 and the test bot.
// ai says what the car can do: { lat, latDirt, brake } (see cars.js).
// Returns { steer, throttle, brake, jump } for a car at (x,z,h) with forward speed vf.
export function autopilot(track, idx, x, z, h, vf, skill = 0.8, laneLat = 0, ai = { lat: 40, latDirt: 40, brake: 26 }) {
  const gap = toGap(track, idx), jump = gap < RUN_UP + 8 || !!gapAt(track, idx);      // coming up to a gap: straight down the middle, flat out
  if (jump) laneLat = Math.max(-3, Math.min(3, laneLat));
  const look = 7 + Math.abs(vf) * 0.35;
  const tp = trackPoint(track, idx + look / track.spacing, laneLat);
  let want = Math.atan2(tp.x - x, tp.z - z) - h;
  while (want > Math.PI) want -= 2 * Math.PI;
  while (want < -Math.PI) want += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, want * 2.6));
  // slow for the tightest bend inside the braking zone
  let vTarget = 80;
  const zone = Math.max(12 + vf * 1.3, vf * vf / (2 * ai.brake) + 6);
  const ahead = Math.round(zone / track.spacing);
  for (let o = 0; o < ahead; o += 3) {
    const at = ((Math.round(idx) + o) % track.n + track.n) % track.n, c0 = track.curv[at];
    if (Math.abs(c0) > 1e-4) {
      const c = Math.abs(c0) / Math.max(0.5, 1 - laneLat * c0);        // the inside lane is a tighter bend
      const vc = Math.sqrt(((isDirt(track, at) ? ai.latDirt : ai.lat) * skill) / c);
      const dist = o * track.spacing;
      const v = Math.sqrt(vc * vc + 2 * ai.brake * dist);   // speed we can still brake from
      if (v < vTarget) vTarget = v;
    }
  }
  let throttle = 0, brake = 0;
  if (vf < vTarget - 1) throttle = 1;
  else if (vf > vTarget + 2) brake = Math.min(1, (vf - vTarget) / 6);
  if (jump) { throttle = 1; brake = 0; }
  return { steer, throttle, brake, jump };
}
