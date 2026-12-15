// Back Garden: lawn, fence, house and the oversized things lying about.
// Called by world.js. 1 unit = about 10 cm, so a flower pot is as tall as a truck.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bakeStatic, scaleUv, plankBox } from './worldutil.js';
import * as TX from './textures.js';
import { createGrass } from './grass.js';
import { makeKit } from './trackkit.js';

export function buildGarden({ scene, track, world, rnd, assets }) {
  const GX = 182, GZ0 = -118, GZ1 = 128;                  // fence line: x = +-GX, z from GZ0 (house) to GZ1
  const K = makeKit({ scene, track, world, rnd, assets, area: { GX, GZ0, GZ1 } });
  const { hw, kw, wo, WH, WT, dummy, statics, std, tex, add, at, faceTrack, trackDist, tube, P, tint, oldWood, newWood, prop, white, treeLeaf, hedgeLeaf, clump, hedges, tree, hedge, taken, holes, place, beside, tryBeside, scatter, paint, rock } = K;

  K.layLawn();
  K.buildTrackParts({ road: tex(P.pavers), loose: tex(P.dirt), kerb: tex(P.brick), wall: oldWood, peg: oldWood, deck: tex(P.deck, { side: THREE.DoubleSide, color: tint(1.25, 1.1, 0.92) }), side: tex(P.timber, { side: THREE.DoubleSide, color: oldWood.color }) });
  // two giant pencils holding up a wooden ruler
  K.buildGantry({
    board: newWood,
    posts: s => [
      [new THREE.CylinderGeometry(0.75, 0.75, 9.5, 6), std(s < 0 ? 0xd99a1c : 0x1f6f9c, 0.28, { flatShading: true }), 4.75],
      [scaleUv(new THREE.ConeGeometry(0.75, 1.9, 24), 1, 0.2), newWood, 10.45],
      [new THREE.ConeGeometry(0.27, 0.68, 20), std(0x2b2b2e, 0.35, { metalness: 0.3 }), 11.1],
    ],
  });
  K.buildFence();

  // ---------- the house ----------
  const house = new THREE.Group(), sidingMat = tex(TX.siding());
  add(house, scaleUv(new THREE.BoxGeometry(366, 62, 60), 18, 3.6), sidingMat, 0, 33, -40);
  const brickWall = tex(P.brick);
  const plinth = new THREE.PlaneGeometry(366, 5); { const uv = plinth.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 0.33, uv.getX(i) * 24); }
  add(house, plinth, brickWall, 0, 2.4, -9.85);
  const roofShape = new THREE.Shape([new THREE.Vector2(-40, 0), new THREE.Vector2(40, 0), new THREE.Vector2(0, 34)]);
  const roof = add(house, new THREE.ExtrudeGeometry(roofShape, { depth: 384, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-192, 0, 0), std(0xd8d2c6, 0.7), 0, 63, -40); roof.castShadow = true;
  const slopeL = Math.hypot(40, 34), tiles = add(house, scaleUv(new THREE.PlaneGeometry(388, slopeL + 3), 16, 2.2), tex(TX.roofTiles()), 0, 80.5, -19); tiles.rotation.x = -Math.atan2(40, 34);
  add(house, new THREE.BoxGeometry(384, 2.6, 2.2), white, 0, 62, 1.2); add(house, new THREE.CylinderGeometry(1.1, 1.1, 384, 12).rotateZ(Math.PI / 2), white, 0, 63.4, 3.2);   // fascia and gutter
  for (const x of [-178, 70, 178]) add(house, new THREE.CylinderGeometry(0.8, 0.8, 62, 12), white, x, 31, -8.6);
  const glass = std(0x6a767c, 0.03, { metalness: 1 });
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

  // ---------- trees and hedges ----------
  const nearTrees = clump(), farTrees = clump();
  for (let k = 0; k < 11; k++) { const s = k % 2 ? 1 : -1, z = GZ0 + 10 + (k + rnd() * 0.7) / 11 * 240; tree(nearTrees, s * (GX + 20 + rnd() * 26), z, 58 + rnd() * 34, 25 + rnd() * 9, 330, 14); }
  for (let k = 0; k < 9; k++) tree(nearTrees, -170 + (k + rnd() * 0.6) * 40, GZ1 + 20 + rnd() * 26, 54 + rnd() * 36, 25 + rnd() * 9, 330, 14);
  for (let k = 0; k < 46; k++) {                          // the neighbours' gardens
    const a = k / 46 * 6.283 + rnd() * 0.1, r = 1 + rnd() * 0.55; if (Math.sin(a) < -0.6) continue;
    tree(farTrees, Math.cos(a) * 310 * r, Math.sin(a) * 270 * r, 66 + rnd() * 50, 32 + rnd() * 16, 110, 25);
  }
  nearTrees.mesh(treeLeaf()); farTrees.mesh(treeLeaf(), false);

  hedge(-GX + 5, -70, -GX + 5, 70); hedge(GX - 5, -100, GX - 5, 10); hedge(-60, GZ1 - 5.5, 120, GZ1 - 5.5);
  hedges.mesh(hedgeLeaf());

  // ---------- things lying about ----------

  for (let z = -70; z <= 70; z += 8) taken.push([-GX + 5, z, 5]); for (let z = -100; z <= 10; z += 8) taken.push([GX - 5, z, 5]); for (let x = -60; x <= 120; x += 8) taken.push([x, GZ1 - 5.5, 5]);
  const vinyl = (c, r = 0.3) => new THREE.MeshPhysicalMaterial({ color: c, roughness: r, clearcoat: 0.6, clearcoatRoughness: 0.2 });

  { // paddling pool (the biggest thing, so it gets first pick of the space)
    const g = new THREE.Group();
    [0x2b86b8, 0xd9dcdc, 0xc74f6c].forEach((c, k) => { add(g, new THREE.TorusGeometry(12, 1.15, 20, 72), vinyl(c, 0.35), 0, 1.1 + k * 1.7, 0).rotation.x = Math.PI / 2; });
    const rip = TX.ripples(); rip.repeat.set(5, 5); world.water = rip;
    add(g, new THREE.CircleGeometry(12, 48).rotateX(-Math.PI / 2), std(0x2f8fae, 0.04, { normalMap: rip, normalScale: new THREE.Vector2(0.28, 0.28) }), 0, 3.4, 0, false);
    for (const [x, z, r] of [[-4, 2, 1], [3, -5, 3], [5, 4, 5]]) {
      const d = new THREE.Group(); d.userData.live = true;
      prop(d, 'duck', 12);
      d.position.set(x, 2.95, z); d.rotation.y = r; g.add(d);
      world.bobbers.push({ obj: d, y: 2.95, ph: r });
    }
    place(g, 14.5, 12.6);
  }
  { // picnic table and watering can
    const g = new THREE.Group(); prop(g, 'table', 8.5); prop(g, 'tabletop', 8.5); place(g, 14.5);
    const c = new THREE.Group(); prop(c, 'can', 36, 0, 0, -2); place(c, 9, 3.4);
  }
  { // beach ball
    const g = new THREE.Group();
    [0xc23a2c, 0xe6e4dc, 0x22719c, 0xe6e4dc, 0xd9a21f, 0xe6e4dc].forEach((c, k) => add(g, new THREE.SphereGeometry(5.5, 12, 36, k * Math.PI / 3, Math.PI / 3).rotateZ(0.5), vinyl(c, 0.28), 0, 5.4, 0));
    place(g, 6.5);
  }
  // hose reels hanging on the house wall and on the fence
  for (const [x, y, z, ry] of [[-54, 14, GZ0 - 11.6, 0], [GX - 0.4, 10, 62, -Math.PI / 2]]) {
    const g = new THREE.Group(); prop(g, 'bracket', 22); prop(g, 'hose', 22, -0.29, -1.23, 1.41); g.position.set(x, y, z); g.rotation.y = ry; statics.add(g);
  }
  // gnomes watching the race, and mossy rocks; tried at these spots along the lap until one is free
  for (const m of [24, 330, 590, 880]) { const g = new THREE.Group(); prop(g, 'gnome', 11); tryBeside(g, [m, m + 12, m + 24, m + 36], 3.6, 2, 1.3); }
  let rockN = 0;
  for (const m of [60, 150, 240, 400, 540, 650, 790, 930, 1060]) {
    const g = new THREE.Group();
    for (const [x, z, s] of [[0, 0, 4.2], [4, 1.2, 2.6], [-3.4, 1.5, 2.2]]) { const o = prop(g, 'rock' + [0, 1, 2, 4][rockN++ % 4], s * (0.85 + rnd() * 0.35), x, -0.15, z); o.rotation.y = rnd() * 6.28; }
    tryBeside(g, [m, m + 14, m + 28, m + 42], 6, 5, 2.2);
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
  const soilMat = tex(P.dirt, { color: 0x6a5a4c }), stem = std(0x476b2a, 0.7), yolk = std(0xb5811c, 0.95);
  const petalMats = [0xc23f68, 0xd99a22, 0xe9e6e0, 0x8452b8, 0xc85a28].map(c => std(c, 0.65, { side: THREE.DoubleSide }));
  const petal = new THREE.PlaneGeometry(0.62, 1.15, 4, 5); { const p = petal.attributes.position; for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + 0.575) / 1.15, w = Math.sin(Math.min(1, t * 0.92 + 0.1) * Math.PI) ** 0.6; p.setXYZ(i, p.getX(i) * w, Math.sin(t * 2.4) * 0.22 - (p.getX(i) * w) ** 2 * 0.5, 0.25 + t * 1.15); } petal.computeVertexNormals(); }
  const bloom = mergeGeometries([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(k => petal.clone().rotateX(k % 2 ? -0.12 : 0).rotateY(k / 12 * 6.283)));
  const soilDisc = scaleUv(new THREE.CircleGeometry(2.6, 28).rotateX(-Math.PI / 2), 0.13, 0.13, 0.44);
  const potLeaves = [];
  for (let k = 0; k < 10; k++) {
    const g = new THREE.Group(), heads = [];
    prop(g, 'pot', 24, 0, 0, -0.24); add(g, soilDisc, soilMat, 0, 4.55, 0);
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
  potBag.mesh(hedgeLeaf());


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
  if (assets.shapes.duckSmall) {
    const im = new THREE.InstancedMesh(assets.shapes.duckSmall.geo, new THREE.MeshStandardMaterial({ ...assets.looks.duck, roughness: 1 }), duckSpots.length);
    duckSpots.forEach(([m, side], k) => {
      const p = at(m, side * (wo + WT / 2 + 0.1));
      dummy.position.set(p.x, WH - 0.03, p.z); dummy.rotation.set(0, faceTrack(p, side) + Math.sin(k * 5) * 0.4, 0); dummy.scale.setScalar(7.4); dummy.updateMatrix();
      im.setMatrixAt(k, dummy.matrix);
    });
    im.castShadow = im.receiveShadow = true; im.frustumCulled = false; scene.add(im);
  }

  // cones on the outside of the tight corners
  K.buildCones();

  // ---------- small stuff: daisies, pebbles and fallen leaves ----------
  const daisy = mergeGeometries([paint(mergeGeometries([...Array(9)].map((_, k) => new THREE.PlaneGeometry(0.42, 1.2).rotateX(-1.4).translate(0, 0.05, 0.9).rotateY(k / 9 * 6.283))).scale(0.3, 0.3, 0.3).translate(0, 0.86, 0), 0xffffff), paint(new THREE.SphereGeometry(0.13, 10, 6).scale(1, 0.6, 1).translate(0, 0.9, 0), 0xc9971d), paint(new THREE.CylinderGeometry(0.022, 0.03, 0.86, 5).translate(0, 0.43, 0), 0x5d7d34)]);
  const edge = hw + kw;
  world.scatterMeshes = [
    scatter(520, daisy, std(0xffffff, 0.7, { vertexColors: true, side: THREE.DoubleSide }), wo + 2, 16, 0.75, 1.25, [0xe9e7e0, 0xe9e7e0, 0xdcd8cc], { tilt: 0.5 }),
    scatter(900, rock, std(0xffffff, 0.85), edge - 0.2, 2.6, 0.18, 0.95, [0x8c877d, 0x6f6a61, 0xa39a8a, 0x7d7263], { tilt: 0.8, cast: true }),
    scatter(620, K.leafShape, std(0xffffff, 0.75, { side: THREE.DoubleSide }), 4.6, 7, 0.6, 1.15, [0x8a5a24, 0x9c7a2c, 0x6d4020, 0x7d8236, 0xa8641f], { tilt: 0.5, y: 0.3, cast: true }),
  ];

  // ---------- grass ----------
  world.grass = createGrass({ track, rnd, area: { x0: -GX, x1: GX, z0: GZ0 - 9, z1: GZ1 }, holes });
  scene.add(world.grass.mesh);
  bakeStatic(statics);
}
