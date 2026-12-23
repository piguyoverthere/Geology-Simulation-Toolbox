// Ports for every group of towns, and ship canals. Towns joined by roads make a group, and each group
// needs at least one harbour on the sea: the best placed of its towns builds one, some way along the
// coast if it must, with a road to it. If none of them is within reach of the coast, or a big town
// inland wants a port of its own, it digs a ship canal: straight reaches cut from the sea to a basin
// beside the town, turning at most once, by 45° or 90°. The way is chosen to move the least earth,
// and it is dug from the sea inward, a little each step, as the town can spare the workers
// (sim/earthworks.js). Its banks are raised where the land is low, so the sea stays in it, and roads
// cross it on bridges. world.shipCanal marks its cells; world.berth keeps them from being filled.

import { civParams, seaOf, zoneHas, Z, buildHarbor, buildRoad, routeRoad, affordRoad, pave, markBerth } from './civilization.js';
import { coastParams } from './coast.js';
import { DRY } from './seaReach.js';
import { digRoom, spendDig } from './earthworks.js';
import { logPopEvent } from './popLog.js';

const DEEP = 2.8, MAX_CUT = 10, OPEN = new Set([0, 1, 3, 10]);
const DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const seaport = (t) => t.harbor !== undefined && !t.harborLake;

/** The groups of towns joined by roads. */
export function townGroups(world) {
  const towns = world.towns || [], byId = new Map(towns.map((t) => [t.id, t])), seen = new Set(), out = [];
  for (const s of towns) {
    if (seen.has(s)) continue;
    const g = [s]; seen.add(s);
    for (let h = 0; h < g.length; h++) {
      const t = g[h];
      for (const u of [...(t.links || []).map((id) => byId.get(id)), ...towns.filter((v) => (v.links || []).includes(t.id))]) {
        if (!u || seen.has(u) || (u.byBoat && !(u.links || []).some((id) => g.some((v) => v.id === id && !v.byBoat && !u.byBoat)))) continue;
        seen.add(u); g.push(u);
      }
    }
    out.push(g);
  }
  return out;
}

/** The sea nearest town t, in cells (Infinity: none within `R`). */
function seaDistance(world, t, R) {
  const N = world.N, H = world.height, sea = seaOf(world);
  let bd = Infinity;
  for (let z = Math.max(1, t.z - R); z <= Math.min(N - 2, t.z + R); z += 2) for (let x = Math.max(1, t.x - R); x <= Math.min(N - 2, t.x + R); x += 2) {
    const i = z * N + x;
    if (H[i] < sea && !DRY[i]) bd = Math.min(bd, Math.hypot(x - t.x, z - t.z));
  }
  return bd;
}

/** The cells within r of (x, z). */
function brush(N, x, z, r) { const o = []; for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) o.push((z + dz) * N + x + dx); return o; }

/** The earth to be dug along a line of centre cells, or Infinity if it can't go that way. */
function lineCost(world, line, bed, best) {
  const N = world.N, H = world.height, LU = world.landUse, IST = world.interstate;
  let v = 0;
  for (let k = 0; k < line.length; k++) {
    const i = line[k];
    for (const j of brush(N, i % N, (i / N) | 0, 1)) {
      if (H[j] <= bed) continue;
      if (!OPEN.has(LU[j]) || (IST && IST[j] && j !== i && !IST[i]) || zoneHas(world, j, Z.earthworks) || H[j] - bed > MAX_CUT + DEEP) return Infinity;
      v += (H[j] - bed) / 3 + (LU[j] === 3 ? 1.5 : 0); // (three wide, each cell counted about three times over along the way)
    }
    if (v * 3 > best) return Infinity;
  }
  return v * 3;
}

