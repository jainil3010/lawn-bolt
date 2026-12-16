// Real driving: four tyres, each with its own weight on it and its own grip, and a body riding on
// four springs. CarSim (physics.js) uses this in place of its simple handling when you choose "Real".
// Pure maths, no three.js. Forces are per unit of mass, so they are the same numbers as accelerations.
//
// Directions: forward is +, left is +. r is how fast the car turns (+ is left).
import { isDirt } from './trackcore.js';

const SUB = 4, G = 30;                        // small steps per physics step; gravity
const SPRING = 100, DAMP = 4, INERTIA = { yaw: 2.1, pitch: 1.9, roll: 1.3 };
const GYRO = { from: 0.22, pull: 80, calm: 10 };
const C = 1.4, B = Math.tan(Math.PI / 2 / C);
// side grip against how far the tyre points away from where it is going: climbs to 1, then slowly lets go
const curve = x => Math.sin(C * Math.atan(B * x));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// the slip angle where each surface grips best (hard, dirt, grass), and how bumpy it is
const PEAK = [0.14, 0.21, 0.25], ROUGH = [0.004, 0.013, 0.022];

export class Chassis {
  constructor(spec) {
    const c = spec.chassis;
    this.spec = spec; this.hcg = c.high;
    // left, forward, driven, steers
    this.wheels = [[c.half, c.base, c.drive === 'all'], [-c.half, c.base, c.drive === 'all'], [c.half, -c.base, true], [-c.half, -c.base, true]]
      .map(([x, z, driven], i) => ({ x, z, driven, front: i < 2, N: G / 4, bump: 0, slip: 0, spin: 0 }));
    this.driven = this.wheels.filter(w => w.driven).length;
    this.reset();
  }
  reset() { this.r = 0; this.up = this.pitch = this.roll = 0; this.upV = this.pitchV = this.rollV = 0; this.steer = 0; this.ax = this.ay = 0; for (const w of this.wheels) { w.N = G / 4; w.slip = w.spin = 0; } }

  // landing: the springs take the knock
  land(hard) { this.upV -= Math.min(5, hard * 0.28); }

  // the body keeps swinging on its springs while the wheels are off the ground
  hang(dt) { const k = Math.exp(-5 * dt); this.pitch *= k; this.roll *= k; this.upV = 0; this.up += (0.07 - this.up) * (1 - k); for (const w of this.wheels) { w.N = 0; w.slip = w.spin = 0; } }

  // how far each wheel is pushed up by the ground, from where it stands: the same place always has the same bumps
  ground(s, amp) {
    const sh = Math.sin(s.h), ch = Math.cos(s.h);
    for (const w of this.wheels) {
      const x = s.x + ch * w.x + sh * w.z, z = s.z - sh * w.x + ch * w.z;
      w.was = w.bump; w.bump = amp * (Math.sin(x * 1.9 + z * 0.7) + Math.sin(z * 2.3 - x * 0.9) + 0.7 * Math.sin(x * 0.6 + z * 4.1));
    }
  }

