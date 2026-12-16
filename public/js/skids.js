// Tyre marks. Every wheel that slides, spins or locks lays a strip of rubber on the road (or
// scrapes a darker rut in dirt and grass). All marks share one mesh: the oldest are used up first.
import * as THREE from 'three';

const STEP = 0.55, HALF = 0.24, LIFT = 0.1, LIFE = 45;      // piece length, half a tyre width, height above the road, seconds
// how dark each ground gets: red, green, blue, strength
const INK = { stone: [0.012, 0.011, 0.01, 0.78], concrete: [0.012, 0.012, 0.012, 0.72], planks: [0.014, 0.01, 0.007, 0.6], dirt: [0.05, 0.028, 0.014, 0.62], sawdust: [0.12, 0.07, 0.03, 0.5], grass: [0.04, 0.028, 0.012, 0.6], carpet: [0.02, 0.025, 0.02, 0.3] };

export class Skids {
  constructor(scene, max = 4000) {
    this.max = max; this.next = 0; this.trails = new WeakMap(); this.lo = Infinity; this.hi = -1; this.enabled = true;
    const g = new THREE.BufferGeometry(), idx = new Uint32Array(max * 6);
    this.pos = new Float32Array(max * 12); this.col = new Float32Array(max * 16); this.born = new Float32Array(max * 4).fill(-1e6);
    for (let i = 0; i < max; i++) idx.set([0, 2, 1, 1, 2, 3].map(k => i * 4 + k), i * 6);
    this.attrs = [['position', this.pos, 3], ['aCol', this.col, 4], ['aBorn', this.born, 1]].map(([name, a, n]) => { const t = new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, t); return t; });
    const across = new Float32Array(max * 4); for (let i = 0; i < across.length; i++) across[i] = i % 2 ? 1 : -1;
    g.setAttribute('aX', new THREE.BufferAttribute(across, 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.uTime = { value: 0 };
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5, uniforms: { uTime: this.uTime },
      vertexShader: `attribute vec4 aCol; attribute float aBorn, aX; uniform float uTime; varying vec4 vCol; varying vec3 vAt;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); float age = (uTime - aBorn) / ${LIFE.toFixed(1)};
          vCol = vec4(aCol.rgb, aCol.a * (1.0 - smoothstep(0.55, 1.0, age)) * (1.0 - smoothstep(90.0, 190.0, -mv.z)));
          vAt = vec3(aX, position.xz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec4 vCol; varying vec3 vAt;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
        void main(){ float x = abs(vAt.x), far = clamp(fwidth(vAt.x) * 2.5, 0.0, 1.0);
          // soft edges, two grooves in the tread, and patches where the rubber did not stick
          float groove = mix(1.0 - 0.6 * smoothstep(0.12, 0.0, abs(x - 0.36)), 0.9, far), edge = 1.0 - smoothstep(0.72, 1.0, x), patchy = mix(0.45 + 0.75 * noise(vAt.yz * 9.0) * (0.6 + 0.6 * noise(vAt.yz * 1.7)) + 0.2, 0.85, far);
          gl_FragColor = vec4(vCol.rgb, min(0.9, vCol.a * groove * edge * patchy * 1.25)); if (gl_FragColor.a < 0.01) discard;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; scene.add(this.mesh);
  }

  clear() { this.born.fill(-1e6); this.col.fill(0); this.trails = new WeakMap(); this.lo = 0; this.hi = this.max - 1; }

  // car: what createCar() returned. p: its pose. slip: sideways speed. ground: the surface it is on.
  track(car, p, slip, ground, now) {
    const ink = INK[ground], f = p.flags || 0, sp = Math.abs(p.v);
    let t = this.trails.get(car); if (!t) this.trails.set(car, t = { lastV: 0, hard: 0, wheels: car.wheels.map(() => null) });
    const loose = ground !== 'stone' && ground !== 'concrete' && ground !== 'planks';
    // how much the tyres are sliding, 0..1: sideways, spinning under power, or locked under the brakes
    const side = Math.min(1, Math.max(0, (Math.abs(slip) - (loose ? 3.4 : 4)) / 4.5)), spin = Math.min(1, (p.spin || 0) * 1.2) * 0.8, lock = p.braking && sp > 9 ? 0.5 : 0;
    const on = ink && this.enabled && !(f & 32) && Math.abs(p.roll || 0) < 0.15;
    car.wheels.forEach((w, i) => {
      // in real driving every tyre knows how much it slides
      const rear = w.end < 0, own = p.body && p.body.wheels[(rear ? 2 : 0) + (w.side > 0 ? 0 : 1)];
      const k = !on ? 0 : f & 16 ? 0.9 : own ? (own.N < 0.5 ? 0 : Math.max(Math.min(1, Math.max(0, (Math.abs(own.slip) - (loose ? 5 : 4.5)) / 5)), sp > 2 || own.spin > 0.5 ? own.spin * 0.8 : 0, own.locked && sp > 5 ? 0.7 : 0)) : Math.max(side * (rear ? 1 : 0.75), w.driven ? spin : 0, lock);
      if (k < 0.06) { if (t.wheels[i]) this.end(t.wheels[i]); t.wheels[i] = null; return; }
      const s = Math.sin(p.h), c = Math.cos(p.h), wx = w.pivot.position.x, wz = w.pivot.position.z;
      const x = p.x + c * wx + s * wz, z = p.z - s * wx + c * wz, y = (p.y || 0) - Math.tan(p.pitch || 0) * wz + LIFT, a = ink[3] * k, q = t.wheels[i];
      if (!q) { t.wheels[i] = { x, y, z, a: 0, e: null }; return; }
      const dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz);
      if (d < STEP) return;
      if (d > 5) { t.wheels[i] = { x, y, z, a: 0, e: null }; return; }      // put back on the track somewhere else
      const nx = dz / d * HALF, nz = -dx / d * HALF, e = [x + nx, y, z + nz, x - nx, y, z - nz];
      const at = this.quad(q.e || [q.x + nx, q.y, q.z + nz, q.x - nx, q.y, q.z - nz], e, ink, q.a, a, now);
      t.wheels[i] = { x, y, z, a, e, at };
    });
  }

  // let a mark fade out where it stops
  end(q) {
    if (q.at === undefined) return;
    this.col[q.at * 16 + 11] = this.col[q.at * 16 + 15] = 0; this.lo = Math.min(this.lo, q.at); this.hi = Math.max(this.hi, q.at);
  }

  quad(e0, e1, ink, a0, a1, now) {
    const i = this.next; this.next = (i + 1) % this.max;
    this.pos.set(e0, i * 12); this.pos.set(e1, i * 12 + 6);
    for (let v = 0; v < 4; v++) { this.col.set([ink[0], ink[1], ink[2], v < 2 ? a0 : a1], (i * 4 + v) * 4); this.born[i * 4 + v] = now; }
    this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i); return i;
  }

  update(now) {
    this.uTime.value = now; this.mesh.visible = this.enabled;
    if (this.hi < 0) return;
    // send only what changed; when the marks wrap round to the start this is the whole list, once
    for (const a of this.attrs) { const n = a.itemSize * 4; a.clearUpdateRanges(); a.addUpdateRange(this.lo * n, (this.hi - this.lo + 1) * n); a.needsUpdate = true; }
    this.lo = Infinity; this.hi = -1;
  }
}
