// Road networks: how the towns' roads make irregular blocks instead of piling up side by side.
//
// • blockStep: a town divides its land into blocks. It looks for the spot of its own land that is
//   farthest from any road and, where that is farther than a block's half-width (blocks are smaller
//   among houses, bigger among fields, and every one a little different), lays a street or farm lane
//   through it from a road on one side to a road on the other.
// • tidyRoads: thins out a map whose roads have already piled up. Roads with only slivers between
//   them become one road; what is left is traced again and each street named once.
// • Interstates that run side by side share one road (sharedStretches, tidyInterstates).
// (New roads keep to the ones already there, or well clear of them: routeRoad in civilization.js.)

import { civParams, buildRoad, routeRoad, affordRoad, addNamedRoad, newRoadName, pruneRoadNames, pave, seaOf, zoneHas, Z } from './civilization.js';
import { DRY } from './seaReach.js';

/** Distance (cells, up to `max`) from every cell of the box to the nearest cell where on(i). */
export function distanceField(N, on, max, x0 = 0, z0 = 0, x1 = N - 1, z1 = N - 1) {
  const D = new Float32Array(N * N).fill(max);
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (on(z * N + x)) D[z * N + x] = 0;
  const d1 = 1, d2 = 1.414;
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const i = z * N + x;
    let d = D[i];
    if (x > x0) d = Math.min(d, D[i - 1] + d1);
    if (z > z0) { d = Math.min(d, D[i - N] + d1); if (x > x0) d = Math.min(d, D[i - N - 1] + d2); if (x < x1) d = Math.min(d, D[i - N + 1] + d2); }
    D[i] = d;
  }
  for (let z = z1; z >= z0; z--) for (let x = x1; x >= x0; x--) {
    const i = z * N + x;
    let d = D[i];
    if (x < x1) d = Math.min(d, D[i + 1] + d1);
    if (z < z1) { d = Math.min(d, D[i + N] + d1); if (x < x1) d = Math.min(d, D[i + N + 1] + d2); if (x > x0) d = Math.min(d, D[i + N - 1] + d2); }
    D[i] = d;
  }
  return D;
}

// --- Blocks -----------------------------------------------------------------------------------------
const TOWN_BLOCK = 5.5, FARM_BLOCK = 9; // half the width at which a block is divided (cells)
/** Each neighbourhood's own block size (× the usual), so no two blocks are alike. */
const jitter = (x, z) => { let h = Math.imul((x >> 3) + 11, 73856093) ^ Math.imul((z >> 3) + 5, 19349663); h = Math.imul(h ^ (h >>> 13), 1274126177); return 0.95 + (((h ^ (h >>> 16)) >>> 0) % 1000) / 1000 * 0.5; };

export function blockStep(world, t, R) {
  if (civParams.roadBlocks === false || t.pop < 80 || Math.random() > 0.25 * Math.max(0.5, Math.min(3, civParams.growth))) return 0;
  const N = world.N, LU = world.landUse, OW = world.civOwner;
  const fd = t.farmDist, B = Math.min(100, Math.ceil(Math.max(R * 1.3 + 6, fd ? Math.hypot(fd.x - t.x, fd.z - t.z) + fd.r + 6 : 0)));
  const x0 = Math.max(2, t.x - B), x1 = Math.min(N - 3, t.x + B), z0 = Math.max(2, t.z - B), z1 = Math.min(N - 3, t.z + B);
  if ((t.roadLoad || 0) > (t.roadBudget ?? 60) - 3) return 0; // (no more than the town can keep up)
  const D = distanceField(N, (i) => LU[i] === 3, 99, x0, z0, x1, z1);
  let p = -1, best = 1;
  for (let z = z0 + 2; z <= z1 - 2; z++) for (let x = x0 + 2; x <= x1 - 2; x++) {
    const i = z * N + x, u = LU[i];
    if (OW[i] !== t.num || !(u === 1 || u === 2 || u === 4 || u === 15)) continue;
    const v = D[i] / ((u === 1 ? FARM_BLOCK : TOWN_BLOCK) * jitter(x, z));
    if (v > best) { best = v; p = i; }
  }
  return p < 0 ? 0 : streetThrough(world, t, p, D, x0, z0, x1, z1);
}

