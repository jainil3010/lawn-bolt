// The look of the real-size traffic: black-and-yellow taxis, autos, scooters, vans, trucks and buses. Where they are
// and how big they are comes from traffic.js. Each kind is one shape drawn many times; wheels turn and steer by themselves.
// Seen from an RC car you mostly look at bumpers, wheels and undersides, so that is where the detail is.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTex, plain } from './worldutil.js';
import { box, slab, rod, pipe, drum } from './carkit.js';
import { VEHICLES } from './traffic.js';

const TAU = Math.PI * 2;
// what a part is made of: [takes the paint colour, roughness, metal, glow (1 tail light, 2 headlight)]
const COAT = [1, 0.2, 0.08, 0], GLASS = [0, 0.06, 0.2, 0], RUBBER = [0, 0.9, 0, 0], CHROME = [0, 0.2, 0.9, 0], PLASTIC = [0, 0.6, 0, 0], CANVAS = [0, 0.85, 0, 0], TAIL = [0, 0.25, 0, 1], HEAD = [0, 0.12, 0.1, 2], MATT = [0, 0.75, 0, 0], GLOSS = [0, 0.3, 0.1, 0];

// ---------- lettering: number plates, signs, painted boards ----------
// The numbers are made up: no state gives out plates with district 00.
const CELLS = { white: [0, 0, 64, 64], plate1: [64, 0, 256, 64], plate2: [320, 0, 256, 64], plate3: [576, 0, 256, 64], plate4: [64, 64, 256, 64], taxi: [320, 64, 192, 64], route1: [0, 128, 512, 96], route2: [512, 128, 512, 96], horn: [0, 224, 512, 128], ad1: [512, 224, 512, 128], ad2: [0, 352, 512, 128], side: [512, 352, 512, 256], grille: [0, 480, 256, 128], grille2: [256, 480, 256, 128], vent: [832, 0, 128, 64] };
function letters() {
  return canvasTex(1024, 640, (g, W, H) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle';
    const cell = (n, back, f) => { const [x, y, w, h] = CELLS[n]; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.fillStyle = back; g.fillRect(0, 0, w, h); f(w, h); g.restore(); };
    const text = (t, x, y, font, ink, most) => { g.font = font; g.fillStyle = ink; g.fillText(t, x, y, most); };
    const plate = (n, back, ink, t) => cell(n, back, (w, h) => { g.strokeStyle = ink; g.lineWidth = 3; g.strokeRect(5, 5, w - 10, h - 10); text(t, w / 2, h / 2 + 3, '800 38px "Arial Narrow", Arial, sans-serif', ink, w - 26); });
    plate('plate1', '#f4c81e', '#141414', 'MH 00 LB 4040'); plate('plate2', '#f3f1ea', '#141414', 'MH 00 RC 2187'); plate('plate3', '#f4c81e', '#141414', 'GJ 00 LB 0714'); plate('plate4', '#f3f1ea', '#141414', 'GJ 00 RC 5512');
    cell('taxi', '#f6c416', (w, h) => text('TAXI', w / 2, h / 2 + 3, '900 48px "Arial Black", Arial, sans-serif', '#141414', w - 20));
    for (const [n, a, b] of [['route1', '7', 'SEA ROAD  -  STATION'], ['route2', '40', 'RIVERFRONT  -  OLD GATE']]) cell(n, '#15160f', (w, h) => { text(a, 62, h / 2 + 4, '900 70px "Arial Black", Arial, sans-serif', '#ffb52a', 100); text(b, w / 2 + 56, h / 2 + 4, '700 36px "Trebuchet MS", sans-serif', '#ffb52a', w - 140); });
    cell('horn', '#c8321f', (w, h) => { g.fillStyle = '#f5c518'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10); text('HORN  OK  PLEASE', w / 2, h / 2 + 4, 'italic 900 50px Georgia, serif', '#fff3c4', w - 60); for (const x of [26, w - 26]) { g.fillStyle = '#2fa35a'; for (let k = 0; k < 8; k++) { g.beginPath(); g.ellipse(x + Math.cos(k / 8 * TAU) * 11, h / 2 + Math.sin(k / 8 * TAU) * 11, 8, 5, k / 8 * TAU, 0, TAU); g.fill(); } g.fillStyle = '#f5c518'; g.beginPath(); g.arc(x, h / 2, 7, 0, TAU); g.fill(); } });
    cell('ad1', '#12616b', (w, h) => { text('KESAR CHAI', w * 0.42, h * 0.42, '900 58px Georgia, serif', '#ffd97a', w * 0.74); text('one more cup', w * 0.42, h * 0.78, 'italic 400 28px Georgia, serif', '#fff', 300); g.fillStyle = '#f2e6cf'; g.beginPath(); g.ellipse(w - 76, h / 2 + 10, 40, 30, 0, 0, Math.PI); g.fill(); g.fillStyle = '#a3561f'; g.beginPath(); g.ellipse(w - 76, h / 2 + 10, 40, 9, 0, 0, TAU); g.fill(); });
    cell('ad2', '#f2b61d', (w, h) => { text('LAWN BOLT CUP', w / 2, h * 0.42, '900 54px "Arial Black", sans-serif', '#b3261a', w - 50); text('small cars  .  big streets', w / 2, h * 0.79, '700 26px "Trebuchet MS", sans-serif', '#2b1a10', w - 60); });
    cell('side', '#e08a1e', (w, h) => { for (let k = 0; k < 4; k++) { const x = k * 128; g.fillStyle = ['#1c7d74', '#c8321f', '#1f4f9c', '#8c2f6a'][k]; g.fillRect(x + 7, 10, 114, h - 20); g.strokeStyle = '#f7d66a'; g.lineWidth = 5; g.strokeRect(x + 15, 18, 98, h - 36); g.fillStyle = '#f7d66a'; g.beginPath(); for (const [a, b] of [[0, -62], [34, 0], [0, 62], [-34, 0]]) g.lineTo(x + 64 + a, h / 2 + b); g.fill(); for (let q = 0; q < 8; q++) { g.fillStyle = q % 2 ? '#ffffff' : '#f19ab0'; g.beginPath(); g.ellipse(x + 64 + Math.cos(q / 8 * TAU) * 16, h / 2 + Math.sin(q / 8 * TAU) * 22, 11, 7, q / 8 * TAU, 0, TAU); g.fill(); } } });
    cell('grille', '#101112', (w, h) => { g.fillStyle = '#c9cdd0'; for (let y = 10; y < h; y += 18) g.fillRect(8, y, w - 16, 7); g.fillRect(w / 2 - 5, 4, 10, h - 8); }); cell('grille2', '#0c0d0e', (w, h) => { g.fillStyle = '#2c2f32'; for (let y = 6; y < h; y += 14) for (let x = (y / 14 | 0) % 2 * 8; x < w; x += 16) g.fillRect(x, y, 10, 7); }); cell('vent', '#1b1c1d', (w, h) => { g.fillStyle = '#4b4e50'; for (let x = 8; x < w; x += 14) g.fillRect(x, 8, 6, h - 16); });
    g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64);
  }, { aniso: 8 });
}

