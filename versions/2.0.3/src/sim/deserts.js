// Deserts: what dry country actually looks like.
//
// The picture of a desert as a sea of sand dunes is the exception, not the rule. Sand seas (ergs)
// cover only about a fifth of the world's hot deserts, and only where a lot of sand has been
// gathered by the wind into a low, flat basin. Most desert is rock and gravel: hamada (bare rock
// plateau), reg (a pavement of wind-polished stones, the fine dust long since blown away), and the
// fans and washes coming down from the hills. And a great deal of the world's dry country isn't hot
// at all: the cold deserts and semi-deserts of the continental interiors — the Great Basin, the
// Columbia Plateau, the steppes of Central Asia — are grey-green sagebrush and saltbush, under snow
// in winter.
//
// This module decides which kind a dry cell is. The renderer colours it, biomes.js names it.

import { createNoise2D, fbm } from '../core/noise.js';

function smooth(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * Where sand can gather into a sand sea: coherent patches over the flattest, driest, lowest-lying
 * ground, 0 … 1. Built once per map (the patches are where the sand happens to have collected, a
 * matter of history more than of anything the simulation tracks) and cached on the world.
 */
function ergField(world) {
  const N = world.N, n = N * N;
  if (world.ergMask && world.ergMask.length === n) return world.ergMask;
  // (a fixed seed: the patches stay put across saving and loading, and each map's own lie of the
  // land decides which of them hold any sand)
  const noise = createNoise2D(7919);
  const M = new Float32Array(n);
  const sc = 3.2 / N; // (a few big patches across the map, not a speckle)
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const v = fbm(noise, x * sc, z * sc, 4); // ≈ −1 … 1
    // Only the top of the noise becomes sand: about a fifth of the ground that qualifies
    M[z * N + x] = smooth(0.18, 0.42, v);
  }
  world.ergMask = M;
  return M;
}

/**
 * How much of cell i is sand sea, 0 … 1: within one of the sand patches, flat over a wide area
 * (dunes don't climb mountains), and very dry (where any rain falls, plants pin the sand down).
 */
export function ergAt(world, i) {
  const M = ergField(world);
  const stand = world.standSlope ? world.standSlope[i] : 0.05;
  const soil = world.soil ? world.soil[i] : 0.2;
  // (flat for this map: measured against its own gentle slope, as the desert/mesa split is)
  const g = world.gentleSlope || 0.3;
  const flat = 1 - smooth(0.35 * g, 0.7 * g, stand);
  const veryDry = 1 - smooth(0.12, 0.24, soil);
  return M[i] * flat * veryDry;
}

/**
 * How cold-desert a dry cell is, 0 … 1: sagebrush and saltbush steppe where the winters are cold.
 * Below about 8 °C of yearly mean it's sagebrush country; above about 14 °C, hot desert.
 */
export function coldDesertAt(world, i) {
  const T = (world.vegTemp || world.temperature) ? (world.vegTemp || world.temperature)[i] : 12;
  return 1 - smooth(8, 14, T);
}