/** The way for a canal from the sea to town t: { line (from the sea inward), volume }, or null. */
export function planCanal(world, t, R, most) {
  const N = world.N, H = world.height, sea = seaOf(world), bed = sea - DEEP;
  const open = (i) => H[i] < sea - 0.4 && !DRY[i];
  let best = null;
  const ends = [];
  for (let z = t.z - 9; z <= t.z + 9; z += 2) for (let x = t.x - 9; x <= t.x + 9; x += 2) {
    const d = Math.hypot(x - t.x, z - t.z);
    if (d < 4 || d > 9 || x < 6 || z < 6 || x > N - 7 || z > N - 7) continue;
    if (brush(N, x, z, 2).every((j) => OPEN.has(world.landUse[j]) && !(world.interstate && world.interstate[j]) && !zoneHas(world, j, Z.earthworks) && H[j] - bed < MAX_CUT + DEEP)) ends.push([x, z]);
  }
  // From each place for its basin: a straight reach, then on straight or turned once, till it meets the sea
  for (const [ex, ez] of ends) for (let a = 0; a < 8; a++) for (let first = 4; first <= R; first += 5) for (const turn of first === 4 ? [0] : [-2, -1, 1, 2]) {
    const line = [];
    let x = ex, z = ez, met = false;
    for (let k = 0; k <= R * 1.4; k++) {
      const [dx, dz] = DIRS[(a + (k >= first ? turn : 0) + 8) % 8];
      line.push(z * N + x);
      if (open(z * N + x) && open((z + dz * 3) * N + x + dx * 3)) { met = true; break; }
      x += dx; z += dz;
      if (x < 5 || z < 5 || x > N - 6 || z > N - 6) break;
    }
    if (!met || line.length < 8) continue;
    const v = lineCost(world, line, bed, best ? best.volume : most);
    if (v < (best ? best.volume : most)) best = { line: line.reverse(), volume: v };
  }
  return best;
}

/** One cell of the canal dug (and flooded): returns the earth moved. */
function digCell(world, t, i, bed) {
  const H = world.height, LU = world.landUse;
  markBerth(world, i);
  world.shipCanal[i] = 1;
  if (H[i] <= bed + 0.05) return 0;
  const v = H[i] - bed;
  H[i] = bed; world.prevHeight[i] = bed; world.terraform[i] = 1;
  world.vegetation[i] = 0; if (world.treeDensity) world.treeDensity[i] = 0; if (world.humus) world.humus[i] = 0;
  world.water[i] = Math.max(0, seaOf(world) - bed); DRY[i] = 0;
  if (LU[i] === 3) { world.bridge[i] = 1; world.roadCond[i] = 1; world.paved[i] = 1; } else { LU[i] = 0; world.civOwner[i] = 0; world.paved[i] = 0; }
  return v;
}

/** Dig on at town t's canal, as far as its workers get this step; opens the port when it is done. */
function digOn(world, t) {
  const N = world.N, n = N * N, H = world.height, LU = world.landUse, sea = seaOf(world), P = t.canalPlan, bed = sea - DEEP, bank = sea + 0.5 * coastParams.tideRange + 1.3;
  if (!world.shipCanal || world.shipCanal.length !== n) world.shipCanal = new Uint8Array(n);
  let room = digRoom(t, 1.8);
  const start = room;
  while (P.at < P.line.length && room > 0) {
    const i = P.line[P.at], x = i % N, z = (i / N) | 0, r = P.at >= P.line.length - 3 ? 2 : 1;
    // (something has been built in the way since: it is given up)
    if (brush(N, x, z, r).some((j) => !OPEN.has(LU[j]) && H[j] > bed + 0.1) || zoneHas(world, i, Z.earthworks)) { t.canalPlan = null; t.canalRest = 200; return; }
    let v = 0;
    for (const j of brush(N, x, z, r)) v += digCell(world, t, j, bed);
    // (its banks: low ground beside it built up above the tide)
    for (const j of brush(N, x, z, r + 1)) {
      if (world.shipCanal[j] || H[j] >= bank || (H[j] < sea && !DRY[j]) || (world.water[j] > 0.1 && H[j] >= sea) || LU[j] === 3) continue;
      v += bank - H[j]; H[j] = bank; world.prevHeight[j] = bank; world.terraform[j] = 1; world.water[j] = 0;
    }
    room -= v; P.at++;
  }
  spendDig(t, start === Infinity ? 0 : start - room);
  world.dirty = true;
  if (P.at < P.line.length) return;
  // Done: a harbour beside the basin, on the side toward the town
  const e = P.line[P.line.length - 1], ex = e % N, ez = (e / N) | 0;
  let best = -1, bd = Infinity;
  for (const j of brush(N, ex, ez, 3)) {
    if (world.shipCanal[j] || !OPEN.has(LU[j]) || LU[j] === 3) continue;
    if (![j - 1, j + 1, j - N, j + N].some((k) => world.shipCanal[k])) continue;
    const d = Math.hypot((j % N) - t.x, ((j / N) | 0) - t.z);
    if (d < bd) { bd = d; best = j; }
  }
  t.canalPlan = null;
  if (best < 0) return;
  if (t.harbor !== undefined && LU[t.harbor] === 5) LU[t.harbor] = 2; // (the old river landing is built over)
  pave(world, best, t.num, 5);
  t.harbor = best; t.harborLake = false; t.canalPort = true; t.shipCanals = (t.shipCanals || 0) + 1;
  t.moleDir = undefined; t.mole = 999; // (no breakwater in a canal)
  if (bd > 3) { const path = routeRoad(world, t, { x: best % N, z: (best / N) | 0 }); if (path && affordRoad(world, [t], path, 1.6)) buildRoad(world, path); }
  logPopEvent(world, t, 'opened a ship canal to the sea');
}

