// Play over the internet:  npm run online
// Starts the game server and opens the online link straight away (see tunnel.js). The same link can be opened
// from the lobby with "Get a phone link". It only works while this window stays open.
import { LOCAL_EXE } from '../tunnel.js';
const { started, openLink } = await import('../server.js');
await started;

console.log('  Opening the online link (takes a few seconds)...\n');
openLink((url, why) => {
  if (url) {
    console.log('  ================================================================');
    console.log('  ONLINE LINK - send this to friends anywhere:');
    console.log(`\n      ${url}\n`);
    console.log('  Create a race, then share the link or QR code from the lobby.');
    console.log('  The link stops working when you close this window (Ctrl+C).');
    console.log('  ================================================================\n');
  } else if (why === 'missing') {
    console.log('  Could not start cloudflared, so there is no online link (the game still works on your Wi-Fi).');
    console.log('  Download "cloudflared-windows-amd64.exe" from https://github.com/cloudflare/cloudflared/releases');
    console.log(`  and save it as ${LOCAL_EXE}\n`);
  } else if (why === 'slow') console.log('  Still no online link. Check the internet connection, then stop (Ctrl+C) and try again.\n');
  else console.log('  The online link has closed. The game still works on your Wi-Fi.\n');
});
process.on('SIGINT', () => process.exit(0));
process.on('SIGTERM', () => process.exit(0));
