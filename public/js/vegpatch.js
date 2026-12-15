// Veg Patch: raised beds, sunflowers, a greenhouse and a shed, an hour before sunset.
// Called by world.js. 1 unit = about 10 cm, so a pumpkin is as big as a car.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bakeStatic, canvasTex, plain, scaleUv, plankBox, vnoise } from './worldutil.js';
import { createGrass } from './grass.js';
import { makeKit } from './trackkit.js';

const V2 = p => new THREE.Vector2(...p), TAU = Math.PI * 2;

export function buildVegPatch({ scene, track, world, rnd, assets }) {
  const GX = 182, GZ0 = -118, GZ1 = 128;
  const K = makeKit({ scene, track, world, rnd, assets, area: { GX, GZ0, GZ1 } });
  const { wo, WT, hw, kw, dummy, statics, std, tex, add, at, trackDist, tube, P, tint, oldWood, newWood, prop, white, treeLeaf, hedgeLeaf, clump, hedges, tree, hedge, taken, holes, place, beside, scatter, paint, rock } = K;
  const sunH = Math.atan2(world.sunDir.x, world.sunDir.z), span = (a, b) => (rnd() * (b - a) + a);

  K.layLawn(tint(0.9, 0.82, 0.66));
  const edging = tex(P.timber, { color: tint(1.0, 0.72, 0.48) }), cane = std(0xb89a58, 0.6), terracotta = std(0xa8573a, 0.8);
  K.buildTrackParts({ road: tex(P.pavers, { color: tint(1, 0.93, 0.82) }), loose: tex(P.dirt, { color: tint(0.86, 0.72, 0.6), normalScale: new THREE.Vector2(1.5, 1.5) }), kerb: tex(P.brick, { color: tint(1, 0.9, 0.8) }), wall: edging, peg: oldWood, deck: tex(P.deck, { side: THREE.DoubleSide, color: tint(1.2, 0.98, 0.76) }), side: tex(P.timber, { side: THREE.DoubleSide, color: edging.color }) });
  // the start board hangs between bamboo canes
  K.buildGantry({
    board: newWood, paper: '#7d5730', ink: '#f6e6bd', ticks: null, text: 'VEG PATCH',
    posts: s => [[0, 0], [0.75, 0.3], [-0.5, 0.6]].flatMap(([x, z], k) => [[new THREE.CylinderGeometry(0.3, 0.36, 12.6 - k, 12).translate(x, 0, z), cane, 6.3 - k / 2], ...[1.5, 4, 6.6, 9.2].map(y => [new THREE.TorusGeometry(0.35, 0.05, 6, 14).rotateX(Math.PI / 2).translate(x, 0, z), cane, y + k * 0.4])]),
  });
  K.buildFence([[-GX, -98], [-12, 42], [108, GX]]);

  // ---------- greenhouse and shed, standing in the gaps of the near fence ----------
  const frame = std(0xe9ece8, 0.4, { metalness: 0.2 }), pane = new THREE.MeshStandardMaterial({ color: 0xbfd0c8, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  const under = clump();
  {
    const g = new THREE.Group(), W = 82, D = 40, H = 20, R = 33, bar = (w, h, d, x, y, z, rx = 0) => { const m = add(g, new THREE.BoxGeometry(w, h, d), frame, x, y, z); m.rotation.x = rx; };
    for (let k = 0; k <= 10; k++) { const x = -W / 2 + k * W / 10; bar(0.5, H, 0.5, x, H / 2, 0); bar(0.5, H, 0.5, x, H / 2, -D); for (const s of [1, -1]) bar(0.4, Math.hypot(D / 2, R - H), 0.4, x, (H + R) / 2, -D / 2 + s * D / 4, -s * Math.atan2(D / 2, R - H)); }
    for (const [y, z] of [[2.6, 0], [H * 0.6, 0], [H, 0], [H, -D], [R, -D / 2]]) bar(W + 0.6, 0.6, 0.6, 0, y, z);
    const L = Math.hypot(D / 2, R - H), a = Math.atan2(R - H, D / 2);
    for (const z of [0, -D]) add(g, new THREE.PlaneGeometry(W, H), pane, 0, H / 2, z, false);
    for (const s of [1, -1]) { add(g, new THREE.PlaneGeometry(W, L), pane, 0, (H + R) / 2, -D / 2 + s * D / 4, false).rotation.x = -s * (Math.PI / 2 - a); const e = add(g, new THREE.ShapeGeometry(new THREE.Shape([[0, 0], [D, 0], [D, H], [D / 2, R], [0, H]].map(V2))), pane, s * W / 2, 0, 0, false); e.rotation.y = Math.PI / 2; }
    add(g, new THREE.BoxGeometry(W + 1, 3, 1), tex(P.brick), 0, 1.2, 0); add(g, new THREE.BoxGeometry(W, 0.8, 9), newWood, 0, 8, -7);
    const gx = -55; g.position.set(gx, 0, GZ0); statics.add(g);
    for (let k = 0; k < 18; k++) { const x = gx - W / 2 + 4 + k * 4.4; add(statics, new THREE.CylinderGeometry(1.3, 0.95, 2.2, 14), terracotta, x, 9.4, GZ0 - 7); for (let i = 0; i < 9; i++) under.spray(x + span(-1.4, 1.4), 11 + rnd() * 4, GZ0 - 7 + span(-1.4, 1.4), 3, rnd() - 0.5, 0.8, 0.6, 0.6 + rnd() * 0.3, [0.85, 1, 0.8]); }
    for (let k = 0; k < 90; k++) under.spray(gx + span(-38, 38), 2 + rnd() * 20, GZ0 - 26 + span(-5, 5), 5, rnd() - 0.5, 0.5, 1, 0.5 + rnd() * 0.3, [0.8, 1, 0.75]);
  }
  {
    const g = new THREE.Group(), W = 58, D = 40, H = 27, R = 38, board = tex(P.timber, { color: tint(0.55, 0.62, 0.5) }), felt = std(0x2b2d2b, 0.95);
    for (let k = 0; k < 20; k++) add(g, plankBox(2.82, H, 0.5, rnd), board, -W / 2 + 1.45 + k * 2.9, H / 2, 0);
    add(g, new THREE.BoxGeometry(W - 1, H, D - 1), std(0x23261f, 1), 0, H / 2, -D / 2 - 0.3); for (const s of [1, -1]) for (let k = 0; k < 13; k++) add(g, plankBox(0.5, H, 2.9, rnd), board, s * W / 2, H / 2, -1.6 - k * 3);
    add(g, new THREE.ExtrudeGeometry(new THREE.Shape([[-D / 2 - 2, 0], [D / 2 + 2, 0], [0, R - H]].map(V2)), { depth: W, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-W / 2, 0, 0), board, 0, H, -D / 2);
    const L = Math.hypot(D / 2 + 3, R - H + 1.2); for (const s of [1, -1]) { const m = add(g, new THREE.BoxGeometry(W + 5, 0.6, L), felt, 0, (H + R) / 2 + 0.5, -D / 2 + s * (D / 4 + 0.7)); m.rotation.x = s * Math.atan2(R - H, D / 2); }
    add(g, plankBox(13, 22, 0.6, rnd), newWood, 12, 11, 0.5); for (const y of [4, 18]) add(g, plankBox(12, 1.6, 0.4, rnd), board, 12, y, 1); add(g, new THREE.SphereGeometry(0.5, 12, 8), std(0x2a2a2a, 0.4, { metalness: 1 }), 17, 11, 1.2);
    add(g, new THREE.PlaneGeometry(13, 9), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.5, 0.6) }), -13, 16, 0.32, false);               // a lamp is on inside
    for (const [w, h, x, y] of [[14.4, 0.9, -13, 20.8], [14.4, 0.9, -13, 11.2], [0.9, 10, -19.8, 16], [0.9, 10, -6.2, 16], [0.5, 9, -13, 16], [13, 0.5, -13, 16]]) add(g, new THREE.BoxGeometry(w, h, 0.7), white, x, y, 0.5);
    // tools leaning on the wall
    for (const [x, kind] of [[-25, 0], [0.5, 1], [23.5, 2], [26.5, 0]]) {
      const t = new THREE.Group(), steel = std(0x7b8084, 0.35, { metalness: 1 }); add(t, new THREE.CylinderGeometry(0.32, 0.32, 15, 10), newWood, 0, 9, 0);
      if (kind === 0) add(t, new THREE.BoxGeometry(2.8, 4.2, 0.2), steel, 0, 1.6, 0); else { add(t, new THREE.BoxGeometry(kind === 1 ? 5.5 : 2.6, 0.35, 0.35), steel, 0, kind === 1 ? 1.4 : 3.4, 0); for (let k = 0; k < (kind === 1 ? 10 : 4); k++) add(t, new THREE.CylinderGeometry(0.09, 0.05, kind === 1 ? 1.3 : 3.4, 6), steel, (k / (kind === 1 ? 9 : 3) - 0.5) * (kind === 1 ? 5.2 : 2.4), kind === 1 ? 0.8 : 1.7, 0); }
      t.position.set(x, 0, 2.6); t.rotation.x = -0.14; g.add(t);
    }
    g.position.set(75, 0, GZ0); statics.add(g);
  }

  // ---------- trees, with an opening where the sun comes in ----------
  const nearTrees = clump(), farTrees = clump(), clear = (x, z, w) => { let d = Math.atan2(x, z) - sunH; d -= Math.round(d / TAU) * TAU; return Math.abs(d) > w; };
  for (let k = 0; k < 11; k++) { const s = k % 2 ? 1 : -1, x = s * (GX + 22 + rnd() * 26), z = GZ0 + 10 + (k + rnd() * 0.7) / 11 * 240; if (clear(x, z, 0.75)) tree(nearTrees, x, z, 52 + rnd() * 32, 25 + rnd() * 9, 330, 14); }
  for (let k = 0; k < 9; k++) { const x = -170 + (k + rnd() * 0.6) * 40, z = GZ1 + 20 + rnd() * 26; if (clear(x, z, 0.75)) tree(nearTrees, x, z, 50 + rnd() * 34, 25 + rnd() * 9, 330, 14); }
  for (let k = 0; k < 8; k++) tree(nearTrees, -170 + (k + rnd() * 0.6) * 46, GZ0 - 62 - rnd() * 20, 60 + rnd() * 34, 26 + rnd() * 9, 300, 15);
  for (let k = 0; k < 46; k++) { const a = k / 46 * TAU + rnd() * 0.1, r = 1 + rnd() * 0.55, x = Math.cos(a) * 320 * r, z = Math.sin(a) * 290 * r; if (clear(x, z, 0.3)) tree(farTrees, x, z, 56 + rnd() * 46, 32 + rnd() * 16, 110, 25); }
  nearTrees.mesh(treeLeaf()); farTrees.mesh(treeLeaf(), false);
  hedge(-GX + 5, -60, -GX + 5, 60); hedges.mesh(hedgeLeaf());
  for (let z = -60; z <= 60; z += 8) taken.push([-GX + 5, z, 5]);

  // ---------- vegetables ----------
  const leafPlane = (w, l, curl, cup) => { const g = new THREE.PlaneGeometry(w, l, 4, 6), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + l / 2) / l, x = p.getX(i) * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.1)) ** 0.7; p.setXYZ(i, x, t * l * 0.8 - curl * t * t * l * 0.55 + Math.abs(x) * cup + Math.sin(t * 9 + x * 6) * 0.06, t * l * 0.55 + 0.1); } g.computeVertexNormals(); return g; };
  const two = { side: THREE.DoubleSide }, green = std(0x6f9950, 0.62, two), deep = std(0x3f6a35, 0.6, two), purple = std(0x6a4568, 0.55, two), orange = std(0xd9691a, 0.5), stalk = std(0x6d7a3a, 0.8), red = std(0xc22b16, 0.25), petalY = std(0xeaa811, 0.6, two), seed = std(0x3a2410, 0.95);
  const cabbage = mergeGeometries([...Array(13)].map((_, k) => leafPlane(1.75 - k * 0.05, 1.9 - k * 0.06, 0.4 + (k < 6 ? 0.45 : -0.15), 0.28).translate(0, k * 0.03, 0).rotateY(k * 2.4)).concat(new THREE.SphereGeometry(0.85, 16, 12).scale(1, 0.85, 1).translate(0, 0.85, 0)).map(g => plain(g)));
  const pumpkinGeo = (() => { const g = new THREE.SphereGeometry(1, 40, 18), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), r = 0.9 + 0.1 * Math.sqrt(Math.abs(Math.cos(a * 5))), d = Math.exp(-(x * x + z * z) * 7) * 0.22; p.setXYZ(i, x * r * 1.15, y * 0.8 - Math.sign(y) * d + 0.72, z * r * 1.15); } g.computeVertexNormals(); return g; })();
  const pumpkinStalk = tube([[0, 1.2, 0], [0.04, 1.5, 0], [0.22, 1.78, 0.05]], 0.1, 8, 7);
  const pumpkin = (g, s, x, y, z) => { const t = new THREE.Group(); add(t, pumpkinGeo, orange, 0, 0, 0); add(t, pumpkinStalk, stalk, 0, 0, 0); t.position.set(x, y, z); t.rotation.set(span(-0.12, 0.12), rnd() * 6, span(-0.12, 0.12)); t.scale.setScalar(s); g.add(t); return t; };
  const greens = [];                                      // leafy clumps that are added once the beds have found their place
  const soilMat = tex(P.dirt, { color: tint(0.55, 0.42, 0.34) }), soilTop = scaleUv(new THREE.PlaneGeometry(19.2, 8.2, 14, 8).rotateX(-Math.PI / 2), 1.5, 0.64); { const p = soilTop.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, 1.75 + vnoise(p.getX(i) * 0.9 + 40, p.getZ(i) * 0.9 + 7) * 0.45); soilTop.computeVertexNormals(); }
  const bed = kind => {
    const g = new THREE.Group();
    for (const s of [1, -1]) for (const y of [0.55, 1.65]) { add(g, plankBox(20, 1.05, 0.5, rnd), edging, 0, y, s * 4.3); add(g, plankBox(0.5, 1.05, 8.2, rnd), edging, s * 9.75, y, 0); }
    for (const sx of [1, -1]) for (const sz of [1, -1]) add(g, plankBox(0.8, 2.7, 0.8, rnd), oldWood, sx * 9.3, 1.25, sz * 3.9);
    add(g, soilTop, soilMat, 0, 0, 0);
    const rows = (nx, nz, f) => { for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) f((i + 0.5) / nx * 18 - 9 + span(-0.2, 0.2), (j + 0.5) / nz * 7.4 - 3.7 + span(-0.2, 0.2)); };
    if (kind === 0 || kind === 1) rows(5, 2, (x, z) => { const m = add(g, cabbage, kind ? purple : green, x, 1.85, z); m.rotation.y = rnd() * 6; m.scale.setScalar(span(0.85, 1.1)); });
    if (kind === 2) rows(9, 3, (x, z) => { add(g, new THREE.CylinderGeometry(0.36, 0.28, 0.7, 10), orange, x, 2.0, z); greens.push([g, x, 2.3, z, 8, 2.2, 1.6, [0.8, 1.05, 0.6]]); });
    if (kind === 3) { rows(3, 1, (x, z) => pumpkin(g, span(1.7, 2.5), x, 1.9, z + span(-1, 1))); rows(6, 2, (x, z) => greens.push([g, x, 2.4, z, 7, 1.4, 3.2, [0.85, 1, 0.6]])); }
    if (kind === 4) rows(5, 1, (x, z) => {                // tomatoes up canes
      add(g, new THREE.CylinderGeometry(0.13, 0.15, 15, 7), cane, x, 8.5, z); greens.push([g, x, 3, z, 34, 10, 2.8, [0.8, 1, 0.65]]);
      for (let k = 0; k < 9; k++) { const a = rnd() * TAU, r = 1.2 + rnd() * 0.6; add(g, new THREE.SphereGeometry(0.5, 12, 9).scale(1, 0.88, 1), k % 5 ? red : orange, x + Math.cos(a) * r, 4 + rnd() * 8.5, z + Math.sin(a) * r); }
    });
    if (kind === 5) rows(10, 3, (x, z) => { for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI, m = add(g, leafPlane(0.55, 4.2, 0.25, 0.3), deep, x, 1.9, z); m.rotation.y = a * 2 + rnd(); } add(g, new THREE.CylinderGeometry(0.26, 0.3, 1.2, 10), white, x, 2.3, z); });        // leeks
    return g;
  };
  for (let k = 0; k < 17; k++) place(bed([0, 4, 3, 1, 2, 5][k % 6]), 11);
  { // wigwam of beans, twice
    for (let k = 0; k < 3; k++) { const g = new THREE.Group(); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; add(g, tube([[Math.cos(a) * 4, 0, Math.sin(a) * 4], [Math.cos(a) * 0.4, 18, Math.sin(a) * 0.4], [-Math.cos(a) * 0.3, 20, -Math.sin(a) * 0.3]], 0.14, 4, 6), cane, 0, 0, 0); for (let j = 0; j < 7; j++) { const t = (j + 0.5) / 7; greens.push([g, Math.cos(a) * 4 * (1 - t * 0.9), t * 18, Math.sin(a) * 4 * (1 - t * 0.9), 4, 2, 2.6, [0.85, 1.05, 0.7]]); } } place(g, 6); }
  }
  // sunflowers, all looking at the evening sun
  const petal = new THREE.PlaneGeometry(0.75, 2.1, 2, 4); { const p = petal.attributes.position; for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + 1.05) / 2.1; p.setXYZ(i, p.getX(i) * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)) ** 0.7, Math.sin(t * 2.2) * 0.25, 1.35 + t * 2.1); } petal.computeVertexNormals(); }
  const flower = mergeGeometries([...Array(34)].map((_, k) => petal.clone().rotateX(k % 2 ? -0.16 : 0.05).rotateY(k / 34 * TAU)).map(g => plain(g))), disc = new THREE.SphereGeometry(1.65, 24, 8, 0, TAU, 0, 1.3).scale(1, 0.32, 1), bigLeaf = leafPlane(2.6, 4.4, 1.1, 0.15);
  const sunflower = (x, z, h) => {
    const g = new THREE.Group(), face = sunH + span(-0.35, 0.35), lx = Math.sin(face) * 1.3, lz = Math.cos(face) * 1.3;
    add(g, tube([[0, 0, 0], [span(-0.4, 0.4), h * 0.5, span(-0.4, 0.4)], [0, h, 0], [lx, h + 0.5, lz]], 0.24, 12, 7), deep, 0, 0, 0);
    const head = new THREE.Group(); head.position.set(lx * 1.15, h + 0.35, lz * 1.15); head.rotation.set(1.15, face, 0, 'YXZ'); g.add(head); add(head, flower, petalY, 0, 0, 0); add(head, disc, seed, 0, 0.05, 0); add(head, new THREE.SphereGeometry(1.4, 12, 8).scale(1, 0.4, 1), deep, 0, -0.35, 0);
    for (let k = 0; k < 6; k++) { const m = add(g, bigLeaf, deep, 0, 2.5 + k * h / 8, 0); m.rotation.y = k * 2.4; m.scale.setScalar(1 - k * 0.07); }
    g.position.set(x, 0, z); statics.add(g);
  };
  const grow = (x, z) => { if (trackDist(x, z) < wo + WT + 2.5 || taken.some(o => Math.hypot(o[0] - x, o[1] - z) < o[2] + 1.6)) return; taken.push([x, z, 1.6]); sunflower(x, z, span(13, 22)); };
  for (let x = -170; x < 175; x += 6.4) grow(x + span(-1.5, 1.5), GZ1 - 4.5 + span(-1, 1)); for (let z = -100; z < 120; z += 6.8) grow(GX - 4.5 + span(-1, 1), z + span(-1.5, 1.5));
  for (const m of [250, 262, 455, 466, 668, 760, 985, 997]) for (const s of [1, -1]) { const p = at(m, s * (wo + WT + 4)); grow(p.x, p.z); }

  { // scarecrow
    const g = new THREE.Group(), shirt = std(0x8a3a30, 0.95, two), straw = std(0xd0aa54, 0.95), hat = std(0xa9803c, 0.95);
    add(g, plankBox(0.6, 17, 0.6, rnd), oldWood, 0, 8.5, 0); add(g, plankBox(13, 0.5, 0.5, rnd), oldWood, 0, 12, 0);
    add(g, new THREE.LatheGeometry([[2.1, 5.6], [2.2, 7], [1.9, 9], [2.0, 11.2], [1.3, 12.9], [0.6, 13.1]].map(V2), 20), shirt, 0, 0, 0); for (const s of [1, -1]) { add(g, new THREE.CylinderGeometry(0.75, 1.15, 5, 14, 1, true).rotateZ(s * Math.PI / 2), shirt, s * 3.8, 11.9, 0); for (let k = 0; k < 14; k++) add(g, tube([[s * 5.6, 12, 0], [s * 7, 12 + span(-0.6, 0.5), span(-0.7, 0.7)], [s * 8, 11.4 + span(-1.2, 0.8), span(-1.4, 1.4)]], 0.05, 4, 4), straw, 0, 0, 0); }
    pumpkin(g, 1.55, 0, 13, 0); add(g, new THREE.LatheGeometry([[3.4, 15.1], [1.7, 15.3], [1.5, 17], [0.9, 17.6], [0, 17.7]].map(V2), 26), hat, 0, 0, 0);
    place(g, 7);
  }
  { // wheelbarrow full of soil and pumpkins
    const g = new THREE.Group(), paintG = std(0x2d6a3e, 0.35, two), black = std(0x1b1b1b, 0.9);
    const tub = new THREE.CylinderGeometry(6.6, 4.4, 4.2, 4, 1, true).rotateY(Math.PI / 4).scale(0.8, 1, 1.15).translate(0, 6, 0); tub.computeVertexNormals(); add(g, tub, paintG, 0, 0, 0); add(g, new THREE.BoxGeometry(5, 0.3, 7.2), paintG, 0, 3.95, 0);
    add(g, new THREE.SphereGeometry(4.2, 24, 10, 0, TAU, 0, 1.4).scale(0.9, 0.55, 1.3), soilMat, 0, 5.6, 0); pumpkin(g, 1.9, 0.6, 7.2, 1.6); pumpkin(g, 1.4, -1.2, 7.2, -2);
    add(g, new THREE.TorusGeometry(1.8, 0.55, 12, 30).rotateY(Math.PI / 2), black, 0, 2.3, 7.4); add(g, new THREE.CylinderGeometry(0.9, 0.9, 0.8, 18).rotateZ(Math.PI / 2), paintG, 0, 2.3, 7.4);
    for (const s of [1, -1]) { add(g, tube([[s * 0.6, 2.3, 7.4], [s * 2.2, 3.6, 3], [s * 2.6, 3.9, -5], [s * 2.9, 5.6, -12]], 0.24, 16, 8), std(0x777b7c, 0.4, { metalness: 1 }), 0, 0, 0); add(g, new THREE.CylinderGeometry(0.4, 0.4, 2.2, 10).rotateX(Math.PI / 2 - 0.25), black, s * 2.9, 5.5, -11.6); add(g, tube([[s * 2.5, 3.8, -3.4], [s * 2.7, 0.2, -4.2], [s * 2.5, 3.8, -5]], 0.22, 8, 7), std(0x777b7c, 0.4, { metalness: 1 }), 0, 0, 0); }
    place(g, 11, 3);
  }
  { // straw bales, stacked by the track
    const strawTex = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#b68f43'; g.fillRect(0, 0, w, h); for (let k = 0; k < 5200; k++) { const l = 8 + rnd() * 26, a = (rnd() - 0.5) * 0.9; g.strokeStyle = ['#e0bd6d', '#8d6a2c', '#cfa853', '#f0d38a', '#6f5222'][Math.floor(rnd() * 5)]; g.globalAlpha = 0.55; g.lineWidth = 1 + rnd(); const x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } }, { repeat: true, aniso: 8 });
    const straw = new THREE.MeshStandardMaterial({ map: strawTex, bumpMap: strawTex, bumpScale: 4, roughness: 0.95 }), twine = std(0x2f5f9a, 0.7);
    const bale = (g, x, y, z, ry) => { const b = new THREE.Group(); add(b, scaleUv(new THREE.BoxGeometry(8, 3.6, 4, 1, 1, 1), 2, 1), straw, 0, 0, 0); for (const s of [1, -1]) add(b, new THREE.BoxGeometry(0.12, 3.7, 4.1), twine, s * 2, 0, 0); b.position.set(x, y, z); b.rotation.y = ry; g.add(b); };
    for (const m of [120, 360, 620, 850, 1080]) { const g = new THREE.Group(); bale(g, 0, 1.8, 0, 0.05); bale(g, 8.2, 1.8, 0.2, -0.04); bale(g, 4, 5.4, 0, span(-0.15, 0.15)); for (let t = 0; t < 4; t++) if (beside(g, m + t * 14, 1, 7.5, 6.5, 4) || beside(g, m + t * 14, -1, 7.5, 6.5, 4)) break; }
  }
  for (const m of [40, 300, 540, 900]) { const g = new THREE.Group(); prop(g, 'gnome', 11); for (let t = 0; t < 4; t++) if (beside(g, m + t * 12, 1, 3.6, 2, 1.3) || beside(g, m + t * 12, -1, 3.6, 2, 1.3)) break; }
  for (const m of [90, 210, 395, 505, 715, 820, 940, 1040, 1120]) { const g = new THREE.Group(), n = 1 + Math.floor(rnd() * 3); for (let i = 0; i < n; i++) pumpkin(g, span(1.2, 2.5), (i - 1) * 4 + span(-0.5, 0.5), 0, span(-1.4, 1.4)); greens.push([g, 0, 0.5, 0, 14, 1, 3.4, [0.85, 1, 0.6], 5]); for (let t = 0; t < 4; t++) if (beside(g, m + t * 12, 1, 5, 4.6, 2) || beside(g, m + t * 12, -1, 5, 4.6, 2)) break; }
  { const c = new THREE.Group(); prop(c, 'can', 36, 0, 0, -2); place(c, 9, 3.4); for (let k = 0; k < 5; k++) { const g = new THREE.Group(); prop(g, 'pot', 24, 0, 0, -0.24); greens.push([g, 0, 5, 0, 22, 2.6, 2.6, [0.9, 1, 0.8], 2]); place(g, 4, 2.1); } }
  const v = new THREE.Vector3();
  for (const [g, x, y, z, n, tall, size, tone, wide = 1.1] of greens) { if (!g.parent) continue; g.updateMatrixWorld(true); for (let i = 0; i < n; i++) { const a = rnd() * TAU, r = Math.sqrt(rnd()) * wide; v.set(x + Math.cos(a) * r, y + rnd() * tall, z + Math.sin(a) * r).applyMatrix4(g.matrixWorld); under.spray(v.x, v.y, v.z, size * span(0.8, 1.2), Math.cos(a), 0.7, Math.sin(a), 0.62 + rnd() * 0.3, tone, 0.8); } }
  under.mesh(hedgeLeaf());

  // ---------- string lights on poles along the fence, and fireflies ----------
  const bulbs = [], pole = (x, z) => add(statics, plankBox(0.7, 27, 0.7, rnd), oldWood, x, 13.5, z), cable = std(0x17181a, 0.8);
  const swag = (a, b) => { const pts = []; for (let k = 0; k <= 12; k++) { const t = k / 12, y = 26.5 - Math.sin(t * Math.PI) * 5; pts.push([a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t]); if (k % 2) bulbs.push([pts[k][0], y - 0.8, pts[k][2]]); } add(statics, tube(pts, 0.07, 24, 5), cable, 0, 0, 0, false); };
  const ring = []; for (let x = -160; x <= 160; x += 40) ring.push([x, GZ1 - 1.6]); for (let z = 96; z >= -104; z -= 40) ring.push([GX - 1.6, z]);
  ring.forEach((p, k) => { pole(...p); if (k) swag(ring[k - 1], p); });
  const glow = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 12, 10).scale(1, 1.2, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3, 1.1) }), bulbs.length);
  bulbs.forEach((b, i) => { dummy.position.set(...b); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1); dummy.updateMatrix(); glow.setMatrixAt(i, dummy.matrix); }); glow.frustumCulled = false; scene.add(glow);
  const N = 70, fly = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 6, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.6, 0.9) }), N), homes = [...Array(N)].map(() => { const p = at(rnd() * track.length, (rnd() < 0.5 ? -1 : 1) * span(9, 24)); return [p.x, span(1.2, 5), p.z, rnd() * 9]; });
  fly.frustumCulled = false; scene.add(fly);
  world.ticks.push(time => { homes.forEach(([x, y, z, ph], i) => { dummy.position.set(x + Math.sin(time * 0.6 + ph * 3) * 3, y + Math.sin(time * 0.9 + ph) * 0.9, z + Math.cos(time * 0.5 + ph * 2) * 3); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(Math.max(0.001, Math.sin(time * 1.7 + ph * 5))); dummy.updateMatrix(); fly.setMatrixAt(i, dummy.matrix); }); fly.instanceMatrix.needsUpdate = true; });

  K.buildCones();
  const edge = hw + kw;
  world.scatterMeshes = [
    scatter(1100, rock, std(0xffffff, 0.9), edge - 0.2, 2.8, 0.18, 1.0, [0x6b4a30, 0x5a3d28, 0x7d5a3c, 0x8c7a66], { tilt: 0.8, cast: true }),
    scatter(560, K.leafShape, std(0xffffff, 0.75, two), 4.6, 8, 0.6, 1.2, [0x9c5a1c, 0xb07a24, 0x7d3f1a, 0xb3541a], { tilt: 0.5, y: 0.3, cast: true }),
    scatter(260, mergeGeometries([paint(new THREE.SphereGeometry(0.2, 8, 6).translate(0, 0.9, 0), 0xffffff), paint(new THREE.CylinderGeometry(0.02, 0.03, 0.9, 5).translate(0, 0.45, 0), 0x5d7d34)]), std(0xffffff, 0.8, { vertexColors: true }), wo + 2, 16, 0.8, 1.4, [0xe8ddc8, 0xd88a3c, 0xc45a7a], { tilt: 0.4 }),
  ];
  world.grass = createGrass({ track, rnd, area: { x0: -GX, x1: GX, z0: GZ0 - 1, z1: GZ1 }, holes });
  scene.add(world.grass.mesh);
  bakeStatic(statics);
}
