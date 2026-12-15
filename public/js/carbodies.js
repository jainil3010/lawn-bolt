// The four cars, part by part. Each builder returns:
//   body     { geo, livery, reach }: the painted shell (reach = heights between which mud fades out)
//   painted  shapes in the player's colour without decals
//   parts    { material name: [shapes] }, materials are in carkit.js
//   axles    shapes that stay level with the wheels
//   wheels   [x, axle height, z, steers, driven, shape list]
//   plus where the lamps, brake lights, flames and antenna go, and how soft the springs are
import * as THREE from 'three';
import { V3, box, slab, rod, pipe, spin, drum, plateOf, shock, post, bodyshell, liveryFor, words, roundel, wheel } from './carkit.js';

const bag = () => new Proxy({}, { get: (t, k) => (t[k] ||= []) });
const INK = '#0c0e11', CREAM = '#efeadd';
const arm = (b, x, y, z, inner, r = 0.045) => {                     // wishbone, hub and drive shaft for one wheel
  const s = Math.sign(x), o = Math.abs(x);
  b.dark.push(rod([inner * s, y - 0.06, z + 0.32], [o * 0.8 * s, y - 0.1, z], r), rod([inner * s, y - 0.06, z - 0.32], [o * 0.8 * s, y - 0.1, z], r), box(0.1, 0.4, 0.17, o * 0.82 * s, y + 0.03, z));
  b.blue.push(rod([inner * 1.15 * s, y + 0.26, z + 0.05], [o * 0.8 * s, y + 0.16, z], 0.026)); b.steel.push(rod([inner * 0.8 * s, y + 0.06, z], [o * 0.88 * s, y, z], 0.034));
};
// a curved wing with end plates, across the car at (y, z)
const aero = (b, span, chord, y, z, tilt = 0.14, plate = 0.4) => {
  const f = new THREE.Shape(); f.moveTo(0, 0); f.bezierCurveTo(chord * 0.15, chord * 0.13, chord * 0.62, chord * 0.12, chord, -chord * 0.12); f.bezierCurveTo(chord * 0.62, chord * 0.03, chord * 0.2, chord * 0.01, 0, 0);
  const g = new THREE.ExtrudeGeometry(f, { depth: span, bevelEnabled: false, curveSegments: 14 }).rotateY(-Math.PI / 2).rotateX(tilt).translate(span / 2, y, z), e = [];
  for (const s of [1, -1]) e.push(plateOf([[-0.12, -plate * 0.7], [chord + 0.04, -plate * 0.8], [chord + 0.06, plate * 0.3], [chord * 0.2, plate * 0.75], [-0.12, plate * 0.6]], 0.035, 0.01).rotateY(-Math.PI / 2).translate(s * span / 2 + 0.018, y + 0.02, z));
  return { foil: g, ends: e };
};
const wires = b => { b.red.push(pipe([[0.1, 0.95, -1.9], [0.32, 1.12, -1.7], [0.3, 0.95, -1.2]], 0.03, 14)); b.blue.push(pipe([[0.0, 0.95, -1.92], [0.18, 1.2, -1.75], [0.22, 0.95, -1.2]], 0.03, 14)); b.gold.push(pipe([[-0.1, 0.95, -1.9], [0.04, 1.14, -1.76], [0.12, 0.95, -1.2]], 0.03, 14)); };

