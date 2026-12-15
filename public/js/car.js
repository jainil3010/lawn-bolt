// The RC buggy (built from code, forward = +z) and its per-frame animation.
import * as THREE from 'three';

const AXLE = 0.66;        // wheel radius
let shared = null;
function sharedAssets() {
  if (shared) return shared;
  const side = (pts, width, bevel) => {
    const shape = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 4,
    });
    g.translate(0, 0, -(width - bevel * 2) / 2);
    g.rotateY(-Math.PI / 2);       // profile length -> +z, extrusion -> x
    g.computeVertexNormals();
    return g;
  };
  const blobC = document.createElement('canvas'); blobC.width = blobC.height = 64;
  const bg = blobC.getContext('2d');
  const grd = bg.createRadialGradient(32, 32, 4, 32, 32, 32);
  grd.addColorStop(0, 'rgba(0,0,0,0.55)'); grd.addColorStop(0.6, 'rgba(0,0,0,0.35)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  bg.fillStyle = grd; bg.fillRect(0, 0, 64, 64);
  shared = {
    body: side([[-1.75, 1.02], [-1.7, 1.28], [-0.9, 1.62], [-0.35, 1.98], [0.35, 1.94], [0.95, 1.42], [1.9, 1.06], [2.15, 0.86], [2.1, 0.72], [0.2, 0.8]], 1.16, 0.1),
    window: side([[-0.62, 1.55], [-0.28, 1.86], [0.3, 1.82], [0.78, 1.46]], 1.22, 0.03),
    tyre: new THREE.CylinderGeometry(AXLE, AXLE, 0.62, 20).rotateZ(Math.PI / 2),
    knob: new THREE.BoxGeometry(0.6, 0.12, 0.17),
    rim: new THREE.CylinderGeometry(0.38, 0.38, 0.66, 10).rotateZ(Math.PI / 2),
    hub: new THREE.CylinderGeometry(0.12, 0.12, 0.74, 6).rotateZ(Math.PI / 2),
    coil: new THREE.TorusGeometry(0.17, 0.045, 6, 12).rotateX(Math.PI / 2),
    bubble: new THREE.SphereGeometry(3.1, 28, 20),
    flame: new THREE.ConeGeometry(0.3, 1.9, 10).rotateX(-Math.PI / 2).translate(0, 0, -0.95),
    glass: new THREE.MeshStandardMaterial({ color: 0x0c1118, roughness: 0.08, metalness: 0.7 }),
    dark: new THREE.MeshLambertMaterial({ color: 0x1d1f24 }),
    tyreMat: new THREE.MeshLambertMaterial({ color: 0x232327 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xc9ccd4, roughness: 0.35, metalness: 0.8, flatShading: true }),
    stripe: new THREE.MeshLambertMaterial({ color: 0xfaf6ea }),
    spring: new THREE.MeshLambertMaterial({ color: 0xffd23a }),
    flag: new THREE.MeshLambertMaterial({ color: 0xff7a1f, side: THREE.DoubleSide }),
    flameMat: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 2.2, 4), transparent: true, opacity: 0.85, depthWrite: false }),
    bubbleMat: new THREE.MeshStandardMaterial({ color: 0x8dffd0, transparent: true, opacity: 0.26, roughness: 0.05, metalness: 0.1, envMapIntensity: 1.6, depthWrite: false }),
    head: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.8, 2.3) }),
    blobTex: new THREE.CanvasTexture(blobC),
  };
  return shared;
}

