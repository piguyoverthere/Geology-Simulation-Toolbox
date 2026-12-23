// Shallow-water flow with sediment transport ("virtual pipes" model, Mei, Decaudin & Hu 2007).
//
// Every cell is a column of water connected to its eight neighbours by virtual pipes. Water
// accelerates through a pipe in proportion to the difference in water-surface height, so it fills
// lakes, spills over, and gathers into streams. From the outflow we get a velocity per cell.
// (The original model uses only the four side neighbours; then water flows most easily along the
// grid axes, valleys cut fastest in those four directions and every mountain slowly erodes into a
// grid-aligned pyramid. Weighting side and diagonal pipes like an isotropic 9-point stencil makes
// flow behave the same in every direction.)
//
// Moving water can hold an amount of sediment proportional to how fast it flows and how steep the
// bed is (its *transport capacity*). Fast water on steep ground erodes its bed; when it slows down
// (entering a lake, the sea or flat ground) it drops sediment, building deltas and floodplains.
// Sediment is carried along with the velocity field.

// Pipe directions: 4 sides then 4 diagonals. PIPE weights follow the isotropic 9-point Laplacian
// (sides 4×, diagonals 1×), scaled so the total conductance matches the old 4-pipe model.
import { DRY } from './seaReach.js';
const DX = [-1, 1, 0, 0, -1, 1, -1, 1];
const DZ = [0, 0, -1, 1, -1, -1, 1, 1];
const OPP = [1, 0, 3, 2, 7, 6, 5, 4];
const PIPE = [0.8, 0.8, 0.8, 0.8, 0.2, 0.2, 0.2, 0.2];
const OUT = new Float64Array(8), OFF = new Int32Array(8); // (scratch: this step's outflows, neighbour offsets)

export const waterParams = {
  rain: 0,             // global rainfall per second (0 = off)
  dt: 0.03,
  gravity: 9.81,
  capacity: 0.6,       // Kc: sediment capacity constant
  erode: 0.5,          // Ks: dissolving rate
  deposit: 0.2,        // Kd: settling rate
  evaporate: 0.02,     // Ke
  summerEvap: 2,       // evaporation from open water is multiplied by up to this in midsummer
  stagnantEvap: 14,    // still, shallow standing water on land (puddles, ponds, swampy sheets) evaporates this many times faster
  infiltration: 0.25,  // depth per second shallow water on land soaks into the soil (dry soil, plants: faster)
  minTilt: 0.02,       // keeps a little erosion going on near-flat river beds
  critSpeed: 0.4,      // flow slower than this cannot lift grains off the bed (Hjulström/Shields threshold)
  maxConcentration: 0.3, // most sediment a unit of water depth can carry
  channelDepth: 2,     // flow this deep carries full capacity; shallower sheet flow carries less
  channelCut: 1,       // how deep rivers may cut below their banks (× what they need to carry their water: sim/channels.js)
  damping: 0.997,      // flux friction per step: calms sloshing in pools without choking river flow
  erosionEnabled: true,
};

let tmpSed = null;
let dBed = null; // this step's erosion (−) and deposition (+), applied smoothed at the end

