// Lawn Bolt - game server.
// One Node process: serves the game files over HTTP and runs the race rooms over
// WebSockets on the same port. Start with:  npm start
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { makeBot, gridBot, botState, tickBot } from './bots.js';
import { ITEMS, SELF, RULES, rollItem, makeEnt, stepEnt, aimBalloon, bumping, lapSpot, cratePositions } from './public/js/items.js';
import { carAt, clampCar } from './public/js/cars.js';
import { clampMap, trackFor } from './public/js/maps.js';
import { nearest, gapAt } from './public/js/trackcore.js';
import { Crowd } from './public/js/crowd.js';
import { Traffic } from './public/js/traffic.js';
import { openTunnel } from './tunnel.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const ASSETS = path.join(PUBLIC, 'assets') + path.sep;
const THREE_DIR = path.join(ROOT, 'node_modules', 'three');
const BASE_PORT = Number(process.env.PORT) || 3000;
const MAX_PLAYERS = 8;
const COUNTDOWN_MS = 4000;
const FINISH_GRACE_MS = 60000;   // after the first finisher, the rest get this long
const BOTS_GRACE_MS = 12000;     // once every person has finished, the computer drivers get this long
const TICK_MS = 50;
// limits that matter once the game is reachable from the internet
const MAX_ROOMS = 50;
const MAX_CLIENTS = 200;
const MAX_MSGS_PER_SEC = 80;     // a player sends about 20 a second
const TESTING = process.env.LB_TEST === '1';      // only for tools/: lets a test hand out chosen items

// The public https link, once somebody asked for it; shown in the lobby instead of the Wi-Fi link.
// LINK: '' (none), 'opening', 'open', or why it failed: 'missing', 'slow', 'closed'
let PUBLIC_URL = '', LINK = '', tunnel = null;
const tellRooms = () => { for (const room of rooms.values()) broadcast(room, roomInfo(room)); };
export function openLink(tell = () => {}) {
  if (tunnel) return;
  LINK = 'opening'; tellRooms();
  tunnel = openTunnel(PORT, url => { PUBLIC_URL = url; LINK = 'open'; tellRooms(); tell(url); }, why => { tunnel = null; PUBLIC_URL = ''; LINK = why; tellRooms(); tell('', why); });
}
function closeLink() { if (tunnel) tunnel.close(); LINK = ''; tellRooms(); }
// Only the person sitting at this PC may open or close the link: not phones on the Wi-Fi, not visitors through the link, not other web pages
const HOME = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
function atThisPc(req) {
  const from = req.socket.remoteAddress || '', h = req.headers; let o = ''; try { o = new URL(h.origin).host; } catch { /* no origin */ }
  return /^(::1|127\.|::ffff:127\.)/.test(from) && HOME.test(h.host || '') && o === h.host && !h['cf-connecting-ip'] && !h['x-forwarded-for'];
}
let resolveStarted;
export const started = new Promise(r => { resolveStarted = r; });   // resolves with the port in use

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
};

// ---------- static files ----------
const gzCache = new Map();   // path -> { mtimeMs, buf }

function sendFile(req, res, file) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); res.end('Not found'); return; }
    const ext = path.extname(file).toLowerCase();
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' };
    if (file.startsWith(ASSETS)) {      // pictures and models are big and rarely change: browsers may keep them
      headers['Cache-Control'] = 'public, max-age=604800'; headers.ETag = `"${st.size}-${Math.round(st.mtimeMs)}"`;
      if (req.headers['if-none-match'] === headers.ETag) { res.writeHead(304, headers); res.end(); return; }
    }
    const wantsGzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '') && /\.(js|css|html|svg|json|bin)$/.test(ext);
    if (!wantsGzip) { res.writeHead(200, headers); fs.createReadStream(file).pipe(res); return; }
    const hit = gzCache.get(file);
    if (hit && hit.mtimeMs === st.mtimeMs) {
      res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip' }); res.end(hit.buf); return;
    }
    fs.readFile(file, (e2, data) => {
      if (e2) { res.writeHead(500); res.end('Error'); return; }
      zlib.gzip(data, (e3, buf) => {
        if (e3) { res.writeHead(200, headers); res.end(data); return; }
        gzCache.set(file, { mtimeMs: st.mtimeMs, buf });
        res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip' }); res.end(buf);
      });
    });
  });
}