export function createCar(colorHex, envMap) {
  const A = sharedAssets();
  A.glass.envMap = A.metal.envMap = A.bubbleMat.envMap = envMap;
  const group = new THREE.Group();
  const tilt = new THREE.Group(); group.add(tilt);          // the whole car: jumps and flips
  const chassis = new THREE.Group(); tilt.add(chassis);     // body only: moves on its springs
  const box = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); chassis.add(m); return m;
  };
  const tube = (a, b, r, mat, parent = chassis) => {
    const p = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(p);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 7), mat);
    m.position.copy(p).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    parent.add(m); return m;
  };

  const paint = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.32, metalness: 0.25, envMap });
  const body = new THREE.Mesh(A.body, paint); body.castShadow = true; chassis.add(body);
  chassis.add(new THREE.Mesh(A.window, A.glass));
  box(1.3, 0.12, 4.0, A.dark, 0, 0.66, 0.05).castShadow = true;                          // chassis plate
  box(1.7, 0.1, 0.5, A.dark, 0, 0.62, 2.35);                                             // front bumper
  box(0.5, 0.42, 0.75, A.dark, 0.32, 0.95, -1.75); box(0.5, 0.42, 0.75, A.metal, -0.32, 0.95, -1.75);   // motor and gearbox
  box(0.3, 0.03, 0.66, A.stripe, 0, 1.975, 0);
  // tall rear wing
  box(2.15, 0.07, 0.8, paint, 0, 2.3, -2.0).castShadow = true;
  for (const s of [1, -1]) { box(0.06, 0.5, 0.95, A.stripe, 1.08 * s, 2.28, -2.0); tube([0.35 * s, 1.2, -1.75], [0.35 * s, 2.28, -2.0], 0.05, A.dark); }
  // lights
  for (const x of [0.36, -0.36]) box(0.24, 0.14, 0.08, A.head, x, 0.98, 2.1);
  const brakeMat = new THREE.MeshBasicMaterial();
  box(0.9, 0.12, 0.06, brakeMat, 0, 1.18, -2.14);
  // shock towers and coil springs
  for (const z of [1.45, -1.45]) {
    box(1.2, 0.16, 0.1, A.dark, 0, 1.5, z);
    for (const x of [0.55, -0.55]) {
      const a = [x, 1.5, z], b = [x * 1.75, 0.72, z];
      tube(a, b, 0.05, A.metal);
      for (let k = 1; k < 7; k++) {
        const c = new THREE.Mesh(A.coil, A.spring), t = k / 7;
        c.position.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z); c.rotation.z = x > 0 ? 0.48 : -0.48; chassis.add(c);
      }
    }
  }
  // whip antenna with a pennant, on a pivot so it can sway
  const whip = new THREE.Group(); whip.position.set(-0.4, 1.35, -0.95); chassis.add(whip);
  tube([0, 0, 0], [0, 2.6, 0], 0.025, A.dark, whip);
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute([0, 2.6, 0, 0, 2.1, 0, 0, 2.35, -0.75], 3)); fg.computeVertexNormals();
  whip.add(new THREE.Mesh(fg, A.flag));

  // chunky wheels: they stay on the ground while the body moves
  const wheels = [], pivots = [];
  for (const [x, z, front] of [[1.28, 1.45, 1], [-1.28, 1.45, 1], [1.34, -1.45, 0], [-1.34, -1.45, 0]]) {
    const pivot = new THREE.Group(); pivot.position.set(x, AXLE, z);
    const w = new THREE.Group();
    const tyre = new THREE.Mesh(A.tyre, A.tyreMat); tyre.castShadow = true; w.add(tyre);
    for (let k = 0; k < 10; k++) {
      const t = k / 10 * Math.PI * 2, n = new THREE.Mesh(A.knob, A.tyreMat);
      n.position.set(0, Math.cos(t) * 0.68, Math.sin(t) * 0.68); n.rotation.x = t; w.add(n);
    }
    w.add(new THREE.Mesh(A.rim, A.stripe), new THREE.Mesh(A.hub, A.metal));
    pivot.add(w); tilt.add(pivot);
    tube([Math.sign(x) * 0.5, 0.68, z], [x * 0.85, 0.66, z], 0.06, A.dark, tilt);
    wheels.push(w); if (front) pivots.push(pivot);
  }

  // power-up effects carried by the car
  const bubble = new THREE.Mesh(A.bubble, A.bubbleMat); bubble.position.y = 1.2; bubble.visible = false; tilt.add(bubble);
  const flames = [0.4, -0.4].map(x => { const f = new THREE.Mesh(A.flame, A.flameMat); f.position.set(x, 0.95, -2.15); f.visible = false; tilt.add(f); return f; });

  // cheap blob shadow, shown when real shadows are off
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(4, 5.6),
    new THREE.MeshBasicMaterial({ map: A.blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.02; blob.visible = false;
  group.add(blob);

  const car = { group, tilt, chassis, whip, bubble, flames, wheels, pivots, paint, brakeMat, blob, tag: null, shield: false,
    roll: 0, pitch: 0, lastV: 0, squat: 0, squatV: 0, lastY: 0, lastVy: 0, t: Math.random() * 9 };
  car.setColor = hex => paint.color.set(hex);
  car.setBrake = on => brakeMat.color.setRGB(on ? 3.2 : 0.7, on ? 0.12 : 0.05, on ? 0.08 : 0.03);
  car.setName = name => {
    if (car.tag) { car.tag.material.map.dispose(); car.tag.material.dispose(); group.remove(car.tag); car.tag = null; }
    if (!name) return;
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.font = '700 34px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = Math.min(240, g.measureText(name).width + 28);
    g.fillStyle = 'rgba(16,34,22,0.72)';
    g.beginPath(); g.roundRect ? g.roundRect(128 - w / 2, 8, w, 48, 14) : g.rect(128 - w / 2, 8, w, 48); g.fill();
    g.fillStyle = '#fff'; g.fillText(name, 128, 33, 220);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, fog: false, toneMapped: false }));
    sp.scale.set(4.4, 1.1, 1); sp.position.y = 4.4;
    group.add(sp); car.tag = sp;
  };
  car.dispose = () => { car.setName(null); paint.dispose(); brakeMat.dispose(); blob.material.dispose(); };
  return car;
}

