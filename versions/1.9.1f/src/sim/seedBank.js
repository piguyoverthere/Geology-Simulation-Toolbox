// Seed banks: the seeds lying dormant in the soil, waiting for a gap to grow in.
//
// Every place has a seed bank (world.seedBank, 0 none … 1 full) and a diversity (world.seedDiv,
// 0 one or two kinds … 1 many). Which tree species are in it is the seed-dispersal memory
// (world.speciesHere, sim/dynamics.js): the species that grew here, or have seeded in, stay in the
// soil after the trees are gone, so cleared ground grows back as what was there before.
//
//   • Forest fills its seed bank: the older the stand, the fuller and more varied (old growth is
//     the richest of all). It keeps that bank for decades after it's cleared or burnt: bare ground
//     that was old growth grows back fast, as the same forest.
//   • Farmland wears its seed bank down slowly (ploughing, crops, weeding): an abandoned field
//     comes back slowly, with few kinds of tree.
//   • Pavement and buildings seal it off: it dies.
//   • Burial kills it: lava, thick fresh ash and pyroclastic deposits, a lahar or landslide fan. A
//     big eruption with little forest left round it leaves the land starved: it comes back slowly,
//     from seed blown in from the edges, with far fewer species (and far fewer fungi with them,
//     sim/fungi.js, since they live with the trees).
//   • Seed comes in: blown and dropped from the forest nearby (the more and older the forest, the
//     more); carried along roads, interstates and paved ground by traffic, from anywhere along
//     them (native trees and, where the invasive pine has got loose, its seed too); and carried by
//     the animals that eat plants (in their guts and coats), which brings seed out into starved
//     ground far from any forest.
//
// The seed bank sets how fast bare ground is colonised (sim/vegetation.js) and, through which
// species it holds, what grows back (sim/species.js).

import { boxBlur } from '../core/grid.js';
import { seasonParams } from './climate.js';
import { SPECIES } from './species.js';

const rnd = Math.random;
let lastPhase = null;

function popcount(b) { let c = 0; while (b) { b &= b - 1; c++; } return c; }

function ensure(world) {
  const N = world.N, n = N * N, V = world.vegetation, A = world.forestAge;
  if (world.seedBank && world.seedBank.length === n && world.seedDiv && world.seedDiv.length === n) return false;
  world.seedBank = new Float32Array(n);
  world.seedDiv = new Float32Array(n);
  world.seedInv = new Float32Array(n);
  // (to start: what the land holds now; forest by its age, open ground a little)
  for (let i = 0; i < n; i++) {
    const v = V[i], age = A ? A[i] : 0;
    world.seedBank[i] = v > 0.5 ? 0.35 + 0.65 * age : 0.1 + 0.4 * v;
    world.seedDiv[i] = v > 0.5 ? 0.3 + 0.5 * age : 0.15 + 0.3 * v;
  }
  return true;
}

