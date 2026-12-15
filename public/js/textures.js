// Surfaces made in code. Each one is described once as a height + colour + roughness
// function, and turned into matching colour, normal and roughness maps, so light catches
// the same bumps that you see painted.
import * as THREE from 'three';

// ---------- tileable noise ----------
const TAB = new Float32Array(65536);
{ let a = 987654321; for (let i = 0; i < TAB.length; i++) { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; TAB[i] = a / 4294967296; } }
const hash = (x, y, s) => TAB[(Math.imul(x, 7919) + Math.imul(y, 104729) + Math.imul(s, 15485863)) >>> 7 & 65535];
// value noise on an fx by fy lattice over the 0..1 tile
function noise(u, v, fx, fy, s) {
  const x = u * fx, y = v * fy, xi = Math.floor(x), yi = Math.floor(y);
  let a = x - xi, b = y - yi; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
  const x0 = ((xi % fx) + fx) % fx, y0 = ((yi % fy) + fy) % fy, x1 = (x0 + 1) % fx, y1 = (y0 + 1) % fy;
  const p = hash(x0, y0, s), q = hash(x1, y0, s), r = hash(x0, y1, s), t = hash(x1, y1, s);
  return p + (q - p) * a + (r - p) * b + (p - q - r + t) * a * b;
}
function fbm(u, v, fx, fy, oct, s) {
  let sum = 0, amp = 0.5, tot = 0;
  for (let o = 0; o < oct; o++) { sum += noise(u, v, fx << o, fy << o, s + o) * amp; tot += amp; amp *= 0.5; }
  return sum / tot;
}
// distance to the nearest random point (0 at a point), plus that cell's id
const W = { d: 0, id: 0 };
function worley(u, v, f, s) {
  const x = u * f, y = v * f, xi = Math.floor(x), yi = Math.floor(y);
  let best = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = (((xi + i) % f) + f) % f, cy = (((yi + j) % f) + f) % f;
    const dx = xi + i + hash(cx, cy, s) - x, dy = yi + j + hash(cx, cy, s + 1) - y, d = dx * dx + dy * dy;
    if (d < best) { best = d; W.id = hash(cx, cy, s + 2); }
  }
  W.d = Math.sqrt(best); return W;
}
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const hex = h => [(h >> 16) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];

// ---------- map builder ----------
let ANISO = 4, SCALE = 1;
export function setTextureQuality(aniso, scale) { ANISO = aniso; SCALE = scale; }

function dataTex(data, w, h, srgb) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = ANISO;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true; return t;
}
const byte = v => (v <= 0 ? 0 : v >= 1 ? 255 : v * 255);

// paint(u, v, o) fills o.h (height), o.r/g/b (colour as seen on screen) and o.s (roughness)
function build(w, h, bump, paint) {
  w = Math.max(64, w * SCALE); h = Math.max(64, h * SCALE);
  const H = new Float32Array(w * h), col = new Uint8Array(w * h * 4), nrm = new Uint8Array(w * h * 4), rgh = new Uint8Array(w * h * 4);
  const o = { h: 0, r: 0, g: 0, b: 0, s: 1 };
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    paint((x + 0.5) / w, (y + 0.5) / h, o);
    H[i] = o.h; const k = i * 4;
    col[k] = byte(o.r); col[k + 1] = byte(o.g); col[k + 2] = byte(o.b); col[k + 3] = 255;
    rgh[k] = 255; rgh[k + 1] = byte(o.s); rgh[k + 2] = 0; rgh[k + 3] = 255;
  }
  normals(H, w, h, bump * w / 512, nrm);
  return { map: dataTex(col, w, h, true), normalMap: dataTex(nrm, w, h), roughnessMap: dataTex(rgh, w, h) };
}
function normals(H, w, h, k, out) {
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const l = H[y * w + (x + w - 1) % w], r = H[y * w + (x + 1) % w], d = H[((y + h - 1) % h) * w + x], u = H[((y + 1) % h) * w + x];
    const nx = (l - r) * k, ny = (d - u) * k, n = 1 / Math.sqrt(nx * nx + ny * ny + 1), j = i * 4;
    out[j] = (nx * n * 0.5 + 0.5) * 255; out[j + 1] = (ny * n * 0.5 + 0.5) * 255; out[j + 2] = (n * 0.5 + 0.5) * 255; out[j + 3] = 255;
  }
}
const set = (o, c, k) => { o.r = c[0] * k; o.g = c[1] * k; o.b = c[2] * k; };
const mix = (o, c, t) => { o.r = lerp(o.r, c[0], t); o.g = lerp(o.g, c[1], t); o.b = lerp(o.b, c[2], t); };

