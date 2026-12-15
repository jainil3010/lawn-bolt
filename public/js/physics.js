// RC car physics: light, grippy on paving, loose on dirt, with jumps, air control and
// flips. Runs at a fixed 60 Hz step (see main.js). The server uses it for its drivers too.
import { nearest, trackPoint, groundAt, rampAt, isDirt } from './trackcore.js';

export const PHYS = {
  maxSpeed: 40,       // used for the power curve; real top speed is close to this
  topSpeed: 39,
  accel: 30,
  brake: 46,
  revAccel: 18,
  revMax: 11,
  drag: 0.12,
  grip: 7,            // how fast sideways sliding dies away
  gripSlide: 2.5,     // when you lift off or brake while turning hard: drift
  gripDirt: 3.4,
  gripGrass: 3.0,
  latLimit: 44,       // cornering force on paving
  latLimitDirt: 36,
  latLimitGrass: 24,
  grassMax: 17,       // grass slows you towards this speed
  gravity: 30,
  carRadius: 0.95,    // two circles of this radius, one towards each end of the car
  carCircleOffset: 1.05,
  flipTime: 1.1,
};

const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export class CarSim {
  constructor(track) {
    this.track = track;
    this.reset(0, 0, 0);
  }

  reset(x, z, h) {
    this.x = x; this.z = z; this.h = h; this.y = 0;
    this.px = x; this.pz = z; this.ph = h; this.py = 0;     // previous step, for render interpolation
    this.vx = 0; this.vz = 0; this.vy = 0;
    this.vf = 0; this.vl = 0;
    this.pitch = 0; this.roll = 0; this.air = false; this.airT = 0; this.landed = 0;
    this.steer = 0;
    this.offroad = false; this.dirt = false; this.sliding = false;
    this.wallHit = 0; this.bump = 0; this.flipT = 0;
    this.boostT = 0; this.spinT = 0; this.stallT = 0; this.jamT = 0; this.slowT = 0; this.clock = 0;
    const nr = nearest(this.track, x, z, -1);
    this.idx = nr.s; this.lat = nr.lat;
    let frac = nr.s / this.track.n;
    if (frac > 0.5) frac -= 1;                  // on the grid we sit just behind the line
    this.lastFrac = ((nr.s / this.track.n) % 1 + 1) % 1;
    this.prog = frac;                           // laps completed (float); <0 before the line
    this.wrongWay = 0;
  }

  // Power-up effects (the server has already decided that they apply)
  apply(item) {
    if (item === 'turbo') this.boostT = 2;
    else {
      this.boostT = 0;
      if (item === 'grease') this.spinT = 1.2;
      else if (item === 'dart') { this.stallT = 1.4; this.vx *= 0.35; this.vz *= 0.35; }
      else if (item === 'jammer') this.jamT = 2;
      else if (item === 'pulse') { this.slowT = 1.8; this.vx *= 0.6; this.vz *= 0.6; }
    }
  }

  flags() {
    return (this.boostT > 0 ? 1 : 0) | (this.stallT > 0 ? 2 : 0) | (this.jamT > 0 ? 4 : 0) |
      (this.slowT > 0 ? 8 : 0) | (this.spinT > 0 ? 16 : 0) | (this.air ? 32 : 0);
  }

  // Put the car back on the track, facing the right way, without changing its progress.
  recover() {
    const p = trackPoint(this.track, this.idx, Math.max(-4, Math.min(4, this.lat)));
    this.x = this.px = p.x; this.z = this.pz = p.z; this.h = this.ph = p.h;
    this.y = this.py = groundAt(this.track, this.idx, this.lat);
    this.vx = this.vz = this.vy = 0; this.pitch = this.roll = 0; this.flipT = this.spinT = 0; this.air = false;
  }

  flip() {
    if (this.flipT > 0) return;
    this.flipT = PHYS.flipTime; this.spinT = 0; this.boostT = 0;
    this.flipDir = this.vl >= 0 ? -1 : 1;
  }

  step(dt, rawInput, others) {
    const T = this.track, C = T.cfg;
    this.px = this.x; this.pz = this.z; this.ph = this.h; this.py = this.y;
    this.clock += dt;
    for (const k of ['boostT', 'spinT', 'stallT', 'jamT', 'slowT', 'landed', 'bump', 'wallHit']) this[k] = Math.max(0, this[k] - dt);

    let { steer, throttle, brake } = rawInput;
    if (this.jamT > 0) steer = Math.max(-1, Math.min(1, steer * 0.35 + Math.sin(this.clock * 9) * 0.6 + Math.sin(this.clock * 23) * 0.35));
    if (this.stallT > 0) throttle = 0;

    // --- steering servo
    const rate = (Math.abs(steer) < Math.abs(this.steer) || steer * this.steer < 0) ? 12 : 6.5;
    const ds = steer - this.steer;
    this.steer += Math.sign(ds) * Math.min(Math.abs(ds), rate * dt);

    const helpless = this.flipT > 0 || this.spinT > 0;
    this.sliding = false;
    if (helpless) {
      // sliding along out of control: keep the direction of travel, lose speed
      const k = Math.exp(-(this.flipT > 0 ? 2.6 : 1.3) * dt);
      this.vx *= k; this.vz *= k;
      if (this.spinT > 0) this.h += (4 * Math.PI / 1.2) * dt;            // two full turns, so it ends where it began
    } else if (this.air) {
      // wheels off the ground: motor torque tips the car, like a real RC car
      this.pitch += (brake - throttle * 0.45 + 0.28) * 1.5 * dt;
      this.h += this.steer * 0.7 * dt;
    } else {
      const sinH = Math.sin(this.h), cosH = Math.cos(this.h);
      let vf = this.vx * sinH + this.vz * cosH;      // forward speed
      let vl = this.vx * cosH - this.vz * sinH;      // sideways (left) speed
      const boost = this.boostT > 0;
      const top = PHYS.maxSpeed * (boost ? 1.45 : 1) * (this.slowT > 0 ? 0.5 : 1);

      // --- motor and brakes
      if (boost && this.stallT <= 0) throttle = 1;
      if (throttle > 0) {
        const k = 1 - 0.85 * Math.pow(Math.max(vf, 0) / top, 2);
        vf += PHYS.accel * (boost ? 1.9 : 1) * throttle * k * dt;
      }
      if (brake > 0) {
        if (vf > 0.5) vf = Math.max(0, vf - PHYS.brake * brake * dt);
        else vf = Math.max(-PHYS.revMax, vf - PHYS.revAccel * brake * dt);
      }
      vf -= vf * PHYS.drag * dt;
      if (throttle <= 0 && brake <= 0) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 5 * dt);
      if (this.offroad && !boost && Math.abs(vf) > PHYS.grassMax) vf *= Math.exp(-1.8 * dt);

      // --- tyres: lifting off or braking mid-corner lets the back step out
      const sp = Math.abs(vf);
      const loose = sp > 14 && Math.abs(this.steer) > 0.6 && (throttle <= 0 || brake > 0);
      let grip = this.offroad ? PHYS.gripGrass : this.dirt ? PHYS.gripDirt : PHYS.grip;
      if (loose) grip = Math.min(grip, PHYS.gripSlide);
      vl *= Math.exp(-grip * dt);
      this.sliding = Math.abs(vl) > 4.5;

      // --- yaw
      const lim = this.offroad ? PHYS.latLimitGrass : this.dirt ? PHYS.latLimitDirt : PHYS.latLimit;
      const maxYaw = Math.min(2.9, lim * (loose ? 1.3 : 1) / Math.max(sp, 1));
      this.h += this.steer * maxYaw * Math.min(1, sp / 4) * (vf >= 0 ? 1 : -1) * dt;

      this.vx = sinH * vf + cosH * vl;
      this.vz = cosH * vf - sinH * vl;
    }

    if (others) this.bumpCars(others);

    this.x += this.vx * dt; this.z += this.vz * dt;

    // --- track limits
    let nr = nearest(T, this.x, this.z, this.idx, 30);
    const limit = C.wallOffset - 1.0;
    if (Math.abs(nr.lat) > limit) {
      const sgn = Math.sign(nr.lat);
      const nxv = T.nx[nr.i] * sgn, nzv = T.nz[nr.i] * sgn;   // points towards the barrier
      const over = Math.abs(nr.lat) - limit;
      this.x -= nxv * over; this.z -= nzv * over;
      const vn = this.vx * nxv + this.vz * nzv;
      if (vn > 0) {
        this.vx -= nxv * vn * 1.45; this.vz -= nzv * vn * 1.45;
        const scrape = Math.max(0.85, 1 - vn * 0.014);
        this.vx *= scrape; this.vz *= scrape;
        if (vn > 3) this.wallHit = 0.3;
        if (vn > 27) this.flip();
      }
      nr = nearest(T, this.x, this.z, nr.s, 30);
    }

    // --- ramps, jumps and landings
    let ground = groundAt(T, nr.s, nr.lat);
    if (ground - this.y > 0.75) {
      const r = rampAt(T, nr.s, nr.lat);
      if (Math.abs(this.lat - r.lat) > r.hw) {   // brushed the side: slide along it
        const sgn = Math.sign(this.lat - r.lat), over = r.lat + sgn * (r.hw + 0.05) - nr.lat;
        const nxv = T.nx[nr.i], nzv = T.nz[nr.i], vn = this.vx * nxv + this.vz * nzv;
        this.x += nxv * over; this.z += nzv * over;
        if (vn * sgn < 0) { this.vx -= nxv * vn; this.vz -= nzv * vn; }
      } else {                                   // drove into the tall end: bounce back
        this.x = this.px; this.z = this.pz;
        this.vx *= -0.35; this.vz *= -0.35; this.wallHit = 0.3;
      }
      nr = nearest(T, this.x, this.z, this.idx, 30);
      ground = Math.min(groundAt(T, nr.s, nr.lat), this.y + 0.75);
    }
    this.idx = nr.s; this.lat = nr.lat;
    const prevY = this.y;
    this.vy -= PHYS.gravity * dt;
    const fallY = this.y + this.vy * dt;
    if (fallY > ground + 0.02) {
      this.y = fallY;
      if (!this.air && fallY > ground + 0.25) { this.air = true; this.airT = 0; }
      if (this.air) this.airT += dt;
    } else {
      const impact = -this.vy;
      this.y = ground;
      if (this.air) {
        this.air = false; this.landed = 0.3;
        const sp = Math.hypot(this.vx, this.vz);
        const slip = sp > 12 ? Math.abs(wrap(Math.atan2(this.vx, this.vz) - this.h)) : 0;
        if (this.flipT <= 0 && this.spinT <= 0 && (Math.abs(this.pitch) > 0.95 || (slip > 0.9 && slip < 2.3))) this.flip();
        this.vy = impact > 8 ? impact * 0.22 : 0;                     // a little bounce
      } else {
        this.vy = Math.max(0, Math.min(16, (ground - prevY) / dt));   // climbing a ramp builds up lift
      }
    }
    if (!this.air) {
      const climb = Math.atan2(groundAt(T, nr.s + 0.6 / T.spacing, nr.lat) - groundAt(T, nr.s - 0.6 / T.spacing, nr.lat), 1.2);
      const want = Math.abs(climb) < 0.6 ? -climb * Math.cos(wrap(this.h - T.heading[nr.i])) : this.pitch;
      this.pitch += (want - this.pitch) * Math.min(1, 14 * dt);
    }
    if (this.flipT > 0) {
      this.flipT -= dt;
      this.roll = this.flipDir * 2 * Math.PI * (1 - Math.max(0, this.flipT) / PHYS.flipTime);
      if (this.flipT <= 0) { this.flipT = 0; this.roll = 0; this.pitch = 0; this.h = T.heading[nr.i]; this.vx *= 0.3; this.vz *= 0.3; }
    }

    const absLat = Math.abs(this.lat);
    this.offroad = !this.air && absLat > C.halfWidth + C.kerbWidth + 0.3;
    this.dirt = !this.offroad && isDirt(T, this.idx);

    // --- progress round the lap
    const frac = ((this.idx / T.n) % 1 + 1) % 1;
    let dp = frac - this.lastFrac;
    if (dp > 0.5) dp -= 1; else if (dp < -0.5) dp += 1;
    this.prog += dp;
    this.lastFrac = frac;

    this.vf = this.vx * Math.sin(this.h) + this.vz * Math.cos(this.h);
    this.vl = this.vx * Math.cos(this.h) - this.vz * Math.sin(this.h);

    // wrong-way detector: heading against the track direction while moving
    if (!helpless && Math.abs(wrap(this.h - T.heading[nr.i])) > 2.0 && this.vf > 4) this.wrongWay = Math.min(2, this.wrongWay + dt);
    else this.wrongWay = Math.max(0, this.wrongWay - dt * 2);
  }

  // Soft push between cars; each player resolves their own car. Every car is two circles
  // (nose and tail), which fits its long shape far better than one.
  bumpCars(others) {
    const R = PHYS.carRadius, OFF = PHYS.carCircleOffset, minD = R * 2;
    const mySin = Math.sin(this.h), myCos = Math.cos(this.h);
    for (const o of others) {
      if (Math.abs(this.x - o.x) > 6 || Math.abs(this.z - o.z) > 6 || Math.abs(this.y - (o.y || 0)) > 1.5) continue;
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
        if (rvn < 0) { this.vx -= bnx * rvn * 0.75; this.vz -= bnz * rvn * 0.75; this.bump = 0.25; }
      }
    }
  }
}