const _p = new THREE.Vector3();
// pose: { x, y, z, h, v (forward), steer (-1..1), braking, pitch, roll, flags, offroad, dirt }
export function updateCar(car, pose, dt) {
  const g = car.group, y = pose.y || 0, flags = pose.flags || 0;
  car.t += dt;
  g.position.set(pose.x, 0.05, pose.z);
  g.rotation.y = pose.h;
  // turn about the middle of the car, and lift it while it rolls over so it never sinks in
  const roll = pose.roll || 0, lift = Math.abs(Math.sin(roll / 2)) * 1.7 + Math.abs(Math.sin(roll)) * 0.6;
  car.tilt.rotation.set(pose.pitch || 0, 0, roll);
  car.tilt.position.set(0, 0.9 + y + lift, 0).sub(_p.set(0, 0.9, 0).applyEuler(car.tilt.rotation));
  const spin = ((flags & 2 ? 0 : pose.v) * dt) / AXLE;
  for (const w of car.wheels) w.rotation.x += spin;
  for (const p of car.pivots) p.rotation.y = pose.steer * 0.5;
  // body roll in corners and squat under power
  const sn = Math.min(1, Math.abs(pose.v) / 30);
  const acc = dt > 0 ? (pose.v - car.lastV) / dt : 0;
  car.lastV = pose.v;
  const k = 1 - Math.exp(-9 * dt);
  car.roll += (pose.steer * sn * 0.11 - car.roll) * k;
  car.pitch += (Math.max(-0.07, Math.min(0.07, -acc * 0.0022)) - car.pitch) * k;
  // springs: the body keeps moving when the wheels stop, then bounces back
  if (dt > 0) {
    const h = Math.min(dt, 0.03), vy = (y - car.lastY) / dt;
    car.squatV += Math.max(-7, Math.min(7, (car.lastVy - vy) * 0.5)); car.lastY = y; car.lastVy = vy;
    const rough = flags & 32 ? 0 : sn * (pose.offroad || pose.dirt ? 0.9 : 0.18);
    car.squatV += (-car.squat * 260 - car.squatV * 15 + (Math.random() - 0.5) * 60 * rough) * h;
    car.squat = Math.max(-0.26, Math.min(0.25, car.squat + car.squatV * h));
  }
  car.chassis.position.y = car.squat;
  car.chassis.rotation.z = car.roll;
  car.chassis.rotation.x = car.pitch;
  car.whip.rotation.x = -0.08 - sn * 0.35 + Math.sin(car.t * 17) * 0.05 * sn - car.squat * 0.8;
  car.whip.rotation.z = pose.steer * sn * 0.25 + (flags & 4 ? Math.sin(car.t * 40) * 0.4 : 0);
  car.setBrake(!!pose.braking);
  car.bubble.visible = car.shield;
  if (car.shield) { const b = 1 + Math.sin(car.t * 5) * 0.03; car.bubble.scale.set(0.95 * b, 0.8 * b, 1.1 * b); }
  for (const f of car.flames) { f.visible = !!(flags & 1); if (f.visible) f.scale.set(1, 1, 0.75 + Math.random() * 0.6); }
}
