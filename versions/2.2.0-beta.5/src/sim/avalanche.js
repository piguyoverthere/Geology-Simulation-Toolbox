import { DRY } from './seaReach.js';
// Avalanches, and the chutes they cut through the forest.
//
// Deep snow on a steep slope lets go now and then and runs down the fall line, snapping the trees
// in its path and piling up where the slope eases. Nothing here is drawn in advance: a slope slides
// when its own snow is deep enough and steep enough and not held by a thick forest. A path that has
// run once has lost its trees, so it slides again more easily — and the gullies the snow funnels
// into slide most of all. Over the years that carves the familiar vertical strips of alder, willow
// and avalanche lilies down the mountainsides, among the old forest.
//
// world.avalanche (0 … 1): how recently and how often snow has run through a cell. It fades over a
// few decades if nothing comes down again; sim/vegetation.js keeps the trees out while it lasts,
// so the track grows back as shrubs (alder, willow), not forest.

export const avalancheParams = {
  enabled: true,
  frequency: 1,   // how readily loaded slopes let go (0 = never)
  minSnow: 1.2,   // snow depth before a slope can slide
};

/** Try a few slopes for avalanches. Called every so often from the main loop. */
export function avalancheStep(world) {
  const p = avalancheParams;
  if (!p.enabled || !(p.frequency > 0)) return;
  const N = world.N, n = N * N, H = world.height, S = world.snow, V = world.vegetation;
  if (!S || !V) return;
  if (!world.avalanche || world.avalanche.length !== n) world.avalanche = new Float32Array(n);
  const AV = world.avalanche, TD = world.treeDensity, sea = world.seaLevel;
  // Old tracks fade (very slowly: the shrubs that come back hold the snow little better)
  for (let i = 0; i < n; i++) if (AV[i] > 0) AV[i] = Math.max(0, AV[i] - 0.00015);
  // Sample some cells; the deep-snow steep ones may let go
  const tries = Math.max(40, (n / 300) | 0);
  for (let t = 0; t < tries; t++) {
    const x = 2 + ((Math.random() * (N - 4)) | 0), z = 2 + ((Math.random() * (N - 4)) | 0);
    const i = z * N + x;
    if (S[i] < p.minSnow || (H[i] < sea && !DRY[i])) continue;
    const gx = (H[i + 1] - H[i - 1]) * 0.5, gz = (H[i + N] - H[i - N]) * 0.5;
    const slope = Math.sqrt(gx * gx + gz * gz);
    if (slope < 0.45 || slope > 2.5) continue; // (too gentle to run; too steep to hold snow at all)
    // A thick forest anchors the snowpack; a track already cleared doesn't
    const anchor = TD ? Math.min(1, TD[i] * 1.2) * (1 - AV[i]) : 0;
    const load = Math.min(1, (S[i] - p.minSnow) / 1.5 + 0.2);
    const steep = Math.min(1, (slope - 0.45) / 0.6);
    const chance = 0.02 * p.frequency * load * steep * (1 - 0.9 * anchor) * (1 + 3 * AV[i]);
    if (Math.random() > chance) continue;
    runAvalanche(world, x, z);
  }
}

/** One avalanche: from (x, z) down the fall line until the slope eases, gathering snow as it goes. */
export function runAvalanche(world, x, z) {
  const N = world.N, H = world.height, S = world.snow, V = world.vegetation, AV = world.avalanche;
  let i = z * N + x, mass = 0, steps = 0;
  const seen = new Set();
  while (steps++ < 80) {
    seen.add(i);
    // Pick up the loose snow on the way
    const take = Math.min(S[i], 0.6 + 0.3 * mass);
    S[i] -= take; mass += take;
    // Snap the trees: forest goes, shrubs and grass are flattened but come back
    const force = Math.min(1, mass / 3);
    if (V[i] > 0.45) {
      const kill = (V[i] - 0.45) * force;
      V[i] -= kill;
      if (world.deadWood) world.deadWood[i] = Math.min(1, world.deadWood[i] + kill * 1.5);
    }
    if (world.forestAge) world.forestAge[i] *= 1 - 0.8 * force;
    if (world.treeDensity) world.treeDensity[i] *= 1 - 0.85 * force;
    AV[i] = Math.min(1, AV[i] + 0.35 * force + 0.05);
    // Steepest way down (8 neighbours)
    const cx = i % N, cz = (i / N) | 0;
    if (cx < 1 || cz < 1 || cx > N - 2 || cz > N - 2) break;
    let best = -1, drop = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const j = i + dz * N + dx;
      if (seen.has(j)) continue;
      const d = (H[i] - H[j]) / (dx && dz ? 1.414 : 1);
      if (d > drop) { drop = d; best = j; }
    }
    // Run-out: the slope eases off (or there is nowhere lower)
    if (best < 0 || drop < 0.18) break;
    i = best;
  }
  // The debris piles up where it stops
  S[i] = Math.min(8, S[i] + mass);
  world.dirty = true;
  world.lastAvalanche = { x: i % N, z: (i / N) | 0, mass };
  return mass;
}
