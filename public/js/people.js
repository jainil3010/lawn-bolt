// What the people in crowd.js look like. Every kind of person is one shape; arms, legs and cloth are bent on the
// graphics card, so a hundred people cost about as much as a few cars. Also used, undressed of movement, for shop dummies.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTex } from './worldutil.js';

const HIP = 8.6, KNEE = 4.7, SHOULDER = 13.3, ELBOW = 10.6, TAU = Math.PI * 2;
const SKIN = 0, TOP = 1, LOW = 2, HAIR = 3, SHOE = 4, TRIM = 5, DARK = 6, WHITE = 7;      // which colour a piece has
const BODY = 0, LEG_L = 1, LEG_R = 2, ARM_L = 3, ARM_R = 4, CLOTH = 5;                    // and what moves it

// a tube through rings [y, x, z, half width, half depth]
function loft(rings, seg) {
  const pos = [], idx = [], n = rings.length;
  for (const [y, x, z, rx, rz] of rings) for (let k = 0; k < seg; k++) { const a = k / seg * TAU; pos.push(x + Math.sin(a) * rx, y, z + Math.cos(a) * rz); }
  for (let r = 0; r < n - 1; r++) for (let k = 0; k < seg; k++) { const a = r * seg + k, b = r * seg + (k + 1) % seg, c = a + seg, d = b + seg; idx.push(a, b, c, b, d, c); }
  for (const [r, up] of [[0, false], [n - 1, true]]) { const c = pos.length / 3, q = rings[r]; pos.push(q[1], q[0], q[2]); for (let k = 0; k < seg; k++) { const a = r * seg + k, b = r * seg + (k + 1) % seg; if (up) idx.push(a, b, c); else idx.push(b, a, c); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const egg = (x, y, z, rx, ry, rz, seg, cut = 1) => { const n = Math.max(3, Math.round(seg * 0.6)), r = []; for (let k = 0; k <= n; k++) { const a = (k / n * cut - 0.5) * Math.PI, c = Math.max(0.02, Math.cos(a)); r.push([y + Math.sin(a) * ry, x, z, rx * c, rz * c]); } return loft(r, seg); };
const mark = (g, slot, limb) => { const n = g.attributes.position.count, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = slot; a[i * 2 + 1] = limb; } g.setAttribute('part', new THREE.BufferAttribute(a, 2)); g.deleteAttribute('uv'); return g; };

// kind: 0 man, 1 woman, 2 man in a kurta, 3 woman in a saree, 4 child. fine: more corners, and a face
export function bodyGeo(kind, fine = true) {
  const S = fine ? 12 : 6, P = [], put = (g, slot, limb = BODY) => P.push(mark(g, slot, limb)), her = kind === 1 || kind === 3, W = her ? 0.9 : kind === 4 ? 0.92 : 1;
  for (const [s, L] of [[1, LEG_L], [-1, LEG_R]]) {
    const x = s * 0.9 * W, slim = her ? 0.84 : 1, low = kind === 3 ? SKIN : LOW;
    if (kind === 4) { put(loft([[8.9, x, 0, 0.98, 1.05], [6.6, x, 0, 0.92, 0.95], [5.2, x, 0.04, 0.86, 0.88]], S), LOW, L); put(loft([[5.4, x, 0.05, 0.56, 0.6], [4.4, x, 0.02, 0.5, 0.54], [2.8, x, -0.06, 0.5, 0.56], [1.5, x, 0, 0.4, 0.44]], S), SKIN, L); put(loft([[1.9, x, 0, 0.47, 0.5], [0.7, x, 0, 0.45, 0.5]], S), WHITE, L); }
    else put(loft([[9, x * 0.95, 0, 1.0 * slim, 1.08], [7.4, x, 0, 0.9 * slim, 0.95 * slim], [5.2, x, 0.04, 0.68 * slim, 0.74 * slim], [4.5, x, 0.03, 0.65 * slim, 0.7 * slim], [3, x, -0.08, 0.62 * slim, 0.7 * slim], [1.2, x, 0, her ? 0.42 : 0.62, her ? 0.46 : 0.68], [0.72, x, 0.02, her ? 0.42 : 0.66, her ? 0.46 : 0.74]], S), low, L);
    // shoes: upper, toe and sole
    put(egg(x, 0.62, 0.5, 0.52, 0.46, 1.28, S), SHOE, L); put(loft([[0.02, x, 0.5, 0.5, 1.28], [0.1, x, 0.5, 0.56, 1.36], [0.3, x, 0.5, 0.56, 1.36], [0.34, x, 0.5, 0.5, 1.28]], S), kind === 0 || kind === 4 ? WHITE : DARK, L);
    const full = kind === 2, A = s > 0 ? ARM_L : ARM_R, ax = s * 2.05 * W;
    put(loft([[14.0, ax * 0.76, 0, 0.3, 0.42], [13.75, ax * 0.86, 0, 0.5, 0.6], [13.2, ax * 0.95, 0, 0.58, 0.66], [12.2, ax * 1.03, 0, 0.54, 0.61], ...(full ? [[10.6, ax * 1.1, 0, 0.5, 0.54], [8.5, ax * 1.13, 0.06, 0.44, 0.48], [8.35, ax * 1.13, 0.06, 0.46, 0.5]] : [[11.5, ax * 1.07, 0, 0.52, 0.58], [11.3, ax * 1.07, 0, 0.49, 0.55]])], S), TOP, A);
    put(loft([[full ? 8.7 : 11.7, ax * 1.08, 0, 0.44, 0.48], ...(full ? [] : [[10.6, ax * 1.1, 0, 0.4, 0.43]]), [8.4, ax * 1.13, 0.05, 0.29, 0.33]], S), SKIN, A);
    put(egg(ax * 1.13, 7.75, 0.1, 0.24, 0.78, 0.42, S), SKIN, A); if (fine) put(egg(ax * 1.07, 7.95, 0.42, 0.13, 0.42, 0.15, 6), SKIN, A);
    if (kind === 3 || kind === 1) for (const y of [8.6, 8.8]) put(loft([[y, ax * 1.13, 0.05, 0.36, 0.4], [y + 0.12, ax * 1.13, 0.05, 0.36, 0.4]], S), TRIM, A);      // bangles
  }
  // the trunk
  const chest = her ? 0.14 : 0;
  put(loft([[8.2, 0, 0, 1.72 * W, 1.12], [8.9, 0, 0, 1.74 * W, 1.14], [10.1, 0, 0, (her ? 1.32 : 1.56) * W, 0.98], [11.4, 0, chest, 1.7 * W, 1.12 + chest], [12.4, 0, chest, 1.92 * W, 1.14 + chest], [13.3, 0, 0, 2.02 * W, 1.0], [13.85, 0, -0.02, 1.6 * W, 0.82], [14.2, 0, -0.02, 0.86, 0.68]], S + (fine ? 4 : 2)), TOP);
  if (kind === 0 || kind === 4) { put(loft([[8.25, 0, 0, 1.78 * W, 1.18], [7.9, 0, 0, 1.76 * W, 1.16]].reverse(), S), kind ? TOP : DARK); }
  const skirt = (bottom, wide, deep, slot) => { const r = []; for (let k = 0; k <= (fine ? 8 : 4); k++) { const t = k / (fine ? 8 : 4), y = bottom + (9.4 - bottom) * t; r.push([y, 0, 0, wide + (1.74 * W - wide) * t ** 0.7, deep + (1.16 - deep) * t ** 0.7]); } put(loft(r, S + (fine ? 6 : 2)), slot, CLOTH); put(loft([[bottom - 0.02, 0, 0, wide + 0.04, deep + 0.04], [bottom + 0.55, 0, 0, wide + 0.03, deep + 0.03]], S + (fine ? 6 : 2)), TRIM, CLOTH); };
  if (kind === 1) skirt(6.2, 1.9, 1.35, TOP); if (kind === 2) skirt(4.4, 2.05, 1.5, TOP); if (kind === 3) skirt(0.75, 1.85, 1.65, LOW);
  if (kind === 3) {                                       // the end of the saree, over the left shoulder and down the back
    const cloth = []; for (const [x, y, z] of [[-1.5, 9.4, 1.05], [-0.4, 10.6, 1.36], [0.5, 12.0, 1.74], [1.2, 13.2, 1.42], [1.55, 14.0, 0.6], [1.6, 14.25, 0], [1.6, 13.4, -1.0], [1.5, 11.5, -1.35], [1.5, 9, -1.5], [1.55, 6.4, -1.75]]) cloth.push([x, y, z]);
    const pos = [], idx = []; cloth.forEach(([x, y, z], k) => { const back = k > 5; pos.push(x - 0.75, y + (back ? 0 : 0.5), z, x + 0.75, y - (back ? 0 : 0.5), z * (k > 4 ? 1 : 0.8)); if (k) { const a = k * 2 - 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2, a, a + 2, a + 1, a + 1, a + 2, a + 3); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const nn = g.attributes.normal, pp = g.attributes.position; for (let i = 0; i < nn.count; i++) { const l = Math.hypot(pp.getX(i), pp.getZ(i), 0.6); nn.setXYZ(i, pp.getX(i) / l * 0.6, 0.35, pp.getZ(i) / l); } put(g, LOW);
  }
  if (kind === 2 && fine) for (let k = 0; k < 4; k++) put(egg(0, 13.2 - k * 0.6, 1.05 + (k ? 0.08 : 0), 0.08, 0.08, 0.05, 5), TRIM);
  // head
  const hx = 0.8, hy = 1.1, hz = 0.94, cy = 15.75;
  put(loft([[13.9, 0, -0.05, 0.62, 0.6], [14.4, 0, -0.04, 0.52, 0.54], [15.1, 0, 0, 0.5, 0.56]], S), SKIN); put(egg(0, cy, 0.06, hx, hy, hz, S), SKIN);
  if (fine) {
    put(egg(0, cy - 0.14, hz + 0.02, 0.13, 0.24, 0.17, 6), SKIN); for (const s of [1, -1]) { put(egg(s * hx, cy - 0.06, 0, 0.1, 0.24, 0.16, 6), SKIN); put(egg(s * 0.3, cy + 0.12, hz - 0.1, 0.12, 0.07, 0.09, 6), DARK); put(egg(s * 0.31, cy + 0.34, hz - 0.12, 0.2, 0.045, 0.08, 6), HAIR); } put(egg(0, cy - 0.5, hz - 0.16, 0.23, 0.035, 0.07, 6), DARK);
    if (kind === 3) put(egg(0, cy + 0.42, hz - 0.06, 0.07, 0.07, 0.05, 5), TRIM);
  }
  const cap = egg(0, cy + 0.2, -0.12, hx + 0.1, hy + 0.08, hz + 0.1, S + 2); { const p = cap.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), turn = Math.abs(Math.atan2(p.getX(i) / hx, (z + 0.12) / hz)), front = turn < 1.15, floor = front ? cy + 0.52 : turn < 1.75 ? cy + 0.05 : cy - (her ? 0.85 : 0.72); if (p.getY(i) < floor) { const k = Math.max(0.55, Math.sqrt(Math.max(0.05, 1 - ((floor - cy) / hy) ** 2))), l = Math.hypot(p.getX(i) / hx, (z - 0.06) / hz) || 1; p.setXYZ(i, p.getX(i) / l * k * 1.07, floor, 0.06 + (z - 0.06) / l * k * 1.07); } } cap.computeVertexNormals(); } put(cap, HAIR);
  if (kind === 1) put(loft([[12.2, 0, -1.2, 0.62, 0.2], [13.6, 0, -1.12, 0.85, 0.3], [15, 0, -0.72, 0.86, 0.42], [15.9, 0, -0.6, 0.8, 0.5]], S), HAIR); if (kind === 3) put(egg(0, 15.3, -1.05, 0.55, 0.5, 0.42, S), HAIR);
  const g = mergeGeometries(P); g.deleteAttribute('uv'); g.computeBoundingSphere(); return g;
}

// A shop dummy: the same body with fixed colours, to be merged with the rest of the shop
export function dummyGeo(kind, top, low) {
  const g = bodyGeo(kind, false).toNonIndexed(), p = g.attributes.part, n = p.count, c = new Float32Array(n * 3), col = new THREE.Color();
  for (let i = 0; i < n; i++) { const s = p.getX(i); col.set(s === TOP ? top : s === LOW ? low : s === TRIM ? 0xc9a24a : s === SHOE || s === DARK ? 0x3a3532 : 0xe6dfd4); col.toArray(c, i * 3); }
  g.deleteAttribute('part'); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); return g;
}

// ---------- bending ----------
const BEND = `
attribute vec2 part; attribute vec4 pose, mood; attribute vec3 cTop, cLow, cSkin, cHair;
vec3 tip(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, p.y * c + p.z * s, p.z * c - p.y * s); }
// pose: step, how much of it, sitting, hop. mood: arm (1 phone, 2 carrying left, 3 carrying both), fade, shoe, spare
void bend(inout vec3 p, inout vec3 n) {
  float L = part.y, st = pose.x, amt = pose.y, sit = pose.z, up = pose.w;
  if (L > 0.5 && L < 2.5) {
    float f = L < 1.5 ? st : st + 3.14159, a = mix(sin(f) * 0.46 * amt, 1.5, sit) , k = mix(max(0.0, cos(f + 0.35)) * 1.05 * amt, 1.5, sit), w = smoothstep(${(KNEE + 0.55).toFixed(2)}, ${(KNEE - 0.55).toFixed(2)}, p.y), q = smoothstep(${(HIP + 0.5).toFixed(2)}, ${(HIP - 0.9).toFixed(2)}, p.y);
    vec3 o = vec3(0.0, ${KNEE.toFixed(2)}, 0.0); p = tip(p - o, -k * w) + o; n = tip(n, -k * w);
    o.y = ${HIP.toFixed(2)}; p = tip(p - o, a * q) + o; n = tip(n, a * q);
  } else if (L > 2.5 && L < 4.5) {
    bool left = L < 3.5; float f = left ? st + 3.14159 : st, carry = (left && mood.x > 1.5) || (!left && mood.x > 2.5) ? 0.25 : 1.0;
    float a = sin(f) * 0.4 * amt * carry, e = 0.12 + (0.22 + 0.2 * sin(f)) * amt * carry; a = mix(a, 0.5, sit); e = mix(e, 0.9, sit);
    if (!left && mood.x > 0.5 && mood.x < 1.5) { a = 0.5; e = 1.75; }
    a = mix(a, left ? 1.3 : 1.5, up); e = mix(e, 1.2, up);
    float w = smoothstep(${(ELBOW + 0.5).toFixed(2)}, ${(ELBOW - 0.5).toFixed(2)}, p.y), q = smoothstep(14.0, 12.8, p.y);
    vec3 o = vec3(0.0, ${ELBOW.toFixed(2)}, 0.0); p = tip(p - o, e * w) + o; n = tip(n, e * w);
    o.y = ${SHOULDER.toFixed(2)}; p = tip(p - o, a * q) + o; n = tip(n, a * q);
  } else if (L > 4.5) {
    float d = clamp((${HIP.toFixed(2)} - p.y) / ${HIP.toFixed(2)}, 0.0, 1.0), side = clamp(p.x / 1.5, -1.0, 1.0);
    p.z += d * amt * (side * sin(st) * 2.3 + (p.z > 0.0 ? 0.5 : -0.5) * abs(sin(st)) * 1.6); p.x *= 1.0 - 0.12 * d * amt * abs(sin(st));
    if (sit > 0.5) { vec3 o = vec3(0.0, ${HIP.toFixed(2)}, 0.0); p = tip(p - o, 1.35 * min(1.0, d * 8.0)) + o; }
  }
}
vec3 dress() { float s = part.x; return s < 0.5 ? cSkin : s < 1.5 ? cTop : s < 2.5 ? cLow : s < 3.5 ? cHair : s < 4.5 ? mix(vec3(0.02), vec3(0.72), mood.z) : s < 5.5 ? mix(cTop, vec3(0.55, 0.33, 0.07), 0.65) : s < 6.5 ? vec3(0.018) : vec3(0.75); }
varying vec3 vDress, vAt; varying float vFade; varying vec2 vWeave;
`;
function cloth() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.82, envMapIntensity: 0.9 });
  m.onBeforeCompile = sh => {
    sh.vertexShader = BEND + sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal, bent = position; bend(bent, objectNormal); vDress = dress(); vFade = mood.y; vAt = position; vWeave = vec2(part.x, mood.w);').replace('#include <begin_vertex>', 'vec3 transformed = bent;');
    // somebody right in front of the camera turns into a see-through pattern of dots
    sh.fragmentShader = 'varying vec3 vDress, vAt; varying float vFade; varying vec2 vWeave;\n' + sh.fragmentShader.replace('#include <color_fragment>', `if (vFade > 0.01) { vec2 q = floor(mod(gl_FragCoord.xy, 4.0)); if (fract(dot(q, vec2(0.4375, 0.1875)) + 0.03) < vFade) discard; }
 diffuseColor.rgb *= vDress;
      // checks, stripes or small flowers on some clothes, and soft folds
      float cloth = step(0.5, vWeave.x) * step(vWeave.x, 2.5); if (cloth > 0.5) {
        float a = atan(vAt.x, vAt.z) * 2.6, k = fract(vWeave.y * 7.0 + vWeave.x * 0.37), far = 1.0 - smoothstep(0.1, 0.45, fwidth(vAt.y * 2.2) + fwidth(vAt.x)); vec2 c = vec2(a, vAt.y) * 2.2;
        float p = k < 0.22 ? (step(0.72, fract(c.x)) + step(0.72, fract(c.y))) * 0.5 : k < 0.36 ? step(0.6, fract(c.y * 0.8)) : k < 0.5 ? step(length(fract(c) - 0.5), 0.2) : 0.0;
        diffuseColor.rgb = mix(diffuseColor.rgb, k < 0.22 ? diffuseColor.rgb * 0.35 : mix(vec3(0.75), diffuseColor.rgb * 0.4, step(0.4, dot(diffuseColor.rgb, vec3(0.33)))), p * 0.65 * far);
        diffuseColor.rgb *= 0.86 + 0.14 * sin(vAt.y * 1.7 + sin(vAt.x * 2.3 + vAt.z * 1.9) * 1.8);
      }
      diffuseColor.rgb *= mix(0.72, 1.0, smoothstep(0.0, 5.0, vAt.y));`);
  };
  m.customProgramCacheKey = () => 'people'; return m;
}
function shade() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = sh => { sh.vertexShader = BEND + sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position, bentN = vec3(0.0, 1.0, 0.0); bend(transformed, bentN);'); };
  m.customProgramCacheKey = () => 'peopleShade'; return m;
}

