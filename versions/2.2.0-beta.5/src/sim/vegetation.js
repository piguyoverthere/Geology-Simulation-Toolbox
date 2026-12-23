// Vegetation cover and its feedback on erosion.
//
// world.vegetation holds a cover value per cell from 0 to 1:
//   0.0 – 0.33  barren   (bare soil/rock: erodes fastest)
//   0.33 – 0.66 grassland (roots bind the topsoil: medium erosion)
//   0.66 – 1.0  forest   (deep roots, leaf litter and canopy shield the ground: low erosion)
//
// Plants grow toward what the site can support. They like gentle slopes, water and moderate
// elevation. Flooding, burial by sediment and having the soil washed away all kill them off. This
// gives the classic feedback loop: bare ground erodes, and erosion keeps ground bare.
//
// Water: each cell keeps a soil-moisture store (world.soil) fed by the local climate, current
// rainfall and nearby rivers/lakes (the *riparian zone*, where the water table is high). Plants draw
// it down, forests most of all. Forests need moist soil, so when the supply drops (a spring is
// removed, rain stops, the climate dries), soil dries out and forests retreat to grassland, then
// grassland to bare ground. They hang on longest along rivers: the ribbon of trees along a desert river.
//
// Fresh volcanic ground: new lava is bare rock with no soil, so plants can't take hold until it
// weathers (lichens and mosses first, then grasses, and forest only much later). world.freshRock
// marks it (1 = just erupted) and fades as the rock breaks down, faster where it's moist. Ash
// weathers into fertile soil much sooner than solid lava does.
//
// Soil (world.humus, 0 = bare mineral ground, 1 = deep fertile soil) is built by plants: leaf
// litter, roots and the life they feed turn rock debris into soil. Forests build it about three
// times faster than grassland, at a rate that depends on the forest type. Erosion strips it,
// lava and ash bury it, and fire burns some of it off. Deep soil holds more water, lets plants
// regrow faster and protects the ground a little from erosion. Plant roots also pry apart fresh
// lava and ash, so recolonisation speeds up once pioneers (and nearby forest) get a foothold.
//
// Forest age (world.forestAge, 0 = young or none, 1 = old growth) builds up slowly while a spot
// stays forested and is lost quickly when the forest thins, burns or is buried. Old forest is more
// robust: deeper roots and a big soil store make it more drought-tolerant (it survives on drier
// soil and dies back more slowly), it shrugs off disturbance, holds steeper slopes, protects the
// ground from erosion better, resists fire, and builds soil a little faster.
//
// Cold (world.temperature, see sim/climate.js): below the tree-line temperature it is too cold for
// trees, so forest gives way to alpine grassland, which thins to bare rock where colder still.
// Since temperature also depends on sun exposure, shady slopes lose their trees lower down.
//
// Forests are communities, not individual cells: seeds spread from neighbouring trees and a canopy
// keeps its own ground moist and shaded. So whether a spot can hold forest is judged on its
// neighbourhood (averaged slope and moisture), and cover is pulled toward the local average. That
// grows continuous expanses with clean edges instead of a speckle of single-cell groves.

import { updateMesas } from './mesas.js';
import { createNoise2D, fbm } from '../core/noise.js';
import { boxBlur } from '../core/grid.js';
import { FOREST, FOREST_TYPES, forestTypeAt } from './forests.js';
import { climateParams, seasonParams, treeLineTemp, updateTemperature, updatePrecip, updateSnow, seasonalAt } from './climate.js';
import { updateForestComposition } from './species.js';
import { seedFactor } from './seedBank.js';
import { waterParams } from './water.js';
import { coastParams } from './coast.js';
import { civParams } from './civilization.js';
import { DRY } from './seaReach.js';

export const vegetationParams = {
  growth: 0.03,       // how fast cover moves toward the site's potential per step
  disturbance: 0.6,   // cover lost per unit of ground removed or buried
  forestShare: 0.75,  // forest can take the gentlest this-fraction of the land (relative to the map)
  forestSlopeMax: 1.2,  // …but never on stands steeper than this (rise/run, ≈ 50°; conifers a bit more)
  forestSlopeMin: 0.9,  // …and always allowed up to this (≈ 42°), however gentle the rest of the map is
  riparianReach: 4,   // how far (cells, roughly ×2) the wet zone extends from open water
  riparianBoost: 5,   // extra growth speed right beside water (1 + boost times the normal rate)
  standRadius: 6,     // neighbourhood (cells) used to judge whether a stand of forest fits
  spread: 0.45,       // how strongly cover is pulled toward its neighbours' average (seed spread)
  aridSoil: 0.32,     // soil moisture below this counts as arid (desert / mesa country)
  aridEdge: 0.2,      // …and below this as real desert or steppe, which forest keeps a grassland margin from
  grassBuffer: 10,    // forest keeps roughly 1–2× this many cells away from arid ground (grassland between)
  climate: 1,         // regional wetness multiplier (0 = desert, 1 = normal, 1.5 = rainforest)
  forestWater: 0.26,  // soil moisture a forest needs (drought-hardy species like pine take the driest)
  adapt: 0.003,       // how fast forests catch up with a changed climate per step (grass 4× faster)
  ageRate: 0.0012,    // forest maturity gained per step (≈ 830 steps from young to old growth)
  ageLoss: 0.03,      // maturity lost per step where cover drops below forest
  ashRecovery: 0.004, // how fast burnt ground recovers per step
  soilBuild: 0.004,      // soil formed per step under full plant cover (× forest type)
  forestSoilBoost: 3,    // forests build soil this many times faster than grassland
  soilDecay: 0.0015,     // bare soil slowly washes/blows away where nothing grows
  soilErosion: 1.5,      // soil lost per unit of ground eroded or buried
  lavaColonisers: 1,  // how readily lichens and mosses crust over new lava (and so break it down into soil); 0 = none
  weathering: 0.0009, // how fast fresh lava/ash breaks down into soil per step (×(0.4 + soil))
  anchor: 2.5,        // how much faster soil washes off a slope with no roots left to hold it
  succession: 1,      // how fast cleared ground climbs back up the ladder (1 = normal)
  krummholz: 1,
  fireAdapted: true, // fire-adapted trees: cones sealed until a fire opens them, so burns reseed thick and even-aged       // how far the belt of wind-stunted trees reaches below the tree line (0 = none)
  uptake: 0.2,        // how much full plant cover draws down soil moisture
  soilMemory: 0.04,   // how fast soil moisture moves toward its supply each step
};

/**
 * The world's grids on one small object of a fixed shape, refreshed once a step.
 *
 * A world carries about 170 fields, added over the life of a simulation, and reading one of them
 * is several times dearer than reading a field of a small, settled object. This step reads dozens
 * of them for every cell of the map, so most of its time was going on looking fields up rather
 * than on growing anything. (Grids the step creates or writes stay on the world.)
 */
let G = null;
let sedD = null; // (scratch: each step's change of height, for world.sedBase)
const G_KEYS = ['N', 'ashFall', 'barkBeetle', 'beachSalt', 'beachSand', 'beaverPond', 'browse', 'burnDepth', 'burnt', 'conifer', 'deadWood', 'degraded', 'drained', 'dune', 'evapSoil', 'fire', 'forestAge', 'forestSoilBuild', 'freshRock', 'fumarole', 'fungi', 'geoHeat', 'grazing', 'height', 'hotSpring', 'humus', 'ice', 'landUse', 'mangrove', 'meanSea', 'moisture', 'nearWater', 'oldField', 'paveScar', 'paved', 'peat', 'precip', 'prevHeight', 'regrow', 'roadSeed', 'rootRot', 'salmonN', 'sandy', 'seaLevel', 'seasonT', 'seedBank', 'soil', 'spray', 'surfaceBase', 'surfaceRock', 'surge', 'temperature', 'valley', 'vegTemp', 'vegetation', 'vzOpen', 'water'];
function cacheFields(world) {
  if (!G) { G = {}; for (const k of G_KEYS) G[k] = null; }
  for (let k = 0; k < G_KEYS.length; k++) G[G_KEYS[k]] = world[G_KEYS[k]];
  return G;
}

