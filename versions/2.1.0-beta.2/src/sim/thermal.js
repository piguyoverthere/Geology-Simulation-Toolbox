// Thermal erosion (a.k.a. mass wasting / talus creep).
//
// Loose rock can only pile up so steeply before it slides: this limit is the *angle of repose*
// (roughly 30–40° for dry rubble). Freeze–thaw cycles and gravity keep breaking material off
// slopes that are steeper than that and dropping it lower down, which is how scree slopes form at
// the foot of cliffs. Hard rock can hold steeper faces than soft rock, so strata matter here too.

export const thermalParams = {
  talusAngle: 34,  // degrees: slopes steeper than this shed material
  rate: 0.5,       // fraction of the excess moved per step
};

import { saturation, landslideParams } from './landslides.js';

const NEIGHBORS = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];

let delta = null;

/**
 * One relaxation pass. If `region` ({x, z, r}) is given, only cells inside it are processed.
 * @param {import('../core/world.js').World} world
 */
export function thermalStep(world, region = null, strength = 1) {
  if (!world.erosionEnabled) return;
  const N = world.N;
  const H = world.height, IC = world.ice;
  if (!delta || delta.length !== H.length) delta = new Float32Array(H.length);

  const baseTan = Math.tan((thermalParams.talusAngle * Math.PI) / 180);
  // The gentlest slope that could ever slump: the softest rock, no roots, fully soaked. Anything
  // flatter is skipped before the dear part (rock hardness, roots, soaking, kept ground) is worked
  // out, which is most of the map. Cells skipped here would have failed the real test anyway.
  // (the softest rock hardnessAt can give, however strongly the Strata setting spreads it)
  const hMin = world.rocksEnabled ? 0.5 - 0.5 * Math.abs(world.strataStrength ?? 1) : 0.5;
  const minTan = baseTan * Math.max(0, 0.8 + 0.5 * hMin) * Math.max(0, 1 - landslideParams.satWeakening);
  const VEG = world.vegetation, AGE = world.forestAge, CLF = world.seaCliff;
  let x0 = 1, x1 = N - 1, z0 = 1, z1 = N - 1;
  if (region) {
    x0 = Math.max(1, Math.floor(region.x - region.r)); x1 = Math.min(N - 1, Math.ceil(region.x + region.r));
    z0 = Math.max(1, Math.floor(region.z - region.r)); z1 = Math.min(N - 1, Math.ceil(region.z + region.r));
  }
  // Only the processed box (plus the neighbours it can push material into) is cleared and applied,
  // so relaxing a small region is cheap
  const ax0 = x0 - 1, ax1 = Math.min(N - 1, x1), az0 = z0 - 1, az1 = Math.min(N - 1, z1);
  for (let z = az0; z <= az1; z++) delta.fill(0, z * N + ax0, z * N + ax1 + 1);

  for (let z = z0; z < z1; z++) {
    for (let x = x0; x < x1; x++) {
      let falloff = 1;
      if (region) {
        const d = Math.hypot(x - region.x, z - region.z) / region.r;
        if (d >= 1) continue;
        falloff = 1 - d * d;
      }
      const i = z * N + x;
      // Glacier ice buttresses the slopes it fills (its own erosion shapes the bed)
      if (IC && IC[i] > 0.3) continue;
      // Direction-free slumping: measure the true slope with a rotation-invariant (Scharr)
      // gradient and move the excess one cell straight downhill, split bilinearly between the
      // cells around the landing point. Every slope sheds the same amount the same distance
      // whichever way it faces. (Comparing against the 8 neighbours one by one carved every
      // mountain into a grid-aligned pyramid over time.)
      const gx = (3 * (H[i - N + 1] - H[i - N - 1]) + 10 * (H[i + 1] - H[i - 1]) + 3 * (H[i + N + 1] - H[i + N - 1])) / 32;
      const gz = (3 * (H[i + N - 1] - H[i - N - 1]) + 10 * (H[i + N] - H[i - N]) + 3 * (H[i + N + 1] - H[i - N + 1])) / 32;
      const slope = Math.sqrt(gx * gx + gz * gz);
      if (slope <= minTan) continue; // (too gentle to slump whatever the ground is like)
      if (world.builtUp(i)) continue; // (kept ground does not slump: walls and banks hold it)
      if (CLF && CLF[i]) continue; // (a sea cliff stands sheer: the waves clear its foot, sim/coast.js)
      const h = H[i];
      // Harder rock stands steeper (about 0.85x to 1.3x the base talus slope)
      // Roots also bind slopes: forested ground holds up to ~30% steeper than bare ground
      // Rain-soaked ground loses much of its friction, so saturated slopes slump at gentler angles
      const tanLimit = baseTan * (0.8 + 0.5 * world.hardnessAt(h, i)) * (1 + 0.3 * VEG[i] + 0.25 * AGE[i])
        * (1 - landslideParams.satWeakening * saturation(world, i));

      const scale = thermalParams.rate * strength * falloff;
      if (slope > tanLimit) {
        const tx = x - gx / slope, tz = z - gz / slope; // one cell downhill
        const cx = Math.floor(tx), cz = Math.floor(tz), fx = tx - cx, fz = tz - cz;
        const j = cz * N + cx;
        // The gradient comes from the neighbours, so a cell sitting in a dip on a steep slope would
        // still "see" a steep slope. Only move material if the landing spot is really lower,
        // otherwise it gets pushed uphill into bumps. (The amount still comes from the true slope:
        // basing it on this interpolated drop made diagonal slopes shed more on curved ground.)
        const drop = h - ((H[j] * (1 - fx) + H[j + 1] * fx) * (1 - fz) + (H[j + N] * (1 - fx) + H[j + N + 1] * fx) * fz);
        if (drop <= 0) continue;
        // (a slope above kept ground (a road cut, a town's streets, a field) is held back by its
        // retaining wall: it doesn't slump onto it)
        if (world.builtUp(j) || world.builtUp(j + 1) || world.builtUp(j + N) || world.builtUp(j + N + 1)) continue;
        const move = Math.min(slope * 0.5, slope - tanLimit, drop * 0.4) * scale;
        delta[i] -= move;
        // (rock that would land on top of a sea cliff goes over the edge into the sea instead, where
        // the waves carry it off: a held cliff face can't shed, so it mustn't pile up)
        if (!CLF || !CLF[j]) delta[j] += move * (1 - fx) * (1 - fz);
        if (!CLF || !CLF[j + 1]) delta[j + 1] += move * fx * (1 - fz);
        if (!CLF || !CLF[j + N]) delta[j + N] += move * (1 - fx) * fz;
        if (!CLF || !CLF[j + N + 1]) delta[j + N + 1] += move * fx * fz;
        continue;
      }

      // A lone spike has no clear downhill direction (its gradient is ~0): shed it to whichever
      // neighbours it towers over
      let total = 0, maxSlope = 0;
      const diffs = [0, 0, 0, 0, 0, 0, 0, 0];
      for (let k = 0; k < 8; k++) {
        const j = (z + NEIGHBORS[k][1]) * N + (x + NEIGHBORS[k][0]);
        const dist = k < 4 ? 1 : Math.SQRT2;
        const d = h - H[j];
        if (d / dist > tanLimit) {
          diffs[k] = (d - tanLimit * dist) * (k < 4 ? 1 : Math.SQRT1_2);
          total += diffs[k];
          if (d / dist > maxSlope) maxSlope = d / dist;
        }
      }
      if (total <= 0) continue;
      const move = Math.min(maxSlope * 0.5, total) * scale;
      delta[i] -= move;
      for (let k = 0; k < 8; k++) {
        if (diffs[k] > 0) {
          const j = (z + NEIGHBORS[k][1]) * N + (x + NEIGHBORS[k][0]);
          if ((!world.seaCliff || !world.seaCliff[j]) && !world.builtUp(j)) delta[j] += move * (diffs[k] / total); // (not onto a held sea cliff, nor over a retaining wall onto kept ground)
        }
      }
    }
  }

  for (let z = az0; z <= az1; z++) for (let i = z * N + ax0; i <= z * N + ax1; i++) H[i] += delta[i];
  world.dirty = true;
}
