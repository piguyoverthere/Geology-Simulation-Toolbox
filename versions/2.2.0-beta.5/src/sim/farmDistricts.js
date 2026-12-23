// Farming districts: each town's fields lie together in one district (t.farmDist: { x, z, r }) out
// past its suburbs, on the flattest, most fertile ground in reach, instead of scattered all round it.
//
// The district is worked in parcels of 4×4 cells, cleared next to the ones already there. Cropping
// wears the soil out (world.farmSoil), and once the district's soil is mostly spent the town picks
// fresh ground close by. Nothing jumps there at once: parcel by parcel, new fields are cleared at the
// new site and the most worn, farthest ones are left fallow, to go back to the wild and recover.

import { civParams, buildRoad, routeRoad, affordRoad, markOldField, makeFarm, seaOf, slopeAt, zoneHas, Z, isLimited } from './civilization.js';
import { logPopEvent } from './popLog.js';
import { DRY } from './seaReach.js';

const PARCEL = 4;

/** How good cell i is to farm for town t (0 = can't be): warm, watered, rich, and flat. */
export function farmWorth(world, t, i, NW) {
  const LU = world.landUse, H = world.height, u = LU[i];
  if (u && !(u === 1 && world.civOwner[i] === t.num)) return 0;
  if ((H[i] < seaOf(world) + 0.8 && !DRY[i]) || world.water[i] > 0.1 || (world.ice && world.ice[i] > 0.05)) return 0;
  if (zoneHas(world, i, Z.fields) || isLimited(world, i)) return 0;
  const FS = world.farmSoil[i];
  if (!u && FS < 0.35) return 0; // (worn out: left until it has recovered)
  const slope = u === 1 ? 0 : slopeAt(world, i), lim = Math.tan((civParams.farmSlope * Math.PI) / 180);
  if (slope > lim && (t.pop < 150 || slope > Math.max(lim, 0.7))) return 0;
  const T = world.temperature[i];
  const warm = Math.max(0, Math.min(1, (T - 2) / 8)) * Math.max(0, Math.min(1, (30 - T) / 6));
  if (warm < 0.2) return 0;
  const src = NW ? NW[i] : -1, wet = src >= 0 && (H[src] >= seaOf(world) || DRY[src]);
  const moist = wet ? 0.9 : Math.min(1, (world.soil ? world.soil[i] : 0.5) * 1.8);
  if (moist < 0.45) return 0;
  const rich = 0.35 + 0.65 * (world.humus ? Math.min(1, world.humus[i] * 1.3) : 0.6);
  return warm * moist * (0.3 + 0.7 * FS) * rich * Math.max(0.15, 1 - slope / 0.4);
}

/** The best ground for a district of radius r: near `from` if moving, always out past the suburbs. */
function pickDistrict(world, t, NW, { suburb, reach, r, from = null }) {
  const N = world.N;
  let best = null, bs = 0.08;
  for (let k = 0; k < 110; k++) {
    let x, z;
    if (from && k < 70) { const a = Math.random() * Math.PI * 2, d = r * (0.9 + Math.random() * 2.6); x = from.x + Math.cos(a) * d; z = from.z + Math.sin(a) * d; }
    else { const a = Math.random() * Math.PI * 2, d = suburb + r * 0.7 + Math.random() * Math.max(1, reach - suburb); x = t.x + Math.cos(a) * d; z = t.z + Math.sin(a) * d; }
    x = Math.round(x); z = Math.round(z);
    if (x < 4 || z < 4 || x > N - 5 || z > N - 5) continue;
    const dt = Math.hypot(x - t.x, z - t.z);
    if (dt < suburb + r * 0.6 || dt > reach + r * 2) continue;
    let s = 0, c = 0;
    const st = Math.max(1, Math.round(r / 4));
    for (let dz = -r; dz <= r; dz += st) for (let dx = -r; dx <= r; dx += st) {
      if (dx * dx + dz * dz > r * r) continue;
      c++;
      const xx = Math.round(x + dx), zz = Math.round(z + dz);
      if (xx < 2 || zz < 2 || xx > N - 3 || zz > N - 3) continue;
      s += farmWorth(world, t, zz * N + xx, NW);
    }
    let score = s / Math.max(1, c) - 0.15 * (dt / (reach + r * 2));
    if (from) score -= 0.05 * (Math.hypot(x - from.x, z - from.z) / r);
    if (score > bs) { bs = score; best = { x, z, r, score }; }
  }
  return best;
}

