// What the power-ups look like on the track: crates, traps, things that fly, rings, bursts and explosions.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RULES, makeEnt, stepEnt } from './items.js';

// Icons shared by the HUD slot and the touch button
const ICONS = {
  turbo: '<rect x="6" y="5" width="12" height="16" rx="2"/><path d="M10 5V3h4v2M13 8l-3 5h4l-3 5"/>',
  grease: '<path d="M12 3c3 4 4 6 4 8a4 4 0 0 1-8 0c0-2 1-4 4-8z"/><path d="M3 19c3-2 6-1 9 0s6 1 9-1"/>',
  dart: '<path d="M3 21l7-7M8 10l6 6M21 3l-4 11-7-7zM4 15l5 5"/>',
  jammer: '<path d="M12 12v9M8 9a5 5 0 0 1 8 0M5 6a9 9 0 0 1 14 0M4 20L20 4"/>',
  pulse: '<circle cx="12" cy="12" r="2"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="10"/>',
  bubble: '<circle cx="12" cy="12" r="9"/><path d="M7 10a5 5 0 0 1 3-3"/>',
  triple: '<path d="M3 5l6 7-6 7M9.5 5l6 7-6 7M16 5l6 7-6 7"/>',
  spring: '<path d="M6 21h12M7 18.5l10-3M7 15l10-3M7 11.5l10-3M12 7V2M8.5 5L12 1.500 15.5 5"/>',
  rocket: '<path d="M12 2c4 3 5 8 4 13H8C7 10 8 5 12 2z"/><circle cx="12" cy="9" r="1.700"/><path d="M8 12l-3 4v3l4-2M16 12l3 4v3l-4-2M12 18v4"/>',
  marbles: '<circle cx="7" cy="16" r="4"/><circle cx="17" cy="17" r="3"/><circle cx="14" cy="8" r="4"/><circle cx="5" cy="6" r="2"/>',
  fake: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M12 8v5M12 16.500v.01"/>',
  ball: '<circle cx="15" cy="8" r="6"/><path d="M11 5c4 0 7 3 8 7M2 20c1-5 3-8 6-9M2 20l.5-4M2 20l4-1"/>',
  balloon: '<path d="M12 5c4 3.500 6 6.500 6 9.500a6 6 0 0 1-12 0C6 11.500 8 8.500 12 5zM10 2h4l-2 3z"/><path d="M9 14.500a3 3 0 0 0 3 3"/>',
  bomb: '<circle cx="10" cy="14" r="7.500"/><path d="M15.500 8.500l2-2M17.500 6.500c.5-2 2-2 2.500-3.500M10 10v4l2.500 2"/>',
  drone: '<rect x="8" y="9" width="8" height="6" rx="2"/><path d="M8 10L5 7M16 10l3-3M8 14l-3 3M16 14l3 3M2 7h6M16 7h6M2 17h6M16 17h6"/>',
  cut: '<path d="M13 3L7 13h5l-1 8 7-11h-5zM3 3l18 18"/>',
  swap: '<path d="M3 8h16l-4-4M21 16H5l4 4"/>',
  ghost: '<path d="M5 21V11a7 7 0 0 1 14 0v10l-2.300-2-2.300 2-2.400-2-2.400 2-2.300-2z"/><path d="M9.500 11v.01M14.500 11v.01"/>',
};
export const iconSvg = item => `<svg viewBox="0 0 24 24">${ICONS[item]}</svg>`;

export class ItemFx {
  constructor(scene, particles) {
    this.scene = scene; this.fx = particles; this.crates = [];
    this.ents = new Map();               // eid -> { eid, kind, owner, x, z, age, mesh }
    this.rings = [];
    this.d = new THREE.Object3D();

    // battery crates: a see-through case with a lightning bolt on each side.
    // A fake one has its bolt the wrong way round and a slightly violet case. You see your own fakes in red.
    const crateMat = (tint, wrong, glow) => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d');
      g.fillStyle = tint; g.fillRect(0, 0, 128, 128);
      g.strokeStyle = '#ffffff'; g.lineWidth = 12; g.strokeRect(6, 6, 116, 116);
      g.fillStyle = '#ffe14a'; g.strokeStyle = '#3a2a00'; g.lineWidth = 5; g.lineJoin = 'round';
      g.beginPath();
      for (const [x, y] of [[74, 20], [36, 70], [60, 70], [52, 108], [92, 56], [68, 56]]) g.lineTo(wrong ? 128 - x : x, y);
      g.closePath(); g.fill(); g.stroke();
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      return new THREE.MeshLambertMaterial({ map: tex, transparent: true, emissive: glow, emissiveIntensity: 0.6, depthWrite: false });
    };
    this.crateGeo = new THREE.BoxGeometry(1.9, 1.9, 1.9);
    this.crateMat = crateMat('rgba(40,190,255,0.35)', false, 0x2a6a88);

