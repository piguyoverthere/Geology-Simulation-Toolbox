// What's affecting a biome or a tree species: a ledger of where its ground came from and where it
// went, cause by cause. Each time the Biomes & trees graphs take their reading (every couple of
// seconds, sim/../ui/biomeChart.js), a fixed sample of the land is compared with the reading
// before: a cell whose biome changed is booked as a loss to the old biome and a gain to the new one,
// and each tree species' cover there that rose or fell is booked to that species; each change is put
// down to what is going on at the cell (a fire, beetles, a felling, a flood, an eruption, a slide,
// the climate shifting there…, or, with nothing else, plain growth and succession). The ledger
// (world.changeLedger, saved with the level) fades as it goes, about 10% a year, so it tells what
// has been at work over roughly the last couple of decades.
//
// Amounts are shares of the land (the sample's land cells), the same units as the graphs.

import { classifyBiome } from '../render/biomes.js';
import { SPECIES, treeShares, steadyCover } from './species.js';
import { seasonParams } from './climate.js';

export const CAUSES = {
  eruption: { label: 'Eruptions (lava, ash, blasts)', color: '#d0532c' },
  fire: { label: 'Wildfire', color: '#f08a24' },
  beetles: { label: 'Bark beetles', color: '#9b6b3a' },
  disease: { label: 'Tree disease & root rot', color: '#a58fb8' },
  wind: { label: 'Windthrow (trees blown down)', color: '#8fa6b8' },
  animals: { label: 'Animals (browsing, tree-killing, beavers)', color: '#b8a04a' },
  logging: { label: 'Logging & plantations', color: '#6f8f3a' },
  civ: { label: 'Farms, towns & roads', color: '#c9b37a' },
  grazing: { label: 'Grazing & overgrazing', color: '#c7a25a' },
  invasive: { label: 'Invasive species', color: '#c76a9a' },
  water: { label: 'Floods, ponds & lakes', color: '#4f8ce0' },
  sea: { label: 'The sea (coast, tides, sea level)', color: '#2f6fb0' },
  ice: { label: 'Glaciers & snow', color: '#bcd8f0' },
  slide: { label: 'Landslides & erosion', color: '#8a6a45' },
  drought: { label: 'Drought', color: '#d8b040' },
  climate: { label: 'Weather & climate (wetter, drier, warmer, colder years)', color: '#e06a6a' },
  succession: { label: 'Growth & succession (regrowth, ageing, competition)', color: '#6fbf6a' },
};

const STRIDE = 3; // (every ninth cell)
let S = null; // (the sample: per world, rebuilt when the map changes)

/** What is going on at cell i now: the cause a change here is put down to. */
function causeAt(world, i, s, k) {
  const LU = world.landUse;
  if ((world.lava && world.lava[i] > 0.05) || (world.freshRock && world.freshRock[i] > 0.3) || (world.ashFall && world.ashFall[i] > 0.3)) return 'eruption';
  if ((world.fire && world.fire[i] > 0) || (world.burnt && world.burnt[i] > 0.05) || (world.burnDepth && world.burnDepth[i] > 0.02)) return 'fire';
  if (world.ice && world.ice[i] > 0.05) return 'ice';
  const sea = world.meanSea !== undefined && world.meanSea > -999 ? world.meanSea : -1e9;
  if (world.height[i] < sea + 0.6 || (world.beachSand && world.beachSand[i] > 0.3)) return 'sea';
  if (LU && (LU[i] === 10 || S.lu[k] === 10)) return 'logging';
  if (LU && (LU[i] || S.lu[k])) return 'civ';
  if (Math.abs(world.height[i] - S.h[k]) > 0.8) return 'slide';
  if (world.water[i] > 0.8 || (world.beaverPond && world.beaverPond[i] > 0.2) || (world.dam && world.dam[i] > 0.05)) return 'water';
  if (world.barkBeetle && world.barkBeetle[i] > 0.05) return 'beetles';
  if ((world.treeDisease && world.treeDisease[i]) || (world.rootRot && world.rootRot[i] > 0.15)) return 'disease';
  if ((world.invasive && world.invasive[i] > 0.3) || (world.invWeed && world.invWeed[i] > 0.3)) return 'invasive';
  if ((world.degraded && world.degraded[i] > 0.2) || (world.grazing && world.grazing[i] > 0.4)) return 'grazing';
  if ((world.treeKill && world.treeKill[i] > 0.1) || (world.browse && world.browse[i] > 0.6)) return 'animals';
  if (world.deadWood && world.deadWood[i] - S.dw[k] > 0.15) return 'wind'; // (fresh dead wood: trees just blown down, not old snags)
  if (seasonParams.enabled && seasonParams.yearKind === 'hot' && world.soil[i] < 0.4) return 'drought';
  const T = (world.vegTemp || world.temperature)[i], m = (world.soilAvg || world.soil)[i];
  if (Math.abs(T - S.T[k]) > 0.6 || Math.abs(m - S.m[k]) > 0.08) return 'climate';
  return 'succession';
}