/** @param {import('../core/world.js').World} world */
export function waterStep(world) {
  const N = world.N;
  const p = waterParams;
  const dt = p.dt;
  const B = world.height, D = world.water, S = world.sediment;
  const F = world.flux; // 8 outflows per cell: F[i * 8 + k], direction DIRS[k]
  const VX = world.velX, VZ = world.velZ;
  const n = N * N;
  if (!tmpSed || tmpSed.length !== n) { tmpSed = new Float32Array(n); dBed = new Float32Array(n); }
  dBed.fill(0);
  const FLOOR = world._bedFloor && world._bedFloor.length === n ? world._bedFloor : null; // (how deep each bed may go: sim/channels.js)

  // 1. Water sources: rain, springs, and the sea acting as a constant-level reservoir
  if (p.rain > 0) {
    const r = p.rain * dt;
    for (let i = 0; i < n; i++) D[i] += r;
  }
  for (const s of world.sources) {
    const sx = Math.round(s.x), sz = Math.round(s.z);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (world.inBounds(sx + dx, sz + dz)) D[(sz + dz) * N + sx + dx] += (s.rate * dt) / 9;
    }
  }
  // (rivers fed by their catchments, sim/rivers.js: each river cell gets the rain draining into it)
  if (world.riverFeed && world.riverInflow && world.riverInflow.length === n) {
    const RI = world.riverInflow, k = world.riverFeed * dt;
    for (let i = 0; i < n; i++) if (RI[i] > 0) D[i] += RI[i] * k;
  }
  const sea = world.seaLevel;
  // The sea holds its surface at sea level (which rises and falls with the tide): flooding the
  // intertidal zone at high tide and letting it drain at low tide. (Only where it can get to: a basin
  // inland that dips below sea level fills with its own rain and rivers, not the sea: seaReach.js)
  for (let i = 0; i < n; i++) if (B[i] < sea && !DRY[i]) D[i] = sea - B[i];

  // 2. Outflow flux through the 8 virtual pipes
  const k = dt * p.gravity;
  const drain = world.edgeDrain;
  const damp = p.damping;
  const out = OUT;
  // (each neighbour's offset in the grid, for the cells away from the map's edge: no bounds checks)
  for (let d = 0; d < 8; d++) OFF[d] = DZ[d] * N + DX[d];
  for (let z = 0; z < N; z++) {
    const edgeRow = z === 0 || z === N - 1;
    for (let x = 0; x < N; x++) {
      const i = z * N + x, f = i * 8;
      // A dry cell has nothing to send (most of the map, most of the time): skip the 8 pipes
      if (D[i] <= 0) { F[f] = F[f + 1] = F[f + 2] = F[f + 3] = F[f + 4] = F[f + 5] = F[f + 6] = F[f + 7] = 0; continue; }
      const hi = B[i] + D[i];
      // (a thin sheet of water drags on the ground: more friction the shallower it is, so sheets
      // creep and settle instead of sloshing to and fro)
      const dampI = D[i] < 0.2 ? damp * (0.85 + 0.75 * D[i]) : damp;
      let total = 0;
      if (!edgeRow && x > 0 && x < N - 1) {
        for (let d = 0; d < 8; d++) {
          const j = i + OFF[d];
          const q = Math.max(0, F[f + d] * dampI + k * PIPE[d] * (hi - B[j] - D[j]));
          out[d] = q; total += q;
        }
        const s = total * dt > D[i] && total > 0 ? D[i] / (total * dt) : 1;
        for (let d = 0; d < 8; d++) F[f + d] = out[d] * s;
        continue;
      }
      for (let d = 0; d < 8; d++) {
        const nx = x + DX[d], nz = z + DZ[d];
        // Off-map neighbours are either walls (no flow) or a drop to ground level (water leaves)
        const inside = nx >= 0 && nz >= 0 && nx < N && nz < N;
        if (!inside && !drain) { out[d] = 0; continue; }
        const hn = inside ? B[nz * N + nx] + D[nz * N + nx] : B[i];
        const q = Math.max(0, F[f + d] * dampI + k * PIPE[d] * (hi - hn));
        out[d] = q; total += q;
      }
      // Never let more water leave than the cell holds
      const s = total * dt > D[i] && total > 0 ? D[i] / (total * dt) : 1;
      for (let d = 0; d < 8; d++) F[f + d] = out[d] * s;
    }
  }

  // 3. Update water depth and derive velocity (average of the in- and outflow vectors)
  for (let z = 0; z < N; z++) {
    const edgeRow = z === 0 || z === N - 1;
    for (let x = 0; x < N; x++) {
      const i = z * N + x, f = i * 8;
      // Dry ground with no water anywhere around it can neither send nor receive any: skip the
      // sixteen pipe readings it would otherwise take to work that out. (A dry cell's own pipes
      // were zeroed above, so no flux can be waiting in them.) Most of a map is dry most of the
      // time, so this is most of the work of this pass.
      if (D[i] === 0 && !edgeRow && x > 0 && x < N - 1
        && D[i - 1] === 0 && D[i + 1] === 0 && D[i - N] === 0 && D[i + N] === 0
        && D[i - N - 1] === 0 && D[i - N + 1] === 0 && D[i + N - 1] === 0 && D[i + N + 1] === 0) {
        VX[i] = 0; VZ[i] = 0;
        continue;
      }
      let inflow = 0, outflow = 0, fx = 0, fz = 0;
      if (!edgeRow && x > 0 && x < N - 1) {
        for (let d = 0; d < 8; d++) {
          const o = F[f + d], q = F[(i + OFF[d]) * 8 + OPP[d]];
          outflow += o; inflow += q;
          fx += (o - q) * DX[d]; fz += (o - q) * DZ[d];
        }
      } else for (let d = 0; d < 8; d++) {
        const o = F[f + d];
        outflow += o; fx += o * DX[d]; fz += o * DZ[d];
        // Water arriving from the neighbour in direction d travels the opposite way (into this cell)
        const nx = x + DX[d], nz = z + DZ[d];
        if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
        const q = F[(nz * N + nx) * 8 + OPP[d]];
        inflow += q; fx -= q * DX[d]; fz -= q * DZ[d];
      }
      const before = D[i];
      const after = Math.max(0, before + dt * (inflow - outflow));
      D[i] = after;
      const avg = (before + after) * 0.5;
      if (avg > 1e-3) {
        let vx = fx * 0.5 / avg, vz = fz * 0.5 / avg;
        // Limit the speed itself, not each axis separately (which let diagonal flow run 40% faster)
        const sp = Math.sqrt(vx * vx + vz * vz);
        if (sp > 10) { vx *= 10 / sp; vz *= 10 / sp; }
        VX[i] = vx; VZ[i] = vz;
      } else {
        VX[i] = 0; VZ[i] = 0;
      }
    }
  }

  // 4. Erosion and deposition
  if (p.erosionEnabled && world.erosionEnabled) {
    for (let z = 1; z < N - 1; z++) {
      for (let x = 1; x < N - 1; x++) {
        const i = z * N + x;
        const d = D[i];
        if (d < 1e-4 && S[i] < 1e-5) continue;
        const gx = (B[i + 1] - B[i - 1]) * 0.5, gz = (B[i + N] - B[i - N]) * 0.5;
        const g2 = gx * gx + gz * gz;
        const sinTilt = Math.max(p.minTilt, Math.sqrt(g2 / (1 + g2)));
        const speed = Math.sqrt(VX[i] * VX[i] + VZ[i] * VZ[i]);
        // Capacity grows with discharge (depth × speed), like stream power: a big trunk river keeps
        // its load moving across gentle ground and cuts down, capturing smaller flows, while a thin
        // sheet of runoff carries little. Still pools stay below critSpeed, so they don't dig pits.
        // Deeper flow cuts disproportionately harder than a thin sheet: channels that start to
        // deepen gather more water and deepen further, so runoff organises into rivers.
        const depthFactor = Math.min(1, (d / p.channelDepth) ** 1.5);
        // Never pick up more than the water can actually hold for its depth (otherwise fast, shallow
        // sheets would scour sediment and immediately have to dump it again, building cones)
        const cap = Math.min(p.maxConcentration * d, p.capacity * sinTilt * Math.max(0, speed - p.critSpeed) * depthFactor);
        // Neighbouring bed heights: lowest and mean of the 4 sides
        const bl = B[i - 1], br = B[i + 1], bt = B[i - N], bb = B[i + N];
        const lowest = Math.min(bl, br, bt, bb), mean = (bl + br + bt + bb) * 0.25;
        if (cap > S[i]) {
          // Never dig below the lowest neighbour: a channel keeps running downhill instead of
          // hollowing out a pit (pit → slowdown → lip → pool is how slopes turn into stairs)
          // (and never deeper below its banks than it needs to carry its water)
          const room = Math.max(0, B[i] - (FLOOR && FLOOR[i] > lowest ? FLOOR[i] : lowest)) * 0.5;
          const amt = Math.min(p.erode * (cap - S[i]) * dt * world.erodibilityAt(B[i], i), 0.05, room);
          dBed[i] -= amt;
          S[i] += amt;
        } else {
          // Settle sediment only into low spots; where it would pile into a lip the load stays in
          // the water and is carried on down
          const room = Math.max(0, mean - B[i]) + 0.003;
          const amt = Math.min(p.deposit * (S[i] - cap) * dt, room);
          dBed[i] += amt;
          S[i] -= amt;
        }
      }
    }

    // 5. Carry suspended sediment along the flow. Each cell pushes its load downstream and splits
    // it between the (up to 4) cells it lands in, so sediment is exactly conserved locally.
    // Only cells that actually hold water can receive it: handing sediment to a dry neighbour
    // would make it drop the lot there, building the cell up into a spike that stays dry and
    // keeps collecting more.
    tmpSed.fill(0);
    const wet = 0.01;
    for (let z = 0; z < N; z++) {
      for (let x = 0; x < N; x++) {
        const i = z * N + x;
        const s = S[i];
        if (s <= 0) continue;
        const tx = clamp(x + VX[i] * dt, 0, N - 1.001);
        const tz = clamp(z + VZ[i] * dt, 0, N - 1.001);
        const x0 = tx | 0, z0 = tz | 0, fx = tx - x0, fz = tz - z0;
        const j = z0 * N + x0;
        const w00 = D[j] > wet ? (1 - fx) * (1 - fz) : 0;
        const w10 = D[j + 1] > wet ? fx * (1 - fz) : 0;
        const w01 = D[j + N] > wet ? (1 - fx) * fz : 0;
        const w11 = D[j + N + 1] > wet ? fx * fz : 0;
        const sum = w00 + w10 + w01 + w11;
        if (sum <= 0) { tmpSed[i] += s; continue; } // nowhere wet to go: stays put
        const k = s / sum;
        tmpSed[j] += w00 * k; tmpSed[j + 1] += w10 * k;
        tmpSed[j + N] += w01 * k; tmpSed[j + N + 1] += w11 * k;
      }
    }
    // Sediment that reaches a draining map edge is carried away with the water
    if (drain) {
      for (let k = 0; k < N; k++) {
        tmpSed[k] = 0; tmpSed[n - N + k] = 0; tmpSed[k * N] = 0; tmpSed[k * N + N - 1] = 0;
      }
    }
    // Water can only hold so much sediment for its depth; the rest settles out on the spot
    for (let i = 0; i < n; i++) {
      const maxLoad = p.maxConcentration * D[i] + 0.005;
      if (tmpSed[i] > maxLoad) { dBed[i] += tmpSed[i] - maxLoad; tmpSed[i] = maxLoad; }
      S[i] = tmpSed[i];
    }
  }

  // 6. Evaporation. When a puddle dries up its sediment is left behind on the ground.
  // Warm, sunny, bare ground evaporates fastest; shaded valleys under forest slowest
  const ER = world.evapRate, evapK = p.evaporate * dt; // regional rate: see climate.updateEvaporation
  world.time += dt;
  const now = world.time, W = world.lastWet;
  if (p.rain > 0) W.fill(now); // rain waters everywhere
  // Infiltration: shallow water spread over flat land (floodplains, lowland sheets) sinks into the
  // soil, faster into dry soil and under plants, so floods drain away. On slopes water is moving on
  // downhill, and deep rivers and lakes barely notice, so the rivers keep their water.
  const SM = world.soil, V = world.vegetation, infK = p.infiltration * dt;
  if (!world.flowAvg || world.flowAvg.length !== n) world.flowAvg = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (D[i] > 0.05) W[i] = now;
    // (still water, lakes and ponds, evaporates at the full rate, boosted up high; running water in
    // streams is fed from upstream and loses less, without the altitude boost)
    let er = ER ? ER[i] : 1;
    if (ER && world.evapSoil && D[i] > 0.05) {
      const vx = world.velX[i], vz = world.velZ[i], flow = Math.min(1, Math.sqrt(vx * vx + vz * vz) / 0.6);
      er = er + (world.evapSoil[i] - er) * flow;
    }
    // (stagnant water: still and shallow, on land, evaporates faster with the Stagnant water setting;
    // only the standing water itself, never the soil, so the plants don't dry out)
    // (how still the water here has been lately: its flow speed averaged over the last few
    // seconds, so a pool doesn't switch between "still" and "flowing" from one step to the next)
    const FA = world.flowAvg;
    { const vx = world.velX[i], vz = world.velZ[i]; FA[i] += (Math.sqrt(vx * vx + vz * vz) - FA[i]) * 0.02; }
    if (p.stagnantEvap !== 1 && D[i] > 0.02 && B[i] >= sea) {
      const still = 1 - Math.min(1, FA[i] / 0.5);
      const shallow = D[i] < 1.5 ? 1 : D[i] > 4 ? 0 : (4 - D[i]) / 2.5;
      er *= 1 + (p.stagnantEvap - 1) * still * shallow;
    }
    // (a stream on the drainage network, sim/rivers.js, is shaded by its banks and kept moving: it
    // loses far less, so small streams hold on long enough to join up into rivers)
    if (world.riverInflow && world.riverInflow[i] > 0 && B[i] >= sea) er *= 0.35;
    D[i] *= 1 - Math.min(0.35, evapK * er); // (at most 35% of it a step, however high the setting: a pool shrinks fast but steadily, it does not blink out and refill)
    if (D[i] > 0 && B[i] >= sea && SM) {
      const x = i % N, z = (i / N) | 0;
      const gx = x > 0 && x < N - 1 ? (B[i + 1] - B[i - 1]) * 0.5 : 0, gz = z > 0 && z < N - 1 ? (B[i + N] - B[i - N]) * 0.5 : 0;
      const flat = 1 - Math.min(1, Math.sqrt(gx * gx + gz * gz) / 0.25);
      // (even saturated ground keeps draining slowly down into the groundwater, so standing water on
      // flat land doesn't build up into sheets and lakes; still ponds soak away, and only fast or
      // deep water, rivers and real lakes, holds on)
      const still = 1 - Math.min(1, world.flowAvg[i] / 0.8); // (averaged over time, as above)
      const level = Math.max(flat * flat, 0.35 * still);
      const sink = infK * level * (0.45 + 0.75 * (1 - SM[i])) * (0.6 + 0.6 * V[i]) * (D[i] < 1.5 ? 1 : 1.5 / D[i])
        * (world.paved ? 1 - world.paved[i] : 1) // (pavement seals the ground: rain runs straight off)
        * (world.riverInflow && world.riverInflow[i] > 0 ? 0.08 : 1); // (a river's bed is already saturated: it hardly soaks in)
      const took = Math.min(D[i] * 0.35, sink); // (at most 35% of it a step: fast, but never in one jump)
      D[i] -= took;
      // The water that soaks in wets the soil (for the plants), the rest drains on down
      SM[i] = Math.min(1, SM[i] + took * 0.6);
    }
    if (D[i] < 1e-4) {
      D[i] = 0;
      if (S[i] > 0) { dBed[i] += S[i]; S[i] = 0; }
    }
  }

  // 7. Apply the bed changes over a small footprint (50% centre, 12.5% to each side). Per-cell
  // changes let neighbours drift apart into pits and cones; these weights also cancel a
  // checkerboard (high-low-high) pattern exactly, which otherwise builds up in shallow water and
  // renders as a field of little hexagons, while keeping channels narrow rather than smeared out.
  applySmoothed(B, dBed, N);

  world.dirty = true;
}

