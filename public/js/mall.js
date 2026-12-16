// Sabarmati Square: the look of the shopping mall. What is solid comes from mallplan.js; this file only draws it.
// Called by world.js. 1 unit = about 10 cm. All shop names are made up.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bakeStatic, canvasTex, scaleUv } from './worldutil.js';
import * as TX from './textures.js';
import { makeKit } from './trackkit.js';
import { slab } from './carkit.js';
import { trackPoint } from './trackcore.js';
import { BENCH } from './floor.js';
import { dummyGeo, People } from './people.js';

const TAU = Math.PI * 2, HALL = 56, TOP = 168;
// name, what they sell, sign: background, letters
const SHOPS = [
  ['NEELAM SILKS', 'silk', '#1d2a5c', '#f1d79a'], ['Patang & Co', 'toys', '#f4efe2', '#d8472b'], ['rangoli home', 'home', '#ffffff', '#2f7f78'], ['CHAI ADDA', 'food', '#3a2317', '#f2b84b'], ['Bandhani House', 'silk', '#7a1f3a', '#ffe6b8'], ['PUSTAK CORNER', 'books', '#20432f', '#f4ecd8'], ['tarang music', 'tech', '#17181c', '#58d0e8'], ['Kesar Sweets', 'food', '#f6b733', '#7a1d12'],
  ['BLUE LOTUS', 'wear', '#f5f3ee', '#1f4f9c'], ['Silver Thread', 'wear', '#23262b', '#dfe3e6'], ['STEP & SOLE', 'shoes', '#e9e2d2', '#23262b'], ['Moti Jewels', 'gold', '#101826', '#e9c46a'], ['cotton loft', 'wear', '#e7d9bf', '#5b4630'], ['DHABA NINETY', 'food', '#c43a1e', '#fff3d6'], ['Little Peacock', 'toys', '#128a8a', '#fff6cf'], ['VOLT & WIRE', 'tech', '#0c0f16', '#ffd23c'],
  ['Clear Sight', 'gold', '#ffffff', '#2b6cb0'], ['mitti pottery', 'home', '#b5603a', '#fff2e0'], ['MASALA BAZAAR', 'food', '#7c1d1d', '#ffcf5a'], ['Topspin Sports', 'shoes', '#0f5132', '#ffffff'], ['Gulmohar Flowers', 'home', '#fdeeee', '#c2334d'], ['SUGARCANE BAR', 'food', '#dff0c8', '#2d6a2f'], ['Toy Station', 'toys', '#f7d038', '#c2271e'], ['Lamp & Loom', 'home', '#2b2420', '#f5d9a8'],
  ['ZARI LANE', 'silk', '#f7efe0', '#8c2f63'], ['Juicy Corner', 'food', '#ff8a3c', '#ffffff'], ['night jasmine', 'wear', '#1b1430', '#f3e8ff'], ['THE SPICE BOX', 'food', '#efe4cf', '#8a2f12'], ['Tandoor Tales', 'food', '#1f1a17', '#ff8f3a'], ['COCOA CART', 'food', '#4a2a1a', '#f7e3c8'], ['Indigo Yard', 'wear', '#1f3158', '#ffffff'], ['Salt Pan Cafe', 'food', '#e8f1f2', '#1f5d6b'],
];
const WARES = ['wear', 'silk', 'books', 'shoes', 'food', 'gold', 'toys', 'tech', 'home'];

