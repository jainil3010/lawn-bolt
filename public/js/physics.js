// Arcade car physics on a flat track. Runs at a fixed 60 Hz step (see main.js).
import { nearest } from './trackcore.js';

export const PHYS = {
  maxSpeed: 64,       // m/s used for the power curve (real top speed is ~56 m/s / 200 km/h)
  accel: 20,
  brake: 34,
  revAccel: 10,
  revMax: 12,
  drag: 0.12,
  grip: 7.5,
  gripOff: 3.5,
  latLimit: 30,       // m/s^2 of cornering on tarmac
  latLimitOff: 16,
  offMax: 22,         // grass slows you towards this speed
  carRadius: 1.0,     // two circles of this radius, one towards each end of the car
  carCircleOffset: 1.15,
};

export class CarSim {
  constructor(track) {
    this.track = track;
    this.reset(0, 0, 0);
  }

  reset(x, z, h) {
    this.x = x; this.z = z; this.h = h;
    this.px = x; this.pz = z; this.ph = h;     // previous step, for render interpolation
    this.vx = 0; this.vz = 0;
    this.vf = 0; this.vl = 0;
    this.steer = 0;
    this.offroad = false; this.wallHit = 0; this.bump = 0;
    const nr = nearest(this.track, x, z, -1);
    this.idx = nr.s; this.lat = nr.lat;
    let frac = nr.s / this.track.n;
    if (frac > 0.5) frac -= 1;                  // on the grid we sit just behind the line
    this.lastFrac = ((nr.s / this.track.n) % 1 + 1) % 1;
    this.prog = frac;                           // laps completed (float); <0 before the line
    this.wrongWay = 0;
  }

  step(dt, input, others) {
    const T = this.track, C = T.cfg;
    this.px = this.x; this.pz = this.z; this.ph = this.h;

    // --- steering smoothing
    const target = input.steer;
    const rate = (Math.abs(target) < Math.abs(this.steer) || target * this.steer < 0) ? 9 : 4.5;
    const ds = target - this.steer;
    this.steer += Math.sign(ds) * Math.min(Math.abs(ds), rate * dt);

    const sinH = Math.sin(this.h), cosH = Math.cos(this.h);
    let vf = this.vx * sinH + this.vz * cosH;      // forward speed
    let vl = this.vx * cosH - this.vz * sinH;      // sideways (left) speed

    // --- engine / brakes
    if (input.throttle > 0) {
      const k = 1 - 0.85 * Math.pow(Math.max(vf, 0) / PHYS.maxSpeed, 2);
      vf += PHYS.accel * input.throttle * Math.max(k, 0) * dt;
    }
    if (input.brake > 0) {
      if (vf > 0.5) vf = Math.max(0, vf - PHYS.brake * input.brake * dt);
      else vf = Math.max(-PHYS.revMax, vf - PHYS.revAccel * input.brake * dt);
    }
    vf -= vf * PHYS.drag * dt;
    if (input.throttle <= 0 && input.brake <= 0) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 2.5 * dt);
    if (this.offroad && Math.abs(vf) > PHYS.offMax) vf *= Math.exp(-1.6 * dt);

    // --- tyres
    vl *= Math.exp(-(this.offroad ? PHYS.gripOff : PHYS.grip) * dt);

    // --- yaw
    const sp = Math.abs(vf);
    const maxYaw = Math.min(2.3, (this.offroad ? PHYS.latLimitOff : PHYS.latLimit) / Math.max(sp, 1));
    const low = Math.min(1, sp / 5);
    this.h += this.steer * maxYaw * low * (vf >= 0 ? 1 : -1) * dt;

    this.vx = sinH * vf + cosH * vl;
    this.vz = cosH * vf - sinH * vl;

    // --- other cars (soft circle push; each player resolves their own car)
    this.bump = Math.max(0, this.bump - dt);
    // Each car is two circles (nose and tail), which fits its long shape far better than one.
    if (others) {
      const R = PHYS.carRadius, OFF = PHYS.carCircleOffset, minD = R * 2;
      const mySin = Math.sin(this.h), myCos = Math.cos(this.h);
      for (const o of others) {
        if (Math.abs(this.x - o.x) > 6 || Math.abs(this.z - o.z) > 6) continue;
        const oSin = Math.sin(o.h), oCos = Math.cos(o.h);
        let best = 0, bnx = 0, bnz = 0;
        for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2) {
          const dx = (this.x + mySin * OFF * a) - (o.x + oSin * OFF * b);
          const dz = (this.z + myCos * OFF * a) - (o.z + oCos * OFF * b);
          const d = Math.hypot(dx, dz);
          if (d < minD && d > 0.01 && minD - d > best) { best = minD - d; bnx = dx / d; bnz = dz / d; }
        }
        if (best > 0) {
          this.x += bnx * best * 0.5; this.z += bnz * best * 0.5;
          const rvn = (this.vx - oSin * o.v) * bnx + (this.vz - oCos * o.v) * bnz;
          if (rvn < 0) { this.vx -= bnx * rvn * 0.6; this.vz -= bnz * rvn * 0.6; this.bump = 0.25; }
        }
      }
    }

    this.x += this.vx * dt; this.z += this.vz * dt;

    // --- track limits
    const nr = nearest(T, this.x, this.z, this.idx, 30);
    this.idx = nr.s; this.lat = nr.lat;
    const absLat = Math.abs(nr.lat);
    this.offroad = absLat > C.halfWidth + C.kerbWidth + 0.4;
    this.onKerb = absLat > C.halfWidth - 0.3 && !this.offroad;
    const limit = C.wallOffset - 1.05;
    this.wallHit = Math.max(0, this.wallHit - dt);
    if (absLat > limit) {
      const sgn = Math.sign(nr.lat);
      const nxv = T.nx[nr.i] * sgn, nzv = T.nz[nr.i] * sgn;   // points towards the wall
      const over = absLat - limit;
      this.x -= nxv * over; this.z -= nzv * over;
      const vn = this.vx * nxv + this.vz * nzv;
      if (vn > 0) {
        this.vx -= nxv * vn * 1.35; this.vz -= nzv * vn * 1.35;
        const scrape = Math.max(0.9, 1 - vn * 0.012);
        this.vx *= scrape; this.vz *= scrape;
        if (vn > 2) this.wallHit = 0.3;
      }
    }

    // --- progress round the lap
    const frac = ((this.idx / T.n) % 1 + 1) % 1;
    let dp = frac - this.lastFrac;
    if (dp > 0.5) dp -= 1; else if (dp < -0.5) dp += 1;
    this.prog += dp;
    this.lastFrac = frac;

    this.vf = this.vx * Math.sin(this.h) + this.vz * Math.cos(this.h);
    this.vl = this.vx * Math.cos(this.h) - this.vz * Math.sin(this.h);

    // wrong-way detector: heading against the track direction while moving
    let dh = this.h - T.heading[nr.i];
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    if (Math.abs(dh) > 2.0 && this.vf > 4) this.wrongWay = Math.min(2, this.wrongWay + dt);
    else this.wrongWay = Math.max(0, this.wrongWay - dt * 2);
  }
}
