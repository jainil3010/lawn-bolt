// The place you race in: sky, main light and the scenery of the current map. One scene is kept for
// the whole session; load() clears out the old map and builds the next one inside it.
import * as THREE from 'three';
import { PLACES } from './theme.js';
import { trackFor } from './maps.js';
import { mulberry } from './worldutil.js';
import { setTextureQuality } from './textures.js';
import { buildGarden } from './garden.js';
import { buildVegPatch } from './vegpatch.js';
import { buildWorkshop } from './workshop.js';
import { buildPond } from './pond.js';
import { buildMall } from './mall.js';
import { buildCity } from './city.js';
import { bakeShade, noShade, sunlit } from './wear.js';

const BUILD = { garden: buildGarden, vegpatch: buildVegPatch, workshop: buildWorkshop, pond: buildPond, mall: buildMall, mumbai: buildCity, ahmedabad: buildCity };

export function createWorld(renderer, assets, mobile = false) {
  const scene = new THREE.Scene(), world = { scene, map: -1, track: null, small: mobile };
  setTextureQuality(Math.min(mobile ? 4 : 8, renderer.capabilities.getMaxAnisotropy()), mobile ? 0.5 : 1);

  const sunDir = new THREE.Vector3(0, 1, 0), sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -50; sc.right = 50; sc.top = 50; sc.bottom = -50; sc.near = 1; sc.far = 420;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; sun.shadow.radius = 2;
  scene.add(sun); scene.add(sun.target);

  // ----- surroundings: what you see in the distance, and the light that comes from it. Made once per place.
  const airs = new Map();
  const airOf = name => {
    if (airs.has(name)) return airs.get(name);
    const look = PLACES[name], pmrem = new THREE.PMREMGenerator(renderer); let back, env;
    if (look.sky === 'room') { back = new THREE.Color(0x1c1c1b); env = pmrem.fromScene(roomLight(), 0.02).texture; }
    else if (look.sky === 'mall') { back = new THREE.Color(0x8f8a80); env = pmrem.fromScene(mallLight(), 0.015).texture; }
    else if (assets.skies[look.sky]) { back = assets.skies[look.sky]; env = pmrem.fromEquirectangular(back).texture; }
    else {
      // a photo of a real garden, all the way round. Its own sun was taken out of the picture, because only `sun` can cast shadows
      back = look.sky === 'evening' ? eveningSky(assets.sky, new THREE.Vector3(...look.sunDir).normalize(), mobile) : assets.sky;
      env = pmrem.fromEquirectangular(back).texture;
    }
    pmrem.dispose(); const air = { back, env }; if (assets.ready(name)) airs.set(name, air); return air;       // a stand-in is not kept
  };

  // ----- putting a map up and taking it down
  let root = null, look = null, q = null;
  const shared = new Set();              // the loaded photos and scanned objects belong to every map: never thrown away
  for (const set of [...Object.values(assets.surfaces), ...Object.values(assets.looks)]) for (const t of Object.values(set)) if (t) shared.add(t);
  for (const s of Object.values(assets.shapes)) shared.add(s.geo);
  const _r = new THREE.Vector3(), _u = new THREE.Vector3();
  function clear() {
    if (!root) return;
    scene.remove(root);
    const mats = new Set();
    root.traverse(o => {
      if (o.geometry && !shared.has(o.geometry)) o.geometry.dispose();
      if (o.isInstancedMesh) o.dispose();
      for (const m of [].concat(o.material || [])) mats.add(m);
    });
    for (const m of mats) { for (const v of Object.values(m)) if (v && v.isTexture && !shared.has(v)) v.dispose(); m.dispose(); }
    if (world.grass) world.grass.dispose();
    root = null;
  }
  world.load = i => {
    clear();
    const track = trackFor(i), place = track.map.place, air = airOf(place);
    look = PLACES[place];
    Object.assign(world, { map: i, track, sunDir, startLights: [], bobbers: [], scatterMeshes: [], ticks: [], grass: null, water: null, setGate: null, setCrowd: null, drawCrowd: null, setTraffic: null, drawTraffic: null, onQuality: null });
    sunDir.set(...look.sunDir).normalize();
    _r.crossVectors(new THREE.Vector3(0, 1, 0), sunDir).normalize(); _u.crossVectors(sunDir, _r).normalize();
    sun.color.set(look.sunLight.color); sun.intensity = look.sunLight.intensity;
    scene.background = air.back; scene.backgroundIntensity = look.brightness;
    scene.environment = air.env; scene.environmentIntensity = look.skyLight;
    scene.fog = new THREE.Fog(look.fog.color, look.fog.near, look.fog.far);
    renderer.toneMappingExposure = look.exposure;
    root = new THREE.Group(); scene.add(root);
    // the photo skies of the towns have their sun in the middle of the picture: turn it to where the light comes from
    const turn = assets.skies[look.sky] ? -Math.atan2(sunDir.z, sunDir.x) : 0; scene.backgroundRotation.set(0, turn, 0); scene.environmentRotation.set(0, turn, 0);
    noShade(); BUILD[place]({ scene: root, track, world, rnd: mulberry(20261215 + i), assets });
    world.town = !!assets.skies[look.sky]; if (world.town) { bakeShade(renderer, root, sunDir, track.floor.X + 30, track.floor.Z + 30, mobile ? 2048 : 4096); sunlit(scene); }
    if (q) world.setQuality(q);
    return track;
  };

  // cars, people and traffic that came in later get the shade of the town too
  world.sunlit = () => { if (world.town) sunlit(scene); };
  // the pictures arrived after the town had been put up
  world.newSky = () => { const air = airOf(track_()), l = look; scene.background = air.back; scene.environment = air.env; scene.backgroundIntensity = l.brightness; };
  const track_ = () => world.track.map.place;

  // ----- every frame
  const _t = new THREE.Vector3();
  world.update = (dt, time, focus, camera) => {
    // keep the shadow box centred on the action, moved in whole texels so shadows don't crawl
    const texel = 100 / sun.shadow.mapSize.x, a = Math.round(focus.dot(_r) / texel) * texel, b = Math.round(focus.dot(_u) / texel) * texel;
    _t.copy(sunDir).multiplyScalar(focus.dot(sunDir)).addScaledVector(_r, a).addScaledVector(_u, b);
    sun.target.position.copy(_t);
    sun.position.copy(_t).addScaledVector(sunDir, 210);
    if (world.grass) world.grass.update(time, camera);
    for (const f of world.bobbers) { f.obj.position.y = f.y + Math.sin(time * 1.6 + f.ph) * 0.18; if (!f.still) f.obj.rotation.y += dt * 0.12; }
    for (const f of world.ticks) f(time, dt);
    if (world.water) world.water.offset.set(time * 0.012, time * 0.018);
  };

  world.setStartLights = (lit, colorHex) => {
    world.startLights.forEach((m, i) => { m.color.set(i < lit ? colorHex : 0x2a2a2a); if (i < lit) m.color.multiplyScalar(4); });
  };

  world.setQuality = quality => {
    q = quality;
    sun.castShadow = q.shadows;
    // with effects on, fog is mixed in before the picture is exposed, so it needs real sky brightness
    if (q.bloom) scene.fog.color.setRGB(...look.fog.light); else scene.fog.color.set(look.fog.color);
    if (q.shadows && sun.shadow.mapSize.x !== q.shadowSize) {
      sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    if (world.onQuality) world.onQuality(q);
    if (world.grass) world.grass.setQuality(q.grass, q.grassSize);
    for (const m of world.scatterMeshes) m.count = Math.max(1, Math.round(m.userData.full * q.density));
  };

  return world;
}

// The same sky photo, an hour before sunset: warm near the horizon, deep blue overhead, a glow round the sun.
function eveningSky(sky, sunDir, mobile) {
  const im = sky.image, W = Math.min(im.width < 64 ? 64 : im.width, mobile ? 2048 : 4096), H = W / 2, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  if (sky.flipY) g.drawImage(im, 0, 0, W, H); else { g.save(); g.scale(1, -1); g.drawImage(im, 0, -H, W, H); g.restore(); }
  const wash = (mode, stops) => { const l = g.createLinearGradient(0, 0, 0, H); for (const [t, k] of stops) l.addColorStop(t, k); g.globalCompositeOperation = mode; g.fillStyle = l; g.fillRect(0, 0, W, H); };
  wash('multiply', [[0, '#5f7fb8'], [0.28, '#8d9cc4'], [0.42, '#e8b893'], [0.5, '#ffab66'], [0.56, '#b98a5a'], [1, '#8a6a48']]);
  wash('screen', [[0, '#05070f'], [0.3, '#1a1622'], [0.46, '#5a2f12'], [0.52, '#3a1c08'], [0.6, '#000000'], [1, '#000000']]);
  const u = Math.atan2(sunDir.z, sunDir.x) / (2 * Math.PI) + 0.5, y = (0.5 - Math.asin(sunDir.y) / Math.PI) * H;
  for (const dx of [-1, 0, 1]) for (const [R, k] of [[0.3, 'rgba(255,140,50,0.55)'], [0.09, 'rgba(255,200,120,0.8)'], [0.022, 'rgba(255,248,220,1)']]) {
    const x = (u + dx) * W, r = g.createRadialGradient(x, y, 0, x, y, R * W); r.addColorStop(0, k); r.addColorStop(1, 'rgba(255,120,40,0)'); g.globalCompositeOperation = 'screen'; g.fillStyle = r; g.fillRect(0, 0, W, H);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.mapping = THREE.EquirectangularReflectionMapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
}

// A light hall with a glass roof, only used to light the mall and to shine in its floor, glass and paint.
function mallLight() {
  const s = new THREE.Scene(), put = (w, h, d, x, y, z, r, g, b, side = THREE.FrontSide) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), side })); m.position.set(x, y, z); s.add(m); };
  put(60, 16, 36, 0, 6, 0, 1.0, 0.95, 0.86, THREE.BackSide); put(60, 0.2, 36, 0, -1.2, 0, 0.62, 0.57, 0.48); put(60, 0.2, 36, 0, 13.5, 0, 0.95, 0.93, 0.9); put(16, 0.1, 30, 0, 13.2, 0, 5.5, 6, 6.8);
  for (const x of [-25, -19, 19, 25]) for (const z of [-12, -6, 0, 6, 12]) put(3.6, 0.1, 0.5, x, 13.2, z, 16, 15, 13);
  for (const z of [-17.8, 17.8]) for (let x = -27; x <= 27; x += 6) put(4.6, 4.2, 0.1, x, 1.4, z, ...[[2.6, 2.1, 1.5], [1.5, 1.9, 2.3], [2.4, 1.6, 1.2], [2.2, 2.2, 2]][(Math.abs(x) + (z > 0 ? 2 : 0)) % 4]);
  for (const x of [-29.8, 29.8]) put(0.1, 6, 14, x, 2, 0, 4.2, 4.8, 5.6); return s;
}

// A plain room with strip lights and a bright door, only used to light the workshop and to shine in the paint.
function roomLight() {
  const s = new THREE.Scene(), put = (w, h, d, x, y, z, r, g, b, side = THREE.FrontSide) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), side })); m.position.set(x, y, z); s.add(m); };
  put(40, 12, 26, 0, 5, 0, 0.62, 0.6, 0.56, THREE.BackSide); put(40, 0.2, 26, 0, -0.9, 0, 0.3, 0.29, 0.27); put(40, 0.2, 26, 0, 10.9, 0, 0.4, 0.4, 0.4);
  for (const z of [-7, 0, 7]) for (const x of [-13, 0, 13]) put(8, 0.1, 0.7, x, 10.5, z, 22, 21.5, 20);
  put(8, 5, 0.1, 4, 2, 12.8, 5, 5.6, 6.6); return s;
}
