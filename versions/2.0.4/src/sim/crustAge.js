// Crust age: how long ago the rock at the surface formed (the Crust age overlay and the inspector).
//
// Rock made during the simulation (lava flows, ash, blast and pyroclastic deposits, plutons and dikes)
// is dated from the year it formed: world.rockBorn (surface deposits) and world.intrusionBorn record
// it. The original bedrock is dated by its geology:
//   metamorphic belt – the oldest basement: gneiss ~1.1–1.5 billion years, schist ~0.6–0.8, marble ~0.4
//   plutonic core    – granite that cooled deep underground ~200–400 million years ago
//   sedimentary basin – layers laid down from ~20 million years ago at the top of the pile to a few
//                       hundred million at the bottom, so erosion cutting down exposes older rock
//   volcanic plateau – flood lavas ~10–25 million years old, older deeper down
//   stratovolcano    – a young cone: tens of thousands of years near the summit, ~1 million at its base
// Ages vary a little from place to place (different events, different times).

import { seasonParams } from './climate.js';
import { ROCK_INDEX } from '../core/rocks.js';

const SED = 0, VOLC = 1, PLUT = 2, META = 3, STRATO = 4;
const R = ROCK_INDEX;

/** The simulation's calendar, in years. */
export function simYear() { return (seasonParams.year || 1) + (seasonParams.phase || 0); }

function hash2(x, z, s) {
  let h = (x * 374761393 + z * 668265263 + s * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth regional variation 0..1 (patches ~40 cells across). */
function regional(x, z) {
  const fx = x / 40, fz = z / 40, x0 = Math.floor(fx), z0 = Math.floor(fz);
  let tx = fx - x0, tz = fz - z0;
  tx = tx * tx * (3 - 2 * tx); tz = tz * tz * (3 - 2 * tz);
  const a = hash2(x0, z0, 5), b = hash2(x0 + 1, z0, 5), c = hash2(x0, z0 + 1, 5), d = hash2(x0 + 1, z0 + 1, 5);
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
}

/** Age in years of the rock at the surface of cell i (and which rock it is). */
export function crustAgeAt(world, i, out = {}) {
  const N = world.N, x = i % N, z = (i / N) | 0, h = world.height[i];
  const now = simYear();
  // Rock made during the simulation
  const s = world.surfaceRock[i];
  if (s >= 0 && h > world.surfaceBase[i] + 1e-3) {
    const born = world.rockBorn ? world.rockBorn[i] : 0;
    out.rock = s; out.formed = true;
    out.age = born > 0 ? Math.max(0, now - born) : 1e4; // (deposits from before ages were kept: young)
    return out;
  }
  const ir = world.intrusionRock[i];
  if (ir >= 0 && h <= world.intrusionTop[i]) {
    const born = world.intrusionBorn ? world.intrusionBorn[i] : 0;
    out.rock = ir; out.formed = true;
    out.age = born > 0 ? Math.max(0, now - born) : 1e5;
    return out;
  }
  // The original bedrock, by its province and depth
  const rock = world.rockAt(h, i), p = world.province[i], v = regional(x, z);
  const { lo, hi } = world.geoRange || { lo: 0, hi: 1 };
  const deep = Math.max(0, Math.min(1.5, (hi - h) / (hi - lo || 1))); // (0 at the top of the pile, 1 at the bottom)
  let age;
  if (p === META) age = rock === R.gneiss ? 1.1e9 + 0.4e9 * v : rock === R.schist ? 0.6e9 + 0.2e9 * v : 0.35e9 + 0.1e9 * v;
  else if (p === PLUT) age = 2e8 + 2e8 * v;
  else if (p === SED) age = (15e6 + 10e6 * v) + deep * (250e6 + 100e6 * v);
  else if (p === VOLC) age = (10e6 + 8e6 * v) + deep * 7e6;
  else if (p === STRATO) age = 2e4 + Math.pow(Math.min(1, deep), 1.5) * 1e6;
  else age = 1e8;
  out.rock = rock; out.formed = false; out.age = age;
  return out;
}

/** An age in words: "this year", "35 years", "12,000 years", "4.2 million years", "1.3 billion years". */
export function ageText(y) {
  if (y < 1) return 'formed this year';
  if (y < 1e4) return `${Math.round(y).toLocaleString()} years`;
  if (y < 1e6) return `${Math.round(y / 1000).toLocaleString()},000 years`;
  if (y < 1e9) return `${(y / 1e6).toFixed(y < 1e7 ? 1 : 0)} million years`;
  return `${(y / 1e9).toFixed(2)} billion years`;
}