// ---------- surfaces ----------
const MOSS = hex(0x5b6335), SAND = hex(0x8b7c62), SOIL = hex(0x4b3a29);

// riven stone slabs, about 32 cm, u runs across the track
export function paving() {
  const tones = [0xa39a8a, 0xaca08a, 0x98938a, 0xb0a692, 0x9d9080].map(hex);
  const R = 4, C = 4;
  return build(1024, 1024, 15, (u, v, o) => {
    const wob = (fbm(u, v, 12, 12, 3, 3) - 0.5) * 0.012;
    const ry = (v + wob) * R, row = Math.floor(ry), rr = ((row % R) + R) % R;
    const shift = [0, 0.5, 0.22, 0.68][rr], cx = (u + wob) * C + shift, cl = Math.floor(cx), cc = ((cl % C) + C) % C;
    const fx = cx - cl, fy = ry - row, d = Math.min(fx, 1 - fx, fy, 1 - fy);
    const id = hash(cc, rr, 11), id2 = hash(cc, rr, 12);
    const stone = sm(0.012, 0.075, d), grain = fbm(u, v, 48, 48, 3, 21), riven = fbm(u + id, v + id2, 7, 7, 3, 31);
    const pit = sm(0.8, 0.95, fbm(u, v, 110, 110, 2, 41));
    const wear = Math.exp(-Math.pow((Math.abs(u - 0.5) - 0.17) / 0.09, 2));
    o.h = stone * (0.62 + riven * 0.34 + (fx - 0.5) * (id - 0.5) * 0.16) + grain * 0.1 - pit * stone * 0.05;
    set(o, tones[Math.floor(id * 5) % 5], 0.8 + id2 * 0.2 + (grain - 0.5) * 0.34 + (riven - 0.5) * 0.3 - pit * 0.05);
    const stain = sm(0.56, 0.78, fbm(u, v, 3, 3, 3, 51)); mix(o, hex(0x6f6a5c), stain * 0.35);
    mix(o, hex(0x4a453f), wear * 0.2 * (0.5 + grain));
    const joint = 1 - stone, mossy = sm(0.45, 0.62, fbm(u, v, 9, 9, 3, 61));
    if (joint > 0) { const g = 0.65 + noise(u, v, 220, 220, 71) * 0.55; mix(o, [lerp(SAND[0], MOSS[0], mossy) * g, lerp(SAND[1], MOSS[1], mossy) * g, lerp(SAND[2], MOSS[2], mossy) * g], joint * 0.94); }
    o.s = 0.9 - stone * 0.12 - wear * 0.14 + (grain - 0.5) * 0.2 + joint * 0.1;
  });
}

// packed earth with wheel ruts, tread prints and half-buried stones
export function dirt() {
  const A = hex(0x8a6a4a), B = hex(0x6a4e35), L = hex(0xa58864), S = hex(0x9a9186);
  return build(1024, 1024, 20, (u, v, o) => {
    const wig = (fbm(v, 0.3, 5, 1, 2, 5) - 0.5) * 0.03, big = fbm(u, v, 5, 5, 4, 7), fine = fbm(u, v, 60, 60, 2, 17), crumb = noise(u, v, 240, 240, 27);
    let rut = 0, print = 0;
    for (const c of [0.28, 0.4, 0.61, 0.73]) {
      const x = (u + wig - c) / 0.036, g = Math.exp(-x * x); rut += g;
      if (Math.abs(x) < 1) print += g * (Math.sin(v * 6.2832 * 46 + Math.abs(x) * 2.6) > 0.1 ? 1 : 0) * sm(0.35, 0.6, fbm(u, v, 4, 9, 2, 37));
    }
    worley(u, v, 26, 47);
    const big1 = W.id > 0.72 ? sm(0.34, 0.1, W.d) : 0, idS = W.id; worley(u, v, 80, 57);
    const grit = W.id > 0.6 ? sm(0.36, 0.1, W.d) : 0, st = Math.max(big1, grit * 0.5) * (1 - Math.min(1, rut) * 0.75);
    o.h = big * 0.7 + fine * 0.22 + crumb * 0.07 - rut * 0.34 - print * 0.13 + st * 0.4;
    set(o, A, 0.74 + (fine - 0.5) * 0.5 + crumb * 0.22);
    mix(o, B, sm(0.4, 0.75, big) * 0.6); mix(o, L, sm(0.5, 0.2, big) * 0.42);
    mix(o, B, Math.min(1, rut) * 0.42 + print * 0.14);
    if (st > 0.05) { const t = 0.6 + idS * 0.5; mix(o, [S[0] * t, S[1] * t, S[2] * t], st * 0.85); }
    o.s = 0.97 - Math.min(1, rut) * 0.14 - st * 0.14;
  });
}

