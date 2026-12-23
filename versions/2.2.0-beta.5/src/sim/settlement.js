// How towns live off more than their fields, after the way real ones have. Everything here works
// through what the simulation already has (mines, parks, beaches, snow, roads, floods):
//
// • Boom and bust: a mine draws people in while it lasts. When the ore is dug out the town that lived
//   on it empties again, and a small one can be left a ghost town.
// • Gateway towns: beside a National Forest, a big park, a beach or a snowy pass, visitors bring money.
// • Commuter towns: a small town on a good road close to a city fills up with people who work there.
// • Crossroads: where several roads (or an interstate) meet, the markets grow.
// • Rural flight: the young leave far-off villages for the biggest town they have a road to.
// • Memory of floods: ground that has been under water isn't built on again for a generation.
//
// t.character is what a town is best known for (shown by Inspect); civParams.patterns turns it all off.

import { civParams, seaOf } from './civilization.js';
import { passAt } from './climate.js';
import { logPop, logPopEvent } from './popLog.js';
import { DRY } from './seaReach.js';

export const CHARACTERS = {
  mining: 'Mining boom town', bust: 'Played-out mining town', forest: 'Gateway to the forest', beach: 'Seaside resort', snow: 'Mountain snow resort',
  commuter: 'Commuter town', crossroads: 'Market town at a crossroads', city: 'Regional centre',
};

/** Ground that has flooded is remembered (world.floodMark, 0 … 255, fading over many years). */
function rememberFloods(world) {
  const n = world.N * world.N, W = world.water, H = world.height, sea = seaOf(world);
  if (!world.floodMark || world.floodMark.length !== n) world.floodMark = new Uint8Array(n);
  const F = world.floodMark, fade = Math.random() < 0.25;
  for (let i = 0; i < n; i++) {
    if (W[i] > 0.45 && (H[i] >= sea || DRY[i])) F[i] = Math.min(255, F[i] + 12);
    else if (fade && F[i]) F[i]--;
  }
}
/** How much a town shuns cell i for having been flooded, 0 … 1. */
export const floodRisk = (world, i) => (civParams.patterns !== false && world.floodMark ? world.floodMark[i] / 255 : 0);

/** What draws visitors to town t: { forest, beach, snow }, each 0 … 1. */
function sights(world, t) {
  const N = world.N, H = world.height, sea = seaOf(world), S = world.snow, SH = world.shore, R = 22;
  let beach = 0, snow = 0, forest = 0;
  for (let z = Math.max(1, t.z - R); z <= Math.min(N - 2, t.z + R); z += 2) for (let x = Math.max(1, t.x - R); x <= Math.min(N - 2, t.x + R); x += 2) {
    const i = z * N + x;
    if (H[i] < sea && !DRY[i]) continue;
    if (SH && SH[i] === 0 && world.landUse[i] !== 6) beach++; // (shore type 0: sand)
    if (S && S[i] > 0.6) snow += 1 + 2 * passAt(world, i);
  }
  for (const p of world.parkSites || []) {
    const d = Math.hypot(p.x - t.x, p.z - t.z) - (p.r || 0);
    if (d < 14) forest += p.kind === 'national' ? 0.7 : p.kind === 'wilderness' ? 0.4 : 0.08;
  }
  const temp = world.temperature ? world.temperature[t.z * N + t.x] : 12;
  return { forest: Math.min(1, forest), beach: Math.min(1, beach / 25) * Math.max(0, Math.min(1, (temp - 6) / 8)), snow: Math.min(1, snow / 90) };
}

/** Every step, after the towns' own: works out what each lives on (used by townFactor in the next one). */
export function settlementStep(world) {
  const towns = world.towns || [];
  if (civParams.patterns === false) { for (const t of towns) { t.lift = 1; t.character = null; } return; }
  rememberFloods(world);
  const byId = new Map(towns.map((t) => [t.id, t])), biggest = towns.reduce((a, b) => (!a || b.pop > a.pop ? b : a), null);
  const IST = world.interstate, N = world.N;
  for (const t of towns) {
    // Mines: a boom while they are worked, a bust when they close
    if ((t.mineCount || 0) > 0) { t.boom = Math.min(1, (t.boom || 0) + 0.02); t.bust = 0; }
    else if (t.boom > 0.3) { t.bust = t.boom; t.boom = 0; logPopEvent(world, t, 'its mines closed: people leaving'); }
    else if (t.bust > 0) t.bust = Math.max(0, t.bust - 0.004);
    if (!t.sights || Math.random() < 0.08) t.sights = sights(world, t);
    const v = t.sights, small = 1 / (1 + t.pop / 2500); // (visitors and commuters matter most to a small town)
    // The city it looks to: a town much bigger than it, close by along a good road
    let city = null;
    const near = [...new Set([...(t.links || []).map((id) => byId.get(id)), ...towns.filter((u) => (u.links || []).includes(t.id))])].filter((u) => u && !u.byBoat);
    for (const u of near) if (u.pop > 900 && u.pop > 2.2 * t.pop && Math.hypot(u.x - t.x, u.z - t.z) < 38 && (!city || u.pop > city.pop)) city = u;
    const commute = city ? Math.exp(-Math.hypot(city.x - t.x, city.z - t.z) / 22) * (t.roadsWorking ?? 1) : 0;
    let ist = 0;
    if (IST) for (let dz = -8; dz <= 8 && !ist; dz += 2) for (let dx = -8; dx <= 8; dx += 2) { const x = t.x + dx, z = t.z + dz; if (x > 0 && z > 0 && x < N && z < N && IST[z * N + x]) { ist = 1; break; } }
    const cross = Math.min(1, Math.max(0, near.length - 1) / 4 + 0.3 * ist) * (t.roadsWorking ?? 1);
    const parts = { mining: 0.3 * (t.boom || 0) * small, forest: 0.18 * v.forest * small, beach: 0.25 * v.beach * small, snow: 0.22 * v.snow * small, commuter: 0.5 * commute * small, crossroads: 0.16 * cross };
    t.lift = 1 + Object.values(parts).reduce((a, b) => a + b, 0) - 0.45 * (t.bust || 0) * small;
    const [k, top] = Object.entries(parts).sort((a, b) => b[1] - a[1])[0];
    t.character = (t.bust || 0) > 0.4 ? 'bust' : t === biggest && t.pop > 1200 ? 'city' : top > 0.07 ? k : null;
    // Rural flight: from a small village with nothing going for it to the biggest town it has a road to
    if (t.pop > 25 && t.pop < 220 && t.lift < 1.1) {
      const u = near.reduce((a, b) => (!a || b.pop > a.pop ? b : a), null);
      if (u && u.pop > 4 * t.pop) { const m = 0.002 * t.pop * civParams.growth; t.pop -= m; u.pop += m; logPop(world, t, 'migOut', -m); logPop(world, u, 'migIn', m); }
    }
  }
}

/** How many more (or fewer) people town t can support for what it is, × what its land would. */
export const townFactor = (t) => (civParams.patterns === false ? 1 : Math.max(0.5, Math.min(1.8, t.lift || 1)));