/**
 * A street through cell p from the nearest road and on to one on the other side, closing a block (a
 * long way from any road: just the way there). D: every cell's distance from a road, in the box
 * x0…z1. Returns the cells laid (0: no proper street could be, or the town can't afford it).
 */
export function streetThrough(world, t, p, D, x0, z0, x1, z1) {
  const N = world.N, H = world.height, LU = world.landUse, sea = seaOf(world);
  const P = { x: p % N, z: (p / N) | 0 }, d = D[p] < 90 ? D[p] : 0;
  // The road on one side, and one on the other side (or farther along the same road, making a loop)
  let A = null, C = null;
  if (!d) A = { x: t.x, z: t.z };
  else {
    const rad = Math.ceil(Math.max(12, d * 3)), near = [];
    for (let z = Math.max(z0, P.z - rad); z <= Math.min(z1, P.z + rad); z++) for (let x = Math.max(x0, P.x - rad); x <= Math.min(x1, P.x + rad); x++) {
      if (LU[z * N + x] !== 3) continue;
      const q = Math.hypot(x - P.x, z - P.z);
      near.push({ x, z, q });
      if (!A || q < A.q) A = { x, z, q };
    }
    if (!A) return 0;
    const aA = Math.atan2(A.z - P.z, A.x - P.x);
    let cs = Infinity;
    if (d < 16) for (const c of near) {
      let turn = Math.abs(Math.atan2(c.z - P.z, c.x - P.x) - aA);
      if (turn > Math.PI) turn = 2 * Math.PI - turn;
      if (turn < 1.75 && Math.hypot(c.x - A.x, c.z - A.z) < d * 2.2) continue;
      const score = c.q + (turn < 1.2 ? 5 : 0) + Math.random();
      if (score < cs) { cs = score; C = c; }
    }
  }
  const a = routeRoad(world, A, P), b = C ? routeRoad(world, P, C) : null;
  if (!a || (C && !b)) return 0;
  const path = b ? [...a, ...b.slice(1)] : a;
  // (only a proper street: fairly direct, on dry land, clear of the works, harbour, dams and closed
  // ground, and not hugging a road already there)
  const straight = Math.hypot(A.x - P.x, A.z - P.z) + (C ? Math.hypot(C.x - P.x, C.z - P.z) : 0);
  if (path.length > 4 + straight * 1.9) return 0;
  let fresh = 0, close = 0;
  for (let k = 0; k < path.length; k++) {
    const q = path[k], i = q.z * N + q.x, u = LU[i];
    if (u === 3) continue;
    if ((u && u !== 1 && u !== 2 && u !== 10 && u !== 15) || (H[i] < sea + 0.3 && !DRY[i]) || world.water[i] > 0.3 || zoneHas(world, i, Z.roads)) return 0;
    fresh++;
    if (D[i] < 2.5 && k > 2 && k < path.length - 3) close++;
  }
  if (fresh < 3 || close > fresh * 0.3) return 0;
  if (!affordRoad(world, [t], path)) return 0; // (no more than the town can keep up)
  buildRoad(world, path, null, { minor: true });
  return fresh;
}

// --- Tidying ----------------------------------------------------------------------------------------
/**
 * Clear the verges of the interstates: an ordinary road running along within two cells of one (left
 * there when the interstate was driven through, its bits showing under and beside it) is taken up.
 * Roads that cross it, or end at it, keep a short, straight link in.
 */