// a row of clay bricks laid along v
export function brick() {
  const tones = [0x97503c, 0x8a4433, 0xa35c45, 0x7c4236, 0xa86a50].map(hex), N = 8;
  return build(256, 1024, 12, (u, v, o) => {
    const y = v * N + (noise(u, v, 4, 32, 2) - 0.5) * 0.05, k = Math.floor(y), id = hash(((k % N) + N) % N, 1, 3), f = y - k;
    const d = Math.min(f * 1.63, (1 - f) * 1.63, u, 1 - u), b = sm(0.025, 0.1, d);
    const g = fbm(u, v, 24, 96, 4, 13), pit = sm(0.72, 0.85, noise(u, v, 60, 240, 23));
    o.h = b * (0.8 + (id - 0.5) * 0.14) + g * 0.16 - pit * b * 0.15;
    set(o, tones[Math.floor(id * 5) % 5], 0.78 + (g - 0.5) * 0.6 - pit * 0.2);
    mix(o, hex(0xb9ad9a), sm(0.62, 0.8, fbm(u, v, 5, 20, 3, 33)) * 0.3);
    mix(o, [SAND[0] * (0.7 + g * 0.5), SAND[1] * (0.7 + g * 0.5), SAND[2] * (0.7 + g * 0.5)], 1 - b);
    o.s = 0.88 + (g - 0.5) * 0.2;
  });
}

// wood with the grain along v. boards: how many side by side across u
export function wood({ w = 256, h = 1024, boards = 1, light = 0xa98a66, dark = 0x6b5138, grey = 0.3, knots = 3, bump = 9, gap = 0.02, seed = 1, rough = 0.82 }) {
  const A = hex(light), B = hex(dark), G = hex(0x8d877c);
  return build(w, h, bump, (u, v, o) => {
    const x = u * boards, k = Math.floor(x), f = x - k, id = hash(k % boards, seed, 5);
    let warp = (fbm(u, v + id, 3 * boards, 4, 3, seed + 7) - 0.5) * 0.16, knot = 0;
    for (let q = 0; q < knots; q++) {
      const kx = 0.2 + hash(q, k, seed + 9) * 0.6, ky = hash(q, k, seed + 10), dx = (f - kx) * 1.0;
      let dy = v - ky; dy -= Math.round(dy); dy *= h / w * boards * 0.55;
      const d = Math.hypot(dx, dy); knot = Math.max(knot, sm(0.075, 0.03, d)); warp += Math.sign(dx) * 0.05 * Math.exp(-d * d * 60);
    }
    const ring = 0.5 + 0.5 * Math.sin((f + warp) * 46 + id * 30), fibre = fbm(u + warp * 0.1, v, 70 * boards, 5, 3, seed + 20), fine = noise(u, v, 128 * boards, 12, seed + 30);
    const crack = sm(0.78, 0.9, noise(u + warp * 0.08, v, 34 * boards, 4, seed + 40)) * sm(0.4, 0.6, noise(u, v, 8, 6, seed + 41));
    const e = Math.min(f, 1 - f), edge = sm(0, gap * 2, e);
    o.h = edge * 0.9 + ring * 0.1 + fibre * 0.26 + fine * 0.07 - crack * 0.5 - knot * 0.12;
    const t = Math.min(1, ring * 0.32 + (1 - fibre) * 0.5);
    const tone = 0.86 + id * 0.22 + (fine - 0.5) * 0.12;
    o.r = lerp(A[0], B[0], t) * tone; o.g = lerp(A[1], B[1], t) * tone; o.b = lerp(A[2], B[2], t) * tone;
    mix(o, G, grey * (0.45 + fbm(u, v, 4, 5, 3, seed + 50) * 1.0));
    mix(o, hex(0x2e2116), Math.min(1, knot * 0.75 + crack * 0.8 + (1 - edge) * 0.85));
    o.s = rough + (fibre - 0.5) * 0.2 + crack * 0.1;
  });
}

