# Lawn Bolt

RC car racing in the browser, on phones and PCs: four cars, four tracks, a shopping mall and
the streets of Mumbai and Ahmedabad with real-size traffic. Pick up battery crates,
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

1. Pick a car and press **Create a race**. Choose the track, the laps and how many computer cars you want (0 to 7).
   Everyone can still change their car in the lobby; only the host picks the track.
2. Friends on the same Wi-Fi scan the QR code, open the link, or type the 4-letter code.
   Each person who joins a full room replaces a computer car.
3. The host presses **Start race**.

## Cars

| Car | What it is | How it drives |
|---|---|---|
| Skipper | 2WD buggy | Good at everything. Lift off in a bend and the tail swings round |
| Razor | Road racer | Highest top speed, most grip on stone and concrete. Nervous on dirt, hopeless on grass |
| Rooster | 4WD rally car | Best start, loves dirt, lowest top speed |
| Boulder | Monster truck | Heavy: shoves others aside and cuts across grass. Slow to turn and to stop |

Each car has its own power, brakes, grip on each surface and weight. Too much throttle spins the wheels,
braking puts weight on the front so the car turns in harder, and the heavier car wins a shove.
All of it is in `public/js/cars.js`.

### Easy or Real driving

Choose it under the car, before or between races. Everyone can pick their own.

- **Easy**: forgiving, as in the first version of the game.
- **Real**: each of the four tyres has its own grip, and the body sits on springs. The car leans in bends, dives when you
  brake and can slide out if you go in too fast. Brake before the bend. Hold GAS and BRAKE together to swing the tail out.

## Tracks

| Track | Surface | Suits |
|---|---|---|
| Back Garden | Stone and dirt, one big jump | Any car |
| Veg Patch | Mostly loose dirt, three jumps, at sunset | Rooster, Boulder |
| The Workshop | Smooth concrete, indoors, with some sawdust | Razor |
| Duck Pond | Long, with a bridge, gaps to jump and a high road | Any car |
| Sabarmati Square | A shopping mall: shiny tiles, carpets, wet patches, people | Any car |
| Mumbai Streets | Tar, paved footpaths, a grass cricket ground, puddles, traffic | Any car |
| Ahmedabad Streets | Tar, a paved market, narrow lanes, dirt, traffic | Any car |

### The mall

One floor, about 90 metres long. There is no road. The arrow at the top of the screen shows the way to the next glowing
gate; how you get there is up to you. Go through the gates in order (1 to the last one) and over the line to finish a lap.

- About 130 people walk about, stop, sit and carry bags. They step aside when they see you coming; people looking at their
  phone notice late. Nobody gets hurt: if you do hit someone, it is your car that tips over.
- Tiles are slippery, carpet grips, and wet patches (yellow signs) slide. Cars fit under the benches.
- Power-ups work a little differently here: marbles roll out wider, water balloons leave a wet floor, and Rocket Ride flies over
  everyone's heads.
- The mall and all its shops are made up.

### The streets

Mumbai Streets and Ahmedabad Streets work like the mall: no set road for you, an arrow, and gates to go through in order. But here
you are a 40 cm toy among real-size vehicles. Each town is about 110 to 120 metres long with around 80 vehicles driving in lanes.

- Traffic keeps to the left, stops and goes, brakes with its red lights and hoots at you. It does not swerve for you.
- Being hit throws your car, but it never takes you out of the race. If you are stuck, you are put back where no vehicle is coming.
- Buses and trucks are high enough to drive under, between the wheels. Cars, autos and scooters are not.
- Blue arrow strips on the ground push you on; puddles slide; wooden ramps jump.
- Short cuts count as long as you go through the gates: over the cricket ground, through the market, down the lanes.
- These are not copies of the real cities. They are small made-up places in their manner, with made-up shops, signs and number plates.

## Controls

| | Steer | Accelerate | Brake / reverse | Use power-up | Put car back on track |
|---|---|---|---|---|---|
| PC | Left / Right or A / D | Up or W | Down, S or Space | Shift, E or Enter | R |
| Phone, buttons | Left pad buttons | By itself | BRAKE | Round button | - |
| Phone, tilt | Turn the phone like a wheel | By itself | BRAKE | Round button | - |

### Automatic gas on phones

On a phone the car drives by itself, so two thumbs only have to steer, brake and fire. Hold BRAKE to slow down and keep holding to go back.
In Settings, **Gas: I press GAS** brings the GAS button back (Real driving needs it to swing the tail out with GAS and BRAKE together).
Slide a thumb from GAS or BRAKE onto the round button to use a power-up without letting go of the pedal.

