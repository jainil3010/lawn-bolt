// The RC buggy (built from code, forward = +z) and its per-frame animation.
// The shapes are built once and shared, with everything of one material merged, so a car is
// a couple of dozen draw calls however detailed it gets.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { plain } from './worldutil.js';

const AXLE = 0.66;        // wheel radius
const V = (x, y) => new THREE.Vector2(x, y), V3 = p => new THREE.Vector3(...p);

// ---------- little geometry kit ----------
const box = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
// box with rounded edges, for moulded plastic
const slab = (w, h, d, r, x, y, z) => {
  const s = new THREE.Shape(), a = w / 2 - r, b = d / 2 - r;
  s.absarc(a, b, r, 0, Math.PI / 2); s.absarc(-a, b, r, Math.PI / 2, Math.PI); s.absarc(-a, -b, r, Math.PI, Math.PI * 1.5); s.absarc(a, -b, r, Math.PI * 1.5, Math.PI * 2);
  const e = Math.min(r, h / 2) * 0.5;
  return new THREE.ExtrudeGeometry(s, { depth: h - e * 2, bevelEnabled: true, bevelThickness: e, bevelSize: e, bevelOffset: -e, bevelSegments: 2, curveSegments: 5 }).translate(0, 0, -(h - e * 2) / 2).rotateX(Math.PI / 2).translate(x, y, z);
};
const rod = (a, b, r, n = 10) => {
  const p = V3(a), d = V3(b).sub(p), l = d.length();
  return new THREE.CylinderGeometry(r, r, l, n).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
};
const pipe = (pts, r, seg = 20, n = 6) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(V3)), seg, r, n);
const spin = (pts, n = 32) => new THREE.LatheGeometry(pts.map(p => V(...p)), n).rotateZ(-Math.PI / 2);   // profile [radius, along the axle]
const join = list => mergeGeometries(list.map(g => plain(g)));

