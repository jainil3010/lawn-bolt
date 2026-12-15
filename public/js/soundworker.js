// Works out the sounds away from the game's own thread, so the picture never stutters.
import { sound } from './soundbank.js';
onmessage = e => { const { rate, data } = sound(e.data); postMessage({ name: e.data, rate, data }); };
