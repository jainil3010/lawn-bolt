// Lawn Bolt - game client: rendering loop, race flow, HUD, lobby and networking glue.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { nearest, gridSlot, autopilot, trackPoint, isDirt, roadY, gapAt, kindAt } from './trackcore.js';
import { CarSim } from './physics.js';
import { floorpilot } from './floor.js';
import { Crowd } from './crowd.js';
import { Traffic } from './traffic.js';
import { CARS, MAX_TOP, carAt, clampCar } from './cars.js';
import { MAPS, clampMap, trackFor } from './maps.js';
import { ITEMS, SELF, RULES, ahead, lapSpot, cratePositions, crateAt, touches } from './items.js';
import { ItemFx, iconSvg } from './itemfx.js';
import { createWorld } from './world.js';
import { loadAssets } from './assets.js';
import { createCar, updateCar, warmCar } from './car.js';
import { Skids } from './skids.js';
import { Input } from './input.js';
import { Tilt, REACH } from './tilt.js';
import { autoGas } from './autogas.js';
import { Net } from './net.js';
import { GameAudio } from './audio.js';
import { Particles } from './fx.js';
import { CAR_COLORS } from './theme.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const GROUND = { path: 'rgba(214,202,180,0.95)', grass: '#86a366', dirt: '#b99a72' };
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
const show = (el, on) => el.classList.toggle('hidden', !on);
const KMH = 1.3;                        // world units/s to a believable RC speed on the dial
const STEP = 1 / 60;
const INTERP_MS = 150;                  // how far in the past other cars are drawn (hides internet jitter)

// ---------- renderer ----------
const canvas = $('c');
const isMobile = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: 'high-performance' });
} catch (e) {
  $('fatal-msg').textContent = 'This browser could not start 3D graphics (WebGL). Try Chrome, Edge or Safari.';
  document.querySelector('#fatal h2').textContent = 'Graphics not available'; $('loading').remove();
  show($('fatal'), true); show($('menu'), false);
  throw e;
}
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;      // soft-edged in current three.js

const assets = await loadAssets({
  mobile: isMobile, aniso: Math.min(isMobile ? 4 : 8, renderer.capabilities.getMaxAnisotropy()),
  onProgress: f => { $('loading').querySelector('span').textContent = `Growing the grass\u2026 ${Math.round(f * 100)}%`; },
});
// a whole number from the address bar (?car=2) or from last time
const pick = (key, clamp) => clamp(parseInt(params.get(key) ?? store.get('lb_' + key, '0'), 10));
const world = createWorld(renderer, assets, isMobile);
await Promise.race([assets.need(MAPS[pick('map', clampMap)].place), new Promise(ok => setTimeout(ok, 20000))]);        // the towns have photos of their own
let track = world.load(pick('map', clampMap)), crates = cratePositions(track);   // both change with the map, see useMap()
const scene = world.scene;
const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 7000);
const fx = new Particles(scene, 360), skids = new Skids(scene);
const audio = new GameAudio(isMobile); audio.setMap(track.map);
const itemFx = new ItemFx(scene, fx); itemFx.setTrack(track, crates);
itemFx.sfx = (name, at) => audio.sfx(name, at);
const input = new Input($('touch'));
const tilt = new Tilt(); input.tilt = tilt;
const net = new Net();

// ---------- quality ----------
const TIERS = {
  low: { pr: 1, shadows: false, shadowSize: 1024, density: 0.4, grass: 0.22, grassSize: 52, bloom: false, fx: false, label: 'Low' },
  medium: { pr: 1.5, shadows: true, shadowSize: 1024, density: 0.75, grass: 0.5, grassSize: 72, bloom: false, fx: true, label: 'Medium' },
  high: { pr: 2, shadows: true, shadowSize: 2048, density: 1, grass: 1, grassSize: 96, bloom: true, fx: true, label: 'High' },
};
let qSetting = TIERS[params.get('q')] ? params.get('q') : store.get('lb_quality', 'auto');
if (qSetting !== 'auto' && !TIERS[qSetting]) qSetting = 'auto';
let tier = qSetting === 'auto' ? (isMobile ? 'medium' : 'high') : qSetting;
let composer = null, bloomPass = null, useBloom = false;

// High quality draws the scene once into a buffer that keeps its depth, then uses that depth to
// darken creases and contact points (ambient occlusion) without drawing everything again.
class ScenePass extends Pass {
  constructor(target) { super(); this.target = target; this.needsSwap = false; }
  setSize(w, h) { this.target.setSize(w, h); }
  render(r) { r.setRenderTarget(this.target); r.clear(); r.render(scene, camera); }
}
function ensureComposer() {
  if (composer) return true;
  try {
    const depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    const sceneRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture });
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }));
    composer.addPass(new ScenePass(sceneRT));
    const ao = new GTAOPass(scene, camera, 4, 4, { depthTexture }, { radius: 1.5, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 12, distanceFallOff: 1 }, { lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, samples: 12 });
    ao.blendIntensity = 0.85;
    const draw = ao.render.bind(ao); ao.render = (r, out) => draw(r, out, sceneRT);
    composer.addPass(ao);
    // high threshold: only lamps and strong glints glow, not every sunlit surface
    bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.22, 0.6, 3.4);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
    composer.sceneRT = sceneRT; return true;
  } catch (e) { console.warn('Effects unavailable', e); composer = null; return false; }
}

function allCars() { return [me.car, ...[...remotes.values()].map(r => r.car)]; }

// soft contact shadow: the only shadow on Low, a light touch under the car otherwise
function setBlob(c) { c.blob.visible = true; c.blob.material.opacity = TIERS[tier].shadows ? 0.55 : 1; }

function applyTier() {
  const q = TIERS[tier];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pr));
  world.setQuality(q);
  useBloom = q.bloom && ensureComposer();
  fx.enabled = q.fx;
  for (const c of allCars()) setBlob(c);
  resize();
  for (const b of $('quality').children) b.classList.toggle('on', b.dataset.q === qSetting);
  $('quality-note').textContent = qSetting === 'auto' ? `Auto is using ${q.label} on this device.` : '';
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
  if (cam.offset) { cam.offset = 0; camera.clearViewOffset(); }      // recomputed for the new size next frame
  updateOverlays();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));

// ---------- the people in the mall ----------
// They walk by the race clock, so everybody sees the same ones in the same places
let crowd = null, traffic = null;
function fillMall() {
  crowd = track.floor ? new Crowd(track) : null; if (crowd) world.setCrowd(crowd);
  traffic = track.floor && track.floor.plan.lanes ? new Traffic(track.floor.plan) : null; if (traffic) world.setTraffic(traffic); audio.setTraffic(traffic);
}
fillMall();

// ---------- game state ----------
const G = {
  state: 'menu',            // menu | lobby | countdown | racing | finished | results | spectate
  myId: null, room: null, isHost: false, laps: 3, lan: [],
  results: [], resultsDone: false,
  countdownEnd: 0, countShown: null, goAt: 0, peopleAt: 0, lapStart: 0, skipLap: false, lapsDone: 0, bestLap: null, finishTime: null,
  auto: params.get('auto') === '1', touch: params.get('touch') === '1' || isMobile,
  color: Math.max(0, Math.min(7, parseInt(store.get('lb_color', String(Math.floor(Math.random() * 8))), 10) || 0)),
  real: (params.get('real') ?? store.get('lb_real', '1')) !== '0',      // four real tyres, or the easy handling
  myPlace: 1, car: pick('car', clampCar), map: world.map, building: false,
};
const newSim = () => { const s = new CarSim(track, carAt(G.car).spec, G.real); s.crowd = crowd; s.traffic = traffic; return s; };
const me = { sim: newSim(), car: createCar(G.car, CAR_COLORS[G.color].hex), inRace: false, braking: false, throttle: 0, simT: 1, sentT: 0, item: null, uses: 0, itemAt: 0, askedAt: 0, shieldUntil: 0, immuneUntil: 0, hitAsk: new Map(), shake: 0 };
scene.add(me.car.group);
const onPole = () => { const g0 = gridSlot(track, 0); me.sim.reset(g0.x, g0.z, g0.h); };
onPole();                                // the menu backdrop
const remotes = new Map();   // id -> { id, name, color, type, car, buf, cur, racing }

const pose = { x: 0, y: 0, z: 0, h: 0, pitch: 0, roll: 0, flags: 0, v: 0, steer: 0, braking: false };

// ---------- menu ----------
const nameInput = $('name'), codeInput = $('code');
nameInput.value = params.get('name') || store.get('lb_name', '');
if (params.get('room')) codeInput.value = params.get('room').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
CAR_COLORS.forEach((c, i) => {
  const b = document.createElement('button');
  b.style.background = '#' + c.hex.toString(16).padStart(6, '0');
  b.title = c.name; b.setAttribute('aria-label', c.name);
  b.addEventListener('click', () => setColor(i));
  $('colors').appendChild(b);
});
function setColor(i) {
  G.color = i; store.set('lb_color', String(i));
  [...$('colors').children].forEach((b, k) => b.classList.toggle('on', k === i));
  me.car.setColor(CAR_COLORS[i].hex);
  if (G.state === 'lobby') net.send({ t: 'look', color: i });
}
setColor(G.color);

// ---------- choosing a car (the same little panel sits in the menu and in the lobby) ----------
const BARS = [['speed', 'Top speed'], ['accel', 'Pull'], ['handling', 'Cornering'], ['offroad', 'Off road'], ['weight', 'Weight']];
for (const box of document.querySelectorAll('.carpick')) {
  box.innerHTML = `<div class="pickrow"><button class="btn small round" data-step="-1" aria-label="Previous car">&lsaquo;</button><div class="pickname"><b></b><small></small></div><button class="btn small round" data-step="1" aria-label="Next car">&rsaquo;</button></div>
    <div class="bars">${BARS.map(([, n]) => `<span>${n}</span><i><em></em></i>`).join('')}</div><p class="hint"></p>
    <div class="seg drive"><button type="button" data-real="0">Easy driving</button><button type="button" data-real="1">Real driving</button></div><p class="hint drivehint"></p>`;
  box.addEventListener('click', e => { const b = e.target.closest('[data-step]'); if (b) setCar((G.car + Number(b.dataset.step) + CARS.length) % CARS.length); const d = e.target.closest('[data-real]'); if (d) setReal(d.dataset.real === '1'); });
}
function paintCar() {
  const c = carAt(G.car);
  for (const box of document.querySelectorAll('.carpick')) {
    box.querySelector('b').textContent = c.name; box.querySelector('small').textContent = c.kind; box.querySelector('.hint').textContent = c.blurb;
    box.querySelectorAll('em').forEach((e, k) => { e.style.width = c.bars[BARS[k][0]] * 10 + '%'; });
  }
}
// Easy: the car does what you point it at. Real: four tyres that each grip, slide and spin on their own.
function setReal(on) {
  if (on !== G.real) { G.real = on; store.set('lb_real', on ? '1' : '0'); const at = me.sim; me.sim = newSim(); me.sim.reset(at.x, at.z, at.h); }
  for (const b of document.querySelectorAll('[data-real]')) b.classList.toggle('on', (b.dataset.real === '1') === on);
  for (const p of document.querySelectorAll('.drivehint')) p.textContent = on ? 'Four tyres, real slides. Brake before the bend; hold GAS and BRAKE together to swing the tail out.' : 'Simple and forgiving. Good for a first race.';
}
function setCar(i) {
  if (i !== G.car) {
    G.car = i; store.set('lb_car', String(i));
    const old = me.car, at = me.sim; scene.remove(old.group); old.dispose();
    me.car = createCar(i, CAR_COLORS[G.color].hex); scene.add(me.car.group); setBlob(me.car);
    me.sim = newSim(); me.sim.reset(at.x, at.z, at.h);
    audio.setCar(carAt(i), true);
    if (G.state === 'lobby') net.send({ t: 'look', car: i });
  }
  paintCar();
}
paintCar(); setReal(G.real); audio.setCar(carAt(G.car));

