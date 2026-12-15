// The whole look of the game lives here: change these values to re-theme it.
export const THEME = {
  name: 'Sunny backyard',
  sky: { top: 0x2f7fd0, mid: 0x8cc6ee, horizon: 0xe6f2f2, below: 0x7f9a6a },
  sunDir: [0.42, 0.62, 0.5],           // direction towards the sun
  sunDisc: 0xfff0c8,
  sunLight: { color: 0xfff0d2, intensity: 3.0 },
  hemi: { sky: 0xcfe4ff, ground: 0x6f7d45, intensity: 1.35 },
  fog: { color: 0xd9e8ea, near: 260, far: 1500 },
  exposure: 0.95,
  lawn: [0x5c8f34, 0x7cab45],
  blade: [0x5f9a35, 0x76b040, 0x4f8530],
  dirt: '#8a6240',
  brick: ['#b5573c', '#a24a33', '#c06a4a'],
  fence: 0xb88d5c,
  terracotta: 0xc4683f,
  trunk: 0x6b4a32,
  leaf: [0x4f8a3a, 0x68a045, 0x7db04c],
  cloud: 0xffffff,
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