### Steer by tilting the phone

With **Steering: Tilt the phone** there are only two buttons left on the screen: BRAKE for the left thumb and the power-up for the right.
Choose it on the first screen or in Settings.

Phones only hand out their motion sensor to a **secure** page (https), and the Wi-Fi address is not one. So on the PC, in the lobby,
press **Get a phone link** and scan the new QR code with the phone. This opens the same Cloudflare link as `npm run online`
(see *Play over the internet*), so anyone who has the link can open the game until you close it or stop the server.

### Good to know while driving

- Lift off or brake while turning hard to drift.
- In the air, GAS lifts the nose and BRAKE drops it. Land badly and the car rolls over.
- Grass is slow and dirt is slippery. Drifting, wheelspin and hard braking leave tyre marks.
- **Duck Pond** is the long track (a lap takes about a minute): a bridge over the water, a broken jetty with a gap
  to jump, a high road that just stops, and a row of bumps. Blue arrow strips give you a push. Fall in the water
  and you are put back with room for another run-up.
- Go the wrong way and a 5-second countdown starts. Turn round in time, or the car is put back facing the right way.

## Power-ups

There are 18. You hold one at a time. Cars near the back get more speed and attack items; leaders get more traps and defence.

| Item | What it does |
|---|---|
| **Speed** | |
| Turbo Cell | Two seconds of extra speed |
| Triple Turbo | Three short boosts, one per press |
| Spring | Jump over cars and traps. Close to a gap it throws you right across |
| Rocket Ride | Flies you along the track for a few seconds; nothing can hit you. Only for cars near the back |
| **Attack** | |
| Zap Dart | Runs along the track and stalls the first car it hits. Jump over it or block it |
| Bouncy Ball | Bounces off the walls until it hits someone. That can be you |
| Water Balloons | Throw three. They soak the car ahead and leave the road slippery |
| Drone | Flies to the car in 1st place, hangs over it for a moment, then zaps it |
| Power Cut | Slows every car ahead of you |
| Signal Jammer | Scrambles the steering of the car ahead (or the car behind, if you lead) |
| Pulse Ring | Slows every car close to you |
| **Traps** | |
| Grease Puddle | Dropped behind you; whoever drives through it spins |
| Marbles | Spill across the road behind you and trip up three cars |
| Fake Crate | Looks like a crate, but its lightning bolt is the wrong way round. Goes bang. You see your own in red |
| **Tricks** | |
| Ticking Bomb | Sticks to the nearest car. Bump another car to pass it on before the 7 seconds are up |
| Ghost | For 5 seconds nobody can see you, hit you or bump you |
| Swap | Trade places with the car ahead. If you lead, it turns into a Bubble Guard |
| Bubble Guard | Blocks the next hit, for up to 8 seconds |

After being hit you cannot be hit again for 2.5 seconds.

## Always online (Render)