/** Every step: a port for each group of towns, canals for inland ones. */
export function portStep(world) {
  const N = world.N, H = world.height, sea = seaOf(world), towns = world.towns || [];
  if (sea < -1e8 || !towns.length) return;
  // (working canals are kept dredged)
  if (world.shipCanal && towns.length) for (let i = 0; i < N * N; i++) if (world.shipCanal[i] && H[i] > sea - DEEP + 0.4) { H[i] = Math.max(sea - DEEP, H[i] - 0.3); world.prevHeight[i] = H[i]; }
  for (const t of towns) {
    if (t.canalRest > 0) t.canalRest--;
    if (seaport(t) && world.landUse[t.harbor] !== 5) { t.harbor = undefined; t.canalPort = false; }
    if (t.canalPlan) digOn(world, t);
  }
  if (Math.random() > 0.15 * Math.max(0.5, civParams.growth)) return;
  for (const g of townGroups(world)) {
    if (g.some((t) => t.canalPlan)) continue;
    if (!g.some(seaport)) {
      const able = g.filter((t) => t.pop > 60).map((t) => [seaDistance(world, t, 60) - 4 * Math.log2(t.pop / 60), t]).sort((a, b) => a[0] - b[0]);
      let done = false;
      for (const [d, t] of able.slice(0, 3)) {
        if (d === Infinity) continue;
        const R = Math.min(34, Math.ceil(seaDistance(world, t, 60)) + 6);
        const lake = t.harborLake ? t.harbor : undefined;
        if (buildHarbor(world, t, R)) {
          if (lake !== undefined && lake !== t.harbor && world.landUse[lake] === 5) world.landUse[lake] = 2;
          const hx = t.harbor % N, hz = (t.harbor / N) | 0;
          if (Math.hypot(hx - t.x, hz - t.z) > 4) { const path = routeRoad(world, t, { x: hx, z: hz }); if (path && affordRoad(world, [t], path, 1.6)) buildRoad(world, path, `${t.name} Harbour Road`); }
          logPopEvent(world, t, g.length > 1 ? 'built a harbour for the towns around it' : 'built a harbour');
          done = true; break;
        }
      }
      if (!done && (civParams.shipCanals ?? true)) { const t = [...g].sort((a, b) => b.pop - a.pop)[0]; if (t.pop > 300 && seaDistance(world, t, 60) > 10) tryCanal(world, t, 60); }
      continue;
    }
    // A big town inland, with no port near it: one of its own
    if (!(civParams.shipCanals ?? true)) continue;
    for (const t of g) {
      if (t.pop < 450 || seaport(t) || Math.random() > 0.3) continue;
      if (g.some((u) => seaport(u) && Math.hypot((u.harbor % N) - t.x, ((u.harbor / N) | 0) - t.z) < 13)) continue;
      if (seaDistance(world, t, 45) <= 10) continue; // (on the coast already: an ordinary harbour will do)
      if (tryCanal(world, t, 45)) break;
    }
  }
}
function tryCanal(world, t, R) {
  if (t.canalRest > 0 || seaDistance(world, t, R) > R) return false;
  const p = planCanal(world, t, R, 350 + 0.9 * t.pop);
  t.canalRest = 90;
  if (!p) return false;
  t.canalPlan = { line: p.line, at: 0, volume: Math.round(p.volume) };
  logPopEvent(world, t, 'began digging a ship canal to the sea');
  return true;
}
