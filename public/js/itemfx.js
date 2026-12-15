// What the power-ups look like on the track: crates, puddles, darts, rings and bursts.
import * as THREE from 'three';
import { RULES, stepDart, makeDart, floorAt } from './items.js';

// Icons shared by the HUD slot and the touch button
const ICONS = {
  turbo: '<rect x="6" y="5" width="12" height="16" rx="2"/><path d="M10 5V3h4v2M13 8l-3 5h4l-3 5"/>',
  grease: '<path d="M12 3c3 4 4 6 4 8a4 4 0 0 1-8 0c0-2 1-4 4-8z"/><path d="M3 19c3-2 6-1 9 0s6 1 9-1"/>',
  dart: '<path d="M3 21l7-7M8 10l6 6M21 3l-4 11-7-7zM4 15l5 5"/>',
  jammer: '<path d="M12 12v9M8 9a5 5 0 0 1 8 0M5 6a9 9 0 0 1 14 0M4 20L20 4"/>',
  pulse: '<circle cx="12" cy="12" r="2"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="10"/>',
  bubble: '<circle cx="12" cy="12" r="9"/><path d="M7 10a5 5 0 0 1 3-3"/>',
};
export const iconSvg = item => `<svg viewBox="0 0 24 24">${ICONS[item]}</svg>`;