/** Build the climate moisture map and set soil water and vegetation straight to equilibrium. */
export function initVegetation(world, seed = 1) {
  const N = world.N;
  const noise = createNoise2D(seed * 31 + 5);
  if (!world.moisture) world.moisture = new Float32Array(N * N);
  world.moistureBase = null; // (a new map: its wet and dry country starts afresh, and drifts from there)
  if (!world.soil) world.soil = new Float32Array(N * N);
  world.humus.fill(0.3);
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      // Wet and dry regions (rain shadows, soil differences) give distinct biome patches
      const bias = world.moistureBias ? world.moistureBias[z * N + x] : 0; // e.g. a preset's rain shadow
      world.moisture[z * N + x] = Math.min(1, Math.max(0, 0.5 + bias + 1.15 * (world.moistureBias ? 0.5 : 1) * fbm(noise, x / 170, z / 170, 3)));
    }
  }
  updateNearWater(world);
  updateTemperature(world);
  world.vegTemp = Float32Array.from(world.temperature); // a new map starts adapted to its climate
  world.vegetation.fill(0);
  updatePrecip(world);
  // A few passes of soil ⇄ vegetation lets the plants' own water use and seed spread settle in
  for (let pass = 0; pass < 4; pass++) {
    cacheFields(world);
    for (let i = 0; i < N * N; i++) world.soil[i] = soilSupply(world, i);
    const f = neighbourhood(world);
    for (let i = 0; i < N * N; i++) world.vegetation[i] = potential(world, i, f);
    updateForestComposition(world); // which trees would grow here (conifers hold steeper ground)
    // Mature soils: deepest under long-standing forest
    for (let i = 0; i < N * N; i++) world.humus[i] = Math.min(1, 1.1 * world.vegetation[i] ** 1.5);
    // Existing forests start part-way mature; wetter, long-established stands are older
    for (let i = 0; i < N * N; i++) {
      world.forestAge[i] = world.vegetation[i] > 0.66 ? 0.3 + 0.55 * world.moisture[i] : 0;
    }
  }
  // Let the snowpack build to its seasonal state so a new map starts with realistic snow
  if (world.snow) world.snow.fill(0);
  updatePrecip(world);
  updateSnow(world, 250);
  updateForestComposition(world);
  world.prevHeight.set(world.height);
  world.dirty = true;
}

/**
 * The climate's own wet and dry country (world.moisture), drifting with the land. A map starts with
 * broad wet and dry regions; from there the moisture of each place moves, over years, toward what
 * the wind and the terrain actually bring it (world.precip): the slopes the wind climbs become wet
 * country, and the land behind a range dries out into a deep rain shadow. So a rain shadow isn't
 * painted on: it forms wherever a range stands across the wind, and if the land changes — a range
 * pushed up, a mountain blown away — the climate behind it follows within a few decades.
 * (world.moistureBase: the map's own underlying wetness, which it drifts around.)
 */
function driftMoisture(world) {
  const n = world.N * world.N, M = world.moisture, P = world.precip;
  if (!M || !P || M.length !== n || P.length !== n) return;
  let B = world.moistureBase;
  if (!B || B.length !== n) B = world.moistureBase = Float32Array.from(M);
  for (let i = 0; i < n; i++) {
    // (what the weather here would make of it: the rain shadow bites deep, the windward side soaks)
    const t = Math.max(0, Math.min(1, B[i] + 1.25 * (P[i] - 0.5)));
    M[i] += (t - M[i]) * 0.02;
  }
}

/** Soil moisture a cell would settle at: climate + rain + nearby water − what its plants use. */
function soilSupply(world, i) {
  const p = vegetationParams;
  const s = p.climate * G.moisture[i]
    + waterParams.rain * 8
    + 0.6 * G.nearWater[i]
    - p.uptake * G.vegetation[i]
    - 0.012 * Math.max(0, G.temperature[i] - 18) // heat dries the soil out faster
    + (G.precip ? 0.55 * (G.precip[i] - 0.5) : 0) // windward slopes wetter, rain shadows drier
    + (G.valley ? 0.28 * G.valley[i] : 0)     // valley bottoms collect water; ridges drain dry
    - (G.evapSoil ? 0.08 * (G.evapSoil[i] - 1) : 0); // sunny, bare ground dries out; shade keeps it damp
    + 0.15 * G.humus[i]; // deep, organic soil holds water like a sponge
  return s < 0 ? 0 : s > 1 ? 1 : s;
}

/** Per-cell slope plus neighbourhood averages of slope, soil moisture and plant cover. */
function neighbourhood(world) {
  const N = G.N, H = G.height, r = vegetationParams.standRadius;
  const slope = new Float32Array(N * N);
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const i = z * N + x;
      const gx = (H[x < N - 1 ? i + 1 : i] - H[x > 0 ? i - 1 : i]) * 0.5;
      const gz = (H[z < N - 1 ? i + N : i] - H[z > 0 ? i - N : i]) * 0.5;
      slope[i] = Math.sqrt(gx * gx + gz * gz);
    }
  }
  const standSlope = boxBlur(slope, N, r);
  world.standSlope = standSlope; // also used by the renderer to split desert (flat) from mesa (steep)
  // How much arid ground lies nearby. Forest needs a margin of grassland between it and the
  // desert: the moisture gradient at a dry edge is too steep and windblown for a closed canopy.
  const arid = new Float32Array(N * N);
  // (only real desert and steppe: drier forest soil, around the arid line, is not a desert edge,
  // and counting it threw grassland margins round every drier patch of ordinary forest)
  for (let i = 0; i < N * N; i++) arid[i] = G.soil[i] < (vegetationParams.aridEdge ?? 0.2) ? 1 : 0;
  const nearArid = boxBlur(boxBlur(arid, N, vegetationParams.grassBuffer), N, vegetationParams.grassBuffer);
  // "Gentle" is relative to this landscape: the slope below which `forestShare` of the land lies
  // (estimated from a fixed sample of cells so it's cheap and stable from step to step)
  // Only land moist enough for trees counts: a big flat desert elsewhere on the map shouldn't make
  // the forested hills look steep by comparison
  const sample = [];
  for (let k = 0; k < 4096; k++) {
    const i = (k * 2654435761) % (N * N) >>> 0;
    if (G.soil[i] >= vegetationParams.aridSoil) sample.push(standSlope[i]);
  }
  if (sample.length < 200) for (let k = 0; k < 4096; k++) sample.push(standSlope[(k * 2654435761) % (N * N) >>> 0]);
  sample.sort((a, b) => a - b);
  const p = vegetationParams;
  const gentle = Math.max(p.forestSlopeMin, Math.min(p.forestSlopeMax, sample[Math.floor(p.forestShare * (sample.length - 1))]));
  world.gentleSlope = gentle; // renderer: dry ground gentler than this can gather dunes
  updateMesas(world); // (which dry, steep ground is mesa and which badlands: sim/mesas.js)
  return {
    slope,
    gentle,
    standSlope,
    nearArid,
    standSoil: boxBlur(G.soil, N, r),
    standCover: boxBlur(G.vegetation, N, 2),
    forestSeed: forestSeedRain(world, N),
  };
}

/**
 * Seed rain from nearby forest: how many tree seeds reach each spot, from forest within a few cells
 * (healthy forest, full of seedlings and seed trees, sends far more). Open ground next to healthy
 * forest fills in with trees quickly; plains far from any forest only slowly.
 */
function forestSeedRain(world, N) {
  const n = N * N, V = world.vegetation, FH = world.forestHealth, src = new Float32Array(n);
  // (any forest sheds seed; a healthy one, full of seed trees, sheds more)
  for (let i = 0; i < n; i++) src[i] = smoothstep(0.62, 0.85, V[i]) * (0.5 + 0.5 * (FH ? FH[i] : 0.7));
  // Heavy seed falls close (a few cells); the light seed of the pioneers (birch, aspen, willow,
  // pine), carried on the wind and by birds, reaches well out over open country, so grassland
  // within a dozen cells or so of a forest is seeded too, more thinly
  // (birds and wind carry them a long way: open country a couple of dozen cells out still gets some)
  const near = boxBlur(src, N, 5), far = boxBlur(src, N, 20);
  for (let i = 0; i < n; i++) near[i] = Math.max(near[i], 0.8 * far[i]);
  return near;
}