export function clearAlongside(world) {
  const IST = world.interstate, LU = world.landUse, KEEP = world.roadKeep;
  if (!IST || !IST.some((v) => v)) return 0;
  const N = world.N, n = N * N, D = distanceField(N, (i) => IST[i] > 0, 9);
  const band = (i) => LU[i] === 3 && !IST[i] && D[i] <= 2.9 && !(KEEP && KEEP[i]);
  const seen = new Uint8Array(n);
  let removed = 0;
  for (let s = 0; s < n; s++) {
    if (seen[s] || !band(s)) continue;
    const q = [s]; seen[s] = 1;
    for (let h = 0; h < q.length; h++) {
      const i = q[h], x = i % N;
      if (x < 1 || x > N - 2 || i < N || i >= n - N) continue;
      for (const j of around(i, N)) if (!seen[j] && band(j)) { seen[j] = 1; q.push(j); }
    }
    if (q.length <= 5) continue; // (a crossing, or a road ending there)
    // (the roads that came into it from farther out, each linked straight in)
    const ends = [];
    for (const i of q) {
      const x = i % N;
      if (x < 1 || x > N - 2 || i < N || i >= n - N) continue;
      for (const j of around(i, N)) if (LU[j] === 3 && !IST[j] && !band(j) && !ends.some((e) => Math.hypot((e % N) - (j % N), ((e / N) | 0) - ((j / N) | 0)) < 6)) ends.push(j);
    }
    for (const i of q) { liftRoad(world, i); removed++; }
    for (const e of ends) {
      let c = e;
      for (let k = 0; k < 5 && D[c] > 1; k++) {
        let b = c;
        for (const j of around(c, N)) if (j >= 0 && j < n && D[j] < D[b]) b = j;
        if (b === c || IST[b]) break;
        c = b;
        if (LU[c] === 3) continue;
        if (world.water[c] > 0.4) { LU[c] = 3; world.bridge[c] = 1; world.paved[c] = 1; } else pave(world, c, 0, 3);
        world.roadCond[c] = 1; world.roadCore[c] = 1; removed--;
      }
    }
  }
  meetInterstates(world);
  return removed;
}

/**
 * Ordinary roads that meet an interstate standing above or below them are ramped up or down to it
 * over the last cells, their shoulders with them, so none runs into the side of its embankment.
 */
function meetInterstates(world) {
  const IST = world.interstate, LU = world.landUse, H = world.height, N = world.N, n = N * N;
  const road = (i) => LU[i] === 3 && !IST[i] && !world.bridge[i];
  const inside = (i) => { const x = i % N; return x > 0 && x < N - 1 && i >= N && i < n - N; };
  const at = new Map(), q = []; // (cell → [cells from the interstate, its height there])
  for (let i = 0; i < n; i++) {
    if (!road(i) || !inside(i)) continue;
    let s = 0, c = 0;
    for (const j of around(i, N)) if (IST[j]) { s += H[j]; c++; }
    if (c && Math.abs(s / c - H[i]) > 0.3) { at.set(i, [0, s / c, Math.max(4, Math.min(16, Math.ceil(Math.abs(s / c - H[i]) / 0.3)))]); q.push(i); }
  }
  for (let h = 0; h < q.length; h++) {
    const i = q[h], [d, top, len] = at.get(i);
    if (d + 1 >= len || !inside(i)) continue;
    for (const j of around(i, N)) if (!at.has(j) && road(j)) { at.set(j, [d + 1, top, len]); q.push(j); }
  }
  const was = new Map(q.map((i) => [i, H[i]])), sea = seaOf(world);
  for (const i of q) {
    const [d, top, len] = at.get(i), to = was.get(i) + (top - was.get(i)) * (1 - d / len);
    H[i] = to; world.prevHeight[i] = to; if (world.roadH) world.roadH[i] = to; if (world.terraform) world.terraform[i] = 1;
    if (inside(i)) for (const j of [i - 1, i + 1, i - N, i + N]) if (!LU[j] && (H[j] >= sea || DRY[j])) { H[j] += (to - H[j]) * 0.4; world.prevHeight[j] = H[j]; }
  }
}

/** Take road cell i up: back to open ground. */
function liftRoad(world, i) {
  world.landUse[i] = 0; world.paved[i] = 0; world.roadCond[i] = 0; world.roadCore[i] = 0; world.bridge[i] = 0; world.civOwner[i] = 0;
  if (world.interstate) world.interstate[i] = 0;
  if (world.istH) world.istH[i] = NaN;
  if (world.istDamage) world.istDamage[i] = 0;
  if (world.roadH) world.roadH[i] = NaN;
  if ((world.height[i] >= seaOf(world) || DRY[i])) {
    world.vegetation[i] = Math.max(world.vegetation[i], 0.2);
    if (world.humus) world.humus[i] = Math.max(world.humus[i], 0.15);
  }
}

/**
 * Thin the roads that have piled up into a network of single roads. Gaps of up to four cells between
 * roads, and blocks too small to be of use, are closed, and the solid mass that makes is thinned to
 * its centre line; roads you drew yourself stay. Then the streets are traced and named afresh, one
 * name each (keeping the old names where it can). Returns { removed, streets }.
 */