    // its own, dimmer sky reflection: a puddle must stay dark or you cannot see it coming
    this.puddleMat = new THREE.MeshStandardMaterial({ color: 0x0b0906, roughness: 0.16, metalness: 0, envMapIntensity: 0.22, transparent: true, opacity: 0.93, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    const pts = [];
    for (let k = 0; k < 60; k++) { const a = k / 60 * Math.PI * 2, r = 2.1 + Math.sin(a * 3) * 0.3 + Math.sin(a * 5 + 1) * 0.22; pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r)); }
    this.puddleGeo = new THREE.ShapeGeometry(new THREE.Shape(pts)).rotateX(-Math.PI / 2);
    this.wetMat = new THREE.MeshStandardMaterial({ color: 0x9fd4ea, roughness: 0.06, metalness: 0, envMapIntensity: 1.1, transparent: true, opacity: 0.5, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    this.dartBody = new THREE.ConeGeometry(0.35, 2.2, 8).rotateX(Math.PI / 2);
    this.dartFin = new THREE.BoxGeometry(1.5, 0.08, 0.6);
    this.dartMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.5, 0.5) });
    this.finMat = new THREE.MeshLambertMaterial({ color: 0xff5a2a });
    this.sfx = () => {};                 // (name, spot): set by main.js
    const mesh = (geo, mat, x = 0, y = 0, z = 0, cast = false) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; return m; };
    const group = (...list) => { const g = new THREE.Group(); g.add(...list); return g; };
    const std = (color, roughness, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o });

    // a striped rubber ball
    const bc = document.createElement('canvas'); bc.width = 256; bc.height = 64; const bg = bc.getContext('2d');
    for (let k = 0; k < 8; k++) { bg.fillStyle = k % 2 ? '#fff4fb' : '#e8309f'; bg.fillRect(k * 32, 0, 32, 64); } bg.fillStyle = '#ffd23c'; bg.fillRect(0, 28, 256, 8);
    const ballTex = new THREE.CanvasTexture(bc); ballTex.colorSpace = THREE.SRGBColorSpace;
    const ball = group(mesh(new THREE.SphereGeometry(1, 28, 18), std(0xffffff, 0.35, { map: ballTex, emissive: 0x5a1040, emissiveIntensity: 0.35 }), 0, 0, 0, true));

    // marbles: one shape with every glass ball in it
    const balls = [], col = new THREE.Color(), hues = [0x2f8fd8, 0xd83a3a, 0x3fae5a, 0xf0b32a, 0x8a4fd0, 0xeaf4f4, 0x22b8b0];
    for (let k = 0; k < 64; k++) {
      const q = (k * 0.7549) % 1, rr = 0.2 + ((k * 7) % 5) * 0.035, g = new THREE.SphereGeometry(rr, 10, 7).translate((q * 2 - 1) * RULES.marblesHalf, rr, (((k * 0.5698) % 1) * 2 - 1) * RULES.marblesDeep), n = g.attributes.position.count, c = new Float32Array(n * 3);
      col.setHex(hues[k % hues.length]); for (let i = 0; i < n; i++) col.toArray(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); balls.push(g);
    }
    const marbles = group(mesh(mergeGeometries(balls), std(0xffffff, 0.08, { vertexColors: true, envMapIntensity: 1.4 }), 0, 0, 0, true));

    // a water balloon, and the wet patch it leaves
    const skin = std(0x3aa8ff, 0.12, { transparent: true, opacity: 0.82, envMapIntensity: 1.4 });
    const balloon = group(mesh(new THREE.SphereGeometry(0.8, 20, 14).scale(1, 1.15, 1), skin), mesh(new THREE.ConeGeometry(0.2, 0.3, 8), skin, 0, 1, 0)), wet = group(mesh(this.puddleGeo.clone().scale(1.4, 1, 1.4), this.wetMat));

    // the bomb: a black ball with a burning fuse
    this.bombMat = std(0x16181c, 0.3, { emissive: 0xff2200, emissiveIntensity: 0 }); this.sparkMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.4, 0.6) });
    const bomb = group(mesh(new THREE.SphereGeometry(0.8, 24, 16), this.bombMat, 0, 0, 0, true), mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.25, 12), std(0x6d7076, 0.4, { metalness: 0.8 }), 0, 0.82, 0), mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 6).rotateZ(-0.5), std(0xcab58a, 0.9), 0.12, 1.12, 0), mesh(new THREE.SphereGeometry(0.13, 8, 6), this.sparkMat, 0.26, 1.36, 0));

    // the drone: body, four arms, spinning blades (drawn as blurred discs) and, when it aims, a beam
    const dark = std(0x23262b, 0.5), disc = new THREE.MeshBasicMaterial({ color: 0xcfd6da, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
    const drone = group(mesh(new THREE.BoxGeometry(1.1, 0.4, 1.5), std(0xe23b34, 0.35), 0, 0, 0, true), mesh(new THREE.BoxGeometry(3, 0.12, 0.16).rotateY(0.8), dark), mesh(new THREE.BoxGeometry(3, 0.12, 0.16).rotateY(-0.8), dark), mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.5, 0.3) }), 0, -0.1, 0.8));
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) drone.add(mesh(new THREE.CircleGeometry(0.72, 20).rotateX(-Math.PI / 2), disc, x * 1.05, 0.22, z * 1.07), mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.28, 8), dark, x * 1.05, 0.08, z * 1.07));
    const beam = mesh(new THREE.ConeGeometry(1.8, 4.4, 20, 1, true).translate(0, -2.2, 0), new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide })); beam.visible = false; drone.add(beam);

    const dart = group(mesh(this.dartBody, this.dartMat), mesh(this.dartFin, this.finMat, 0, 0, -0.9), mesh(this.dartFin, this.finMat, 0, 0, -0.9)); dart.children[2].rotation.z = Math.PI / 2;
    const puddle = mesh(this.puddleGeo, this.puddleMat); puddle.receiveShadow = true;
    this.models = { dart, ball, marbles, balloon, wet, bomb, drone, grease: group(puddle), fake: group(mesh(this.crateGeo, crateMat('rgba(120,130,255,0.35)', true, 0x4a5aa0))), ownFake: group(mesh(this.crateGeo, crateMat('rgba(255,70,50,0.45)', true, 0x88302a))) };
    // kept in the scene but hidden, so everything is ready to draw before the first one is thrown
    this.stock = new THREE.Group(); this.stock.visible = false; this.stock.add(...Object.values(this.models)); scene.add(this.stock);
    this.flashGeo = new THREE.SphereGeometry(1, 20, 14);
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
    for (const m of [this.puddleMat, this.wetMat]) { m.envMap = this.scene.environment; m.needsUpdate = true; }
  }

  up(i, now) { return now >= this.upAt[i]; }
  take(i, until) {
    this.upAt[i] = until;
    const c = this.crates[i]; this.burst(c.x, c.y + 1.4, c.z, [0.5, 0.9, 1], 12, 7);
  }

  // m: the server's "use" message
  add(m, mine) {
    const e = makeEnt(this.track, m.item, m, m.id);
    e.mesh = this.model(m.item === 'fake' && mine ? 'ownFake' : m.item); this.ents.set(m.eid, e);
    e.mesh.position.set(e.x, e.y + (m.item === 'grease' ? 0.08 : 0), e.z);
    if (m.item === 'grease') { e.mesh.rotation.y = m.eid; e.mesh.visible = e.y >= 0; }
    else if (m.item === 'marbles') { e.mesh.rotation.y = e.h; e.mesh.visible = e.y >= 0; if (e.half) e.mesh.scale.x = e.half / RULES.marblesHalf; }
    else if (m.item === 'bomb') e.tickT = 0;
  }
  model(name) { const o = this.models[name].clone(); o.visible = true; this.scene.add(o); return o; }

  remove(eid) { const e = this.ents.get(eid); if (e) { this.scene.remove(e.mesh); this.ents.delete(eid); } }

  // water flying everywhere
  splat(x, y, z) {
    this.ring(x, y - 0.4, z, '#bfe8ff', 5, 0.45);
    for (let k = 0; k < 24; k++) { const a = Math.random() * 6.283, v = 2 + Math.random() * 7; this.fx.emit(x, y + 0.4, z, Math.cos(a) * v, 3 + Math.random() * 6, Math.sin(a) * v, 0.3 + Math.random() * 0.5, 0.45 + Math.random() * 0.3, 0.7, 0.88, 1, 0.6); }
  }
  // an explosion
  boom(x, y, z, big = 1) {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.2, 0.7), transparent: true, depthWrite: false }), mesh = new THREE.Mesh(this.flashGeo, mat); mesh.position.set(x, y + 1, z); this.scene.add(mesh);
    this.rings.push({ mesh, mat, t: 0, life: 0.28, radius: 4.2 * big, round: true });
    this.ring(x, y, z, '#ffb45c', 9 * big, 0.5);
    for (let k = 0; k < 26 * big; k++) { const a = Math.random() * 6.283, v = (3 + Math.random() * 9) * big; this.fx.emit(x, y + 1, z, Math.cos(a) * v, 2 + Math.random() * 9, Math.sin(a) * v, 0.6 + Math.random() * 0.6, 0.35 + Math.random() * 0.3, 1, 0.45 + Math.random() * 0.4, 0.12, 0.95); }
    for (let k = 0; k < 14 * big; k++) { const a = Math.random() * 6.283, v = 1 + Math.random() * 3; this.fx.emit(x, y + 1.2, z, Math.cos(a) * v, 2 + Math.random() * 3, Math.sin(a) * v, 1.2 + Math.random(), 0.8 + Math.random() * 0.6, 0.22, 0.2, 0.19, 0.5); }
  }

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
      const alive = stepEnt(this.track, e, dt, cars);
      if (e.burst) {                     // a balloon lands
        e.burst = false; this.splat(e.x, Math.max(0, e.y), e.z); this.sfx('splat', e); this.scene.remove(e.mesh);
        e.mesh = this.model('wet'); e.mesh.position.set(e.x, e.y + 0.07, e.z); e.mesh.rotation.y = e.eid * 1.7; e.mesh.visible = e.y >= -0.5; if (e.y < -0.5) { this.remove(e.eid); continue; }
      }
      if (e.kind === 'ball' && e.bounces !== e.heard) { if (e.heard !== undefined) this.sfx('bounce', e); e.heard = e.bounces; }
      if (alive) continue;
      if (e.kind === 'dart') this.burst(e.x, e.y + 1, e.z, [1, 0.9, 0.4], 8, 5); else if (e.kind === 'ball') this.burst(e.x, e.y + 1, e.z, [1, 0.5, 0.85], 10, 5); else if (e.kind === 'drone') this.burst(e.x, e.y, e.z, [0.7, 0.7, 0.7], 6, 4);
      this.remove(e.eid);
    }
  }

  // spotOf(id): where a car is right now, for the bomb on its roof
  draw(dt, time, now, spotOf = () => null) {
    const d = this.d;
    this.crates.forEach((c, i) => {
      const up = this.up(i, now);
      this.scale[i] += ((up ? 1 : 0) - this.scale[i]) * (1 - Math.exp(-(up ? 7 : 22) * dt));
      d.position.set(c.x, c.y + 1.55 + Math.sin(time * 2.2 + i) * 0.18, c.z); d.rotation.set(0, time * 1.3 + i * 0.7, 0); d.scale.setScalar(Math.max(0.001, this.scale[i])); d.updateMatrix();
      this.crateMesh.setMatrixAt(i, d.matrix);
    });
    this.crateMesh.instanceMatrix.needsUpdate = true;
    for (const e of this.ents.values()) {
      const m = e.mesh, sec = e.age / 1000;
      if (e.kind === 'dart') {
        m.position.set(e.x, e.y + 1.0, e.z); m.rotation.set(0, e.h, 0); m.rotateZ(time * 14);
        if (Math.random() < dt * 55) this.fx.emit(e.x, e.y + 1, e.z, 0, 0.4, 0, 0.5, 0.35, 1, 0.85, 0.3, 0.8);
      } else if (e.kind === 'ball') {
        m.position.set(e.x, e.y + 1 + Math.abs(Math.sin(sec * 7)) * 0.9, e.z); m.rotation.set(0, e.h, 0); m.children[0].rotation.x = sec * 16;
      } else if (e.kind === 'fake') {
        const k = Math.min(1, sec * 4); m.position.y = e.y + 1.55 + Math.sin(time * 2.2 + e.eid) * 0.18; m.rotation.y = time * 1.3 + e.eid * 0.7; m.scale.setScalar(Math.max(0.01, k)); m.visible = e.y >= 0;
      } else if (e.kind === 'marbles') {
        const k = 1 - (1 - Math.min(1, sec * 2.2)) ** 3; m.scale.set(0.06 + 0.94 * k, 1, 0.3 + 0.7 * k); if (e.age > RULES.marblesMs - 800) m.scale.y = Math.max(0.01, (RULES.marblesMs - e.age) / 800);
      } else if (e.kind === 'balloon') {
        if (!e.down) { m.position.set(e.x, e.y, e.z); m.rotation.set(sec * 7, 0, sec * 4); const w = 1 + Math.sin(sec * 30) * 0.08; m.scale.set(w, 2 - w, w); }
        else { const left = RULES.balloonFlyMs + RULES.wetMs - e.age; m.scale.setScalar(Math.min(1, 0.3 + (e.age - RULES.balloonFlyMs) / 160, Math.max(0.02, left / 1500))); }
      } else if (e.kind === 'drone') {
        const c = e.target && spotOf(e.target), aim = e.hover > 0, at = aim && c ? c : e;
        if (aim && !e.aimed) { e.aimed = true; e.ox = m.position.x - at.x; e.oz = m.position.z - at.z; }       // slide into place over the car, then stay with it
        const k = Math.exp(-7 * dt); e.ox = (e.ox || 0) * k; e.oz = (e.oz || 0) * k; m.position.x = at.x + e.ox; m.position.z = at.z + e.oz; m.position.y = e.y + Math.sin(time * 5) * 0.15; m.rotation.set(aim ? 0 : 0.35, e.h, Math.sin(time * 3) * 0.08, 'YXZ');
        const b = m.children[m.children.length - 1]; b.visible = aim && Math.sin(time * (14 + e.hover * 22)) > -0.2;
      } else if (e.kind === 'bomb') {
        const c = spotOf(e.on), left = Math.max(0, RULES.fuseMs - e.age) / 1000;
        if (c) { 
          const y = (c.y || 0) + 2.9 + (c.tall || 0);
          if (e.seat !== e.on) { e.seat = e.on; e.ox = m.position.x - c.x; e.oy = m.position.y - y; e.oz = m.position.z - c.z; }            // hops from one car to the next
          const k = Math.exp(-9 * dt); e.ox *= k; e.oy *= k; e.oz *= k; m.position.set(c.x + e.ox, y + e.oy + Math.min(2, Math.hypot(e.ox, e.oz) * 0.3), c.z + e.oz); m.rotation.y = c.h;
        }
        e.tickT -= dt; if (e.tickT <= 0) { e.tickT = Math.max(0.09, left * 0.11); e.blink = 1; this.sfx('tick', m.position); }
        e.blink = Math.max(0, (e.blink || 0) - dt * 7); m.scale.setScalar(1 + e.blink * 0.22); this.bombMat.emissiveIntensity = e.blink * 1.6;
        if (Math.random() < dt * 40) this.fx.emit(m.position.x, m.position.y + 1.4, m.position.z, (Math.random() - 0.5) * 3, 2 + Math.random() * 2, (Math.random() - 0.5) * 3, 0.18, 0.3, 1, 0.8, 0.3, 1);
      }
    }
    this.rings = this.rings.filter(r => {
      r.t += dt;
      const k = r.t / r.life, s = Math.max(0.1, r.radius * (1 - (1 - k) * (1 - k)));
      if (r.round) r.mesh.scale.setScalar(s); else r.mesh.scale.set(s, 4 + s * 0.4, s); r.mat.opacity = Math.max(0, 1 - k);
      if (k < 1) return true;
      this.scene.remove(r.mesh); r.mat.dispose(); return false;
    });
  }
}