/** The cover a cell can support (0..1), given the neighbourhood fields `f`. */
/**
 * Succession. Ground stripped bare — by fire, flood, a landslide, a glacier pulling back, an axe —
 * does not come back as forest. It climbs a ladder, and each rung has to build the soil and the
 * shelter the next one needs:
 *
 *   first season   annual weeds — fireweed, thistles, whatever the seed rain brings, up in weeks
 *                  and gone by autumn, holding nothing
 *   a few years    perennial herbs and grasses, a sward of roots in the top few centimetres
 *   5 years        heather and the other dwarf shrubs: woody, low, slow, acid litter
 *   12 years       brush down in the lowlands (willow, bramble, hazel, gorse, young broadleaves);
 *                  up high, where wind and cold keep anything tall down, mats of dwarf shrubs
 *                  instead — dwarf willow, crowberry, juniper lying flat along the ground
 *   22 years       pioneer woodland: light-seeded, sun-loving trees (birch, aspen, alder, pine)
 *                  come up through the brush as an open young wood (near the tree line, clumps of
 *                  trees in meadow: subalpine parkland)
 *   35 years       the pole stage: a dense, dark, even-aged thicket of young trees all one height,
 *                  thinning itself as it grows, the shade-tolerant trees coming up beneath
 *   60 years       mature forest, where the site can hold one at all
 *
 * The rungs are a ceiling on cover, not a floor: a dry or steep or cold site stops wherever its own
 * limits stop it, and open country that has been open for ages is not climbing anything.
 */
const STEPS_PER_YEAR = 3.3; // (how fast the ladder climbs with Seasons off, which has no calendar)
/** The ladder, in years since the ground was last bare, with the most cover each rung can carry. */
export const SUCCESSION = [
  { id: 'weeds', year: 0, cap: 0.34, label: 'Annual weeds' },
  { id: 'perennial', year: 1.5, cap: 0.50, label: 'Perennial herbs' },
  { id: 'heath', year: 5, cap: 0.56, label: 'Heather' },
  { id: 'brush', year: 12, cap: 0.62, label: 'Brush' },
  { id: 'pioneer', year: 22, cap: 0.70, label: 'Pioneer woodland' },
  { id: 'pole', year: 35, cap: 0.84, label: 'Young forest (pole stage)' },
  { id: 'forest', year: 60, cap: 1, label: 'Forest' },
];
/** A rung holds its own ceiling most of its span, then gives way to the next over the last third. */
const HANDOVER = 0.65;
/** Years since cell i was last stripped bare (a big number where it never was). */
export function successionYears(world, i) {
  return world.sinceBare ? world.sinceBare[i] : 999;
}
/**
 * How much of a year has gone by since the last vegetation step. With Seasons on it comes off the
 * calendar, so the ladder keeps step with the years you watch going past however fast you run them;
 * with Seasons off there is no calendar, so it runs at a fixed rate per step.
 */
function yearsSinceLastStep(world) {
  if (!seasonParams.enabled) { world.vegDate = undefined; return 1 / STEPS_PER_YEAR; }
  const now = (seasonParams.year || 1) + (seasonParams.phase || 0);
  const was = world.vegDate;
  world.vegDate = now;
  if (was === undefined) return 1 / STEPS_PER_YEAR;
  return Math.max(0, Math.min(5, now - was)); // (a pause or a jump in time doesn't age it by centuries)
}
/** The most cover the ladder lets cell i carry yet (1 once it is old enough for forest). */
export function successionCap(world, i) {
  const yr = successionYears(world, i);
  if (yr >= SUCCESSION[SUCCESSION.length - 1].year) return 1;
  let cap = SUCCESSION[0].cap;
  for (let k = 1; k < SUCCESSION.length; k++) {
    const a = SUCCESSION[k - 1], b = SUCCESSION[k];
    cap = a.cap + (b.cap - a.cap) * smoothstep(a.year + HANDOVER * (b.year - a.year), b.year, yr);
    if (yr < b.year) break;
  }
  return Math.min(1, cap);
}
/** Which rung cell i is on (an index into SUCCESSION), or -1 where the ladder isn't holding it back. */
export function successionStage(world, i) {
  const v = world.vegetation[i];
  const cap = successionCap(world, i);
  // (closed canopy is forest, whatever the clock says; so is ground the ladder has let go of, and
  // ground held back by its own site rather than by its age)
  if (cap > 0.97 || v < 0.12 || v < cap * 0.55) return -1;
  if (!world.capped || !world.capped[i]) return -1; // (the site's own limits hold it here, not its age)
  const yr = successionYears(world, i);
  let k = 0;
  while (k + 1 < SUCCESSION.length && yr >= SUCCESSION[k + 1].year) k++;
  // (a closed canopy is forest, unless it's the young woodland rungs, which are closed canopies)
  if (v > 0.66 && SUCCESSION[k].cap <= 0.66) return -1;
  return k;
}

/**
 * How exposed cell i is to the wind: 1 on a bare crest or a ridge in the teeth of the gales, 0 deep
 * in a sheltered gully. What decides whether the trees at the tree line stand up or lie down.
 */
export function exposure(world, i) {
  const wind = world.wind ? Math.min(1.5, world.wind[i]) / 1.5 : 0.5;
  const valley = world.valley ? world.valley[i] : 0;
  const N = world.N, H = world.height;
  const x = i % N, z = (i / N) | 0;
  let convex = 0;
  if (x > 0 && z > 0 && x < N - 1 && z < N - 1) {
    convex = H[i] - (H[i - 1] + H[i + 1] + H[i - N] + H[i + N]) * 0.25; // + on a crest, − in a hollow
  }
  const crest = smoothstep(-0.05, 0.35, convex);
  return Math.max(0, Math.min(1, (0.25 + 0.75 * wind) * (0.35 + 0.65 * crest) * (1 - 0.75 * valley)));
}

function potential(world, i, f, dbg = null) {
  const h = G.height[i];
  if (h < G.seaLevel && !DRY[i]) return G.mangrove && G.mangrove[i] > 0 ? 0.92 * G.mangrove[i] : 0;
  const p = vegetationParams;
  const slope = f.slope[i];

  // Blend this cell's soil with its neighbourhood's: a stand shares (and shades) its water
  const soil = 0.4 * G.soil[i] + 0.6 * f.standSoil[i];
  const age = G.forestAge[i];
  // Trees cling to slopes up to ~45° and beyond (only cliffs stay bare)
  const steep = 1 - 0.85 * smoothstep(1.0, 2.4, slope);
  // Above the tree line plants get sparser, down to bare ground at the top of the alpine band
  // Too cold above the tree line: plants thin out to bare ground as it gets colder still
  // Fir (subalpine fir, mountain hemlock) is the hardiest tree of the mountains: where it's moist
  // enough for fir, closed forest climbs ~2.5 °C colder (about 6 units higher) than elsewhere
  // The tree line is ragged, not a contour: it pushes up in tongues and drops back in bays
  // (seed years, avalanche paths, old fires, soil), climbs higher in sheltered gullies and stops
  // lower on wind-blasted ridges and crests
  const valley = G.valley ? G.valley[i] : 0;
  const tl = treeLineTemp() - 2.5 * smoothstep(0.3, 0.5, soil)
    - 2.4 * treeLinePatch(world, i) - 1.6 * valley;
  const T = (G.vegTemp || G.temperature)[i];
  const alpine = 1 - 0.95 * smoothstep(tl, tl - 7, T);
  // Lakes drown plants; shallow floodwater on a floodplain does not
  // (and nothing grows on glacier ice)
  const drowned = (1 - smoothstep(1, 3, G.water[i])) * (G.ice ? 1 - smoothstep(0.05, 0.4, G.ice[i]) : 1);
  // Drought-hardy trees (pine, juniper) still form open woodland on dry-ish ground in temperate
  // climates, so cover there is higher than soil moisture alone would allow
  const dryWood = 0.36 * smoothstep(0.13, 0.3, soil) * (1 - smoothstep(0.45, 0.6, soil)) * smoothstep(-2, 2, T) * (1 - smoothstep(22, 26, T));
  // Pine is far more drought-resistant than other trees (deep taproots, needles that lose little
  // water): in temperate climates it holds open woodland down to quite dry soil, where everything
  // else is steppe. pineDry is how well this spot suits that dry pine woodland.
  const pineDry = smoothstep(0.06, 0.2, soil) * (1 - smoothstep(0.45, 0.6, soil)) * smoothstep(-2, 2, T) * (1 - smoothstep(22, 26, T));
  // Cover rises quickly with water and then levels off: once the soil is moderately moist, more
  // water doesn't make a site much greener (so forests cover a broad range of wetness, and you don't
  // need to flood the lowlands to get trees onto drier mountain slopes)
  // (trees reach deeper than grass and shade their own ground, so cover holds up as the soil dries:
  // a stand thins in a drought rather than giving way to grassland at the first dry year)
  const wet = smoothstep(0.08, 0.46, soil);
  let v = Math.max(0.08 + 0.95 * wet + 0.4 * dryWood, 0.74 * pineDry) * steep * alpine * drowned;
  // Shifting dune sand holds only sparse dune grass until shore pine stabilises it
  if (G.dune && G.dune[i] > 0) v *= 1 - 0.45 * G.dune[i];
  // Seed spread: pulled toward the neighbours' cover, so groves fill in and merge
  v += (f.standCover[i] - v) * p.spread * steep * drowned;

  // Forest (cover above ~0.6) needs all three, judged over the whole stand: gentle ground for deep
  // soil, enough water, and to be below the tree line. Otherwise the site tops out as grassland.
  // Conifer stands (fir especially) hold steeper ground than broadleaf ones
  const steepOk = f.gentle * (1 + 0.45 * (G.conifer ? G.conifer[i] : 0));
  const forestOk = (1 - smoothstep(steepOk * 0.85, steepOk * 1.1, f.standSlope[i]))
    // Old forest's deep roots reach water young trees can't, so it survives on drier ground
    * Math.max(smoothstep(p.forestWater - 0.17 - 0.16 * age, p.forestWater + 0.05 - 0.16 * age, soil), pineDry)
    * smoothstep(tl - 1.5, tl + 1.5, T) // closed forest thins out over a band at the tree line
    // (drought-hardy pine woodland is the exception: it runs right up to the steppe)
    * (1 - smoothstep(0.05, 0.3, f.nearArid[i]) * (1 - 0.9 * pineDry));
  if (dbg) Object.assign(dbg, { soil, wet, steep, alpine, drowned, beforeForestCap: v, gentle: f.gentle, standSlope: f.standSlope[i],
    slopeOk: 1 - smoothstep(steepOk * 0.85, steepOk * 1.1, f.standSlope[i]),
    waterOk: Math.max(smoothstep(p.forestWater - 0.17 - 0.16 * age, p.forestWater + 0.05 - 0.16 * age, soil), pineDry),
    treeLineOk: smoothstep(tl - 1.5, tl + 1.5, T), nearArid: f.nearArid[i], aridOk: 1 - smoothstep(0.05, 0.3, f.nearArid[i]) * (1 - 0.9 * pineDry), forestOk });
  v = Math.min(v, 0.58 + 0.42 * forestOk);
  // Mangrove forest stands in the tide where nothing else survives
  if (G.mangrove && G.mangrove[i] > 0) v = Math.max(v, 0.92 * G.mangrove[i]);
  return Math.max(0, Math.min(1, v));
}

