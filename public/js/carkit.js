// Building blocks for the cars: small shapes, moulded bodyshells, wheels, paint and materials.
// Everything is made in code, forward = +z, left = +x, 1 unit = about 10 cm.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { plain } from './worldutil.js';

export const V = (x, y) => new THREE.Vector2(x, y), V3 = p => new THREE.Vector3(...p);

// ---------- shapes ----------
export const box = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
// box with rounded edges, for moulded plastic
export const slab = (w, h, d, r, x, y, z, rx = 0) => {
  const s = new THREE.Shape(), a = w / 2 - r, b = d / 2 - r;
  s.absarc(a, b, r, 0, Math.PI / 2); s.absarc(-a, b, r, Math.PI / 2, Math.PI); s.absarc(-a, -b, r, Math.PI, Math.PI * 1.5); s.absarc(a, -b, r, Math.PI * 1.5, Math.PI * 2);
  const e = Math.min(r, h / 2) * 0.5;
  return new THREE.ExtrudeGeometry(s, { depth: h - e * 2, bevelEnabled: true, bevelThickness: e, bevelSize: e, bevelOffset: -e, bevelSegments: 1, curveSegments: 3 }).translate(0, 0, -(h - e * 2) / 2).rotateX(Math.PI / 2 + rx).translate(x, y, z);
};
export const rod = (a, b, r, n = 10) => {
  const d = V3(b).sub(V3(a)), l = d.length();
  return new THREE.CylinderGeometry(r, r, l, n).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
};
export const pipe = (pts, r, seg = 20, n = 8) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(V3)), seg, r, n);
export const spin = (pts, n = 36) => new THREE.LatheGeometry(pts.map(p => V(...p)), n).rotateZ(-Math.PI / 2);   // profile [radius, along the axle]
export const drum = (r, l, x, y, z, n = 24) => new THREE.CylinderGeometry(r, r, l, n).rotateZ(Math.PI / 2).translate(x, y, z);   // lies across the car
export const plateOf = (pts, depth, bevel = 0) => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => V(...p))), { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
export const join = list => mergeGeometries(list.map(g => plain(g)));

// An oil damper with a real coil spring, from top to bottom.
export function shock(out, top, bot, size = 1, turns = 7) {
  const a = V3(top), ax = V3(bot).sub(a), L = ax.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), ax.clone().normalize());
  const onto = g => g.applyQuaternion(q).translate(a.x, a.y, a.z), coil = [], R = 0.135 * size;
  for (let k = 0; k <= 80; k++) { const t = k / 80, w = t * Math.PI * 2 * turns; coil.push([Math.cos(w) * R, -0.22 * size - t * (L - 0.36 * size), Math.sin(w) * R]); }
  out.spring.push(onto(pipe(coil, 0.026 * size, turns * 11, 5)));
  out.metal.push(onto(new THREE.CylinderGeometry(0.035 * size, 0.035 * size, L, 10).translate(0, -L / 2, 0)));
  out.gold.push(onto(new THREE.CylinderGeometry(0.092 * size, 0.092 * size, L * 0.5, 16).translate(0, -L * 0.27, 0)), onto(new THREE.CylinderGeometry(0.15 * size, 0.15 * size, 0.05, 18).translate(0, -0.2 * size, 0)));
  out.dark.push(onto(new THREE.CylinderGeometry(0.15 * size, 0.12 * size, 0.06, 18).translate(0, -L + 0.13 * size, 0)), onto(new THREE.SphereGeometry(0.08 * size, 10, 8)));
}
// body post with its clip, the giveaway of every RC car
export function post(out, x, y, z) { out.dark.push(rod([x, y - 0.3, z], [x, y + 0.12, z], 0.035)); out.metal.push(new THREE.TorusGeometry(0.06, 0.013, 6, 16).rotateX(Math.PI / 2 - 0.2).translate(x + 0.045, y + 0.05, z)); }

