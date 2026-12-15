// Small helpers shared by world.js and garden.js.
import * as THREE from 'three';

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
export function sweep(track, segs, vTile, keep = null) {
  const n = track.n;
  const tiles = Math.max(1, Math.round(track.length / vTile));
  const pos = [], uv = [], idx = [];
  for (const [A, B] of segs) {
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const k = i % n;
      const v = (i / n) * tiles;
      pos.push(track.px[k] + track.nx[k] * A[0], A[1], track.pz[k] + track.nz[k] * A[0]);
      pos.push(track.px[k] + track.nx[k] * B[0], B[1], track.pz[k] + track.nz[k] * B[0]);
      uv.push(A[2], v, B[2], v);
    }
    for (let i = 0; i < n; i++) {
      if (keep && !keep(i)) continue;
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