// ---------- choosing a map (the host picks, everyone loads the same one) ----------
MAPS.forEach((m, i) => {
  const b = document.createElement('button'); b.type = 'button'; b.title = m.blurb;
  const cv = document.createElement('canvas'); cv.width = 132; cv.height = 84;
  const f = fitTrack(trackFor(i), cv.width, cv.height, trackFor(i).floor ? 3 : 12), g = cv.getContext('2d'); g.lineJoin = 'round'; if (trackFor(i).floor) drawPlan(g, f, trackFor(i).floor);
  g.strokeStyle = '#fff7ea'; g.lineWidth = trackFor(i).floor ? 2 : 6; if (trackFor(i).floor) g.setLineDash([5, 4]); g.stroke(f.path); g.fillStyle = '#f7b52c'; g.beginPath(); g.arc(f.x(trackFor(i).px[0]), f.z(trackFor(i).pz[0]), 6, 0, 7); g.fill();
  const n = document.createElement('b'); n.textContent = m.name;
  b.append(cv, n); b.addEventListener('click', () => { if (G.isHost && i !== G.room.map) { store.set('lb_map', String(i)); net.send({ t: 'map', map: i }); } });
  $('maps').append(b);
});
let mapTimer = 0;
// Put up another map. It takes a second or two, so the notice is shown first.
function useMap(i) {
  G.map = i; clearTimeout(mapTimer);
  if (i === world.map) { show($('building'), false); G.building = false; return; }
  $('building').querySelector('b').textContent = MAPS[i].name; show($('building'), true); G.building = true;
  mapTimer = setTimeout(() => Promise.race([assets.need(MAPS[i].place), new Promise(ok => setTimeout(ok, 20000))]).then(() => { if (G.map === i) buildMap(); }), 60);
}
function buildMap() {
  clearTimeout(mapTimer);
  if (G.map === world.map) return;
  track = world.load(G.map); crates = cratePositions(track);
  itemFx.setTrack(track, crates); skids.clear(); buildMinimap(); audio.setMap(track.map);
  fillMall(); me.sim = newSim(); onPole();
  if (G.state === 'lobby') placeLobbyCars();
  const mine = G.map, place = MAPS[mine].place; if (!assets.ready(place)) assets.need(place).then(() => { if (world.map === mine) world.newSky(); });      // started before its pictures were here
  world.sunlit();
  const done = () => { if (mine === G.map) { G.building = false; last = performance.now(); show($('building'), false); } };
  if (useBloom && composer) renderer.setRenderTarget(composer.sceneRT);
  const shaders = renderer.compileAsync(scene, camera).catch(() => {}); renderer.setRenderTarget(null);
  Promise.race([shaders, new Promise(ok => setTimeout(ok, 5000))]).then(done);
}

// ---------- phone: steer with the two buttons, or by turning the phone ----------
const WHY = {
  secure: 'Tilt needs the secure phone link. On the computer, open the lobby, press "Get a phone link" and scan the new code.',
  denied: 'The phone did not allow the motion sensor. Allow motion sensors for this site, or close this page, open it again and choose Allow.',
  none: 'This phone does not send its tilt to the browser. Check that motion sensors are allowed for this site, then try again.',
};
G.tilt = store.get('lb_tilt', '0') === '1'; tilt.reach = REACH[store.get('lb_reach', 'normal')] || REACH.normal;
let tiltNote = '';
G.autoGas = store.get('lb_gas', '1') === '1';       // the car drives by itself; only on phones
document.querySelector('.gaspick').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { G.autoGas = b.dataset.gas === '1'; store.set('lb_gas', b.dataset.gas); paintSteer(); } });
for (const box of document.querySelectorAll('.steerpick')) {
  box.innerHTML = `<span>Steering</span><div class="seg"><button type="button" data-tilt="0">Buttons</button><button type="button" data-tilt="1">Tilt the phone</button></div>
    <div class="tiltmore"><div class="seg reach"><button type="button" data-reach="gentle">Gentle</button><button type="button" data-reach="normal">Normal</button><button type="button" data-reach="quick">Quick</button></div><button type="button" class="btn small ghost centre">Hold it straight, then tap here</button></div><p class="hint"></p>`;
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tilt) setTilt(b.dataset.tilt === '1');
    else if (b.dataset.reach) { tilt.reach = REACH[b.dataset.reach]; store.set('lb_reach', b.dataset.reach); paintSteer(); }
    else { tilt.centre(60); toast('This is straight ahead now'); }
  });
}
// Must run inside a tap: an iPhone only asks for the sensor then
async function setTilt(on) {
  tiltNote = ''; if (!on) { tilt.stop(); G.tilt = false; store.set('lb_tilt', '0'); updateOverlays(); return; }
  if (tilt.live) return;
  G.tilt = true; store.set('lb_tilt', '1'); const why = await tilt.start();
  if (why && G.tilt) { tiltNote = WHY[why]; G.tilt = false; if (G.state === 'countdown' || G.state === 'racing') toast('No tilt from this phone, so use the buttons'); }
  updateOverlays();
}
const wakeTilt = () => { if (G.tilt && !tilt.on) setTilt(true); };       // chosen last time: start it with the first tap
window.addEventListener('click', e => { if (!e.target.closest || !e.target.closest('.steerpick')) wakeTilt(); });
function paintSteer() {
  const on = G.tilt && tilt.live;
  for (const box of document.querySelectorAll('.steerpick')) {
    show(box, G.touch); show(box.querySelector('.tiltmore'), on && !box.closest('#menu'));
    for (const b of box.querySelectorAll('[data-tilt]')) b.classList.toggle('on', (b.dataset.tilt === '1') === G.tilt);
    for (const b of box.querySelectorAll('[data-reach]')) b.classList.toggle('on', REACH[b.dataset.reach] === tilt.reach);
    box.querySelector('.hint').textContent = tiltNote || (on ? box.closest('#menu') ? 'Turn the phone like a steering wheel. More in Settings.' : 'Turn the phone like a steering wheel.' : '');
  }
  $('touch').classList.toggle('tilt', on); document.body.classList.toggle('tilt', on);
  const auto = G.autoGas, gp = document.querySelector('.gaspick'); $('touch').classList.toggle('auto', auto);
  show(gp, G.touch); for (const b of gp.querySelectorAll('button')) b.classList.toggle('on', (b.dataset.gas === '1') === auto);
  gp.querySelector('.hint').textContent = auto ? 'The car drives by itself. Hold BRAKE to slow down, keep holding to go back.' : 'Slide your thumb from GAS or BRAKE onto the round button to use a power-up without letting go.';
  // tilt: BRAKE under the left thumb. The power-up goes right when the gas is automatic, else left, next to BRAKE
  const [item, brake, gas] = ['touch-item', 'touch-brake', 'touch-gas'].map($), L = $('pad-tilt'), R = $('pad-right'), place = `${on}${auto}`;
  if (G.padPlace !== place) { G.padPlace = place; if (on) { L.append(brake); if (auto) R.prepend(item); else L.append(item); } else R.append(item, brake, gas); }
  if (G.touch) $('controls-hint').textContent = auto ? (on ? 'Phone: the car drives by itself. Turn the phone to steer, BRAKE on the left, power-up on the right.' : 'Phone: the car drives by itself. Steer with the left buttons, BRAKE and the round power-up button on the right. Hold your phone sideways.') : on ? 'Phone: turn it like a steering wheel. GAS on the right, BRAKE on the left, and the round button uses your power-up.' : 'Phone: steer with the left buttons, GAS and BRAKE on the right, and the round button uses your power-up. Hold your phone sideways.';
}

let joining = false;
async function join(code) {
  if (joining) return;
  joining = true;
  audio.start();
  $('menu-msg').textContent = 'Connecting...';
  const name = nameInput.value.trim() || 'Racer';
  store.set('lb_name', name);
  try {
    await net.connect();
    net.onClose = () => { $('fatal-msg').textContent = 'The connection to the game server was lost. Check that it is still running, then reload.'; show($('fatal'), true); };
    net.send({ t: 'join', room: code, name, color: G.color, car: G.car, map: pick('map', clampMap) });
  } catch (e) {
    $('menu-msg').textContent = 'Could not reach the game server. Is it still running?';
    joining = false;
  }
}
$('btn-create').addEventListener('click', () => join(''));
$('btn-join').addEventListener('click', () => {
  const c = codeInput.value.toUpperCase().replace(/[^A-Z]/g, '');
  if (c.length !== 4) { $('menu-msg').textContent = 'Type the 4-letter room code first.'; codeInput.focus(); return; }
  join(c);
});
codeInput.addEventListener('keydown', e => { if (e.key === 'Enter') $('btn-join').click(); });
nameInput.addEventListener('keydown', e => { if (e.key === 'Enter') (codeInput.value.length === 4 ? $('btn-join') : $('btn-create')).click(); });

