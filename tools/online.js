// Play over the internet:  npm run online
// Starts the game server and opens a free Cloudflare Quick Tunnel to it, which gives
// a public https link friends anywhere can open. No account needed. The link is new
// every time, and it only works while this window stays open.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCAL_EXE = path.join(ROOT, 'tools', 'cloudflared', process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
const exe = fs.existsSync(LOCAL_EXE) ? LOCAL_EXE : 'cloudflared';     // fall back to one on the PATH

const { started, setPublicUrl } = await import('../server.js');
const port = await started;

console.log('  Opening the online link (takes a few seconds)...\n');
const cf = spawn(exe, ['tunnel', '--no-autoupdate', '--url', `http://localhost:${port}`], { stdio: ['ignore', 'pipe', 'pipe'] });
let url = '';
let closing = false;

cf.on('error', () => {
  console.log('  Could not start cloudflared, so there is no online link (the game still works on your Wi-Fi).');
  console.log('  Download "cloudflared-windows-amd64.exe" from https://github.com/cloudflare/cloudflared/releases');
  console.log(`  and save it as ${LOCAL_EXE}\n`);
});

const onData = chunk => {
  if (url) return;
  const m = String(chunk).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
  if (!m) return;
  url = m[0];
  setPublicUrl(url);
  console.log('  ================================================================');
  console.log('  ONLINE LINK - send this to friends anywhere:');
  console.log(`\n      ${url}\n`);
  console.log('  Create a race, then share the link or QR code from the lobby.');
  console.log('  The link stops working when you close this window (Ctrl+C).');
  console.log('  ================================================================\n');
};
cf.stdout.on('data', onData);
cf.stderr.on('data', onData);

setTimeout(() => {
  if (!url && !closing) console.log('  Still no online link after 30 seconds. Check the internet connection, then stop (Ctrl+C) and try again.\n');
}, 30000);

cf.on('exit', () => {
  if (closing) return;
  setPublicUrl('');
  console.log('  The online link has closed. The game still works on your Wi-Fi; restart "npm run online" for a new link.\n');
});

const stop = () => { closing = true; try { cf.kill(); } catch { /* already gone */ } };
process.on('SIGINT', () => { stop(); process.exit(0); });
process.on('SIGTERM', () => { stop(); process.exit(0); });
process.on('exit', stop);
