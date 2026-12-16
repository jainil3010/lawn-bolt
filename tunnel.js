// Opens a free Cloudflare Quick Tunnel to the game: a public https link that works on any phone, also away from home.
// No account needed. The link is new every time. Used by server.js (the button in the lobby) and tools/online.js.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LOCAL_EXE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'tools', 'cloudflared', process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
const wait = ms => new Promise(ok => setTimeout(ok, ms));
// a new address takes a few seconds before phones can find it
async function reachable(url) { for (let i = 0; i < 20; i++) { try { const r = await fetch(url + '/info', { signal: AbortSignal.timeout(4000) }); if (r.ok) return; } catch { /* not yet */ } await wait(1000); } }

// onUrl(url): the link is ready. onEnd(why): 'missing' (no cloudflared), 'slow' (no link within 40 seconds) or 'closed'
export function openTunnel(port, onUrl, onEnd) {
  let url = '', over = false;
  const end = why => { if (over) return; over = true; clearTimeout(late); process.off('exit', kill); kill(); onEnd(why); };
  const cf = spawn(fs.existsSync(LOCAL_EXE) ? LOCAL_EXE : 'cloudflared', ['tunnel', '--no-autoupdate', '--url', `http://localhost:${port}`], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  const kill = () => { try { cf.kill(); } catch { /* already gone */ } }, late = setTimeout(() => { if (!url) end('slow'); }, 40000);
  const read = chunk => {
    if (url || over) return; const m = String(chunk).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/); if (!m || m[0].includes('//api.')) return;
    url = m[0]; reachable(url).then(() => { if (!over) onUrl(url); });
  };
  cf.stdout.on('data', read); cf.stderr.on('data', read); cf.on('error', () => end('missing')); cf.on('exit', () => end('closed')); process.on('exit', kill);
  return { close: () => end('closed') };
}
