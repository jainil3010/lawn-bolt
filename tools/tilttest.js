// Checks the sums behind tilt steering:  node tools/tilttest.js
// A phone is held sideways, leaned back by some amount, and turned like a wheel. What the browser would report is worked
// out from that, and the game must get the turn back, whichever way round the phone is.
import { rollOf, steerOf, REACH } from '../public/js/tilt.js';
const D = Math.PI / 180; let n = 0, bad = 0; const ok = (c, t) => { n++; if (!c) { bad++; console.log('FAULT', t); } };
// "up" seen from the screen: right x, top y, out of the glass z. lean 0: flat on a table, 90: upright
const upOnScreen = (lean, turn) => { const l = lean * D, t = turn * D; return [-Math.sin(t) * Math.sin(l), Math.cos(t) * Math.sin(l), Math.cos(l)]; };
for (const angle of [0, 90, 180, 270, -90]) for (let lean = 25; lean <= 90; lean += 5) for (let turn = -60; turn <= 60; turn += 5) {
  const [sx, sy, z] = upOnScreen(lean, turn), a = angle * D, x = sx * Math.cos(a) + sy * Math.sin(a), y = -sx * Math.sin(a) + sy * Math.cos(a);
  // beta and gamma as the W3C text defines them: up = (-cos b sin g, sin b, cos b cos g), with gamma between -90 and 90
  let beta = Math.atan2(y, z), gamma = Math.atan2(-x, Math.hypot(y, z)); { const s = Math.asin(Math.max(-1, Math.min(1, y))); beta = z >= 0 ? s : Math.PI - s; gamma = Math.atan2(-x / (Math.cos(beta) || 1e-9), z / (Math.cos(beta) || 1e-9)); if (Math.abs(Math.cos(beta)) < 1e-9) gamma = 0; }
  const r = rollOf(beta / D, gamma / D, angle), want = Math.asin(Math.sin(turn * D) * Math.sin(lean * D)) / D;
  if (lean >= 35) { const w = rollOf(beta / D, gamma / D, angle + 180); ok(Math.abs(w - want) < 0.01, `wrong way round reported, angle ${angle} lean ${lean} turn ${turn}: ${w.toFixed(2)} instead of ${want.toFixed(2)}`); }
  ok(Math.abs(r - want) < 0.01, `angle ${angle} lean ${lean} turn ${turn}: ${r.toFixed(2)} instead of ${want.toFixed(2)}`);
}
for (const [k, reach] of Object.entries(REACH)) {
  ok(steerOf(0, reach) === 0 && steerOf(1.4, reach) === 0, k + ' straight'); ok(steerOf(reach, reach) === -1 && steerOf(-reach - 20, reach) === 1, k + ' full lock: right edge down goes right');
  let last = 2; for (let r = -60; r <= 60; r++) { const s = steerOf(r, reach); ok(s <= last && Math.abs(s) <= 1, k + ' smooth ' + r); last = s; }
}
console.log(bad ? `${bad} of ${n} wrong` : `all ${n} checks passed`); process.exit(bad ? 1 : 0);