// ---------- moulded bodyshell ----------
// keys, tail to nose: [z, half width at the sill, half width at the waist, waist height, half width of the top, top height, crown]
// The sides go from the sill to the waist, the "glass" from the waist to the top, then the top goes across.
// Texture across: 0 left sill .. 0.16 waist .. 0.2-0.3 glass .. 0.34 edge .. 0.5 middle, then the same backwards. Down = nose to tail.
export function bodyshell(keys, { sill, arches = [], bulge = 0.045, soft = 0.055, edge = 0.1, nz = 84 }) {
  const K = keys.length, slope = [1, 2, 3, 4, 5, 6].map(c => {                       // smooth, but never overshoots a key
    const d = []; for (let i = 0; i < K - 1; i++) d.push((keys[i + 1][c] - keys[i][c]) / (keys[i + 1][0] - keys[i][0]));
    return keys.map((_, i) => (i === 0 ? d[0] : i === K - 1 ? d[K - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])));
  });
  // the wings rise over the wheels: height of the bulge at z, and how much of it applies at x
  const over = z => { let f = -9; for (const a of arches) { const R = a.r + 0.04, d = Math.abs(z - a.z); if (d < R) f = Math.max(f, a.y + Math.sqrt(R * R - d * d)); } return f; };
  const smax = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.max(a, b) + h * h * k / 4; };
  const base = z => {
    let i = 0; while (i < K - 2 && z > keys[i + 1][0]) i++;
    const a = keys[i], b = keys[i + 1], h = b[0] - a[0], t = Math.max(0, Math.min(1, (z - a[0]) / h)), t2 = t * t, t3 = t2 * t;
    return [1, 2, 3, 4, 5, 6].map((c, k) => (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * h * slope[k][i] + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * h * slope[k][i + 1]);
  };
  const at = z => { const k = base(z), f = over(z); if (f > 0) k[2] = smax(k[2], f, 0.08); return k; };
  const wing = (x, y, z) => { let a0 = null; for (const a of arches) if (Math.abs(z - a.z) < a.r + 0.04) a0 = a; if (!a0) return y; const f = over(z), t = Math.max(0, Math.min(1, (Math.abs(x) - (a0.inner - 0.16)) / 0.14)), w = t * t * (3 - 2 * t); return w > 0 ? y + (smax(y, f, 0.08) - y) * w : y; };
  const sideX = (z, y) => { const [ws, wb, yb] = at(z), t = Math.max(0, Math.min(1, (y - sill) / (yb - sill))); return ws + (wb - ws) * t + bulge * 4 * t * (1 - t); };
  const Z0 = keys[0][0], Z1 = keys[K - 1][0];
  // rows: even steps, plus a clean curve round every wheel arch
  const rows = [];
  for (let i = 0; i <= nz; i++) { const z = Z0 + (Z1 - Z0) * i / nz; if (!arches.some(a => Math.abs(z - a.z) < a.r + 0.005)) rows.push([z, sill]); }
  for (const a of arches) {
    rows.push([a.z - a.r, sill, 0], [a.z + a.r, sill, 1]);
    for (let i = 0; i <= 26; i++) { const w = Math.PI * i / 26; rows.push([a.z - Math.cos(w) * a.r, Math.max(sill, a.y + Math.sin(w) * a.r), i === 0 ? 0.1 : i === 26 ? 0.9 : 0.5]); }
  }
  rows.sort((p, q) => p[0] - q[0] || (p[2] || 0) - (q[2] || 0));
  const half = (z, y0) => {                                                          // [x, y, u] from the sill to the middle
    const [, wb, yb, wt, yt, c] = at(z), out = [], lerp = (a, b, t) => a + (b - a) * t, low = Math.min(y0, yb - 0.02);
    const gl = Math.hypot(wt - wb, yt - yb) || 1e-3, s1 = Math.min(soft, gl * 0.4), s2 = Math.min(edge, gl * 0.45, wt * 0.4), top = yb - soft;
    for (let i = 0; i <= 9; i++) { const y = lerp(Math.min(low, top), top, i / 9); out.push([sideX(z, y), y, 0.16 * Math.max(0, (y - sill) / (yb - sill))]); }
    const p0 = [sideX(z, top), top], p1 = [wb, yb], p2 = [lerp(wb, wt, s1 / gl), lerp(yb, yt, s1 / gl)], bez = (a, b, d, t) => [0, 1].map(k => (1 - t) ** 2 * a[k] + 2 * t * (1 - t) * b[k] + t * t * d[k]);
    for (const t of [0.35, 0.7, 1]) out.push([...bez(p0, p1, p2, t), 0.155 + 0.045 * t]);
    const q0 = [lerp(wb, wt, 1 - s2 / gl), lerp(yb, yt, 1 - s2 / gl)], q1 = [wt, yt], crown = x => yt + c * (1 - (x / wt) ** 2), q2 = [wt - s2, crown(wt - s2)];
    for (let i = 1; i <= 4; i++) out.push([lerp(p2[0], q0[0], i / 4), lerp(p2[1], q0[1], i / 4), 0.2 + 0.1 * i / 4]);
    for (const t of [0.25, 0.5, 0.75, 1]) out.push([...bez(q0, q1, q2, t), 0.3 + 0.04 * t]);
    for (let i = 1; i <= 7; i++) { const x = (wt - s2) * (1 - i / 7); out.push([x, crown(x), 0.34 + 0.16 * i / 7]); }
    for (let i = 13; i < out.length; i++) out[i][1] = wing(out[i][0], out[i][1], z);
    return out;
  };
  const pos = [], uv = [], idx = []; let N = 0;
  rows.forEach(([z, y0], r) => {
    const h = half(z, y0), line = [...h, ...h.slice(0, -1).reverse().map(([x, y, u]) => [-x, y, 1 - u])]; N = line.length;
    for (const [x, y, u] of line) { pos.push(x, y, z); uv.push(u, (z - Z0) / (Z1 - Z0)); }
    if (r) for (let j = 0; j < N - 1; j++) { const a = (r - 1) * N + j, b = a + N; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  { const n = geo.attributes.normal, mid = Math.floor(rows.length / 2) * N + (N - 1) / 2; if (n.getY(mid) < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]]; geo.setIndex(idx); geo.computeVertexNormals(); } }
  // flat ends
  const cap = front => {
    const r = front ? rows.length - 1 : 0, p = [], cx = new THREE.Vector3(); for (let j = 0; j < N; j++) p.push(V3(pos.slice((r * N + j) * 3, (r * N + j) * 3 + 3)));
    cx.set(0, (p[0].y + p[(N - 1) / 2].y) / 2, p[0].z); const t = [];
    for (let j = 0; j < N; j++) { const a = p[j], b = p[(j + 1) % N]; t.push(...(front ? [cx, a, b] : [cx, b, a]).flatMap(v => [v.x, v.y, v.z])); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(t, 3)); g.computeVertexNormals(); return g;
  };
  // a lip round a wheel arch. out: how far it stands proud, wide: how broad it is
  const lip = (a, s, out = 0.03, wide = 0.07) => {
    const prof = [[-0.13, 0], [out, 0], [out + 0.012, 0.02], [out * 0.8, wide], [-0.015, wide + 0.03]], p = [], ix = [], M = 30, w0 = Math.asin(Math.max(-0.95, Math.min(0.95, (sill - a.y) / a.r)));
    for (let i = 0; i <= M; i++) { const w = w0 + (Math.PI - 2 * w0) * i / M, z = a.z + Math.cos(w) * a.r, y = a.y + Math.sin(w) * a.r; for (const [dx, dr] of prof) p.push(s * (sideX(z, y) + dx), y + Math.sin(w) * dr, z + Math.cos(w) * dr); }
    for (let i = 0; i < M; i++) for (let j = 0; j < 4; j++) { const q = i * 5 + j, b = q + 5; ix.push(...(s > 0 ? [q, b, q + 1, b, b + 1, q + 1] : [q, q + 1, b, b, q + 1, b + 1])); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g.toNonIndexed();
  };
  return { geo, at, sideX, cap, lip, Z0, Z1, sill };
}

// ---------- paint ----------
// Draws on a bodyshell: a colour picture (clear = the player's colour shows) and a height picture for panel gaps.
export function liveryFor(shell, size, draw) {
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = size; return c; }, colour = mk(), height = mk(), g = colour.getContext('2d'), h = height.getContext('2d'), S = size, k = size / 1024;
  h.fillStyle = '#b0b0b0'; h.fillRect(0, 0, S, S);
  const { Z0, Z1, sill, at } = shell, Y = z => S * (1 - (z - Z0) / (Z1 - Z0));
  const U = { side: (s, z, y) => { const u = 0.16 * (y - sill) / (at(z)[2] - sill); return (s > 0 ? u : 1 - u) * S; }, glass: (s, z, t) => { const u = 0.2 + 0.1 * t; return (s > 0 ? u : 1 - u) * S; }, top: x => (0.5 - x * 0.16) * S };
  const trace = (c, pts, close = true) => { c.beginPath(); pts.forEach(p => c.lineTo(...p)); if (close) c.closePath(); };
  const P = {
    g, S, k, U, Y,
    side: (s, pts) => pts.map(([z, y]) => [U.side(s, z, y), Y(z)]), glass: (s, pts) => pts.map(([z, t]) => [U.glass(s, z, t), Y(z)]), top: pts => pts.map(([x, z]) => [U.top(x), Y(z)]),
    fill(pts, c) { g.fillStyle = c; trace(g, pts); g.fill(); },
    gap(pts, w = 3, close = false) { g.strokeStyle = 'rgba(5,6,8,0.75)'; g.lineWidth = w * k; g.lineJoin = 'round'; trace(g, pts, close); g.stroke(); h.strokeStyle = '#202020'; h.lineWidth = w * 1.7 * k; h.lineJoin = 'round'; trace(h, pts, close); h.stroke(); },
    window(pts) { g.fillStyle = '#080b0f'; trace(g, pts); g.fill(); g.strokeStyle = '#020303'; g.lineWidth = 6 * k; g.lineJoin = 'round'; g.stroke(); h.strokeStyle = '#6a6a6a'; h.lineWidth = 5 * k; trace(h, pts); h.stroke(); },
    // something upright on the side of the car, w x h units, drawn in a 0..w, 0..h box (h downwards)
    decal(s, z, y, w, hh, f) {
      const y1 = y + hh / 2, u1 = U.side(s, z, y1), u0 = U.side(s, z, y - hh / 2), per = S / (Z1 - Z0);
      g.save(); if (s > 0) g.transform(0, per, -(u1 - u0) / hh, 0, u1, Y(z) - per * w / 2); else g.transform(0, -per, (u0 - u1) / hh, 0, u1, Y(z) + per * w / 2); f(g, w, hh); g.restore();
    },
    // something lying on the top, readable from behind the car
    // (flip: readable from the front instead)
    roof(x, z, w, d, half, f, flip) { const per = S / (Z1 - Z0), px = 0.16 * S / half; g.save(); g.transform(px, 0, 0, per, U.top(0) - (x + w / 2) * px, Y(z) - per * d / 2); if (flip) { g.translate(w, d); g.rotate(Math.PI); } f(g, w, d); g.restore(); },
  };
  draw(P);
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  return { map: tex(colour, true), bumpMap: tex(height) };
}
// words that fill a w x h box
export const words = (txt, color, { font = '900', italic = true, back = null } = {}) => (g, w, h) => {
  if (back) { g.fillStyle = back; g.fillRect(0, 0, w, h); }
  g.save(); g.scale(w / 400, h / 100); g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${italic ? 'italic ' : ''}${font} 92px "Arial Black", "Segoe UI", Arial, sans-serif`; g.fillText(txt, 200, 55, 384); g.restore();
};
export const roundel = (n, disc = '#f1ede2', ink = '#101214') => (g, w, h) => {
  g.save(); g.scale(w / 100, h / 100); g.fillStyle = disc; g.beginPath(); g.arc(50, 50, 48, 0, 7); g.fill(); g.fillStyle = ink; g.font = 'italic 900 66px "Arial Black", "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, 48, 54, 80); g.restore();
};

// Glossy paint. uDirt goes from 0 to 1 as the car gets muddy, from the sills up.
export function paintMaterial(hex, livery, dirt, reach, extra = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color: hex, roughness: 0.36, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.1, ...(livery ? { map: livery.map, bumpMap: livery.bumpMap, bumpScale: 1.6 } : {}), ...extra });
  m.onBeforeCompile = sh => {
    sh.uniforms.uDirt = dirt; sh.uniforms.uReach = { value: new THREE.Vector2(...reach) };
    sh.vertexShader = 'varying vec3 vBody;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vBody = position;');
    sh.fragmentShader = `uniform float uDirt; uniform vec2 uReach; varying vec3 vBody; float mudAt;
      float h31(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n31(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
      ${sh.fragmentShader}`
      .replace('#include <map_fragment>', `${livery ? 'vec4 lv = texture2D(map, vMapUv); diffuseColor.rgb = mix(diffuseColor.rgb, lv.rgb / max(lv.a, 0.001), lv.a);' : ''}
        float mudLow = 1.0 - smoothstep(uReach.x, uReach.y, vBody.y), mudN = n31(vBody * 5.0) * 0.5 + n31(vBody * 14.0) * 0.3 + n31(vBody * 42.0) * 0.28;
        mudAt = uDirt * smoothstep(0.62 - mudLow * 0.42, 0.9 - mudLow * 0.3, mudN + mudLow * 0.2 + uDirt * 0.1) + uDirt * 0.12;
        mudAt = clamp(mudAt, 0.0, 0.94); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.19, 0.125, 0.07) * (0.75 + mudN * 0.5), mudAt);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.95, mudAt);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.clearcoat *= 1.0 - mudAt;');
  };
  m.customProgramCacheKey = () => 'carpaint' + (livery ? 1 : 0); return m;
}