// ---------- building a shape ----------
class Shape {
  constructor() { this.list = []; }
  // cell: the piece of lettering that covers the part (its own 0..1 picture coordinates are used)
  put(geo, color, kind = PLASTIC, cell = 'white') {
    const g = plain(geo), n = g.attributes.position.count, c = new THREE.Color(color), tone = new Float32Array(n * 3), trait = new Float32Array(n * 4), uv = g.attributes.uv, [x, y, w, h] = CELLS[cell];
    for (let i = 0; i < n; i++) { tone[i * 3] = c.r; tone[i * 3 + 1] = c.g; tone[i * 3 + 2] = c.b; trait.set(kind, i * 4); if (cell === 'white') uv.setXY(i, 0.02, 0.98); else uv.setXY(i, (x + uv.getX(i) * w) / 1024, 1 - (y + (1 - uv.getY(i)) * h) / 640); }
    g.setAttribute('tone', new THREE.BufferAttribute(tone, 3)); g.setAttribute('trait', new THREE.BufferAttribute(trait, 4)); this.list.push(g); return this;
  }
  both(f) { for (const s of [1, -1]) f(s); return this; }
  // a flat picture: facing 1 forwards, -1 backwards, or to a side with side = 1 (left) or -1
  sign(cell, w, h, x, y, z, { dir = 1, side = 0, color = 0xffffff, kind = GLOSS, tilt = 0 } = {}) { return this.put(new THREE.PlaneGeometry(w, h).rotateX(-tilt).rotateY(side ? side * Math.PI / 2 : dir > 0 ? 0 : Math.PI).translate(x, y, z), color, kind, cell); }
  done() { return mergeGeometries(this.list); }
}
// a skin over rows of points. rows: [{ z, p: [[x, y], ...] }], half of each cut, from the bottom up; the other side mirrors it
function hull(rows, caps = true, crease = 0.55) {
  const n = rows[0].p.length, m = n * 2, pos = [], idx = [];
  for (const { z, p, lean = 0 } of rows) { for (let i = 0; i < n; i++) pos.push(p[i][0], p[i][1], z + lean * p[i][1]); for (let i = n - 1; i >= 0; i--) pos.push(-p[i][0], p[i][1], z + lean * p[i][1]); }
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < m; i++) { const a = r * m + i, b = r * m + (i + 1) % m, c = a + m, d = b + m; idx.push(a, b, c, b, d, c); }
  if (caps) for (const r of [0, rows.length - 1]) { const o = r * m; for (let i = 0; i < n - 1; i++) { const a = o + i, b = o + i + 1, c = o + m - 1 - i, d = o + m - 2 - i; if (r) idx.push(a, b, d, a, d, c); else idx.push(a, d, b, a, c, d); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return toCreasedNormals(g, crease);
}
// the dark opening above a wheel: just proud of the side, and the wheel a little further out
const arch = (r, w, x, y, z, s) => new THREE.CylinderGeometry(r, r, w, 22, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).translate(x, y, z).scale(s, 1, 1);

// A car: lower body, glass, roof and posts. o: its numbers, all in units of 10 cm
function carShape(T, o) {
  const S = new Shape(), L = T.L / 2, w = T.W / 2, { belt, top, nose, tail, cowl, roofF, roofB, deck, sill = 1.9 } = o, sect = (z, y, k = 1, dip = 0) => ({ z, p: [[0, sill + dip], [w * 0.84 * k, sill + dip], [w * 0.97 * k, sill + 0.9 + dip], [w * k, sill + (y - sill) * 0.5], [w * 0.975 * k, y - 1.1], [w * 0.9 * k, y - 0.25], [w * 0.55 * k, y + 0.12], [0, y + 0.25]] });
  S.put(hull([sect(-L + 0.5, tail - 0.9, 0.9, 0.9), sect(-L + 1.4, tail, 0.965, 0.4), sect(-L + 7, deck, 1), sect(roofB - 1, belt, 1), sect(0, belt + 0.05, 1), sect(cowl, belt, 1), sect(L - 6, nose + 0.5, 0.985), sect(L - 1.6, nose, 0.95, 0.4), sect(L - 0.5, nose - 1.1, 0.88, 0.9)]), 0xffffff, COAT);
  // the glass house
  const cab = (z, y, k = 1) => ({ z, p: [[w * 0.89 * k, belt - 0.5], [w * 0.87 * k, belt], [w * (0.87 - 0.16 * (y - belt) / (top - belt)) * k, y - 0.35], [w * 0.5 * k, y], [0, y + 0.1]] });
  S.put(hull([cab(o.glassB, belt + 0.3), cab(roofB, top - 0.35), cab((roofB + roofF) / 2, top), cab(roofF, top - 0.3), cab(cowl, belt + 0.3)]), 0x0d1418, GLASS);
  const lid = (z, y, k) => ({ z, p: [[w * 0.735 * k, y - 0.75], [w * 0.72 * k, y - 0.1], [w * 0.52 * k, y + 0.3], [0, y + 0.45]] });
  S.put(hull([lid(roofB - 0.6, top - 0.75, 0.985), lid(roofB + 1, top - 0.1, 1), lid((roofB + roofF) / 2, top + 0.05, 1), lid(roofF - 1, top - 0.05, 1), lid(roofF + 0.9, top - 0.75, 0.985)]), o.roof ?? 0xffffff, o.roof === undefined ? COAT : GLOSS);
  const mid = (roofB + roofF) / 2 - 0.8, postC = o.roof === undefined ? COAT : GLOSS, post = o.post ?? 0xffffff;
  S.both(s => {
    const line = (z0, y0, z1, y1, r) => S.put(rod([s * w * 0.885, y0, z0], [s * w * 0.725, y1, z1], r, 6), post, postC);
    line(cowl - 0.2, belt - 0.2, roofF + 0.5, top - 0.5, 0.42); line(o.glassB + 0.3, belt - 0.2, roofB - 0.3, top - 0.6, 0.6); line(mid, belt - 0.2, mid - 0.2, top - 0.3, 0.5); if (o.rearPost) line(o.rearPost, belt - 0.2, o.rearPost + 0.4, top - 0.4, 0.45);
    // doors: gaps, handles, a strip, a step
    for (const z of [cowl - 1.6, mid, o.doorB]) S.put(box(0.12, belt - sill - 2.2, 0.16, s * w * 1.0, (belt + sill) / 2 - 0.1, z), 0x0a0a0b, MATT);
    for (const z of [cowl - 10.2, mid - 7.2]) S.put(slab(0.3, 0.45, 1.5, 0.1, s * w * 1.0, belt - 1.9, z), o.trim ?? 0x202224, o.trim ? CHROME : PLASTIC);
    S.put(box(0.28, 0.5, T.base - T.wheel[0] * 2.5, s * w * 1.005, (belt + sill) / 2 - 0.4, 0), o.trim ?? 0x1c1d1f, o.trim ? CHROME : PLASTIC); S.put(box(0.6, 0.8, T.base - T.wheel[0] * 2.4, s * w * 0.95, sill + 0.5, 0), 0x18191a, MATT);
    S.put(slab(1.1, 1.2, 1.5, 0.3, s * (w + 0.75), belt + 0.75, cowl - 2.6), o.mirror ?? 0x1a1b1c, PLASTIC); S.put(rod([s * w * 0.9, belt, cowl - 2.4], [s * (w + 0.6), belt + 0.5, cowl - 2.5], 0.14, 5), 0x1a1b1c);
    for (const e of [1, -1]) S.put(arch(T.wheel[0] + 0.6, 0.5, w - 0.18, T.wheel[0] - 0.1, e * T.base / 2, s), 0x08080a, MATT);
    // lights
    if (o.round) { S.put(new THREE.CylinderGeometry(1.5, 1.5, 0.7, 20).rotateX(Math.PI / 2).translate(s * w * 0.66, nose - 1.9, L - 0.7), 0xc9cdd0, CHROME); S.put(new THREE.SphereGeometry(1.28, 16, 8, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.5).translate(s * w * 0.66, nose - 1.9, L - 0.4), 0xfff6e0, HEAD); S.put(slab(1.7, 0.8, 0.5, 0.2, s * w * 0.7, nose - 4.1, L - 0.35), 0xff8a1e, GLOSS); }
    else { S.put(slab(3.4, 1.6, 1.8, 0.5, s * w * 0.68, nose - 1.5, L - 1.4), 0xf3f4f2, HEAD); S.put(slab(1.2, 0.7, 0.4, 0.2, s * w * 0.62, sill + 1.9, L - 0.2), 0xfff0cc, HEAD); }
    S.put(slab(o.tallTail ? 1.4 : 2.3, o.tallTail ? 4 : 1.7, 0.8, 0.3, s * w * 0.78, o.tallTail ? tail + 0.6 : tail - 1.9, -L + (o.tallTail ? 1.6 : 0.6)), 0xc01414, TAIL);
    S.put(box(0.2, 0.9, 1.2, s * w * 0.5, sill - 0.35, -L + 4), 0x101112, MATT);
  });
  // bumpers, grille, plates, wipers, exhaust, floor
  const bumper = o.trim ? CHROME : PLASTIC, bc = o.trim ? 0xd3d6d8 : o.bumper ?? 0x1d1e20;
  for (const e of [1, -1]) { S.put(slab(T.W * 0.96, 1.7, 1.5, 0.45, 0, sill + 1.5, e * (L - 0.5)), bc, o.coatBumper ? COAT : bumper); S.put(slab(T.W * 0.5, 0.5, 0.4, 0.15, 0, sill + 0.4, e * (L + 0.02)), 0x0d0e0f, MATT); }
  S.sign(o.round ? 'grille' : 'grille2', w * 0.86, 1.9, 0, nose - 1.9, L - 0.22, { kind: o.round ? CHROME : PLASTIC }); S.sign(o.plate, 5.2, 1.3, 0, sill + 1.6, L + 0.29); S.sign(o.plate, 5.2, 1.3, 0, sill + (o.tallTail ? 4.4 : 4.1), -L + (o.tallTail ? 0.4 : 0.42), { dir: -1 });
  for (const x of [0.4, -0.35]) S.put(rod([x * w, belt + 0.45, cowl + 0.1], [(x - 0.42) * w, belt + (top - belt) * 0.4, cowl - (cowl - roofF) * 0.38], 0.09, 4), 0x111213, MATT);
  S.put(pipe([[w * 0.4, sill - 0.5, -2], [w * 0.4, sill - 0.5, -L + 5], [w * 0.5, sill - 0.35, -L + 0.2]], 0.32, 12, 8), 0x77797a, CHROME); S.put(slab(4, 1, 5, 0.3, w * 0.36, sill - 0.35, -L + 7), 0x6a6c6d, CHROME); S.put(box(T.W * 0.78, 0.6, T.L * 0.86, 0, sill + 0.15, 0), 0x0e0f10, MATT); for (const e of [1, -1]) S.put(drum(0.45, T.at * 2, 0, T.wheel[0] - 0.3, e * T.base / 2, 8), 0x2a2b2c, MATT);
  return S;
}

// ---------- each kind ----------
const person = (S, x, y, z, { shirt = 0x3e516e, skin = 0x8a5a3c, hair = 0x14100d, reach = [0, 3.2, 4.2], helmet = 0, legs = null } = {}) => {
  S.put(slab(3.4, 5, 2.1, 0.9, x, y + 2.7, z, 0.08), shirt, CANVAS); S.put(new THREE.SphereGeometry(1.05, 14, 10).scale(0.9, 1.12, 1).translate(x, y + 6.9, z + 0.15), skin, MATT); S.put(new THREE.CylinderGeometry(0.5, 0.6, 1.2, 8).translate(x, y + 5.6, z), skin, MATT);
  S.put(new THREE.SphereGeometry(helmet ? 1.42 : 1.14, 14, 9, 0, TAU, 0, helmet ? 1.95 : 1.35).rotateX(helmet ? -0.2 : -0.5).translate(x, y + 7.05, z + (helmet ? 0.1 : -0.05)), helmet || hair, helmet ? GLOSS : MATT);
  for (const s of [1, -1]) { S.put(pipe([[x + s * 1.6, y + 4.7, z], [x + s * 2.2, y + 3, z + reach[2] * 0.45], [x + s * (1.4 + reach[0]), y + reach[1], z + reach[2]]], 0.48, 8, 6), shirt, CANVAS); S.put(new THREE.SphereGeometry(0.5, 8, 6).translate(x + s * (1.4 + reach[0]), y + reach[1], z + reach[2]), skin, MATT); if (legs) S.put(pipe([[x + s * 0.9, y + 0.5, z], [x + s * 1.7, y + 0.6, z + 3.4], [x + s * 1.5, y + legs, z + 3.7]], 0.72, 10, 7), 0x23283a, CANVAS); }
};
const MAKE = {
  taxi(T, city) { const S = carShape(T, { belt: 9.6, top: 15, nose: 9, tail: 9.1, deck: 9.5, cowl: 7.6, roofF: 2.4, roofB: -8.4, glassB: -12.4, doorB: -11, roof: 0xf2bd12, post: 0x131314, trim: 0xc9cdd0, round: true, mirror: 0xc9cdd0, plate: 'plate1' }); S.put(slab(6.4, 1.9, 2, 0.4, 0, 16.2, -2), 0xf2bd12, GLOSS); S.sign('taxi', 5.4, 1.5, 0, 16.2, -0.95).sign('taxi', 5.4, 1.5, 0, 16.2, -3.05, { dir: -1 }); S.both(s => S.put(slab(0.5, 0.6, 15, 0.2, s * T.W * 0.35, 15.9, -3), 0x2a2b2c, PLASTIC)); return S; },
  car(T, city) { const S = carShape(T, { belt: 9.4, top: 14.4, nose: 8.5, tail: 11.4, deck: 10.2, cowl: 10.2, roofF: 3, roofB: -14.5, glassB: -18.4, doorB: -11.4, rearPost: -12, tallTail: true, coatBumper: true, plate: city === 'mumbai' ? 'plate2' : 'plate4' }); S.put(rod([0, 14.8, -13], [0, 17.2, -14.6], 0.1, 5), 0x111111); return S; },
  van(T, city) {
    const S = carShape(T, { belt: 11.2, top: 18.4, nose: 10, tail: 11.4, deck: 11.2, cowl: 16.4, roofF: 11.4, roofB: -17.2, glassB: -18.8, doorB: -8, rearPost: -8, tallTail: true, sill: 2.2, plate: city === 'mumbai' ? 'plate1' : 'plate3' });
    S.both(s => S.put(box(0.2, 0.3, 14, s * T.W * 0.502, 10.4, -10), 0x1c1d1f, PLASTIC)); for (const [w, h, d, x, y, z, c] of [[9, 3, 8, -1, 20.4, -10, 0x9a7a4a], [7, 2.4, 6, 1.4, 20.1, -2, 0x3f6f8a]]) S.put(slab(w, h, d, 0.5, x, y, z), c, CANVAS); S.both(s => { for (const z of [-15, 5]) S.put(rod([s * 5.4, 18, z], [s * 5.4, 19.4, z], 0.16, 5), 0x2a2b2c); S.put(rod([s * 5.4, 19.3, -16], [s * 5.4, 19.3, 6], 0.18, 5), 0x2a2b2c); }); return S;
  },
  auto(T, city) {
    const S = new Shape(), w = T.W / 2, L = T.L / 2, green = 0x1f7a3c, yel = 0xf2c01c, tub = (z, y, k) => ({ z, p: [[0, 2.5], [w * 0.8 * k, 2.5], [w * 0.97 * k, 3.4], [w * k, y - 1], [w * 0.95 * k, y], [0, y]] });
    S.put(hull([tub(-L + 0.3, 8.6, 0.93), tub(-L + 1.5, 9.4, 1), tub(-1.4, 9.4, 1)]), green, GLOSS); S.put(box(T.W * 0.94, 0.9, 9.5, 0, 2.9, 2.6), green, GLOSS);                    // the back half, the floor
    const bow = (z, y0, y1, k) => ({ z, p: [[0, y0], [w * 0.6 * k, y0], [w * 0.86 * k, y0 + 1], [w * 0.9 * k, (y0 + y1) / 2], [w * 0.78 * k, y1 - 0.5], [0, y1]] });
    S.put(hull([bow(6.4, 2.6, 9.6, 1), bow(8.6, 2.8, 9.5, 0.93), bow(10.8, 3.4, 8.8, 0.66), bow(12.2, 4.3, 7.6, 0.34)]), green, GLOSS);                                                        // the nose
    S.put(new THREE.CylinderGeometry(1.35, 1.35, 0.8, 18).rotateX(Math.PI / 2).translate(0, 7.3, 12.5), 0xc9cdd0, CHROME); S.put(new THREE.SphereGeometry(1.15, 14, 8, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.5).translate(0, 7.3, 12.85), 0xfff6e0, HEAD);
    S.put(new THREE.SphereGeometry(2.6, 18, 10, 0, TAU, 0, Math.PI / 2).scale(0.56, 0.95, 1.1).translate(0, 2.8, 9.6), green, GLOSS); S.put(rod([0, 2.1, 9.5], [0, 6, 8.3], 0.32, 8), 0x2a2b2c, CHROME);
    // the frame, the windscreen, the canvas top
    const hood = (z, y, k = 1) => ({ z, p: [[w * 0.985 * k, y - 2.6], [w * 0.96 * k, y - 0.9], [w * 0.7 * k, y], [0, y + 0.35]] }); S.put(hull([hood(-L + 0.6, 14.4, 0.94), hood(-L + 2.2, 16.2), hood(0, 17), hood(7, 16.6, 0.97), hood(8.4, 15.6, 0.9)], false), yel, CANVAS); S.put(hull([hood(-L + 0.7, 14.2, 0.92), hood(-L + 2.2, 16), hood(0, 16.8), hood(8.2, 15.4, 0.89)], false).scale(0.985, 0.995, 0.99).scale(-1, 1, 1), 0x3a3226, CANVAS);
    S.put(hull([{ z: -L + 0.4, p: [[w * 0.9, 9], [w * 0.92, 12], [w * 0.7, 14.2], [0, 14.6]] }, { z: -L + 0.9, p: [[w * 0.9, 9], [w * 0.92, 12], [w * 0.7, 14.3], [0, 14.7]] }]), yel, CANVAS); S.put(slab(6.2, 2.3, 0.3, 0.4, 0, 12, -L + 0.3), 0x0d1418, GLASS);
    S.put(hull([{ z: 8.5, lean: -0.12, p: [[w * 0.8, 9.4], [w * 0.82, 13], [w * 0.74, 15.2], [0, 15.5]] }, { z: 8.75, lean: -0.12, p: [[w * 0.8, 9.4], [w * 0.82, 13], [w * 0.74, 15.2], [0, 15.5]] }]), 0x18252b, GLASS);
    S.both(s => { S.put(rod([s * w * 0.84, 9.2, 7.7], [s * w * 0.86, 15, 7], 0.28, 6), 0x1a1b1c, PLASTIC); S.put(rod([s * w * 0.95, 9.2, -1.5], [s * w * 0.96, 15, -1.4], 0.28, 6), 0x1a1b1c, PLASTIC); S.put(rod([s * 1.2, 9.6, 7.3], [s * 3.2, 9.8, 6.4], 0.24, 6), 0x1a1b1c); S.put(slab(1.1, 1.5, 0.3, 0.2, s * (w + 0.4), 11.4, 8), 0x1a1b1c); S.put(slab(1.7, 1.3, 0.5, 0.2, s * w * 0.74, 6.6, -L + 0.2), 0xc01414, TAIL); S.put(slab(1.1, 0.7, 0.4, 0.15, s * w * 0.7, 8.2, 8.8), 0xff8a1e, GLOSS); S.put(arch(T.wheel[0] + 0.5, 0.5, w - 0.18, T.wheel[0], -T.base / 2, s), 0x08080a, MATT); S.put(rod([s * w * 0.93, 7, -1.2], [s * w * 0.93, 3.2, 6.6], 0.2, 5), 0xc9cdd0, CHROME); });
    S.put(slab(T.W * 0.8, 1.5, 4.6, 0.5, 0, 6.3, -6.5), 0x22242c, CANVAS); S.put(slab(T.W * 0.82, 5, 1.2, 0.5, 0, 9.4, -9.4), 0x22242c, CANVAS); S.put(slab(T.W * 0.6, 1.3, 3.4, 0.5, 0, 6, 1.4), 0x22242c, CANVAS); S.put(box(T.W * 0.6, 2.8, 2.4, 0, 4.2, 1.4), green, GLOSS);
    person(S, 0, 6.2, 1.6, { shirt: 0x9a8a62, reach: [1.4, 3.5, 5], legs: -3 }); person(S, 2.6, 6.8, -6.6, { shirt: 0xb8402f, skin: 0x9a6a48, reach: [-0.4, 1.2, 2.4], legs: -3.6 });
    S.put(slab(T.W * 0.9, 1, 0.8, 0.3, 0, 3.4, -L + 0.1), 0x1a1b1c); S.sign(city === 'mumbai' ? 'plate1' : 'plate3', 4.4, 1.1, 0, 4.9, -L + 0.14, { dir: -1 }); S.sign(city === 'mumbai' ? 'plate1' : 'plate3', 3.2, 0.8, 0, 5.1, 12.2, { tilt: -0.3 }); S.put(pipe([[2, 2.2, -6], [3, 2, -10], [3.2, 2.1, -13]], 0.3, 8, 7), 0x77797a, CHROME); S.put(drum(0.4, T.at * 2, 0, T.wheel[0], -T.base / 2, 8), 0x2a2b2c); return S;
  },
  scooter(T) {
    const S = new Shape(); S.put(hull([[-8, 5.2, 6.6, 0.5], [-6.4, 4, 8, 1.5], [-3, 3.4, 8.2, 1.7], [-0.4, 3.2, 7.4, 1.3]].map(([z, a, b, w]) => ({ z, p: [[0, a], [w * 0.9, a + 0.2], [w, (a + b) / 2], [w * 0.8, b - 0.2], [0, b]] }))), 0xffffff, COAT);
    S.put(hull([[4.4, 2.6, 9.6, 2], [5.2, 2.8, 10.2, 2.1], [6.2, 4.4, 9.8, 1.3]].map(([z, a, b, w]) => ({ z, lean: -0.1, p: [[0, a], [w * 0.8, a], [w, (a + b) / 2], [w * 0.7, b], [0, b + 0.2]] }))), 0xffffff, COAT); S.put(slab(3.2, 0.7, 6, 0.3, 0, 2.7, 2), 0x1d1e20, PLASTIC);
    S.put(slab(2.5, 1, 7.6, 0.45, 0, 8.6, -3.8), 0x1b1b1d, CANVAS); S.put(new THREE.SphereGeometry(2.5, 16, 8, 0, TAU, 0, Math.PI / 2).scale(0.36, 0.8, 1.05).translate(0, 2.4, T.base / 2), 0xffffff, COAT); S.put(rod([0, 2.2, T.base / 2], [0, 10.4, 4.4], 0.34, 8), 0x2a2b2c, CHROME);
    S.put(slab(2.6, 1.6, 1.6, 0.6, 0, 10.8, 4.9), 0xffffff, COAT); S.put(new THREE.SphereGeometry(0.8, 12, 6, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.5).translate(0, 10.7, 5.7), 0xfff6e0, HEAD); S.both(s => { S.put(rod([0, 11, 4.6], [s * 2.9, 11.2, 3.4], 0.2, 6), 0x1a1b1c); S.put(rod([s * 1.8, 11.2, 4], [s * 2.4, 12.8, 4.2], 0.08, 4), 0x1a1b1c); S.put(slab(1.1, 0.8, 0.2, 0.15, s * 2.5, 13, 4.2), 0x1a1b1c); });
    S.put(slab(1.7, 0.9, 0.5, 0.2, 0, 6.6, -8.1), 0xc01414, TAIL); S.sign('plate4', 2.4, 0.6, 0, 4.9, -8.25, { dir: -1 }); S.put(pipe([[1.3, 2.2, -2], [1.6, 2, -5], [1.7, 2.6, -8.4]], 0.5, 8, 8), 0x55585a, CHROME);
    person(S, 0, 8.4, -2.2, { shirt: 0xe7e2d6, reach: [1.2, 3.1, 5.4], helmet: 0xc8321f, legs: -5 }); return S;
  },
  truck(T, city) {
    const S = new Shape(), w = T.W / 2, L = T.L / 2, y0 = T.under, cabB = L - 17, red = 0xc8421f;
    S.put(slab(T.W * 0.95, 13, 15.4, 1.2, 0, y0 + 8.1, L - 8.2), 0xffffff, COAT); S.put(slab(T.W * 0.9, 8.6, 14, 1.4, 0, y0 + 18.4, L - 8.8), 0xffffff, COAT); S.put(slab(T.W * 0.8, 6.2, 0.5, 0.6, 0, y0 + 18.2, L - 1.7), 0x0d1418, GLASS); S.put(box(T.W * 0.98, 1.2, 2, 0, y0 + 23.2, L - 1.6), red, GLOSS); S.sign('horn', T.W * 0.86, 4, 0, y0 + 25.6, L - 1.7, {}); S.put(box(T.W * 0.9, 4.4, 1, 0, y0 + 25.6, L - 2.3), red, GLOSS);
    S.both(s => { S.put(slab(0.4, 5.2, 6.4, 0.4, s * w * 0.905, y0 + 18.2, L - 7.6), 0x0d1418, GLASS); S.put(box(0.14, 13, 0.2, s * w * 0.955, y0 + 11, L - 12.6), 0x0a0a0b, MATT); S.put(slab(0.4, 0.6, 2, 0.15, s * w * 0.96, y0 + 11, L - 11), 0xc9cdd0, CHROME); S.put(slab(3.2, 2.6, 0.7, 0.4, s * w * 0.74, y0 + 5, L - 0.5), 0xfff6e0, HEAD); S.put(slab(1.5, 1, 0.5, 0.2, s * w * 0.82, y0 + 8, L - 0.5), 0xff8a1e, GLOSS); S.put(rod([s * w * 0.95, y0 + 19, L - 3], [s * (w + 1.2), y0 + 20, L - 2], 0.2, 5), 0x1a1b1c); S.put(slab(0.5, 4, 2, 0.3, s * (w + 1.3), y0 + 18.4, L - 2), 0x1a1b1c); });
    S.sign('grille', T.W * 0.5, 5, 0, y0 + 5.6, L - 0.42, { kind: CHROME }); S.put(slab(T.W, 2.4, 1.6, 0.5, 0, y0 + 1, L - 0.4), 0xf2bd12, GLOSS); S.sign(city === 'mumbai' ? 'plate1' : 'plate3', 6, 1.5, 0, y0 + 1, L + 0.45);
    // the load bed: painted boards, ribs, and sacks under a sheet
    const bl = T.L - 19, bz = -L + bl / 2; S.put(box(T.W, 1.4, bl, 0, y0 + 2, bz), 0x5b3b22, MATT); S.both(s => { for (let k = 0; k < 2; k++) S.sign('side', bl / 2, 11, s * (w + 0.02), y0 + 8.2, bz + (k - 0.5) * bl / 2, { side: s, kind: GLOSS }); S.put(box(0.8, 11.4, bl, s * (w - 0.45), y0 + 8, bz), 0x7a4a22, MATT); for (let k = 0; k <= 6; k++) S.put(box(0.7, 12.4, 0.9, s * (w + 0.15), y0 + 8, -L + 0.5 + k * (bl - 1) / 6), 0x1c7d74, GLOSS); S.put(box(1.1, 0.8, bl, s * w, y0 + 14.2, bz), 0xf2bd12, GLOSS); });
    S.put(box(T.W, 12, 0.9, 0, y0 + 8, -L + 0.5), 0x7a4a22, MATT); S.sign('horn', T.W * 0.94, 5.6, 0, y0 + 9, -L - 0.02, { dir: -1 }); S.sign(city === 'mumbai' ? 'plate1' : 'plate3', 6, 1.5, 0, y0 + 4, -L - 0.03, { dir: -1 }); S.put(hull([0, 0.33, 0.67, 1].map((t, i) => ({ z: -L + 1.5 + t * (bl - 3), p: [[w * 0.9, y0 + 12], [w * 0.86, y0 + 16 + (i % 2) * 1.2], [w * 0.5, y0 + 19 + (i % 2)], [0, y0 + 20 + (i % 3 === 1 ? 1 : 0)]] })), true, 1), 0x3d5a46, CANVAS);
    under(S, T); S.both(s => S.put(slab(2, 1.6, 0.5, 0.2, s * w * 0.8, y0 + 1.6, -L + 0.1), 0xc01414, TAIL)); return S;
  },
  bus(T, city) { return busShape(T, city, 1); },
  decker(T, city) { return busShape(T, city, 2); },
};
// what you see when you drive under a bus or a truck: rails, axles, the shaft, tank and pipe
function under(S, T) {
  const y = T.under, L = T.L / 2, r = T.wheel[0]; S.both(s => { S.put(box(1, 1.5, T.L * 0.92, s * 4.2, y + 0.4, 0), 0x2b2320, MATT); for (const e of [1, -1]) { S.put(pipe([[s * 6, y + 0.4, e * T.base / 2 - 7], [s * 6, r + 0.7, e * T.base / 2], [s * 6, y + 0.4, e * T.base / 2 + 7]], 0.36, 10, 5), 0x241f1c, MATT); S.put(box(T.wheel[1] + 1.2, 0.5, r * 2.3, s * (T.at), y + 4.4, e * T.base / 2), 0x151516, MATT); S.put(box(T.wheel[1] + 0.4, 3.4, 0.3, s * T.at, y + 0.4, e * T.base / 2 - r - 1.6), 0x131314, RUBBER); } });
  for (const e of [1, -1]) S.put(drum(0.75, T.at * 2 - 2, 0, r + 0.2, e * T.base / 2, 10), 0x2a2624, MATT); S.put(new THREE.SphereGeometry(1.9, 12, 9).translate(0, r + 0.3, -T.base / 2), 0x2a2624, MATT); S.put(rod([0, r + 0.6, -T.base / 2], [0, y + 0.6, T.base / 2 - 8], 0.5, 8), 0x55504a, CHROME); S.put(new THREE.CylinderGeometry(2.1, 2.1, 12, 14).rotateX(Math.PI / 2).translate(7.6, y + 0.9, -4), 0x4a4c4e, CHROME); S.put(pipe([[-3, y + 0.2, 10], [-7, y + 0.1, 4], [-7.4, y + 0.1, -L + 6], [-9, y - 0.2, -L + 2]], 0.55, 16, 8), 0x6a5a4a, CHROME);
}
function busShape(T, city, floors) {
  const S = new Shape(), w = T.W / 2, L = T.L / 2, y0 = T.under, H = T.H - 1, cut = (z, k, top) => ({ z, p: [[0, y0], [w * 0.96 * k, y0], [w * k, y0 + 0.8], [w * k, y0 + 8], [w * 0.985 * k, top - 2.2], [w * 0.9 * k, top - 0.5], [0, top]] });
  S.put(hull([cut(-L, 0.975, H - 0.8), cut(-L + 1.6, 1, H), cut(L - 2.4, 1, H), cut(L, 0.965, H - 1.2)]), 0xffffff, COAT);
  const row = (y, h, z0, z1, n) => S.both(s => { for (let k = 0; k < n; k++) { const l = (z1 - z0) / n, z = z0 + (k + 0.5) * l; S.put(slab(0.5, h, l - 1.2, 0.35, s * (w * 0.99 - 0.1), y, z), 0x10191d, GLASS); S.put(box(0.25, 0.25, l - 1.4, s * (w + 0.12), y - h * 0.16, z), 0xb9bdbf, CHROME); } });
  const cream = city === 'mumbai' ? 0xf1e3c2 : 0xf4f4f0; if (floors === 2) { row(19.5, 6.6, -L + 4, L - 14, 7); row(33.6, 6.4, -L + 4, L - 3, 8); S.both(s => { S.put(box(0.3, 2.2, T.L - 4, s * (w + 0.02), 26.6, 0), cream, GLOSS); S.sign('ad1', 24, 5.2, s * (w + 0.24), 26.6, -8, { side: s }); S.sign('ad2', 24, 5.2, s * (w + 0.24), 26.6, 18, { side: s }); }); }
  else { row(21.5, 7.4, -L + 4, L - 14, 8); S.both(s => { S.put(box(0.3, 1.6, T.L - 4, s * (w + 0.02), 15.6, 0), cream, GLOSS); S.sign('ad2', 24, 5.4, s * (w + 0.2), 11.6, -2, { side: s }); }); }
  // the front and the back
  const g = floors === 2 ? 19 : 20.6; S.put(slab(T.W * 0.88, 9.6, 0.6, 0.8, 0, g, L - 0.12), 0x10191d, GLASS); if (floors === 2) { S.put(slab(T.W * 0.88, 6.6, 0.6, 0.8, 0, 33.6, L - 0.25), 0x10191d, GLASS); S.put(slab(T.W * 0.8, 6, 0.6, 0.8, 0, 33.4, -L + 0.2), 0x10191d, GLASS); }
  S.sign(city === 'mumbai' ? 'route1' : 'route2', T.W * 0.78, 3.4, 0, floors === 2 ? 27.2 : 27.6, L + 0.24, { kind: [0, 0.4, 0, 2] }); S.put(slab(T.W * 0.8, floors === 2 ? 7 : 8, 0.6, 0.8, 0, floors === 2 ? 20 : 21, -L + 0.1), 0x10191d, GLASS); S.sign('vent', T.W * 0.6, 4.6, 0, y0 + 5.4, -L - 0.04, { dir: -1, kind: MATT });
  S.both(s => { S.put(slab(3.6, 2.5, 0.8, 0.6, s * w * 0.72, y0 + 4, L - 0.1), 0xfff6e0, HEAD); S.put(slab(1.4, 2.5, 0.6, 0.3, s * w * 0.9, y0 + 4, L - 0.25), 0xff8a1e, GLOSS); S.put(slab(2, 3.6, 0.6, 0.3, s * w * 0.82, y0 + 5.4, -L + 0.05), 0xc01414, TAIL); S.put(pipe([[s * w * 0.9, g + 4.6, L - 1], [s * (w + 1), g + 5, L + 0.8], [s * (w + 1.2), g + 2.6, L + 1]], 0.2, 8, 5), 0x1a1b1c); S.put(slab(1.8, 3.4, 0.6, 0.3, s * (w + 1.2), g + 1.4, L + 1), 0x1a1b1c); });
  // the door, on the left
  S.put(slab(0.6, 15, 6.4, 0.3, w * 0.985, y0 + 8.4, L - 8.4), 0x10191d, GLASS); for (const z of [L - 11.7, L - 8.4, L - 5.1]) S.put(box(0.5, 15.2, 0.45, w + 0.1, y0 + 8.4, z), 0xb9bdbf, CHROME);
  for (const e of [1, -1]) S.put(slab(T.W * 0.99, 2.2, 1.6, 0.6, 0, y0 + 1.1, e * (L - 0.3)), 0x1d1e20, PLASTIC); S.sign(city === 'mumbai' ? 'plate1' : 'plate3', 6, 1.5, 0, y0 + 1.2, L + 0.55); S.sign(city === 'mumbai' ? 'plate1' : 'plate3', 6, 1.5, 0, y0 + 1.2, -L - 0.55, { dir: -1 });
  S.both(s => { for (const e of [1, -1]) S.put(arch(T.wheel[0] + 0.8, 0.5, w - 0.16, T.wheel[0] + 0.6, e * T.base / 2, s), 0x08080a, MATT); }); under(S, T); return S;
}
// One wheel with the size 1: scaled for each vehicle
function wheelShape(far) {
  const S = new Shape(), ring = (pts, color, kind) => S.put(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), far ? 14 : 26).rotateZ(-Math.PI / 2), color, kind);
  if (far) { ring([[0.6, -0.46], [1, -0.42], [1, 0.42], [0.6, 0.46]], 0x141415, RUBBER); ring([[0.61, 0.46], [0.5, 0.3], [0, 0.46]], 0x9a9d9f, CHROME); return S.done(); }
  ring([[0.6, -0.46], [0.74, -0.5], [0.93, -0.48], [1, -0.36], [1, 0.36], [0.93, 0.48], [0.74, 0.5], [0.6, 0.46]], 0x141415, RUBBER); ring([[0.61, 0.47], [0.57, 0.34], [0.5, 0.3], [0.34, 0.36], [0.2, 0.46], [0, 0.48]], 0xb9bcbe, CHROME); ring([[0, -0.4], [0.5, -0.36], [0.61, -0.46]], 0x3a3b3c, MATT);
  for (let k = 0; k < 8; k++) S.put(new THREE.CylinderGeometry(0.075, 0.075, 0.1, 8).rotateZ(Math.PI / 2).translate(0.35, Math.sin(k / 8 * TAU) * 0.42, Math.cos(k / 8 * TAU) * 0.42), 0x1a1b1c, MATT); for (let k = 0; k < 5; k++) S.put(new THREE.CylinderGeometry(0.05, 0.05, 0.09, 6).rotateZ(Math.PI / 2).translate(0.46, Math.sin(k / 5 * TAU) * 0.15, Math.cos(k / 5 * TAU) * 0.15), 0x55585a, CHROME);
  return S.done();
}

