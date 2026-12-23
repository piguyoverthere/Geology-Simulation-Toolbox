// Mesas and badlands: which dry, steep ground is really which.
//
// A mesa is what is left of a plateau. Its rock lies in flat, level layers, with a hard one on top
// (sandstone, limestone, a lava flow) over softer ones (shale). Streams cut down through the hard
// cap along cracks, the soft rock beneath wears back and undermines the cap, whose edge breaks off
// in a cliff; the plateau is eaten into separate flat-topped hills all of one height, which shrink
// to buttes and then to nothing. So it takes: layered rock that has hardly been tilted or folded, a
// hard cap over something softer, a flat top with a drop on most sides, and a dry climate (where it
// is wet, soil creep and plants round the edges off). Dry, steep ground of any other kind is not a
// mesa: on soft rock it is cut up into badlands, on hard or folded rock it is rocky desert.
//
// world.mesaKind, worked out now and then: 0 neither, 1 mesa or butte (its top and its flanks),
// 2 badlands. src/core/generate.js lays out the mesas of the Layered plateau.

import { ROCKS, ROCK_INDEX } from '../core/rocks.js';
import { boxBlur } from '../core/grid.js';

const SEDIMENTARY = 0, LAVAS = 1; // (the provinces of level layers: core/rocks.js)
const DRY = 0.34, LEVEL = 0.14, DROP = 3.5, REACH = 6;
const SOFT = new Set(['shale', 'tuff'].map((id) => ROCK_INDEX[id]));
const ROCK_HARDNESS = ROCKS.map((r) => r.hardness), hard = ROCK_HARDNESS.map((h) => h >= 0.44);

export function updateMesas(world, every = 6) {
  const N = world.N, n = N * N;
  if (world.mesaKind && world.mesaKind.length === n && (world._mesaAge = (world._mesaAge || 0) + 1) < every) return world.mesaKind;
  world._mesaAge = 0;
  if (!world.mesaKind || world.mesaKind.length !== n) world.mesaKind = new Uint8Array(n);
  const K = world.mesaKind, S = world.soil, P = world.province, W = world.strataWarp;
  K.fill(0);
  if (!S || !world.rocksEnabled) return K;
  const H = boxBlur(world.height, N, 1), top = new Uint8Array(n), sea = world.meanSea > -999 ? world.meanSea : -1e9;
  const slope = (i) => Math.hypot(H[i + 1] - H[i - 1], H[i + N] - H[i - N]) / 2;
  const layered = (i) => (P[i] === SEDIMENTARY || P[i] === LAVAS) && world.surfaceRock[i] < 0 && world.intrusionRock[i] < 0;
  const m = REACH + 2;
  for (let z = m; z < N - m; z++) for (let x = m; x < N - m; x++) {
    const i = z * N + x;
    if (S[i] > DRY || H[i] < sea || !layered(i)) continue;
    const s = slope(i);
    // (soft rock, bare and steep: gullied into badlands)
    if (s > 0.45 && S[i] < 0.28 && world.vegetation[i] < 0.25 && SOFT.has(world.rockAt(H[i] - 0.3, i))) K[i] = 2;
    if (s > 0.32) continue;
    // Level layers, with a hard one at or just under the surface and a softer one below it
    if (Math.hypot(W[i + 6] - W[i - 6], W[i + 6 * N] - W[i - 6 * N]) / 12 > LEVEL) continue;
    const cap = hard[world.rockAt(H[i] - 0.2, i)] || hard[world.rockAt(H[i] - 1.5, i)];
    if (!cap) continue;
    let soft = false;
    for (let d = 3; d <= 13 && !soft; d += 2) soft = ROCK_HARDNESS[world.rockAt(H[i] - d, i)] < 0.4;
    if (soft) top[i] = 1;
  }
  // Each flat top: a mesa if the ground drops away from it on most sides (a plateau, which goes on
  // and on, or a shelf on a hillside is not one)
  const seen = new Uint8Array(n), most = Math.max(500, n * 0.03);
  for (let s0 = 0; s0 < n; s0++) {
    if (!top[s0] || seen[s0]) continue;
    const q = [s0];
    seen[s0] = 1;
    let edge = 0, falls = 0, sum = 0;
    for (let h = 0; h < q.length; h++) {
      const i = q[h];
      sum += H[i];
      for (const o of [-1, 1, -N, N]) {
        const j = i + o;
        if (top[j]) { if (!seen[j]) { seen[j] = 1; q.push(j); } continue; }
        edge++;
        if (H[i] - H[i + REACH * o] >= DROP) falls++;
      }
    }
    if (q.length < 5 || q.length > most || falls < edge * 0.6) continue;
    // The top, and its flanks down to where the ground levels out
    const level = sum / q.length, reach = new Uint8Array(n), f = q.slice();
    for (const i of q) { K[i] = 1; reach[i] = 1; }
    for (let h = 0; h < f.length; h++) {
      const i = f[h], d = reach[i];
      if (d > 14) continue;
      for (const j of [i - 1, i + 1, i - N, i + N]) {
        const x = j % N, z = (j / N) | 0;
        if (reach[j] || x < 2 || z < 2 || x > N - 3 || z > N - 3 || S[j] > DRY || H[j] > level + 1 || H[j] > H[i] + 0.4 || slope(j) < 0.22) continue;
        reach[j] = d + 1; K[j] = 1; f.push(j);
      }
    }
  }
  return K;
}