// ---------- materials shared by every car ----------
let pal = null;
export function palette() {
  if (pal) return pal;
  const std = (color, roughness, metalness = 0, extra) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const two = { side: THREE.DoubleSide };
  const canvas = (s, draw, srgb) => { const c = document.createElement('canvas'); c.width = c.height = s; draw(c.getContext('2d'), s); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const weave = canvas(64, (g, s) => {                                        // 2x2 twill
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const up = ((x + y) >> 1) % 2, l = g.createLinearGradient(x * 8, y * 8, up ? x * 8 : x * 8 + 8, up ? y * 8 + 8 : y * 8); l.addColorStop(0, up ? '#16181b' : '#2b2f34'); l.addColorStop(0.5, up ? '#23262a' : '#41474e'); l.addColorStop(1, up ? '#16181b' : '#2b2f34'); g.fillStyle = l; g.fillRect(x * 8, y * 8, 8, 8); }
  }, true); weave.repeat.set(3, 3);
  pal = {
    dark: std(0x191a1c, 0.6), metal: std(0xb9bcc0, 0.26, 1), steel: std(0x6d7176, 0.42, 1), white: std(0xe4e0d6, 0.35), gold: std(0xc08a35, 0.28, 1), spring: std(0xd8a51c, 0.35, 0.2), blue: std(0x1f63b4, 0.28, 1), red: std(0xa81f1a, 0.42),
    rubber: std(0x1e1d1d, 0.94, 0, two), chrome: std(0xe3e6ea, 0.08, 1, two), rimWhite: std(0xe2ded4, 0.36, 0, two), rimDark: std(0x33373d, 0.3, 0.8, two), rimGold: std(0xb28a3c, 0.3, 0.9, two), glass: std(0x0b0e12, 0.05, 0.3), liner: std(0x0d0d0e, 0.95, 0, { side: THREE.BackSide }), cap: std(0x101113, 0.55),
    carbon: new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: weave, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.12 }),
    flag: std(0xd9571a, 0.8, 0, { side: THREE.DoubleSide }), head: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 3.2, 2.8) }),
  };
  return pal;
}

