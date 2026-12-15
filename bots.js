// Computer-driven racers. They run inside the server with the same physics as the players,
// pick up crates and use items, so there is always someone to race.
import { gridSlot, autopilot, nearest } from './public/js/trackcore.js';
import { CARS, carAt } from './public/js/cars.js';
import { CarSim } from './public/js/physics.js';
import { RULES, crateAt, touches } from './public/js/items.js';

const NAMES = ['Sprocket', 'Biscuit', 'Wobble', 'Nettle', 'Pickle', 'Gizmo', 'Tumble'];
const STEP = 1 / 60;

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
  Object.assign(bot, { simT: 1, lane: (Math.random() - 0.5) * 6, laneT: 0, lapsDone: 0, lapStart: 0, best: null, useAt: 0, stuckT: 0, startDelay: 0.1 + Math.random() * 0.4 });
}

export const botState = b => {
  const s = b.sim;
  return [s.x, s.z, s.h, s.vf, s.steer, s.prog, b.simT, s.y, s.pitch, s.roll, s.flags()];
};

// api: { track, crates, now, startedAt, laps, up(i), ents, others(bot), takeCrate(bot, i), hit(bot, ent), use(bot), finish(bot, time, best) }
export function tickBot(bot, dt, api) {
  const s = bot.sim, { track, crates } = api;
  if (bot.startDelay > 0) { bot.startDelay -= dt; bot.simT += dt * 1000; return; }
  const others = api.others(bot);
  const around = others.map(o => {                                    // distance along the track, + is ahead
    let d = nearest(track, o.x, o.z).s - s.idx;
    d = ((d % track.n) + track.n) % track.n; if (d > track.n / 2) d -= track.n;
    return { o, d: d * track.spacing };
  });

  // --- choose a lane: towards a crate when empty-handed, away from puddles, round slower cars
  bot.laneT -= dt;
  if (bot.laneT <= 0) {
    bot.laneT = 0.35 + Math.random() * 0.3;
    if (Math.random() < 0.12) bot.lane = (Math.random() - 0.5) * 6;
    const ahead = sIdx => { const d = (((sIdx - s.idx) % track.n) + track.n) % track.n; return d * track.spacing; };
    if (!bot.item) {
      let best = 60;
      for (const c of crates) if (api.up(c.i)) { const d = ahead(c.s) + Math.abs(c.lat - s.lat) * 1.5; if (d > 5 && d < best) { best = d; bot.lane = c.lat; } }
    }
    for (const e of api.ents) if (e.kind === 'grease') {
      const n = nearest(track, e.x, e.z), d = ahead(n.s);
      if (d < 45 && Math.abs(n.lat - bot.lane) < 3.4 && Math.random() < bot.skill) bot.lane = n.lat > 0 ? n.lat - 4.5 : n.lat + 4.5;
    }
    for (const a of around) if (a.d > 2 && a.d < 14 && a.o.v < s.vf - 1) {
      const l = nearest(track, a.o.x, a.o.z).lat;
      if (Math.abs(l - bot.lane) < 2.4) bot.lane = l > 0 ? l - 3.4 : l + 3.4;
    }
    bot.lane = Math.max(-5, Math.min(5, bot.lane));
  }

  const inp = autopilot(track, s.idx, s.x, s.z, s.h, s.vf, bot.finished ? 0.4 : bot.skill, bot.lane, s.spec.ai);
  if (bot.finished && s.vf > 16 && !inp.jump) inp.throttle = 0;
  if (s.air) { inp.throttle = 1; inp.brake = 0; inp.steer = 0; }

  const steps = Math.round(dt / STEP);
  for (let i = 0; i < steps; i++) {
    s.step(STEP, inp, others);
    if (bot.finished) continue;
    const c = bot.item ? -1 : crateAt(crates, api.up, s.x, s.z, s.y);
    if (c >= 0) { api.takeCrate(bot, c); bot.useAt = api.now + 800 + Math.random() * 2500; }
    for (const e of [...api.ents]) if (touches(e, bot.id, s.x, s.z, s.y)) api.hit(bot, e);
  }
  bot.simT += dt * 1000;

  // --- stuck against something: pick the car up and put it back
  bot.stuckT = Math.abs(s.vf) < 2 && s.flipT <= 0 && s.stallT <= 0 && s.spinT <= 0 ? bot.stuckT + dt : 0;
  if (bot.stuckT > 1.5) { s.recover(); bot.stuckT = 0; }

  // --- use the item when it makes sense, or anyway after a while
  if (bot.item && !bot.finished && api.now > bot.useAt) {
    const near = (a, b) => around.some(e => e.d > a && e.d < b);
    const straight = Math.abs(track.curv[Math.round(s.idx + 25) % track.n]) < 1 / 90;
    const threat = api.ents.some(e => e.kind === 'dart' && e.owner !== bot.id);
    const want = { turbo: straight, grease: near(-35, -4), dart: near(8, 90), jammer: true, pulse: near(-RULES.pulseRadius, RULES.pulseRadius), bubble: threat }[bot.item];
    if (want || api.now > bot.useAt + 7000) api.use(bot);
  }

  if (!bot.finished && Math.floor(s.prog) > bot.lapsDone) {
    bot.lapsDone = Math.floor(s.prog);
    const t = api.now - api.startedAt, lap = t - bot.lapStart; bot.lapStart = t;
    if (bot.best === null || lap < bot.best) bot.best = lap;
    if (bot.lapsDone >= api.laps) api.finish(bot, t, bot.best);
  }
}