// ---------- network messages ----------
net.on('error', m => { $('menu-msg').textContent = m.msg || 'Something went wrong.'; joining = false; net.close(); });
net.on('welcome', m => { G.myId = m.id; G.lan = m.lan || []; G.home = !!m.home; });
net.on('room', m => {
  const first = !G.room;
  G.room = m; G.isHost = m.host === G.myId; G.laps = m.laps;
  if (m.clock !== null && m.clock !== undefined && first) G.peopleAt = performance.now() - m.clock;      // came in late: the people are already on their way
  syncRemotes(); useMap(m.map);
  if (m.state === 'lobby') { if (G.state !== 'lobby') enterLobby(); else placeLobbyCars(); }
  else if (first) enterSpectate();
  renderLobby(); renderResults();
});
net.on('countdown', m => startCountdown(m));
net.on('go', () => { if (G.state === 'countdown') go(); });
net.on('snap', m => {
  const now = performance.now();
  for (const s of m.s) {
    if (s[0] === G.myId) continue;
    const r = remotes.get(s[0]);
    if (!r) continue;
    const ts = s[7];
    const last = r.buf[r.buf.length - 1];
    if (last && ts <= last.t) continue;                       // repeat or out of order
    // Map the sender's clock onto ours: follow the fastest packets, drift up slowly if they fall behind.
    const d = now - ts;
    if (r.off === null || Math.abs(d - r.offT) > 250) { r.offT = d; r.off = d; }
    else r.offT = Math.min(d, r.offT + 0.5);
    r.buf.push({ t: ts, x: s[1], z: s[2], h: s[3], v: s[4], steer: s[5], prog: s[6], y: s[8], pitch: s[9], roll: s[10], flags: s[11] });
    if (r.buf.length > 30) r.buf.shift();
  }
});
// ---------- power-ups ----------
const nameOf = id => (id === G.myId ? 'You' : (G.room && G.room.players.find(p => p.id === id) || {}).name || 'Someone');
const spotOf = id => (id === G.myId ? pose : (remotes.get(id) || {}).cur);
const rgbOf = item => { const c = new THREE.Color(ITEMS[item].color); return [c.r, c.g, c.b]; };

const tipShown = {};
function setItem(item, uses = 1) {
  me.item = item; me.uses = item ? uses : 0; me.itemAt = performance.now();
  const html = item ? iconSvg(item) + (ITEMS[item].uses ? `<b class="uses">&times;${uses}</b>` : '') : '';
  for (const id of ['item-icon', 'touch-item']) { $(id).innerHTML = html; $(id).style.color = item ? ITEMS[item].color : ''; }
  $('item-name').textContent = item ? ITEMS[item].name : ''; $('item-tip').textContent = item ? ITEMS[item].tip : '';
  $('item').classList.toggle('full', !!item); $('touch-item').classList.toggle('full', !!item);
}
function useItem() {
  if (!me.item || G.state !== 'racing') return;
  if (me.item === 'spring' && (me.sim.wetT > 0 || me.sim.flipT > 0)) return;      // it would be wasted
  net.send({ t: 'use' });
  if (me.uses > 1) setItem(me.item, me.uses - 1); else setItem(null);               // the server confirms with a 'use' message, or gives it back with 'keep'
}
// a short tint over the whole picture: the power went off, or water on the lens
function tint(kind) { const d = $('tint'); d.className = ''; void d.offsetWidth; d.className = kind; }
function resetItems() {
  itemFx.reset(); skids.clear(); setItem(null); $('feed').textContent = ''; $('tint').className = ''; G.skipLap = false; me.car.setGhost(false);
  me.shieldUntil = me.immuneUntil = me.askedAt = me.shake = 0; me.hitAsk.clear();
  for (const r of remotes.values()) r.shieldUntil = 0;
}
function feed(by, id, item, blocked) {
  const li = document.createElement('div');
  if (by === G.myId || id === G.myId) li.className = 'mine';
  const b = document.createElement('b'); b.textContent = nameOf(id);
  const a = document.createElement('b'); a.textContent = nameOf(by);
  const ic = document.createElement('i'); ic.innerHTML = iconSvg(blocked ? 'bubble' : item); ic.style.color = ITEMS[blocked ? 'bubble' : item].color;
  if (by === id) li.append(b, ic, 'hit your own trap'.replace('your', id === G.myId ? 'your' : 'their'));
  else if (blocked) li.append(b, ic, 'blocked', a);
  else li.append(a, ic, ITEMS[item].verb, b);
  for (const n of [a, b]) if (n.textContent === 'You' && n.previousSibling) n.textContent = 'you';
  $('feed').append(li);
  while ($('feed').children.length > 4) $('feed').firstChild.remove();
  setTimeout(() => li.remove(), 4500);
}
net.on('crate', m => {
  itemFx.take(m.i, performance.now() + m.ms);
  if (m.id !== G.myId) return;
  setItem(m.item, m.n); audio.sfx('pickup');
  // phones have no room for the name next to the button, so say what a new item does the first times
  if (G.touch && (tipShown[m.item] = (tipShown[m.item] || 0) + 1) < 3) toast(`${ITEMS[m.item].name}: ${ITEMS[m.item].tip}`);
});
net.on('keep', m => { setItem(m.item, m.n); if (m.why) toast(m.why); });      // it could not be used just now
net.on('use', m => {
  const p = spotOf(m.id), mine = m.id === G.myId, o = mine ? me : remotes.get(m.id);
  if (m.item === 'swap' && m.at) swapped(m); else if (mine || p) audio.sfx(m.item, mine ? null : p);
  if (m.eid) itemFx.add(m, mine);
  else if (m.item === 'bubble') { if (o) o.shieldUntil = performance.now() + RULES.bubbleMs; }
  else if (SELF.has(m.item)) {
    if (mine) me.sim.apply(m.item);
    if (p && m.item === 'spring') { itemFx.ring(p.x, (p.y || 0) - 0.5, p.z, ITEMS.spring.color, 4.5, 0.35); itemFx.burst(p.x, (p.y || 0) + 0.3, p.z, [0.8, 0.7, 0.55], 14, 6); }
    if (p && m.item === 'ghost') itemFx.burst(p.x, (p.y || 0) + 1.2, p.z, [0.85, 0.92, 1], 26, 6);
    if (p && m.item === 'rocket') { itemFx.burst(p.x, (p.y || 0) + 0.8, p.z, [1, 0.6, 0.2], 24, 9); if (mine) me.shake = 0.5; }
  } else if (p) itemFx.ring(p.x, p.y || 0, p.z, ITEMS[m.item].color, m.item === 'pulse' ? RULES.pulseRadius : 9, m.item === 'pulse' ? 0.7 : 0.45);
  if (m.item === 'bomb' && m.on === G.myId) audio.sfx('warn');
});
// Two cars trade places. m.at: where each of them is now, [x, z, h, speed, progress, y]
function swapped(m) {
  for (const key in m.at) {
    const id = Number(key), at = m.at[key], from = spotOf(id);
    for (const [x, y, z] of [[from ? from.x : at[0], from ? from.y || 0 : at[5], from ? from.z : at[1]], [at[0], at[5], at[1]]]) itemFx.ring(x, y, z, ITEMS.swap.color, 5, 0.5);
    if (id === G.myId) {
      if (G.state === 'racing') {
        me.sim.warp(at); acc = 0; cam.snap = true; me.shake = 0.5; tint('flash');
        if (Math.floor(me.sim.prog) > G.lapsDone) G.skipLap = true;              // carried over the line: not a real lap time
      }
      net.send({ t: 'warped' }); audio.sfx('swap');
    } else {
      const r = remotes.get(id); if (!r) continue;
      r.buf.length = 0; r.lx = r.lz = undefined; r.slip = 0;
      Object.assign(r.cur, { x: at[0], z: at[1], h: at[2], v: at[3], prog: at[4], y: at[5], pitch: 0, roll: 0 });
      if (!m.at[G.myId]) audio.sfx('swap', r.cur);
    }
  }
}
net.on('gone', m => { const e = itemFx.ents.get(m.eid); if (e) itemFx.burst(e.x, e.y, e.z, [0.7, 0.7, 0.7], 6, 4); itemFx.remove(m.eid); });
net.on('bomb', m => { const e = itemFx.ents.get(m.eid); if (e) { e.on = m.on; e.heldMs = 0; } const p = spotOf(m.on), mine = m.on === G.myId; if (mine || p) audio.sfx('block', mine ? null : p, 0.6); });
net.on('boom', m => { itemFx.remove(m.eid); itemFx.boom(m.x, m.y, m.z, 1.3); audio.sfx('boom', m); if (me.inRace && Math.hypot(m.x - pose.x, m.z - pose.z) < 45) me.shake = Math.max(me.shake, 0.6); });
net.on('hit', m => {
  const p = spotOf(m.id), mine = m.id === G.myId;
  if (m.eid) itemFx.remove(m.eid);
  const o = mine ? me : remotes.get(m.id);
  if (m.blocked && o) o.shieldUntil = 0;
  const shown = m.blocked ? 'bubble' : m.item, at = mine ? null : p;
  if (p && (m.blocked || m.item !== 'swap')) {
    if (!m.blocked && m.item === 'fake') itemFx.boom(p.x, p.y || 0, p.z);
    else if (!m.blocked && m.item === 'balloon') itemFx.splat(p.x, p.y || 0, p.z);
    else { itemFx.burst(p.x, (p.y || 0) + 1.2, p.z, rgbOf(shown), 22, 10); itemFx.ring(p.x, p.y || 0, p.z, ITEMS[shown].color, 6, 0.4); }
  }
  if (mine || p) { if (m.blocked) audio.sfx('block', at); else if (m.item !== 'swap') audio.sfx({ fake: 'boom', balloon: 'splat', drone: 'zap', cut: 'cut', marbles: 'marbles' }[m.item] || 'hit', at); }
  if (mine) {
    me.immuneUntil = performance.now() + (m.blocked ? 600 : RULES.immuneMs);
    if (!m.blocked && m.item !== 'swap') { me.sim.apply(m.item); me.shake = m.item === 'cut' ? 0.2 : 1; if (m.item === 'cut') tint('dark'); if (m.item === 'balloon') tint('wet'); }
  }
  if (m.item !== 'cut' || mine || m.by === G.myId) feed(m.by, m.id, m.item, m.blocked);      // a Power Cut hits many cars at once
});
input.onItem = useItem;
input.onReset = () => { if (G.state === 'racing' && me.sim.flipT <= 0 && me.sim.spinT <= 0) me.sim.recover(); };

net.on('results', m => {
  G.results = m.list; G.resultsDone = m.done;
  if (m.done && (G.state === 'racing' || G.state === 'spectate' || G.state === 'countdown')) { G.state = 'results'; me.inRace = false; }
  if (m.done && G.state === 'finished') G.state = 'results';
  renderResults(); updateOverlays();
});

function syncRemotes() {
  const seen = new Set();
  for (const p of G.room.players) {
    if (p.id === G.myId) continue;
    seen.add(p.id);
    let r = remotes.get(p.id);
    if (!r) {
      r = { id: p.id, name: '', color: p.color, type: p.car, car: createCar(p.car, CAR_COLORS[p.color].hex), buf: [], off: null, offT: 0, shieldUntil: 0, cur: { x: 0, y: 0, z: 0, h: 0, v: 0, steer: 0, prog: 0, pitch: 0, roll: 0, flags: 0, braking: false, m: carAt(p.car).spec.mass }, racing: false };
      setBlob(r.car);
      scene.add(r.car.group); remotes.set(p.id, r);
    }
    if (r.type !== p.car) {                        // they picked another car
      scene.remove(r.car.group); r.car.dispose();
      r.type = p.car; r.car = createCar(p.car, CAR_COLORS[p.color].hex); r.cur.m = carAt(p.car).spec.mass; r.name = ''; r.color = p.color; setBlob(r.car); scene.add(r.car.group);
    }
    if (r.color !== p.color) { r.color = p.color; r.car.setColor(CAR_COLORS[p.color].hex); }
    if (r.name !== p.name) { r.name = p.name; r.car.setName(p.name); }
    r.racing = p.racing;
  }
  for (const [id, r] of remotes) if (!seen.has(id)) { scene.remove(r.car.group); r.car.dispose(); remotes.delete(id); }
}

