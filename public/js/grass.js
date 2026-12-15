// Real blades of grass around the camera. A square of tufts wraps round as you drive, and a
// map of the garden says how tall the grass is at each spot (none on the track or under timber).
import * as THREE from 'three';
import { vnoise } from './worldutil.js';

// lawn shade at a point, shared with the ground underneath so the two blend together
export const lawnTone = (x, z) => 0.5 + (vnoise(x * 0.035, z * 0.035) - 0.5) * 0.75 + (vnoise(x * 0.13 + 9, z * 0.13) - 0.5) * 0.3 + (Math.floor((z + 1000) / 16) % 2 ? 0.07 : -0.07);

// bare(x, z): true where no grass grows at all
export function createGrass({ track, rnd, area, holes, bare = null }) {
  const C = track.cfg, { x0, x1, z0, z1 } = area, edge = C.halfWidth + C.kerbWidth, wo = C.wallOffset;
  // ----- height map
  const W = 1024, H = 720, sx = (x1 - x0) / W, sz = (z1 - z0) / H, near = new Float32Array(W * H).fill(9801), deck = new Uint8Array(W * H), R = 17, step = Math.max(1, Math.floor(0.8 / track.spacing));
  for (let i = 0; i < track.n; i += step) {
    const a0 = Math.max(0, Math.floor((track.px[i] - R - x0) / sx)), a1 = Math.min(W - 1, Math.ceil((track.px[i] + R - x0) / sx));
    const b0 = Math.max(0, Math.floor((track.pz[i] - R - z0) / sz)), b1 = Math.min(H - 1, Math.ceil((track.pz[i] + R - z0) / sz));
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
      const dx = x0 + (a + 0.5) * sx - track.px[i], dz = z0 + (b + 0.5) * sz - track.pz[i], d = dx * dx + dz * dz, k = b * W + a;
      if (d < near[k]) near[k] = d;
      if (track.kind[i] && d < (wo + 1.2) * (wo + 1.2)) deck[k] = 1;      // under a bridge or an earth bank
    }
  }
  const data = new Uint8Array(W * H * 4);
  for (let b = 0; b < H; b++) for (let a = 0; a < W; a++) {
    const k = b * W + a, d = Math.sqrt(near[k]), x = x0 + (a + 0.5) * sx, z = z0 + (b + 0.5) * sz, n = vnoise(x * 0.5, z * 0.5);
    let h = 0.5 + n * 0.16;
    if (d < edge + 0.25) h = 0;
    else if (d < wo - 0.25) h = 0.42 + (d - edge) * 0.09 + n * 0.34;
    else if (d < wo + 1.05) h = 0;
    else if (d < wo + 4.5) h += (1 - (d - wo - 1.05) / 3.45) * (0.35 + n * 0.4);
    if (deck[k] || (bare && bare(x, z))) h = 0;
    data[k * 4] = Math.min(255, h * 170); data[k * 4 + 1] = Math.max(0, Math.min(255, lawnTone(x, z) * 255)); data[k * 4 + 3] = 255;
  }
  for (const [hx, hz, r] of holes) {                      // bare spots under pots, rocks and so on
    for (let b = Math.max(0, Math.floor((hz - r - z0) / sz)); b <= Math.min(H - 1, (hz + r - z0) / sz); b++) for (let a = Math.max(0, Math.floor((hx - r - x0) / sx)); a <= Math.min(W - 1, (hx + r - x0) / sx); a++) {
      if (Math.hypot(x0 + (a + 0.5) * sx - hx, z0 + (b + 0.5) * sz - hz) < r) data[(b * W + a) * 4] = 0;
    }
  }
  const mask = new THREE.DataTexture(data, W, H, THREE.RGBAFormat); mask.magFilter = mask.minFilter = THREE.LinearFilter; mask.needsUpdate = true;

  // ----- one tuft: thin, curved, pointed blades (position.xy = width/height along blade, z = how far it leans)
  const pos = [], root = [], idx = [], BL = 9;
  for (let k = 0; k < BL; k++) {
    const a = k * 2.4 + rnd(), r = Math.sqrt(rnd()) * 0.62, lean = 0.12 + rnd() * 0.5, tall = 0.6 + rnd() * 0.62, b = pos.length / 3;
    for (const [w, t] of [[-1, 0], [1, 0], [-0.82, 0.5], [0.82, 0.5], [0, 1]]) { pos.push(w, t, lean); root.push(Math.cos(a) * r, Math.sin(a) * r, a, tall); }
    idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4);
  }
  const FULL = 12500, inst = new Float32Array(FULL * 4);
  for (let i = 0; i < inst.length; i++) inst[i] = rnd();
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('aRoot', new THREE.Float32BufferAttribute(root, 4));
  g.setAttribute('aI', new THREE.InstancedBufferAttribute(inst, 4)); g.setIndex(idx); g.instanceCount = FULL;

  const u = { uMask: { value: mask }, uBox: { value: new THREE.Vector4(x0, z0, x1 - x0, z1 - z0) }, uC: { value: new THREE.Vector3(0, 0, 96) }, uTime: { value: 0 } };
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = `attribute vec4 aRoot; attribute vec4 aI; uniform sampler2D uMask; uniform vec4 uBox; uniform vec3 uC; uniform float uTime; varying vec3 vTint;
      ${sh.vertexShader}`
      .replace('#include <beginnormal_vertex>', `
        vec2 gp = aI.xy * uC.z; gp = uC.xy + mod(gp - uC.xy + uC.z * 0.5, uC.z) - uC.z * 0.5;
        float ga = aI.z * 6.2832, gc = cos(ga), gs = sin(ga); mat2 gm = mat2(gc, gs, -gs, gc);
        vec2 wp = gp + gm * aRoot.xy; vec4 mk = texture2D(uMask, (wp - uBox.xy) / uBox.zw);
        vec2 inb = step(uBox.xy, wp) * step(wp, uBox.xy + uBox.zw);
        float far = length(wp - uC.xy) / (uC.z * 0.5);
        float gh = mk.r * 1.5 * aRoot.w * (0.75 + aI.w * 0.5) * smoothstep(1.0, 0.78, far) * inb.x * inb.y;
        vec2 gd = vec2(cos(ga + aRoot.z), sin(ga + aRoot.z));
        vec3 objectNormal = normalize(vec3(gd.x * 0.45, 1.0, gd.y * 0.45));`)
      .replace('#include <begin_vertex>', `
        float gt = position.y, cd = length(wp - cameraPosition.xz);
        float bend = position.z * gt * gt * gh;
        float gust = sin(uTime * 1.9 + wp.x * 0.16 + wp.y * 0.11) * 0.06 + sin(uTime * 4.3 + wp.x * 0.7 + aI.w * 6.0) * 0.025;
        float gw = (0.026 + aI.w * 0.016) * (1.0 + cd * 0.035) * position.x * step(0.02, gh);
        vec3 transformed = vec3(wp.x + gd.x * bend - gd.y * gw + gust * gt * gt * gh, gh * gt * (1.0 - position.z * 0.25 * gt), wp.y + gd.y * bend + gd.x * gw + gust * 0.6 * gt * gt * gh);
        vec3 lush = mix(vec3(0.075, 0.118, 0.022), vec3(0.165, 0.2, 0.052), clamp(mk.g * 0.75 + aI.w * 0.3 - 0.05, 0.0, 1.0));
        lush = mix(lush, vec3(0.34, 0.28, 0.12), step(0.93, fract(aI.w * 17.0 + aRoot.z)) * 0.8);
        vTint = lush * mix(0.42, 1.3, gt);`);
    sh.fragmentShader = `varying vec3 vTint;\n${sh.fragmentShader}`
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vTint;');
  };
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.receiveShadow = true;
  const dir = new THREE.Vector3();
  return {
    mesh,
    update(time, camera) {
      camera.getWorldDirection(dir); dir.y = 0; dir.normalize();
      const S = u.uC.value.z; u.uC.value.x = camera.position.x + dir.x * S * 0.36; u.uC.value.y = camera.position.z + dir.z * S * 0.36; u.uTime.value = time;
    },
    dispose() { mask.dispose(); },
    setQuality(density, size) { g.instanceCount = Math.round(FULL * density); u.uC.value.z = size; },
  };
}