/** Scatter each cell's change over its 3×3 neighbourhood (edge cells keep their own change). */
function applySmoothed(B, dB, N) {
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const i = z * N + x;
      const v = dB[i];
      if (v === 0) continue;
      if (x === 0 || z === 0 || x === N - 1 || z === N - 1) { B[i] += v; continue; }
      const side = v * 0.125;
      B[i] += v * 0.5;
      B[i - 1] += side; B[i + 1] += side; B[i - N] += side; B[i + N] += side;
    }
  }
}

/** Add water in a soft circular brush (the Rain tool). */
export function addWater(world, cx, cz, radius, amount) {
  const N = world.N;
  const r2 = radius * radius;
  for (let z = Math.max(0, Math.floor(cz - radius)); z <= Math.min(N - 1, Math.ceil(cz + radius)); z++) {
    for (let x = Math.max(0, Math.floor(cx - radius)); x <= Math.min(N - 1, Math.ceil(cx + radius)); x++) {
      const d2 = (x - cx) ** 2 + (z - cz) ** 2;
      if (d2 < r2) {
        const i = z * N + x;
        world.water[i] = Math.max(0, world.water[i] + amount * (1 - d2 / r2));
        if (world.water[i] === 0) world.sediment[i] = 0;
      }
    }
  }
  world.dirty = true;
}

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
