// The tracks: where the lap runs, what it is made of, where the ramps and crates are.
// Pure data (no three.js): the browser, the server and the test tools all read this file.
// What each place looks like is in garden.js, vegpatch.js and workshop.js.
import { buildTrack } from './trackcore.js';
import { Floor } from './floor.js';
import { MALL, MALL_ROUTE } from './mallplan.js';
import { MUMBAI, MUMBAI_ROUTE, AHMEDABAD, AHMEDABAD_ROUTE } from './cityplan.js';

const COMMON = {
  // Scale: the cars are RC size, and 1 unit is about 10 cm (a car is ~4 units long).
  halfWidth: 6.5,      // track half width
  kerbWidth: 0.9,      // edging outside the track
  wallOffset: 11,      // barrier distance from the centre line
  samples: 1000,
};

// points: a closed loop. The start/finish line is at the first point, travelling towards the second.
// ramps:  in units along the lap. They rise over `len`, then drop away. lat/hw = sideways position and half width.
// dirt:   loose stretches (everything else is the hard surface). crateRows: distance along the lap.
// heights, gaps, decks, whoops, mounds, pads: raised roads, holes in them, plank and earth stretches you can drive on
// from edge to edge, rows of bumps, and strips that give you a push. See roadY() in trackcore.js.
// ground: which sounds and dust the surfaces make.
export const MAPS = [
  {
    id: 'garden', name: 'Back Garden', blurb: 'Stone and dirt round the lawn, with one big jump.', place: 'garden',
    ground: { road: 'stone', loose: 'dirt', off: 'grass' }, air: 'birds',
    cfg: {
      ...COMMON,
      points: [
        [-10, -80], [50, -80], [105, -74], [135, -40], [116, 0], [68, 2], [25, -28],
        [-20, -28], [-34, 12], [8, 42], [66, 41], [113, 42], [132, 49], [139, 66], [132, 84], [113, 91],
        [60, 92], [0, 92], [-60, 92], [-112, 88], [-139, 60], [-127, 22], [-136, -18],
        [-131, -54], [-104, -78], [-60, -80],
      ],
      ramps: [
        { m: 715, len: 11, h: 2.3, lat: 0, hw: 7.4 },       // the big one, full width
        { m: 500, len: 9, h: 1.7, lat: 3.4, hw: 2.8 },      // optional, left side only
      ],
      dirt: [[180, 300], [845, 985]],
      crateRows: [75, 285, 465, 660, 800, 1095],
    },
  },
  {
    id: 'veg', name: 'Veg Patch', blurb: 'Evening rally on loose dirt. Three jumps between the sunflowers.', place: 'vegpatch',
    ground: { road: 'stone', loose: 'dirt', off: 'grass' }, air: 'evening',
    cfg: {
      ...COMMON,
      points: [
        [-20, 92], [-70, 92], [-118, 88], [-142, 62], [-126, 34], [-84, 34], [-46, 44], [-17, 37], [-3, 15], [-14, -7], [-45, -12],
        [-92, -10], [-134, -22], [-142, -56], [-112, -80], [-62, -78], [-12, -66], [32, -76], [80, -80], [121, -75], [143, -44],
        [136, -14], [112, -4], [86, -14], [62, -14], [42, 4], [50, 32], [80, 40], [112, 41], [132, 48], [139, 65], [132, 83], [112, 90], [74, 92], [30, 92],
      ],
      ramps: [
        { m: 200, len: 9, h: 1.6, lat: -3.4, hw: 2.8 },
        { m: 702, len: 10, h: 1.9, lat: 0, hw: 7.4 },
        { m: 1140, len: 10, h: 2.0, lat: 0, hw: 7.4 },
      ],
      dirt: [[40, 560], [640, 1120]],
      crateRows: [70, 330, 480, 600, 790, 900, 1060],
    },
  },
  {
    id: 'workshop', name: 'The Workshop', blurb: 'Smooth concrete indoors. Fast, tight and grippy.', place: 'workshop',
    ground: { road: 'concrete', loose: 'sawdust', off: 'carpet' }, air: 'indoors',
    cfg: {
      ...COMMON,
      points: [
        [0, 72], [52, 72], [98, 70], [122, 48], [112, 20], [78, 14], [46, 26], [14, 22], [8, -8], [34, -26],
        [78, -22], [108, -30], [126, -50], [117, -74], [92, -83], [46, -83], [4, -80], [-28, -62], [-34, -28], [-32, 2], [-38, 24], [-58, 34],
        [-78, 22], [-83, -4], [-84, -42], [-90, -64], [-108, -73], [-125, -63], [-131, -40], [-132, -6], [-130, 32], [-112, 64], [-70, 73], [-30, 72],
      ],
      ramps: [
        { m: 510, len: 10, h: 2.0, lat: 0, hw: 7.4 },
        { m: 930, len: 9, h: 1.6, lat: 3.4, hw: 2.8 },
      ],
      dirt: [[560, 640]],
      crateRows: [60, 225, 350, 480, 690, 880, 1040],
    },
  },
  {
    id: 'pond', name: 'Duck Pond', blurb: 'The long one. Over the bridge, then leap the gap in the jetty, or get wet.', place: 'pond',
    ground: { road: 'stone', loose: 'dirt', off: 'grass', deck: 'planks' }, air: 'birds',
    cfg: {
      ...COMMON, samples: 1764,      // the same spacing as the shorter laps
      points: [
        [-40, -130], [30, -130], [100, -130], [170, -128], [212, -112], [232, -76], [214, -38], [206, -4], [228, 32], [234, 76], [212, 112], [168, 126], [126, 108], [92, 78],
        [52, 62], [8, 66], [-36, 56], [-82, 64], [-118, 88], [-154, 118], [-196, 116], [-224, 84], [-226, 44], [-222, 12], [-200, -8], [-165, -12],
        [-120, -12], [-60, -12], [0, -12], [60, -12], [110, -13], [150, -18], [170, -40], [154, -64], [115, -70],
        [60, -70], [0, -70], [-60, -70], [-120, -70], [-176, -70], [-214, -78], [-228, -104], [-208, -126], [-170, -131], [-110, -130],
      ],
      ramps: [
        { m: 118, len: 9, h: 1.6, lat: 3.4, hw: 2.8 },
        { m: 1280, len: 10, h: 1.9, lat: 0, hw: 10.9 },     // the lip before the gap
      ],
      heights: [
        [640, 0], [702, 6], [770, 6], [834, 0],                                             // the bridge
        [1176, 0], [1238, 5], [1290, 5, 'straight'], [1316, 3.8], [1372, 3.8], [1428, 0],   // the broken jetty
        [1578, 0], [1632, 5], [1662, 5], [1662, 0],                                         // the high road, which just stops
      ],
      gaps: [[1290, 1316]],
      decks: [[640, 834], [1176, 1428], [1578, 1661]],
      whoops: [{ m: 1722, n: 5, len: 15, h: 0.9 }], mounds: [[1718, 1801]],
      pads: [{ m: 1246, len: 9, lat: 0, hw: 2.6 }, { m: 1596, len: 9, lat: -3.6, hw: 2.4 }],
      dirt: [[380, 530], [860, 1090], [1661, 1960]],
      crateRows: [70, 235, 420, 590, 736, 930, 1140, 1440, 1560, 1700, 1860, 2050],
    },
  },
  {
    // An open floor: no road, just gates. The points are only the middle line; the floor plan is in mallplan.js, the rules in floor.js.
    id: 'mall', name: 'Sabarmati Square', blurb: 'A busy shopping mall with no road. Follow the arrow through the gates, find your own way and mind the people.', place: 'mall',
    ground: { road: 'tile', loose: 'carpet', off: 'carpet' }, air: 'mall',
    cfg: {
      ...COMMON, points: MALL_ROUTE, ramps: [], dirt: [], floor: MALL, crowd: { seed: 7, walkers: 96 },
      crateLats: [-9, -3, 3, 9], crateRows: [60, 250, 430, 600, 790, 985, 1150, 1330, 1500, 1690, 1880, 2080],
    },
  },
  {
    // Streets: open floors too, with real-size traffic (traffic.js). The plans are in cityplan.js.
    id: 'mumbai', name: 'Mumbai Streets', blurb: 'Real traffic, and you are 40 cm long. Along the sea, through the market, past the station and over the cricket ground. Buses are high enough to drive under.', place: 'mumbai',
    ground: { road: 'concrete', loose: 'grass', off: 'grass' }, air: 'city',
    cfg: {
      ...COMMON, samples: 1400, points: MUMBAI_ROUTE, ramps: [], dirt: [], floor: MUMBAI, crowd: { seed: 11, walkers: 92 },
      crateLats: [-5.4, -1.8, 1.8, 5.4], crateRows: [90, 230, 380, 540, 930, 1060, 1190, 1600, 1800, 2085, 2370, 2510, 2650, 2860],
    },
  },
  {
    id: 'ahmedabad', name: 'Ahmedabad Streets', blurb: 'The old city on a kite day. Dodge the autos, shoot through the stone gate and find your way down the lanes between the houses.', place: 'ahmedabad',
    ground: { road: 'concrete', loose: 'dirt', off: 'dirt' }, air: 'bazaar',
    cfg: {
      ...COMMON, samples: 1400, points: AHMEDABAD_ROUTE, ramps: [], dirt: [], floor: AHMEDABAD, crowd: { seed: 23, walkers: 100 },
      crateLats: [-5.4, -1.8, 1.8, 5.4], crateRows: [90, 250, 400, 555, 860, 980, 1100, 1300, 1600, 1760, 2000, 2130, 2330, 2480, 2640],
    },
  },
];

const built = new Map();
export const clampMap = i => (Number.isInteger(i) && i >= 0 && i < MAPS.length ? i : 0);
// The finished track for a map, worked out once.
export function trackFor(i) {
  i = clampMap(i);
  if (!built.has(i)) { const t = buildTrack(MAPS[i].cfg); t.map = MAPS[i]; if (t.cfg.floor) t.floor = new Floor(t.cfg.floor, t); built.set(i, t); }
  return built.get(i);
}
