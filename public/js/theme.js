// Light and air of each place. Change these values to re-theme a map.
//   sunDir: towards the main light.  sky: which backdrop and how bright it looks.
//   skyLight: how strongly the surroundings fill the shadows.  fog.light: the fog colour when effects are on.
export const PLACES = {
  garden: {
    sunDir: [0.528, 0.62, 0.384],      // same compass direction as in the sky photo, but lower for longer shadows
    sunLight: { color: 0xffe9c9, intensity: 9 }, sky: 'photo', brightness: 3.6, skyLight: 3.2,
    fog: { color: 0xc9d5dc, light: [0.95, 1.05, 1.16], near: 150, far: 1700 }, exposure: 0.72,
  },
  vegpatch: {
    sunDir: [0.62, 0.4, 0.5],
    sunLight: { color: 0xffb270, intensity: 9.5 }, sky: 'evening', brightness: 2.7, skyLight: 2.3,
    fog: { color: 0xd9b48c, light: [1.5, 1.02, 0.66], near: 120, far: 1300 }, exposure: 0.78,
  },
  pond: {
    sunDir: [0.5, 0.74, 0.364],
    sunLight: { color: 0xfff1da, intensity: 9 }, sky: 'photo', brightness: 3.8, skyLight: 3.3,
    fog: { color: 0xcbdbe0, light: [0.94, 1.08, 1.16], near: 190, far: 1900 }, exposure: 0.72,
  },
  workshop: {
    sunDir: [0.3, 1, 0.24],
    sunLight: { color: 0xfff1dc, intensity: 5 }, sky: 'room', brightness: 1, skyLight: 0.5,
    fog: { color: 0x6f6e6a, light: [0.3, 0.3, 0.29], near: 160, far: 1500 }, exposure: 0.8,
  },
  mall: {
    sunDir: [0.22, 1, 0.16],
    sunLight: { color: 0xfff0d8, intensity: 3.4 }, sky: 'mall', brightness: 1, skyLight: 0.4,
    fog: { color: 0xd8cfbf, light: [0.8, 0.76, 0.68], near: 260, far: 2600 }, exposure: 0.78,
  },
  // The streets have painted skies (streetkit.js). The sun stands high, so the houses cast their shade on the footpaths.
  mumbai: {
    sunDir: [0.34, 0.82, 0.46],
    sunLight: { color: 0xfff0d6, intensity: 8 }, sky: 'coast', brightness: 1.7, skyLight: 1.5,
    paint: { top: '#3f78b4', mid: '#7fb0d6', low: '#d6e2e2', ground: '#8d8c86', cloud: '255,253,248', sun: '255,240,205' },
    fog: { color: 0xc4d3d8, light: [1.02, 1.12, 1.16], near: 300, far: 3600 }, exposure: 0.74,
  },
  ahmedabad: {
    sunDir: [-0.42, 0.78, 0.4],
    sunLight: { color: 0xffe2b4, intensity: 8.4 }, sky: 'dust', brightness: 1.7, skyLight: 1.4,
    paint: { top: '#4c86bd', mid: '#9cc0d6', low: '#eedfc2', ground: '#a3906f', cloud: '255,248,236', sun: '255,222,165' },
    fog: { color: 0xe0cfae, light: [1.3, 1.14, 0.9], near: 260, far: 3000 }, exposure: 0.74,
  },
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
