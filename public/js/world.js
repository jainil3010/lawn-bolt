// Sky, sun, lights and the per-frame world updates. The garden itself is in garden.js.
import * as THREE from 'three';
import { THEME } from './theme.js';
import { mulberry } from './worldutil.js';
import { setTextureQuality } from './textures.js';
import { buildGarden } from './garden.js';

export function createWorld(renderer, track, assets, mobile = false) {
  const scene = new THREE.Scene();
  const rnd = mulberry(20261215);
  setTextureQuality(Math.min(mobile ? 4 : 8, renderer.capabilities.getMaxAnisotropy()), mobile ? 0.5 : 1);
  const sunDir = new THREE.Vector3(...THEME.sunDir).normalize();
  const world = { scene, sunDir, startLights: [], bobbers: [], scatterMeshes: [], grass: null };
  scene.fog = new THREE.Fog(THEME.fog.color, THEME.fog.near, THEME.fog.far);

  // ----- sky: a photo of a real garden, all the way round. It is the backdrop and it lights everything.
  // Its own sun was taken out of the picture, because only the sun below can cast shadows.
  scene.background = assets.sky; scene.backgroundIntensity = THEME.sky.brightness;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(assets.sky).texture;
  scene.environmentIntensity = THEME.skyLight;
  pmrem.dispose();

  // ----- sun
  const sun = new THREE.DirectionalLight(THEME.sunLight.color, THEME.sunLight.intensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -50; sc.right = 50; sc.top = 50; sc.bottom = -50; sc.near = 1; sc.far = 420;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; sun.shadow.radius = 2;
  scene.add(sun); scene.add(sun.target);
  buildGarden({ scene, track, world, rnd, assets });

  // ----- per-frame and quality hooks
  const _t = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3();
  _r.crossVectors(new THREE.Vector3(0, 1, 0), sunDir).normalize(); _u.crossVectors(sunDir, _r).normalize();
  world.update = (dt, time, focus, camera) => {
    // keep the shadow box centred on the action, moved in whole texels so shadows don't crawl
    const texel = 100 / sun.shadow.mapSize.x, a = Math.round(focus.dot(_r) / texel) * texel, b = Math.round(focus.dot(_u) / texel) * texel;
    _t.copy(sunDir).multiplyScalar(focus.dot(sunDir)).addScaledVector(_r, a).addScaledVector(_u, b);
    sun.target.position.copy(_t);
    sun.position.copy(_t).addScaledVector(sunDir, 210);
    world.grass.update(time, camera);
    for (const f of world.bobbers) { f.obj.position.y = f.y + Math.sin(time * 1.6 + f.ph) * 0.18; f.obj.rotation.y += dt * 0.12; }
    if (world.water) world.water.offset.set(time * 0.012, time * 0.018);
  };

  world.setStartLights = (lit, colorHex) => {
    world.startLights.forEach((m, i) => { m.color.set(i < lit ? colorHex : 0x2a2a2a); if (i < lit) m.color.multiplyScalar(4); });
  };

  world.setQuality = q => {
    sun.castShadow = q.shadows;
    // with effects on, fog is mixed in before the picture is exposed, so it needs real sky brightness
    if (q.bloom) scene.fog.color.setRGB(...THEME.fog.light); else scene.fog.color.set(THEME.fog.color);
    if (q.shadows && sun.shadow.mapSize.x !== q.shadowSize) {
      sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    world.grass.setQuality(q.grass, q.grassSize);
    for (const m of world.scatterMeshes) m.count = Math.max(1, Math.round(m.userData.full * q.density));
  };

  return world;
}