// ---------- bodyshell ----------
// Cross-sections from tail to nose: [z, half width, bottom, top, squareness]
const SHELL = [
  [-1.98, 0.30, 1.02, 1.22, 2.6], [-1.9, 0.40, 0.95, 1.36, 2.8], [-1.55, 0.46, 0.84, 1.54, 2.8], [-1.1, 0.53, 0.76, 1.74, 2.8], [-0.7, 0.60, 0.74, 1.94, 2.7], [-0.35, 0.64, 0.74, 2.06, 2.7],
  [0.05, 0.65, 0.74, 2.05, 2.7], [0.4, 0.64, 0.74, 1.90, 2.6], [0.75, 0.60, 0.75, 1.62, 2.6], [1.05, 0.55, 0.76, 1.43, 2.7], [1.5, 0.46, 0.78, 1.28, 2.8], [1.9, 0.38, 0.80, 1.14, 2.7], [2.15, 0.28, 0.82, 1.04, 2.4], [2.24, 0.12, 0.88, 0.98, 2.2],
];
function shellSection(z) {
  let i = 0; while (i < SHELL.length - 2 && z > SHELL[i + 1][0]) i++;
  const a = SHELL[Math.max(0, i - 1)], b = SHELL[i], c = SHELL[i + 1], d = SHELL[Math.min(SHELL.length - 1, i + 2)], t = Math.max(0, Math.min(1, (z - b[0]) / (c[0] - b[0])));
  return [1, 2, 3, 4].map(k => { const m0 = (c[k] - a[k]) / (c[0] - a[0] || 1) * (c[0] - b[0]), m1 = (d[k] - b[k]) / (d[0] - b[0] || 1) * (c[0] - b[0]), t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * c[k] + (t3 - t2) * m1; });
}
function shell() {
  const Z0 = -1.98, Z1 = 2.24, NZ = 64, NA = 48, pos = [], uv = [], idx = [];
  for (let i = 0; i <= NZ; i++) {
    const z = Z0 + (Z1 - Z0) * i / NZ, [hw, lo, hi, e] = shellSection(z), cy = (lo + hi) / 2, hh = (hi - lo) / 2;
    for (let j = 0; j <= NA; j++) {                                        // starts underneath, goes round over the roof
      const a = -Math.PI / 2 + j / NA * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const narrow = 1 - Math.max(0, s) * 0.3 * Math.min(1, hh / 0.5);     // the cab leans in towards the roof
      pos.push(Math.sign(c) * Math.abs(c) ** (2 / e) * hw * narrow, cy + Math.sign(s) * Math.abs(s) ** (2 / e) * hh, z); uv.push(j / NA, i / NZ);
    }
  }
  for (let i = 0; i < NZ; i++) for (let j = 0; j < NA; j++) { const a = i * (NA + 1) + j, b = a + NA + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal;                                           // close the seam underneath
  for (let i = 0; i <= NZ; i++) { const a = i * (NA + 1), b = a + NA; for (const k of [0, 1, 2]) { const v = n.getComponent(a, k) + n.getComponent(b, k); n.setComponent(a, k, v); n.setComponent(b, k, v); } }
  n.needsUpdate = true; g.normalizeNormals(); return g;
}
// What is painted on the shell: smoked windows, stripes and a race number. Clear parts show the car's colour.
// Across = round the body (0.5 is the roof centre), down = nose to tail.
function livery() {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  const X = u => u * S, Y = z => S - (z + 1.98) / 4.22 * S;
  const poly = (pts, fill) => { g.fillStyle = fill; g.beginPath(); pts.forEach(([u, z]) => g.lineTo(X(u), Y(z))); g.closePath(); g.fill(); g.strokeStyle = '#050607'; g.lineWidth = 7; g.lineJoin = 'round'; if (fill === '#0a0d11') g.stroke(); };
  for (const s of [1, -1]) {
    const u = d => 0.5 + s * d;
    g.fillStyle = '#ece8dd'; g.fillRect(X(u(s > 0 ? 0.022 : 0.052)), 0, X(0.03), S);                                   // twin stripes
    poly([[u(0.142), 0.5], [u(0.122), 0.2], [u(0.12), -0.42], [u(0.145), -0.62], [u(0.172), -0.45], [u(0.172), 0.3]], '#0a0d11');   // side window
    poly([[u(0.262), -1.6], [u(0.262), 1.6], [u(0.3), 1.6], [u(0.3), -1.6]], '#17181b');                             // dark sill
  }
  poly([[0.41, 0.5], [0.425, 0.3], [0.575, 0.3], [0.59, 0.5], [0.575, 0.9], [0.425, 0.9]], '#0a0d11');                // windscreen
  for (let k = 0; k < 5; k++) { g.fillStyle = '#0c0d0f'; g.fillRect(X(0.44), Y(-1.0 - k * 0.1), X(0.12), 12); }          // engine louvres
  for (const s of [1, -1]) {                                                                                             // number plates
    g.save(); g.translate(X(0.5 + s * 0.155), Y(-1.13)); g.rotate(-s * Math.PI / 2); g.fillStyle = '#ece8dd'; g.beginPath(); g.ellipse(0, 0, 70, 46, 0, 0, 7); g.fill();
    g.fillStyle = '#141414'; g.font = '900 74px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('7', 0, 4); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

let shared = null;
function sharedAssets() {
  if (shared) return shared;
  const std = (color, roughness, metalness = 0, extra) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const blobC = document.createElement('canvas'); blobC.width = blobC.height = 64;
  const bg = blobC.getContext('2d');
  const grd = bg.createRadialGradient(32, 32, 4, 32, 32, 32);
  grd.addColorStop(0, 'rgba(0,0,0,0.62)'); grd.addColorStop(0.55, 'rgba(0,0,0,0.42)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  bg.fillStyle = grd; bg.fillRect(0, 0, 64, 64);

  // ----- parts that ride on the springs, grouped by material
  const paint = [shell()], dark = [], metal = [], whiteP = [], gold = [], blue = [];
  dark.push(slab(1.36, 0.1, 4.05, 0.3, 0, 0.6, 0.0), box(0.9, 0.2, 2.2, 0, 0.7, 0.1));                                     // chassis plate and tub
  for (const s of [1, -1]) dark.push(slab(0.3, 0.26, 1.7, 0.1, 0.78 * s, 0.74, -0.05), pipe([[0.62 * s, 0.62, 1.0], [0.98 * s, 0.66, 0.6], [0.98 * s, 0.66, -0.7], [0.62 * s, 0.62, -1.0]], 0.06));   // side guards
  dark.push(pipe([[-0.75, 0.62, 2.2], [-0.5, 0.66, 2.52], [0.5, 0.66, 2.52], [0.75, 0.62, 2.2]], 0.085, 24, 8), slab(1.3, 0.09, 0.5, 0.18, 0, 0.6, 2.2), pipe([[-0.6, 0.95, 2.2], [-0.4, 0.98, 2.42], [0.4, 0.98, 2.42], [0.6, 0.95, 2.2]], 0.05, 20, 8));   // bumper
  dark.push(slab(0.56, 0.5, 0.7, 0.12, 0, 0.9, -1.78), slab(0.5, 0.4, 0.5, 0.1, 0, 0.86, 1.55));                           // gearboxes
  metal.push(new THREE.CylinderGeometry(0.24, 0.24, 0.72, 24).rotateZ(Math.PI / 2).translate(0.2, 0.98, -2.12));            // motor can
  for (let k = 0; k < 6; k++) metal.push(new THREE.CylinderGeometry(0.31, 0.31, 0.035, 24).rotateZ(Math.PI / 2).translate(0.02 + k * 0.075, 0.98, -2.12));   // cooling fins
  gold.push(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 16).rotateZ(Math.PI / 2).translate(0.6, 0.98, -2.12));
  blue.push(pipe([[-0.1, 1.05, -2.05], [-0.3, 1.25, -1.95], [-0.34, 1.1, -1.6]], 0.035, 14), pipe([[-0.05, 0.92, -2.12], [-0.4, 1.05, -2.1], [-0.4, 1.0, -1.6]], 0.035, 14));
  for (const [z, h] of [[1.45, 1.62], [-1.45, 1.78]]) {                                                                      // shock towers
    const s = new THREE.Shape([V(-0.3, 0.7), V(0.3, 0.7), V(0.68, h - 0.16), V(0.62, h), V(0.42, h - 0.05), V(-0.42, h - 0.05), V(-0.62, h), V(-0.68, h - 0.16)]);
    dark.push(new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false }).translate(0, 0, z - 0.04));
  }
  // oil shocks with real coil springs
  const spring = [];
  for (const z of [1.45, -1.45]) for (const s of [1, -1]) {
    const zz = z + (z > 0 ? 0.14 : -0.14), top = V3([0.58 * s, z > 0 ? 1.54 : 1.7, zz]), bot = V3([0.97 * s, 0.7, zz]), ax = bot.clone().sub(top), L = ax.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), ax.clone().normalize());
    const onto = g => g.applyQuaternion(q).translate(top.x, top.y, top.z), coil = [];
    for (let k = 0; k <= 90; k++) { const t = k / 90, a = t * Math.PI * 2 * 7; coil.push([Math.cos(a) * 0.135, -0.22 - t * (L - 0.36), Math.sin(a) * 0.135]); }
    spring.push(onto(pipe(coil, 0.026, 170, 6)));
    metal.push(onto(new THREE.CylinderGeometry(0.035, 0.035, L, 10).translate(0, -L / 2, 0)));
    gold.push(onto(new THREE.CylinderGeometry(0.092, 0.092, L * 0.5, 16).translate(0, -L * 0.27, 0)), onto(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 18).translate(0, -0.2, 0)));
    dark.push(onto(new THREE.CylinderGeometry(0.15, 0.12, 0.06, 18).translate(0, -L + 0.13, 0)), onto(new THREE.SphereGeometry(0.08, 10, 8)));
  }
  // body posts with clips
  for (const [x, z, y] of [[0, 1.62, 1.22], [0.24, -1.22, 1.7], [-0.24, -1.22, 1.7]]) { dark.push(rod([x, y - 0.3, z], [x, y + 0.2, z], 0.045)); metal.push(new THREE.TorusGeometry(0.075, 0.016, 6, 16).translate(x + 0.04, y + 0.1, z)); }
  // rear wing: a curved aerofoil with end plates
  const foil = new THREE.Shape(); foil.moveTo(0, 0); foil.bezierCurveTo(0.15, 0.12, 0.6, 0.12, 0.95, -0.1); foil.bezierCurveTo(0.6, 0.04, 0.2, 0.02, 0, 0);
  const wingG = new THREE.ExtrudeGeometry(foil, { depth: 2.2, bevelEnabled: false, curveSegments: 14 }).rotateY(-Math.PI / 2).rotateX(0.16).translate(1.1, 2.36, -2.5), wingParts = [wingG, slab(2.2, 0.26, 0.05, 0.02, 0, 2.46, -2.5), slab(0.95, 0.62, 0.06, 0.02, 0, 1.44, -1.66)];
  const plate = new THREE.Shape(); plate.moveTo(-0.1, -0.22); plate.lineTo(0.95, -0.3); plate.quadraticCurveTo(1.12, 0.0, 0.95, 0.2); plate.lineTo(0.1, 0.36); plate.quadraticCurveTo(-0.14, 0.3, -0.1, -0.22);
  for (const s of [1, -1]) {
    wingParts.push(new THREE.ExtrudeGeometry(plate, { depth: 0.045, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 }).rotateY(-Math.PI / 2).translate(1.12 * s + 0.022, 2.38, -2.52));
    whiteP.push(box(0.012, 0.12, 0.9, 1.153 * s, 2.4, -2.08));
    dark.push(rod([0.26 * s, 1.1, -1.75], [0.34 * s, 2.38, -2.12], 0.05), rod([0.3 * s, 1.5, -1.5], [0.33 * s, 2.2, -2.06], 0.035));
  }
  for (const x of [0.2, -0.2]) dark.push(new THREE.CylinderGeometry(0.115, 0.13, 0.12, 18).rotateX(Math.PI / 2).translate(x, 0.98, 2.2));     // lamp pods

  // ----- wheels: rubber with blocky tread, dished rims
  const tyre = [spin([[0.36, -0.28], [0.44, -0.34], [0.55, -0.335], [0.61, -0.28], [0.625, -0.12], [0.63, 0], [0.625, 0.12], [0.61, 0.28], [0.55, 0.335], [0.44, 0.34], [0.36, 0.28]], 36)];
  for (let k = 0; k < 20; k++) for (const [x, off, w, tw] of [[0, 0, 0.17, 0], [0.18, 0.5, 0.14, 0.25], [-0.18, 0.5, 0.14, -0.25], [0.3, 0, 0.09, 0], [-0.3, 0, 0.09, 0]]) {
    const a = (k + off) / 20 * Math.PI * 2, r = Math.abs(x) > 0.25 ? 0.615 : 0.645;
    tyre.push(new THREE.BoxGeometry(w, 0.07, 0.105).rotateY(tw).translate(x, r, 0).rotateX(a));
  }
  const rim = [spin([[0.42, -0.31], [0.4, -0.31], [0.37, -0.2], [0.36, 0.2], [0.4, 0.31], [0.43, 0.32], [0.45, 0.3]], 36)], nut = [new THREE.CylinderGeometry(0.09, 0.09, 0.12, 6).rotateZ(Math.PI / 2).translate(0.25, 0, 0)];
  rim.push(spin([[0.02, 0.2], [0.13, 0.2], [0.15, 0.14], [0.15, 0.08]], 24));
  for (let k = 0; k < 6; k++) rim.push(slab(0.12, 0.07, 0.34, 0.035, 0, 0, 0).rotateZ(Math.PI / 2).rotateX(Math.PI / 2).translate(0.13, 0.25, 0).rotateX(k / 6 * Math.PI * 2));
  const brakeDisc = [new THREE.CylinderGeometry(0.22, 0.22, 0.03, 24).rotateZ(Math.PI / 2).translate(-0.05, 0, 0)];

  // suspension arms and drive shafts stay level with the wheels
  const arms = [], shafts = [];
  for (const [x, z] of [[1.28, 1.45], [1.34, -1.45]]) for (const s of [1, -1]) {
    arms.push(rod([0.3 * s, 0.62, z + 0.34], [x * 0.78 * s, 0.6, z], 0.05), rod([0.3 * s, 0.62, z - 0.34], [x * 0.78 * s, 0.6, z], 0.05), rod([0.36 * s, 0.98, z + 0.04], [x * 0.78 * s, 0.84, z], 0.03), box(0.12, 0.42, 0.18, x * 0.8 * s, 0.7, z));
    shafts.push(rod([0.25 * s, 0.78, z], [x * 0.86 * s, AXLE, z], 0.035));
  }

  const paintMat = () => {                                                  // clear-coated paint with the livery on top
    const m = new THREE.MeshPhysicalMaterial({ roughness: 0.38, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.07, map: shared.livery, envMapIntensity: 1.15 });
    m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'vec4 lv = texture2D(map, vMapUv); diffuseColor.rgb = mix(diffuseColor.rgb, lv.rgb / max(lv.a, 0.001), lv.a);'); };
    m.customProgramCacheKey = () => 'livery'; return m;
  };
  shared = {
    paintMat, livery: livery(), body: plain(paint[0]), wing: join(wingParts),
    parts: [[join(dark), std(0x1b1c1e, 0.62), true], [join(metal), std(0xb9bcc0, 0.28, 1), false], [join(whiteP), std(0xe4e0d6, 0.35), true], [join(gold), std(0xb98a3a, 0.3, 1), false], [join(spring), std(0xd8a51c, 0.35, 0.2), false], [join(blue), std(0x23599c, 0.5), false]],
    wheel: [[join(tyre), std(0x232221, 0.93), true], [join(rim), std(0xdedad0, 0.4), false], [join(nut), std(0xb98a3a, 0.3, 1), false], [join(brakeDisc), std(0x8d8f92, 0.35, 1), false]],
    arms: join(arms), shafts: join(shafts),
    head: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 3.2, 2.8) }),
    flag: std(0xd9571a, 0.8, 0, { side: THREE.DoubleSide }),
    lamp: join([0.2, -0.2].map(x => new THREE.SphereGeometry(0.1, 14, 8, 0, 6.3, 0, 1.57).scale(1, 0.45, 1).rotateX(Math.PI / 2).translate(x, 0.98, 2.26))),
    bubble: new THREE.SphereGeometry(3.1, 40, 28),
    flame: new THREE.ConeGeometry(0.3, 1.9, 14).rotateX(-Math.PI / 2).translate(0, 0, -0.95),
    flameMat: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 3.2, 6), transparent: true, opacity: 0.8, depthWrite: false }),
    bubbleMat: new THREE.MeshPhysicalMaterial({ color: 0x9fffe0, transparent: true, opacity: 0.12, roughness: 0.03, metalness: 0, iridescence: 1, iridescenceIOR: 1.35, envMapIntensity: 1.5, depthWrite: false }),
    blobTex: new THREE.CanvasTexture(blobC),
  };
  return shared;
}

