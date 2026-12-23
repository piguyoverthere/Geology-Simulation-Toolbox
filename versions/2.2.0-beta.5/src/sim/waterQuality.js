// Seawater quality.
//
// Two things foul the sea here:
//   • silt (world.silt): mud and fine particles stirred into the water. It comes from rivers
//     carrying sediment into the sea, from waves eating at the shore (mudflats wash out fastest)
//     and from landslides that run into the water. It turns the water brown and cuts off the light
//     that seagrass and coral need; it settles out over a few days.
//   • pollutants (world.pollution): sewage, runoff, spills (the Pollute tool). They linger far longer
//     and poison sea life outright.
// Both spread with the tides and currents, and are flushed out to the open ocean at the map's edge.
//
// Living sea beds clean the water: seagrass meadows trap silt and take up nutrients, kelp forests
// slow the water so particles drop out, coral reefs and their filter feeders strain it, and
// mangroves catch the mud among their roots. But they can only take so much: where the water stays
// too dirty, the beds sicken (world.marineHealth falls) and die off, leaving bare seabed that no
// longer cleans anything, so a polluted bay can tip into a dead zone. Clean it up and they slowly
// come back.

import { boxBlur } from '../core/grid.js';
import { DRY } from './seaReach.js';

export const qualityParams = {
  settle: 0.03,   // share of the silt that settles out each step
  decay: 0.002,   // share of the pollutants broken down each step
  filter: 1,      // how strongly living sea beds clean the water
  spread: 0.4,    // how fast pollutants spread out over the water (0 = they stay put)
};

export function ensureQuality(world) {
  const n = world.N * world.N;
  if (!world.silt || world.silt.length !== n) world.silt = new Float32Array(n);
  if (!world.pollution || world.pollution.length !== n) world.pollution = new Float32Array(n);
  if (!world.marineHealth || world.marineHealth.length !== n) world.marineHealth = new Float32Array(n).fill(1);
}

/** Water quality 0 (foul) … 1 (clear) at cell i. */
export function waterQuality(world, i) {
  if (!world.silt) return 1;
  const bloom = world.plankton ? Math.max(0, world.plankton[i] - 0.5) : 0, ox = world.oxygen ? world.oxygen[i] : 1;
  return Math.max(0, Math.min(1, 1 - 0.45 * world.silt[i] - 0.8 * world.pollution[i] - 0.15 * bloom - 0.6 * (1 - ox)));
}

export function qualityLabel(q) {
  return q > 0.85 ? 'clear' : q > 0.65 ? 'slightly murky' : q > 0.4 ? 'murky' : q > 0.2 ? 'polluted' : 'foul';
}

/** Put silt into the sea at or next to cell i (into the lowest neighbour, where the water is). */
export function addSilt(world, i, amount) {
  ensureQuality(world);
  const N = world.N, H = world.height;
  let j = i;
  if (i > N && i < N * N - N) for (const k of [i - 1, i + 1, i - N, i + N]) if (H[k] < H[j]) j = k;
  world.silt[j] = Math.min(4, world.silt[j] + amount);
}

/** Silt spread over a disc (debris falling into the sea). */
export function addSiltAt(world, x, z, amount, r) {
  ensureQuality(world);
  const N = world.N, sea = world.meanSea;
  if (sea === undefined || sea < -999) return;
  const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(N - 1, Math.ceil(x + r));
  const z0 = Math.max(0, Math.floor(z - r)), z1 = Math.min(N - 1, Math.ceil(z + r));
  const cells = [];
  for (let zz = z0; zz <= z1; zz++) for (let xx = x0; xx <= x1; xx++) {
    const i = zz * N + xx;
    if ((xx - x) ** 2 + (zz - z) ** 2 <= r * r && (world.height[i] < sea && !DRY[i])) cells.push(i);
  }
  if (!cells.length) return;
  const each = amount / cells.length;
  for (const i of cells) world.silt[i] = Math.min(4, world.silt[i] + each);
}

/**
 * One step (with the coast step). `filterOf[m]` is how well marine biome m cleans the water
 * (0 for bare or open water); `sensitivity[m]` how easily it is harmed; `pace[m]` how fast it
 * declines and regrows (seagrass thins out slowly, shoot by shoot, over a season or more);
 * `resist[m]` how much a dense bed shields itself (thick meadows hold up far better than sparse ones).
 */