export function tidyRoads(world) {
  const LU = world.landUse;
  if (!LU) return { removed: 0, streets: 0 };
  const N = world.N, n = N * N, H = world.height, sea = seaOf(world), KEEP = world.roadKeep;
  let removed = tidyInterstates(world) + tidyForestRoads(world);
  const IST = world.interstate;
  const M = new Uint8Array(n);
  let count = 0;
  for (let i = 0; i < n; i++) if (LU[i] === 3 && !(IST && IST[i])) { M[i] = 1; count++; }
  if (!count) { if (removed) world.dirty = true; return { removed, streets: 0 }; }
  const fixed = (i) => (IST && IST[i]) || (KEEP && KEEP[i]);
  const fillable = (i) => { const u = LU[i]; return (H[i] >= sea || DRY[i]) && world.water[i] <= 0.3 && (!u || u === 1 || u === 2 || u === 3 || u === 10 || u === 15); };
  // Close the gaps: everything within two cells of a road, less what is within two cells of the rest
  const S = new Uint8Array(n);
  {
    const near = distanceField(N, (i) => M[i] === 1, 9), back = distanceField(N, (i) => near[i] > 2.5, 9);
    for (let i = 0; i < n; i++) S[i] = M[i] || (back[i] > 2.5 && fillable(i)) ? 1 : 0;
    for (let i = 0; i < n; i++) if (IST && IST[i]) S[i] = 2; // (interstates: fixed, and nothing between their carriageways is filled)
    // (and slivers of blocks left inside)
    const seen = new Uint8Array(n);
    for (let s = 0; s < n; s++) {
      if (S[s] || seen[s]) continue;
      const q = [s]; seen[s] = 1; let edge = false;
      for (let h = 0; h < q.length; h++) {
        const i = q[h], x = i % N, z = (i / N) | 0;
        if (x === 0 || z === 0 || x === N - 1 || z === N - 1) { edge = true; continue; }
        for (const j of [i - 1, i + 1, i - N, i + N]) { if (S[j] === 2) edge = true; if (!S[j] && !seen[j]) { seen[j] = 1; q.push(j); } }
      }
      if (!edge && q.length <= 20 && q.every(fillable)) for (const i of q) S[i] = 1;
    }
  }
  for (let i = 0; i < n; i++) if (S[i] === 2) S[i] = 1;
  thin(S, N, fixed);
  pruneSpurs(S, N, fixed, 5);
  // Lay it out: the centre lines stay (or are laid, where they run through a closed gap), the rest goes
  for (let i = 0; i < n; i++) {
    if (IST && IST[i]) continue;
    if (S[i]) {
      if (LU[i] !== 3) { pave(world, i, 0, 3); world.roadCore[i] = 1; } else if (!world.roadCore[i]) world.roadCore[i] = 1;
    } else if (M[i]) { liftRoad(world, i); removed++; }
  }
  removed += clearAlongside(world);
  for (let i = 0; i < n; i++) S[i] = LU[i] === 3 && (world.roadCore[i] || (IST && IST[i])) ? 1 : 0;
  const streets = nameStreets(world, S);
  world._roadNameGrid = null; world.roadNamesChanged = true;
  world.dirty = true;
  return { removed, streets };
}

