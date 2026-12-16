// The street plans of the two city maps. They are made up, in the manner of south Mumbai and of old Ahmedabad; they
// are not copies of real maps. 1 unit = 10 cm, x runs east, z runs south, and traffic keeps to the left.
// As with the mall, everything you can bump into is listed here once, for the rules and for the pictures.
const box = (kind, x0, x1, z0, z1, high = 120, more) => ({ kind, x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, high, ...more });
const at = (kind, x, z, w, d, high, more) => ({ kind, x, z, w, d, high, ...more });
const round = (kind, x, z, r, high, more) => ({ kind, x, z, r, high, ...more });
const area = (kind, x0, x1, z0, z1, more) => ({ kind, x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, ...more });
const E = Math.PI / 2, W = -Math.PI / 2, N = Math.PI, S = 0;                  // headings

// A lane round a block, o away from its walls, with the block on the left: along its south side it runs east
const round_ = (x0, x1, z0, z1, o) => ({ pts: [[x0 - o, z1 + o], [x1 + o, z1 + o], [x1 + o, z0 - o], [x0 - o, z0 - o]], r: o * 0.96 });
// The footpath round a block, as four strips to walk on
const pavement = (x0, x1, z0, z1, w) => [area('path', x0 - w, x1 + w, z1, z1 + w), area('path', x0 - w, x1 + w, z0 - w, z0), area('path', x0 - w, x0, z0, z1), area('path', x1, x1 + w, z0, z1)];
// things on legs or in rows
const row = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// ---------- Mumbai ----------
// A drive along the sea in the south, a cricket ground and a block of old houses with a market lane through it, a
// railway on arches overhead, and the great station along the north side.
export const seaAt = x => 384 + 50 * Math.cos(Math.PI * x / 1200);          // the sea wall is a long bow
const SEA = [-600, -480, -360, -240, -120, 0, 120, 240, 360, 480, 600];
const ringM = (o, r) => ({ pts: [[600 - o, seaAt(600) - o], ...[480, 360, 240, 120, 0, -120, -240, -360, -480].map(x => [x, seaAt(x) - o]), [-600 + o, seaAt(600) - o], [-600 + o, -400 + o], [600 - o, -400 + o]], r });

