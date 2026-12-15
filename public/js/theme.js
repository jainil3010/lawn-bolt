// The whole look of the game lives here: change these values to re-theme it.
export const THEME = {
  name: 'Golden hour island',
  sky: { top: 0x24468c, mid: 0xf79a5c, horizon: 0xffd596, below: 0x5b4a6e },
  sunDir: [0.55, 0.36, -0.75],          // direction towards the sun
  sunDisc: 0xffc070,
  sunLight: { color: 0xffc48a, intensity: 3.1 },
  hemi: { sky: 0xb9c6ff, ground: 0x8a6748, intensity: 1.15 },
  fog: { color: 0xf5b98a, near: 140, far: 1500 },
  exposure: 1.0,
  sea: 0x1d6f8f,
  grass: [0x6f9a3e, 0x93ad4c],
  dryGrass: 0xb29f5c,
  rock: 0x8c7a66,
  sand: 0xe6cc92,
  asphalt: '#4d4c56',
  kerb: ['#d8402f', '#f2efe6'],
  wall: { base: '#ece7dc', a: '#f08a24', b: '#1c8a9a' },
  pine: [0x2f6b3a, 0x3f7d3a, 0x4b8a45],
  leaf: [0x6d9a3a, 0x8fae42, 0xb39a3a, 0xc9783a],
  trunk: 0x6b4a32,
  cloud: 0xffe2cf,
  farIsland: 0x8a7fa6,
  accent: 0xf08a24,
  accent2: 0x1c8a9a,
};

export const CAR_COLORS = [
  { name: 'Ember', hex: 0xe8412c },
  { name: 'Tide', hex: 0x1e88d8 },
  { name: 'Citrus', hex: 0xf5b921 },
  { name: 'Mint', hex: 0x22b573 },
  { name: 'Violet', hex: 0x8e4fd6 },
  { name: 'Ghost', hex: 0xeef0f2 },
  { name: 'Coral', hex: 0xff6f91 },
  { name: 'Onyx', hex: 0x23252b },
];
