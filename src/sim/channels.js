// How deep a river may cut. A real river does not dig a slot straight down for ever: once its bed is
// deep enough to hold its ordinary floods it stops cutting and spends its strength carrying its load
// along and wandering sideways. So each river has a bed floor: a little way below its own banks,
// farther down the more land drains through it, and falling all the way downstream so the water
// always has somewhere to go. sim/water.js never cuts below it (world._bedFloor).
//
// The banks' height is the ground with its narrow slots filled in (a morphological closing: the
// highest ground within REACH cells, then the lowest of that within REACH again). A plain, a hillside
// or a wide valley comes out as it is; only a trench narrower than about 2 × REACH shows as deep.
//
// Trenches cut deeper than that (by older versions, or with the depth turned down since) slowly silt
// up again. Only what erosion has cut since the land was made (world.baseline) is filled: a preset's
// own canyons, and anything people have dug, are left alone.

import { DRY } from './seaReach.js';
import { waterParams } from './water.js';

const REACH = 2, LOWER = 3, SILT = 0.06;
let A1 = null, A2 = null;

/** Highest (sign 1) or lowest (sign −1) value within REACH cells, along rows then columns. */
function spread(src, dst, tmp, N, sign) {
  for (let pass = 0; pass < 2; pass++) {
    const a = pass ? tmp : src, b = pass ? dst : tmp, step = pass ? N : 1;
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const i = z * N + x, at = pass ? z : x;
      let m = a[i];
      for (let k = -REACH; k <= REACH; k++) {
        if (at + k < 0 || at + k >= N) continue;
        const v = a[i + k * step];
        if (sign > 0 ? v > m : v < m) m = v;
      }
      b[i] = m;
    }
  }
}

/** How deep a channel needs to be to carry the water of the land draining through it. */
export function channelNeed(drainage) {
  return Math.min(2.6, 0.7 + 0.05 * Math.sqrt(Math.max(0, drainage))) * waterParams.channelCut;
}

/**
 * Fill in every slot too deep for the water it carries, all at once (Erosion → Fill in deep river
 * slots): for maps made before rivers had a depth limit, whose slots were there from the start.
 * Leaves the sea bed, ice, streets, fields and everything people dug alone. Returns cells filled.
 */
export function fillSlots(world) {
  const n = world.N * world.N, H = world.height, BASE = world.baseline, sea = world.meanSea > -999 ? world.meanSea : -1e9;
  const touched = new Uint8Array(n);
  const on = waterParams.erosionEnabled;
  waterParams.erosionEnabled = false; // (only work the floors out)
  // (twice: filling a slot raises the banks of the ones beside it)
  for (let q = 0; q < 2; q++) {
    for (let i = 0; i < n; i++) BASE[i] = Math.max(BASE[i], H[i]);
    updateChannels(world);
    for (let i = 0; i < n; i++) if (world._bedFloor[i] - H[i] > 0.3 && !kept(world, i, sea)) { H[i] = world._bedFloor[i]; touched[i] = 1; }
  }
  waterParams.erosionEnabled = on;
  let c = 0;
  for (let i = 0; i < n; i++) if (touched[i]) { c++; BASE[i] = H[i]; world.prevHeight[i] = H[i]; }
  world.riverInflow = null; // (work the drainage out afresh)
  world.dirty = true;
  return c;
}

/** Ground that never silts up: the sea bed, built or dug ground, ship canals, under ice. */
function kept(world, i, sea) {
  const LU = world.landUse, TF = world.terraform, SC = world.shipCanal, IC = world.ice;
  return (world.height[i] < sea && !DRY[i]) || !!(LU && LU[i]) || !!(TF && TF[i]) || !!(SC && SC[i]) || !!(IC && IC[i] > 0.3)
    || !!(world.keepBasin && world.keepBasin(i));
}

/** Each river's bed floor, and the silting up of beds cut below it (now and then: sim/rivers.js). */
export function updateChannels(world) {
  const N = world.N, n = N * N, H = world.height;
  if (!A1 || A1.length !== n) { A1 = new Float32Array(n); A2 = new Float32Array(n); }
  if (!world._bedFloor || world._bedFloor.length !== n) world._bedFloor = new Float32Array(n);
  const F = world._bedFloor, AR = world.drainArea, BASE = world.baseline;
  spread(H, A1, A2, N, 1);
  spread(A1, F, A2, N, -1); // (F: the banks' height)
  A1.set(F);
  for (let i = 0; i < n; i++) {
    const need = channelNeed(AR ? AR[i] : 0);
    // (and, however its banks wear down, a valley is only ever lowered so far)
    F[i] = Math.max(F[i] - need, BASE[i] - LOWER * need);
  }
  // Downhill all the way: no bed floor higher than the one upstream of it
  const down = world.drainDown, order = world.drainOrder;
  if (down && order && down.length === n && AR) for (let k = 0; k < n; k++) {
    const i = order[k], d = down[i];
    if (d < 0 || AR[i] < 60) continue;
    if (F[d] > F[i] - 0.002) F[d] = Math.max(F[i] - 0.002, A1[d] - 2.5 * channelNeed(AR[d]));
  }
  if (!world.erosionEnabled || !waterParams.erosionEnabled) return;
  const sea = world.meanSea > -999 ? world.meanSea : -1e9;
  for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) {
    const i = z * N + x, over = Math.min(F[i], BASE[i]) - H[i];
    if (over < 0.25) continue;
    if (kept(world, i, sea)) continue;
    const up = Math.min(0.15, over * SILT);
    H[i] += up; world.prevHeight[i] = H[i]; // (silting up does not count as ground lost or buried plants)
  }
  world.dirty = true;
}