function safeJoin(base, rel) {
  const full = path.normalize(path.join(base, rel));
  return full === base || full.startsWith(base + path.sep) ? full : null;
}

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    // skip loopback and 169.254.x.x (self-assigned addresses that other devices cannot reach)
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) out.push(a.address);
  }
  // Prefer the usual home Wi-Fi ranges first.
  out.sort((a, b) => Number(b.startsWith('192.168.')) - Number(a.startsWith('192.168.')));
  return out;
}

let PORT = BASE_PORT;

const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400); res.end(); return; }
  let p;
  try { p = decodeURIComponent(url.pathname); } catch { res.writeHead(400); res.end(); return; }

  if (p === '/qr') {
    const text = (url.searchParams.get('u') || '').slice(0, 300);
    if (!/^https?:\/\//.test(text)) { res.writeHead(400); res.end('bad'); return; }
    try {
      const svg = await QRCode.toString(text, { type: 'svg', margin: 1, color: { dark: '#1b1230', light: '#ffffff' } });
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-cache' }); res.end(svg);
    } catch { res.writeHead(500); res.end('qr error'); }
    return;
  }
  if (p === '/info') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
    res.end(JSON.stringify({ lan: lanAddresses().map(a => `http://${a}:${PORT}`) }));
    return;
  }
  if (p.startsWith('/vendor/three/')) {
    const rel = p.slice('/vendor/three/'.length);
    if (!/^(build|examples\/jsm)\//.test(rel)) { res.writeHead(404); res.end(); return; }
    const f = safeJoin(THREE_DIR, rel);
    if (!f) { res.writeHead(403); res.end(); return; }
    sendFile(req, res, f); return;
  }
  if (p === '/') p = '/index.html';
  const f = safeJoin(PUBLIC, p);
  if (!f) { res.writeHead(403); res.end(); return; }
  sendFile(req, res, f);
});

// ---------- rooms ----------
const rooms = new Map();
let nextId = 1;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

function newCode() {
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    if (!rooms.has(c)) return c;
  }
}

function send(ws, msg) { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); }
function broadcast(room, msg) {
  const data = JSON.stringify(msg);
  for (const p of room.players.values()) if (p.ws.readyState === 1) p.ws.send(data);
}

function roomInfo(room) {
  return {
    t: 'room', map: room.map, bots: room.bots, code: room.code, host: room.hostId, state: room.state, laps: room.laps, pub: PUBLIC_URL, link: LINK, clock: room.goAt ? Date.now() - room.goAt : null,      // clock: ms since GO, for the people walking about
    players: [...room.players.values()].map(p => ({ id: p.id, name: p.name, color: p.color, car: p.car, racing: p.racing, bot: !!p.bot })),
  };
}

function resultsMsg(room) {
  return { t: 'results', done: room.state === 'results', list: room.results };
}

function clearTimers(room) {
  clearTimeout(room.goTimer); clearTimeout(room.graceTimer);
  room.goTimer = room.graceTimer = null;
}

