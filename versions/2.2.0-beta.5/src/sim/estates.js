// Estates: houses in their own grounds, on small lots all much the same size, gathered on flat land
// along the coast (beachfront estates), or, for a town with no coast, at its flat outer edge.
//
// • A lot is 2×2 cells (house, wing, lawn, pool or garden) with a hedge's width of open ground round
//   it, at the end of a short private driveway off a street. Driveways have no name and are no part
//   of the road network (landUse 17, not 3): the household looks after its own.
// • Along some stretches of the shore a narrow green belt is kept between them and the beach: a Shore
//   Reserve, a park like any other (its rules can be changed, and it counts towards the cap on
//   conserved land). Between those stretches the lots go right down to the beach.
// • Lots go along the town's streets where the land is flat and the sea is near. Where there's no
//   room left along them, the town lays a new street through open ground by the shore, looping back
//   to a street already there, so estate land comes in blocks like the rest of the town.
// • A coastal town gives more land to estates than to anything else but its fields
//   (civParams.estates scales it; 0 = none).
// landUse 16 = a lot; world.estatePart = 1 house, 2 wing, 3 lawn, 4 pool or garden.

import { civParams, seaOf, slopeAt, zoneHas, Z, pave, traceOutline } from './civilization.js';
import { distanceField, streetThrough } from './roads.js';
import { joined } from './roadLinks.js';
import { simplifyOutline } from './parkBounds.js';
import { conservedRoom, parkCells } from './parkDeals.js';
import { DRY } from './seaReach.js';

const BELT = 3.6;      // how wide the green belts along the shore are (cells from the sea)
const SHORE = 18;      // how far from the sea (cells) still counts as by the coast
const FLAT = 0.24;     // the steepest ground for a lot
const PER_LOT = 12;    // people a town needs for every lot
export const ESTATE_CELL = 4; // people living on one cell of a lot

/** Is this part of the shore one of the stretches kept as a green belt? About two fifths of it is, a dozen or two cells at a time. */
function beltHere(world, i, coast) {
  if (!civParams.townParks || coast[i] > BELT) return false;
  const N = world.N, s = (world.seed || 1) % 97, x = (i % N) + s, z = ((i / N) | 0) + s * 1.7;
  return Math.sin(x * 0.13 + 1.3 * Math.sin(z * 0.07)) + Math.sin(z * 0.15 + 1.1 * Math.sin(x * 0.06 + s)) > 0.35;
}

/** How good the ground is for an estate, 0…1: level, dry, and the nearer the beach the better. */
function estateGround(world, i, coast, inland, num = 0) {
  const H = world.height, sea = seaOf(world);
  // (its own town's plantations give way to it by the sea)
  const u = world.landUse[i];
  if ((u && !(u === 10 && num && world.civOwner[i] === num && coast[i] < 12)) || (H[i] < sea + 0.8 && !DRY[i]) || world.water[i] > 0.05 || (world.ice && world.ice[i] > 0.05)
    || (world.lava && world.lava[i] > 0) || (world.channel && world.channel[i]) || (world.beachSand && world.beachSand[i] > 0.6) || zoneHas(world, i, Z.towns | Z.earthworks)) return 0;
  const s = slopeAt(world, i);
  if (s > FLAT) return 0;
  const c = coast[i], by = c < 1.5 || beltHere(world, i, coast) ? 0 : c <= 8 ? 1 : Math.max(0, 1 - (c - 8) / (SHORE - 8));
  return (1 - 0.6 * (s / FLAT)) * (inland ? 0.4 + 0.6 * by : by);
}