function skipper() {
  const b = bag(), ax = bag(), painted = [];
  const S = bodyshell([
    [-2.02, 0.34, 0.33, 1.12, 0.2, 1.36, 0.03], [-1.6, 0.46, 0.46, 1.17, 0.25, 1.56, 0.04], [-1.0, 0.63, 0.61, 1.19, 0.33, 1.84, 0.05], [-0.4, 0.71, 0.68, 1.17, 0.39, 2.04, 0.06], [0.1, 0.72, 0.69, 1.15, 0.41, 2.0, 0.07],
    [0.72, 0.67, 0.64, 1.1, 0.43, 1.5, 0.06], [1.0, 0.6, 0.57, 1.06, 0.41, 1.37, 0.05], [1.5, 0.46, 0.45, 1.0, 0.33, 1.22, 0.04], [1.95, 0.31, 0.3, 0.94, 0.22, 1.06, 0.03], [2.24, 0.18, 0.17, 0.88, 0.12, 0.95, 0.015],
  ], { sill: 0.7, nz: 90 });
  const livery = liveryFor(S, 1024, P => {
    for (const s of [1, -1]) {
      P.fill(P.side(s, [[2.24, 0.7], [2.24, 0.84], [0.6, 0.9], [-2.02, 1.04], [-2.02, 0.7]]), INK);
      P.fill(P.side(s, [[2.24, 0.84], [2.24, 0.87], [0.6, 0.95], [-2.02, 1.1], [-2.02, 1.05], [0.6, 0.91]]), CREAM);
      P.window(P.glass(s, [[0.58, 0.08], [0.16, 0.9], [-0.34, 0.92], [-0.86, 0.3], [-0.8, 0.06]]));
      P.gap(P.glass(s, [[-0.95, 0], [-1.0, 1]])); P.gap(P.glass(s, [[0.78, 0], [0.74, 1]]));
      P.decal(s, -1.42, 1.36, 0.55, 0.2, words('7', CREAM));
      for (let k = 0; k < 4; k++) P.gap(P.glass(s, [[-1.12 - k * 0.11, 0.35], [-1.17 - k * 0.11, 0.85]]), 5);
      P.decal(s, 1.36, 1.0, 0.62, 0.12, words('OHMBRE', CREAM)); P.decal(s, 0.3, 0.8, 0.85, 0.13, words('LAWN BOLT', '#ffd257')); P.decal(s, -0.95, 0.83, 0.7, 0.14, words('ZAPCELL', CREAM));
    }
    P.window(P.top([[-0.9, 0.7], [-0.86, 0.16], [0.86, 0.16], [0.9, 0.7]]));
    for (const x of [0.42, -0.42]) P.fill(P.top([[x - 0.16, 2.24], [x - 0.16, 0.78], [x + 0.16, 0.78], [x + 0.16, 2.24]]), CREAM);
    for (const x of [0.42, -0.42]) P.fill(P.top([[x - 0.16, 0.1], [x - 0.16, -2.02], [x + 0.16, -2.02], [x + 0.16, 0.1]]), CREAM);
    P.gap(P.top([[-1, 0.76], [1, 0.76]])); for (let k = 0; k < 5; k++) P.gap(P.top([[-0.7, -1.2 - k * 0.1], [0.7, -1.2 - k * 0.1]]), 7);
  });
  b.cap.push(S.cap(false), S.cap(true));
  // chassis
  b.carbon.push(slab(1.3, 0.07, 3.7, 0.28, 0, 0.5, 0), box(0.95, 0.16, 2.6, 0, 0.62, 0));
  for (const s of [1, -1]) {
    b.dark.push(slab(0.3, 0.2, 1.75, 0.09, 0.8 * s, 0.62, -0.05), pipe([[0.6 * s, 0.56, 1.0], [0.99 * s, 0.6, 0.65], [0.99 * s, 0.6, -0.75], [0.6 * s, 0.56, -1.05]], 0.05));
    b.dark.push(slab(0.22, 0.2, 0.7, 0.05, 0.78 * s, 0.8, -0.1));
  }
  b.blue.push(slab(0.2, 0.1, 0.46, 0.03, 0.78, 0.94, -0.1)); b.metal.push(box(0.16, 0.02, 0.3, 0.78, 1.0, -0.1));                    // speed controller with a heat sink
  b.dark.push(pipe([[-0.72, 0.52, 2.12], [-0.46, 0.58, 2.46], [0.46, 0.58, 2.46], [0.72, 0.52, 2.12]], 0.075, 24), slab(1.2, 0.07, 0.5, 0.16, 0, 0.5, 2.1), slab(0.52, 0.44, 0.62, 0.1, 0, 0.78, -1.76), slab(0.46, 0.34, 0.5, 0.1, 0, 0.74, 1.56));
  for (const x of [0.42, -0.42]) b.dark.push(rod([x, 0.5, 2.0], [x * 0.7, 0.95, 2.02], 0.04));
  // motor, with a heat sink, end bell and wires
  b.metal.push(drum(0.235, 0.6, 0.2, 0.9, -2.08)); for (let k = 0; k < 7; k++) b.blue.push(drum(0.3, 0.028, 0.04 + k * 0.06, 0.9, -2.08));
  b.dark.push(drum(0.22, 0.12, 0.54, 0.9, -2.08)); b.gold.push(drum(0.07, 0.09, 0.63, 0.9, -2.08, 14)); wires(b);
  // carbon shock towers and dampers
  for (const [z, h] of [[1.42, 1.5], [-1.42, 1.68]]) b.carbon.push(plateOf([[-0.28, 0.62], [0.28, 0.62], [0.66, h - 0.16], [0.6, h], [0.4, h - 0.06], [0.16, h - 0.22], [-0.16, h - 0.22], [-0.4, h - 0.06], [-0.6, h], [-0.66, h - 0.16]], 0.06).translate(0, 0, z - 0.03));
  for (const s of [1, -1]) { shock(b, [0.56 * s, 1.42, 1.56], [0.92 * s, 0.6, 1.56], 0.9); shock(b, [0.56 * s, 1.6, -1.28], [0.95 * s, 0.64, -1.28], 1.05); }
  post(b, 0, 1.28, 1.66); post(b, 0.2, 1.74, -1.26); post(b, -0.2, 1.74, -1.26);
  // wing
  const w = aero(b, 2.1, 0.86, 2.28, -2.5, 0.2, 0.42); painted.push(w.foil); b.white.push(...w.ends); b.dark.push(slab(1.96, 0.16, 0.04, 0.015, 0, 2.36, -2.46));
  for (const s of [1, -1]) b.dark.push(rod([0.24 * s, 1.0, -1.72], [0.32 * s, 2.3, -2.14], 0.042), rod([0.28 * s, 1.42, -1.46], [0.3 * s, 2.1, -2.06], 0.03));
  for (const [x, z] of [[1.22, 1.45], [1.24, -1.45]]) for (const s of [1, -1]) arm(ax, x * s, z > 0 ? 0.6 : 0.68, z, 0.28);
  const front = wheel({ r: 0.6, w: 0.4, rim: 0.66, tread: 'rib', style: 'dish' }), rear = wheel({ r: 0.68, w: 0.62, rim: 0.62, tread: 'spike', style: 'dish' });
  return {
    body: { geo: S.geo, livery, reach: [0.75, 1.7] }, painted, parts: b, axles: ax,
    wheels: [[1.22, 0.6, 1.45, 1, 0, front], [-1.22, 0.6, 1.45, 1, 0, front], [1.26, 0.68, -1.45, 0, 1, rear], [-1.26, 0.68, -1.45, 0, 1, rear]],
    lamps: [[0.15, 0.98, 2.22, 0.085], [-0.15, 0.98, 2.22, 0.085]], brakes: [[0, 1.2, -2.05, 0.5, 0.06]], flames: [[0.3, 0.9, -2.4], [-0.3, 0.9, -2.4]], whip: [-0.34, 1.2, -0.95], tagY: 4.2,
    ride: { lean: 0.1, dive: 0.06, spring: 260, damp: 15, travel: 0.25, rough: 0.9 },
  };
}