const pickOf = (list, r) => new THREE.Color(list[Math.min(list.length - 1, Math.floor(r * list.length))]);
const TOPS = [0xb8402f, 0x2f5d8c, 0xe7e2d6, 0x3f7a56, 0xd9a441, 0x23262b, 0x7b4a86, 0xc96f4a, 0x5f7f9e, 0xd5c3a3, 0x8c2f45, 0x4f6b3a, 0xf0ede6, 0x2b7a83], LOWS = [0x2a3b55, 0x23262b, 0x8a7653, 0x3e516e, 0x5b5348, 0x1d2533], KURTAS = [0xe9e2cf, 0xd8b25a, 0x7a9cae, 0xb5533c, 0xf2efe8, 0x56724f, 0x8c3b52, 0x3f5573], SAREES = [0xc22a52, 0x1c7d74, 0xe08a1e, 0x6a2f86, 0x1f4f9c, 0xd2452d, 0x2e7a3a, 0xd9b020], SKINS = [0x8d5a3b, 0x7a4a30, 0xa87350, 0x9b6544, 0x6a3f28, 0xb98460], HAIRS = [0x120d0b, 0x1a1210, 0x0d0b0b, 0x241712, 0x6f6a66];
const BAGS = [0xf2e9d8, 0xd8482f, 0x2f7f78, 0xe6b23a, 0x2b2c30, 0xe9a7b5, 0x7a4fa0, 0xffffff];

