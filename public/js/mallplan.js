// The floor plan of Sabarmati Square, a made-up shopping mall. 1 unit = 10 cm, x runs east, z runs south.
// Everything that you can bump into is listed here once: the rules (floor.js), the people (crowd.js) and
// the pictures (mall.js) all read this same list, so what you see is what you hit.
const box = (kind, x0, x1, z0, z1, high = 60) => ({ kind, x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, high });
const at = (kind, x, z, w, d, high) => ({ kind, x, z, w, d, high });
const round = (kind, x, z, r, high) => ({ kind, x, z, r, high });

// The west half. The east half is the same plan turned half way round.
const block = [
  box('block', -330, -120, -110, -40), box('block', -190, -120, -40, 110),
  box('wall', -330, -326, 8, 110), box('wall', -330, -326, -40, -30), box('wall', -330, -262, 106, 110), box('wall', -226, -190, 106, 110),      // the shop you can drive through
  at('rack', -214, -8, 30, 9, 13), at('rack', -214, 24, 30, 9, 13), at('rack', -214, 56, 30, 9, 13), at('rack', -306, 74, 9, 34, 13), round('table', -252, 32, 7, 8), at('till', -282, -30, 30, 7, 10),
];
const turned = list => list.map(s => ({ ...s, x: -s.x, z: -s.z }));

export const MALL = {
  size: { x: 450, z: 210 }, atrium: 120, blockZ: 110, high: 60,
  solids: [
    box('outer', -460, 460, -220, -210), box('outer', -460, 460, 210, 220), box('outer', -460, -450, -210, 210), box('outer', 450, 460, -210, 210),
    ...block, ...turned(block),
    // the atrium
    round('fountain', 0, -30, 26, 7), at('escalator', 0, -152, 30, 72, 40), round('desk', 0, 142, 9, 10),
    ...[[-26, 118], [26, 118], [-108, 22], [108, 22], [-38, -92], [38, -92], [-112, -168], [112, -168], [-60, 190], [60, 190]].map(([x, z]) => round('planter', x, z, 5, 8)),
    // kiosks and flower beds in the corridors and end halls
    at('kiosk', 235, 158, 26, 15, 24), at('kiosk', 252, -164, 26, 15, 24), at('kiosk', -238, -158, 26, 15, 24), at('kiosk', -300, 196, 26, 15, 24),
    at('bed', 386, 15, 16, 70, 7), at('bed', -386, 15, 16, 70, 7),
    ...[[320, 128], [150, 196], [160, -196], [330, -190], [-150, -196], [-322, -190], [-262, 126], [-140, 124], [430, 150], [-430, 150], [430, -180], [-430, -180]].map(([x, z]) => round('planter', x, z, 5, 8)),
    round('sign', 55, 42, 1.4, 7), round('sign', -334, -163, 1.4, 7), round('sign', 411, 124, 1.4, 7),      // 'wet floor'
    round('pillar', 360, 196, 4, 60), round('pillar', -360, -196, 4, 60), round('pillar', 360, -130, 4, 60), round('pillar', -360, 130, 4, 60),
  ],
  // Benches: only the legs are solid. A car fits underneath. [x, z, along, face]. along: 1 = the long side runs east-west. face: the side people sit on
  benches: [[-95, 60, 0, 1], [95, 60, 0, -1], [-66, -70, 0, 1], [66, -70, 0, -1], [290, 201, 1, -1], [190, -119, 1, -1], [-190, -201, 1, 1], [-290, -119, 1, -1], [441, 40, 0, -1], [-441, 40, 0, 1], [441, -40, 0, -1], [-441, -40, 0, 1]],
  // Other floors than polished tile. Tiles are a bit slippery, carpet grips but is slower, a wet patch slides
  zones: [
    { kind: 'carpet', x: -258, z: 33, w: 136, d: 146 }, { kind: 'carpet', x: 258, z: -33, w: 136, d: 146 }, { kind: 'carpet', x: 0, z: 142, r: 24 },
    { kind: 'wet', x: 46, z: 36, r: 12 }, { kind: 'wet', x: -334, z: -152, r: 12 }, { kind: 'wet', x: 400, z: 118, r: 11 },
    { kind: 'belt', x: 353, z: -55, w: 13, d: 80, h: 0 }, { kind: 'belt', x: -225, z: -190, w: 84, d: 13, h: -Math.PI / 2 },      // moving walkways: they push you along
  ],
  // Display ramps. x, z: the middle of the low edge. h: the way up
  ramps: [{ x: 312, z: 160, h: -Math.PI / 2, len: 11, hw: 4.5, high: 2.1 }, { x: -150, z: -150, h: -Math.PI / 2, len: 11, hw: 4.5, high: 2.1 }, { x: -104, z: 112, h: 2.2, len: 10, hw: 4.5, high: 1.8 }],
  // Gates go right across, from wall to wall, so nobody can miss one. x, z: the middle. h: the way through
  gates: [
    { x: -190, z: 160, h: Math.PI / 2, half: 50 }, { x: 135, z: -160, h: Math.PI / 2, half: 50 }, { x: 390, z: 70, h: 0, half: 60 },
    { x: 180, z: 160, h: -Math.PI / 2, half: 50 }, { x: -135, z: -160, h: -Math.PI / 2, half: 50 }, { x: -390, z: -70, h: 0, half: 60 },
  ],
  // where the two short cuts are, so that drivers can be told to leave them alone
  doors: [{ x: -328, z: -11, w: 6, d: 40 }, { x: -244, z: 108, w: 38, d: 6 }, { x: 328, z: 11, w: 6, d: 40 }, { x: 244, z: -108, w: 38, d: 6 }],
};

// The line through the middle of the lap: for the grid, the crates and things that fly
export const MALL_ROUTE = [
  [-190, 160], [-150, 158], [-105, 142], [-55, 108], [0, 72], [48, 30], [78, -25], [100, -90], [130, -134], [180, -146], [250, -136], [310, -146], [362, -152],
  [396, -120], [416, -70], [420, 20], [414, 90], [388, 138], [340, 166], [290, 184], [235, 188], [180, 174], [140, 160], [105, 142], [55, 108], [0, 72],
  [-48, 30], [-78, -25], [-100, -90], [-130, -138], [-180, -146], [-238, -134], [-300, -146], [-362, -150], [-396, -120], [-416, -70], [-420, 20], [-414, 90], [-388, 138], [-335, 160], [-270, 160],
];