export function waterQualityStep(world, sea, half, filterOf, sensitivity, pace, resist, saltTol) {
  ensureQuality(world);
  const N = world.N, n = N * N, H = world.height, SI = world.silt, PO = world.pollution, HL = world.marineHealth;
  const M = world.marine, MG = world.mangrove, SED = world.sediment, p = qualityParams;
  // The water body: the sea and the tidal fringe
  const mask = new Float32Array(n);
  for (let i = 0; i < n; i++) mask[i] = (H[i] < sea + half && !DRY[i]) ? 1 : 0;
  // Pollution sources (the Pollution source tool): each pours pollutants into the nearest
  // seawater, a little every step, for as long as it's there
  for (const src of world.pollSources || []) {
    const cx = Math.round(src.x), cz = Math.round(src.z);
    let cells = [];
    for (let r = 2; r <= 14 && !cells.length; r += 3) {
      for (let z = Math.max(0, cz - r); z <= Math.min(N - 1, cz + r); z++) {
        for (let x = Math.max(0, cx - r); x <= Math.min(N - 1, cx + r); x++) {
          const i = z * N + x;
          if ((H[i] < sea && !DRY[i]) && (x - cx) ** 2 + (z - cz) ** 2 <= r * r) cells.push(i);
        }
      }
    }
    if (!cells.length) continue;
    if (cells.length > 13) { // (the outfall's mouth: the nearest water, not the whole bay)
      const d = (i) => (i % N - cx) ** 2 + (((i / N) | 0) - cz) ** 2;
      cells = cells.sort((a, b) => d(a) - d(b)).slice(0, 13);
    }
    const each = (src.rate * 0.6) / cells.length;
    for (const i of cells) PO[i] = Math.min(4, PO[i] + each);
  }
  // Rivers deliver their muddy load to the sea
  for (let i = 0; i < n; i++) if (mask[i] && (H[i] < sea && !DRY[i])) SI[i] = Math.min(4, SI[i] + 0.4 * SED[i]);
  // Tides and currents mix it about (an average over the water only, so it doesn't leak onto land).
  // Silt is stirred quickly; pollutants creep outward slowly from where they came in, a plume that
  // widens and thins over time (qualityParams.spread)
  const mix = (F, r, rate) => {
    const mB = boxBlur(mask, N, r);
    const tmp = new Float32Array(n);
    for (let i = 0; i < n; i++) tmp[i] = F[i] * mask[i];
    const b = boxBlur(tmp, N, r);
    for (let i = 0; i < n; i++) {
      if (!mask[i]) { F[i] = 0; continue; }
      F[i] += (b[i] / Math.max(mB[i], 1e-3) - F[i]) * rate;
    }
  };
  mix(SI, 2, 0.3);
  if (p.spread > 0) mix(PO, 3, Math.min(1, p.spread));
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const i = z * N + x;
      if (!mask[i]) { HL[i] += (1 - HL[i]) * 0.02; continue; }
      // Flushed out to the open ocean at the map's edge
      const edge = Math.min(x, z, N - 1 - x, N - 1 - z);
      const flush = edge < 4 ? 0.15 * (1 - edge / 4) : 0;
      const m = M ? M[i] : -1;
      const hl = HL[i];
      // Living beds (and mangroves) clean the water, in proportion to how healthy they are
      const f = p.filter * ((m >= 0 ? filterOf[m] : 0) * hl + 0.05 * (MG ? MG[i] : 0));
      const out = SI[i] * Math.min(0.9, p.settle + f + flush);
      // Mud settling in quiet, shallow water builds the tidal flats back up
      if (H[i] > sea - half - 1.5) H[i] += 0.04 * out * (1 - flush * 6);
      SI[i] -= out;
      PO[i] *= 1 - Math.min(0.9, p.decay + 0.25 * f + flush);
      if (SI[i] < 1e-4) SI[i] = 0;
      if (PO[i] < 1e-4) PO[i] = 0;
      // Too much dirt and poison sickens the beds; clean water lets them recover, slowly
      const sens = m >= 0 ? sensitivity[m] : 0;
      // (a dense bloom shades the beds; water with no oxygen suffocates them)
      const bloom = world.plankton ? Math.max(0, world.plankton[i] - 1) : 0, anoxic = world.oxygen ? 1 - world.oxygen[i] : 0;
      // (and brackish water, fresher than the bed can stand, kills most of them: only eelgrass
      // copes with much fresh water)
      const brackish = world.salinity && m >= 0 ? Math.max(0, saltTol[m] - world.salinity[i]) * 4 : 0;
      const stress = (0.5 * SI[i] + PO[i] + 0.3 * bloom + 1.2 * anoxic + brackish) * sens;
      // (for seagrass and kelp this is the bed's density: it thins gradually rather than dying at once)
      // A dense meadow resists: it shelters its own water (slowing it, so dirt settles out
      // before reaching the shoots), its roots hold the bed, and it has the reserves to ride out
      // a bad spell; so it tolerates dirtier water, and declines more slowly when it can't.
      // A sparse one, already weakened, goes downhill fast.
      const k = m >= 0 ? pace[m] : 1, r = (m >= 0 ? resist[m] : 0) * hl;
      const limit = 0.35 * (1 + 1.6 * r);
      // (the most sensitive beds, cold-water coral, die off fast but grow back very slowly)
      const kd = sens > 2 ? 1 : k;
      if (stress > limit) HL[i] = Math.max(0, hl - 0.03 * kd * (1 - 0.6 * r) * Math.min(1.5, (stress - limit) * 2));
      else HL[i] = Math.min(1, hl + 0.004 * k * (1 - stress / limit) * (world.bedGrow ? world.bedGrow[i] : 1)); // (coral: only in warm water, from living coral nearby)
    }
  }
}