export class People {
  // under: an upside-down group that stands for the shine of the floor, or null
  constructor(parent, crowd, under = null) {
    const list = crowd.people; this.sets = []; this.o = new THREE.Object3D(); this.m = new THREE.Matrix4();
    const mat = cloth(), dark = shade(), kinds = list.map(p => (p.sit ? [0, 1, 0, 1, 4][p.kind] : p.kind));
    this.wear = list.map(p => { const k = p.kind; return { top: k === 2 ? pickOf(KURTAS, p.top) : k === 3 ? pickOf(SAREES, (p.top * 7.3) % 1) : pickOf(TOPS, p.top), low: k === 2 ? pickOf([0xf0ebdf, 0xe2d9c4, 0x3a3f4a], p.low) : k === 3 ? pickOf(SAREES, p.low) : k === 1 ? pickOf([...LOWS, 0xe9e2d2, 0x7a2f3c], p.low) : pickOf(LOWS, p.low), skin: pickOf(SKINS, p.shade), hair: pickOf(HAIRS, k === 4 ? p.hair * 0.7 : p.hair) }; });
    for (let k = 0; k < 5; k++) {
      const who = list.map((p, i) => i).filter(i => kinds[i] === k); if (!who.length) continue;
      const lods = [true, false].map(fine => {
        const g = bodyGeo(k, fine), at = (name, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(who.length * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
        const a = { pose: at('pose', 4), mood: at('mood', 4), cTop: at('cTop', 3), cLow: at('cLow', 3), cSkin: at('cSkin', 3), cHair: at('cHair', 3) };
        const mesh = new THREE.InstancedMesh(g, mat, who.length); mesh.customDepthMaterial = dark; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.count = 0; parent.add(mesh);
        let twin = null; if (under) { twin = new THREE.InstancedMesh(g, mat, who.length); twin.instanceMatrix = mesh.instanceMatrix; twin.frustumCulled = false; twin.count = 0; under.add(twin); }
        return { mesh, twin, a };
      });
      this.sets.push({ who, lods });
    }
    // shopping bags and telephones
    const sack = mergeGeometries([new THREE.BoxGeometry(2.3, 2.9, 0.95).translate(0, -2.6, 0), new THREE.TorusGeometry(0.62, 0.06, 4, 10, Math.PI).translate(0, -1.2, 0.4), new THREE.TorusGeometry(0.62, 0.06, 4, 10, Math.PI).translate(0, -1.2, -0.4)]);
    const n = list.length * 2; this.bags = new THREE.InstancedMesh(sack, new THREE.MeshStandardMaterial({ roughness: 0.6 }), n); this.phones = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 1.3, 0.1), new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.2, emissive: 0x8fb8e8, emissiveIntensity: 0.5 }), list.length);
    for (const b of [this.bags, this.phones]) { b.castShadow = true; b.frustumCulled = false; b.count = 0; b.instanceMatrix.setUsage(THREE.DynamicDrawUsage); parent.add(b); }
    // a soft dark spot at their feet, also when they are too far away for a real shadow
    if (!under) { const soft = canvasTex(64, 64, g => { const l = g.createRadialGradient(32, 32, 0, 32, 32, 32); l.addColorStop(0, 'rgba(0,0,0,0.75)'); l.addColorStop(0.5, 'rgba(0,0,0,0.4)'); l.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = l; g.fillRect(0, 0, 64, 64); }); this.spots = new THREE.InstancedMesh(new THREE.PlaneGeometry(6, 5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x07070a, map: soft, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7 }), list.length); this.spots.frustumCulled = false; this.spots.renderOrder = 5; this.spots.count = 0; this.spots.instanceMatrix.setUsage(THREE.DynamicDrawUsage); parent.add(this.spots); }
    this.bags.setColorAt(0, new THREE.Color(1, 1, 1)); this.low = false;
  }
  draw(people, camera) {
    const o = this.o, cx = camera.position.x, cz = camera.position.z, cy = camera.position.y, e = camera.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1, fx = -e[8] / l, fz = -e[10] / l; let bags = 0, phones = 0, spots = 0;
    for (const { who, lods } of this.sets) {
      const n = [0, 0];
      for (const i of who) {
        const p = people[i], w = this.wear[i], dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz); if (dx * fx + dz * fz < -24) continue;
        const go = Math.min(1, Math.hypot(p.vx, p.vz) / 9), amt = p.sit ? 0 : go, q = lods[!this.low && d < 85 ? 0 : 1], k = q === lods[0] ? 0 : 1, j = n[k]++, step = p.walked / (15.5 * p.size) * TAU, hop = p.hop > 0 ? Math.min(1, p.hop * 4) : 0, s = p.size;
        o.position.set(p.x, p.sit ? (5.35 - HIP + 0.75) * s : Math.abs(Math.cos(step)) * 0.16 * amt + (p.hop > 0 ? Math.sin(Math.min(1, p.hop / 0.5) * Math.PI) * 1.1 : 0), p.z); o.rotation.set(0, p.h, 0); o.scale.setScalar(s); o.updateMatrix(); q.mesh.setMatrixAt(j, o.matrix);
        const a = q.a, arm = p.bag === 2 ? 3 : p.phone && !p.sit ? 1 : p.bag ? 2 : 0; a.pose.setXYZW(j, step, p.kind === 3 ? amt * 0.45 : amt, p.sit ? 1 : 0, p.sit ? hop * 0.4 : hop); a.mood.setXYZW(j, arm, cy < 17 * s ? Math.max(0, Math.min(0.94, 1 - (d - 2.4) / 3.4)) : 0, p.hair > 0.5 ? 0.8 : 0.1, p.top);
        w.top.toArray(a.cTop.array, j * 3); w.low.toArray(a.cLow.array, j * 3); w.skin.toArray(a.cSkin.array, j * 3); w.hair.toArray(a.cHair.array, j * 3);
        if (this.spots) { o.position.set(p.x, 0.05, p.z); o.rotation.set(0, p.h, 0); o.scale.setScalar(s); o.updateMatrix(); this.spots.setMatrixAt(spots++, o.matrix); }
        if (d < 150 && !p.sit && (p.bag || arm === 1)) {
          const hand = (side, sw, len) => { const A = sw, y = (SHOULDER - Math.cos(A) * len), z = Math.sin(A) * len; o.position.set(side * 2.32, y, z); o.rotation.set(0, Math.PI / 2, 0); o.scale.setScalar(1); o.updateMatrix(); this.m.compose(_p.set(p.x, 0, p.z), _q.setFromAxisAngle(_y, p.h), _s.setScalar(s)).multiply(o.matrix); };
          const sw = Math.sin(step) * 0.1 * amt;
          for (const side of p.bag === 2 ? [1, -1] : p.bag ? [1] : []) { hand(side, -sw * side + (hop ? 0.9 * hop : 0), 5.5); this.bags.setMatrixAt(bags, this.m); this.bags.setColorAt(bags++, _c.set(BAGS[Math.floor((p.low * 31 + side) % 1 * 8 + 8) % 8])); }
          if (arm === 1 && !hop) { o.position.set(-2.2, 11.7, 3.9); o.rotation.set(-0.7, 0, 0); o.scale.setScalar(1); o.updateMatrix(); this.m.compose(_p.set(p.x, 0, p.z), _q.setFromAxisAngle(_y, p.h), _s.setScalar(s)).multiply(o.matrix); this.phones.setMatrixAt(phones++, this.m); }
        }
      }
      lods.forEach((q, k) => { q.mesh.count = n[k]; if (q.twin) q.twin.count = n[k]; if (n[k]) { q.mesh.instanceMatrix.needsUpdate = true; for (const a of Object.values(q.a)) a.needsUpdate = true; } });
    }
    if (this.spots) { this.spots.count = spots; this.spots.instanceMatrix.needsUpdate = true; }
    this.bags.count = bags; this.phones.count = phones; this.bags.instanceMatrix.needsUpdate = this.phones.instanceMatrix.needsUpdate = true; if (this.bags.instanceColor) this.bags.instanceColor.needsUpdate = true;
  }
}
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();
