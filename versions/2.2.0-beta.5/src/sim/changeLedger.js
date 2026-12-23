// What's affecting a biome or a tree species: a ledger of where its ground came from and where it
// went, cause by cause. Each time the Biomes & trees graphs take their reading (every couple of
// seconds, sim/../ui/biomeChart.js), a fixed sample of the land is compared with the reading
// before: a cell whose biome changed is booked as a loss to the old biome and a gain to the new one,
// and each tree species' cover there that rose or fell is booked to that species; each change is put
// down to what is going on at the cell (a fire, beetles, a felling, a flood, an eruption, a slide,
// the climate shifting there…, or, with nothing else, plain growth and succession). The ledger
// (world.changeLedger, saved with the level) is kept year by year, for the last 100 years, so the
// panel can add up any window: what has been at work over the last N years.
//
// Amounts are shares of the land (the sample's land cells), the same units as the graphs.

import { classifyBiome } from '../render/biomes.js';
import { SPECIES, treeShares, steadyCover } from './species.js';
import { seasonParams } from './climate.js';
import { DRY } from './seaReach.js';

export const CAUSES = {
  eruption: { label: 'Eruptions (lava, ash, blasts)', color: '#d0532c' },
  fire: { label: 'Wildfire', color: '#f08a24' },
  beetles: { label: 'Bark beetles', color: '#9b6b3a' },
  disease: { label: 'Tree disease & root rot', color: '#a58fb8' },
  wind: { label: 'High wind (trees blown down)', color: '#8fa6b8' },
  avalanche: { label: 'Avalanches', color: '#dfe8f2' },
  animals: { label: 'Animals (browsing, tree-killing, beavers)', color: '#b8a04a' },
  logging: { label: 'Logging & plantations', color: '#6f8f3a' },
  civ: { label: 'Farms, towns & roads', color: '#c9b37a' },
  grazing: { label: 'Grazing & overgrazing', color: '#c7a25a' },
  invasive: { label: 'Invasive species', color: '#c76a9a' },
  water: { label: 'Floods, ponds & lakes', color: '#4f8ce0' },
  sea: { label: 'The sea (coast, tides, sea level)', color: '#2f6fb0' },
  ice: { label: 'Glaciers & snow', color: '#bcd8f0' },
  slide: { label: 'Landslides & erosion', color: '#8a6a45' },
  drought: { label: 'Drought (drier soil, dry years)', color: '#d8b040' },
  drown: { label: 'Waterlogging (wetter ground, drowned roots)', color: '#5a9ad0' },
  heat: { label: 'Too hot (heatwaves, warmer years)', color: '#e06a6a' },
  cold: { label: 'Too cold (cold snaps, colder years)', color: '#8fb8e0' },
  // (the same shifts, when they helped plants grow rather than killed them)
  wetter: { label: 'Wetter years (more water to grow on)', color: '#6fb0c8' },
  drier: { label: 'Drier ground (wet ground drying out)', color: '#c8b26a' },
  warmer: { label: 'Warmer years (longer growing season)', color: '#e0a06a' },
  cooler: { label: 'Cooler years (less heat stress)', color: '#9ab8d8' },
  succession: { label: 'Growth & succession (regrowth, ageing, competition)', color: '#6fbf6a' },
};

const STRIDE = 3; // (every ninth cell)
export const KEEP_YEARS = 100; // (how many years of the ledger are kept)
/** Years simulated so far (advanced by the plants' step, with or without Seasons). */
export const simYears = (world) => world.simYears || 0;
let S = null; // (the sample: per world, rebuilt when the map changes)

/**
 * What is going on at cell i now: the cause a change here is put down to. Things that kill trees
 * (pests, disease, rot, wind, avalanches, browsing) are only blamed where the plant cover actually
 * fell, and only while they are active enough to kill: a trace of root rot lingering in the ground
 * after its trees are gone has nothing to do with grassland turning to woodland. The weather causes
 * follow the direction too: a drier spell that killed trees is drought, one that let trees onto a
 * drying bog is "drier ground".
 */
