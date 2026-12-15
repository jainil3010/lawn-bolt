// The tracks: where the lap runs, what it is made of, where the ramps and crates are.
// Pure data (no three.js): the browser, the server and the test tools all read this file.
// What each place looks like is in garden.js, vegpatch.js and workshop.js.
import { buildTrack } from './trackcore.js';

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
];

const built = new Map();
export const clampMap = i => (Number.isInteger(i) && i >= 0 && i < MAPS.length ? i : 0);
// The finished track for a map, worked out once.
export function trackFor(i) {
  i = clampMap(i);
  if (!built.has(i)) { const t = buildTrack(MAPS[i].cfg); t.map = MAPS[i]; built.set(i, t); }
  return built.get(i);
}
