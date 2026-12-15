# Lawn Bolt

RC car racing in a back garden, in the browser, on phones and PCs. Pick up battery crates,
get a power-up and use it on the others. Up to 8 cars: friends, computer drivers, or both.

Built with three.js (graphics) and one small Node server using WebSockets (`ws`).

## Run it

You need Node.js (tested with v24). From this folder:

```
npm install     (first time only)
npm start
```

The window prints two addresses:

- `http://localhost:3000` - open this on the PC that runs the server.
- `http://192.168.x.x:3000` - open this on phones and other PCs on the **same Wi-Fi**.

Leave that window open while you play. Press Ctrl+C to stop the server.
If port 3000 is busy the server picks the next free one and prints it.

## How to play

1. Press **Create a race**. Choose the laps and how many computer cars you want (0 to 7).
2. Friends on the same Wi-Fi scan the QR code, open the link, or type the 4-letter code.
   Each person who joins a full room replaces a computer car.
3. The host presses **Start race**.

## Controls

| | Steer | Accelerate | Brake / reverse | Use power-up | Put car back on track |
|---|---|---|---|---|---|
| PC | Left / Right or A / D | Up or W | Down, S or Space | Shift, E or Enter | R |
| Phone | Left pad buttons | GAS | BRAKE | Round button | - |

- Lift off or brake while turning hard to drift.
- In the air, GAS lifts the nose and BRAKE drops it. Land badly and the car rolls over.
- Grass is slow and dirt is slippery.

## Power-ups

You hold one at a time. Cars near the back get more speed and attack items; leaders get more defence.

| Item | What it does |
|---|---|
| Turbo Cell | Two seconds of extra speed |
| Grease Puddle | Dropped behind you; whoever drives through it spins |
| Zap Dart | Runs along the track and stalls the first car it hits. Jump over it or block it |
| Signal Jammer | Scrambles the steering of the car ahead (or the car behind, if you lead) |
| Pulse Ring | Slows every car close to you |
| Bubble Guard | Blocks the next hit, for up to 8 seconds |

After being hit you cannot be hit again for 2.5 seconds.

## Play over the internet

For friends who are **not** on your Wi-Fi, start the game this way instead:

```
npm run online
```

After a few seconds the window prints an **ONLINE LINK** like `https://some-random-words.trycloudflare.com`.
Send that link to your friends, or create a race and share the link / QR code from the lobby
(it shows the online link automatically). You can still use `http://localhost:3000` yourself.

How it works: the game still runs on your PC, and a free Cloudflare Quick Tunnel
(`tools/cloudflared/cloudflared.exe`, Cloudflare's official program) gives it a public address.
No account is needed.

- Your PC must stay on with that window open. Ctrl+C closes the link.
- The link is different every time you run it.
- Anyone who has the link can open the game, so share it only with people you want to play with.
- Cloudflare offers this free service for testing, without any uptime promise.
- If `cloudflared.exe` is missing, download `cloudflared-windows-amd64.exe` from
  https://github.com/cloudflare/cloudflared/releases and save it as `tools/cloudflared/cloudflared.exe`.

### If a phone cannot connect

- Use an up-to-date browser: Chrome or Edge on Android, Safari on iPhone (iOS 16.4 or newer).
- The phone must be on the same Wi-Fi as the PC (not mobile data, not a guest network).
- The first time Node runs, Windows may ask whether to allow it through the firewall.
  Choose **Allow** for private networks. If you clicked Cancel, the phone will not reach the game
  until Node is allowed in *Windows Security > Firewall > Allow an app through firewall*.

## Graphics settings

Settings (top-right) has **Auto / Low / Medium / High**.

- **Auto** (default) starts on High on PCs and Medium on phones, and steps down by itself if the
  frame rate drops below about 40 fps during a race.
- **Low**: no real-time shadows, thinner grass, lower resolution - for older phones.
- **Medium**: shadows, half the grass blades.
- **High**: sharper shadows, thick grass, darkened creases and contact points (ambient occlusion), glow on lights.

## Files

```
server.js               serves the game; rooms, countdown, results, and who gets and hits what
bots.js                 the computer drivers
public/js/items.js      power-up rules and numbers (durations, ranges, odds) - balance the game here
public/js/physics.js    car handling, jumps, flips and hit effects
public/js/trackcore.js  track shape, ramps, dirt stretches, crate rows
public/js/garden.js     the garden, track surface and props
public/js/grass.js      the 3D grass blades that follow the camera
public/js/assets.js     loads the photo surfaces, the sky photo and the garden objects
public/js/textures.js   the surfaces still made in code: leaves, house wall, roof, ripples
public/js/world.js      sky, sun and lights
public/assets/          the photos and models (`@s` = smaller version for phones)
tools/photos/           scripts that fetch the originals and shrink them
public/js/car.js        the RC car model
public/js/itemfx.js     how crates, puddles, darts and rings look
public/js/main.js       game loop, camera, HUD, lobby and race flow
public/js/theme.js      sun, sky, haze, exposure and car colours
```

## Testing

```
node tools/simtest.js    drives laps without graphics: lap times, jumps, flips
node tools/racetest.js   runs a full race with 7 computer cars and counts every power-up
node tools/bot.js CODE   joins your room as an extra player that drives but uses no items
```

`?auto=1&autostart=1` on the address makes the browser start a race and drive itself.

## Good to know

- Each device simulates its own car and reports when it touches a puddle or dart; the server decides
  the result. It is made for playing with friends; it does not try to stop cheating.

## Photos and models

The stone, dirt, brick, wood, lawn and bark photos, the sky, and the duck, pot, gnome, watering can,
hose, rocks and picnic table come from [Poly Haven](https://polyhaven.com). They are CC0: free for any
use, no credit needed.

To remake the small versions (needs Python with Pillow and numpy):

```
python tools/photos/fetch.py originals
python tools/photos/convert.py originals public/assets
node tools/photos/props.mjs originals public/assets
```

Browsers keep these files for a week. If you change one, raise `VER` in `public/js/assets.js`.
