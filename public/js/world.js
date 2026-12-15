// Builds everything you see except the cars: sky, sun, island terrain, sea, the
// circuit itself and the scenery around it. All of it is generated in code.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { THEME } from './theme.js';
import { trackPoint } from './trackcore.js';

// ---------- small helpers ----------
function mulberry(seed) {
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
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, z) {
  return vnoise(x, z) * 0.55 + vnoise(x * 2.1 + 17, z * 2.1 - 9) * 0.3 + vnoise(x * 4.3 - 5, z * 4.3 + 31) * 0.15;
}
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function canvasTex(w, h, draw, opts = {}) {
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
function sweep(track, segs, vTile) {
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

// ---------- the world ----------
export function createWorld(renderer, track) {
  const C = track.cfg;
  const scene = new THREE.Scene();
  const rnd = mulberry(20261125);
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const sunDir = new THREE.Vector3(...THEME.sunDir).normalize();
  const world = { scene, sunDir, startLights: [], spinners: [], floaters: [] };

  scene.fog = new THREE.Fog(THEME.fog.color, THEME.fog.near, THEME.fog.far);

  // ----- sky dome
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color(THEME.sky.top) }, mid: { value: new THREE.Color(THEME.sky.mid) },
      horizon: { value: new THREE.Color(THEME.sky.horizon) }, below: { value: new THREE.Color(THEME.sky.below) },
      sunDir: { value: sunDir }, sunColor: { value: new THREE.Color(THEME.sunDisc) },
    },
    vertexShader: `varying vec3 vDir;
      void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; uniform vec3 below; uniform vec3 sunDir; uniform vec3 sunColor;
      varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.16, h));
        col = mix(col, top, smoothstep(0.08, 0.62, h));
        col = mix(col, below, smoothstep(0.0, -0.3, h));
        float s = max(dot(d, sunDir), 0.0);
        col += sunColor * (pow(s, 1400.0) * 5.0 + pow(s, 70.0) * 0.55 + pow(s, 7.0) * 0.28);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 16), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -10;
  scene.add(sky);
  world.sky = sky;

  // reflections for car paint and the sea come from the sky itself
  const pmrem = new THREE.PMREMGenerator(renderer);
  const skyScene = new THREE.Scene();
  skyScene.add(new THREE.Mesh(sky.geometry, skyMat));
  const envMap = pmrem.fromScene(skyScene, 0, 1, 5000).texture;
  pmrem.dispose();
  world.envMap = envMap;

  // ----- lights
  const hemi = new THREE.HemisphereLight(THEME.hemi.sky, THEME.hemi.ground, THEME.hemi.intensity);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(THEME.sunLight.color, THEME.sunLight.intensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.near = 1; sc.far = 320;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
  scene.add(sun); scene.add(sun.target);
  world.sun = sun;

  // ----- terrain: flat round the circuit, hills beyond, sea all around
  const ISLAND_C = { x: 0, z: 150 };
  const sx = [], sz = [];
  for (let i = 0; i < track.n; i += 4) { sx.push(track.px[i]); sz.push(track.pz[i]); }
  function trackDist(x, z) {
    let best = Infinity;
    for (let i = 0; i < sx.length; i++) { const dx = x - sx[i], dz = z - sz[i], d = dx * dx + dz * dz; if (d < best) best = d; }
    return Math.sqrt(best);
  }
  function rawHeight(x, z) {
    const d = trackDist(x, z);
    const hills = fbm(x * 0.0065 + 3.1, z * 0.0065 + 7.7);
    const rise = smooth(18, 120, d);
    let h = rise * (1.5 + hills * hills * 62);
    const north = smooth(-36, -92, z);                                   // the coast along the main straight
    const r = Math.hypot(x - ISLAND_C.x, z - ISLAND_C.z);
    const edge = smooth(500, 760, r + (vnoise(x * 0.01, z * 0.01) - 0.5) * 160);
    const coast = Math.max(north, edge);
    h = h * (1 - coast) - coast * 7;
    return { h: h - 0.12, d, coast };
  }
  const SIZE = 2000, SEG = 200, CELL = SIZE / SEG;
  const heights = new Float32Array((SEG + 1) * (SEG + 1));
  const tGeo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  tGeo.rotateX(-Math.PI / 2);
  tGeo.translate(ISLAND_C.x, 0, ISLAND_C.z);
  const tp = tGeo.attributes.position;
  const tcol = new Float32Array(tp.count * 3);
  const cG0 = new THREE.Color(THEME.grass[0]), cG1 = new THREE.Color(THEME.grass[1]), cDry = new THREE.Color(THEME.dryGrass);
  const cRock = new THREE.Color(THEME.rock), cSand = new THREE.Color(THEME.sand), tmpC = new THREE.Color();
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i), z = tp.getZ(i);
    const { h, coast } = rawHeight(x, z);
    tp.setY(i, h);
    heights[i] = h;
    const nz1 = vnoise(x * 0.03, z * 0.03), nz2 = vnoise(x * 0.11 + 40, z * 0.11);
    tmpC.copy(cG0).lerp(cG1, nz1 * 0.7 + nz2 * 0.3);
    tmpC.lerp(cDry, smooth(9, 24, h) * 0.75);
    tmpC.lerp(cRock, smooth(24, 44, h) * 0.85);
    if (coast > 0.01) tmpC.lerp(cSand, smooth(2.2, 0.5, h));
    tcol[i * 3] = tmpC.r; tcol[i * 3 + 1] = tmpC.g; tcol[i * 3 + 2] = tmpC.b;
  }
  tGeo.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
  tGeo.computeVertexNormals();
  const grassTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) {
      const v = 190 + Math.floor(rnd() * 65);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 3);
    }
  }, { repeat: true, aniso: maxAniso });
  grassTex.repeat.set(SIZE / 9, SIZE / 9);
  const terrain = new THREE.Mesh(tGeo, new THREE.MeshLambertMaterial({ vertexColors: true, map: grassTex }));
  terrain.receiveShadow = true;
  scene.add(terrain);

  function heightAt(x, z) {
    const gx = (x - (ISLAND_C.x - SIZE / 2)) / CELL, gz = (z - (ISLAND_C.z - SIZE / 2)) / CELL;
    if (gx < 0 || gz < 0 || gx >= SEG || gz >= SEG) return -7;
    const ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz;
    const row = SEG + 1;
    const a = heights[iz * row + ix], b = heights[iz * row + ix + 1];
    const c = heights[(iz + 1) * row + ix], d = heights[(iz + 1) * row + ix + 1];
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  }
  world.heightAt = heightAt;

  // ----- sea
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(9000, 9000),
    new THREE.MeshStandardMaterial({ color: THEME.sea, roughness: 0.16, metalness: 0.55, envMap, envMapIntensity: 1.0 }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(ISLAND_C.x, -1.6, ISLAND_C.z);
  scene.add(sea);

  // ----- the circuit
  const hw = C.halfWidth, kw = C.kerbWidth, wo = C.wallOffset;
  const roadTex = canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = THEME.asphalt; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const v = 40 + Math.floor(rnd() * 50);
      g.fillStyle = `rgba(${v},${v},${v + 6},0.55)`;
      g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    // darker rubbered-in racing lines
    const grd = g.createLinearGradient(0, 0, w, 0);
    grd.addColorStop(0.18, 'rgba(0,0,0,0)'); grd.addColorStop(0.34, 'rgba(0,0,0,0.22)');
    grd.addColorStop(0.5, 'rgba(0,0,0,0.05)'); grd.addColorStop(0.66, 'rgba(0,0,0,0.22)'); grd.addColorStop(0.82, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f1efe8';
    g.fillRect(6, 0, 5, h); g.fillRect(w - 11, 0, 5, h);          // edge lines
    g.fillStyle = 'rgba(241,239,232,0.9)';
    g.fillRect(w / 2 - 2.5, 0, 5, h * 0.42);                        // centre dashes
  }, { repeat: true, aniso: maxAniso });
  const road = new THREE.Mesh(
    sweep(track, [[[hw, 0.05, 0], [-hw, 0.05, 1]]], 14),
    new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.78, metalness: 0.0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  road.receiveShadow = true;
  scene.add(road);

  const kerbTex = canvasTex(8, 64, (g, w, h) => {
    g.fillStyle = THEME.kerb[0]; g.fillRect(0, 0, w, h / 2);
    g.fillStyle = THEME.kerb[1]; g.fillRect(0, h / 2, w, h / 2);
  }, { repeat: true, aniso: maxAniso });
  const kerbs = new THREE.Mesh(
    sweep(track, [[[hw + kw, 0.09, 0], [hw, 0.055, 1]], [[-hw, 0.055, 0], [-hw - kw, 0.09, 1]]], 5),
    new THREE.MeshLambertMaterial({ map: kerbTex, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  kerbs.receiveShadow = true;
  scene.add(kerbs);

  const vergeTex = canvasTex(64, 256, (g, w, h) => {
    g.fillStyle = '#7fa648'; g.fillRect(0, 0, w, h / 2);
    g.fillStyle = '#6c9440'; g.fillRect(0, h / 2, w, h / 2);
    for (let i = 0; i < 1500; i++) {
      g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,200,0.08)' : 'rgba(0,40,0,0.10)';
      g.fillRect(rnd() * w, rnd() * h, 2, 2 + rnd() * 4);
    }
  }, { repeat: true, aniso: maxAniso });
  const verge = new THREE.Mesh(
    sweep(track, [[[wo + 0.2, 0.0, 0], [hw + kw, 0.0, 1]], [[-hw - kw, 0.0, 0], [-wo - 0.2, 0.0, 1]]], 10),
    new THREE.MeshLambertMaterial({ map: vergeTex, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  verge.receiveShadow = true;
  scene.add(verge);

  // barriers
  const WH = 1.05, WT = 0.4;
  const wallTex = canvasTex(64, 512, (g, w, h) => {
    g.fillStyle = THEME.wall.base; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 4; k++) {
      g.fillStyle = k % 2 ? THEME.wall.a : THEME.wall.b;
      g.fillRect(w * 0.42, k * h / 4 + 6, w * 0.4, h / 4 - 12);
    }
    g.fillStyle = 'rgba(0,0,0,0.18)';
    for (let k = 0; k < 8; k++) g.fillRect(0, k * h / 8 - 1, w, 2);     // panel joints
    g.fillStyle = 'rgba(60,40,20,0.20)'; g.fillRect(0, 0, w * 0.1, h);   // grime at the base
  }, { repeat: true, aniso: maxAniso });
  const walls = new THREE.Mesh(
    sweep(track, [
      [[wo, WH, 1], [wo, 0, 0]], [[wo + WT, WH, 1], [wo, WH, 1]], [[wo + WT, 0, 0], [wo + WT, WH, 1]],
      [[-wo, 0, 0], [-wo, WH, 1]], [[-wo, WH, 1], [-wo - WT, WH, 1]], [[-wo - WT, WH, 1], [-wo - WT, 0, 0]],
    ], 16),
    new THREE.MeshLambertMaterial({ map: wallTex }));
  walls.castShadow = true; walls.receiveShadow = true;
  scene.add(walls);

  // helpers to place things relative to the centre line (m = metres from the start line)
  const at = (m, lat) => trackPoint(track, m / track.spacing, lat);
  // rotation.y that makes a front-facing object look at the track from the given side
  const faceTrack = (p, side) => {
    const tx = Math.sin(p.h), tz = Math.cos(p.h);
    return side > 0 ? Math.atan2(-tz, tx) : Math.atan2(tz, -tx);
  };

  // start/finish line
  const cheq = canvasTex(256, 64, (g, w, h) => {
    const s = 16;
    for (let y = 0; y < h / s; y++) for (let x = 0; x < w / s; x++) {
      g.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f4'; g.fillRect(x * s, y * s, s, s);
    }
  });
  const p0 = at(0, 0);
  const line = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, 3.5),
    new THREE.MeshLambertMaterial({ map: cheq, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  line.rotation.order = 'YXZ'; line.rotation.set(-Math.PI / 2, p0.h, 0);
  line.position.set(p0.x, 0.06, p0.z);
  line.receiveShadow = true;
  scene.add(line);

  // grid boxes
  const gridMat = new THREE.MeshBasicMaterial({ color: 0xf1efe8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  for (let s = 0; s < 8; s++) {
    const back = 9 + Math.floor(s / 2) * 9 + (s % 2) * 4.5 - 2.6;
    const gp = at(-back, s % 2 === 0 ? 3.2 : -3.2);
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.22), gridMat);
    bar.rotation.order = 'YXZ'; bar.rotation.set(-Math.PI / 2, gp.h, 0);
    bar.position.set(gp.x, 0.062, gp.z);
    scene.add(bar);
  }

  // gantry over the line
  const metal = new THREE.MeshLambertMaterial({ color: 0x3a3f4a });
  const gantry = new THREE.Group();
  const span = wo * 2 + 3;
  for (const sgn of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.7, 8.4, 0.7), metal);
    post.position.set(sgn * span / 2, 4.2, 0); post.castShadow = true; gantry.add(post);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 0.7, 1.0, 1.0), metal);
  beam.position.y = 8.4; beam.castShadow = true; gantry.add(beam);
  const bannerTex = canvasTex(1024, 128, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, w, 0);
    grd.addColorStop(0, '#f08a24'); grd.addColorStop(0.5, '#e8412c'); grd.addColorStop(1, '#8e2f6b');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.font = 'italic 900 84px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('SUNFALL CIRCUIT', w / 2, h / 2 + 4);
  }, { aniso: maxAniso });
  const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex });
  for (const sgn of [-1, 1]) {
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(18, 2.25), bannerMat);
    banner.position.set(0, 8.4, sgn * 0.52); if (sgn < 0) banner.rotation.y = Math.PI;
    gantry.add(banner);
  }
  for (let i = 0; i < 5; i++) {
    const m = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8), m);
    lamp.position.set((i - 2) * 1.5, 7.3, -0.55);
    gantry.add(lamp); world.startLights.push(m);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 0.5), metal);
    hood.position.set((i - 2) * 1.5, 7.35, -0.2); gantry.add(hood);
  }
  const pg = at(8, 0);
  gantry.position.set(pg.x, 0, pg.z); gantry.rotation.y = pg.h;
  scene.add(gantry);

  // grandstands on the infield side of the main straight
  const crowdTex = canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = '#2a2b33'; g.fillRect(0, 0, w, h);
    const cols = ['#e8412c', '#f5b921', '#1e88d8', '#f2efe6', '#22b573', '#ff6f91', '#f08a24', '#8e4fd6'];
    for (let y = 0; y < 10; y++) {
      g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(0, y * 12.8 + 10, w, 2);
      for (let x = 0; x < 64; x++) if (rnd() < 0.82) {
        g.fillStyle = cols[Math.floor(rnd() * cols.length)];
        g.fillRect(x * 8 + 1.5, y * 12.8 + 2, 5, 7);
        g.fillStyle = '#e9c7a5'; g.fillRect(x * 8 + 2.5, y * 12.8, 3, 3);
      }
    }
  }, { aniso: maxAniso });
  const standMat = new THREE.MeshLambertMaterial({ color: 0xd9d4c8 });
  const roofMat = new THREE.MeshLambertMaterial({ color: THEME.accent2 });
  function grandstand(m, side, len) {
    const g = new THREE.Group();
    const depth = 11, hgt = 7.5;
    const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0, 1.4), new THREE.Vector2(depth, hgt), new THREE.Vector2(depth, 0)]);
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false }), standMat);
    body.rotation.y = Math.PI / 2; body.position.set(-len / 2, 0, 0);      // profile depth -> local -z
    body.castShadow = true; body.receiveShadow = true; g.add(body);
    const slope = Math.hypot(depth, hgt - 1.4);
    const crowd = new THREE.Mesh(new THREE.PlaneGeometry(len - 1, slope - 0.6), new THREE.MeshLambertMaterial({ map: crowdTex }));
    crowd.rotation.x = -(Math.PI / 2 - Math.atan2(hgt - 1.4, depth));
    crowd.position.set(0, 1.4 + (hgt - 1.4) / 2 + 0.08, -depth / 2);
    crowd.receiveShadow = true; g.add(crowd);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(len + 2, 0.35, depth + 2), roofMat);
    roof.position.set(0, hgt + 3.6, -depth / 2 - 0.5); roof.rotation.x = 0.07; roof.castShadow = true; g.add(roof);
    for (const px of [-len / 2 + 0.5, 0, len / 2 - 0.5]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, hgt + 3.6, 0.4), metal);
      post.position.set(px, (hgt + 3.6) / 2, -depth - 0.3); g.add(post);
    }
    const p = at(m, side * (wo + 4));
    g.position.set(p.x, 0, p.z); g.rotation.y = faceTrack(p, side);
    scene.add(g);
  }
  grandstand(40, -1, 52);
  grandstand(105, -1, 52);
  grandstand(track.length - 55, -1, 44);
  const standZones = [[40, 34], [105, 34], [track.length - 55, 30]];

  // sponsor boards (made-up brands)
  const boardDefs = [
    ['HELIO FUEL', '#f5b921', '#3a2208'], ['KITEWAVE', '#1c8a9a', '#ffffff'], ['ZORBO TYRES', '#23252b', '#f08a24'],
    ['MANGO BOLT', '#f08a24', '#ffffff'], ['SUNFALL GP', '#8e2f6b', '#ffe2a8'], ['PELICAN AIR', '#ffffff', '#1e4f8c'],
  ];
  const boardTexs = boardDefs.map(([txt, bg, fg]) => canvasTex(512, 160, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.globalAlpha = 0.18; g.beginPath(); g.moveTo(0, h); g.lineTo(w * 0.35, 0); g.lineTo(w * 0.5, 0); g.lineTo(w * 0.15, h); g.fill();
    g.globalAlpha = 1; g.font = 'italic 900 78px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(txt, w / 2, h / 2 + 4, w - 40);
  }, { aniso: maxAniso }));
  const legGeo = new THREE.BoxGeometry(0.3, 3, 0.3);
  function billboard(m, side, texI) {
    const g = new THREE.Group();
    const board = new THREE.Mesh(new THREE.PlaneGeometry(12, 3.75), new THREE.MeshLambertMaterial({ map: boardTexs[texI % boardTexs.length], side: THREE.DoubleSide }));
    board.position.y = 4.4; board.castShadow = true; g.add(board);
    const back = new THREE.Mesh(new THREE.BoxGeometry(12.3, 4.05, 0.2), metal); back.position.set(0, 4.4, -0.14); g.add(back);
    for (const lx of [-4.5, 4.5]) { const leg = new THREE.Mesh(legGeo, metal); leg.position.set(lx, 1.5, -0.15); g.add(leg); }
    const p = at(m, side * (wo + 3.5));
    g.position.set(p.x, heightAt(p.x, p.z) - 0.1, p.z); g.rotation.y = faceTrack(p, side) + side * 0.35;
    scene.add(g);
  }
  [[190, 1, 0], [330, 1, 1], [470, 1, 2], [640, -1, 3], [800, 1, 4], [900, -1, 5], [1050, 1, 0], [1200, 1, 1], [1330, 1, 2], [1440, 1, 3]]
    .forEach(([m, side, i]) => billboard(m, side, i));

  // chevron boards on the outside of the tighter corners
  const chevTex = flip => canvasTex(128, 48, (g, w, h) => {
    g.fillStyle = '#f5b921'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#16161a';
    for (let k = 0; k < 3; k++) {
      const x0 = flip ? w - 12 - k * 40 : 12 + k * 40, d = flip ? -1 : 1;
      g.beginPath(); g.moveTo(x0, 4); g.lineTo(x0 + d * 16, 4); g.lineTo(x0 + d * 32, h / 2); g.lineTo(x0 + d * 16, h - 4); g.lineTo(x0, h - 4); g.lineTo(x0 + d * 16, h / 2); g.closePath(); g.fill();
    }
  });
  const chevGeo = new THREE.PlaneGeometry(4.2, 1.5);
  const chevSpots = { 1: [], [-1]: [] };
  let lastChev = -100;
  for (let i = 0; i < track.n; i++) {
    const c = track.curv[i];
    if (Math.abs(c) > 1 / 75 && (i - lastChev) * track.spacing > 13) {
      lastChev = i;
      chevSpots[c > 0 ? -1 : 1].push(i);     // left turn -> boards on the right (outside)
    }
  }
  const dummy = new THREE.Object3D();
  for (const side of [1, -1]) {
    const spots = chevSpots[side];
    if (!spots.length) continue;
    const im = new THREE.InstancedMesh(chevGeo, new THREE.MeshLambertMaterial({ map: chevTex(side < 0), side: THREE.DoubleSide }), spots.length);
    spots.forEach((si, k) => {
      const p = trackPoint(track, si, side * (wo + 0.9));
      dummy.position.set(p.x, 1.95, p.z); dummy.rotation.set(0, faceTrack(p, side), 0); dummy.scale.setScalar(1); dummy.updateMatrix();
      im.setMatrixAt(k, dummy.matrix);
    });
    scene.add(im);
  }

  // ----- trees and rocks (instanced)
  function coloured(geo, hex) {
    const c = new THREE.Color(hex);
    const g = geo.index ? geo.toNonIndexed() : geo;
    const n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    g.deleteAttribute('uv');
    return g;
  }
  const pineGeo = mergeGeometries([
    coloured(new THREE.CylinderGeometry(0.22, 0.34, 2.4, 6).translate(0, 1.2, 0), THEME.trunk),
    coloured(new THREE.ConeGeometry(2.3, 4.4, 7).translate(0, 4.0, 0), 0xffffff),
    coloured(new THREE.ConeGeometry(1.7, 3.6, 7).translate(0, 6.3, 0), 0xffffff),
    coloured(new THREE.ConeGeometry(1.05, 2.8, 7).translate(0, 8.4, 0), 0xffffff),
  ]);
  const leafGeo = mergeGeometries([
    coloured(new THREE.CylinderGeometry(0.26, 0.4, 3.4, 6).translate(0, 1.7, 0), THEME.trunk),
    coloured(new THREE.IcosahedronGeometry(2.7, 1).scale(1, 0.85, 1).translate(0, 5.0, 0), 0xffffff),
    coloured(new THREE.IcosahedronGeometry(1.7, 1).translate(1.4, 6.3, 0.6), 0xffffff),
    coloured(new THREE.IcosahedronGeometry(1.5, 1).translate(-1.3, 4.2, -0.8), 0xffffff),
  ]);
  const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const inStand = (x, z) => {
    for (const [m, half] of standZones) {
      const p = at(m, -(wo + 10));
      if (Math.hypot(x - p.x, z - p.z) < half + 6) return true;
    }
    return false;
  };
  function scatter(count, minD, maxH = 60) {
    const out = [];
    let guard = 0;
    while (out.length < count && guard++ < count * 40) {
      let x, z;
      if (rnd() < 0.5) {
        const p = trackPoint(track, rnd() * track.n, (rnd() < 0.5 ? -1 : 1) * (minD + rnd() * 34));
        x = p.x; z = p.z;
      } else {
        const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 640;
        x = ISLAND_C.x + Math.cos(a) * r; z = ISLAND_C.z + Math.sin(a) * r;
      }
      const d = trackDist(x, z);
      if (d < minD) continue;
      const h = heightAt(x, z);
      if (h < 0.7 || h > maxH || inStand(x, z)) continue;
      out.push({ x, z, h, d });
    }
    out.sort((a, b) => a.d - b.d);            // nearest the track first, so low quality keeps those
    return out;
  }
  function instTrees(geo, spots, palette, sMin, sMax) {
    const im = new THREE.InstancedMesh(geo, treeMat, spots.length);
    const col = new THREE.Color();
    spots.forEach((s, k) => {
      const sc = sMin + rnd() * (sMax - sMin);
      dummy.position.set(s.x, s.h - 0.35, s.z); dummy.rotation.set(0, rnd() * 6.28, 0);
      dummy.scale.set(sc * (0.85 + rnd() * 0.3), sc, sc * (0.85 + rnd() * 0.3)); dummy.updateMatrix();
      im.setMatrixAt(k, dummy.matrix);
      col.set(palette[Math.floor(rnd() * palette.length)]).offsetHSL((rnd() - 0.5) * 0.03, 0, (rnd() - 0.5) * 0.08);
      im.setColorAt(k, col);
    });
    im.castShadow = true; im.receiveShadow = false;
    im.userData.full = spots.length;
    scene.add(im);
    return im;
  }
  const pines = instTrees(pineGeo, scatter(520, 16.5, 40), THEME.pine, 0.8, 1.7);
  const leafs = instTrees(leafGeo, scatter(380, 17, 22), THEME.leaf, 0.75, 1.35);
  const rockSpots = scatter(140, 15, 80);
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0),
    new THREE.MeshLambertMaterial({ color: THEME.rock, flatShading: true }), rockSpots.length);
  rockSpots.forEach((s, k) => {
    const sc = 0.5 + rnd() * 1.6;
    dummy.position.set(s.x, s.h + sc * 0.2, s.z); dummy.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    dummy.scale.set(sc * 1.3, sc * 0.8, sc); dummy.updateMatrix(); rocks.setMatrixAt(k, dummy.matrix);
  });
  rocks.castShadow = true; rocks.userData.full = rockSpots.length;
  scene.add(rocks);
  world.scatterMeshes = [pines, leafs, rocks];

  // ----- far scenery
  const cloudGeo = new THREE.IcosahedronGeometry(1, 1);
  const cloudMat = new THREE.MeshBasicMaterial({ color: THEME.cloud, fog: false });
  const clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, 80);
  let ci = 0;
  for (let c = 0; c < 16; c++) {
    const a = rnd() * Math.PI * 2, r = 900 + rnd() * 1300, y = 230 + rnd() * 330;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r, s = 50 + rnd() * 70;
    for (let b = 0; b < 5; b++) {
      dummy.position.set(cx + (rnd() - 0.5) * s * 2.6, y + (rnd() - 0.5) * s * 0.3, cz + (rnd() - 0.5) * s * 2.6);
      dummy.rotation.set(0, rnd() * 6, 0);
      dummy.scale.set(s * (0.7 + rnd() * 0.8), s * (0.22 + rnd() * 0.14), s * (0.7 + rnd() * 0.8));
      dummy.updateMatrix(); clouds.setMatrixAt(ci++, dummy.matrix);
    }
  }
  clouds.frustumCulled = false;
  scene.add(clouds);

  const isleMat = new THREE.MeshBasicMaterial({ color: THEME.farIsland, fog: false });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + rnd() * 0.5, r = 1900 + rnd() * 700;
    const isle = new THREE.Mesh(new THREE.ConeGeometry(260 + rnd() * 240, 90 + rnd() * 130, 9, 1), isleMat);
    isle.position.set(ISLAND_C.x + Math.cos(a) * r, 30, ISLAND_C.z + Math.sin(a) * r);
    isle.scale.z = 0.5 + rnd() * 0.5; isle.rotation.y = rnd() * 3;
    scene.add(isle);
  }

  // lighthouse on the shore by the main straight
  const lhTex = canvasTex(32, 128, (g, w, h) => {
    for (let k = 0; k < 4; k++) { g.fillStyle = k % 2 ? '#d8402f' : '#f4f1ea'; g.fillRect(0, k * h / 4, w, h / 4); }
  });
  const lh = new THREE.Group();
  const lhBase = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 8, 5, 9), new THREE.MeshLambertMaterial({ color: THEME.rock, flatShading: true }));
  lhBase.position.y = -0.5; lh.add(lhBase);
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.7, 18, 14), new THREE.MeshLambertMaterial({ map: lhTex }));
  tower.position.y = 11; tower.castShadow = true; lh.add(tower);
  const gal = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 0.4, 14), metal); gal.position.y = 20.2; lh.add(gal);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff1c0 });
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 2.2, 10), lampMat); lamp.position.y = 21.5; lh.add(lamp);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.9, 1.8, 10), new THREE.MeshLambertMaterial({ color: 0xd8402f })); cap.position.y = 23.5; lh.add(cap);
  lh.position.set(185, 0.5, -52);
  scene.add(lh);

  // hot-air balloons
  const balloonCols = [[0xe8412c, 0xf4f1ea], [0xf5b921, 0x1c8a9a], [0x8e4fd6, 0xffe2a8], [0x22b573, 0xf4f1ea]];
  const basketMat = new THREE.MeshLambertMaterial({ color: 0x6b4a32 });
  [[-90, 120, 150], [120, 95, 300], [330, 150, 40], [-380, 170, 330]].forEach(([x, y, z], i) => {
    const sph = new THREE.SphereGeometry(9, 12, 10);
    const sp = sph.attributes.position;
    for (let v = 0; v < sp.count; v++) {     // pull the bottom half into a teardrop
      if (sp.getY(v) < 0) { const k = 1 + sp.getY(v) / 9 * 0.55; sp.setX(v, sp.getX(v) * k); sp.setZ(v, sp.getZ(v) * k); sp.setY(v, sp.getY(v) * 1.25); }
    }
    const geo = sph.toNonIndexed();
    const pa = geo.attributes.position, col = new Float32Array(pa.count * 3);
    const ca = new THREE.Color(balloonCols[i][0]), cb = new THREE.Color(balloonCols[i][1]);
    for (let f = 0; f < pa.count; f += 3) {  // one colour per face -> crisp vertical stripes
      const mx = pa.getX(f) + pa.getX(f + 1) + pa.getX(f + 2), mz = pa.getZ(f) + pa.getZ(f + 1) + pa.getZ(f + 2);
      const ang = Math.atan2(mz, mx) + Math.PI;
      const c = Math.floor(ang / (Math.PI * 2) * 12) % 2 ? ca : cb;
      for (let v = f; v < f + 3; v++) { col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b; }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const b = new THREE.Group();
    b.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
    const basket = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 2.2), basketMat); basket.position.y = -14; b.add(basket);
    b.position.set(x, y, z);
    scene.add(b);
    world.floaters.push({ obj: b, y, ph: i * 1.7 });
  });

  // wind turbines on the high ground
  const turbineMat = new THREE.MeshLambertMaterial({ color: 0xf4f1ea });
  const turbSpots = [];
  for (let k = 0; k < 400 && turbSpots.length < 4; k++) {
    const a = rnd() * 6.28, r = 200 + rnd() * 380;
    const x = ISLAND_C.x + Math.cos(a) * r, z = ISLAND_C.z + Math.sin(a) * r;
    const h = heightAt(x, z);
    if (h > 22 && trackDist(x, z) > 60 && turbSpots.every(t => Math.hypot(t.x - x, t.z - z) > 110)) turbSpots.push({ x, z, h });
  }
  const bladeGeo = new THREE.BoxGeometry(1.5, 19, 0.35).translate(0, 9.5, 0);
  for (const t of turbSpots) {
    const g = new THREE.Group();
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.5, 36, 8), turbineMat); mast.position.y = 18; mast.castShadow = true; g.add(mast);
    const nac = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 5), turbineMat); nac.position.set(0, 36.5, 0.5); g.add(nac);
    const rotor = new THREE.Group();
    for (let b = 0; b < 3; b++) { const bl = new THREE.Mesh(bladeGeo, turbineMat); bl.rotation.z = b * Math.PI * 2 / 3; rotor.add(bl); }
    rotor.position.set(0, 36.5, 3.2); g.add(rotor);
    g.position.set(t.x, t.h - 0.5, t.z); g.rotation.y = Math.atan2(sunDir.x, sunDir.z);
    scene.add(g);
    world.spinners.push({ obj: rotor, speed: 0.7 + rnd() * 0.5 });
  }

  // ----- per-frame and quality hooks
  const _t = new THREE.Vector3();
  world.update = (dt, time, focus, camera) => {
    sky.position.copy(camera.position);
    // keep the shadow box centred on the action, snapped to texels so shadows don't crawl
    const texel = 120 / sun.shadow.mapSize.x;
    _t.set(Math.round(focus.x / texel) * texel, 0, Math.round(focus.z / texel) * texel);
    sun.target.position.copy(_t);
    sun.position.copy(_t).addScaledVector(sunDir, 150);
    for (const s of world.spinners) s.obj.rotation.z += s.speed * dt;
    for (const f of world.floaters) f.obj.position.y = f.y + Math.sin(time * 0.3 + f.ph) * 4;
  };

  world.setStartLights = (lit, colorHex) => {
    world.startLights.forEach((m, i) => m.color.set(i < lit ? colorHex : 0x1a1a1a));
  };

  world.setQuality = q => {
    sun.castShadow = q.shadows;
    if (q.shadows && sun.shadow.mapSize.x !== q.shadowSize) {
      sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    for (const m of world.scatterMeshes) m.count = Math.max(1, Math.round(m.userData.full * q.density));
  };

  return world;
}