export const MUMBAI = {
  city: 'mumbai', size: { x: 600, z: 440 }, cell: 6, base: 'road', rocketHigh: 50, high: 120, gateHigh: 58,
  solids: [
    box('outer', -680, 680, -480, -400, 300), box('outer', -680, -600, -400, 384, 300), box('outer', 600, 680, -400, 150, 300), box('parapet', 600, 606, 150, 390, 8),
    ...SEA.slice(1).map((x, i) => { const a = SEA[i], za = seaAt(a), zb = seaAt(x), l = Math.hypot(x - a, zb - za); return { kind: 'parapet', x: (a + x) / 2, z: (za + zb) / 2 + 3, w: l + 4, d: 6, turn: Math.atan2(za - zb, x - a), high: 8 }; }),
    // the block in the east, with the market lane through it
    box('arches', 94, 412, -212, -176, 66), box('block', 94, 412, -176, -42, 160, { style: 'old' }), box('block', 94, 412, 22, 196, 170, { style: 'deco' }),
    // the cricket ground: a low wall with a fence, and two ways in
    box('fence', -412, -408, -212, -82, 16), box('fence', -412, -408, -18, 196, 16), box('fence', -412, -290, 192, 196, 16), box('fence', -220, -94, 192, 196, 16), box('fence', -98, -94, -212, 196, 16), box('fence', -412, -94, -212, -208, 16),
    ...row(6, i => at('pier', -380 + i * 52, -194, 9, 22, 66)),                                                   // the railway stands on these
    box('pavilion', -330, -210, -174, -146, 40), at('screen', -150, 22, 4, 34, 26),
    ...[[-392, -120], [-392, 60], [-392, 120], [-392, 176], [-330, 178], [-190, 178], [-116, 176], [-114, 34], [-114, -20], [-114, -80], [-114, -140]].map(([x, z], i) => round('tree', x, z, 3.2, 60, { size: 1 + (i % 3) * 0.18 })),
    // the palms down the middle of the sea road
    ...row(21, i => { const x = -450 + i * 45; return x > -200 && x < 20 ? null : round('palm', x, seaAt(x) - 97, 1.7, 60, { size: 0.9 + (i % 4) * 0.08 }); }).filter(Boolean),
    // footpaths: lamps, trees, stalls, letter boxes
    ...row(9, i => round('lamp', -480 + i * 120, seaAt(-480 + i * 120) - 25, 1, 70, { way: N })), ...row(8, i => round('lamp', -520 + i * 148, -373, 1, 70, { way: S })), ...[-240, -120, 0, 120].map(z => round('lamp', -573, z, 1, 70, { way: E })), ...[-260, -100, 60].map(z => round('lamp', 573, z, 1, 70, { way: W })),
    ...[[120, 220], [200, 220], [290, 220], [385, 220], [436, 150], [436, 60], [436, -90], [70, 150], [70, 70], [70, -90], [-436, 40], [-436, 130], [-436, -150]].map(([x, z], i) => round('tree', x, z, 2.6, 60, { size: 0.8 + (i % 3) * 0.14, guard: true })),
    at('stall', 250, 209, 17, 9, 22, { sells: 'snack', face: S }), at('stall', 345, 209, 17, 9, 22, { sells: 'juice', face: S }), at('stall', -330, 209, 17, 9, 22, { sells: 'coconut', face: S }), at('stall', 300, -388, 17, 9, 22, { sells: 'paper', face: S }), at('stall', 470, -388, 17, 9, 22, { sells: 'snack', face: S }), at('stall', -588, 120, 9, 17, 22, { sells: 'juice', face: E }), at('stall', 588, -30, 9, 17, 22, { sells: 'paper', face: W }),
    at('stall', -440, seaAt(440) - 12, 17, 9, 22, { sells: 'corn', face: N }), at('stall', 150, seaAt(150) - 12, 17, 9, 22, { sells: 'corn', face: N }), at('stall', 400, seaAt(400) - 12, 17, 9, 22, { sells: 'coconut', face: N }),
    round('post', 105, -232, 2.4, 14), round('post', 424, 206, 2.4, 14), round('post', -424, -222, 2.4, 14),
    // the market lane: tables of goods down both sides
    ...row(7, i => at('table', 126 + i * 42, -37, 30, 10, 9, { goods: i, face: S })), ...row(7, i => at('table', 120 + i * 42, 17, 30, 10, 9, { goods: i + 3, face: N })), at('handcart', 212, -25, 18, 9, 9), at('handcart', 330, 6, 18, 9, 9),
    // road works, and barriers round them
    at('barrier', 0, 62, 12, 2.4, 11), at('barrier', 0, 100, 12, 2.4, 11), at('barrier', 506, -235, 11, 2.4, 11),
    ...[[501, -40], [511, -80], [-501, 60], [-511, 20]].map(([x, z]) => round('cone', x, z, 1.3, 6)),
  ],
  benches: [[-580, 60, 0, 1], [-580, -60, 0, 1], [-270, seaAt(270) - 16, 1, -1], [-60, seaAt(60) - 16, 1, -1], [60, seaAt(60) - 16, 1, -1], [270, seaAt(270) - 16, 1, -1], [-380, 20, 0, 1], [580, 20, 0, -1]],
  zones: [
    { kind: 'puddle', x: 506, z: -120, r: 9 }, { kind: 'puddle', x: -320, z: -306, r: 10 }, { kind: 'puddle', x: 60, z: -10, r: 8 }, { kind: 'puddle', x: -8, z: -105, r: 8 },
    { kind: 'boost', x: 300, z: 296, w: 34, d: 11, h: E }, { kind: 'boost', x: 60, z: -306, w: 34, d: 11, h: W }, { kind: 'boost', x: -506, z: -205, w: 11, d: 34, h: S },
    { kind: 'dirt', x: -240, z: 10, w: 12, d: 70 }, area('grass', -408, -98, -208, 192),
    ...pavement(94, 412, -212, 196, 30), ...pavement(-412, -94, -212, 196, 30), area('path', 94, 412, -42, 22), area('path', -600, 600, -400, -370), area('path', -600, -570, -370, 384), area('path', 570, 600, -370, 384), ...row(19, i => area('path', -570 + i * 60, -510 + i * 60, seaAt(-540 + i * 60) - 30, 440)),
  ],
  // where people may walk
  walks: [
    area('', 64, 442, 199, 223), area('', 64, 442, -239, -215), area('', 67, 91, -200, -46), area('', 67, 91, 26, 190), area('', 415, 439, -200, -46), area('', 415, 439, 26, 190), area('', 130, 380, -30, 9), area('', 130, 380, -30, 9),
    area('', -442, -300, 199, 223), area('', -210, -64, 199, 223), area('', -442, -64, -239, -215), area('', -91, -67, -200, 50), area('', -439, -415, -200, -90), area('', -439, -415, -10, 190),
    area('', -590, 590, -397, -373), area('', -597, -573, -360, 350), area('', 573, 597, -360, 130), ...[-400, -300, -200, -100, 0, 100, 200, 300, 400].map(x => area('', x - 48, x + 48, seaAt(x) - 25, seaAt(x) - 13)), area('', -400, -110, -130, 180), area('', -400, -110, -130, 180),
  ],
  ramps: [{ x: 506, z: 150, h: N, len: 12, hw: 4.5, high: 2.2 }, { x: -300, z: 40, h: 0.5, len: 11, hw: 4.5, high: 2 }, { x: -110, z: -306, h: W, len: 12, hw: 4.5, high: 2.2 }],
  gates: [
    { x: -110, z: 313, h: E, half: 116 }, { x: 506, z: 60, h: N, half: 94 }, { x: 250, z: -10, h: W, half: 33 }, { x: 0, z: -140, h: N, half: 94 },
    { x: -230, z: -306, h: W, half: 94 }, { x: -506, z: -130, h: S, half: 94 }, { x: -255, z: 194, h: S, half: 35 },
  ],
  start: area('', -230, -40, 270, 345),               // nobody walks here while the lights are on
  // Lanes: round each block, and the other way along the outside. Nothing crosses anything.
  lanes: [
    { ...round_(94, 412, -212, 196, 48), v: 19, beat: [17, 5], shift: 0, gap: 100, fleet: ['taxi', 'van', 'taxi', 'car'] }, { ...round_(94, 412, -212, 196, 76), v: 23, beat: [17, 5], shift: 0, gap: 120, fleet: ['taxi', 'taxi', 'car', 'scooter'] },
    { ...round_(-412, -94, -212, 196, 48), v: 18, beat: [15, 6], shift: 7, gap: 110, fleet: ['taxi', 'van', 'car', 'taxi'] }, { ...round_(-412, -94, -212, 196, 76), v: 24, beat: [15, 6], shift: 7, gap: 125, fleet: ['taxi', 'car', 'scooter', 'taxi'] },
    { ...ringM(48, 110), v: 20, beat: [21, 5], shift: 3, gap: 130, fleet: ['decker', 'taxi', 'car', 'van', 'truck', 'taxi'] }, { ...ringM(76, 82), v: 25, beat: [21, 5], shift: 3, gap: 150, fleet: ['taxi', 'car', 'taxi', 'scooter'] },
  ],
};
// the middle of the lap
export const MUMBAI_ROUTE = [
  [-110, 306], [-50, 307], [40, 306], [140, 304], [250, 298], [350, 296], [430, 292], [480, 272], [503, 230], [506, 170], [506, 100], [504, 45], [482, 2], [430, -10], [360, -12], [290, -8], [220, -8], [150, -10], [80, -10], [28, -24], [6, -60], [0, -110], [0, -180],
  [-6, -250], [-34, -292], [-90, -306], [-170, -306], [-260, -306], [-350, -306], [-430, -304], [-484, -282], [-505, -235], [-506, -170], [-504, -110], [-480, -66], [-430, -50], [-370, -42], [-310, -10], [-276, 50], [-260, 120], [-255, 195], [-248, 252], [-210, 292], [-165, 304],
];