export function createCar(colorHex) {
  const A = sharedAssets();
  const group = new THREE.Group();
  const tilt = new THREE.Group(); group.add(tilt);          // the whole car: jumps and flips
  const chassis = new THREE.Group(); tilt.add(chassis);     // body only: moves on its springs
  const put = (parent, geo, mat, cast = false) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };

  const paint = A.paintMat(); paint.color.set(colorHex);
  const wingPaint = new THREE.MeshPhysicalMaterial({ color: colorHex, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
  put(chassis, A.body, paint, true); put(chassis, A.wing, wingPaint, true);
  for (const [g, m, cast] of A.parts) put(chassis, g, m, cast);
  chassis.add(new THREE.Mesh(A.lamp, A.head));
  const brakeMat = new THREE.MeshBasicMaterial();
  const brake = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.07, 0.05), brakeMat); brake.position.set(0, 1.27, -2.0); chassis.add(brake);
  // whip antenna with a pennant, on a pivot so it can sway
  const whip = new THREE.Group(); whip.position.set(-0.4, 1.2, -0.95); chassis.add(whip);
  put(whip, new THREE.CylinderGeometry(0.014, 0.026, 2.8, 8).translate(0, 1.4, 0), A.parts[0][1]);
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute([0, 2.75, 0, 0, 2.3, 0, 0, 2.52, -0.72], 3)); fg.computeVertexNormals();
  put(whip, fg, A.flag);

  // chunky wheels: they stay on the ground while the body moves
  const wheels = [], pivots = [];
  put(tilt, A.arms, A.parts[0][1]); put(tilt, A.shafts, A.parts[1][1]);
  for (const [x, z, front] of [[1.28, 1.45, 1], [-1.28, 1.45, 1], [1.34, -1.45, 0], [-1.34, -1.45, 0]]) {
    const pivot = new THREE.Group(); pivot.position.set(x, AXLE, z);
    const flip = new THREE.Group(); if (x < 0) flip.rotation.y = Math.PI;  // rims face outwards on both sides
    const w = new THREE.Group(); w.userData.dir = x < 0 ? -1 : 1;
    for (const [g, m, cast] of A.wheel) put(w, g, m, cast);
    flip.add(w); pivot.add(flip); tilt.add(pivot);
    wheels.push(w); if (front) pivots.push(pivot);
  }

  // power-up effects carried by the car
  const bubble = new THREE.Mesh(A.bubble, A.bubbleMat); bubble.position.y = 1.2; bubble.visible = false; tilt.add(bubble);
  const flames = [0.3, -0.3].map(x => { const f = new THREE.Mesh(A.flame, A.flameMat); f.position.set(x, 0.98, -2.4); f.visible = false; tilt.add(f); return f; });

  // cheap blob shadow, shown when real shadows are off
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(4, 5.6),
    new THREE.MeshBasicMaterial({ map: A.blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.02; blob.visible = false;
  group.add(blob);

  const car = { group, tilt, chassis, whip, bubble, flames, wheels, pivots, paint, brakeMat, blob, tag: null, shield: false,
    roll: 0, pitch: 0, lastV: 0, squat: 0, squatV: 0, lastY: 0, lastVy: 0, t: Math.random() * 9 };
  car.setColor = hex => { paint.color.set(hex); wingPaint.color.set(hex); };
  car.setBrake = on => brakeMat.color.setRGB(on ? 3.2 : 0.7, on ? 0.12 : 0.05, on ? 0.08 : 0.03);
  car.setName = name => {
    if (car.tag) { car.tag.material.map.dispose(); car.tag.material.dispose(); group.remove(car.tag); car.tag = null; }
    if (!name) return;
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.font = '700 34px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = Math.min(240, g.measureText(name).width + 28);
    g.fillStyle = 'rgba(16,34,22,0.72)';
    g.beginPath(); g.roundRect ? g.roundRect(128 - w / 2, 8, w, 48, 14) : g.rect(128 - w / 2, 8, w, 48); g.fill();
    g.fillStyle = '#fff'; g.fillText(name, 128, 33, 220);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, fog: false, toneMapped: false }));
    sp.scale.set(4.4, 1.1, 1); sp.position.y = 4.4;
    group.add(sp); car.tag = sp;
  };
  car.dispose = () => { car.setName(null); paint.dispose(); wingPaint.dispose(); brakeMat.dispose(); blob.material.dispose(); };
  return car;
}