const COATS = {
  taxi: [0x121214], scooter: [0xc8321f, 0x1f4f9c, 0x2b2c30, 0xe7e2d6, 0x1c7d74, 0x8c2f45], truck: [0xe08a1e, 0x2a6a9c, 0xb8301e, 0x2f7a4a], bus: [0xd8dde0], decker: [0xc21a1a], auto: [0xffffff],
  car: [0xe9e9e6, 0xe9e9e6, 0xb9bec2, 0x7d1a1c, 0x24466e, 0x2b2d31, 0x8c8577, 0xc94f20, 0x5c6f72], van: [0xf0eee8, 0xf0eee8, 0x9db7c4, 0x5f6b3a, 0xb9bec2],
};
export class Fleet {
  // grime: a photo of rough plaster, for uneven dirt. dust: the colour of the dirt of this town
  constructor(parent, traffic, city, { grime, dust = [0.3, 0.24, 0.16], dirty = 0.6 } = {}) {
    const map = letters(); this.o = new THREE.Object3D(); this.q = new THREE.Matrix4(); this.sets = [];
    const mat = new THREE.MeshStandardMaterial({ map, envMapIntensity: 1 });
    mat.onBeforeCompile = sh => {
      sh.vertexShader = 'attribute vec3 tone; attribute vec4 trait; attribute vec3 coat; attribute vec2 mood; varying vec3 vTone; varying vec4 vTrait; varying vec2 vMood; varying vec3 vBody;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vBody = position; vTone = mix(tone, tone * coat, trait.x); vTrait = trait; vMood = mood;');
      sh.uniforms.grime = { value: grime }; sh.uniforms.dust = { value: new THREE.Vector4(...dust, dirty) };
      sh.fragmentShader = 'varying vec3 vTone, vBody; varying vec4 vTrait; varying vec2 vMood; uniform sampler2D grime; uniform vec4 dust;\n' + sh.fragmentShader.replace('#include <color_fragment>', `diffuseColor.rgb *= vTone;
          // dust: thick along the bottom, thin higher up, more on some than on others
          float dG = texture2D(grime, vec2(vBody.z * 0.021 + vMood.y * 7.0, (vBody.y + vBody.x) * 0.027), 3.5).g * 1.65, dL = 1.0 - smoothstep(1.5, 11.0, vBody.y), dK = vTrait.w > 0.5 ? 0.1 : dust.a * (0.35 + vMood.y * 0.8) * clamp(dL * (0.3 + 0.6 * dG) + 0.1 * dG * dG, 0.0, 0.9);
          diffuseColor.rgb = mix(diffuseColor.rgb, dust.rgb, dK);`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(vTrait.y, 0.9, dK);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vTrait.z * (1.0 - dK);')
        // lacquer and glass mirror the sky and the houses
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
          float dM = (1.0 - dK) * (vTrait.x > 0.5 ? 0.045 : vTrait.y < 0.08 ? 0.12 : 0.0); material.specularColor = max(material.specularColor, vec3(dM)); material.specularColorBlended = max(material.specularColorBlended, vec3(dM));`)
        .replace('#include <emissivemap_fragment>', 'if (vTrait.w > 1.5) totalEmissiveRadiance += diffuseColor.rgb * 0.22; else if (vTrait.w > 0.5) totalEmissiveRadiance += vec3(1.0, 0.05, 0.03) * (0.12 + vMood.x * 3.2);');
    };
    mat.customProgramCacheKey = () => 'traffic';
    const make = (geo, n) => { const inst = (name, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a; }; const coat = inst('coat', 3), mood = inst('mood', 2), m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; parent.add(m); return { m, coat, mood }; };
    // the dark under every vehicle, which is also there when it is too far away for a real shadow
    const soft = canvasTex(64, 128, (g, w, h) => { const p = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = Math.min(1, Math.min(x, w - 1 - x) / 15), b = Math.min(1, Math.min(y, h - 1 - y) / 17), k = a * a * (3 - 2 * a) * b * b * (3 - 2 * b); p.data[(y * w + x) * 4 + 3] = k * 255; } g.putImageData(p, 0, 0); });
    this.dark = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x07070a, map: soft, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7 }), traffic.cars.length); this.dark.frustumCulled = false; this.dark.renderOrder = 5; this.dark.count = 0; this.dark.instanceMatrix.setUsage(THREE.DynamicDrawUsage); parent.add(this.dark);
    let wheels = 0;
    for (const kind of Object.keys(VEHICLES)) { const list = traffic.cars.map((c, i) => i).filter(i => traffic.cars[i].kind === kind); if (!list.length) continue; const paints = COATS[kind].map(c => new THREE.Color(c)); if (kind === 'bus' && city !== 'mumbai') paints[0].set(0xb3261e); this.sets.push({ list, paint: list.map(i => paints[Math.floor(traffic.cars[i].paint * paints.length) % paints.length]), ...make(MAKE[kind](VEHICLES[kind], city).done(), list.length) }); wheels += list.length * (kind === 'scooter' ? 2 : kind === 'auto' ? 3 : 4); }
    this.wheels = [false, true].map(far => { const w = make(wheelShape(far), wheels); w.coat.array.fill(1); w.coat.needsUpdate = true; w.m.castShadow = false; return w; });
    // only what stands near you throws a shadow: those come first in the list
    for (const s of this.sets) { s.near = 0; s.all = 0; s.m.onBeforeShadow = () => { s.m.count = s.near; }; s.m.onAfterShadow = () => { s.m.count = s.all; }; }
  }
  draw(traffic, camera) {
    const o = this.o, e = camera.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1, fx = -e[8] / l, fz = -e[10] / l, cx = camera.position.x, cz = camera.position.z, tilt = Math.abs(e[9]) > 0.5, dark = this.dark, wide2 = Math.tan(camera.fov * Math.PI / 360) * camera.aspect * 1.12, w = [0, 0]; let spots = 0;
    for (const s of this.sets) {
      let n = 0; s.near = 0;
      for (const close of [true, false]) {
        s.list.forEach((i, k) => {
          const c = traffic.cars[i], T = c.T, dx = c.x - cx, dz = c.z - cz, dd = dx * dx + dz * dz, by = dd < (90 + T.L / 2) ** 2; if (by !== close) return;
          const f = dx * fx + dz * fz; if (!by && !tilt && (f < -T.L || Math.abs(dx * fz - dz * fx) > Math.max(0, f) * wide2 + T.L)) return;
          const bob = c.v > 1 ? Math.sin(c.run * 0.31 + c.seed * 9) * 0.05 + Math.sin(traffic.t * 21 + c.seed * 40) * 0.025 : Math.sin(traffic.t * 34 + c.seed * 40) * 0.035, dive = c.brake && c.v > 1 ? 0.008 : 0;
          o.rotation.set(dive, c.h, c.kind === 'scooter' ? -c.steer * 0.35 : 0, 'YXZ'); o.position.set(c.x, bob, c.z); o.scale.setScalar(1); o.updateMatrix(); s.m.setMatrixAt(n, o.matrix); s.paint[k].toArray(s.coat.array, n * 3); s.mood.setXY(n, c.brake ? 1 : 0, c.seed); n++;
          if (dd > 360000) return; o.rotation.set(0, c.h, 0); o.position.set(c.x, 0.05, c.z); o.scale.set(T.W + (c.kind === 'scooter' ? 0 : 5), 1, T.L + 5); o.updateMatrix(); dark.setMatrixAt(spots++, o.matrix);
          const far = dd > 14400 ? 1 : 0, [r, wide] = T.wheel, put = (side, f2, steer) => { o.position.set(c.x + c.sin * f2 + c.cos * side, r, c.z + c.cos * f2 - c.sin * side); const roll = c.run / r % TAU, turned = side < 0; o.rotation.set(turned ? -roll : roll, c.h + steer + (turned ? Math.PI : 0), 0, 'YXZ'); o.scale.set(wide, r, r); o.updateMatrix(); this.wheels[far].m.setMatrixAt(w[far]++, o.matrix); };
          for (const e2 of [1, -1]) { if (!T.at || (c.kind === 'auto' && e2 > 0)) put(0, e2 * T.base / 2, e2 > 0 ? c.steer : 0); else for (const a of [1, -1]) put(a * (c.kind === 'truck' ? T.at : T.W / 2 + 0.36 - wide / 2), e2 * T.base / 2, e2 > 0 ? c.steer : 0); }
        });
        if (close) s.near = n;
      }
      s.all = s.m.count = n; s.m.instanceMatrix.needsUpdate = s.coat.needsUpdate = s.mood.needsUpdate = true;
    }
    dark.count = spots; dark.instanceMatrix.needsUpdate = true;
    this.wheels.forEach((q, i) => { q.m.count = w[i]; q.m.instanceMatrix.needsUpdate = true; });
  }
}
