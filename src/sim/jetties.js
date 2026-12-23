// Jetties: straight arms of boulders built out from the beach into the sea by the towns near them,
// to hold the sand and keep an inlet or a landing open. A flat, shelving coast needs them most (the
// sand moves, and the water is shallow a long way out), so that is where most of them are; a steep
// or rocky shore gets few. The water beside one is sheltered, so sand gathers there (sim/coast.js).
// They are land use 14, like breakwaters: boulders that stay long after the town has gone.
// (Low, flat shores also keep more of their natural rocky points: onRib, sim/coast.js.)

import { civParams, seaOf, zoneHas, Z } from './civilization.js';
import { coastParams } from './coast.js';
import { DRY } from './seaReach.js';

const SPACING = 11, DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** The shore cells near town t a jetty could start from: [cell, direction out to sea, how flat 0…1]. */
function shoreSites(world, t, reach) {
  const N = world.N, H = world.height, sea = seaOf(world), half = 0.5 * coastParams.tideRange, LU = world.landUse, out = [];
  const wet = (i) => H[i] < sea && !DRY[i];
  for (let z = Math.max(12, Math.floor(t.z - reach)); z <= Math.min(N - 13, Math.ceil(t.z + reach)); z++) for (let x = Math.max(12, Math.floor(t.x - reach)); x <= Math.min(N - 13, Math.ceil(t.x + reach)); x++) {
    const i = z * N + x;
    if (wet(i) || LU[i] || zoneHas(world, i, Z.earthworks) || Math.hypot(x - t.x, z - t.z) > reach) continue;
    const ds = DIRS.filter(([dx, dz]) => { const o = dz * N + dx, p = dx ? N : 1; return wet(i + o) && wet(i + 3 * o) && wet(i + 6 * o) && wet(i + 11 * o) && !wet(i - 2 * o) && wet(i + 4 * o + 5 * p) && wet(i + 4 * o - 5 * p) && wet(i + 9 * o + 5 * p) && wet(i + 9 * o - 5 * p); }); // (the open sea, not a river mouth or an inlet)
    if (ds.length !== 1) continue;
    const o = ds[0][1] * N + ds[0][0];
    // (how far the land rises in the first cells inland, and how fast the sea bed falls away)
    const rise = Math.max(0, H[i - 5 * o] - (sea + half)) / 5, drop = Math.max(0, sea - H[i + 5 * o]) / 5;
    out.push([i, ds[0], Math.max(0, 1 - rise / 0.6) * Math.max(0.15, 1 - drop / 1.6)]);
  }
  return out;
}

/** A town's jetties, a step: now and then one more, oftener and closer together the flatter its shore. */
export function jettyStep(world, t) {
  const rate = civParams.jetties ?? 1;
  if (rate <= 0 || t.pop < 150 || seaOf(world) < -1e8 || Math.random() > 0.12) return 0;
  const sites = shoreSites(world, t, Math.min(45, 14 + Math.sqrt(t.pop)));
  if (!sites.length) return 0;
  const N = world.N, n = N * N, H = world.height, LU = world.landUse, sea = seaOf(world), half = 0.5 * coastParams.tideRange;
  const flat = sites.reduce((q, s) => q + s[2], 0); // (cells of flat shore)
  const most = Math.max(1, Math.min(10, Math.round((rate * flat) / 14)));
  if ((t.jetties || 0) >= most || Math.random() > 0.25 + (0.75 * flat) / sites.length) return 0;
  let best = null, bs = 0.15;
  for (const s of sites) {
    let near = false;
    const x = s[0] % N, z = (s[0] / N) | 0;
    for (let dz = -SPACING; dz <= SPACING && !near; dz++) for (let dx = -SPACING; dx <= SPACING; dx++) { const j = (z + dz) * N + x + dx; if (j >= 0 && j < n && LU[j] === 14) { near = true; break; } }
    if (near) continue;
    const v = s[2] * (0.6 + 0.4 * Math.random());
    if (v > bs) { bs = v; best = s; }
  }
  if (!best) return 0;
  const [i0, [dx, dz], level] = best, o = dz * N + dx, side = dx ? N : 1, len = 5 + Math.round(Math.random() * 3 + 3 * level), arm = [];
  for (let k = 0; k <= len; k++) {
    const i = i0 + k * o, x = i % N, z = (i / N) | 0;
    if (x < 4 || z < 4 || x > N - 5 || z > N - 5 || LU[i] || zoneHas(world, i, Z.earthworks) || (world.berth && world.berth[i]) || sea - H[i] > 7) break;
    if (k > 0 && H[i] >= sea) break; // (land again: a spit or an islet)
    arm.push(i);
  }
  if (arm.length < 4) return 0;
  const top = sea + half + 0.7, toe = sea - half - 0.6;
  for (const i of arm) {
    LU[i] = 14; world.civOwner[i] = t.num;
    H[i] = Math.max(H[i], top + 0.2 * (((i * 2654435761) >>> 0) / 4294967296)); world.prevHeight[i] = H[i];
    world.water[i] = 0; world.vegetation[i] = 0;
    if (world.marineHealth) world.marineHealth[i] = 0;
    // (its skirt of boulders, under the water either side)
    for (const j of [i - side, i + side]) if (!LU[j] && !DRY[j] && H[j] < toe) { H[j] = toe; world.prevHeight[j] = toe; }
  }
  t.jetties = (t.jetties || 0) + 1;
  world.dirty = true;
  return arm.length;
}