/** Update soil water, then grow/decay vegetation one step. */
/** (debugging) What limits the cover cell i can carry: the site potential and its parts. */
export function debugPotential(world, i) {
  cacheFields(world);
  const dbg = {};
  dbg.potential = potential(world, i, neighbourhood(world), dbg);
  return dbg;
}

export function vegetationStep(world, part = 'all') {
  cacheFields(world); // (the grids, gathered once: see cacheFields)
  const V = G.vegetation, H = G.height, P = G.prevHeight, S = G.soil;
  if (!V || !S || !H) return; // (a world still being built or loaded: nothing to grow yet)
  const p = vegetationParams;
  // (the main loop runs the two halves, the climate the plants feel and the growing itself, on
  // frames of their own, so no one frame carries both and the view doesn't hitch every tenth frame)
  if (part !== 'grow') {
    updateNearWater(world);
    updateTemperature(world);
    updatePrecip(world);
    driftMoisture(world);
    updateSnow(world, 1, true);
    adaptTemperature(world);
    if (part === 'climate') return;
  }
  cacheFields(world); // again: the climate steps above may have just made their grids
  const VT = G.vegTemp;
  // With seasons on, plants grow in the warm season and rest in the cold
  const st = G.seasonT || 0, seasonal = seasonParams.enabled;
  const W = G.nearWater, F = G.freshRock, SO = G.humus;
  for (let i = 0; i < V.length; i++) S[i] += (soilSupply(world, i) - S[i]) * p.soilMemory;
  const f = neighbourhood(world);
  if (!world.forestHealth || world.forestHealth.length !== V.length) world.forestHealth = new Float32Array(V.length).fill(0.8);
  if (!world.treeDensity || world.treeDensity.length !== V.length) world.treeDensity = new Float32Array(V.length);
  // Steps since the ground was last stripped bare: the rung of the succession ladder it is on.
  // Ground that is already grown starts where its cover says it is, so standing forest on a map
  // made before any of this doesn't suddenly find itself back at the bottom of the ladder.
  if (!world.sinceBare || world.sinceBare.length !== V.length) {
    world.sinceBare = new Float32Array(V.length);
    for (let i = 0; i < V.length; i++) {
      const v0 = V[i];
      world.sinceBare[i] = v0 > 0.66 ? 400 : v0 > 0.52 ? 80 : v0 > 0.34 ? 14 : v0 > 0.15 ? 7 : 0; // years (brush, heather…)
    }
  }
  // Krummholz: the wind-stunted trees of the tree line, and the treeless alpine meadow above and
  // on the glacier's leavings. Both are cover with no forest in it.
  if (!world.krummholz || world.krummholz.length !== V.length) world.krummholz = new Float32Array(V.length);
  // Is the ladder what is holding this cell back, or its own site? Dry scrub that will never be
  // anything else isn't "heather on its way to forest", and shouldn't be shown as it.
  if (!world.capped || world.capped.length !== V.length) world.capped = new Uint8Array(V.length);
  if (!world.alpine || world.alpine.length !== V.length) world.alpine = new Float32Array(V.length);
  // Invasive weedland (Civilization: Invasive weeds): exotic annual weeds and grasses escape from
  // the fields, roadsides and towns onto any ground that has been stripped bare nearby, and spread
  // on from there. Once in they hold the ground: they hold the ladder on its bottom rung and keep
  // the native meadow from coming in, until trees (native or the invasive pine) seed in and shade
  // them out. With no trees anywhere near, invaded ground can stay weedland indefinitely.
  const invOn = !!civParams.invasiveWeeds;
  if (invOn && (!world.invWeed || world.invWeed.length !== V.length)) world.invWeed = new Float32Array(V.length);
  const IW = world.invWeed || null, LU = G.landUse, RSEED = G.roadSeed, OF = G.oldField, NN = G.N;
  if (!world.riparian || world.riparian.length !== V.length) world.riparian = new Float32Array(V.length);
  const RIP = world.riparian, RIVIN = world.riverInflow, FLOW = world.flowAvg;
  // Hillside seeps: on a saturated slope the water running down through and over the soil (too
  // thin to see at the map's scale) keeps a line of ground wet, and the trees that like wet feet
  // follow it down the hill, just as they follow a stream (world.seep)
  if (!world.seep || world.seep.length !== V.length) world.seep = new Float32Array(V.length);
  const SEEP = world.seep;
  // Snags and nurse logs: dead trees stand for some years as snags (world.deadWood), then fall and
  // lie as logs (world.logs) that rot for decades. A rotting log holds water and moss, and in wet,
  // cool forest that is where the seedlings come up: regrowth runs faster where logs lie.
  if (!world.logs || world.logs.length !== V.length) world.logs = new Float32Array(V.length);
  const LOGS = world.logs;
  // Fire-adapted trees: some pines keep their seed sealed in their cones until a fire opens them,
  // so a burnt stand of them seeds itself thickly at once. world.fireSeed is how much of that seed
  // a burn has released (set where fire takes such a stand; sim/species.js says which kinds).
  const FSEED = p.fireAdapted !== false ? world.fireSeed || null : null;
  const SB = world.sinceBare, KR = world.krummholz, AL = world.alpine, TILL = world.till, CAP = world.capped;
  // Loose ground (world.looseSoil): raw gravel, sand and silt freshly laid down — river bars and
  // floodplain spreads, alluvial fans, landslide runouts, the till and outwash of a glacier, volcanic
  // ash. It drains at once and holds no humus, so it grows an open outwash meadow of grasses,
  // fireweed, lupine and mountain avens, not forest, until roots and litter weather it into soil
  // over a century or two. And world.meadowAge: how many years a cell has been left as grassland,
  // which ages into perennial meadow (deep-rooted bunchgrasses and wildflowers) after a few decades.
  if (!world.looseSoil || world.looseSoil.length !== V.length) world.looseSoil = new Float32Array(V.length);
  if (!world.meadowAge || world.meadowAge.length !== V.length) world.meadowAge = new Float32Array(V.length);
  const dYear = yearsSinceLastStep(world); // (how far the ladder climbs this step)
  // (years simulated, in either mode: what "the last N years" in What's affecting it counts back over)
  world.simYears = (world.simYears || 0) + dYear;
  const LOOSE = world.looseSoil, MAGE = world.meadowAge, ASH = G.ashFall;
  // (how thick the loose stuff is: the height above world.sedBase, a floor that drops at once to
  // wherever the ground is scoured down to, rides up and down with broad uplift and subsidence, and
  // rises only slowly under fresh deposits as they settle and weather into soil (a century or two).
  // So churn in a stream bed, scoured and refilled step after step, doesn't count; a fan, a bar
  // or a landslide runout a metre thick does.)
  if (!world.sedBase || world.sedBase.length !== V.length) world.sedBase = Float32Array.from(H);
  const SBASE = world.sedBase;
  {
    if (!sedD || sedD.length !== V.length) sedD = new Float32Array(V.length);
    for (let i = 0; i < V.length; i++) sedD[i] = H[i] - P[i];
    const broad = boxBlur(sedD, G.N, 6);
    const settle = Math.min(1, 0.008 * dYear);
    for (let i = 0; i < V.length; i++) {
      let b = SBASE[i] + broad[i];
      if (b > H[i]) b = H[i];
      SBASE[i] = b + (H[i] - b) * settle;
    }
  }
  // Seawater: land the sea has flooded (below mean sea level) or that the high tide reaches is
  // salted. Ordinary trees and shrubs can't take salt in their roots and die within a season or
  // two (the "ghost forests" left where the land sinks or the sea rises); only mangroves, and swamp
  // forest in the brackish tidal fringe, survive. The tidal fringe still holds salt marsh grasses.
  const meanSea = G.meanSea, seaOn = meanSea !== undefined && meanSea > -999;
  const highTide = seaOn ? meanSea + 0.5 * coastParams.tideRange : -Infinity;
  if (!world.swampy || world.swampy.length !== V.length) world.swampy = new Uint8Array(V.length);
  const SW = world.swampy;
  for (let i = 0; i < V.length; i++) {

    // Burning cells don't regrow; burnt ground recovers slowly while plants creep back
    if (G.fire[i] > 0) continue;
    const burnt = G.burnt[i];
    // Slow creep is tolerated; only real scouring or burial damages plants
    const change = Math.max(0, Math.abs(H[i] - P[i]) - 0.05);
    const age = G.forestAge[i];
    let v = V[i] - change * p.disturbance * (1 - 0.6 * age); // old stands shrug off disturbance
    let target = potential(world, i, f);
    // The succession ladder: cleared ground comes back as weeds, then perennials, then heather,
    // then brush (or dwarf mats high up), and only then forest
    const cap = successionCap(world, i);
    CAP[i] = cap < 1 && target > cap + 0.03 ? 1 : 0;
    if (cap < 1) target = Math.min(target, cap);
    // Krummholz — the stunted, wind-flagged trees of the tree line. In the belt below and above it
    // the trees are there, but the wind shears off every shoot that climbs above the winter snow,
    // so they grow outward instead of upward: knee-high thickets, flagged downwind, centuries old.
    // The more exposed the ground, the lower the belt reaches; in a sheltered gully forest runs
    // straight through it.
    const tlHere = treeLineTemp();
    const expo = exposure(world, i);
    const kr = p.krummholz <= 0 ? 0
      : smoothstep(tlHere + 4.5 * p.krummholz * (0.4 + 0.6 * expo), tlHere - 1.5, VT[i]) * (0.25 + 0.75 * expo);
    if (kr > 0.02) {
      // Stunted trees never close into forest and never become tall old growth
      target = Math.min(target, 0.72 - 0.16 * kr);
      KR[i] = kr * smoothstep(0.12, 0.45, v);
    } else KR[i] = 0;
    // Glacial outwash and moraine: raw stony gravel the ice left, no soil in it and no water held
    // in it. Herbs and grasses can live on it — alpine meadow, dwarf willow in the hollows — but
    // trees cannot root in it for a very long time.
    const till = TILL ? TILL[i] : 0;
    if (till > 0.03) target = Math.min(target, 0.66 - 0.3 * till);
    AL[i] = Math.min(1, Math.max(till * 1.4, kr * 0.3) * smoothstep(0.1, 0.4, v) * smoothstep(tlHere + 7, tlHere, VT[i]));
    // (land degraded by overgrazing, sim/civilization.js: little grows back until it recovers)
    if (G.degraded) target *= 1 - 0.85 * G.degraded[i];
    // Loose ground: built up where the ground has just been raised by something laid on it (and
    // from till and ash); trees find little to hold to in it or water to drink, so it stays meadow
    // (deposits on gentle ground only: on a steep slope what piles up is scree, not a fan or an outwash flat)
    const NN2 = G.N, xi = i % NN2;
    const sl = xi > 0 && xi < NN2 - 1 && i >= NN2 && i < V.length - NN2 ? (Math.abs(H[i + 1] - H[i - 1]) + Math.abs(H[i + NN2] - H[i - NN2])) * 0.25 : 1;
    const gentle = 1 - smoothstep(0.15, 0.4, sl);
    const ls = (LOOSE[i] = Math.min(1, Math.max(gentle * smoothstep(0.25, 1.0, H[i] - SBASE[i]), (TILL ? TILL[i] : 0) * 0.9, ASH ? Math.min(0.8, ASH[i] * 0.6) : 0)));
    if (ls > 0.25) target = Math.min(target, 0.66 - 0.12 * ls);
    // Salt: 0 dry land, 1 tidal fringe, 2 under the sea
    const salt = (H[i] < highTide && !DRY[i]) ? ((H[i] < meanSea && !DRY[i]) ? 2 : 1) : 0;
    // (a swamp remembers it was one, so it keeps its tolerance once the sea comes in)
    if (salt === 0) SW[i] = v > 0.5 && forestTypeAt(world, i) === FOREST.swamp ? 1 : 0;
    const mang = G.mangrove ? G.mangrove[i] : 0;
    let saltKill = false;
    if (salt > 0) {
      const swampOK = SW[i] && (salt === 1 || (H[i] > meanSea - 0.4 || DRY[i])); // brackish fringe, shallow flooding
      // (the tide scours the ground between the tide lines bare: only mangroves and swamp forest
      // hold on; grass and shrubs are stripped away)
      const tolerated = Math.max(0.92 * mang, swampOK ? 0.8 : 0);
      target = salt === 2 ? tolerated : Math.min(target, tolerated);
      saltKill = v > target;
    } else if (seaOn) {
      // Just above high tide, storm surges and storm waves wash over the ground every so often:
      // grass and low scrub only, no forest down to the waterline
      const surgeTop = highTide + 1.2 + Math.max(0, G.surge || 0);
      if ((H[i] < surgeTop && !DRY[i]) && mang < 0.2) {
        target = Math.min(target, 0.35 + 0.3 * smoothstep(highTide, surgeTop, H[i]));
        if (v > target + 0.05) saltKill = true; // (salt-water floods kill even old trees)
      }
      // Salt spray and sea wind thin and stunt the forest behind exposed shores, and loose, dry
      // sand holds little: sparser cover there (the coastal specialists are what grows)
      const sp = G.spray ? G.spray[i] : 0, sd = G.sandy ? G.sandy[i] : 0;
      target *= (1 - 0.45 * sp) * (1 - 0.35 * sd);
      // (grassland the sea once covered: sand, and only slowly dune grass and then turf again)
      const bs = G.beachSand ? G.beachSand[i] : 0;
      if (bs > 0) target = Math.min(target, 0.06 + 0.6 * (1 - bs) * (1 - (G.beachSalt ? G.beachSalt[i] : 0)));
    }
    // Riparian corridors: a stream keeps the ground beside it wet whatever the climate, so even
    // through grassland and desert a strip of willow, alder and cottonwood follows the water.
    // (only where the stream actually runs, and warm enough for trees; the strip's own species,
    // alder and willow, are favoured there by sim/species.js)
    {
      let rip = smoothstep(0.45, 0.85, W[i]) * (RIVIN && RIVIN[i] > 0 ? 1 : 0.6 * smoothstep(0.7, 1, W[i]));
      const NS = G.N, xs = i % NS;
      if (FLOW && xs > 0 && xs < NS - 1 && i >= NS && i < V.length - NS) {
        const fall = Math.max(H[i] - H[i - 1], H[i] - H[i + 1], H[i] - H[i - NS], H[i] - H[i + NS]);
        const seep = smoothstep(0.6, 0.9, G.moisture ? G.moisture[i] : W[i]) * smoothstep(0.005, 0.05, FLOW[i]) * smoothstep(0.03, 0.2, fall);
        SEEP[i] = seep;
        rip = Math.max(rip, 0.8 * seep);
      }
      if (RIP) RIP[i] = rip * (VT[i] > treeLineTemp() + 1 ? 1 : 0);
      if (RIP && RIP[i] > 0.2 && salt === 0 && !(G.landUse && G.landUse[i])) target = Math.max(target, Math.min(0.78, 0.55 + 0.25 * RIP[i]));
    }
    // (a peat bog: sour, waterlogged moss with dwarf shrubs and a few stunted trees, never forest;
    // drained, heath shrubland until the peat has rotted away)
    if (G.peat && G.peat[i] > 0.2 && (G.peat[i] > 0.8 || (G.drained && G.drained[i]))) target = Math.min(target, 0.6);
    // An avalanche track: snow runs down it most winters, snapping anything that grows tall. Alder,
    // willow and the like bend under it and spring back, so the track is shrubs, not forest.
    if (world.avalanche && world.avalanche[i] > 0.12) target = Math.min(target, 0.62 - 0.1 * Math.min(1, world.avalanche[i]));
    // A drained beaver pond: a flat, wet meadow of grasses and sedges on the silt, which the trees
    // take decades to win back (waterlogged, and the grass sod keeps their seedlings out)
    if (G.beaverPond && G.beaverPond[i] > 0.15 && G.water[i] < 0.15) target = Math.min(target, 0.62 - 0.1 * G.beaverPond[i]);
    // (volcanic zones, sim/vzones.js: nothing grows in a scalding pool or on a sulfur vent, and the
    // steaming ground around them carries only sparse, hardy cover: the pines that tolerate it)
    if (G.hotSpring && (G.hotSpring[i] > 0 || (G.fumarole && G.fumarole[i] > 0))) target = Math.min(target, 0.03);
    else if (G.geoHeat && G.geoHeat[i] > 0.6) target = Math.min(target, 0.85 - (G.geoHeat[i] - 0.6) * 1.6);
    // (round a hydrothermal area: open country only, grass, shrubs and scattered trees)
    if (G.vzOpen && G.vzOpen[i] > 0) target = Math.min(target, 1 - 0.55 * G.vzOpen[i]);
    // Regrowth is faster near water and on deep soil; dieback (drought, cold) is slowed by forest
    // age, since mature trees ride out bad years on their reserves
    // (and slower in the cold: a short growing season)
    // Towns, roads and farms (sim/civilization.js): nothing grows on pavement; fields hold crops
    // and grass, never forest
    if (G.landUse && G.landUse[i]) {
      if (G.paved[i] > 0.3) { target = 0; v = Math.min(v, 1 - G.paved[i]); }
      else if (G.landUse[i] === 1) target = Math.min(target, 0.45);
      else if (G.landUse[i] === 16) target = 0.35; // (an estate's lawns and gardens: mown and watered)
      // (timber plantations: planted and tended, they grow back to full forest wherever trees can)
      // (in dry country, a watered and tended woodlot still grows, if less well)
      else if (G.landUse[i] === 10) target = Math.max(target, target > 0.45 ? 0.85 : 0.75);
    }
    // Grazing and browsing (sim/ecology.js): deer nip off seedlings and young trees, holding
    // meadows open and keeping cleared ground from growing back into forest
    const browse = G.browse ? Math.min(1, G.browse[i]) : 0;
    // (root rot: while a stand is infected its trees keep dying, so it can't close up again)
    const rotted = G.rootRot ? G.rootRot[i] : 0;
    if (rotted > 0.1) target *= 1 - 0.25 * Math.min(1, rotted);
    // (bark beetles: the conifers keep dying while the outbreak lasts, sim/dynamics.js)
    const beetled = G.barkBeetle ? G.barkBeetle[i] : 0;
    if (beetled > 0.2 && G.conifer) target *= 1 - 0.35 * Math.min(1, beetled) * G.conifer[i];
    if (browse > 0.02 && salt === 0) target = Math.max(Math.min(target, 0.5), target - 0.3 * browse * (1 - age));
    // (salmon carcasses fertilise the banks of salmon rivers: plants there grow faster)
    const salmonFed = G.salmonN ? G.salmonN[i] : 0;
    // (mycorrhizal fungi feed the trees' roots: young forest grows back faster where they're rich)
    const fungal = G.fungi ? 0.8 + 0.5 * G.fungi[i] : 1;
    let rate = target > v
      ? p.growth * fungal * (1 + p.riparianBoost * W[i] + 1.5 * salmonFed) * (0.5 + SO[i]) * (0.25 + 0.75 * smoothstep(-2, 12, VT[i]))
        * (seasonal ? 0.3 + 1.1 * smoothstep(0, 10, G.temperature[i] + seasonalAt(world, i, st)) : 1)
      // (dieback: established forest holds on, its trees riding out bad years on their reserves
      // and the canopy keeping its own ground cool and damp; old growth barely gives at all)
      : p.growth * (1 - 0.8 * age) * (v > 0.62 ? 0.55 : 1);
    // (bare ground is colonised only as fast as there's seed for it: its seed bank, sim/seedBank.js)
    if (target > v && G.seedBank) rate *= seedFactor(world, i);
    // Ground a pavement was torn off or broke up on (sim/civilization.js breakLot): packed hard and
    // scraped of its soil, it takes decades to grow anything much again
    if (G.paveScar && G.paveScar[i] > 0) {
      const sc = G.paveScar[i];
      target *= 1 - 0.85 * sc; if (target > v) rate *= 1 - 0.75 * sc;
      G.paveScar[i] = sc < 0.005 ? 0 : Math.max(0, sc - dYear / 60);
    }
    if (burnt > 0) {
      if (target > v) rate *= 1 - 0.6 * burnt;
      // (a deep burn scar, where the soil itself went: the ash and char stay bare far longer)
      const bd = G.burnDepth ? G.burnDepth[i] : 0;
      G.burnt[i] = Math.max(0, burnt - p.ashRecovery * (1 + 2 * SO[i]) * (1 - 0.8 * bd));
    }
    // Deep burn scars hold the forest back for years: no soil, no seed and no fungi left
    if (G.burnDepth && G.burnDepth[i] > 0.02) {
      const bd = G.burnDepth[i];
      target = Math.min(target, 1 - 0.75 * bd);
      if (target > v) rate *= 1 - 0.7 * bd;
    }
    const fresh = F[i];
    if (fresh > 0) {
      // Bare new rock can only hold sparse pioneers, and colonisation is slow until soil forms
      const exposed = G.surfaceRock[i] >= 0 && H[i] > G.surfaceBase[i] + 1e-3;
      if (!exposed) F[i] = 0; // eroded away: the old ground (and its soil) is back
      else {
        // Specialists first: lichens and mosses need no soil, only the rock and some moisture, so
        // they crust over a basalt flow within years (grey-green against the black rock). Their
        // acids and the moisture they hold rot the rock's surface, and the dust and dead moss they
        // trap are the first soil; ferns and grasses root in the cracks after them
        const wetL = smoothstep(0.08, 0.5, G.moisture ? G.moisture[i] : 0.4) * (VT[i] > -12 ? 1 : 0.3);
        const lichen = Math.min(0.3, 0.3 * wetL * Math.min(2, p.lavaColonisers ?? 1));
        target = Math.max(Math.min(target, 1 - fresh), Math.min(target, lichen));
        if (target > v) rate *= v < lichen ? 0.35 : (1 - fresh) * (1 - fresh);
        // Roots of the pioneers here and of the forest nearby break the rock down faster
        F[i] = Math.max(0, fresh - p.weathering * (0.4 + S[i]) * (1 + 3 * v + 4 * f.standCover[i]));
      }
    }
    // Dead wood (windthrow, trees killed by pests) rots away over the years, feeding the soil as it
    // goes; seedlings come up in the gaps it leaves (they're held back only a little by it)
    if (G.deadWood && G.deadWood[i] > 0) {
      // (a few years to rot down; faster where it's warm and damp, slower where cold or dry)
      const warm = Math.min(1, Math.max(0.2, (G.temperature[i] + 2) / 16));
      // (the decomposer fungi do the work: faster where the soil's fungal life is rich)
      const fu = G.fungi ? G.fungi[i] : 0.4;
      // (snags stand for some years before they come down: woodpeckers and beetles live in them)
      const rot = Math.min(G.deadWood[i], 0.4 * (0.006 + 0.014 * Math.min(1, S[i] * 1.6) * warm) * (0.6 + fu));
      // (most of what the snags lose is not rot but the snags coming down: onto the ground as logs)
      G.deadWood[i] -= rot;
      SO[i] = Math.min(1, SO[i] + rot * 0.3 * 0.3);
      LOGS[i] = Math.min(1, LOGS[i] + rot * 0.7);
    }
    if (LOGS[i] > 0) {
      // Logs on the ground rot far more slowly than the snags came down (decades), into the soil
      const warmL = Math.min(1, Math.max(0.2, (G.temperature[i] + 2) / 16));
      const fuL = G.fungi ? G.fungi[i] : 0.4;
      const rotL = Math.min(LOGS[i], (0.001 + 0.0025 * Math.min(1, S[i] * 1.6) * warmL) * (0.6 + fuL));
      LOGS[i] -= rotL; SO[i] = Math.min(1, SO[i] + rotL * 0.3);
      if (LOGS[i] < 0.002) LOGS[i] = 0;
    }
    // Forest health: are young trees coming up to replace the old ones as they die? Seedlings need
    // seed trees nearby, a climate and soil that suit trees, and moisture; browsing animals eat
    // them, dead wood and fire set them back. A forest whose old trees die without replacement
    // (poor health) slowly thins out instead of renewing itself.
    {
      const FH = world.forestHealth;
      // (fields, towns and other kept ground aren't forest at all, and a plantation is replanted,
      // not renewed by its own seedlings: neither has a forest health)
      const kept = G.landUse && G.landUse[i];
      if (!kept && (v > 0.3 || target > 0.6)) {
        const seed = Math.min(1, f.standCover[i] * 1.3);
        const suit = Math.min(1, target / Math.max(0.3, v));
        const dead = G.deadWood ? G.deadWood[i] : 0;
        // (livestock from nearby farms graze the understory: seedlings eaten, trampled)
        const graze = G.grazing ? G.grazing[i] : 0;
        const rec = suit * seed * (1 - 0.85 * browse) * (1 - 0.75 * graze) * (1 - 0.2 * dead) * (1 - 0.5 * burnt) * (0.5 + 0.5 * Math.min(1, S[i] * 2));
        FH[i] += (rec - FH[i]) * 0.05;
        // Without young trees, the old stand thins as trees die (most in old forest)
        if (FH[i] < 0.25 && v > 0.6) target -= 0.3 * (0.25 - FH[i]) * age;
        // …and gaps fill in faster where seedlings are plentiful
        if (target > v && v > 0.3) rate *= 0.3 + 0.9 * FH[i];
      } else FH[i] += (0 - FH[i]) * 0.05;
    }
    // Open ground that could grow forest: next to (healthy) forest the seeds rain in and it fills
    // with trees fast; on plains far from any forest only a few stray seeds arrive, so it's slow
    if (target > v && target > 0.62 && v < 0.66 && salt === 0) {
      rate *= 0.5 + 6 * Math.min(1, f.forestSeed[i] * 1.6);
      // Nurse logs: in wet, cool forest seedlings take on the rotting logs (moist, above the moss
      // and the competition), so a stand comes back faster where logs lie
      if (LOGS[i] > 0.05) rate *= 1 + 2 * Math.min(1, LOGS[i] * 2) * smoothstep(0.45, 0.75, S[i]) * (1 - smoothstep(14, 22, VT[i]));
      // Fire-adapted trees: a burnt stand of them reseeds itself at once, thick and even-aged
      if (FSEED && FSEED[i] > 0.05) rate *= 1 + 5 * FSEED[i];
    }
    if (FSEED && FSEED[i] > 0) FSEED[i] = v > 0.66 ? 0 : Math.max(0, FSEED[i] - 0.02 * dYear);
    // A forest gap the wind cleared (sim/weather.js) grows back to forest: the seedlings and saplings
    // that were growing under the old trees come up in the light, even where new forest couldn't
    // start from scratch
    if (G.regrow && G.regrow[i]) {
      if ((G.landUse && G.landUse[i]) || v > 0.72) G.regrow[i] = 0;
      else if (salt === 0) { target = Math.max(target, 0.8); rate *= 1.5; }
    }
    // Old fields gone out of use (sim/civilization.js) grow back fast, scrub then trees, with no
    // grass sward to hold them back; once they're forest again they're just forest
    if (G.oldField && G.oldField[i]) {
      if (G.landUse && G.landUse[i]) G.oldField[i] = 0; // (farmed or built on again)
      else if (salt === 0) {
        // (the forest around seeds it: with forest near enough, it grows back to forest, not grass)
        const seed = Math.min(1, f.forestSeed[i] * 1.6);
        if (seed > 0.15 && G.temperature[i] > treeLineTemp()) target = Math.max(target, 0.62 + 0.25 * seed);
        if (target > v) rate *= 2;
      }
      if (v > 0.7) G.oldField[i] = 0;
    }
    if (saltKill) rate = Math.max(rate, 0.12); // salt kills even old trees, fast
    v += (target - v) * Math.min(1, rate);
    V[i] = v < 0 ? 0 : v > 1 ? 1 : v;

    // Soil: built by plants (forests fastest, by type), lost to erosion/burial and on bare ground
    let soil = SO[i];
    const build = v > 0.66
      ? p.forestSoilBoost * (G.forestSoilBuild ? G.forestSoilBuild[i] : FOREST_TYPES[forestTypeAt(world, i)].soilBuild) * (1 + 0.4 * age)
      : 1;
    // (a timber plantation hardly builds soil: an even-aged crop of one kind, cut young, its litter
    // and brash hauled off with the timber)
    const plantation = G.landUse && G.landUse[i] === 10;
    // (soil is built from decaying litter: faster where the decomposer fungi are rich)
    // Roots are what keeps soil on a hillside. Trees bind it metres down and break the rain before
    // it lands; grass holds the top few centimetres; weeds and bare ground hold nothing at all. So
    // a slope that loses its trees loses its soil too, washed off in the first heavy rains, and
    // keeps losing it until something gets its roots back into it.
    const rooted = Math.min(1, 0.45 * smoothstep(0.05, 0.6, v) + 0.75 * Math.min(1, (world.treeDensity[i] || 0) + 0.5 * age));
    const steepness = smoothstep(0.08, 0.85, f.slope[i]);
    const wash = p.anchor * p.soilDecay * soil * steepness * (1 - rooted) * (1 + 1.5 * (G.precip ? G.precip[i] : 0.5));
    soil += p.soilBuild * v * v * build * (plantation ? 0.1 : 1) * (G.fungi ? 0.6 + 0.8 * G.fungi[i] : 1) * (1 - soil) - p.soilDecay * soil * (1 - v) - change * p.soilErosion - wash;
    if (F[i] > 0) soil = Math.min(soil, 1 - F[i]);
    SO[i] = soil < 0 ? 0 : soil > 1 ? 1 : soil;

    // Forest age: matures while forested, lost quickly when the cover thins or the ground is torn up
    let a = age;
    // (a stand thinned a little, by disease, browsing or a dry spell, keeps its old trees and so its
    // age: it's lost slowly just under forest cover, and fast only where the canopy is really gone)
    if (v > 0.66) a += p.ageRate * (1 - a);
    else { const gone = Math.min(1, (0.66 - v) / 0.3); a -= p.ageLoss * gone * gone; }
    a -= change * 2;
    if (saltKill) a -= 0.05;
    G.forestAge[i] = a < 0 ? 0 : a > 1 ? 1 : a;
    // Tree density: how closely the trees stand (canopy closure): from the tree cover, thicker in
    // old forest, opened up by dead trees
    // (root rot thins the stand: infected trees lose roots and crown, and the worst fall)
    world.treeDensity[i] = (G.landUse && G.landUse[i] && G.landUse[i] !== 10) ? 0 : smoothstep(0.45, 0.95, V[i]) * (0.6 + 0.4 * G.forestAge[i]) * (1 - 0.7 * (G.deadWood ? G.deadWood[i] : 0)) * (G.rootRot ? 1 - 0.65 * Math.min(1, G.rootRot[i] * 1.3) : 1);
    // Stunted trees stay stunted: a krummholz thicket is old but never tall, and it stands open
    if (KR[i] > 0.25) {
      G.forestAge[i] = Math.min(G.forestAge[i], 0.3);
      world.treeDensity[i] *= 1 - 0.55 * KR[i];
    }
    // The ladder: bare ground goes back to the bottom rung, grown ground climbs
    let climb = dYear * p.succession;
    // (beside a forest the ladder is climbed faster: seedlings come up straight through the herbs and
    // brush under the seed trees, skipping most of the wait for pioneers to blow in from afar)
    if (V[i] < 0.66) climb *= 1 + 1.5 * Math.min(1, f.forestSeed[i] * 1.6);
    if (IW) {
      let inv = IW[i];
      if (!invOn) inv = Math.max(0, inv - 0.5 * dYear); // (switched off: the weeds die back within a couple of years)
      else {
        // Tree seed arriving: from the forest around, or invasive pine carried along the roads
        const treeSeed = Math.min(1, Math.max(f.forestSeed[i] * 1.6, RSEED ? RSEED[i] : 0));
        if (V[i] < 0.6 && SB[i] < 6 && !(LU && LU[i])) {
          // New ground taken: next to fields, roads and towns, on abandoned fields, and from the
          // weedland beside it
          const x = i % NN;
          let src = (OF && OF[i]) ? 0.8 : 0, near = 0;
          if (RSEED && RSEED[i] > 0.05) src = Math.max(src, 0.6);
          for (const j of [x > 0 ? i - 1 : -1, x < NN - 1 ? i + 1 : -1, i - NN, i + NN]) {
            if (j < 0 || j >= V.length) continue;
            if (LU && LU[j] && LU[j] !== 10) src = 1;
            if (IW[j] > near) near = IW[j];
          }
          inv += dYear * (0.9 * src + 0.7 * near) * (1 - inv);
        }
        // Shaded out once the trees close over it
        const shade = Math.max(world.treeDensity[i] || 0, smoothstep(0.62, 0.75, V[i]));
        if (shade > 0.2) inv -= dYear * 0.6 * shade * inv;
        if (inv > 0.35) {
          // Held on the weed rung with no trees coming; slowed to a crawl even when they are
          const hold = Math.min(1, (inv - 0.35) / 0.4);
          if (treeSeed < 0.15) { climb *= 1 - hold; if (SB[i] > 1.2) SB[i] = Math.max(1.2, SB[i] - dYear * hold); }
          else climb *= 1 - 0.7 * hold;
        }
      }
      IW[i] = inv < 0.002 ? 0 : Math.min(1, inv);
    }
    SB[i] = V[i] < 0.08 ? 0 : Math.min(4000, SB[i] + climb);
    // A beaver meadow fades over the decades as the trees creep back in from its edges
    if (G.beaverPond && G.beaverPond[i] > 0 && G.water[i] < 0.15) G.beaverPond[i] = Math.max(0, G.beaverPond[i] - 0.004 * dYear);
    // Meadow age: years left as open grassland (not forest, field, town, or stripped bare); heavy
    // grazing keeps it short grass, and a fire sets it back a little (meadows come back from the roots)
    {
      const v2 = V[i], lu = LU ? LU[i] : 0, gz = G.grazing ? G.grazing[i] : 0;
      if (v2 < 0.25 || v2 > 0.68 || lu || (G.degraded && G.degraded[i] > 0.3)) MAGE[i] = 0;
      else if (gz > 0.4) MAGE[i] = Math.max(0, MAGE[i] - dYear * 2);
      else MAGE[i] = Math.min(500, MAGE[i] + dYear * (G.burnt[i] > 0.3 ? 0.3 : 1));
    }
    // Till turns into soil in the end: roots, litter and frost work it down over centuries
    if (TILL && TILL[i] > 0) TILL[i] = Math.max(0, TILL[i] - 0.0006 * (0.3 + SO[i]) * (0.4 + V[i]));
  }
  P.set(H);
  world.dirty = true;
}

