// Puts a car together from its parts and moves it: springs, lean, wheels, mud and power-up effects.
// Shapes are built once per kind of car and shared; everything of one material is merged.
import * as THREE from 'three';
import { carAt } from './cars.js';
import { BUILDERS } from './carbodies.js';
import { join, palette, paintMaterial } from './carkit.js';

let shared = null;
function common() {
  if (shared) return shared;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  r.addColorStop(0, 'rgba(0,0,0,0.62)'); r.addColorStop(0.55, 'rgba(0,0,0,0.42)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  const pennant = new THREE.BufferGeometry(); pennant.setAttribute('position', new THREE.Float32BufferAttribute([0, 2.45, 0, 0, 2.05, 0, 0, 2.25, -0.66], 3)); pennant.computeVertexNormals();
  shared = {
    blobTex: new THREE.CanvasTexture(c), pennant, whip: new THREE.CylinderGeometry(0.012, 0.022, 2.5, 8).translate(0, 1.25, 0), bubble: new THREE.SphereGeometry(3.1, 40, 28),
    flame: new THREE.ConeGeometry(0.26, 1.7, 14).rotateX(-Math.PI / 2).translate(0, 0, -0.85),
    flameMat: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 3.2, 6), transparent: true, opacity: 0.8, depthWrite: false }),
    // see-through, for your own car while you are a ghost
    ghostMat: new THREE.MeshStandardMaterial({ color: 0xdfeeff, transparent: true, opacity: 0.2, roughness: 0.2, metalness: 0, emissive: 0x7fa8d8, emissiveIntensity: 0.25, depthWrite: false }),
    // the rocket strapped on for a Rocket Ride
    tube: new THREE.CylinderGeometry(0.42, 0.42, 2.5, 20).rotateX(Math.PI / 2), nose: new THREE.ConeGeometry(0.42, 0.9, 20).rotateX(Math.PI / 2).translate(0, 0, 1.7), bell: new THREE.CylinderGeometry(0.24, 0.4, 0.4, 16, 1, true).rotateX(Math.PI / 2).translate(0, 0, -1.4),
    fin: new THREE.BoxGeometry(1.5, 0.07, 0.7).translate(0, 0, -0.95), blast: new THREE.ConeGeometry(0.34, 2, 18).rotateX(-Math.PI / 2).translate(0, 0, -2.5), core: new THREE.ConeGeometry(0.18, 1.1, 14).rotateX(-Math.PI / 2).translate(0, 0, -2.05),
    tubeMat: new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.3 }), noseMat: new THREE.MeshStandardMaterial({ color: 0xe03a2a, roughness: 0.3 }), blastMat: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.55, 0.04), transparent: true, opacity: 0.7, depthWrite: false }), coreMat: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.2, 1), transparent: true, opacity: 0.9, depthWrite: false }),
    bubbleMat: new THREE.MeshPhysicalMaterial({ color: 0x9fffe0, transparent: true, opacity: 0.12, roughness: 0.03, metalness: 0, iridescence: 1, iridescenceIOR: 1.35, envMapIntensity: 1.5, depthWrite: false }),
  };
  return shared;
}

const kinds = new Map();
function kindOf(i) {
  const id = carAt(i).id; if (kinds.has(id)) return kinds.get(id);
  const b = BUILDERS[id](), small = new Set(['metal', 'steel', 'gold', 'spring', 'blue', 'white', 'cap', 'liner', 'red']);
  const list = o => Object.entries(o).filter(e => e[1].length).map(([k, v]) => [join(v), k, !small.has(k), small.has(k)]);
  const k = {
    ...b, bodyGeo: b.body.geo, paintedGeo: b.painted.length ? join(b.painted) : null, partList: list(b.parts), axleList: list(b.axles),
    lampGeo: join(b.lamps.map(([x, y, z, r]) => new THREE.SphereGeometry(r, 14, 8, 0, 6.3, 0, 1.57).scale(1, 0.4, 1).rotateX(Math.PI / 2).translate(x, y, z))),
    brakeGeo: join(b.brakes.map(([x, y, z, w, h]) => new THREE.BoxGeometry(w, h, 0.05).translate(x, y, z))),
  };
  kinds.set(id, k); return k;
}
// Build the shapes ahead of time, so the first look at a car in the menu does not stutter.
export const warmCar = i => { kindOf(i); };