// ---------- Ahmedabad ----------
// The old city: a river in the west, two blocks of tall carved houses with lanes through them, and between them a
// market street with a stone gate of three arches. Autos everywhere.
const ringA = (o, r) => ({ pts: [[552 - o, 412 - o], [-552 + o, 412 - o], [-552 + o, -412 + o], [552 - o, -412 + o]], r });
export const AHMEDABAD = {
  city: 'ahmedabad', size: { x: 552, z: 412 }, cell: 6, base: 'road', rocketHigh: 34, high: 110, gateHigh: 38,
  solids: [
    box('outer', -552, 632, -492, -412, 220), box('outer', -552, 632, 412, 492, 220), box('outer', 552, 632, -412, 412, 220), box('parapet', -558, -552, -412, 412, 9),
    // the north block, with a lane that opens into a little square
    box('block', -372, 4, -110, -50, 110, { style: 'pol' }), box('block', -372, -30, -160, -110, 110, { style: 'pol' }), box('block', -372, 24, -232, -160, 120, { style: 'pol' }),
    box('block', 36, 372, -110, -50, 110, { style: 'pol' }), box('block', 70, 372, -160, -110, 110, { style: 'pol' }), box('block', 56, 372, -232, -160, 120, { style: 'pol' }),
    // the south block, with another
    box('block', -372, -176, 50, 110, 110, { style: 'pol' }), box('block', -372, -214, 110, 170, 110, { style: 'pol' }), box('block', -372, -200, 170, 232, 120, { style: 'pol' }),
    box('block', -144, 372, 50, 110, 110, { style: 'pol' }), box('block', -118, 372, 110, 170, 110, { style: 'pol' }), box('block', -168, 372, 170, 232, 120, { style: 'pol' }),
    // the gate of three arches
    box('arch', 206, 230, -50, -41, 78), box('arch', 206, 230, -24, -14, 78), box('arch', 206, 230, 14, 24, 78), box('arch', 206, 230, 41, 50, 78),
    round('birdhouse', -8, -136, 3.6, 46), round('birdhouse', -134, 142, 3.6, 46), round('well', -192, 128, 5, 7),
    // the market street: stalls in front of the houses, and what stands about
    ...row(15, i => { const x = -350 + i * 48; return Math.abs(x - 20) < 36 || Math.abs(x - 218) < 30 ? null : at('table', x, -42, 30, 10, 9, { goods: i, face: S }); }).filter(Boolean),
    ...row(15, i => { const x = -346 + i * 48; return Math.abs(x + 160) < 36 || Math.abs(x - 218) < 30 ? null : at('table', x, 42, 30, 10, 9, { goods: i + 5, face: N }); }).filter(Boolean),
    at('handcart', 120, 20, 18, 9, 9), at('handcart', -60, -16, 18, 9, 9), at('handcart', -250, 21, 18, 9, 9), round('tree', -70, 14, 3.4, 60, { size: 1.15 }), round('tree', 300, -24, 3, 60, { size: 0.9 }),
    at('cow', 70, -20, 7, 22, 13, { lying: false }), at('cow', -110, 2, 20, 8, 8, { lying: true }), at('cow', 542, -180, 8, 20, 8, { lying: true }), at('cow', -30, -400, 22, 7, 13, { lying: false }), at('cow', 250, 400, 22, 7, 13, { lying: false }), at('cow', -384, 180, 8, 20, 8, { lying: true }),
    // footpaths
    ...[-460, -320, -180, -40, 100, 240, 380].flatMap(x => [round('lamp', x, -393, 1, 60, { way: S }), round('lamp', x + 30, 393, 1, 60, { way: N })]), ...[-250, -90, 90, 250].flatMap(z => [round('lamp', -533, z, 1, 60, { way: E }), round('lamp', 533, z, 1, 60, { way: W })]),
    ...[[-394, -170], [-394, -100], [-394, 110], [394, -170], [394, -90], [394, 120], [394, 190], [-300, 252], [-80, 252], [60, 252], [200, 252], [320, 252], [-280, -252], [-120, -252], [150, -252], [290, -252]].map(([x, z], i) => round('tree', x, z, 2.6, 60, { size: 0.75 + (i % 3) * 0.15, guard: true })),
    at('stall', -200, -400, 17, 9, 22, { sells: 'snack', face: S }), at('stall', 60, -400, 17, 9, 22, { sells: 'juice', face: S }), at('stall', 330, -400, 17, 9, 22, { sells: 'kite', face: S }), at('stall', -260, 400, 17, 9, 22, { sells: 'kite', face: N }), at('stall', 20, 400, 17, 9, 22, { sells: 'snack', face: N }), at('stall', 320, 400, 17, 9, 22, { sells: 'paper', face: N }),
    at('stall', 540, -60, 9, 17, 22, { sells: 'juice', face: W }), at('stall', 540, 150, 9, 17, 22, { sells: 'corn', face: W }), at('stall', -542, 30, 9, 17, 22, { sells: 'corn', face: E }), at('stall', -542, 200, 9, 17, 22, { sells: 'kite', face: E }), at('stall', -542, -180, 9, 17, 22, { sells: 'coconut', face: E }),
    round('post', 385, -243, 2.4, 14), round('post', -385, 243, 2.4, 14),
    // the market is closed to traffic
    ...[[384, -30], [384, 30], [-384, -30], [-384, 30]].map(([x, z]) => at('barrier', x, z, 2.4, 16, 11)), at('barrier', 460, -230, 16, 2.4, 11), at('barrier', -230, 320, 2.4, 12, 11),
    ...row(5, i => at('parked', 262 + i * 11, 240, 7, 15, 11)), ...row(4, i => at('parked', -240 + i * 11, -241, 7, 15, 11)), ...row(3, i => at('parked', 79 + i * 11, -151, 7, 15, 11)).slice(0, 0),
  ],
  benches: [[-538, 100, 0, 1], [-538, -60, 0, 1], [-538, 270, 0, 1], [538, 40, 0, -1], [-60, 400, 1, -1], [140, -400, 1, 1], [-330, -24, 1, 1]],
  zones: [
    { kind: 'puddle', x: -420, z: 0, r: 8 }, { kind: 'puddle', x: 300, z: 320, r: 9 }, { kind: 'puddle', x: 36, z: -146, r: 6 }, { kind: 'puddle', x: -160, z: 80, r: 6 },
    { kind: 'boost', x: 130, z: 320, w: 34, d: 11, h: E }, { kind: 'boost', x: -120, z: -320, w: 34, d: 11, h: W }, { kind: 'boost', x: -460, z: -170, w: 11, d: 34, h: S },
    area('dirt', 4, 36, -110, -50), area('dirt', -30, 70, -160, -110), area('dirt', 24, 56, -232, -160), area('dirt', -176, -144, 50, 110), area('dirt', -214, -118, 110, 170), area('dirt', -200, -168, 170, 232),
    area('path', -372, 372, -50, 50), ...pavement(-372, 372, -232, 232, 26), area('path', -552, 552, -412, -386), area('path', -552, 552, 386, 412), area('path', 526, 552, -386, 386), area('path', -552, -526, -386, 386),
  ],
  walks: [
    area('', -340, 190, -32, 32), area('', -340, 190, -32, 32), area('', -340, 190, -32, 32), area('', 240, 365, -30, 30), area('', 8, 32, -105, -55), area('', -26, 66, -157, -113), area('', -172, -148, 55, 105), area('', -210, -122, 113, 167),
    area('', -398, 0, -255, -235), area('', 70, 398, -255, -235), area('', -150, 398, 235, 255), area('', -395, -375, -225, -60), area('', -395, -375, 60, 225), area('', 375, 395, -225, -60), area('', 375, 395, 60, 225),
    area('', -542, 542, -409, -390), area('', -542, 542, 390, 409), area('', 531, 549, -370, 370), area('', -549, -531, -370, 370),
  ],
  ramps: [{ x: 460, z: 190, h: N, len: 12, hw: 4.5, high: 2.2 }, { x: -220, z: -320, h: W, len: 12, hw: 4.5, high: 2.2 }, { x: 110, z: -14, h: W, len: 11, hw: 4.5, high: 2 }],
  gates: [
    { x: -40, z: 320, h: E, half: 94 }, { x: 460, z: 110, h: N, half: 94 }, { x: 180, z: 0, h: W, half: 50 }, { x: 40, z: -200, h: N, half: 16 },
    { x: -180, z: -320, h: W, half: 94 }, { x: -460, z: -110, h: S, half: 94 }, { x: -290, z: 0, h: E, half: 50 }, { x: -184, z: 205, h: S, half: 16 },
  ],
  start: area('', -170, 30, 280, 350),
  lanes: [
    { ...round_(-372, 372, -232, 232, 42), v: 18, beat: [16, 5], shift: 0, gap: 95, fleet: ['auto', 'auto', 'van', 'car'] }, { ...round_(-372, 372, -232, 232, 64), v: 23, beat: [16, 5], shift: 0, gap: 100, fleet: ['auto', 'scooter', 'scooter', 'car', 'auto'] },
    { ...ringA(44, 110), v: 19, beat: [19, 6], shift: 8, gap: 105, fleet: ['bus', 'auto', 'car', 'auto', 'van', 'truck'] }, { ...ringA(72, 82), v: 24, beat: [19, 6], shift: 8, gap: 110, fleet: ['auto', 'scooter', 'car', 'scooter', 'auto'] },
  ],
};
export const AHMEDABAD_ROUTE = [
  [-40, 320], [40, 320], [130, 320], [220, 320], [310, 320], [390, 312], [436, 292], [455, 250], [460, 190], [460, 120], [454, 60], [432, 14], [384, 0], [320, 0], [260, 0], [218, 0], [170, 0], [110, 2], [60, 6], [28, -12], [20, -48], [20, -90], [24, -130], [39, -165], [40, -210],
  [34, -262], [4, -300], [-50, -315], [-120, -320], [-210, -320], [-300, -320], [-380, -312], [-434, -290], [-455, -250], [-460, -180], [-460, -110], [-454, -55], [-430, -12], [-384, 0], [-320, 0], [-260, 0], [-210, 6], [-172, 26], [-160, 62], [-161, 100], [-174, 142], [-184, 180], [-184, 225],
  [-178, 270], [-150, 304], [-100, 315],
];
