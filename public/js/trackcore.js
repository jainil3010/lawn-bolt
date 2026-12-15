// Pure track maths (no three.js) so the browser game and the Node test bot share it.
// Coordinates: x/z ground plane in metres. Heading h: forward = (sin h, cos h).
// "Left" of travel = (cos h, -sin h). Lateral offsets are positive to the left.

// Scale: the cars are RC size, and 1 unit is about 10 cm (a car is ~4 units long).
export const TRACK_CFG = {
  halfWidth: 6.5,      // track half width
  kerbWidth: 0.9,      // brick edging outside the track
  wallOffset: 11,      // timber barrier distance from the centre line
  samples: 1000,
  // Closed loop of control points. The start/finish line is at the first point,
  // travelling towards the second.
  points: [
    [-10, -80], [50, -80], [105, -74], [135, -40], [116, 0], [68, 2], [25, -28],
    [-20, -28], [-34, 12], [8, 42], [66, 41], [113, 42], [132, 49], [139, 66], [132, 84], [113, 91],
    [60, 92], [0, 92], [-60, 92], [-112, 88], [-139, 60], [-127, 22], [-136, -18],
    [-131, -54], [-104, -78], [-60, -80],
  ],
  // Plank ramps, in units along the lap. They rise over `len`, then drop away.
  ramps: [
    { m: 715, len: 11, h: 2.3, lat: 0, hw: 7.4 },       // the big one, full width
    { m: 500, len: 9, h: 1.7, lat: 3.4, hw: 2.8 },      // optional, left side only
  ],
  // Loose-dirt stretches (everything else is paving)
  dirt: [[180, 300], [845, 985]],
  crateRows: [75, 285, 465, 660, 800, 1095],
};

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

export function buildTrack(cfg = TRACK_CFG) {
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
  return { n, px, pz, tx, tz, nx, nz, heading, curv, length, spacing, cfg };
}

const wrapM = (track, m) => ((m % track.length) + track.length) % track.length;

// Height of the driving surface at sample s and lateral offset (0 except on ramps).
export function groundAt(track, s, lat) {
  const r = rampAt(track, s, lat);
  return r ? r.h * (wrapM(track, s * track.spacing) - r.m) / r.len : 0;
}
export function rampAt(track, s, lat) {
  const m = wrapM(track, s * track.spacing);
  for (const r of track.cfg.ramps) if (m >= r.m && m <= r.m + r.len && Math.abs(lat - r.lat) <= r.hw) return r;
  return null;
}

export function isDirt(track, s) {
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
  return { x: x + nxv * lat, z: z + nzv * lat, h: track.heading[i0], i: i0 };
}

// Starting grid slot (0 = pole). Two columns, staggered, behind the line.
export function gridSlot(track, slot) {
  const back = 9 + Math.floor(slot / 2) * 9 + (slot % 2) * 4.5;   // metres behind the line
  const lat = slot % 2 === 0 ? 3.2 : -3.2;
  const s = -back / track.spacing;
  const p = trackPoint(track, s, lat);
  return { x: p.x, z: p.z, h: p.h, s };
}

// Simple centre-line driver used by ?auto=1 and by the test bot.
// Returns { steer, throttle, brake } for a car at (x,z,h) with forward speed vf.
export function autopilot(track, idx, x, z, h, vf, skill = 0.8, laneLat = 0) {
  const look = 7 + Math.abs(vf) * 0.35;
  const tp = trackPoint(track, idx + look / track.spacing, laneLat);
  let want = Math.atan2(tp.x - x, tp.z - z) - h;
  while (want > Math.PI) want -= 2 * Math.PI;
  while (want < -Math.PI) want += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, want * 2.6));
  // slow for the tightest bend inside the braking zone
  let vTarget = 80;
  const ahead = Math.round((12 + vf * 1.3) / track.spacing);
  for (let o = 0; o < ahead; o += 3) {
    const c = Math.abs(track.curv[((Math.round(idx) + o) % track.n + track.n) % track.n]);
    if (c > 1e-4) {
      const vc = Math.sqrt((40 * skill) / c);
      const dist = o * track.spacing;
      const v = Math.sqrt(vc * vc + 2 * 26 * dist);   // speed we can still brake from
      if (v < vTarget) vTarget = v;
    }
  }
  let throttle = 0, brake = 0;
  if (vf < vTarget - 1) throttle = 1;
  else if (vf > vTarget + 2) brake = Math.min(1, (vf - vTarget) / 6);
  return { steer, throttle, brake };
}