// ---------- lobby ----------
function slotOf(id) { return Math.max(0, G.room.players.findIndex(p => p.id === id)); }

function placeLobbyCars() {
  const g = gridSlot(track, slotOf(G.myId));
  me.sim.reset(g.x, g.z, g.h);
  for (const r of remotes.values()) {
    const s = gridSlot(track, slotOf(r.id));
    r.buf.length = 0; r.off = null;
    Object.assign(r.cur, { x: s.x, y: 0, z: s.z, h: s.h, pitch: 0, roll: 0, flags: 0, v: 0, steer: 0, prog: 0, braking: false });
  }
}

function enterLobby() {
  G.state = 'lobby'; me.inRace = false; G.peopleAt = 0; G.results = []; G.resultsDone = false;
  me.car.group.visible = true;
  resetItems(); placeLobbyCars();
  world.setStartLights(0, 0);
  updateOverlays();
}

function shareUrl() {
  if (G.room.pub) return `${G.room.pub}/?room=${G.room.code}`;      // online link from "npm run online"
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const base = local && G.lan.length ? G.lan[0] : location.origin;
  return `${base}/?room=${G.room.code}`;
}

let lastQr = '';
function renderLobby() {
  if (!G.room) return;
  $('room-code').textContent = G.room.code;
  $('player-count').textContent = `(${G.room.players.length}/8)`;
  const ul = $('players'); ul.textContent = '';
  for (const p of G.room.players) {
    const li = document.createElement('li');
    const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = '#' + CAR_COLORS[p.color].hex.toString(16).padStart(6, '0');
    const nm = document.createElement('span'); nm.textContent = p.name;
    const cr = document.createElement('small'); cr.textContent = carAt(p.car).name;
    li.append(dot, nm, cr);
    if (p.id === G.room.host) { const b = document.createElement('span'); b.className = 'badge host'; b.textContent = 'HOST'; li.append(b); }
    else if (p.id === G.myId) { const b = document.createElement('span'); b.className = 'badge'; b.textContent = 'YOU'; li.append(b); }
    else if (p.bot) { const b = document.createElement('span'); b.className = 'badge'; b.textContent = 'CPU'; li.append(b); }
    ul.append(li);
  }
  const url = shareUrl();
  const online = !!G.room.pub || !/^(localhost|127\.|\[::1\]|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname);
  $('share-label').textContent = online ? 'Friends anywhere scan this' : 'Friends on the same Wi-Fi scan this';
  $('share-url').textContent = url.replace(/^https?:\/\//, '');
  const link = G.room.link || ''; show($('btn-link'), !!G.home); $('btn-link').disabled = link === 'opening';
  $('btn-link').textContent = link === 'opening' ? 'Opening the link...' : link === 'open' ? 'Close phone link' : 'Get a phone link';
  $('link-note').textContent = !G.home ? '' : link === 'open' ? 'Works on any phone, also with tilt steering. Anyone with the link can join.' : link === 'missing' ? 'The link program (cloudflared) is missing. See the README.' : link === 'slow' || link === 'closed' ? 'No link. Check the internet connection and try again.' : link === 'opening' ? 'This takes about 10 seconds.' : 'Needed for tilt steering.'; show($('link-note'), !!G.home);
  if (url !== lastQr) { lastQr = url; $('qr').src = '/qr?u=' + encodeURIComponent(url); }
  [...$('maps').children].forEach((b, i) => { b.classList.toggle('on', i === G.room.map); b.disabled = !G.isHost; });
  $('map-note').textContent = G.isHost ? MAPS[G.room.map].blurb : 'The host picks the track. ' + MAPS[G.room.map].blurb;
  $('laps-n').textContent = G.room.laps;
  $('bots-n').textContent = G.room.bots;
  show($('bots-minus'), G.isHost); show($('bots-plus'), G.isHost);
  show($('laps-minus'), G.isHost); show($('laps-plus'), G.isHost);
  show($('btn-start'), G.isHost);
  $('lobby-msg').textContent = G.isHost
    ? (G.room.players.filter(p => !p.bot).length === 1 ? 'Start now against the computer, or wait for friends to join.' : 'Everyone in? Hit Start race.')
    : 'Waiting for the host to start the race...';
}
$('laps-minus').addEventListener('click', () => net.send({ t: 'laps', laps: G.room.laps - 1 }));
$('laps-plus').addEventListener('click', () => net.send({ t: 'laps', laps: G.room.laps + 1 }));
$('bots-minus').addEventListener('click', () => net.send({ t: 'bots', n: G.room.bots - 1 }));
$('bots-plus').addEventListener('click', () => net.send({ t: 'bots', n: G.room.bots + 1 }));
$('btn-start').addEventListener('click', () => { audio.start(); net.send({ t: 'start' }); });
$('btn-leave').addEventListener('click', leaveGame);
$('btn-link').addEventListener('click', () => net.send({ t: 'link', on: G.room.link !== 'open' }));
$('btn-copy').addEventListener('click', async () => {
  const url = shareUrl();
  let ok = false;
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(url); ok = true; } } catch { /* fall through */ }
  if (!ok) {
    const ta = document.createElement('textarea'); ta.value = url; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
  }
  toast(ok ? 'Link copied' : 'Could not copy - type the link shown instead');
});
function leaveGame() { net.close(); location.href = location.pathname; }

// ---------- race flow ----------
function enterSpectate() {
  G.state = 'spectate'; me.inRace = false;
  me.car.group.visible = false;
  updateOverlays();
}

function startCountdown(m) {
  if (m.map !== world.map) { useMap(m.map); buildMap(); }       // no time for the notice: the lights are about to go
  world.sunlit(); G.laps = m.laps; G.results = []; G.resultsDone = false; G.countdownEnd = G.peopleAt = performance.now() + m.ms; G.ouch = G.crash = 0;
  G.lapsDone = 0; G.bestLap = null; G.finishTime = null; G.countShown = null;
  resetItems();
  const slot = m.grid.indexOf(G.myId);
  for (const r of remotes.values()) {
    const s = m.grid.indexOf(r.id);
    r.buf.length = 0; r.off = null;
    if (s >= 0) { const g = gridSlot(track, s); Object.assign(r.cur, { x: g.x, y: 0, z: g.z, h: g.h, pitch: 0, roll: 0, flags: 0, v: 0, steer: 0, prog: g.s / track.n, braking: false }); r.racing = true; }
  }
  if (slot < 0) { enterSpectate(); return; }
  const g = gridSlot(track, slot);
  me.sim.reset(g.x, g.z, g.h);
  me.inRace = true; me.car.group.visible = true; G.guideA = undefined; if (world.setGate) world.setGate(me.sim.gate);
  G.state = 'countdown';
  cam.snap = true;
  acc = 0;
  updateOverlays();
}

function go() {
  G.state = 'racing'; tilt.centre();
  if (G.touch && G.autoGas && !input.byKeys && me.inRace && !store.get('lb_gastip', '')) { store.set('lb_gastip', '1'); toast('The car drives by itself. Hold BRAKE to slow down'); }
  G.goAt = performance.now(); G.lapStart = G.goAt;
  world.setStartLights(5, 0x40ff80);
  setTimeout(() => { if (G.state !== 'countdown') world.setStartLights(0, 0); }, 2500);
  setCount('GO!', true);
  audio.sfx('go');
  setTimeout(() => { if (G.state !== 'countdown') show($('countdown'), false); }, 900);
  updateOverlays();
}

function setCount(txt, isGo) {
  if (G.countShown === txt) return;
  G.countShown = txt;
  const el = $('countdown');
  el.textContent = '';
  if (txt) { const s = document.createElement('span'); s.textContent = txt; el.append(s); }
  el.classList.toggle('go', !!isGo);
  show(el, !!txt);
}

function tickCountdown(now) {
  const left = G.countdownEnd - now;
  if (left <= 0) { go(); return; }
  const n = Math.ceil(left / 1000);
  if (n <= 3) {
    if (G.countShown !== String(n)) audio.sfx('ready');
    setCount(String(n), false);
  }
  world.setStartLights(Math.min(5, Math.floor((4000 - left) / 800) + 1), 0xff2a1a);
}

function onLap(now) {
  const lapTime = now - G.lapStart;
  G.lapStart = now;
  if (!G.skipLap && (G.bestLap === null || lapTime < G.bestLap)) G.bestLap = lapTime;
  G.skipLap = false;
  if (G.lapsDone >= G.laps) {
    G.finishTime = now - G.goAt;
    G.state = 'finished'; setItem(null);
    net.send({ t: 'finish', time: Math.round(G.finishTime), best: G.bestLap === null ? null : Math.round(G.bestLap) });
    banner('FINISH!');
    audio.sfx('finish');
    setTimeout(() => { updateOverlays(); renderResults(); }, 1400);
  } else { audio.sfx('lap', null, G.lapsDone === G.laps - 1 ? 1.19 : 1); banner(G.lapsDone === G.laps - 1 ? 'FINAL LAP' : 'LAP ' + (G.lapsDone + 1)); }
}

let bannerTimer = 0;
function banner(txt) {
  const b = $('banner'); b.textContent = txt; show(b, true);
  clearTimeout(bannerTimer); bannerTimer = setTimeout(() => show(b, false), 1900);
}
let toastTimer = 0;
function toast(txt) {
  const t = $('toast'); t.textContent = txt; show(t, true);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => show(t, false), 2600);
}

