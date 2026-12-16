// RC car physics: light, grippy on paving, loose on dirt, with jumps, air control and
// flips. Runs at a fixed 60 Hz step (see main.js). The server uses it for its drivers too.
import { nearest, trackPoint, groundAt, rampAt, isDirt, roadY, gapAt, toGap, kindAt, safeSpot } from './trackcore.js';
import { CARS } from './cars.js';
import { Chassis } from './tyres.js';
import { SURFACES, LOOSE } from './floor.js';
import { PERSON } from './crowd.js';

// The same for every car. What makes the cars different is in cars.js.
export const PHYS = {
  gravity: 30,
  carRadius: 0.95,    // two circles of this radius, one towards each end of the car
  carCircleOffset: 1.05,
  flipTime: 1.1,
  wrongWaySecs: 5,     // how long you may go the wrong way before the car is put back
  springUp: 14,        // how hard a Spring throws the car up
  rocketSpeed: 62, rocketHeight: 3.3, rocketHigh: 21,      // High: indoors, over people's heads
  rocketSecs: 3.6, ghostSecs: 5,
};

// where the gap begins that the car is over, or comes to next on this lap
const nextGap = (T, s) => (gapAt(T, s) || T.gaps.find(g => g.a > s * T.spacing) || {}).a;
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export class CarSim {
  // real: four separate tyres (tyres.js) instead of the simple handling below
  constructor(track, spec = CARS[0].spec, real = false) {
    this.track = track; this.spec = spec; this.real = real && spec.chassis ? new Chassis(spec) : null;
    this.crowd = null;                         // the people walking about, if there are any (crowd.js)
    this.traffic = null;                       // real cars and buses, on the street maps (traffic.js)
    this.hold = 1; this.slick = 0;             // how well the floor grips, and how much it slows you (open floors, see floor.js)
    this.reset(0, 0, 0);
  }

  reset(x, z, h) {
    this.x = x; this.z = z; this.h = h; this.y = 0;
    this.px = x; this.pz = z; this.ph = h; this.py = 0;     // previous step, for render interpolation
    this.vx = 0; this.vz = 0; this.vy = 0;
    this.vf = 0; this.vl = 0;
    this.pitch = 0; this.roll = 0; this.air = false; this.airT = 0; this.landed = 0;
    this.steer = 0; if (this.real) this.real.reset();
    this.motor = 0; this.shift = 0; this.wheelspin = 0;       // throttle the motor has reached, weight moved back (+) or forward (-), 0..1
    this.offroad = false; this.dirt = false; this.sliding = false;
    this.wallHit = 0; this.bump = 0; this.flipT = 0; this.knock = 0;   // knock: how hard the last hit was
    this.boostT = 0; this.spinT = 0; this.stallT = 0; this.jamT = 0; this.slowT = 0; this.clock = 0;
    this.slipT = 0; this.wobble = 0; this.ghostT = 0; this.rocketT = 0; this.softT = 0;     // slipT: hardly any grip. softT: passes through other cars, just after a swap
    const nr = nearest(this.track, x, z, -1);
    this.idx = nr.s; this.lat = nr.lat;
    let frac = nr.s / this.track.n;
    if (frac > 0.5) frac -= 1;                  // on the grid we sit just behind the line
    this.y = this.py = groundAt(this.track, nr.s, nr.lat); this.wetT = 0; this.planks = kindAt(this.track, nr.s) === 1;      // wetT: in the water, counting down to being put back
    this.pushes = 0;
    this.lastFrac = ((nr.s / this.track.n) % 1 + 1) % 1;
    this.prog = frac;                           // laps completed (float); <0 before the line
    this.wrongWay = 0; this.wrongOn = false; this.wrongLeft = PHYS.wrongWaySecs; this.respawns = 0;
    this.hold = 1; this.slick = 0; this.rug = false; this.ouch = 0; this.gateN = 0; this.crash = 0; this.pinT = 0;      // crash: hit by, or driven into, a real vehicle. pinT: squeezed between one and a wall
    // ouch: bumped into somebody. gateN: gates gone through, counted up
    if (this.track.floor) { this.gate = 0; this.lapN = -1; this.lat = 0; this.best = null; this.y = this.py = this.track.floor.height(x, z); this.place(); }
  }

  // Power-up effects (the server has already decided that they apply)
  apply(item) {
    // the good ones
    if (item === 'turbo') this.boostT = 2;
    else if (item === 'triple') this.boostT = Math.max(this.boostT, 1.25);
    else if (item === 'ghost') this.ghostT = PHYS.ghostSecs;
    else if (item === 'spring') {
      if (this.flipT > 0 || this.wetT > 0) return;
      let up = Math.max(this.vy, 0) * 0.4 + PHYS.springUp;
      // close to a gap it throws the car far enough to reach the other side
      const g = this.track.gaps.find(q => q.a === nextGap(this.track, this.idx)), far = g ? g.b - this.idx * this.track.spacing : 0;
      if (g && far < 88 && this.vf > 18) {
        const push = Math.max(1, 46 / this.vf); this.vx *= push; this.vz *= push;
        up = Math.max(up, Math.min(28, PHYS.gravity / 2 * (far + 7) / (this.vf * push)));
      }
      this.vy = up; this.y += 0.3; this.air = true; this.airT = 0;
    }
    else if (item === 'rocket') {
      this.rocketT = PHYS.rocketSecs; this.flyV = Math.max(20, this.vf); this.offX = null;
      this.wetT = this.flipT = this.spinT = this.stallT = this.jamT = this.slowT = this.slipT = this.boostT = 0; this.roll = 0;
    } else if (item !== 'swap') {
      // the bad ones
      this.boostT = 0;
      const slow = k => { this.vx *= k; this.vz *= k; }, up = v => { this.vy = v; this.air = true; this.airT = 0; };
      if (item === 'grease') this.spinT = 1.2;
      else if (item === 'dart' || item === 'drone') { this.stallT = 1.4; slow(0.35); }
      else if (item === 'jammer') this.jamT = 2;
      else if (item === 'pulse') { this.slowT = 1.8; slow(0.6); }
      else if (item === 'cut') this.slowT = 2.2;
      else if (item === 'marbles') { this.slipT = 1.7; this.wobble = 1; slow(0.7); }
      else if (item === 'balloon') { this.slipT = 1.5; this.wobble = 0.3; slow(0.8); }
      else if (item === 'ball') { this.spinT = 0.6; slow(0.5); up(5); }
      else if (item === 'fake' || item === 'bomb') { this.spinT = 1.2; slow(0.3); up(item === 'bomb' ? 12 : 9); }
    }
  }

  // how far the front wheels are turned, -1..1, for drawing
  get turned() { return this.real ? Math.max(-1.2, Math.min(1.2, this.real.steer / 0.5)) : this.steer; }

  flags() {
    return (this.boostT > 0 ? 1 : 0) | (this.stallT > 0 ? 2 : 0) | (this.jamT > 0 ? 4 : 0) |
      (this.slowT > 0 ? 8 : 0) | (this.spinT > 0 ? 16 : 0) | (this.air ? 32 : 0) | (this.wetT > 0 ? 64 : 0) |
      (this.ghostT > 0 ? 128 : 0) | (this.rocketT > 0 ? 256 : 0) | (this.slipT > 0 ? 512 : 0);
  }

  // Swap: take over another car's place. at: [x, z, h, speed, progress, y], as the server last heard it.
  warp([x, z, h, v, prog, y]) {
    if (this.track.floor) {
      const was = [this.respawns, this.ouch, this.gateN, this.pushes, this.crash]; this.reset(x, z, h); [this.respawns, this.ouch, this.gateN, this.pushes, this.crash] = was;
      this.gate = this.track.floor.nextGate(prog); this.lapN = Math.floor(prog); this.y = this.py = y; this.vx = Math.sin(h) * v; this.vz = Math.cos(h) * v; this.vf = v; this.softT = 0.8; this.place(); return;
    }
    const T = this.track, nr = nearest(T, x, z, (((prog % 1) + 1) % 1) * T.n, 30);
    this.x = this.px = x; this.z = this.pz = z; this.h = this.ph = h; this.y = this.py = Math.max(y, groundAt(T, nr.s, nr.lat)); this.idx = nr.s; this.lat = nr.lat;
    this.vx = Math.sin(h) * v; this.vz = Math.cos(h) * v; this.vf = v; this.vl = this.vy = 0;
    this.lastFrac = ((nr.s / T.n) % 1 + 1) % 1; this.prog = Math.round(prog - this.lastFrac) + this.lastFrac;
    this.pitch = this.roll = this.steer = 0; if (this.real) this.real.reset(); this.air = false; this.flipT = this.spinT = this.wetT = this.boostT = 0; this.softT = 0.8;
    this.wrongWay = 0; this.wrongOn = false; this.wrongLeft = PHYS.wrongWaySecs;
  }

  // Put the car back on the track, facing the right way. Close to a jump it goes back far enough for a run-up.
  recover() {
    if (this.track.floor) {
      const F = this.track.floor, J = this.traffic, [x, z] = F.free(this.x, this.z, 4, J && ((a, b) => J.free(a, b))); this.x = this.px = x; this.z = this.pz = z; this.h = this.ph = F.way(this.gate, x, z); this.y = this.py = F.height(x, z); this.best = null;
      if (this.real) this.real.reset();
      this.vx = this.vz = this.vy = this.vf = this.vl = this.pitch = this.roll = 0; this.flipT = this.spinT = this.wetT = this.boostT = this.slipT = this.rocketT = 0; this.air = false; this.softT = 0.8;
      this.wrongWay = 0; this.wrongOn = false; this.wrongLeft = PHYS.wrongWaySecs; this.place(); return;
    }
    const spot = safeSpot(this.track, this.idx);
    if (spot !== this.idx) { this.idx = spot; this.lat = 0; }      // in the middle, in line with the boost strip
    const p = trackPoint(this.track, this.idx, Math.max(-4, Math.min(4, this.lat)));
    this.x = this.px = p.x; this.z = this.pz = p.z; this.h = this.ph = p.h;
    this.y = this.py = groundAt(this.track, this.idx, this.lat);
    if (this.real) this.real.reset();
    this.vx = this.vz = this.vy = 0; this.pitch = this.roll = 0; this.flipT = this.spinT = 0; this.air = false; this.wetT = this.boostT = this.slipT = this.rocketT = 0;
    this.vf = this.vl = 0; this.wrongWay = 0; this.wrongOn = false; this.wrongLeft = PHYS.wrongWaySecs;
  }

  flip() {
    if (this.flipT > 0 || this.wetT > 0) return;
    this.flipT = PHYS.flipTime; this.spinT = 0; this.boostT = 0;
    this.flipDir = this.vl >= 0 ? -1 : 1;
  }

  step(dt, rawInput, others) {
    const T = this.track, C = T.cfg, S = this.spec;
    this.px = this.x; this.pz = this.z; this.ph = this.h; this.py = this.y;
    this.clock += dt;
    for (const k of ['boostT', 'spinT', 'stallT', 'jamT', 'slowT', 'slipT', 'ghostT', 'softT', 'landed', 'bump', 'wallHit']) this[k] = Math.max(0, this[k] - dt);

    let { steer, throttle, brake } = rawInput;
    if (this.jamT > 0) steer = Math.max(-1, Math.min(1, steer * 0.35 + Math.sin(this.clock * 9) * 0.6 + Math.sin(this.clock * 23) * 0.35));
    if (this.stallT > 0) throttle = 0;
    if (this.rocketT > 0) { this.fly(dt, steer); return; }
    if (this.slipT > 0) { throttle *= 0.45; steer = Math.max(-1, Math.min(1, steer * 0.7 + Math.sin(this.clock * 8) * 0.45 * this.wobble)); }

    // --- steering servo
    const rate = (Math.abs(steer) < Math.abs(this.steer) || steer * this.steer < 0) ? S.steerOut : S.steerIn;
    const ds = steer - this.steer;
    this.steer += Math.sign(ds) * Math.min(Math.abs(ds), rate * dt);

    const helpless = this.flipT > 0 || this.spinT > 0 || this.wetT > 0;
    this.sliding = false; this.wheelspin = 0;
    this.motor += (throttle - this.motor) * (S.punch ? Math.min(1, S.punch * dt) : 1);
    if (this.real && (helpless || this.air)) { this.real.hang(dt); this.real.r = this.air && !helpless ? this.steer * 0.7 : 0; }
    if (helpless) {
      // sliding along out of control: keep the direction of travel, lose speed
      const k = Math.exp(-(this.wetT > 0 ? 4 : this.flipT > 0 ? 2.6 : 1.3) * dt);
      this.vx *= k; this.vz *= k;
      if (this.spinT > 0) this.h += (4 * Math.PI / 1.2) * dt;            // two full turns, so it ends where it began
    } else if (this.air) {
      // wheels off the ground: motor torque tips the car, like a real RC car
      this.pitch += (brake - throttle * 0.45 + 0.28) * S.airPitch * dt;
      this.h += this.steer * 0.7 * dt;
    } else {
      const sinH = Math.sin(this.h), cosH = Math.cos(this.h);
      let vf = this.vx * sinH + this.vz * cosH;      // forward speed
      let vl = this.vx * cosH - this.vz * sinH;      // sideways (left) speed
      const boost = this.boostT > 0;
      const top = S.maxSpeed * (boost ? 1.45 : 1) * (this.slowT > 0 ? 0.5 : 1);

      // --- motor and brakes
      if (boost && this.stallT <= 0) throttle = 1;
      if (this.real) this.real.step(this, dt, { throttle, brake, steer: this.steer, boost, top, gas: boost ? 1 : S.punch ? this.motor : throttle });
      else {
      const vf0 = vf, ground = this.offroad ? 2 : this.dirt ? 1 : 0, gas = boost ? 1 : S.punch ? this.motor : throttle;
      if (gas > 0.01 && throttle > 0) {
        const k = 1 - 0.85 * Math.pow(Math.max(vf, 0) / top, 2), hold = S.traction[ground];
        let push = S.accel * (boost ? 1.9 : 1) * gas * k;
        if (push > hold) { this.wheelspin = Math.min(1, (push - hold) / hold * 2); push = hold + (push - hold) * (boost ? 0.6 : 0.2); }   // tyres break loose
        vf += push * dt;
      }
      if (brake > 0) {
        if (vf > 0.5) vf = Math.max(0, vf - S.brake * brake * dt);
        else vf = Math.max(-S.revMax, vf - S.revAccel * brake * dt);
      }
      vf -= vf * (S.drag + (ground === 1 ? S.dirtDrag : 0) + this.slick) * dt;
      if (throttle <= 0 && brake <= 0) vf -= Math.sign(vf) * Math.min(Math.abs(vf), S.coast * dt);
      if (this.offroad && !boost && Math.abs(vf) > S.grassMax) vf *= Math.exp(-1.8 * dt);
      vf -= vf * S.scrub * this.steer * this.steer * Math.min(1, Math.abs(vf) / 12) * 6 * dt;       // turning hard costs speed
      // weight moves forward under braking and back under power, and takes a moment to get there
      this.shift += (Math.max(-1.3, Math.min(1.3, (vf - vf0) / dt / 34)) - this.shift) * Math.min(1, 9 * dt);
      const nose = Math.max(0, -this.shift), squat = Math.max(0, this.shift);

      // --- tyres: lifting off or braking mid-corner lets the back step out
      const sp = Math.abs(vf);
      const loose = sp > 14 && Math.abs(this.steer) > 0.6 && (throttle <= 0 || brake > 0);
      let grip = (this.offroad ? S.gripGrass : this.dirt ? S.gripDirt : S.grip) * this.hold;
      if (loose) grip = Math.min(grip, S.gripSlide);
      grip *= (1 - S.tail * Math.min(1, nose)) * (1 - S.powerSlide * this.wheelspin);
      if (this.slipT > 0) grip *= 0.14;
      vl *= Math.exp(-grip * dt);
      this.sliding = Math.abs(vl) > 4.5;

      // --- yaw
      const used = S.share * Math.min(1, Math.max(brake, throttle * 0.6));
      const lim = (this.offroad ? S.latLimitGrass : this.dirt ? S.latLimitDirt : S.latLimit) * this.hold * Math.sqrt(1 - used * used) * (1 + S.trail * nose - S.push * squat);
      const maxYaw = Math.min(S.yawMax, lim * (loose ? 1.3 : 1) / Math.max(sp, 1));
      this.h += this.steer * maxYaw * Math.min(1, sp / 4) * (vf >= 0 ? 1 : -1) * dt;

      this.vx = sinH * vf + cosH * vl;
      this.vz = cosH * vf - sinH * vl;
      }
    }

    if (others && this.ghostT <= 0 && this.softT <= 0) this.bumpCars(others);

    this.x += this.vx * dt; this.z += this.vz * dt;
    if (T.floor) { this.roam(dt, helpless); return; }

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
        if (vn > 3) { this.wallHit = 0.3; this.knock = vn; }
        if (vn > S.flipAt) this.flip();
      }
      nr = nearest(T, this.x, this.z, nr.s, 30);
    }

    // --- ramps, jumps and landings
    let ground = groundAt(T, nr.s, nr.lat);
    if (ground - this.y > 0.75) {
      const r = rampAt(T, nr.s, nr.lat);           // none: the end of a raised road
      if (r && Math.abs(this.lat - r.lat) > r.hw) {   // brushed the side: slide along it
        const sgn = Math.sign(this.lat - r.lat), over = r.lat + sgn * (r.hw + 0.05) - nr.lat;
        const nxv = T.nx[nr.i], nzv = T.nz[nr.i], vn = this.vx * nxv + this.vz * nzv;
        this.x += nxv * over; this.z += nzv * over;
        if (vn * sgn < 0) { this.vx -= nxv * vn; this.vz -= nzv * vn; }
      } else {                                   // drove into the tall end: bounce back
        this.x = this.px; this.z = this.pz;
        this.knock = Math.hypot(this.vx, this.vz); this.vx *= -0.35; this.vz *= -0.35; this.wallHit = 0.3;
      }
      nr = nearest(T, this.x, this.z, this.idx, 30);
      ground = Math.min(groundAt(T, nr.s, nr.lat), this.y + 0.75);
    }
    // how fast the road itself rises or falls under the car (0 on flat ground)
    const lift = gapAt(T, nr.s) || gapAt(T, this.idx) ? 0 : Math.max(-16, Math.min(16, (roadY(T, nr.s) - roadY(T, this.idx)) / dt));
    this.idx = nr.s; this.lat = nr.lat;
    const prevY = this.y;
    this.vy -= PHYS.gravity * dt;
    const fallY = this.y + this.vy * dt;
    if (fallY > ground + 0.02) {
      this.y = fallY;
      if (!this.air && fallY > ground + 0.25) { this.air = true; this.airT = 0; }
      if (this.air) this.airT += dt;
    } else {
      const impact = lift - this.vy;
      this.y = ground;
      if (gapAt(T, nr.s)) {                                           // fell short of the far side
        if (this.wetT <= 0) { this.wetT = 1.3; this.knock = impact; this.flipT = this.spinT = this.boostT = 0; this.roll = 0; this.vx *= 0.35; this.vz *= 0.35; }
        this.air = false; this.vy = 0;
      } else if (this.air) {
        this.air = false; this.landed = 0.3; this.knock = impact; if (this.real) this.real.land(impact);
        const sp = Math.hypot(this.vx, this.vz);
        const slip = sp > 12 ? Math.abs(wrap(Math.atan2(this.vx, this.vz) - this.h)) : 0;
        if (this.flipT <= 0 && this.spinT <= 0 && (Math.abs(this.pitch) > S.tipAt || (slip > 0.9 && slip < 2.3))) this.flip();
        this.vy = (impact > 8 ? impact * 0.22 : 0) + lift;                     // a little bounce
      } else {
        this.vy = Math.max(Math.min(0, lift), Math.min(16, (ground - prevY) / dt));   // climbing a ramp builds up lift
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

    if (this.wetT > 0) { this.wetT -= dt; this.pitch += (0.3 - this.pitch) * Math.min(1, 5 * dt); if (this.wetT <= 0) { this.recover(); this.respawns++; } }

    // a boost strip on the road gives a short push
    if (T.cfg.pads && !this.air && !helpless) {
      const m = (((this.idx * T.spacing) % T.length) + T.length) % T.length;
      for (const p of T.cfg.pads) if (m > p.m && m < p.m + p.len && Math.abs(this.lat - p.lat) < p.hw + 0.8 && this.vx * T.tx[nr.i] + this.vz * T.tz[nr.i] > 2) { if (this.boostT <= 0) this.pushes++; this.boostT = Math.max(this.boostT, 0.55); }
    }

    const absLat = Math.abs(this.lat), kind = kindAt(T, this.idx);
    this.planks = kind === 1;
    this.offroad = !this.air && !kind && absLat > C.halfWidth + C.kerbWidth + 0.3;
    this.dirt = !this.offroad && isDirt(T, this.idx);

    this.lapOn();

    this.vf = this.vx * Math.sin(this.h) + this.vz * Math.cos(this.h);
    this.vl = this.vx * Math.cos(this.h) - this.vz * Math.sin(this.h);

    // Wrong way: pointing back down the track (even if stopped), or reversing along it for a while.
    // After a moment's grace the clock runs; if it reaches zero the car is put back facing the right way.
    if (!helpless && !this.air) {
      const along = this.vx * Math.sin(T.heading[nr.i]) + this.vz * Math.cos(T.heading[nr.i]);
      const back = Math.abs(wrap(this.h - T.heading[nr.i])) > 2.0 && along < 3, reversing = !back && along < -5;
      if (back || reversing) {
        this.wrongWay = Math.min(0.8, this.wrongWay + dt * (back ? 1 : 0.5));
        if (this.wrongOn) this.wrongLeft -= dt; else if (this.wrongWay >= 0.8) this.wrongOn = true;
        if (this.wrongLeft <= 0) { this.recover(); this.respawns++; }
      } else {
        this.wrongWay = Math.max(0, this.wrongWay - dt * 2);
        if (this.wrongWay === 0) { this.wrongOn = false; this.wrongLeft = PHYS.wrongWaySecs; }
      }
    }
  }

  // ---------- open floors (floor.js): no edges, only walls, furniture, people and gates ----------
  roam(dt, helpless) {
    const F = this.track.floor, S = this.spec;
    // --- real traffic: it does not stop for a toy. The knock is worked out from how fast the two meet, and a car that is
    // hit by the front of something is thrown clear to the side
    let squeezed = null;
    if (this.traffic && this.ghostT <= 0 && this.softT <= 0) for (let n = 0; n < 2; n++) {
      let hit = false;
      for (const e of [1.15, -1.15]) {
        const ox = Math.sin(this.h) * e, oz = Math.cos(this.h) * e, t = this.traffic.hit(this.x + ox, this.z + oz, 1.15, this.y); if (!t) continue;
        const c = t.car, meet = -((this.vx - c.vx) * t.nx + (this.vz - c.vz) * t.nz); hit = true; squeezed = c; this.x += t.nx * t.deep; this.z += t.nz * t.deep;
        this.vx -= c.vx; this.vz -= c.vz; this.push(t.nx, t.nz, ox, oz, S.flipAt); this.vx += c.vx; this.vz += c.vz;
        if (meet > 4) { this.crash++; this.who = c; if (Math.abs(t.front) > 0.6 && c.v > 3) { const side = (this.x - c.x) * c.cos - (this.z - c.z) * c.sin >= 0 ? 1 : -1, k = side * (8 + c.v * 0.4); this.vx += c.cos * k; this.vz -= c.sin * k; if (!this.air && !t.car.T.under) { this.vy = 5; this.air = true; this.airT = 0; } } }
      }
      if (!hit) break;
    }
    // --- walls and furniture, tested at the nose and at the tail
    for (let n = 0; n < 3; n++) {
      let hit = false;
      for (const e of [1.15, -1.15]) {
        const ox = Math.sin(this.h) * e, oz = Math.cos(this.h) * e, t = F.touch(this.x + ox, this.z + oz, 1.15, this.y);
        if (!t) continue;
        hit = true; this.x += t.nx * t.deep; this.z += t.nz * t.deep; this.push(t.nx, t.nz, ox, oz, S.flipAt);
      }
      if (!hit) break;
    }
    // squeezed between a wall and something that keeps coming: after a moment it passes over you
    if (squeezed) { const t = this.traffic.hit(this.x, this.z, 0.9, this.y); this.pinT = t && t.deep > 0.35 ? this.pinT + dt : Math.max(0, this.pinT - dt); if (this.pinT > 0.2) { this.pinT = 0; this.softT = 1.1; } } else this.pinT = Math.max(0, this.pinT - dt);
    // --- people: they step aside, and if you do touch one it is the car that comes off worse
    if (this.crowd && this.ghostT <= 0 && this.softT <= 0 && this.y < PERSON.tall) for (const p of this.crowd.people) {
      if (Math.abs(p.x - this.x) > 5 || Math.abs(p.z - this.z) > 5) continue;
      for (const e of [1.15, -1.15]) {
        const ox = Math.sin(this.h) * e, oz = Math.cos(this.h) * e, dx = this.x + ox - p.x, dz = this.z + oz - p.z, d = Math.hypot(dx, dz) || 0.01, R = 1.15 + PERSON.radius * p.size * (p.sit ? 0.8 : 1);
        if (d >= R) continue;
        const nx = dx / d, nz = dz / d, fast = -(this.vx * nx + this.vz * nz); this.x += nx * (R - d); this.z += nz * (R - d);
        this.push(nx, nz, ox, oz, S.flipAt + 2); if (fast > 4) { this.ouch++; this.who = p; }
        this.crowd.bump(p, -nx, -nz); break;
      }
    }
    // --- ramps, jumps and landings
    let ground = F.height(this.x, this.z);
    if (ground - this.y > 0.75) {                      // against the side or the tall end of a ramp
      this.x = this.px; this.z = this.pz; this.knock = Math.hypot(this.vx, this.vz); this.vx *= -0.35; this.vz *= -0.35; this.wallHit = 0.3;
      ground = Math.min(F.height(this.x, this.z), this.y + 0.75);
    }
    const prevY = this.y; this.vy -= PHYS.gravity * dt; const fallY = this.y + this.vy * dt;
    if (fallY > ground + 0.02) { this.y = fallY; if (!this.air && fallY > ground + 0.25) { this.air = true; this.airT = 0; } if (this.air) this.airT += dt; }
    else {
      const impact = -this.vy; this.y = ground;
      if (this.air) {
        this.air = false; this.landed = 0.3; this.knock = impact; if (this.real) this.real.land(impact);
        const sp = Math.hypot(this.vx, this.vz), slip = sp > 12 ? Math.abs(wrap(Math.atan2(this.vx, this.vz) - this.h)) : 0;
        if (this.flipT <= 0 && this.spinT <= 0 && (Math.abs(this.pitch) > S.tipAt || (slip > 0.9 && slip < 2.3))) this.flip();
        this.vy = impact > 8 ? impact * 0.22 : 0;
      } else this.vy = Math.max(0, Math.min(16, (ground - prevY) / dt));
    }
    if (!this.air) {
      const s = Math.sin(this.h) * 0.6, c = Math.cos(this.h) * 0.6, climb = Math.atan2(F.height(this.x + s, this.z + c) - F.height(this.x - s, this.z - c), 1.2);
      this.pitch += ((Math.abs(climb) < 0.6 ? -climb : this.pitch) - this.pitch) * Math.min(1, 14 * dt);
    }
    if (this.flipT > 0) {
      this.flipT -= dt; this.roll = this.flipDir * 2 * Math.PI * (1 - Math.max(0, this.flipT) / PHYS.flipTime);
      if (this.flipT <= 0) { this.flipT = 0; this.roll = 0; this.pitch = 0; this.h = F.way(this.gate, this.x, this.z); this.vx *= 0.3; this.vz *= 0.3; }
    }
    // --- what is under the wheels
    const q = this.air ? null : F.zone(this.x, this.z), on = SURFACES[q ? q.kind : F.base];
    this.hold = on.hold; this.slick = on.slick; this.rug = !!q && !!LOOSE[q.kind]; this.offroad = this.dirt = this.planks = false;
    if (q && (q.kind === 'belt' || q.kind === 'boost') && !helpless && this.vx * Math.sin(q.h) + this.vz * Math.cos(q.h) > 2) { if (this.boostT <= 0) this.pushes++; this.boostT = Math.max(this.boostT, 0.55); }
    this.vf = this.vx * Math.sin(this.h) + this.vz * Math.cos(this.h); this.vl = this.vx * Math.cos(this.h) - this.vz * Math.sin(this.h);
    this.passGates(); this.place();

    // --- wrong way. You may turn round and wander as you like, but not drive off: a good way further from the next
    // gate than you have been, and still going, starts the clock
    if (helpless || this.air) return;
    const left = F.away(this.gate, this.x, this.z); if (!this.best || left < this.best[0]) this.best = [left, this.x, this.z];
    const way = F.way(this.gate, this.x, this.z), going = this.vx * Math.sin(way) + this.vz * Math.cos(way), facing = Math.cos(this.h - way);
    if (left > this.best[0] + 60 && (going < -3 || (facing < -0.3 && going < 3))) {
      this.wrongWay = Math.min(0.8, this.wrongWay + dt); if (this.wrongOn) this.wrongLeft -= dt; else if (this.wrongWay >= 0.8) this.wrongOn = true;
      if (this.wrongLeft <= 0) { [, this.x, this.z] = this.best; this.recover(); this.respawns++; }
    } else { this.wrongWay = Math.max(0, this.wrongWay - dt * 2); if (this.wrongWay === 0) { this.wrongOn = false; this.wrongLeft = PHYS.wrongWaySecs; } }
  }

  // Bounce off something. nx, nz: away from it. ox, oz: where on the car it was touched
  push(nx, nz, ox, oz, flipAt) {
    const vn = -(this.vx * nx + this.vz * nz); if (vn <= 0) return;
    this.vx += nx * vn * 1.4; this.vz += nz * vn * 1.4; const k = Math.max(0.85, 1 - vn * 0.014); this.vx *= k; this.vz *= k;
    this.h += (nx * oz - nz * ox) * Math.min(vn, 16) * 0.012;                 // swings the car along the wall
    if (vn > 3) { this.wallHit = 0.3; this.knock = vn; }
    if (vn > flipAt) this.flip();
  }
  passGates() {
    const F = this.track.floor; if (!F.through(this.gate, this.px, this.pz, this.x, this.z)) return;
    if (this.gate === 0) this.lapN++;
    this.gate = (this.gate + 1) % F.gates.length; this.gateN++; this.best = null; this.wrongWay = 0; this.wrongOn = false; this.wrongLeft = PHYS.wrongWaySecs;
  }
  // how far round the lap the car is
  place() { const f = this.track.floor.share(this.gate, this.x, this.z); this.prog = this.lapN + f; this.idx = f * this.track.n; this.lastFrac = f; }

  // progress round the lap
  lapOn() {
    const frac = ((this.idx / this.track.n) % 1 + 1) % 1;
    let dp = frac - this.lastFrac;
    if (dp > 0.5) dp -= 1; else if (dp < -0.5) dp += 1;
    this.prog += dp;
    this.lastFrac = frac;
  }

  // Rocket Ride: the car flies along the track by itself; you can only lean to either side. It slows for tight
  // bends, and never lets go of you over a gap, or so close to one that you would land in it.
  fly(dt, steer) {
    const T = this.track, sp = T.spacing, F = T.floor;
    if (F) { if (this.offX === null) this.flyS = nearest(T, this.x, this.z, this.idx, Math.round(90 / sp)).s; this.idx = this.flyS; }
    const i0 = Math.round(this.idx);
    let bend = 0; for (let o = 0; o < 26; o += 3) bend = Math.max(bend, Math.abs(T.curv[(i0 + o) % T.n]));
    const ending = this.rocketT < 0.6, want = Math.min(PHYS.rocketSpeed, 2.7 / Math.max(bend, 1e-4), ending ? 44 : 1e9);
    this.flyV += Math.max(-110 * dt, Math.min(90 * dt, want - this.flyV));
    this.rocketT -= dt;
    if (this.rocketT <= 0 && T.gaps.length && (gapAt(T, this.idx) || toGap(T, this.idx) < 34 || toGap(T, this.idx) > T.length - 30)) this.rocketT = dt / 2;
    // over a street: stay up until there is a place to come down between the traffic
    if (F && this.traffic && this.rocketT < 1.15 && this.rocketT > 1.15 - dt * 1.5 && (this.heldT = this.heldT || 0) < 3) { const go = this.flyV / sp; let clear = true; for (const t of [0.45, 0.8, 1.15, 1.6]) { const p = trackPoint(T, this.idx + go * t, this.lat); if (this.traffic.room(p.x, p.z, 9, t) < 8) clear = false; } if (!clear) { this.rocketT = 1.15; this.heldT += dt; } else this.heldT = 0; }
    this.steer += (steer - this.steer) * Math.min(1, 8 * dt);
    this.lat += (-this.lat * 1.6 + this.steer * 9) * dt; this.lat = Math.max(-5.5, Math.min(5.5, this.lat));
    this.idx = (this.idx + this.flyV * dt / sp) % T.n;
    const p = trackPoint(T, this.idx, this.lat), q = trackPoint(T, this.idx + 6 / sp, this.lat);
    if (this.offX === null) { this.offX = this.x - p.x; this.offZ = this.z - p.z; }        // ease from where the car was onto the path
    const ease = Math.exp(-7 * dt); this.offX *= ease; this.offZ *= ease; this.x = p.x + this.offX; this.z = p.z + this.offZ;
    this.h += wrap(Math.atan2(q.x - p.x, q.z - p.z) - this.h) * Math.min(1, 9 * dt);
    const floor = gapAt(T, this.idx) ? roadY(T, this.idx) : groundAt(T, this.idx, this.lat);
    this.y += (Math.max(roadY(T, this.idx), roadY(T, this.idx + 12 / sp)) + (F ? (this.rocketT > 1.1 ? F.plan.rocketHigh || PHYS.rocketHigh : 0.8) : PHYS.rocketHeight) - this.y) * Math.min(1, 5 * dt); this.y = Math.max(this.y, floor + (this.rocketT < PHYS.rocketSecs - 0.4 ? 0.8 : 0.1));
    this.vx = Math.sin(this.h) * this.flyV; this.vz = Math.cos(this.h) * this.flyV; this.vf = this.flyV; this.vl = this.vy = 0;
    this.pitch += (-0.08 - this.pitch) * Math.min(1, 6 * dt); this.roll += ((ending ? 0 : -this.steer * 0.4) - this.roll) * Math.min(1, 8 * dt);
    this.air = true; this.airT = 0.5; this.offroad = this.sliding = false; this.dirt = false; this.planks = kindAt(T, this.idx) === 1; this.wheelspin = 0;
    this.wrongWay = 0; this.wrongOn = false; this.wrongLeft = PHYS.wrongWaySecs;
    if (F) { this.flyS = this.idx; this.passGates(); this.place(); this.idx = this.flyS; } else this.lapOn();
    if (this.rocketT <= 0) { this.rocketT = 0; this.roll = 0; if (F) { this.lat = 0; this.place(); } }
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
        const m = o.m || 1, give = m / (m + this.spec.mass);          // the lighter car gives way
        this.x += bnx * best * give; this.z += bnz * best * give;
        const rvn = (this.vx - oSin * o.v) * bnx + (this.vz - oCos * o.v) * bnz;
        if (rvn < 0) { this.vx -= bnx * rvn * 1.5 * give; this.vz -= bnz * rvn * 1.5 * give; this.bump = 0.25; this.knock = -rvn * give * 2; }
      }
    }
  }
}