/** The lot at the end of a driveway from street cell r in direction (dx, dz): its cells, or null. */
function lotAt(world, r, dx, dz, coast, inland, num) {
  const N = world.N, LU = world.landUse, rx = r % N, rz = (r / N) | 0;
  if (rx < 6 || rz < 6 || rx > N - 7 || rz > N - 7) return null;
  const drive = r + dz * N + dx, px = dz ? 1 : 0, pz = dx ? 1 : 0; // (p: along the street)
  if (!estateGround(world, drive, coast, true, num)) return null;
  const a = drive + dz * N + dx, b = a + pz * N + px, c = a + dz * N + dx, d = b + dz * N + dx, cells = [a, b, c, d];
  let score = 0;
  for (const i of cells) { const g = estateGround(world, i, coast, inland, num); if (!g) return null; score += g / 4; }
  // (a hedge's width clear of the next lot and of every street)
  for (const i of cells) for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) {
    const j = i + oz * N + ox;
    if (j === drive || cells.includes(j)) continue;
    if (LU[j] === 16 || LU[j] === 17 || LU[j] === 3 || LU[j] === 4) return null;
  }
  return { drive, cells, score };
}

/** Clear and level the ground, put up the house and lay the driveway. */
function buildLot(world, t, lot) {
  const n = world.N * world.N, H = world.height;
  if (!world.estatePart || world.estatePart.length !== n) world.estatePart = new Uint8Array(n);
  const level = lot.cells.reduce((q, i) => q + H[i], 0) / 4;
  const garden = Math.random() < 0.5 ? [1, 2, 3, 4] : [2, 1, 4, 3]; // (the house by the drive, the lawn and pool behind)
  lot.cells.forEach((i, k) => {
    H[i] = level; world.prevHeight[i] = level;
    world.landUse[i] = 16; world.civOwner[i] = t.num; world.estatePart[i] = garden[k];
    world.paved[i] = garden[k] <= 2 ? 0.8 : 0.12;
    world.vegetation[i] = garden[k] === 3 ? 0.35 : garden[k] === 4 ? 0.2 : 0;
    world.forestAge[i] = 0; if (world.treeDensity) world.treeDensity[i] = 0;
  });
  pave(world, lot.drive, t.num, 17);
  world.roadCond[lot.drive] = 1; world.forestAge[lot.drive] = 0;
}

/**
 * The Shore Reserves of a town with estates by the sea: short stretches of the shore in front of
 * them kept wild (no fields, plantations, streets or houses). They keep clear of the town's own
 * waterfront and of other parks; plantations in them go back to forest.
 */
function shoreBelts(world, t, coast) {
  if (!civParams.townParks) return;
  const N = world.N, n = N * N, LU = world.landUse, OW = world.civOwner, H = world.height, sea = seaOf(world), sites = (world.parkSites ||= []);
  let room = conservedRoom(world);
  if (room < 40 || sites.filter((p) => p.kind === 'shore' && p.town === t.num).length >= 4) return;
  const homes = distanceField(N, (i) => LU[i] === 16 && OW[i] === t.num, 13), port = distanceField(N, (i) => LU[i] === 5 || LU[i] === 6 || LU[i] === 13, 5);
  const taken = new Uint8Array(n), seen = new Uint8Array(n);
  for (const p of sites) if (p.kind !== 'national') for (const i of parkCells(world, p)) taken[i] = 1;
  const ok = (i) => beltHere(world, i, coast) && homes[i] <= 11 && port[i] >= 4 && !taken[i] && (H[i] >= sea || DRY[i]) && (!LU[i] || LU[i] === 10);
  for (let s = 0; s < n; s++) {
    if (seen[s] || !ok(s)) continue;
    const q = [s], M = new Uint8Array(n); seen[s] = 1; M[s] = 1;
    for (let h = 0; h < q.length; h++) { const i = q[h], x = i % N; for (const j of [x > 0 ? i - 1 : -1, x < N - 1 ? i + 1 : -1, i - N, i + N]) if (j >= 0 && j < n && !seen[j] && ok(j)) { seen[j] = 1; M[j] = 1; q.push(j); } }
    if (q.length < 24 || q.length > room) continue;
    const pts = simplifyOutline(traceOutline(world, M), 0.9, 16);
    if (!pts) continue;
    let mx = 0, mz = 0, mid = q[0], bd = Infinity;
    for (const i of q) { mx += (i % N) / q.length; mz += ((i / N) | 0) / q.length; }
    for (const i of q) { const d = Math.hypot((i % N) - mx, ((i / N) | 0) - mz); if (d < bd) { bd = d; mid = i; } }
    const used = new Set(sites.map((p) => p.name)), dx = mx - t.x, dz = mz - t.z;
    const side = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'East' : 'West') : dz > 0 ? 'South' : 'North';
    const name = [`${t.name} Shore Reserve`, `${t.name} ${side} Shore Reserve`, `${t.name} Beach Reserve`, `${t.name} Dunes Reserve`, `${t.name} Point Reserve`].find((v) => !used.has(v)) || `${t.name} Shore Reserve`;
    const rules = { timber: true, fields: true, towns: true, roads: true, fires: true };
    const site = { id: 'sh' + Math.random().toString(36).slice(2, 8), town: t.num, name, kind: 'shore', kinds: ['shore'], species: null, features: ['shore'], x: mid % N, z: (mid / N) | 0, r: 0, year: 1, parts: 0, points: pts, restrict: { ...rules }, trails: [], noMerge: true, oldOwn: true, full: q.length };
    for (const p of pts) site.r = Math.max(site.r, Math.hypot(p.x - site.x, p.z - site.z));
    sites.push(site);
    (world.newParks ||= []).push({ id: site.id, name, points: pts, restrict: { ...rules }, color: '#3fae5a' });
    for (const i of q) if (LU[i] === 10) { LU[i] = 0; OW[i] = 0; }
    world._conserved = null; room -= q.length;
    return; // (one at a time)
  }
}