export function bark() {
  return build(256, 512, 26, (u, v, o) => {
    const w = (fbm(u, v, 4, 4, 3, 3) - 0.5) * 0.2, r = Math.abs(noise(u + w, v, 13, 5, 5) - 0.5) * 2, c = sm(0.05, 0.4, r), g = fbm(u, v, 30, 30, 3, 8);
    o.h = c * 0.8 + g * 0.3; set(o, hex(0x7a6651), 0.45 + c * 0.45 + (g - 0.5) * 0.4);
    mix(o, MOSS, sm(0.55, 0.75, fbm(u, v, 3, 4, 3, 13)) * 0.4); o.s = 0.95;
  });
}

// short lawn seen from above: a mat of tiny blades over soil
export function turf() {
  const S = Math.max(256, 1024 * SCALE), c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'); g.fillStyle = '#3a4320'; g.fillRect(0, 0, S, S);
  let a = 77; const rnd = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
  const N = 15000 * (SCALE * SCALE > 0.5 ? 1.7 : 0.7), k = S / 1024;
  for (let i = 0; i < N; i++) {
    const t = i / N, x = rnd() * S, y = rnd() * S, an = rnd() * 6.283, l = (14 + rnd() * 20) * k, dry = rnd() < 0.07;
    const v = 0.5 + t * 0.6 + (rnd() - 0.5) * 0.22;
    g.strokeStyle = dry ? `rgb(${150 * v | 0},${136 * v | 0},${82 * v | 0})` : `rgb(${(88 + rnd() * 26) * v | 0},${(114 + rnd() * 18) * v | 0},${(46 + rnd() * 14) * v | 0})`;
    g.lineWidth = (1.1 + rnd() * 1.5) * k;
    const bx = Math.cos(an) * l, by = Math.sin(an) * l, cx = (rnd() - 0.5) * 9 * k, cy = (rnd() - 0.5) * 9 * k;
    for (const ox of x + bx > S || x + bx < 0 ? [0, x + bx > S ? -S : S] : [0]) for (const oy of y + by > S || y + by < 0 ? [0, y + by > S ? -S : S] : [0]) {
      g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + bx / 2 + cx + ox, y + by / 2 + cy + oy, x + bx + ox, y + by + oy); g.stroke();
    }
  }
  return fromCanvas(c, 5, () => 0.92);
}

// any canvas drawing becomes a full material: brightness is used as height
export function fromCanvas(c, bump, rough) {
  const w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data;
  const H = new Float32Array(w * h), nrm = new Uint8Array(w * h * 4), rgh = new Uint8Array(w * h * 4), col = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = ((h - 1 - y) * w + x) * 4, i = y * w + x, k = i * 4, l = (d[s] + d[s + 1] + d[s + 2]) / 765;
    col[k] = d[s]; col[k + 1] = d[s + 1]; col[k + 2] = d[s + 2]; col[k + 3] = 255; H[i] = l;
    rgh[k + 1] = byte(rough(l)); rgh[k] = rgh[k + 3] = 255;
  }
  normals(H, w, h, bump * w / 512, nrm);
  return { map: dataTex(col, w, h, true), normalMap: dataTex(nrm, w, h), roughnessMap: dataTex(rgh, w, h) };
}

