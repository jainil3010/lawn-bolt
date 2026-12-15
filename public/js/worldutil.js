// Small helpers shared by world.js and garden.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
export function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = opts.aniso || 4;
  return t;
}

// Sweep flat strips along the centre line. segs: [[latA, yA, uA], [latB, yB, uB]] pairs.
// keep(i) can leave out some samples, so different stretches get different materials.
// Strips follow the height of the road and stop at gaps. A 4th value, true, makes that edge's height absolute instead.
export function sweep(track, segs, vTile, keep = null) {
  const n = track.n;
  const tiles = Math.max(1, Math.round(track.length / vTile));
  const pos = [], uv = [], idx = [];
  for (const [A, B] of segs) {
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const k = i % n;
      const v = (i / n) * tiles;
      const y0 = track.y[k];
      pos.push(track.px[k] + track.nx[k] * A[0], A[3] === true ? A[1] : A[1] + y0, track.pz[k] + track.nz[k] * A[0]);
      pos.push(track.px[k] + track.nx[k] * B[0], B[3] === true ? B[1] : B[1] + y0, track.pz[k] + track.nz[k] * B[0]);
      uv.push(A[2], v, B[2], v);
    }
    for (let i = 0; i < n; i++) {
      if (track.open[i] || (keep && !keep(i))) continue;
      const a = base + i * 2, b = a + 1, a2 = a + 2, b2 = a + 3;
      idx.push(a, b, a2, b, b2, a2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Merge every mesh under `root` that never moves into one mesh per material, so a garden
// full of things costs only a few draw calls. Anything under userData.live is left alone.
export function bakeStatic(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), lots = new Map(), m4 = new THREE.Matrix4(), old = [];
  const walk = o => {
    if (o.userData.live) return;
    if (o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material)) {
      const key = o.material.uuid + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0);
      if (!lots.has(key)) lots.set(key, { mat: o.material, cast: o.castShadow, recv: o.receiveShadow, geos: [] });
      lots.get(key).geos.push(plain(o.geometry, o.material.vertexColors).applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld))); old.push(o);
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  for (const o of old) o.removeFromParent();
  for (const l of lots.values()) {
    const m = new THREE.Mesh(l.geos.length > 1 ? mergeGeometries(l.geos) : l.geos[0], l.mat);
    m.castShadow = l.cast; m.receiveShadow = l.recv; root.add(m);
  }
  return root;
}
export function plain(geo, colors) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(), n = g.attributes.position.count;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (colors && !g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k) && !(colors && k === 'color')) g.deleteAttribute(k);
  g.morphAttributes = {}; g.clearGroups(); return g;
}
export function scaleUv(geo, su, sv, ou = 0, ov = 0) {
  const a = geo.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * su + ou, a.getY(i) * sv + ov);
  return geo;
}
// A box whose wood grain runs along its longest side, at true scale, with a random cut of the plank.
export function plankBox(w, h, d, rnd, uSize = 2.6, vSize = 10.4) {
  const g = new THREE.BoxGeometry(w, h, d), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  const size = [w, h, d], long = size.indexOf(Math.max(w, h, d)), ou = rnd(), ov = rnd();
  for (let i = 0; i < p.count; i++) {
    const nn = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))], face = nn.indexOf(Math.max(...nn)), q = [p.getX(i), p.getY(i), p.getZ(i)];
    const rest = [0, 1, 2].filter(k => k !== face), va = rest.includes(long) ? long : rest[0], ua = rest.find(k => k !== va);
    uv.setXY(i, q[ua] / uSize + ou, q[va] / vSize + ov);
  }
  return g;
}
// Leaves and blades are lit by the direction they were given, not by which side faces you.
export function softLeaf(mat) {
  mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); };
  mat.customProgramCacheKey = () => 'softLeaf';
  return mat;
}