function startRace(room) {
  clearTimers(room);
  syncBots(room);
  room.track = trackFor(room.map); room.crates = cratePositions(room.track);
  room.crateUpAt = room.crates.map(() => 0); room.ents = []; room.nextEid = 1; room.tickAt = 0;
  room.state = 'countdown'; room.goAt = Date.now() + COUNTDOWN_MS; room.crowd = room.track.floor ? new Crowd(room.track) : null; room.traffic = room.track.floor?.plan.lanes ? new Traffic(room.track.floor.plan) : null;
  room.results = [];
  const grid = [];
  for (const p of room.players.values()) { p.racing = true; p.finished = false; p.s = null; p.item = null; p.uses = 0; p.shieldUntil = p.immuneUntil = p.safeUntil = p.warpUntil = 0; if (p.bot) gridBot(p, grid.length, room.track); grid.push(p.id); }
  broadcast(room, roomInfo(room));
  broadcast(room, { t: 'countdown', ms: COUNTDOWN_MS, grid, laps: room.laps, map: room.map });
  room.goTimer = setTimeout(() => {
    room.state = 'racing';
    room.startedAt = room.goAt = Date.now();
    broadcast(room, { t: 'go' });
  }, COUNTDOWN_MS);
}

function endRace(room) {
  if (room.state !== 'racing') return;
  clearTimers(room);
  // anyone still out on track is classified behind the finishers, by distance covered
  const left = [...room.players.values()].filter(p => p.racing && !p.finished)
    .sort((a, b) => ((b.s && b.s[5]) || 0) - ((a.s && a.s[5]) || 0));
  for (const p of left) {
    p.finished = true;
    room.results.push({ id: p.id, name: p.name, color: p.color, time: null, best: null, place: room.results.length + 1 });
  }
  room.state = 'results';
  broadcast(room, roomInfo(room));
  broadcast(room, resultsMsg(room));
}

function checkAllFinished(room) {
  if (room.state !== 'racing') return;
  const racers = [...room.players.values()].filter(p => p.racing);
  if (racers.length === 0 || racers.every(p => p.finished)) { endRace(room); return; }
  if (racers.every(p => p.finished || p.bot)) {                  // only computer drivers left out there
    clearTimeout(room.graceTimer);
    room.graceTimer = setTimeout(() => endRace(room), BOTS_GRACE_MS);
  }
}

function toLobby(room) {
  clearTimers(room);
  room.state = 'lobby';
  room.results = [];
  room.goAt = 0;
  for (const p of room.players.values()) { p.racing = false; p.finished = false; p.s = null; p.item = null; }
  syncBots(room);
  broadcast(room, roomInfo(room));
}

function leave(player) {
  const room = player.room;
  if (!room) return;
  player.room = null;
  room.players.delete(player.id);
  if (people(room).length === 0) { clearTimers(room); rooms.delete(room.code); return; }
  if (room.hostId === player.id) room.hostId = people(room)[0].id;
  if (room.state === 'lobby') syncBots(room);
  broadcast(room, roomInfo(room));
  checkAllFinished(room);
}

const cleanName = n => String(n || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 14) || 'Racer';
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);

// ---------- computer drivers ----------
const people = room => [...room.players.values()].filter(p => !p.bot);

// Keep the number of computer drivers at what the host asked for, leaving room for people.
function syncBots(room) {
  if (room.state !== 'lobby' && room.state !== 'results') return;      // never mid-race; startRace calls this again
  const all = () => [...room.players.values()];
  const want = Math.min(room.bots, MAX_PLAYERS - people(room).length);
  let have = all().filter(p => p.bot);
  while (have.length > want) { room.players.delete(have.pop().id); }
  while (have.length < want) {
    const cars = {}; for (const p of all()) cars[p.car] = (cars[p.car] || 0) + 1;
    const b = makeBot(nextId++, new Set(all().map(p => p.name)), new Set(all().map(p => p.color)), cars);
    b.room = room; room.players.set(b.id, b); have.push(b);
  }
}

function relay(room, player) {
  const data = JSON.stringify({ t: 'snap', s: [[player.id, ...player.s]] });
  for (const p of room.players.values()) if (p !== player && p.ws.readyState === 1) p.ws.send(data);
}