/** Forest roads closer together than their spacing: the longest are kept, the ones crowding them go. */
function tidyForestRoads(world) {
  const DR = world.dirtRoad, DK = world.dirtKeep, S = Math.max(2, civParams.fsSpacing ?? 8) * 0.6;
  if (!DR || !world.roadNames) return 0;
  const N = world.N, n = N * N, kept = new Uint8Array(n), keep = new Uint8Array(n), r = Math.ceil(S);
  let removed = 0;
  const recs = world.roadNames.filter((q) => q.kind === 'fs').sort((a, b) => b.pts.length - a.pts.length);
  for (const q of recs) {
    const line = [];
    for (let k = 0; k < q.pts.length; k++) {
      const a = q.pts[k], b = q.pts[k + 1] || a, L = Math.max(1, Math.max(Math.abs(b.x - a.x), Math.abs(b.z - a.z)));
      for (let s = 0; s < L; s++) line.push(Math.round(a.z + ((b.z - a.z) * s) / L) * N + Math.round(a.x + ((b.x - a.x) * s) / L));
    }
    const mine = DK && line.some((i) => DK[i]);
    if (!mine && line.filter((i) => kept[i]).length > line.length * 0.45) continue;
    for (const i of line) {
      const x = i % N, z = (i / N) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const j = i + dz * N + dx; if (j >= 0 && j < n) keep[j] = 1; }
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dz * dz <= S * S && x + dx >= 0 && x + dx < N && z + dz >= 0 && z + dz < N) kept[(z + dz) * N + x + dx] = 1;
    }
  }
  if (recs.length) for (let i = 0; i < n; i++) if (DR[i] > 0 && !keep[i] && !(DK && DK[i])) { DR[i] = 0; removed++; }
  if (removed) pruneRoadNames(world);
  return removed;
}

/** Thin a mask to lines one cell wide (Zhang–Suen); cells that are fixed stay as they are. */
function thin(S, N, fixed) {
  const kill = [];
  const cells = [];
  for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) if (S[z * N + x]) cells.push(z * N + x);
  let live = cells, changed = true, guard = 0;
  while (changed && guard++ < N) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      kill.length = 0;
      for (const i of live) {
        if (!S[i] || fixed(i)) continue;
        const a = S[i - N], b = S[i - N + 1], c = S[i + 1], d = S[i + N + 1], e = S[i + N], f = S[i + N - 1], g = S[i - 1], h = S[i - N - 1];
        const sum = a + b + c + d + e + f + g + h;
        if (sum < 2 || sum > 6) continue;
        const turns = (!a && b) + (!b && c) + (!c && d) + (!d && e) + (!e && f) + (!f && g) + (!g && h) + (!h && a);
        if (turns !== 1) continue;
        if (pass === 0 ? (a && c && e) || (c && e && g) : (a && c && g) || (a && e && g)) continue;
        kill.push(i);
      }
      for (const i of kill) S[i] = 0;
      if (kill.length) changed = true;
    }
    live = live.filter((i) => S[i]);
  }
}

const around = (i, N) => [i - N, i + 1, i + N, i - 1, i - N + 1, i + N + 1, i + N - 1, i - N - 1];

/** Drop the little stubs thinning leaves: dead ends shorter than `len` that come off another road. */
function pruneSpurs(S, N, fixed, len) {
  const n = N * N;
  const nb = (i) => { const x = i % N; if (x < 1 || x > N - 2 || i < N || i >= n - N) return []; return around(i, N).filter((j) => S[j]); };
  for (let s = 0; s < n; s++) {
    if (!S[s] || fixed(s) || nb(s).length !== 1) continue;
    const run = [s];
    let prev = -1, c = s, joins = false;
    while (run.length < len) {
      const next = nb(c).filter((j) => j !== prev && !run.includes(j));
      if (next.length !== 1) { joins = next.length > 1; break; }
      prev = c; c = next[0];
      if (fixed(c)) { joins = true; break; }
      run.push(c);
    }
    if (joins && run.length < len) for (const i of run.slice(0, -1)) S[i] = 0;
  }
}

/**
 * Name the streets of a thinned network: the longest way through each connected stretch is one
 * street, then the longest way through what's left, and so on. Each takes the old name that covers
 * most of it, if no other street has it yet, else a new one. Returns how many.
 */
