// How a park's boundary is drawn. Like a National Forest's, only smaller: straight sides along the
// lines of the land survey, except where a river, a lake, the coast or a road runs close by; there
// the boundary follows that instead. It has only as many corners as it needs (MAX_POINTS at most).

import { seaOf, traceOutline } from './civilization.js';
import { parkCells, changed } from './parkDeals.js';
import { DRY } from './seaReach.js';

const MAX_POINTS = 14, SNAP = 4; // most corners; how far a side will move to meet a river or road (cells)

/** An outline with the points that don't matter left out: none strays more than `tol` cells from the original. */
export function simplifyOutline(P, tol = 1.1, most = Infinity) {
  if (!P || P.length < 5) return P;
  // (as a ring, split at two points far apart, each half thinned by itself)
  let a = 0, b = 0, bd = -1;
  P.forEach((p, k) => { const d = Math.hypot(p.x - P[0].x, p.z - P[0].z); if (d > bd) { bd = d; a = k; } });
  bd = -1;
  P.forEach((p, k) => { const d = Math.hypot(p.x - P[a].x, p.z - P[a].z); if (d > bd) { bd = d; b = k; } });
  const ring = (i, j) => { const o = []; for (let k = i; ; k = (k + 1) % P.length) { o.push(P[k]); if (k === j) return o; } };
  const thin = (Q, e) => {
    const A = Q[0], B = Q[Q.length - 1], dx = B.x - A.x, dz = B.z - A.z, L = Math.hypot(dx, dz) || 1;
    let m = 0, md = e;
    for (let k = 1; k < Q.length - 1; k++) { const d = Math.abs((Q[k].x - A.x) * dz - (Q[k].z - A.z) * dx) / L; if (d > md) { md = d; m = k; } }
    return m ? [...thin(Q.slice(0, m + 1), e).slice(0, -1), ...thin(Q.slice(m), e)] : [A, B];
  };
  let out = P;
  for (let e = tol; e < 12; e *= 1.25) {
    out = [...thin(ring(a, b), e).slice(0, -1), ...thin(ring(b, a), e).slice(0, -1)];
    if (out.length <= most) break;
  }
  return out.length >= 3 ? out.map((p) => ({ x: +p.x.toFixed(2), z: +p.z.toFixed(2) })) : P;
}

/** What a park's boundary stops at: the sea, a lake, a river, a road, anything built or farmed. */
function edgeOf(world, commons) {
  const H = world.height, sea = seaOf(world), LU = world.landUse, FP = world.footpath, FA = world.flowAvg;
  return (j) => (H[j] < sea && !DRY[j]) || world.water[j] > 0.3 || (FA && FA[j] > 0.3) || (LU[j] && !(FP && FP[j]) && !(commons && LU[j] === 1));
}

/** The outline of a new park of radius about r round (cx, cz), or null if there's hardly any room there. */
export function parkBounds(world, cx, cz, r, commons) {
  const N = world.N, n = N * N, stop = edgeOf(world, commons), c = Math.round(cz) * N + Math.round(cx);
  if (stop(c)) return null;
  // A block of whole survey squares, longer one way than the other, a corner of it often left out
  const S = r < 8 ? 3 : r < 14 ? 4 : 6, st = Math.sqrt(1 + Math.random() * 0.9), wide = Math.random() < 0.5;
  const w = 0.9 * r * (wide ? st : 1 / st), h = 0.9 * r * (wide ? 1 / st : st), at = (v) => Math.round(v / S) * S;
  const x0 = Math.max(1, at(cx - w)), x1 = Math.min(N - 2, at(cx + w) - 1), z0 = Math.max(1, at(cz - h)), z1 = Math.min(N - 2, at(cz + h) - 1);
  const cut = Math.random() < 0.65 ? [Math.random() < 0.5, Math.random() < 0.5, at(w * 0.7), at(h * 0.7)] : null;
  const inside = (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1 && !(cut && (cut[0] ? x < x0 + cut[2] : x > x1 - cut[2]) && (cut[1] ? z < z0 + cut[3] : z > z1 - cut[3]) && Math.max(Math.abs(x - cx), Math.abs(z - cz)) > 2);
  // Filled from the middle, not across a river or a road: there the boundary follows it
  const M = new Uint8Array(n), q = [c];
  M[c] = 1;
  for (let k = 0; k < q.length; k++) for (const j of [q[k] - 1, q[k] + 1, q[k] - N, q[k] + N]) if (j >= 0 && j < n && !M[j] && inside(j % N, (j / N) | 0) && !stop(j)) { M[j] = 1; q.push(j); }
  if (q.length < Math.max(20, 0.8 * r * r)) return null;
  // (a river or a road just past a side: the side moves out to it)
  for (const i of [...q]) for (const o of [-1, 1, -N, N]) {
    if (M[i + o]) continue;
    let d = 0;
    while (d < SNAP && i + (d + 1) * o >= 0 && i + (d + 1) * o < n && !stop(i + (d + 1) * o)) d++;
    if (d > 0 && d < SNAP) for (let k = 1; k <= d; k++) M[i + k * o] = 1;
  }
  return simplifyOutline(traceOutline(world, M), 1.1, MAX_POINTS);
}

/** One outline round two parks that touch or nearly do (the gap between them bridged). */
export function joinBounds(world, A, B) {
  const N = world.N, M = new Uint8Array(N * N), a = parkCells(world, { points: A }), b = parkCells(world, { points: B });
  if (!a.length || !b.length) return a.length ? A : B;
  for (const i of a) M[i] = 1;
  const gap = !b.some((i) => M[i]);
  for (const i of b) M[i] = 1;
  if (gap) {
    let p = a[0], q = b[0], bd = Infinity;
    for (const i of a) for (const j of b) { const d = Math.hypot((i % N) - (j % N), ((i / N) | 0) - ((j / N) | 0)); if (d < bd) { bd = d; p = i; q = j; } }
    for (let k = 0; k <= bd * 2; k++) {
      const f = k / (bd * 2), x = Math.round((p % N) + ((q % N) - (p % N)) * f), z = Math.round(((p / N) | 0) + (((q / N) | 0) - ((p / N) | 0)) * f);
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (x + dx > 0 && z + dz > 0 && x + dx < N - 1 && z + dz < N - 1) M[(z + dz) * N + x + dx] = 1;
    }
  }
  return simplifyOutline(traceOutline(world, M), 1.1, MAX_POINTS + 4) || A;
}

/** Parks from before their boundaries were kept simple: redrawn with fewer points, once. */
export function tidyBounds(world) {
  for (const p of world.parkSites || []) {
    if (!p.points || p.points.length <= MAX_POINTS) continue;
    p.points = simplifyOutline(p.points, 1.1, p.kind === 'national' ? Infinity : MAX_POINTS);
    changed(world, p);
  }
}