const fmt = ms => {
  if (ms === null || ms === undefined) return '--:--.--';
  const t = Math.max(0, ms), m = Math.floor(t / 60000), s = Math.floor(t / 1000) % 60, c = Math.floor(t / 10) % 100;
  return `${m}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
};
const suffix = n => (n % 100 >= 11 && n % 100 <= 13) ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] || 'th');

function renderResults() {
  if (!G.room) return;
  const ol = $('results-list'); ol.textContent = '';
  const done = new Set();
  for (const r of G.results) {
    done.add(r.id);
    const li = document.createElement('li');
    if (r.id === G.myId) li.className = 'me';
    const pl = document.createElement('span'); pl.className = 'place'; pl.textContent = r.place + suffix(r.place);
    const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = '#' + CAR_COLORS[r.color].hex.toString(16).padStart(6, '0');
    const nm = document.createElement('span'); nm.textContent = r.name;
    const b = document.createElement('span'); b.className = 'b'; b.textContent = r.best ? 'best lap ' + fmt(r.best) : '';
    const t = document.createElement('span'); t.className = 't'; t.textContent = r.time === null ? 'DNF' : fmt(r.time);
    li.append(pl, dot, nm, b, t); ol.append(li);
  }
  for (const p of G.room.players) {
    if (!p.racing || done.has(p.id)) continue;
    const li = document.createElement('li'); li.className = 'pending' + (p.id === G.myId ? ' me' : '');
    const pl = document.createElement('span'); pl.className = 'place'; pl.textContent = '-';
    const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = '#' + CAR_COLORS[p.color].hex.toString(16).padStart(6, '0');
    const nm = document.createElement('span'); nm.textContent = p.name;
    const b = document.createElement('span'); b.className = 'b';
    const t = document.createElement('span'); t.className = 't'; t.textContent = 'racing...';
    li.append(pl, dot, nm, b, t); ol.append(li);
  }
  const mine = G.results.find(r => r.id === G.myId);
  $('results-title').textContent = mine ? (mine.time === null ? 'Race over' : `You finished ${mine.place}${suffix(mine.place)}`) : 'Results';
  show($('btn-again'), G.isHost); show($('btn-lobby'), G.isHost);
  $('btn-again').disabled = !G.resultsDone;
  $('results-msg').textContent = G.resultsDone
    ? (G.isHost ? '' : 'Waiting for the host to start the next race...')
    : 'Waiting for the others to finish...';
}
$('btn-again').addEventListener('click', () => net.send({ t: 'start' }));
$('btn-lobby').addEventListener('click', () => net.send({ t: 'lobby' }));

// ---------- overlays ----------
function updateOverlays() {
  const s = G.state;
  const racingView = s === 'countdown' || s === 'racing' || s === 'finished' || s === 'spectate' || s === 'results';
  const resultsOpen = s === 'results' || (s === 'finished' && performance.now() - (G.goAt + (G.finishTime || 0)) > 1300) || (s === 'spectate' && G.resultsDone);
  show($('menu'), s === 'menu');
  show($('lobby'), s === 'lobby');
  show($('results'), resultsOpen);
  show($('hud'), racingView && !resultsOpen);
  show($('spectate'), s === 'spectate');
  for (const id of ['hud-left', 'hud-time', 'hud-speed', 'item']) show($(id), s !== 'spectate'); show($('guide'), !!track.floor && s !== 'spectate');
  const driving = s === 'countdown' || s === 'racing';
  show($('touch'), G.touch && driving); paintSteer();
  document.body.classList.toggle('touch', G.touch);
  show($('rotate'), G.touch && driving && window.innerHeight > window.innerWidth);
  if (s !== 'countdown' && G.countShown !== 'GO!') show($('countdown'), false);
}
input.onTouchDetected = () => { G.touch = true; updateOverlays(); };

// top bar
const ICON_ON = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
const ICON_OFF = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4zM17 9.5l5 5M22 9.5l-5 5"/></svg>';
function paintSound() { $('btn-sound').innerHTML = audio.muted ? ICON_OFF : ICON_ON; }
paintSound();
$('btn-sound').addEventListener('click', () => { audio.start(); audio.setMuted(!audio.muted); paintSound(); });
// sound is allowed to begin with the first tap or key press
for (const ev of ['pointerup', 'keydown']) window.addEventListener(ev, () => audio.start(), { once: true });
document.addEventListener('click', e => { if (e.target.closest('.btn, .maps button, .swatches button')) audio.tick(); });
for (const el of document.querySelectorAll('[data-vol]')) { el.value = audio.volume[el.dataset.vol]; el.addEventListener('input', () => audio.setVolume(el.dataset.vol, Number(el.value))); }
$('btn-full').addEventListener('click', () => {
  const el = document.documentElement;
  try {
    if (document.fullscreenElement) document.exitFullscreen();
    // held sideways for good: turning the phone to steer must not turn the picture
    else if (el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).then(() => { if (G.touch && screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); }).catch(() => toast('Full screen is not available here'));
    else toast('Full screen is not available on this browser');
  } catch { toast('Full screen is not available here'); }
});
if (!document.documentElement.requestFullscreen) show($('btn-full'), false);
$('btn-settings').addEventListener('click', () => {
  const inRace = G.room && G.state !== 'menu' && G.state !== 'lobby';
  show($('btn-end'), !!(inRace && G.isHost));        // the host can send everyone back to the lobby
  show($('btn-quit'), G.state !== 'menu');
  show($('settings'), $('settings').classList.contains('hidden'));
});
$('btn-end').addEventListener('click', () => { net.send({ t: 'lobby' }); show($('settings'), false); });
$('btn-close-settings').addEventListener('click', () => show($('settings'), false));
$('btn-quit').addEventListener('click', leaveGame);
$('quality').addEventListener('click', e => {
  const q = e.target.dataset && e.target.dataset.q;
  if (!q) return;
  qSetting = q; store.set('lb_quality', q);
  tier = q === 'auto' ? (isMobile ? 'medium' : 'high') : q;
  applyTier();
});

// ---------- camera ----------
const cam = { heading: 0, y: 0, floor: 0, snap: true, offset: 0 };
const _v = new THREE.Vector3();
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

function chaseCamera(p, dt, time) {
  if (cam.offset) { cam.offset = 0; camera.clearViewOffset(); }
  // the camera follows the road, not the car: over a gap it stays at deck height and looks down
  const floor = p.road || 0, hop = (p.y || 0) - floor;
  if (cam.snap) { cam.heading = p.h; cam.y = hop; cam.floor = floor; cam.snap = false; }
  // while spinning out, look along the direction of travel instead of whirling round with the car
  if (!(p.flags & 16)) cam.heading += angDiff(p.h, cam.heading) * (1 - Math.exp(-5 * dt));
  cam.y += (hop - cam.y) * (1 - Math.exp(-7 * dt)); cam.floor += (floor - cam.floor) * (1 - Math.exp(-9 * dt));
  const sn = Math.min(1, Math.abs(p.v) / 40), tall = p.tall || 0;
  const portrait = camera.aspect < 1;
  let dist = (portrait ? 11 : 8.2) + sn * 1.6 + tall * 1.6, height = cam.floor + Math.max(0, cam.y) * 0.8 + (portrait ? 4.6 : 3.7) + sn * 0.2 + tall;
  const sx = Math.sin(cam.heading), cz = Math.cos(cam.heading);
  // indoors: never inside a wall. Come closer at once, go back slowly
  let up = 0;
  if (track.floor) { const far = dist + 1.2, bx = p.x - sx * far, bz = p.z - cz * far, f = Math.min(track.floor.ray(p.x, p.z, bx, bz, 0.7, height - 1), traffic ? traffic.ray(p.x, p.z, bx, bz, 0.5, height) : 1) * far - 1.2; cam.room = Math.min(dist, Math.max(2.2, f), (cam.room ?? dist) + dt * 9); up = (dist - cam.room) * 0.22; dist = cam.room; }
  camera.position.set(p.x - sx * dist, height + up, p.z - cz * dist);
  // a little shake at speed and on the grass
  me.shake = Math.max(0, me.shake - dt * 2.2);
  const shake = sn * sn * 0.02 + (p.offroad ? (track.map.ground.off === 'carpet' ? 0.02 : 0.08) * sn : p.dirt ? 0.035 * sn : 0) + me.shake * 0.28;
  camera.position.x += Math.sin(time * 47) * shake; camera.position.y += Math.sin(time * 61) * shake;
  const lh = p.flags & 16 ? cam.heading : p.h;
  _v.set(p.x + Math.sin(lh) * 5, 1.5 + cam.floor + cam.y * 0.9 + tall * 0.7, p.z + Math.cos(lh) * 5);
  camera.lookAt(_v);
  const fov = (portrait ? 74 : 58) + sn * 14 + (p.flags & 257 ? 12 : 0);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * (1 - Math.exp(-4 * dt)); camera.updateProjectionMatrix(); }
}

function showcaseCamera(time) {
  // slow swing on the sea side of the grid, looking back at the cars and the stands
  const n = G.room ? G.room.players.length : 1;
  const back = 11 + Math.min(3, Math.floor((n - 1) / 2)) * 4.5;      // centre of the occupied grid rows
  const c = trackPoint(track, -back / track.spacing, 0);
  if (G.state === 'lobby') { c.x += (me.sim.x - c.x) * 0.8; c.z += (me.sim.z - c.z) * 0.8; }      // you are choosing a car: keep it in view
  const a = Math.sin(time * 0.11) * 0.95;
  const R = 9.8 + Math.min(3, Math.floor((n - 1) / 2)) * 0.2;
  const fx_ = Math.sin(c.h), fz_ = Math.cos(c.h), lx = Math.cos(c.h), lz = -Math.sin(c.h);
  camera.position.set(c.x + lx * R * Math.cos(a) + fx_ * R * 1.25 * Math.sin(a), 2.3 + Math.cos(a) * 0.5, c.z + lz * R * Math.cos(a) + fz_ * R * 1.25 * Math.sin(a));
  _v.set(c.x, 0.9, c.z);
  camera.lookAt(_v);
  const fov = camera.aspect < 1 ? 78 : 52;
  if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  // on wide screens the menu sits on the left, so push the cars to the right of it
  const w = window.innerWidth, h = window.innerHeight;
  const off = (G.state === 'menu' || G.state === 'lobby') && w >= 900 && h > 480 ? Math.round(w * 0.24) : 0;
  if (cam.offset !== off) { cam.offset = off; if (off) camera.setViewOffset(w, h, -off, 0, w, h); else camera.clearViewOffset(); }
  cam.snap = true;
}

// ---------- minimap ----------
const mm = $('minimap'), mctx = mm.getContext('2d');
let mmT = null;
// the plan of an open floor: what is built on is dark
function drawPlan(g, f, floor) {
  const X = floor.X, Z = floor.Z, street = !!floor.plan.lanes; g.fillStyle = street ? 'rgba(150,146,140,0.94)' : 'rgba(222,208,184,0.92)'; g.fillRect(f.x(-X), f.z(-Z), X * 2 * f.s, Z * 2 * f.s);
  if (street) for (const q of [...floor.zones].reverse()) if (GROUND[q.kind]) { g.fillStyle = GROUND[q.kind]; g.fillRect(f.x(q.x - q.w / 2), f.z(q.z - q.d / 2), q.w * f.s, q.d * f.s); } g.fillStyle = '#b98a94'; for (const q of floor.zones) if (q.kind === 'carpet' && q.w) g.fillRect(f.x(q.x - q.w / 2), f.z(q.z - q.d / 2), q.w * f.s, q.d * f.s);
  g.fillStyle = '#4a3b4f'; for (const q of floor.solids) { if (q.r > 8) { g.beginPath(); g.arc(f.x(q.x), f.z(q.z), q.r * f.s, 0, 7); g.fill(); } else if (street && (q.kind === 'parapet' || q.turn)) { g.save(); g.translate(f.x(q.x), f.z(q.z)); g.rotate(-(q.turn || 0)); g.fillStyle = '#2f7fa0'; g.fillRect(-q.w / 2 * f.s, 0, q.w * f.s, 400 * f.s); g.restore(); g.fillStyle = '#4a3b4f'; } else if (q.w && q.kind !== 'outer' && q.kind !== 'leg') g.fillRect(f.x(q.x - q.w / 2), f.z(q.z - q.d / 2), Math.max(1, q.w * f.s), Math.max(1, q.d * f.s)); }
}
// the lap as a drawing that fits a w x h box
function fitTrack(t, w, h, pad) {
  const F = t.floor, minX = F ? -F.X : Math.min(...t.px), maxX = F ? F.X : Math.max(...t.px), minZ = F ? -F.Z : Math.min(...t.pz), maxZ = F ? F.Z : Math.max(...t.pz);
  const s = Math.min((w - pad * 2) / (maxX - minX), (h - pad * 2) / (maxZ - minZ)), ox = (w - (maxX - minX) * s) / 2 - minX * s, oz = (h - (maxZ - minZ) * s) / 2 - minZ * s, path = new Path2D();
  for (let i = 0; i < t.n; i += 4) path.lineTo(t.px[i] * s + ox, t.pz[i] * s + oz);
  path.closePath(); return { s, ox, oz, path, x: v => v * s + ox, z: v => v * s + oz };
}
function buildMinimap() {
  mm.width = track.floor ? 472 : 220; mm.height = track.floor ? 236 : 220;
  mmT = fitTrack(track, mm.width, mm.height, track.floor ? 4 : 16); document.body.classList.toggle('hall', !!track.floor); show($('guide'), !!track.floor); mmT.plan = null;
  if (track.floor) { const c = document.createElement('canvas'); c.width = mm.width; c.height = mm.height; drawPlan(c.getContext('2d'), mmT, track.floor); mmT.plan = c; }
}
// The arrow on the screen: points along the way to the next gate, a bit ahead of the car
function drawGuide() {
  const F = track.floor, k = me.sim.gate; let x = pose.x, z = pose.z; for (let n = 0; n < 9; n++) { const w = F.way(k, x, z, true), nx = x + Math.sin(w) * 5, nz = z + Math.cos(w) * 5; if (F.through(k, x, z, nx, nz)) break; x = nx; z = nz; }
  const to = Math.hypot(x - pose.x, z - pose.z) > 6 ? Math.atan2(x - pose.x, z - pose.z) : F.gates[k].h; G.guideTo = to;
  setText('guide-n', k ? `GATE ${k}` : G.lapsDone >= G.laps - 1 && me.sim.gateN ? 'FINISH' : me.sim.gateN ? 'LAP LINE' : 'GO');
}
buildMinimap();
function drawMinimap() {
  const { s, ox, oz, path, plan } = mmT;
  mctx.clearRect(0, 0, mm.width, mm.height);
  if (plan) {
    mctx.drawImage(plan, 0, 0); mctx.lineCap = 'round';
    track.floor.gates.forEach((g, k) => { const on = me.inRace && k === me.sim.gate; mctx.beginPath(); mctx.moveTo((g.x - g.fz * g.half) * s + ox, (g.z + g.fx * g.half) * s + oz); mctx.lineTo((g.x + g.fz * g.half) * s + ox, (g.z - g.fx * g.half) * s + oz); mctx.strokeStyle = on ? '#ff7a1a' : 'rgba(60,44,64,0.45)'; mctx.lineWidth = on ? 6 : 2.5; mctx.stroke(); });
  } else {
  mctx.lineJoin = 'round';
  mctx.strokeStyle = 'rgba(20,12,40,0.75)'; mctx.lineWidth = 13; mctx.stroke(path);
  mctx.strokeStyle = 'rgba(255,247,234,0.92)'; mctx.lineWidth = 6; mctx.stroke(path);
  mctx.fillStyle = '#1b1230'; mctx.fillRect(track.px[0] * s + ox - 2, track.pz[0] * s + oz - 8, 4, 16);
  }
  if (traffic) { mctx.fillStyle = 'rgba(30,24,40,0.55)'; for (const c of traffic.cars) { mctx.save(); mctx.translate(c.x * s + ox, c.z * s + oz); mctx.rotate(-c.h); mctx.fillRect(-c.T.W / 2 * s, -c.T.L / 2 * s, c.T.W * s, c.T.L * s); mctx.restore(); } }
  const dot = (x, z, col, r) => {
    mctx.beginPath(); mctx.arc(x * s + ox, z * s + oz, r, 0, 6.3); mctx.fillStyle = col; mctx.fill();
    mctx.lineWidth = 2.5; mctx.strokeStyle = '#1b1230'; mctx.stroke();
  };
  for (const r of remotes.values()) if (r.racing && !(r.cur.flags & 128)) dot(r.cur.x, r.cur.z, '#' + CAR_COLORS[r.color].hex.toString(16).padStart(6, '0'), 7);
  if (me.inRace) dot(pose.x, pose.z, '#' + CAR_COLORS[G.color].hex.toString(16).padStart(6, '0'), 9);
}

// ---------- remote cars ----------
function sampleRemote(r, now) {
  // Draw the car a little in the past (INTERP_MS) on the sender's own timeline, so
  // uneven packet arrival does not show up as stutter.
  const b = r.buf, c = r.cur;
  if (!b.length) return;
  r.off += Math.max(-0.4, Math.min(0.4, r.offT - r.off));       // ease clock corrections in, never jump
  const t = now - r.off - INTERP_MS;
  while (b.length > 2 && b[1].t <= t) b.shift();
  if (b.length === 1 || t <= b[0].t) { const a = b[0]; c.x = a.x; c.z = a.z; c.h = a.h; c.v = a.v; c.steer = a.steer; c.prog = a.prog; c.y = a.y; c.pitch = a.pitch; c.roll = a.roll; c.flags = a.flags; c.braking = false; return; }
  const a = b[0], d = b[1];
  const span = Math.max(1, d.t - a.t);
  const k = Math.max(0, Math.min(1 + 150 / span, (t - a.t) / span));     // may run up to 150 ms past the last packet
  c.x = a.x + (d.x - a.x) * k; c.z = a.z + (d.z - a.z) * k;
  c.h = a.h + angDiff(d.h, a.h) * k;
  c.v = a.v + (d.v - a.v) * k; c.steer = a.steer + (d.steer - a.steer) * k; c.prog = a.prog + (d.prog - a.prog) * k;
  c.y = Math.max(-1.3, a.y + (d.y - a.y) * k); c.pitch = a.pitch + (d.pitch - a.pitch) * k; c.roll = a.roll + angDiff(d.roll, a.roll) * Math.min(1, k); c.flags = d.flags;
  c.braking = (d.v - a.v) / span * 1000 < -7;
}

// ---------- positions ----------
function computePlace() {
  const placed = new Map(G.results.map(r => [r.id, r.place]));
  const list = [];
  if (me.inRace) list.push({ id: G.myId, prog: me.sim.prog });
  for (const r of remotes.values()) if (r.racing) list.push({ id: r.id, prog: r.cur.prog });
  list.sort((a, b) => {
    const pa = placed.get(a.id), pb = placed.get(b.id);
    if (pa && pb) return pa - pb;
    if (pa) return -1; if (pb) return 1;
    return b.prog - a.prog;
  });
  G.myPlace = Math.max(1, list.findIndex(e => e.id === G.myId) + 1);
  return list.length;
}

// ---------- local driving ----------
let acc = 0;
const NO_INPUT = { steer: 0, throttle: 0, brake: 0 }, pilotMem = {};
const pilot = (sim, skill, lane = 0) => (track.floor ? floorpilot(track, sim, { skill, lane, ai: sim.spec.ai, crowd, traffic, mem: pilotMem }) : autopilot(track, sim.idx, sim.x, sim.z, sim.h, sim.vf, skill, lane, sim.spec.ai));
function stepLocal(now) {
  const sim = me.sim;
  let inp = NO_INPUT;
  if (G.state === 'racing') {
    inp = G.auto ? pilot(sim, 0.8, G.autoLane || 0) : input.get();
    if (!G.auto && G.touch && G.autoGas && !input.byKeys) inp.throttle = autoGas(inp, sim);
  } else if (G.state === 'finished' || (G.state === 'results' && me.inRace)) {
    inp = pilot(sim, 0.5);      // cool-down lap
    if (sim.vf > 16 && !inp.jump) inp.throttle = 0;
  }
  me.braking = inp.brake > 0 && sim.vf > 1; me.throttle = inp.throttle;
  const others = [];
  for (const r of remotes.values()) if (r.racing && r.buf.length && !(r.cur.flags & 384)) others.push(r.cur);      // not ghosts and rockets
  const wasAir = sim.air, wasBump = sim.bump + sim.wallHit, wasFlip = sim.flipT, spawns = sim.respawns;
  const wasWet = sim.wetT > 0, pushes = sim.pushes, ouch = sim.ouch, crash = sim.crash, gates = sim.gateN;
  sim.step(STEP, inp, others);
  if (!wasWet && sim.wetT > 0) { splash(sim.x, sim.z); audio.sfx('splash'); me.shake = 0.6; if (G.state === 'racing') toast('Splash! Hit the jump faster'); }
  if (sim.pushes !== pushes) audio.sfx('boost');
  if (sim.gateN !== gates) { world.setGate(sim.gate); if (sim.gate !== 1) audio.sfx('gate'); }
  if (sim.ouch !== ouch && now - (me.ouchAt || 0) > 700) { me.ouchAt = now; audio.sfx(['hey', 'arre', 'oops'][sim.ouch % 3], sim.who, sim.who.kind === 4 ? 1.35 : 0.94 + Math.random() * 0.12); if ((G.ouch = (G.ouch || 0) + 1) < 3) toast('Mind the people! They are all right, but you lose time'); }
  if (sim.crash !== crash && now - (me.crashAt || 0) > 900) { me.crashAt = now; me.shake = Math.max(me.shake, 0.5); audio.sfx('bonk'); audio.sfx('horn-' + HORN[sim.who.kind], sim.who, 0.95 + sim.who.seed * 0.1); if ((G.crash = (G.crash || 0) + 1) < 3) toast(sim.who.T.under ? 'Mind the wheels! You fit under buses and trucks, between them' : 'Real traffic does not stop for you. Go round it'); }
  if (sim.respawns !== spawns) { cam.snap = true; if (G.state === 'racing') toast('Back on track'); }
  if (!wasFlip && sim.flipT > 0) audio.sfx('tumble');
  if (wasAir && !sim.air) { audio.land(sim.knock); me.shake = Math.max(me.shake, 0.35); }
  if (!wasBump && sim.bump + sim.wallHit > 0 && !sim.landed) audio.knock(sim.knock);
  if (G.state === 'racing') {
    // tell the server what we touched; it decides what happens
    if (!me.item && now - me.askedAt > 400) {
      const c = crateAt(crates, i => itemFx.up(i, now), sim.x, sim.z, sim.y);
      if (c >= 0) { me.askedAt = now; net.send({ t: 'crate', i: c }); }
    }
    if (now > me.immuneUntil && !(sim.flags() & 384)) for (const e of itemFx.ents.values()) {
      if (touches(e, G.myId, sim.x, sim.z, sim.y) && now - (me.hitAsk.get(e.eid) || 0) > 300) { me.hitAsk.set(e.eid, now); net.send({ t: 'hit', eid: e.eid }); }
    }
    if (G.auto && me.item && now - me.itemAt > 1500) useItem();
  }
  me.simT += STEP * 1000;
  if (G.state === 'racing') {
    const laps = Math.floor(sim.prog);
    if (laps > G.lapsDone) { G.lapsDone = laps; onLap(now); }
  }
}

// 20 Hz state uplink (timer, not the render loop)
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
setInterval(() => {
  if (!me.inRace || !net.open) return;
  if (G.state !== 'countdown' && G.state !== 'racing' && G.state !== 'finished' && G.state !== 'results') return;
  const s = me.sim;
  if (me.simT === me.sentT && G.state !== 'countdown') return;        // nothing new since the last packet
  me.sentT = me.simT;
  net.send({ t: 's', d: [r2(s.x), r2(s.z), r3(s.h), r2(s.vf), r2(s.turned), Math.round(s.prog * 1e5) / 1e5, Math.round(me.simT), r2(s.y), r2(s.pitch), r2(s.roll), s.flags()] });
}, 50);

// ---------- HUD ----------
const hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
let hudTick = 0, mmTick = 0;
function updateHud(now, dt) {
  const racing = G.state === 'racing';
  setText('speed', String(Math.round(Math.abs(pose.v) * KMH))); if (tilt.live) $('level-dot').style.transform = `translateX(${(-tilt.steer * 54).toFixed(1)}px)`;
  $('speedfill').style.width = Math.min(100, Math.abs(pose.v) / MAX_TOP * 100).toFixed(1) + '%';
  setText('time', fmt(racing ? now - G.goAt : (G.finishTime !== null ? G.finishTime : 0)));
  const wrong = racing && me.sim.wrongOn, left = wrong ? Math.max(1, Math.ceil(me.sim.wrongLeft)) : 0;
  if (left !== G.wrongShown) { G.wrongShown = left; show($('wrongway'), wrong); if (wrong) { setText('wrong-n', String(left)); audio.sfx('warn'); } }
  hudTick -= dt;
  if (hudTick <= 0) {
    hudTick = 0.2;
    const total = computePlace();
    setText('pos-n', String(G.myPlace)); setText('pos-suffix', suffix(G.myPlace)); setText('pos-of', '/ ' + total);
    setText('lap-n', String(Math.max(1, Math.min(G.laps, G.lapsDone + 1)))); setText('lap-of', '/' + G.laps);
    setText('best', 'BEST ' + fmt(G.bestLap));
    // something is coming for us
    let say = '', calm = false;
    if (racing) for (const e of itemFx.ents.values()) {
      if (e.kind === 'bomb' && e.on === G.myId) { say = `BOMB ON YOU! BUMP SOMEONE  ${Math.max(1, Math.ceil((RULES.fuseMs - e.age) / 1000))}`; calm = true; break; }
      if (e.kind === 'drone' && e.target === G.myId && e.owner !== G.myId) { if (e.hover > 0) say = 'DRONE ABOVE YOU'; else if (!say && Math.abs(ahead(track, e.s, me.sim.idx)) < 220) say = 'DRONE COMING'; }
      if ((e.kind === 'dart' || e.kind === 'ball') && e.owner !== G.myId && !say) { const d = ahead(track, e.s, me.sim.idx); if (d > 0 && d < (e.kind === 'dart' ? 80 : 45)) say = e.kind === 'dart' ? 'DART BEHIND YOU' : 'BALL BEHIND YOU'; }
    }
    setText('incoming', say); show($('incoming'), !!say); if (say && !calm) audio.sfx('warn');      // a bomb ticks by itself
  }
  mmTick -= dt;
  if (mmTick <= 0) { mmTick = 0.1; drawMinimap(); if (track.floor && me.inRace) drawGuide(); }
  if (track.floor && me.inRace) { const want = cam.heading - (G.guideTo ?? cam.heading); G.guideA = (G.guideA ?? want) + angDiff(want, G.guideA ?? want) * (1 - Math.exp(-9 * dt)); $('guide-arrow').style.transform = `rotateX(52deg) rotate(${(G.guideA * 57.2958).toFixed(1)}deg)`; }
}

// ---------- main loop ----------
let itemAcc = 0;
const overGap = s => !!gapAt(track, s);
// a car falls in the water
function splash(x, z) {
  itemFx.ring(x, -0.5, z, '#dff2f4', 8, 0.9); itemFx.ring(x, -0.5, z, '#dff2f4', 4.5, 0.6);
  for (let k = 0; k < 46; k++) { const a = Math.random() * 6.283, v = 2 + Math.random() * 6; fx.emit(x + Math.cos(a) * 1.5, 0.4, z + Math.sin(a) * 1.5, Math.cos(a) * v, 5 + Math.random() * 9, Math.sin(a) * v, 0.35 + Math.random() * 0.7, 0.7 + Math.random() * 0.5, 0.86, 0.94, 0.96, 0.55); }
}
// somebody behind the wheel sees a toy car in front of them
const HORN = { taxi: 'car', car: 'car', van: 'car', auto: 'auto', scooter: 'auto', truck: 'bus', bus: 'bus', decker: 'bus' };
function honk(now) {
  const s = me.sim; if (s.y > 6) return;
  for (const c of traffic.cars) {
    const dx = s.x - c.x, dz = s.z - c.z; if (c.v < 5 || Math.abs(dx) > 90 || Math.abs(dz) > 90 || now < c.honkAt) continue;
    const f = dx * c.sin + dz * c.cos - c.T.L / 2, side = dx * c.cos - dz * c.sin; if (f < 0 || f > 14 + c.v * 1.1 || Math.abs(side) > c.T.W / 2 + 3) continue;
    c.honkAt = now + 2200 + c.seed * 2500; audio.sfx('horn-' + HORN[c.kind], c, 0.92 + c.seed * 0.16);
  }
}
const DUST = { dirt: [0.62, 0.46, 0.3], sawdust: [0.82, 0.66, 0.42], grass: [0.5, 0.55, 0.3], carpet: null };
let last = performance.now(), fpsT = 0, fpsN = 0, fpsHold = 5;
const focus = new THREE.Vector3(), look = new THREE.Vector3(), heard = [];

// ?loop=timer drives the loop from a timer instead of the screen refresh (for testing in a hidden window)
const timerLoop = params.get('loop') === 'timer';
const schedule = () => (timerLoop ? setTimeout(() => frame(performance.now()), 16) : requestAnimationFrame(frame));

const stats = { frames: 0, cpuMs: 0 };
function frame(now) {
  schedule();
  stats.frames++;
  const t0 = performance.now();
  try { frameBody(now); } finally { stats.cpuMs += performance.now() - t0; }
}
function frameBody(now) {
  const rawDt = (now - last) / 1000;
  last = now;
  const dt = Math.min(rawDt, 0.1);
  const simDt = Math.min(rawDt, 0.25);     // slow devices still drive in real time
  const time = now / 1000;
  const s = G.state;
  if (G.building) return;                  // the next map is being put up

  if (s === 'countdown') tickCountdown(now);

  // physics at a fixed 60 Hz so every device drives the same
  if (traffic) { traffic.move((now - G.peopleAt) / 1000); if (me.inRace) honk(now); }
  if (crowd) {
    const cars = [], parked = s === 'menu' || s === 'lobby', at = parked && me.car.group.position;      // people walk round parked cars too
    if (parked) cars.push({ x: at.x, z: at.z, vx: 0, vz: 0, y: 0 }); else if (me.inRace) cars.push({ x: me.sim.x, z: me.sim.z, vx: me.sim.vx, vz: me.sim.vz, y: me.sim.y });
    for (const r of remotes.values()) if (parked) cars.push({ x: r.car.group.position.x, z: r.car.group.position.z, vx: 0, vz: 0, y: 0 }); else if (r.racing) cars.push({ x: r.cur.x, z: r.cur.z, vx: Math.sin(r.cur.h) * r.cur.v, vz: Math.cos(r.cur.h) * r.cur.v, y: r.cur.y });
    crowd.move((now - G.peopleAt) / 1000, dt, cars);
  }
  const simulate = me.inRace && (G.state === 'racing' || G.state === 'finished' || G.state === 'results');
  if (simulate) {
    acc += simDt;
    let n = 0;
    while (acc >= STEP && n++ < 16) { stepLocal(now); acc -= STEP; }
    if (acc > STEP) acc = 0;
  }
  const sim = me.sim;
  const k = simulate ? acc / STEP : 1;
  pose.x = sim.px + (sim.x - sim.px) * k; pose.z = sim.pz + (sim.z - sim.pz) * k;
  pose.h = sim.ph + angDiff(sim.h, sim.ph) * k;
  pose.y = sim.py + (sim.y - sim.py) * k; pose.pitch = sim.pitch; pose.roll = sim.roll; pose.flags = simulate ? sim.flags() : 0; pose.dirt = track.floor ? sim.rug && !sim.air : sim.dirt;
  me.car.shield = now < me.shieldUntil;
  if (track.floor) pose.road = pose.floor = track.floor.height(pose.x, pose.z); else { pose.road = roadY(track, sim.idx); pose.floor = overGap(sim.idx) ? pose.y : pose.road; } pose.planks = sim.planks;
  pose.v = simulate ? sim.vf : 0; pose.steer = sim.turned; pose.body = sim.real; pose.braking = me.braking; pose.offroad = sim.offroad; pose.spin = simulate ? sim.wheelspin : 0; pose.tall = G.car === 3 ? 1 : 0;
  me.car.setGhost(simulate && sim.ghostT > 0);
  if (me.car.group.visible) updateCar(me.car, pose, dt);

  let leader = null;
  for (const r of remotes.values()) {
    sampleRemote(r, now);
    const vis = s === 'lobby' || r.racing;
    // a car sitting right on the camera (tailgating you) would fill the screen, so hide it there
    const dCam = Math.hypot(r.cur.x - camera.position.x, r.cur.z - camera.position.z);
    r.car.group.visible = vis && (dCam > 5.4 || s === 'lobby' || !me.inRace) && !(r.racing && r.cur.flags & 128);      // ghosts cannot be seen
    r.car.shield = now < r.shieldUntil;
    if (vis) {
      const on = r.racing && !track.floor ? nearest(track, r.cur.x, r.cur.z, r.cur.prog * track.n, 30) : null;
      r.cur.planks = !!on && kindAt(track, on.s) === 1; r.cur.road = on ? roadY(track, on.s) : 0; r.cur.floor = on && overGap(on.s) ? r.cur.y : r.cur.road; r.cur.offroad = !!on && !kindAt(track, on.s) && Math.abs(on.lat) > track.cfg.halfWidth + track.cfg.kerbWidth + 0.3; r.cur.dirt = !!on && !r.cur.offroad && isDirt(track, on.i); r.cur.tall = r.type === 3 ? 1 : 0;
      if (track.floor && r.racing) { r.cur.road = r.cur.floor = track.floor.height(r.cur.x, r.cur.z); const q = r.cur.y < 0.5 && track.floor.zone(r.cur.x, r.cur.z); r.cur.dirt = !!q && q.kind === 'carpet'; }
      if (r.racing && (r.cur.flags & 64) && !r.wasWet) { splash(r.cur.x, r.cur.z); audio.sfx('splash', r.cur); } r.wasWet = !!(r.cur.flags & 64);
      updateCar(r.car, r.cur, dt, dCam > (tier === 'low' ? 18 : 42));
      if (r.racing && (!leader || r.cur.prog > leader.cur.prog)) leader = r;
      if (r.car.tag) {
        // keep name tags a readable, steady size on screen
        const kTag = Math.max(0.5, Math.min(3.2, dCam / 15));
        r.car.tag.scale.set(4.4 * kTag, 1.1 * kTag, 1);
        r.car.tag.position.y = r.car.tagY + kTag * 0.4 + (r.cur.y || 0) - (r.cur.floor || 0);
        r.car.tag.visible = dCam > 7.5 && dCam < 260;
      }
    }
  }

  // tyre marks. How far a remote car slides is worked out from the way it moves against the way it points
  const groundOf = p => track.map.ground[p.planks ? 'deck' : p.offroad ? 'off' : p.dirt ? 'loose' : 'road'];
  if (simulate) skids.track(me.car, pose, sim.vl, groundOf(pose), time);
  for (const r of remotes.values()) if (r.racing && r.buf.length && dt > 0 && !(r.cur.flags & 128)) {
    const c = r.cur, vx = (c.x - (r.lx ?? c.x)) / dt, vz = (c.z - (r.lz ?? c.z)) / dt, side = vx * Math.cos(c.h) - vz * Math.sin(c.h);
    r.lx = c.x; r.lz = c.z; r.slip = Math.hypot(vx, vz) > 120 ? 0 : (r.slip || 0) + (side - (r.slip || 0)) * (1 - Math.exp(-12 * dt));
    skids.track(r.car, c, r.slip, groundOf(c), time);
  }
  skids.update(time);

  // dust, tyre smoke and sparks
  if (fx.enabled) {
    const dust = DUST[track.map.ground.loose], turf = DUST[track.map.ground.off];
    const puff = (p, vl, off, dirt) => {
      const sp = Math.abs(p.v), f = p.flags || 0;
      if (f & 256 && Math.hypot(p.x - camera.position.x, p.z - camera.position.z) < 120) for (let k = 0; k < 2; k++) {      // fire and smoke behind a rocket
        const bs = Math.sin(p.h), bc = Math.cos(p.h), q = 2.6 + Math.random() * 2.2, hot = Math.random() < 0.6;
        if (Math.random() < dt * 60) fx.emit(p.x - bs * q, (p.y || 0) + 3 + (Math.random() - 0.5) * 0.4, p.z - bc * q, bs * sp * 0.35, 0.3, bc * sp * 0.35, hot ? 0.5 : 0.8, hot ? 0.22 : 0.55, ...(hot ? [1, 0.5 + Math.random() * 0.3, 0.1, 0.9] : [0.85, 0.85, 0.85, 0.28]));
      }
      if (f & 32 || Math.hypot(p.x - camera.position.x, p.z - camera.position.z) > 70) return;
      const dusty = ((off && turf) || (dirt && dust)) && sp > 7, smoky = !dusty && (Math.abs(vl) > 4.5 || f & 16 || p.spin > 0.4) && (sp > 6 || p.spin > 0.4);
      const side = Math.random() < 0.5 ? 1.3 : -1.3, s = Math.sin(p.h), c = Math.cos(p.h);
      const py = p.y || 0, bx = p.x - s * 1.7 + c * side, bz = p.z - c * 1.7 - s * side;
      if (dusty && Math.random() < dt * 34) { const g = off ? turf : dust; fx.emit(bx, py + 0.35, bz, s * sp * 0.15, 1.3, c * sp * 0.15, 0.7, 0.7, ...g, 0.34); }
      else if (smoky && Math.random() < dt * 34) fx.emit(bx, py + 0.25, bz, s * sp * 0.1, 0.7, c * sp * 0.1, 0.5, 0.5, 0.93, 0.93, 0.93, 0.2);
      if (f & 2 && Math.random() < dt * 40) fx.emit(p.x + (Math.random() - 0.5) * 2, py + 1.2 + Math.random(), p.z + (Math.random() - 0.5) * 2, 0, 3, 0, 0.3, 0.25, 1, 0.9, 0.3, 1);
      if (f & 4 && Math.random() < dt * 26) fx.emit(p.x - s, py + 3.2, p.z - c, (Math.random() - 0.5) * 4, 1, (Math.random() - 0.5) * 4, 0.28, 0.3, 1, 0.3, 0.6, 1);
      if (f & 8 && Math.random() < dt * 26) fx.emit(p.x + (Math.random() - 0.5) * 3, py + 0.4, p.z + (Math.random() - 0.5) * 3, 0, 2, 0, 0.35, 0.4, 0.65, 0.45, 1, 0.8);
    };
    if (simulate) puff(pose, sim.vl, sim.offroad, pose.dirt);
    for (const r of remotes.values()) if (r.racing && r.buf.length && !(r.cur.flags & 128)) puff(r.cur, r.slip || 0, r.cur.offroad, r.cur.dirt);
  }
  // crates, traps and darts move even while you are only watching
  itemAcc = Math.min(0.25, itemAcc + simDt);
  if (itemAcc >= STEP) {
    const cars = [...remotes.values()].filter(r => r.racing).map(r => ({ id: r.id, x: r.cur.x, z: r.cur.z, s: lapSpot(track, r.cur.prog) }));
    if (me.inRace) cars.push({ id: G.myId, x: pose.x, z: pose.z, s: me.sim.idx });
    while (itemAcc >= STEP) { itemFx.step(STEP, cars); itemAcc -= STEP; }
  }
  itemFx.draw(dt, time, now, spotOf);
  fx.update(dt, renderer.domElement.height);

  // camera
  if (s === 'menu' || s === 'lobby') { showcaseCamera(time); focus.set(camera.position.x * 0.3 + pose.x * 0.7, 0, camera.position.z * 0.3 + pose.z * 0.7); }
  else if (me.inRace) { chaseCamera(pose, dt, time); focus.set(pose.x + Math.sin(pose.h) * 18, pose.floor, pose.z + Math.cos(pose.h) * 18); }
  else if (leader) { chaseCamera(leader.cur, dt, time); focus.set(leader.cur.x, leader.cur.floor || 0, leader.cur.z); }
  else { showcaseCamera(time); focus.set(camera.position.x, 0, camera.position.z); }

  if (crowd) { camera.updateMatrixWorld(); world.drawCrowd(crowd, camera); }
  if (traffic) world.drawTraffic(traffic, camera, dt);
  world.update(dt, time, focus, camera);
  // sound: your own car, the cars around you, and where your ears are
  const lined = s === 'countdown' && me.inRace, sideways = simulate ? sim.vl : 0;
  heard.length = 0;
  for (const r of remotes.values()) if (r.racing && r.buf.length) {
    const c = r.cur, top = carAt(r.type).spec.maxSpeed; r.gas = (r.gas ?? 0) + ((c.braking || Math.abs(c.v) < (r.lastV ?? 0) - 0.02 ? 0 : 1) - (r.gas ?? 0)) * Math.min(1, dt * 8); r.lastV = Math.abs(c.v);
    heard.push({ id: r.id, kind: carAt(r.type).sound, x: c.x, z: c.z, vx: Math.sin(c.h) * c.v, vz: Math.cos(c.h) * c.v, speed: Math.abs(c.v) / top, throttle: r.gas });
  }
  camera.getWorldDirection(look);
  audio.frame(dt, { on: simulate || lined, v: pose.v, speed: Math.abs(pose.v) / sim.spec.maxSpeed, throttle: lined ? input.get().throttle : simulate ? me.throttle : 0, free: lined || sim.air, air: sim.air, spin: pose.spin, slide: sideways, surface: sim.offroad ? 'off' : pose.dirt ? 'loose' : 'road', vx: simulate ? sim.vx : 0, vz: simulate ? sim.vz : 0 }, heard, { x: camera.position.x, z: camera.position.z, h: Math.atan2(look.x, look.z) });
  if (s !== 'menu' && s !== 'lobby') updateHud(now, dt);

  if (useBloom && composer) composer.render(dt); else renderer.render(scene, camera);
  if (stats.onFrame) stats.onFrame(now);
  if (!stats.shown) { stats.shown = Math.round(performance.now()); $('loading').remove(); }

  // auto quality: step down if this device cannot keep up while racing
  if (qSetting === 'auto' && s === 'racing' && !document.hidden && rawDt < 0.25) {
    if (fpsHold > 0) fpsHold -= rawDt;
    else {
      fpsT += rawDt; fpsN++;
      if (fpsT >= 3) {
        const fps = fpsN / fpsT; fpsT = 0; fpsN = 0;
        if (fps < 40 && tier !== 'low') {
          tier = tier === 'high' ? 'medium' : 'low';
          applyTier(); fpsHold = 4;
          toast('Graphics lowered to keep the game smooth');
        }
      }
    }
  }
}

applyTier();
updateOverlays();
// build all the shaders side by side first, so the first picture is not a long freeze
if (useBloom && composer) renderer.setRenderTarget(composer.sceneRT);
const ready = renderer.compileAsync(scene, camera).catch(() => {});
renderer.setRenderTarget(null);
Promise.race([ready, new Promise(r => setTimeout(r, 6000))]).then(() => { last = performance.now(); schedule(); });

// testing helpers: ?auto=1 drives itself, ?autostart=1 also joins and starts without clicks
if (params.get('autostart') === '1') {
  join(params.get('room') || '');
  const iv = setInterval(() => {
    if (G.state === 'lobby' && G.isHost) { clearInterval(iv); setTimeout(() => net.send({ t: 'start' }), 1200); }
    else if (G.state !== 'menu' && G.state !== 'lobby') clearInterval(iv);
  }, 300);
}
window.__game = { skids, get composer() { return composer; }, scene, THREE, itemFx, useItem, get crates() { return crates; }, get crowd() { return crowd; }, get traffic() { return traffic; }, G, me, remotes, get track() { return track; }, setCar, useMap, audio, renderer, world, camera, net, stats, input, setTier: t => { qSetting = t; tier = t; applyTier(); }, get tier() { return tier; } };