function nameStreets(world, S) {
  const N = world.N, n = N * N, IST = world.interstate;
  const old = (world.roadNames || []).filter((r) => r.kind === 'road');
  const at = new Int32Array(n);
  // (proper names over the numbers handed out once the names had run out)
  old.forEach((r, k) => { if (/^Road \d+$/.test(r.name)) return; for (const p of r.pts) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const x = p.x + dx, z = p.z + dz; if (x >= 0 && z >= 0 && x < N && z < N && !at[z * N + x]) at[z * N + x] = k + 1; } });
  world.roadNames = (world.roadNames || []).filter((r) => r.kind !== 'road');
  const free = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (S[i] && !(IST && IST[i])) free[i] = 1;
  const dist = new Int32Array(n).fill(-1), prev = new Int32Array(n), used = new Set();
  const flood = (s) => {
    const q = [s]; dist[s] = 0; prev[s] = -1;
    for (let h = 0; h < q.length; h++) {
      const i = q[h], x = i % N;
      if (x < 1 || x > N - 2 || i < N || i >= n - N) continue;
      for (const j of around(i, N)) if (free[j] && dist[j] < 0) { dist[j] = dist[i] + 1; prev[j] = i; q.push(j); }
    }
    const far = q[q.length - 1];
    for (const i of q) dist[i] = -1;
    return { far, q };
  };
  let streets = 0;
  const todo = [];
  for (let i = 0; i < n; i++) if (free[i]) todo.push(i);
  const seeds = todo.slice();
  let guard = 0;
  while (seeds.length && guard++ < 6000) {
    const s = seeds.pop();
    if (!free[s]) continue;
    const { far, q } = flood(s);
    if (q.length < 4) { for (const i of q) free[i] = 0; continue; }
    const end = flood(far).far, line = [];
    for (let i = end; i >= 0; i = prev[i]) line.push(i);
    for (const i of line) free[i] = 0;
    for (const i of q) if (free[i]) seeds.push(i);
    if (line.length < 4) continue;
    const votes = new Map();
    for (const i of line) if (at[i]) votes.set(at[i], (votes.get(at[i]) || 0) + 1);
    let name = null, most = 0;
    for (const [k, v] of votes) if (v > most && !used.has(old[k - 1].name)) { most = v; name = old[k - 1].name; }
    const pts = line.map((i) => ({ x: i % N, z: (i / N) | 0 }));
    const rec = addNamedRoad(world, 'road', pts, name || newRoadName(world, 'road', pts));
    if (rec) { used.add(rec.name); streets++; }
  }
  return streets;
}

// --- Interstates side by side -----------------------------------------------------------------------
/** Distance from every cell to the nearest interstate (up to max), or null if there are none. */
export function interstateField(world, max) {
  const IST = world.interstate;
  if (!IST || !IST.some((v) => v)) return null;
  return distanceField(world.N, (i) => IST[i] > 0, max);
}

/**
 * Which points of a route run along beside a road already there: d is each point's distance to it.
 * Closer than `near` for at least `min` points running is shared (a crossing is shorter than that);
 * a stretch of its own shorter than `gap` between two shared ones is shared too.
 */
export function sharedStretches(d, near, min, gap) {
  const out = new Uint8Array(d.length);
  for (let k = 0; k < d.length;) {
    if (!(d[k] < near)) { k++; continue; }
    let e = k; while (e < d.length && d[e] < near) e++;
    if (e - k >= min) out.fill(1, k, e);
    k = e;
  }
  for (let k = 0; k < d.length;) {
    if (out[k]) { k++; continue; }
    let e = k; while (e < d.length && !out[e]) e++;
    if (e - k < gap && (k > 0 || e < d.length)) out.fill(1, k, e);
    k = e;
  }
  return out;
}

/** A slip road: bring an interstate's end at p in to the one nearby it joins (D: distance to that one). */
export function joinInterstate(world, p, D) {
  const N = world.N, H = world.height, IST = world.interstate, sea = seaOf(world);
  let x = Math.round(p.x), z = Math.round(p.z);
  const way = [[x, z]], h0 = H[z * N + x];
  for (let k = 0; k < 14 && D[z * N + x] > 1; k++) {
    // (the way down the distances)
    let bx = x, bz = z, bd = D[z * N + x];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, zz = z + dz;
      if (xx < 1 || zz < 1 || xx > N - 2 || zz > N - 2) continue;
      if (D[zz * N + xx] < bd) { bd = D[zz * N + xx]; bx = xx; bz = zz; }
    }
    if (bx === x && bz === z) break;
    x = bx; z = bz; way.push([x, z]);
  }
  if (way.length < 2) return;
  // (graded evenly from the one road's height to the other's, two cells wide)
  let h1 = H[z * N + x];
  for (const j of [z * N + x - 1, z * N + x + 1, z * N + x - N, z * N + x + N]) if (IST[j] && D[j] <= 0) h1 = H[j];
  const M = way.length;
  way.forEach(([wx, wz], k) => {
    const h = h0 + ((h1 - h0) * k) / M;
    for (const j of [wz * N + wx, wx < N - 2 ? wz * N + wx + 1 : wz * N + wx - 1]) {
      if (IST[j]) continue;
      if ((H[j] < sea && !DRY[j]) || world.water[j] > 0.4 || (world.channel && world.channel[j])) { world.landUse[j] = 3; world.bridge[j] = 1; world.paved[j] = 1; }
      else { pave(world, j, 0, 3); H[j] = h; world.prevHeight[j] = h; if (world.terraform) world.terraform[j] = 1; }
      world.roadCond[j] = 1; world.roadCore[j] = 1; IST[j] = 1; world.civOwner[j] = 0; world.vegetation[j] = 0;
      if (world.istH) world.istH[j] = H[j];
    }
  });
}

