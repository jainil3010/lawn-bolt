// Test bot: joins a room as an extra player and drives the circuit with the same
// physics and autopilot as the game. Handy for trying multiplayer on one device.
//   node tools/bot.js ROOM [name] [skill 0.4-0.95] [url]
//   add --host to make the bot create/start the race itself
import WebSocket from 'ws';
import { gridSlot, autopilot } from '../public/js/trackcore.js';
import { trackFor } from '../public/js/maps.js';
import { CARS, carAt } from '../public/js/cars.js';
import { CarSim } from '../public/js/physics.js';

const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const flags = new Set(process.argv.slice(2).filter(a => a.startsWith('--')));
const room = (args[0] || '').toUpperCase();
const name = args[1] || 'Bot';
const skill = Number(args[2]) || 0.7;
const url = args[3] || 'ws://localhost:3000';

let track = trackFor(0), sim = null;
const ws = new WebSocket(url);
let id = null, state = 'lobby', laps = 3, goAt = 0, lapsDone = 0, lapStart = 0, best = null, timer = null, isHost = false;
const lane = (Math.random() - 0.5) * 5;
const log = (...a) => console.log(`[${name}]`, ...a);

const colorFlag = [...flags].find(f => f.startsWith('--color='));       // --color=0..7, otherwise random
const carFlag = [...flags].find(f => f.startsWith('--car='));           // --car=0..3, otherwise random
const car = carFlag ? Number(carFlag.split('=')[1]) : Math.floor(Math.random() * CARS.length);
const color = colorFlag ? Number(colorFlag.split('=')[1]) : Math.floor(Math.random() * 8);
ws.on('open', () => ws.send(JSON.stringify({ t: 'join', room, name, color, car })));
ws.on('close', () => { log('disconnected'); process.exit(0); });
ws.on('error', e => { log('error', e.message); process.exit(1); });
ws.on('message', data => {
  const m = JSON.parse(data.toString());
  if (m.t === 'welcome') id = m.id;
  else if (m.t === 'room') {
    isHost = m.host === id;
    if (state === 'lobby' && m.state === 'lobby') log(`in room ${m.code} with ${m.players.length} player(s)`);
    if (m.state === 'lobby') { state = 'lobby'; if (flags.has('--host') && isHost) setTimeout(() => ws.send(JSON.stringify({ t: 'start' })), 1500); }
  } else if (m.t === 'countdown') {
    const slot = m.grid.indexOf(id);
    if (slot < 0) return;
    track = trackFor(m.map); sim = new CarSim(track, carAt(car).spec);
    const g = gridSlot(track, slot);
    sim.reset(g.x, g.z, g.h);
    laps = m.laps; lapsDone = 0; best = null; state = 'countdown';
    log('countdown, grid slot', slot + 1);
  } else if (m.t === 'go') {
    state = 'racing'; goAt = Date.now(); lapStart = goAt;
    log('go');
  } else if (m.t === 'results') {
    if (m.done) { log('results:', m.list.map(r => `${r.place}. ${r.name} ${r.time === null ? 'DNF' : (r.time / 1000).toFixed(2) + 's'}`).join(' | ')); }
  }
});

let last = Date.now(), acc = 0, simT = 1;
timer = setInterval(() => {
  const now = Date.now();
  acc += Math.min(0.1, (now - last) / 1000); last = now;
  while (acc >= 1 / 60) {
    acc -= 1 / 60;
    if (state === 'racing' || state === 'finished') {
      const inp = autopilot(track, sim.idx, sim.x, sim.z, sim.h, sim.vf, state === 'finished' ? 0.45 : skill, lane, sim.spec.ai);
      if (state === 'finished' && sim.vf > 22) inp.throttle = 0;
      sim.step(1 / 60, inp, null);
      simT += 1000 / 60;
      if (state === 'racing' && Math.floor(sim.prog) > lapsDone) {
        lapsDone = Math.floor(sim.prog);
        const lt = now - lapStart; lapStart = now;
        if (best === null || lt < best) best = lt;
        log(`lap ${lapsDone} in ${(lt / 1000).toFixed(2)}s`);
        if (lapsDone >= laps) { state = 'finished'; ws.send(JSON.stringify({ t: 'finish', time: now - goAt, best })); }
      }
    }
  }
  if (state !== 'lobby' && sim && ws.readyState === 1) {
    ws.send(JSON.stringify({ t: 's', d: [+sim.x.toFixed(2), +sim.z.toFixed(2), +sim.h.toFixed(3), +sim.vf.toFixed(2), +sim.steer.toFixed(2), +sim.prog.toFixed(5), Math.round(simT), +sim.y.toFixed(2), +sim.pitch.toFixed(2), +sim.roll.toFixed(2), sim.flags()] }));
  }
}, 50);