/** Clear up to `count` cells of new fields, whole parcels at a time, in the town's district. */
function clearParcels(world, t, NW, count, suburb) {
  const N = world.N, LU = world.landUse, OW = world.civOwner, D = t.farmDist;
  if ((civParams.farmCap ?? 100) < 100 && world.landCells) count = Math.min(count, Math.floor((civParams.farmCap / 100) * world.landCells) - (world.farmCells || 0));
  if (count <= 0) return 0;
  const reach = D.r * 1.35, parcels = [];
  const px0 = Math.max(1, Math.floor((D.x - reach) / PARCEL)), px1 = Math.min(Math.floor((N - 3) / PARCEL) - 1, Math.floor((D.x + reach) / PARCEL));
  const pz0 = Math.max(1, Math.floor((D.z - reach) / PARCEL)), pz1 = Math.min(Math.floor((N - 3) / PARCEL) - 1, Math.floor((D.z + reach) / PARCEL));
  const mine = (x, z) => x >= 0 && z >= 0 && x < N && z < N && LU[z * N + x] === 1 && OW[z * N + x] === t.num;
  for (let pz = pz0; pz <= pz1; pz++) for (let px = px0; px <= px1; px++) {
    const cx = px * PARCEL + 1.5, cz = pz * PARCEL + 1.5, d = Math.hypot(cx - D.x, cz - D.z);
    if (d > reach || Math.hypot(cx - t.x, cz - t.z) < suburb) continue;
    const cells = [];
    let s = 0, begun = 0, beside = 0;
    for (let z = pz * PARCEL; z < pz * PARCEL + PARCEL; z++) for (let x = px * PARCEL; x < px * PARCEL + PARCEL; x++) {
      const i = z * N + x;
      if (LU[i] === 1) { begun++; continue; }
      const w = farmWorth(world, t, i, NW);
      if (w > 0) { s += w; cells.push(i); }
    }
    if (!cells.length || (cells.length < 5 && !begun)) continue;
    for (let k = 0; k < PARCEL; k++) beside += mine(px * PARCEL - 1, pz * PARCEL + k) + mine(px * PARCEL + PARCEL, pz * PARCEL + k) + mine(px * PARCEL + k, pz * PARCEL - 1) + mine(px * PARCEL + k, pz * PARCEL + PARCEL);
    parcels.push([s / cells.length + 0.25 * Math.min(1, beside / 6) + (begun ? 0.2 : 0) - 0.5 * (d / reach) ** 2, cells]);
  }
  parcels.sort((a, b) => b[0] - a[0]);
  let made = 0;
  for (const [, cells] of parcels) {
    if (made >= count) break;
    for (const i of cells) {
      if (world.vegetation[i] > 0.6) (world._newFarms || (world._newFarms = [])).push(i); // (forest: may be cleared by fire)
      makeFarm(world, i, t.num);
      made++;
    }
  }
  world.farmCells = (world.farmCells || 0) + made;
  return made;
}