/** Interstates already built side by side: the later one gives way and shares the earlier's road. */
function tidyInterstates(world) {
  const IST = world.interstate, recs = (world.roadNames || []).filter((r) => r.kind === 'interstate');
  if (!IST || recs.length < 2) return 0;
  const N = world.N, n = N * N, R = 9;
  const stamp = (F, p) => {
    const x = Math.round(p.x), z = Math.round(p.z);
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const xx = x + dx, zz = z + dz;
      if (xx < 0 || zz < 0 || xx >= N || zz >= N) continue;
      const d = Math.hypot(dx, dz);
      if (d < F[zz * N + xx]) F[zz * N + xx] = d;
    }
  };
  const kept = new Float32Array(n).fill(99), gone = new Float32Array(n).fill(99), out = [], ends = [];
  let dropped = false;
  recs.sort((a, b) => a.id - b.id);
  for (const r of recs) {
    // (every cell along it)
    const pts = [];
    for (let k = 0; k < r.pts.length; k++) {
      const a = r.pts[k], b = r.pts[k + 1] || a, L = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
      for (let s = 0; s < L; s++) pts.push({ x: Math.round(a.x + ((b.x - a.x) * s) / L), z: Math.round(a.z + ((b.z - a.z) * s) / L) });
    }
    const shared = sharedStretches(pts.map((p) => kept[p.z * N + p.x]), 7, 14, 12);
    const mine = [];
    for (let k = 0; k < pts.length;) {
      let e = k; while (e < pts.length && shared[e] === shared[k]) e++;
      const run = pts.slice(k, e);
      if (shared[k]) { dropped = true; for (const p of run) stamp(gone, p); }
      else {
        mine.push(run);
        if (k > 0) ends.push(run[0]);
        if (e < pts.length) ends.push(run[run.length - 1]);
      }
      k = e;
    }
    for (const run of mine) for (const p of run) stamp(kept, p);
    mine.forEach((run, k) => { if (run.length > 1) out.push(k ? { ...r, id: (world.roadNameId = (world.roadNameId || 0) + 1), pts: run } : { ...r, pts: run }); });
  }
  if (!dropped) return 0;
  let removed = 0;
  for (let i = 0; i < n; i++) if (IST[i] && gone[i] <= 4.5 && gone[i] < kept[i]) { liftRoad(world, i); removed++; }
  // (each end left where a shared stretch began is brought in to the road it shares)
  const D = distanceField(N, (i) => IST[i] > 0 && kept[i] < 3, 20);
  for (const p of ends) {
    const own = new Float32Array(D);
    // (not to itself: measured from the other interstates' cells only)
    const mineRec = out.find((r) => r.pts.includes(p));
    if (mineRec) {
      const near = new Set();
      for (const q of mineRec.pts) if (Math.hypot(q.x - p.x, q.z - p.z) < 24) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) near.add((q.z + dz) * N + q.x + dx);
      own.set(distanceField(N, (i) => IST[i] > 0 && !near.has(i), 20, Math.max(0, p.x - 24), Math.max(0, p.z - 24), Math.min(N - 1, p.x + 24), Math.min(N - 1, p.z + 24)));
    }
    if (own[p.z * N + p.x] < 14) joinInterstate(world, p, own);
  }
  world.roadNames = [...(world.roadNames || []).filter((r) => r.kind !== 'interstate'), ...out];
  world.interstates = new Set(out.map((r) => r.name)).size;
  return removed;
}
