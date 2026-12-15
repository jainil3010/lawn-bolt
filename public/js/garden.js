// The garden: lawn, track surface, ramps, fence, house and the oversized things lying about.
// Called by world.js. 1 unit = about 10 cm, so a flower pot is as tall as a truck.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { THEME } from './theme.js';
import { trackPoint, isDirt } from './trackcore.js';
import { canvasTex, sweep, vnoise } from './worldutil.js';

export function buildGarden({ scene, track, world, envMap, rnd, maxAniso }) {
  const C = track.cfg;
  const dummy = new THREE.Object3D(), tmpC = new THREE.Color();
  const hw = C.halfWidth, kw = C.kerbWidth, wo = C.wallOffset;
  const WH = 1.15, WT = 0.8;                              // timber edging height and thickness
  const GX = 182, GZ0 = -118, GZ1 = 128;                  // fence line: x = +-GX, z from GZ0 (house) to GZ1
  const lam = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });
  const offs = k => ({ polygonOffset: true, polygonOffsetFactor: -k, polygonOffsetUnits: -k });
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

  // ---------- lawn ----------
  const lawnTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#d4d4d4'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 16000; i++) {
      const v = 165 + Math.floor(rnd() * 90), x = rnd() * w, y = rnd() * h;
      g.strokeStyle = `rgba(${v},${v},${v - 12},0.8)`; g.lineWidth = 1 + rnd();
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 7, y - 4 - rnd() * 9); g.stroke();
    }
  }, { repeat: true, aniso: maxAniso });
  lawnTex.repeat.set(100, 100);
  const lGeo = new THREE.PlaneGeometry(1400, 1400, 140, 140).rotateX(-Math.PI / 2);
  const lp = lGeo.attributes.position, lcol = new Float32Array(lp.count * 3);
  const cA = new THREE.Color(THEME.lawn[0]), cB = new THREE.Color(THEME.lawn[1]);
  for (let i = 0; i < lp.count; i++) {
    const x = lp.getX(i), z = lp.getZ(i);
    const mow = Math.floor((z + 1000) / 20) % 2 ? 0.62 : 0.25;            // mowing stripes
    tmpC.copy(cA).lerp(cB, mow + (vnoise(x * 0.04, z * 0.04) - 0.5) * 0.5);
    lcol[i * 3] = tmpC.r; lcol[i * 3 + 1] = tmpC.g; lcol[i * 3 + 2] = tmpC.b;
  }
  lGeo.setAttribute('color', new THREE.BufferAttribute(lcol, 3));
  const lawn = new THREE.Mesh(lGeo, new THREE.MeshLambertMaterial({ vertexColors: true, map: lawnTex }));
  lawn.position.y = -0.04; lawn.receiveShadow = true;
  scene.add(lawn);

  // ---------- track surface ----------
  const paveTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#7d7466'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 4; r++) for (let c = -1; c < 4; c++) {
      const W = w / 4, H = h / 4, x = c * W + (r % 2) * W / 2, y = r * H, v = Math.floor(rnd() * 26) - 13;
      g.fillStyle = `rgb(${179 + v},${169 + v},${152 + v})`; g.fillRect(x + 3, y + 3, W - 6, H - 6);
    }
    for (let i = 0; i < 9000; i++) { g.fillStyle = rnd() > 0.5 ? 'rgba(255,250,235,0.12)' : 'rgba(50,40,30,0.13)'; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3); }
    const grd = g.createLinearGradient(0, 0, w, 0);                          // worn-in tyre lines
    for (const [p, a] of [[0.2, 0], [0.36, 0.2], [0.5, 0.05], [0.64, 0.2], [0.8, 0]]) grd.addColorStop(p, `rgba(40,30,25,${a})`);
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  }, { repeat: true, aniso: maxAniso });
  const dirtTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = THEME.dirt; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 14000; i++) {
      const v = Math.floor(rnd() * 70) - 35;
      g.fillStyle = `rgba(${140 + v},${100 + v},${66 + v},0.5)`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 5, 1 + rnd() * 4);
    }
    for (const x of [0.3, 0.37, 0.6, 0.68]) { g.fillStyle = 'rgba(60,38,20,0.32)'; g.fillRect(x * w, 0, 16, h); }
  }, { repeat: true, aniso: maxAniso });
  const onDirt = i => isDirt(track, i);
  for (const [tex, keep] of [[paveTex, i => !onDirt(i)], [dirtTex, onDirt]]) {
    const m = new THREE.Mesh(sweep(track, [[[hw, 0.05, 0], [-hw, 0.05, 1]]], 13, keep), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, ...offs(2) }));
    m.receiveShadow = true; scene.add(m);
  }
  const brickTex = canvasTex(64, 256, (g, w, h) => {
    g.fillStyle = '#cbbfae'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 8; k++) { g.fillStyle = THEME.brick[k % 3]; g.fillRect(2, k * h / 8 + 2, w - 4, h / 8 - 4); }
  }, { repeat: true, aniso: maxAniso });
  const kerbs = new THREE.Mesh(
    sweep(track, [[[hw + kw, 0.11, 0], [hw, 0.055, 1]], [[-hw, 0.055, 0], [-hw - kw, 0.11, 1]]], 8),
    new THREE.MeshLambertMaterial({ map: brickTex, ...offs(3) }));
  kerbs.receiveShadow = true; scene.add(kerbs);

  const timberTex = canvasTex(64, 512, (g, w, h) => {
    g.fillStyle = '#9d7850'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { g.fillStyle = rnd() > 0.5 ? 'rgba(60,35,15,0.14)' : 'rgba(255,225,180,0.12)'; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 30 + rnd() * 120); }
    g.fillStyle = 'rgba(35,20,10,0.75)'; g.fillRect(0, 0, w, 6); g.fillRect(0, h / 2, w, 6);
  }, { repeat: true, aniso: maxAniso });
  const walls = new THREE.Mesh(
    sweep(track, [
      [[wo, WH, 1], [wo, 0, 0]], [[wo + WT, WH, 1], [wo, WH, 0]], [[wo + WT, 0, 0], [wo + WT, WH, 1]],
      [[-wo, 0, 0], [-wo, WH, 1]], [[-wo, WH, 0], [-wo - WT, WH, 1]], [[-wo - WT, WH, 1], [-wo - WT, 0, 0]],
    ], 28), new THREE.MeshLambertMaterial({ map: timberTex }));
  walls.castShadow = true; walls.receiveShadow = true; scene.add(walls);

  // ---------- plank ramps (same shape as groundAt in trackcore.js) ----------
  const plankTex = canvasTex(256, 256, (g, w, h) => {
    for (let k = 0; k < 6; k++) { const v = Math.floor(rnd() * 24); g.fillStyle = '#5d3f1e'; g.fillRect(0, k * h / 6, w, h / 6); g.fillStyle = `rgb(${196 + v},${150 + v},${92 + v})`; g.fillRect(0, k * h / 6, w, h / 6 - 3); }
    g.fillStyle = 'rgba(70,40,15,0.12)';
    for (let i = 0; i < 160; i++) g.fillRect(rnd() * w, rnd() * h, 20 + rnd() * 80, 1);
    g.fillStyle = '#f7c531';                                                  // painted arrows
    for (const y0 of [h * 0.7, h * 0.3]) {
      g.beginPath();
      for (const [x, y] of [[0.3, 34], [0.5, -18], [0.7, 34], [0.7, 58], [0.5, 8], [0.3, 58]]) g.lineTo(w * x, y0 + y);
      g.fill();
    }
  }, { aniso: maxAniso });
  const plankMat = new THREE.MeshLambertMaterial({ map: plankTex, side: THREE.DoubleSide });
  const sideMat = lam(0x8f6336, { side: THREE.DoubleSide });
  for (const r of C.ramps) {
    const top = [], uv = [], idx = [], edge = [], sv = [], N = 8;
    for (let k = 0; k <= N; k++) {
      const t = k / N, y = 0.06 + r.h * t;
      const L = at(r.m + r.len * t, r.lat + r.hw), Q = at(r.m + r.len * t, r.lat - r.hw);
      top.push(L.x, y, L.z, Q.x, y, Q.z); uv.push(0, t, 1, t); edge.push([L, Q, y]);
      if (k < N) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(top, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const deck = new THREE.Mesh(g, plankMat); deck.receiveShadow = true; deck.castShadow = true; scene.add(deck);
    const quad = (a, ya, b, yb) => sv.push(a.x, 0, a.z, b.x, 0, b.z, b.x, yb, b.z, a.x, 0, a.z, b.x, yb, b.z, a.x, ya, a.z);
    for (let k = 0; k < N; k++) for (const e of [0, 1]) quad(edge[k][e], edge[k][2], edge[k + 1][e], edge[k + 1][2]);
    quad(edge[N][0], edge[N][2], edge[N][1], edge[N][2]);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sv, 3)); sg.computeVertexNormals();
    scene.add(new THREE.Mesh(sg, sideMat));
  }

  // ---------- start line, grid and gantry ----------
  const cheq = canvasTex(256, 64, (g, w, h) => {
    const s = 16;
    for (let y = 0; y < h / s; y++) for (let x = 0; x < w / s; x++) { g.fillStyle = (x + y) % 2 ? '#1a1a1a' : '#f7f4ea'; g.fillRect(x * s, y * s, s, s); }
  });
  const flat = (geo, mat, p, y) => {
    const m = new THREE.Mesh(geo, mat);
    m.rotation.order = 'YXZ'; m.rotation.set(-Math.PI / 2, p.h, 0); m.position.set(p.x, y, p.z); m.receiveShadow = true; scene.add(m);
  };
  flat(new THREE.PlaneGeometry(hw * 2, 3), new THREE.MeshLambertMaterial({ map: cheq, ...offs(4) }), at(0, 0), 0.06);
  const chalk = new THREE.MeshBasicMaterial({ color: 0xf7f4ea, transparent: true, opacity: 0.85, ...offs(4) });
  for (let s = 0; s < 8; s++) flat(new THREE.PlaneGeometry(2.8, 0.25), chalk, at(-(9 + Math.floor(s / 2) * 9 + (s % 2) * 4.5 - 2.7), s % 2 === 0 ? 3.2 : -3.2), 0.062);

  // two giant pencils holding up a wooden ruler
  const gantry = new THREE.Group(), span = wo * 2 + 3.4;
  for (const sgn of [-1, 1]) {
    const x = sgn * span / 2;
    add(gantry, new THREE.CylinderGeometry(0.75, 0.75, 9.5, 6), lam(sgn < 0 ? 0xf2b632 : 0x2d9bd0, { flatShading: true }), x, 4.75, 0);
    add(gantry, new THREE.ConeGeometry(0.75, 1.9, 6), lam(0xe9c796, { flatShading: true }), x, 10.45, 0);
    add(gantry, new THREE.ConeGeometry(0.27, 0.68, 6), lam(0x2b2b2e), x, 11.1, 0);
  }
  const rulerTex = canvasTex(1024, 128, (g, w, h) => {
    g.fillStyle = '#f0cf86'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#4a3218';
    for (let k = 0; k <= 60; k++) g.fillRect(8 + k * (w - 18) / 60, 0, 3, k % 5 ? 14 : 26);
    g.font = '900 74px "Trebuchet MS", "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#2e7d32'; g.fillText('LAWN BOLT', w / 2, h / 2 + 16);
  }, { aniso: maxAniso });
  const rs = lam(0xd9b46a), rf = new THREE.MeshLambertMaterial({ map: rulerTex });
  add(gantry, new THREE.BoxGeometry(span + 3, 2.5, 0.35), [rs, rs, rs, rs, rf, rf], 0, 8.2, 0);
  for (let i = 0; i < 5; i++) {
    const m = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
    add(gantry, new THREE.SphereGeometry(0.42, 14, 10), m, (i - 2) * 1.5, 6.5, -0.2, false);
    world.startLights.push(m);
  }
  const pg = at(7, 0);
  gantry.position.set(pg.x, 0, pg.z); gantry.rotation.y = pg.h; scene.add(gantry);

  // ---------- fence ----------
  const fenceTex = canvasTex(64, 512, (g, w, h) => {
    g.fillStyle = '#e9d9c0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 140; i++) { g.fillStyle = rnd() > 0.5 ? 'rgba(80,50,20,0.16)' : 'rgba(255,255,255,0.18)'; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 60 + rnd() * 200); }
  });
  const posts = [];
  for (let z = GZ0; z <= GZ1; z += 3.15) posts.push([-GX, z, Math.PI / 2], [GX, z, Math.PI / 2]);
  for (let x = -GX; x <= GX; x += 3.15) posts.push([x, GZ1, 0]);
  const boards = new THREE.InstancedMesh(new THREE.BoxGeometry(3, 19, 0.4), new THREE.MeshLambertMaterial({ map: fenceTex }), posts.length);
  posts.forEach(([x, z, ry], k) => {
    dummy.position.set(x, 9.2 + rnd() * 0.5, z); dummy.rotation.set(0, ry, (rnd() - 0.5) * 0.012); dummy.scale.setScalar(1); dummy.updateMatrix();
    boards.setMatrixAt(k, dummy.matrix);
    boards.setColorAt(k, tmpC.set(THEME.fence).offsetHSL((rnd() - 0.5) * 0.015, 0, (rnd() - 0.5) * 0.08));
  });
  boards.receiveShadow = true; boards.castShadow = true; boards.frustumCulled = false; scene.add(boards);
  const railMat = lam(0x9c7446);
  for (const y of [4.5, 14.5]) {
    for (const s of [-1, 1]) add(scene, new THREE.BoxGeometry(0.5, 1, GZ1 - GZ0), railMat, s * (GX - 0.5), y, (GZ0 + GZ1) / 2, false);
    add(scene, new THREE.BoxGeometry(GX * 2, 1, 0.5), railMat, 0, y, GZ1 - 0.5, false);
  }

  // ---------- the house ----------
  const sidingTex = canvasTex(64, 256, (g, w, h) => {
    g.fillStyle = '#f3ead8'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 8; k++) { g.fillStyle = 'rgba(90,75,50,0.30)'; g.fillRect(0, k * 32, w, 3); g.fillStyle = 'rgba(90,75,50,0.07)'; g.fillRect(0, k * 32 + 3, w, 9); }
  }, { repeat: true, aniso: maxAniso });
  sidingTex.repeat.set(30, 2);
  const house = new THREE.Group(), trim = lam(0xffffff);
  add(house, new THREE.BoxGeometry(366, 62, 60), new THREE.MeshLambertMaterial({ map: sidingTex }), 0, 33, -40);
  add(house, new THREE.BoxGeometry(368, 3, 62), lam(0x9a8f80), 0, 1.4, -40);
  const roofShape = new THREE.Shape([new THREE.Vector2(-40, 0), new THREE.Vector2(40, 0), new THREE.Vector2(0, 34)]);
  const roof = add(house, new THREE.ExtrudeGeometry(roofShape, { depth: 384, bevelEnabled: false }), lam(0x9c4a38), -192, 63, -40);
  roof.rotation.y = Math.PI / 2;
  const glass = new THREE.MeshStandardMaterial({ color: 0x6d92a6, roughness: 0.08, metalness: 0.6, envMap });
  for (const [x, y, w, h] of [[-135, 33, 26, 24], [-90, 33, 30, 24], [95, 33, 30, 24], [140, 33, 26, 24], [-10, 25, 46, 42]]) {
    add(house, new THREE.BoxGeometry(w + 3, h + 3, 1.2), trim, x, y, -9.7);
    add(house, new THREE.BoxGeometry(w, h, 1.4), glass, x, y, -9.5, false);
    add(house, new THREE.BoxGeometry(0.9, h, 1.7), trim, x, y, -9.4, false);
  }
  add(house, new THREE.BoxGeometry(19, 43, 1.6), trim, 45, 23, -9.8);
  add(house, new THREE.BoxGeometry(16, 41, 2), lam(0x3f7f8c), 45, 22, -9.5);
  add(house, new THREE.SphereGeometry(0.9, 12, 8), lam(0xe0b84a), 51, 22, -8);
  add(house, new THREE.BoxGeometry(95, 2.2, 13), lam(0xa8794a), 15, 1.1, -4);
  house.position.z = GZ0 - 2; scene.add(house);

  // ---------- things lying about ----------
  const taken = [];
  const spot = r => {
    for (let k = 0; k < 600; k++) {
      const x = (rnd() * 2 - 1) * GX, z = GZ0 + rnd() * (GZ1 - GZ0);
      if (trackDist(x, z) < wo + WT + r || Math.abs(x) > GX - r || z < GZ0 + 12 + r || z > GZ1 - r) continue;
      if (taken.some(o => Math.hypot(o[0] - x, o[1] - z) < o[2] + r)) continue;
      taken.push([x, z, r]); return { x, z };
    }
    return null;
  };
  const place = (g, r) => { const p = spot(r); if (!p) return; g.position.set(p.x, 0, p.z); g.rotation.y = rnd() * 6.28; scene.add(g); };

  // rubber ducks: in the pool, and watching from the timber edging
  const duck = [
    [mergeGeometries([new THREE.SphereGeometry(1, 14, 10).scale(1, 0.75, 1.25).translate(0, 0.65, 0), new THREE.SphereGeometry(0.62, 12, 10).translate(0, 1.65, 0.65), new THREE.ConeGeometry(0.42, 0.9, 8).rotateX(-1.1).translate(0, 1.05, -1.3)]), lam(0xffd02e)],
    [new THREE.SphereGeometry(0.3, 8, 6).scale(1.1, 0.42, 1.2).translate(0, 1.55, 1.3), lam(0xff8a1f)],
    [mergeGeometries([0.32, -0.32].map(x => new THREE.SphereGeometry(0.1, 6, 5).translate(x, 1.85, 1.12))), lam(0x1b1b1f)],
  ];

  { // paddling pool (the biggest thing, so it gets first pick of the space)
    const g = new THREE.Group();
    [0x39a9e0, 0xffffff, 0xff6f91].forEach((c, k) => { add(g, new THREE.TorusGeometry(12, 1.15, 10, 44), lam(c), 0, 1.1 + k * 1.7, 0).rotation.x = Math.PI / 2; });
    add(g, new THREE.CircleGeometry(12, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5fc6e8, roughness: 0.06, metalness: 0.25, envMap }), 0, 3.4, 0, false);
    for (const [x, z, r] of [[-4, 2, 1], [3, -5, 3], [5, 4, 5]]) {
      const d = new THREE.Group();
      for (const [geo, mat] of duck) add(d, geo, mat, 0, 0, 0);
      d.scale.setScalar(1.5); d.position.set(x, 3.1, z); d.rotation.y = r; g.add(d);
      world.bobbers.push({ obj: d, y: 3.1, ph: r });
    }
    place(g, 14.5);
  }
  { // garden bench
    const g = new THREE.Group(), m = lam(0xa8733f);
    for (let k = 0; k < 4; k++) add(g, new THREE.BoxGeometry(26, 0.8, 2), m, 0, 9, -3.6 + k * 2.4);
    for (let k = 0; k < 3; k++) add(g, new THREE.BoxGeometry(26, 2, 0.8), m, 0, 12 + k * 2.8, -5.2);
    for (const x of [-11.5, 11.5]) { add(g, new THREE.BoxGeometry(1.4, 9, 1.4), m, x, 4.5, 3.4); add(g, new THREE.BoxGeometry(1.4, 19, 1.4), m, x, 9.5, -5.2); }
    place(g, 13);
  }
  { // watering can
    const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x4aa38a, roughness: 0.4, metalness: 0.35, envMap });
    add(g, new THREE.CylinderGeometry(3.2, 3.6, 6.5, 20), m, 0, 3.25, 0);
    add(g, new THREE.CylinderGeometry(0.5, 0.9, 8.5, 12), m, 5.4, 5, 0).rotation.z = -0.85;
    add(g, new THREE.CylinderGeometry(1.5, 0.6, 1.3, 14), m, 8.8, 7.9, 0).rotation.z = -0.85;
    add(g, new THREE.TorusGeometry(2.8, 0.4, 8, 20, Math.PI), m, -2.6, 4.6, 0).rotation.z = Math.PI / 2;
    place(g, 9.5);
  }
  { // beach ball
    const g = new THREE.Group();
    [0xff5a4a, 0xffffff, 0x2d9bd0, 0xffffff, 0xf7c531, 0xffffff].forEach((c, k) => add(g, new THREE.SphereGeometry(5.5, 6, 18, k * Math.PI / 3, Math.PI / 3), lam(c), 0, 5.5, 0));
    place(g, 6.5);
  }
  { // coiled hose
    const g = new THREE.Group(), m = lam(0x2f9e57);
    for (let k = 0; k < 4; k++) add(g, new THREE.TorusGeometry(5 - k * 0.35, 0.5, 8, 36), m, 0, 0.5 + k * 0.85, 0).rotation.x = Math.PI / 2;
    place(g, 6.5);
  }
  { // bucket and spade
    const g = new THREE.Group(), sh = new THREE.Group(), blue = lam(0x2d9bd0);
    add(g, new THREE.CylinderGeometry(2.9, 2.1, 5, 20, 1, true), lam(0xff5a4a, { side: THREE.DoubleSide }), 0, 2.5, 0);
    add(g, new THREE.CylinderGeometry(2.7, 2.7, 0.3, 20), lam(0xe8cf95), 0, 4.3, 0);
    add(sh, new THREE.CylinderGeometry(0.3, 0.3, 6, 8), blue, 0, 3, 0); add(sh, new THREE.BoxGeometry(2.2, 3, 0.3), blue, 0, -0.6, 0);
    sh.position.set(5, 1.4, 0); sh.rotation.z = 0.25; g.add(sh);
    place(g, 6);
  }
  // terracotta pots of flowers
  const potGeo = new THREE.LatheGeometry([[0, 0], [2.1, 0], [2.9, 4.2], [3.3, 4.2], [3.3, 5.2], [2.8, 5.2], [2.7, 4.6], [0, 4.6]].map(p => new THREE.Vector2(...p)), 20);
  const potMat = lam(THEME.terracotta, { side: THREE.DoubleSide }), soil = lam(0x4a3322), stem = lam(0x4c8a35), yolk = lam(0xf2b632);
  const petalMats = [0xff5f8a, 0xffc23a, 0xffffff, 0xb06bff, 0xff7a3c].map(c => lam(c));
  const bloom = mergeGeometries([0, 1, 2, 3, 4, 5].map(k => { const a = k / 6 * 6.283; return new THREE.SphereGeometry(0.55, 8, 6).scale(1, 0.3, 0.62).rotateY(-a).translate(Math.cos(a) * 0.75, 0, Math.sin(a) * 0.75); }));
  for (let k = 0; k < 10; k++) {
    const g = new THREE.Group();
    add(g, potGeo, potMat, 0, 0, 0); add(g, new THREE.CylinderGeometry(2.7, 2.7, 0.2, 18), soil, 0, 4.6, 0, false);
    for (let f = 0; f < 5; f++) {
      const x = Math.cos(f * 1.26) * 1.5, z = Math.sin(f * 1.26) * 1.5, h = 2.5 + rnd() * 3;
      add(g, new THREE.CylinderGeometry(0.1, 0.14, h, 5), stem, x, 4.6 + h / 2, z, false);
      const head = new THREE.Group(); head.position.set(x, 4.6 + h, z); head.rotation.set(0.5 + rnd() * 0.5, rnd() * 6.28, 0); g.add(head);
      add(head, bloom, petalMats[k % 5], 0, 0, 0); add(head, new THREE.SphereGeometry(0.46, 10, 8), yolk, 0, 0.12, 0, false);
    }
    place(g, 4.2);
  }
  // toadstools
  const capMat = lam(0xd9432f), stalk = lam(0xf4ead6);
  for (let k = 0; k < 6; k++) {
    const g = new THREE.Group();
    for (let j = 0; j < 3; j++) {
      const s = 0.7 + rnd() * 0.9, x = (rnd() - 0.5) * 4, z = (rnd() - 0.5) * 4;
      add(g, new THREE.CylinderGeometry(0.4 * s, 0.6 * s, 2 * s, 10), stalk, x, s, z);
      add(g, new THREE.SphereGeometry(1.5 * s, 16, 8, 0, 6.3, 0, 1.6), capMat, x, 1.9 * s, z);
      for (let d = 0; d < 5; d++) add(g, new THREE.SphereGeometry(0.24 * s, 6, 5), trim, x + Math.cos(d * 1.26) * 0.95 * s, 3.04 * s, z + Math.sin(d * 1.26) * 0.95 * s, false);
    }
    place(g, 3.5);
  }

  // ducks on the edging near the start and by the big jump
  const duckSpots = [];
  for (let m = -46; m < 70; m += 4.6) if (rnd() < 0.8) duckSpots.push([m, -1]);
  for (let m = 690; m < 770; m += 5) if (rnd() < 0.75) duckSpots.push([m, 1]);
  duck.forEach(([geo, mat], gi) => {
    const im = new THREE.InstancedMesh(geo, mat, duckSpots.length);
    duckSpots.forEach(([m, side], k) => {
      const p = at(m, side * (wo + WT / 2 + 0.2));
      dummy.position.set(p.x, WH - 0.1, p.z); dummy.rotation.set(0, faceTrack(p, side) + Math.sin(k * 5) * 0.4, 0); dummy.scale.setScalar(0.85); dummy.updateMatrix();
      im.setMatrixAt(k, dummy.matrix);
    });
    im.castShadow = gi === 0; im.frustumCulled = false; scene.add(im);
  });

  // cones on the outside of the tight corners
  const coneSpots = []; let lastCone = -100;
  for (let i = 0; i < track.n; i++) if (Math.abs(track.curv[i]) > 1 / 34 && (i - lastCone) * track.spacing > 4.5) { lastCone = i; coneSpots.push([i, track.curv[i] > 0 ? -1 : 1]); }
  for (const [geo, col] of [
    [new THREE.ConeGeometry(0.62, 2.1, 14).translate(0, 1.15, 0), 0xff6a1f],
    [new THREE.CylinderGeometry(0.33, 0.47, 0.45, 14).translate(0, 1.2, 0), 0xffffff],
    [new THREE.BoxGeometry(1.5, 0.15, 1.5).translate(0, 0.08, 0), 0xff6a1f]]) {
    const im = new THREE.InstancedMesh(geo, lam(col), coneSpots.length);
    coneSpots.forEach(([i, side], k) => {
      const p = trackPoint(track, i, side * (wo + WT / 2));
      dummy.position.set(p.x, WH, p.z); dummy.rotation.set(0, p.h, 0); dummy.scale.setScalar(0.95); dummy.updateMatrix();
      im.setMatrixAt(k, dummy.matrix);
    });
    im.castShadow = true; im.frustumCulled = false; scene.add(im);
  }

  // ---------- grass tufts, daisies and pebbles ----------
  const tv = [];
  for (let k = 0; k < 7; k++) {
    const a = k * 0.9, lean = 0.25 + (k % 3) * 0.2, ca = Math.cos(a), sa = Math.sin(a), ox = Math.cos(a * 2) * 0.3, oz = Math.sin(a * 2) * 0.3;
    for (const [x, y, z] of [[-0.11, 0, 0], [0.11, 0, 0], [lean, 1 + (k % 4) * 0.22, lean * 0.6]]) tv.push(x * ca - z * sa + ox, y, x * sa + z * ca + oz);
  }
  const tuftGeo = new THREE.BufferGeometry();
  tuftGeo.setAttribute('position', new THREE.Float32BufferAttribute(tv, 3));
  tuftGeo.setAttribute('normal', new THREE.Float32BufferAttribute(tv.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  function scatter(count, geo, mat, minD, spread, sMin, sMax, palette) {
    const im = new THREE.InstancedMesh(geo, mat, count);
    for (let k = 0; k < count; k++) {
      let x = 0, z = 0;
      for (let t = 0; t < 30; t++) {
        if (rnd() < 0.6) { const p = trackPoint(track, rnd() * track.n, (rnd() < 0.5 ? -1 : 1) * (minD + rnd() * spread)); x = p.x; z = p.z; }
        else { x = (rnd() * 2 - 1) * (GX - 2); z = GZ0 + 14 + rnd() * (GZ1 - GZ0 - 16); }
        const d = trackDist(x, z);
        if (d > minD - 0.2 && !(d > wo - 0.5 && d < wo + WT + 0.6) && Math.abs(x) < GX - 1 && z < GZ1 - 1) break;
      }
      const s = sMin + rnd() * (sMax - sMin);
      dummy.position.set(x, 0, z); dummy.rotation.set(0, rnd() * 6.28, 0); dummy.scale.set(s, s * (0.8 + rnd() * 0.5), s); dummy.updateMatrix();
      im.setMatrixAt(k, dummy.matrix);
      im.setColorAt(k, tmpC.set(palette[Math.floor(rnd() * palette.length)]).offsetHSL(0, 0, (rnd() - 0.5) * 0.06));
    }
    im.userData.full = count; im.receiveShadow = true; im.frustumCulled = false; scene.add(im);
    return im;
  }
  const edge = hw + kw;
  world.scatterMeshes = [
    scatter(9000, tuftGeo, lam(0xffffff, { side: THREE.DoubleSide }), edge + 0.5, 2.4, 0.7, 1.5, THEME.blade),
    scatter(420, new THREE.SphereGeometry(0.36, 8, 4).scale(1, 0.35, 1).translate(0, 1.15, 0), lam(0xffffff), wo + 2, 16, 0.7, 1.2, [0xffffff, 0xffffff, 0xffe27a, 0xffb3cf]),
    scatter(260, new THREE.DodecahedronGeometry(0.42, 0).scale(1.3, 0.7, 1), lam(0xffffff, { flatShading: true }), edge + 0.3, 2.4, 0.5, 1.6, [0xa8a39a, 0x8f8a80, 0xc4bcae]),
  ];

  // ---------- trees over the fence, clouds ----------
  const blobs = [], trunkMat = lam(THEME.trunk);
  for (let k = 0; k < 24; k++) {
    const a = k / 23, side = k % 3;
    const x = side === 0 ? -GX - 30 - rnd() * 50 : side === 1 ? GX + 30 + rnd() * 50 : (a * 2 - 1) * 210;
    const z = side === 2 ? GZ1 + 28 + rnd() * 50 : GZ0 + a * (GZ1 - GZ0);
    const h = 34 + rnd() * 26;
    add(scene, new THREE.CylinderGeometry(2, 3.2, h, 8), trunkMat, x, h / 2, z, false);
    for (let b = 0; b < 6; b++) blobs.push([x + (rnd() - 0.5) * 26, h + (rnd() - 0.3) * 18, z + (rnd() - 0.5) * 26, 10 + rnd() * 9]);
  }
  const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), lam(0xffffff, { flatShading: true }), blobs.length);
  blobs.forEach(([x, y, z, s], k) => {
    dummy.position.set(x, y, z); dummy.rotation.set(rnd() * 3, rnd() * 3, 0); dummy.scale.set(s, s * 0.82, s); dummy.updateMatrix();
    crowns.setMatrixAt(k, dummy.matrix); crowns.setColorAt(k, tmpC.set(THEME.leaf[k % 3]).offsetHSL(0, 0, (rnd() - 0.5) * 0.06));
  });
  crowns.frustumCulled = false; scene.add(crowns);
  const clouds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: THEME.cloud, fog: false }), 70);
  for (let c = 0, ci = 0; c < 14; c++) {
    const a = rnd() * 6.283, r = 900 + rnd() * 900, y = 330 + rnd() * 330, s = 45 + rnd() * 60;
    for (let b = 0; b < 5; b++) {
      dummy.position.set(Math.cos(a) * r + (rnd() - 0.5) * s * 2.8, y + (rnd() - 0.5) * s * 0.3, Math.sin(a) * r + (rnd() - 0.5) * s * 2.8);
      dummy.rotation.set(0, rnd() * 6, 0); dummy.scale.set(s * (0.7 + rnd() * 0.7), s * (0.26 + rnd() * 0.16), s * (0.7 + rnd() * 0.7)); dummy.updateMatrix();
      clouds.setMatrixAt(ci++, dummy.matrix);
    }
  }
  clouds.frustumCulled = false; scene.add(clouds);
}