function causeAt(world, i, s, k) {
  const LU = world.landUse, V = world.vegetation;
  const fell = V[i] < S.v[k] - 0.02, rose = V[i] > S.v[k] + 0.02;
  if ((world.lava && world.lava[i] > 0.05) || (world.freshRock && world.freshRock[i] > 0.3) || (world.ashFall && world.ashFall[i] > 0.3)) return 'eruption';
  if ((world.fire && world.fire[i] > 0) || (world.burnt && world.burnt[i] > 0.05) || (world.burnDepth && world.burnDepth[i] > 0.02)) return 'fire';
  if (world.ice && world.ice[i] > 0.05) return 'ice';
  const sea = world.meanSea !== undefined && world.meanSea > -999 ? world.meanSea : -1e9;
  if ((world.height[i] < sea + 0.6 && !DRY[i]) || (world.beachSand && world.beachSand[i] > 0.3)) return 'sea';
  if (LU && (LU[i] === 10 || S.lu[k] === 10)) return 'logging';
  if (LU && (LU[i] || S.lu[k])) return 'civ';
  if (Math.abs(world.height[i] - S.h[k]) > 0.8) return 'slide';
  if (world.water[i] > 0.8 || (world.beaverPond && world.beaverPond[i] > 0.2) || (world.dam && world.dam[i] > 0.05)) return 'water';
  if ((world.invasive && world.invasive[i] > 0.3) || (world.invWeed && world.invWeed[i] > 0.3)) return 'invasive';
  if (fell) {
    // (only what's actively killing trees here now)
    if (world.barkBeetle && world.barkBeetle[i] > 0.1) return 'beetles';
    if ((world.treeDisease && world.treeDisease[i] && world.diseaseLoad && world.diseaseLoad[i] > 0.1) || (world.rootRot && world.rootRot[i] > 0.15 && S.v[k] > 0.4)) return 'disease';
    if (world.deadWood && world.deadWood[i] - S.dw[k] > 0.15) return 'wind'; // (fresh dead wood: trees just blown down, not old snags)
    if (world.avalanche && world.avalanche[i] > 0.12) return 'avalanche';
    if ((world.degraded && world.degraded[i] > 0.2) || (world.grazing && world.grazing[i] > 0.4)) return 'grazing';
    if ((world.treeKill && world.treeKill[i] > 0.1) || (world.browse && world.browse[i] > 0.6)) return 'animals';
  } else if (!rose) {
    // (no change in cover, only in what grows: grazing holds a meadow short, browsing keeps trees out)
    if ((world.degraded && world.degraded[i] > 0.2) || (world.grazing && world.grazing[i] > 0.4)) return 'grazing';
    if (world.browse && world.browse[i] > 0.6) return 'animals';
  }
  // Weather and climate, narrowed down: which way this spot has moved from its own slow-moving
  // average (warmer or colder, drier or wetter), the biggest shift winning; shallow standing water
  // over the roots counts as waterlogging; a hot, dry year counts as drought
  const T = (world.vegTemp || world.temperature)[i], m = (world.soilAvg || world.soil)[i];
  const dT = (T - S.T[k]) / 0.6, dm = (m - S.m[k]) / 0.08;
  if (fell && world.water[i] > 0.3) return 'drown';
  if (Math.max(Math.abs(dT), Math.abs(dm)) > 1) {
    const wetShift = Math.abs(dm) >= Math.abs(dT);
    if (rose) return wetShift ? (dm > 0 ? 'wetter' : 'drier') : (dT > 0 ? 'warmer' : 'cooler');
    if (fell) return wetShift ? (dm < 0 ? 'drought' : 'drown') : (dT > 0 ? 'heat' : 'cold');
  }
  if (fell && seasonParams.enabled && seasonParams.yearKind === 'hot' && (world.soil || world.soilAvg)[i] < 0.4) return 'drought';
  return 'succession';
}

function book(B, group, id, dir, cause, amt) {
  for (const [Y, part] of B) {
    const g = (Y[group] ||= {}), e = (g[id] ||= { gain: {}, loss: {} });
    e[dir][cause] = (e[dir][cause] || 0) + amt * part;
  }
}