/** One seed-bank step (with the dynamics, every 30 frames). */
export function seedBankStep(world, carry = 1) {
  const N = world.N, n = N * N;
  if (ensure(world)) return;
  const SB = world.seedBank, SD = world.seedDiv, SI = world.seedInv, V = world.vegetation, AGE = world.forestAge;
  const S = world.speciesHere && world.speciesHere.length === n ? world.speciesHere : null;
  const LU = world.landUse, P = world.paved, IST = world.interstate, L = world.lava, F = world.freshRock, ASH = world.ashFall;
  const K = Math.min(31, SPECIES.length);
  // (years since last time, from the calendar)
  const ph = seasonParams.phase;
  let years = seasonParams.enabled && lastPhase !== null ? (ph - lastPhase + 1) % 1 : 1 / 120;
  if (years > 0.05) years = 0.05;
  lastPhase = ph;

  // Seed blowing and falling in from the forest round about (the fuller and older, the more)
  const src = new Float32Array(n), srcDiv = new Float32Array(n);
  for (let i = 0; i < n; i++) if (V[i] > 0.5) { src[i] = SB[i] * V[i]; srcDiv[i] = SB[i] * V[i] * SD[i]; }
  const rain = boxBlur(boxBlur(src, N, 4), N, 4), rainDiv = boxBlur(boxBlur(srcDiv, N, 4), N, 4);

  // The roads, interstates and paved ground, and the seed the traffic picks up along them
  let road = null, roadPool = 0, invasiveAbout = false;
  if (LU) {
    const R = new Float32Array(n);
    let any = false;
    for (let i = 0; i < n; i++) if (LU[i] === 3 || (IST && IST[i]) || P[i] > 0.3) { R[i] = 1; any = true; }
    if (any) {
      road = boxBlur(R, N, 3);
      // (what grows beside the roads anywhere goes into the traffic's load)
      if (S) for (let i = 0; i < n; i += 3) if (road[i] > 0.05 && V[i] > 0.5) roadPool |= S[i];
    }
  }
  if (world.invasive) for (let i = 0; i < n; i += 7) if (world.invasive[i] > 0.1) { invasiveAbout = true; break; }

  // The animals that eat plants: how many about
  let herb = null;
  for (const a of world.animals || []) {
    const e = a.eats || {};
    if (!(e.grass || e.young || e.decid || e.conifer || e.fruit)) continue;
    const D = world['animal_' + a.id];
    if (!D || D.length !== n) continue;
    if (!herb) herb = new Float32Array(n);
    for (let i = 0; i < n; i++) herb[i] += D[i];
  }
  if (herb) herb = boxBlur(herb, N, 4);

  for (let i = 0; i < n; i++) {
    let b = SB[i], d = SD[i];
    const v = V[i], age = AGE ? AGE[i] : 0, lu = LU ? LU[i] : 0;
    // Buried: lava, thick fresh ash and new deposits kill what's in the soil
    if (L && L[i] > 0.05) { b = 0; d = 0; }
    else {
      const fr = F ? F[i] : 0, ash = ASH ? ASH[i] : 0;
      const cap = 1 - Math.max(fr * 0.95, ash > 0.25 ? ash * 0.8 : 0);
      if (b > cap) b = Math.max(0, cap);
      if (d > cap + 0.1) d = Math.max(0, cap + 0.1);
    }
    if (lu === 1) {
      // (farmland: ploughed and weeded year after year, the seed bank wears down)
      b -= 0.05 * years * b; d -= 0.06 * years * d;
    } else if (lu && P && P[i] > 0.3) {
      // (paved and built over: sealed off, it dies)
      b -= 0.4 * years * b; d -= 0.4 * years * d;
    } else if (v > 0.5 && lu !== 1) {
      // (forest: filling with its own seed, fuller and more varied the older it is)
      const tb = 0.35 + 0.65 * age, td = 0.25 + 0.45 * (world.treeRichness ? world.treeRichness[i] : 0.3) + 0.3 * age;
      const k = Math.min(1, years * 0.6);
      b += (Math.max(b, tb) - b) * k; d += (Math.max(d, td) - d) * k;
    } else {
      // (open ground: the dormant seed slowly dies off over the decades; grass and shrubs keep a little)
      b -= 0.02 * years * b; d -= 0.015 * years * d;
      if (v > 0.1) b = Math.max(b, 0.12 * v);
    }
    // Seed coming in: from the forest round about
    const r = rain[i];
    if (r > 0.002) {
      b += years * 1.2 * r * (1 - b);
      d += years * 0.8 * (rainDiv[i] / r - d) * Math.min(1, r * 2);
    }
    // …along the roads (traffic carries seed from anywhere along them)
    if (road && road[i] > 0.05) {
      b += years * 0.5 * carry * road[i] * (1 - b);
      d += years * 0.3 * carry * road[i] * (0.6 - d) * (d < 0.6 ? 1 : 0);
      if (S && roadPool && rnd() < years * 2 * carry * road[i]) {
        // (one of the species growing by the roads, arriving here)
        for (let t = 0; t < 6; t++) { const kk = (rnd() * K) | 0; if (roadPool & (1 << kk)) { S[i] |= 1 << kk; break; } }
      }
      if (invasiveAbout) SI[i] = Math.min(1, SI[i] + years * 0.8 * carry * road[i] * (1 - SI[i]));
    }
    // …and by the animals that eat plants, out into starved ground
    if (herb && herb[i] > 0.02 && b < 0.5) {
      const h = Math.min(1, herb[i]);
      b += years * 0.5 * carry * h * (0.5 - b);
      d += years * 0.25 * carry * h * (0.5 - d) * (d < 0.5 ? 1 : 0);
      if (S && rnd() < years * 3 * carry * h) {
        // (seed from wherever it last fed: a forest a few cells to a dozen away)
        const x = i % N, z = (i / N) | 0;
        for (let t = 0; t < 4; t++) {
          const xx = x + Math.round((rnd() - 0.5) * 24), zz = z + Math.round((rnd() - 0.5) * 24);
          if (xx < 0 || zz < 0 || xx >= N || zz >= N) continue;
          const j = zz * N + xx;
          if (V[j] > 0.5 && S[j]) { const bits = S[j]; for (let u = 0; u < 6; u++) { const kk = (rnd() * K) | 0; if (bits & (1 << kk)) { S[i] |= 1 << kk; break; } } break; }
        }
      }
    }
    b = Math.max(0, Math.min(1, b)); d = Math.max(0, Math.min(1, d));
    // A starved seed bank loses species: the fewer seeds, the fewer kinds survive in it (what's
    // growing here keeps its own going)
    if (S && S[i] && v < 0.5 && b < 0.3) {
      const lose = (1 - b / 0.3) * Math.min(1, years * 4);
      if (lose > 0) { let bits = S[i]; for (let kk = 0; kk < K; kk++) if ((bits & (1 << kk)) && rnd() < lose) bits &= ~(1 << kk); S[i] = bits; }
    }
    // (its diversity can't be more than the kinds it holds allow)
    if (S) d = Math.min(d, 0.15 + popcount(S[i]) / 7);
    SB[i] = b; SD[i] = d;
    // The invasive pine's seed in the soil seeds it into regrowing ground
    if (SI[i] > 0.05 && world.invasive && v > 0.15 && v < 0.75 && !lu) world.invasive[i] = Math.min(1, world.invasive[i] + years * 0.15 * SI[i] * (1 - world.invasive[i]));
    if (SI[i] > 0) SI[i] = Math.max(0, SI[i] - 0.03 * years);
  }
}

/** How much the seed bank lets bare ground be colonised at cell i (0.15 … 1). */
export function seedFactor(world, i) {
  const SB = world.seedBank;
  if (!SB || SB.length !== world.vegetation.length) return 1;
  return 0.15 + 0.85 * Math.min(1, SB[i] * 1.6 + world.vegetation[i]);
}