export function buildMall({ scene, track, world, rnd, assets }) {
  const F = track.floor, plan = F.plan, X = plan.size.x, Z = plan.size.z, VX = 92, VZ = 184;      // VX, VZ: half the size of the opening in the upper floors
  const K = makeKit({ scene, track, world, rnd, assets, area: { GX: X, GZ0: -Z, GZ1: Z } }), { statics, std, tex, offs, add, tube, P } = K, span = (a, b) => a + rnd() * (b - a), pick = l => l[Math.floor(rnd() * l.length)];
  const glow = (r, g, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) });
  const box = (w, h, d, mat, x, y, z, shadow = false, g = statics) => add(g, new THREE.BoxGeometry(w, h, d), mat, x, y, z, shadow);
  const plaster = std(0xf3efe7, 0.85), cream = std(0xe6dccb, 0.7), dark = std(0x24262a, 0.45), brass = std(0xb98d45, 0.3, { metalness: 1 }), steel = std(0xb9bdc0, 0.28, { metalness: 1 }), oak = tex(P.timber, { color: new THREE.Color(1.25, 0.95, 0.66) }), white = std(0xf6f4ef, 0.5), lamp = glow(3.1, 2.95, 2.6), strip = glow(3.6, 3.5, 3.3), warm = glow(3.4, 2.5, 1.5), day = glow(2.4, 2.75, 3.2);
  const stone = tex(TX.marble(0xd9c9ad, 0x9a8260, 0.2)), glass = new THREE.MeshStandardMaterial({ color: 0xbfd6d8, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.13, envMapIntensity: 2.2, depthWrite: false }), rail = new THREE.MeshStandardMaterial({ color: 0xa8cfd0, roughness: 0.05, transparent: true, opacity: 0.24, envMapIntensity: 2, depthWrite: false, side: THREE.DoubleSide });
  const cell = (geo, cols, rows, i) => { const u = geo.attributes.uv, c = i % cols, r = Math.floor(i / cols); for (let k = 0; k < u.count; k++) u.setXY(k, (c + u.getX(k)) / cols, 1 - (r + 1 - u.getY(k)) / rows); return geo; };
  const paint = (g, list) => { for (const [c, f] of list) { g.fillStyle = c; f(); } };

  // ---------- floor ----------
  const floorMaps = TX.marble(0xc9b797, 0x7d6746, 0.3), floorMat = tex(floorMaps, { envMapIntensity: 1.15 });
  // looking along a polished floor shows more of what stands on it than looking straight down
  floorMat.onBeforeCompile = sh => { sh.uniforms.shine = world.floorShine; sh.fragmentShader = 'uniform float shine;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', 'float up = abs(dot(normalize(vViewPosition), normalize(vNormal))); diffuseColor.a = 1.0 - shine * mix(0.5, 0.12, smoothstep(0.0, 0.5, up)) * (1.0 - smoothstep(0.35, 0.7, roughnessFactor));\n#include <opaque_fragment>'); };
  world.floorShine = { value: 0 };
  const floor = new THREE.Mesh(scaleUv(new THREE.PlaneGeometry(X * 2, Z * 2).rotateX(-Math.PI / 2), X * 2 / 24, Z * 2 / 24), floorMat); floor.receiveShadow = true; floor.renderOrder = -1; scene.add(floor);
  const lie = (geo, mat, x, z, y, ry = 0) => { const m = new THREE.Mesh(geo.rotateX(-Math.PI / 2), mat); m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true; m.renderOrder = 2; scene.add(m); return m; };
  const band = new THREE.MeshStandardMaterial({ color: 0x4b3a2b, roughness: 0.22, ...offs(1) }), bands = [], inlay = (w, d, x, z) => bands.push(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, 0.012, z));
  for (const s of [1, -1]) { for (const e of [1, -1]) { inlay(330, 2, s * 285, e * 196); inlay(330, 2, s * 285, e * 124); inlay(2, 320, s * 344, 0); } inlay(2, 320, s * 436, 0); inlay(2, 390, s * 106, 0); }
  for (const [r, w] of [[36, 2.4], [52, 1.4], [74, 2.4]]) bands.push(new THREE.RingGeometry(r, r + w, 72).rotateX(-Math.PI / 2).translate(0, 0.012, -30));
  for (let k = 0; k < 12; k++) bands.push(new THREE.CircleGeometry(5.4, 4).scale(0.55, 1, 1).rotateX(-Math.PI / 2).translate(0, 0.014, -64).rotateY(k / 12 * TAU).translate(0, 0, 0).applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0, -30)));
  const bandMesh = new THREE.Mesh(mergeGeometries(bands.map(g => (g.index ? g.toNonIndexed() : g))), band); bandMesh.receiveShadow = true; bandMesh.renderOrder = 2; scene.add(bandMesh);

  // ---------- pictures used all over: shop signs, shelves, posters ----------
  const signTex = canvasTex(2048, 1024, (g, w, h) => { SHOPS.forEach(([name, , back, ink], i) => { const x = i % 4 * 512, y = Math.floor(i / 4) * 128; g.fillStyle = back; g.fillRect(x, y, 512, 128); const up = name === name.toUpperCase(), low = name === name.toLowerCase(); g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = up ? '700 62px Georgia, "Times New Roman", serif' : low ? '300 70px "Segoe UI", "Trebuchet MS", sans-serif' : '800 64px "Trebuchet MS", "Segoe UI", sans-serif'; g.fillText(name, x + 256, y + 68, 440); if (i % 3 === 0) { g.fillRect(x + 60, y + 112, 392, 3); g.fillRect(x + 60, y + 14, 392, 3); } }); }, { aniso: 8 });
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, emissiveMap: signTex, emissive: 0xffffff, emissiveIntensity: 0.85, roughness: 0.4 });
  const shelves = canvasTex(1536, 1536, (g, W) => {
    const S = W / 3, hues = ['#c2334d', '#e08a1e', '#1c7d74', '#1f4f9c', '#6a2f86', '#d9b020', '#2e7a3a', '#e7e2d6', '#23262b', '#d2452d', '#7a9cae', '#e9a7b5'], R = (a, b) => a + rnd() * (b - a), hue = () => pick(hues);
    const back = { wear: '#e9e2d4', silk: '#efe1c4', books: '#5b3f28', shoes: '#f1ede4', food: '#3b2a20', gold: '#141b2b', toys: '#f5e6b8', tech: '#14171d', home: '#e6dccb' };
    WARES.forEach((kind, i) => {
      g.save(); g.translate(i % 3 * S, Math.floor(i / 3) * S); g.beginPath(); g.rect(0, 0, S, S); g.clip(); g.fillStyle = back[kind]; g.fillRect(0, 0, S, S); const u = S / 512; g.scale(u, u);
      const l = g.createLinearGradient(0, 0, 0, 512); l.addColorStop(0, 'rgba(255,244,214,0.75)'); l.addColorStop(0.4, 'rgba(255,240,210,0.1)'); l.addColorStop(1, 'rgba(0,0,0,0.25)'); g.fillStyle = l; g.fillRect(0, 0, 512, 512);
      const board = (y, c = '#8a6a45') => { g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(0, y + 9, 512, 12); g.fillStyle = c; g.fillRect(0, y, 512, 10); };
      if (kind === 'wear') { for (const y of [40, 250]) { g.fillStyle = '#3a3a3c'; g.fillRect(20, y, 472, 5); for (let x = 28; x < 478; x += R(13, 20)) { const c = hue(), h = R(120, 170); g.fillStyle = c; g.fillRect(x, y + 8, 15, h); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x + 11, y + 8, 4, h); g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(x + 2, y + 8, 3, h); } } board(462); for (let x = 10; x < 500; x += 62) for (let k = 0; k < 4; k++) { g.fillStyle = hue(); g.fillRect(x, 450 - k * 11, 50, 10); } }
      if (kind === 'silk') for (const y of [0, 168, 336]) { for (let x = 4; x < 508; x += 21) { const c = hue(); g.fillStyle = c; g.fillRect(x, y + 14, 19, 138); g.fillStyle = 'rgba(255,220,130,0.85)'; g.fillRect(x, y + 120, 19, 9); g.fillRect(x, y + 136, 19, 3); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x + 16, y + 14, 3, 138); g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(x + 4, y + 14, 3, 138); } board(y + 152); }
      if (kind === 'books') for (let y = 8; y < 500; y += 84) { for (let x = 4; x < 506;) { const b = R(7, 16), h = R(48, 70); g.fillStyle = hue(); g.fillRect(x, y + 72 - h, b, h); g.fillStyle = 'rgba(255,240,200,0.7)'; g.fillRect(x + 1.5, y + 80 - h, b - 3, 4); x += b + 1; } board(y + 72, '#3d2817'); }
      if (kind === 'shoes') for (let y = 20; y < 500; y += 96) { for (let x = 14; x < 480; x += 60) { g.fillStyle = hue(); g.beginPath(); g.moveTo(x, y + 66); g.lineTo(x, y + 36); g.lineTo(x + 14, y + 36); g.quadraticCurveTo(x + 24, y + 52, x + 46, y + 54); g.lineTo(x + 48, y + 66); g.fill(); g.fillStyle = '#ffffff'; g.fillRect(x - 1, y + 65, 50, 6); } board(y + 72, '#c9b48e'); }
      if (kind === 'food') { for (let k = 0; k < 3; k++) { g.fillStyle = '#191310'; g.fillRect(16 + k * 166, 20, 150, 150); g.fillStyle = '#f2d9a6'; for (let y = 40; y < 156; y += 17) { g.fillRect(28 + k * 166, y, R(50, 86), 5); g.fillRect(134 + k * 166, y, 20, 5); } } for (const y of [200, 300, 400]) { for (let x = 12; x < 490; x += 50) { g.fillStyle = pick(['#e9a23b', '#c45a22', '#f0cf7a', '#8c3b1b', '#d9d2bb', '#7a9a3a']); g.beginPath(); g.ellipse(x + 22, y + 66, 21, 22, 0, Math.PI, TAU); g.fill(); g.fillStyle = '#d8dcdf'; g.fillRect(x, y + 64, 44, 7); } board(y + 72, '#a88152'); } }
      if (kind === 'gold') for (const y of [30, 190, 350]) { g.fillStyle = '#f7ecd2'; g.fillRect(20, y, 472, 110); g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(20, y, 472, 12); for (let x = 46; x < 480; x += 52) { g.fillStyle = '#26324e'; g.beginPath(); g.ellipse(x, y + 70, 17, 26, 0, 0, TAU); g.fill(); g.strokeStyle = '#d9a73a'; g.lineWidth = 4; g.beginPath(); g.arc(x, y + 56, 12, 0.2, Math.PI - 0.2); g.stroke(); g.fillStyle = '#ffe9a8'; g.fillRect(x - 3, y + 68, 6, 6); } board(y + 112, '#8a6a30'); }
      if (kind === 'toys') for (const y of [10, 136, 262, 388]) { for (let x = 8; x < 480; x += R(48, 70)) { g.fillStyle = hue(); const t = rnd(), s = R(34, 50); if (t < 0.4) g.fillRect(x, y + 92 - s, s, s); else if (t < 0.75) { g.beginPath(); g.arc(x + s / 2, y + 92 - s / 2, s / 2, 0, TAU); g.fill(); } else { g.beginPath(); g.moveTo(x + s / 2, y + 92 - s * 1.5); g.lineTo(x + s, y + 92 - s * 0.7); g.lineTo(x + s / 2, y + 92); g.lineTo(x, y + 92 - s * 0.7); g.fill(); } g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(x + s * 0.3, y + 92 - s * 0.6, s * 0.4, s * 0.16); } board(y + 92, '#d8472b'); }
      if (kind === 'tech') for (const [x, y, w, h] of [[20, 24, 226, 140], [266, 24, 226, 140], [20, 190, 140, 90], [180, 190, 140, 90], [340, 190, 150, 90], [20, 310, 472, 120]]) { const q = g.createLinearGradient(x, y, x + w, y + h); q.addColorStop(0, hue()); q.addColorStop(0.5, '#eaf6ff'); q.addColorStop(1, hue()); g.fillStyle = '#000'; g.fillRect(x - 4, y - 4, w + 8, h + 8); g.fillStyle = q; g.fillRect(x, y, w, h); }
      if (kind === 'home') for (const y of [10, 136, 262, 388]) { for (let x = 14; x < 480; x += R(46, 64)) { const c = pick(['#b5603a', '#e0d3ba', '#2f7f78', '#d9a441', '#8a4b2d', '#f4efe2', '#1f4f9c']), w = R(26, 42), h = R(36, 78); g.fillStyle = c; g.beginPath(); g.ellipse(x + w / 2, y + 92 - h * 0.45, w / 2, h * 0.45, 0, 0, TAU); g.fill(); g.fillRect(x + w * 0.32, y + 92 - h, w * 0.36, h * 0.3); g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(x + w * 0.22, y + 92 - h * 0.7, 4, h * 0.45); } board(y + 92); }
      g.restore();
    });
  }, { aniso: 8 });
  const shelfMat = new THREE.MeshStandardMaterial({ map: shelves, emissiveMap: shelves, emissive: 0xfff0d8, emissiveIntensity: 0.6, roughness: 0.8 });
  const posters = canvasTex(1024, 512, (g) => {
    const P2 = [['BIG\nKITE\nFEST', '#1f4f9c', '#ffd23c'], ['50%\nOFF', '#c2271e', '#ffffff'], ['NEW\nSILKS', '#6a2f86', '#f6d58a'], ['EAT\nUPSTAIRS', '#e08a1e', '#3a1f10'], ['RC\nDERBY\nTODAY', '#14351f', '#ffd257'], ['MANGO\nSEASON', '#f7c53a', '#a8321a'], ['LIVE\nMUSIC\nFRIDAY', '#111318', '#58d0e8'], ['GARBA\nNIGHT', '#a3214e', '#ffe6b8']];
    P2.forEach(([t, back, ink], i) => { const x = i % 4 * 256, y = Math.floor(i / 4) * 256, l = t.split('\n'); g.fillStyle = back; g.fillRect(x, y, 256, 256); g.save(); g.beginPath(); g.rect(x, y, 256, 256); g.clip(); g.globalAlpha = 0.22; g.fillStyle = ink; for (let k = 0; k < 7; k++) { g.beginPath(); g.arc(x + 128 + Math.cos(k) * 150, y + 128 + Math.sin(k * 2.3) * 140, 24 + k * 9, 0, TAU); g.fill(); } g.globalAlpha = 1; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 62px "Arial Black", "Segoe UI", sans-serif'; l.forEach((q, k) => g.fillText(q, x + 128, y + 128 + (k - (l.length - 1) / 2) * 66, 226)); g.restore(); });
  }, { aniso: 8 });
  const posterMat = new THREE.MeshStandardMaterial({ map: posters, emissiveMap: posters, emissive: 0xffffff, emissiveIntensity: 0.75, roughness: 0.35 });

  // ---------- shop fronts ----------
  const dummyMat = std(0xffffff, 0.6, { vertexColors: true }), CLOTHES = [[0xc2334d, 0x7a1f3a], [0x1c7d74, 0xe0c27a], [0xf1ede4, 0x2a3b55], [0x2f5d8c, 0x8a7653], [0xe08a1e, 0x6a2f86], [0x23262b, 0x8a7653], [0x3f7a56, 0xd9b020], [0xb8402f, 0x23262b]], wearing = new Map();
  const dummy = (g, x, y, z, kind, ry) => { const c = Math.floor(rnd() * CLOTHES.length), key = kind + '-' + c; if (!wearing.has(key)) wearing.set(key, dummyGeo(kind, ...CLOTHES[c])); const m = add(g, wearing.get(key), dummyMat, x, y, z, false); m.rotation.y = ry; };
  const pack = [0xc2334d, 0xe0a02a, 0x2b7f77, 0x2f5d9c, 0xefe8d8, 0x8a5a34].map(c => std(c, 0.6)), frames = [dark, brass, oak, white], claddings = [stone, plaster, cream, oak, std(0x39424a, 0.6), std(0xc9b79a, 0.6)];
  let shopNo = 0;
  // one shop, seen from +z. w wide, at the given place; y: floor it stands on. rich: with a full window
  const front = (x, z, ry, w, { y = 0, rich = true, tall = HALL, id = (shopNo += 7) % SHOPS.length } = {}) => {
    const g = new THREE.Group(), [, kind] = SHOPS[id], clad = claddings[(id * 5 + 2) % claddings.length], fr = frames[(id * 3) % 4], in_ = w - 5, D = 13, H = 33; g.position.set(x, y, z); g.rotation.y = ry;
    const b = (bw, bh, bd, mat, bx, by, bz) => add(g, new THREE.BoxGeometry(bw, bh, bd), mat, bx, by, bz, false);
    for (const s of [1, -1]) add(g, scaleUv(new THREE.BoxGeometry(2.5, tall, 1.4), 0.2, 2.4), clad, s * (w / 2 - 1.25), tall / 2, -0.7, false);
    add(g, scaleUv(new THREE.BoxGeometry(in_, tall - H, 1), in_ / 24, (tall - H) / 24), clad, 0, H + (tall - H) / 2, -0.6, false);
    const sw = Math.min(in_ - 2, 34); add(g, cell(new THREE.PlaneGeometry(sw, sw / 4), 4, 8, id), signMat, 0, H + 5.6, 0.12, false); b(sw + 0.8, sw / 4 + 0.8, 0.5, dark, 0, H + 5.6, -0.16); b(in_, 0.5, 0.6, strip, 0, H - 0.3, -0.5);
    // the window: a floor, side walls, shelves at the back, lights above
    const wares = cell(scaleUv(new THREE.PlaneGeometry(in_, H), 1, 1), 3, 3, WARES.indexOf(kind)); add(g, wares, shelfMat, 0, H / 2, -D, false); b(in_, 1.1, D, kind === 'wear' || kind === 'home' ? oak : cream, 0, 0.55, -D / 2 - 0.3); for (const s of [1, -1]) b(0.4, H, D, plaster, s * in_ / 2, H / 2, -D / 2); b(in_, 0.4, D, plaster, 0, H - 0.2, -D / 2); for (let k = 0; k < 3; k++) b(in_ / 3 - 2, 0.2, 0.9, lamp, (k - 1) * in_ / 3, H - 0.5, -5);
    if (rich) {
      const door = in_ * 0.16, sides = [[-in_ / 2 + 4, -door - 2], [door + 2, in_ / 2 - 4]];
      for (const [a, c] of sides) {
        if (kind === 'wear' || kind === 'silk') { const n = 2; for (let k = 0; k < n; k++) dummy(g, a + (k + 0.5) / n * (c - a), 1.1, span(-6.5, -4), kind === 'silk' ? pick([3, 3, 2]) : pick([0, 1, 1]), span(-0.5, 0.5)); }
        else if (kind === 'food') { b(c - a + 4, 9.4, 4.5, oak, (a + c) / 2, 5.6, -5); b(c - a + 4.4, 0.5, 5.2, stone, (a + c) / 2, 10.5, -5); for (let q = a; q < c; q += 2.6) { const m = add(g, new THREE.SphereGeometry(0.95, 10, 6, 0, TAU, 0, Math.PI / 2), pick(pack), q, 10.8, -4.4, false); m.scale.y = 0.8; } }
        else for (let q = a + 1.5, k = 0; q < c; q += 5.4, k++) { const h = [5, 8.5, 3.2][k % 3]; b(4.4, h, 4.4, white, q, 1.1 + h / 2, -5); if (kind === 'toys' || kind === 'books' || kind === 'tech') { b(2.6, 2.6, 1.6, pick(pack), q, 2.4 + h, -5).rotation.y = span(-0.5, 0.5); b(2, 1.5, 1.4, pick(pack), q + 0.2, 4.4 + h, -5).rotation.y = span(-0.5, 0.5); } else if (kind === 'shoes') for (const s of [0.7, -0.7]) { const m = add(g, new THREE.SphereGeometry(1, 12, 8), pack[(k + id) % 6], q + s, 1.8 + h, -4.8, false); m.scale.set(0.55, 0.6, 1.5); } else { const m = add(g, new THREE.LatheGeometry([[0, 0], [0.9, 0], [1.4, 1.1], [1.1, 2.2], [0.5, 2.8], [0.65, 3.3]].map(p => new THREE.Vector2(...p)), 14), kind === 'gold' ? brass : pick(pack), q, 1.1 + h, -5, false); m.scale.setScalar(kind === 'gold' ? 0.7 : 1); } }
      }
      for (const s of [1, -1]) { b(0.7, H, 0.9, fr, s * door, H / 2, -0.5); b(0.25, 5, 0.5, steel, s * 0.8, 11, 0.1); }
      b(0.4, 24, 0.6, fr, 0, 12, -0.5); b(door * 2, 0.8, 0.9, fr, 0, 24, -0.5);
    }
    b(in_, 1.3, 0.9, fr, 0, 0.65, -0.5); b(in_, 0.8, 0.9, fr, 0, H - 0.9, -0.5);
    const pane = add(g, new THREE.PlaneGeometry(in_, H - 2), glass, 0, H / 2, -0.45, false); pane.receiveShadow = false;
    statics.add(g); return g;
  };
  const row = (x0, z0, x1, z1, ry, n, opt) => { const w = Math.hypot(x1 - x0, z1 - z0) / n; for (let k = 0; k < n; k++) front(x0 + (x1 - x0) * (k + 0.5) / n, z0 + (z1 - z0) * (k + 0.5) / n, ry, w, opt); };
  const N = 0, S = Math.PI, E = Math.PI / 2, W = -Math.PI / 2;                  // which way a wall looks: N looks to +z
  row(-X + 14, -Z, X - 14, -Z, N, 19); row(-X + 14, Z, X - 14, Z, S, 19);
  for (const s of [1, -1]) {                                                    // s = 1: the east half, -1: the same, turned half way round
    const t = s > 0 ? 0 : Math.PI, q = (x0, z0, x1, z1, ry, n, o) => row(x0 * s, z0 * s, x1 * s, z1 * s, ry + t, n, o);
    q(X, -Z + 14, X, -60, W, 3); q(X, 60, X, Z - 14, W, 3);
    q(134, 110, 316, 110, N, 4); q(330, 48, 330, 96, E, 1); q(120, -96, 120, 96, W, 4); q(134, -110, 190, -110, S, 1);
    for (const [x, z, d] of [[323, 103, 14], [127, 103, 14], [127, -103, 14], [323, 44, 8]]) add(statics, scaleUv(new THREE.BoxGeometry(14, HALL, d), 0.6, 2.4), stone, x * s, HALL / 2, z * s, false);
    for (const e of [1, -1]) { box(14, HALL, 1, stone, (X - 7) * s, HALL / 2, (Z + 0.5) * e); box(1, HALL, 14, stone, (X + 0.5) * s, HALL / 2, (Z - 7) * e); }      // the corners of the building
    // the main entrance: daylight through tall glass
    const g = new THREE.Group(); g.position.set(X * s, 0, 0); g.rotation.y = s > 0 ? W : E; add(g, new THREE.PlaneGeometry(120, 44), day, 0, 22, -3, false); for (let k = 0; k <= 8; k++) add(g, new THREE.BoxGeometry(1, 44, 1.6), dark, -60 + k * 15, 22, -0.8, false); for (const y of [0.8, 25, 43.5]) add(g, new THREE.BoxGeometry(121, 1.2, 1.6), dark, 0, y, -0.8, false); add(g, new THREE.BoxGeometry(121, HALL - 44, 1), plaster, 0, 44 + (HALL - 44) / 2, -0.5, false); statics.add(g);

    // ---------- the shop you can drive through ----------
    const wall = (kind, x, z, ry, w, h = 30) => { const p = add(statics, cell(new THREE.PlaneGeometry(w, h), 3, 3, WARES.indexOf(kind)), shelfMat, x * s, h / 2, z * s, false); p.rotation.y = ry + t; };
    for (let k = 0; k < 4; k++) wall(k % 2 ? 'wear' : 'silk', 190.2, 40 - 36.5 * (k + 0.5), E, 36); for (let k = 0; k < 4; k++) wall(k % 2 ? 'home' : 'wear', 190 + 34 * (k + 0.5), 39.8, S, 33.4);
    for (const [k, z, w] of [['silk', -90, 30], ['home', -58, 30], ['wear', -26, 30]]) wall(k, 325.8, z, W, w); for (const [k, x, w] of [['shoes', 208, 33], ['books', 279, 30], ['wear', 310, 29]]) wall(k, x, -105.8, N, w);
    box(136, 0.6, 146, plaster, 258 * s, 40.3, -33 * s); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) box(16, 0.3, 2, lamp, (205 + i * 35) * s, 39.9, (-90 + j * 37) * s);
    const head = (x, z, w, d, ry, id, off) => { box(w, HALL - 24, d, plaster, x * s, 24 + (HALL - 24) / 2, z * s); for (const e of [1, -1]) { const p = add(statics, cell(new THREE.PlaneGeometry(32, 8), 4, 8, id), signMat, x * s + Math.sin(ry + t) * e * off, 31, z * s + Math.cos(ry + t) * e * off, false); p.rotation.y = ry + t + (e > 0 ? 0 : Math.PI); } };
    head(328, 11, 4, 38, E, s > 0 ? 4 : 0, 2.1); head(244, -108, 36, 4, S, s > 0 ? 4 : 0, 2.1);
    for (const [x, z, w, d] of [[328, -8.4, 5, 1], [328, 30.4, 5, 1], [225.6, -108, 1, 5], [262.4, -108, 1, 5]]) box(w, 24, d, warm, x * s, 12, z * s); box(5, 1, 38, brass, 328 * s, 24, 11 * s); box(36, 1, 5, brass, 244 * s, 24, -108 * s);
    for (const [x, z, ry] of [[330.1, -30, E], [330.1, -58, E], [330.1, -86, E], [280, -110.1, S], [306, -110.1, S], [208, -110.1, S]]) { const p = add(statics, cell(new THREE.PlaneGeometry(20, 24), 4, 2, Math.floor(rnd() * 8)), posterMat, x * s, 17, z * s, false); p.rotation.y = ry + t; const f = box(21.4, 25.4, 0.1, dark, x * s - Math.sin(ry + t) * 0.06, 17, z * s - Math.cos(ry + t) * 0.06); f.rotation.y = ry + t; }
  }
  for (const q of plan.solids) if (q.kind === 'wall') box(q.w, HALL, q.d, plaster, q.x, HALL / 2, q.z, true);

  // ---------- ceilings, upper floors, skylight ----------
  for (const s of [1, -1]) {
    box(X - 120, 1, Z * 2, plaster, s * (X + 120) / 2, HALL + 0.5, 0);
    for (const e of [1, -1]) { for (let x = 136; x < X - 10; x += 40) for (const z of [142, 178]) { box(22, 0.4, 2.2, lamp, s * x, HALL - 0.1, e * z); } for (const z of [124, 196]) box(X - 124, 0.5, 0.8, warm, s * (X + 120) / 2, HALL - 0.3, e * z); }
    for (let z = -96; z <= 96; z += 32) for (const x of [362, 418]) box(2.2, 0.4, 22, lamp, s * x, HALL - 0.1, z);
    for (const x of [344, 436]) box(0.8, 0.5, 248, warm, s * x, HALL - 0.3, 0);
  }
  const balcony = (y, deep) => {
    for (const s of [1, -1]) { box(120 - VX, deep, Z * 2, plaster, s * (120 + VX) / 2, y - deep / 2, 0); box(VX * 2, deep, Z - VZ, plaster, 0, y - deep / 2, s * (Z + VZ) / 2); box(0.5, 1, VZ * 2, warm, s * (VX - 0.1), y - deep + 1, 0); box(VX * 2, 1, 0.5, warm, 0, y - deep + 1, s * (VZ - 0.1));
      const pane = (w, d, x, z) => { const m = box(w, 9, d, rail, x, y + 5, z); m.receiveShadow = false; box(w + 0.3, 0.6, d + 0.3, brass, x, y + 9.8, z); }; pane(0.3, VZ * 2, s * (VX + 1), 0); if (y > HALL + 10 || s > 0) pane(VX * 2, 0.3, 0, s * (VZ + 1)); else for (const e of [1, -1]) pane(VX - 17, 0.3, e * (VX + 17) / 2, s * (VZ + 1));
      row(s * 120, -196, s * 120, 196, s > 0 ? W : E, 8, { y, rich: false, tall: 50 }); row(-112, s * Z, 112, s * Z, s > 0 ? S : N, 5, { y, rich: false, tall: 50 });
      for (let z = -176; z <= 176; z += 44) box(8, 0.3, 3, lamp, s * 106, y - deep - 0.05, z); }
  };
  balcony(HALL + 5, 5); balcony(HALL + 57, 5);
  { // the glass roof
    box(244, 0.5, Z * 2, day, 0, TOP + 8, 0); for (let z = -Z; z <= Z; z += 28) box(244, 5, 1.6, white, 0, TOP + 3, z); for (let x = -120; x <= 120; x += 30) box(1.2, 3, Z * 2, white, x, TOP + 5, 0); for (const s of [1, -1]) { box(1, 14, Z * 2, plaster, s * 121, TOP, 0); box(242, 14, 1, plaster, 0, TOP, s * Z); }
  }
  for (const p of plan.solids) if (p.kind === 'pillar') { add(statics, scaleUv(new THREE.CylinderGeometry(p.r, p.r, HALL, 28, 1, true), 2, 2.4), stone, p.x, HALL / 2, p.z); for (const [y, h, r] of [[0.8, 1.6, 0.35], [HALL - 2, 4, 0.8]]) add(statics, new THREE.CylinderGeometry(p.r + r, p.r + r, h, 28), brass, p.x, y, p.z); add(statics, new THREE.CylinderGeometry(p.r + 0.1, p.r + 0.1, 0.7, 28), warm, p.x, 22, p.z, false); }

  // ---------- the middle of the hall: fountain, escalators, information desk ----------
  { const f = plan.solids.find(q => q.kind === 'fountain'), water = new THREE.MeshStandardMaterial({ color: 0x3f9aa6, roughness: 0.06, metalness: 0, normalMap: TX.ripples(), envMapIntensity: 1.8, transparent: true, opacity: 0.86 }), lathe = (p, m, seg = 56) => add(statics, new THREE.LatheGeometry(p.map(q => new THREE.Vector2(...q)), seg), m, f.x, 0, f.z);
    water.normalMap.repeat.set(5, 5); world.water = water.normalMap;
    lathe([[26, 0], [26, 0.8], [25.2, 1.2], [25.2, 5.4], [26, 5.8], [26, 7], [22.8, 7], [22.8, 5]], stone); lathe([[0, 6], [5, 6], [3.4, 9], [2.6, 13], [4, 16], [13, 18.4], [13.6, 19.4], [12.6, 19.2], [0, 18]], stone); lathe([[0, 18.4], [2.4, 18.4], [1.6, 23], [1.4, 27], [6, 29], [6.4, 29.8], [5.8, 29.6], [0, 29]], stone);
    for (const [r, y] of [[22.9, 5.6], [12.4, 19], [5.7, 29.5]]) { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2), water); m.position.set(f.x, y, f.z); scene.add(m); } add(statics, new THREE.TorusGeometry(22.6, 0.35, 6, 64).rotateX(Math.PI / 2), glow(1.2, 2.6, 3), f.x, 5.2, f.z, false);
    const fallTex = canvasTex(128, 128, (g, w, h) => { for (let k = 0; k < 150; k++) { g.fillStyle = `rgba(235,250,255,${0.1 + rnd() * 0.5})`; g.fillRect(rnd() * w, 0, 1 + rnd() * 2, h); g.fillStyle = `rgba(255,255,255,${rnd() * 0.5})`; g.fillRect(rnd() * w, rnd() * h, 2, 6 + rnd() * 20); } }, { repeat: true }), fallMat = new THREE.MeshBasicMaterial({ map: fallTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.62 }); fallTex.repeat.set(8, 1);
    for (const [r0, r1, y0, y1] of [[13.7, 15.2, 5.6, 19.4], [6.4, 7.6, 19.2, 29.8]]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, y1 - y0, 48, 1, true), fallMat); m.position.set(f.x, (y0 + y1) / 2, f.z); scene.add(m); } { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.3, 9, 12, 1, true), fallMat); m.position.set(f.x, 33, f.z); scene.add(m); }
    world.ticks.push(time => { fallTex.offset.y = time * 1.3 % 1; });
  }
  { // two escalators up to the first floor. The steps are a moving picture
    const e = plan.solids.find(q => q.kind === 'escalator'), rise = HALL + 5, run = e.d, L = Math.hypot(rise, run), a = Math.atan2(rise, run), steps = canvasTex(64, 128, (g, w, h) => { g.fillStyle = '#3a3e42'; g.fillRect(0, 0, w, h); g.fillStyle = '#8b9196'; for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 2, h * 0.62); g.fillStyle = '#15171a'; g.fillRect(0, h * 0.62, w, h * 0.38); g.fillStyle = '#f2c230'; g.fillRect(0, 0, w, 5); }, { repeat: true, aniso: 8 }); steps.repeat.set(1, 24); steps.wrapT = THREE.RepeatWrapping;
    const stepMat = new THREE.MeshStandardMaterial({ map: steps, roughness: 0.5, metalness: 0.5 }), side = new THREE.Shape([[-run / 2, 0], [run / 2, 0], [run / 2, rise + 5], [run / 2 - 5, rise + 5], [-run / 2, 8]].map(p => new THREE.Vector2(...p)));
    for (const s of [1, -1]) { const x = e.x + s * 7.5, tread = new THREE.Mesh(new THREE.PlaneGeometry(9, L).rotateX(-Math.PI / 2 + a), stepMat); tread.position.set(x, rise / 2 + 1, e.z); scene.add(tread);
      for (const q of [5.6, -5.6]) { add(statics, new THREE.ExtrudeGeometry(side, { depth: 1, bevelEnabled: false }).rotateY(Math.PI / 2), white, x + q - 0.5, 0, e.z, true); const hand = add(statics, new THREE.BoxGeometry(1.2, 0.9, L), dark, x + q, rise / 2 + 10.5, e.z, false); hand.rotation.x = a; const gl = add(statics, new THREE.BoxGeometry(0.25, 6, L), rail, x + q, rise / 2 + 7, e.z, false); gl.rotation.x = a; const li = add(statics, new THREE.BoxGeometry(0.3, 0.5, L), warm, x + q * 0.86, rise / 2 + 3.4, e.z, false); li.rotation.x = a; } }
    box(e.w, 1, e.d, dark, e.x, 0.3, e.z); box(4, rise * 0.9, 1, steel, e.x, rise * 0.45, e.z - e.d / 2 + 0.5);
    world.ticks.push(time => { steps.offset.y = -(time * 0.9 % 1); });
  }
  const words = (txt, back, ink, w = 512, h = 128, font = '800 70px "Trebuchet MS", "Segoe UI", sans-serif') => { const t = canvasTex(w, h, g => { g.fillStyle = back; g.fillRect(0, 0, w, h); g.fillStyle = ink; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, w / 2, h / 2 + 4, w - 30); }, { aniso: 8 }); return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.4 }); };
  { const d = plan.solids.find(q => q.kind === 'desk'), g = (p, m, seg = 44) => add(statics, new THREE.LatheGeometry(p.map(q => new THREE.Vector2(...q)), seg), m, d.x, 0, d.z); g([[8.4, 0], [8.4, 1], [8, 1.2], [8, 9.2], [9, 9.4], [9, 10], [6, 10], [6, 0]], oak); g([[8.1, 5], [8.15, 5.4], [8.1, 5.8]], warm); add(statics, new THREE.CylinderGeometry(0.8, 0.8, 30, 14), steel, d.x, 15, d.z); add(statics, new THREE.CylinderGeometry(7, 7, 6, 40, 1, true), words('i  INFORMATION  i  INFORMATION', '#f3efe6', '#1f4f9c', 2048, 160, '800 96px "Trebuchet MS", sans-serif'), d.x, 31, d.z, false); for (const y of [28, 34]) add(statics, new THREE.CylinderGeometry(7.3, 7.3, 0.5, 40), brass, d.x, y, d.z, false); }

  // ---------- kiosks, plants, benches, shop furniture ----------
  const kiosks = [['SUGARCANE & LIME', '#2d6a2f', '#f3f7d8', 0x3f8a4a], ['MASALA CHAI', '#7a2a14', '#ffe2b0', 0xa8452a], ['KULFI ON A STICK', '#c2478a', '#fff0f6', 0xd86a9e], ['JALEBI HOT', '#e08a1e', '#3a1f10', 0xe0a02a]]; let kn = 0;
  for (const q of plan.solids) if (q.kind === 'kiosk') {
    const [txt, back, ink, col] = kiosks[kn++ % 4], g = new THREE.Group(), w = q.w, d = q.d, c = std(col, 0.5), sign = words(txt, back, ink); g.position.set(q.x, 0, q.z); add(g, slab(w, 9.6, d, 0.6, 0, 4.9, 0), c, 0, 0, 0); add(g, slab(w + 0.2, 0.8, d + 0.2, 0.3, 0, 10, 0), stone, 0, 0, 0);
    for (const a of [1, -1]) for (const e of [1, -1]) add(g, new THREE.CylinderGeometry(0.35, 0.35, 12, 10), steel, a * (w / 2 - 1), 16, e * (d / 2 - 1)); add(g, slab(w, 3.6, d, 0.5, 0, 22.2, 0), white, 0, 0, 0);
    for (const e of [1, -1]) { const p = add(g, new THREE.PlaneGeometry(w - 3, 3.1), sign, 0, 22.2, e * (d / 2 + 0.06), false); p.rotation.y = e > 0 ? 0 : Math.PI; for (let k = 0; k < 12; k++) add(g, new THREE.BoxGeometry(w / 13, 6, 0.1), k % 2 ? white : c, (k - 5.5) * w / 12.5, 5, e * (d / 2 + 0.06), false); } add(g, new THREE.BoxGeometry(w - 4, 0.3, d - 4), lamp, 0, 20.3, 0, false);
    for (let k = 0; k < 9; k++) { const m = add(g, new THREE.CylinderGeometry(0.75, 0.6, 2.6, 12), pack[(k + kn) % 6], (k - 4) * 2.4, 11.7, span(-4, 4)); m.rotation.y = k; } add(g, new THREE.CylinderGeometry(1.6, 1.6, 4.4, 18), steel, w / 2 - 3.4, 12.6, 0); statics.add(g);
  }
  const bag = K.clump(), soil = std(0x2c2118, 1), pots = [std(0xf1ece2, 0.35), std(0x3b4046, 0.5), tex(TX.marble(0xb5603a, 0x8a4528, 0.1))], trunk = tex(P.bark);
  const leafy = (x, y, z, r, n, size, tint) => { for (let i = 0; i < n; i++) { const a = rnd() * TAU, u = rnd(), c = Math.sqrt(1 - u * u), q = r * (0.6 + rnd() * 0.45); bag.spray(x + Math.cos(a) * c * q, y + u * q * 0.95 - r * 0.1, z + Math.sin(a) * c * q, size * (0.8 + rnd() * 0.5), Math.cos(a) * c, u, Math.sin(a) * c, 0.55 + u * 0.45, tint); } };
  plan.solids.filter(q => q.kind === 'planter').forEach((q, i) => {
    add(statics, new THREE.LatheGeometry([[0, 0], [3.6, 0], [3.8, 0.4], [5, 7.2], [5, 8], [4.3, 8], [4.2, 7]].map(p => new THREE.Vector2(...p)), 30), pots[i % 3], q.x, 0, q.z); add(statics, new THREE.CylinderGeometry(4.3, 4.3, 0.4, 24), soil, q.x, 7, q.z, false);
    if (i % 3 === 2) { leafy(q.x, 8.4, q.z, 5.4, 110, 4.6, [0.8, 1.05, 0.7]); return; }
    const h = span(20, 30), lean = span(-2, 2); add(statics, scaleUv(tube([[q.x, 6, q.z], [q.x + lean * 0.4, h * 0.5, q.z], [q.x + lean, h, q.z + lean * 0.4]], 0.6, 8, 8), 6, 1), trunk, 0, 0, 0);
    if (i % 3) leafy(q.x + lean, h, q.z, 8, 190, 5.6, [0.85, 1, 0.75]); else for (let k = 0; k < 14; k++) { const a = k * 2.4, r = 11 + (k % 3) * 2, up = 5 + (k % 4) * 1.6; for (let t = 0.12; t < 1; t += 0.09) for (const s of [1, -1]) bag.spray(q.x + lean + Math.cos(a) * r * t - Math.sin(a) * s * 1.1, h + up * Math.sin(t * 2.6) - t * t * 5, q.z + Math.sin(a) * r * t + Math.cos(a) * s * 1.1, 4.2 - t * 1.4, Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4, 0.75 + t * 0.2, [0.7, 1.05, 0.6], 0.25); }
  });
  for (const q of plan.solids) if (q.kind === 'bed') { add(statics, scaleUv(new THREE.BoxGeometry(q.w, q.high, q.d), 0.6, 0.3), stone, q.x, q.high / 2, q.z); box(q.w + 0.6, 0.8, q.d + 0.6, oak, q.x, q.high - 0.2, q.z, true); box(q.w - 3, 0.5, q.d - 3, soil, q.x, q.high + 0.2, q.z); box(q.w + 0.3, 0.5, q.d + 0.3, warm, q.x, 0.9, q.z);
    for (let z = -q.d / 2 + 5; z < q.d / 2 - 3; z += 5) { leafy(q.x + span(-2, 2), q.high, q.z + z, span(3.4, 5), 46, 4, pick([[0.8, 1.05, 0.7], [1, 1, 0.7], [0.7, 0.95, 0.8]])); for (let k = 0; k < 5; k++) add(statics, new THREE.IcosahedronGeometry(span(0.35, 0.6), 1), pack[Math.floor(rnd() * 2) * 4 || (rnd() < 0.5 ? 0 : 1)], q.x + span(-5, 5), q.high + span(3.2, 5.6), q.z + z + span(-2, 2), false); } }
  bag.mesh(K.hedgeLeaf());
  for (const [x, z, along] of plan.benches) { const g = new THREE.Group(); g.position.set(x, 0, z); if (!along) g.rotation.y = Math.PI / 2; for (const e of [-1, 1]) { add(g, slab(BENCH.leg * 2, 4, BENCH.deep * 2, 0.3, e * BENCH.half, 2, 0), dark, 0, 0, 0); } for (let k = 0; k < 5; k++) add(g, slab(BENCH.half * 2 + 4, 0.7, 1.1, 0.15, 0, 4.5, (k - 2) * 1.35), oak, 0, 0, 0); statics.add(g); }
  for (const q of plan.solids) {
    if (q.kind === 'rack') { const g = new THREE.Group(), L = Math.max(q.w, q.d); g.position.set(q.x, 0, q.z); if (q.d > q.w) g.rotation.y = Math.PI / 2; for (const e of [-1, 1]) { for (const s of [-1, 1]) add(g, new THREE.CylinderGeometry(0.25, 0.25, 12.6, 8), steel, e * (L / 2 - 0.6), 6.3, s * 2.6); add(g, new THREE.BoxGeometry(0.6, 0.6, 9), steel, e * (L / 2 - 0.6), 0.4, 0); } for (const s of [-1, 1]) { add(g, new THREE.CylinderGeometry(0.22, 0.22, L, 8).rotateZ(Math.PI / 2), steel, 0, 12.6, s * 2.6); for (let x = -L / 2 + 1.6; x < L / 2 - 1.2; x += span(0.95, 1.5)) { const h = span(7.5, 9.6), m = add(g, slab(0.6, h, 4.2, 0.2, 0, 0, 0), pick(pack), x, 12.2 - h / 2, s * 2.2); m.rotation.y = span(-0.12, 0.12); } } statics.add(g); }
    if (q.kind === 'table') { add(statics, new THREE.CylinderGeometry(q.r, q.r, 0.8, 36), oak, q.x, 7.4, q.z); add(statics, new THREE.CylinderGeometry(q.r - 0.6, q.r - 0.2, 7, 30), cream, q.x, 3.5, q.z); for (let k = 0; k < 8; k++) for (let i = 0; i < 4; i++) { const a = k / 8 * TAU, m = box(3, 0.6, 2.4, pack[(k + i) % 6], q.x + Math.cos(a) * 4.6, 8.1 + i * 0.62, q.z + Math.sin(a) * 4.6, true); m.rotation.y = -a; } }
    if (q.kind === 'till') { box(q.w, 9, q.d, oak, q.x, 4.5, q.z, true); box(q.w, 1, q.d, stone, q.x, 9.5, q.z, true); box(3, 2.4, 0.4, dark, q.x + 5, 11.8, q.z, true); box(2.6, 2, 0.1, glow(0.6, 1.2, 1.6), q.x + 5, 11.8, q.z + 0.25); }
    if (q.kind === 'sign') { const face = words('WET FLOOR', '#f4c21f', '#17181a', 256, 384, '900 46px "Segoe UI", sans-serif'); for (const s of [1, -1]) { const m = add(statics, new THREE.BoxGeometry(2.5, 6.8, 0.14), face, q.x, 3.2, q.z + s * 0.75); m.rotation.x = s * -0.2; } }
  }

  // ---------- special floors, ramps ----------
  const rugs = [TX.carpet(0x7a2f3c), TX.carpet(0x2f4a5c)];
  plan.zones.forEach((q, i) => {
    if (q.kind === 'carpet') lie(q.r ? scaleUv(new THREE.CircleGeometry(q.r, 56), 4, 4) : scaleUv(new THREE.PlaneGeometry(q.w, q.d), q.w / 14, q.d / 14), tex(rugs[q.r ? 0 : i % 2], offs(2)), q.x, q.z, 0.03);
    if (q.kind === 'wet') { const pts = []; for (let k = 0; k < 70; k++) { const a = k / 70 * TAU, r = q.r * (1 + Math.sin(a * 3 + i) * 0.07 + Math.sin(a * 7) * 0.04); pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r)); } lie(new THREE.ShapeGeometry(new THREE.Shape(pts)), new THREE.MeshStandardMaterial({ color: 0x4f6a72, roughness: 0.03, envMapIntensity: 2.4, transparent: true, opacity: 0.42, depthWrite: false, ...offs(3) }), q.x, q.z, 0.04); }
  });
  { const t = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#05090b'; g.fillRect(0, 0, w, h); g.fillStyle = '#35c8ff'; g.beginPath(); for (const [x, y] of [[12, 92], [64, 30], [116, 92], [116, 122], [64, 66], [12, 122]]) g.lineTo(x, y); g.fill(); }, { repeat: true, aniso: 8 }), ribs = canvasTex(64, 16, (g, w, h) => { g.fillStyle = '#4a4f54'; g.fillRect(0, 0, w, h); g.fillStyle = '#23262a'; for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 2, h); }, { repeat: true });
    const mat = new THREE.MeshStandardMaterial({ map: ribs, roughness: 0.5, metalness: 0.3, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1.7, ...offs(3) });
    for (const q of plan.zones) if (q.kind === 'belt') { const L = Math.max(q.w, q.d), w = Math.min(q.w, q.d), g = scaleUv(new THREE.PlaneGeometry(w, L), 1, L / w); lie(g, mat, q.x, q.z, 0.05, q.h + Math.PI); for (const s of [1, -1]) { const m = box(0.7, 0.14, L, steel, q.x + Math.cos(q.h) * s * (w / 2 + 0.3), 0.07, q.z - Math.sin(q.h) * s * (w / 2 + 0.3)); m.rotation.y = q.h; } }
    world.ticks.push(time => { t.offset.y = -(time * 1.5 % 1); }); }
  const chevron = canvasTex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#ffc93c'; for (const o of [0, 86]) { g.beginPath(); for (const [x, y] of [[30, 120], [128, 30], [226, 120], [226, 162], [128, 78], [30, 162]]) g.lineTo(x, y + o - 6); g.fill(); } }, { aniso: 8 }), stick = new THREE.MeshStandardMaterial({ map: chevron, transparent: true, roughness: 0.35, depthWrite: false, opacity: 0.9, ...offs(4) });
  for (const q of plan.ramps) { const s = new THREE.Shape([[0, 0], [q.len, 0], [q.len, q.high]].map(p => new THREE.Vector2(...p))), g = new THREE.Group(); g.position.set(q.x, 0, q.z); g.rotation.y = q.h; add(g, new THREE.ExtrudeGeometry(s, { depth: q.hw * 2, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(q.hw, 0, 0), oak, 0, 0, 0); const a = Math.atan2(q.high, q.len), p = add(g, new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2).rotateY(Math.PI), stick, 0, q.high / 2 + 0.07, q.len / 2, false); p.rotation.x = -a; for (const e of [1, -1]) add(g, new THREE.BoxGeometry(0.3, 0.3, q.len / Math.cos(a)), warm, e * (q.hw - 0.1), q.high / 2 + 0.1, q.len / 2, false).rotation.x = -a; statics.add(g); }

  // ---------- which way to go: gates, arrows on the floor, the start ----------
  const route = []; for (let m = 70; m < track.length - 40; m += 46) { const p = trackPoint(track, m / track.spacing, 0); if (F.room(p.x, p.z, 5) > 4 && !F.ramp(p.x, p.z)) route.push(new THREE.PlaneGeometry(7.4, 7.4).rotateX(-Math.PI / 2).rotateY(p.h + Math.PI).translate(p.x, 0.04, p.z)); }
  { const m = new THREE.Mesh(mergeGeometries(route), stick); m.renderOrder = 3; m.receiveShadow = true; scene.add(m); }
  const gates = F.gates.map((q, k) => {
    const g = new THREE.Group(), w = q.half * 2, light = new THREE.MeshBasicMaterial({ color: 0xffffff }), face = canvasTex(1024, 160, (c, W2, h) => { c.fillStyle = '#10131a'; c.fillRect(0, 0, W2, h); c.fillStyle = '#ffd23c'; c.font = '900 92px "Arial Black", "Segoe UI", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(k ? `GATE ${k}` : 'START  /  FINISH', W2 / 2, h / 2 + 6); for (const s of [1, -1]) for (let i = 0; i < 3; i++) { const x = W2 / 2 + s * (330 + i * 56) + (k ? 0 : s * 40); c.beginPath(); for (const [a, b] of [[-30, 92], [0, 42], [30, 92], [30, 120], [0, 72], [-30, 120]]) c.lineTo(x + a, b); c.fill(); } }, { aniso: 8 }), back = canvasTex(256, 40, (c, a, b) => { c.fillStyle = '#10131a'; c.fillRect(0, 0, a, b); c.fillStyle = '#c2271e'; c.font = '900 26px "Segoe UI", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('WRONG WAY', a / 2, b / 2 + 1); });
    g.position.set(q.x, 0, q.z); g.rotation.y = q.h; const put = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
    for (const s of [1, -1]) { put(new THREE.BoxGeometry(1.2, 34, 1.6), dark, s * (q.half - 0.7), 17, 0); put(new THREE.BoxGeometry(0.5, 33, 0.5), light, s * (q.half - 1.5), 16.5, -0.6); put(new THREE.BoxGeometry(0.16, HALL - 36, 0.16), dark, s * 26, 36 + (HALL - 36) / 2, 0); }
    put(new THREE.BoxGeometry(w, 2, 1.6), dark, 0, 35, 0); put(new THREE.BoxGeometry(w - 2, 0.5, 0.5), light, 0, 33.8, -0.6); put(new THREE.BoxGeometry(47, 8, 1.2), dark, 0, 29.6, 0);
    const sign = put(new THREE.PlaneGeometry(45, 7), new THREE.MeshBasicMaterial({ map: face }), 0, 29.6, -0.65); sign.rotation.y = Math.PI; put(new THREE.PlaneGeometry(45, 7), new THREE.MeshBasicMaterial({ map: back }), 0, 29.6, 0.65);
    const line = put(new THREE.PlaneGeometry(w - 2, 1.4).rotateX(-Math.PI / 2), light.clone(), 0, 0.05, 0); Object.assign(line.material, offs(5)); line.renderOrder = 4; scene.add(g); return { light, line: line.material, sign: sign.material };
  });
  // the next gate glows, the others are dim
  world.setGate = next => gates.forEach((q, k) => { const on = k === next; q.on = on; if (!on) { q.light.color.setRGB(0.16, 0.2, 0.24); q.line.color.setRGB(0.2, 0.24, 0.28); } q.sign.color.setScalar(on ? 1.5 : 0.42); }); world.setGate(0);
  world.ticks.push(time => { for (const q of gates) if (q.on) { const p = 2.2 + Math.sin(time * 5) * 0.8; q.light.color.setRGB(p, p * 0.72, p * 0.12); q.line.color.copy(q.light.color); } });
  { // start: a chequered strip, places on the grid, and five lamps hung from the ceiling further on
    const g0 = F.gates[0], ch = canvasTex(512, 64, (g, w, h) => { for (let y = 0; y < 2; y++) for (let x = 0; x < 16; x++) { g.fillStyle = (x + y) % 2 ? '#17181a' : '#f4f1e8'; g.fillRect(x * 32, y * 32, 32, 32); } }, { aniso: 8 }); const m = lie(new THREE.PlaneGeometry(40, 5), std(0xffffff, 0.3, { map: ch, ...offs(4) }), g0.x + g0.fx * 3.6, g0.z + g0.fz * 3.6, 0.045, g0.h); m.renderOrder = 3;
    const chalk = std(0xffffff, 0.5, offs(4)); for (let k = 0; k < 8; k++) { const p = trackPoint(track, -(9 + Math.floor(k / 2) * 9 + (k % 2) * 4.5 - 2.7) / track.spacing, k % 2 ? -3.2 : 3.2); lie(new THREE.PlaneGeometry(3, 0.34), chalk, p.x, p.z, 0.045, p.h).renderOrder = 3; }
    const g = new THREE.Group(); g.position.set(g0.x + g0.fx * 44, 0, g0.z + g0.fz * 44); g.rotation.y = g0.h; add(g, slab(20, 5, 1.6, 0.5, 0, 21, 0), dark, 0, 0, 0, false); for (const s of [1, -1]) add(g, new THREE.BoxGeometry(0.16, HALL - 23, 0.16), dark, s * 8, 23 + (HALL - 23) / 2, 0, false); for (let i = 0; i < 5; i++) { const lm = new THREE.MeshBasicMaterial({ color: 0x2a2a2a }), l = add(g, new THREE.SphereGeometry(1.35, 20, 14), lm, (i - 2) * 3.8, 21, -0.7, false); l.userData.live = true; world.startLights.push(lm); } statics.add(g);
  }

  // ---------- kites: the city flies them by the thousand every January ----------
  { const n = 54, geo = new THREE.BufferGeometry(), c = [[1, 1, 1], [0.25, 0.25, 0.25]]; geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 4, 0, -3.4, 0, 0.4, 0, -4, 0, 0, 4, 0, 0, -4, 0, 3.4, 0, 0.4, 0, -4, 0, -1.1, -6.4, 0.2, 1.1, -6.4, 0.2], 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute([...c[0], ...c[0], ...c[0], 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, ...c[0], ...c[1], ...c[1]], 3)); geo.computeVertexNormals();
    const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.7, emissive: 0xffffff, emissiveIntensity: 0.05 }), n), o = new THREE.Object3D(), at = [], lines = [];
    for (let k = 0; k < n; k++) { const x = span(-80, 80), z = span(-172, 172), y = span(58, 140), s = span(1.1, 2.2); at.push([x, y, z, s, rnd() * 6, span(-0.5, 0.5)]); im.setColorAt(k, new THREE.Color(pick([0xd8402c, 0xf2b01e, 0x1f7fb8, 0x2e9a57, 0xe85d9a, 0x7a3fb0, 0xffffff, 0xff7a2a]))); lines.push(x, y + 3 * s, z, x, TOP, z); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)); scene.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xd8d2c4, transparent: true, opacity: 0.35 }))); im.frustumCulled = false; scene.add(im);
    world.ticks.push(time => { at.forEach(([x, y, z, s, ph, tilt], k) => { o.position.set(x, y + Math.sin(time * 0.7 + ph) * 0.5, z); o.rotation.set(0.25, ph + Math.sin(time * 0.4 + ph) * 0.5, tilt + Math.sin(time * 0.9 + ph) * 0.12); o.scale.setScalar(s); o.updateMatrix(); im.setMatrixAt(k, o.matrix); }); im.instanceMatrix.needsUpdate = true; }); }

  // ---------- baking, the shine of the floor, and the people ----------
  bakeStatic(statics);
  const under = new THREE.Group(); under.scale.y = -1; under.visible = false; scene.add(under);
  for (const m of statics.children) if (m.isMesh) { const t = new THREE.Mesh(m.geometry, m.material); under.add(t); }
  let people = null;
  world.setCrowd = crowd => { if (!people) { people = new People(scene, crowd, under); people.low = !!world.peopleLow; } };
  world.drawCrowd = (crowd, camera) => { if (people) people.draw(crowd.people, camera); };
  // High: the floor really mirrors the hall. Otherwise it only catches the light
  world.onQuality = q => { const on = !!q.bloom; under.visible = on; world.floorShine.value = on ? 1 : 0; if (floorMat.transparent !== on) { floorMat.transparent = on; floorMat.needsUpdate = true; } if (people) people.low = q.density < 0.5; world.peopleLow = q.density < 0.5; };
}