function recordFinish(room, player, time, best) {
  player.finished = true; player.item = null;
  const ms = v => Math.max(0, Math.min(3600000, v | 0));
  room.results.push({ id: player.id, name: player.name, color: player.color, time: ms(time), best: best === null ? null : ms(best), place: 0 });
  // order by race time, so two cars crossing the line together are placed by the clock, not by network delay
  room.results.sort((a, b) => a.time - b.time);
  room.results.forEach((r, i) => { r.place = i + 1; });
  broadcast(room, resultsMsg(room));
  if (!room.graceTimer) room.graceTimer = setTimeout(() => endRace(room), FINISH_GRACE_MS);
  checkAllFinished(room);
}

// ---------- power-ups: the server decides who gets what and who is hit ----------
const canPlay = (room, p) => room && p && room.state === 'racing' && p.racing && !p.finished && p.s;
// everyone still racing, leader first
const standings = room => [...room.players.values()].filter(p => canPlay(room, p)).sort((a, b) => b.s[5] - a.s[5]);

function takeCrate(room, p, i) {
  const c = room.crates[i], now = Date.now();
  if (!c || p.item || now < room.crateUpAt[i]) return;
  if (Math.hypot(c.x - p.s[0], c.z - p.s[1]) > 18) return;        // nowhere near it
  room.crateUpAt[i] = now + RULES.crateRespawnMs;
  const order = standings(room);
  // only one drone and one bomb about at a time
  const allow = id => (!room.only || room.only.includes(id)) && !(ITEMS[id].one && (room.ents.some(e => e.kind === id) || order.some(q => q.item === id)));
  give(p, rollItem(order.indexOf(p) + 1, order.length, Math.random, allow));
  broadcast(room, { t: 'crate', i, id: p.id, item: p.item, n: p.uses, ms: RULES.crateRespawnMs });
}
function give(p, item) { p.item = item; p.uses = ITEMS[item].uses || 1; }

const spotOf = (room, p) => lapSpot(room.track, p.s[5]);
// Ghosts and rockets cannot be touched. The flags come from the car itself, safeUntil covers the moment before they arrive.
const away = (p, now) => now < p.safeUntil || (p.s[10] & (128 | 256)) !== 0;

// Tells everyone whether the hit landed or was blocked. eid: the thing that hit, if it is used up by this.
// Returns false when nothing happened because the victim cannot be hit just now.
function strike(room, victim, item, by, eid) {
  const now = Date.now();
  if (now < victim.immuneUntil || away(victim, now)) return false;
  const blocked = now < victim.shieldUntil;
  if (blocked) victim.shieldUntil = 0;
  victim.immuneUntil = now + (blocked ? 600 : RULES.immuneMs);
  if (victim.bot && !blocked) victim.sim.apply(item);
  broadcast(room, { t: 'hit', id: victim.id, by: by.id, item, blocked, eid: eid || 0 });
  return true;
}
const drop = (room, ent) => { room.ents = room.ents.filter(e => e !== ent); };
const ownerOf = (room, ent, victim) => room.players.get(ent.owner) || victim;

// "This thing touched my car": puddles, crates and balls are used up, marbles and wet patches stay for the next one.
function entHit(room, victim, ent) {
  if (ent.kind === 'drone' || ent.kind === 'bomb' || (ent.kind === 'balloon' && !ent.down)) return;
  if ((ent.kind === 'dart' || ent.kind === 'balloon') && ent.owner === victim.id) return;
  if (Math.hypot(ent.x - victim.s[0], ent.z - victim.s[1]) > 30) return;
  const stays = ent.kind === 'balloon' || (ent.kind === 'marbles' && ent.hits + 1 < RULES.marblesHits);
  if (!strike(room, victim, ent.kind, ownerOf(room, ent, victim), stays ? 0 : ent.eid)) return;
  if (stays) ent.hits = (ent.hits || 0) + 1; else drop(room, ent);
}