/** One step of town t's farming (from civStep). */
export function farmDistrictStep(world, t, { farmCells, wantFarm, townCells, R, NW, more, fallback }) {
  const N = world.N, LU = world.landUse, OW = world.civOwner, FS = world.farmSoil;
  const suburb = 2.5 + 1.35 * Math.sqrt(Math.max(1, townCells) / Math.PI), reach = Math.max(R * 2, suburb + 8);
  const r = Math.max(5, Math.sqrt((Math.max(wantFarm, farmCells * 0.8) * 1.5) / Math.PI));
  let D = t.farmDist;
  // (none yet, or the town has grown over it)
  if (!D || Math.hypot(D.x - t.x, D.z - t.z) < suburb + D.r * 0.2) {
    const pick = (t.farmPickRest = (t.farmPickRest || 0) - 1) <= 0 ? pickDistrict(world, t, NW, { suburb, reach, r }) : null;
    if (pick) { D = t.farmDist = { x: pick.x, z: pick.z, r, since: world.simYears || 0 }; lane(world, t, D); }
    else if (t.farmPickRest <= 0) t.farmPickRest = 10;
  }
  if (!D) { if (farmCells < wantFarm) fallback(more); return; } // (no good block of land anywhere: whatever fields it can find)
  D.r = r;
  // The state of its fields: in the district or out of it, and how worn
  const out = [];
  let inN = 0, soil = 0;
  const box = Math.ceil(Math.max(reach * 1.3 + 10, Math.hypot(D.x - t.x, D.z - t.z) + r * 2.5));
  for (let z = Math.max(1, t.z - box); z <= Math.min(N - 2, t.z + box); z++) for (let x = Math.max(1, t.x - box); x <= Math.min(N - 2, t.x + box); x++) {
    const i = z * N + x;
    if (LU[i] !== 1 || OW[i] !== t.num) continue;
    const d = Math.hypot(x - D.x, z - D.z);
    if (d <= r * 1.45) { inN++; soil += FS[i]; if (FS[i] < 0.3) out.push([2 + (0.3 - FS[i]), i]); }
    else out.push([Math.min(1.9, d / (r * 3)) + (1 - FS[i]) * 0.4, i]);
  }
  t.farmSoilMean = inN ? soil / inN : 1;
  // Worn out: on to fresh ground close by
  if (D.rest > 0) D.rest--;
  if (inN > 12 && t.farmSoilMean < 0.5 && !(D.rest > 0)) {
    const pick = pickDistrict(world, t, NW, { suburb, reach, r, from: D });
    if (pick) {
      t.farmDist = D = { x: pick.x, z: pick.z, r, since: world.simYears || 0, rest: 60 };
      t.farmMoves = (t.farmMoves || 0) + 1;
      logPopEvent(world, t, 'its fields worn out: farming moving to fresh land');
      lane(world, t, D);
    } else D.rest = 20;
  }
  // Clear more: what the town needs, then a little to spare
  let made = 0;
  if (farmCells < wantFarm) {
    made = clearParcels(world, t, NW, more, suburb);
    if (!made && farmCells < wantFarm * 0.7) fallback(Math.ceil(more / 2));
  } else if (farmCells < wantFarm * 1.7 && Math.random() < 0.4 * civParams.growth) made = clearParcels(world, t, NW, 8, suburb); // (more than it needs today, so it can grow into it)
  t.landShort = farmCells < wantFarm * 0.7 && made === 0 ? (t.landShort || 0) + 1 : Math.max(0, (t.landShort || 0) - 2);
  // Migration: worn parcels, and those outside the district, given up as new ones are cleared in it
  if (out.length && farmCells + made > wantFarm * 0.8) {
    const n = Math.max(4, Math.ceil(farmCells * 0.02));
    let swap = clearParcels(world, t, NW, n, suburb);
    if (!swap && farmCells > wantFarm * 1.1) swap = n;
    if (swap) {
      out.sort((a, b) => b[0] - a[0]);
      // (a parcel at a time: the worst field's whole parcel)
      const [, w] = out[0], px = Math.floor((w % N) / PARCEL), pz = Math.floor(((w / N) | 0) / PARCEL);
      const list = [...out.filter(([, i]) => Math.floor((i % N) / PARCEL) === px && Math.floor(((i / N) | 0) / PARCEL) === pz), ...out];
      let left = swap;
      for (const [, i] of list) {
        if (left <= 0) break;
        if (LU[i] !== 1) continue;
        LU[i] = 0; OW[i] = 0; world.irrigated[i] = 0;
        markOldField(world, i); left--;
      }
    }
  }
}

/** A road out to a new district, if none runs near it yet. */
function lane(world, t, D) {
  const N = world.N, LU = world.landUse, q = Math.max(4, Math.round(D.r * 0.6));
  for (let dz = -q; dz <= q; dz++) for (let dx = -q; dx <= q; dx++) {
    const x = D.x + dx, z = D.z + dz;
    if (x > 0 && z > 0 && x < N && z < N && LU[z * N + x] === 3) return;
  }
  const path = routeRoad(world, t, D);
  if (path && path.length > 2 && path.length < 160 && affordRoad(world, [t], path)) buildRoad(world, path);
}
