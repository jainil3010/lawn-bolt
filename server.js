// Sunfall Circuit - game server.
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

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const THREE_DIR = path.join(ROOT, 'node_modules', 'three');
const BASE_PORT = Number(process.env.PORT) || 3000;
const MAX_PLAYERS = 8;
const COUNTDOWN_MS = 4000;
const FINISH_GRACE_MS = 60000;   // after the first finisher, the rest get this long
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
    const wantsGzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '') && /\.(js|css|html|svg|json)$/.test(ext);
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
    t: 'room', code: room.code, host: room.hostId, state: room.state, laps: room.laps, pub: PUBLIC_URL,
    players: [...room.players.values()].map(p => ({ id: p.id, name: p.name, color: p.color, racing: p.racing })),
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
  room.state = 'countdown';
  room.results = [];
  const grid = [];
  for (const p of room.players.values()) { p.racing = true; p.finished = false; p.s = null; grid.push(p.id); }
  broadcast(room, roomInfo(room));
  broadcast(room, { t: 'countdown', ms: COUNTDOWN_MS, grid, laps: room.laps });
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
  if (racers.length === 0 || racers.every(p => p.finished)) endRace(room);
}

function toLobby(room) {
  clearTimers(room);
  room.state = 'lobby';
  room.results = [];
  for (const p of room.players.values()) { p.racing = false; p.finished = false; p.s = null; }
  broadcast(room, roomInfo(room));
}

function leave(player) {
  const room = player.room;
  if (!room) return;
  player.room = null;
  room.players.delete(player.id);
  if (room.players.size === 0) { clearTimers(room); rooms.delete(room.code); return; }
  if (room.hostId === player.id) room.hostId = room.players.keys().next().value;
  broadcast(room, roomInfo(room));
  checkAllFinished(room);
}

const cleanName = n => String(n || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 14) || 'Racer';
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);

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
        r = { code, players: new Map(), hostId: player.id, state: 'lobby', laps: 3, results: [], goTimer: null, graceTimer: null };
        rooms.set(code, r);
      }
      if (r.players.size >= MAX_PLAYERS) { send(player.ws, { t: 'error', msg: 'That room is full (8 players).' }); return; }
      player.name = cleanName(msg.name);
      player.color = Math.max(0, Math.min(7, num(msg.color) | 0));
      player.racing = false; player.finished = false; player.s = null;
      player.room = r;
      r.players.set(player.id, player);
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
    case 'look':
      if (room && room.state === 'lobby') {
        player.color = Math.max(0, Math.min(7, num(msg.color) | 0));
        if (msg.name !== undefined) player.name = cleanName(msg.name);
        broadcast(room, roomInfo(room));
      }
      break;
    case 's': {
      // d = [x, z, heading, speed, steer, progress, senderSimTimeMs]; relayed straight to the others
      if (!room || !player.racing || !Array.isArray(msg.d) || msg.d.length < 7) return;
      const d = msg.d;
      player.s = [num(d[0]), num(d[1]), num(d[2]), num(d[3]), num(d[4]), num(d[5]), num(d[6])];
      const data = JSON.stringify({ t: 'snap', s: [[player.id, ...player.s]] });
      for (const p of room.players.values()) if (p !== player && p.ws.readyState === 1) p.ws.send(data);
      break;
    }
    case 'finish': {
      if (!room || room.state !== 'racing' || !player.racing || player.finished) return;
      player.finished = true;
      const time = Math.max(0, Math.min(3600000, num(msg.time) | 0));
      const best = msg.best ? Math.max(0, Math.min(3600000, num(msg.best) | 0)) : null;
      room.results.push({ id: player.id, name: player.name, color: player.color, time, best, place: 0 });
      // order by race time, so two cars crossing the line together are placed by the clock, not by network delay
      room.results.sort((a, b) => a.time - b.time);
      room.results.forEach((r, i) => { r.place = i + 1; });
      broadcast(room, resultsMsg(room));
      if (!room.graceTimer) room.graceTimer = setTimeout(() => endRace(room), FINISH_GRACE_MS);
      checkAllFinished(room);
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
  const player = { id: nextId++, ws, room: null, name: 'Racer', color: 0, racing: false, finished: false, s: null, alive: true, msgT: 0, msgN: 0 };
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
    console.log('\n  SUNFALL CIRCUIT is running\n');
    console.log(`  On this PC:        http://localhost:${port}`);
    const lan = lanAddresses();
    if (lan.length) for (const a of lan) console.log(`  Phones (same Wi-Fi): http://${a}:${port}`);
    else console.log('  (No Wi-Fi/LAN address found - connect this PC to a network for phones to join.)');
    console.log('\n  Press Ctrl+C to stop.\n');
    resolveStarted(port);
  });
}
listen(BASE_PORT, 10);
