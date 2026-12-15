// Everything the maps share: the track itself (surface, edging, barriers, ramps, start line), and
// helpers for placing scenery round it. garden.js, vegpatch.js and workshop.js use this.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { trackPoint, isDirt, roadY } from './trackcore.js';
import { canvasTex, sweep, vnoise, plain, scaleUv, plankBox, softLeaf } from './worldutil.js';
import * as TX from './textures.js';
import { lawnTone } from './grass.js';

// scene: the group this map is built in. area: the edges of the place, { GX, GZ0, GZ1 }.
// avoid(x, z, r): true where nothing may stand (a pond, for instance).
export function makeKit({ scene, track, world, rnd, assets, area, avoid = () => false }) {
  const { GX, GZ0, GZ1 } = area;
  const C = track.cfg;
  const dummy = new THREE.Object3D(), tmpC = new THREE.Color();
  const hw = C.halfWidth, kw = C.kerbWidth, wo = C.wallOffset;
  const WH = 1.15, WT = 0.8;                              // timber edging height and thickness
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
  const P = assets.surfaces, tint = (r, g, b) => new THREE.Color(r, g, b);
  const oldWood = tex(P.timber, { color: tint(0.85, 0.83, 0.8) }), fenceWood = tex(P.timber, { color: tint(0.78, 0.6, 0.45) }), newWood = tex(P.timber, { color: tint(1.5, 1.2, 0.85) });
  // a photo-scanned object, or nothing if it could not be loaded
  const looks = {}, prop = (parent, name, size, x = 0, y = 0, z = 0) => {
    const s = assets.shapes[name]; if (!s) return new THREE.Object3D();
    looks[s.look] ||= new THREE.MeshStandardMaterial({ ...assets.looks[s.look], roughness: 1, metalness: s.look === 'rocks' ? 0 : 1, side: s.look === 'pot' || s.look === 'can' ? THREE.DoubleSide : THREE.FrontSide });
    const m = add(parent, s.geo, looks[s.look], x, y, z); m.scale.setScalar(size); return m;
  };
  const leafMat = k => softLeaf(new THREE.MeshLambertMaterial({ map: TX.leafSpray(k), alphaTest: 0.36, side: THREE.DoubleSide, vertexColors: true }));
  let _tree, _hedge; const treeLeaf = () => (_tree ||= leafMat(0)), hedgeLeaf = () => (_hedge ||= leafMat(1));      // made when first needed
  const white = std(0xe9e6de, 0.55), black = std(0x1a1a1c, 0.6);

  const layLawn = (color = tint(0.86, 0.86, 0.86)) => {
  const lGeo = new THREE.PlaneGeometry(1400, 1400, 280, 280).rotateX(-Math.PI / 2);
  const lp = lGeo.attributes.position, lcol = new Float32Array(lp.count * 3);
  for (let i = 0; i < lp.count; i++) {
    const t = lawnTone(lp.getX(i), lp.getZ(i)), v = 0.72 + t * 0.42;
    lcol[i * 3] = v * (0.92 + t * 0.16); lcol[i * 3 + 1] = v; lcol[i * 3 + 2] = v * 0.94;
  }
  lGeo.setAttribute('color', new THREE.BufferAttribute(lcol, 3));
  const lawn = new THREE.Mesh(scaleUv(lGeo, 76, 76), tex(P.lawn, { vertexColors: true, color, envMapIntensity: 0.8 }));
  lawn.position.y = -0.04; lawn.receiveShadow = true; scene.add(lawn);
  };

  // the same material, set up for lying on the ground with soft patches painted into it
  const surface = (mat, lift) => { const m = mat.clone(); m.vertexColors = true; if (lift) Object.assign(m, offs(lift)); return m; };
  // ---------- the track ----------
  // look: materials { road, loose, kerb, wall, peg, deck, side, runoff }, soil (dirty edges on grass), tile sizes, arrow colour
  const buildTrackParts = look => {
  const onDirt = i => isDirt(track, i), kind = i => track.kind[i % track.n];
  const strips = []; for (let k = 0; k < 6; k++) strips.push([[hw - k * hw / 3, 0.05, k / 6], [hw - (k + 1) * hw / 3, 0.05, (k + 1) / 6]]);
  const shade = (g, amt) => {                             // large soft patches, so the pattern never looks copied
    const p = g.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), v = 1 + (vnoise(x * 0.06, z * 0.06) - 0.5) * amt + (vnoise(x * 0.25 + 5, z * 0.25) - 0.5) * amt * 0.7; c[i * 3] = v; c[i * 3 + 1] = v * 0.995; c[i * 3 + 2] = v * 0.98; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
  };
  for (const [mat, keep] of [[look.road, i => !kind(i) && !onDirt(i)], [look.loose, i => !kind(i) && onDirt(i)]]) {
    const m = new THREE.Mesh(shade(sweep(track, strips, 13, keep), look.patchy ?? 0.42), surface(mat, 2)); m.receiveShadow = true; scene.add(m);
  }
  const wide = [0, 1, 2, 3, 4, 5].map(k => [[wo + 0.15 - k * (wo + 0.15) / 3, 0.05, k / 6], [wo + 0.15 - (k + 1) * (wo + 0.15) / 3, 0.05, (k + 1) / 6]]);
  if (track.kind.includes(2)) { const m = new THREE.Mesh(shade(sweep(track, wide.map(s => s.map(([a, y, u]) => [a, y, u * 1.7])), 13, i => kind(i) === 2), look.patchy ?? 0.42), surface(look.loose, 2)); m.receiveShadow = true; scene.add(m); }
  const raised = track.kind.includes(1);
  if (raised) {                                           // plank decks on trestles
    const turn = g => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i) * 1.25); return g; };      // planks lie across the road
    const onDeck = i => kind(i) === 1, deck = new THREE.Mesh(shade(turn(sweep(track, wide, 18, onDeck)), 0.3), surface(look.deck, 2)); deck.receiveShadow = deck.castShadow = true; scene.add(deck);
    const under = new THREE.Mesh(turn(sweep(track, [[[-wo - WT, -1.3, 0], [wo + WT, -1.3, 1.2]]], 18, onDeck)), look.side); under.receiveShadow = true; scene.add(under);
    const post = (p, w, y0, y1) => { const b = add(statics, plankBox(w, y1 - y0, w, rnd), look.peg, p.x, (y0 + y1) / 2, p.z); b.rotation.y = p.h; };
    const across = (m, y, w, h, d, mat = look.peg) => { const p = at(m, 0), b = add(statics, plankBox(w, h, d, rnd), mat, p.x, y, p.z); b.rotation.y = p.h; return b; };
    for (let m = 0; m < track.length; m += 9.6) {
      const i = Math.round(m / track.spacing) % track.n, y = track.y[i]; if (!onDeck(i) || y < 1.2 || track.open[i] || track.open[(i + 1) % track.n]) continue;
      for (const s of [-1, 1]) post(at(m, s * (wo - 0.6)), 0.9, -2, y - 1.2);
      across(m, y - 1.7, wo * 2 + 1, 0.9, 0.7);
      if (y > 3) { const L = Math.hypot(wo * 2 - 2, y - 2.4), a = Math.atan2(y - 2.4, wo * 2 - 2); for (const s of [-1, 1]) { const b = across(m, y / 2 - 0.6, L, 0.55, 0.3); b.rotation.order = 'YXZ'; b.rotation.z = s * a; b.position.x += Math.sin(b.rotation.y) * s * 0.35; b.position.z += Math.cos(b.rotation.y) * s * 0.35; } }
    }
    // the ends of a deck: a beam across, stout posts on the rails, striped so you see the drop coming
    const stripes = tex({ map: canvasTex(512, 64, (g, w, h) => { g.fillStyle = '#e9e2d0'; g.fillRect(0, 0, w, h); g.fillStyle = '#c2331f'; for (let x = -1; x < 9; x++) { g.beginPath(); g.moveTo(x * 64, h); g.lineTo(x * 64 + 32, h); g.lineTo(x * 64 + 64, 0); g.lineTo(x * 64 + 32, 0); g.fill(); } g.fillStyle = 'rgba(40,25,10,0.12)'; for (let i = 0; i < 300; i++) g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 30, 1); }, { repeat: true }) }, { roughness: 0.6 });
    const flagMat = std(0xd03420, 0.7, { side: THREE.DoubleSide });
    for (let i = 0; i < track.n; i++) {
      const j = (i + 1) % track.n, begins = track.open[i] && !track.open[(i + track.n - 1) % track.n], ends = track.open[i] && !track.open[j];
      for (const [on, k, s] of [[begins, i, 1], [ends, j, -1]]) {
        if (!on || track.y[k] < 1) continue;
        const m = k * track.spacing, y = track.y[k]; across(m + s * 0.2, y - 0.75, wo * 2 + WT * 2, 1.5, 0.5);
        const face = across(m + s * 0.48, y - 0.75, wo * 2 + WT * 2, 1.3, 0.08, stripes); const uv = face.geometry.attributes.uv, pos = face.geometry.attributes.position; for (let v = 0; v < uv.count; v++) uv.setXY(v, pos.getX(v) / 12, pos.getY(v) / 1.3 + 0.5);
        for (const e of [-1, 1]) { const p = at(m, e * (wo + WT / 2)); const b = add(statics, plankBox(1.15, 2.6, 1.0, rnd), look.peg, p.x, y + 0.45, p.z); b.rotation.y = p.h; }
      }
      // a red flag on each side where the road stops
      if (begins && track.y[i] > 1) for (const e of [-1, 1]) { const p = at(i * track.spacing - 0.6, e * (wo + WT / 2)); add(statics, new THREE.CylinderGeometry(0.1, 0.12, 6.4, 8), white, p.x, track.y[i] + 4.2, p.z); const f = add(statics, new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 2, 0, 2.8, 1, 0], 3)).setAttribute('normal', new THREE.Float32BufferAttribute([0, 0.3, 1, 0, 0.3, 1, 0, 0.3, 1], 3)).setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 0.5], 2)).setIndex([0, 2, 1]), flagMat, p.x, track.y[i] + 5.3, p.z); f.rotation.y = p.h; }
    }
  }
  if (look.runoff) {                                      // what lies between the edging and the barrier, when it is not grass
    const e = hw + kw, m = new THREE.Mesh(shade(sweep(track, [[[wo + 0.1, 0.02, 0], [e - 0.05, 0.02, 0.3]], [[-e + 0.05, 0.02, 0.7], [-wo - 0.1, 0.02, 1]]], 12), 0.25), surface(look.runoff, 1)); m.receiveShadow = true; scene.add(m);
  }
  const [b0, b1] = look.kerbU || [0.425, 0.507];          // one column of bricks in the photo
  const kerbs = new THREE.Mesh(shade(sweep(track, [[[hw + kw, 0.14, b0], [hw, 0.075, b1]], [[-hw, 0.075, b0], [-hw - kw, 0.14, b1]], [[hw + kw + 0.02, -0.05, b0], [hw + kw, 0.14, b0 + 0.01]], [[-hw - kw, 0.14, b0 + 0.01], [-hw - kw - 0.02, -0.05, b0]]], look.kerbTile || 10.8, i => !kind(i)), look.kerbU ? 0.15 : 0.4), surface(look.kerb, 3));
  kerbs.receiveShadow = true; scene.add(kerbs);

  // rough timber edging with rounded corners, held up by pegs
  const B = 0.13, wallSegs = (s, skirt = null) => {
    const pts = [[0, 0], [0, WH - B], [B, WH], [WT - B, WH], [WT, WH - B], [WT, 0]], out = []; let u = 0;
    for (let k = 0; k < 5; k++) { const [a, ya] = pts[k], [b, yb] = pts[k + 1], du = Math.hypot(b - a, yb - ya) / 2.6, A = [s * (wo + a), ya, u], Q = [s * (wo + b), yb, u + du]; if (k === 4) { if (skirt === null) Q[3] = true; else Q[1] = skirt; } out.push(s > 0 ? [Q, A] : [A, Q]); u += du; }
    return out;
  };
  // on the ground the outside reaches down to the grass; on a deck it covers the edge of the planks
  for (const [skirt, keep] of raised ? [[null, i => kind(i) !== 1], [-1.4, i => kind(i) === 1]] : [[null, null]]) {
    const walls = new THREE.Mesh(shade(sweep(track, [...wallSegs(1, skirt), ...wallSegs(-1, skirt)], 10.5, keep), 0.45), surface(look.wall, 0));
    walls.castShadow = true; walls.receiveShadow = true; scene.add(walls);
  }
  for (let m = 0; m < track.length; m += 12.4) for (const s of [1, -1]) {
    const p = at(m, s * (wo + WT + 0.22)); if (track.open[p.i] || track.open[(p.i + 1) % track.n]) continue;
    const b = add(statics, plankBox(0.5, 1.75, 0.5, rnd), look.peg, p.x, p.y + 0.72, p.z);
    b.rotation.set((rnd() - 0.5) * 0.06, p.h + (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.06);
  }

  // soft dirty shading where things meet the lawn: along the timber and the brick edge
  if (look.soil !== false) {
  const soil = new THREE.MeshLambertMaterial({ color: 0x1e170e, transparent: true, vertexColors: true, depthWrite: false, ...offs(1) });
  const seg = [], al = []; let lats = [];
  for (const s of [1, -1]) lats.push([s * wo, 0.78, s * (wo - 1.5), 0], [s * (wo + WT), 0.78, s * (wo + WT + 1.6), 0], [s * (hw + kw), 0.7, s * (hw + kw + 1.1), 0]);
  for (const [a, oa, b, ob] of lats) { const A = [a, -0.015, 0, oa], Q = [b, -0.015, 1, ob]; if (a > b) { seg.push([A, Q]); al.push([oa, ob]); } else { seg.push([Q, A]); al.push([ob, oa]); } }
  const sg0 = sweep(track, seg, 10, i => !kind(i)), sc4 = new Float32Array(sg0.attributes.position.count * 4).fill(1), per = (track.n + 1) * 2;
  for (let i = 0; i < sc4.length / 4; i++) sc4[i * 4 + 3] = al[Math.floor(i / per)][i % 2] * (0.65 + vnoise(i * 0.07, 3) * 0.6);
  sg0.setAttribute('color', new THREE.BufferAttribute(sc4, 4));
  const edgeSoil = new THREE.Mesh(sg0, soil); edgeSoil.receiveShadow = true; scene.add(edgeSoil);
  }

  // ---------- plank ramps (same shape as groundAt in trackcore.js) ----------
  const deckMat = look.deck;
  const arrowTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = look.arrow || '#e2ad2c';
    for (const y0 of [h * 0.7, h * 0.3]) { g.beginPath(); for (const [x, y] of [[0.3, 34], [0.5, -18], [0.7, 34], [0.7, 58], [0.5, 8], [0.3, 58]]) g.lineTo(w * x, y0 + y); g.fill(); }
    g.globalCompositeOperation = 'destination-out';        // worn paint
    for (let i = 0; i < 900; i++) { g.globalAlpha = 0.25 + rnd() * 0.6; g.fillRect(rnd() * w, rnd() * h, 4 + rnd() * 26, 0.6 + rnd() * 1.6); }
  }, { aniso: 8 });
  const arrowMat = tex({ map: arrowTex }, { transparent: true, depthWrite: false, ...offs(4) });
  for (const r of C.ramps) {
    const top = [], uv = [], uv2 = [], idx = [], edge = [], sv = [], su = [], N = 8;
    for (let k = 0; k <= N; k++) {
      const t = k / N, base = roadY(track, (r.m + r.len * t) / track.spacing - 1e-6), y = base + 0.06 + r.h * t;
      const L = at(r.m + r.len * t, r.lat + r.hw), Q = at(r.m + r.len * t, r.lat - r.hw);
      top.push(L.x, y, L.z, Q.x, y, Q.z); uv.push(t * r.len / 18, 0, t * r.len / 18, r.hw / 9); uv2.push(0, t, 1, t); edge.push([L, Q, y, base]);
      if (k < N) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(top, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const deck = new THREE.Mesh(g, deckMat); deck.receiveShadow = true; deck.castShadow = true; scene.add(deck);
    const g2 = g.clone(); g2.setAttribute('uv', new THREE.Float32BufferAttribute(uv2, 2));
    const ar = new THREE.Mesh(g2, arrowMat); ar.receiveShadow = true; scene.add(ar);
    const quad = (a, ya, b, yb, a0 = 0, b0 = 0) => { sv.push(a.x, a0, a.z, b.x, b0, b.z, b.x, yb, b.z, a.x, a0, a.z, b.x, yb, b.z, a.x, ya, a.z); const l = Math.hypot(a.x - b.x, a.z - b.z) / 10.4, o = (a.x + a.z) / 10.4; su.push(0, o, 0, o + l, yb / 2.6, o + l, 0, o, yb / 2.6, o + l, ya / 2.6, o); };
    for (let k = 0; k < N; k++) for (const e of [0, 1]) quad(edge[k][e], edge[k][2], edge[k + 1][e], edge[k + 1][2], edge[k][3], edge[k + 1][3]);
    quad(edge[N][0], edge[N][2], edge[N][1], edge[N][2], edge[N][3], edge[N][3]);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sv, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2)); sg.computeVertexNormals();
    const sides = new THREE.Mesh(sg, look.side); sides.receiveShadow = true; scene.add(sides);
  }

  // ---------- boost strips: glowing arrows that run the way you should go ----------
  if (C.pads) {
    const glow = canvasTex(128, 256, (g, w, h) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#0c2a35'; g.fillRect(6, 0, w - 12, h);
      g.fillStyle = '#35c8ff'; for (const y0 of [0, h / 2]) { g.beginPath(); for (const [x, y] of [[14, 84], [64, 30], [114, 84], [114, 118], [64, 64], [14, 118]]) g.lineTo(x, y0 + y); g.fill(); }
    }, { repeat: true, aniso: 8 });
    const padMat = new THREE.MeshStandardMaterial({ color: 0x0b1014, roughness: 0.85, envMapIntensity: 0.15, emissive: 0xffffff, emissiveMap: glow, emissiveIntensity: 3, ...offs(5) });
    for (const p of C.pads) {
      const pos = [], uv = [], idx = [], N = 8;
      for (let k = 0; k <= N; k++) { const m = p.m + p.len * k / N, y = roadY(track, m / track.spacing) + 0.09; for (const s of [1, -1]) { const q = at(m, p.lat + s * p.hw); pos.push(q.x, y, q.z); uv.push((1 - s) / 2, k / N * p.len / 4.5); } if (k < N) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      scene.add(new THREE.Mesh(g, padMat));
    }
    world.ticks.push(time => { glow.offset.y = -(time * 1.6 % 1); });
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
  };

  // the start gantry. post(side) returns the upright's pieces as [geometry, material, height]
  const buildGantry = ({ posts, board, paper = '#d9b673', ink = '#23592a', ticks = '#33230f', text = 'LAWN BOLT', grain = true }) => {
  const gantry = new THREE.Group(), span = wo * 2 + 3.4;
  for (const sgn of [-1, 1]) for (const [geo, mat, y] of posts(sgn)) add(gantry, geo, mat, sgn * span / 2, y, 0);
  const rulerTex = canvasTex(1024, 128, (g, w, h) => {
    g.fillStyle = paper; g.fillRect(0, 0, w, h);
    if (grain) for (let i = 0; i < 260; i++) { g.fillStyle = rnd() > 0.5 ? 'rgba(90,55,20,0.10)' : 'rgba(255,235,190,0.12)'; g.fillRect(rnd() * w - 80, rnd() * h, 160 + rnd() * 400, 0.6 + rnd() * 1.6); }
    g.fillStyle = ticks;
    if (ticks) for (let k = 0; k <= 60; k++) g.fillRect(8 + k * (w - 18) / 60, 0, 3, k % 5 ? 14 : 26);
    g.font = '900 74px "Trebuchet MS", "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = ink; g.fillText(text, w / 2, h / 2 + (ticks ? 16 : 6), w - 60);
  }, { aniso: 8 });
  const rf = tex({ map: rulerTex }, { roughness: 0.42 });
  add(gantry, plankBox(span + 3, 2.5, 0.3, rnd), board, 0, 8.2, 0);
  for (const s of [1, -1]) { const f = add(gantry, new THREE.PlaneGeometry(span + 3, 2.5), rf, 0, 8.2, s * 0.17); if (s < 0) f.rotation.y = Math.PI; }
  add(gantry, new THREE.BoxGeometry(8, 1.25, 0.5), black, 0, 6.5, 0);
  for (let i = 0; i < 5; i++) {
    const m = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
    const l = add(gantry, new THREE.SphereGeometry(0.42, 18, 12), m, (i - 2) * 1.5, 6.5, -0.2, false); l.userData.live = true;
    world.startLights.push(m);
  }
  const pg = at(7, 0);
  gantry.position.set(pg.x, 0, pg.z); gantry.rotation.y = pg.h; statics.add(gantry);
  };

  // a tall board fence along both sides and the far end; back: [x0, x1] stretches of it along the near end too
  const buildFence = (back = []) => {
  // ---------- fence ----------
  const posts = [];
  for (let z = GZ0; z <= GZ1; z += 3.06) posts.push([-GX, z, Math.PI / 2], [GX, z, Math.PI / 2]);
  for (let x = -GX; x <= GX; x += 3.06) posts.push([x, GZ1, 0]);
  for (const [a, b] of back) for (let x = a; x <= b; x += 3.06) posts.push([x, GZ0, 0]);
  posts.forEach(([x, z, ry], k) => {
    const h = 18.6 + rnd() * 0.7, b = add(statics, plankBox(2.9, h, 0.4, rnd), fenceWood, x, h / 2 - 0.1, z); b.rotation.set(0, ry, (rnd() - 0.5) * 0.014);
    if (k % 8 === 0) add(statics, plankBox(1.6, 19, 1.6, rnd), oldWood, x - Math.sign(x) * (ry ? 1 : 0), 9.2, z - (ry ? 0 : Math.sign(z)));
  });
  for (const y of [4.5, 14.5]) {
    for (const s of [-1, 1]) add(statics, plankBox(0.6, 1.1, GZ1 - GZ0, rnd), oldWood, s * (GX - 0.5), y, (GZ0 + GZ1) / 2, false);
    add(statics, plankBox(GX * 2, 1.1, 0.6, rnd), oldWood, 0, y, GZ1 - 0.5, false);
    for (const [a, b] of back) add(statics, plankBox(b - a, 1.1, 0.6, rnd), oldWood, (a + b) / 2, y, GZ0 + 0.5, false);
  }
  };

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
  const hedges = clump(), bark = () => (_bark ||= tex(P.bark)); let _bark;
  const tree = (bag, x, z, h, spread, cards, size) => {
    const tint = [0.86 + rnd() * 0.32, 0.9 + rnd() * 0.2, 0.75 + rnd() * 0.35], trunkTop = h * 0.52, balls = [];
    const K = 7 + Math.floor(rnd() * 3);
    for (let k = 0; k < K; k++) { const a = k * 2.4 + rnd(), r = spread * (k ? 0.35 + rnd() * 0.4 : 0), y = h * (k ? 0.52 + rnd() * 0.36 : 0.86); balls.push([x + Math.cos(a) * r, y, z + Math.sin(a) * r, spread * (0.42 + rnd() * 0.2)]); }
    const lean = (rnd() - 0.5) * 4;
    const trunk = scaleUv(tube([[x, -1, z], [x + lean * 0.3, trunkTop * 0.5, z], [x + lean, trunkTop, z], [balls[0][0], balls[0][1], balls[0][2]]], h * 0.032, 10, 9), 10, 2);
    const p = trunk.attributes.position; for (let i = 0; i < p.count; i++) { const t = Math.max(0, p.getY(i) / h), f = 1.45 - t * 1.1; p.setX(i, x + (p.getX(i) - x) * f + lean * t * (1 - f)); p.setZ(i, z + (p.getZ(i) - z) * f); }
    trunk.computeVertexNormals(); const tm = add(statics, trunk, bark(), 0, 0, 0);
    for (const b of balls.slice(1, 6)) add(statics, scaleUv(tube([[x + lean * 0.8, trunkTop * (0.75 + rnd() * 0.3), z], [(x + b[0]) / 2, (trunkTop + b[1]) / 2 - 2, (z + b[2]) / 2], [b[0], b[1], b[2]]], h * 0.012, 6, 6), 4, 2), bark(), 0, 0, 0);
    for (let i = 0; i < cards; i++) {
      const b = balls[i % K], u = rnd() * 2 - 1, a = rnd() * 6.283, c = Math.sqrt(1 - u * u), dx = c * Math.cos(a), dy = u, dz = c * Math.sin(a), r = b[3] * (0.72 + rnd() * 0.34);
      const px = b[0] + dx * r, py = b[1] + dy * r * 0.8, pz = b[2] + dz * r, cy = (py - h * 0.4) / (h * 0.6);
      bag.spray(px, py, pz, size * (0.8 + rnd() * 0.5), dx * 0.6 + (px - x) / spread * 0.6, dy * 0.6 + (cy - 0.45) * 0.8, dz * 0.6 + (pz - z) / spread * 0.6, 0.5 + Math.max(0, Math.min(1, cy)) * 0.42 + Math.max(0, dy) * 0.22, tint);
    }
    return tm;
  };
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
  // ---------- finding room for things ----------
  const taken = [], holes = [];
  const spot = r => {
    for (let k = 0; k < 900; k++) {
      const x = (rnd() * 2 - 1) * GX, z = GZ0 + rnd() * (GZ1 - GZ0);
      if (avoid(x, z, r) || trackDist(x, z) < wo + WT + r || Math.abs(x) > GX - r || z < GZ0 + 12 + r || z > GZ1 - r) continue;
      if (taken.some(o => Math.hypot(o[0] - x, o[1] - z) < o[2] + r)) continue;
      taken.push([x, z, r]); return { x, z };
    }
    return null;
  };
  const place = (g, r, hole = 0) => { const p = spot(r); if (!p) return; g.position.set(p.x, 0, p.z); g.rotation.y = rnd() * 6.28; if (hole) holes.push([p.x, p.z, hole]); statics.add(g); };

  const beside = (g, m, side, off, r, hole = 0) => {
    const p = at(m, side * (wo + WT + off)); if (avoid(p.x, p.z, r) || trackDist(p.x, p.z) < wo + WT + r || taken.some(o => Math.hypot(o[0] - p.x, o[1] - p.z) < o[2] + r)) return false;
    g.position.set(p.x, 0, p.z); g.rotation.y = faceTrack(p, side); taken.push([p.x, p.z, r]); if (hole) holes.push([p.x, p.z, hole]); statics.add(g); return true;
  };
  const tryBeside = (g, ms, off, r, hole) => ms.some(m => beside(g, m, 1, off, r, hole) || beside(g, m, -1, off, r, hole));
  const buildCones = () => {
  // cones on the outside of the tight corners
  const coneSpots = []; let lastCone = -100;
  for (let i = 0; i < track.n; i++) if (Math.abs(track.curv[i]) > 1 / 34 && !track.kind[i] && (i - lastCone) * track.spacing > 4.5) { lastCone = i; coneSpots.push([i, track.curv[i] > 0 ? -1 : 1]); }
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
  };

  // ---------- small stuff: daisies, dandelions, pebbles and fallen leaves ----------
  function scatter(count, geo, mat, minD, spread, sMin, sMax, palette, opt = {}) {
    const im = new THREE.InstancedMesh(geo, mat, count);
    const raisedNear = (x, z) => { for (let i = 0; i < track.n; i += 3) if (track.kind[i] && (track.px[i] - x) ** 2 + (track.pz[i] - z) ** 2 < (wo + 2) ** 2) return true; return false; }, decks = track.kind.some(k => k);
    for (let k = 0; k < count; k++) {
      let x = 0, z = 0, d = 0;
      for (let t = 0; t < 30; t++) {
        if (rnd() < 0.7) { const p = trackPoint(track, rnd() * track.n, (rnd() < 0.5 ? -1 : 1) * (minD + rnd() * spread)); x = p.x; z = p.z; }
        else { x = (rnd() * 2 - 1) * (GX - 2); z = GZ0 + 14 + rnd() * (GZ1 - GZ0 - 16); }
        d = trackDist(x, z); if (t < 29 && (avoid(x, z, 0.5) || (decks && raisedNear(x, z)))) continue;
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
  const rock = mergeVertices(new THREE.IcosahedronGeometry(0.42, 1).deleteAttribute('uv').deleteAttribute('normal')); { const p = rock.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = 0.72 + vnoise(x * 3.1 + y * 2 + 20, z * 3.1 - y * 2 + 20) * 0.6; p.setXYZ(i, x * f * 1.3, y * f * 0.7, z * f); } rock.computeVertexNormals(); }
  const lf = new THREE.PlaneGeometry(0.62, 1.1, 2, 4); { const p = lf.attributes.position; for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + 0.55) / 1.1, x = p.getX(i) * Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.03)) ** 0.8; p.setXYZ(i, x, Math.abs(x) * 0.35 + (t - 0.5) ** 2 * 0.35, p.getY(i)); } lf.computeVertexNormals(); }

  return {
    C, hw, kw, wo, WH, WT, dummy, statics, std, tex, offs, add, at, faceTrack, trackDist, tube, P, tint, oldWood, fenceWood, newWood, prop, white, black,
    treeLeaf, hedgeLeaf, layLawn, buildTrackParts, buildGantry, buildFence, clump, hedges, tree, hedge, taken, holes, spot, place, beside, tryBeside, buildCones, scatter, paint, rock, leafShape: lf,
  };
}