export class ItemFx {
  constructor(scene, particles) {
    this.scene = scene; this.fx = particles; this.crates = [];
    this.ents = new Map();               // eid -> { eid, kind, owner, x, z, age, mesh }
    this.rings = [];
    this.d = new THREE.Object3D();

    // battery crates: a see-through case with a lightning bolt on each side
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(40,190,255,0.35)'; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#ffffff'; g.lineWidth = 12; g.strokeRect(6, 6, 116, 116);
    g.fillStyle = '#ffe14a'; g.strokeStyle = '#3a2a00'; g.lineWidth = 5; g.lineJoin = 'round';
    g.beginPath();
    for (const [x, y] of [[74, 20], [36, 70], [60, 70], [52, 108], [92, 56], [68, 56]]) g.lineTo(x, y);
    g.closePath(); g.fill(); g.stroke();
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    this.crateGeo = new THREE.BoxGeometry(1.9, 1.9, 1.9);
    this.crateMat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, emissive: 0x2a6a88, emissiveIntensity: 0.6, depthWrite: false });

    // its own, dimmer sky reflection: a puddle must stay dark or you cannot see it coming
    this.puddleMat = new THREE.MeshStandardMaterial({ color: 0x0b0906, roughness: 0.16, metalness: 0, envMapIntensity: 0.22, transparent: true, opacity: 0.93, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    const pts = [];
    for (let k = 0; k < 60; k++) { const a = k / 60 * Math.PI * 2, r = 2.1 + Math.sin(a * 3) * 0.3 + Math.sin(a * 5 + 1) * 0.22; pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r)); }
    this.puddleGeo = new THREE.ShapeGeometry(new THREE.Shape(pts)).rotateX(-Math.PI / 2);
    this.dartBody = new THREE.ConeGeometry(0.35, 2.2, 8).rotateX(Math.PI / 2);
    this.dartFin = new THREE.BoxGeometry(1.5, 0.08, 0.6);
    this.dartMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.5, 0.5) });
    this.finMat = new THREE.MeshLambertMaterial({ color: 0xff5a2a });
    this.ringGeo = new THREE.TorusGeometry(1, 0.05, 8, 48).rotateX(Math.PI / 2);
  }

  // a new map: forget everything lying about and put the crates where this track has them
  setTrack(track, crates) {
    if (this.upAt) this.reset();
    this.track = track; this.crates = crates;
    this.upAt = crates.map(() => 0);     // when each crate is back
    this.scale = crates.map(() => 1);
    if (this.crateMesh) { this.scene.remove(this.crateMesh); this.crateMesh.dispose(); }
    this.crateMesh = new THREE.InstancedMesh(this.crateGeo, this.crateMat, crates.length);
    this.crateMesh.frustumCulled = false; this.scene.add(this.crateMesh);
    this.puddleMat.envMap = this.scene.environment; this.puddleMat.needsUpdate = true;
  }

  up(i, now) { return now >= this.upAt[i]; }
  take(i, until) {
    this.upAt[i] = until;
    const c = this.crates[i]; this.burst(c.x, c.y + 1.4, c.z, [0.5, 0.9, 1], 12, 7);
  }

  addPuddle(m, owner) {
    const mesh = new THREE.Mesh(this.puddleGeo, this.puddleMat), y = floorAt(this.track, m.x, m.z);
    mesh.position.set(m.x, y + 0.08, m.z); mesh.visible = y >= 0; mesh.rotation.y = m.eid; mesh.receiveShadow = true; this.scene.add(mesh);
    this.ents.set(m.eid, { eid: m.eid, kind: 'grease', owner, x: m.x, y, z: m.z, age: 0, mesh });
  }

  addDart(m, owner) {
    const e = makeDart(this.track, m.eid, owner, m.x, m.z);
    e.mesh = new THREE.Group();
    const f1 = new THREE.Mesh(this.dartFin, this.finMat), f2 = new THREE.Mesh(this.dartFin, this.finMat);
    f1.position.z = f2.position.z = -0.9; f2.rotation.z = Math.PI / 2;
    e.mesh.add(new THREE.Mesh(this.dartBody, this.dartMat), f1, f2);
    this.scene.add(e.mesh); this.ents.set(m.eid, e);
  }

  remove(eid) { const e = this.ents.get(eid); if (e) { this.scene.remove(e.mesh); this.ents.delete(eid); } }

  ring(x, y, z, color, radius, life = 0.6) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false });
    const mesh = new THREE.Mesh(this.ringGeo, mat); mesh.position.set(x, y + 0.7, z); this.scene.add(mesh);
    this.rings.push({ mesh, mat, t: 0, life, radius });
  }

  burst(x, y, z, rgb, n, speed) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, s = speed * (0.4 + Math.random() * 0.6);
      this.fx.emit(x, y, z, Math.cos(a) * s, 1 + Math.random() * speed * 0.6, Math.sin(a) * s, 0.35 + Math.random() * 0.3, 0.45, ...rgb, 0.9);
    }
  }

  reset() { for (const id of [...this.ents.keys()]) this.remove(id); this.upAt.fill(0); }

  // fixed step, the same movement the server runs
  step(dt, cars) {
    for (const e of [...this.ents.values()]) {
      if (e.kind === 'dart') { if (!stepDart(this.track, e, dt, cars)) { this.burst(e.x, e.y + 1, e.z, [1, 0.9, 0.4], 8, 5); this.remove(e.eid); } }
      else { e.age += dt * 1000; if (e.age > RULES.puddleMs) this.remove(e.eid); }
    }
  }

  draw(dt, time, now) {
    const d = this.d;
    this.crates.forEach((c, i) => {
      const up = this.up(i, now);
      this.scale[i] += ((up ? 1 : 0) - this.scale[i]) * (1 - Math.exp(-(up ? 7 : 22) * dt));
      d.position.set(c.x, c.y + 1.55 + Math.sin(time * 2.2 + i) * 0.18, c.z); d.rotation.set(0, time * 1.3 + i * 0.7, 0); d.scale.setScalar(Math.max(0.001, this.scale[i])); d.updateMatrix();
      this.crateMesh.setMatrixAt(i, d.matrix);
    });
    this.crateMesh.instanceMatrix.needsUpdate = true;
    for (const e of this.ents.values()) {
      if (e.kind !== 'dart') continue;
      e.mesh.position.set(e.x, e.y + 1.0, e.z); e.mesh.rotation.set(0, e.h, 0); e.mesh.rotateZ(time * 14);
      if (Math.random() < dt * 55) this.fx.emit(e.x, e.y + 1, e.z, 0, 0.4, 0, 0.5, 0.35, 1, 0.85, 0.3, 0.8);
    }
    this.rings = this.rings.filter(r => {
      r.t += dt;
      const k = r.t / r.life, s = Math.max(0.1, r.radius * (1 - (1 - k) * (1 - k)));
      r.mesh.scale.set(s, 4 + s * 0.4, s); r.mat.opacity = Math.max(0, 1 - k);
      if (k < 1) return true;
      this.scene.remove(r.mesh); r.mat.dispose(); return false;
    });
  }
}
