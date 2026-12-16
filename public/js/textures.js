// Surfaces made in code (the photo surfaces are in assets.js). Each one is described once as a height + colour + roughness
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
const MOSS = hex(0x5b6335);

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
// tiny ripples for the paddling pool
export function ripples() {
  return build(256, 256, 7, (u, v, o) => { o.h = fbm(u, v, 5, 5, 3, 3); o.r = o.g = o.b = 1; o.s = 1; }).normalMap;
}

// floor of the workshop: power-floated concrete, worn smooth in places. worn: 0..1 how polished
export function concrete(color = 0x9a978f, worn = 0.5) {
  const A = hex(color), dark = hex(0x4a4742);
  return build(512, 512, 5, (u, v, o) => {
    const big = fbm(u, v, 3, 3, 4, 3), mid = fbm(u, v, 14, 14, 3, 11), fine = noise(u, v, 220, 220, 5), swirl = noise(u + big * 0.12, v, 34, 9, 8);
    o.h = mid * 0.3 + fine * 0.12 + swirl * 0.08; set(o, A, 0.8 + big * 0.28 + (fine - 0.5) * 0.12 + (swirl - 0.5) * 0.06);
    mix(o, dark, sm(0.58, 0.82, fbm(u, v, 5, 5, 4, 31)) * 0.3); o.s = lerp(0.78, 0.34, worn * sm(0.35, 0.62, big)) + mid * 0.1;
  });
}
// short looped carpet
export function carpet(color = 0x3c6a58) {
  const A = hex(color);
  return build(512, 512, 14, (u, v, o) => {
    const x = u * 96, y = v * 96, r = Math.floor(y), fx = x + (r % 2) * 0.5, cx = Math.floor(fx), q = Math.hypot(fx - cx - 0.5, (y - r - 0.5) * 1.2), id = hash(cx % 96, r, 7), f = noise(u, v, 256, 256, 3);
    const top = sm(0.62, 0.1, q); o.h = top * 0.8 + f * 0.3 + id * 0.25; set(o, A, (0.45 + top * 0.5 + f * 0.25) * (0.82 + id * 0.3) * (0.9 + fbm(u, v, 4, 4, 3, 9) * 0.25)); o.s = 0.97;
  });
}
// wood shavings and dust over concrete
export function sawdust() {
  const A = hex(0xc9a26a), B = hex(0xe2c490), D = hex(0x8c6a3e);
  return build(512, 512, 10, (u, v, o) => {
    const f = noise(u, v, 190, 190, 3), c = fbm(u, v, 60, 24, 2, 5), b = fbm(u, v, 5, 5, 3, 12); o.h = f * 0.5 + c * 0.7; set(o, A, 0.8 + b * 0.3 + (f - 0.5) * 0.25); mix(o, B, sm(0.6, 0.75, c) * 0.8); mix(o, D, sm(0.42, 0.28, c) * 0.5); o.s = 0.95;
  });
}
// painted building blocks (u: 4 blocks across, v: 8 courses)
export function blockwork(color = 0xd8d6cc) {
  const A = hex(color);
  return build(512, 512, 14, (u, v, o) => {
    const y = v * 8, r = Math.floor(y), x = u * 4 + (r % 2) * 0.5, c = Math.floor(x), e = Math.min((x - c) * 2, (1 - x + c) * 2, y - r, 1 - y + r), j = sm(0.02, 0.07, e), f = noise(u, v, 128, 128, 3), id = hash(c % 4, r, 2);
    o.h = j * 0.6 + f * 0.22; set(o, A, (0.84 + id * 0.08 + f * 0.1) * (0.72 + j * 0.28)); mix(o, hex(0x8a8576), sm(0.55, 0.8, fbm(u, v, 3, 3, 4, 15)) * 0.22); o.s = 0.75;
  });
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
// polished stone slabs, two by two on one tile of the picture. seam: how dark the joints are
export function marble(color = 0xe9e1d2, vein = 0xa8967c, seam = 0.35) {
  const A = hex(color), V = hex(vein);
  return build(1024, 1024, 2, (u, v, o) => {
    const x = u * 2, y = v * 2, c = Math.floor(x), r = Math.floor(y), id = hash(c, r, 5), e = Math.min(x - c, 1 - x + c, y - r, 1 - y + r), j = sm(0.0025, 0.006, e);
    const w = fbm(u, v, 4, 4, 5, 3 + c + r * 2), q = fbm(u, v, 3, 5, 5, 21 + c * 3 + r), line = Math.max(0, 1 - Math.abs(w - 0.5) * 26) * sm(0.4, 0.62, q), cloud = fbm(u, v, 7, 7, 4, 40 + c + r);
    o.h = j * 0.5; set(o, A, (0.93 + id * 0.07 + (cloud - 0.5) * 0.14) * (1 - seam + seam * j)); mix(o, V, line * 0.5 + sm(0.6, 0.85, cloud) * 0.16); o.s = 0.16 + cloud * 0.1 + (1 - j) * 0.5;
  });
}
// town road: tar with small stones in it, worn pale by tyres, patched and cracked
export function asphalt(color = 0x66645f) {
  const A = hex(color), dark = hex(0x2e2d2c), dust = hex(0x9a8a70);
  return build(1024, 1024, 2.4, (u, v, o) => {
    const f = noise(u, v, 512, 512, 3), g = noise(u, v, 256, 256, 9), big = fbm(u, v, 3, 3, 4, 5), mid = fbm(u, v, 18, 18, 3, 21), w = fbm(u, v, 5, 5, 5, 33), crack = Math.max(0, 1 - Math.abs(w - 0.5) * 90) * sm(0.5, 0.66, fbm(u, v, 4, 4, 3, 44));
    const patch = sm(0.64, 0.655, fbm(u, v, 3, 4, 2, 71));
    o.h = f * 0.35 + g * 0.3 - crack * 0.9 + patch * 0.15; set(o, A, 0.74 + big * 0.36 + (f - 0.5) * 0.34 + (g - 0.5) * 0.16); mix(o, dark, crack * 0.75 + patch * 0.3 + sm(0.68, 0.85, mid) * 0.18); mix(o, dust, sm(0.5, 0.8, big) * 0.26); o.s = 0.86 - patch * 0.12 + g * 0.1;
  });
}
// footpath of interlocking cement blocks in two colours (8 x 16 blocks on a tile)
export function pathBlocks(a = 0xb4563c, b = 0xc9b892) {
  const A = hex(a), B = hex(b), dirt = hex(0x5a4c3c);
  return build(1024, 1024, 3.6, (u, v, o) => {
    const wob = Math.sin(v * 16 * Math.PI * 2) * 0.045, y = v * 16, r = Math.floor(y), x = u * 8 + (r % 2) * 0.5 + wob, c = Math.floor(x), e = Math.min((x - c) * 2, (1 - x + c) * 2, y - r, 1 - y + r), j = sm(0.03, 0.13, e), id = hash(((c % 8) + 8) % 8, r, 6), f = noise(u, v, 256, 256, 3), big = fbm(u, v, 3, 3, 4, 17);
    const C = (c + (r >> 1)) % 4 === 0 ? B : A; o.h = j * 0.7 + f * 0.25 + id * 0.12; set(o, C, (0.74 + id * 0.22 + (f - 0.5) * 0.2)); mix(o, dirt, (1 - j) * 0.7 + sm(0.45, 0.8, big) * 0.4); o.s = 0.9;
  });
}
