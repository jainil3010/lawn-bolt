// Duck Pond: a long lap round (and over) a big garden pond, with a boathouse, reeds and one very large duck.
// Called by world.js. 1 unit = about 10 cm. The bridges and gaps themselves are built by trackkit.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bakeStatic, canvasTex, plain, scaleUv, plankBox, vnoise } from './worldutil.js';
import * as TX from './textures.js';
import { createGrass } from './grass.js';
import { makeKit } from './trackkit.js';

const TAU = Math.PI * 2, CX = 6, CZ = 22;
// how far the water reaches in each direction from the middle of the pond
const shore = a => 1 / Math.hypot(Math.cos(a) / 88, Math.sin(a) / 57) * (1 + 0.07 * Math.sin(a * 3 + 1) + 0.045 * Math.sin(a * 5 + 4) + 0.02 * Math.sin(a * 11));
const beyond = (x, z) => { const dx = x - CX, dz = z - CZ; return Math.hypot(dx, dz) - shore(Math.atan2(dz, dx)); };      // <0 in the water

export function buildPond({ scene, track, world, rnd, assets }) {
  const GX = 266, GZ0 = -164, GZ1 = 162;
  const K = makeKit({ scene, track, world, rnd, assets, area: { GX, GZ0, GZ1 }, avoid: (x, z, r) => beyond(x, z) < r + 2 });
  const { hw, kw, wo, WT, dummy, statics, std, tex, add, at, faceTrack, trackDist, tube, P, tint, oldWood, newWood, prop, white, treeLeaf, hedgeLeaf, clump, hedges, tree, hedge, taken, holes, spot, place, tryBeside, scatter, paint, rock } = K;
  const span = (a, b) => a + rnd() * (b - a), two = { side: THREE.DoubleSide };

  K.layLawn(tint(0.84, 0.88, 0.8));
  const rail = tex(P.timber, { color: tint(0.98, 0.86, 0.7) });
  K.buildTrackParts({ road: tex(P.pavers, { color: tint(0.94, 0.96, 0.98) }), loose: tex(P.dirt, { color: tint(0.92, 0.84, 0.74) }), kerb: tex(P.brick, { color: tint(0.95, 0.9, 0.88) }), wall: rail, peg: oldWood, deck: tex(P.deck, { ...two, color: tint(1.2, 1.06, 0.88) }), side: tex(P.timber, { ...two, color: tint(0.6, 0.52, 0.44) }) });
  K.buildGantry({                                          // two oars holding up the start board
    board: newWood, paper: '#e9e4d4', ink: '#1f5f86', ticks: null, text: 'DUCK POND', grain: true,
    posts: s => [
      [new THREE.CylinderGeometry(0.42, 0.5, 11, 18), newWood, 5.4],
      [new THREE.SphereGeometry(1, 24, 16).scale(1.15, 2.6, 0.22), std(s < 0 ? 0xc23a2c : 0x1f6f9c, 0.35), 12.6],
      [new THREE.CylinderGeometry(0.62, 0.62, 1.1, 18), white, 9.9],
    ],
  });

  // ---------- the pond ----------
  const ring = (grow, n = 220) => [...Array(n + 1)].map((_, k) => { const a = k / n * TAU, r = shore(a) + grow; return [CX + Math.cos(a) * r, CZ + Math.sin(a) * r]; });
  const water = (() => {
    const n = 220, R = 14, pos = [], uv = [], idx = [], col = [], edge = ring(0.6, n);
    for (let j = 0; j <= R; j++) for (let k = 0; k <= n; k++) { const t = (j / R) ** 0.8, x = CX + (edge[k][0] - CX) * t, z = CZ + (edge[k][1] - CZ) * t, deep = Math.min(1, (1 - t) * 5); pos.push(x, 0.1, z); uv.push(x / 34, z / 34); col.push(0.62 - deep * 0.34, 0.62 - deep * 0.22, 0.42 - deep * 0.12); }
    for (let j = 0; j < R; j++) for (let k = 0; k < n; k++) { const a = j * (n + 1) + k, b = a + n + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    const rip = TX.ripples(); rip.repeat.set(1, 1); world.water = rip;
    const m = new THREE.Mesh(g, std(0x52664a, 0.07, { vertexColors: true, normalMap: rip, normalScale: new THREE.Vector2(0.2, 0.2), envMapIntensity: 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.receiveShadow = true; scene.add(m); return m;
  })();
  water.name = 'water';
  { // muddy bank, a little higher than the lawn, so the water looks as if it lies lower
    const rows = [[0, 0.02], [0.9, 0.34], [2.3, 0.3], [4.4, -0.05]].map(([g, y], j) => ring(g + (j ? 0 : 0)).map(([x, z], k) => [x, y + (j && j < 3 ? vnoise(k * 0.5, j) * 0.25 : 0), z])), pos = [], uv = [], idx = [], n = rows[0].length;
    rows.forEach((r, j) => r.forEach(([x, y, z]) => { pos.push(x, y, z); uv.push(x / 9, z / 9); if (!j) return; }));
    for (let j = 0; j < rows.length - 1; j++) for (let k = 0; k < n - 1; k++) { const a = j * n + k, b = a + n; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, tex(P.dirt, { color: tint(0.5, 0.42, 0.34) })); m.receiveShadow = true; scene.add(m);
  }
  const clearOfRoad = (x, z, r) => trackDist(x, z) > wo + WT + r;
  // stones along the water's edge
  for (let k = 0, a = 0; a < TAU; k++) {
    const big = k % 5 === 0, s = big ? span(3, 5) : span(1.2, 2.4), r = shore(a) + span(0.4, 1.8), x = CX + Math.cos(a) * r, z = CZ + Math.sin(a) * r;
    if (clearOfRoad(x, z, -wo + 2) || k % 2) { const o = prop(statics, 'rock' + [0, 1, 2, 3, 4, 5, 6][k % 7], s * 0.9, x, -0.35, z); o.rotation.y = rnd() * 6.28; }
    a += (big ? 5.5 : 3.4) * span(0.8, 1.5) / r;
  }

  // ---------- reeds and bulrushes ----------
  {
    const pos = [], col = [], idx = [], blade = (x, z, h, lean, a, w, c) => { const b = pos.length / 3, dx = Math.cos(a), dz = Math.sin(a); for (const [s, t] of [[-1, 0], [1, 0], [-0.8, 0.5], [0.8, 0.5], [0, 1]]) { const q = lean * t * t; pos.push(x + dz * s * w + dx * q, h * t * (1 - lean * 0.02), z - dx * s * w + dz * q); const v = 0.45 + t * 0.65; col.push(c[0] * v, c[1] * v, c[2] * v); } idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4); };
    const heads = [], stems = [];
    for (let k = 0; k < 84; k++) {
      const a = rnd() * TAU, r = shore(a) - span(-0.5, 5), x = CX + Math.cos(a) * r, z = CZ + Math.sin(a) * r; if (!clearOfRoad(x, z, 1.5)) continue;
      for (let i = 0; i < 26; i++) blade(x + span(-2, 2), z + span(-2, 2), span(5, 11), span(0.6, 3), rnd() * TAU, span(0.09, 0.17), rnd() < 0.12 ? [0.42, 0.36, 0.15] : [0.13 + rnd() * 0.06, 0.25 + rnd() * 0.07, 0.06]);
      for (let i = 0; i < 3; i++) heads.push([x + span(-1.6, 1.6), span(9, 12.5), z + span(-1.6, 1.6)]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * 0.4, 0.9, n.getZ(i) * 0.4); }
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, ...two })); m.castShadow = m.receiveShadow = true; scene.add(m);
    for (const [x, y, z] of heads) { stems.push(new THREE.CylinderGeometry(0.06, 0.09, y, 5).translate(x, y / 2, z)); }
    add(statics, mergeGeometries(stems.map(s => plain(s))), std(0x55702f, 0.8), 0, 0, 0);
    add(statics, mergeGeometries(heads.map(([x, y, z]) => plain(new THREE.CapsuleGeometry(0.3, 1.7, 4, 9).translate(x, y - 0.6, z)))), std(0x4a2a14, 0.95), 0, 0, 0);
  }

  // ---------- lily pads and their flowers ----------
  {
    const pad = new THREE.CircleGeometry(1, 26, 0.25, TAU - 0.5).rotateX(-Math.PI / 2); { const p = pad.attributes.position; for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)); p.setY(i, r > 0.9 ? 0.07 : 0); } pad.computeVertexNormals(); }
    const spots = []; for (let g = 0; g < 17; g++) { const a = rnd() * TAU, r = shore(a) * span(0.25, 0.9), gx = CX + Math.cos(a) * r, gz = CZ + Math.sin(a) * r; for (let k = 0; k < 13; k++) { const x = gx + span(-8, 8), z = gz + span(-8, 8), s = span(1, 2.1); if (beyond(x, z) < -2.5 && !spots.some(o => Math.hypot(o[0] - x, o[1] - z) < (o[2] + s) * 0.92)) spots.push([x, z, s]); } }
    const im = new THREE.InstancedMesh(pad, std(0xffffff, 0.75, { ...two, envMapIntensity: 0.5 }), spots.length), c = new THREE.Color();
    spots.forEach(([x, z, s], k) => { dummy.position.set(x, 0.16 + (k % 4) * 0.012, z); dummy.rotation.set(0, rnd() * TAU, 0); dummy.scale.setScalar(s); dummy.updateMatrix(); im.setMatrixAt(k, dummy.matrix); im.setColorAt(k, c.set([0x3f6b2a, 0x4d7a30, 0x355c28, 0x6b7a35][k % 4])); });
    im.receiveShadow = true; im.castShadow = false; im.frustumCulled = false; scene.add(im);
    const petal = new THREE.SphereGeometry(0.5, 8, 6).scale(0.42, 0.16, 1).translate(0, 0, 0.5), flower = mergeGeometries([[10, 0.35, 1], [8, 0.8, 0.85], [6, 1.15, 0.6]].flatMap(([n, up, s], j) => [...Array(n)].map((_, k) => petal.clone().rotateX(-up).scale(s, s, s).rotateY(k / n * TAU + j)))), pink = std(0xe9a3bd, 0.55), cream = std(0xf0eadb, 0.55), yolk = std(0xd9a21f, 0.7);
    spots.filter((_, k) => k % 6 === 0).forEach(([x, z], k) => { const s = span(0.9, 1.4), f = add(statics, flower, k % 2 ? pink : cream, x, 0.4, z); f.scale.setScalar(s); add(statics, new THREE.SphereGeometry(0.25, 8, 6), yolk, x, 0.65, z); });
  }

  // ---------- ducks: one enormous, the rest ordinary ----------
  const float = (x, z, size, turn, sink) => { const d = new THREE.Group(); d.userData.live = true; prop(d, 'duck', size); d.position.set(x, sink, z); d.rotation.y = turn; scene.add(d); world.bobbers.push({ obj: d, y: sink, ph: turn }); };
  float(-32, 22, 78, 2.2, -2.2);
  for (const [x, z, t] of [[-6, 18, 1], [2, 26, 2.2], [12, 16, 3.4], [30, 36, 5], [52, 18, 0.4], [60, 40, 2.8], [-58, 26, 4], [20, 80 - 36, 1.7]]) float(x, z, span(13, 19), t, -0.4);

  { // a rowing boat, tied up by the boathouse
    const b = new THREE.Group(), hull = new THREE.BufferGeometry(), pos = [], uv = [], idx = [], N = 16, M = 10;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { const t = i / N * 2 - 1, u = j / M * 2 - 1, w = 4.1 * (1 - Math.abs(t) ** 2.6 * (t > 0 ? 1 : 0.55)), y = 3.2 * Math.abs(u) ** 2.2 + 0.9 * t * t; pos.push(u * w, y, t * 10.5); uv.push(j / M * 4, i / N * 2); }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, c = a + M + 1; idx.push(a, a + 1, c, a + 1, c + 1, c); }
    hull.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hull.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); hull.setIndex(idx); hull.computeVertexNormals();
    b.userData.live = true; add(b, hull, tex(P.timber, { ...two, color: tint(0.75, 0.3, 0.22) }), 0, 0, 0);
    for (const z of [-5, 0.5, 5.5]) add(b, plankBox(z > 5 ? 6 : 7.4, 0.35, 1.7, rnd), newWood, 0, 2.3, z);
    for (const s of [1, -1]) { const o = add(b, new THREE.CylinderGeometry(0.16, 0.2, 13, 10), newWood, s * 2, 3, -0.5); o.rotation.set(1.5, 0, s * 0.16); add(b, new THREE.SphereGeometry(1, 14, 8).scale(0.6, 0.1, 1.5), newWood, s * 3, 3.2, -7.4); }
    b.position.set(58, -0.55, 4); b.rotation.y = 0.7; scene.add(b); world.bobbers.push({ obj: b, y: -0.55, ph: 2, still: true });
  }

  // ---------- by the broken jetty: planks in the water, and a sign ----------
  const gap = track.gaps[0];
  if (gap) {
    const mid = at((gap.a + gap.b) / 2, 0);
    for (let k = 0; k < 9; k++) { const b = add(statics, plankBox(span(5, 11), 0.35, 1.6, rnd), rail, mid.x + span(-11, 11), 0.2, mid.z + span(-9, 9)); b.rotation.set(span(-0.08, 0.08), rnd() * 6, span(-0.1, 0.1)); }
    for (const s of [-1, 1]) for (let k = 0; k < 2; k++) { const p = at(gap.a + (gap.b - gap.a) * (k ? 0.72 : 0.28), s * (wo - 0.6)), h = span(2.2, 5.2), b = add(statics, plankBox(0.9, h, 0.9, rnd), oldWood, p.x, h / 2 - 1, p.z); b.rotation.set(span(-0.16, 0.16), p.h, span(-0.16, 0.16)); }
  }
  const sign = (text, sub, color) => {
    const t = canvasTex(512, 320, (g, w, h) => {
      g.fillStyle = color; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff6dc'; g.lineWidth = 14; g.strokeRect(16, 16, w - 32, h - 32); g.fillStyle = '#fff6dc'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '900 128px "Trebuchet MS", "Segoe UI", Arial, sans-serif'; g.fillText(text, w / 2, 128, w - 80); g.font = '800 46px "Trebuchet MS", "Segoe UI", Arial, sans-serif'; g.fillText(sub, w / 2, 240, w - 80);
      for (let i = 0; i < 500; i++) { g.fillStyle = 'rgba(60,35,10,0.10)'; g.fillRect(rnd() * w, rnd() * h, 20 + rnd() * 120, 1); }
    }, { aniso: 8 });
    const g = new THREE.Group(); add(g, plankBox(9.4, 6, 0.4, rnd), newWood, 0, 7.6, 0); add(g, new THREE.PlaneGeometry(9, 5.6), tex({ map: t }, { roughness: 0.5 }), 0, 7.6, 0.22); for (const s of [-1, 1]) add(g, plankBox(0.7, 11, 0.7, rnd), oldWood, s * 3.6, 5, -0.4); return g;
  };
  for (const [m, side, text, sub, color] of [[1200, 1, 'JUMP!', 'go flat out', '#c2331f'], [1200, -1, 'JUMP!', 'go flat out', '#c2331f'], [1588, -1, 'DROP', 'road ends', '#1f6f9c'], [620, 1, 'BRIDGE', 'mind the ducks', '#2c6b3f']]) {
    const g = sign(text, sub, color), p = at(m, side * (wo + WT + 5.4)); g.position.set(p.x, 0, p.z); g.rotation.y = p.h + Math.PI + side * 0.25; statics.add(g); taken.push([p.x, p.z, 5]);
  }

  // ---------- boathouse on the near bank ----------
  {
    const g = new THREE.Group(), W = 46, D = 30, H = 18, R = 29, board = tex(P.timber, { color: tint(0.42, 0.56, 0.6) }), dark = std(0x14191a, 1), slate = tex(TX.roofTiles(), { color: tint(0.62, 0.68, 0.75) });
    for (let k = 0; k < 16; k++) { const x = -W / 2 + 1.45 + k * 2.88, cut = Math.abs(x) < 10; add(g, plankBox(2.8, cut ? H - 12 : H, 0.5, rnd), board, x, cut ? H - (H - 12) / 2 : H / 2, 0); add(g, plankBox(2.8, H, 0.5, rnd), board, x, H / 2, -D); }
    for (const s of [1, -1]) for (let k = 0; k < 10; k++) add(g, plankBox(0.5, H, 2.9, rnd), board, s * W / 2, H / 2, -1.5 - k * 3);
    for (const z of [0, -D + 0.4]) { const t = add(g, new THREE.ShapeGeometry(new THREE.Shape([[-W / 2, 0], [W / 2, 0], [0, R - H]].map(p => new THREE.Vector2(...p)))), board, 0, H, z + 0.1); t.material = board; if (z) t.rotation.y = Math.PI; }
    add(g, new THREE.BoxGeometry(W - 1, 0.4, D - 1), dark, 0, 0.1, -D / 2); add(g, new THREE.BoxGeometry(W - 1, H, 0.4), dark, 0, H / 2, -D + 1);
    const L = Math.hypot(W / 2 + 3, R - H + 1.4); for (const s of [1, -1]) { const r = add(g, scaleUv(new THREE.BoxGeometry(L, 0.6, D + 5), 1.4, 1), slate, s * (W / 4 + 0.7), (H + R) / 2 + 0.2, -D / 2); r.rotation.z = -s * Math.atan2(R - H, W / 2); }
    for (const s of [1, -1]) { const d = new THREE.Group(); for (let k = 0; k < 4; k++) add(d, plankBox(2.45, 11.6, 0.35, rnd), white, s * (1.3 + k * 2.5), 6, 0); for (const y of [2.5, 9.5]) add(d, plankBox(9.6, 0.9, 0.4, rnd), white, s * 5, y, 0.3); d.position.set(-s * 10, 0, 0.5); d.rotation.y = s * 2.2; g.add(d); }
    add(g, new THREE.TorusGeometry(2, 0.6, 12, 32), std(0xd8472c, 0.5), 0, 22, 0.6); for (let k = 0; k < 4; k++) { const t = add(g, new THREE.TorusGeometry(2, 0.64, 12, 8, 0.5), white, 0, 22, 0.6); t.rotation.z = k * Math.PI / 2; }
    g.position.set(122, 0, 42); g.rotation.y = -Math.PI / 2 - 0.15; statics.add(g); for (const [dx, dz] of [[6, -14], [6, 0], [6, 14], [24, -14], [24, 0], [24, 14]]) taken.push([122 + dx, 42 + dz, 12]);
  }

  // ---------- low white fence, hedges and trees ----------
  {
    const pickets = [], g1 = mergeGeometries([plain(new THREE.BoxGeometry(1.5, 8, 0.35).translate(0, 4.4, 0)), plain(new THREE.ConeGeometry(1.06, 1.2, 4).rotateY(Math.PI / 4).scale(1, 1, 0.24).translate(0, 9, 0))]);
    for (let x = -GX; x <= GX; x += 2.6) pickets.push([x, GZ0, 0], [x, GZ1, 0]); for (let z = GZ0; z <= GZ1; z += 2.6) pickets.push([-GX, z, Math.PI / 2], [GX, z, Math.PI / 2]);
    const im = new THREE.InstancedMesh(g1, std(0xe6e3da, 0.6), pickets.length); pickets.forEach(([x, z, r], k) => { dummy.position.set(x, span(-0.15, 0.1), z); dummy.rotation.set(0, r, span(-0.012, 0.012)); dummy.scale.setScalar(1); dummy.updateMatrix(); im.setMatrixAt(k, dummy.matrix); }); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; scene.add(im);
    for (const y of [2.6, 6.6]) { for (const z of [GZ0 - 0.5, GZ1 + 0.5]) add(statics, new THREE.BoxGeometry(GX * 2, 0.9, 0.5), white, 0, y, z, false); for (const x of [-GX - 0.5, GX + 0.5]) add(statics, new THREE.BoxGeometry(0.5, 0.9, GZ1 - GZ0), white, x, y, (GZ0 + GZ1) / 2, false); }
  }
  const nearTrees = clump(), farTrees = clump();
  for (let k = 0; k < 9; k++) for (const s of [-1, 1]) tree(nearTrees, s * (GX + 16 + rnd() * 30), GZ0 + 6 + (k + rnd() * 0.7) / 9 * (GZ1 - GZ0), 54 + rnd() * 36, 25 + rnd() * 10, 300, 14.5);
  for (let k = 0; k < 13; k++) { tree(nearTrees, -GX + 8 + (k + rnd() * 0.6) * 41, GZ1 + 18 + rnd() * 28, 52 + rnd() * 38, 25 + rnd() * 10, 300, 14.5); tree(nearTrees, -GX + 8 + (k + rnd() * 0.6) * 41, GZ0 - 22 - rnd() * 30, 50 + rnd() * 36, 25 + rnd() * 9, 300, 14.5); }
  for (let k = 0; k < 48; k++) { const a = k / 48 * TAU + rnd() * 0.1, r = 1 + rnd() * 0.5; tree(farTrees, Math.cos(a) * 400 * r, Math.sin(a) * 330 * r, 66 + rnd() * 50, 34 + rnd() * 16, 105, 26); }
  // a few willows and fruit trees inside the garden
  for (let k = 0; k < 7; k++) { const p = spot(7); if (!p) continue; holes.push([p.x, p.z, 1.6]); tree(nearTrees, p.x, p.z, 34 + rnd() * 14, 13 + rnd() * 4, 210, 9.5); }
  nearTrees.mesh(treeLeaf()); farTrees.mesh(treeLeaf(), false);
  hedge(-GX + 6, -90, -GX + 6, 60); hedge(60, GZ1 - 6, 190, GZ1 - 6); hedges.mesh(hedgeLeaf());
  for (let z = -90; z <= 60; z += 8) taken.push([-GX + 6, z, 5]); for (let x = 60; x <= 190; x += 8) taken.push([x, GZ1 - 6, 5]);

  // ---------- things lying about ----------
  for (let k = 0; k < 2; k++) { const g = new THREE.Group(); prop(g, 'table', 8.5); prop(g, 'tabletop', 8.5); place(g, 14.5); }
  { const g = new THREE.Group(); prop(g, 'can', 36, 0, 0, -2); place(g, 9, 3.4); }
  { const g = new THREE.Group(); [0xc23a2c, 0xe6e4dc, 0x22719c, 0xe6e4dc, 0xd9a21f, 0xe6e4dc].forEach((c, k) => add(g, new THREE.SphereGeometry(5.5, 12, 36, k * Math.PI / 3, Math.PI / 3).rotateZ(0.5), std(c, 0.3), 0, 5.4, 0)); place(g, 6.5); }
  for (const m of [40, 300, 470, 900, 1010, 1520, 1820, 2000]) { const g = new THREE.Group(); prop(g, 'gnome', 11); tryBeside(g, [m, m + 12, m + 24, m + 36], 3.6, 2, 1.3); }
  let rockN = 0;
  for (const m of [90, 200, 380, 560, 880, 980, 1080, 1470, 1560, 1760, 1880, 1980]) {
    const g = new THREE.Group(); for (const [x, z, s] of [[0, 0, 4.2], [4, 1.2, 2.6], [-3.4, 1.5, 2.2]]) { const o = prop(g, 'rock' + [0, 1, 2, 4][rockN++ % 4], s * span(0.85, 1.2), x, -0.15, z); o.rotation.y = rnd() * 6.28; }
    tryBeside(g, [m, m + 14, m + 28, m + 42], 6, 5, 2.2);
  }
  // pots of leafy plants
  const soilMat = tex(P.dirt, { color: 0x6a5a4c }), pots = clump(), bright = [[1.5, 0.55, 0.7], [1.5, 1.15, 0.4], [1.2, 0.8, 1.5], [1.5, 1.4, 1.3]];
  for (let k = 0; k < 12; k++) { const g = new THREE.Group(); prop(g, 'pot', 24, 0, 0, -0.24); add(g, new THREE.CircleGeometry(2.6, 24).rotateX(-Math.PI / 2), soilMat, 0, 4.55, 0); place(g, 4.2, 2.1); if (!g.parent) continue; const p = g.position; for (let i = 0; i < 46; i++) { const a = rnd() * TAU, r = span(0.3, 3), y = span(5, 9.5); pots.spray(p.x + Math.cos(a) * r, y, p.z + Math.sin(a) * r, span(1.8, 2.8), Math.cos(a), 0.8, Math.sin(a), 0.55 + (y - 5) * 0.1, y > 7.6 && i % 2 ? bright[k % 4] : [0.9, 1, 0.8], 0.7); } }
  pots.mesh(hedgeLeaf());
  K.buildCones();

  // ---------- small stuff ----------
  const daisy = (petals, heart) => mergeGeometries([paint(mergeGeometries([...Array(9)].map((_, k) => new THREE.PlaneGeometry(0.42, 1.2).rotateX(-1.4).translate(0, 0.05, 0.9).rotateY(k / 9 * 6.283))).scale(0.3, 0.3, 0.3).translate(0, 0.86, 0), petals), paint(new THREE.SphereGeometry(0.13, 10, 6).scale(1, 0.6, 1).translate(0, 0.9, 0), heart), paint(new THREE.CylinderGeometry(0.022, 0.03, 0.86, 5).translate(0, 0.43, 0), 0x5d7d34)]);
  world.scatterMeshes = [
    scatter(620, daisy(0xffffff, 0xc9971d), std(0xffffff, 0.7, { vertexColors: true, ...two }), wo + 2, 20, 0.8, 1.35, [0xe9e7e0, 0xe9e7e0, 0xdcd8cc], { tilt: 0.5 }),
    scatter(380, daisy(0xf2c53a, 0xb87f12), std(0xffffff, 0.7, { vertexColors: true, ...two }), wo + 2, 20, 0.8, 1.2, [0xffffff], { tilt: 0.5 }),
    scatter(1000, rock, std(0xffffff, 0.85), hw + kw - 0.2, 2.6, 0.18, 0.95, [0x8c877d, 0x6f6a61, 0xa39a8a, 0x7d7263], { tilt: 0.8, cast: true }),
    scatter(560, K.leafShape, std(0xffffff, 0.75, two), 4.6, 7, 0.6, 1.15, [0x8a5a24, 0x9c7a2c, 0x7d8236, 0x5f7a2c], { tilt: 0.5, y: 0.3, cast: true }),
  ];

  world.grass = createGrass({ track, rnd, area: { x0: -GX, x1: GX, z0: GZ0, z1: GZ1 }, holes, bare: (x, z) => beyond(x, z) < 1.4 });
  scene.add(world.grass.mesh);
  bakeStatic(statics);
}
