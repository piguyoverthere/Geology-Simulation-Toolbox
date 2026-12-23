// The roads people can't do without: from every estate to the middle of its town, and between towns
// that are linked. They are looked after before any other road (needed, used by the upkeep in
// civStep), and where one is missing or has fallen to bits it is laid again (mendLinks).

import { civParams, routeRoad, buildRoad, affordRoad } from './civilization.js';

const near8 = (i, N) => [i - 1, i + 1, i - N, i + N, i - N - 1, i - N + 1, i + N - 1, i + N + 1];
const cache = new WeakMap(); // (town → { age, need, seen })

/** Every road cell joined to the middle of town t: cell → the next cell on the way there. */
function roadTree(world, t) {
  const N = world.N, LU = world.landUse, from = new Map(), q = [];
  // (the town's own middle: the road cells within a few of its centre)
  for (let r = 0; r <= 5 && !q.length; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    const x = t.x + dx, z = t.z + dz;
    if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue;
    const i = z * N + x;
    if (LU[i] === 3) { from.set(i, -1); q.push(i); }
  }
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % N, z = (i / N) | 0;
    if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue;
    for (const j of near8(i, N)) if (LU[j] === 3 && !from.has(j)) { from.set(j, i); q.push(j); }
  }
  return from;
}

/** The driveways of town t's estates, each with the street cell it opens onto (-1: none). */
function doors(world, t) {
  const N = world.N, LU = world.landUse, out = [];
  for (const d of (world._drives && world._drives[t.num]) || []) {
    if (LU[d] !== 17) continue;
    let st = -1, open = -1;
    for (const j of [d - 1, d + 1, d - N, d + N]) { if (LU[j] === 3) st = j; else if (LU[2 * d - j] === 16) open = j; } // (the side away from the house)
    out.push([d, st, open]);
  }
  return out;
}

/** The road cells town t has to keep up whatever else it lets go: the way home from its estates, and its half of the road to each town it is linked to. */
export function neededRoads(world, t) {
  let c = cache.get(t);
  if (c && c.age-- > 0) return c;
  const N = world.N, from = roadTree(world, t), need = new Set(), lost = [], cut = [];
  const walk = (i, stop) => { for (let g = 0; i >= 0 && !need.has(i) && g < 4000; g++) { if (!stop || stop(i)) need.add(i); i = from.get(i); } };
  for (const [d, st, open] of doors(world, t)) { if (st >= 0 && from.has(st)) walk(st); else lost.push([d, st >= 0 ? st : open]); }
  for (const id of t.links || []) {
    const u = (world.towns || []).find((v) => v.id === id);
    if (!u || u.byBoat || t.byBoat) continue;
    let e = -1, bd = 7;
    for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) { const i = (u.z + dz) * N + u.x + dx, r = Math.hypot(dx, dz); if (from.has(i) && r < bd) { bd = r; e = i; } }
    if (e < 0) { cut.push(u); continue; }
    // (each town looks after the half nearer to it; walked in full, so marked cells are only its own)
    for (let i = e, g = 0; i >= 0 && g < 4000; i = from.get(i), g++) { const x = i % N, z = (i / N) | 0; if (Math.hypot(x - t.x, z - t.z) <= Math.hypot(x - u.x, z - u.z) + 1) need.add(i); }
  }
  c = { age: 5, need, from, lost, cut };
  cache.set(t, c);
  return c;
}

/** Is road cell i joined to the middle of town t (as of the last few steps)? */
export function joined(world, t, i) { const c = neededRoads(world, t); return !c.from.size || c.from.has(i); }

/** Lay the way from `start` to the nearest road joined to town t's middle (or to the middle itself). */
function joinUp(world, t, start, from, minor) {
  const N = world.N, x = start % N, z = (start / N) | 0;
  let to = -1, bd = Infinity;
  for (const i of from.keys()) { const d = Math.hypot((i % N) - x, ((i / N) | 0) - z); if (d < bd) { bd = d; to = i; } }
  const a = to >= 0 ? { x: to % N, z: (to / N) | 0 } : { x: t.x, z: t.z };
  const path = routeRoad(world, a, { x, z });
  if (!path || path.length > 6 + 2.5 * Math.hypot(a.x - x, a.z - z)) return 0;
  if (path.some((p) => { const u = world.landUse[p.z * N + p.x]; return u === 16 || u === 17; })) return 0;
  if (!affordRoad(world, [t], path, 1.6)) return 0; // (it will stretch itself for these)
  return buildRoad(world, path, null, { minor });
}

/** Each step a town mends one missing link: an estate cut off from its middle first, then a road to a linked town. */
export function mendLinks(world, t) {
  if (Math.random() > 0.5 * Math.max(0.5, Math.min(2, civParams.growth))) return 0;
  const c = neededRoads(world, t);
  let got = 0;
  if (c.lost.length) {
    const [, start] = c.lost[(Math.random() * c.lost.length) | 0];
    if (start >= 0) got = joinUp(world, t, start, c.from, true);
  }
  if (!got && c.cut.length && !(t.mendRest > 0)) {
    const u = c.cut[(Math.random() * c.cut.length) | 0];
    if (Math.hypot(u.x - t.x, u.z - t.z) < 90) {
      const path = routeRoad(world, t, u);
      if (path && affordRoad(world, [t, u], path)) got = buildRoad(world, path, `${u.name} Road`);
    }
    t.mendRest = 25;
  }
  if (t.mendRest > 0) t.mendRest--;
  if (got) cache.delete(t);
  return got;
}
