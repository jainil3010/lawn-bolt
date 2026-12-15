// The whole look of the game lives here: change these values to re-theme it.
export const THEME = {
  name: 'Sunny backyard',
  sunDir: [0.42, 0.58, 0.5],           // direction towards the sun
  sunLight: { color: 0xffe9c9, intensity: 9 },
  // the sky is simulated: haze, blueness, glow round the sun, and clouds
  sky: { turbidity: 2.4, rayleigh: 1.1, mie: 0.004, cloudCover: 0.42, cloudDensity: 0.5, cloudScale: 0.0002, brightness: 1 },
  skyLight: 1,                         // how strongly the sky fills the shadows
  bounce: [0.09, 0.11, 0.035],         // light coming back up off the lawn
  fog: { color: 0xc9d5dc, light: [0.95, 1.05, 1.16], near: 150, far: 1700 },
  exposure: 0.62,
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
