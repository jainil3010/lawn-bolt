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
import { RULES, rollItem, makeDart, floorAt, stepDart, cratePositions } from './public/js/items.js';
import { carAt, clampCar } from './public/js/cars.js';
import { clampMap, trackFor } from './public/js/maps.js';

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

// Set by tools/online.js when a public tunnel is open; shown in the lobby instead of the Wi-Fi link.
let PUBLIC_URL = '';
export function setPublicUrl(url) {
  PUBLIC_URL = url || '';
  for (const room of rooms.values()) broadcast(room, roomInfo(room));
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
    t: 'room', map: room.map, bots: room.bots, code: room.code, host: room.hostId, state: room.state, laps: room.laps, pub: PUBLIC_URL,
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
  room.state = 'countdown';
  room.results = [];
  const grid = [];
  for (const p of room.players.values()) { p.racing = true; p.finished = false; p.s = null; p.item = null; p.shieldUntil = p.immuneUntil = 0; if (p.bot) gridBot(p, grid.length, room.track); grid.push(p.id); }
  broadcast(room, roomInfo(room));
  broadcast(room, { t: 'countdown', ms: COUNTDOWN_MS, grid, laps: room.laps, map: room.map });
  room.goTimer = setTimeout(() => {
    room.state = 'racing';
    room.startedAt = Date.now();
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
const canPlay = (room, p) => room && room.state === 'racing' && p.racing && !p.finished && p.s;
// everyone still racing, leader first
const standings = room => [...room.players.values()].filter(p => canPlay(room, p)).sort((a, b) => b.s[5] - a.s[5]);

function takeCrate(room, p, i) {
  const c = room.crates[i], now = Date.now();
  if (!c || p.item || now < room.crateUpAt[i]) return;
  if (Math.hypot(c.x - p.s[0], c.z - p.s[1]) > 18) return;        // nowhere near it
  room.crateUpAt[i] = now + RULES.crateRespawnMs;
  const order = standings(room);
  p.item = rollItem(order.indexOf(p) + 1, order.length);
  broadcast(room, { t: 'crate', i, id: p.id, item: p.item, ms: RULES.crateRespawnMs });
}

// Returns nothing; tells everyone whether the hit landed or was blocked.
function strike(room, victim, item, by, eid) {
  const now = Date.now();
  if (now < victim.immuneUntil) return false;
  const blocked = now < victim.shieldUntil;
  if (blocked) victim.shieldUntil = 0;
  victim.immuneUntil = now + (blocked ? 600 : RULES.immuneMs);
  if (victim.bot && !blocked) victim.sim.apply(item);
  broadcast(room, { t: 'hit', id: victim.id, by: by.id, item, blocked, eid: eid || 0 });
  return true;
}

function entHit(room, victim, ent) {
  const owner = room.players.get(ent.owner) || victim;
  if (ent.kind === 'dart' && ent.owner === victim.id) return;
  if (Math.hypot(ent.x - victim.s[0], ent.z - victim.s[1]) > 30) return;
  if (strike(room, victim, ent.kind, owner, ent.eid)) room.ents = room.ents.filter(e => e !== ent);
}

function useItem(room, p) {
  const item = p.item;
  if (!item) return;
  p.item = null;
  const [x, z, h] = p.s;
  const msg = { t: 'use', id: p.id, item };
  if (item === 'grease') {
    const e = { eid: room.nextEid++, kind: 'grease', owner: p.id, x: x - Math.sin(h) * 4.5, z: z - Math.cos(h) * 4.5, age: 0 };
    e.y = floorAt(room.track, e.x, e.z);
    room.ents.push(e); Object.assign(msg, { eid: e.eid, x: e.x, z: e.z });
  } else if (item === 'dart') {
    const e = makeDart(room.track, room.nextEid++, p.id, x, z);
    room.ents.push(e); Object.assign(msg, { eid: e.eid, x, z });
  } else if (item === 'bubble') p.shieldUntil = Date.now() + RULES.bubbleMs;
  else if (item === 'turbo' && p.bot) p.sim.apply('turbo');
  broadcast(room, msg);
  if (item === 'jammer') {
    const order = standings(room), k = order.indexOf(p);
    const target = k > 0 ? order[k - 1] : order[1];              // the car ahead, or the chaser if you lead
    if (target) strike(room, target, 'jammer', p);
  } else if (item === 'pulse') {
    for (const o of standings(room)) if (o !== p && Math.hypot(o.s[0] - x, o.s[1] - z) < RULES.pulseRadius) strike(room, o, 'pulse', p);
  }
}

function tickRoom(room, now) {
  const racers = [...room.players.values()].filter(p => p.racing);
  if (!room.tickAt) room.tickAt = now;
  let n = Math.min(5, Math.floor((now - room.tickAt) / TICK_MS));
  if (n === 5) room.tickAt = now - 5 * TICK_MS;
  while (n-- > 0) {
    room.tickAt += TICK_MS;
    const dt = TICK_MS / 1000;
    const cars = standings(room).map(p => ({ id: p.id, x: p.s[0], z: p.s[1] }));
    room.ents = room.ents.filter(e => {
      if (e.kind === 'dart') return stepDart(room.track, e, dt, cars);
      e.age += TICK_MS; return e.age < RULES.puddleMs;
    });
    const api = {
      track: room.track, crates: room.crates, now, startedAt: room.startedAt, laps: room.laps, ents: room.ents,
      up: i => now >= room.crateUpAt[i],
      others: b => racers.filter(p => p !== b && p.s).map(p => ({ id: p.id, x: p.s[0], z: p.s[1], h: p.s[2], v: p.s[3], y: p.s[7], m: carAt(p.car).spec.mass })),
      takeCrate: (b, i) => takeCrate(room, b, i), use: b => useItem(room, b),
      hit: (b, e) => { if (room.ents.includes(e)) entHit(room, b, e); },
      finish: (b, time, best) => recordFinish(room, b, time, best),
    };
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
      send(player.ws, { t: 'welcome', id: player.id, lan: lanAddresses().map(a => `http://${a}:${PORT}`) });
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
      player.s = msg.d.slice(0, 11).map(v => num(v));
      relay(room, player);
      break;
    }
    case 'finish': {
      if (!room || room.state !== 'racing' || !player.racing || player.finished) return;
      recordFinish(room, player, num(msg.time), msg.best ? num(msg.best) : null);
      break;
    }
    case 'ping':
      send(player.ws, { t: 'pong', c: msg.c });
      break;
  }
}

const wss = new WebSocketServer({ server, maxPayload: 4096 });
wss.on('connection', ws => {
  if (wss.clients.size > MAX_CLIENTS) { send(ws, { t: 'error', msg: 'The server is full right now.' }); ws.close(); return; }
  const player = { id: nextId++, ws, room: null, name: 'Racer', color: 0, car: 0, racing: false, finished: false, s: null, item: null, shieldUntil: 0, immuneUntil: 0, alive: true, msgT: 0, msgN: 0 };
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
