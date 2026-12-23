import { DRY } from './seaReach.js';
// Glacial flour: the rock a glacier grinds to powder under its weight, washed out in its meltwater.
//
// The powder is fine enough to stay suspended for days, so a river fed by a glacier runs milky,
// grey-green or chalky turquoise, all the way down. Where it reaches still water it settles only
// slowly, and the finest of it hangs in the lake for good: that, and the light it scatters, is what
// makes the startling blue-green of lakes below glaciers (Lake Louise, Moraine Lake, Peyto Lake).
//
// world.flour (0 … 1) is how much of it a cell's water carries. It starts wherever meltwater runs
// out from under or off the ice, rides downstream with the current, spreads slowly through still
// water, and fades as it settles. The renderer colours the water by it.

/** Carry the flour one stretch downstream: called every few frames from the main loop. */
export function flourStep(world, passes = 4) {
  const N = world.N, n = N * N, D = world.water, IC = world.ice, VX = world.velX, VZ = world.velZ;
  if (!D || !VX) return;
  if (!IC && !world.flour) return; // (no glacier has ever been on this map)
  if (!world.flour || world.flour.length !== n) world.flour = new Float32Array(n);
  const FL = world.flour, H = world.height, sea = world.seaLevel;
  for (let pass = 0; pass < passes; pass++) {
    // (alternate the scan direction, so the flour travels as fast downhill whichever way that is)
    const fwd = pass % 2 === 0;
    for (let k = 0; k < n; k++) {
      const i = fwd ? k : n - 1 - k;
      const d = D[i];
      if (d < 0.02) { FL[i] = 0; continue; }
      // Meltwater from the ice: thick with it
      if (IC && IC[i] > 0.15) { FL[i] = 1; continue; }
      const x = i % N, z = (i / N) | 0;
      if (x === 0 || z === 0 || x === N - 1 || z === N - 1) { FL[i] *= 0.9; continue; }
      const vx = VX[i], vz = VZ[i], sp = Math.sqrt(vx * vx + vz * vz);
      let f = FL[i] * 0.996; // (settling out)
      if (sp > 0.05) {
        // Running water: brought down from the cell upstream
        const ux = Math.round(-vx / sp), uz = Math.round(-vz / sp);
        const j = i + ux + uz * N;
        if (D[j] > 0.02) f = Math.max(f, FL[j] * 0.995);
      } else {
        // Still water: drifts through slowly, and settles a little faster
        const m = Math.max(FL[i - 1], FL[i + 1], FL[i - N], FL[i + N]);
        f = Math.max(f * 0.998, m * 0.985);
      }
      // (out at sea it spreads and is lost in the silt plume)
      if ((H[i] < sea && !DRY[i])) f *= 0.9;
      FL[i] = f < 0.003 ? 0 : f;
    }
  }
}
