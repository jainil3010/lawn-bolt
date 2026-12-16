// Steering by turning the phone like a steering wheel. Browsers give the tilt sensor only to secure (https) pages, and
// iPhones ask the player first, from inside a tap.
const DEG = Math.PI / 180, DEAD = 1.5;                       // degrees round straight ahead that do nothing
export const REACH = { gentle: 38, normal: 27, quick: 18 };   // how far to turn for full lock, in degrees

// How far the right-hand edge of the screen points down, in degrees. beta and gamma are what the browser reports, angle is
// how the picture is turned. It uses the direction of "up", so it works with the phone upright, flat, or anything between.
export function rollOf(beta, gamma, angle) {
  const b = beta * DEG, g = gamma * DEG, a = angle * DEG, x = -Math.cos(b) * Math.sin(g), y = Math.sin(b);
  // nobody plays with the picture upside down: if that is what it looks like, the phone reported the other sideways
  const flip = x * Math.sin(a) + y * Math.cos(a) < -0.25 ? -1 : 1;
  return -flip * Math.asin(Math.max(-1, Math.min(1, x * Math.cos(a) - y * Math.sin(a)))) / DEG;
}
// degrees to steering: left is +1, right is -1
export function steerOf(roll, reach) {
  const k = Math.min(1, Math.max(0, (Math.abs(roll) - DEAD) / (reach - DEAD)));
  return -Math.sign(roll) * k ** 1.2 || 0;
}
const turned = () => (typeof screen !== 'undefined' && screen.orientation && typeof screen.orientation.angle === 'number' ? screen.orientation.angle : window.orientation || 0);

export class Tilt {
  constructor() {
    this.on = false; this.live = false;      // on: the player wants it. live: the phone is really sending
    this.reach = REACH.normal; this.zero = 0; this.roll = 0; this.raw = 0; this.at = 0; this.past = [];
    this.take = e => {
      if (e.beta === null || e.gamma === null || e.beta === undefined) return;       // a computer without the sensor says null
      this.raw = rollOf(e.beta, e.gamma, turned()); const now = performance.now(), dt = this.at ? (now - this.at) / 1000 : 1; this.at = now;
      this.past.push([now, this.raw]); while (this.past.length > 1 && now - this.past[0][0] > 1000) this.past.shift();
      this.roll += (this.raw - this.roll) * (1 - Math.exp(-dt / 0.035)); this.live = true;          // takes the shake out of a hand
    };
  }
  static secure() { return window.isSecureContext !== false; }
  // Turn it on. Call this from a tap. Gives back '' when it works, or why it does not: 'secure', 'denied' or 'none'
  async start() {
    if (!Tilt.secure()) return 'secure';
    const D = window.DeviceOrientationEvent; if (!D) return 'none';
    // whatever the answer, listen for a moment: some phones send the sensor without having to ask
    let no = false; if (typeof D.requestPermission === 'function') { try { no = await D.requestPermission() !== 'granted'; } catch { no = true; } }
    window.removeEventListener('deviceorientation', this.take); window.addEventListener('deviceorientation', this.take); this.on = true;
    for (let i = 0; i < 20 && !this.live; i++) await new Promise(ok => setTimeout(ok, 75));
    if (this.live) return '';
    this.stop(); return no ? 'denied' : 'none';
  }
  stop() { window.removeEventListener('deviceorientation', this.take); this.on = this.live = false; this.zero = this.roll = this.at = 0; this.past = []; }
  // The way the phone is held now becomes straight ahead (within reason: a player may already be turning)
  centre(most = 15) {
    if (!this.live) return; const l = this.past.filter(p => this.at - p[0] < 600).map(p => p[1]).sort((a, b) => a - b), m = l.length ? l[l.length >> 1] : this.raw;
    this.zero = Math.max(-most, Math.min(most, m));
  }
  get steer() { return this.live ? steerOf(this.roll - this.zero, this.reach) : 0; }
}
