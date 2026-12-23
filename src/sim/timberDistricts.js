// Timber districts: a town's plantations lie together in one large stretch of forest out beyond its
// suburbs, not in patches here and there. Each new plot is laid against the ones already there,
// nearest the middle first, so they fill out one compact block. Neighbouring towns may share one.
// When the forest there runs out, the town picks another; stray plots far from the district are let
// go back to forest once it has wood enough.

import { civParams, seaOf, forestSuitability, zoneHas, Z, isLimited, slopeAt } from './civilization.js';
import { DRY } from './seaReach.js';

const REACH = 24; // how far from its middle a district spreads (cells)

/** Flat ground by the sea is worth more to houses than to timber (sim/estates.js): nothing planted there. */
export const beachfront = (world, i) => (civParams.estates ?? 1) > 0 && world._coastD && world._coastD[i] < 12 && slopeAt(world, i) < 0.3;

/** Ground a town could plant: open or wild, dry, its soil good enough for a crop of trees. */
function plantable(world, j) {
  const HU = world.humus;
  return !world.landUse[j] && (world.height[j] >= seaOf(world) + 0.5 || DRY[j]) && world.water[j] < 0.1 && world.farmSoil[j] >= 0.5 && (!HU || HU[j] >= 0.06)
    && !zoneHas(world, j, Z.timber) && !beachfront(world, j) && forestSuitability(world, j) >= 0.3;
}

/** The best large forested area for town t, out past its suburbs (R: how far the town reaches), or null. */
function pickForest(world, t, R, far) {
  const N = world.N, V = world.vegetation, near = R + 9, out = near + (far ? 65 : 42);
  let best = null;
  for (let k = 0; k < 140; k++) {
    const a = Math.random() * Math.PI * 2, d = near + Math.random() * (out - near);
    const x = Math.round(t.x + Math.cos(a) * d), z = Math.round(t.z + Math.sin(a) * d);
    if (x < 6 || z < 6 || x > N - 7 || z > N - 7) continue;
    let wood = 0, ok = 0, c = 0;
    for (let dz = -12; dz <= 12; dz += 3) for (let dx = -12; dx <= 12; dx += 3) {
      if (dx * dx + dz * dz > 150) continue;
      c++;
      const xx = x + dx, zz = z + dz;
      if (xx < 2 || zz < 2 || xx > N - 3 || zz > N - 3) continue;
      const j = zz * N + xx;
      if (!plantable(world, j)) continue;
      ok++; if (V[j] > 0.6) wood++;
    }
    if (ok < c * 0.35) continue;
    // (clear of every other town's streets too, and beside a neighbour's plantations if there are any)
    if ((world.towns || []).some((u) => u !== t && Math.hypot(u.x - x, u.z - z) < 14)) continue;
    const shared = (world.towns || []).some((u) => u !== t && u.timberDist && Math.hypot(u.timberDist.x - x, u.timberDist.z - z) < 30) ? 0.15 : 0;
    const score = (wood + 0.35 * (ok - wood)) / c + shared - (d - near) / 130;
    if (!best || score > best.score) best = { x, z, score };
  }
  return best && best.score > 0.1 ? best : null;
}

/**
 * Lay out one new plot of up to the plot size in town t's timber district (chosen now if it has
 * none). Returns { x, z, cells }, or null if there's no forest left for one.
 */
export function newPlot(world, t, R, need) {
  const N = world.N, LU = world.landUse, OW = world.civOwner, V = world.vegetation;
  for (let go = 0; go < 2; go++) {
    if (!t.timberDist) { const p = pickForest(world, t, R, need || go > 0); if (!p) return null; t.timberDist = { x: p.x, z: p.z }; }
    const D = t.timberDist;
    // The free ground nearest the middle, and out from there, keeping the plot compact
    let seed = -1, bd = REACH;
    for (let z = Math.max(2, D.z - REACH); z <= Math.min(N - 3, D.z + REACH); z++) for (let x = Math.max(2, D.x - REACH); x <= Math.min(N - 3, D.x + REACH); x++) {
      const d = Math.hypot(x - D.x, z - D.z);
      if (d < bd && plantable(world, z * N + x)) { bd = d; seed = z * N + x; }
    }
    if (seed >= 0) {
      const cap = Math.max(10, Math.round(isLimited(world, seed) ? civParams.plotSize * 0.25 : civParams.plotSize)), sx = seed % N, sz = (seed / N) | 0;
      const cells = [], seen = new Set([seed]), edge = [[0, seed]];
      while (edge.length && cells.length < cap) {
        let m = 0;
        for (let k = 1; k < edge.length; k++) if (edge[k][0] < edge[m][0]) m = k;
        const j = edge[m][1];
        edge[m] = edge[edge.length - 1]; edge.pop();
        cells.push(j);
        for (const k of [j - 1, j + 1, j - N, j + N]) {
          const x = k % N, z = (k / N) | 0;
          if (seen.has(k) || x < 2 || z < 2 || x > N - 3 || z > N - 3) continue;
          seen.add(k);
          if (plantable(world, k)) edge.push([Math.hypot(x - sx, z - sz) + 0.7 * Math.hypot(x - D.x, z - D.z), k]);
        }
      }
      if (cells.length >= Math.min(cap, 30)) {
        let mx = 0, mz = 0;
        for (const j of cells) { LU[j] = 10; OW[j] = t.num; if (V[j] < 0.35) V[j] = 0.35; mx += j % N; mz += (j / N) | 0; }
        return { x: Math.round(mx / cells.length), z: Math.round(mz / cells.length), cells };
      }
    }
    t.timberDist = null; // (the forest here is used up: look elsewhere)
  }
  return null;
}

/** With wood to spare, a stray plot (outside the district, or a scrap) goes back to forest, one at a time. */
export function dropStrayPlots(world, t) {
  const D = t.timberDist, pls = t.plantations || [];
  if (!D || t.woodShort > 0 || Math.random() > 0.1) return;
  const inside = (p) => Math.hypot(p.x - D.x, p.z - D.z) <= REACH + 8 && p.alive >= 20;
  if (pls.filter((p) => !p.resting && inside(p)).length < 2) return;
  const stray = pls.find((p) => !p.painted && !p.bought && !inside(p));
  if (!stray) return;
  for (const i of stray.cells) if (world.landUse[i] === 10 && world.civOwner[i] === t.num) { world.landUse[i] = 0; world.civOwner[i] = 0; }
  stray.cells = []; stray.alive = 0;
  t.plantations = pls.filter((p) => p !== stray);
}