/** Every town's estates, a step: kept up, and a few more lots where it has the people and the land. */
export function estateStep(world) {
  const towns = world.towns || [], share = Math.max(0, civParams.estates ?? 1);
  const N = world.N, n = N * N, LU = world.landUse, OW = world.civOwner, P = world.paved, H = world.height, sea = seaOf(world);
  const own = {}, drives = {};
  for (const t of towns) own[t.num] = { lots: 0, built: 0, trees: 0 };
  for (let i = 0; i < n; i++) {
    const u = LU[i];
    if (!u) continue;
    const o = own[OW[i]];
    if (u === 16 || u === 17) {
      // (washed away, drowned or buried: gone; no town left: falling down, civStep)
      if ((H[i] < sea && !DRY[i]) || world.water[i] > 0.8 || (world.lava && world.lava[i] > 0.05)) { LU[i] = 0; OW[i] = 0; P[i] = 0; if (world.estatePart) world.estatePart[i] = 0; continue; }
      if (o) { P[i] = u === 17 || world.estatePart[i] <= 2 ? 0.8 : 0.12; if (u === 16) o.lots++; else (drives[OW[i]] ||= []).push(i); }
    } else if (o) { if (u === 2 || u === 4 || u === 15) o.built++; else if (u === 10) o.trees++; }
  }
  for (const t of towns) t.estates = own[t.num].lots;
  world._drives = drives; // (for sim/roadLinks.js)
  if (!share || !towns.length) return;
  // (how far every cell is from the sea: it changes slowly)
  if (!world._coastD || world._coastD.length !== n || (world._coastAge = (world._coastAge || 0) + 1) >= 15) { world._coastD = distanceField(N, (i) => H[i] < sea && !DRY[i], SHORE + 1); world._coastAge = 0; }
  const coast = world._coastD;
  for (const t of towns) {
    if (t.pop < 120 || Math.random() > 0.7 * Math.max(0.5, Math.min(2, civParams.growth))) continue;
    const mine = own[t.num], reach = Math.min(60, 20 + 1.1 * Math.sqrt(t.pop));
    const x0 = Math.max(6, Math.floor(t.x - reach)), x1 = Math.min(N - 7, Math.ceil(t.x + reach)), z0 = Math.max(6, Math.floor(t.z - reach)), z1 = Math.min(N - 7, Math.ceil(t.z + reach));
    // Is there coast to build on within its reach?
    let shore = 0;
    for (let z = z0; z <= z1; z += 2) for (let x = x0; x <= x1; x += 2) { const i = z * N + x; if (LU[i] === 16 && OW[i] === t.num && coast[i] < SHORE) shore += 2; else if (coast[i] < SHORE && estateGround(world, i, coast, false) > 0.3) shore++; }
    const inland = shore < 12;
    t.estateCoast = !inland;
    if (!inland && mine.lots >= 16 && Math.random() < 0.06) shoreBelts(world, t, coast);
    // (by the sea: more land than the town, its works or its plantations; inland: a suburb)
    const want = Math.min((4 * t.pop) / PER_LOT, inland ? 0.7 * mine.built : 1.15 * Math.max(mine.built, mine.trees, 12)) * share;
    if (mine.lots + 4 > want) continue;
    const spots = [];
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = z * N + x;
      if (LU[i] !== 3 || (world.interstate && world.interstate[i]) || world.bridge[i] || world.roadCond[i] < 0.4 || (!inland && coast[i] > SHORE)) continue;
      if (OW[i] && OW[i] !== t.num) continue;
      const far = Math.hypot(x - t.x, z - t.z) / reach;
      if (far > 1 || !joined(world, t, i)) continue; // (only on a street that leads to the middle of town)
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const lot = lotAt(world, i, dx, dz, coast, inland, t.num);
        if (!lot) continue;
        // (they gather together: beside lots already there)
        let near = 0;
        for (let oz = -4; oz <= 4; oz += 2) for (let ox = -4; ox <= 4; ox += 2) if (LU[lot.cells[3] + oz * N + ox] === 16) near++;
        lot.score += 0.08 * Math.min(5, near) - 0.35 * far + 0.1 * Math.random();
        if (lot.score > 0.05) spots.push(lot);
      }
    }
    spots.sort((p, q) => q.score - p.score);
    let left = Math.min(Math.ceil(3 * Math.max(1, civParams.growth)), Math.floor((want - mine.lots) / 4));
    for (const lot of spots) {
      if (left <= 0) break;
      if (lot.cells.some((i) => LU[i] && LU[i] !== 10) || (LU[lot.drive] && LU[lot.drive] !== 10)) continue;
      // (a lot just built may stand too close)
      let clash = false;
      for (const i of lot.cells) for (const j of [i - 1, i + 1, i - N, i + N, i - N - 1, i - N + 1, i + N - 1, i + N + 1]) if (LU[j] === 16 || (LU[j] === 17 && j !== lot.drive)) clash = true;
      if (clash) continue;
      buildLot(world, t, lot); left--; mine.lots += 4; world.dirty = true;
    }
    t.estates = mine.lots;
    // No room along the streets: a new one, through open ground by the shore
    if (left > 0 && Math.random() < 0.5 && (t.roadLoad || 0) < (t.roadBudget ?? 60) - 6) {
      const D = distanceField(N, (i) => LU[i] === 3, 99, x0, z0, x1, z1);
      let p = -1, best = 0.1;
      for (let z = z0 + 2; z <= z1 - 2; z++) for (let x = x0 + 2; x <= x1 - 2; x++) {
        const i = z * N + x, far = Math.hypot(x - t.x, z - t.z) / reach;
        if (far > 1 || D[i] < 6 || D[i] > 45) continue;
        let g = estateGround(world, i, coast, inland, t.num);
        if (g < 0.25) continue;
        for (const j of [i - 3, i + 3, i - 3 * N, i + 3 * N]) g += estateGround(world, j, coast, inland, t.num); // (room for lots both sides)
        const v = g / 5 - 0.3 * far - 0.02 * Math.max(0, D[i] - 8) + 0.1 * Math.random();
        if (v > best) { best = v; p = i; }
      }
      if (p >= 0) streetThrough(world, t, p, D, x0, z0, x1, z1);
    }
  }
}
