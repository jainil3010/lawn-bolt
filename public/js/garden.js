// The garden: lawn, track surface, ramps, fence, house and the oversized things lying about.
// Called by world.js. 1 unit = about 10 cm, so a flower pot is as tall as a truck.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { THEME } from './theme.js';
import { trackPoint, isDirt } from './trackcore.js';
import { canvasTex, sweep, vnoise, bakeStatic, plain, scaleUv, plankBox, softLeaf } from './worldutil.js';
import * as TX from './textures.js';
import { createGrass, lawnTone } from './grass.js';

export function buildGarden({ scene, track, world, rnd }) {
  const C = track.cfg;
  const dummy = new THREE.Object3D(), tmpC = new THREE.Color();
  const hw = C.halfWidth, kw = C.kerbWidth, wo = C.wallOffset;
  const WH = 1.15, WT = 0.8;                              // timber edging height and thickness
  const GX = 182, GZ0 = -118, GZ1 = 128;                  // fence line: x = +-GX, z from GZ0 (house) to GZ1
  const std = (color, roughness = 0.75, extra) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  const tex = (maps, extra) => new THREE.MeshStandardMaterial({ ...maps, roughness: 1, metalness: 0, ...extra });
  const offs = k => ({ polygonOffset: true, polygonOffsetFactor: -k, polygonOffsetUnits: -k });
  const statics = new THREE.Group(); scene.add(statics);   // everything in here is merged at the end
  const add = (parent, geo, mat, x, y, z, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true;
    parent.add(m); return m;
  };
  const at = (m, lat) => trackPoint(track, m / track.spacing, lat);
  // rotation.y that makes a front-facing object look at the track from the given side
  const faceTrack = (p, side) => {
    const tx = Math.sin(p.h), tz = Math.cos(p.h);
    return side > 0 ? Math.atan2(-tz, tx) : Math.atan2(tz, -tx);
  };
  const sx = [], sz = [];
  for (let i = 0; i < track.n; i += 3) { sx.push(track.px[i]); sz.push(track.pz[i]); }
  const trackDist = (x, z) => {
    let best = Infinity;
    for (let i = 0; i < sx.length; i++) { const dx = x - sx[i], dz = z - sz[i], d = dx * dx + dz * dz; if (d < best) best = d; }
    return Math.sqrt(best);
  };
  const tube = (pts, r, seg = 24, rs = 8) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), seg, r, rs);

  // ---------- shared surfaces ----------
  const oldWood = tex(TX.wood({ light: 0xa08a6c, dark: 0x5f4a35, grey: 0.5, seed: 3 }));
  const fenceWood = tex(TX.wood({ light: 0xa27a52, dark: 0x60432b, grey: 0.34, knots: 4, seed: 8 }));
  const newWood = tex(TX.wood({ light: 0xc9a273, dark: 0x8d6540, grey: 0.12, seed: 5, rough: 0.72 }));
  const leafMat = k => softLeaf(new THREE.MeshLambertMaterial({ map: TX.leafSpray(k), alphaTest: 0.36, side: THREE.DoubleSide, vertexColors: true }));
  const treeLeaf = leafMat(0), hedgeLeaf = leafMat(1);
  const white = std(0xe9e6de, 0.55), black = std(0x1a1a1c, 0.6);

  // ---------- lawn under the blades ----------
  const lGeo = new THREE.PlaneGeometry(1400, 1400, 280, 280).rotateX(-Math.PI / 2);
  const lp = lGeo.attributes.position, lcol = new Float32Array(lp.count * 3);
  for (let i = 0; i < lp.count; i++) {
    const t = lawnTone(lp.getX(i), lp.getZ(i)), v = 0.72 + t * 0.42;
    lcol[i * 3] = v * (0.92 + t * 0.16); lcol[i * 3 + 1] = v; lcol[i * 3 + 2] = v * 0.94;
  }
  lGeo.setAttribute('color', new THREE.BufferAttribute(lcol, 3));
  const lawn = new THREE.Mesh(scaleUv(lGeo, 108, 108), tex(TX.turf(), { vertexColors: true }));
  lawn.position.y = -0.04; lawn.receiveShadow = true; scene.add(lawn);

  // ---------- track surface ----------
  const onDirt = i => isDirt(track, i);
  const strips = []; for (let k = 0; k < 6; k++) strips.push([[hw - k * hw / 3, 0.05, k / 6], [hw - (k + 1) * hw / 3, 0.05, (k + 1) / 6]]);
  const shade = (g, amt) => {                             // large soft patches, so the pattern never looks copied
    const p = g.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), v = 1 + (vnoise(x * 0.06, z * 0.06) - 0.5) * amt + (vnoise(x * 0.25 + 5, z * 0.25) - 0.5) * amt * 0.7; c[i * 3] = v; c[i * 3 + 1] = v * 0.995; c[i * 3 + 2] = v * 0.98; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
  };
  for (const [maps, keep, ns] of [[TX.paving(), i => !onDirt(i), 1], [TX.dirt(), onDirt, 1.2]]) {
    const m = new THREE.Mesh(shade(sweep(track, strips, 13, keep), 0.42), tex(maps, { vertexColors: true, normalScale: new THREE.Vector2(ns, ns), ...offs(2) }));
    m.receiveShadow = true; scene.add(m);
  }
  const kerbs = new THREE.Mesh(shade(sweep(track, [[[hw + kw, 0.14, 0], [hw, 0.075, 1]], [[-hw, 0.075, 0], [-hw - kw, 0.14, 1]], [[hw + kw + 0.02, -0.05, 0], [hw + kw, 0.14, 0.1]], [[-hw - kw, 0.14, 0.1], [-hw - kw - 0.02, -0.05, 0]]], 8), 0.4), tex(TX.brick(), { vertexColors: true, ...offs(3) }));
  kerbs.receiveShadow = true; scene.add(kerbs);

  // rough timber edging with rounded corners, held up by pegs
  const B = 0.13, wallSegs = s => {
    const pts = [[0, 0], [0, WH - B], [B, WH], [WT - B, WH], [WT, WH - B], [WT, 0]], out = []; let u = 0;
    for (let k = 0; k < 5; k++) { const [a, ya] = pts[k], [b, yb] = pts[k + 1], du = Math.hypot(b - a, yb - ya) / 2.6, A = [s * (wo + a), ya, u], Q = [s * (wo + b), yb, u + du]; out.push(s > 0 ? [Q, A] : [A, Q]); u += du; }
    return out;
  };
  const walls = new THREE.Mesh(shade(sweep(track, [...wallSegs(1), ...wallSegs(-1)], 10.5), 0.45), tex({ map: oldWood.map, normalMap: oldWood.normalMap, roughnessMap: oldWood.roughnessMap }, { vertexColors: true }));
  walls.castShadow = true; walls.receiveShadow = true; scene.add(walls);
  for (let m = 0; m < track.length; m += 12.4) for (const s of [1, -1]) {
    const p = at(m, s * (wo + WT + 0.22)), b = add(statics, plankBox(0.5, 1.75, 0.5, rnd), oldWood, p.x, 0.72, p.z);
    b.rotation.set((rnd() - 0.5) * 0.06, p.h + (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.06);
  }

  // soft dirty shading where things meet the lawn: along the timber and the brick edge
  const soil = new THREE.MeshLambertMaterial({ color: 0x1e170e, transparent: true, vertexColors: true, depthWrite: false, ...offs(1) });
  const seg = [], al = []; let lats = [];
  for (const s of [1, -1]) lats.push([s * wo, 0.78, s * (wo - 1.5), 0], [s * (wo + WT), 0.78, s * (wo + WT + 1.6), 0], [s * (hw + kw), 0.7, s * (hw + kw + 1.1), 0]);
  for (const [a, oa, b, ob] of lats) { const A = [a, -0.015, 0, oa], Q = [b, -0.015, 1, ob]; if (a > b) { seg.push([A, Q]); al.push([oa, ob]); } else { seg.push([Q, A]); al.push([ob, oa]); } }
  const sg0 = sweep(track, seg, 10), sc4 = new Float32Array(sg0.attributes.position.count * 4).fill(1), per = (track.n + 1) * 2;
  for (let i = 0; i < sc4.length / 4; i++) sc4[i * 4 + 3] = al[Math.floor(i / per)][i % 2] * (0.65 + vnoise(i * 0.07, 3) * 0.6);
  sg0.setAttribute('color', new THREE.BufferAttribute(sc4, 4));
  const edgeSoil = new THREE.Mesh(sg0, soil); edgeSoil.receiveShadow = true; scene.add(edgeSoil);

  // ---------- plank ramps (same shape as groundAt in trackcore.js) ----------
  const deckMat = tex(TX.wood({ w: 512, h: 512, boards: 5, light: 0xc49a69, dark: 0x8a6139, grey: 0.22, knots: 2, seed: 12, gap: 0.025 }), { side: THREE.DoubleSide });
  const arrowTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#e2ad2c';
    for (const y0 of [h * 0.7, h * 0.3]) { g.beginPath(); for (const [x, y] of [[0.3, 34], [0.5, -18], [0.7, 34], [0.7, 58], [0.5, 8], [0.3, 58]]) g.lineTo(w * x, y0 + y); g.fill(); }
    g.globalCompositeOperation = 'destination-out';        // worn paint
    for (let i = 0; i < 900; i++) { g.globalAlpha = 0.25 + rnd() * 0.6; g.fillRect(rnd() * w, rnd() * h, 4 + rnd() * 26, 0.6 + rnd() * 1.6); }
  }, { aniso: 8 });
  const arrowMat = tex({ map: arrowTex }, { transparent: true, depthWrite: false, ...offs(4) });
  for (const r of C.ramps) {
    const top = [], uv = [], uv2 = [], idx = [], edge = [], sv = [], su = [], N = 8;
    for (let k = 0; k <= N; k++) {
      const t = k / N, y = 0.06 + r.h * t;
      const L = at(r.m + r.len * t, r.lat + r.hw), Q = at(r.m + r.len * t, r.lat - r.hw);
      top.push(L.x, y, L.z, Q.x, y, Q.z); uv.push(t, 0, t, r.hw / 5); uv2.push(0, t, 1, t); edge.push([L, Q, y]);
      if (k < N) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(top, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const deck = new THREE.Mesh(g, deckMat); deck.receiveShadow = true; deck.castShadow = true; scene.add(deck);
    const g2 = g.clone(); g2.setAttribute('uv', new THREE.Float32BufferAttribute(uv2, 2));
    const ar = new THREE.Mesh(g2, arrowMat); ar.receiveShadow = true; scene.add(ar);
    const quad = (a, ya, b, yb) => { sv.push(a.x, 0, a.z, b.x, 0, b.z, b.x, yb, b.z, a.x, 0, a.z, b.x, yb, b.z, a.x, ya, a.z); const l = Math.hypot(a.x - b.x, a.z - b.z) / 10.4, o = (a.x + a.z) / 10.4; su.push(0, o, 0, o + l, yb / 2.6, o + l, 0, o, yb / 2.6, o + l, ya / 2.6, o); };
    for (let k = 0; k < N; k++) for (const e of [0, 1]) quad(edge[k][e], edge[k][2], edge[k + 1][e], edge[k + 1][2]);
    quad(edge[N][0], edge[N][2], edge[N][1], edge[N][2]);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sv, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2)); sg.computeVertexNormals();
    const sides = new THREE.Mesh(sg, tex({ map: oldWood.map, normalMap: oldWood.normalMap, roughnessMap: oldWood.roughnessMap }, { side: THREE.DoubleSide })); sides.receiveShadow = true; scene.add(sides);
  }

  // ---------- start line, grid and gantry ----------
  const worn = (g, w, h, n) => { g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < n; i++) { g.globalAlpha = rnd() * 0.5; const s = 1 + rnd() * 5; g.fillRect(rnd() * w, rnd() * h, s, s * (0.4 + rnd())); } };
  const cheq = canvasTex(512, 128, (g, w, h) => {
    const s = 32;
    for (let y = 0; y < h / s; y++) for (let x = 0; x < w / s; x++) { g.fillStyle = (x + y) % 2 ? '#202020' : '#dedbd0'; g.fillRect(x * s, y * s, s, s); }
    worn(g, w, h, 2600);
  }, { aniso: 8 });
  const flat = (geo, mat, p, y) => {
    const m = new THREE.Mesh(geo, mat);
    m.rotation.order = 'YXZ'; m.rotation.set(-Math.PI / 2, p.h, 0); m.position.set(p.x, y, p.z); m.receiveShadow = true; statics.add(m);
  };
  flat(new THREE.PlaneGeometry(hw * 2, 3), tex({ map: cheq }, { roughness: 0.85, transparent: true, depthWrite: false, ...offs(4) }), at(0, 0), 0.06);
  const chalk = tex({ map: canvasTex(256, 32, (g, w, h) => { g.fillStyle = '#e6e2d6'; g.fillRect(0, 0, w, h); worn(g, w, h, 700); }) }, { roughness: 0.95, transparent: true, depthWrite: false, ...offs(4) });
  for (let s = 0; s < 8; s++) flat(new THREE.PlaneGeometry(2.8, 0.28), chalk, at(-(9 + Math.floor(s / 2) * 9 + (s % 2) * 4.5 - 2.7), s % 2 === 0 ? 3.2 : -3.2), 0.062);

  // two giant pencils holding up a wooden ruler
  const gantry = new THREE.Group(), span = wo * 2 + 3.4;
  for (const sgn of [-1, 1]) {
    const x = sgn * span / 2;
    add(gantry, new THREE.CylinderGeometry(0.75, 0.75, 9.5, 6), std(sgn < 0 ? 0xd99a1c : 0x1f6f9c, 0.28, { flatShading: true }), x, 4.75, 0);
    add(gantry, scaleUv(new THREE.ConeGeometry(0.75, 1.9, 24), 1, 0.2), newWood, x, 10.45, 0);
    add(gantry, new THREE.ConeGeometry(0.27, 0.68, 20), std(0x2b2b2e, 0.35, { metalness: 0.3 }), x, 11.1, 0);
  }
  const rulerTex = canvasTex(1024, 128, (g, w, h) => {
    g.fillStyle = '#d9b673'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { g.fillStyle = rnd() > 0.5 ? 'rgba(90,55,20,0.10)' : 'rgba(255,235,190,0.12)'; g.fillRect(rnd() * w - 80, rnd() * h, 160 + rnd() * 400, 0.6 + rnd() * 1.6); }
    g.fillStyle = '#33230f';
    for (let k = 0; k <= 60; k++) g.fillRect(8 + k * (w - 18) / 60, 0, 3, k % 5 ? 14 : 26);
    g.font = '900 74px "Trebuchet MS", "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#23592a'; g.fillText('LAWN BOLT', w / 2, h / 2 + 16);
  }, { aniso: 8 });
  const rf = tex({ map: rulerTex }, { roughness: 0.42 });
  add(gantry, plankBox(span + 3, 2.5, 0.3, rnd), newWood, 0, 8.2, 0);
  for (const s of [1, -1]) { const f = add(gantry, new THREE.PlaneGeometry(span + 3, 2.5), rf, 0, 8.2, s * 0.17); if (s < 0) f.rotation.y = Math.PI; }
  add(gantry, new THREE.BoxGeometry(8, 1.25, 0.5), black, 0, 6.5, 0);
  for (let i = 0; i < 5; i++) {
    const m = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
    const l = add(gantry, new THREE.SphereGeometry(0.42, 18, 12), m, (i - 2) * 1.5, 6.5, -0.2, false); l.userData.live = true;
    world.startLights.push(m);
  }
  const pg = at(7, 0);
  gantry.position.set(pg.x, 0, pg.z); gantry.rotation.y = pg.h; statics.add(gantry);

  // ---------- fence ----------
  const posts = [];
  for (let z = GZ0; z <= GZ1; z += 3.06) posts.push([-GX, z, Math.PI / 2], [GX, z, Math.PI / 2]);
  for (let x = -GX; x <= GX; x += 3.06) posts.push([x, GZ1, 0]);
  posts.forEach(([x, z, ry], k) => {
    const h = 18.6 + rnd() * 0.7, b = add(statics, plankBox(2.9, h, 0.4, rnd), fenceWood, x, h / 2 - 0.1, z); b.rotation.set(0, ry, (rnd() - 0.5) * 0.014);
    if (k % 8 === 0) add(statics, plankBox(1.6, 19, 1.6, rnd), oldWood, x - Math.sign(x) * (ry ? 1 : 0), 9.2, z - (ry ? 0 : 1));
  });
  for (const y of [4.5, 14.5]) {
    for (const s of [-1, 1]) add(statics, plankBox(0.6, 1.1, GZ1 - GZ0, rnd), oldWood, s * (GX - 0.5), y, (GZ0 + GZ1) / 2, false);
    add(statics, plankBox(GX * 2, 1.1, 0.6, rnd), oldWood, 0, y, GZ1 - 0.5, false);
  }

  // ---------- the house ----------
  const house = new THREE.Group(), sidingMat = tex(TX.siding());
  add(house, scaleUv(new THREE.BoxGeometry(366, 62, 60), 18, 3.6), sidingMat, 0, 33, -40);
  const brickWall = tex(TX.brick());
  const plinth = new THREE.PlaneGeometry(366, 5); { const uv = plinth.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 5, uv.getX(i) * 22); }
  add(house, plinth, brickWall, 0, 2.4, -9.85);
  const roofShape = new THREE.Shape([new THREE.Vector2(-40, 0), new THREE.Vector2(40, 0), new THREE.Vector2(0, 34)]);
  const roof = add(house, new THREE.ExtrudeGeometry(roofShape, { depth: 384, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-192, 0, 0), std(0xd8d2c6, 0.7), 0, 63, -40); roof.castShadow = true;
  const slopeL = Math.hypot(40, 34), tiles = add(house, scaleUv(new THREE.PlaneGeometry(388, slopeL + 3), 16, 2.2), tex(TX.roofTiles()), 0, 79.6, -19.6); tiles.rotation.x = -Math.atan2(40, 34);
  add(house, new THREE.BoxGeometry(384, 2.6, 2.2), white, 0, 62, 1.2); add(house, new THREE.CylinderGeometry(1.1, 1.1, 384, 12).rotateZ(Math.PI / 2), white, 0, 63.4, 3.2);   // fascia and gutter
  for (const x of [-178, 70, 178]) add(house, new THREE.CylinderGeometry(0.8, 0.8, 62, 12), white, x, 31, -8.6);
  const glass = std(0x1b242a, 0.04, { metalness: 0.9, envMapIntensity: 1.5 });
  const curtain = std(0xd9cfba, 0.95);
  for (const [x, y, w, h] of [[-135, 33, 26, 24], [-90, 33, 30, 24], [95, 33, 30, 24], [140, 33, 26, 24], [-10, 25, 46, 42]]) {
    for (const s of [-1, 1]) { add(house, new THREE.BoxGeometry(1.6, h + 3.2, 2.2), white, x + s * (w / 2 + 0.8), y, -9.4); add(house, new THREE.BoxGeometry(w + 3.2, 1.6, 2.2), white, x, y + s * (h / 2 + 0.8), -9.4); }
    add(house, new THREE.BoxGeometry(w + 6, 0.9, 4), white, x, y - h / 2 - 1.9, -8.4);
    add(house, new THREE.PlaneGeometry(w, h), glass, x, y, -9.7, false);
    for (const s of [-1, 1]) add(house, new THREE.PlaneGeometry(w * 0.17, h), curtain, x + s * w * 0.41, y, -9.66, false);
    add(house, new THREE.BoxGeometry(0.9, h, 1.2), white, x, y, -9.3, false); add(house, new THREE.BoxGeometry(w, 0.7, 1.1), white, x, y + h * 0.18, -9.3, false);
  }
  for (const s of [-1, 1]) add(house, new THREE.BoxGeometry(1.6, 43, 2.2), white, 45 + s * 8.8, 22, -9.4); add(house, new THREE.BoxGeometry(19.2, 1.6, 2.2), white, 45, 43.5, -9.4);
  const doorPaint = std(0x2f5560, 0.38);
  add(house, new THREE.BoxGeometry(16, 41, 1), doorPaint, 45, 22, -9.6);
  for (const [x, y, w, h] of [[-3.7, 10, 5.4, 12], [3.7, 10, 5.4, 12], [-3.7, 26, 5.4, 14], [3.7, 26, 5.4, 14]]) add(house, new THREE.BoxGeometry(w, h, 0.5), doorPaint, 45 + x, y, -8.95);
  add(house, new THREE.SphereGeometry(0.9, 18, 12), std(0xb58a3a, 0.25, { metalness: 1 }), 51, 21, -7.9);
  for (let k = 0; k < 5; k++) add(house, plankBox(95, 0.8, 2.5, rnd), newWood, 15, 2, -8.6 + k * 2.7);
  add(house, plankBox(95, 1.8, 0.6, rnd), oldWood, 15, 0.8, 3);
  house.position.z = GZ0 - 2; statics.add(house);

  // ---------- leaves: trees, hedges and pot plants are all clumps of leafy sprays ----------
  const clump = () => {
    const pos = [], nor = [], uv = [], col = [], n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Vector3();
    return {
      // a spray at p facing roughly along (dx,dy,dz)
      spray(x, y, z, size, dx, dy, dz, tone, tint = [1, 1, 1], flatness = 0.55) {
        n.set(dx, dy, dz).normalize(); q.set(n.x + (rnd() - 0.5) * 2 * flatness, n.y + (rnd() - 0.5) * 2 * flatness, n.z + (rnd() - 0.5) * 2 * flatness).normalize();
        a.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(q).normalize().multiplyScalar(size / 2); b.crossVectors(q, a);
        const ny = n.y * 0.7 + 0.45;
        for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
          pos.push(x + a.x * s + b.x * t, y + a.y * s + b.y * t, z + a.z * s + b.z * t); nor.push(n.x, ny, n.z); uv.push((s + 1) / 2, (t + 1) / 2); col.push(tone * tint[0], tone * tint[1], tone * tint[2]);
        }
      },
      mesh(mat, shadow = true) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        const m = new THREE.Mesh(g, mat); m.castShadow = shadow; m.receiveShadow = true; scene.add(m); return m;
      },
    };
  };
  const nearTrees = clump(), farTrees = clump(), hedges = clump(), barkMat = tex(TX.bark());
  const tree = (bag, x, z, h, spread, cards, size) => {
    const tint = [0.86 + rnd() * 0.32, 0.9 + rnd() * 0.2, 0.75 + rnd() * 0.35], trunkTop = h * 0.52, balls = [];
    const K = 7 + Math.floor(rnd() * 3);
    for (let k = 0; k < K; k++) { const a = k * 2.4 + rnd(), r = spread * (k ? 0.35 + rnd() * 0.4 : 0), y = h * (k ? 0.52 + rnd() * 0.36 : 0.86); balls.push([x + Math.cos(a) * r, y, z + Math.sin(a) * r, spread * (0.42 + rnd() * 0.2)]); }
    const lean = (rnd() - 0.5) * 4;
    const trunk = scaleUv(tube([[x, -1, z], [x + lean * 0.3, trunkTop * 0.5, z], [x + lean, trunkTop, z], [balls[0][0], balls[0][1], balls[0][2]]], h * 0.032, 10, 9), 10, 2);
    const p = trunk.attributes.position; for (let i = 0; i < p.count; i++) { const t = Math.max(0, p.getY(i) / h), f = 1.45 - t * 1.1; p.setX(i, x + (p.getX(i) - x) * f + lean * t * (1 - f)); p.setZ(i, z + (p.getZ(i) - z) * f); }
    trunk.computeVertexNormals(); const tm = add(statics, trunk, barkMat, 0, 0, 0);
    for (const b of balls.slice(1, 6)) add(statics, scaleUv(tube([[x + lean * 0.8, trunkTop * (0.75 + rnd() * 0.3), z], [(x + b[0]) / 2, (trunkTop + b[1]) / 2 - 2, (z + b[2]) / 2], [b[0], b[1], b[2]]], h * 0.012, 6, 6), 4, 2), barkMat, 0, 0, 0);
    for (let i = 0; i < cards; i++) {
      const b = balls[i % K], u = rnd() * 2 - 1, a = rnd() * 6.283, c = Math.sqrt(1 - u * u), dx = c * Math.cos(a), dy = u, dz = c * Math.sin(a), r = b[3] * (0.72 + rnd() * 0.34);
      const px = b[0] + dx * r, py = b[1] + dy * r * 0.8, pz = b[2] + dz * r, cy = (py - h * 0.4) / (h * 0.6);
      bag.spray(px, py, pz, size * (0.8 + rnd() * 0.5), dx * 0.6 + (px - x) / spread * 0.6, dy * 0.6 + (cy - 0.45) * 0.8, dz * 0.6 + (pz - z) / spread * 0.6, 0.5 + Math.max(0, Math.min(1, cy)) * 0.42 + Math.max(0, dy) * 0.22, tint);
    }
    return tm;
  };
  for (let k = 0; k < 11; k++) { const s = k % 2 ? 1 : -1, z = GZ0 + 10 + (k + rnd() * 0.7) / 11 * 240; tree(nearTrees, s * (GX + 20 + rnd() * 26), z, 58 + rnd() * 34, 25 + rnd() * 9, 330, 14); }
  for (let k = 0; k < 9; k++) tree(nearTrees, -170 + (k + rnd() * 0.6) * 40, GZ1 + 20 + rnd() * 26, 54 + rnd() * 36, 25 + rnd() * 9, 330, 14);
  for (let k = 0; k < 46; k++) {                          // the neighbours' gardens
    const a = k / 46 * 6.283 + rnd() * 0.1, r = 1 + rnd() * 0.55; if (Math.sin(a) < -0.6) continue;
    tree(farTrees, Math.cos(a) * 310 * r, Math.sin(a) * 270 * r, 66 + rnd() * 50, 32 + rnd() * 16, 110, 25);
  }
  nearTrees.mesh(treeLeaf); farTrees.mesh(treeLeaf, false);

  // clipped hedges in front of parts of the fence
  const hedge = (x0, z0, x1, z1) => {
    const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, H = 12.5 + rnd() * 2, D = 3.2, n = Math.round(L * 5.2);
    add(statics, new THREE.BoxGeometry(Math.abs(ux) * L + Math.abs(uz) * 4.6, H - 2, Math.abs(uz) * L + Math.abs(ux) * 4.6), std(0x10160a, 1), (x0 + x1) / 2, H / 2 - 0.6, (z0 + z1) / 2);
    for (let i = 0; i < n; i++) {
      const t = rnd() * L, f = rnd(), bump = (vnoise(t * 0.2, 4) - 0.5) * 1.4; let side, up, y;
      if (f < 0.3) { side = (rnd() * 2 - 1) * D; up = 1; y = H + bump; } else { side = (f < 0.9 ? -1 : 1) * (D + bump * 0.5); if (f >= 0.9) side = (rnd() * 2 - 1) * D; up = 0; y = 0.6 + rnd() * H; }
      const inX = x0 > 170 || x0 < -170 ? -Math.sign(x0) : 0, inZ = inX ? 0 : -1, off = Math.abs(side) * (up ? Math.sign(side) : 1);
      const px = x0 + ux * t + inX * off, pz = z0 + uz * t + inZ * off;
      hedges.spray(px, y, pz, 3.6 + rnd() * 1.8, inX * (up ? 0.25 : 1), up ? 1 : 0.25, inZ * (up ? 0.25 : 1), 0.5 + y / H * 0.5 + (up ? 0.12 : 0), [0.85, 0.95, 0.85], 0.75);
    }
  };
  hedge(-GX + 5, -70, -GX + 5, 70); hedge(GX - 5, -100, GX - 5, 10); hedge(-60, GZ1 - 5.5, 120, GZ1 - 5.5);
  hedges.mesh(hedgeLeaf);

  // ---------- things lying about ----------
  const taken = [], holes = [];
  for (let z = -70; z <= 70; z += 8) taken.push([-GX + 5, z, 5]); for (let z = -100; z <= 10; z += 8) taken.push([GX - 5, z, 5]); for (let x = -60; x <= 120; x += 8) taken.push([x, GZ1 - 5.5, 5]);
  const spot = r => {
    for (let k = 0; k < 900; k++) {
      const x = (rnd() * 2 - 1) * GX, z = GZ0 + rnd() * (GZ1 - GZ0);
      if (trackDist(x, z) < wo + WT + r || Math.abs(x) > GX - r || z < GZ0 + 12 + r || z > GZ1 - r) continue;
      if (taken.some(o => Math.hypot(o[0] - x, o[1] - z) < o[2] + r)) continue;
      taken.push([x, z, r]); return { x, z };
    }
    return null;
  };
  const place = (g, r, hole = 0) => { const p = spot(r); if (!p) return; g.position.set(p.x, 0, p.z); g.rotation.y = rnd() * 6.28; if (hole) holes.push([p.x, p.z, hole]); statics.add(g); };

  // rubber ducks: in the pool, and watching from the timber edging
  const vinyl = (c, r = 0.3) => new THREE.MeshPhysicalMaterial({ color: c, roughness: r, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  const duck = [
    [mergeGeometries([new THREE.SphereGeometry(1, 28, 20).scale(1, 0.75, 1.25).translate(0, 0.65, 0), new THREE.SphereGeometry(0.62, 24, 18).translate(0, 1.65, 0.65), new THREE.ConeGeometry(0.42, 0.9, 16).rotateX(-1.1).translate(0, 1.05, -1.3),
      new THREE.SphereGeometry(0.5, 18, 12).scale(0.35, 0.6, 1.2).rotateX(-0.25).translate(0.95, 0.85, -0.1), new THREE.SphereGeometry(0.5, 18, 12).scale(0.35, 0.6, 1.2).rotateX(-0.25).translate(-0.95, 0.85, -0.1)]), vinyl(0xe8ab12)],
    [new THREE.SphereGeometry(0.3, 16, 12).scale(1.1, 0.42, 1.2).translate(0, 1.55, 1.3), vinyl(0xd9611a)],
    [mergeGeometries([0.32, -0.32].map(x => new THREE.SphereGeometry(0.1, 10, 8).translate(x, 1.85, 1.12))), vinyl(0x111114, 0.15)],
  ];

  { // paddling pool (the biggest thing, so it gets first pick of the space)
    const g = new THREE.Group();
    [0x2b86b8, 0xd9dcdc, 0xc74f6c].forEach((c, k) => { add(g, new THREE.TorusGeometry(12, 1.15, 20, 72), vinyl(c, 0.35), 0, 1.1 + k * 1.7, 0).rotation.x = Math.PI / 2; });
    const rip = TX.ripples(); rip.repeat.set(5, 5); world.water = rip;
    add(g, new THREE.CircleGeometry(12, 48).rotateX(-Math.PI / 2), std(0x2f8fae, 0.04, { normalMap: rip, normalScale: new THREE.Vector2(0.28, 0.28) }), 0, 3.4, 0, false);
    for (const [x, z, r] of [[-4, 2, 1], [3, -5, 3], [5, 4, 5]]) {
      const d = new THREE.Group(); d.userData.live = true;
      for (const [geo, mat] of duck) add(d, geo, mat, 0, 0, 0);
      d.scale.setScalar(1.5); d.position.set(x, 3.1, z); d.rotation.y = r; g.add(d);
      world.bobbers.push({ obj: d, y: 3.1, ph: r });
    }
    place(g, 14.5, 12.6);
  }
  { // garden bench
    const g = new THREE.Group(), bolt = std(0x8d8f92, 0.35, { metalness: 1 });
    for (let k = 0; k < 4; k++) add(g, plankBox(26, 0.8, 2, rnd), oldWood, 0, 9, -3.6 + k * 2.4);
    for (let k = 0; k < 3; k++) add(g, plankBox(26, 2, 0.8, rnd), oldWood, 0, 12 + k * 2.8, -4.4);
    for (const x of [-11.5, 11.5]) {
      add(g, plankBox(1.4, 9, 1.4, rnd), oldWood, x, 4.3, 3.4); add(g, plankBox(1.4, 19, 1.4, rnd), oldWood, x, 9.3, -5.4); add(g, plankBox(1.4, 1.4, 9.4, rnd), oldWood, x, 7.9, -1);
      add(g, plankBox(1.8, 0.8, 10, rnd), oldWood, x, 13.6, -0.6); add(g, plankBox(1.2, 4.4, 1.2, rnd), oldWood, x, 11.2, 3.4);
      for (let k = 0; k < 4; k++) add(g, new THREE.CylinderGeometry(0.2, 0.2, 0.15, 12), bolt, x, 9.42, -3.6 + k * 2.4, false);
    }
    place(g, 13);
  }
  { // galvanised watering can
    const g = new THREE.Group(), m = std(0x9aa3a3, 0.42, { metalness: 0.85, side: THREE.DoubleSide });
    add(g, new THREE.LatheGeometry([[0, 0], [3.5, 0], [3.6, 0.3], [3.45, 0.6], [3.3, 4.8], [3.4, 5], [3.2, 5.3], [2.3, 6.4], [2.2, 7.4]].map(p => new THREE.Vector2(...p)), 36), m, 0, 0, 0);
    add(g, tube([[3, 1.4, 0], [5, 3, 0], [7, 6, 0], [8.8, 8.2, 0]], 0.55, 20, 14), m, 0, 0, 0);
    add(g, new THREE.CylinderGeometry(1.6, 0.6, 1.4, 22), m, 9.2, 8.6, 0).rotation.z = -0.85;
    add(g, tube([[-3.2, 1.6, 0], [-6, 3.2, 0], [-5.4, 6.6, 0], [-2, 7.1, 0]], 0.32, 24, 10), m, 0, 0, 0);
    place(g, 9.5, 3.6);
  }
  { // beach ball
    const g = new THREE.Group();
    [0xc23a2c, 0xe6e4dc, 0x22719c, 0xe6e4dc, 0xd9a21f, 0xe6e4dc].forEach((c, k) => add(g, new THREE.SphereGeometry(5.5, 12, 36, k * Math.PI / 3, Math.PI / 3).rotateZ(0.5), vinyl(c, 0.28), 0, 5.4, 0));
    place(g, 6.5);
  }
  { // coiled hose
    const g = new THREE.Group(), m = std(0x1f6b3a, 0.42), pts = [];
    for (let k = 0; k <= 150; k++) { const t = k / 150, a = t * 6.283 * 5.4, r = 5.2 - (Math.sin(t * 9) * 0.35 + 0.35) - t * 0.4; pts.push([Math.cos(a) * r, 0.5 + t * 3.4, Math.sin(a) * r]); }
    pts.unshift([13, 0.5, -3], [9, 0.5, -5], [6.5, 0.5, -3]);
    add(g, tube(pts, 0.46, 320, 9), m, 0, 0, 0);
    add(g, new THREE.CylinderGeometry(0.6, 0.45, 2, 14).rotateZ(1.2), std(0xb08a3c, 0.3, { metalness: 1 }), 13.6, 0.6, -2.8);
    place(g, 7.5);
  }
  { // bucket and spade
    const g = new THREE.Group(), sh = new THREE.Group(), blue = std(0x1f6f9c, 0.35), red = std(0xb83527, 0.35, { side: THREE.DoubleSide });
    add(g, new THREE.LatheGeometry([[0, 0.02], [2.1, 0], [2.9, 4.8], [3.15, 4.8], [3.15, 5.1], [2.8, 5.1], [2.05, 0.2]].map(p => new THREE.Vector2(...p)), 36), red, 0, 0, 0);
    add(g, new THREE.SphereGeometry(2.72, 28, 10, 0, 6.3, 0, 1.57).scale(1, 0.35, 1), std(0xbfa06a, 1), 0, 4.1, 0);
    add(g, tube([[-3, 4.8, 0], [-2.6, 2.6, 2.6], [0, 1.4, 3.9], [2.6, 2.6, 2.6], [3, 4.8, 0]], 0.13, 24, 8), white, 0, 0, 0);
    add(sh, new THREE.CylinderGeometry(0.3, 0.3, 6, 14), blue, 0, 3, 0); add(sh, new THREE.SphereGeometry(1.4, 18, 12).scale(1, 1.3, 0.14), blue, 0, -0.8, 0); add(sh, new THREE.TorusGeometry(0.7, 0.24, 10, 20), blue, 0, 6.6, 0);
    sh.position.set(5, 1.5, 0); sh.rotation.z = 0.25; g.add(sh);
    place(g, 6, 2.2);
  }
  // terracotta pots of flowers
  const potGeo = new THREE.LatheGeometry([[0, 0], [2.05, 0], [2.15, 0.12], [2.85, 4.0], [3.22, 4.05], [3.3, 4.2], [3.34, 5.1], [3.22, 5.22], [2.98, 5.18], [2.8, 4.5], [0, 4.5]].map(p => new THREE.Vector2(...p)), 40);
  const potMat = tex(TX.clay(), { side: THREE.DoubleSide }), soilMat = tex(TX.dirt(), { color: 0x6a5a4c }), stem = std(0x476b2a, 0.7), yolk = std(0xb5811c, 0.95);
  const petalMats = [0xc23f68, 0xd99a22, 0xe9e6e0, 0x8452b8, 0xc85a28].map(c => std(c, 0.65, { side: THREE.DoubleSide }));
  const petal = new THREE.PlaneGeometry(0.62, 1.15, 4, 5); { const p = petal.attributes.position; for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + 0.575) / 1.15, w = Math.sin(Math.min(1, t * 0.92 + 0.1) * Math.PI) ** 0.6; p.setXYZ(i, p.getX(i) * w, Math.sin(t * 2.4) * 0.22 - (p.getX(i) * w) ** 2 * 0.5, 0.25 + t * 1.15); } petal.computeVertexNormals(); }
  const bloom = mergeGeometries([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(k => petal.clone().rotateX(k % 2 ? -0.12 : 0).rotateY(k / 12 * 6.283)));
  const potLeaves = [];
  for (let k = 0; k < 10; k++) {
    const g = new THREE.Group(), heads = [];
    add(g, potGeo, potMat, 0, 0, 0); add(g, new THREE.CircleGeometry(2.85, 28).rotateX(-Math.PI / 2), soilMat, 0, 4.62, 0);
    for (let f = 0; f < 7; f++) {
      const a = f * 2.4, r = 0.4 + f * 0.24, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 3 + rnd() * 3.4, ox = x * (1.5 + rnd() * 0.5), oz = z * (1.5 + rnd() * 0.5);
      add(g, tube([[x, 4.5, z], [x * 1.1, 4.5 + h * 0.5, z * 1.1], [ox, 4.6 + h, oz]], 0.1, 10, 6), stem, 0, 0, 0);
      const head = new THREE.Group(); head.position.set(ox, 4.6 + h, oz); head.rotation.set(oz * 0.25 + (rnd() - 0.5) * 0.6, rnd() * 6.28, -ox * 0.25 + (rnd() - 0.5) * 0.6, 'ZXY'); g.add(head);
      add(head, bloom, petalMats[k % 5], 0, 0, 0); add(head, new THREE.SphereGeometry(0.42, 14, 10).scale(1, 0.55, 1), yolk, 0, 0.12, 0); heads.push(head);
    }
    place(g, 4.2, 2.1);
    if (g.parent) potLeaves.push(g.position);
  }
  const potBag = clump();
  for (const p of potLeaves) for (let i = 0; i < 34; i++) { const a = rnd() * 6.283, r = 0.6 + rnd() * 2.4, y = 5 + rnd() * 2.4; potBag.spray(p.x + Math.cos(a) * r, y, p.z + Math.sin(a) * r, 2.3 + rnd(), Math.cos(a), 0.9, Math.sin(a), 0.6 + (y - 5) * 0.2, [0.9, 1, 0.8], 0.7); }
  potBag.mesh(hedgeLeaf);

  // toadstools
  const capMat = std(0x9c2b1a, 0.32), stalk = std(0xd8cdb4, 0.85), wart = std(0xe6dfcd, 0.9);
  const capGeo = new THREE.LatheGeometry([[0, 0.25], [0.5, 0.2], [1.35, -0.12], [1.5, -0.02], [1.42, 0.3], [1.1, 0.78], [0.6, 1.08], [0, 1.18]].map(p => new THREE.Vector2(...p)), 30);
  for (let k = 0; k < 5; k++) {
    const g = new THREE.Group();
    for (let j = 0; j < 3; j++) {
      const s = 0.6 + rnd() * 0.8, t = new THREE.Group(); t.position.set((rnd() - 0.5) * 4, 0, (rnd() - 0.5) * 4); t.rotation.set((rnd() - 0.5) * 0.3, rnd() * 6, (rnd() - 0.5) * 0.3); t.scale.setScalar(s); g.add(t);
      add(t, new THREE.LatheGeometry([[0.62, 0], [0.5, 0.5], [0.36, 1.4], [0.4, 2.3]].map(p => new THREE.Vector2(...p)), 18), stalk, 0, 0, 0); add(t, capGeo, capMat, 0, 2, 0);
      for (let d = 0; d < 11; d++) { const a = d * 2.4, r = 0.25 + d * 0.1, y = 2 + 1.18 - r * r * 0.55; add(t, new THREE.SphereGeometry(0.09 + rnd() * 0.08, 8, 6).scale(1, 0.5, 1), wart, Math.cos(a) * r, y, Math.sin(a) * r, false); }
    }
    place(g, 3.5);
  }

  // ducks on the edging near the start and by the big jump
  const duckSpots = [];
  for (let m = -46; m < 70; m += 4.6) if (rnd() < 0.55) duckSpots.push([m, -1]);
  for (let m = 690; m < 770; m += 5) if (rnd() < 0.55) duckSpots.push([m, 1]);
  duck.forEach(([geo, mat], gi) => {
    const im = new THREE.InstancedMesh(geo, mat, duckSpots.length);
    duckSpots.forEach(([m, side], k) => {
      const p = at(m, side * (wo + WT / 2 + 0.1));
      dummy.position.set(p.x, WH - 0.1, p.z); dummy.rotation.set(0, faceTrack(p, side) + Math.sin(k * 5) * 0.4, 0); dummy.scale.setScalar(0.85); dummy.updateMatrix();
      im.setMatrixAt(k, dummy.matrix);
    });
    im.castShadow = gi === 0; im.receiveShadow = true; im.frustumCulled = false; scene.add(im);
  });

  // cones on the outside of the tight corners
  const coneSpots = []; let lastCone = -100;
  for (let i = 0; i < track.n; i++) if (Math.abs(track.curv[i]) > 1 / 34 && (i - lastCone) * track.spacing > 4.5) { lastCone = i; coneSpots.push([i, track.curv[i] > 0 ? -1 : 1]); }
  const orange = std(0xcf4a12, 0.55);
  for (const [geo, mat] of [
    [mergeGeometries([new THREE.LatheGeometry([[0.66, 0.1], [0.6, 0.2], [0.14, 2.1], [0.1, 2.16], [0, 2.16]].map(p => new THREE.Vector2(...p)), 24), new THREE.BoxGeometry(1.5, 0.16, 1.5).translate(0, 0.08, 0)].map(g => plain(g))), orange],
    [new THREE.CylinderGeometry(0.315, 0.43, 0.48, 24, 1, true).translate(0, 1.15, 0), std(0xe2dfd6, 0.4)]]) {
    const im = new THREE.InstancedMesh(geo, mat, coneSpots.length);
    coneSpots.forEach(([i, side], k) => {
      const p = trackPoint(track, i, side * (wo + WT / 2));
      dummy.position.set(p.x, WH, p.z); dummy.rotation.set(0, p.h + (k % 5) * 0.2, 0); dummy.scale.setScalar(0.95); dummy.updateMatrix();
      im.setMatrixAt(k, dummy.matrix);
    });
    im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; scene.add(im);
  }

  // ---------- small stuff: daisies, dandelions, pebbles and fallen leaves ----------
  function scatter(count, geo, mat, minD, spread, sMin, sMax, palette, opt = {}) {
    const im = new THREE.InstancedMesh(geo, mat, count);
    for (let k = 0; k < count; k++) {
      let x = 0, z = 0, d = 0;
      for (let t = 0; t < 30; t++) {
        if (rnd() < 0.7) { const p = trackPoint(track, rnd() * track.n, (rnd() < 0.5 ? -1 : 1) * (minD + rnd() * spread)); x = p.x; z = p.z; }
        else { x = (rnd() * 2 - 1) * (GX - 2); z = GZ0 + 14 + rnd() * (GZ1 - GZ0 - 16); }
        d = trackDist(x, z);
        if (d > minD - 0.2 && !(d > wo - 0.5 && d < wo + WT + 0.6) && Math.abs(x) < GX - 1 && z < GZ1 - 1) break;
      }
      const s = sMin + rnd() * (sMax - sMin), tilt = opt.tilt || 0;
      dummy.position.set(x, d < hw + kw ? 0.16 : opt.y || 0, z); dummy.rotation.set((rnd() - 0.5) * tilt, rnd() * 6.28, (rnd() - 0.5) * tilt); dummy.scale.set(s, s * (0.8 + rnd() * 0.4), s); dummy.updateMatrix();
      im.setMatrixAt(k, dummy.matrix);
      im.setColorAt(k, tmpC.set(palette[Math.floor(rnd() * palette.length)]).offsetHSL(0, 0, (rnd() - 0.5) * 0.06));
    }
    im.userData.full = count; im.receiveShadow = true; im.castShadow = !!opt.cast; im.frustumCulled = false; scene.add(im);
    return im;
  }
  const paint = (g, hex) => { g = plain(g, true); const c = new THREE.Color(hex), a = g.attributes.color; for (let i = 0; i < a.count; i++) a.setXYZ(i, c.r, c.g, c.b); return g; };
  const daisy = mergeGeometries([paint(mergeGeometries([...Array(9)].map((_, k) => new THREE.PlaneGeometry(0.42, 1.2).rotateX(-1.4).translate(0, 0.05, 0.9).rotateY(k / 9 * 6.283))).scale(0.3, 0.3, 0.3).translate(0, 0.86, 0), 0xffffff), paint(new THREE.SphereGeometry(0.13, 10, 6).scale(1, 0.6, 1).translate(0, 0.9, 0), 0xc9971d), paint(new THREE.CylinderGeometry(0.022, 0.03, 0.86, 5).translate(0, 0.43, 0), 0x5d7d34)]);
  const rock = mergeVertices(new THREE.IcosahedronGeometry(0.42, 1).deleteAttribute('uv').deleteAttribute('normal')); { const p = rock.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = 0.72 + vnoise(x * 3.1 + y * 2 + 20, z * 3.1 - y * 2 + 20) * 0.6; p.setXYZ(i, x * f * 1.3, y * f * 0.7, z * f); } rock.computeVertexNormals(); }
  const lf = new THREE.PlaneGeometry(0.62, 1.1, 2, 4); { const p = lf.attributes.position; for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + 0.55) / 1.1, x = p.getX(i) * Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.03)) ** 0.8; p.setXYZ(i, x, Math.abs(x) * 0.35 + (t - 0.5) ** 2 * 0.35, p.getY(i)); } lf.computeVertexNormals(); }
  const edge = hw + kw;
  world.scatterMeshes = [
    scatter(520, daisy, std(0xffffff, 0.7, { vertexColors: true, side: THREE.DoubleSide }), wo + 2, 16, 0.75, 1.25, [0xe9e7e0, 0xe9e7e0, 0xdcd8cc], { tilt: 0.5 }),
    scatter(900, rock, std(0xffffff, 0.85), edge - 0.2, 2.6, 0.18, 0.95, [0x8c877d, 0x6f6a61, 0xa39a8a, 0x7d7263], { tilt: 0.8, cast: true }),
    scatter(620, lf, std(0xffffff, 0.75, { side: THREE.DoubleSide }), 4.6, 7, 0.6, 1.15, [0x8a5a24, 0x9c7a2c, 0x6d4020, 0x7d8236, 0xa8641f], { tilt: 0.5, y: 0.3, cast: true }),
  ];

  // ---------- grass ----------
  world.grass = createGrass({ track, rnd, area: { x0: -GX, x1: GX, z0: GZ0 - 9, z1: GZ1 }, holes });
  scene.add(world.grass.mesh);
  bakeStatic(statics);
}
