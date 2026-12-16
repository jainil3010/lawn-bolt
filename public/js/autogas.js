// Automatic gas, for phones: the car drives by itself, so two thumbs only have to steer, brake and use the power-up.
// Takes what the player holds and the car, gives back the gas (0..1).
export function autoGas(inp, sim) {
  if (sim.air) return Math.max(0, Math.min(1, 0.62 + sim.pitch * 4));      // gas lifts the nose in the air: 0.62 holds it still, the rest levels the car for the landing
  return inp.brake > 0 ? 0 : 1;                                           // holding BRAKE stops the car, then backs it up
}