export function createCar(type, colorHex) {
  const A = common(), K = kindOf(type), M = palette();
  const group = new THREE.Group(), tilt = new THREE.Group(), chassis = new THREE.Group(), fine = []; group.add(tilt); tilt.add(chassis);   // tilt: the whole car. chassis: what rides on the springs
  const put = (parent, geo, mat, cast = false) => { const m = new THREE.Mesh(geo, typeof mat === 'string' ? M[mat] : mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
  const dirt = { value: 0 }, paint = paintMaterial(colorHex, K.body.livery, dirt, K.body.reach), plainPaint = paintMaterial(colorHex, null, dirt, K.body.reach, { side: THREE.DoubleSide });
  put(chassis, K.bodyGeo, paint, true); put(chassis, K.bodyGeo, 'liner'); if (K.paintedGeo) put(chassis, K.paintedGeo, plainPaint, true);
  for (const [g, m, cast, little] of K.partList) { const o = put(chassis, g, m, cast); if (little) fine.push(o); }
  for (const [g, m, cast, little] of K.axleList) { const o = put(tilt, g, m, cast); if (little) fine.push(o); }
  chassis.add(new THREE.Mesh(K.lampGeo, M.head));
  const brakeMat = new THREE.MeshBasicMaterial(); chassis.add(new THREE.Mesh(K.brakeGeo, brakeMat));
  const whip = new THREE.Group(); whip.position.set(...K.whip); chassis.add(whip); put(whip, A.whip, 'dark'); put(whip, A.pennant, 'flag');

  const wheels = [];
  for (const [x, y, z, steers, driven, parts] of K.wheels) {
    const pivot = new THREE.Group(), flip = new THREE.Group(), w = new THREE.Group(); pivot.position.set(x, y, z); if (x < 0) flip.rotation.y = Math.PI;       // rims face outwards on both sides
    for (const [g, m, cast] of parts) { const o = put(w, g, m, cast); if (!cast && typeof m !== 'string') fine.push(o); }
    flip.add(w); pivot.add(flip); tilt.add(pivot); wheels.push({ pivot, spin: w, dir: x < 0 ? -1 : 1, r: y, y, steers, driven, side: Math.sign(x), end: Math.sign(z), bump: 0, ph: Math.random() * 9 });
  }

  // power-up effects carried by the car
  const bubble = new THREE.Mesh(A.bubble, A.bubbleMat); bubble.position.y = 1.2; bubble.visible = false; tilt.add(bubble);
  const flames = K.flames.map(p => { const f = new THREE.Mesh(A.flame, A.flameMat); f.position.set(...p); if (K.flameUp) f.rotation.x = 1.1; f.visible = false; tilt.add(f); return f; });
  const rocket = new THREE.Group(); rocket.position.set(0, K.tagY * 0.72, -0.2); rocket.visible = false; tilt.add(rocket);
  put(rocket, A.tube, A.tubeMat, true); put(rocket, A.nose, A.noseMat, true); put(rocket, A.bell, 'dark'); put(rocket, A.fin, A.noseMat); put(rocket, A.fin, A.noseMat).rotation.z = Math.PI / 2;
  const blast = new THREE.Mesh(A.blast, A.blastMat); rocket.add(blast, new THREE.Mesh(A.core, A.coreMat));
  // cheap blob shadow, shown when real shadows are off
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(4, 5.6), new THREE.MeshBasicMaterial({ map: A.blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.02; blob.visible = false; group.add(blob);

  const car = { type, ride: K.ride, tagY: K.tagY, group, tilt, chassis, whip, bubble, rocket, blast, flames, ghost: false, wheels, dirt, fine, blob, tag: null, shield: false, roll: 0, pitch: 0, lastV: 0, lastH: 0, latG: 0, squat: 0, squatV: 0, lastY: 0, lastVy: 0, t: Math.random() * 9 };
  car.setColor = hex => { paint.color.set(hex); plainPaint.color.set(hex); };
  car.setBrake = on => brakeMat.color.setRGB(on ? 3.2 : 0.55, on ? 0.12 : 0.04, on ? 0.08 : 0.03);
  car.setName = name => {
    if (car.tag) { car.tag.material.map.dispose(); car.tag.material.dispose(); group.remove(car.tag); car.tag = null; }
    if (!name) return;
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
    g.font = '700 34px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = Math.min(240, g.measureText(name).width + 28); g.fillStyle = 'rgba(16,34,22,0.72)';
    g.beginPath(); g.roundRect ? g.roundRect(128 - w / 2, 8, w, 48, 14) : g.rect(128 - w / 2, 8, w, 48); g.fill(); g.fillStyle = '#fff'; g.fillText(name, 128, 33, 220);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, fog: false, toneMapped: false })); sp.scale.set(4.4, 1.1, 1); sp.position.y = K.tagY; group.add(sp); car.tag = sp;
  };
  car.dispose = () => { car.setName(null); paint.dispose(); plainPaint.dispose(); brakeMat.dispose(); blob.material.dispose(); blob.geometry.dispose(); };
  // draw the whole car see-through, and back again
  car.setGhost = on => {
    if (on === car.ghost) return; car.ghost = on;
    for (const top of [chassis, ...tilt.children]) top.traverse(o => {
      if (!o.isMesh || o === bubble || flames.includes(o)) return;
      if (on && !o.userData.solid) { o.userData.solid = [o.material, o.castShadow]; o.material = A.ghostMat; o.castShadow = false; }
      else if (!on && o.userData.solid) { [o.material, o.castShadow] = o.userData.solid; o.userData.solid = null; }
    });
  };
  car.setBrake(false);
  return car;
}

const _p = new THREE.Vector3(), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// pose: { x, y, z, h, v (forward), steer (-1..1), braking, pitch, roll, flags, offroad, dirt, spin (0..1 wheelspin) }
export function updateCar(car, pose, dt, far = false) {
  const g = car.group, y = pose.y || 0, flags = pose.flags || 0, R = car.ride, air = !!(flags & 32);
  car.t += dt;
  const floor = pose.floor || 0;                                  // height of the road below, where the contact shadow lies
  g.position.set(pose.x, 0.05 + floor, pose.z); car.blob.rotation.x = -Math.PI / 2 + (air ? 0 : pose.pitch || 0); g.rotation.y = pose.h;
  // turn about the middle of the car, and lift it while it rolls over so it never sinks in
  const roll = pose.roll || 0, lift = Math.abs(Math.sin(roll / 2)) * 1.7 + Math.abs(Math.sin(roll)) * 0.6;
  car.tilt.rotation.set(pose.pitch || 0, 0, roll);
  car.tilt.position.set(0, 0.9 + y - floor + lift, 0).sub(_p.set(0, 0.9, 0).applyEuler(car.tilt.rotation));

  const sn = Math.min(1, Math.abs(pose.v) / 30), loose = pose.offroad || pose.dirt, k = 1 - Math.exp(-9 * dt);
  if (dt > 0) {
    // how hard the car is cornering and speeding up, which is what leans it over
    let dh = pose.h - car.lastH; dh -= Math.round(dh / (2 * Math.PI)) * 2 * Math.PI; car.lastH = pose.h;
    const acc = (pose.v - car.lastV) / dt; car.lastV = pose.v;
    const lat = flags & 16 || air ? 0 : clamp(dh / dt * pose.v / 45, -1.2, 1.2); car.latG += (lat - car.latG) * k;
    car.roll += (car.latG * R.lean - car.roll) * k;
    car.pitch += (clamp(-acc * 0.03, -1, 1) * R.dive - car.pitch) * k;
    // springs: the body keeps moving when the wheels stop, then bounces back
    const h = Math.min(dt, 0.03), vy = (y - car.lastY) / dt; car.lastY = y;
    car.squatV += clamp((car.lastVy - vy) * 0.5, -7, 7); car.lastVy = vy;
    car.squatV += (-car.squat * R.spring - car.squatV * R.damp + (Math.random() - 0.5) * 70 * (air ? 0 : sn * (loose ? R.rough : 0.16))) * h;
    car.squat = clamp(car.squat + car.squatV * h, -R.travel, R.travel);
    // mud builds up on dirt and grass, and a little dust shakes off on the hard surface
    car.dirt.value = clamp(car.dirt.value + dt * sn * (air ? 0 : loose ? 0.022 : -0.004), 0, 0.95);
  }
  const B = pose.body;                                             // real driving: lean, dive and bounce come from the car's own springs
  if (B && dt > 0) { const q = 1 - Math.exp(-22 * dt); car.roll += (clamp(B.roll * 2.4, -0.2, 0.2) - car.roll) * q; car.pitch += (clamp(-B.pitch * 2.4, -0.14, 0.14) - car.pitch) * q; }
  const speed = flags & 2 ? 0 : pose.v;
  for (const w of car.wheels) {
    const own = B && B.wheels[(w.end < 0 ? 2 : 0) + (w.side > 0 ? 0 : 1)];      // this wheel in the driving model
    w.spin.rotation.x += own && own.locked ? 0 : (speed * dt / w.r + (w.driven ? (own ? own.spin : pose.spin || 0) * 22 * dt : 0)) * w.dir;
    if (w.steers) w.pivot.rotation.y = pose.steer * 0.5 * w.steers;
    // each wheel follows the bumps on its own, drops in the air, and tucks up on the loaded side
    const rough = air ? 0 : (Math.sin(car.t * 31 + w.ph) + Math.sin(car.t * 19.3 + w.ph * 2.1)) * 0.5 * sn * (loose ? 0.32 : 0.05), load = air ? -0.5 : -car.latG * w.side * 0.18;
    w.bump += ((rough + load) * R.travel - w.bump) * (1 - Math.exp(-28 * dt)); w.pivot.position.y = w.y + Math.max(-R.travel * 0.5, w.bump);
  }
  car.chassis.position.y = car.squat; car.chassis.rotation.z = car.roll; car.chassis.rotation.x = car.pitch;
  car.whip.rotation.x = -0.08 - sn * 0.35 + Math.sin(car.t * 17) * 0.05 * sn - car.squat * 0.8;
  car.whip.rotation.z = car.latG * 0.25 + (flags & 4 ? Math.sin(car.t * 40) * 0.4 : 0);
  car.setBrake(!!pose.braking);
  for (const o of car.fine) o.visible = !far;                     // small parts cannot be seen from far away
  car.bubble.visible = car.shield;
  if (car.shield) { const b = 1 + Math.sin(car.t * 5) * 0.03; car.bubble.scale.set(0.95 * b, 0.85 * b, 1.1 * b); }
  car.rocket.visible = !!(flags & 256); if (car.rocket.visible) car.blast.scale.set(1, 1, 0.8 + Math.random() * 0.5);
  for (const f of car.flames) { f.visible = !!(flags & 1); if (f.visible) f.scale.set(1, 1, 0.75 + Math.random() * 0.6); }
}