function book(L, group, id, dir, cause, amt) {
  const g = (L[group] ||= {}), e = (g[id] ||= { gain: {}, loss: {} });
  e[dir][cause] = (e[dir][cause] || 0) + amt;
}

/** Take a reading and book the changes since the last one. Call it every so often. */
export function ledgerStep(world) {
  const N = world.N, n = N * N, K = SPECIES.length, H = world.height;
  const sea = world.meanSea !== undefined && world.meanSea > -999 ? world.meanSea : -1e9;
  const time = (seasonParams.year || 1) + (seasonParams.phase || 0);
  const fresh = !S || S.world !== world || S.N !== N;
  if (fresh) {
    const cells = [];
    for (let z = 1; z < N; z += STRIDE) for (let x = 1; x < N; x += STRIDE) cells.push(z * N + x);
    const c = cells.length;
    S = { world, N, cells: Int32Array.from(cells), biome: new Array(c).fill(null), cand: new Array(c).fill(null), candCause: new Array(c).fill(null), tree: new Float32Array(c * K), h: new Float32Array(c), T: new Float32Array(c), m: new Float32Array(c), dw: new Float32Array(c), lu: new Uint8Array(c), time, time0: time };
  }
  // (a map just opened is still settling: its climate, water and plants find their feet over the
  // first year, and none of that is anything affecting anything. For that first year the readings
  // only set the baseline.)
  if (time < S.time0) S.time0 = time;
  const warm = fresh || time - S.time0 < 1;
  const L = (world.changeLedger ||= {});
  // (the ledger fades, about 10% a year, so it shows what's been at work over the last decades)
  const dt = Math.max(0, Math.min(5, time - (L.time ?? time)));
  if (dt > 0) {
    const f = Math.pow(0.9, dt);
    for (const group of ['biome', 'tree']) for (const id of Object.keys(L[group] || {})) {
      const e = L[group][id];
      let left = 0;
      for (const dir of ['gain', 'loss']) for (const c of Object.keys(e[dir])) { e[dir][c] *= f; if (e[dir][c] < 1e-6) delete e[dir][c]; else left++; }
      if (!left) delete L[group][id];
    }
  }
  if (L.time !== undefined && time < L.time - 2) { L.biome = {}; L.tree = {}; } // (a jump back in time: a different map)
  L.time = time;
  let land = 0;
  for (let k = 0; k < S.cells.length; k++) if (H[S.cells[k]] >= sea) land++;
  const unit = 1 / Math.max(1, land);
  const sh = new Float32Array(K), LU = world.landUse;
  for (let k = 0; k < S.cells.length; k++) {
    const i = S.cells[k];
    const onLand = H[i] >= sea;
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
          if (S.biome[k]) book(L, 'biome', S.biome[k], 'loss', c, unit);
          if (b) book(L, 'biome', b, 'gain', c, unit);
          S.biome[k] = b; S.cand[k] = null; S.candCause[k] = null;
        } else { S.cand[k] = b; S.candCause[k] = why(); }
      } else { S.cand[k] = null; S.candCause[k] = null; }
      // (tree cover: measured against what was last booked, so small wobbles never add up)
      for (let j = 0; j < K; j++) {
        const now = sh[j] * w, was = S.tree[k * K + j], d = now - was;
        if (Math.abs(d) < 0.05) continue;
        book(L, 'tree', SPECIES[j].id, d > 0 ? 'gain' : 'loss', why(), Math.abs(d) * unit);
        S.tree[k * K + j] = now;
      }
    } else {
      S.biome[k] = b;
      for (let j = 0; j < K; j++) S.tree[k * K + j] = sh[j] * w;
    }
    // (the ground height a slide or washout is measured against follows slowly, like the climate)
    S.h[k] = warm ? H[i] : S.h[k] + (H[i] - S.h[k]) * Math.min(1, 0.3 * dt + 0.02);
    S.lu[k] = LU ? LU[i] : 0;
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
  const r = { cold: 0, warm: 0, dry: 0, wet: 0, ok: 0, land: 0 };
  for (let z = 1; z < N; z += 4) for (let x = 1; x < N; x += 4) {
    const i = z * N + x;
    if (H[i] < sea) continue;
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