  // Drive for dt. s: the CarSim. throttle and brake 0..1, steer -1..1, boost: the turbo is on.
  step(s, dt, { throttle, brake, steer, boost, gas, top }) {
    const S = this.spec, floor = s.track.floor, kind = floor ? 0 : s.offroad ? 2 : s.dirt ? 1 : 0, h = dt / SUB;
    const hold = (kind === 2 ? S.latLimitGrass : kind === 1 ? S.latLimitDirt : S.latLimit) * s.hold;
    const mu0 = hold / G * (boost ? 1.4 : 1) * (s.slipT > 0 ? 0.28 : 1), peak = PEAK[kind] * (s.slipT > 0 ? 1.6 : 1);
    this.ground(s, ROUGH[kind]);
    let sinH = Math.sin(s.h), cosH = Math.cos(s.h), vf = s.vx * sinH + s.vz * cosH, vl = s.vx * cosH - s.vz * sinH, spinning = 0, sliding = 0;
    const L = 2 * this.wheels[0].z, hand = throttle > 0 && brake > 0 && vf > 6 && !boost;       // gas and brake together: the handbrake
    for (let n = 0; n < SUB; n++) {
      const sp = Math.abs(vf), fwd = vf >= 0 ? 1 : -1;
      // --- steering. The faster you go, the less the wheels turn: just enough to use all the grip there is.
      // When the tail steps out the front wheels swing back towards where the car is going, as on a real car.
      const most = Math.min(0.52, Math.atan(L * hold / Math.max(sp * sp, 1)) + peak * 1.15);
      const drift = sp > 5 && vf > 0 ? clamp(Math.atan2(vl, vf), -0.6, 0.6) : 0;
      const aim = clamp(steer * most + drift * 0.75 - clamp(this.r, -6, 6) * 0.012 * Math.min(1, sp / 12), -0.62, 0.62);
      this.steer += clamp(aim - this.steer, -9 * h, 9 * h);

      // --- motor, brakes and drag, before the tyres have their say
      let push = 0, drag = 0;
      if (gas > 0.01 && throttle > 0) { const k = 1 - 0.85 * Math.pow(Math.max(vf, 0) / top, 2), p = S.accel * (boost ? 1.4 : 1) * gas * k; if (p > 0) push = p; else drag += -p; }
      let slow = 0;
      if (hand) { push = 0; slow = S.brake * 0.45; }
      else if (brake > 0) { if (vf > 0.5) slow = S.brake * brake; else { push = 0; if (vf > -S.revMax) push = -S.revAccel * brake; } }
      drag += sp * (S.drag + (kind === 1 ? S.dirtDrag : 0) + (s.slick || 0));
      if (throttle <= 0 && brake <= 0) drag += Math.min(S.coast, sp / h);
      if (kind === 2 && !boost && sp > S.grassMax) drag += sp * 1.8;

      // --- springs: what each tyre carries
      let sumN = 0, tp = 0, tr = 0;
      for (const w of this.wheels) {
        const bump = w.was + (w.bump - w.was) * (n + 1) / SUB, bv = (w.bump - w.was) / dt;
        const y = this.up + w.z * this.pitch + w.x * this.roll, v = this.upV + w.z * this.pitchV + w.x * this.rollV;
        w.N = Math.max(0, G / 4 + SPRING * (bump - y) + DAMP * (clamp(bv, -1, 1) - v));
        sumN += w.N; tp += w.N * w.z; tr += w.N * w.x;
      }
      this.upV += (sumN - G) * h; this.pitchV += (tp + this.hcg * this.ax) / INERTIA.pitch * h; this.rollV += (tr + this.hcg * this.ay) / INERTIA.roll * h;
      this.up = clamp(this.up + this.upV * h, -0.3, 0.3); this.pitch = clamp(this.pitch + this.pitchV * h, -0.16, 0.16); this.roll = clamp(this.roll + this.rollV * h, -0.16, 0.16);

      // --- tyres
      let F = 0, Q = 0, turn = 0, carry = 0; for (const w of this.wheels) if (w.driven) carry += w.N;
      for (const w of this.wheels) {
        const d = w.front ? this.steer : 0, cd = Math.cos(d), sd = Math.sin(d), a = vf - this.r * w.x, b = vl + this.r * w.z, along = a * cd + b * sd, side = -a * sd + b * cd;
        const mu = mu0 * (1.07 - 0.07 * w.N / (G / 4)) * (w.front ? 1 : 1.07), most = Math.max(0.01, mu * w.N);
        // pushing and braking. Ask for more than the tyre has and it spins (or drags), with less left to hold the car sideways
        let want = w.driven ? push * (carry > 0.1 ? w.N / carry : 1 / this.driven) : 0;
        if (slow) want -= fwd * Math.min(slow * (hand ? (w.front ? 0 : 0.5) : w.front ? 0.3 : 0.2), sp / h / 4);
        const cap = most * (slow ? 0.82 : w.front ? 0.86 : 0.9), got = clamp(want, -cap, cap), over = Math.max(0, Math.abs(want) / most - 0.9);
        w.spin += ((slow ? 0 : Math.min(1, over * 1.6)) - w.spin) * 0.2; w.locked = slow && Math.abs(want) > cap;
        const angle = Math.atan2(side, Math.abs(along) + 1.2), left = Math.sqrt(Math.max(0.05, 1 - (got / most) ** 2));
        let hold = most * (hand && !w.front ? 0.5 : 1) * left * curve(Math.abs(angle) / peak); hold = -Math.sign(side) * Math.min(hold, Math.abs(side) / (4.4 * h));      // never more than it takes to stop the slide
        w.slip = side;
        const f = got * cd - hold * sd, q = got * sd + hold * cd;
        F += f; Q += q; turn += w.z * q - w.x * f;
        if (w.driven) spinning = Math.max(spinning, w.spin);
      }
      F -= Math.sign(vf) * Math.min(drag, sp / h);
      this.ax += (F - this.ax) * 0.5; this.ay += (Q - this.ay) * 0.5;

      // --- the gyro that RC cars carry: past a good drift angle it brings the nose back towards where the car is going
      if (sp > 5 && vf > 0) { const wide = Math.atan2(vl, vf), over = Math.abs(wide) - GYRO.from - (hand ? 0.28 : 0); if (over > 0) turn += (Math.sign(wide) * over * GYRO.pull - this.r * Math.min(1, over * 4) * GYRO.calm) * hold / 40 * INERTIA.yaw; }

      // --- move: the car turns under its own speed
      vf += (F + this.r * vl) * h; vl += (Q - this.r * vf) * h;
      this.r = clamp(this.r + turn / INERTIA.yaw * h, -7, 7); if (sp < 4) this.r *= 1 - h * 6;
      s.h += this.r * h;
      sliding = Math.max(sliding, Math.abs(this.wheels[2].slip), Math.abs(this.wheels[3].slip));
    }
    if (Math.abs(vf) < 0.05 && throttle <= 0 && brake <= 0) vf = 0;
    sinH = Math.sin(s.h); cosH = Math.cos(s.h);
    s.vx = sinH * vf + cosH * vl; s.vz = cosH * vf - sinH * vl;
    s.wheelspin = spinning; s.sliding = sliding > 4.5 || Math.abs(vl) > 4.5;
  }
}
