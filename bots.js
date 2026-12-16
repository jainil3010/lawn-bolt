// Computer-driven racers. They run inside the server with the same physics as the players,
// pick up crates and use items, so there is always someone to race.
import { gridSlot, autopilot, nearest } from './public/js/trackcore.js';
import { CARS, carAt } from './public/js/cars.js';
import { CarSim } from './public/js/physics.js';
import { RULES, ahead as gapTo, crateAt, touches, lapSpot } from './public/js/items.js';
import { floorpilot } from './public/js/floor.js';

const NAMES = ['Sprocket', 'Biscuit', 'Wobble', 'Nettle', 'Pickle', 'Gizmo', 'Tumble'];
const STEP = 1 / 60;
const DODGE = { grease: 4.5, fake: 4.5, balloon: 4.8, marbles: 6.6 };      // how far to one side to pass each trap

// cars: how many of each car are already in the room, so the computer drivers bring a mix
export function makeBot(id, taken, colors, cars) {
  const name = NAMES.find(n => !taken.has(n)) || 'Bot ' + id;
  const free = [0, 1, 2, 3, 4, 5, 6, 7].filter(c => !colors.has(c));
  const least = Math.min(...CARS.map((_, i) => cars[i] || 0)), pick = CARS.map((_, i) => i).filter(i => (cars[i] || 0) === least);
  return {
    id, bot: true, car: pick[Math.floor(Math.random() * pick.length)], name, color: free.length ? free[Math.floor(Math.random() * free.length)] : id % 8,
    ws: { readyState: 3, send() {} }, racing: false, finished: false, s: null,
    sim: null, skill: 0.55 + Math.random() * 0.25,
  };
}

export function gridBot(bot, slot, track) {
  const g = gridSlot(track, slot);
  bot.sim = new CarSim(track, carAt(bot.car).spec);
  bot.sim.reset(g.x, g.z, g.h);
  Object.assign(bot, { simT: 1, lane: (Math.random() - 0.5) * 6, laneT: 0, lapsDone: 0, lapStart: 0, best: null, useAt: 0, stuckT: 0, startDelay: 0.1 + Math.random() * 0.4, skipLap: false, seen: new Map(), mem: {}, aim: null, shy: true, shyGate: -1 });
}

// On an open floor: keep a side of the way, go for a crate when empty-handed, and steer round traps.
function steerOnFloor(bot, api, around, bomb) {
  const s = bot.sim, F = api.track.floor, fx = Math.sin(s.h), fz = Math.cos(s.h), front = q => (q.x - s.x) * fx + (q.z - s.z) * fz;
  if (s.gateN !== bot.shyGate) { bot.shyGate = s.gateN; bot.shy = Math.random() > 0.4; }          // at each gate: through the shop this time, or round it?
  if (bot.laneT > 0) return;
  bot.laneT = 0.35 + Math.random() * 0.3; bot.aim = null; if (Math.random() < 0.1) bot.lane = (Math.random() - 0.5) * 22;
  let best = 62;
  if (!bot.item) for (const c of api.crates) if (api.up(c.i)) { const r = Math.hypot(c.x - s.x, c.z - s.z), f = front(c); if (f > 4 && r < best && f / r > 0.72 && F.ray(s.x, s.z, c.x, c.z, 1.6) >= 1) { best = r; bot.aim = [c.x, c.z]; } }
  if (bomb) {                                        // the bomb is on us: go for the nearest car in front
    const far = o => Math.hypot(o.x - s.x, o.z - s.z), prey = around.map(a => a.o).filter(o => front(o) > 0).sort((a, b) => far(a) - far(b))[0]; if (prey && far(prey) < 50) bot.aim = [prey.x, prey.z];
  }
  const spotted = e => { if (!bot.seen.has(e.eid)) bot.seen.set(e.eid, Math.random() < (e.kind === 'fake' ? bot.skill * 0.7 : bot.skill)); return bot.seen.get(e.eid); };
  bot.mem.traps = api.ents.filter(e => DODGE[e.kind] && e.down !== false && spotted(e)).map(e => ({ x: e.x, z: e.z, vx: 0, vz: 0, clear: e.half ? e.half + 1.5 : DODGE[e.kind] }));
}

export const botState = b => {
  const s = b.sim;
  return [s.x, s.z, s.h, s.vf, s.steer, s.prog, b.simT, s.y, s.pitch, s.roll, s.flags()];
};