/** Take a reading and book the changes since the last one. Call it every so often. */
export function ledgerStep(world) {
  // (a map still being built has no climate, soil or plants yet: nothing to read)
  if (!world.height || !world.vegetation || !world.water || !(world.vegTemp || world.temperature) || !(world.soilAvg || world.soil)) return;
  const N = world.N, n = N * N, K = SPECIES.length, H = world.height;
  const sea = world.meanSea !== undefined && world.meanSea > -999 ? world.meanSea : -1e9;
  const time = simYears(world);
  const fresh = !S || S.world !== world || S.N !== N;
  if (fresh) {
    const cells = [];
    for (let z = 1; z < N; z += STRIDE) for (let x = 1; x < N; x += STRIDE) cells.push(z * N + x);
    const c = cells.length;
    S = { world, N, cells: Int32Array.from(cells), biome: new Array(c).fill(null), cand: new Array(c).fill(null), candCause: new Array(c).fill(null), tree: new Float32Array(c * K), h: new Float32Array(c), T: new Float32Array(c), m: new Float32Array(c), dw: new Float32Array(c), v: new Float32Array(c), lu: new Uint8Array(c), time, time0: time };
  }
  // (a map just opened is still settling: its climate, water and plants find their feet over the
  // first year, and none of that is anything affecting anything. For that first year the readings
  // only set the baseline.)
  if (time < S.time0) S.time0 = time;
  const warm = fresh || time - S.time0 < 1;
  let L = world.changeLedger;
  // (one bucket per year: {biome:{id:{gain:{cause:share}, loss:{…}}}, tree:{…}}; an older ledger, a
  // single fading total, is started afresh)
  // (v3: tree-killers blamed only where cover fell; a v2 ledger blamed lingering root rot for
  // anything, so it's started afresh)
  if (!L || L.v !== 3) L = world.changeLedger = { v: 3, years: {} };
  const yr = Math.floor(time);
  if (L.cur !== undefined && L.cur !== yr) {
    // (years closed: rounded off to keep the save small, and years past the window dropped)
    for (const k of Object.keys(L.years)) {
      if (+k < yr - KEEP_YEARS || +k > yr) { delete L.years[k]; continue; }
      if (+k >= yr) continue;
      const done = L.years[k];
      for (const group of ['biome', 'tree']) for (const id of Object.keys(done[group] || {})) for (const dir of ['gain', 'loss']) {
        const o = done[group][id][dir];
        for (const c of Object.keys(o)) { if (o[c] < 1e-5) delete o[c]; else o[c] = +o[c].toPrecision(3); }
      }
    }
  }
  L.cur = yr;
  // What changed since the last reading is spread evenly over the years that reading covers: run
  // fast (or with Seasons off, years to a reading), a few years' change isn't all put in one year
  const from = Math.max(time - KEEP_YEARS, Math.min(time, S.lastTime ?? time));
  const B = [];
  if (time - from < 1e-6) B.push([(L.years[yr] ||= {}), 1]);
  else for (let y = Math.floor(from); y <= yr; y++) {
    const part = (Math.min(time, y + 1) - Math.max(from, y)) / (time - from);
    if (part > 0) B.push([(L.years[y] ||= {}), part]);
  }
  const dt = Math.max(0, Math.min(5, time - (S.lastTime ?? time)));
  S.lastTime = time;
  let land = 0;
  for (let k = 0; k < S.cells.length; k++) if ((H[S.cells[k]] >= sea || DRY[S.cells[k]])) land++;
  const unit = 1 / Math.max(1, land);
  const sh = new Float32Array(K), LU = world.landUse;
  for (let k = 0; k < S.cells.length; k++) {
    const i = S.cells[k];
    const onLand = (H[i] >= sea || DRY[i]);
    const x = i % N;
    const gx = (H[x < N - 1 ? i + 1 : i] - H[x > 0 ? i - 1 : i]) * 0.5, gz = (H[i + N < n ? i + N : i] - H[i - N >= 0 ? i - N : i]) * 0.5;
    const b = onLand ? classifyBiome(world, i, Math.sqrt(gx * gx + gz * gz), true) : null;
    // Tree cover by species here (as the Trees graph counts it)
    const v = onLand ? steadyCover(world, i) : 0;
    const w = v < 0.4 || (LU && LU[i] && LU[i] !== 10) ? 0 : Math.min(1, (v - 0.35) * 2);
    if (w > 0) treeShares(world, i, sh); else sh.fill(0);
    if (!warm) {
      let cause = null;
      const why = () => cause || (cause = causeAt(world, i, S, k));
      // (a new biome counts once it has held for two readings running: a cell flickering between
      // two biomes from one reading to the next isn't booked as gains and losses over and over)
      if (b !== S.biome[k]) {
        if (S.cand[k] === b) {
          const c = S.candCause[k] || why();
          if (S.biome[k]) book(B, 'biome', S.biome[k], 'loss', c, unit);
          if (b) book(B, 'biome', b, 'gain', c, unit);
          S.biome[k] = b; S.cand[k] = null; S.candCause[k] = null;
        } else { S.cand[k] = b; S.candCause[k] = why(); }
      } else { S.cand[k] = null; S.candCause[k] = null; }
      // (tree cover: measured against what was last booked, so small wobbles never add up)
      for (let j = 0; j < K; j++) {
        const now = sh[j] * w, was = S.tree[k * K + j], d = now - was;
        if (Math.abs(d) < 0.05) continue;
        book(B, 'tree', SPECIES[j].id, d > 0 ? 'gain' : 'loss', why(), Math.abs(d) * unit);
        S.tree[k * K + j] = now;
      }
    } else {
      S.biome[k] = b;
      for (let j = 0; j < K; j++) S.tree[k * K + j] = sh[j] * w;
    }
    // (the ground height a slide or washout is measured against follows slowly, like the climate)
    S.h[k] = warm ? H[i] : S.h[k] + (H[i] - S.h[k]) * Math.min(1, 0.3 * dt + 0.02);
    S.lu[k] = LU ? LU[i] : 0;
    S.v[k] = world.vegetation[i]; // (cover at this reading: whether the next change is a loss of plants or a gain)
    { const dw = world.deadWood ? world.deadWood[i] : 0; S.dw[k] = warm ? dw : S.dw[k] + (dw - S.dw[k]) * Math.min(1, 0.3 * dt + 0.02); }
    // (the climate a change is measured against follows slowly: a shift over years shows, one season doesn't)
    const T = (world.vegTemp || world.temperature)[i], m = (world.soilAvg || world.soil)[i];
    if (warm) { S.T[k] = T; S.m[k] = m; } else { S.T[k] += (T - S.T[k]) * Math.min(1, 0.05 * dt + 0.002); S.m[k] += (m - S.m[k]) * Math.min(1, 0.05 * dt + 0.002); }
  }
}

