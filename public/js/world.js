// Sky, sun, lights and the per-frame world updates. The garden itself is in garden.js.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { THEME } from './theme.js';
import { mulberry } from './worldutil.js';
import { setTextureQuality } from './textures.js';
import { buildGarden } from './garden.js';

export function createWorld(renderer, track, mobile = false) {
  const scene = new THREE.Scene();
  const rnd = mulberry(20261215);
  setTextureQuality(Math.min(mobile ? 4 : 8, renderer.capabilities.getMaxAnisotropy()), mobile ? 0.5 : 1);
  const sunDir = new THREE.Vector3(...THEME.sunDir).normalize();
  const world = { scene, sunDir, startLights: [], bobbers: [], scatterMeshes: [], grass: null };
  scene.fog = new THREE.Fog(THEME.fog.color, THEME.fog.near, THEME.fog.far);

  // ----- sky: real atmospheric scattering with clouds, painted once into a cube so it costs nothing per frame
  const sky = new Sky(), su = sky.material.uniforms, S = THEME.sky;
  sky.scale.setScalar(5000);
  su.turbidity.value = S.turbidity; su.rayleigh.value = S.rayleigh; su.mieCoefficient.value = S.mie; su.mieDirectionalG.value = 0.8;
  su.sunPosition.value.copy(sunDir); su.showSunDisc.value = 0;
  su.cloudCoverage.value = S.cloudCover; su.cloudDensity.value = S.cloudDensity; su.cloudElevation.value = 0.5; su.cloudScale.value = S.cloudScale; su.time.value = 40;
  // the raw simulation is far too blue and burns out at the horizon: grade it like a camera would
  sky.material.fragmentShader = sky.material.fragmentShader.replace('gl_FragColor = vec4( texColor, 1.0 );',
    'float lum = dot(texColor, vec3(0.2126, 0.7152, 0.0722)); texColor = mix(vec3(lum), texColor, 0.6 / (1.0 + 0.25 * lum)) * 1.15 / (1.0 + 0.45 * lum); gl_FragColor = vec4(texColor, 1.0);');
  const skyScene = new THREE.Scene(); skyScene.add(sky);
  const cube = new THREE.WebGLCubeRenderTarget(mobile ? 512 : 1024, { type: THREE.HalfFloatType, generateMipmaps: false });
  const tone = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
  new THREE.CubeCamera(1, 10000, cube).update(renderer, skyScene);
  renderer.toneMapping = tone;
  scene.background = cube.texture; scene.backgroundIntensity = S.brightness;

  // everything is lit by that sky, with light bounced off a green lawn from below
  const lawnBounce = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 12, 0, 6.2832, Math.PI / 2, Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(...THEME.bounce), side: THREE.BackSide }));
  skyScene.add(lawnBounce);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(skyScene, 0, 1, 10000).texture;
  scene.environmentIntensity = THEME.skyLight;
  pmrem.dispose(); sky.geometry.dispose(); sky.material.dispose();

  // ----- sun
  const sun = new THREE.DirectionalLight(THEME.sunLight.color, THEME.sunLight.intensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -50; sc.right = 50; sc.top = 50; sc.bottom = -50; sc.near = 1; sc.far = 420;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; sun.shadow.radius = 2;
  scene.add(sun); scene.add(sun.target);
  buildGarden({ scene, track, world, rnd });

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
