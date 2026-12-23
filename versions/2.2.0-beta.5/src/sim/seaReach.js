// Where the sea can get to. Ground lower than the sea is only under it if water can run in from the
// open sea (the map's edge) without crossing higher ground: a basin inland that dips below sea level
// stays dry land, as Death Valley does, or holds a lake of its own rain and rivers. If the land in
// between wears down, or the sea or a storm surge rises over it, the sea comes in after all.
//
// DRY[i] is 1 for low ground (up to a few units above high tide) that the sea can't reach. Every
// "is this under the sea?" test in the simulation is height < sea && !DRY[i]. It is worked out again
// with each coast step (coast.js) and whenever the sea level is set (main.js), for the open map.

import { coastParams } from './coast.js';

export let DRY = new Uint8Array(0);
const ABOVE = 3; // (the shore, a little above high tide, is part of the coast too)

/** Flood in from the map's edge over ground lower than `top`, marking `mark`. Returns the count. */
function flood(H, N, top, R, mark) {
  const n = N * N, stack = [];
  let c = 0;
  const go = (i) => { if (H[i] < top && R[i] < mark) { R[i] = mark; c++; stack.push(i); } };
  for (let k = 0; k < N; k++) { go(k); go((N - 1) * N + k); go(k * N); go(k * N + N - 1); }
  while (stack.length) {
    const i = stack.pop(), x = i % N;
    if (x > 0) go(i - 1);
    if (x < N - 1) go(i + 1);
    if (i >= N) go(i - N);
    if (i < n - N) go(i + N);
  }
  return c;
}

let R = null;
/** Work out DRY for the world. */
export function updateSeaReach(world) {
  const N = world.N, n = N * N, H = world.height;
  if (DRY.length !== n) DRY = new Uint8Array(n);
  const sea = world.meanSea;
  if (sea === undefined || sea < -999) { DRY.fill(0); return; }
  if (!R || R.length !== n) R = new Uint8Array(n);
  R.fill(0);
  const top = sea + 0.5 * coastParams.tideRange + Math.max(0, world.surge || 0);
  flood(H, N, top + ABOVE, R, 1);
  const open = flood(H, N, top, R, 2);
  if (open < n * 0.005) {
    // (a map whose sea lies wholly inside it: its biggest basin, if big enough, is that sea)
    const seen = new Uint8Array(n);
    let best = null;
    for (let s = 0; s < n; s++) {
      if (seen[s] || H[s] >= sea) continue;
      const q = [s]; seen[s] = 1;
      for (let h = 0; h < q.length; h++) {
        const i = q[h], x = i % N;
        for (const j of [x > 0 ? i - 1 : -1, x < N - 1 ? i + 1 : -1, i - N, i + N]) if (j >= 0 && j < n && !seen[j] && H[j] < top) { seen[j] = 1; q.push(j); }
      }
      if (!best || q.length > best.length) best = q;
    }
    if (best && best.length > n * 0.06) {
      for (const i of best) R[i] = 2;
      const q = best.slice();
      while (q.length) { const i = q.pop(), x = i % N; for (const j of [x > 0 ? i - 1 : -1, x < N - 1 ? i + 1 : -1, i - N, i + N]) if (j >= 0 && j < n && !R[j] && H[j] < top + ABOVE) { R[j] = 1; q.push(j); } }
    }
  }
  for (let i = 0; i < n; i++) DRY[i] = H[i] < top ? (R[i] === 2 ? 0 : 1) : H[i] < top + ABOVE && !R[i] ? 1 : 0;
  // A map from before this was so: the seawater standing in its cut-off basins drained, once
  if (!world.seaReached) {
    world.seaReached = 1;
    const D = world.water, lv = world.seaLevel > -999 ? world.seaLevel : sea;
    for (let i = 0; i < n; i++) if (DRY[i] && H[i] < top && (Math.abs(H[i] + D[i] - lv) < 0.4 || Math.abs(H[i] + D[i] - sea) < 0.4)) D[i] = 0;
  }
}