// overlapping wall boards (v runs up the wall)
export function siding() {
  const A = hex(0xd9d0bd);
  return build(256, 512, 16, (u, v, o) => {
    const y = v * 8, f = y - Math.floor(y), g = fbm(u, v, 6, 160, 3, 3), dirtS = fbm(u, v, 14, 3, 4, 9);
    o.h = (1 - f) * 0.5 + g * 0.05 + sm(0, 0.05, f) * 0.3; set(o, A, 0.9 + (g - 0.5) * 0.1 - sm(0.9, 1, f) * 0.42);
    mix(o, hex(0x8f8671), sm(0.5, 0.8, dirtS) * 0.35); o.s = 0.62 + g * 0.2;
  });
}
// clay roof tiles (v runs up the slope)
export function roofTiles() {
  const tones = [0x8c4a36, 0x7a3f30, 0x99573f, 0x6d4034].map(hex);
  return build(512, 512, 22, (u, v, o) => {
    const y = v * 8, r = Math.floor(y), f = y - r, x = u * 8 + (r % 2) * 0.5, c = Math.floor(x), q = x - c, id = hash(c % 8, r, 3), g = fbm(u, v, 30, 30, 3, 5);
    const e = sm(0, 0.05, Math.min(q, 1 - q)); o.h = (1 - f) * 0.7 * e + g * 0.14; set(o, tones[Math.floor(id * 4) % 4], (0.75 + g * 0.45) * (0.4 + 0.6 * e) * (1 - sm(0.86, 1, f) * 0.5));
    mix(o, MOSS, sm(0.6, 0.8, fbm(u, v, 4, 4, 3, 15)) * 0.45); o.s = 0.85;
  });
}
// fired clay: chalky bloom and water marks
export function clay() {
  return build(512, 256, 5, (u, v, o) => {
    const g = fbm(u, v, 40, 20, 4, 3), bl = sm(0.48, 0.75, fbm(u, v, 6, 4, 4, 9)), ring = noise(u, v, 2, 60, 19);
    o.h = g * 0.5 + ring * 0.25; set(o, hex(0xa9583a), 0.8 + (g - 0.5) * 0.4 + (ring - 0.5) * 0.1);
    mix(o, hex(0xcbb29c), bl * 0.42); mix(o, MOSS, sm(0.25, 0, v) * sm(0.4, 0.7, fbm(u, v, 8, 6, 3, 29)) * 0.55); o.s = 0.9;
  });
}
// tiny ripples for the paddling pool
export function ripples() {
  return build(256, 256, 7, (u, v, o) => { o.h = fbm(u, v, 5, 5, 3, 3); o.r = o.g = o.b = 1; o.s = 1; }).normalMap;
}

// a spray of leaves on a clear background, used for trees, hedges and pot plants
export function leafSpray(kind = 0) {
  const S = Math.max(256, 512 * SCALE), c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'); let a = 1234 + kind * 999; const rnd = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
  g.lineCap = 'round';
  const leaf = (x, y, an, l, v) => {
    g.save(); g.translate(x, y); g.rotate(an);
    const w = l * (kind ? 0.3 : 0.36), R = (kind ? 74 : 92) + rnd() * 26, G = (kind ? 104 : 118) + rnd() * 22, B = (kind ? 48 : 46) + rnd() * 16;
    for (const s of [1, -1]) {
      const t = v * (s > 0 ? 1.08 : 0.86); g.fillStyle = `rgb(${R * t | 0},${G * t | 0},${B * t | 0})`;
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(l * 0.25, s * w, l * 0.7, s * w * 0.8, l, 0); g.lineTo(0, 0); g.fill();
    }
    g.strokeStyle = `rgba(190,205,130,${0.35 * v})`; g.lineWidth = Math.max(1, l * 0.03); g.beginPath(); g.moveTo(0, 0); g.lineTo(l * 0.9, 0); g.stroke(); g.restore();
  };
  for (let t = 0; t < 9; t++) {
    const an = t / 9 * 6.283 + rnd() * 0.5, len = S * (0.3 + rnd() * 0.12), x1 = S / 2 + Math.cos(an) * len, y1 = S / 2 + Math.sin(an) * len;
    g.strokeStyle = '#4f4229'; g.lineWidth = S * 0.008; g.beginPath(); g.moveTo(S / 2, S / 2); g.lineTo(x1, y1); g.stroke();
    for (let k = 2; k < 9; k++) for (const s of [1, -1]) { const q = k / 8; leaf(S / 2 + (x1 - S / 2) * q, S / 2 + (y1 - S / 2) * q, an + s * (0.55 + rnd() * 0.5), S * (0.085 + rnd() * 0.04), 0.5 + q * 0.45 + rnd() * 0.15); }
    leaf(x1, y1, an, S * 0.1, 1.05);
  }
  // give clear pixels a leaf colour so edges do not turn dark when seen from far away
  const d = g.getImageData(0, 0, S, S).data, out = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S * 4; i += 4) { const al = d[i + 3]; if (al < 8) { out[i] = 78; out[i + 1] = 98; out[i + 2] = 42; } else { out[i] = d[i]; out[i + 1] = d[i + 1]; out[i + 2] = d[i + 2]; } out[i + 3] = al; }
  const t = dataTex(out, S, S, true); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