/**
 * Refresh the species mix. It changes slowly, so each call redoes a quarter of the rows; the app
 * runs it on a different frame from vegetationStep to spread the work.
 */
export function compositionStep(world) {
  // An eighth of the rows a call: the species mix moves over years, and this is the dearest pass
  // in the simulation, so it is spread thinner rather than run whole
  world.compPhase = ((world.compPhase || 0) + 1) % 8;
  updateForestComposition(world, 8, world.compPhase);
  world.dirty = true;
}

/**
 * world.vegTemp: the temperature the plant cover has adapted to. When the climate changes,
 * vegetation doesn't switch at once: grassland and pioneers respond within years, but an
 * established forest hangs on for decades to centuries (long-lived trees survive in a climate where
 * their seedlings no longer would). So biomes, forest types, species mixes and the tree line all
 * follow this lagging temperature, and drift toward the new climate over a while.
 */
function adaptTemperature(world) {
  const T = world.temperature, n = T.length, V = world.vegetation;
  if (!world.vegTemp || world.vegTemp.length !== n) { world.vegTemp = Float32Array.from(T); return; }
  const VT = world.vegTemp, k = vegetationParams.adapt;
  for (let i = 0; i < n; i++) {
    const forest = smoothstep(0.45, 0.8, V[i]);
    VT[i] += (T[i] - VT[i]) * k * (4 - 3 * forest);
  }
}