// Returns false if the item could not be used just now; the player then still has it.
function useItem(room, p) {
  const item = p.item, now = Date.now(), T = room.track;
  if (!item || !ITEMS[item]) return false;
  const [x, z, h, v] = p.s, order = standings(room), k = order.indexOf(p), next = k > 0 ? order[k - 1] : null;
  const refuse = why => { if (!p.bot) send(p.ws, { t: 'keep', item: p.item, n: p.uses, why }); return false; };
  const msg = { t: 'use', id: p.id, item };
  let hit = [];                                    // who it strikes at once

  if (item === 'swap') {
    if (!next) { give(p, 'bubble'); return refuse('Nobody ahead of you: it turned into a Bubble Guard'); }
    const busy = q => (q.s[10] & (32 | 64 | 128 | 256)) || Math.abs(q.s[9]) > 0.2 || now < q.safeUntil || now < q.warpUntil || !T.floor && gapAt(T, nearest(T, q.s[0], q.s[1], spotOf(room, q), 30).s);
    if (busy(p) || busy(next) || now < next.immuneUntil) return refuse('Not right now. Try again in a moment');
    const shielded = now < next.shieldUntil;
    strike(room, next, 'swap', p);
    if (!shielded) {
      const pose = q => [q.s[0], q.s[1], q.s[2], q.s[3], q.s[5], q.s[7]], mine = pose(p), theirs = pose(next);
      msg.at = { [p.id]: theirs, [next.id]: mine };
      for (const [q, to] of [[p, theirs], [next, mine]]) {
        q.s = [to[0], to[1], to[2], to[3], 0, to[4], q.s[6], to[5], 0, 0, 0];
        if (q.bot) { q.sim.warp(to); if (Math.floor(q.sim.prog) > q.lapsDone) q.skipLap = true; }
        else q.warpUntil = now + 1500;             // until it says it has moved, what it sends is out of date
      }
    }
  } else if (item === 'grease' || item === 'marbles' || item === 'fake' || item === 'dart' || item === 'ball' || item === 'drone' || item === 'bomb' || item === 'balloon') {
    const back = item === 'grease' || item === 'fake' ? 4.5 : item === 'marbles' ? 6 : item === 'ball' ? -4 : 0;
    Object.assign(msg, { eid: room.nextEid++, x: x - Math.sin(h) * back, z: z - Math.cos(h) * back, y: p.s[7], h, s: spotOf(room, p) });
    const rest = order.filter(q => q !== p && !away(q, now));
    if (item === 'drone') msg.target = (order[0] === p ? order[1] : order[0])?.id ?? 0;
    if (item === 'bomb') {                         // sticks to the nearest car
      const near = rest.sort((a, b) => Math.hypot(a.s[0] - x, a.s[1] - z) - Math.hypot(b.s[0] - x, b.s[1] - z))[0];
      if (!near) return refuse('Nobody to stick it on');
      msg.on = near.id;
    }
    if (item === 'balloon') { const car = q => ({ s: spotOf(room, q), v: q.s[3], lat: T.floor ? 0 : nearest(T, q.s[0], q.s[1], spotOf(room, q), 30).lat, x: q.s[0], z: q.s[1], h: q.s[2] }); Object.assign(msg, aimBalloon(T, car(p), rest.map(car))); }
    room.ents.push(makeEnt(T, item, msg, p.id));
  } else if (item === 'bubble') p.shieldUntil = now + RULES.bubbleMs;
  else if (item === 'ghost') p.safeUntil = now + RULES.ghostMs;
  else if (item === 'rocket') p.safeUntil = now + RULES.rocketMs;
  else if (item === 'jammer') { const t = next || order[1]; if (t) hit = [t]; }          // the car ahead, or the chaser if you lead
  else if (item === 'cut') hit = next ? order.slice(0, k) : order.slice(1, 2);
  else if (item === 'pulse') hit = order.filter(o => o !== p && Math.hypot(o.s[0] - x, o.s[1] - z) < RULES.pulseRadius);
  if (SELF.has(item) && p.bot) p.sim.apply(item);

  if (--p.uses <= 0) { p.item = null; p.uses = 0; }
  broadcast(room, msg);
  for (const o of hit) strike(room, o, item, p);
  return true;
}

