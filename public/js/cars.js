// The cars you can pick, and everything that makes them drive differently.
// Pure numbers (no three.js): the browser, the server and the test tools all read this file.
// 1 unit = about 10 cm. Speeds are units per second, forces are units per second squared.

const BASE = {
  maxSpeed: 40,       // used for the power curve; real top speed is close to this
  accel: 30,
  brake: 46,
  revAccel: 18,
  revMax: 11,
  drag: 0.12,
  coast: 5,           // how hard the motor holds the car back when you let go
  punch: 0,           // how quickly the motor answers the throttle (0 = at once)
  steerIn: 6.5, steerOut: 12,          // steering speed: turning in, and straightening up
  yawMax: 2.9,        // tightest turn at low speed
  grip: 7,            // how fast sideways sliding dies away on the hard surface
  gripSlide: 2.5,     // when you lift off or brake while turning hard: drift
  gripDirt: 3.4,
  gripGrass: 3.0,
  latLimit: 44,       // cornering force: hard surface, dirt, grass
  latLimitDirt: 36,
  latLimitGrass: 24,
  grassMax: 17,       // grass slows you towards this speed
  dirtDrag: 0,        // speed lost to loose dirt
  traction: [1e9, 1e9, 1e9],           // most push the tyres can put down: hard surface, dirt, grass. More than that spins the wheels
  powerSlide: 0,      // how much spinning wheels let the tail step out
  trail: 0,           // braking loads the front tyres: turns in harder...
  tail: 0,            // ...and unloads the back ones: the tail gets lighter
  push: 0,            // power lifts the nose: the car runs wide
  share: 0,           // tyres busy braking or pulling have less left for cornering
  scrub: 0,           // speed lost by turning hard
  mass: 1,            // against other cars
  flipAt: 27,         // hitting a barrier harder than this turns the car over
  tipAt: 0.95,        // landing steeper than this turns the car over
  airPitch: 1.5,      // how quickly the throttle and brake tip the car in the air
  ai: { lat: 40, latDirt: 40, brake: 26 },   // what the computer drivers may ask of the car
  // chassis (below): half the width between the wheels, half the length, height of the weight, driven wheels. For real driving, see tyres.js
};

export const TODAY = BASE;       // the original buggy, kept as a yardstick for tools/simtest.js

export const CARS = [
  {
    id: 'skipper', name: 'Skipper', kind: '2WD buggy', blurb: 'Does everything well. Lift off in a bend and the tail swings round.',
    bars: { speed: 7, accel: 7, handling: 7, offroad: 6, weight: 4 }, drive: 'rear', sound: 'brushed',
    spec: { ...BASE, chassis: { half: 1.24, base: 1.45, high: 0.5, drive: 'rear' }, maxSpeed: 41, punch: 14, traction: [34, 25, 17], powerSlide: 0.45, trail: 0.16, tail: 0.28, push: 0.06, share: 0.2, scrub: 0.03, latLimit: 46, latLimitDirt: 38, gripDirt: 4.0, ai: { lat: 41, latDirt: 33, brake: 26 } },
  },
  {
    id: 'razor', name: 'Razor', kind: 'Road racer', blurb: 'Fastest on stone and concrete. Nervous on dirt, hopeless on grass.',
    bars: { speed: 10, accel: 7, handling: 9, offroad: 2, weight: 3 }, drive: 'all', sound: 'brushless',
    spec: { ...BASE, chassis: { half: 0.88, base: 1.36, high: 0.32, drive: 'all' }, maxSpeed: 43, accel: 30, brake: 54, punch: 22, steerIn: 8.5, steerOut: 14, grip: 10, gripSlide: 3.6, gripDirt: 3.4, gripGrass: 1.9, latLimit: 52, latLimitDirt: 33, latLimitGrass: 17, grassMax: 11, dirtDrag: 0.07, traction: [44, 20, 9], powerSlide: 0.25, trail: 0.08, tail: 0.12, push: 0.04, share: 0.14, scrub: 0.04, mass: 0.85, flipAt: 25, tipAt: 0.85, airPitch: 1.2, ai: { lat: 45, latDirt: 26, brake: 30 } },
  },
  {
    id: 'rooster', name: 'Rooster', kind: '4WD rally car', blurb: 'Leaps off the line and loves dirt. Runs out of breath on long straights.',
    bars: { speed: 5, accel: 10, handling: 8, offroad: 8, weight: 5 }, drive: 'all', sound: 'petrol',
    spec: { ...BASE, chassis: { half: 0.92, base: 1.32, high: 0.4, drive: 'all' }, maxSpeed: 38, accel: 38, brake: 48, punch: 11, steerIn: 7.2, grip: 7.6, gripSlide: 3.0, gripDirt: 4.6, gripGrass: 3.6, latLimit: 45, latLimitDirt: 42, latLimitGrass: 28, grassMax: 20, traction: [46, 38, 26], powerSlide: 0.2, trail: 0.2, tail: 0.3, push: 0.1, share: 0.16, scrub: 0.05, mass: 1.1, flipAt: 28, tipAt: 1.0, ai: { lat: 38, latDirt: 37, brake: 26 } },
  },
  {
    id: 'boulder', name: 'Boulder', kind: 'Monster truck', blurb: 'Heavy. Shoves the others aside and cuts across grass, but needs room to turn and stop.',
    bars: { speed: 8, accel: 4, handling: 4, offroad: 10, weight: 10 }, drive: 'all', sound: 'diesel',
    spec: { ...BASE, chassis: { half: 1.26, base: 1.42, high: 0.68, drive: 'all' }, maxSpeed: 42, accel: 28, brake: 37, coast: 3.5, punch: 6, steerIn: 5.2, steerOut: 9, yawMax: 2.6, grip: 5.4, gripSlide: 2.6, gripDirt: 4.4, gripGrass: 4.2, latLimit: 43, latLimitDirt: 42, latLimitGrass: 35, grassMax: 31, traction: [40, 34, 30], powerSlide: 0.15, trail: 0.12, tail: 0.2, push: 0.14, share: 0.16, scrub: 0.045, mass: 2.3, flipAt: 36, tipAt: 1.25, airPitch: 1.1, ai: { lat: 38, latDirt: 37, brake: 20 } },
  },
];
export const MAX_TOP = Math.max(...CARS.map(c => c.spec.maxSpeed));

export const carAt = i => CARS[clampCar(i)];
export const clampCar = i => (Number.isInteger(i) && i >= 0 && i < CARS.length ? i : 0);
