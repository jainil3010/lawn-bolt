// The Workshop: an indoor track on a concrete floor, between tyres, tins and tool chests.
// Called by world.js. 1 unit = about 10 cm. There is no grass here, so world.grass stays empty.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bakeStatic, canvasTex, plain, scaleUv, plankBox } from './worldutil.js';
import * as TX from './textures.js';
import { makeKit } from './trackkit.js';
import { plateOf, slab } from './carkit.js';
import { createCar } from './car.js';

const V2 = p => new THREE.Vector2(...p), TAU = Math.PI * 2;

export function buildWorkshop({ scene, track, world, rnd, assets }) {
  const X0 = -222, X1 = 172, Z0 = -126, Z1 = 116, H = 66, GX = 172;
  const K = makeKit({ scene, track, world, rnd, assets, area: { GX, GZ0: Z0, GZ1: Z1 } });
  const { hw, kw, statics, std, tex, offs, add, tube, P, tint, oldWood, newWood, white, place, beside, scatter } = K, span = (a, b) => a + rnd() * (b - a);
  const metal = (c, r = 0.35) => std(c, r, { metalness: 1 }), steel = metal(0xa9adb0, 0.3), dark = metal(0x3a3d40, 0.45), chrome = metal(0xdfe2e5, 0.1), rubber = std(0x1a1a1b, 0.92), enamel = (c, r = 0.32) => std(c, r, { metalness: 0.15 });
  const red = enamel(0xa31f1a), blue = enamel(0x1d4f8c), green = enamel(0x2d6a45), yellow = enamel(0xd79a17), black = std(0x18191b, 0.6);

  // ---------- the room ----------
  const floorMaps = TX.concrete(0x6c6962, 0.8), floor = new THREE.Mesh(scaleUv(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0).rotateX(-Math.PI / 2), (X1 - X0) / 46, (Z1 - Z0) / 46), tex(floorMaps));
  floor.position.set((X0 + X1) / 2, -0.04, (Z0 + Z1) / 2); floor.receiveShadow = true; scene.add(floor);
  const joint = std(0x3a3834, 1, offs(1)), strip = (x, z, w, d, mat, y = -0.03) => { const m = add(statics, new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat, x, y, z, false); return m; };
  for (let x = X0 + 49; x < X1; x += 49) strip(x, (Z0 + Z1) / 2, 0.35, Z1 - Z0, joint); for (let z = Z0 + 48; z < Z1; z += 48) strip((X0 + X1) / 2, z, X1 - X0, 0.35, joint);
  { // old oil stains
    const stain = canvasTex(256, 256, (g, w, h) => { for (let k = 0; k < 26; k++) { const x = w / 2 + (rnd() - 0.5) * 120, y = h / 2 + (rnd() - 0.5) * 120, r = 12 + rnd() * 46, l = g.createRadialGradient(x, y, 0, x, y, r); l.addColorStop(0, 'rgba(20,16,12,0.34)'); l.addColorStop(0.7, 'rgba(20,16,12,0.2)'); l.addColorStop(1, 'rgba(20,16,12,0)'); g.fillStyle = l; g.fillRect(0, 0, w, h); } });
    const m = new THREE.MeshStandardMaterial({ map: stain, transparent: true, depthWrite: false, roughness: 0.25, ...offs(2) });
    for (let k = 0; k < 22; k++) { const s = span(12, 34); strip(span(X0 + 20, X1 - 20), span(Z0 + 20, Z1 - 20), s, s, m, -0.02).rotation.y = rnd() * 6; }
  }
  const blocks = TX.blockwork(0xdcdad0), wallMat = tex(blocks), lowMat = tex(blocks, { color: 0x4d6f83 });
  const wall = (w, x, z, ry) => { for (const [h, y, mat] of [[13, 6.5, lowMat], [H - 13, 13 + (H - 13) / 2, wallMat]]) { const m = add(scene, scaleUv(new THREE.PlaneGeometry(w, h), w / 17.6, h / 17.2, 0, y > 10 ? 13 / 17.2 : 0), mat, x, y, z, false); m.rotation.y = ry; } const s = add(statics, new THREE.PlaneGeometry(w, 0.5), black, x + Math.sin(ry) * 0.05, 13, z + Math.cos(ry) * 0.05, false); s.rotation.y = ry; };
  wall(X1 - X0, (X0 + X1) / 2, Z0, 0); wall(X1 - X0, (X0 + X1) / 2, Z1, Math.PI); wall(Z1 - Z0, X0, (Z0 + Z1) / 2, Math.PI / 2); wall(Z1 - Z0, X1, (Z0 + Z1) / 2, -Math.PI / 2);
  const ceil = add(scene, new THREE.PlaneGeometry(X1 - X0, Z1 - Z0).rotateX(Math.PI / 2), std(0x8f8d86, 0.9), (X0 + X1) / 2, H, (Z0 + Z1) / 2, false); ceil.receiveShadow = false;
  // roof trusses, strip lights and a run of pipe
  const girder = enamel(0x5b6468, 0.5), tubeLight = new THREE.MeshBasicMaterial({ color: new THREE.Color(5.4, 5.3, 5.0) }), big = (w, h, d, mat, x, y, z) => add(statics, new THREE.BoxGeometry(w, h, d), mat, x, y, z, false);
  for (let x = X0 + 40; x < X1; x += 44) { big(1.6, 0.5, Z1 - Z0, girder, x, H - 9, (Z0 + Z1) / 2); big(1.6, 0.5, Z1 - Z0, girder, x, H - 1.5, (Z0 + Z1) / 2); for (let k = 0; k < 14; k++) { const m = big(0.5, 11, 0.5, girder, x, H - 5.2, Z0 + (k + 0.5) / 14 * (Z1 - Z0)); m.rotation.x = k % 2 ? 0.8 : -0.8; } }
  for (const z of [-84, -28, 28, 84]) for (let x = X0 + 30; x < X1 - 20; x += 52) { big(30, 0.9, 3.6, white, x, 48.9, z); for (const s of [1, -1]) big(29, 0.5, 0.6, tubeLight, x, 48.2, z + s); for (const s of [1, -1]) big(0.14, H - 49, 0.14, dark, x + s * 12, 49 + (H - 49) / 2, z); }
  for (const [y, r] of [[40, 1], [43.4, 0.7]]) add(statics, new THREE.CylinderGeometry(r, r, X1 - X0, 14).rotateZ(Math.PI / 2), y > 41 ? yellow : steel, (X0 + X1) / 2, y, Z0 + 2.4, false);
  // daylight: a roller door that is not quite shut, and high windows
  const day = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 2.2, 2.6) });
  { const g = new THREE.Group(), W = 74, DH = 42, slats = canvasTex(8, 256, (c, w, h) => { for (let k = 0; k < 4; k++) { const o = k * h / 4, m = c.createLinearGradient(0, o, 0, o + h / 4); m.addColorStop(0, '#7f8b90'); m.addColorStop(0.12, '#e3e8ea'); m.addColorStop(0.55, '#b9c2c6'); m.addColorStop(0.92, '#8d989d'); m.addColorStop(1, '#4e575b'); c.fillStyle = m; c.fillRect(0, o, w, h / 4); } }, { repeat: true, aniso: 8 });
    add(g, scaleUv(new THREE.PlaneGeometry(W, DH - 3.4), 1, 5), std(0xffffff, 0.45, { map: slats, metalness: 0.4 }), 0, 3.4 + (DH - 3.4) / 2, 0.3, false); add(g, new THREE.PlaneGeometry(W, 3.4), day, 0, 1.7, 0.1, false); add(g, new THREE.BoxGeometry(W, 0.6, 0.8), black, 0, 3.4, 0.5);
    for (const s of [1, -1]) add(g, new THREE.BoxGeometry(2.4, DH + 2, 1.6), yellow, s * (W / 2 + 1.2), (DH + 2) / 2, 0.8); add(g, new THREE.BoxGeometry(W + 6, 6, 5), steel, 0, DH + 3, 2.5);
    g.position.set(66, 0, Z1); g.rotation.y = Math.PI; statics.add(g); }
  for (const z of [-70, -14, 42]) { const g = new THREE.Group(); add(g, new THREE.PlaneGeometry(40, 15), day, 0, 0, 0.1, false); for (let k = 0; k <= 5; k++) add(g, new THREE.BoxGeometry(0.6, 15.6, 0.8), dark, -20 + k * 8, 0, 0.3, false); for (const y of [-7.6, 0, 7.6]) add(g, new THREE.BoxGeometry(41, 0.6, 0.8), dark, 0, y, 0.3, false); g.position.set(X1, 42, z); g.rotation.y = -Math.PI / 2; statics.add(g); }

  // ---------- the track: smooth concrete, striped kerbs, carpet beside it, planks for barriers ----------
  const kerbTex = canvasTex(64, 256, (g, w, h) => { g.fillStyle = '#e8e4d8'; g.fillRect(0, 0, w, h); g.fillStyle = '#b3261c'; g.fillRect(0, 0, w, h / 2); g.globalAlpha = 0.2; for (let k = 0; k < 500; k++) { g.fillStyle = rnd() < 0.5 ? '#000' : '#8a8478'; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 5, 1 + rnd() * 3); } }, { repeat: true, aniso: 8 });
  const pine = tex(P.timber, { color: tint(1.55, 1.22, 0.86) });
  K.buildTrackParts({
    road: tex(TX.concrete(0xb4b0a6, 1), { envMapIntensity: 1.1 }), loose: tex(TX.sawdust()), runoff: tex(TX.carpet(0x2f5f6e)), patchy: 0.14, soil: false, arrow: '#e8e4d8',
    kerb: std(0xffffff, 0.5, { map: kerbTex }), kerbU: [0, 1], kerbTile: 6, wall: pine, peg: oldWood, deck: tex(P.deck, { side: THREE.DoubleSide, color: tint(1.5, 1.32, 1.1) }), side: tex(P.timber, { side: THREE.DoubleSide, color: pine.color }),
  });
  { // years of tyre marks on the racing line
    const marks = canvasTex(128, 512, (g, w, h) => { for (let k = 0; k < 30; k++) { const x = w * (0.24 + rnd() * 0.52), b = (rnd() - 0.5) * 26; g.strokeStyle = `rgba(16,16,17,${0.1 + rnd() * 0.22})`; g.lineWidth = 2.5 + rnd() * 3; for (const o of [0, 17]) { const y = rnd() * h * 0.5; g.beginPath(); g.moveTo(x + o, y - 60); g.quadraticCurveTo(x + o + b, y + 100, x + o, y + 160 + rnd() * 240); g.stroke(); } } }, { repeat: true, aniso: 8 });
    const pos = [], uv = [], idx = [], n = track.n; for (let i = 0; i <= n; i++) { const k = i % n; for (const s of [1, -1]) { pos.push(track.px[k] + track.nx[k] * s * hw * 0.96, 0.055, track.pz[k] + track.nz[k] * s * hw * 0.96); uv.push(s > 0 ? 0 : 1, i / n * 18); } if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: marks, transparent: true, depthWrite: false, roughness: 0.6, ...offs(3) })); m.receiveShadow = true; scene.add(m);
  }
  // two screwdrivers hold up a steel rule
  K.buildGantry({
    board: steel, paper: '#c9ced1', ink: '#20262b', ticks: '#20262b', text: 'THE WORKSHOP', grain: false,
    posts: s => [[new THREE.LatheGeometry([[0, -3.1], [0.85, -3], [1.25, -2], [1.05, -0.6], [1.3, 1], [1.05, 2.4], [0.6, 3], [0, 3]].map(V2), 12), s < 0 ? red : yellow, 3.1], [new THREE.CylinderGeometry(0.33, 0.33, 7.4, 16), chrome, 9.7], [new THREE.CylinderGeometry(0.1, 0.36, 1, 4).scale(1, 1, 0.35), chrome, 13.8]],
  });

  // ---------- things used over and over ----------
  const label = (txt, back, ink) => std(0xffffff, 0.5, { map: canvasTex(256, 128, (g, w, h) => { g.fillStyle = back; g.fillRect(0, 0, w, h); g.fillStyle = ink; g.fillRect(0, h * 0.08, w, 5); g.fillRect(0, h * 0.88, w, 5); g.font = 'italic 900 52px "Arial Black", "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, w / 2, h / 2 + 2, w - 24); }, { aniso: 8 }) });
  const labels = [label('GLOSS RED', '#efe9da', '#a3211b'), label('SLICK OIL', '#1d4f8c', '#f2d24a'), label('TURPS', '#2d6a45', '#f1ece0'), label('SEALER', '#e0a421', '#1a1a1a'), label('PRIMER', '#4b4f54', '#e8e8e8')];
  const tin = (g, r, h, x, y, z, k = Math.floor(rnd() * 5)) => { const t = new THREE.Group(); add(t, new THREE.CylinderGeometry(r, r, h, 26), steel, 0, h / 2, 0); add(t, new THREE.CylinderGeometry(r * 1.012, r * 1.012, h * 0.74, 26, 1, true), labels[k], 0, h / 2, 0); for (const q of [0.015, 0.985]) add(t, new THREE.TorusGeometry(r, r * 0.05, 6, 26).rotateX(Math.PI / 2), chrome, 0, h * q, 0); t.position.set(x, y, z); t.rotation.y = rnd() * 6; g.add(t); return t; };
  const card = [0xb58a58, 0xa87d4c, 0xbf9664].map(c => std(c, 0.92)), tape = std(0xc9b183, 0.35);
  const carton = (g, w, h, d, x, y, z, ry = 0) => { const t = new THREE.Group(), m = card[Math.floor(rnd() * 3)]; add(t, new THREE.BoxGeometry(w, h, d), m, 0, h / 2, 0); add(t, new THREE.BoxGeometry(w * 0.14, h * 1.003, d * 1.004), tape, 0, h / 2, 0); for (const s of [1, -1]) add(t, new THREE.BoxGeometry(w * 0.3, h * 0.2, 0.02), white, w * 0.24, h * 0.3, s * (d / 2 + 0.02), false); t.position.set(x, y, z); t.rotation.y = ry; g.add(t); };
  const tyreGeo = (() => { const g = [new THREE.LatheGeometry([[1.95, -1.0], [2.5, -1.12], [3.15, -1.05], [3.4, -0.8], [3.44, 0], [3.4, 0.8], [3.15, 1.05], [2.5, 1.12], [1.95, 1.0], [1.95, -1.0]].map(V2), 40)]; for (let k = 0; k < 40; k++) for (const s of [-0.55, 0.55]) g.push(new THREE.BoxGeometry(0.16, 0.72, 0.36).rotateX(s * 0.7).translate(3.43, s, 0).rotateY((k + (s > 0 ? 0.5 : 0)) / 40 * TAU)); return mergeGeometries(g.map(q => plain(q))); })();
  const tyres = (g, n, x = 0, z = 0) => { for (let k = 0; k < n; k++) { const m = add(g, tyreGeo, rubber, x + span(-0.25, 0.25), 1.1 + k * 2.22, z + span(-0.25, 0.25)); m.rotation.y = rnd() * 6; } };
  const barrel = (g, mat, x, z) => { add(g, new THREE.LatheGeometry([[0, 0], [2.8, 0], [2.95, 0.15], [2.85, 0.3], [2.85, 2.9], [3.0, 3.05], [2.85, 3.2], [2.85, 5.8], [3.0, 5.95], [2.85, 6.1], [2.85, 8.6], [2.95, 8.75], [2.75, 8.8], [2.7, 8.55], [0, 8.55]].map(V2), 34), mat, x, 0, z); add(g, new THREE.CylinderGeometry(0.4, 0.4, 0.25, 14), steel, x + 1.6, 8.65, z); };
  const chest = (w, h, d, mat, rows) => { const g = new THREE.Group(); add(g, slab(w, h, d, 0.5, 0, h / 2 + 1.6, 0), mat, 0, 0, 0); let y = 2.1; for (let k = 0; k < rows; k++) { const rh = (h - 1) / rows * (1.35 - 0.7 * k / (rows - 1)); add(g, slab(w - 1, rh - 0.25, 0.3, 0.12, 0, y + rh / 2, d / 2 + 0.05), mat, 0, 0, 0); add(g, new THREE.BoxGeometry(w - 3, 0.28, 0.35), chrome, 0, y + rh * 0.78, d / 2 + 0.36); y += rh; } for (const sx of [1, -1]) for (const sz of [1, -1]) add(g, new THREE.CylinderGeometry(0.75, 0.75, 0.6, 18).rotateZ(Math.PI / 2), rubber, sx * (w / 2 - 1), 0.75, sz * (d / 2 - 1)); return g; };

  // ---------- along the walls ----------
  const peg = tex({ map: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#b08a5c'; g.fillRect(0, 0, w, h); g.fillStyle = '#2e2115'; for (let y = 8; y < h; y += 16) for (let x = 8; x < w; x += 16) { g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); } }, { repeat: true, aniso: 8 }) }, { roughness: 0.8 });
  const spanner = l => plateOf([[-0.34, 0], [-0.34, l], [-1.05, l + 0.7], [-0.95, l + 1.9], [-0.42, l + 2.2], [-0.4, l + 1.15], [0.4, l + 1.15], [0.42, l + 2.2], [0.95, l + 1.9], [1.05, l + 0.7], [0.34, l], [0.34, 0], [0.7, -0.7], [0, -1.2], [-0.7, -0.7]], 0.22, 0.05);
  const bench = (x, z, w, ry) => {
    const g = new THREE.Group(), D = 14, T = 17;
    for (let k = 0; k < 5; k++) add(g, plankBox(w, 1.3, 2.75, rnd), newWood, 0, T, D / 2 - 1.4 - k * 2.8 + 0.2); for (let k = 0; k <= Math.round(w / 26); k++) { const px = -w / 2 + 2 + k * (w - 4) / Math.round(w / 26); for (const s of [1, -1]) add(g, plankBox(2, T, 2, rnd), oldWood, px, T / 2, s * (D / 2 - 1.5)); } add(g, plankBox(w - 4, 0.9, D - 2, rnd), oldWood, 0, 5, 0);
    for (let q = -w / 2 + 5; q < w / 2 - 5; q += span(6, 11)) rnd() < 0.55 ? carton(g, span(4, 7), span(3, 6), span(4, 7), q, 5.5, 0, span(-0.2, 0.2)) : tin(g, span(1.2, 1.9), span(2.6, 3.8), q, 5.5, span(-2, 3));
    for (let q = -w / 2 + 6; q < w / 2 - 6; q += span(5, 10)) { const r = rnd(); if (r < 0.5) tin(g, span(0.8, 1.3), span(1.8, 2.8), q, T + 0.65, span(-4, 3)); else if (r < 0.75) carton(g, span(3, 5), span(1.6, 3.4), span(3, 5), q, T + 0.65, -2, span(-0.4, 0.4)); }
    // a vice
    const v = new THREE.Group(); add(v, slab(2.6, 1.3, 4, 0.3, 0, 0.7, 0), blue, 0, 0, 0); add(v, slab(3, 2, 1, 0.25, 0, 2.2, 1.2), blue, 0, 0, 0); add(v, slab(3, 2, 1, 0.25, 0, 2.2, 3), blue, 0, 0, 0); add(v, new THREE.CylinderGeometry(0.3, 0.3, 5, 12).rotateX(Math.PI / 2), chrome, 0, 1.7, 3); add(v, new THREE.CylinderGeometry(0.14, 0.14, 3.6, 10).rotateZ(1.1), chrome, 0, 1.7, 5.4); v.position.set(w * 0.3, T + 0.6, D / 2 - 3.4); g.add(v);
    // tool board
    add(g, scaleUv(new THREE.PlaneGeometry(w - 4, 18), (w - 4) / 14, 18 / 14), peg, 0, 30, -D / 2 + 0.2, false);
    for (let q = -w / 2 + 6, k = 0; q < w / 2 - 5; k++) { const s = 4 + (k % 6) * 0.9; let m; if (k % 12 < 6) { m = add(g, spanner(s), k % 2 ? steel : chrome, q, 27 + (6 - s) * 0.4, -D / 2 + 0.5); q += 2.7; } else if (k % 12 < 10) { add(g, new THREE.CylinderGeometry(0.62, 0.5, 3, 12), [red, yellow, blue, green][k % 4], q, 35, -D / 2 + 1.2); add(g, new THREE.CylinderGeometry(0.2, 0.2, 5, 10), chrome, q, 31.2, -D / 2 + 1.2); q += 2.6; } else if (k % 12 === 10) { q += 2; add(g, plankBox(0.9, 9, 0.7, rnd), newWood, q, 29, -D / 2 + 1); add(g, slab(4.6, 1.5, 1.4, 0.3, q, 33.7, -D / 2 + 1.1), dark, 0, 0, 0); q += 5; } else { q += 3; add(g, plateOf([[-6, 0], [6, -1.2], [6, 1.4], [-6, 3.6]], 0.12, 0), steel, q + 3, 30, -D / 2 + 0.6); add(g, slab(3.6, 4.4, 0.9, 0.4, q - 3.8, 31.8, -D / 2 + 0.8), newWood, 0, 0, 0); q += 12; } }
    g.position.set(x, 0, z); g.rotation.y = ry; statics.add(g);
  };
  bench(-120, Z0 + 7.4, 108, 0); bench(40, Z0 + 7.4, 84, 0); bench(-70, Z1 - 7.4, 96, Math.PI);
  { const a = chest(26, 20, 12, red, 6); a.position.set(-38, 0, Z0 + 8); statics.add(a); const t = chest(22, 9, 10, red, 4); t.position.set(-38, 20.4, Z0 + 8); statics.add(t); const b = chest(22, 18, 12, blue, 5); b.position.set(102, 0, Z0 + 8); statics.add(b); }
  const shelf = (x, z, ry, w = 40) => {
    const g = new THREE.Group(); for (const sx of [1, -1]) for (const sz of [1, -1]) add(g, new THREE.BoxGeometry(0.9, 38, 0.9), girder, sx * w / 2, 19, sz * 5);
    for (const y of [3, 12, 21, 30]) { add(g, new THREE.BoxGeometry(w, 0.7, 11), steel, 0, y, 0); for (let q = -w / 2 + 3.6; q < w / 2 - 3; q += 0) { const r = rnd(); if (r < 0.45) { const s = span(4, 7); carton(g, s, span(3.5, 7), span(5, 8), q + s / 2 - 2, y + 0.35, 0, span(-0.1, 0.1)); q += s + 0.6; } else { const s = span(1.1, 1.8); tin(g, s, span(2.4, 4.2), q, y + 0.35, span(1, 3)); if (rnd() < 0.6) tin(g, s, span(2.4, 4), q, y + 0.35, -2.5); q += s * 2 + 0.6; } } }
    g.position.set(x, 0, z); g.rotation.y = ry; statics.add(g);
  };
  shelf(X1 - 6.6, -92, -Math.PI / 2, 44); shelf(X1 - 6.6, -42, -Math.PI / 2, 44); shelf(X1 - 6.6, 58, -Math.PI / 2, 44); shelf(X0 + 7, -88, Math.PI / 2, 44); shelf(X0 + 7, 82, Math.PI / 2, 44);

  { // the real thing: a full-size Rooster on axle stands
    const c = createCar(2, 0x2c6f8f); c.setBrake(false); c.blob.removeFromParent(); c.bubble.removeFromParent(); for (const f of c.flames) f.removeFromParent(); c.whip.removeFromParent();
    const g = new THREE.Group(); g.add(c.group); c.group.position.y = 0.42; g.scale.setScalar(10.8); g.position.set(-186, 0, -2); g.rotation.y = 0.04;
    g.traverse(o => { if (o.isMesh) o.castShadow = false; }); statics.add(g);
    for (const [x, z] of [[-192, -17], [-179, -17], [-192, 13], [-179, 13]]) { add(statics, new THREE.CylinderGeometry(0.8, 2.6, 5.4, 4), red, x, 2.7, z); add(statics, new THREE.CylinderGeometry(0.7, 0.7, 1.6, 10), steel, x, 6, z); }
  }

  // ---------- things on the floor ----------
  const boxArt = label('LAWN BOLT', '#14351f', '#ffd257');
  place((() => { const g = new THREE.Group(); for (const [s, r] of [[1, 0.19], [-1, -0.19]]) for (const z of [-3.2, 3.2]) { const m = add(g, new THREE.BoxGeometry(1, 23, 0.5), s > 0 ? yellow : steel, s * 2.6, 11, z * (1 - 0.1)); m.rotation.z = r; } for (let k = 0; k < 7; k++) add(g, new THREE.BoxGeometry(2.4, 0.4, 6), steel, 4.4 - k * 0.6, 2.6 + k * 2.9, 0); add(g, new THREE.BoxGeometry(4, 0.6, 6.6), red, 0, 22.2, 0); return g; })(), 8);
  for (const n of [[4, 3, 0], [3, 4, 2], [5, 2, 0], [2, 4, 3], [3, 0, 0], [4, 2, 0]]) { const g = new THREE.Group(); tyres(g, n[0], -3.8, 0); if (n[1]) tyres(g, n[1], 3.8, 0.6); if (n[2]) tyres(g, n[2], 0, 6.6); place(g, n[1] ? 8.6 : 5); }
  for (const k of [0, 1, 2]) { const g = new THREE.Group(); barrel(g, [blue, red, green][k], -3.1, 0); barrel(g, [green, blue, yellow][k], 3.2, 0.5); if (k < 2) barrel(g, [yellow, blue][k], 0, 5.8); place(g, 8); }
  for (let k = 0; k < 6; k++) { const g = new THREE.Group(), w = span(7, 10), h = span(5, 7); carton(g, w, h, span(6, 8), 0, 0, 0, span(-0.2, 0.2)); carton(g, span(5, 7), span(4, 5), span(5, 6), span(-1, 1), h, 0, span(-0.5, 0.5)); carton(g, span(4, 6), span(3, 5), span(4, 6), w * 0.95, 0, span(-2, 2), rnd()); place(g, 9); }
  { const g = new THREE.Group(); add(g, new THREE.BoxGeometry(9, 5, 5.6), black, 0, 2.5, 0); for (const s of [1, -1]) { add(g, new THREE.PlaneGeometry(9, 5), boxArt, 0, 2.5, s * 2.83).rotation.y = s > 0 ? 0 : Math.PI; } add(g, new THREE.PlaneGeometry(9, 5.6).rotateX(-Math.PI / 2), boxArt, 0, 5.02, 0); place(g, 6); }
  { // the radio that drives these cars
    const g = new THREE.Group(); add(g, slab(3.4, 1.3, 2.8, 0.5, 0, 0.7, 0), black, 0, 0, 0); for (const s of [1, -1]) { add(g, new THREE.CylinderGeometry(0.5, 0.6, 0.2, 20), dark, s * 0.95, 1.42, -0.2); add(g, new THREE.CylinderGeometry(0.1, 0.1, 0.9, 10).rotateX(0.2 * s), chrome, s * 0.95, 1.8, -0.2); } add(g, new THREE.CylinderGeometry(0.05, 0.09, 7, 8).rotateX(-1.2).translate(0, 2.4, -4.4), steel, 0, 0, 0); add(g, new THREE.PlaneGeometry(1.1, 0.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 1.6, 0.8) }), 0, 1.37, 0.8, false);
    g.scale.setScalar(1.5); for (const m of [26, 40, 60, 84]) if (beside(g, m, -1, 4, 3.4) || beside(g, m, 1, 4, 3.4)) break; }
  for (const c of [red, yellow]) { // tool boxes
    const g = new THREE.Group(); add(g, slab(6.4, 2.6, 2.9, 0.3, 0, 1.4, 0), c, 0, 0, 0); add(g, new THREE.CylinderGeometry(1.45, 1.45, 6.3, 3).rotateZ(Math.PI / 2).rotateX(0.52).scale(1, 0.6, 1), c, 0, 2.9, 0); add(g, tube([[-2, 3.4, 0], [-1.9, 4.5, 0], [1.9, 4.5, 0], [2, 3.4, 0]], 0.2, 14, 8), dark, 0, 0, 0); for (const s of [1, -1]) add(g, new THREE.BoxGeometry(0.7, 0.9, 0.15), chrome, s * 2, 2.6, 1.5); place(g, 4); }
  for (let k = 0; k < 8; k++) { const g = new THREE.Group(), n = 2 + Math.floor(rnd() * 3); for (let i = 0; i < n; i++) tin(g, span(0.9, 1.5), span(1.9, 3), (i - 1) * 3, 0, span(-1, 1)); if (k % 2) { const t = tin(g, 1.1, 2.3, span(-1, 1), 1.1, 3.8); t.rotation.set(Math.PI / 2, 0, rnd() * 6); } place(g, 4.6); }
  for (let k = 0; k < 2; k++) { const g = new THREE.Group(); for (const s of [1, -1]) { for (const q of [1, -1]) { const m = add(g, plankBox(0.9, 9.6, 1.6, rnd), newWood, s * 7, 4.5, q * 1.9); m.rotation.x = q * 0.36; } add(g, plankBox(1.2, 1.4, 7, rnd), newWood, s * 7, 9, 0); } for (let i = 0; i < 3; i++) add(g, plankBox(24, 0.8, 2.1, rnd), i % 2 ? newWood : oldWood, span(-1, 1), 10.1, -2.2 + i * 2.2).rotation.y = span(-0.03, 0.03); place(g, 12); }
  { const g = new THREE.Group(); add(g, new THREE.TorusGeometry(2.6, 0.9, 12, 34).rotateY(Math.PI / 2), std(0xd9601a, 0.5), 0, 4, 0); for (const s of [1, -1]) add(g, new THREE.CylinderGeometry(3.4, 3.4, 0.3, 30).rotateZ(Math.PI / 2), black, s * 1.1, 4, 0); add(g, tube([[-1.8, 0.3, 2.6], [-1.8, 4, 0], [-1.8, 8, -0.6], [1.8, 8, -0.6], [1.8, 4, 0], [1.8, 0.3, 2.6]], 0.26, 30, 8), steel, 0, 0, 0); add(g, tube([[0, 1.2, 3], [2, 0.2, 5], [5, 0.2, 4], [6, 0.2, 0], [4, 0.2, -4]], 0.2, 30, 8), std(0xd9601a, 0.5), 0, 0, 0); place(g, 6.4); }
  K.buildCones();

  // ---------- small stuff: nuts, bolts, shavings ----------
  const hex = new THREE.Shape([...Array(6)].map((_, k) => new THREE.Vector2(Math.cos(k / 6 * TAU) * 0.5, Math.sin(k / 6 * TAU) * 0.5))); const nutShape = hex.clone(); nutShape.holes.push(new THREE.Path().absarc(0, 0, 0.26, 0, TAU, true));
  const flatten = g => plain(g.rotateX(-Math.PI / 2)), nut = flatten(new THREE.ExtrudeGeometry(nutShape, { depth: 0.36, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1, curveSegments: 10 }));
  const bolt = mergeGeometries([flatten(new THREE.ExtrudeGeometry(hex, { depth: 0.34, bevelEnabled: false })).rotateZ(Math.PI / 2).translate(0.3, 0.45, 0), plain(new THREE.CylinderGeometry(0.22, 0.22, 2.2, 10).rotateZ(Math.PI / 2).translate(1.3, 0.45, 0))]);
  const curl = plain(new THREE.CylinderGeometry(0.28, 0.2, 0.3, 12, 1, true, 0, 5)), e = hw + kw, pale = [0xffffff, 0xd8dadc, 0xb9a06a, 0x8c8f92];
  world.scatterMeshes = [
    scatter(170, nut, metal(0xffffff, 0.32), e + 0.4, 12, 0.5, 1.2, pale, { cast: true }), scatter(130, bolt, metal(0xffffff, 0.32), e + 0.4, 12, 0.45, 1.0, pale, { cast: true }),
    scatter(900, curl, std(0xffffff, 0.85, { side: THREE.DoubleSide }), e - 0.4, 5, 0.5, 1.3, [0xe0bf88, 0xcfa568, 0xead3a4], { tilt: 2.4, y: 0.12, cast: true }),
  ];
  bakeStatic(statics);
}