// What balloons, drones and bombs do by themselves.
function tickEnts(room, dt, cars, now) {
  for (const e of [...room.ents]) {
    const alive = stepEnt(room.track, e, dt, cars);
    if (e.kind === 'balloon' && e.burst) {
      e.burst = false;
      if (e.y < -0.5) drop(room, e);               // fell in the water
      for (const q of standings(room)) if (Math.abs(q.s[7] - e.y) < 2 && Math.hypot(q.s[0] - e.x, q.s[1] - e.z) < RULES.burstRadius && q.id !== e.owner) strike(room, q, 'balloon', ownerOf(room, e, q));
    } else if (e.kind === 'drone' && (!alive || e.hover >= RULES.droneHover)) {
      const q = room.players.get(e.target);
      if (!alive || !canPlay(room, q) || !strike(room, q, 'drone', ownerOf(room, e, q), e.eid)) broadcast(room, { t: 'gone', eid: e.eid });
      drop(room, e);
    } else if (e.kind === 'bomb') tickBomb(room, e, now);
    else if (!alive) drop(room, e);
  }
}
function tickBomb(room, e) {
  const q = room.players.get(e.on);
  if (!canPlay(room, q)) { drop(room, e); broadcast(room, { t: 'gone', eid: e.eid }); return; }
  const at = p => ({ x: p.s[0], z: p.s[1], h: p.s[2], y: p.s[7] }), here = at(q), now = Date.now();
  if (e.age >= RULES.fuseMs) {
    drop(room, e); broadcast(room, { t: 'boom', eid: e.eid, x: here.x, y: here.y, z: here.z });
    for (const o of standings(room)) if (Math.abs(o.s[7] - here.y) < 4 && Math.hypot(o.s[0] - here.x, o.s[1] - here.z) < RULES.bombRadius) strike(room, o, 'bomb', ownerOf(room, e, o));
    return;
  }
  if (e.heldMs < RULES.bombKeepMs || away(q, now)) return;
  const to = standings(room).find(o => o !== q && !away(o, now) && !(o.id === e.from && e.heldMs < RULES.bombBackMs) && bumping(here, at(o)));
  if (to) { e.from = q.id; e.on = to.id; e.heldMs = 0; broadcast(room, { t: 'bomb', eid: e.eid, on: to.id }); }
}

function tickRoom(room, now) {
  const racers = [...room.players.values()].filter(p => p.racing);
  if (!room.tickAt) room.tickAt = now;
  let n = Math.min(5, Math.floor((now - room.tickAt) / TICK_MS));
  if (n === 5) room.tickAt = now - 5 * TICK_MS;
  while (n-- > 0) {
    room.tickAt += TICK_MS;
    const dt = TICK_MS / 1000;
    tickEnts(room, dt, standings(room).map(p => ({ id: p.id, x: p.s[0], z: p.s[1], s: spotOf(room, p) })), now);
    const api = {
      track: room.track, crates: room.crates, crowd: room.crowd, traffic: room.traffic, now, startedAt: room.startedAt, laps: room.laps, ents: room.ents,
      up: i => now >= room.crateUpAt[i],
      others: b => racers.filter(p => p !== b && p.s && !away(p, now)).map(p => ({ id: p.id, x: p.s[0], z: p.s[1], h: p.s[2], v: p.s[3], y: p.s[7], p: p.s[5], m: carAt(p.car).spec.mass })),
      takeCrate: (b, i) => takeCrate(room, b, i), use: b => useItem(room, b), leads: b => standings(room)[0] === b, isNext: (b, far) => { const o = standings(room), k = o.indexOf(b); return k > 0 && (o[k - 1].s[5] - b.s[5]) * room.track.length > far; },
      hit: (b, e) => { if (room.ents.includes(e)) entHit(room, b, e); },
      finish: (b, time, best) => recordFinish(room, b, time, best),
    };
    if (room.traffic) room.traffic.move((room.tickAt - room.startedAt) / 1000);
    if (room.crowd) room.crowd.move((room.tickAt - room.startedAt) / 1000, dt, racers.filter(p => p.s && !away(p, now)).map(p => ({ x: p.s[0], z: p.s[1], vx: Math.sin(p.s[2]) * p.s[3], vz: Math.cos(p.s[2]) * p.s[3], y: p.s[7] })));
    for (const b of racers) if (b.bot) {
      if (room.state !== 'racing') return;
      tickBot(b, dt, api);
      b.s = botState(b).map(v => Math.round(v * 1e5) / 1e5);
    }
  }
  for (const b of racers) if (b.bot && b.s) relay(room, b);
}
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) if (room.state === 'racing') { try { tickRoom(room, now); } catch (e) { console.error('tick error', e); } }
}, TICK_MS);