function razor() {
  const b = bag(), ax = bag(), painted = [];
  const FW = { z: 1.36, y: 0.5, r: 0.57, inner: 0.64 }, RW = { z: -1.36, y: 0.52, r: 0.59, inner: 0.6 };
  const S = bodyshell([
    [-2.28, 1.0, 0.98, 0.82, 0.84, 0.98, 0.02], [-2.1, 1.06, 1.05, 0.88, 0.82, 1.0, 0.03], [-1.75, 1.1, 1.12, 0.97, 0.72, 1.02, 0.05], [-1.36, 1.11, 1.15, 1.02, 0.64, 1.16, 0.06], [-0.95, 1.09, 1.1, 0.98, 0.6, 1.36, 0.06], [-0.45, 1.06, 1.04, 0.92, 0.59, 1.5, 0.06],
    [0.0, 1.05, 1.02, 0.89, 0.6, 1.49, 0.06], [0.3, 1.05, 1.02, 0.88, 0.63, 1.36, 0.07], [0.86, 1.07, 1.06, 0.88, 0.72, 0.98, 0.08], [1.05, 1.09, 1.09, 0.89, 0.76, 0.9, 0.08], [1.36, 1.1, 1.12, 0.9, 0.78, 0.82, 0.07], [1.72, 1.08, 1.08, 0.82, 0.76, 0.75, 0.06], [2.05, 1.0, 0.98, 0.66, 0.72, 0.65, 0.04], [2.28, 0.84, 0.8, 0.46, 0.62, 0.5, 0.02],
  ], { sill: 0.25, arches: [FW, RW], nz: 80, bulge: 0.02 });
  const livery = liveryFor(S, 1536, P => {
    P.fill(P.top([[-0.36, 2.28], [-0.22, 0.86], [0.22, 0.86], [0.36, 2.28]]), CREAM); P.fill(P.top([[-0.22, 0.0], [-0.2, -2.28], [0.2, -2.28], [0.22, 0.0]]), CREAM);
    P.fill(P.top([[0.27, 2.28], [0.15, 0.86], [0.11, 0.86], [0.2, 2.28]]), '#d8261c'); P.fill(P.top([[-0.27, 2.28], [-0.15, 0.86], [-0.11, 0.86], [-0.2, 2.28]]), '#d8261c');
    P.window(P.top([[-0.96, 0.84], [-0.94, 0.12], [0.94, 0.12], [0.96, 0.84]])); P.window(P.top([[-0.9, -0.62], [-0.86, -1.42], [0.86, -1.42], [0.9, -0.62]]));
    P.roof(0, 0.69, 1.0, 0.13, 0.7, words('RAZOR', CREAM, { back: '#b01b14' }), true); P.roof(0, 1.5, 0.34, 0.34, 0.78, roundel('9'));
    for (let k = 0; k < 6; k++) P.gap(P.top([[-0.7, -0.74 - k * 0.12], [0.7, -0.74 - k * 0.12]]), 5);
    P.gap(P.top([[-0.9, 0.9], [-0.86, 1.9], [0.86, 1.9], [0.9, 0.9]]), 3); P.gap(P.top([[-1, -1.5], [1, -1.5]]), 3);
    for (const s of [1, -1]) {
      P.fill(P.side(s, [[2.28, 0.25], [2.28, 0.34], [0, 0.4], [-2.28, 0.56], [-2.28, 0.25]]), INK); P.fill(P.side(s, [[2.28, 0.34], [2.28, 0.37], [0, 0.45], [-2.28, 0.62], [-2.28, 0.57], [0, 0.41]]), '#d8261c');
      P.window(P.glass(s, [[0.78, 0.08], [0.16, 0.9], [-0.02, 0.92], [-0.02, 0.08]])); P.window(P.glass(s, [[-0.1, 0.08], [-0.1, 0.92], [-0.5, 0.92], [-1.1, 0.4], [-1.06, 0.1]]));
      P.gap([...P.side(s, [[0.62, 0.3], [0.7, 0.6], [0.68, 0.86]]), ...P.glass(s, [[0.82, 0]])]); P.gap([...P.side(s, [[-0.52, 0.3], [-0.5, 0.88]]), ...P.glass(s, [[-0.5, 0], [-0.46, 0.95]])]); P.gap(P.side(s, [[0.62, 0.3], [-0.52, 0.3]]));
      P.fill(P.side(s, [[-0.3, 0.76], [-0.3, 0.8], [-0.46, 0.8], [-0.46, 0.76]]), INK);
      P.window([...P.glass(s, [[1.72, 0.1], [1.98, 0.15], [2.16, 0.4], [2.12, 0.95], [1.82, 0.95]])]);                        // headlamp unit
      P.decal(s, 0.1, 0.63, 0.36, 0.36, roundel('9')); P.decal(s, -0.31, 0.5, 0.34, 0.09, words('GRIPPO', CREAM)); P.decal(s, 0.47, 0.5, 0.3, 0.08, words('TORQUEY', CREAM)); P.decal(s, 0.1, 0.35, 0.9, 0.09, words('OHMBRE', '#ffd257'));
      P.decal(s, -2.1, 0.74, 0.3, 0.08, words('ZAPCELL', INK)); P.decal(s, 2.06, 0.42, 0.26, 0.08, words('LAWN BOLT', CREAM));
      P.window(P.side(s, [[-0.62, 0.5], [-0.66, 0.7], [-0.72, 0.7], [-0.7, 0.5]]));
    }
  });
  b.cap.push(S.cap(false), S.cap(true));
  for (const a of [FW, RW]) for (const s of [1, -1]) painted.push(S.lip(a, s, 0.02, 0.05));
  // carbon underbody: floor, splitter, skirts, diffuser
  b.carbon.push(slab(1.5, 0.05, 4.0, 0.2, 0, 0.2, 0), slab(2.1, 0.04, 0.62, 0.22, 0, 0.23, 2.12)); for (const s of [1, -1]) { b.carbon.push(slab(0.2, 0.04, 1.36, 0.05, 1.07 * s, 0.22, 0)); b.carbon.push(box(0.03, 0.16, 0.34, 1.0 * s, 0.3, 2.2)); b.metal.push(rod([0.5 * s, 0.24, 2.34], [0.46 * s, 0.42, 2.2], 0.014)); }
  b.carbon.push(box(1.7, 0.035, 0.62, 0, 0.36, -2.14, 0.32)); for (const x of [-0.72, -0.36, 0, 0.36, 0.72]) b.carbon.push(box(0.03, 0.2, 0.6, x, 0.32, -2.16));
  b.dark.push(slab(1.1, 0.14, 0.06, 0.02, 0, 0.36, 2.27), slab(1.5, 0.22, 0.04, 0.03, 0, 0.66, -2.28)); for (let k = 0; k < 4; k++) b.steel.push(box(1.0, 0.012, 0.02, 0, 0.31 + k * 0.033, 2.305));
  for (const s of [1, -1]) { b.dark.push(slab(0.2, 0.1, 0.14, 0.04, 1.02 * s, 1.0, 0.62), rod([0.86 * s, 0.94, 0.66], [0.98 * s, 0.98, 0.64], 0.02)); b.chrome.push(box(0.15, 0.07, 0.012, 1.02 * s, 1.0, 0.55)); }
  // swan-neck rear wing
  const w = aero(b, 2.04, 0.52, 1.62, -2.36, 0.2, 0.26); b.carbon.push(w.foil, ...w.ends); for (const s of [1, -1]) b.dark.push(plateOf([[-0.05, 0.96], [0.14, 0.96], [0.1, 1.5], [-0.16, 1.74], [-0.3, 1.7], [-0.12, 1.5]], 0.035).rotateY(-Math.PI / 2).translate(0.5 * s, 0, -1.94));
  post(b, 0.42, 0.86, 1.62); post(b, -0.42, 0.86, 1.62); post(b, 0.5, 1.08, -1.72); post(b, -0.5, 1.08, -1.72);
  for (const z of [1.36, -1.36]) for (const s of [1, -1]) { arm(ax, 0.9 * s, 0.5, z, 0.2, 0.035); shock(b, [0.32 * s, 0.8, z - 0.1], [0.58 * s, 0.36, z - 0.1], 0.55); }
  const front = wheel({ r: 0.5, w: 0.42, rim: 0.72, tread: 'slick', style: 'spoke', name: 'GRIPPO  SOFT', nameColor: '#f3c433' }), rear = wheel({ r: 0.52, w: 0.48, rim: 0.7, tread: 'slick', style: 'spoke', name: 'GRIPPO  SOFT', nameColor: '#f3c433' });
  return {
    body: { geo: S.geo, livery, reach: [0.3, 1.1] }, painted, parts: b, axles: ax,
    wheels: [[0.88, 0.5, 1.36, 1, 1, front], [-0.88, 0.5, 1.36, 1, 1, front], [0.87, 0.52, -1.36, 0, 1, rear], [-0.87, 0.52, -1.36, 0, 1, rear]],
    lamps: [0.88, -0.88, 0.8, -0.8].map((x, i) => [x, i < 2 ? 0.76 : 0.71, i < 2 ? 1.93 : 2.04, i < 2 ? 0.075 : 0.06]), brakes: [[0.72, 0.8, -2.3, 0.46, 0.06], [-0.72, 0.8, -2.3, 0.46, 0.06]], flames: [[0.3, 0.45, -2.35], [-0.3, 0.45, -2.35]], whip: [-0.42, 1.36, -0.5], tagY: 3.4,
    ride: { lean: 0.045, dive: 0.035, spring: 420, damp: 24, travel: 0.1, rough: 0.5 },
  };
}