// ---------- wheels ----------
// Returns [[geometry, material name, casts a shadow], ...] for one wheel whose outside faces +x.
function lettering(txt, color) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 64; const g = c.getContext('2d'); g.fillStyle = color; g.font = 'italic 900 50px "Arial Black", "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const x of [256, 768]) g.fillText(txt, x, 34, 330);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}
export function wheel({ r, w, rim, tread, style, name, nameColor = '#e9e4d6' }) {
  const h = w / 2, ry = r * rim, tyre = [spin([[ry - 0.02, -h * 0.86], [ry + (r - ry) * 0.18, -h * 1.0], [ry + (r - ry) * 0.5, -h * 1.07], [r * 0.93, -h * 1.0], [r * 0.972, -h * 0.84], [r * 0.985, -h * 0.4], [r * 0.988, 0], [r * 0.985, h * 0.4], [r * 0.972, h * 0.84], [r * 0.93, h * 1.0], [ry + (r - ry) * 0.5, h * 1.07], [ry + (r - ry) * 0.18, h * 1.0], [ry - 0.02, h * 0.86]], 48)];
  const lug = (x, a, bw, bh, bd, tw = 0, rr = r) => tyre.push(new THREE.BoxGeometry(bw, bh, bd).rotateY(tw).translate(x, rr, 0).rotateX(a)), TAU = Math.PI * 2;
  if (tread === 'spike') for (let k = 0; k < 24; k++) for (const [x, off, tw] of [[0, 0, 0], [0.33, 0.5, 0.2], [-0.33, 0.5, -0.2], [0.62, 0, 0.2], [-0.62, 0, -0.2], [0.88, 0.5, 0], [-0.88, 0.5, 0]]) lug(x * h, (k + off) / 24 * TAU, w * 0.13, 0.08, 0.075, tw, r * (Math.abs(x) > 0.8 ? 0.965 : 0.995));
  if (tread === 'rib') { for (const x of [-0.7, -0.35, 0, 0.35, 0.7]) tyre.push(spin([[r * 0.97, (x - 0.1) * h], [r * 1.025, (x - 0.07) * h], [r * 1.025, (x + 0.07) * h], [r * 0.97, (x + 0.1) * h]], 48)); for (let k = 0; k < 30; k++) for (const s of [1, -1]) lug(s * h * 0.9, k / 30 * TAU, w * 0.12, 0.05, 0.06, 0, r * 0.965); }
  if (tread === 'rally') for (let k = 0; k < 26; k++) for (const [x, off, bw, tw] of [[0.2, 0, 0.3, 0.35], [-0.2, 0.5, 0.3, -0.35], [0.74, 0.4, 0.34, 0], [-0.74, 0.1, 0.34, 0]]) lug(x * h, (k + off) / 26 * TAU, w * 0.5 * bw * 1.25, 0.05, 0.088, tw, r * (Math.abs(x) > 0.5 ? 0.978 : 0.992));
  if (tread === 'slick') for (const x of [-0.42, 0.42]) tyre.push(spin([[r * 0.984, (x - 0.36) * h], [r * 1.0, (x - 0.33) * h], [r * 1.0, (x + 0.33) * h], [r * 0.984, (x + 0.36) * h]], 48));
  if (tread === 'paddle') for (let k = 0; k < 16; k++) { for (const s of [1, -1]) { lug(s * h * 0.5, (k + (s > 0 ? 0.5 : 0)) / 16 * TAU, w * 0.48, 0.15, 0.12, s * 0.62, r * 0.995); lug(s * h * 0.93, (k + (s > 0 ? 0.2 : 0.7)) / 16 * TAU, w * 0.16, 0.2, 0.15, 0, r * 0.94); } }
  const R = ry, dish = [spin([[R, -h * 0.9], [R * 0.95, -h * 0.9], [R * 0.9, -h * 0.6], [R * 0.9, h * 0.3], [R * 0.95, h * 0.86], [R * 1.05, h * 0.94], [R * 1.09, h * 0.88]], 48)], hub = [], steel = [drum(R * 0.62, 0.035, -h * 0.35, 0, 0, 28)];
  const spokes = (n, sw, sd, x, inner = 0.16, tilt = 0) => { for (let k = 0; k < n; k++) dish.push(slab(sw, sd, R * (0.95 - inner), Math.min(sw, 0.1) * 0.45, 0, 0, 0).rotateZ(Math.PI / 2).rotateX(Math.PI / 2).rotateZ(tilt).translate(x, R * (0.95 + inner) / 2, 0).rotateX(k / n * TAU)); };
  if (style === 'dish') { dish.push(spin([[R * 0.93, h * 0.2], [R * 0.6, h * 0.42], [R * 0.3, h * 0.36], [0.02, h * 0.36]], 40)); for (let k = 0; k < 8; k++) steel.push(drum(R * 0.085, 0.02, h * 0.46, 0, 0, 12).translate(0, R * 0.62, 0).rotateX(k / 8 * TAU)); hub.push(drum(0.1, 0.11, h * 0.5, 0, 0, 6)); }
  if (style === 'spoke') { for (let k = 0; k < 10; k++) for (const s of [-1, 1]) dish.push(new THREE.BoxGeometry(0.035, 0.05, R * 0.78).rotateZ(Math.PI / 2).rotateX(Math.PI / 2).rotateX(s * 0.13).translate(h * 0.62, R * 0.56, 0).rotateX(k / 10 * TAU)); dish.push(spin([[0.02, h * 0.74], [R * 0.2, h * 0.74], [R * 0.24, h * 0.5]], 28)); hub.push(drum(R * 0.13, 0.06, h * 0.8, 0, 0, 6)); }
  if (style === 'fat') { spokes(6, R * 0.3, 0.07, h * 0.66, 0.14); dish.push(spin([[0.02, h * 0.78], [R * 0.3, h * 0.78], [R * 0.36, h * 0.5]], 28)); for (let k = 0; k < 5; k++) steel.push(drum(0.022, 0.03, h * 0.82, 0, 0, 8).translate(0, R * 0.2, 0).rotateX(k / 5 * TAU)); hub.push(drum(R * 0.1, 0.05, h * 0.82, 0, 0, 16)); }
  if (style === 'bead') {
    spokes(5, R * 0.36, 0.1, h * 0.46, 0.2); dish.push(spin([[0.02, h * 0.62], [R * 0.3, h * 0.62], [R * 0.38, h * 0.3]], 28), spin([[R * 0.9, h * 0.8], [R * 0.92, h * 0.98], [R * 1.1, h * 0.98], [R * 1.12, h * 0.8]], 48));
    for (let k = 0; k < 16; k++) steel.push(drum(0.028, 0.05, h * 1.0, 0, 0, 6).translate(0, R * 1.01, 0).rotateX(k / 16 * TAU)); hub.push(drum(0.13, 0.16, h * 0.7, 0, 0, 6));
  }
  const out = [[join(tyre), 'rubber', true], [join(dish), { dish: 'rimWhite', spoke: 'rimDark', fat: 'rimGold', bead: 'chrome' }[style], false], [join([...steel, ...(style === 'dish' ? [] : hub)]), 'steel', false]];
  if (style === 'dish') out.push([join(hub), 'gold', false]);
  if (name) out.push([spin([[ry + (r - ry) * 0.92, h * 1.035], [ry + (r - ry) * 0.62, h * 1.075], [ry + (r - ry) * 0.36, h * 1.06]], 48), lettering(name, nameColor), false]);
  return out;
}
