// Sky, sun, lights and the per-frame world updates. The garden itself is in garden.js.
import * as THREE from 'three';
import { THEME } from './theme.js';
import { mulberry } from './worldutil.js';
import { buildGarden } from './garden.js';

export function createWorld(renderer, track) {
  const scene = new THREE.Scene();
  const rnd = mulberry(20261215);
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const sunDir = new THREE.Vector3(...THEME.sunDir).normalize();
  const world = { scene, sunDir, startLights: [], bobbers: [], scatterMeshes: [] };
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
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, h));
        col = mix(col, top, smoothstep(0.12, 0.75, h));
        col = mix(col, below, smoothstep(0.0, -0.3, h));
        float s = max(dot(d, sunDir), 0.0);
        col += sunColor * (pow(s, 1400.0) * 5.0 + pow(s, 90.0) * 0.4 + pow(s, 9.0) * 0.12);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2600, 32, 16), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -10;
  scene.add(sky);

  // reflections for car paint, glass and water come from the sky itself
  const pmrem = new THREE.PMREMGenerator(renderer);
  const skyScene = new THREE.Scene();
  skyScene.add(new THREE.Mesh(sky.geometry, skyMat));
  const envMap = pmrem.fromScene(skyScene, 0, 1, 5000).texture;
  pmrem.dispose();
  world.envMap = envMap;

  // ----- lights
  scene.add(new THREE.HemisphereLight(THEME.hemi.sky, THEME.hemi.ground, THEME.hemi.intensity));
  const sun = new THREE.DirectionalLight(THEME.sunLight.color, THEME.sunLight.intensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -50; sc.right = 50; sc.top = 50; sc.bottom = -50; sc.near = 1; sc.far = 320;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
  scene.add(sun); scene.add(sun.target);

  buildGarden({ scene, track, world, envMap, rnd, maxAniso });

  // ----- per-frame and quality hooks
  const _t = new THREE.Vector3();
  world.update = (dt, time, focus, camera) => {
    sky.position.copy(camera.position);
    // keep the shadow box centred on the action, snapped to texels so shadows don't crawl
    const texel = 100 / sun.shadow.mapSize.x;
    _t.set(Math.round(focus.x / texel) * texel, 0, Math.round(focus.z / texel) * texel);
    sun.target.position.copy(_t);
    sun.position.copy(_t).addScaledVector(sunDir, 150);
    for (const f of world.bobbers) { f.obj.position.y = f.y + Math.sin(time * 1.6 + f.ph) * 0.18; f.obj.rotation.y += dt * 0.12; }
  };

  world.setStartLights = (lit, colorHex) => {
    world.startLights.forEach((m, i) => m.color.set(i < lit ? colorHex : 0x2a2a2a));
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