function rooster() {
  const b = bag(), ax = bag(), painted = [];
  const FW = { z: 1.32, y: 0.58, r: 0.64, inner: 0.7 }, RW = { z: -1.32, y: 0.58, r: 0.64, inner: 0.7 };
  const S = bodyshell([
    [-2.08, 0.98, 0.98, 1.0, 0.8, 1.08, 0.02], [-1.98, 1.02, 1.02, 1.08, 0.78, 1.2, 0.03], [-1.62, 1.04, 1.04, 1.12, 0.72, 1.84, 0.05], [-1.4, 1.05, 1.05, 1.13, 0.72, 1.93, 0.06], [-0.7, 1.05, 1.04, 1.12, 0.73, 1.97, 0.06], [0.05, 1.05, 1.03, 1.1, 0.74, 1.93, 0.06],
    [0.2, 1.05, 1.03, 1.09, 0.75, 1.86, 0.06], [0.78, 1.05, 1.03, 1.07, 0.82, 1.2, 0.07], [0.92, 1.05, 1.03, 1.06, 0.86, 1.13, 0.07], [1.5, 1.04, 1.02, 1.0, 0.88, 1.05, 0.06], [1.95, 1.0, 0.97, 0.9, 0.84, 0.95, 0.04], [2.12, 0.94, 0.92, 0.82, 0.8, 0.86, 0.02],
  ], { sill: 0.34, arches: [FW, RW], nz: 80, bulge: 0.035, soft: 0.04, edge: 0.08 });
  const livery = liveryFor(S, 1536, P => {
    P.window(P.top([[-0.94, 0.8], [-0.92, 0.2], [0.92, 0.2], [0.94, 0.8]])); P.window(P.top([[-0.88, -1.66], [-0.86, -1.94], [0.86, -1.94], [0.88, -1.66]]));
    P.roof(0, 0.71, 1.2, 0.12, 0.8, words('ROOSTER', INK, { back: '#f2c12e' }), true); P.roof(0, -0.66, 0.8, 0.8, 0.73, roundel('22'));
    P.gap(P.top([[-0.92, 0.9], [-0.9, 1.96], [0.9, 1.96], [0.92, 0.9]]), 3); P.gap(P.top([[-0.98, -1.6], [0.98, -1.6]]), 3);
    for (const x of [0.5, -0.5]) for (let k = 0; k < 4; k++) P.gap(P.top([[x - 0.14, 1.05 + k * 0.07], [x + 0.14, 1.05 + k * 0.07]]), 5);
    for (const s of [1, -1]) {
      P.fill(P.side(s, [[2.12, 0.34], [2.12, 0.6], [0.5, 0.56], [-0.2, 0.74], [-0.9, 1.12], [-2.08, 1.08], [-2.08, 0.34]]), CREAM);                  // white tail sweeping up
      P.fill(P.side(s, [[2.12, 0.6], [2.12, 0.67], [0.5, 0.63], [-0.24, 0.82], [-0.76, 1.12], [-0.9, 1.12], [-0.2, 0.75], [0.5, 0.57]]), '#f2c12e'); P.fill(P.side(s, [[2.12, 0.34], [2.12, 0.4], [-2.08, 0.4], [-2.08, 0.34]]), INK);
      P.window(P.glass(s, [[0.72, 0.1], [0.24, 0.9], [-0.28, 0.92], [-0.3, 0.1]])); P.window(P.glass(s, [[-0.4, 0.1], [-0.38, 0.92], [-1.1, 0.92], [-1.12, 0.1]])); P.window(P.glass(s, [[-1.22, 0.12], [-1.2, 0.9], [-1.46, 0.86], [-1.62, 0.16]]));
      P.gap([...P.side(s, [[0.56, 0.42], [0.62, 0.7], [0.62, 1.04]]), ...P.glass(s, [[0.76, 0]])]); P.gap([...P.side(s, [[-0.36, 0.42], [-0.35, 1.1]]), ...P.glass(s, [[-0.35, 1]])]); P.gap([...P.side(s, [[-0.64, 0.5], [-1.0, 1.1]]), ...P.glass(s, [[-1.16, 0.1], [-1.15, 0.95]])]); P.gap(P.side(s, [[0.56, 0.42], [-0.6, 0.42]]));
      P.fill(P.side(s, [[-0.14, 0.94], [-0.14, 0.99], [-0.3, 0.99], [-0.3, 0.94]]), INK);
      P.decal(s, 0.16, 0.86, 0.46, 0.46, roundel('22')); P.decal(s, -0.5, 0.52, 0.42, 0.12, words('MUDLARK', '#c2221a')); P.decal(s, 0.3, 0.5, 0.4, 0.1, words('GRITWORKS', INK)); P.decal(s, -1.84, 0.98, 0.34, 0.09, words('TORQUEY', INK)); P.decal(s, 1.95, 0.78, 0.26, 0.08, words('ZAPCELL', CREAM));
    }
  });
  b.cap.push(S.cap(false)); painted.push(S.cap(true));
  for (const a of [FW, RW]) for (const s of [1, -1]) painted.push(S.lip(a, s, 0.12, 0.13));                                  // wide rally arches
  // bumpers, grille, lamps, light pod
  painted.push(slab(1.9, 0.3, 0.24, 0.09, 0, 0.5, 2.12), slab(1.92, 0.3, 0.2, 0.08, 0, 0.52, -2.1)); b.dark.push(slab(1.2, 0.13, 0.08, 0.03, 0, 0.47, 2.22), slab(1.26, 0.2, 0.05, 0.03, 0, 0.77, 2.12), slab(1.5, 0.05, 0.5, 0.1, 0, 0.31, 2.06)); for (let k = 0; k < 4; k++) b.steel.push(box(1.16, 0.014, 0.02, 0, 0.71 + k * 0.04, 2.15));
  const lamp = (x, y, z, r) => { b.dark.push(new THREE.CylinderGeometry(r * 1.12, r * 0.7, r * 0.9, 20).rotateX(Math.PI / 2).translate(x, y, z)); b.chrome.push(new THREE.TorusGeometry(r * 1.08, r * 0.1, 8, 24).translate(x, y, z + r * 0.45)); };
  for (const x of [-0.6, -0.2, 0.2, 0.6]) lamp(x, 1.24, 1.82, 0.17); b.dark.push(slab(1.5, 0.05, 0.12, 0.02, 0, 1.05, 1.78)); for (const s of [1, -1]) { b.dark.push(slab(0.36, 0.2, 0.05, 0.05, 0.72 * s, 0.77, 2.1)); lamp(0.78 * s, 0.77, 2.1, 0.075); lamp(0.62 * s, 0.77, 2.1, 0.06); }
  // roof scoop and spoiler, mirrors, mud flaps, exhaust, tow loop
  b.dark.push(slab(0.4, 0.12, 0.34, 0.08, 0, 2.06, -0.1)); b.cap.push(box(0.3, 0.07, 0.02, 0, 2.07, 0.07)); const w = aero(b, 1.56, 0.4, 2.06, -1.98, -0.1, 0.16); painted.push(w.foil, ...w.ends); for (const s of [1, -1]) b.dark.push(box(0.05, 0.14, 0.2, 0.5 * s, 1.97, -1.74));
  for (const s of [1, -1]) { b.dark.push(slab(0.22, 0.15, 0.1, 0.04, 1.08 * s, 1.24, 0.66), rod([0.88 * s, 1.15, 0.7], [1.04 * s, 1.21, 0.67], 0.022)); b.chrome.push(box(0.17, 0.11, 0.012, 1.08 * s, 1.24, 0.605)); b.red.push(box(0.46, 0.5, 0.025, 0.86 * s, 0.4, -2.04, -0.08), box(0.42, 0.36, 0.025, 0.86 * s, 0.36, 0.56, -0.08)); }
  b.chrome.push(new THREE.CylinderGeometry(0.085, 0.085, 0.4, 20, 1, true).rotateX(Math.PI / 2).translate(-0.6, 0.32, -2.2)); b.cap.push(new THREE.CylinderGeometry(0.075, 0.075, 0.36, 16).rotateX(Math.PI / 2).translate(-0.6, 0.32, -2.2)); b.red.push(new THREE.TorusGeometry(0.07, 0.022, 8, 18).rotateY(Math.PI / 2).translate(0.5, 0.34, 2.3));
  b.dark.push(slab(1.4, 0.1, 3.9, 0.2, 0, 0.28, 0)); b.metal.push(slab(0.9, 0.05, 0.7, 0.1, 0, 0.26, 1.7)); post(b, 0.5, 1.16, 1.36); post(b, -0.5, 1.16, 1.36); post(b, 0.46, 2.0, -1.3); post(b, -0.46, 2.0, -1.3);
  for (const z of [1.32, -1.32]) for (const s of [1, -1]) { arm(ax, 0.92 * s, 0.56, z, 0.22, 0.04); shock(b, [0.38 * s, 1.0, z - 0.12], [0.62 * s, 0.42, z - 0.12], 0.75); }
  const tyre = wheel({ r: 0.57, w: 0.42, rim: 0.66, tread: 'rally', style: 'fat', name: 'MUDLARK' });
  return {
    body: { geo: S.geo, livery, reach: [0.4, 1.6] }, painted, parts: b, axles: ax,
    wheels: [[0.92, 0.57, 1.32, 1, 1, tyre], [-0.92, 0.57, 1.32, 1, 1, tyre], [0.92, 0.57, -1.32, 0, 1, tyre], [-0.92, 0.57, -1.32, 0, 1, tyre]],
    lamps: [...[-0.6, -0.2, 0.2, 0.6].map(x => [x, 1.24, 1.9, 0.15]), [0.78, 0.77, 2.135, 0.06], [-0.78, 0.77, 2.135, 0.06]], brakes: [[0.86, 0.86, -2.1, 0.18, 0.26], [-0.86, 0.86, -2.1, 0.18, 0.26]], flames: [[-0.6, 0.32, -2.4], [0.6, 0.32, -2.4]], whip: [0.3, 1.98, -1.15], tagY: 3.9,
    ride: { lean: 0.1, dive: 0.065, spring: 230, damp: 13, travel: 0.17, rough: 0.8 },
  };
}