The game can live on [Render](https://render.com), so it works while this PC is off. `render.yaml` holds the settings.

1. Put this folder in a GitHub repository.
2. On render.com: **New > Blueprint**, connect GitHub, pick the repository and press **Apply**.
3. After a few minutes the game is at an address like `https://lawn-bolt.onrender.com`. It is https, so tilt steering works on phones
   straight away, without the phone link.

- Every push to GitHub goes live by itself a few minutes later. Races going on at that moment are stopped.
- The free plan sleeps after about 15 minutes without visitors. The first visit after that waits about a minute.
- The free plan has a small share of one processor: one or two races at a time run well, many at once will not.
- Anyone with the address can play.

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
- **High**: sharper shadows, thick grass, darkened creases and contact points (ambient occlusion), glow on lights,
  and a floor in the mall that mirrors the shops.

The two towns use photos for the road, footpaths, walls, shutters and sky. They are fetched only when someone picks a town (about 4.5 MB on
a PC, under 1 MB on a phone). If they are late the race starts in plain colours and the photos appear when they arrive.

## Sound

Settings also has a volume slider for **Engines**, **Effects** and **Surroundings**. The speaker button mutes everything.
Browsers only allow sound after your first tap or key press.

There are no recordings: every sound is worked out in code when the game starts (`public/js/soundbank.js`).
To listen to them one by one, run `node tools/soundtest.js wav` and open the files in `sounds/`.

## Files

```
server.js               serves the game; rooms, countdown, results, and who gets and hits what
bots.js                 the computer drivers
public/js/items.js      power-up rules and numbers (durations, ranges, odds) - balance the game here
public/js/cars.js       the four cars: speed, grip, weight and so on - balance the cars here
public/js/maps.js       the tracks: shape, jumps, dirt stretches
public/js/mallplan.js   the mall's floor plan: walls, shops, gates, benches, carpets
public/js/floor.js      rules for a map without a road: walls, gates, finding the way, the computer drivers
public/js/crowd.js      where each person walks (the same on every device) and how they step aside
public/js/people.js     what the people look like
public/js/mall.js       what the mall looks like
public/js/cityplan.js   the plans of both towns: houses, stalls, gates, and the lanes the traffic drives in
public/js/traffic.js    where each vehicle is at every moment (the same on every device), and what it hits
public/js/vehicles.js   what the taxis, autos, buses, trucks and scooters look like
public/js/city.js       what both towns look like (streetkit.js has the houses, shops, stalls and the sky)
public/js/wear.js       photo walls and roads, stains and dust, and the one-time sun shadow over a whole town
public/js/tilt.js       steering by tilting the phone
public/js/autogas.js    automatic gas for phones
tunnel.js               opens and closes the secure phone link
public/js/tyres.js      the four tyres and springs of Real driving
public/js/physics.js    car handling, jumps, flips and hit effects
public/js/trackcore.js  turns a track into numbers: ramps, crate rows, the computer drivers' line
public/js/trackkit.js   road, kerbs, barriers, start gate, fences and trees, shared by the maps
public/js/garden.js, vegpatch.js, workshop.js, pond.js   what stands around each track
public/js/grass.js      the 3D grass blades that follow the camera
public/js/assets.js     loads the photo surfaces, the sky photo and the garden objects
public/js/textures.js   the surfaces still made in code: leaves, house wall, roof, ripples
public/js/world.js      loads a map; sky, sun and lights
public/assets/          the photos and models (`@s` = smaller version for phones)
tools/photos/           scripts that fetch the originals and shrink them
public/js/car.js        a car in the game: moving wheels, suspension, mud, lights
public/js/carbodies.js  the four car models (carkit.js has the parts they are built from)
public/js/soundbank.js  makes every sound
public/js/audio.js      plays and mixes the sounds (soundworker.js keeps that work off the main thread)
public/js/skids.js      tyre marks
public/js/itemfx.js     how crates, traps, drones, bombs and explosions look
public/js/main.js       game loop, camera, HUD, lobby and race flow
public/js/theme.js      sun, sky, haze and exposure of each map, and the car colours
```

## Testing

```
node tools/simtest.js    drives laps with every car on every map: lap times, jumps, flips
node tools/racetest.js   runs a full race with 7 computer cars and counts every power-up
node tools/racetest.js 3 0 swap,bomb,rocket   the same with only these items in the crates (map 3, car 0)
node tools/itemtest.js   checks what every power-up does to a car, on every track with every car
node tools/nettest.js    three players on slow connections use the power-ups on each other
node tools/jumptest.js   checks that every car can clear every gap, and what happens when it does not
node tools/realtest.js   checks Real driving with every car on every track
node tools/floortest.js  checks the mall and both towns: laps, walls, people, traffic, power-ups (`MAP=5` for one map)
node tools/gastest.js    drives every car on every map with automatic gas (takes a few minutes)
node tools/tilttest.js   checks the sums behind tilt steering
node tools/wrongway.js   checks the wrong-way countdown with every car on every track
node tools/soundtest.js  checks every sound: level, clipping, loops that close cleanly
node tools/bot.js CODE   joins your room as an extra player that drives but uses no items
```

`?auto=1&autostart=1` on the address makes the browser start a race and drive itself.
Put `REAL=1` before a test (`REAL=1 node tools/itemtest.js`) to run it with Real driving.
Add `&map=0` to `6` (4 is the mall, 5 Mumbai, 6 Ahmedabad) and `&car=0` to `3` to choose the track and the car.

## Good to know

- Each device simulates its own car and reports when it touches a puddle or dart; the server decides
  the result. It is made for playing with friends; it does not try to stop cheating.

## Photos and models

The stone, dirt, brick, wood, lawn, bark, tar, plaster and shutter photos, the skies, and the duck, pot, gnome, watering can,
hose, rocks and picnic table come from [Poly Haven](https://polyhaven.com). They are CC0: free for any
use, no credit needed.

To remake the small versions (needs Python with Pillow and numpy):

```
python tools/photos/fetch.py originals
python tools/photos/convert.py originals public/assets
node tools/photos/props.mjs originals public/assets
python tools/photos/city.py originals public/assets
```

Browsers keep these files for a week. If you change one, raise `VER` in `public/js/assets.js`.
