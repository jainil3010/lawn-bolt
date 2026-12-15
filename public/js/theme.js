// The whole look of the game lives here: change these values to re-theme it.
export const THEME = {
  name: 'Sunny backyard',
  sunDir: [0.528, 0.62, 0.384],        // towards the sun: same compass direction as in the sky photo, but lower for longer shadows
  sunLight: { color: 0xffe9c9, intensity: 9 },
  sky: { brightness: 3.6 },            // how bright the sky photo looks behind the garden
  skyLight: 3.2,                       // how strongly the sky fills the shadows
  fog: { color: 0xc9d5dc, light: [0.95, 1.05, 1.16], near: 150, far: 1700 },
  exposure: 0.72,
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