function onMessage(player, msg) {
  const room = player.room;
  switch (msg.t) {
    case 'join': {
      if (room) return;
      let code = String(msg.room || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      if (code.length !== 4) code = newCode();
      let r = rooms.get(code);
      if (!r) {
        if (rooms.size >= MAX_ROOMS) { send(player.ws, { t: 'error', msg: 'The server is busy right now. Try again in a minute.' }); return; }
        r = { code, players: new Map(), hostId: player.id, state: 'lobby', map: clampMap(msg.map), laps: 3, bots: 4, results: [], goTimer: null, graceTimer: null, ents: [], crateUpAt: [] };
        rooms.set(code, r);
      }
      if (people(r).length >= MAX_PLAYERS) { send(player.ws, { t: 'error', msg: 'That room is full (8 players).' }); return; }
      player.name = cleanName(msg.name);
      player.color = Math.max(0, Math.min(7, num(msg.color) | 0));
      player.car = clampCar(msg.car);
      player.racing = false; player.finished = false; player.s = null; player.item = null;
      player.room = r;
      r.players.set(player.id, player);
      syncBots(r);
      send(player.ws, { t: 'welcome', id: player.id, home: player.home, lan: lanAddresses().map(a => `http://${a}:${PORT}`) });
      broadcast(r, roomInfo(r));
      if (r.state !== 'lobby') send(player.ws, resultsMsg(r));
      break;
    }
    case 'start':
      if (room && room.hostId === player.id && (room.state === 'lobby' || room.state === 'results')) startRace(room);
      break;
    case 'lobby':
      if (room && room.hostId === player.id) toLobby(room);
      break;
    case 'laps':
      if (room && room.hostId === player.id && room.state === 'lobby') {
        room.laps = Math.max(1, Math.min(9, num(msg.laps, 3) | 0));
        broadcast(room, roomInfo(room));
      }
      break;
    case 'map':
      if (room && room.hostId === player.id && room.state === 'lobby' && clampMap(msg.map) !== room.map) {
        room.map = clampMap(msg.map);
        broadcast(room, roomInfo(room));
      }
      break;
    case 'bots':
      if (room && room.hostId === player.id && room.state === 'lobby') {
        room.bots = Math.max(0, Math.min(MAX_PLAYERS - 1, num(msg.n, 4) | 0));
        syncBots(room);
        broadcast(room, roomInfo(room));
      }
      break;
    case 'crate':      // "I just drove through crate i"
      if (canPlay(room, player) && Number.isInteger(msg.i)) takeCrate(room, player, msg.i);
      break;
    case 'use':
      if (canPlay(room, player)) useItem(room, player);
      break;
    case 'hit': {      // "this puddle / dart touched my car"
      if (!canPlay(room, player)) return;
      const ent = room.ents.find(e => e.eid === msg.eid);
      if (ent) entHit(room, player, ent);
      break;
    }
    case 'warped':     // "I am in the other car's place now"
      player.warpUntil = 0;
      break;
    case 'give':       // tests only
      if (TESTING && room) { if (Array.isArray(msg.only)) room.only = msg.only.filter(id => ITEMS[id]); const q = room.players.get(msg.id) || player; if (ITEMS[msg.item]) { give(q, msg.item); if (!q.bot) send(q.ws, { t: 'keep', item: q.item, n: q.uses }); } }
      break;
    case 'look':
      if (room && room.state === 'lobby') {
        if (msg.color !== undefined) player.color = Math.max(0, Math.min(7, num(msg.color) | 0));
        if (msg.car !== undefined) player.car = clampCar(msg.car);
        if (msg.name !== undefined) player.name = cleanName(msg.name);
        broadcast(room, roomInfo(room));
      }
      break;
    case 's': {
      // d = [x, z, heading, speed, steer, progress, senderSimTimeMs, y, pitch, roll, effectFlags]
      if (!room || !player.racing || !Array.isArray(msg.d) || msg.d.length < 11) return;
      if (Date.now() < player.warpUntil) return;            // sent before it heard that it was swapped
      player.s = msg.d.slice(0, 11).map(v => num(v));
      relay(room, player);
      break;
    }
    case 'finish': {
      if (!room || room.state !== 'racing' || !player.racing || player.finished) return;
      recordFinish(room, player, num(msg.time), msg.best ? num(msg.best) : null);
      break;
    }
    case 'link':            // the https link for phones, on or off
      if (player.home) { if (msg.on) openLink(); else closeLink(); }
      break;
    case 'ping':
      send(player.ws, { t: 'pong', c: msg.c });
      break;
  }
}

const wss = new WebSocketServer({ server, maxPayload: 4096 });
wss.on('connection', (ws, req) => {
  if (wss.clients.size > MAX_CLIENTS) { send(ws, { t: 'error', msg: 'The server is full right now.' }); ws.close(); return; }
  const player = { id: nextId++, ws, home: atThisPc(req), room: null, name: 'Racer', color: 0, car: 0, racing: false, finished: false, s: null, item: null, uses: 0, shieldUntil: 0, immuneUntil: 0, safeUntil: 0, warpUntil: 0, alive: true, msgT: 0, msgN: 0 };
  ws.on('message', data => {
    // flood guard: ignore anything past the per-second budget, drop the connection if it is far over
    const now = Date.now();
    if (now - player.msgT > 1000) { player.msgT = now; player.msgN = 0; }
    if (++player.msgN > MAX_MSGS_PER_SEC) { if (player.msgN > MAX_MSGS_PER_SEC * 5) ws.terminate(); return; }
    let msg;
    try { msg = JSON.parse(data.toString()); } catch { return; }
    if (msg && typeof msg === 'object') { try { onMessage(player, msg); } catch (e) { console.error('message error', e); } }
  });
  ws.on('pong', () => { player.alive = true; });
  ws.on('close', () => leave(player));
  ws.on('error', () => {});
  ws.player = player;
});

// drop dead connections (phone locked, Wi-Fi lost)
setInterval(() => {
  for (const ws of wss.clients) {
    const p = ws.player;
    if (!p) continue;
    if (!p.alive) { ws.terminate(); continue; }
    p.alive = false;
    try { ws.ping(); } catch {}
  }
}, 10000);

function listen(port, triesLeft) {
  server.once('error', err => {
    if (err.code === 'EADDRINUSE' && triesLeft > 0) { listen(port + 1, triesLeft - 1); return; }
    console.error('Could not start the server:', err.message);
    process.exit(1);
  });
  server.listen(port, '0.0.0.0', () => {
    PORT = port;
    console.log('\n  LAWN BOLT is running\n');
    console.log(`  On this PC:        http://localhost:${port}`);
    const lan = lanAddresses();
    if (lan.length) for (const a of lan) console.log(`  Phones (same Wi-Fi): http://${a}:${port}`);
    else console.log('  (No Wi-Fi/LAN address found - connect this PC to a network for phones to join.)');
    console.log('\n  Press Ctrl+C to stop.\n');
    resolveStarted(port);
  });
}
listen(BASE_PORT, 10);
