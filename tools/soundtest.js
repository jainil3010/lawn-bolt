// Checks every sound in public/js/soundbank.js: level, clipping, silence, and that loops close without a click.
//   node tools/soundtest.js            table of all sounds
//   node tools/soundtest.js wav        also writes them to sounds/*.wav so you can listen
import fs from 'node:fs';
import { SOUNDS, sound } from '../public/js/soundbank.js';

const wav = process.argv[2] === 'wav';
if (wav) fs.mkdirSync('sounds', { recursive: true });
// spectral centre of gravity in Hz, from a few short windows
function bright(x, rate) {
  const N = 1024; let num = 0, den = 0;
  for (let w = 0; w < 4; w++) { const o = Math.floor(w / 4 * Math.max(0, x.length - N)); for (let k = 1; k < N / 2; k += 2) { let re = 0, im = 0; for (let i = 0; i < N; i++) { const v = (x[o + i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)), a = 2 * Math.PI * k * i / N; re += v * Math.cos(a); im += v * Math.sin(a); } const p = re * re + im * im; num += p * k * rate / N; den += p; } }
  return num / (den || 1);
}
let bad = 0, total = 0;
for (const name of SOUNDS) {
  const t0 = performance.now(), { rate, data } = sound(name), ms = performance.now() - t0, x = data[0]; total += ms;
  let peak = 0, sq = 0, dc = 0, jump = 0; for (let i = 0; i < x.length; i++) { const v = x[i]; peak = Math.max(peak, Math.abs(v)); sq += v * v; dc += v; if (i) jump = Math.max(jump, Math.abs(v - x[i - 1])); }
  const rms = Math.sqrt(sq / x.length), loop = !name.startsWith('!') && !name.startsWith('room'), seam = Math.abs(x[0] - x[x.length - 1]), faults = [];
  if (!Number.isFinite(peak + rms)) faults.push('NOT A NUMBER'); if (peak > 1) faults.push('CLIPS'); if (rms < 0.005) faults.push('SILENT'); if (Math.abs(dc / x.length) > 0.02) faults.push('OFF CENTRE'); if (loop && seam > jump * 1.05) faults.push('CLICK IN LOOP');
  if (!loop && name[0] === '!' && Math.abs(x[x.length - 1]) > 0.02) faults.push('CUT OFF'); if (faults.length) bad++;
  console.log(name.padEnd(16), (x.length / rate).toFixed(2).padStart(6) + ' s', 'level', rms.toFixed(3), 'peak', peak.toFixed(2), 'centre', String(Math.round(bright(x, rate))).padStart(5) + ' Hz', ms.toFixed(0).padStart(4) + ' ms', faults.join(', '));
  if (wav) { const ch = data.length, b = Buffer.alloc(44 + x.length * 2 * ch); b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2 * ch, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(ch, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2 * ch, 28); b.writeUInt16LE(2 * ch, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2 * ch, 40); for (let i = 0; i < x.length; i++) for (let c = 0; c < ch; c++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, data[c][i])) * 32767), 44 + (i * ch + c) * 2); fs.writeFileSync(`sounds/${name.replace('!', '')}.wav`, b); }
}
console.log(`\n${SOUNDS.length} sounds, ${bad} with faults, made in ${Math.round(total)} ms`); process.exit(bad ? 1 : 0);