// api: { track, crates, now, startedAt, laps, up(i), ents, others(bot), takeCrate(bot, i), hit(bot, ent), use(bot), finish(bot, time, best), leads(bot), isNext(bot, metres) }
export function tickBot(bot, dt, api) {
  const s = bot.sim, { track, crates } = api;
  if (bot.startDelay > 0) { bot.startDelay -= dt; bot.simT += dt * 1000; return; }
  const others = api.others(bot);
  const around = others.map(o => {                                    // distance along the track, + is ahead
    let d = (track.floor ? lapSpot(track, o.p) : nearest(track, o.x, o.z).s) - s.idx;
    d = ((d % track.n) + track.n) % track.n; if (d > track.n / 2) d -= track.n;
    return { o, d: d * track.spacing };
  });

  const bomb = api.ents.some(e => e.kind === 'bomb' && e.on === bot.id);

  // --- choose a lane: towards a crate when empty-handed, away from puddles, round slower cars
  bot.laneT -= dt;
  if (track.floor) steerOnFloor(bot, api, around, bomb);
  else if (bot.laneT <= 0) {
    bot.laneT = 0.35 + Math.random() * 0.3;
    if (Math.random() < 0.12) bot.lane = (Math.random() - 0.5) * 6;
    const ahead = sIdx => { const d = (((sIdx - s.idx) % track.n) + track.n) % track.n; return d * track.spacing; };
    if (!bot.item) {
      let best = 60;
      for (const c of crates) if (api.up(c.i)) { const d = ahead(c.s) + Math.abs(c.lat - s.lat) * 1.5; if (d > 5 && d < best) { best = d; bot.lane = c.lat; } }
    }
    for (const e of api.ents) if (DODGE[e.kind] && (e.down !== false)) {
      const n = nearest(track, e.x, e.z, e.s ?? -1), d = ahead(n.s), clear = DODGE[e.kind];
      if (d > 45 || Math.abs(n.lat - bot.lane) > clear - 1) continue;
      if (!bot.seen.has(e.eid)) bot.seen.set(e.eid, Math.random() < (e.kind === 'fake' ? bot.skill * 0.7 : bot.skill));       // each trap is spotted or missed once
      if (bot.seen.get(e.eid)) bot.lane = n.lat > 0 ? n.lat - clear : n.lat + clear;
    }
    if (bomb) {                     // the bomb is on us: go for the nearest car in front
      const prey = around.filter(a => a.d > 0 && a.d < 45).sort((a, b) => a.d - b.d)[0]; if (prey) bot.lane = nearest(track, prey.o.x, prey.o.z).lat;
    }
    if (!bomb) for (const a of around) if (a.d > 2 && a.d < 14 && a.o.v < s.vf - 1) {
      const l = nearest(track, a.o.x, a.o.z).lat;
      if (Math.abs(l - bot.lane) < 2.4) bot.lane = l > 0 ? l - 3.4 : l + 3.4;
    }
    bot.lane = Math.max(-5, Math.min(5, bot.lane));
  }

  const inp = track.floor ? floorpilot(track, s, { skill: bot.finished ? 0.4 : bot.skill, lane: bot.lane, shy: bot.shy, ai: s.spec.ai, crowd: api.crowd, traffic: api.traffic, mem: bot.mem, aim: bot.aim, dt })
    : autopilot(track, s.idx, s.x, s.z, s.h, s.vf, bot.finished ? 0.4 : bot.skill, bot.lane, s.spec.ai);
  s.crowd = api.crowd; s.traffic = api.traffic;
  if (bot.finished && s.vf > 16 && !inp.jump) inp.throttle = 0;
  if (s.air) { inp.throttle = 1; inp.brake = 0; inp.steer = 0; }

  const steps = Math.round(dt / STEP);
  for (let i = 0; i < steps; i++) {
    s.step(STEP, inp, others);
    if (bot.finished) continue;
    const c = bot.item ? -1 : crateAt(crates, api.up, s.x, s.z, s.y);
    if (c >= 0) { api.takeCrate(bot, c); bot.useAt = api.now + 800 + Math.random() * 2500; }
    if (s.ghostT <= 0 && s.rocketT <= 0) for (const e of [...api.ents]) if (touches(e, bot.id, s.x, s.z, s.y)) api.hit(bot, e);
  }
  bot.simT += dt * 1000;

  // --- stuck against something: pick the car up and put it back
  bot.stuckT = Math.abs(s.vf) < 2 && s.flipT <= 0 && s.stallT <= 0 && s.spinT <= 0 ? bot.stuckT + dt : 0;
  if (bot.stuckT > 1.5) { s.recover(); bot.stuckT = 0; }

  // --- use the item when it makes sense, or anyway after a while
  if (bot.item && !bot.finished && api.now > bot.useAt) {
    const near = (a, b) => around.some(e => e.d > a && e.d < b);
    const straight = track.floor ? !bot.mem.slow : Math.abs(track.curv[Math.round(s.idx + 25) % track.n]) < 1 / 90;
    const threat = bomb || api.ents.some(e => (e.kind === 'dart' && e.owner !== bot.id) || (e.kind === 'drone' && e.target === bot.id && e.hover > 0) || (e.kind === 'ball' && Math.abs(gapTo(track, s.idx, e.s)) < 25));
    const trap = api.ents.some(e => DODGE[e.kind] && e.down !== false && e.owner !== bot.id && Math.hypot(e.x - s.x, e.z - s.z) < 16 && (e.x - s.x) * Math.sin(s.h) + (e.z - s.z) * Math.cos(s.h) > 4);
    const behind = near(-40, -4);
    const want = {
      turbo: straight, triple: straight, spring: trap, rocket: true, grease: behind, marbles: behind, fake: behind, dart: near(8, 90), ball: near(6, 60), balloon: near(10, 65),
      bomb: !bomb && near(-40, 60), drone: !api.leads(bot), cut: !api.leads(bot), jammer: true, pulse: near(-RULES.pulseRadius, RULES.pulseRadius), swap: api.isNext(bot, 12), ghost: threat || near(-12, 12), bubble: threat,
    }[bot.item];
    if (want || api.now > bot.useAt + 7000) { api.use(bot); bot.useAt = api.now + (bot.item ? 700 + Math.random() * 1300 : 0); }
  }

  if (!bot.finished && Math.floor(s.prog) > bot.lapsDone) {
    bot.lapsDone = Math.floor(s.prog);
    const t = api.now - api.startedAt, lap = t - bot.lapStart; bot.lapStart = t;
    if (!bot.skipLap && (bot.best === null || lap < bot.best)) bot.best = lap;      // a lap cut short by a swap is not a record
    bot.skipLap = false;
    if (bot.lapsDone >= api.laps) api.finish(bot, t, bot.best);
  }
}