/** Patchy −1..1 offset of the tree line at cell i (fixed per map: tongues and bays of forest). */
function treeLinePatch(world, i) {
  if (!world.treeLineNoise || world.treeLineNoise.length !== world.N * world.N) {
    const N = world.N, a = createNoise2D(777), out = new Float32Array(N * N);
    for (let z = 0; z < N; z++) {
      for (let x = 0; x < N; x++) {
        // Broad bays and tongues plus finer, ragged fingers
        const v = 0.75 * fbm(a, x / 40, z / 40, 3) + 0.45 * fbm(a, x / 9 + 50, z / 9 - 20, 2);
        out[z * N + x] = Math.max(-1, Math.min(1, v * 1.6));
      }
    }
    world.treeLineNoise = out;
  }
  return world.treeLineNoise[i];
}

/** world.nearWater: 1 at open water, fading to 0 a few cells away from it. */
function updateNearWater(world) {
  const D = world.water, RI = world.riverInflow, GH = world.height, sea = world.meanSea;
  const wet = new Float32Array(D.length);
  // What counts as water to the plants beside it: a real body of it, not the sheet of rain and
  // runoff that lies over flat ground for a few minutes after a storm. So: water deep enough to
  // stand (0.3), or any depth on the drainage network, where a shallow stream is still a stream,
  // or the sea.
  const seaOn = sea !== undefined && sea > -999;
  for (let i = 0; i < D.length; i++) {
    wet[i] = D[i] > 0.3 || (D[i] > 0.04 && RI && RI[i] > 0) || (seaOn && (GH[i] < sea && !DRY[i])) ? 1 : 0;
  }
  const r = vegetationParams.riparianReach;
  const spread = boxBlur(boxBlur(wet, world.N, r), world.N, r);
  for (let i = 0; i < spread.length; i++) spread[i] = Math.min(1, spread[i] * 3);
  world.nearWater = spread;

  // Valleyness: how far a spot sits below the surrounding ground (−1 ridge … +1 valley floor).
  // Groundwater and runoff gather in hollows and drain away from crests.
  const H = world.height, around = boxBlur(H, world.N, 10);
  if (!world.valley) world.valley = new Float32Array(H.length);
  for (let i = 0; i < H.length; i++) {
    const v = (around[i] - H[i]) / 6;
    world.valley[i] = v < -1 ? -1 : v > 1 ? 1 : v;
  }
}

function smoothstep(e0, e1, x) {
  const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
  return t * t * (3 - 2 * t);
}