function boulder() {
  const b = bag(), ax = bag(), painted = [];
  const FW = { z: 1.42, y: 1.16, r: 0.86, inner: 0.7 }, RW = { z: -1.42, y: 1.16, r: 0.86, inner: 0.7 };
  const S = bodyshell([
    [-2.3, 0.9, 0.9, 1.95, 0.84, 2.06, 0.01], [-2.2, 0.92, 0.92, 2.0, 0.84, 2.1, 0.01], [-1.4, 0.93, 0.93, 2.02, 0.85, 2.12, 0.01], [-0.62, 0.93, 0.93, 2.02, 0.84, 2.14, 0.01], [-0.5, 0.93, 0.93, 2.02, 0.7, 2.74, 0.05], [-0.3, 0.93, 0.93, 2.02, 0.68, 2.83, 0.05], [0.2, 0.93, 0.93, 2.01, 0.68, 2.82, 0.06],
    [0.34, 0.93, 0.93, 2.01, 0.7, 2.74, 0.06], [0.82, 0.93, 0.93, 2.0, 0.78, 2.16, 0.06], [0.94, 0.93, 0.93, 1.99, 0.8, 2.11, 0.07], [1.6, 0.93, 0.92, 1.95, 0.8, 2.05, 0.08], [2.1, 0.91, 0.9, 1.88, 0.78, 1.97, 0.05], [2.24, 0.86, 0.86, 1.8, 0.75, 1.88, 0.02],
  ], { sill: 1.36, arches: [FW, RW], nz: 80, bulge: 0.02, soft: 0.04, edge: 0.07 });
  const livery = liveryFor(S, 1536, P => {
    P.window(P.top([[-0.94, 0.84], [-0.93, 0.36], [0.93, 0.36], [0.94, 0.84]])); P.window(P.top([[-0.9, -0.5], [-0.9, -0.6], [0.9, -0.6], [0.9, -0.5]])); P.fill(P.top([[-0.88, -0.66], [-0.88, -2.24], [0.88, -2.24], [0.88, -0.66]]), '#141517');
    for (let k = 0; k < 9; k++) P.gap(P.top([[-0.82, -0.78 - k * 0.165], [0.82, -0.78 - k * 0.165]]), 6);
    P.gap(P.top([[-0.94, 0.92], [-0.92, 2.1], [0.92, 2.1], [0.94, 0.92]]), 3); P.roof(0, 0.75, 1.3, 0.11, 0.78, words('BOULDER', '#f2c12e', { back: INK }), true);
    const flame = (s, z0) => { const f = [[2.24, 1.36]]; [[2.24, 1.76], [1.3, 1.9], [1.62, 1.7], [0.62, 1.84], [1.06, 1.64], [0.1, 1.72], [0.7, 1.52], [-0.3, 1.5], [0.5, 1.36]].forEach(p => f.push(p)); P.fill(P.side(s, f), z0); };
    for (const s of [1, -1]) {
      P.fill(P.side(s, [[2.24, 1.36], [2.24, 1.42], [-2.3, 1.42], [-2.3, 1.36]]), INK); flame(s, CREAM);
      const inner = [[2.24, 1.36], [2.24, 1.66], [1.46, 1.8], [1.7, 1.64], [0.86, 1.75], [1.2, 1.58], [0.4, 1.63], [0.84, 1.47], [0.1, 1.45], [0.6, 1.36]]; P.fill(P.side(s, inner), '#f2a51e');
      P.window(P.glass(s, [[0.78, 0.1], [0.38, 0.9], [-0.28, 0.92], [-0.42, 0.88], [-0.44, 0.1]]));
      P.gap([...P.side(s, [[0.46, 1.4], [0.5, 1.98]]), ...P.glass(s, [[0.82, 0]])]); P.gap([...P.side(s, [[-0.42, 1.4], [-0.42, 2.0]]), ...P.glass(s, [[-0.4, 0.95]])]); P.gap(P.side(s, [[-0.6, 1.4], [-0.6, 2.0]])); P.fill(P.side(s, [[-0.18, 1.84], [-0.18, 1.89], [-0.34, 1.89], [-0.34, 1.84]]), INK);
      P.decal(s, -0.06, 1.62, 0.6, 0.26, words('44', INK)); P.decal(s, -2.14, 1.8, 0.26, 0.08, words('OHMBRE', CREAM)); P.decal(s, -1.42, 2.06, 0.01, 0.01, () => {});
    }
  });
  painted.push(S.cap(false), S.cap(true)); for (const a of [FW, RW]) for (const s of [1, -1]) painted.push(S.lip(a, s, 0.1, 0.1));
  // nose: grille, lamps, push bar. tail: bumper
  b.chrome.push(slab(1.3, 0.3, 0.05, 0.05, 0, 1.64, 2.26)); b.dark.push(slab(1.2, 0.22, 0.05, 0.04, 0, 1.64, 2.285)); for (let k = 0; k < 4; k++) b.chrome.push(box(1.18, 0.016, 0.02, 0, 1.57 + k * 0.046, 2.315)); for (const s of [1, -1]) b.chrome.push(slab(0.24, 0.24, 0.04, 0.04, 0.74 * s, 1.64, 2.25));
  b.steel.push(pipe([[-0.62, 1.2, 2.2], [-0.62, 1.4, 2.52], [0.62, 1.4, 2.52], [0.62, 1.2, 2.2]], 0.055, 30), pipe([[-0.62, 1.36, 2.5], [-0.5, 1.78, 2.5], [0.5, 1.78, 2.5], [0.62, 1.36, 2.5]], 0.045, 30)); b.chrome.push(slab(1.7, 0.14, 0.16, 0.05, 0, 1.3, -2.36));
  // roll bar with lamps, blower through the bonnet, stacks
  b.chrome.push(pipe([[-0.74, 2.1, -0.82], [-0.7, 2.86, -0.8], [-0.5, 3.0, -0.8], [0.5, 3.0, -0.8], [0.7, 2.86, -0.8], [0.74, 2.1, -0.82]], 0.05, 40)); for (const s of [1, -1]) b.chrome.push(rod([0.68 * s, 2.8, -0.8], [0.74 * s, 2.12, -1.7], 0.04));
  for (const x of [-0.45, -0.15, 0.15, 0.45]) { b.dark.push(new THREE.CylinderGeometry(0.13, 0.08, 0.12, 18).rotateX(Math.PI / 2).translate(x, 3.14, -0.78)); b.chrome.push(new THREE.TorusGeometry(0.125, 0.013, 8, 20).translate(x, 3.14, -0.72)); }
  b.metal.push(slab(0.44, 0.2, 0.5, 0.05, 0, 2.24, 1.5)); for (let k = 0; k < 5; k++) b.dark.push(box(0.46, 0.015, 0.4, 0, 2.18 + k * 0.035, 1.5)); b.chrome.push(slab(0.46, 0.22, 0.3, 0.07, 0, 2.44, 1.5)); b.red.push(box(0.14, 0.12, 0.02, 0.1, 2.46, 1.655), box(0.14, 0.12, 0.02, -0.1, 2.46, 1.655));
  for (const s of [1, -1]) { b.chrome.push(pipe([[0.5 * s, 1.5, -0.66], [0.6 * s, 2.0, -0.68], [0.6 * s, 2.6, -0.7], [0.6 * s, 2.94, -0.78]], 0.055, 24)); b.dark.push(slab(0.24, 0.2, 0.1, 0.04, 1.06 * s, 2.16, 0.66), rod([0.84 * s, 2.05, 0.72], [1.0 * s, 2.12, 0.67], 0.025)); b.chrome.push(box(0.18, 0.15, 0.012, 1.06 * s, 2.16, 0.6)); }
  // ladder frame, gearbox, links and eight dampers
  for (const s of [1, -1]) { b.red.push(slab(0.12, 0.2, 3.9, 0.04, 0.36 * s, 1.18, 0), pipe([[0.36 * s, 1.1, 0.75], [0.6 * s, 0.82, 0.4], [0.6 * s, 0.82, -0.4], [0.36 * s, 1.1, -0.75]], 0.05)); for (const z of [1.42, -1.42]) { shock(b, [0.4 * s, 1.72, z + 0.3], [0.66 * s, 0.98, z + 0.24], 0.95, 8); shock(b, [0.4 * s, 1.72, z - 0.3], [0.66 * s, 0.98, z - 0.24], 0.95, 8); } }
  b.dark.push(slab(0.62, 0.42, 1.0, 0.1, 0, 1.06, 0), slab(0.7, 0.1, 1.5, 0.08, 0, 0.86, 0)); b.metal.push(drum(0.24, 0.5, 0.36, 1.16, 0.1)); for (let k = 0; k < 6; k++) b.metal.push(slab(0.5, 0.025, 0.46, 0.08, 0, 1.32 + k * 0.05, 0.5)); for (const z of [1.6, 0.6, -0.6, -1.6]) b.red.push(box(0.72, 0.1, 0.1, 0, 1.18, z)); b.chrome.push(pipe([[0.2, 1.4, 0.4], [0.62, 1.3, 0.3], [0.7, 1.2, -0.3], [0.64, 1.2, -0.9]], 0.09, 24, 12));
  for (const z of [1.42, -1.42]) {
    ax.dark.push(new THREE.SphereGeometry(0.27, 18, 14).translate(0.0, 0.94, z), drum(0.11, 1.9, 0, 0.94, z, 16)); ax.metal.push(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 18).rotateX(Math.PI / 2).translate(0, 0.94, z + Math.sign(z) * 0.26)); ax.steel.push(rod([0, 0.96, z - Math.sign(z) * 0.2], [0, 1.02, z * 0.3], 0.045));
    for (const s of [1, -1]) ax.metal.push(rod([0.42 * s, 0.84, z], [0.3 * s, 0.88, z * 0.28], 0.035), rod([0.22 * s, 1.14, z], [0.3 * s, 1.2, z * 0.3], 0.03));
  }
  // the cab is narrower than the axles, so the tyres stand clear of it
  const N = 0.86; new Set([S.geo, ...painted, ...Object.values(b).flat()]).forEach(g => g.scale(N, 1, 1));
  const tyre = wheel({ r: 0.95, w: 0.84, rim: 0.5, tread: 'paddle', style: 'bead', name: 'GRITWORKS' });
  return {
    body: { geo: S.geo, livery, reach: [1.4, 2.5] }, painted, parts: b, axles: ax,
    wheels: [[1.26, 0.94, 1.42, 0.7, 1, tyre], [-1.26, 0.94, 1.42, 0.7, 1, tyre], [1.26, 0.94, -1.42, 0, 1, tyre], [-1.26, 0.94, -1.42, 0, 1, tyre]],
    lamps: [[0.74 * N, 1.64, 2.275, 0.085], [-0.74 * N, 1.64, 2.275, 0.085], ...[-0.45, -0.15, 0.15, 0.45].map(x => [x * N, 3.14, -0.715, 0.11])], brakes: [[0.8 * N, 1.78, -2.32, 0.12, 0.28], [-0.8 * N, 1.78, -2.32, 0.12, 0.28]], flames: [[0.6 * N, 3.0, -0.9], [-0.6 * N, 3.0, -0.9]], flameUp: true, whip: [-0.6, 2.1, -1.9], tagY: 4.9,
    ride: { lean: 0.17, dive: 0.11, spring: 120, damp: 7.5, travel: 0.34, rough: 0.7 },
  };
}

export const BUILDERS = { skipper, razor, rooster, boulder };