/**
 * Where tree species `id` can grow: of the land, the share too cold, too warm, too dry or too wet
 * for it (by its temperature and moisture range and its cold limit), and the share that suits it.
 */
export function speciesClimate(world, id) {
  const s = SPECIES.find((q) => q.id === id);
  if (!s) return null;
  const N = world.N, H = world.height, sea = world.meanSea !== undefined && world.meanSea > -999 ? world.meanSea : -1e9;
  const TT = world.vegTemp || world.temperature, MM = world.soilAvg || world.soil;
  if (!TT || !MM || !H) return null;
  const r = { cold: 0, warm: 0, dry: 0, wet: 0, ok: 0, land: 0 };
  for (let z = 1; z < N; z += 4) for (let x = 1; x < N; x += 4) {
    const i = z * N + x;
    if ((H[i] < sea && !DRY[i])) continue;
    r.land++;
    const T = TT[i], m = MM[i];
    if (T < s.temp[0] - 1.5 || (s.cold !== undefined && T < s.cold)) r.cold++;
    else if (T > s.temp[1] + 1.5) r.warm++;
    else if (m < s.moist[0] - 0.04) r.dry++;
    else if (m > s.moist[1] + 0.04) r.wet++;
    else r.ok++;
  }
  for (const k of ['cold', 'warm', 'dry', 'wet', 'ok']) r[k] /= Math.max(1, r.land);
  return r;
}

/**
 * What has been gaining and losing `id` (a biome, or a tree species with group 'tree') over the
 * last `years` years: {gain:{cause:share}, loss:{…}, span} (span: how many years that covers so far).
 */
export function ledgerWindow(world, group, id, years) {
  const L = world.changeLedger, out = { gain: {}, loss: {}, span: 0 };
  if (!L || L.v !== 3) return out;
  const now = simYears(world), from = now - years;
  let first = Infinity;
  for (const k of Object.keys(L.years)) {
    const y = +k;
    if (y + 1 <= from) continue;
    first = Math.min(first, y);
    const e = L.years[k][group] && L.years[k][group][id];
    if (!e) continue;
    // (the oldest year counts only for the part of it inside the window)
    const part = y < from ? Math.max(0, y + 1 - from) : 1;
    for (const dir of ['gain', 'loss']) for (const c of Object.keys(e[dir])) out[dir][c] = (out[dir][c] || 0) + e[dir][c] * part;
  }
  out.span = first === Infinity ? 0 : Math.min(years, now - first);
  return out;
}
