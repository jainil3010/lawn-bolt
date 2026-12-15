// The car model (built from code, forward = +z) and its per-frame animation.
import * as THREE from 'three';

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
    body: side([[-2.15, 0.3], [-2.2, 0.8], [-1.8, 0.93], [-0.9, 0.96], [0.6, 0.9], [1.55, 0.76], [2.12, 0.58], [2.2, 0.32]], 1.9, 0.11),
    cabin: side([[-1.3, 0.9], [-0.72, 1.28], [0.12, 1.28], [0.9, 0.88]], 1.52, 0.09),
    tyre: new THREE.CylinderGeometry(0.37, 0.37, 0.3, 18).rotateZ(Math.PI / 2),
    rim: new THREE.CylinderGeometry(0.23, 0.23, 0.32, 6).rotateZ(Math.PI / 2),
    glass: new THREE.MeshStandardMaterial({ color: 0x0c1118, roughness: 0.08, metalness: 0.7 }),
    dark: new THREE.MeshLambertMaterial({ color: 0x17181c }),
    tyreMat: new THREE.MeshLambertMaterial({ color: 0x1b1b1f }),
    rimMat: new THREE.MeshStandardMaterial({ color: 0xc9ccd4, roughness: 0.35, metalness: 0.8, flatShading: true }),
    head: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.6, 3.6) }),
    blobTex: new THREE.CanvasTexture(blobC),
  };
  return shared;
}

export function createCar(colorHex, envMap) {
  const A = sharedAssets();
  A.glass.envMap = envMap; A.rimMat.envMap = envMap;
  const group = new THREE.Group();
  const chassis = new THREE.Group();
  group.add(chassis);
  const box = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); chassis.add(m); return m;
  };

  const paint = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.3, metalness: 0.55, envMap, envMapIntensity: 1.25 });
  const body = new THREE.Mesh(A.body, paint); body.castShadow = true; chassis.add(body);
  const cabin = new THREE.Mesh(A.cabin, A.glass); cabin.castShadow = true; chassis.add(cabin);
  box(1.34, 0.05, 0.8, paint, 0, 1.295, -0.3);                         // roof panel
  // rear wing
  box(1.84, 0.06, 0.44, paint, 0, 1.24, -2.0).castShadow = true;
  box(0.05, 0.34, 0.56, A.dark, 0.92, 1.14, -2.0); box(0.05, 0.34, 0.56, A.dark, -0.92, 1.14, -2.0);
  box(0.08, 0.3, 0.12, A.dark, 0.5, 1.07, -1.92); box(0.08, 0.3, 0.12, A.dark, -0.5, 1.07, -1.92);
  // splitter, skirts, diffuser
  box(1.9, 0.06, 0.5, A.dark, 0, 0.27, 2.05);
  box(0.08, 0.14, 2.1, A.dark, 0.95, 0.34, 0); box(0.08, 0.14, 2.1, A.dark, -0.95, 0.34, 0);
  box(1.5, 0.18, 0.3, A.dark, 0, 0.34, -2.12);
  // side flash
  const flash = new THREE.MeshLambertMaterial({ color: 0xf4f1ea });
  box(0.03, 0.09, 2.7, flash, 0.955, 0.58, 0.05); box(0.03, 0.09, 2.7, flash, -0.955, 0.58, 0.05);
  // lights
  const hl = box(0.44, 0.1, 0.1, A.head, 0.6, 0.64, 2.1); hl.rotation.x = -0.3;
  const hr = box(0.44, 0.1, 0.1, A.head, -0.6, 0.64, 2.1); hr.rotation.x = -0.3;
  const brakeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.05, 0.03) });
  box(1.5, 0.09, 0.06, brakeMat, 0, 0.74, -2.2);

  // wheels
  const wheels = [], pivots = [];
  for (const [x, z, front] of [[0.9, 1.36, 1], [-0.9, 1.36, 1], [0.9, -1.36, 0], [-0.9, -1.36, 0]]) {
    const pivot = new THREE.Group(); pivot.position.set(x, 0.37, z);
    const w = new THREE.Group();
    const tyre = new THREE.Mesh(A.tyre, A.tyreMat); tyre.castShadow = true; w.add(tyre);
    w.add(new THREE.Mesh(A.rim, A.rimMat));
    pivot.add(w); group.add(pivot);
    wheels.push(w); if (front) pivots.push(pivot);
  }

  // cheap blob shadow, shown when real shadows are off
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 6),
    new THREE.MeshBasicMaterial({ map: A.blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.02; blob.visible = false;
  group.add(blob);

  const car = { group, chassis, wheels, pivots, paint, brakeMat, blob, tag: null, roll: 0, pitch: 0, lastV: 0 };
  car.setColor = hex => paint.color.set(hex);
  car.setBrake = on => brakeMat.color.setRGB(on ? 3.2 : 0.9, on ? 0.12 : 0.05, on ? 0.08 : 0.03);
  car.setName = name => {
    if (car.tag) { car.tag.material.map.dispose(); car.tag.material.dispose(); group.remove(car.tag); car.tag = null; }
    if (!name) return;
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.font = '700 34px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = Math.min(240, g.measureText(name).width + 28);
    g.fillStyle = 'rgba(15,12,28,0.72)';
    g.beginPath(); g.roundRect ? g.roundRect(128 - w / 2, 8, w, 48, 14) : g.rect(128 - w / 2, 8, w, 48); g.fill();
    g.fillStyle = '#fff'; g.fillText(name, 128, 33, 220);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, fog: false, toneMapped: false }));
    sp.scale.set(4.4, 1.1, 1); sp.position.y = 2.5;
    group.add(sp); car.tag = sp;
  };
  car.dispose = () => { car.setName(null); paint.dispose(); brakeMat.dispose(); flash.dispose(); blob.material.dispose(); };
  return car;
}

// pose: { x, z, h, v (forward m/s), steer (-1..1), braking }
export function updateCar(car, pose, dt) {
  const g = car.group;
  g.position.set(pose.x, 0.05, pose.z);
  g.rotation.y = pose.h;
  const spin = (pose.v * dt) / 0.37;
  for (const w of car.wheels) w.rotation.x += spin;
  for (const p of car.pivots) p.rotation.y = pose.steer * 0.42;
  // body roll in corners and pitch under acceleration/braking
  const sn = Math.min(1, Math.abs(pose.v) / 45);
  const acc = dt > 0 ? (pose.v - car.lastV) / dt : 0;
  car.lastV = pose.v;
  const k = 1 - Math.exp(-8 * dt);
  car.roll += (pose.steer * sn * 0.07 - car.roll) * k;
  car.pitch += (Math.max(-0.035, Math.min(0.035, -acc * 0.0016)) - car.pitch) * k;
  car.chassis.rotation.z = car.roll;
  car.chassis.rotation.x = car.pitch;
  car.setBrake(!!pose.braking);
}