const _p = new THREE.Vector3();
// pose: { x, y, z, h, v (forward), steer (-1..1), braking, pitch, roll, flags, offroad, dirt }
export function updateCar(car, pose, dt) {
  const g = car.group, y = pose.y || 0, flags = pose.flags || 0;
  car.t += dt;
  g.position.set(pose.x, 0.05, pose.z);
  g.rotation.y = pose.h;
  // turn about the middle of the car, and lift it while it rolls over so it never sinks in
  const roll = pose.roll || 0, lift = Math.abs(Math.sin(roll / 2)) * 1.7 + Math.abs(Math.sin(roll)) * 0.6;
  car.tilt.rotation.set(pose.pitch || 0, 0, roll);
  car.tilt.position.set(0, 0.9 + y + lift, 0).sub(_p.set(0, 0.9, 0).applyEuler(car.tilt.rotation));
  const spin = ((flags & 2 ? 0 : pose.v) * dt) / AXLE;
  for (const w of car.wheels) w.rotation.x += spin * w.userData.dir;
  for (const p of car.pivots) p.rotation.y = pose.steer * 0.5;
  // body roll in corners and squat under power
  const sn = Math.min(1, Math.abs(pose.v) / 30);
  const acc = dt > 0 ? (pose.v - car.lastV) / dt : 0;
  car.lastV = pose.v;
  const k = 1 - Math.exp(-9 * dt);
  car.roll += (pose.steer * sn * 0.11 - car.roll) * k;
  car.pitch += (Math.max(-0.07, Math.min(0.07, -acc * 0.0022)) - car.pitch) * k;
  // springs: the body keeps moving when the wheels stop, then bounces back
  if (dt > 0) {
    const h = Math.min(dt, 0.03), vy = (y - car.lastY) / dt;
    car.squatV += Math.max(-7, Math.min(7, (car.lastVy - vy) * 0.5)); car.lastY = y; car.lastVy = vy;
    const rough = flags & 32 ? 0 : sn * (pose.offroad || pose.dirt ? 0.9 : 0.18);
    car.squatV += (-car.squat * 260 - car.squatV * 15 + (Math.random() - 0.5) * 60 * rough) * h;
    car.squat = Math.max(-0.26, Math.min(0.25, car.squat + car.squatV * h));
  }
  car.chassis.position.y = car.squat;
  car.chassis.rotation.z = car.roll;
  car.chassis.rotation.x = car.pitch;
  car.whip.rotation.x = -0.08 - sn * 0.35 + Math.sin(car.t * 17) * 0.05 * sn - car.squat * 0.8;
  car.whip.rotation.z = pose.steer * sn * 0.25 + (flags & 4 ? Math.sin(car.t * 40) * 0.4 : 0);
  car.setBrake(!!pose.braking);
  car.bubble.visible = car.shield;
  if (car.shield) { const b = 1 + Math.sin(car.t * 5) * 0.03; car.bubble.scale.set(0.95 * b, 0.8 * b, 1.1 * b); }
  for (const f of car.flames) { f.visible = !!(flags & 1); if (f.visible) f.scale.set(1, 1, 0.75 + Math.random() * 0.6); }
}
