// Civilization: towns that grow on the land (the people themselves aren't drawn; you see what they
// do to the place).
//
// • Founding: a town is sited where people would choose to settle: a comfortable climate (a yearly
//   mean of roughly 8–20 °C), fresh water (a river or lake) or the coast close by, fertile, flat
//   land to farm, timber and fish within reach, and safe from floods and lava.
// • Food: a town clears farmland around it (fields: no forest grows back there) and feeds itself
//   from it, plus fish if it's on the coast. Its population grows toward what that food supports;
//   drought years cut the harvest, mild summers improve it. As it grows it builds outward.
// • Land use (world.landUse): 1 farmland, 2 town (paved), 3 road. Pavement (world.paved) flattens
//   the ground, seals it (rain runs straight off, nothing grows, it doesn't erode) and lightly
//   pollutes any water right next to it. And every patch of pavement sends heavy pollution
//   downstream, always: street and roof runoff, sewage, industry. It follows the drainage down to
//   the rivers (world.riverPollution: murky, dirty rivers below towns) and pours into the sea at
//   the river mouth.
// • Roads are built by terracing the hills along the route to an even grade and paving it (bridges
//   over rivers). Towns grow along their roads where the land suits, and big neighbouring towns
//   build roads to each other.
// • More rules: a town without fresh water nearby stays small (wells only); polluted drinking water
//   slows its growth; floods, wildfires, lava and great-storm surges cost it people; a big town sends
//   people out to found a daughter village; a town that dwindles away is abandoned, and its pavement
//   slowly breaks up and grows over.

import { boxBlur, MinHeap } from '../core/grid.js';
import { seasonParams, seasonalAt, drySeason, climateParams } from './climate.js';
import { ROCK_INDEX } from '../core/rocks.js';
import { coastParams, isLivingBed, MARINE_ID, SHORE } from './coast.js';
import { waterParams } from './water.js';
import { SPECIES, treeShares } from './species.js';
import { cropFactor } from './pollinators.js';
import { dynParams, cropHealth } from './dynamics.js';
import { tourismFor } from './vzones.js';
import { FOREST_TYPES } from './forests.js';
import { BIOMES, classifyBiome } from '../render/biomes.js';
import { logPop, logPopEvent } from './popLog.js';
import { blockStep, tidyRoads, clearAlongside, interstateField, sharedStretches, joinInterstate } from './roads.js';
import { farmDistrictStep } from './farmDistricts.js';
import { estateStep, ESTATE_CELL } from './estates.js';
import { jettyStep } from './jetties.js';
import { restDiggers, digRoom, spendDig, worthLevelling } from './earthworks.js';
import { portStep } from './shipCanals.js';
import { settlementStep, townFactor, floodRisk } from './settlement.js';
import { parkBounds, joinBounds, simplifyOutline, tidyBounds } from './parkBounds.js';
import { neededRoads, mendLinks } from './roadLinks.js';
import { newPlot, dropStrayPlots } from './timberDistricts.js';
import { conservedRoom, parkDealsStep, NF_RULES, tightenForests } from './parkDeals.js';
import { DRY } from './seaReach.js';

export const civParams = {
  pavedLots: true,   // towns pave parking lots and works yards as they grow
  lotShare: 1,       // how much of it (× the usual)
  enabled: true,
  growth: 1,      // how fast towns spread: new villages, hunting
  popRate: 1,     // how fast their populations increase
  farmSlope: 15,  // steepest ground (degrees) that can be farmed; steeper must be terraced flat first
  farmCap: 100,   // most of the land (%) that may be farmland, all towns together (100 = no cap)
  destruction: 1, // how hard towns are on the land: burning to clear it, pollution, terracing
  quarrying: true, // whether towns dig for rock and ore: quarries, mines and their spoil heaps
  jetties: 1,       // how many jetties coastal towns build, most of them on flat shores (0 = none)
  conservedCap: 30, // most of the land (%) that parks and National Forests may take up between them
  estates: 1,       // how much land coastal towns give to estates (× the usual; 0 = none)
  earthCost: 1,     // what cutting, quarrying, filling and canal digging cost a town, in people (0 = nothing … 3 dear)
  shipCanals: true, // inland towns dig ship canals to the sea for a port of their own
  patterns: true,   // boom towns, resorts, commuter towns, crossroads, rural flight, memory of floods (sim/settlement.js)
  roadCost: 1,      // what roads cost a town to keep up, in people (0 = nothing … 3 dear)
  fsSpacing: 8,     // how far apart forest (FS-####) roads keep (cells)
  interstateGrade: 10, // the steepest an interstate climbs (% grade: units up per 100 along)
  resilience: 1,    // how well towns ride out bad years, disease and disasters (0.25 fragile … 3 very hardy)
  roadBlocks: true, // towns lay streets and lanes that divide their land into irregular blocks
  timberConversion: true, // a town short of timber plants trees on its own fields, lots and outer streets
  parkDeals: true,  // towns in need ease a park's rules or buy land out of it; parks with wild forest beside them grow
  extraPlantations: false, // towns keep starting plantations even when they have all the timber they need
  plotSize: 120,  // largest plantation plot a town lays out (cells): smaller plots rotate faster
  epidemics: true, // crowded towns with dirty water suffer outbreaks of disease, spreading along their links
  invasive: true,  // plantations are planted with an invasive exotic pine that escapes into the wild forest
  invasiveWeeds: false, // exotic weeds (cheatgrass, knapweed…) escape from fields, roads and towns onto bared ground and hold it
  clearInvasive: true, // towns cut the invasive pine out of the wild forest around them (at a cost in people)
  townParks: true,   // towns set aside small parks around a special feature, with a trail loop through each
  nationalForests: true, // each map has one or two large National Forests, where no timber is cut
  fishingQuotas: false, // towns cut back their fishing when their fishing grounds run low
  restoration: false, // towns replant native trees on their worn-out, burnt and grazed-out land, and take down dams that block fish runs
  fishLadders: false, // towns give their dams fish ladders, so runs like salmon get past
  townCores: true,    // every town grows a downtown out from its centre, entirely paved
  breakwaters: 1,     // how readily busy coastal towns pile rock breakwaters out at sea to shelter their harbours (0 = none)
  waterfronts: 1,     // how hard coastal towns build up their waterfronts: quays over the beaches, docks, dense streets behind (0 = only the odd quay)
  wildlifeCrossings: false, // towns build wildlife crossings where their roads cut through animals' ranges
  pesticides: 0.5,   // how much the farms spray: saves some crop from pests, but kills the pollinators on and around the fields
  predatorControl: 0.5, // how hard towns cull the predators that take their livestock (0 = never)
  herding: 0.3,      // herding, dogs and fencing: how well towns guard their livestock (0…1)
  fireSuppression: 0.5, // how hard towns fight the wildfires near them (0 = let them burn, 1 = put every one out)
  prescribedBurns: false, // towns burn off the fuel in their parks and nearby forest in the damp season
  climateChange: true, // the towns' greenhouse gas warms the climate and raises the sea (sim/climateChange.js)
  emissions: 1,      // how much greenhouse gas the towns give off (× the usual)
  parkRate: 1,       // how often towns make parks (and how many a town keeps; 0 = none)
  parkSize: 1,       // how large the towns' parks are made (× the usual 10–18 cells across; not Wilderness Areas)
  trailsSpread: true, // footpaths carry tree diseases and invasive pine seed (on boots), like roads
  autoInterstates: true, // once there are enough big towns, they get interstates built through them
  interstateFree: 3,  // how many interstates the towns get before the density rule below starts to apply
  interstateDensity: 1.5, // then: most of the land (%) interstates may cover, and…
  interstateSpacing: 40, // …how far (cells) a town must be from every interstate to get a new one
  interstateMaxCut: 3,   // deepest an interstate's cut may go below the land; past that it climbs over instead
  interstateSplit: 0.3,  // chance that a long, steep-sided valley the interstate runs up has its carriageways parted, one on each side
};

const FARMS_PER_TOWN_CELL = 3; // every cell of town needs at least this many cells of farmland

const PER_TOWN_CELL = 120;   // people per paved town cell
const PER_FARM_CELL = 70;    // people one cell of good farmland feeds
const MAX_TOWNS = Infinity; // (no limit: towns spread as far as the land lets them)

const SYL1 = ['Ash', 'Bel', 'Cal', 'Dun', 'El', 'Fair', 'Glen', 'Hal', 'Ive', 'Kel', 'Lin', 'Mar', 'Nor', 'Oak', 'Pem', 'Red', 'Stan', 'Tor', 'Wes', 'Wick'];
const SYL2 = ['ford', 'by', 'ton', 'wick', 'mouth', 'bridge', 'ham', 'field', 'haven', 'stead', 'dale', 'bury', 'port', 'well', 'mere'];
function townName(world) {
  const used = new Set((world.towns || []).map((t) => t.name));
  for (let k = 0; k < 50; k++) {
    const n = SYL1[(Math.random() * SYL1.length) | 0] + SYL2[(Math.random() * SYL2.length) | 0];
    if (!used.has(n)) return n;
  }
  return 'Town ' + ((world.towns || []).length + 1);
}

export function ensureCiv(world) {
  const n = world.N * world.N;
  if (!world.towns) world.towns = [];
  if (!world.paved || world.paved.length !== n) world.paved = new Float32Array(n);
  if (!world.landUse || world.landUse.length !== n) world.landUse = new Int8Array(n);
  if (!world.civOwner || world.civOwner.length !== n) world.civOwner = new Int16Array(n);
  if (!world.riverPollution || world.riverPollution.length !== n) world.riverPollution = new Float32Array(n);
  if (!world.roadCond || world.roadCond.length !== n) world.roadCond = new Float32Array(n);
  if (!world.irrigated || world.irrigated.length !== n) world.irrigated = new Uint8Array(n);
  if (!world.roadTraffic || world.roadTraffic.length !== n) world.roadTraffic = new Float32Array(n);
  if (!world.roadCore || world.roadCore.length !== n) world.roadCore = new Uint8Array(n);
  // Farm soil: 1 when first cleared (fresh, rich); cropping wears it out; left fallow it recovers
  if (!world.farmSoil || world.farmSoil.length !== n) world.farmSoil = new Float32Array(n).fill(1);
  if (!world.terraform || world.terraform.length !== n) world.terraform = new Int8Array(n); // 1 cut / terraced, 2 reclaimed
  if (!world.bridge || world.bridge.length !== n) world.bridge = new Uint8Array(n);
  if (!world.channel || world.channel.length !== n) world.channel = new Uint8Array(n); // 1 irrigation canal, 2 sewer
}

/**
 * For every spot within reach (~12 cells) of water: the nearest water cell (a river, stream, lake
 * or the sea): where its fields draw irrigation water from and where their runoff ends up.
 * Returns { near: Int32Array (-1 = none), fresh: whether that water is fresh }.
 */
function nearestWater(world) {
  const N = world.N, n = N * N, H = world.height, D = world.water, sea = seaOf(world);
  const near = new Int32Array(n).fill(-1), dist = new Uint8Array(n).fill(255), q = new Int32Array(n);
  let head = 0, tail = 0;
  for (let i = 0; i < n; i++) if ((H[i] < sea && !DRY[i]) || D[i] > 0.05) { near[i] = i; dist[i] = 0; q[tail++] = i; }
  while (head < tail) {
    const c = q[head++], d = dist[c] + 1;
    if (d > 12) continue;
    const x = c % N, z = (c / N) | 0;
    for (const j of [x > 0 ? c - 1 : -1, x < N - 1 ? c + 1 : -1, z > 0 ? c - N : -1, z < N - 1 ? c + N : -1]) {
      if (j < 0 || dist[j] <= d) continue;
      dist[j] = d; near[j] = near[c]; q[tail++] = j;
    }
  }
  return near;
}

/**
 * Protected zones: polygons you draw (Drawings → Protect) are kept wild. No town is founded or
 * built there, no farmland cleared, no industry, and roads between towns go around them.
 * world.protectedZone is the rasterised mask (1 = protected).
 */
export function updateProtectedZones(world, shapes) {
  const N = world.N, n = N * N;
  if (!world.protectedZone || world.protectedZone.length !== n) world.protectedZone = new Uint8Array(n);
  if (!world.limitedZone || world.limitedZone.length !== n) world.limitedZone = new Uint8Array(n);
  if (!world.zoneFlags || world.zoneFlags.length !== n) world.zoneFlags = new Uint16Array(n);
  const PZ = world.protectedZone, LZ = world.limitedZone, ZF = world.zoneFlags;
  PZ.fill(0); LZ.fill(0); ZF.fill(0);
  for (const s of shapes || []) {
    const flags = zoneFlagsOf(s);
    if (!flags || !s.closed || !s.points || s.points.length < 3) continue;
    const pts = s.points;
    let x0 = N, x1 = 0, z0 = N, z1 = 0;
    for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    for (let z = Math.max(0, Math.floor(z0)); z <= Math.min(N - 1, Math.ceil(z1)); z++) {
      for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(N - 1, Math.ceil(x1)); x++) {
        // Point in polygon (ray casting)
        let inside = false;
        for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
          const pa = pts[a], pb = pts[b];
          if ((pa.z > z) !== (pb.z > z) && x < ((pb.x - pa.x) * (z - pa.z)) / (pb.z - pa.z) + pa.x) inside = !inside;
        }
        if (inside) { if (s.protected) PZ[z * N + x] = 1; if (s.limited) LZ[z * N + x] = 1; ZF[z * N + x] |= flags; }
      }
    }
  }
}
const isProtected = (world, i) => world.protectedZone && world.protectedZone[i] === 1;
/** Mark cell i as an old field gone out of use (world.oldField), for the forest to take back. */
export function markOldField(world, i) {
  const n = world.N * world.N;
  if (!world.oldField || world.oldField.length !== n) world.oldField = new Uint8Array(n);
  world.oldField[i] = 1;
}

/**
 * Restrictions a drawn polygon can put on its area (each its own switch in the Drawings list; a
 * protected zone has all those on land). Each is a bit in world.zoneFlags.
 */
export const RESTRICTIONS = [
  { key: 'towns', bit: 1, icon: '🏘', label: 'No new towns', help: 'No towns are founded inside, and towns do not spread their streets or industry into it (or build harbours there).' },
  { key: 'fields', bit: 2, icon: '🌾', label: 'No fields', help: 'No land inside is cleared for fields.' },
  { key: 'timber', bit: 4, icon: '🌲', label: 'No timber plantations', help: 'Towns do not plant or fell timber inside (your own painted plantations still can be painted).' },
  { key: 'roads', bit: 8, icon: '🛣', label: 'No roads', help: 'Roads between towns, forest tracks and road widening keep out (they go round it, unless there is truly no other way). Footpaths are still allowed.' },
  { key: 'earthworks', bit: 16, icon: '⛏', label: 'No earthworks', help: 'No terracing, quarrying, quays, breakwaters, dams, or spoil dumped there.' },
  { key: 'hunting', bit: 32, icon: '🏹', label: 'No hunting', help: 'Towns do not hunt your animals inside.' },
  { key: 'fishing', bit: 64, icon: '🎣', label: 'No fishing', help: 'Boats do not fish or trawl the sea inside (a marine reserve).' },
  { key: 'fires', bit: 128, icon: '🔥', label: 'No fires set', help: 'Towns do not burn land inside to clear it, and no fires get away from them there (lightning still can).' },
];
const Z = Object.fromEntries(RESTRICTIONS.map((r) => [r.key, r.bit]));
const LIMITED_BIT = 256;
/** The restriction bits a drawn shape puts on its area. */
function zoneFlagsOf(s) {
  let f = 0;
  if (s.protected) f |= Z.towns | Z.fields | Z.timber | Z.roads | Z.earthworks;
  if (s.limited) f |= LIMITED_BIT | Z.fields;
  for (const r of RESTRICTIONS) if (s.restrict && s.restrict[r.key]) f |= r.bit;
  return f;
}
/** Whether cell i lies in an area with restriction `bit`. */
const zoneHas = (world, i, bit) => !!(world.zoneFlags && (world.zoneFlags[i] & bit));
// (a limited-harvest zone: plantations inside are small and cut seldom)
const isLimited = (world, i) => world.limitedZone && world.limitedZone[i] === 1;

/** Which landmass each cell is on (islands and the mainland numbered apart; 0 = sea). */
function landComponents(world) {
  const N = world.N, n = N * N, H = world.height, sea = seaOf(world);
  const comp = new Int32Array(n), q = new Int32Array(n);
  let label = 0;
  for (let s0 = 0; s0 < n; s0++) {
    if (comp[s0] || (H[s0] < sea && !DRY[s0])) continue;
    label++;
    let head = 0, tail = 0;
    q[tail++] = s0; comp[s0] = label;
    while (head < tail) {
      const c = q[head++], x = c % N, z = (c / N) | 0;
      if (x > 0 && !comp[c - 1] && (H[c - 1] >= sea || DRY[c - 1])) { comp[c - 1] = label; q[tail++] = c - 1; }
      if (x < N - 1 && !comp[c + 1] && (H[c + 1] >= sea || DRY[c + 1])) { comp[c + 1] = label; q[tail++] = c + 1; }
      if (z > 0 && !comp[c - N] && (H[c - N] >= sea || DRY[c - N])) { comp[c - N] = label; q[tail++] = c - N; }
      if (z < N - 1 && !comp[c + N] && (H[c + N] >= sea || DRY[c + N])) { comp[c + N] = label; q[tail++] = c + N; }
    }
  }
  return comp;
}

/** A coastal town's harbour: a shore cell beside the sea near the town (deeper water preferred). */
function buildHarbor(world, t, R = 10, fresh = false) {
  const N = world.N, H = world.height, sea = seaOf(world), LU = world.landUse;
  let best = -1, bs = -1e9;
  for (let z = Math.max(1, Math.floor(t.z - R)); z <= Math.min(N - 2, Math.ceil(t.z + R)); z++) for (let x = Math.max(1, Math.floor(t.x - R)); x <= Math.min(N - 2, Math.ceil(t.x + R)); x++) {
    const i = z * N + x;
    if ((H[i] < sea && !DRY[i]) || world.water[i] > 0.2 || (LU[i] !== 0 && LU[i] !== 1 && LU[i] !== 6) || zoneHas(world, i, Z.towns | Z.earthworks)) continue;
    let depth = 0;
    for (const j of [i - 1, i + 1, i - N, i + N]) {
      if ((H[j] < sea && !DRY[j])) depth = Math.max(depth, sea - H[j]);
      else if (fresh && world.water[j] > 0.5 && !world.channel[j]) depth = Math.max(depth, world.water[j] * 0.8); // (a river or lake landing)
    }
    if (!depth) continue;
    const score = Math.min(4, depth) + (LU[i] === 6 ? 3 : 0) - Math.hypot(x - t.x, z - t.z) * 0.3; // (a quay: deep water at the wall)
    if (score > bs) { bs = score; best = i; }
  }
  if (best >= 0) { pave(world, best, t.num, 5); t.harbor = best; t.harborLake = (H[best - 1] >= sea || DRY[best - 1]) && (H[best + 1] >= sea || DRY[best + 1]) && (H[best - N] >= sea || DRY[best - N]) && (H[best + N] >= sea || DRY[best + N]); }
  return best >= 0;
}

/**
 * Quays: a coastal town armours its shore. The land along the water is raised above high tide and
 * faced with a wall, and the water in front dredged deep: a steep drop-off where the tide can't reach
 * in (no tidal flats, no flooding), and where boats can tie up (harbours are easy to build there).
 * Building it smothers and churns up the sea bed in front (the beds there are destroyed, those
 * nearby damaged, the water clouded with silt and pollution).
 */
function buildQuay(world, t, count) {
  const N = world.N, H = world.height, sea = seaOf(world), LU = world.landUse, OW = world.civOwner;
  const half = 0.5 * coastParams.tideRange;
  const cx = t.harbor !== undefined ? t.harbor % N : t.x, cz = t.harbor !== undefined ? (t.harbor / N) | 0 : t.z;
  const wf = civParams.waterfronts ?? 1;
  const R = 5 + (Math.sqrt(t.pop) / 3) * (1 + 0.5 * wf);
  const SH = world.shore;
  const cands = [];
  for (let z = Math.max(2, Math.floor(cz - R)); z <= Math.min(N - 3, Math.ceil(cz + R)); z++) {
    for (let x = Math.max(2, Math.floor(cx - R)); x <= Math.min(N - 3, Math.ceil(cx + R)); x++) {
      const i = z * N + x;
      if (LU[i] === 6 || LU[i] === 5 || LU[i] === 3 || LU[i] === 4 || LU[i] === 13 || zoneHas(world, i, Z.earthworks)) continue;
      if ((H[i] < sea - half && !DRY[i]) || H[i] > sea + half + 2) continue; // (the shore, in reach of the tide)
      let seaward = false, quayNext = false;
      for (const j of [i - 1, i + 1, i - N, i + N]) { if ((H[j] < sea && !DRY[j])) seaward = true; if (LU[j] === 6 || LU[j] === 5) quayNext = true; }
      if (!seaward) continue;
      const d = Math.hypot(x - cx, z - cz);
      if (d > R) continue;
      // (a built-up waterfront takes the beaches first: sand and shingle paved over for decks)
      const beach = wf > 0 && SH && (SH[i] === SHORE.sand || SH[i] === SHORE.shingle) ? 0.6 * Math.min(1, wf) : 0;
      cands.push([(quayNext ? 1 : 0) + beach - d / R + Math.random() * 0.05, i]);
    }
  }
  cands.sort((a, b) => b[0] - a[0]);
  let built = 0;
  for (let k = 0; k < Math.min(count, cands.length); k++) {
    const i = cands[k][1], x = i % N, z = (i / N) | 0;
    // The wall: raised above high tide, paved
    H[i] = Math.max(H[i], sea + half + 1.6); world.prevHeight[i] = H[i];
    pave(world, i, t.num, 6);
    world.water[i] = 0;
    // The water in front dredged deep: a steep drop-off
    for (const j of [i - 1, i + 1, i - N, i + N, i - N - 1, i - N + 1, i + N - 1, i + N + 1]) {
      if (LU[j] || (H[j] >= sea + half || DRY[j])) continue;
      H[j] = Math.min(H[j], sea - 2.6); world.prevHeight[j] = H[j];
      if (world.marineHealth) world.marineHealth[j] = 0; // (the bed there is gone)
      markBerth(world, j);
    }
    // …and the sea bed around churned up and smothered, the water clouded
    for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
      const j = (z + dz) * N + x + dx;
      if (j < 0 || j >= N * N || (H[j] >= sea || DRY[j])) continue;
      const f = 1 - Math.hypot(dx, dz) / 5.7;
      if (f <= 0) continue;
      if (world.marineHealth) world.marineHealth[j] *= 1 - 0.25 * f;
      if (world.silt) world.silt[j] = Math.min(4, world.silt[j] + 0.3 * f);
      if (world.pollution) world.pollution[j] = Math.min(4, world.pollution[j] + 0.06 * f);
    }
    built++;
  }
  t.quay = (t.quay || 0) + built;
  return built;
}

/**
 * Trade (a setting, dynParams.trade): towns joined by roads in working order, or both with harbours
 * and boats, trade. Each town specialises in what its land is good for (farming, timber, mining,
 * fishing, industry), and a town with food to spare sells some of it to its partners, more to those
 * that make something else, so a trading town can grow past what its own land feeds. Worked out once
 * all the towns have been counted, and used in their next step.
 */
function tradeStep(world) {
  const towns = world.towns, byId = new Map(towns.map((t) => [t.id, t]));
  for (const t of towns) {
    const kinds = { farming: (t.farm || 0) * 1, timber: (t.timberCells || 0) * 1.2, mining: (t.mineCount || 0) * 40, fishing: (t.boats || 0) * 25, industry: (t.industry || 0) * 2 };
    t.special = Object.entries(kinds).sort((a, b) => b[1] - a[1])[0][1] > 0 ? Object.entries(kinds).sort((a, b) => b[1] - a[1])[0][0] : 'farming';
  }
  const ports = towns.filter((t) => t.harbor !== undefined && t.boats);
  for (const t of towns) {
    const partners = new Set();
    for (const id of t.links || []) { const u = byId.get(id); if (u) partners.add(u); }
    if (t.harbor !== undefined && t.boats) for (const u of ports) if (u !== t) partners.add(u);
    let bought = 0;
    for (const u of partners) {
      const spare = Math.max(0, (u.foodRaw || 0) - u.pop * 1.1);
      const roads = (t.links || []).includes(u.id) ? (t.roadsWorking ?? 1) : 0.8;
      bought += (spare * 0.3 * roads * (u.special !== t.special ? 1.3 : 1)) / Math.max(1, (u.links || []).length + 1);
    }
    t.tradeFood = (t.tradeFood || 0) * 0.7 + bought * 0.3;
    t.tradePartners = partners.size;
  }
}

/**
 * Town centres: every town grows a downtown out from its centre, entirely paved: solid streets,
 * squares and buildings, no gaps of grass or trees. It spreads over the gentlest ground first (a
 * cheapest-path flood from the centre), flowing round steep slopes, water and protected areas, to
 * about one cell for every 80 people, a few cells a step (civParams.townCores switches it off).
 * Fields, plantations and open ground in its way are built over; roads, industry, harbours and the
 * rest stay as they are. world.townCore holds the town's number on its centre cells.
 */
function townCoreStep(world, t) {
  if (civParams.townCores === false) return;
  const N = world.N, n = N * N, H = world.height, LU = world.landUse, OW = world.civOwner, P = world.paved;
  if (!world.townCore || world.townCore.length !== n) world.townCore = new Uint16Array(n);
  const TC = world.townCore, sea = seaOf(world), half = 0.5 * coastParams.tideRange;
  const want = Math.max(9, Math.round(t.pop / 80));
  let grow = Math.max(2, Math.round(6 * (civParams.growth ?? 1)));
  // (centre cells since turned into something else, a road, industry or another town's, are no
  // longer centre; the ones still centre are kept fully paved)
  const R = Math.ceil(Math.sqrt(want) * 3) + 4;
  for (let z = Math.max(0, t.z - R); z <= Math.min(N - 1, t.z + R); z++) for (let x = Math.max(0, t.x - R); x <= Math.min(N - 1, t.x + R); x++) {
    const i = z * N + x;
    if (TC[i] !== t.num) continue;
    if (LU[i] !== 2 || OW[i] !== t.num) TC[i] = 0;
    else { P[i] = 1; if (world.vegetation[i] > 0) world.vegetation[i] = 0; }
  }
  // (a cheapest-path flood from the centre: gentle ground is cheap, slopes dear)
  const start = t.z * N + t.x;
  const cap = want * 24 + 400;
  const cost = new Map([[start, 0]]), heap = new MinHeap(cap);
  heap.push(start, 0);
  let core = 0;
  while (heap.size && core < want) {
    const i = heap.pop();
    const c = cost.get(i);
    const x = i % N, z = (i / N) | 0;
    const u = LU[i];
    const open = u === 0 || u === 1 || u === 10 || (u === 2 && (OW[i] === t.num || !OW[i]));
    if (open) {
      if (TC[i] !== t.num) {
        if (grow <= 0) continue;
        if (u !== 2 || OW[i] !== t.num) { pave(world, i, t.num, 2); }
        P[i] = 1; world.vegetation[i] = 0; world.forestAge[i] = 0;
        if (world.irrigated) world.irrigated[i] = 0;
        TC[i] = t.num; grow--;
      } else if (P[i] < 1) P[i] = 1;
      core++;
    }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx, zz = z + dz;
      if (xx < 1 || zz < 1 || xx >= N - 1 || zz >= N - 1) continue;
      const j = zz * N + xx;
      if ((H[j] < sea + half && !DRY[j]) || world.water[j] > 0.3 || zoneHas(world, j, Z.towns)) continue;
      const lu = LU[j];
      // (it spreads over open ground and through its own streets and roads; other towns' ground,
      // industry, harbours, quays, dams and the like stop it)
      if (lu && lu !== 1 && lu !== 2 && lu !== 3 && lu !== 10) continue;
      if (lu === 2 && OW[j] && OW[j] !== t.num) continue;
      const slope = Math.abs(H[j] - H[i]);
      if (slope > 1.2) continue;
      const cj = c + 1 + slope * 6 + (lu === 3 ? 0 : 0.2);
      if (cj < (cost.get(j) ?? Infinity) && heap.size < cap - 1) { cost.set(j, cj); heap.push(j, cj); }
    }
  }
  t.core = core;
}

/**
 * Docks: a pier of paved deck built straight out from one of the town's quays over the water,
 * standing above the tide, with deep water dredged along both sides and off its end for ships to
 * tie up (a sharp drop-off; the sea bed there destroyed). Spaced along the waterfront.
 */
/** Dredged water kept deep for ships (beside quays and docks): spoil is never dumped there. */
function markBerth(world, i) {
  const n = world.N * world.N;
  if (!world.berth || world.berth.length !== n) world.berth = new Uint8Array(n);
  world.berth[i] = 1;
}

function buildDock(world, t) {
  const N = world.N, n = N * N, H = world.height, sea = seaOf(world), LU = world.landUse, OW = world.civOwner;
  const half = 0.5 * coastParams.tideRange;
  const R = 8 + Math.sqrt(t.pop) / 2;
  const cands = [];
  for (let z = Math.max(3, Math.floor(t.z - R)); z <= Math.min(N - 4, Math.ceil(t.z + R)); z++) {
    for (let x = Math.max(3, Math.floor(t.x - R)); x <= Math.min(N - 4, Math.ceil(t.x + R)); x++) {
      const i = z * N + x;
      if (LU[i] !== 6 || OW[i] !== t.num) continue;
      // (straight out to sea: the one side facing open water)
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) => (H[i + dz * N + dx] < sea && !DRY[i + dz * N + dx]) && (H[i + 2 * dz * N + 2 * dx] < sea && !DRY[i + 2 * dz * N + 2 * dx]));
      if (dirs.length !== 1) continue;
      let near = false;
      for (let dz = -3; dz <= 3 && !near; dz++) for (let dx = -3; dx <= 3; dx++) { const j = i + dz * N + dx; if (j >= 0 && j < n && LU[j] === 13) { near = true; break; } }
      if (near || zoneHas(world, i, Z.earthworks)) continue;
      cands.push([i, dirs[0]]);
    }
  }
  if (!cands.length) return false;
  const [i0, [dx, dz]] = cands[Math.floor(Math.random() * cands.length)];
  const x0 = i0 % N, z0 = (i0 / N) | 0;
  const len = 2 + Math.floor(Math.random() * (2 + Math.min(4, t.pop / 1500)));
  let built = 0;
  for (let k = 1; k <= len; k++) {
    const x = x0 + dx * k, z = z0 + dz * k;
    if (x < 2 || z < 2 || x >= N - 2 || z >= N - 2) break;
    const j = z * N + x;
    if ((H[j] >= sea || DRY[j]) || LU[j] || zoneHas(world, j, Z.earthworks)) break;
    pave(world, j, t.num, 13);
    H[j] = sea + half + 0.9; world.prevHeight[j] = H[j]; world.water[j] = 0;
    // Deep water dredged along both sides (and off the end)
    const side = [[-dz, dx], [dz, -dx]];
    if (k === len) side.push([dx, dz]);
    for (const [sx, sz] of side) {
      const s = j + sz * N + sx;
      if (LU[s] || (H[s] >= sea || DRY[s])) continue;
      H[s] = Math.min(H[s], sea - 2.8); world.prevHeight[s] = H[s];
      markBerth(world, s);
      if (world.marineHealth) world.marineHealth[s] = 0;
      if (world.silt) world.silt[s] = Math.min(4, world.silt[s] + 0.2);
    }
    built++;
  }
  if (built) t.docks = (t.docks || 0) + 1;
  return built > 0;
}

/**
 * A breakwater: a long mound of boulders (land use 14) piled up from the sea floor out in open
 * water off a busy waterfront, parallel to the shore and a little above high tide, in segments with
 * gaps for the water to change through. The waves break on it instead of the harbour: the water
 * behind is sheltered (sim/coast.js: less wave erosion, sand settles and the beach builds out).
 */
export function buildBreakwater(world, t) {
  const N = world.N, n = N * N, H = world.height, sea = seaOf(world), LU = world.landUse, OW = world.civOwner;
  const half = 0.5 * coastParams.tideRange;
  const R = 10 + Math.sqrt(t.pop) / 2;
  // Which way is open sea from the waterfront: the mean direction to the sea cells around the town
  let sx = 0, sz = 0, fx = 0, fz = 0, nf = 0;
  for (let z = Math.max(2, Math.floor(t.z - R)); z <= Math.min(N - 3, Math.ceil(t.z + R)); z++) {
    for (let x = Math.max(2, Math.floor(t.x - R)); x <= Math.min(N - 3, Math.ceil(t.x + R)); x++) {
      const i = z * N + x;
      if ((H[i] < sea - half && !DRY[i])) { sx += x - t.x; sz += z - t.z; }
      if ((LU[i] === 6 || LU[i] === 13) && OW[i] === t.num) { fx += x; fz += z; nf++; }
    }
  }
  const len0 = Math.hypot(sx, sz);
  if (!nf || len0 < 1) { t.breakwaters = (t.breakwaters || 0) + 1; return false; }
  const ux = sx / len0, uz = sz / len0, px = -uz, pz = ux; // (out to sea, and along the shore)
  // Start from one of the town's quays or docks, a bit to one side for a second, third one
  const ax = fx / nf, az = fz / nf, k = t.breakwaters || 0;
  const side = k === 0 ? 0 : (k % 2 ? 1 : -1) * (8 + 6 * Math.floor((k - 1) / 2));
  for (let d = 6; d <= 16; d++) {
    const cx = ax + ux * d + px * side, cz = az + uz * d + pz * side;
    const L = 9 + Math.floor(Math.random() * (5 + Math.min(10, t.pop / 600)));
    // A crest two cells wide (each stretch joined edge to edge, no diagonal gaps)
    const cells = [], seg = [];
    let ok = true;
    for (let s = -L; s <= L && ok; s++) {
      for (let o = 0; o <= 1 && ok; o++) {
        const x = Math.round(cx + px * s * 0.5 + ux * o), z = Math.round(cz + pz * s * 0.5 + uz * o);
        if (x < 4 || z < 4 || x >= N - 4 || z >= N - 4) { ok = false; break; }
        const i = z * N + x;
        if (cells.includes(i)) continue;
        const depth = sea - H[i];
        if (depth < 1.2 || depth > 14 || LU[i] || zoneHas(world, i, Z.earthworks)) { ok = false; break; }
        // (out in the water, detached: no land within a few cells)
        for (let dz = -3; dz <= 3 && ok; dz++) for (let dx = -3; dx <= 3; dx++) if ((H[i + dz * N + dx] >= sea - half || DRY[i + dz * N + dx]) && LU[i + dz * N + dx] !== 14) { ok = false; break; }
        cells.push(i); seg.push(s);
      }
    }
    if (!ok || cells.length < 10) continue;
    // Piled up in segments (a gap now and then for the tide to flow through), on a skirt of
    // boulders sloping down under the water either side
    const top = sea + half + 1.1, crest = [];
    cells.forEach((i, m) => {
      const sg = seg[m] + L;
      if (sg > 3 && sg < 2 * L - 3 && sg % 13 === 12) return;
      crest.push(i);
      LU[i] = 14; OW[i] = t.num;
      H[i] = top + 0.25 * (((i * 2654435761) >>> 0) / 4294967296); world.prevHeight[i] = H[i];
      world.water[i] = 0; world.vegetation[i] = 0;
      if (world.marineHealth) world.marineHealth[i] = 0;
      if (world.silt) world.silt[i] = Math.min(4, world.silt[i] + 0.3);
    });
    for (const i of crest) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const j = i + dz * N + dx;
      if (LU[j] === 14) continue;
      const toe = sea - half - 0.5;
      if (H[j] < toe) { H[j] = toe; world.prevHeight[j] = toe; }
      for (let ez = -1; ez <= 1; ez++) for (let ex = -1; ex <= 1; ex++) { // (and the skirt's foot)
        const q = j + ez * N + ex, foot = sea - half - 2;
        if (LU[q] !== 14 && H[q] < foot) { H[q] = foot; world.prevHeight[q] = foot; }
      }
    }
    t.breakwaters = k + 1;
    world.dirty = true;
    return true;
  }
  t.breakwaters = k + 1; // (nowhere suitable: do not keep trying)
  return false;
}

/**
 * Waterfront sprawl: the ground behind a busy waterfront fills up with dense streets (warehouses,
 * offices, flats), the nearest open ground to the town's quays and docks first.
 */
export function waterfrontSprawl(world, t, count) {
  const N = world.N, H = world.height, sea = seaOf(world), LU = world.landUse, OW = world.civOwner;
  const half = 0.5 * coastParams.tideRange;
  const R = 8 + Math.sqrt(t.pop) / 2;
  const front = [];
  for (let z = Math.max(1, Math.floor(t.z - R)); z <= Math.min(N - 2, Math.ceil(t.z + R)); z++) for (let x = Math.max(1, Math.floor(t.x - R)); x <= Math.min(N - 2, Math.ceil(t.x + R)); x++) {
    const i = z * N + x;
    if ((LU[i] === 6 || LU[i] === 13) && OW[i] === t.num) front.push([x, z]);
  }
  if (!front.length) return 0;
  const cands = [];
  const D = 5;
  for (const [fx, fz] of front) {
    for (let dz = -D; dz <= D; dz++) for (let dx = -D; dx <= D; dx++) {
      const x = fx + dx, z = fz + dz;
      if (x < 1 || z < 1 || x >= N - 1 || z >= N - 1) continue;
      const i = z * N + x;
      if ((LU[i] && LU[i] !== 1) || (H[i] < sea + half && !DRY[i]) || world.water[i] > 0.3) continue;
      if (zoneHas(world, i, Z.towns) || (world.footpath && world.footpath[i])) continue;
      cands.push([Math.hypot(dx, dz) + Math.random() * 0.8, i]);
    }
  }
  cands.sort((a, b) => a[0] - b[0]);
  let built = 0;
  for (const [, i] of cands) {
    if (built >= count) break;
    if (LU[i] && LU[i] !== 1) continue;
    pave(world, i, t.num, 2);
    built++;
  }
  return built;
}

/**
 * Terraforming: a growing town reshapes the land around it. Hillsides and unwanted slopes are
 * excavated into level terrace benches, and knobs that rise above the town are cut down; the spoil
 * is dumped into the shallow sea along its coast, building new flat land above the tide (land
 * reclamation), or, with no sea in reach, tipped into hollows nearby. Dumping smothers the sea bed,
 * clouds the water with silt and pollutes it. The cut and reclaimed ground is flat, buildable land.
 */
function terraform(world, t, cells) {
  const N = world.N, n = N * N, H = world.height, sea = seaOf(world), LU = world.landUse, TF = world.terraform;
  const half = 0.5 * coastParams.tideRange;
  const R = 8 + Math.sqrt(t.pop) / 3;
  const base = H[t.z * N + t.x];
  let room = digRoom(t); // (the earth its workers can move now: sim/earthworks.js)
  if (room < 6) return 0;
  // Cut: the steepest slopes and highest knobs near the town (not paved or protected)
  const cuts = [];
  for (let z = Math.max(2, Math.floor(t.z - R)); z <= Math.min(N - 3, Math.ceil(t.z + R)); z++) {
    for (let x = Math.max(2, Math.floor(t.x - R)); x <= Math.min(N - 3, Math.ceil(t.x + R)); x++) {
      const i = z * N + x;
      if (H[i] < sea + half + 0.5 || (LU[i] && LU[i] !== 1 && LU[i] !== 3 && LU[i] !== 10) || world.bridge[i] || zoneHas(world, i, Z.earthworks) || world.water[i] > 0.1) continue;
      const d = Math.hypot(x - t.x, z - t.z);
      if (d > R) continue;
      const slope = slopeAt(world, i), rise = H[i] - base;
      if (slope < 0.35 && rise < 5) continue;
      cuts.push([(slope + Math.max(0, rise - 5) * 0.15) * (1.4 - d / R), i]); // (close in to the middle of town first: worth the most there)
    }
  }
  if (!cuts.length) return 0;
  cuts.sort((a, b) => b[0] - a[0]);
  let spoil = 0, moved = 0;
  for (let k = 0; k < Math.min(cells, cuts.length) && moved < room; k++) {
    const i = cuts[k][1];
    // Down toward the terrace bench below (steps of 1.5), and knobs toward the town's level. Only
    // ground above the town is cut: below it the bench is the step above (toward the town), so a
    // cutting is never dug deeper and deeper (each pass a step lower) into a pit; and a cell that
    // already sits on its bench stays put (the small allowance stops rounding errors from cutting
    // it again)
    const rel = (H[i] - base) / 1.5;
    const bench = (rel >= 0 ? Math.floor(rel + 0.02) : Math.ceil(rel - 0.02)) * 1.5 + base;
    const target = Math.max(sea + half + 1.6, Math.min(bench, base + 5)); // (clear of the waves' reach)
    if (H[i] - target <= 0.02) continue;
    // Cut a level platform (about 5 cells across) at the bench height: the high ground is dug
    // away and the low ground filled up to it, so the terrace is a wide, flat step (its riser, the
    // steep face at its edge, is all that's left of the slope)
    const x = i % N, z = (i / N) | 0;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      if (dx * dx + dz * dz > 5) continue;
      const xx = x + dx, zz = z + dz;
      if (xx < 1 || zz < 1 || xx > N - 2 || zz > N - 2) continue;
      const j = zz * N + xx;
      // (streets, works, fields, roads and plantations in the way are re-graded with the terrace,
      // never left standing on a pillar)
      if ((LU[j] && LU[j] !== 1 && LU[j] !== 2 && LU[j] !== 3 && LU[j] !== 4 && LU[j] !== 10) || world.bridge[j] || zoneHas(world, j, Z.earthworks) || (H[j] < sea + half && !DRY[j])) continue;
      if (H[j] > target) { const dh = H[j] - target; H[j] -= dh; spoil += dh; moved += dh; }
      else if (H[j] > target - 3) { const fill = target - H[j]; H[j] = target; spoil -= fill; moved += fill; }
      else continue;
      world.prevHeight[j] = H[j];
      TF[j] = 1;
      world.vegetation[j] = Math.min(world.vegetation[j], 0.1); world.forestAge[j] = 0;
    }
  }
  if (!moved) return 0;
  spendDig(t, moved);
  t.terraformed = (t.terraformed || 0) + 1;
  if (spoil <= 0) { world.dirty = true; return 1; }
  dumpSpoil(world, t, spoil, R);
  world.dirty = true;
  return 1;
}

/** Rock dumped into the sea at cell i (amount `put`): smothers the sea bed, clouds and fouls the water. */
function smother(world, i, put) {
  const N = world.N, n = N * N, H = world.height, sea = seaOf(world), x = i % N, z = (i / N) | 0;
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
    const j = (z + dz) * N + x + dx;
    if (j < 0 || j >= n || (H[j] >= sea || DRY[j])) continue;
    const f = 1 - Math.hypot(dx, dz) / 4.3;
    if (f <= 0) continue;
    if (world.marineHealth) world.marineHealth[j] *= 1 - 0.2 * f;
    if (world.silt) world.silt[j] = Math.min(4, world.silt[j] + 0.25 * put * f);
    if (world.pollution) world.pollution[j] = Math.min(4, world.pollution[j] + 0.05 * put * f);
  }
}

/**
 * A harbour breakwater (mole): spoil tipped from the harbour straight out into the sea, a causeway
 * about three cells wide built up above high tide and faced as a quay, growing longer with the town.
 * The harbour moves out to its tip, into deeper water. Returns the spoil left over.
 */
function buildMole(world, t, spoil) {
  if (t.harbor === undefined || t.harborLake || spoil <= 0.05) return spoil;
  const N = world.N, H = world.height, sea = seaOf(world), LU = world.landUse;
  const top = sea + 0.5 * coastParams.tideRange + 1;
  const maxLen = 4 + Math.floor(t.pop / 300);
  if ((t.mole || 0) >= maxLen) return spoil;
  // Its heading: from the harbour toward the deepest water nearby
  if (!t.moleDir) {
    let best = null, bd = 0;
    const hx = t.harbor % N, hz = (t.harbor / N) | 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      let depth = 0;
      for (let k = 2; k <= 8; k++) {
        const x = hx + dx * k, z = hz + dz * k;
        if (x < 2 || z < 2 || x > N - 3 || z > N - 3) { depth = -1; break; }
        const d = sea - H[z * N + x];
        if (d <= 0) { depth = -1; break; } // (runs back into land)
        depth += d;
      }
      if (depth > bd) { bd = depth; best = [dx, dz]; }
    }
    if (!best) return spoil;
    t.moleDir = best;
  }
  const [dx, dz] = t.moleDir;
  while (spoil > 0.05 && (t.mole || 0) < maxLen) {
    const tip = t.harbor, x = (tip % N) + dx, z = ((tip / N) | 0) + dz;
    if (x < 3 || z < 3 || x > N - 4 || z > N - 4) { t.mole = maxLen; break; }
    const i = z * N + x;
    if (zoneHas(world, i, Z.earthworks) || sea - H[i] > 14) { t.mole = maxLen; break; } // (too deep, or protected)
    // Fill the causeway's cells (the centre line and one either side) up to the top
    const side = dx && dz ? [i - dx, i - dz * N] : dx ? [i - N, i + N] : [i - 1, i + 1];
    let done = true;
    for (const j of [i, ...side]) {
      if (H[j] >= top) continue;
      const put = Math.min(spoil, top - H[j]);
      H[j] += put; world.prevHeight[j] = H[j]; spoil -= put;
      smother(world, j, put);
      if (H[j] < top - 0.01) { done = false; break; }
      world.water[j] = 0; world.vegetation[j] = 0; if (world.humus) world.humus[j] = 0;
      world.terraform[j] = 2;
      if (j !== i) { LU[j] = 6; world.paved[j] = 1; world.civOwner[j] = t.num; }
    }
    if (!done) break;
    // The harbour moves out to the new tip; the old one becomes quay
    LU[tip] = 6;
    world.paved[i] = 1; LU[i] = 5; world.civOwner[i] = t.num;
    t.harbor = i;
    t.mole = (t.mole || 0) + 1;
    t.quay = (t.quay || 0) + 3;
  }
  world.dirty = true;
  return spoil;
}

/**
 * A quarry: a big town picks a hill in its way and cuts it down, a level at a time, until it is
 * level with the town: the hill whose ground would be worth the most to the most people for the
 * least digging, so one close to the middle of a big town comes first, and one out in the country
 * is left alone. It takes on only what its workers can manage (sim/earthworks.js). The rock goes into the harbour's
 * breakwater and to build new land along the coast.
 */
function quarry(world, t) {
  const N = world.N, H = world.height, sea = seaOf(world), LU = world.landUse;
  const base = Math.max(H[t.z * N + t.x], sea + 0.5 * coastParams.tideRange + 1.6); // (the pit floor clear of the waves)
  // (fields, plantations and roads are cut down with the ground around them: the road re-graded,
  // not left standing on a ridge)
  // (streets and works in the way are re-graded too, never left standing on pillars)
  const ok = (j) => (!LU[j] || LU[j] === 1 || LU[j] === 2 || LU[j] === 3 || LU[j] === 4 || LU[j] === 10) && !world.bridge[j] && !zoneHas(world, j, Z.earthworks) && world.water[j] < 0.4;
  const room = digRoom(t);
  if (room < 14) return 0; // (its gangs still busy)
  if (t.quarrySite !== undefined && !t.quarryNear) t.quarrySite = undefined; // (a pit from before, far out in the country)
  // One quarry per town, worked as a single pit: the face
  // moves about inside it, and the pit widens bit by bit (to about 12 cells across) until the hill
  // there is down to the town's level. Only then is a new one opened.
  const pick = () => {
    const sx = t.quarrySite % N, sz = (t.quarrySite / N) | 0, qr = t.quarryR;
    let best = -1, bh = Math.max(base, t.quarryFloorSite === t.quarrySite ? t.quarryFloor : base) + 1.5;
    for (let z = Math.max(2, sz - qr); z <= Math.min(N - 3, sz + qr); z++) for (let x = Math.max(2, sx - qr); x <= Math.min(N - 3, sx + qr); x++) {
      const j = z * N + x;
      if ((x - sx) ** 2 + (z - sz) ** 2 > qr * qr || !ok(j)) continue;
      if (H[j] > bh) { bh = H[j]; best = j; }
    }
    return best;
  };
  let face = -1;
  if (t.quarrySite !== undefined) {
    face = pick();
    while (face < 0 && t.quarryR < 12) { t.quarryR += 2; face = pick(); } // (widen the pit)
    if (face < 0) t.quarrySite = undefined; // (worked out)
  }
  if (t.quarrySite === undefined) {
    const reach = 4 + 2.8 * Math.sqrt(t.pop / PER_FARM_CELL) * Math.max(1, civParams.growth);
    const minD = 5, maxD = reach + 16;
    let best = -1, bs = 0.35;
    for (let z = Math.max(2, Math.floor(t.z - maxD)); z <= Math.min(N - 3, Math.ceil(t.z + maxD)); z += 2) for (let x = Math.max(2, Math.floor(t.x - maxD)); x <= Math.min(N - 3, Math.ceil(t.x + maxD)); x += 2) {
      const j = z * N + x, d = Math.hypot(x - t.x, z - t.z), rise = H[j] - base;
      if (d < minD || d > maxD || rise < 3 || !ok(j)) continue;
      // (what the level ground is worth, against the earth to be moved: a hill, not a mountainside)
      const score = (worthLevelling(world, x, z) * Math.min(1, rise / 5)) / (60 + 45 * rise);
      if (score <= bs) continue;
      if ((world.parkSites || []).some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 5 && (inPark(p, x, z) || edgeDist(p, x, z) < 5))) continue;
      bs = score; best = j;
    }
    if (best < 0) return 0;
    t.quarrySite = best; t.quarryR = 4; t.quarryNear = true;
    // (a haul road out to it)
    const path = Math.hypot((best % N) - t.x, ((best / N) | 0) - t.z) > 9 ? routeRoad(world, t, { x: best % N, z: (best / N) | 0 }) : null;
    if (path && path.length > 1) { if (affordRoad(world, [t], path)) buildRoad(world, path, `${t.name} Quarry Road`); else layDirt(world, path); }
    face = pick();
    if (face < 0) return 0;
  }
  t.quarry = face;
  // The pit's floor: no deeper than the lowest ground around it (out past its walls), so it always
  // drains and never becomes a closed basin; and never below the town's level
  if (t.quarryFloor === undefined || t.quarryFloorSite !== t.quarrySite) {
    const sx = t.quarrySite % N, sz = (t.quarrySite / N) | 0, rr = 26;
    let lo = Infinity;
    for (let a = 0; a < 64; a++) {
      const x = Math.round(sx + Math.cos((a / 64) * Math.PI * 2) * rr), z = Math.round(sz + Math.sin((a / 64) * Math.PI * 2) * rr);
      if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue;
      lo = Math.min(lo, H[z * N + x]);
    }
    t.quarryFloor = Math.max(base + 0.5, Number.isFinite(lo) ? lo : base + 0.5);
    t.quarryFloorSite = t.quarrySite;
  }
  // Cut the top off: everything within the face's reach above the next level down
  const c = t.quarry, cx = c % N, cz = (c / N) | 0;
  const level = Math.max(t.quarryFloor, H[c] - Math.max(0.4, Math.min(1, room / 90)) * 2.2 * Math.max(0.3, civParams.destruction));
  // (the floor is cut level around the face; beyond it the walls are cut back in benches to a
  // slope of about 50°, never a sheer face for the rain to gully into spikes)
  const r = 5, wall = 1.2, R2 = r + 10;
  let spoil = 0;
  for (let dz = -R2; dz <= R2; dz++) for (let dx = -R2; dx <= R2; dx++) {
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d > R2) continue;
    const x = cx + dx, z = cz + dz;
    if (x < 2 || z < 2 || x > N - 3 || z > N - 3) continue;
    const j = z * N + x;
    if (d <= r && Math.hypot(x - (t.quarrySite % N), z - ((t.quarrySite / N) | 0)) > t.quarryR + 1) continue; // (the floor stays inside the pit)
    const allowed = level + Math.max(0, d - r) * wall;
    if (!ok(j) || H[j] <= allowed) continue;
    spoil += H[j] - allowed;
    H[j] = allowed; world.prevHeight[j] = allowed;
    world.water[j] = 0;
    if (LU[j] === 3) continue; // (a road: just lowered and re-laid)
    world.terraform[j] = 1;
    world.vegetation[j] = 0; world.forestAge[j] = 0;
    if (world.soil) world.soil[j] *= 0.3;
    if (world.humus) world.humus[j] = 0;
  }
  t.quarried = (t.quarried || 0) + spoil;
  spendDig(t, spoil);
  // (quarry dust and runoff foul the streams below)
  if (world.riverPollution) world.riverPollution[c] += 0.02 * spoil;
  if (spoil > 0) dumpSpoil(world, t, spoil, 8 + Math.sqrt(t.pop) / 3);
  world.dirty = true;
  return spoil;
}

/**
 * Get rid of a town's spoil (rock and earth dug from cuttings and quarries): first into its harbour's
 * breakwater, pushing it out to sea; then into the shallow sea along its coast, building new land
 * above the tide (reclamation); and with no sea in reach, into hollows nearby.
 */
function dumpSpoil(world, t, spoil, R) {
  const N = world.N, n = N * N, H = world.height, sea = seaOf(world), LU = world.landUse, TF = world.terraform;
  const half = 0.5 * coastParams.tideRange;
  spoil = buildMole(world, t, spoil);
  // Then into the shallow sea along the coast nearby (building new land), else into hollows
  const dumps = [];
  for (let z = Math.max(2, Math.floor(t.z - R - 8)); z <= Math.min(N - 3, Math.ceil(t.z + R + 8)); z++) {
    for (let x = Math.max(2, Math.floor(t.x - R - 8)); x <= Math.min(N - 3, Math.ceil(t.x + R + 8)); x++) {
      const i = z * N + x;
      if (H[i] >= sea + half + 1.6 || DRY[i] || sea - H[i] > 5 || zoneHas(world, i, Z.earthworks)) continue;
      if (world.berth && world.berth[i]) continue; // (dredged berths beside the quays and docks are kept deep)
      let shoreNext = false;
      for (const j of [i - 1, i + 1, i - N, i + N]) if ((H[j] >= sea + half || DRY[j])) shoreNext = true;
      if (!shoreNext) continue; // (built out from the shore)
      dumps.push([-Math.hypot(x - t.x, z - t.z) - (sea - H[i]) * 0.5, i]);
    }
  }
  dumps.sort((a, b) => b[0] - a[0]);
  for (let k = 0; k < dumps.length && spoil > 0.01; k++) {
    const i = dumps[k][1], x = i % N, z = (i / N) | 0;
    const need = sea + half + 1.6 - H[i], put = Math.min(spoil, need, 1.2);
    H[i] += put; world.prevHeight[i] = H[i]; spoil -= put;
    if (H[i] >= sea + half + 1.55) { TF[i] = 2; world.water[i] = 0; world.vegetation[i] = 0; if (world.humus) world.humus[i] = 0; }
    smother(world, i, put); // (the dumped rock and soil smother the sea bed, cloud and foul the water)
  }
  // (no sea to take it: into the hollows near town)
  // (those nearest the middle of town first, where level ground is worth the most)
  if (spoil > 0.01) {
    const hollows = [];
    for (let z = Math.max(2, Math.floor(t.z - R)); z <= Math.min(N - 3, Math.ceil(t.z + R)); z++) for (let x = Math.max(2, Math.floor(t.x - R)); x <= Math.min(N - 3, Math.ceil(t.x + R)); x++) {
      const i = z * N + x;
      if (LU[i] || (H[i] < sea && !DRY[i]) || (world.shipCanal && world.shipCanal[i]) || world.water[i] > 0.3 || zoneHas(world, i, Z.earthworks)) continue;
      const deep = (H[i - 1] + H[i + 1] + H[i - N] + H[i + N]) * 0.25 - H[i];
      if (deep >= 0.2) hollows.push([Math.hypot(x - t.x, z - t.z) - 3 * deep, i, deep]);
    }
    hollows.sort((p, q) => p[0] - q[0]);
    for (const [, i, deep] of hollows) {
      if (spoil <= 0.01) break;
      const put = Math.min(spoil, deep);
      H[i] += put; world.prevHeight[i] = H[i]; spoil -= put; TF[i] = 1;
    }
  }
  world.dirty = true;
}

/**
 * A dam: a town past ~700 people walls off a river valley near it (a concrete wall across the
 * valley, its crest about 4 above the river), and a reservoir fills behind it: a water supply for
 * the town. The dam blocks fish swimming upriver, traps the river's sediment, and its building and
 * works pollute the river.
 */
function buildDam(world, t) {
  const N = world.N, H = world.height, D = world.water, sea = seaOf(world), LU = world.landUse;
  let best = -1, bs = -1e9;
  for (let z = Math.max(8, t.z - 25); z <= Math.min(N - 9, t.z + 25); z++) for (let x = Math.max(8, t.x - 25); x <= Math.min(N - 9, t.x + 25); x++) {
    const i = z * N + x;
    if (D[i] < 0.05 || (H[i] < sea + 3 && !DRY[i]) || LU[i] || zoneHas(world, i, Z.earthworks)) continue;
    const vx = world.velX[i], vz = world.velZ[i], sp = Math.hypot(vx, vz);
    if (sp < 0.05) continue;
    // A narrow valley: the ground rises steeply on both sides across the flow
    const px = -vz / sp, pz = vx / sp;
    let sides = 0;
    for (const sgn of [-1, 1]) {
      for (let k = 2; k <= 7; k++) {
        const j = Math.round(z + pz * k * sgn) * N + Math.round(x + px * k * sgn);
        if (H[j] - H[i] > 4) { sides++; break; }
      }
    }
    if (sides < 2) continue;
    const score = sp * 2 - Math.hypot(x - t.x, z - t.z) * 0.05;
    if (score > bs) { bs = score; best = i; }
  }
  if (best < 0) return false;
  const x = best % N, z = (best / N) | 0, sp = Math.hypot(world.velX[best], world.velZ[best]);
  const px = -world.velZ[best] / sp, pz = world.velX[best] / sp;
  const crest = H[best] + 4;
  for (let k = -8; k <= 8; k++) {
    const j = Math.round(z + pz * k) * N + Math.round(x + px * k);
    if (H[j] >= crest) continue; // (the valley side: the wall ends)
    for (const jj of [j, j + 1, j + N]) {
      if (H[jj] >= crest) continue;
      H[jj] = crest; world.prevHeight[jj] = crest; world.water[jj] = 0;
      LU[jj] = 7; world.paved[jj] = 1; world.civOwner[jj] = t.num; world.vegetation[jj] = 0;
      if (world.dam) world.dam[jj] = 2; // (fish cannot get past)
    }
  }
  // The work muddies and fouls the river below
  for (let k = 0; k < 40; k++) world.riverPollution[best] += 0.05;
  t.dam = best;
  world.dirty = true;
  return true;
}

/**
 * Dig a channel along `path` (grid points from its head to its end), sloping gently down from
 * `startLevel`: an irrigation canal (kind 1) carrying water from a river or lake out to the fields,
 * or a sewer (kind 2) carrying the town's waste down to a river or the sea. The trench is cut
 * through any higher ground on the way.
 */
function digChannel(world, path, startLevel, kind, owner) {
  const N = world.N, H = world.height, sea = seaOf(world), cells = [];
  let level = startLevel;
  let last = -1;
  for (const p of path) {
    const i = Math.round(p.z) * N + Math.round(p.x);
    if (i === last) continue;
    last = i;
    level -= 0.04;
    const lu = world.landUse[i];
    // (canals cross open land and fields; sewers also run under the town's streets and works)
    if ((H[i] < sea && !DRY[i]) || (lu && lu !== 1 && lu !== 8 && lu !== 9 && !(kind === 2 && (lu === 2 || lu === 4)))) continue;
    if (lu === 2 || lu === 4) world.paved[i] = 0;
    const bed = Math.min(H[i] - 0.3, level);
    if (bed < sea) break;
    H[i] = bed; world.prevHeight[i] = bed;
    world.channel[i] = kind;
    world.landUse[i] = kind === 1 ? 8 : 9;
    world.civOwner[i] = owner;
    world.vegetation[i] = 0;
    cells.push(i);
  }
  world.dirty = true;
  return cells;
}

/** A straight-ish route from a to b as grid points (one per cell). */
function linePath(a, b) {
  const pts = [], len = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
  for (let k = 0; k <= len; k++) pts.push({ x: a.x + ((b.x - a.x) * k) / len, z: a.z + ((b.z - a.z) * k) / len });
  return pts;
}

/**
 * Irrigation canal: from the river or lake nearest the town's dry fields, out to the middle of them.
 * (Once it carries water, the fields along it can be irrigated.)
 */
function digCanal(world, t, NW) {
  const N = world.N, LU = world.landUse, OW = world.civOwner, H = world.height, sea = seaOf(world);
  let sx = 0, sz = 0, c = 0;
  for (let z = Math.max(0, t.z - 45); z <= Math.min(N - 1, t.z + 45); z++) for (let x = Math.max(0, t.x - 45); x <= Math.min(N - 1, t.x + 45); x++) {
    const i = z * N + x;
    if (LU[i] === 1 && OW[i] === t.num && !world.irrigated[i]) { sx += x; sz += z; c++; }
  }
  if (c < 6) return false;
  const fx = sx / c, fz = sz / c;
  // The nearest fresh water to the dry fields (within 30 cells)
  let src = -1, bd = 30;
  for (let z = Math.max(0, Math.round(fz) - 30); z <= Math.min(N - 1, Math.round(fz) + 30); z++) for (let x = Math.max(0, Math.round(fx) - 30); x <= Math.min(N - 1, Math.round(fx) + 30); x++) {
    const i = z * N + x;
    if ((H[i] < sea && !DRY[i]) || world.water[i] < 0.08 || world.channel[i]) continue;
    const d = Math.hypot(x - fx, z - fz);
    if (d < bd && d > 3) { bd = d; src = i; }
  }
  if (src < 0) return false;
  digChannel(world, linePath({ x: src % N, z: (src / N) | 0 }, { x: fx, z: fz }), H[src] + world.water[src] - 0.1, 1, t.num);
  t.canals = (t.canals || 0) + 1;
  return true;
}

/** The nearest open-sea cell to (x, z) anywhere on the map, or -1 if there is no sea. */
function nearestSea(world, x, z) {
  const N = world.N, H = world.height, sea = seaOf(world);
  let best = -1, bd = Infinity;
  for (let zz = 1; zz < N - 1; zz++) for (let xx = 1; xx < N - 1; xx++) {
    const i = zz * N + xx;
    if ((H[i] >= sea - 0.3 || DRY[i])) continue;
    const d = (xx - x) * (xx - x) + (zz - z) * (zz - z);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/** How well a cell would grow trees (0 unsuitable): its forest now, or a climate, soil and water for one. */
function forestSuitability(world, i) {
  const T = world.temperature[i], soil = world.soil ? world.soil[i] : 0.5, wet = world.precip ? world.precip[i] : 0.5;
  if (T < 0 || T > 29 || (world.snow && world.snow[i] > 0.5) || (world.ice && world.ice[i] > 0.05)) return 0;
  if (slopeAt(world, i) > 1) return 0;
  const climate = Math.min(1, Math.max(0, (T - 0) / 6)) * Math.min(1, Math.max(0, (30 - T) / 5)) * Math.min(1, Math.max(0, (wet - 0.2) * 2.5)) * Math.min(1, soil * 1.8);
  return Math.max(world.vegetation[i] > 0.62 ? 0.7 + 0.3 * world.vegetation[i] : 0, climate);
}

/**
 * Timber plantations: a town keeps about twice as much land under timber as under fields, on land
 * where forest grows: blocks of woodland it lets grow to full forest, clear-fells for wood when the
 * trees are grown (a stand at a time), and replants to grow again. A road runs from the town centre
 * out to each plantation.
 */
function timberStep(world, t, farmCells, R) {
  const N = world.N, H = world.height, sea = seaOf(world), LU = world.landUse, OW = world.civOwner;
  const V = world.vegetation, TD = world.treeDensity;
  if (!t.plantations) t.plantations = [];
  // Tend, and clear-fell: once most of a plantation's trees are grown, the whole plantation is cut
  // at once, and the natural forest next to it is felled with it (taken into the plantation, to be
  // replanted with it)
  const FS = world.farmSoil;
  let woodNow = 0;
  const N2 = N * N, fell = (i) => {
    // (the wood it yields: more from grown trees; in a native plantation, wild pine that got in is no timber)
    const yieldWood = V[i] * (civParams.invasive || !world.invasive ? 1 : 1 - world.invasive[i]);
    world.woodCut = (world.woodCut || 0) + yieldWood;
    woodNow += yieldWood;
    V[i] = world.plantedField && world.plantedField[i] ? 0.3 : 0.2; if (TD) TD[i] *= 0.08; world.forestAge[i] = 0; // (felled, and replanted with saplings at once)
    if (world.soil) world.soil[i] *= 0.92; // (the bare ground washing a little soil away)
    FS[i] = Math.max(0, FS[i] - 0.18); // (each crop of timber takes nutrients out with it)
    if (world.humus) world.humus[i] *= 0.7; // (and the clear-fell strips the soil: hauled, rutted, washed off)
  };
  const HU = world.humus;
  let cells = 0, cut = 0;
  const ready = [];
  if (t.fellRest > 0) t.fellRest--;
  if (!world.timberRest || world.timberRest.length !== N2) world.timberRest = new Uint8Array(N2);
  const REST = world.timberRest;
  for (const pl of t.plantations) {
    let alive = 0, grown = 0;
    // A painted plantation resting (its soil worn out): left alone, neither tended nor felled, the
    // trees growing back wild and the soil slowly recovering, until the town takes it up again
    if (pl.resting) {
      let soil = 0, depth = 0;
      for (const i of pl.cells) {
        if (LU[i] !== 10 || OW[i] !== t.num) continue;
        alive++;
        REST[i] = 1;
        FS[i] = Math.min(1, FS[i] + 0.0025);
        if (HU) HU[i] = Math.min(1, HU[i] + 0.002 * (1 - HU[i]) * (0.3 + V[i]));
        soil += FS[i]; depth += HU ? HU[i] : 1;
      }
      pl.soil = alive ? soil / alive : 0; pl.depth = alive ? depth / alive : 0;
      pl.alive = alive; cells += alive;
      continue;
    }
    // (a town-made plot far bigger than the plot size, e.g. one that took in a whole forest, is cut
    // back to the plot nearest its centre; the rest goes back to the wild)
    const plLimited = isLimited(world, Math.max(0, Math.min(N - 1, pl.z)) * N + Math.max(0, Math.min(N - 1, pl.x)));
    pl.limited = plLimited;
    if (pl.cool > 0) pl.cool--;
    const plotCap = plLimited ? Math.max(10, Math.round(civParams.plotSize * 0.25)) : civParams.plotSize;
    if (!pl.painted && pl.cells.length > plotCap * 1.5) {
      const keep = pl.cells.filter((i) => LU[i] === 10 && OW[i] === t.num)
        .sort((a, b) => Math.hypot((a % N) - pl.x, ((a / N) | 0) - pl.z) - Math.hypot((b % N) - pl.x, ((b / N) | 0) - pl.z));
      for (const i of keep.slice(plotCap)) { LU[i] = 0; OW[i] = 0; REST[i] = 0; }
      pl.cells = keep.slice(0, plotCap);
    }
    for (const i of pl.cells) {
      if (LU[i] !== 10 || OW[i] !== t.num) continue;
      alive++;
      REST[i] = 0;
      if (V[i] > 0.82) grown++;
      else { const g = (0.3 + 0.7 * FS[i]) * (HU ? 0.35 + 0.65 * Math.min(1, HU[i] * 2.5) : 1) * (world.plantedField && world.plantedField[i] ? 3 : 1) /* (old fields, planted out: three times as fast) */; V[i] = Math.min(0.88, V[i] + 0.015 * g); if (TD) TD[i] = Math.min(1, TD[i] + 0.012 * g); } // (replanted fast-growing stock, tended: slower on worn soil)
    }
    // (ready to fell once its trees have grown back almost all over; the town picks which below)
    if (!pl.id) pl.id = Math.random().toString(36).slice(2, 8);
    // (in a limited-harvest zone: only when it has grown back fully, and long after the last cut)
    const noTimber = !pl.painted && zoneHas(world, Math.max(0, Math.min(N - 1, pl.z)) * N + Math.max(0, Math.min(N - 1, pl.x)), Z.timber);
    if (alive && grown >= (pl.limited ? 0.95 : 0.8) * alive && !(pl.cool > 0) && !noTimber) ready.push(pl);
    // Worn out: once a plantation's soil is exhausted it is abandoned to recover (left to the wild,
    // its soil slowly coming back), and a new plantation is started on fresh land elsewhere
    if (alive) {
      let soil = 0, depth = 0;
      for (const i of pl.cells) if (LU[i] === 10 && OW[i] === t.num) { soil += FS[i]; depth += HU ? HU[i] : 1; }
      pl.soil = soil / alive;
      pl.depth = depth / alive;
      // (worn out: its nutrients gone, or its soil stripped too thin to grow another crop)
      // (a plantation you painted is kept for good: felled and replanted, regrowing more slowly as its
      // soil wears, but never given up)
      if ((pl.soil < 0.3 || pl.depth < 0.1) && (pl.felled || 0) >= 1) { // (after at least one crop)
        if (pl.painted) { pl.resting = true; pl.felled = 0; } // (a painted one is rested, not given up)
        else {
          for (const i of pl.cells) if (LU[i] === 10 && OW[i] === t.num) { LU[i] = 0; OW[i] = 0; }
          t.platsRetired = (t.platsRetired || 0) + 1;
          alive = 0;
        }
      }
    }
    pl.alive = alive;
    cells += alive;
  }
  // Felling, one plot at a time in rotation: the town cuts one plot, then waits, and the next plot it
  // cuts is a different one (never the same plot twice running while it has another), the one that
  // has gone longest since it was last felled. The others grow back meanwhile.
  const working = t.plantations.filter((pl) => !pl.resting && pl.alive > 0);
  if (ready.length && (t.fellRest || 0) <= 0) {
    const choices = working.length > 1 ? ready.filter((pl) => pl.id !== t.lastPlot) : ready;
    let pl = null;
    for (const c of choices) if (!pl || (c.lastFell ?? -1) < (pl.lastFell ?? -1)) pl = c;
    if (pl) {
      t.fellCount = (t.fellCount || 0) + 1;
      pl.lastFell = t.fellCount;
      t.lastPlot = pl.id;
      t.fellRest = Math.max(8, Math.round(30 / Math.max(1, working.length)));
      const live = pl.cells.filter((i) => LU[i] === 10 && OW[i] === t.num);
      for (const i of live) fell(i);
      cut += live.length;
      // (and the forest around it, all of it that joins on)
      // (no bigger than the plot size, or than you painted it)
      const capF = pl.limited ? Math.max(Math.round(civParams.plotSize * 0.25), pl.painted ? live.length : 0) : Math.max(civParams.plotSize, pl.painted ? live.length : 0);
      if (pl.limited) pl.cool = 90; // (left a long while before it may be cut again)
      const seen = new Uint8Array(N2), q = [];
      for (const i of live) seen[i] = 1;
      for (const i of live) for (const k of [i - 1, i + 1, i - N, i + N]) if (k >= 0 && k < N2 && !seen[k]) { seen[k] = 1; q.push(k); }
      for (let h = 0; h < q.length && pl.alive < capF; h++) {
        const j = q[h], x = j % N, z = (j / N) | 0;
        if (x < 2 || z < 2 || x > N - 3 || z > N - 3) continue;
        if (LU[j] || V[j] <= 0.6 || FS[j] < 0.5 || (HU && HU[j] < 0.15) || (H[j] < sea + 0.5 && !DRY[j]) || world.water[j] > 0.1 || zoneHas(world, j, Z.timber)) continue;
        fell(j); LU[j] = 10; OW[j] = t.num; pl.cells.push(j); cut++; pl.alive++; cells++;
        for (const k of [j - 1, j + 1, j - N, j + N]) if (!seen[k]) { seen[k] = 1; q.push(k); }
      }
      pl.felled = (pl.felled || 0) + 1;
      world.dirty = true;
    }
  }
  t.plantations = t.plantations.filter((pl) => pl.alive > 0);
  // Rotation among the painted plantations: while none is being worked, the rested one whose soil
  // has come back best (nutrients 60%, some depth of soil) is taken up again
  const painted = t.plantations.filter((pl) => pl.painted);
  if (painted.length && !painted.some((pl) => !pl.resting)) {
    let best = null;
    for (const pl of painted) if (pl.soil >= 0.6 && pl.depth >= 0.2 && (!best || pl.soil + pl.depth > best.soil + best.depth)) best = pl;
    if (best) { best.resting = false; for (const i of best.cells) REST[i] = 0; world.dirty = true; }
  }
  t.timberCells = cells;
  t.timberCut = (t.timberCut || 0) * 0.9 + cut;
  // (the felled wood goes into the town's stock; its average income, for when the stock runs dry)
  t.woodStock = (t.woodStock ?? 40) + woodNow;
  t.woodIn = (t.woodIn || 0) * 0.95 + woodNow * 0.05;
  // Short of timber: the town plants trees on land of its own, worn fields first, then paved lots and
  // the outer streets and works (convertTownLand)
  const reserve = t.woodStock / Math.max(0.01, t.woodNeed || 0.01);
  if (t.woodNeed && (t.woodSupply ?? 1) < 0.95 && reserve < 10) t.woodShort = (t.woodShort || 0) + 1;
  else if (reserve > 30 || !t.woodNeed) t.woodShort = 0;
  if (t.convertRest > 0) t.convertRest--;
  if (civParams.timberConversion !== false && t.woodShort > 3 && !(t.convertRest > 0) && t.pop >= 60) t.convertRest = convertTownLand(world, t, farmCells) ? 45 : 15;
  // New plantations: about twice the land of its fields. Every village must have one: a village
  // without one looks twice as far afield, and failing that turns some of its own fields over to
  // timber
  // A town keeps 2 to 4 plots to rotate among: it always starts a second one, and goes on to up to
  // four while it has less wood put by than it should and its timber land is under twice its farmland (with Extra plantations on, without limit)
  const plots = t.plantations.filter((pl) => !pl.resting).length;
  const need = (plots === 0 && t.pop >= 20) || (plots < 2 && t.pop >= 60);
  const more = civParams.extraPlantations;
  dropStrayPlots(world, t);
  if (!need && ((!more && (cells >= 2 * farmCells || plots >= (reserve > 30 ? 2 : 4))) || t.pop < (more ? 20 : 80) || Math.random() > 0.5 * civParams.growth)) return;
  const plot = newPlot(world, t, R, need); // (against its other plots, in the one large forest: sim/timberDistricts.js)
  if (!plot) { if (need && plots === 0) convertFieldsToTimber(world, t); return; } // (only for a village with none at all)
  const best = plot, claimed = plot.cells;
  t.plantations.push({ x: best.x, z: best.z, cells: claimed, alive: claimed.length });
  // (reached by a dirt logging road, loggingRoads: not a paved road of its own for every plot, which
  // over the centuries filled the map with them)
  world.dirty = true;
}

/**
 * A village with nowhere to plant timber turns a block of its own fields over to it: the fields
 * that would grow trees best, planted with saplings (the village farms elsewhere, or less).
 */
function convertFieldsToTimber(world, t) {
  const N = world.N, LU = world.landUse, OW = world.civOwner, V = world.vegetation;
  let best = -1, bs = -1;
  const R = 4 + 2.8 * Math.sqrt(t.pop / PER_FARM_CELL) * Math.max(1, civParams.growth);
  for (let z = Math.max(3, Math.floor(t.z - R * 2)); z <= Math.min(N - 4, Math.ceil(t.z + R * 2)); z++) for (let x = Math.max(3, Math.floor(t.x - R * 2)); x <= Math.min(N - 4, Math.ceil(t.x + R * 2)); x++) {
    const i = z * N + x;
    if (LU[i] !== 1 || OW[i] !== t.num) continue;
    const sc = forestSuitability(world, i) + 0.002 * Math.hypot(x - t.x, z - t.z); // (the outer fields first)
    if (sc > bs) { bs = sc; best = i; }
  }
  if (best < 0) return false; // (even in dry country: a watered, tended woodlot)
  const bx = best % N, bz = (best / N) | 0, r = 4, claimed = [];
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (dx * dx + dz * dz > r * r + 1) continue;
    const j = (bz + dz) * N + bx + dx;
    const ownField = LU[j] === 1 && OW[j] === t.num;
    if (!ownField && (LU[j] || zoneHas(world, j, Z.timber) || world.water[j] > 0.1 || (world.height[j] < seaOf(world) + 0.5 && !DRY[j]))) continue;
    LU[j] = 10; OW[j] = t.num; world.irrigated[j] = 0;
    if (V[j] < 0.35) V[j] = 0.35; // (planted with saplings)
    if (ownField) { if (!world.plantedField) world.plantedField = new Uint8Array(N * N); world.plantedField[j] = 1; } // (ploughed field: planted out with nursery stock)
    claimed.push(j);
  }
  if (!claimed.length) return false;
  t.plantations.push({ x: bx, z: bz, cells: claimed, alive: claimed.length, fromFields: true });
  world.dirty = true;
  return true;
}

/**
 * A town short of timber turns a block of its own land over to trees: the block (of the plot size,
 * at most about 60 cells) that would cost it least. Worn-out fields go first, then paved lots, then
 * streets of houses and works at its edge, whose paving is broken up. Never its centre, harbour or
 * roads, nor ground closed to plantations; at most a third of its fields and an eighth of its
 * streets at once. Returns the number of cells planted.
 */
export function convertTownLand(world, t, farmCells = 0) {
  const N = world.N, n = N * N, LU = world.landUse, OW = world.civOwner, FS = world.farmSoil, TC = world.townCore;
  const own = [];
  let built = 0;
  const R = Math.ceil(12 + 5.6 * Math.sqrt(t.pop / PER_FARM_CELL) * Math.max(1, civParams.growth));
  for (let z = Math.max(3, t.z - R); z <= Math.min(N - 4, t.z + R); z++) for (let x = Math.max(3, t.x - R); x <= Math.min(N - 4, t.x + R); x++) {
    const i = z * N + x;
    if (OW[i] !== t.num) continue;
    if (LU[i] === 2 || LU[i] === 4) built++;
    if (LU[i] === 1 || LU[i] === 15 || LU[i] === 2 || LU[i] === 4) own.push(i);
  }
  if (!own.length) return 0;
  const inner = 2 + 0.6 * Math.sqrt(built / Math.PI);
  const worth = (i) => {
    if (OW[i] !== t.num || zoneHas(world, i, Z.timber) || (TC && TC[i])) return 0;
    const u = LU[i], T = world.temperature[i];
    if (T < 1 || T > 29 || Math.hypot((i % N) - t.x, ((i / N) | 0) - t.z) < inner) return 0;
    return u === 1 ? 0.7 + 0.5 * (1 - FS[i]) : u === 15 ? 0.6 : u === 2 ? 0.3 : u === 4 ? 0.25 : 0;
  };
  const r = Math.max(2, Math.min(4, Math.round(Math.sqrt(civParams.plotSize / Math.PI))));
  let best = -1, bs = 4;
  for (let k = 0; k < 160; k++) {
    const c = own[(Math.random() * own.length) | 0];
    let v = 0;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dz * dz <= r * r + 1) { const j = c + dz * N + dx; if (j >= 0 && j < n) v += worth(j); }
    if (v > bs) { bs = v; best = c; }
  }
  if (best < 0) return 0;
  let fieldsLeft = Math.floor(farmCells / 3), builtLeft = Math.floor(built / 8);
  const claimed = [], took = { field: 0, built: 0 };
  if (!world.plantedField || world.plantedField.length !== n) world.plantedField = new Uint8Array(n);
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (dx * dx + dz * dz > r * r + 1) continue;
    const j = best + dz * N + dx;
    if (j < 0 || j >= n || !(worth(j) > 0)) continue;
    if (LU[j] === 1) { if (fieldsLeft-- <= 0) continue; took.field++; }
    else {
      if (LU[j] !== 15 && builtLeft-- <= 0) continue;
      took.built++;
      // (the paving broken up and carted off, and soil brought in)
      world.paved[j] = 0; world.roadCond[j] = 0;
      if (world.paveScar) world.paveScar[j] = 0;
      if (world.humus) world.humus[j] = Math.max(world.humus[j], 0.25);
    }
    LU[j] = 10; OW[j] = t.num; world.irrigated[j] = 0; world.plantedField[j] = 1;
    FS[j] = Math.max(FS[j], 0.5);
    world.vegetation[j] = 0.35;
    claimed.push(j);
  }
  if (!claimed.length) return 0;
  t.plantations.push({ x: best % N, z: (best / N) | 0, cells: claimed, alive: claimed.length, fromFields: true });
  logPopEvent(world, t, `short of timber: planted trees on ${took.field ? `${took.field} cells of its fields` : ''}${took.field && took.built ? ' and ' : ''}${took.built ? `${took.built} cells of lots and streets` : ''}`);
  world.dirty = true;
  return claimed.length;
}

/**
 * Fires set by people: farmers burn forest to clear it for fields (slash and burn), and fires get
 * away from towns by accident, far more often in a dry season. Either can escape into a wildfire.
 */
function manMadeFires(world, t, newFarms) {
  const N = world.N, V = world.vegetation;
  const dry = drySeason();
  // Clearing by fire: some of the forest turned into fields is burnt off first
  for (const i of newFarms) if (Math.random() < 0.3 * civParams.destruction && world.fire[i] <= 0 && !zoneHas(world, i, Z.fires)) world.fire[i] = 0.7;
  // Accidents: a stray spark at the town's edge, more people, more risk, worst when it's dry
  if (Math.random() < 0.0015 * Math.min(4, t.pop / 300) * (0.25 + 3 * dry)) {
    const R = 6 + Math.sqrt(t.pop) / 3, a = Math.random() * Math.PI * 2;
    const x = Math.round(t.x + Math.cos(a) * R), z = Math.round(t.z + Math.sin(a) * R);
    if (x > 1 && z > 1 && x < N - 2 && z < N - 2) {
      const i = z * N + x;
      if (V[i] > 0.4 && world.water[i] < 0.05 && !(world.snow && world.snow[i] > 0.2) && !zoneHas(world, i, Z.fires)) { world.fire[i] = 0.8; t.lastFire = seasonParams.year || 1; }
    }
  }
}

/**
 * The fleet at work: the boats fish the sea around the harbour, catching whatever lives under the
 * water (your sea animals among it), trawling the sea bed (seagrass, kelp and coral are torn up),
 * and fouling the water a little. Returns the food landed. An overfished, wrecked sea yields less.
 */
export function fishing(world, t) {
  const N = world.N, H = world.height, sea = seaOf(world), boats = t.boats;
  const hx = t.harbor % N, hz = (t.harbor / N) | 0, FR = 10 + 3 * Math.sqrt(boats);
  t.fishRange = FR;
  let prod = 0, cells = 0, caught = 0, stock = 0, cap = 0;
  // Quotas: when the town's fishing grounds have run low (under half), it cuts its catch back hard
  // so they can recover, and fishes freely again once they have
  // (t.fishGrounds: how full its grounds are, as a share of what the water there can hold; under a
  // quota the catch is cut back from half full, and stopped altogether near a collapse)
  const quota = civParams.fishingQuotas && t.fishGrounds !== undefined && t.fishGrounds < 0.5 ? Math.max(0, (t.fishGrounds - 0.25) / 0.25) : 1;
  t.quota = quota < 1;
  const seaAnimals = (world.animals || []).filter((a) => a.habitat === 'sea' || a.habitat === 'coast' || a.habits.runsRivers);
  for (let z = Math.max(0, Math.floor(hz - FR)); z <= Math.min(N - 1, Math.ceil(hz + FR)); z++) {
    for (let x = Math.max(0, Math.floor(hx - FR)); x <= Math.min(N - 1, Math.ceil(hx + FR)); x++) {
      const i = z * N + x;
      if ((H[i] >= sea || DRY[i]) || zoneHas(world, i, Z.fishing)) continue; // (not in a marine reserve)
      const d = Math.hypot(x - hx, z - hz);
      if (d > FR) continue;
      // (fishing effort here; with quotas, cut back as the town's grounds run low)
      const e = boats * 0.0035 * (1 - d / FR) / Math.max(1, FR / 10) * quota;
      const FS = world.fishStock;
      // (how full the grounds are, weighted by where the boats fish hardest: near the harbour)
      if (FS) { const wgt = 1 - d / FR; stock += FS[i] * wgt; cap += (world.fishK ? world.fishK[i] : 1) * wgt; FS[i] = Math.max(0, FS[i] - FS[i] * Math.min(0.3, 0.4 * e)); }
      const m = world.marine ? world.marine[i] : -1, hl = world.marineHealth ? world.marineHealth[i] : 1;
      // The catch depends on a living sea: healthy beds, oxygen, clean water
      prod += (0.35 + 0.65 * (isLivingBed(m) ? hl : 0.5)) * (world.oxygen ? world.oxygen[i] : 1) * (1 - Math.min(0.6, (world.pollution ? world.pollution[i] : 0) * 0.3));
      cells++;
      // (trawling: deep coral reefs, slow to grow and brittle, are wrecked fastest)
      if (isLivingBed(m) && world.marineHealth) world.marineHealth[i] = Math.max(0, hl - 0.25 * e * (m === MARINE_ID.deepcoral ? 3 : 1));
      if (world.pollution) world.pollution[i] = Math.min(4, world.pollution[i] + 0.04 * e);       // (fuel, bilge, waste)
      for (const a of seaAnimals) {
        const F = world['animal_' + a.id];
        if (!F || F[i] <= 0) continue;
        const take = F[i] * Math.min(0.25, 3 * e);
        F[i] -= take; caught += take;
      }
    }
  }
  t.catch = caught;
  // (how much fish the town's grounds hold: the catch is only what's there)
  t.fishGrounds = cells && world.fishStock && cap > 0 ? stock / cap : 1;
  return boats * 40 * (cells ? prod / cells : 0) * (world.fishStock ? Math.min(1, t.fishGrounds * 1.3) : 1) * quota + caught * 1500;
}

function seaOf(world) { return world.meanSea !== undefined && world.meanSea > -999 ? world.meanSea : -1e9; }

/** How fertile cell i is for farming (0..1): wet-enough soil, flat, a growing season. */
function fertility(world, i, slope) {
  const T = world.temperature[i], soil = world.soil ? world.soil[i] : 0.5;
  const moist = soil < 0.15 ? 0 : soil < 0.35 ? (soil - 0.15) / 0.2 : soil < 0.9 ? 1 : 0.6; // (not swamp)
  const warm = Math.max(0, Math.min(1, (T - 2) / 8)) * Math.max(0, Math.min(1, (30 - T) / 6));
  const flat = Math.max(0, 1 - slope / 0.45);
  return moist * warm * flat * (0.6 + 0.4 * (world.humus ? world.humus[i] : 0.5));
}

function slopeAt(world, i) {
  const N = world.N, H = world.height, x = i % N, z = (i / N) | 0;
  const gx = (H[x < N - 1 ? i + 1 : i] - H[x > 0 ? i - 1 : i]) * 0.5, gz = (H[z < N - 1 ? i + N : i] - H[z > 0 ? i - N : i]) * 0.5;
  return Math.sqrt(gx * gx + gz * gz);
}

/**
 * How good cell i is to settle (0..1): climate, water, land, resources, safety. `near` holds
 * neighbourhood fields (fresh water, sea, fertile land, forest) from siteFields().
 */
export function siteScore(world, i, near) {
  const H = world.height, sea = seaOf(world);
  if ((H[i] < sea + 1 && !DRY[i]) || world.water[i] > 0.1 || (world.lava && world.lava[i] > 0) || (world.ice && world.ice[i] > 0.05) || zoneHas(world, i, Z.towns)) return 0;
  const T = world.temperature[i];
  // (temperate country, a yearly mean of about 8–18 °C, is much the best; cold and hot fall off fast)
  const climate = (Math.max(0, Math.min(1, (T - 2) / 6)) * Math.max(0, Math.min(1, (26 - T) / 8))) ** 1.3;
  // (level ground, and level all round, not a ledge on a steep hillside)
  const slope = Math.max(slopeAt(world, i), 1.2 * near.slope[i]);
  const flat = slope > 1 || slopeAt(world, i) > 0.45 ? 0 : 0.04 + 0.96 * Math.max(0, 1 - slope / 0.32) ** 1.5; // (hill country: only where there's nothing better)
  const water = Math.min(1, near.fresh[i] * 3 + near.sea[i] * 1.2);       // a river, lake or the coast
  const land = Math.min(1, near.fertile[i] * 1.4) ** 1.4;                    // farmland around, deep and rich
  // (the flats beside a river: level, watered, with the river's silt for soil)
  const bottom = 1 + 0.8 * Math.min(1, near.fresh[i] * 4) * flat * (world.valley ? Math.max(0.4, Math.min(1, 0.6 + world.valley[i])) : 0.7);
  const resources = 0.6 + 0.25 * Math.min(1, near.forest[i] * 2) + 0.15 * Math.min(1, near.sea[i] * 3); // timber, fish
  const flood = (H[i] < sea + 2 && !DRY[i]) ? 0.5 : 1;
  const crowd = (world.towns || []).some((t) => Math.hypot(t.x - (i % world.N), t.z - ((i / world.N) | 0)) < 18) ? 0 : 1;
  // (by an interstate interchange: trade and travellers, a good place for a town whatever the land)
  let hub = 1;
  for (const c of world.interchanges || []) { const d = Math.hypot(c.x - (i % world.N), c.z - ((i / world.N) | 0)); if (d < 14) hub = Math.max(hub, 1 + 1.8 * (1 - d / 14)); }
  return climate * flat * Math.min(1, (0.15 + 0.85 * water) * (hub > 1 ? 1.6 : 1)) * (0.1 + 0.9 * land) * bottom * resources * flood * crowd * hub;
}

/** Neighbourhood fields used to judge sites (fresh water, sea, fertile land and forest nearby). */
export function siteFields(world) {
  const N = world.N, n = N * N, H = world.height, sea = seaOf(world);
  const fresh = new Float32Array(n), seaM = new Float32Array(n), fert = new Float32Array(n), forest = new Float32Array(n), steep = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const wet = (H[i] < sea && !DRY[i]);
    seaM[i] = wet ? 1 : 0;
    fresh[i] = !wet && world.water[i] > 0.05 ? 1 : 0;
    if (!wet) { const sl = (steep[i] = slopeAt(world, i)); fert[i] = fertility(world, i, sl); forest[i] = world.vegetation[i] > 0.66 ? 1 : 0; }
  }
  return { fresh: boxBlur(fresh, N, 5), sea: boxBlur(seaM, N, 5), fertile: boxBlur(fert, N, 7), forest: boxBlur(forest, N, 8), slope: boxBlur(steep, N, 4) };
}

/** The best place to settle within `r` of (x, z) (or anywhere, if r is large). */
export function bestSite(world, x, z, r, fields = siteFields(world)) {
  const N = world.N;
  let best = -1, bs = 0.002;
  const x0 = Math.max(2, Math.round(x - r)), x1 = Math.min(N - 3, Math.round(x + r));
  const z0 = Math.max(2, Math.round(z - r)), z1 = Math.min(N - 3, Math.round(z + r));
  for (let zz = z0; zz <= z1; zz++) for (let xx = x0; xx <= x1; xx++) {
    if ((xx - x) ** 2 + (zz - z) ** 2 > r * r) continue;
    const i = zz * N + xx, s = siteScore(world, i, fields);
    if (s > bs) { bs = s; best = i; }
  }
  return best >= 0 ? { i: best, x: best % N, z: (best / N) | 0, score: bs } : null;
}

/** Found a town at cell i. */
export function foundTown(world, i, pop = 60) {
  ensureCiv(world);
  const N = world.N;
  const num = Math.max(0, ...world.towns.map((t) => t.num)) + 1;
  const t = { id: 't' + Math.random().toString(36).slice(2, 8), num, name: townName(world), x: i % N, z: (i / N) | 0, pop, history: [pop], founded: seasonParams.year || 1, links: [] };
  world.towns.push(t);
  pave(world, i, t.num, 2);
  logPopEvent(world, t, `founded with ${pop} people`);
  return t;
}

/** Abandon town t: its people leave; its land is left to recover. */
export function removeTown(world, t, why = 'abandoned') {
  logPopEvent(world, t, why);
  world.towns = world.towns.filter((u) => u !== t);
  for (const u of world.towns) u.links = u.links.filter((id) => id !== t.id);
  const n = world.N * world.N;
  for (let i = 0; i < n; i++) if (world.civOwner[i] === t.num) world.civOwner[i] = 0;
}

/** Pave cell i (town or road): flatten it a little toward its neighbours, seal it. */
function pave(world, i, owner, use) {
  const N = world.N, H = world.height, x = i % N, z = (i / N) | 0;
  if (use === 3 && world.roadH) world.roadH[i] = NaN; // (a road laid or relaid: its ground height taken afresh)
  if (world.channel && world.channel[i]) { // (canals and sewers are not paved over: a road bridges them)
    if (use === 3) { world.landUse[i] = 3; world.bridge[i] = 1; world.paved[i] = 1; world.roadCond[i] = 1; }
    return;
  }
  if (x > 0 && z > 0 && x < N - 1 && z < N - 1 && world.paved[i] < 0.5) {
    const avg = (H[i - 1] + H[i + 1] + H[i - N] + H[i + N]) * 0.25;
    H[i] += (avg - H[i]) * 0.6;
    world.prevHeight[i] = H[i];
  }
  world.paved[i] = 1;
  world.landUse[i] = use;
  if (use === 3) world.roadCond[i] = 1;
  if (owner) world.civOwner[i] = owner;
  world.vegetation[i] = 0;
  world.forestAge[i] = 0;
}

// --- Paved lots ------------------------------------------------------------------------------------
/** A town paves k more lots: next to its downtown, its industry or its town streets, on flat, dry ground. */
function buildLots(world, t, k, R) {
  const N = world.N, LU = world.landUse, OW = world.civOwner, H = world.height, sea = seaOf(world), CORE = world.townCore;
  const cand = [];
  const x0 = Math.max(2, Math.floor(t.x - R)), x1 = Math.min(N - 3, Math.ceil(t.x + R));
  const z0 = Math.max(2, Math.floor(t.z - R)), z1 = Math.min(N - 3, Math.ceil(t.z + R));
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const i = z * N + x;
    if ((LU[i] && LU[i] !== 1) || (H[i] < sea && !DRY[i]) || world.water[i] > 0.1) continue;
    if (Math.abs(H[i + 1] - H[i - 1]) + Math.abs(H[i + N] - H[i - N]) > 0.9) continue; // (flat ground only)
    let score = 0;
    for (const j of [i - 1, i + 1, i - N, i + N]) {
      if (OW[j] !== t.num && LU[j] !== 3) continue;
      if (LU[j] === 4) score += 3; // (a works yard, a loading lot)
      else if (LU[j] === 2) score += CORE && CORE[j] ? 3 : 1; // (parking downtown, then by the streets)
      else if (LU[j] === 15) score += 1.5; // (a lot grows)
      else if (LU[j] === 3) score += 0.5;
    }
    if (score >= 1) cand.push([i, score + Math.random()]);
  }
  cand.sort((a, b) => b[1] - a[1]);
  let made = 0;
  for (const [i] of cand) { if (made >= k) break; if (paveLot(world, i, t.num)) made++; }
  return made;
}

// Parking lots, yards, plazas (landUse 15): asphalt laid over the ground, nothing grows on it. Frost,
// heat, water and roots crack it (world.roadCond is its condition); the town that owns it patches it
// up. One that nobody keeps up (its town gone, or none near enough) cracks, weeds come up through the
// cracks, and in the end it breaks up, leaving bare, packed ground with the topsoil scraped off
// (world.paveScar, 1 → 0 over about sixty years), where plants come back only very slowly.

/** The town that would keep up a lot at (x, z): the nearest one within its upkeep reach, or null. */
export function lotOwner(world, x, z) {
  let best = null, bd = Infinity;
  for (const t of world.towns || []) {
    const d = Math.hypot(t.x - x, t.z - z), reach = 14 + 4 * Math.sqrt(t.pop / 100);
    if (d < reach && d < bd) { bd = d; best = t; }
  }
  return best;
}

/** Pave cell i as a lot, kept up by `owner` (a town's num; 0 for none). Over open ground or fields only. */
export function paveLot(world, i, owner = 0) {
  ensureCiv(world);
  const LU = world.landUse;
  if (LU[i] && LU[i] !== 1 && LU[i] !== 15) return false;
  if ((world.height[i] < seaOf(world) && !DRY[i]) || world.water[i] > 0.3 || (world.lava && world.lava[i] > 0.05)) return false;
  pave(world, i, owner, 15);
  world.roadCond[i] = 1;
  if (world.paveScar) world.paveScar[i] = 0;
  return true;
}

/** A lot torn up or broken up: bare, packed ground, scraped of its topsoil, slow to grow back. */
export function breakLot(world, i) {
  const n = world.N * world.N;
  world.landUse[i] = 0; world.paved[i] = 0; world.roadCond[i] = 0; world.civOwner[i] = 0;
  world.vegetation[i] = 0; if (world.forestAge) world.forestAge[i] = 0;
  if (world.humus) world.humus[i] = 0;
  if (world.sinceBare) world.sinceBare[i] = 0;
  if (!world.paveScar || world.paveScar.length !== n) world.paveScar = new Float32Array(n);
  world.paveScar[i] = 1;
}

/**
 * Logging roads: dirt tracks the towns push out to their timber plantations, so the timber can be
 * hauled out. Each plantation gets a track from the nearest road or track (or the town); then, now
 * and then, spurs branch off the tracks into the plantations and the forest round them, short and
 * winding, ending at landings in the trees, and branches branch again, so over the years they spread
 * into a sprawling network, as logging roads do. They're never widened or paved, and towns don't
 * grow along them (they aren't roads: world.dirtRoad, 0…1, its upkeep, over whatever the land is).
 * Kept clear while there's a plantation within reach; abandoned, they grow over in a few years.
 */
function ensureDirt(world) {
  const n = world.N * world.N;
  if (!world.dirtRoad || world.dirtRoad.length !== n) world.dirtRoad = new Float32Array(n);
  return world.dirtRoad;
}

function layDirt(world, path) {
  const N = world.N, DR = ensureDirt(world), V = world.vegetation, TD = world.treeDensity, LU = world.landUse;
  let laid = 0;
  const fresh = []; // (the new stretch, joined to what it comes off: only that gets a name)
  for (let k = 0; k < path.length; k++) {
    const p = path[k], i = Math.round(p.z) * N + Math.round(p.x);
    const old = LU[i] === 3 || DR[i] > 0.3;
    if (!old || (path[k + 1] && !(LU[Math.round(path[k + 1].z) * N + Math.round(path[k + 1].x)] === 3 || DR[Math.round(path[k + 1].z) * N + Math.round(path[k + 1].x)] > 0.3))) fresh.push({ x: Math.round(p.x), z: Math.round(p.z) });
    if (LU[i] === 3) continue; // (on a real road already)
    if (!(DR[i] > 0.3)) laid++;
    DR[i] = 1;
    V[i] = Math.min(V[i], 0.1); if (TD) TD[i] *= 0.15; world.forestAge[i] = 0;
  }
  if (laid > 2) addNamedRoad(world, 'fs', fresh);
  world.dirty = true;
  return laid;
}

/**
 * The Logging road tool: a dirt forest road from a to b, routed as the towns' own are (winding
 * round the hills, keeping to the tracks already there, off fields and towns), numbered FS-####,
 * and kept up for good by the Forest Service (world.dirtKeep), plantation or none. Returns the
 * number of new cells laid, or 0 if no way could be found.
 */
export function layLoggingRoad(world, a, b) {
  ensureCiv(world);
  const N = world.N, n = N * N;
  const A = { x: Math.max(1, Math.min(N - 2, Math.round(a.x))), z: Math.max(1, Math.min(N - 2, Math.round(a.z))) };
  const B = { x: Math.max(1, Math.min(N - 2, Math.round(b.x))), z: Math.max(1, Math.min(N - 2, Math.round(b.z))) };
  const path = routeRoad(world, A, B, false, { dirt: true });
  if (!path || path.length < 2) return 0;
  const laid = layDirt(world, path);
  if (!world.dirtKeep || world.dirtKeep.length !== n) world.dirtKeep = new Uint8Array(n);
  for (const p of path) { const i = Math.round(p.z) * N + Math.round(p.x); if (world.landUse[i] !== 3) world.dirtKeep[i] = 1; }
  world.dirty = true;
  return Math.max(laid, 1);
}

/** Tear up the logging roads along the line a–b (a cell either side): the ground is left to grow over. */
export function removeLoggingRoadNear(world, a, b) {
  const DR = world.dirtRoad;
  if (!DR) return 0;
  const N = world.N, DK = world.dirtKeep, len = Math.hypot(b.x - a.x, b.z - a.z);
  let cut = 0;
  for (let k = 0; k <= len * 2; k++) {
    const x = Math.round(a.x + ((b.x - a.x) * k) / (len * 2 || 1)), z = Math.round(a.z + ((b.z - a.z) * k) / (len * 2 || 1));
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, zz = z + dz;
      if (xx < 0 || zz < 0 || xx >= N || zz >= N) continue;
      const i = zz * N + xx;
      if (DR[i] > 0) { DR[i] = 0; cut++; }
      if (DK) DK[i] = 0;
    }
  }
  if (cut) { pruneRoadNames(world); world.dirty = true; }
  return cut;
}

/** The nearest cell within r of (x, z) that passes ok(j), or null. */
function nearestCell(world, x, z, r, ok) {
  const N = world.N;
  let best = null, bd = Infinity;
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    const d = dx * dx + dz * dz;
    if (d >= bd || d > r * r) continue;
    const xx = Math.round(x + dx), zz = Math.round(z + dz);
    if (xx < 1 || zz < 1 || xx > N - 2 || zz > N - 2) continue;
    if (ok(zz * N + xx)) { bd = d; best = { x: xx, z: zz }; }
  }
  return best;
}

export function loggingRoads(world, t) {
  if (!t.plantations || !t.plantations.length) return;
  const N = world.N, LU = world.landUse, H = world.height, DR = ensureDirt(world), sea = seaOf(world);
  const onRoad = (j) => LU[j] === 3 || DR[j] > 0.3, FSS = Math.max(2, civParams.fsSpacing ?? 8);
  // Every plantation reached by a track (one new track a step)
  for (const pl of t.plantations) {
    if (pl.access && Math.random() > 0.01) continue; // (checked again now and then: a track buried or grown over)
    const r = Math.round(Math.sqrt((pl.cells ? pl.cells.length : 20) / Math.PI)) + 1 + Math.round(FSS * 0.6);
    if (nearestCell(world, pl.x, pl.z, r, onRoad)) { pl.access = true; continue; }
    pl.access = false;
    const src = nearestCell(world, pl.x, pl.z, 50, onRoad) || { x: Math.round(t.x), z: Math.round(t.z) };
    const path = routeRoad(world, src, { x: pl.x, z: pl.z }, false, { dirt: true });
    // (too long a track for one plot: worked without one)
    if (path && path.length > 1 && path.length < 12 + 0.1 * t.pop) layDirt(world, path);
    pl.access = true;
    return;
  }
  // Spurs off the tracks, into the plantations and the forest round them
  const cap = Math.min(15 + 14 * t.plantations.length, 20 + 0.25 * t.pop) * (8 / FSS); // (what the town can keep open)
  if ((t.dirtCells || 0) >= cap || Math.random() > 0.12 * Math.max(0.3, civParams.growth)) return;
  const pl = t.plantations[(Math.random() * t.plantations.length) | 0];
  const reach = Math.round(Math.sqrt((pl.cells ? pl.cells.length : 20) / Math.PI)) + 12;
  let from = null;
  for (let k = 0; k < 60 && !from; k++) {
    const x = Math.round(pl.x + (Math.random() - 0.5) * 2 * reach), z = Math.round(pl.z + (Math.random() - 0.5) * 2 * reach);
    if (x < 2 || z < 2 || x > N - 3 || z > N - 3) continue;
    if (DR[z * N + x] > 0.3) from = { x, z };
  }
  if (!from) return;
  for (let k = 0; k < 12; k++) {
    const a = Math.random() * Math.PI * 2, L = FSS * 1.1 + Math.random() * 9;
    const x = Math.round(from.x + Math.cos(a) * L), z = Math.round(from.z + Math.sin(a) * L);
    if (x < 3 || z < 3 || x > N - 4 || z > N - 4) continue;
    const i = z * N + x;
    if ((H[i] < sea + 0.5 && !DRY[i]) || world.water[i] > 0.1 || (LU[i] && LU[i] !== 10) || zoneHas(world, i, Z.roads)) continue;
    // (into the trees: plantation or forest; not where the tracks are thick already)
    if (LU[i] !== 10 && world.vegetation[i] < 0.45) continue;
    if (nearestCell(world, x, z, FSS, onRoad)) continue;
    const path = routeRoad(world, from, { x, z }, false, { dirt: true });
    if (!path || path.length < 3 || path.length > L * 2.4) continue;
    if (path.slice(4).some((p) => onRoad(Math.round(p.z) * N + Math.round(p.x)))) continue; // (it would only double back on another)
    t.dirtCells = (t.dirtCells || 0) + layDirt(world, path);
    return;
  }
}

/** Each civilization step: the logging roads kept clear while they're used; abandoned ones grow over. */
function dirtRoadStep(world) {
  const DR = world.dirtRoad;
  if (!DR || DR.length !== world.N * world.N) return;
  const N = world.N, n = N * N, V = world.vegetation, TD = world.treeDensity, L = world.lava, F = world.freshRock, ASH = world.ashFall, LU = world.landUse;
  const DK = world.dirtKeep && world.dirtKeep.length === n ? world.dirtKeep : null; // (laid with the Logging road tool)
  // (the plantations: a track within 20 cells of one is in use)
  const pls = [];
  for (const t of world.towns || []) for (const pl of t.plantations || []) pls.push(pl);
  const used = (x, z) => pls.some((pl) => Math.abs(pl.x - x) < 20 && Math.abs(pl.z - z) < 20);
  const tick = (world._dirtTick = ((world._dirtTick || 0) + 1) % 16);
  let any = false;
  for (let i = 0; i < n; i++) {
    const d = DR[i];
    if (!(d > 0)) continue;
    any = true;
    // (buried: under lava, fresh rock or thick ash, or built over by a real road)
    if ((L && L[i] > 0.05) || (F && F[i] > 0.6) || (ASH && ASH[i] > 0.6) || LU[i] === 3) { DR[i] = 0; if (DK) DK[i] = 0; continue; }
    // (in use or not: checked a sixteenth of the map a step)
    if ((i & 15) === tick) {
      const x = i % N, z = (i / N) | 0;
      DR[i] = used(x, z) || (DK && DK[i]) ? 1 : d - 0.02; // (abandoned: gone in a few years; the ones you laid are kept up)
      if (DR[i] <= 0.02) { DR[i] = 0; continue; }
    }
    if (DR[i] > 0.3) { if (V[i] > 0.12) V[i] = 0.12; if (TD) TD[i] *= 0.9; }
  }
  if (!any) world.dirtRoad = null;
}

/**
 * Build a road along points [{x, z}…]: terrace the hills along the route to an even grade (cut and
 * fill), pave it, bridge any rivers. Roads let towns grow out along them. Where the way runs along
 * a road that is already there, that road is used as it is: only the new stretches are built, and
 * only they get a name. opt.minor: a side street or lane, never widened.
 */
export function buildRoad(world, pts, name = null, opt = {}) {
  ensureCiv(world);
  const N = world.N, H = world.height, sea = seaOf(world);
  // Sample the route every half cell
  const cells = [];
  for (let s = 0; s < pts.length - 1; s++) {
    const a = pts[s], b = pts[s + 1], len = Math.hypot(b.x - a.x, b.z - a.z), k = Math.max(1, Math.ceil(len * 2));
    for (let j = 0; j <= k; j++) {
      const x = Math.round(a.x + ((b.x - a.x) * j) / k), z = Math.round(a.z + ((b.z - a.z) * j) / k);
      if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue;
      const i = z * N + x;
      if (cells[cells.length - 1] !== i) cells.push(i);
    }
  }
  if (cells.length < 2) return 0;
  // The road's grade: the ground along it, smoothed (cuts through crests, fills hollows)
  const prof = cells.map((i) => H[i]);
  const smooth = prof.map((_, k) => {
    let s = 0, c = 0;
    for (let d = -6; d <= 6; d++) { const j = k + d; if (j >= 0 && j < prof.length) { s += prof[j]; c++; } }
    return s / c;
  });
  const core = opt.minor ? 2 : 1, was = cells.map((i) => world.landUse[i] === 3);
  // (it ramps up or down to meet each road it joins or crosses, an interstate above all, level with it)
  for (let k = 0; k < cells.length; k++) {
    if (was[k]) continue;
    for (let d = 1; d <= 6; d++) {
      const q = was[k - d] ? k - d : was[k + d] ? k + d : -1;
      if (q >= 0) { smooth[k] = H[cells[q]] + (smooth[k] - H[cells[q]]) * ((d - 1) / 6); break; }
    }
  }
  for (let k = 0; k < cells.length; k++) {
    const i = cells[k];
    if (world.landUse[i] === 5) continue; // (a road ends at a harbour, not over it)
    if (was[k]) { // (a road here already: kept, and put in good order)
      if (!(world.interstate && world.interstate[i])) { world.roadCond[i] = 1; world.paved[i] = 1; if (!world.roadCore[i] || core === 1) world.roadCore[i] = core; }
      if (opt.keep) markKept(world, i);
      continue;
    }
    if (opt.keep) markKept(world, i);
    if ((H[i] < sea && !DRY[i]) || world.water[i] > 0.4 || world.channel[i]) { world.landUse[i] = 3; world.roadCond[i] = 1; world.roadCore[i] = core; world.bridge[i] = 1; world.paved[i] = 1; continue; } // (a bridge)
    const target = Math.max(smooth[k], sea + 0.6);
    // Terrace: the road bed and its shoulders follow the grade
    for (const j of [i, i - 1, i + 1, i - N, i + N]) {
      if ((H[j] < sea && !DRY[j]) || world.channel[j]) continue; // (and over a canal or sewer, a bridge)
      if (j !== i && world.landUse[j] === 3) continue; // (not the road it joins)
      const w = j === i ? 1 : 0.5;
      H[j] += (target - H[j]) * w;
      world.prevHeight[j] = H[j];
    }
    pave(world, i, 0, 3);
    world.roadCore[i] = core; // (the road's centre line: lanes are added beside it)
  }
  // Named: each new stretch (from the road it leaves to the road it meets); the longest of them has
  // the name asked for
  const runs = [];
  for (let k = 0; k < cells.length; k++) {
    if (was[k]) continue;
    let e = k; while (e + 1 < cells.length && !was[e + 1]) e++;
    if (e - k >= 2) runs.push(cells.slice(Math.max(0, k - 1), Math.min(cells.length, e + 2)));
    k = e;
  }
  runs.sort((a, b) => b.length - a.length);
  runs.forEach((run, k) => addNamedRoad(world, 'road', run.map((i) => ({ x: i % N, z: (i / N) | 0 })), k ? null : name));
  world.dirty = true;
  return cells.length;
}

/**
 * Can the towns (one, or the two a road joins) afford to build along this path and keep it up? Each
 * new cell counts against what they can look after (roadBudget), more on steep ground and three
 * times over for a bridge. If so it is taken on. `share`: how much of their budget it may fill.
 */
export function affordRoad(world, towns, path, share = 1) {
  const N = world.N;
  let c = 0;
  for (const p of path) {
    const i = Math.round(p.z) * N + Math.round(p.x);
    if (world.landUse[i] === 3) continue;
    c += world.water[i] > 0.4 || (world.height[i] < seaOf(world) && !DRY[i]) ? 3 : 1 + Math.min(2, 2 * slopeAt(world, i));
  }
  const spare = towns.reduce((q, t) => q + Math.max(0, (t.roadBudget ?? 60) * share - (t.roadLoad || 0)), 0);
  if (c > spare) return false;
  for (const t of towns) t.roadLoad = (t.roadLoad || 0) + c / towns.length;
  return true;
}

/** Mark a road you drew yourself (world.roadKeep): tidying never takes it up. */
function markKept(world, i) {
  const n = world.N * world.N;
  if (!world.roadKeep || world.roadKeep.length !== n) world.roadKeep = new Uint8Array(n);
  world.roadKeep[i] = 1;
}

/** One civilization step (a couple of times a second). */
export function civStep(world) {
  // (footpaths stay trodden while there are people to walk them; with no civilization, Civilization
  // off or every town gone, the trails the towns made aren't walked any more: plants close over
  // them and after a couple of years they're gone. Footpaths you drew yourself stay.)
  if (world.footpaths && world.footpaths.length) {
    const walked = civParams.enabled && world.towns && world.towns.length > 0;
    for (const fp of world.footpaths) if (!fp.user) fp.idle = walked ? 0 : (fp.idle || 0) + 1;
    const before = world.footpaths.length;
    world.footpaths = world.footpaths.filter((fp) => fp.user || (fp.idle || 0) < 240);
    buryFootpaths(world);
    if (world.footpaths.length !== before) world.footpathsChanged = true;
    markFootpaths(world);
  }
  if (world.footpaths && world.footpaths.length > 3 && Math.random() < 0.1) thinFootpaths(world);
  buryRoads(world); // (roads under lava, thick ash or fresh ground are gone, civilization or not)
  dirtRoadStep(world);
  if (civParams.enabled && civParams.townParks) parkTrailGrowth(world);
  interstateRepair(world);
  if (!civParams.enabled) return;
  ensureCiv(world);
  const towns = world.towns;
  const N = world.N, n = N * N, H = world.height, sea = seaOf(world);
  const P = world.paved, LU = world.landUse, OW = world.civOwner, RP = world.riverPollution;
  farmCapStep(world);
  // --- Pollution: light near pavement, heavy downstream (always) ---------------------------
  for (let i = 0; i < n; i++) if (RP[i] > 0) RP[i] = RP[i] < 1e-3 ? 0 : RP[i] * 0.85;
  let anyPaved = false;
  // Sewage: every town, however small, pipes its streets' and works' waste straight out
  // to the nearest open sea, where it all pours out at one spot (the outfall)
  const outfallOf = {}, seaLoad = {};
  for (const t of towns) {
    if (t.seaOutfall === undefined || !((H[t.seaOutfall] < sea && !DRY[t.seaOutfall]))) t.seaOutfall = nearestSea(world, t.x, t.z);
    if (t.seaOutfall >= 0) outfallOf[t.num] = t.seaOutfall;
  }
  // (old sewer channels, from before: filled in and built over)
  for (let i = 0; i < n; i++) if (world.channel[i] === 2) {
    world.channel[i] = 0;
    const x = i % N, z = (i / N) | 0;
    if (x > 0 && z > 0 && x < N - 1 && z < N - 1) { const avg = (H[i - 1] + H[i + 1] + H[i - N] + H[i + N]) * 0.25; if (H[i] < avg) { H[i] = avg; world.prevHeight[i] = avg; } }
    if (LU[i] === 9) { if (OW[i]) { LU[i] = 2; P[i] = 1; } else LU[i] = 0; }
  }
  // (a working canal is kept running from the river it taps: sluices let water in as it soaks away)
  for (let i = 0; i < n; i++) if (world.channel[i] === 1 && OW[i] && world.water[i] < 0.05) world.water[i] = 0.05;
  for (let z = 1; z < N - 1; z++) {
    for (let x = 1; x < N - 1; x++) {
      const i = z * N + x;
      if (P[i] < 0.5) continue;
      anyPaved = true;
      // Light: into water right next to it
      // (industry: on a vastly larger scale, straight into the water beside it and down the drains)
      const ind = (LU[i] === 4 ? 12 : LU[i] === 6 ? 3 : 1) * civParams.destruction;
      // (a bridge drips its road runoff, oil and grit straight into the water under it)
      if (world.bridge[i]) { if ((H[i] < sea && !DRY[i])) { if (world.pollution) world.pollution[i] = Math.min(4, world.pollution[i] + 0.004); } else RP[i] += 0.01; }
      // (and a dam's works leach into the river)
      if (LU[i] === 7) for (const j of [i - 1, i + 1, i - N, i + N]) if (world.water[j] > 0.05) RP[j] += 0.006;
      // (a working quay keeps fouling the water at its foot and wearing the beds there down)
      if (LU[i] === 6) for (const j of [i - 1, i + 1, i - N, i + N]) if ((H[j] < sea && !DRY[j]) && world.marineHealth) world.marineHealth[j] = Math.max(0, world.marineHealth[j] - 0.002);
      for (const j of [i - 1, i + 1, i - N, i + N]) {
        if ((H[j] < sea && !DRY[j])) { if (world.pollution) world.pollution[j] = Math.min(4, world.pollution[j] + 0.006 * ind); }
        else if (world.water[j] > 0.05 && !(OW[i] && outfallOf[OW[i]] !== undefined)) RP[j] += 0.006 * ind; // (a sewered town's drains carry it off to sea)
      }
      // Heavy: down the drainage to the rivers and on to the sea (or, where the town has dug a
      // sewer, all of it out through the sewer's outfall)
      // (roads are not drained into sewers, but shed much less than streets and works)
      const load = 0.018 * (LU[i] === 4 ? 6 : 1) * (LU[i] === 3 ? 0.3 : 1) * civParams.destruction;
      if (OW[i] && outfallOf[OW[i]] !== undefined) { seaLoad[OW[i]] = (seaLoad[OW[i]] || 0) + load; continue; } // (down the sewers, out to sea)
      if (LU[i] === 3) continue; // (a road's runoff stays by the road: no foul stream down the valley)
      let c = i;
      for (let k = 0; k < 160; k++) {
        if ((H[c] < sea && !DRY[c])) { if (world.pollution) world.pollution[c] = Math.min(4, world.pollution[c] + load * 1.6); break; }
        if (world.water[c] > 0.1) RP[c] += load; // (only real streams: a damp patch is not a river)
        const cx = c % N, cz = (c / N) | 0;
        if (cx < 1 || cz < 1 || cx > N - 2 || cz > N - 2) break;
        let low = c, lh = H[c] + world.water[c];
        for (const j of [c - 1, c + 1, c - N, c + N, c - N - 1, c - N + 1, c + N - 1, c + N + 1]) {
          const hj = H[j] + world.water[j];
          if (hj < lh) { lh = hj; low = j; }
        }
        if (low === c) break; // (a hollow: it pools there)
        c = low;
      }
    }
  }
  // Each town's sewage pours into the sea at its outfall and spreads from there
  if (world.pollution) for (const num in seaLoad) {
    const c = outfallOf[num], load = seaLoad[num];
    for (const j of [c, c - 1, c + 1, c - N, c + N]) if (j >= 0 && j < n && (H[j] < sea && !DRY[j])) world.pollution[j] = Math.min(4, world.pollution[j] + load * (j === c ? 0.8 : 0.3));
  }
  // Upkeep of the ground: a kept cell left standing as a spike (its surroundings worn or dug away)
  // is levelled down to the ground around it, and a hole in the middle of kept ground is filled
  for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) {
    const i = z * N + x;
    // (kept ground, and the leftovers of cuttings and quarries: dug ground or right next to it)
    const TF = world.terraform;
    if (!(world.builtUp(i) || TF[i] || TF[i - 1] || TF[i + 1] || TF[i - N] || TF[i + N])) continue;
    if (world.bridge[i] || (LU[i] >= 5 && LU[i] <= 9) || LU[i] === 13 || LU[i] === 14 || (world.interstate && world.interstate[i])) continue; // (and interstates: graded and embanked on purpose) // (not harbours, quays, dams, channels, docks or breakwaters: built to stand out or sink)
    const a = H[i - 1], b = H[i + 1], c = H[i - N], d = H[i + N];
    if (Math.min(a, b, c, d) < sea) {
      // (a scrap of kept ground left standing out in the sea, its surroundings long washed away,
      // goes too)
      const wet = (a < sea) + (b < sea) + (c < sea) + (d < sea);
      if (wet >= 3 && H[i] - (a + b + c + d) * 0.25 > 1.5) { H[i] = (a + b + c + d) * 0.25; world.prevHeight[i] = H[i]; LU[i] = 0; OW[i] = 0; P[i] = 0; if (world.terraform) world.terraform[i] = 0; }
      continue;
    }
    const lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d), avg = (a + b + c + d) * 0.25;
    if (H[i] - hi > 1.2 || H[i] - lo > 3 || H[i] - avg > 1.5) { H[i] = Math.max(sea + 0.3, avg + 0.3); world.prevHeight[i] = H[i]; } // (clumps of two or three too)
    else if (lo - H[i] > 1.2) { H[i] = avg; world.prevHeight[i] = H[i]; }
  }
  // Livestock: the farms' cattle, sheep, goats and pigs roam out into the woods around them and
  // graze the understory (forest health falls there: few seedlings survive)
  {
    const mask = new Float32Array(n);
    for (let i = 0; i < n; i++) if (LU[i] === 1) mask[i] = 1;
    const g = boxBlur(mask, N, 5);
    if (!world.grazing || world.grazing.length !== n) world.grazing = new Float32Array(n);
    for (let i = 0; i < n; i++) world.grazing[i] = LU[i] ? 0 : Math.min(1, g[i] * 3.5);
  }
  const seaNow = world.seaLevel > -999 ? Math.max(sea, world.seaLevel) : sea; // (with today's tide and any surge)
  // Abandoned pavement breaks up and grows over; farmland with no town goes back to the wild
  const FS = world.farmSoil;
  for (let i = 0; i < n; i++) {
    // Under the sea (sunk, eroded away, or drowned by a surge): fields, plantations and canals are
    // destroyed: the crop and trees killed, the soil salted (it takes years to be farmable again)
    if ((LU[i] === 1 || LU[i] === 10 || LU[i] === 8) && ((H[i] < sea && !DRY[i]) || ((H[i] < seaNow && !DRY[i]) && world.water[i] > 0.2))) {
      LU[i] = 0; OW[i] = 0; world.irrigated[i] = 0; if (world.channel) world.channel[i] = 0;
      FS[i] = Math.min(FS[i], 0.05);
      world.vegetation[i] = 0; world.forestAge[i] = 0;
      if (world.treeDensity) world.treeDensity[i] = 0;
      continue;
    }
    if (LU[i] !== 1 && LU[i] !== 10 && FS[i] < 1) FS[i] = Math.min(1, FS[i] + 0.0012); // (fallow ground recovers)
    if (LU[i] === 0 || OW[i] || LU[i] === 3) continue;
    if (LU[i] === 14) continue; // (a breakwater's boulders stay where they were piled, long after its town)
    if (LU[i] === 1 || LU[i] === 10) { if (LU[i] === 1) markOldField(world, i); LU[i] = 0; continue; } // (fields and plantations go back to the wild)
    P[i] = Math.max(0, P[i] - 0.004);
    if (P[i] <= 0) { LU[i] = 0; world.channel[i] = 0; }
  }
  // --- Roads wear out and must be kept up ------------------------------------------------
  // Weather, frost, floods and steep ground wear the road; the towns near it repair it (a bigger
  // town keeps up more road, farther out). A neglected road cracks, then breaks up and grows over;
  // only a road in working order lets towns grow along it and trade over it.
  const RC = world.roadCond;
  // Keeping roads up takes people: a town can look after only so much road (roadBudget), and it does
  // the main roads and those nearest it first. What it can't, and any road too far from every town,
  // is left to crumble away.
  const upkeep = new Uint8Array(n), CORE0 = world.roadCore, KEEPR = world.roadKeep, DRc = world.dirtRoad;
  const cost = Math.max(0, civParams.roadCost ?? 1);
  for (const t of [...towns].sort((p, q) => q.pop - p.pop)) {
    t.roadBudget = cost > 0 ? (45 + 0.3 * t.pop) / cost : 1e6;
    const reach = 14 + 4 * Math.sqrt(t.pop / 100), cells = [];
    const bx0 = Math.max(1, Math.floor(t.x - reach)), bx1 = Math.min(N - 2, Math.ceil(t.x + reach));
    const bz0 = Math.max(1, Math.floor(t.z - reach)), bz1 = Math.min(N - 2, Math.ceil(t.z + reach));
    let dirt = 0;
    for (let z = bz0; z <= bz1; z++) for (let x = bx0; x <= bx1; x++) {
      const i = z * N + x, d = Math.hypot(x - t.x, z - t.z);
      if (d > reach) continue;
      if (LU[i] === 3 && !upkeep[i] && !(world.interstate && world.interstate[i])) cells.push([d * (CORE0[i] === 1 ? 0.7 : 1), i]);
      else if (DRc && DRc[i] > 0.3) dirt++;
    }
    // (the way home from its estates and its half of the roads to linked towns come first, however
    // far out: sim/roadLinks.js)
    const { need } = neededRoads(world, t), have = new Set(cells.map((c) => c[1]));
    for (const c of cells) if (need.has(c[1])) c[0] -= 1e4;
    for (const i of need) if (!have.has(i) && LU[i] === 3 && !upkeep[i] && !(world.interstate && world.interstate[i])) cells.push([-1e4 + Math.hypot((i % N) - t.x, ((i / N) | 0) - t.z), i]);
    cells.sort((p, q) => p[0] - q[0]);
    t.roadLoad = cells.length; t.dirtCells = dirt;
    const m = Math.min(cells.length, Math.max(Math.ceil(t.roadBudget), Math.min(Math.ceil(t.roadBudget * 1.4), cells.filter((c) => c[0] < 0).length)));
    for (let k = 0; k < m; k++) upkeep[cells[k][1]] = 1;
  }
  if (KEEPR && KEEPR.length === n) for (let i = 0; i < n; i++) if (KEEPR[i]) upkeep[i] = 1; // (roads you drew are looked after for you)
  // Traffic: how many people use each road (the towns it serves, nearer and bigger ones most)
  const TR = world.roadTraffic;
  TR.fill(0);
  for (const t of towns) {
    const reach = 30 + 6 * Math.sqrt(t.pop / 100);
    const bx0 = Math.max(1, Math.floor(t.x - reach)), bx1 = Math.min(N - 2, Math.ceil(t.x + reach));
    const bz0 = Math.max(1, Math.floor(t.z - reach)), bz1 = Math.min(N - 2, Math.ceil(t.z + reach));
    for (let z = bz0; z <= bz1; z++) for (let x = bx0; x <= bx1; x++) {
      const i = z * N + x;
      if (LU[i] !== 3) continue;
      const d = Math.hypot(x - t.x, z - t.z);
      if (d < reach) TR[i] += t.pop / (1 + d / 12);
    }
  }
  // Busy roads are widened: a second lane past ~2200 people a day, a third past ~5000
  let widened = 0;
  const CORE = world.roadCore;
  for (let i = N; i < n - N && widened < 40; i++) {
    if (LU[i] !== 3 || CORE[i] !== 1 || RC[i] < 0.5 || (world.interstate && world.interstate[i])) continue; // (widen main roads, from the centre line only: not side streets)
    const lanes = TR[i] > 5000 ? 3 : TR[i] > 2200 ? 2 : 1;
    if (lanes < 2) continue;
    const x = i % N;
    if (x < 1 || x > N - 2) continue;
    // Lanes go beside the road, across its direction: a road running north–south widens east
    // and west, one running east–west widens north and south
    const ns = CORE[i - N] || CORE[i + N], ew = CORE[i - 1] || CORE[i + 1];
    const side = ns && !ew ? [i + 1, i - 1] : [i + N, i - N];
    const nb = lanes === 3 ? side : [side[0]];
    for (const j of nb) {
      if (LU[j] !== 0 && LU[j] !== 1) continue;
      if ((H[j] < sea && !DRY[j]) || world.water[j] > 0.2 || zoneHas(world, j, Z.roads)) continue;
      // (not where the lane would run into the road next door, filling in the block between)
      const o = j - i, across = Math.abs(o) === 1 ? N : 1;
      if ([j + o, j + o + across, j + o - across, j + 2 * o].some((q) => q >= 0 && q < n && LU[q] === 3)) continue;
      // (graded to the road and paved)
      H[j] += (H[i] - H[j]) * 0.8; world.prevHeight[j] = H[j];
      pave(world, j, 0, 3);
      RC[j] = RC[i]; TR[j] = TR[i];
      if (++widened >= 40) break;
    }
  }
  const IST = world.interstate;
  for (let i = 0; i < n; i++) {
    if (LU[i] !== 3) continue;
    if (IST && IST[i]) { if (!(world.istDamage && world.istDamage[i])) { RC[i] = 1; P[i] = 1; } continue; } // (an interstate is kept up by the state, towns or none; a closed stretch waits for its rebuild)
    const slope = slopeAt(world, i);
    const wear = 0.0025 * (1 + 4 * slope) * (world.water[i] > 0.3 && (H[i] >= sea || DRY[i]) ? 3 : 1) * (world.snow && world.snow[i] > 0.4 ? 1.6 : 1)
      * (world.fire[i] > 0 ? 3 : 1) * (Math.abs(H[i] - world.prevHeight[i]) > 0.3 ? 10 : 1); // (landslides, floods)
    RC[i] = Math.max(0, Math.min(1, RC[i] - wear + 0.03 * upkeep[i]));
    P[i] = Math.min(1, RC[i] * 1.6); // (a broken road loses its paving: plants creep back)
    if (RC[i] <= 0.03) { LU[i] = world.channel[i] ? (world.channel[i] === 1 ? 8 : 9) : 0; P[i] = 0; RC[i] = 0; world.roadCore[i] = 0; world.bridge[i] = 0; } // (a fallen bridge leaves its canal)
  }
  // Paved lots: worn by frost, water and roots, patched by the town that owns them; left alone,
  // they crack (weeds in the cracks, as the paving thins), then break up into bare, packed ground
  {
    const live = new Set(towns.map((t) => t.num)), OWN = world.civOwner;
    for (let i = 0; i < n; i++) {
      if (LU[i] !== 15) continue;
      const kept = OWN[i] && live.has(OWN[i]) ? 1 : 0;
      if (!kept) OWN[i] = 0;
      const slope = slopeAt(world, i);
      const wear = 0.002 * (1 + 3 * slope) * (world.water[i] > 0.3 && (H[i] >= sea || DRY[i]) ? 3 : 1) * (world.snow && world.snow[i] > 0.4 ? 1.4 : 1)
        * (world.fire[i] > 0 ? 3 : 1) * (Math.abs(H[i] - world.prevHeight[i]) > 0.3 ? 10 : 1);
      RC[i] = Math.max(0, Math.min(1, RC[i] - wear + 0.03 * kept));
      P[i] = Math.min(1, RC[i] * 1.6);
      if (RC[i] <= 0.03 || (H[i] < sea && !DRY[i]) || (world.lava && world.lava[i] > 0.05)) breakLot(world, i);
    }
  }
  fishStockStep(world); // (the sea's fish breed back, and drift)
  if (!world.roadNames) nameExistingRoads(world); // (an older map: its roads named now)
  if (!world.roadsTidied) { tidyRoads(world); world.roadsTidied = 1; } // (a map from before roads kept to blocks: its clusters thinned out, once)
  if (!world.forestRules) { tightenForests(world); world.forestRules = 1; }
  if (!world.parkLines) { tidyBounds(world); world.parkLines = 1; }
  if ((world._roadPrune = ((world._roadPrune || 0) + 1) % 20) === 0) pruneRoadNames(world); // (roads gone: their names dropped)
  if (civParams.nationalForests && towns.length) nationalForestStep(world); // (only once there is a civilization to set them aside)
  if (!towns.length) { world.civPop = 0; if (world.popDensity) world.popDensity.fill(0); airPollutionStep(world); desertStep(world); invasiveStep(world); return; } // (the smoke, worn land and pine carry on without towns)
  // (the site fields change slowly: refresh them every few steps)
  world.civFieldsAge = (world.civFieldsAge || 0) + 1;
  if (!world._civFields || world._civFields.N !== N || world.civFieldsAge % 6 === 0) { world._civFields = siteFields(world); world._civFields.N = N; world._landComp = landComponents(world); }
  const COMP = world._landComp;
  const fields = world._civFields;
  const NW = nearestWater(world);
  const ph = seasonParams.enabled ? seasonParams.phase : 0.3;
  const yearFactor = seasonParams.enabled ? (seasonParams.yearKind === 'hot' ? 0.6 : seasonParams.yearKind === 'mild' ? 1.1 : 1) : 1;
  interchangeTowns(world, fields); // (towns springing up at interstate interchanges)
  if (civParams.autoInterstates) autoInterstate(world);
  let total = 0;
  for (const t of [...towns]) {
    const ci = t.z * N + t.x;
    restDiggers(t);
    // Its land: town cells and farms (owner = t.num)
    let townCells = 0, farmCells = 0, indCells = 0, lotCells = 0, food = 0;
    let burning = 0, flooded = 0, drowned = 0, lavaHit = 0; // (town cells hit by each disaster this step)
    const exhausted = [];
    // (how far out the town reaches: farmers can only work fields within a day's walk or so)
    const R = (4 + 2.8 * Math.sqrt(t.pop / PER_FARM_CELL)) * Math.max(1, civParams.growth);
    // (the farming district lies out past the suburbs, up to twice as far: its fields count too)
    const RF = Math.max(R * 2 + 6, t.farmDist ? Math.hypot(t.farmDist.x - t.x, t.farmDist.z - t.z) + t.farmDist.r * 2 : 0);
    const x0 = Math.max(1, Math.floor(t.x - RF)), x1 = Math.min(N - 2, Math.ceil(t.x + RF));
    const z0 = Math.max(1, Math.floor(t.z - RF)), z1 = Math.min(N - 2, Math.ceil(t.z + RF));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = z * N + x;
      if (OW[i] !== t.num) continue;
      if (LU[i] === 15) { lotCells++; continue; }
      if (LU[i] === 4) { indCells++; if (world.lava && world.lava[i] > 0.05) { LU[i] = 0; P[i] = 0; OW[i] = 0; } continue; }
      if (LU[i] === 2) {
        townCells++;
        // Disasters on the town: floods, fire, lava, the sea
        if ((H[i] < (world.seaLevel ?? -1e9) && !DRY[i])) drowned++;
        else if (world.water[i] > 0.6) flooded++;
        if (world.fire[i] > 0) burning++;
        if (world.lava && world.lava[i] > 0.05) { lavaHit++; LU[i] = 0; P[i] = 0; OW[i] = 0; }
      } else if (LU[i] === 1) {
        farmCells++;
        // Irrigation: water drawn from the nearest river or lake (depleting it); if that has run
        // dry, the field gets only the rain. Fertiliser and soil wash off into the nearest water.
        const src = NW[i];
        let watered = false;
        if (src >= 0 && (H[src] >= sea || DRY[src]) && world.water[src] > 0.03) {
          world.water[src] = Math.max(0, world.water[src] - 0.0015);
          watered = true;
          if (world.soil[i] < 0.6) world.soil[i] = 0.6;
        }
        world.irrigated[i] = watered ? 1 : 0;
        if (src >= 0) {
          // (the fields' runoff goes into the town's drains and out to sea with the rest, where it has
          // an outfall; otherwise into the water they draw on)
          const out = t.seaOutfall !== undefined && t.seaOutfall >= 0 ? t.seaOutfall : -1;
          if (out >= 0) { if (world.pollution) world.pollution[out] = Math.min(4, world.pollution[out] + 0.0012 * civParams.destruction); }
          else if ((H[src] < sea && !DRY[src])) { if (world.pollution) world.pollution[src] = Math.min(4, world.pollution[src] + 0.0012 * civParams.destruction); }
          else RP[src] += 0.003 * civParams.destruction;
        }
        // Cropping wears the soil out (faster when irrigated, cropped harder); a worn-out field
        // yields little
        FS[i] = Math.max(0, FS[i] - 0.0011 * (watered ? 1.3 : 1));
        if (FS[i] < 0.15) exhausted.push(i);
        // (a field too steep to plough, say after a landslide or the river cut into it, is given up)
        const fSlope = fieldSlope(world, i);
        // (a terraced field is level on its benches: only a slope past ~45° undoes it)
        if (fSlope > (world.terraform[i] === 1 ? Math.max(1, Math.tan((civParams.farmSlope * Math.PI) / 180) * 1.3) : Math.tan((civParams.farmSlope * Math.PI) / 180) * 1.3)) { LU[i] = 0; OW[i] = 0; world.irrigated[i] = 0; markOldField(world, i); continue; }
        const f = fertility(world, i, fSlope) * (watered ? 1.2 : 1) * (0.15 + 0.85 * FS[i]);
        // (burnt, flooded or snowbound fields yield little)
        // (a burnt field is replanted the next season, in the ash: it yields well short of a good
        // field but far from nothing)
        const lost = world.fire[i] > 0 || world.water[i] > 0.4 || (world.snow && world.snow[i] > 0.5 && ph > 0.1 && ph < 0.55) ? 0.2 : world.burnt[i] > 0.5 ? 0.65 : 1;
        food += PER_FARM_CELL * f * lost * cropFactor(world, i) * cropHealth(world, i); // (and how well the pollinators reach it; pests and salt)
        if (world.vegetation[i] > 0.45) world.vegetation[i] = 0.45; // (crops, not forest)
      }
    }
    const harvest = food; // (from the fields alone)
    // A coastal town builds a harbour; its fleet grows with the town and fishes the sea
    if (t.harbor !== undefined && LU[t.harbor] !== 5) t.harbor = undefined;
    // A bigger town reshapes the land: cutting hills and slopes into terraces, dumping the spoil
    if (t.pop > 200 && Math.random() < 0.7 * civParams.growth * civParams.destruction) terraform(world, t, Math.max(1, Math.round(Math.min(28, 4 + Math.floor(t.pop / 200)) * civParams.destruction)));
    // A big town quarries whole hills and mountains away (harder the bigger it is)
    if (civParams.quarrying && t.pop > 500 && civParams.destruction > 0) for (let q = Math.round(Math.min(4, Math.floor(t.pop / 1500) + 1) * Math.max(1, civParams.destruction / 1.5)); q > 0; q--) if (Math.random() < 0.6 * civParams.growth * civParams.destruction) quarry(world, t);
    // Irrigation canals out to dry fields
    if (t.pop > 200 && farmCells > 10 && (t.canals || 0) < 1 + Math.floor(t.pop / 400) && Math.random() < 0.03 * civParams.growth) {
      let dry = 0;
      for (let z = Math.max(0, t.z - 30); z <= Math.min(N - 1, t.z + 30); z++) for (let x = Math.max(0, t.x - 30); x <= Math.min(N - 1, t.x + 30); x++) { const i = z * N + x; if (LU[i] === 1 && OW[i] === t.num && !world.irrigated[i]) dry++; }
      if (dry > farmCells * 0.4) digCanal(world, t, NW);
    }
    // Exploratory roads out into the deep forest (more as the town grows)
    if (t.pop > 150 && (t.trails || 0) < 1 + Math.floor(t.pop / 500) && Math.random() < 0.04 * civParams.growth) exploreForest(world, t);
    restorationStep(world, t);
    townCoreStep(world, t); // (its downtown: solid pavement, sprawling out as it grows)
    // Fish ladders on the town's dam, and wildlife crossings on its roads
    if (civParams.fishLadders && t.dam >= 0 && t.dam !== undefined) {
      if (!world.fishLadder || world.fishLadder.length !== n) world.fishLadder = new Uint8Array(n);
      for (let i = 0; i < n; i++) if (LU[i] === 7 && OW[i] === t.num) world.fishLadder[i] = 1;
    }
    if (civParams.wildlifeCrossings && t.pop > 500 && Math.random() < 0.05 * civParams.growth) buildCrossing(world, t);
    // A big town dams a river valley near it for a reservoir (one per town)
    if (t.pop > 700 && t.dam === undefined && Math.random() < 0.02 * civParams.growth) { if (!buildDam(world, t)) t.dam = -1; }
    // Fires: land cleared by burning, and accidents
    manMadeFires(world, t, world._newFarms || []);
    world._newFarms = [];
    // A coastal town of a few hundred armours its shore with quays (growing with the town)
    const wf = civParams.waterfronts ?? 1;
    if (t.pop > 250 - 100 * Math.min(1, wf) && fields.sea[ci] > 0.02 && (t.quay || 0) < Math.floor(((t.pop - 150) / 60) * (1 + 2 * wf)) && Math.random() < 0.3 + 0.2 * wf) buildQuay(world, t, 2 + Math.round(2 * wf));
    // …and a built-up waterfront: docks out into the water, dense streets packed in behind the quays
    if (wf > 0 && (t.quay || 0) >= 4) {
      if ((t.docks || 0) < Math.floor((t.quay || 0) / 6) && !t.canalPort && Math.random() < 0.25 * wf) buildDock(world, t);
      const bwk = civParams.breakwaters ?? 1;
      if (bwk > 0 && t.pop > 500 && (t.breakwaters || 0) < Math.min(6, Math.floor(bwk * (1 + t.pop / 2500))) && Math.random() < 0.08 * bwk) buildBreakwater(world, t);
      if (Math.random() < 0.5 * wf) waterfrontSprawl(world, t, Math.round(4 + 6 * wf));
    }
    jettyStep(world, t); // (arms of boulders out from the beach, most on flat coasts: sim/jetties.js)
    if (t.harbor === undefined && t.pop > 120 && fields.sea[ci] > 0.02) buildHarbor(world, t);
    // A town past a thousand needs a harbour for its trade: it searches farther along the coast,
    // then for a river or lake landing; without one it can't grow beyond about a thousand
    if (t.harbor === undefined && t.pop > 900 && Math.random() < 0.2) buildHarbor(world, t, 30) || buildHarbor(world, t, 30, true);
    t.boats = t.harbor !== undefined && !t.harborLake ? Math.min(24, 1 + Math.floor(t.pop / 180)) : 0;
    // (gathering on the shore, and with boats the catch at sea)
    food += 150 * fields.sea[ci] * (world.oxygen ? world.oxygen[ci] ?? 1 : 1);
    if (t.boats) food += fishing(world, t);
    food += tourismFor(world, t); // (visitors to the hot springs and geysers nearby: sim/vzones.js)
    // Hunting: a young settlement lives largely off the game around it (your land animals), which
    // it thins out; as it grows and takes to farming, hunting fades away
    const stage = Math.max(0, Math.min(1, (400 - t.pop) / 250));
    t.hunted = 0;
    if (stage > 0 && world.animals && world.animals.length) {
      const HR = 12 + 8 * stage;
      const hx0 = Math.max(0, Math.floor(t.x - HR)), hx1 = Math.min(N - 1, Math.ceil(t.x + HR));
      const hz0 = Math.max(0, Math.floor(t.z - HR)), hz1 = Math.min(N - 1, Math.ceil(t.z + HR));
      const hunters = Math.min(1, t.pop / 150) * stage * civParams.growth;
      for (const a of world.animals) {
        if (!['land', 'forest', 'meadow', 'mountains'].includes(a.habitat) || a.habits.killsTrees) continue; // (game, not insects)
        const F = world['animal_' + a.id];
        if (!F) continue;
        for (let z = hz0; z <= hz1; z++) for (let x = hx0; x <= hx1; x++) {
          const d2 = (x - t.x) ** 2 + (z - t.z) ** 2;
          if (d2 > HR * HR) continue;
          const i = z * N + x;
          if (zoneHas(world, i, Z.hunting)) continue; // (no hunting here)
          const take = F[i] * 0.02 * hunters * (1 - d2 / (HR * HR));
          if (take > 0) { F[i] -= take; t.hunted += take; }
        }
      }
      food += t.hunted * 1500;
    }
    // Livestock and predators: predators near the town's grazing land take its livestock (less with
    // good herding and fencing), and the town culls them (Predator control): kill off the wolves and
    // the deer they kept in check can boom and strip the young trees
    t.livestockLost = 0;
    if (world.animals && world.animals.length && world.grazing) {
      const preds = world.animals.filter((a) => a.prey.length && ['land', 'forest', 'meadow', 'mountains'].includes(a.habitat));
      if (preds.length) {
        const R = 15 + Math.sqrt(t.pop) / 2;
        const x0 = Math.max(0, Math.floor(t.x - R)), x1 = Math.min(N - 1, Math.ceil(t.x + R));
        const z0 = Math.max(0, Math.floor(t.z - R)), z1 = Math.min(N - 1, Math.ceil(t.z + R));
        const guard = Math.max(0, Math.min(1, civParams.herding ?? 0.3));
        const cull = (civParams.predatorControl ?? 0.5) * (1 - 0.5 * guard);
        for (const a of preds) {
          const F = world['animal_' + a.id];
          if (!F) continue;
          for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
            const i = z * N + x, g = world.grazing[i] + (LU[i] === 1 ? 0.5 : 0);
            if (F[i] <= 0.001 || (x - t.x) ** 2 + (z - t.z) ** 2 > R * R) continue;
            if (g > 0.05) t.livestockLost += F[i] * g * (1 - 0.8 * guard);
            if (cull > 0 && !zoneHas(world, i, Z.hunting)) F[i] -= F[i] * 0.04 * cull * (g > 0.05 ? 1.5 : 0.5);
          }
        }
        food -= Math.min(food * 0.3, t.livestockLost * 600);
      }
    }
    // Trade: working roads to other towns bring in goods and food
    let working = 0, roadsNear = 0;
    for (let z = Math.max(1, t.z - 8); z <= Math.min(N - 2, t.z + 8); z++) for (let x = Math.max(1, t.x - 8); x <= Math.min(N - 2, t.x + 8); x++) {
      const i = z * N + x;
      if (LU[i] === 3) { roadsNear++; if (world.roadCond[i] > 0.4) working++; }
    }
    t.roadsWorking = roadsNear ? working / roadsNear : 1;
    food *= 1 + Math.min(0.3, 0.08 * t.links.length) * (roadsNear ? t.roadsWorking : 0);
    // (industry brings work and trade: the town can support more people)
    food *= 1 + Math.min(0.35, indCells * 0.012);
    // (mines bring wealth: the town can support more people)
    food *= 1 + Math.min(0.4, (t.mineCount || 0) * 0.12);
    // (timber: building, fuel and trade, from its plantations)
    food *= 1 + Math.min(0.3, (t.timberCut || 0) * 0.01);
    food *= yearFactor;
    // Water: a river or lake nearby, or only wells; dirty water slows them
    const freshNear = fields.fresh[ci];
    // (and when the wells have been pumped nearly dry, water runs short)
    const waterOK = (freshNear > 0.02 ? 1 : 0.35) * (t.wellsDry ? 0.7 : 1);
    const dirty = Math.min(1, (RP[ci] || 0) * 0.5 + (fields.fresh[ci] > 0 ? 0 : 0));
    // (and it can only hold so many more than its streets house: it grows as fast as it builds)
    t.foodRaw = food;
    // (trade, sim/dynamics.js: food bought from the towns it trades with)
    if (dynParams.trade && t.tradeFood) food += t.tradeFood;
    let K = Math.max(20, Math.min(food * waterOK * (1 - 0.4 * dirty), (townCells / 2 + indCells + 4) * PER_TOWN_CELL * 1.3 + (t.estates || 0) * ESTATE_CELL));
    K = Math.max(20, K * townFactor(t)); // (mines, visitors, commuters, markets: sim/settlement.js)
    if (t.harbor === undefined && K > 1000) K = 1000; // (no harbour, no trade: it cannot grow past a thousand)
    // Timber: a town burns and builds with wood all the time (more people, more wood). Its stock is
    // filled by felling its plantations; a small village gets by gathering fallen wood from the forest
    // around it, but a town can't. When the stock runs out and the wood coming in doesn't cover what
    // it uses, it can support far fewer people (down to about a third) until timber flows again.
    {
      const use = t.pop * 0.0015;
      const gather = Math.min(0.15 + 0.0004 * t.pop, 0.004 * t.pop) * (0.2 + 0.8 * Math.min(1, (fields.forest ? fields.forest[ci] : 0.5) * 1.5));
      t.woodStock = Math.max(0, Math.min(use * 80 + 20, (t.woodStock ?? 40) + gather - use));
      t.woodNeed = use;
      if (t.woodStock <= 0.001) {
        t.woodSupply = Math.min(1, ((t.woodIn || 0) + gather) / Math.max(0.01, use));
        K *= 0.35 + 0.65 * t.woodSupply;
      } else t.woodSupply = 1;
    }
    // A soft limit: the bigger a town, the harder it is to feed, house and run (hauling food from
    // ever farther fields, crowding, disease, upkeep), so its growth tails off smoothly toward
    // about 25,000 people (times the Expansion speed) rather than running away
    { const soft = 25000 * Math.max(0.2, civParams.growth); K = K / (1 + K / soft); }
    // Room: a town hemmed in by the sea, mountains or closed ground has nowhere to put more people,
    // so it stays small however well it could be fed
    if (t.room === undefined || (t.roomAge = (t.roomAge || 0) + 1) >= 12) { t.roomAge = 0; t.room = townRoom(world, t); }
    { const cap = 150 + 24000 * Math.pow(t.room, 1.3); K = K / Math.cbrt(1 + (K / cap) ** 3); }
    // Crowding: how many people a built-up cell holds before they start moving out toward the edge.
    // Bigger towns stand more of it (taller buildings), so the limit rises as the town grows
    t.densLimit = 38 + 14 * Math.log2(1 + t.pop / 800);
    t.density = t.pop / Math.max(1, townCells + indCells * 0.25);
    t.crowded = Math.max(0, Math.min(1, t.density / t.densLimit - 0.85));
    // Stores, savings and help from outside: when the land suddenly supports fewer people, a town
    // lives on what it has put by, so what it can support comes down over years, not at once
    const res = Math.max(0.25, civParams.resilience ?? 1);
    t.stores = Math.max(K, (t.stores || 0) * (1 - 0.005 / res));
    K = Math.max(K, Math.min(t.stores, Math.max(t.pop, K)));
    // (its road gangs, and those digging: people the town can't otherwise put to work)
    K = Math.max(20, K - 0.35 * (civParams.roadCost ?? 1) * Math.min(t.roadLoad || 0, t.roadBudget || 0) - Math.min(0.3 * t.pop, t.diggers || 0));
    // Growth toward what the land feeds (and disasters)
    const r = 0.02 * civParams.popRate;
    // (an overcrowded town shrinks as people drift away, a little at a time, not all at once)
    const change = Math.max((-0.004 / res) * t.pop, r * t.pop * (1 - t.pop / K));
    // Disasters on the town, by how much of it they reach: most people get out of the way (fled,
    // they come back once it's over), a few are killed. (It used to add up per cell hit, so a fire
    // across a small village's twenty streets killed most of it in a single step.)
    const tc = Math.max(1, townCells), share = (k) => Math.min(1, k / tc);
    const killed = { fire: (0.012 / res) * share(burning), flood: (0.003 / res) * share(flooded), sea: (0.01 / res) * share(drowned), lava: (0.06 / res) * share(lavaHit) };
    const flee = Math.min(0.6, 0.3 * share(burning) + 0.12 * share(flooded) + 0.25 * share(drowned) + 0.4 * share(lavaHit));
    const before = t.pop;
    t.pop = Math.max(0, t.pop + change);
    logPop(world, t, change >= 0 ? 'births' : 'hunger', change);
    for (const k in killed) if (killed[k] > 0) { const d = killed[k] * t.pop; t.pop -= d; logPop(world, t, k, -d); }
    if (flee > 0) { const f = flee * t.pop; t.pop -= f; t.displaced = (t.displaced || 0) + f; logPop(world, t, 'fled', -f); }
    else if (t.displaced > 0) {
      // (the danger past, those who fled come home, a share each step)
      const back = t.displaced < 2 ? t.displaced : t.displaced * 0.12;
      t.displaced -= back; t.pop += back; logPop(world, t, 'returned', back);
    }
    if (t.pop < before * 0.8 && before > 20) logPopEvent(world, t, burning ? 'a wildfire swept through it' : lavaHit ? 'lava ran into it' : drowned ? 'the sea came in' : flooded ? 'flooded' : 'hard times');
    t.capacity = K; t.farm = farmCells; t.cells = townCells;
    // Build out: more town for more people (spreading along its roads where they run), and
    // farmland to feed them
    // (farmers clear more land than they need today, so the town can grow into it: a town's size
    // ends up limited by how much fertile land there is around it, and by its neighbours)
    const perFarm = farmCells ? Math.max(8, harvest / farmCells) : PER_FARM_CELL * 0.5;
    // (every cell of housing needs another of infrastructure: streets, markets, workshops, wells,
    // so a town builds out twice the ground for its people)
    const wantTown = Math.max(2 * Math.ceil(t.pop / PER_TOWN_CELL), Math.ceil(t.pop / (0.85 * t.densLimit)));
    // (every cell of town needs 3 of farmland: the town builds out only once its fields allow)
    const wantFarm = Math.max(Math.ceil((t.pop * 1.8) / perFarm) + 4, FARMS_PER_TOWN_CELL * (Math.max(wantTown, townCells) + indCells + 1));
    const roomForTown = Math.floor(farmCells / FARMS_PER_TOWN_CELL) - townCells - indCells;
    if (townCells < wantTown && roomForTown > 0) expand(world, t, 2, Math.min(Math.max(Math.round(6 * Math.max(1, civParams.growth)), Math.ceil((wantTown - townCells) / 2)), wantTown - townCells, roomForTown), R * (1 + 0.5 * t.crowded), fields, null, t.crowded);
    // Worn-out fields: next to the town they are paved and built on (housing, shops, workshops);
    // farther out they are left fallow to recover, a parcel at a time (farmDistricts.js). Either way the farmers clear fresh fields
    // farther out, so the town grows in rings: a core, its fields, new clearings at the edge.
    let housed = 0;
    for (const i of exhausted) {
      let nextToTown = false;
      for (const j of [i - 1, i + 1, i - N, i + N]) if ((LU[j] === 2 || LU[j] === 4) && OW[j] === t.num) nextToTown = true;
      if (nextToTown && !zoneHas(world, i, Z.towns) && slopeAt(world, i) < 0.6 && farmCells - 1 >= FARMS_PER_TOWN_CELL * (townCells + indCells + 1)) { pave(world, i, t.num, 2); housed++; farmCells--; townCells++; }
    }
    t.exhausted = exhausted.length;
    // Industry: a town past ~400 people builds an industrial area on the water (river, lake or
    // coast: for transport, cooling and, alas, dumping), mass-paved, growing with the town
    const wantInd = Math.max(0, Math.floor((t.pop - 400) / 110));
    t.industry = indCells;
    if (indCells < wantInd && roomForTown > 0) buildIndustry(world, t, Math.min(3, wantInd - indCells, roomForTown), NW);
    // Paved lots: a town past ~250 people paves parking beside its busiest streets and its downtown,
    // and yards beside its industry, more as it grows (Civilization: Paved lots)
    t.lots = lotCells;
    if (civParams.pavedLots !== false && (civParams.lotShare ?? 1) > 0 && t.pop > 250) {
      const wantLots = Math.floor(((t.pop - 250) / 140) * (civParams.lotShare ?? 1));
      if (lotCells < wantLots) buildLots(world, t, Math.min(2, wantLots - lotCells), R);
    }
    // Its fields lie together in a farming district out past the suburbs, which moves on to fresh
    // ground, parcel by parcel, as its soil wears out (sim/farmDistricts.js)
    farmDistrictStep(world, t, { farmCells, wantFarm, townCells: townCells + indCells + lotCells, R, NW, more: Math.max(Math.round(14 * Math.max(1, civParams.growth)), Math.ceil((wantFarm - farmCells) / 2)),
      fallback: (c) => expand(world, t, 1, c, R * 2, fields, NW) });
    mendLinks(world, t); // (estates cut off from the town, and broken roads to its neighbours, joined up again)
    blockStep(world, t, R); // (streets and lanes dividing its land into blocks)
    // Timber: plantations on land where forest grows, about twice as much land as its fields; each
    // grows trees, is clear-felled when they're grown, and grows them again
    timberStep(world, t, farmCells, R);
    // …reached by dirt logging roads, spreading through the plantations and the forest round them
    loggingRoads(world, t);
    // Mines into the hard rock nearby
    mineStep(world, t, R);
    // Clearing the invasive pine out of the forest around it
    if (civParams.clearInvasive) clearInvasives(world, t, R);
    // Parks: a growing town sets aside small areas around something special in the forest near it
    if (civParams.townParks) { parkStep(world, t); oldGrowthStep(world, t); wildernessStep(world, t); oldTrailStep(world, t); }
    // A big town sends people out to found a daughter village (linked by road)
    // (when the town is crowded: near what its land can feed)
    // (a town with boats can send them across the water, farther afield; without, only overland)
    if (t.pop > 300 && t.pop > 0.85 * K && towns.length < MAX_TOWNS && Math.random() < 0.03 * civParams.growth) {
      const ang = Math.random() * Math.PI * 2, d = 30 + Math.random() * (t.boats ? 60 : 30);
      const site = bestSite(world, t.x + Math.cos(ang) * d, t.z + Math.sin(ang) * d, 24, fields);
      const overseas = site && COMP && COMP[site.i] !== COMP[ci];
      if (site && site.score > 0.02 && (!overseas || t.boats)) { // (no village on poor or steep ground)
        const v = foundTown(world, site.i, 60);
        t.pop -= 60; logPop(world, t, 'settlers', -60); logPopEvent(world, t, `founded ${v.name}`);
        if (overseas) { v.byBoat = true; t.links.push(v.id); v.links.push(t.id); } // (a sea route, no road)
        else linkTowns(world, t, v, true);
      }
    }
    // Boats also carry settlers out to islands no one lives on yet
    if (t.boats >= 2 && t.pop > 200 && towns.length < MAX_TOWNS && COMP && Math.random() < 0.006 * civParams.growth) {
      const settled = new Set(towns.map((u) => COMP[u.z * N + u.x]));
      const ang = Math.random() * Math.PI * 2, d = 25 + Math.random() * 80;
      const site = bestSite(world, t.x + Math.cos(ang) * d, t.z + Math.sin(ang) * d, 30, fields);
      if (site && site.score > 0.01 && !settled.has(COMP[site.i])) {
        const v = foundTown(world, site.i, 50);
        t.pop -= 50; logPop(world, t, 'settlers', -50); logPopEvent(world, t, `founded ${v.name} by boat`);
        v.byBoat = true; t.links.push(v.id); v.links.push(t.id);
      }
    }
    // …and over the sea to the cells next door (the world grid): they land there when it is next
    // visited, and found a village on the coast nearest where they crossed
    if (t.boats >= 2 && t.pop > 300 && world.gridSides && Math.random() < 0.004 * civParams.growth) {
      const side = ['n', 's', 'w', 'e'][(Math.random() * 4) | 0];
      let pos = -1, bd = Infinity;
      for (let k = 2; k < N - 2; k++) {
        const i = side === 'n' ? k : side === 's' ? (N - 1) * N + k : side === 'w' ? k * N : k * N + N - 1;
        if ((H[i] >= seaOf(world) - 1 || DRY[i])) continue; // (open sea at that edge)
        const d = Math.hypot((i % N) - t.x, ((i / N) | 0) - t.z);
        if (d < bd) { bd = d; pos = k; }
      }
      if (pos >= 0 && bd < 120) {
        if (!world.settlersOut) world.settlersOut = [];
        world.settlersOut.push({ toCell: world.gridSides[side], side, pos, pop: 50, fromId: t.id });
        t.pop -= 50; logPop(world, t, 'settlers', -50);
      }
    }
    // Big neighbours build roads to each other
    if (t.pop > 250 && Math.random() < 0.03) {
      for (const u of towns) {
        if (u === t || u.pop < 150 || t.links.includes(u.id) || Math.hypot(u.x - t.x, u.z - t.z) > 80) continue;
        linkTowns(world, t, u);
        break;
      }
    }
    // …and to the towns in the cells next door (the world grid): a road to the border, continued
    // on the far side when that cell is next visited
    if (world.foreignTowns && world.foreignTowns.length && t.pop > 300 && Math.random() < 0.03 * civParams.growth) {
      let f = null, fd = 160;
      for (const u of world.foreignTowns) {
        if (!u.side || u.pop < 100 || t.links.includes(u.id)) continue;
        const d = Math.hypot(u.gx - t.x, u.gz - t.z);
        if (d < fd) { fd = d; f = u; }
      }
      if (f) crossBorderRoad(world, t, f);
    }
    t.history.push(Math.round(t.pop));
    if (t.history.length > 300) t.history.splice(0, t.history.length - 300);
    // A town that dwindles away is abandoned (not while those who fled a disaster may yet come back)
    if (t.pop + (t.displaced || 0) < 8) removeTown(world, t);
    else total += t.pop;
  }
  world.civPop = total;
  if (dynParams.trade) tradeStep(world); else for (const t of world.towns) t.tradeFood = 0;
  portStep(world); // (a harbour for every group of towns, ship canals: sim/shipCanals.js)
  settlementStep(world);
  estateStep(world); // (houses in their own grounds along the coast: sim/estates.js)
  populationField(world);
  parkDealsStep(world);
  // People on the move, disease, smoke and worn-out land
  migrationStep(world, world.towns);
  if (civParams.epidemics) epidemicStep(world, world.towns);
  airPollutionStep(world);
  desertStep(world);
  invasiveStep(world);
  world.dirty = true;
}

/**
 * The sea takes what it covers: wherever the land goes under the sea for good (a rising sea, the
 * ground sinking, the coast eroding back), the towns' streets, roads, industry, harbours, quays,
 * dams and mines there are washed away, and a town whose centre goes under is lost with them (its
 * people gone). Bridges stand until the water is well over them. Footpaths under the sea go too.
 * Runs whether or not Civilization is on. Returns the towns washed away.
 */
export function washAway(world) {
  const sea = seaOf(world);
  if (sea < -1e8 || !world.landUse) return [];
  const N = world.N, n = N * N, H = world.height, LU = world.landUse, OW = world.civOwner, P = world.paved;
  const B = world.bridge, CX = world.crossing, FL = world.fishLadder, FP = world.footpath;
  for (let i = 0; i < n; i++) {
    const u = LU[i];
    if ((H[i] >= sea || DRY[i])) continue;
    if (FP && FP[i]) FP[i] = 0;
    if (!u || u === 1 || u === 10 || u === 8) continue; // (fields, plantations and canals: civStep)
    if (B && B[i] && (H[i] > sea - 1 || DRY[i])) continue; // (a bridge, until the water is well over it)
    if (world.shipCanal && world.shipCanal[i]) continue; // (nor the bridges over a ship canal)
    if (world.interstate && world.interstate[i]) continue; // (an interstate's bridges and causeways are built for it)
    LU[i] = 0; if (OW) OW[i] = 0; if (P) P[i] = 0;
    if (world.roadCond) world.roadCond[i] = 0;
    if (B) B[i] = 0;
    if (CX) CX[i] = 0;
    if (FL) FL[i] = 0;
    if (world.channel) world.channel[i] = 0;
  }
  const lost = [];
  for (const t of [...(world.towns || [])]) {
    const c = t.z * N + t.x;
    if ((H[c] < sea && !DRY[c])) { lost.push(t); removeTown(world, t); }
  }
  if (lost.length) world.dirty = true;
  return lost;
}

// --- Mining -------------------------------------------------------------------------------
// The hard, mineral-bearing rocks (igneous and metamorphic): where ores are found
const ORE_ROCKS = new Set(['basalt', 'andesite', 'rhyolite', 'granite', 'gneiss', 'schist', 'marble'].map((id) => ROCK_INDEX[id]));

/**
 * Mining: a town of a few hundred sinks a mine into the hard, mineral-bearing rock near it (granite,
 * basalt, gneiss and the like), with a road out to it. The mine deepens its pit year by year; the
 * waste rock is piled into a spoil heap beside it, a raw, poisonous heap where nothing grows and that
 * poisons the ground around it, with foul, metal-laden drainage running off it down the streams. Each
 * working mine adds to the town's wealth (it can support more people). More mines as it grows.
 */
function mineStep(world, t, R) {
  const N = world.N, H = world.height, LU = world.landUse, OW = world.civOwner, sea = seaOf(world);
  if (!t.mines) t.mines = [];
  let worked = 0;
  const allowed = civParams.quarrying && civParams.destruction > 0;
  for (const m of t.mines) {
    if (!m.pit.some((j) => LU[j] === 11)) continue; // (bulldozed, flooded or abandoned)
    // Quarrying switched off, or the ground now closed to earthworks: the mine shuts, and its pit and
    // heap are left to grow over
    if (!allowed || m.pit.some((j) => zoneHas(world, j, Z.earthworks)) || m.heap.some((j) => zoneHas(world, j, Z.earthworks))) {
      for (const j of [...m.pit, ...m.heap]) if (LU[j] === 11 || LU[j] === 12) { LU[j] = 0; OW[j] = 0; if (world.humus) world.humus[j] = Math.max(world.humus[j], 0.08); }
      world.dirty = true;
      continue;
    }
    worked++;
    // Deepen the pit a little; the rock goes onto the heap
    if (digRoom(t, 1.3) <= 0) continue; // (no one to spare to dig)
    let spoil = 0;
    for (const j of m.pit) {
      if (LU[j] !== 11 || H[j] < m.floor) continue;
      const cut = Math.min(0.06 * Math.max(0.3, civParams.destruction), H[j] - m.floor);
      H[j] -= cut; world.prevHeight[j] = H[j]; spoil += cut;
    }
    spendDig(t, 0.3 * spoil); // (ore pays for most of its digging)
    // (dug down to where the ore ends: the mine closes, its pit and heap left behind)
    if (m.pit.every((j) => LU[j] !== 11 || H[j] <= m.floor + 0.05)) { m.spent = (m.spent || 0) + 1; if (m.spent > 30) { for (const j of m.pit) if (LU[j] === 11) { LU[j] = 0; OW[j] = 0; } continue; } }
    const heap = m.heap.filter((j) => LU[j] === 12);
    for (const j of heap) { const put = spoil / Math.max(1, heap.length); H[j] += put; world.prevHeight[j] = H[j]; }
    // The heap poisons the ground around it: nothing grows on it, little near it
    for (const j of heap) {
      world.vegetation[j] = 0;
      world.farmSoil[j] = 0;
      if (world.humus) world.humus[j] = 0;
      for (const k of [j - 1, j + 1, j - N, j + N, j - N - 1, j - N + 1, j + N - 1, j + N + 1]) {
        if (k < 0 || k >= N * N || LU[k]) continue;
        world.vegetation[k] = Math.min(world.vegetation[k], 0.25);
        world.farmSoil[k] = Math.min(world.farmSoil[k], 0.3);
      }
    }
    // …and its drainage runs foul down the streams (acid, metal-laden)
    if (heap.length && !zoneHas(world, heap[0], Z.earthworks)) traceDown(world, heap[0], 0.02 * civParams.destruction);
  }
  t.mines = t.mines.filter((m) => m.pit.some((j) => LU[j] === 11));
  t.mineCount = worked;
  // A new mine
  if (t.pop < 400 || !allowed || worked >= 1 + Math.floor(t.pop / 3000) || Math.random() > 0.012 * civParams.growth * Math.min(1.5, civParams.destruction)) return;
  let best = -1, bs = 0;
  for (let k = 0; k < 50; k++) {
    const a = Math.random() * Math.PI * 2, d = 8 + Math.random() * R * 2;
    const x = Math.round(t.x + Math.cos(a) * d), z = Math.round(t.z + Math.sin(a) * d);
    if (x < 6 || z < 6 || x > N - 7 || z > N - 7) continue;
    const i = z * N + x;
    if (LU[i] || (H[i] < sea + 2 && !DRY[i]) || world.water[i] > 0.1 || zoneHas(world, i, Z.earthworks | Z.towns)) continue;
    if (!ORE_ROCKS.has(world.rockAt(H[i] - 1.5, i))) continue; // (ore-bearing rock just beneath)
    // (the whole works, pit and heap whichever side it falls, clear of ground closed to earthworks)
    let shut = false;
    for (let dz = -5; dz <= 5 && !shut; dz++) for (let dx = -5; dx <= 5; dx++) if (zoneHas(world, i + dz * N + dx, Z.earthworks | Z.towns)) { shut = true; break; }
    if (shut) continue;
    const score = world.hardnessAt(H[i] - 1.5, i) + 0.2 * slopeAt(world, i) - d * 0.004;
    if (score > bs) { bs = score; best = i; }
  }
  if (best < 0) return;
  const bx = best % N, bz = (best / N) | 0, pit = [], heap = [];
  // The pit (about 5 across) and, downhill of it, the spoil heap
  let dx = 0, dz = 0, lo = H[best];
  for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = (bz + az * 4) * N + bx + ax * 4; if (H[j] < lo) { lo = H[j]; dx = ax; dz = az; } }
  if (!dx && !dz) dx = 1;
  for (let oz = -2; oz <= 2; oz++) for (let ox = -2; ox <= 2; ox++) {
    if (ox * ox + oz * oz > 5) continue;
    const j = (bz + oz) * N + bx + ox;
    if (LU[j]) continue;
    LU[j] = 11; OW[j] = t.num; world.vegetation[j] = 0; pit.push(j);
  }
  for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) {
    const j = (bz + dz * 4 + oz) * N + bx + dx * 4 + ox;
    if (LU[j] || (H[j] < sea + 0.5 && !DRY[j])) continue;
    LU[j] = 12; OW[j] = t.num; world.vegetation[j] = 0; heap.push(j);
  }
  if (!pit.length) return;
  t.mines.push({ i: best, pit, heap, floor: Math.max(sea + 1, H[best] - 14) });
  // (the haul road runs up to the pit's edge, on the town's side, not into it)
  const ang = Math.atan2(t.z - bz, t.x - bx);
  const path = routeRoad(world, t, { x: Math.round(bx + Math.cos(ang) * 3.5), z: Math.round(bz + Math.sin(ang) * 3.5) });
  if (path && path.length > 1) { if (affordRoad(world, [t], path)) buildRoad(world, path, `${t.name} Mine Road`); else layDirt(world, path); }
  world.dirty = true;
}

/** Foul water running off cell `start`: down the steepest way to the streams and on to the sea. */
function traceDown(world, start, load) {
  const N = world.N, H = world.height, D = world.water, RP = world.riverPollution, sea = seaOf(world);
  let c = start;
  for (let k = 0; k < 200; k++) {
    if ((H[c] < sea && !DRY[c])) { if (world.pollution) world.pollution[c] = Math.min(4, world.pollution[c] + load * 1.5); return; }
    if (D[c] > 0.1) RP[c] += load;
    const cx = c % N, cz = (c / N) | 0;
    if (cx < 1 || cz < 1 || cx > N - 2 || cz > N - 2) return;
    let low = c, lh = H[c] + D[c];
    for (const j of [c - 1, c + 1, c - N, c + N, c - N - 1, c - N + 1, c + N - 1, c + N + 1]) { const hj = H[j] + D[j]; if (hj < lh) { lh = hj; low = j; } }
    if (low === c) return;
    c = low;
  }
}

// --- People on the move, and disease ----------------------------------------------------------

/**
 * Migration: people move along the roads and sea routes between linked towns, from the more crowded
 * or struggling town (nearer, or past, what its land can support) to the more prosperous one. Booming
 * towns draw people in; failing ones empty, sometimes to ghost towns.
 */
function migrationStep(world, towns) {
  const byId = new Map(towns.map((t) => [t.id, t]));
  for (const t of towns) {
    t.migrants = (t.migrants || 0) * 0.9;
    for (const id of t.links) {
      const u = byId.get(id);
      if (!u || u.id < t.id) continue; // (each pair once)
      const ct = t.pop / Math.max(20, t.capacity || t.pop), cu = u.pop / Math.max(20, u.capacity || u.pop);
      const diff = ct - cu;
      if (Math.abs(diff) < 0.08) continue;
      const from = diff > 0 ? t : u, to = from === t ? u : t;
      // (more of them move the bigger the gap, a little faster with good roads)
      const move = Math.min(from.pop * 0.025, Math.abs(diff) * 0.02 * from.pop) * civParams.growth;
      if (move < 0.5) continue;
      from.pop -= move; to.pop += move;
      logPop(world, from, 'migOut', -move); logPop(world, to, 'migIn', move);
      to.migrants = (to.migrants || 0) + move; from.migrants = (from.migrants || 0) - move;
    }
  }
}

/**
 * Epidemics: now and then disease breaks out in a crowded town, more readily where its water is
 * dirty. It spreads through the town (killing some of those it strikes) and along its roads and sea
 * routes to the towns it trades with, then burns out, leaving the survivors immune for a while.
 */
function epidemicStep(world, towns) {
  const N = world.N, RP = world.riverPollution, byId = new Map(towns.map((t) => [t.id, t]));
  for (const t of towns) {
    t.immune = Math.max(0, (t.immune || 0) - 0.0025);
    if (!(t.sick > 0)) {
      const crowd = t.pop / Math.max(20, t.capacity || t.pop);
      const dirty = Math.min(1, (RP[t.z * N + t.x] || 0) + (world.pollution ? (world.pollution[t.seaOutfall] || 0) * 0.1 : 0));
      if (t.pop > 300 && Math.random() < 0.0012 * crowd * crowd * (1 + 3 * dirty) * (1 - t.immune)) { t.sick = 0.02; t.outbreaks = (t.outbreaks || 0) + 1; t.lastOutbreak = seasonParams.year || 1; logPopEvent(world, t, 'an epidemic broke out'); }
      continue;
    }
    // Spreads through the town, kills some, the rest recover immune
    const deaths = (t.pop * t.sick * 0.025) / Math.max(0.25, civParams.resilience ?? 1); // (most are nursed through it)
    t.pop -= deaths;
    logPop(world, t, 'epidemic', -deaths);
    t.died = (t.died || 0) + deaths;
    t.sick += t.sick * 0.5 * Math.max(0, 1 - t.sick * 4 - t.immune);
    const recovered = t.sick * 0.2;
    t.sick -= recovered; t.immune = Math.min(1, t.immune + recovered * 6 + 0.01);
    // (an outbreak runs its course: burns out within about 40 steps)
    t.sickSteps = (t.sickSteps || 0) + 1;
    if (t.sickSteps > 40) t.sick *= 0.7;
    // …and along its links
    for (const id of t.links) {
      const u = byId.get(id);
      if (u && !(u.sick > 0) && (u.immune || 0) < 0.5 && Math.random() < t.sick * 1.5 * (1 - (u.immune || 0))) { u.sick = 0.01; u.outbreaks = (u.outbreaks || 0) + 1; u.lastOutbreak = seasonParams.year || 1; }
    }
    if (t.sick < 0.004) { t.sick = 0; t.sickSteps = 0; t.immune = Math.max(t.immune, 0.8); }
  }
}

// --- Smoke and acid rain ----------------------------------------------------------------------

/**
 * Air pollution: smoke from industry (heavily), towns and mines drifts downwind with the prevailing
 * wind, spreading and thinning as it goes. Where it settles, acid rain falls: forests sicken (their
 * health drops and, where it's thick, the trees die back) and the soil of fields turns sour.
 */
function airPollutionStep(world) {
  const N = world.N, n = N * N, LU = world.landUse;
  if (!world.airPollution || world.airPollution.length !== n) world.airPollution = new Float32Array(n);
  if (!world.fireSmoke || world.fireSmoke.length !== n) world.fireSmoke = new Float32Array(n);
  const A = world.airPollution, S = world.fireSmoke, F = world.fire, k = civParams.destruction;
  for (let i = 0; i < n; i++) {
    const lu = LU[i];
    if (lu === 4) A[i] += 0.05 * k;
    else if (lu === 2) A[i] += 0.006 * k;
    else if (lu === 11 || lu === 12) A[i] += 0.015 * k;
    // Wildfires pour out smoke, far more than any town (but soot and ash, not the sulphur that
    // makes acid rain): kept apart in world.fireSmoke
    if (F && F[i] > 0) S[i] += 0.5 * Math.min(1, F[i]) + 0.15;
  }
  // Drift downwind (about 2 cells a step) and spread
  const a = ((climateParams.windAngle || 0) * Math.PI) / 180, ux = Math.cos(a) * 2, uz = Math.sin(a) * 2;
  const drift = (A, keep) => {
    const B = new Float32Array(n);
    let any = false;
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const sx = Math.round(x - ux), sz = Math.round(z - uz);
      if (sx < 0 || sz < 0 || sx >= N || sz >= N) continue;
      const v = A[sz * N + sx];
      if (v) { B[z * N + x] = v; any = true; }
    }
    if (!any) { A.fill(0); return; }
    const C = boxBlur(B, N, 1);
    for (let i = 0; i < n; i++) A[i] = C[i] * keep < 1e-4 ? 0 : Math.min(3, C[i] * keep);
  };
  drift(A, 0.9);
  drift(S, waterParams.rain > 0.01 ? 0.75 : 0.88); // (smoke clears faster than the towns' haze, and rain washes it down)
  // Acid rain where the towns' smoke settles
  const FH = world.forestHealth, V = world.vegetation, FS = world.farmSoil;
  for (let i = 0; i < n; i++) {
    const s = A[i];
    if (s < 0.03) continue;
    if (FH) FH[i] = Math.max(0, FH[i] - 0.01 * s);
    if (V[i] > 0.66 && s > 0.25) V[i] -= 0.004 * s; // (trees dying back)
    if (LU[i] === 1 && FS) FS[i] = Math.max(0, FS[i] - 0.0006 * s);
  }
  // Smoke over a town makes people ill: a few of the old and the weak die in a smoky spell
  for (const t of world.towns || []) {
    const i = t.z * N + t.x, s = S[i] || 0;
    t.smoky = s > 0.1;
    if (s > 0.1) { const b = t.pop; t.pop = Math.max(Math.min(b, 20), t.pop * (1 - (0.0012 / Math.max(0.25, civParams.resilience ?? 1)) * Math.min(2, s))); logPop(world, t, 'smoke', t.pop - b); }
  }
}

// --- An invasive tree ------------------------------------------------------------------------

/**
 * The plantations are planted with a fast-growing exotic pine, and it escapes. world.invasive (0…1)
 * is the share of the trees that are this pine. Every plantation is all pine; from them, and from
 * wild forest it has already taken, its seed spreads slowly into the native forest around (tree by
 * tree, a few cells a decade, and now and then a long jump on the wind or with birds), and it
 * crowds the native trees out as it goes: their seedlings can't establish under it, so forest health
 * falls. It supports no wildlife: an animal can live in an invaded forest only as far as the native
 * trees remain (sim/ecology.js). It doesn't grow on open ground, and dies back where the forest is
 * cleared or burnt (though a plantation is replanted with it).
 */
function invasiveStep(world) {
  const N = world.N, n = N * N, LU = world.landUse, V = world.vegetation;
  // (with Invasive plantation pine on, every plantation is pine; off, the plantations are replanted
  // with native trees at once and kept clear of pine, but the pine already loose in the wild keeps
  // spreading through the wild forest)
  const pinePlant = civParams.invasive;
  if (!pinePlant && !world.invasive) return;
  if (!world.invasive || world.invasive.length !== n) world.invasive = new Float32Array(n);
  const I = world.invasive, FH = world.forestHealth;
  let any = false;
  for (let i = 0; i < n; i++) if (LU[i] === 10) { I[i] = pinePlant ? 1 : 0; any ||= pinePlant; } else if (I[i] > 0) any = true;
  if (!any) return;
  const next = I.slice();
  for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) {
    const i = z * N + x;
    if (LU[i] === 10) continue; // (pine, or native and weeded)
    const OF = world.oldField;
    if (!LU[i] && OF && OF[i]) {
      // An old field: the pine is a pioneer on bare, disturbed ground, quick to take it over from
      // nearby (or from seed come down a road), and grows it up into pine forest
      let s0 = (I[i - 1] + I[i + 1] + I[i - N] + I[i + N]) * 0.25;
      for (const j of [i - 1, i + 1, i - N, i + N]) if (world.roadSeed && world.roadSeed[j] > 0.15) s0 = Math.max(s0, 0.3);
      if (s0 > 0.01 || I[i] > 0) {
        next[i] = Math.min(1, I[i] + 0.12 * Math.max(s0, I[i]) * (1 - I[i]) + (s0 > 0.05 && I[i] < 0.1 ? 0.1 : 0));
        V[i] = Math.min(0.85, V[i] + 0.008 * next[i]); // (growing up into pine forest)
      }
      continue;
    }
    if (V[i] < 0.5 || LU[i]) { next[i] = I[i] * 0.97; continue; } // (no forest: it dies back)
    const s = (I[i - 1] + I[i + 1] + I[i - N] + I[i + N]) * 0.25;
    if (s <= 0.001 && I[i] <= 0) continue;
    // (seedlings from its neighbours take hold under the native trees, and it shades them out)
    next[i] = Math.min(1, I[i] + 0.006 * Math.max(s, I[i]) * (1 - I[i]) * (0.5 + V[i]));
    if (FH && next[i] > 0.1) FH[i] = Math.max(0, FH[i] - 0.006 * next[i]);
  }
  // Seed carried along the roads (on boots, wheels and timber carts): a road passing invaded forest
  // or a plantation picks it up, it travels along the road network, and the forest beside a seed-
  // carrying road gets invaded too, far from where it started
  if (!world.roadSeed || world.roadSeed.length !== n) world.roadSeed = new Float32Array(n);
  const RS = world.roadSeed;
  // (footpaths too, with the Trails spread setting on: fewer feet, so it fades sooner along them)
  const FP = civParams.trailsSpread && world.footpath && world.footpath.length === n ? world.footpath : null;
  const way = (i) => LU[i] === 3 || (FP && FP[i] === 1);
  for (let pass = 0; pass < 3; pass++) {
    for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) {
      const i = z * N + x;
      if (!way(i)) { RS[i] = 0; continue; }
      let s = RS[i] * 0.985;
      for (const j of [i - 1, i + 1, i - N, i + N]) {
        if (way(j)) s = Math.max(s, RS[j] * (LU[j] === 3 ? 0.97 : 0.95));
        else if (I[j] > 0.5) s = 1; // (picks it up from invaded forest or a plantation beside it)
      }
      RS[i] = s;
    }
  }
  for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) {
    const i = z * N + x;
    if (LU[i] || V[i] < 0.5) continue;
    let s = 0;
    for (const j of [i - 1, i + 1, i - N, i + N]) if (way(j) && RS[j] > s) s = RS[j];
    if (s > 0.15 && Math.random() < 0.04 * s) next[i] = Math.max(next[i], 0.06);
  }
  // (now and then a long jump: seed carried far on the wind or by birds)
  for (let k = 0; k < 6; k++) {
    const i = (Math.random() * n) | 0;
    if (I[i] < 0.5) continue;
    const a = Math.random() * Math.PI * 2, d = 6 + Math.random() * 18;
    const x = Math.round((i % N) + Math.cos(a) * d), z = Math.round(((i / N) | 0) + Math.sin(a) * d);
    if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue;
    const j = z * N + x;
    if (!LU[j] && V[j] > 0.55) next[j] = Math.max(next[j], 0.05);
  }
  I.set(next);
}

/**
 * A town clears the invasive pine only where it must: where it presses on the town's own land, its
 * fields, streets and works, or has got into its plantations (when they're planted with native
 * trees). Work gangs cut it out there, the worst first. The work is hard and takes people away
 * (some leave, some are lost to accidents, the rest are kept from the fields): the town loses about
 * one person for every 0.4 of a cell's worth of pine it clears. The cut pine is worthless as timber
 * (it isn't added to the town's wood).
 */
function clearInvasives(world, t, R) {
  const I = world.invasive, LU = world.landUse, OW = world.civOwner, N = world.N;
  if (!I || t.pop < 150 || Math.random() > 0.25) return;
  const pinePlant = civParams.invasive;
  const reach = Math.ceil(R * 2);
  const budget = Math.min(6, t.pop * 0.003); // (cells' worth of pine the gangs can clear this step)
  // (its own land: fields, streets, works, and native plantations)
  const own = (j) => OW[j] === t.num && (LU[j] === 1 || LU[j] === 2 || LU[j] === 4 || (LU[j] === 10 && !pinePlant));
  const cands = [];
  for (let z = Math.max(2, t.z - reach); z <= Math.min(N - 3, t.z + reach); z += 1) for (let x = Math.max(2, t.x - reach); x <= Math.min(N - 3, t.x + reach); x += 1) {
    const i = z * N + x;
    if (I[i] < 0.1) continue;
    // (in its native plantation, or pressing right up against its land)
    let pressing = LU[i] === 10 && !pinePlant && OW[i] === t.num;
    if (!pressing && !LU[i]) for (const j of [i - 1, i + 1, i - N, i + N, i - 2, i + 2, i - 2 * N, i + 2 * N]) if (own(j)) { pressing = true; break; }
    if (pressing) cands.push(i);
  }
  if (!cands.length) return;
  cands.sort((a, b) => I[b] - I[a]);
  let cleared = 0;
  for (const i of cands) {
    if (cleared >= budget) break;
    cleared += I[i];
    I[i] = 0;
    if (!LU[i]) world.vegetation[i] = Math.min(world.vegetation[i], 0.55); // (a gap where the pines were: the natives fill it)
  }
  if (!cleared) return;
  const lost = Math.min(t.pop * 0.002, cleared / 0.4) / Math.max(0.25, civParams.resilience ?? 1);
  const b0 = t.pop;
  t.pop = Math.max(Math.min(b0, 20), t.pop - lost);
  logPop(world, t, 'invasive', t.pop - b0);
  t.invCleared = (t.invCleared || 0) + cleared;
  t.invLost = (t.invLost || 0) + lost;
}

// --- Overgrazing ------------------------------------------------------------------------------

/**
 * Desertification: in dry country the farms' livestock strip the grass and scrub around the fields
 * down to the soil, which blows and washes away: the land degrades toward desert (world.degraded,
 * 0…1), plants can't grow back there, and the bare ground creeps outward. Taken off grazing (or with
 * more rain) it slowly recovers.
 */
/**
 * The sea's fish (world.fishStock, 0…1 of what the water can hold): they breed back towards what
 * the sea there can feed (healthy beds, oxygen, clean water), fastest at half full, and drift
 * through the sea (so a marine reserve, where no one fishes, restocks the water round it). Fished
 * down below about a fifth they can no longer find mates and spawn well, and recover only very
 * slowly: a collapse.
 */
export function fishStockStep(world) {
  const N = world.N, n = N * N, H = world.height, sea = seaOf(world);
  if (!world.fishStock || world.fishStock.length !== n) { world.fishStock = new Float32Array(n); for (let i = 0; i < n; i++) world.fishStock[i] = (H[i] < sea && !DRY[i]) ? 0.9 : 0; }
  const FS = world.fishStock;
  if (!world.fishK || world.fishK.length !== n) world.fishK = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if ((H[i] >= sea || DRY[i])) { FS[i] = 0; world.fishK[i] = 0; continue; }
    const m = world.marine ? world.marine[i] : -1, hl = world.marineHealth ? world.marineHealth[i] : 1;
    const K = Math.max(0.05, (0.5 + 0.5 * (isLivingBed(m) ? hl : 0.6)) * (world.oxygen ? world.oxygen[i] : 1) * (1 - Math.min(0.6, (world.pollution ? world.pollution[i] : 0) * 0.3)));
    world.fishK[i] = K;
    const s = FS[i];
    const collapse = s < 0.2 ? Math.max(0.05, (s - 0.05) / 0.15) : 1; // (too few to spawn well)
    FS[i] = Math.max(0, Math.min(K, s + 0.03 * s * (1 - s / K) * collapse + (s < 0.01 ? 0 : 0)));
  }
  // (they move about: a little of each cell's mixes with its neighbours')
  const B = boxBlur(FS, N, 2);
  for (let i = 0; i < n; i++) if ((H[i] < sea && !DRY[i])) FS[i] += (B[i] - FS[i]) * 0.15;
}

/**
 * Restoration (a setting): a town replants native trees on the worn-out, burnt and grazed-out land
 * around it (more when it's bigger and wild land near it is scarce), and takes down its dam if the
 * dam stands in the way of a fish run.
 */
function restorationStep(world, t) {
  if (!civParams.restoration || t.pop < 400) return;
  const N = world.N, LU = world.landUse, V = world.vegetation, DG = world.degraded, B = world.burnt, OF = world.oldField;
  const R = 12 + Math.sqrt(t.pop) / 2, scarce = Math.max(0, 0.5 - localForest(world, t.x, t.z));
  const tries = Math.round((2 + t.pop / 500) * (1 + 2 * scarce));
  for (let k = 0; k < tries; k++) {
    const a = Math.random() * Math.PI * 2, d = Math.random() * R;
    const x = Math.round(t.x + Math.cos(a) * d), z = Math.round(t.z + Math.sin(a) * d);
    if (x < 1 || z < 1 || x >= N - 1 || z >= N - 1) continue;
    const i = z * N + x;
    if (LU[i] || world.water[i] > 0.1 || (world.height[i] < seaOf(world) && !DRY[i])) continue;
    const worn = (DG && DG[i] > 0.15) || (B && B[i] > 0.3) || (OF && OF[i]) || (world.grazing && world.grazing[i] > 0.5 && V[i] < 0.5);
    if (!worn) continue;
    // (seedlings planted: the land heals, and trees take hold)
    if (DG) DG[i] = Math.max(0, DG[i] - 0.15);
    if (world.grazing) world.grazing[i] *= 0.5;
    if (V[i] < 0.55 && world.soil[i] > 0.2) V[i] = Math.min(0.62, V[i] + 0.12);
    if (!world.replanted || world.replanted.length !== N * N) world.replanted = new Uint8Array(N * N);
    world.replanted[i] = 1;
    t.replanted = (t.replanted || 0) + 1;
  }
  // (a dam standing in the way of a fish run comes down)
  if (t.dam >= 0 && t.dam !== undefined && (world.animals || []).some((an) => an.habits.runsRivers) && !(world.fishLadder && world.fishLadder[t.dam]) && Math.random() < 0.01) {
    for (let i = 0; i < N * N; i++) if (LU[i] === 7 && world.civOwner[i] === t.num) { LU[i] = 0; world.paved[i] = 0; world.civOwner[i] = 0; if (world.dam) world.dam[i] = 0; }
    t.dam = -2; // (taken down: not rebuilt)
  }
}

function desertStep(world) {
  const N = world.N, n = N * N, G = world.grazing, SM = world.soil, V = world.vegetation, HU = world.humus;
  if (!G || !SM) return;
  if (!world.degraded || world.degraded.length !== n) world.degraded = new Float32Array(n);
  const DG = world.degraded, k = Math.max(0.2, civParams.destruction);
  for (let i = 0; i < n; i++) {
    const dry = Math.max(0, (0.45 - SM[i]) / 0.45);
    let d = DG[i];
    if (G[i] > 0.15 && dry > 0) {
      d += 0.004 * G[i] * dry * k;
      if (HU) HU[i] *= 1 - 0.003 * G[i] * dry;
    } else d -= 0.0012 * (1 - dry * 0.7); // (resting: slow recovery, slower when dry)
    // (bare ground creeps outward from badly degraded land, where it's dry)
    if (d < 0.5 && dry > 0.3) {
      const x = i % N, z = (i / N) | 0;
      if (x > 0 && z > 0 && x < N - 1 && z < N - 1 && Math.max(DG[i - 1], DG[i + 1], DG[i - N], DG[i + N]) > 0.7) d += 0.0015 * dry * k;
    }
    DG[i] = d < 0 ? 0 : d > 1 ? 1 : d;
    if (DG[i] > 0.2) V[i] = Math.min(V[i], 1 - DG[i] * 0.9);
  }
}

/**
 * The way a road would go from a to b: the cheapest route over the land (A*), as road builders lay
 * them out: along valleys and contours rather than straight over the hills, avoiding steep
 * slopes, crossing rivers only where it must (and never the open sea), reusing roads already there.
 * The route wanders a little with the lie of the land. Returns grid points, or null.
 */
export function routeRoad(world, a, b, foot = false, opt = {}) {
  const FPm = foot ? world.footpath : null; // (a footpath keeps to the paths already trodden where it can)
  // (a logging road: a dirt track that keeps to the dirt roads and roads already there, keeps off
  // fields and towns, and minds the grade more, winding round the hills)
  const DRm = opt.dirt ? world.dirtRoad : null, dirt = !!opt.dirt;
  // (a trail or track wanders: its own gentle meanders, different every time, not the same lie of
  // the land for all of them)
  const so = foot || dirt ? Math.random() * 100 : 0;
  const N = world.N, n = N * N, H = world.height, D = world.water, sea = seaOf(world), LU = world.landUse;
  const pad = 30;
  const x0 = Math.max(1, Math.min(a.x, b.x) - pad), x1 = Math.min(N - 2, Math.max(a.x, b.x) + pad);
  const z0 = Math.max(1, Math.min(a.z, b.z) - pad), z1 = Math.min(N - 2, Math.max(a.z, b.z) + pad);
  const s = Math.round(a.z) * N + Math.round(a.x), goal = Math.round(b.z) * N + Math.round(b.x);
  // The ground close beside a road already there: a new road keeps to the old one, or well clear of
  // it, and doesn't run along next to it (crossing it, or leaving it square on, costs next to nothing)
  const beside = foot ? null : new Uint8Array(n);
  if (beside) {
    const DRa = world.dirtRoad;
    for (let z = z0 | 0; z <= z1; z++) for (let x = x0 | 0; x <= x1; x++) {
      const i = z * N + x;
      if (LU[i] !== 3 && !(dirt && DRa && DRa[i] > 0.3)) continue;
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        const xx = x + dx, zz = z + dz;
        if (xx < 0 || zz < 0 || xx >= N || zz >= N) continue;
        const v = Math.max(Math.abs(dx), Math.abs(dz)) <= 2 ? 2 : 1;
        if (beside[zz * N + xx] < v) beside[zz * N + xx] = v;
      }
    }
  }
  const g = new Float32Array(n).fill(Infinity), from = new Int32Array(n).fill(-1);
  const heap = new MinHeap(n * 4), hs = foot ? 1 : 0.3;
  const hcost = (i) => hs * Math.hypot((i % N) - b.x, ((i / N) | 0) - b.z);
  g[s] = 0; heap.push(s, hcost(s));
  const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];
  let found = false, guard = 0;
  while (heap.size && guard++ < Math.max(200000, n * 3) && heap.size < n * 4 - 8) {
    const c = heap.pop();
    if (c === goal) { found = true; break; }
    const cx = c % N, cz = (c / N) | 0;
    for (let k = 0; k < 8; k++) {
      const x = cx + DX[k], z = cz + DZ[k];
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      const j = z * N + x;
      if ((H[j] < sea && !DRY[j]) && LU[j] !== 3) continue; // (no road over open sea)
      const len = k < 4 ? 1 : 1.414;
      const grade = Math.abs(H[j] - H[c]) / len;
      // The lie of the land: gentle undulations in where a road finds it easiest to go
      const lie = foot || dirt
        ? (foot ? 1.6 : 0.8) * (0.6 * (1 + Math.sin(x * 0.41 + z * 0.17 + so) * Math.cos(z * 0.33 - x * 0.13 + so * 1.7)) + 0.4 * (1 + Math.sin(x * 0.12 - z * 0.1 + so * 0.6)))
        : 0.35 * (1 + Math.sin(x * 0.19 + z * 0.07) * Math.cos(z * 0.15 - x * 0.06));
      // (protected zones are kept wild: roads go round them unless there's truly no other way)
      let cost;
      if (dirt) {
        const lu = LU[j], built = lu === 1 || lu === 2 || lu === 4 || lu === 5 || lu === 6 || lu === 7 || lu === 11;
        cost = len * (1 + 18 * grade * grade + (D[j] > 0.1 ? 10 : 0) + lie + (built ? 8 : 0) + (zoneHas(world, j, Z.roads) ? 60 : 0) + (lu === 3 || (DRm && DRm[j] > 0.3) ? 0 : beside[j] * 0.6)) * (DRm && DRm[j] > 0.3 ? 0.3 : lu === 3 ? 0.5 : 1);
      } else if (!foot) {
        // (along a road already there: far cheaper than building a new one)
        const on = LU[j] === 3 && !(world.interstate && world.interstate[j]); // (an interstate is crossed, not driven along)
        cost = len * (1 + (on ? 4 : 14) * grade * grade + (D[j] > 0.1 && !on ? 6 : 0) + (on ? 0 : lie + beside[j] * 1.3) + (LU[j] === 16 || LU[j] === 17 ? 25 : 0) + (zoneHas(world, j, Z.roads) && !on ? 60 : 0)) * (on ? 0.3 : 1);
      } else cost = len * (1 + 14 * grade * grade + (D[j] > 0.1 ? 6 : 0) + lie - (LU[j] === 3 ? 0.6 : 0) + (zoneHas(world, j, Z.roads) ? 60 : 0)) * (FPm && FPm[j] ? 0.2 : 1);
      const ng = g[c] + cost;
      if (ng < g[j]) { g[j] = ng; from[j] = c; heap.push(j, ng + hcost(j)); }
    }
  }
  if (!found) return null;
  const path = [];
  for (let c = goal; c !== -1; c = from[c]) path.push({ x: c % N, z: (c / N) | 0 });
  return path.reverse();
}

/** Connect two towns with a road, routed over the land (none if the only way is over open sea). */
/**
 * An exploratory road: a track pushed out from the town into the deepest forest nearby, for timber
 * and game and new land. It cuts a strip of trees down along it, thins the forest either side, and
 * like any road lets the town spread out along it.
 */
function exploreForest(world, t) {
  const N = world.N, H = world.height, sea = seaOf(world), LU = world.landUse;
  const TD = world.treeDensity || world.vegetation;
  let best = null, bs = 0.55;
  for (let k = 0; k < 60; k++) {
    const a = Math.random() * Math.PI * 2, d = 15 + Math.random() * 25;
    const x = Math.round(t.x + Math.cos(a) * d), z = Math.round(t.z + Math.sin(a) * d);
    if (x < 3 || z < 3 || x > N - 4 || z > N - 4) continue;
    const i = z * N + x;
    if ((H[i] < sea + 0.5 && !DRY[i]) || LU[i] || zoneHas(world, i, Z.roads)) continue;
    // (deep forest: dense all round, and no road already near)
    let s = 0, c = 0, road = false;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const j = i + dz * N + dx;
      s += TD[j] * (world.vegetation[j] > 0.6 ? 1 : 0.3); c++;
      if (LU[j] === 3) road = true;
    }
    if (road) continue;
    const score = s / c + d * 0.004;
    if (score > bs) { bs = score; best = { x, z }; }
  }
  if (!best) return false;
  const path = routeRoad(world, t, best);
  if (!path || path.length < 4 || !affordRoad(world, [t], path, 0.6)) return false; // (only a town with road gangs to spare)
  buildRoad(world, path);
  // (felled along the track, thinned either side)
  for (const p of path) {
    const i = Math.round(p.z) * N + Math.round(p.x);
    for (const j of [i, i - 1, i + 1, i - N, i + N, i - 2, i + 2, i - 2 * N, i + 2 * N]) {
      if (j < 0 || j >= N * N || LU[j] === 3) continue;
      const near = j === i - 1 || j === i + 1 || j === i - N || j === i + N;
      world.vegetation[j] = Math.min(world.vegetation[j], near ? 0.35 : 0.6);
      if (world.treeDensity) world.treeDensity[j] *= near ? 0.3 : 0.7;
      if (near && world.forestAge) world.forestAge[j] = 0;
    }
  }
  t.trails = (t.trails || 0) + 1;
  world.dirty = true;
  return true;
}

/**
 * A road from town t toward a town in the next cell of the world grid (f, in this cell's
 * coordinates): routed to the border where the straight line between them crosses it, and left
 * there for the far side to continue (world.portalsOut).
 */
function crossBorderRoad(world, t, f) {
  const N = world.N, clamp = (v) => Math.max(2, Math.min(N - 3, Math.round(v)));
  let bx, bz;
  if (f.side === 'e' || f.side === 'w') {
    bx = f.side === 'e' ? N - 2 : 1; // (as near the edge as roads go)
    bz = clamp(t.z + ((f.gz - t.z) * (bx - t.x)) / (f.gx - t.x || 1));
  } else {
    bz = f.side === 's' ? N - 2 : 1;
    bx = clamp(t.x + ((f.gx - t.x) * (bz - t.z)) / (f.gz - t.z || 1));
  }
  const path = routeRoad(world, t, { x: bx, z: bz });
  if (!path || path.length < 2 || !affordRoad(world, [t], path)) return false;
  buildRoad(world, path);
  if (!world.portalsOut) world.portalsOut = [];
  world.portalsOut.push({ toCell: f.cell, side: f.side, pos: f.side === 'e' || f.side === 'w' ? bz : bx, fromId: t.id, toId: f.id });
  t.links.push(f.id);
  return true;
}

function linkTowns(world, a, b, must = false) {
  // (too far for the two of them to keep up: no road, for now)
  const spare = Math.max(0, (a.roadBudget ?? 60) - (a.roadLoad || 0)) + Math.max(0, (b.roadBudget ?? 60) - (b.roadLoad || 0));
  a.linkRest = 40;
  if (!must && spare < 4) return false;
  const path = routeRoad(world, a, b);
  if (!path || path.length < 2) { a.links.push(b.id); b.links.push(a.id); return false; }
  if (!affordRoad(world, [a, b], path)) {
    if (must) { a.links.push(b.id); b.links.push(a.id); layDirt(world, path); } // (a track, for a new village)
    return false;
  }
  a.links.push(b.id); b.links.push(a.id);
  buildRoad(world, path, `${b.name} Road`); // (named for where it goes)
  return true;
}

/**
 * Grow town t's land: `use` 2 (town) or 1 (farms), `count` cells, within radius R of its centre.
 * New town cells go next to its existing town or along roads; farms on the most fertile land.
 */
function expand(world, t, use, count, R, fields, NWexp = null, spread = 0) {
  const N = world.N, H = world.height, sea = seaOf(world), LU = world.landUse, OW = world.civOwner;
  const cands = [], NEAR = fields;
  const x0 = Math.max(2, Math.floor(t.x - R)), x1 = Math.min(N - 3, Math.ceil(t.x + R));
  const z0 = Math.max(2, Math.floor(t.z - R)), z1 = Math.min(N - 3, Math.ceil(t.z + R));
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const i = z * N + x;
    if (LU[i] !== 0 && !(use === 2 && LU[i] === 1 && OW[i] === t.num) && !(LU[i] === 10 && OW[i] === t.num && !t.woodShort)) continue; // (towns grow over their own fields, and plantations unless timber is short)
    if (zoneHas(world, i, use === 1 ? Z.fields : Z.towns)) continue; // (a protected or restricted area)
    if (use === 1 && isLimited(world, i)) continue; // (a limited-harvest zone is kept as woodland: never cleared for fields)
    if ((H[i] < sea + 0.8 && !DRY[i]) || world.water[i] > 0.1 || (world.ice && world.ice[i] > 0.05)) continue;
    const d = Math.hypot(x - t.x, z - t.z);
    if (d > R) continue;
    const slope = slopeAt(world, i);
    let score;
    if (use === 2) {
      // Next to town or road
      let adj = 0, road = 0;
      for (const j of [i - 1, i + 1, i - N, i + N]) { if (LU[j] === 2 && OW[j] === t.num) adj = 1; if (LU[j] === 3 && world.roadCond[j] > 0.4) road = 1; }
      if (!adj && !road) continue;
      if (slope > 0.4) continue; // (too steep to build on)
      // (a crowded town builds outward: suburbs along its roads and round its edge, not more infill)
      score = (1 - d / R) * (1 - 2 * spread) + road * (0.6 + 0.4 * spread) + adj * 0.3 - 2.2 * slope - 1.2 * floodRisk(world, i) + (NEAR && NEAR.fresh ? 0.25 * Math.min(1, NEAR.fresh[i] * 4) : 0); // (level ground first, and the river flats)
    } else {
      // Any land can be farmed if it can be watered and has a growing season: cleared (forest
      // too), flattened or terraced (up to fairly steep), and irrigated from water nearby
      // (too steep to farm as it lies; a town of some size cuts moderately steep ground into level
      // terraces first, at a cost)
      const lim = Math.tan((civParams.farmSlope * Math.PI) / 180);
      if (slope > lim && (t.pop < 150 || slope > Math.max(lim, 0.7))) continue;
      const T = world.temperature[i];
      const warm = Math.max(0, Math.min(1, (T - 2) / 8)) * Math.max(0, Math.min(1, (30 - T) / 6));
      if (warm < 0.2) continue;
      const src = NWexp ? NWexp[i] : -1;
      const canWater = src >= 0 && (H[src] >= sea || DRY[src]);
      const moist = Math.min(1, (world.soil ? world.soil[i] : 0.5) * 1.8);
      if (!canWater && moist < 0.45) continue;
      // (fresh or long-fallow ground is preferred: worn-out soil isn't worth clearing again yet)
      if (world.farmSoil[i] < 0.35) continue;
      score = warm * (canWater ? 0.9 : moist) * (0.4 + 0.6 * world.farmSoil[i]) - 0.35 * slope + 0.2 * (world.humus ? world.humus[i] : 0) - 0.5 * (d / R);
    }
    cands.push([score + Math.random() * 0.05, i]);
  }
  cands.sort((a, b) => b[0] - a[0]);
  // (the farmland cap: no more fields once the map's farmland reaches it)
  if (use === 1 && (civParams.farmCap ?? 100) < 100 && world.landCells) {
    const room = Math.floor((civParams.farmCap / 100) * world.landCells) - (world.farmCells || 0);
    count = Math.max(0, Math.min(count, room));
    world.farmCells = (world.farmCells || 0) + Math.min(count, cands.length);
  }
  for (let k = 0; k < Math.min(count, cands.length); k++) {
    const i = cands[k][1];
    if (use === 2) pave(world, i, t.num, 2);
    else {
      if (world.vegetation[i] > 0.6) (world._newFarms || (world._newFarms = [])).push(i); // (forest: may be cleared by fire)
      makeFarm(world, i, t.num);
    }
  }
}

/** How much of the land round town t (within 26 cells) could be built on: 0 (none) … 1 (all open, gentle ground). */
function townRoom(world, t) {
  const N = world.N, H = world.height, sea = seaOf(world), r = 26, OW = world.civOwner;
  let c = 0, ok = 0;
  for (let dz = -r; dz <= r; dz += 2) for (let dx = -r; dx <= r; dx += 2) {
    if (dx * dx + dz * dz > r * r) continue;
    c++;
    const x = t.x + dx, z = t.z + dz;
    if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue;
    const i = z * N + x;
    if ((H[i] < sea + 0.8 && !DRY[i]) || world.water[i] > 0.1 || (world.ice && world.ice[i] > 0.05) || zoneHas(world, i, Z.towns) || (OW[i] && OW[i] !== t.num)) continue;
    if (slopeAt(world, i) < 0.5) ok++;
  }
  return ok / c;
}

/**
 * The farmland cap (civParams.farmCap, % of the land): counts the map's land and farmland for the
 * towns' growth, and where there's more farmland than the cap allows (the cap was lowered), the
 * fields farthest from their towns are given up a few at a time (left fallow as old fields that go
 * back to the wild).
 */
function farmCapStep(world) {
  const N = world.N, n = N * N, H = world.height, LU = world.landUse, OW = world.civOwner, sea = seaOf(world);
  let land = 0, farms = 0;
  for (let i = 0; i < n; i++) { if ((H[i] >= sea || DRY[i])) land++; if (LU[i] === 1) farms++; }
  world.landCells = land; world.farmCells = farms;
  const cap = civParams.farmCap ?? 100;
  if (cap >= 100) return;
  const excess = farms - Math.floor((cap / 100) * land);
  if (excess <= 0) return;
  const at = {};
  for (const t of world.towns || []) at[t.num] = t;
  const far = [];
  for (let i = 0; i < n; i++) {
    if (LU[i] !== 1) continue;
    const t = at[OW[i]];
    far.push([t ? Math.hypot((i % N) - t.x, ((i / N) | 0) - t.z) : 1e9, i]);
  }
  far.sort((a, b) => b[0] - a[0]);
  const drop = Math.min(far.length, Math.max(20, Math.ceil(excess * 0.1)), excess);
  for (let k = 0; k < drop; k++) {
    const i = far[k][1];
    LU[i] = 0; OW[i] = 0; world.irrigated[i] = 0;
    markOldField(world, i);
  }
  world.farmCells = farms - drop;
}

/**
 * Grow town t's industrial area by `count` cells: on the water's edge nearest the town (a river,
 * lake or the coast), spreading along the shore and inland from it as one solid paved block.
 */
function buildIndustry(world, t, count, NW) {
  const N = world.N, H = world.height, sea = seaOf(world), LU = world.landUse, OW = world.civOwner;
  const R = 26;
  const cands = [];
  const x0 = Math.max(2, t.x - R), x1 = Math.min(N - 3, t.x + R), z0 = Math.max(2, t.z - R), z1 = Math.min(N - 3, t.z + R);
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const i = z * N + x;
    if ((LU[i] !== 0 && LU[i] !== 1) || (H[i] < sea + 0.5 && !DRY[i]) || world.water[i] > 0.1 || zoneHas(world, i, Z.towns)) continue;
    const d = Math.hypot(x - t.x, z - t.z);
    if (d > R || slopeAt(world, i) > 0.5) continue;
    let ind = 0, shore = 0;
    for (const j of [i - 1, i + 1, i - N, i + N]) {
      if (LU[j] === 4 && OW[j] === t.num) ind = 1;
      if ((H[j] < sea && !DRY[j]) || world.water[j] > 0.1) shore = 1;
    }
    const src = NW[i];
    const waterDist = src >= 0 ? Math.hypot((src % N) - x, ((src / N) | 0) - z) : 99;
    const hasInd = t.industry > 0;
    if (hasInd && !ind) continue; // (one solid block)
    if (!hasInd && waterDist > 2) continue; // (it starts on the water's edge)
    cands.push([(ind ? 2 : 0) + shore * 0.8 - waterDist * 0.15 - d / R + Math.random() * 0.05, i]);
  }
  cands.sort((a, b) => b[0] - a[0]);
  for (let k = 0; k < Math.min(count, cands.length); k++) {
    const i = cands[k][1];
    pave(world, i, t.num, 4);
    t.industry = (t.industry || 0) + 1;
  }
}

/**
 * Turn cell i into farmland: clear it (trees and all), flatten it, or on a slope cut it into
 * terraces (level steps), and make it a field (the Farmland biome).
 */
/**
 * How steep a field's own surface is: along each axis the gentler side, so a level terrace step
 * counts as flat even though the riser beside it is steep.
 */
function fieldSlope(world, i) {
  const N = world.N, H = world.height, x = i % N, z = (i / N) | 0;
  if (x < 1 || z < 1 || x > N - 2 || z > N - 2) return 0;
  const gx = Math.min(Math.abs(H[i + 1] - H[i]), Math.abs(H[i] - H[i - 1]));
  const gz = Math.min(Math.abs(H[i + N] - H[i]), Math.abs(H[i] - H[i - N]));
  return Math.hypot(gx, gz);
}

function makeFarm(world, i, owner) {
  const N = world.N, H = world.height, x = i % N, z = (i / N) | 0;
  world.vegetation[i] = Math.min(world.vegetation[i], 0.3);
  world.forestAge[i] = 0;
  if (x > 0 && z > 0 && x < N - 1 && z < N - 1) {
    const slope = slopeAt(world, i);
    if (slope < Math.min(0.25, Math.tan((civParams.farmSlope * Math.PI) / 180))) H[i] += ((H[i - 1] + H[i + 1] + H[i - N] + H[i + N]) * 0.25 - H[i]) * 0.6; // (levelled)
    else { H[i] += (Math.round(H[i] / 0.6) * 0.6 - H[i]) * 0.85; if (world.terraform) world.terraform[i] = 1; } // (terraced: a level step)
    world.prevHeight[i] = H[i];
  }
  world.landUse[i] = 1;
  world.civOwner[i] = owner;
}

/**
 * The Harbour tool: build a harbour at the shore nearest (x, z) for the nearest town (within 40
 * cells); a town that already has one moves it there (the old one becomes town). On the sea it gets
 * a fishing fleet; on a river or lake, a landing for trade without one. Returns the town, or a
 * string saying why not.
 */
export function placeHarbor(world, x, z) {
  ensureCiv(world);
  const N = world.N, H = world.height, sea = seaOf(world), LU = world.landUse;
  const t = townNear(world, x, z, 40);
  if (!t) return 'no town within about 40 cells to run it: settle one first';
  let best = -1, bd = 7;
  for (let zz = Math.max(1, Math.round(z) - 6); zz <= Math.min(N - 2, Math.round(z) + 6); zz++) for (let xx = Math.max(1, Math.round(x) - 6); xx <= Math.min(N - 2, Math.round(x) + 6); xx++) {
    const i = zz * N + xx;
    if ((H[i] < sea && !DRY[i]) || world.water[i] > 0.2 || (LU[i] !== 0 && LU[i] !== 1 && LU[i] !== 2 && LU[i] !== 6) || world.channel[i]) continue;
    let shore = false;
    for (const j of [i - 1, i + 1, i - N, i + N]) if ((H[j] < sea && !DRY[j]) || (world.water[j] > 0.5 && !world.channel[j])) shore = true;
    if (!shore) continue;
    const d = Math.hypot(xx - x, zz - z);
    if (d < bd) { bd = d; best = i; }
  }
  if (best < 0) return 'no shore there: click on the land at the edge of the sea, a lake or a big river';
  if (t.harbor !== undefined && LU[t.harbor] === 5) LU[t.harbor] = 2; // (the old harbour is built over)
  pave(world, best, t.num, 5);
  t.harbor = best;
  t.harborLake = (H[best - 1] >= sea || DRY[best - 1]) && (H[best + 1] >= sea || DRY[best + 1]) && (H[best - N] >= sea || DRY[best - N]) && (H[best + N] >= sea || DRY[best + N]);
  t.moleDir = undefined; t.mole = 0; // (a new breakwater from here)
  world.dirty = true;
  return t;
}

/**
 * The Plantation brush: cells around (x, z) become timber plantation for the nearest town (within
 * 80 cells), planted with saplings: open land, and that town's own fields. Painted cells join a
 * plantation of that town nearby (or start a new one), and are felled and regrown with it. With
 * `remove`, plantation under the brush goes back to the wild. Returns the town, null, or a reason.
 */
export function paintPlantation(world, x, z, radius, remove) {
  ensureCiv(world);
  const N = world.N, LU = world.landUse, OW = world.civOwner, H = world.height, sea = seaOf(world);
  const cells = [];
  const r = Math.max(1, radius);
  for (let dz = -Math.ceil(r); dz <= Math.ceil(r); dz++) for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
    if (dx * dx + dz * dz > r * r) continue;
    const xx = Math.round(x) + dx, zz = Math.round(z) + dz;
    if (xx < 2 || zz < 2 || xx > N - 3 || zz > N - 3) continue;
    cells.push(zz * N + xx);
  }
  if (remove) {
    for (const i of cells) if (LU[i] === 10) { LU[i] = 0; OW[i] = 0; }
    world.dirty = true;
    return null;
  }
  const t = townNear(world, x, z, 80);
  if (!t) return 'no town within about 80 cells to plant and fell it: settle one first';
  if (!t.plantations) t.plantations = [];
  let pl = t.plantations.find((p) => p.painted && Math.hypot(p.x - x, p.z - z) < 20);
  if (!pl) { pl = { x: Math.round(x), z: Math.round(z), cells: [], alive: 0, painted: true }; t.plantations.push(pl); }
  const have = new Set(pl.cells);
  for (const i of cells) {
    const ownField = LU[i] === 1 && OW[i] === t.num;
    if (!(LU[i] === 0 || ownField || (LU[i] === 10 && OW[i] !== t.num)) || (H[i] < sea + 0.3 && !DRY[i]) || world.water[i] > 0.2 || isProtected(world, i)) continue;
    LU[i] = 10; OW[i] = t.num; world.irrigated[i] = 0;
    if (world.vegetation[i] < 0.35) world.vegetation[i] = 0.35; // (saplings)
    if (ownField) { if (!world.plantedField) world.plantedField = new Uint8Array(N * N); world.plantedField[i] = 1; } // (ploughed field: planted out with nursery stock)
    if (!have.has(i)) { pl.cells.push(i); have.add(i); }
  }
  pl.alive = pl.cells.length;
  world.dirty = true;
  return t;
}

/**
 * Footpaths: tracks you draw across the land (the Footpath tool), following the lie of the land like
 * a road but not built: no grading, no paving, and no upkeep (they never wear out or need repair).
 * Feet keep the ground a little worn along them. world.footpaths = [{ id, name, pts }]; the cells
 * they cross are marked in world.footpath (for drawing).
 */
export function addFootpath(world, a, b, join = true, smooth = false) {
  ensureCiv(world);
  const N = world.N;
  if (!world.footpaths) world.footpaths = [];
  let pts = routeRoad(world, a, b, true);
  // (a trail the towns lay: its stair-steps and square corners rounded off into easy curves)
  if (smooth && pts && pts.length > 4) pts = smoothPath(pts, world);
  if (!pts || pts.length < 2) {
    const len = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
    pts = [];
    for (let k = 0; k <= len; k++) pts.push({ x: Math.round(a.x + ((b.x - a.x) * k) / len), z: Math.round(a.z + ((b.z - a.z) * k) / len) });
  }
  pts = pts.map((p) => ({ x: Math.round(p.x), z: Math.round(p.z) }));
  // Starting at the end (or the start) of a footpath carries that footpath on: one continuous path,
  // laid a stretch at a time
  let joined = null, atEnd = true, bd = 4;
  if (join) for (const fp of world.footpaths) {
    if (!fp.pts || !fp.pts.length) continue;
    const e = fp.pts[fp.pts.length - 1], s0 = fp.pts[0];
    const de = Math.hypot(e.x - a.x, e.z - a.z), ds = Math.hypot(s0.x - a.x, s0.z - a.z);
    if (de < bd) { bd = de; joined = fp; atEnd = true; }
    if (ds < bd) { bd = ds; joined = fp; atEnd = false; }
  }
  if (joined) {
    if (atEnd) joined.pts.push(...pts.slice(1));
    else joined.pts.unshift(...pts.slice(1).reverse());
    markFootpaths(world);
    return joined;
  }
  const used = new Set(world.footpaths.map((p) => p.num));
  let num = 1;
  while (used.has(num)) num++;
  const fp = { id: 'f' + Math.random().toString(36).slice(2, 8), num, name: `Footpath ${num}`, pts };
  world.footpaths.push(fp);
  markFootpaths(world);
  return fp;
}

/** A routed path's cells, rounded off: each point moved to the average of those around it, then the cells along it again. */
function smoothPath(pts, world, win = 3) {
  const N = world.N, H = world.height, sea = seaOf(world), avg = [];
  for (let k = 0; k < pts.length; k++) {
    if (k === 0 || k === pts.length - 1) { avg.push({ x: pts[k].x, z: pts[k].z }); continue; }
    let sx = 0, sz = 0, c = 0;
    for (let d = -win; d <= win; d++) { const q = pts[Math.max(0, Math.min(pts.length - 1, k + d))]; sx += q.x; sz += q.z; c++; }
    avg.push({ x: sx / c, z: sz / c });
  }
  const out = [];
  for (let k = 0; k < avg.length - 1; k++) {
    const a = avg[k], b = avg[k + 1], L = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 2));
    for (let j = 0; j <= L; j++) {
      const x = Math.round(a.x + ((b.x - a.x) * j) / L), z = Math.round(a.z + ((b.z - a.z) * j) / L);
      const last = out[out.length - 1];
      if (last && last.x === x && last.z === z) continue;
      // (rounding a corner mustn't put it in the water: there it keeps to the routed way)
      if ((H[z * N + x] < sea && !DRY[z * N + x]) || world.water[z * N + x] > 0.3) return pts;
      out.push({ x, z });
    }
  }
  return out;
}

/**
 * Cut out the stretches of footpath within `r` cells of the line a–b (Footpath tool, Shift-drag):
 * only the part dragged across goes; what's left on either side stays as footpaths of their own (the
 * first keeps the name, the others are numbered after it). Returns how many stretches were cut.
 */
export function removeFootpathsNear(world, a, b, r = 2) {
  const dist = (p) => {
    const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / L));
    return Math.hypot(p.x - (a.x + t * dx), p.z - (a.z + t * dz));
  };
  const out = [];
  let cut = 0;
  const used = new Set((world.footpaths || []).map((p) => p.num));
  for (const fp of world.footpaths || []) {
    if (!fp.pts.some((p) => dist(p) <= r)) { out.push(fp); continue; }
    cut++;
    const runs = [];
    let run = [];
    for (const p of fp.pts) {
      if (dist(p) <= r) { if (run.length) runs.push(run); run = []; } else run.push(p);
    }
    if (run.length) runs.push(run);
    const keep = runs.filter((rn) => rn.length >= 3);
    keep.forEach((pts, k) => {
      if (k === 0) { out.push({ ...fp, pts }); return; }
      let num = 1;
      while (used.has(num)) num++;
      used.add(num);
      out.push({ ...fp, id: 'f' + Math.random().toString(36).slice(2, 8), num, name: `${fp.name} (${k + 1})`, pts });
    });
  }
  world.footpaths = out;
  markFootpaths(world);
  return cut;
}

/** Mark the cells the footpaths cross (world.footpath) and wear the ground along them a little. */
/** Share of the ground within r cells of (x, z) that is footpath. */
function pathDensity(world, x, z, r = 10) {
  const N = world.N, FP = world.footpath;
  if (!FP) return 0;
  let on = 0, all = 0;
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (dx * dx + dz * dz > r * r) continue;
    const xx = Math.round(x + dx), zz = Math.round(z + dz);
    if (xx < 0 || zz < 0 || xx >= N || zz >= N) continue;
    all++; if (FP[zz * N + xx]) on++;
  }
  return all ? on / all : 0;
}
const CROWDED = 0.07; // (paths on more than this share of the ground around: no new trail there)

/**
 * Where a new trail out to (dest) starts: from the nearest point of the footpaths already there when
 * that's much nearer than (from), so trails branch off the network rather than each running all the
 * way out from town alongside the others.
 */
function trailStart(world, dest, from) {
  let best = from, bd = Math.hypot(from.x - dest.x, from.z - dest.z) * 0.7;
  for (const fp of world.footpaths || []) for (const p of fp.pts || []) {
    const d = Math.hypot(p.x - dest.x, p.z - dest.z);
    if (d < bd) { bd = d; best = { x: p.x, z: p.z }; }
  }
  return best;
}

/**
 * Thin out trails where the towns have laid too many: wherever footpaths cover more than about a
 * sixth of the ground around, the newest town-made trails through there are taken up (and grow
 * over) until it's thin enough. Paths you drew are never touched, and a park keeps at least one trail.
 */
export function thinFootpaths(world) {
  const fps = world.footpaths || [];
  if (fps.length < 4 || !world.footpath) return 0;
  const N = world.N;
  let removed = 0;
  for (let round = 0; round < 12; round++) {
    const dens = boxBlur(Float32Array.from(world.footpath), N, 7);
    let victim = null;
    for (let k = fps.length - 1; k >= 0 && !victim; k--) {
      const f = fps[k];
      if (!f.park && !f.spot) continue; // (only the towns' own trails)
      if (f.park) {
        const site = (world.parkSites || []).find((p) => p.id === f.park);
        const others = fps.filter((g) => g !== f && g.park === f.park).length;
        if (site && others === 0) continue; // (a park's only trail stays)
      }
      let sum = 0, c = 0;
      for (const p of f.pts) { if (p.x >= 0 && p.z >= 0 && p.x < N && p.z < N) { sum += dens[p.z * N + p.x]; c++; } }
      if (c && sum / c > 0.16) victim = f;
    }
    if (!victim) break;
    const i = fps.indexOf(victim);
    fps.splice(i, 1);
    for (const site of world.parkSites || []) if (site.trails) site.trails = site.trails.filter((id) => id !== victim.id);
    markFootpaths(world);
    removed++;
  }
  return removed;
}

/**
 * Trails buried by the land itself go: a stretch under lava, thick fresh ash, a unit or more of new
 * ground (pyroclastic deposits, a lahar or landslide fan, a new flow of rock) or the sea is gone; what's
 * left either side carries on as trails of its own if they're long enough. Each trail remembers the
 * height of the ground along it (fp.h) to tell.
 */
/**
 * Roads buried by the land itself are gone too: a stretch under lava, thick fresh ash, or a unit or
 * more of new ground (pyroclastic deposits, a lahar or landslide fan, new rock) stops being road,
 * interstates and bridges included; the towns may lay a new one. world.roadH keeps each road cell's
 * ground height to tell (following the ground down as it wears, not up).
 */
/**
 * Closed stretches of interstate (under ash, lava or slide debris, or washed out under a lake, a flood or the sea: buryRoads) are rebuilt by the
 * state, towns or none, a little at a time: the crews wait for lava to cool, then clear the ash off
 * the road and its verges, dig the carriageway back down (or fill it back up) to its old grade and
 * repave it. A few years for a long stretch.
 */
function interstateRepair(world) {
  interstateSettle(world);
  const D = world.istDamage, IST = world.interstate;
  if (!D || !IST) return;
  const N = world.N, n = N * N, H = world.height, IH = world.istH, L = world.lava, A = world.ashFall;
  let left = 0, fixed = 0;
  for (let i = 0; i < n; i++) {
    if (!D[i]) continue;
    if (!IST[i]) { D[i] = 0; continue; }
    if ((L && L[i] > 0.02) || Math.random() > 0.05) { left++; continue; }
    // Under water the crews wait for it to go down; if it's there to stay (about two years), the road
    // is carried over it on a bridge instead
    if (world.water[i] > 0.15 || (H[i] < seaOf(world) && !DRY[i])) {
      if (!(world.istWet && world.istWet[i] > 60)) { left++; continue; }
      D[i] = 0; fixed++; world.istWet[i] = 0;
      world.bridge[i] = 1; world.paved[i] = 1; if (world.roadCond) world.roadCond[i] = 1; if (world.roadCore) world.roadCore[i] = 1;
      continue;
    }
    D[i] = 0; fixed++;
    if (A) for (const j of [i, i - 1, i + 1, i - N, i + N]) if (j >= 0 && j < n) A[j] = 0;
    // (rebuilt on the ground as it is now, not its old grade: where a blast or a crater took the
    // land down round it, putting it back up would leave the road standing on a wall)
    const g = istGround(world, i);
    if (g !== null) { H[i] = g; world.prevHeight[i] = g; if (IH) IH[i] = g; }
    if (world.roadH) world.roadH[i] = H[i];
    world.paved[i] = 1; if (world.roadCond) world.roadCond[i] = 1; if (world.roadCore) world.roadCore[i] = 1;
    world.vegetation[i] = 0; world.water[i] = 0;
  }
  if (world._istNew && !world.istClosedNews) { world.istClosedNews = true; world.civNews = world._istFlood ? 'Interstate closed: flooded sections washed out' : 'Interstate closed: buried sections are under reconstruction'; }
  world._istFlood = false;
  if (!left) { if (world.istClosedNews) world.civNews = 'Interstate reopened'; world.istClosedNews = false; world.istDamage = null; }
  world._istNew = false;
  if (fixed) world.dirty = true;
}

/** The ground an interstate cell sits on: the mean of the land beside it (not road) within 2 cells, kept above the sea. */
function istGround(world, i) {
  const N = world.N, H = world.height, IST = world.interstate, x = i % N, z = (i / N) | 0, sea = seaOf(world);
  let s = 0, c = 0;
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    const xx = x + dx, zz = z + dz;
    if (xx < 0 || zz < 0 || xx >= N || zz >= N) continue;
    const j = zz * N + xx;
    if (IST[j]) continue;
    s += H[j]; c++;
  }
  if (!c) return null;
  return Math.max(s / c, sea > -1e8 ? sea + 1.2 : -Infinity);
}

/**
 * An interstate doesn't stand on a wall: where the land beside it has been taken down (a blast, a
 * crater, a lahar's ravine) so that the road stands more than 1.5 above it on both sides, the road
 * is regraded down onto it, a step at a time (its embankment above the sea is kept).
 */
function interstateSettle(world) {
  const IST = world.interstate;
  if (!IST) return;
  const N = world.N, n = N * N, H = world.height, IH = world.istH;
  let moved = 0;
  for (let i = 0; i < n; i++) {
    if (!IST[i] || (world.bridge && world.bridge[i])) continue;
    const g = istGround(world, i);
    if (g === null || H[i] - g <= 1.5) continue;
    H[i] = g + (H[i] - g) * 0.3; world.prevHeight[i] = H[i];
    if (IH) IH[i] = H[i];
    if (world.roadH) world.roadH[i] = H[i];
    moved++;
  }
  // (and the road kept even along its length: no cell left far above both its road neighbours)
  if (moved) for (let pass = 0; pass < 2; pass++) for (let i = N; i < n - N; i++) {
    if (!IST[i] || (world.bridge && world.bridge[i])) continue;
    let lo = Infinity, cnt = 0, sum = 0;
    for (const j of [i - 1, i + 1, i - N, i + N, i - N - 1, i - N + 1, i + N - 1, i + N + 1]) if (IST[j]) { sum += H[j]; cnt++; lo = Math.min(lo, H[j]); }
    if (cnt >= 2 && H[i] - sum / cnt > 0.6) { H[i] = sum / cnt + 0.3; world.prevHeight[i] = H[i]; if (IH) IH[i] = H[i]; }
  }
  if (moved) world.dirty = true;
}

function buryRoads(world) {
  const LU = world.landUse;
  if (!LU) return;
  const N = world.N, n = N * N, H = world.height, L = world.lava, A = world.ashFall;
  if (!world.roadH || world.roadH.length !== n) world.roadH = new Float32Array(n).fill(NaN);
  const RH = world.roadH, IST = world.interstate;
  let gone = 0;
  for (let i = 0; i < n; i++) {
    if (LU[i] !== 3) { if (RH[i] === RH[i]) RH[i] = NaN; continue; }
    if (!(RH[i] === RH[i])) { RH[i] = H[i]; continue; } // (first seen: its ground height now)
    if (H[i] < RH[i]) RH[i] = H[i];
    // (an interstate isn't abandoned: ash, lava or debris on it closes it until the state's crews
    // have cleared and rebuilt it, interstateRepair)
    if (IST && IST[i]) {
      const IH = world.istH, g = IH && IH[i] === IH[i] ? IH[i] : RH[i];
      // (or under water: a lake that rose over it, a flood, or the sea, for more than a few steps)
      if (!world.istWet || world.istWet.length !== n) world.istWet = new Uint8Array(n);
      const under = !(world.bridge && world.bridge[i]) && (world.water[i] > 0.3 || (H[i] < seaOf(world) && !DRY[i]));
      world.istWet[i] = under ? Math.min(250, world.istWet[i] + 1) : Math.max(0, world.istWet[i] - 2);
      if (under && world.istWet[i] === 4) { world._istFlood = true; H[i] -= 0.15; world.prevHeight[i] = H[i]; if (IH) IH[i] = Math.min(IH[i], H[i]); } // (the roadbed washed out)
      if ((L && L[i] > 0.05) || (A && A[i] > 0.12) || H[i] - g > 0.4 || (under && world.istWet[i] >= 4)) {
        if (!world.istDamage || world.istDamage.length !== n) world.istDamage = new Uint8Array(n);
        if (!world.istDamage[i]) { world.istDamage[i] = 1; world.paved[i] = 0.3; if (world.roadCond) world.roadCond[i] = 0; gone++; world._istNew = true; }
      }
      continue;
    }
    if ((L && L[i] > 0.05) || (A && A[i] > 0.45) || H[i] - RH[i] > 1) {
      LU[i] = world.channel && world.channel[i] ? (world.channel[i] === 1 ? 8 : 9) : 0;
      world.paved[i] = 0; if (world.roadCond) world.roadCond[i] = 0; if (world.roadCore) world.roadCore[i] = 0;
      if (world.bridge) world.bridge[i] = 0; if (IST) IST[i] = 0; if (world.civOwner) world.civOwner[i] = 0;
      RH[i] = NaN; gone++;
    }
  }
  if (gone) world.dirty = true;
  return gone;
}

function buryFootpaths(world) {
  const N = world.N, H = world.height, sea = seaOf(world), L = world.lava, A = world.ashFall;
  const out = [];
  let changed = false;
  for (const fp of world.footpaths) {
    if (!fp.pts || fp.pts.length < 2) continue;
    if (!fp.h || fp.h.length !== fp.pts.length) fp.h = fp.pts.map((p) => +H[Math.max(0, Math.min(N - 1, p.z)) * N + Math.max(0, Math.min(N - 1, p.x))].toFixed(2));
    const buried = fp.pts.map((p, k) => {
      const i = Math.max(0, Math.min(N - 1, p.z)) * N + Math.max(0, Math.min(N - 1, p.x));
      return (L && L[i] > 0.05) || (A && A[i] > 0.45) || H[i] - fp.h[k] > 1 || (H[i] < sea && !DRY[i]);
    });
    if (!buried.some(Boolean)) { out.push(fp); continue; }
    changed = true;
    // (the stretches still above ground, each a trail of its own if 4 points or more)
    let run = [], runH = [], first = true;
    const flush = () => {
      if (run.length >= 4) {
        const piece = first ? fp : { ...fp, id: 'f' + Math.random().toString(36).slice(2, 8), num: fp.num };
        piece.pts = run; piece.h = runH; first = false;
        out.push(piece);
      }
      run = []; runH = [];
    };
    fp.pts.forEach((p, k) => { if (buried[k]) flush(); else { run.push(p); runH.push(fp.h[k]); } });
    flush();
  }
  if (changed) { world.footpaths = out; world.footpathsChanged = true; }
}

export function markFootpaths(world) {
  const N = world.N, n = N * N;
  if (!world.footpath || world.footpath.length !== n) world.footpath = new Uint8Array(n);
  world.footpath.fill(0);
  // (a footpath with no ground left to it, e.g. from an old level, is dropped)
  if (world.footpaths && world.footpaths.some((fp) => !fp.pts || fp.pts.length < 2)) world.footpaths = world.footpaths.filter((fp) => fp.pts && fp.pts.length >= 2);
  const tread = (x, z, walk = true) => {
    if (x < 0 || z < 0 || x >= N || z >= N) return;
    const i = z * N + x;
    world.footpath[i] = 1;
    if (walk) world.vegetation[i] = Math.min(world.vegetation[i], 0.4); // (trodden: no trees on the path itself)
  };
  for (const fp of world.footpaths || []) for (let k = 0; k < fp.pts.length; k++) {
    const p = fp.pts[k];
    // (a trail no one walks any more is still there for a while, but plants grow back over it)
    const walk = !(fp.idle > 0);
    tread(p.x, p.z, walk);
    // (a diagonal step: the corner between is trodden too, so the trail is continuous)
    const q = fp.pts[k + 1];
    if (q && q.x !== p.x && q.z !== p.z) tread(q.x, p.z, walk);
  }
  world.dirty = true;
}

/**
 * The Harvest tool: clear-fell the plantation at (x, z) now, whether or not its trees are grown. It
 * counts as the town's felling: the timber goes to the town, the soil is worn (nutrients and depth),
 * the plot is replanted with saplings at once, and it takes its turn in the town's rotation.
 * Returns { town, plot, cells, grown } or a string saying why not.
 */
export function harvestPlantationAt(world, x, z) {
  const N = world.N, LU = world.landUse, OW = world.civOwner;
  let i = Math.round(z) * N + Math.round(x);
  // (the click may land just beside it: the nearest plantation cell within 3)
  if (LU[i] !== 10) {
    let bd = 4;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const j = (Math.round(z) + dz) * N + Math.round(x) + dx, d = Math.hypot(dx, dz);
      if (j >= 0 && j < N * N && LU[j] === 10 && d < bd) { bd = d; i = j; }
    }
  }
  if (LU[i] !== 10) return 'click on a timber plantation';
  const t = (world.towns || []).find((u) => u.num === OW[i]);
  const pl = t && (t.plantations || []).find((p) => p.cells.includes(i));
  if (!pl) return 'that plantation has no town working it';
  const V = world.vegetation, TD = world.treeDensity, FS = world.farmSoil, HU = world.humus;
  let cells = 0, grown = 0;
  for (const j of pl.cells) {
    if (LU[j] !== 10 || OW[j] !== t.num) continue;
    cells++;
    if (V[j] > 0.82) grown++;
    const yieldWood = V[j] * (civParams.invasive || !world.invasive ? 1 : 1 - world.invasive[j]); // (wild pine in a native plantation: no timber)
    world.woodCut = (world.woodCut || 0) + yieldWood;
    t.woodStock = (t.woodStock ?? 40) + yieldWood;
    V[j] = world.plantedField && world.plantedField[j] ? 0.3 : 0.2; // (felled, and replanted with saplings)
    if (TD) TD[j] *= 0.08;
    world.forestAge[j] = 0;
    if (world.soil) world.soil[j] *= 0.92;
    if (FS) FS[j] = Math.max(0, FS[j] - 0.18);
    if (HU) HU[j] *= 0.7;
  }
  t.timberCut = (t.timberCut || 0) + cells;
  t.fellCount = (t.fellCount || 0) + 1;
  pl.lastFell = t.fellCount; pl.felled = (pl.felled || 0) + 1; pl.resting = false;
  t.lastPlot = pl.id;
  world.dirty = true;
  return { town: t, plot: pl, cells, grown };
}

/** Shift with the Harbour tool: close the harbour nearest (x, z) (within 8 cells). */
export function removeHarborNear(world, x, z) {
  const N = world.N;
  let best = null, bd = 8;
  for (const t of world.towns || []) {
    if (t.harbor === undefined) continue;
    const d = Math.hypot((t.harbor % N) - x, ((t.harbor / N) | 0) - z);
    if (d < bd) { bd = d; best = t; }
  }
  if (!best) return null;
  world.landUse[best.harbor] = 2;
  best.harbor = undefined; best.boats = 0; best.harborLake = false; best.moleDir = undefined; best.mole = 0;
  world.dirty = true;
  return best;
}

/** Town at (or nearest to) cell i within r cells, or null. */
export function townNear(world, x, z, r = 10) {
  let best = null, bd = r;
  for (const t of world.towns || []) { const d = Math.hypot(t.x - x, t.z - z); if (d < bd) { bd = d; best = t; } }
  return best;
}

/**
 * Town parks: a town of a few hundred people sets aside areas (10–18 cells across) of wild land near
 * it, with nothing built or farmed in them, and lays a trail out to each from the town and round it
 * in a loop. Parks protect only what is hard to find, and each kind has its own restrictions (all of
 * them: no timber, no fields, no new towns and no roads; footpaths are still allowed):
 *   • Old Growth Reserve, around the oldest stands (older than 0.8, worth less where old forest is
 *     common on the map; at a timber plantation's edge older than 0.72 will do, and it counts for
 *     more, so the old growth beside plantations is kept from the next felling): strictest, also no
 *     fires, no hunting and no earthworks
 *   • a Grove (Fir Grove, Cedar Grove…) of a tree under 8% of the map's forest that makes up much of
 *     the trees there: also no hunting
 *   • a Preserve (Wetland Preserve, Tundra Preserve…) of a wild biome under 6% of the map's land:
 *     also no earthworks
 *   • a Refuge (Deer Refuge…) where an animal lives far more thickly than across the map: also no
 *     hunting, no earthworks
 *   • Last Woods, forest where little is left within 20 cells: also no fires, no earthworks
 *   • a Beach park (Beach, Pebble Beach, Black Beach) on a stretch of unbuilt sand, shingle or
 *     basalt beach and the land behind it: also no earthworks (no quays, breakwaters or dumped spoil)
 *   • Commons, only for a town over ten years old with next to no wild forest left within 20 cells:
 *     a block of its own fields taken out of farming and left to go back to the wild; no fires, no
 *     hunting
 * Wilderness Areas are made apart from these (wildernessStep).
 * Where there is nothing rare near a town, it makes no park. (Woods and Game Woods, for ordinary
 * forest, are no longer made; ones already on a map stay.) Bigger towns keep adding parks (about
 * one more for every 1,500 people). A new park next to an existing one (its edge within a few cells)
 * joins it into one larger park (the outline around both, the restrictions of both, its trail
 * linked in). New and grown parks wait in world.newParks for the app to add or reshape them as
 * drawn polygons (Drawings list, where their restrictions can be changed); world.parkSites
 * remembers each park.
 */
export const PARK_TYPES = {
  old: { label: 'Old Growth Reserve', restrict: ['timber', 'fields', 'towns', 'roads', 'fires', 'hunting', 'earthworks'] },
  grove: { label: 'Grove', restrict: ['timber', 'fields', 'towns', 'roads', 'hunting'] },
  woods: { label: 'Woods', restrict: ['timber', 'fields', 'towns', 'roads'] },
  game: { label: 'Game Woods', restrict: ['timber', 'fields', 'towns', 'roads', 'earthworks'] },
  refuge: { label: 'Refuge', restrict: ['timber', 'fields', 'towns', 'roads', 'hunting', 'earthworks'] },
  commons: { label: 'Commons', restrict: ['timber', 'fields', 'towns', 'roads', 'fires', 'hunting'] },
  biome: { label: 'Preserve', restrict: ['timber', 'fields', 'towns', 'roads', 'earthworks'] },
  national: { label: 'National Forest', restrict: ['timber', 'fields', 'towns', 'roads', 'earthworks', 'fires'] },
  beach: { label: 'Beach', restrict: ['timber', 'fields', 'towns', 'roads', 'earthworks'] },
  remnant: { label: 'Last Woods', restrict: ['timber', 'fields', 'towns', 'roads', 'fires', 'earthworks'] },
  wilderness: { label: 'Wilderness', restrict: ['timber', 'fields', 'towns', 'roads', 'fires', 'earthworks'] },
};
// (the wild biomes a Preserve can be made for)
const WILD_BIOMES = new Set([...FOREST_TYPES.map((f) => f.id), 'wetland', 'grassland', 'shrubland', 'tundra', 'mangrove', 'dunes', 'mesa', 'badlands', 'desert', 'saltMarsh', 'coastHeath', 'coastPrairie', 'coastScrub', 'maritimeForest', 'fogForest', 'fogDesert']);
let biomeMean = {};
function slopeAtCell(world, i) {
  const N = world.N, H = world.height, x = i % N, z = (i / N) | 0;
  const gx = (H[x < N - 1 ? i + 1 : i] - H[x > 0 ? i - 1 : i]) * 0.5, gz = (H[z < N - 1 ? i + N : i] - H[z > 0 ? i - N : i]) * 0.5;
  return Math.sqrt(gx * gx + gz * gz);
}
/** A wild biome covering most of the ground around cell i that is rare on the map: [id, how rare] or null. */
function rareBiomeAt(world, i) {
  const N = world.N, cnt = {};
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    const j = i + dz * N + dx, b = classifyBiome(world, j, slopeAtCell(world, j));
    cnt[b] = (cnt[b] || 0) + 1;
  }
  let id = null, c = 0;
  for (const [b, k] of Object.entries(cnt)) if (k > c) { c = k; id = b; }
  // (only a biome that's hard to find: under 6% of the map's land)
  const m = biomeMean[id] || 0;
  if (c < 15 || !WILD_BIOMES.has(id) || m >= 0.06) return null;
  return [id, Math.min(1, 0.03 / (m + 0.005)) * 0.9];
}
/** Share of the land within 20 cells of (x, z) that is wild forest. */
function localForest(world, x, z) {
  const N = world.N, V = world.vegetation, LU = world.landUse, H = world.height, sea = seaOf(world);
  let f = 0, c = 0;
  for (let dz = -20; dz <= 20; dz += 3) for (let dx = -20; dx <= 20; dx += 3) {
    if (dx * dx + dz * dz > 400) continue;
    const xx = x + dx, zz = z + dz;
    if (xx < 0 || zz < 0 || xx >= N || zz >= N) continue;
    const j = zz * N + xx;
    if ((H[j] < sea && !DRY[j])) continue;
    c++;
    if (V[j] > 0.6 && !LU[j]) f++;
  }
  return c ? f / c : 1;
}
let rarity = null, rarityAt = -99, rarityCalls = 0;
function speciesRarity(world) {
  // (each species' share of the map's forest, sampled; refreshed now and then)
  const step = ++rarityCalls;
  if (rarity && rarity.length === SPECIES.length && step - rarityAt < 20) return rarity;
  const N = world.N, K = SPECIES.length, sum = new Float32Array(K), sh = new Float32Array(K);
  let c = 0;
  let old = 0;
  for (let i = 0; i < N * N; i += 13) {
    if (world.vegetation[i] < 0.5 || world.landUse[i]) continue;
    treeShares(world, i, sh);
    for (let k = 0; k < K; k++) sum[k] += sh[k];
    if (world.forestAge[i] > 0.8) old++;
    c++;
  }
  oldMean = old / Math.max(1, c);
  for (let k = 0; k < K; k++) sum[k] /= Math.max(1, c);
  rarity = sum; rarityAt = step;
  // (each wild biome's share of the land)
  biomeMean = {};
  let land = 0;
  for (let i = N * 2 + 2; i < N * N - N * 2; i += 17) {
    if ((world.height[i] < seaOf(world) && !DRY[i])) continue;
    const b = classifyBiome(world, i, slopeAtCell(world, i));
    biomeMean[b] = (biomeMean[b] || 0) + 1; land++;
  }
  for (const b of Object.keys(biomeMean)) biomeMean[b] /= Math.max(1, land);
  // (and each land animal's average density over the land)
  animalMean = {};
  for (const an of world.animals || []) {
    if (an.habitat === 'sea' || an.habitat === 'coast') continue;
    const f = world['animal_' + an.id];
    if (!f) continue;
    let tot = 0, cc = 0;
    for (let i = 0; i < N * N; i += 13) if ((world.height[i] > seaOf(world) || DRY[i])) { tot += f[i]; cc++; }
    animalMean[an.id] = tot / Math.max(1, cc);
  }
  return rarity;
}
let animalMean = {}, oldMean = 0;
/** The land animal living much more thickly at cell i than across the map: [animal, how much] or null. */
function wildlifeAt(world, i) {
  const N = world.N;
  let best = null, bs = 0;
  for (const an of world.animals || []) {
    const mean = animalMean[an.id];
    if (mean === undefined) continue;
    const f = world['animal_' + an.id];
    let v = 0;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) v += f[i + dz * N + dx] || 0;
    v /= 25;
    if (v < 0.12) continue;
    const r = Math.min(1, v / (mean + 0.03) / 5);
    if (r > bs) { bs = r; best = an; }
  }
  return best ? [best, bs] : null;
}
/**
 * A park's outline around (cx, cz) where straight sides won't fit (parkBounds): an irregular blob, often drawn out longer one way than the
 * other, with bays and lobes (a few random waves around its edge), that stops short where the wild
 * land does (at fields, streets, roads, the sea, lakes and big rivers). A Commons is cut out of
 * fields, so only streets and works and water stop it.
 */
function parkOutline(world, cx, cz, r, commons) {
  const straight = parkBounds(world, cx, cz, r, commons); // (survey lines, rivers and roads: sim/parkBounds.js)
  if (straight) return straight;
  const N = world.N, LU = world.landUse, H = world.height, sea = seaOf(world), FP = world.footpath;
  const K = 28, out = [];
  const stretch = 1 + Math.random() * 1.2, along = Math.random() * Math.PI; // (elongation and its direction)
  const waves = [];
  for (let h = 2; h <= 5; h++) waves.push({ h, amp: (Math.random() * 0.22) / Math.sqrt(h - 1), ph: Math.random() * Math.PI * 2 });
  const stops = (j) => (H[j] < sea && !DRY[j]) || world.water[j] > 0.3 || (LU[j] && !(FP && FP[j]) && !(commons && LU[j] === 1));
  for (let k = 0; k < K; k++) {
    const a = (k / K) * Math.PI * 2;
    // (an ellipse, stretched one way, kept to about the same area)
    const ca = Math.cos(a - along), sa = Math.sin(a - along);
    let rr = r / Math.sqrt((ca * ca) / stretch + sa * sa * stretch);
    let wv = 1;
    for (const w of waves) wv += w.amp * Math.sin(w.h * a + w.ph);
    rr *= Math.max(0.45, wv);
    // (out along the ray until the wild land ends)
    let reach = 0;
    for (let t = 0.5; t <= rr; t += 0.5) {
      const x = Math.round(cx + Math.cos(a) * t), z = Math.round(cz + Math.sin(a) * t);
      if (x < 0 || z < 0 || x >= N || z >= N || stops(z * N + x)) break;
      reach = t;
    }
    rr = Math.max(r * 0.3, reach);
    out.push({ x: Math.max(0, Math.min(N - 1, cx + Math.cos(a) * rr)), z: Math.max(0, Math.min(N - 1, cz + Math.sin(a) * rr)) });
  }
  return simplifyOutline(out, 0.8, 14);
}
/** Whether (x, z) lies inside a park's outline. */
function inPark(p, x, z) {
  const P = p.points;
  if (!P || P.length < 3) return Math.hypot(p.x - x, p.z - z) < p.r;
  let inside = false;
  for (let a = 0, b = P.length - 1; a < P.length; b = a++) {
    if ((P[a].z > z) !== (P[b].z > z) && x < ((P[b].x - P[a].x) * (z - P[a].z)) / (P[b].z - P[a].z) + P[a].x) inside = !inside;
  }
  return inside;
}
/** Distance from (x, z) to the edge of a park's outline. */
function edgeDist(p, x, z) {
  const P = p.points;
  if (!P || P.length < 2) return Math.hypot(p.x - x, p.z - z) - p.r;
  let d = Infinity;
  for (let a = 0, b = P.length - 1; a < P.length; b = a++) {
    const ax = P[b].x, az = P[b].z, dx = P[a].x - ax, dz = P[a].z - az, L = dx * dx + dz * dz || 1;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L));
    d = Math.min(d, Math.hypot(x - ax - u * dx, z - az - u * dz));
  }
  return d;
}
/**
 * The dead ends of the trails: the ends of footpaths that stop in the open, not where they run into
 * another path (or back into themselves). filter(end) picks which.
 */
function trailEnds(world, filter = null) {
  const ends = [], FPs = world.footpaths || [];
  for (const fp of FPs) {
    const P = fp.pts;
    if (!P || P.length < 4) continue;
    for (const atEnd of [false, true]) {
      const e = atEnd ? P[P.length - 1] : P[0], back = atEnd ? P[Math.max(0, P.length - 6)] : P[Math.min(P.length - 1, 5)];
      if (filter && !filter(e, fp)) continue;
      let joined = false;
      for (const g of FPs) {
        const Q = g.pts;
        if (!Q) continue;
        for (let k = 0; k < Q.length; k++) {
          if (g === fp && (atEnd ? k > Q.length - 9 : k < 8)) continue;
          if (Math.abs(Q[k].x - e.x) <= 2 && Math.abs(Q[k].z - e.z) <= 2) { joined = true; break; }
        }
        if (joined) break;
      }
      if (!joined) ends.push({ x: e.x, z: e.z, dir: Math.atan2(e.z - back.z, e.x - back.x), fp });
    }
  }
  return ends;
}

/** What a park's trails make for: high points with a view, the water's edge, the oldest trees. */
function parkSights(world, site) {
  const N = world.N, H = world.height, A = world.forestAge, W = world.water, sea = seaOf(world);
  const out = [];
  for (let k = 0; k < 90; k++) {
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * site.r;
    const x = Math.round(site.x + Math.cos(a) * d), z = Math.round(site.z + Math.sin(a) * d);
    if (x < 6 || z < 6 || x > N - 7 || z > N - 7 || !inPark(site, x, z)) continue;
    const i = z * N + x;
    if ((H[i] < sea + 0.3 && !DRY[i]) || W[i] > 0.2) continue;
    let ring = 0, wet = 0;
    for (let q = 0; q < 8; q++) {
      const j = Math.round(z + Math.sin(q * 0.785) * 5) * N + Math.round(x + Math.cos(q * 0.785) * 5);
      ring += H[j]; if (W[j] > 0.3 || (H[j] < sea && !DRY[j])) wet = 1;
    }
    // (and the parts of the park no trail goes yet)
    const score = Math.max(0, H[i] - ring / 8) * 0.35 + wet + (A && A[i] > 0.8 ? 0.6 : 0) + 0.8 - pathDensity(world, x, z, 6) * 12;
    if (score > 0.4) out.push({ x, z, score });
  }
  return out.sort((p, q) => q.score - p.score).slice(0, 5);
}

/**
 * A trail through a park, laid a stretch at a time like a path walked out: starting from a dead end
 * of a trail in or at the edge of the park (carrying that trail on), or, with none, walked in from
 * the nearest trail or the town to the park's edge. From there it wanders: each stretch 6–13 cells,
 * turning a little either way, keeping inside the park, off the water and away from the other
 * trails, drawn toward the park's sights (a view, the water, old trees). Mostly it ends there, a dead
 * end for the next trail to carry on from; sometimes it comes back round to the trails (a loop).
 */
export function parkTrail(world, site, from, legs = 0) {
  const N = world.N, H = world.height, sea = seaOf(world);
  const ends = trailEnds(world, (e, fp) => (!fp.park || fp.park === site.id) && (inPark(site, e.x, e.z) || edgeDist(site, e.x, e.z) < 4));
  let start, dir, fp = null;
  if (ends.length) {
    // (the dead end nearest the middle of the park, mostly)
    ends.sort((p, q) => Math.hypot(p.x - site.x, p.z - site.z) - Math.hypot(q.x - site.x, q.z - site.z));
    const e = ends[Math.random() < 0.7 ? 0 : (Math.random() * ends.length) | 0];
    start = { x: e.x, z: e.z }; dir = e.dir;
  } else {
    const ang = Math.atan2(from.z - site.z, from.x - site.x);
    let entry = null;
    for (const f of [0.75, 0.55, 0.35, 0]) {
      const p = { x: Math.round(site.x + Math.cos(ang) * site.r * f), z: Math.round(site.z + Math.sin(ang) * site.r * f) };
      if (inPark(site, p.x, p.z) && (H[p.z * N + p.x] > sea + 0.3 || DRY[p.z * N + p.x])) { entry = p; break; }
    }
    if (!entry) return null;
    fp = addFootpath(world, trailStart(world, entry, from), entry, false);
    start = entry; dir = ang + Math.PI;
  }
  const sights = parkSights(world, site);
  const n = legs || 2 + Math.round(Math.min(4, site.r / 7) * (0.6 + 0.6 * Math.random()));
  const pts = wander(world, site, start, dir, n, sights);
  for (let k = 0; k < pts.length - 1; k++) fp = addFootpath(world, pts[k], pts[k + 1], true, true) || fp;
  // (from a dead end it often forks: a second trail off the same point, the other way, a dead end of
  // its own for the next to carry on from; so the trails spread into a network, not one long path)
  if (ends.length && Math.random() < 0.55) {
    const side = Math.random() < 0.5 ? 1 : -1;
    const fork = wander(world, site, start, dir + side * (0.9 + 0.6 * Math.random()), Math.max(1, n - 1), sights);
    if (fork.length > 1) {
      let ffp = addFootpath(world, fork[0], fork[1], false, true);
      for (let k = 1; k < fork.length - 1; k++) ffp = addFootpath(world, fork[k], fork[k + 1], true, true) || ffp;
      if (ffp) ffp.park = site.id;
    }
  }
  // (now and then it comes back round to join the trails: a loop)
  if (pts.length > 2 && Math.random() < 0.3) {
    const last = pts[pts.length - 1];
    let tgt = null, td = Math.min(18, site.r);
    for (const f of world.footpaths || []) {
      if (f === fp) continue;
      for (const p of f.pts || []) { const d = Math.hypot(p.x - last.x, p.z - last.z); if (d > 6 && d < td && inPark(site, p.x, p.z)) { td = d; tgt = p; } }
    }
    if (tgt) fp = addFootpath(world, last, { x: tgt.x, z: tgt.z }, true, true) || fp;
  }
  return fp;
}

/** The turning points of a trail wandering through a park from (start), heading (dir) to begin with. */
function wander(world, site, start, dir, n, sights) {
  const N = world.N, H = world.height, sea = seaOf(world);
  let goal = sights.length ? sights[(Math.random() * Math.min(3, sights.length)) | 0] : null;
  const pts = [start];
  let x = start.x, z = start.z, a = dir;
  for (let k = 0; k < n; k++) {
    let best = null, bs = -Infinity;
    for (let q = 0; q < 28; q++) {
      // (a gentle turn either way; if that finds nowhere, at the park's edge say, any way at all)
      const da = (Math.random() - 0.5) * (q < 16 ? 1.8 : 6.28), L = 6 + Math.random() * 7, aa = a + da;
      const nx = Math.round(x + Math.cos(aa) * L), nz = Math.round(z + Math.sin(aa) * L);
      if (nx < 3 || nz < 3 || nx > N - 4 || nz > N - 4 || !inPark(site, nx, nz)) continue;
      const j = nz * N + nx;
      if ((H[j] < sea + 0.3 && !DRY[j]) || world.water[j] > 0.2) continue;
      let sc = -Math.abs(da) * 0.6 + Math.random() * 0.8 - pathDensity(world, nx, nz, 6) * 30;
      if (goal) sc += (Math.hypot(goal.x - x, goal.z - z) - Math.hypot(goal.x - nx, goal.z - nz)) * 0.12;
      if (sc > bs) { bs = sc; best = { x: nx, z: nz, a: aa }; }
    }
    if (!best || pathDensity(world, best.x, best.z, 4) > 0.2) break; // (nowhere left that isn't trail already)
    // (a bend on the way: the midpoint pushed off to one side, so the stretch curves)
    const off = (Math.random() - 0.5) * 0.5 * Math.hypot(best.x - x, best.z - z);
    const mx = Math.round((x + best.x) / 2 - Math.sin(best.a) * off), mz = Math.round((z + best.z) / 2 + Math.cos(best.a) * off);
    if (mx > 2 && mz > 2 && mx < N - 3 && mz < N - 3 && inPark(site, mx, mz) && world.water[mz * N + mx] < 0.2 && (H[mz * N + mx] > sea + 0.3 || DRY[mz * N + mx])) pts.push({ x: mx, z: mz });
    pts.push({ x: best.x, z: best.z }); x = best.x; z = best.z; a = best.a;
    if (goal && Math.hypot(goal.x - x, goal.z - z) < 5) goal = sights.find((s) => Math.hypot(s.x - x, s.z - z) > 12) || null;
  }
  return pts;
}

/**
 * Now and then a park's trails grow: a new stretch carried on from one of the dead ends inside it,
 * wandering on through the park, while its ground isn't laced with trails already.
 */
export function parkTrailGrowth(world) {
  const rate = civParams.parkRate ?? 1;
  const sites = (world.parkSites || []).filter((p) => p.kind !== 'beach' && (p.trails || []).length);
  if (!sites.length || rate <= 0 || Math.random() > 0.006 * rate) return;
  const site = sites[(Math.random() * sites.length) | 0];
  if (pathDensity(world, site.x, site.z, Math.max(8, Math.round(site.r))) >= CROWDED * 1.6) return; // (a park's trails can be a little thicker than elsewhere; each new stretch keeps away from the others)
  if (!trailEnds(world, (e, fp) => fp.park === site.id && inPark(site, e.x, e.z)).length) return;
  const fp = parkTrail(world, site, { x: site.x, z: site.z });
  if (!fp) return;
  if (!fp.park) fp.park = site.id;
  // (its trails, a fork included, named after it, numbered if there are several)
  const trails = (world.footpaths || []).filter((f) => f.park === site.id);
  site.trails = trails.map((f) => f.id);
  trails.forEach((f, k) => { f.name = `${site.name} Trail${trails.length > 1 ? ` ${k + 1}` : ''}`; });
}

export function parkStep(world, t, pick = null) {
  if (t.pop < 400 || conservedRoom(world) < 60) return; // (no more once parks hold their share of the land)
  // (every piece of park counts, merged or not; Old Growth Reserves have an allowance of their own)
  let mine = 0;
  for (const p of world.parkSites || []) if ((p.town === t.num || (p.towns && p.towns.includes(t.num))) && !p.oldOwn) mine += p.parts || 1;
  // (the Park frequency slider: how soon they come, and how many a town of its size keeps)
  const rate = civParams.parkRate ?? 1;
  if (!pick && (rate <= 0 || mine >= Math.max(1, Math.round((1 + t.pop / 1500) * rate)) || Math.random() > 0.02 * rate * Math.max(0.5, civParams.growth))) return;
  const N = world.N, LU = world.landUse, V = world.vegetation, A = world.forestAge, H = world.height, sea = seaOf(world);
  const sites = (world.parkSites ||= []);
  const glob = speciesRarity(world), K = SPECIES.length, sh = new Float32Array(K);
  let best = pick;
  if (!pick) {
  for (let k = 0; k < 160; k++) {
    const a = Math.random() * Math.PI * 2, d = 12 + Math.random() * 78; // (out to 90 cells: away from the town's own land)
    const x = Math.round(t.x + Math.cos(a) * d), z = Math.round(t.z + Math.sin(a) * d);
    if (x < 8 || z < 8 || x >= N - 8 || z >= N - 8) continue;
    const i = z * N + x;
    if (LU[i] || V[i] < 0.25 || (H[i] < sea + 0.5 && !DRY[i]) || world.water[i] > 0.1) continue;
    // (not in or on top of another park; your own drawn areas don't stop a park, whatever they restrict)
    if (sites.some((p) => p.kind !== 'national' && (inPark(p, x, z) || edgeDist(p, x, z) < 5))) continue; // (a National Forest does not keep parks out)
    // (wild forest all over: nothing built, farmed or planted in it)
    // (wild all over, nothing built, farmed or planted in it; the last woods of a farmed district may
    // have fields close round them, but not right up against the middle)
    // (timber plantations close by don't spoil it: old growth at a plantation's edge is just what
    // needs keeping from the next felling)
    let wild = true, near = false, open = 0, plant = 0;
    for (let dz = -6; dz <= 6 && !near; dz++) for (let dx = -6; dx <= 6; dx++) {
      if (dx * dx + dz * dz > 36) continue;
      const j = i + dz * N + dx;
      if (LU[j] && !(world.footpath && world.footpath[j])) {
        if (dx * dx + dz * dz <= 4) { near = true; break; }
        if (LU[j] === 10) plant++; else wild = false;
      }
      if (V[j] < 0.45) open++;
    }
    if (near) continue;
    const handy = sites.some((p) => edgeDist(p, x, z) < 9) ? 0.1 : 0;
    // (how much of the land around is developed, within 12 cells: parks are for wild country, so a
    // site among fields and streets counts for much less; distance from town counts only a little)
    let dv = 0, dc = 0;
    for (let dz = -12; dz <= 12; dz += 3) for (let dx = -12; dx <= 12; dx += 3) {
      const j = i + dz * N + dx;
      if (j < 0 || j >= N * N) continue;
      dc++;
      if (LU[j] && !(world.footpath && world.footpath[j])) dv++;
    }
    const devCost = (dv / Math.max(1, dc)) * 1.5, far = d * 0.0015;
    // The last woods of the district: forest where little is left within 20 cells
    if (V[i] >= 0.6 && open <= 20) {
      const lf = localForest(world, x, z);
      if (lf < 0.3) {
        const sc = 0.3 + (0.3 - lf) * 2.5 - far + handy;
        if (!best || sc > best.score) best = { x, z, score: sc, kind: 'remnant', sp: -1 };
      }
    }
    if (!wild) continue;
    // A preserve: a stretch of a wild biome that's rare on the map (wetland, tundra, dunes…)
    const rb = rareBiomeAt(world, i);
    if (rb) {
      let sc = rb[1];
      for (const p of sites) for (const f of p.features || []) if (f === 'biome:' + rb[0]) sc *= 0.55;
      sc += handy - far - devCost;
      if (sc > 0.25 && (!best || sc > best.score)) best = { x, z, score: sc, kind: 'biome', sp: -1, biome: rb[0] };
    }
    // A refuge: where some wild animal lives much more thickly than across the map (forest or open)
    const wl = wildlifeAt(world, i);
    if (wl) {
      let sc = wl[1];
      for (const p of sites) for (const f of p.features || []) if (f === 'wild:' + wl[0].id) sc *= 0.55;
      sc -= far + devCost;
      if (sites.some((p) => edgeDist(p, x, z) < 9)) sc += 0.1;
      if (sc > 0.25 && (!best || sc > best.score)) best = { x, z, score: sc, kind: 'refuge', sp: -1, animal: wl[0] };
    }
    if (V[i] < 0.6 || open > 20) continue; // (the rest are forest parks)
    // Old growth: the stand's age (averaged over its neighbours)
    let age = 0, c = 0;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const j = i + dz * N + dx; if (!LU[j]) { age += A[j]; c++; } }
    age /= Math.max(1, c);
    // (ordinary forest, for Woods or Game Woods if nothing special turns up: older, nearer is better)
    // (old growth: only the oldest stands, and worth less where old forest is common on the map)
    // (beside a timber plantation it counts for more, and a little younger will do; so does a stand
    // people already walk to on one of the town's old-growth trails)
    const edge = plant > 0;
    const walked = (world.footpaths || []).some((f) => f.spot && !f.park && Math.hypot(f.spot.x - x, f.spot.z - z) < 8);
    let score = age > (edge || walked ? 0.72 : 0.8) ? Math.min(1, (age - 0.62) * 3.3) * Math.max(0.9, Math.min(1, 0.12 / (oldMean + 0.02))) + (edge ? 0.2 : 0) + (walked ? 0.25 : 0) + (dv === 0 ? 0.2 : 0) : 0, kind = 'old', sp = -1;
    // A rare tree: one making up much more of the trees here than of the map's forest
    treeShares(world, i, sh);
    for (let s = 0; s < K; s++) {
      // (only a tree that's hard to find: under 8% of the map's forest, and much of the trees here)
      if (sh[s] < 0.4 || glob[s] >= 0.08) continue;
      const r = Math.min(1, (sh[s] / (glob[s] + 0.01)) / 10);
      if (r > score) { score = r; kind = 'grove'; sp = s; }
    }
    // (something the map's parks already protect counts for less: each new park something different)
    const key = kind === 'old' ? 'old' : SPECIES[sp].id;
    for (const p of sites) for (const f of p.features || [p.kind === 'old' ? 'old' : p.species]) if (f === key) score *= key === 'old' ? 0.88 : 0.55; // (old growth is always worth keeping: only a little less for each reserve already made)
    score -= far + (kind === 'old' && edge ? 0 : devCost); // (plantations beside old growth do not count against it)
    // (ground next to a park the town already has is handier still: parks tend to grow together)
    if (sites.some((p) => edgeDist(p, x, z) < 9)) score += 0.1;
    if (score > 0.25 && (!best || score > best.score)) best = { x, z, score, kind, sp };
  }
  // A town hemmed in by its own development (or, now and then, an old town): a Commons, out of its
  // own fields
  // A beach: an unbuilt stretch of the shore near the town
  const bch = beachSite(world, t);
  if (bch && (!best || bch.score > best.score)) best = bch;
  // (only when it has next to no wild forest left within 20 cells, and has been there ten years)
  const old = (seasonParams.year || 1) - (t.founded || 1) >= 10;
  if (!best && old && localForest(world, t.x, t.z) < 0.15) { const c = commonsSite(world, t); if (c) best = c; }
  }
  if (!best) return;
  const type = PARK_TYPES[best.kind];
  const r = best.r || (5 + Math.random() * 4) * (civParams.parkSize ?? 1); // (10–18 cells across, times the Park size slider)
  const label = best.kind === 'grove' ? `${SPECIES[best.sp].label.replace(/\s*\(.*\)/, '').replace(/ & .*/, '')} Grove`
    : best.kind === 'beach' ? ['Beach', 'Pebble Beach', 'Black Beach'][best.shore]
    : best.kind === 'refuge' ? `${best.animal.name} Refuge`
    : best.kind === 'biome' ? `${BIOMES[best.biome].label.replace(/\s*\(.*\)/, '').replace(/\b\w/g, (ch) => ch.toUpperCase())} Preserve` : type.label;
  const restrict = {};
  for (const k of type.restrict) restrict[k] = true;
  if (best.kind === 'woods' && Math.random() < 0.4) restrict.fires = true;
  if (best.kind === 'grove' && t.pop > 2000) restrict.earthworks = true;
  const points = best.outline || parkOutline(world, best.x, best.z, r, best.kind === 'commons');
  const feature = best.kind === 'grove' ? SPECIES[best.sp].id : best.kind === 'refuge' ? 'wild:' + best.animal.id : best.kind === 'biome' ? 'biome:' + best.biome : best.kind;
  // (a Commons: its fields inside are taken out of farming and left to go wild)
  if (best.kind === 'commons') {
    const rc = r * 1.15;
    for (let dz = -Math.ceil(rc); dz <= Math.ceil(rc); dz++) for (let dx = -Math.ceil(rc); dx <= Math.ceil(rc); dx++) {
      if (dx * dx + dz * dz > rc * rc) continue;
      const j = (best.z + dz) * N + best.x + dx;
      if (j < 0 || j >= N * N || LU[j] !== 1) continue;
      LU[j] = 0; world.civOwner[j] = 0; world.paved[j] = 0;
      if (world.irrigated) world.irrigated[j] = 0;
      markOldField(world, j);
    }
  }
  const year = seasonParams.year || 1;
  // Next to an existing park (edges within a few cells)? It joins that park
  let site = null, sd = r + 4;
  for (const p of sites) { if (p.noMerge) continue; const e = edgeDist(p, best.x, best.z); if (e < sd) { sd = e; site = p; } }
  let from;
  if (site) {
    from = { x: site.x, z: site.z };
    site.points = joinBounds(world, site.points, points).map((p) => ({ x: +p.x.toFixed(2), z: +p.z.toFixed(2) }));
    let cx = 0, cz = 0;
    for (const p of site.points) { cx += p.x; cz += p.z; }
    site.x = Math.round(cx / site.points.length); site.z = Math.round(cz / site.points.length);
    site.r = Math.max(...site.points.map((p) => Math.hypot(p.x - site.x, p.z - site.z)));
    for (const k of Object.keys(restrict)) site.restrict[k] = true;
    site.features = [...new Set([...(site.features || []), feature])];
    site.kinds = [...new Set([...(site.kinds || []), best.kind])];
    if (site.town !== t.num) site.towns = [...new Set([...(site.towns || []), t.num])];
    site.parts = (site.parts || 1) + 1;
    if (!/ Park( \d+)?$/.test(site.name)) {
      // (Elford Old Growth Reserve → Elford Old Growth Park; a numbered name keeps its number last)
      const base = `${site.name.replace(/ \d+$/, '').replace(/ Reserve$/, '')} Park`;
      let nm = base;
      for (let k = 2; sites.some((p) => p !== site && p.name === nm); k++) nm = `${base} ${k}`;
      site.name = nm;
    }
  } else {
    // (a name of its own: a second Cedar Grove of the same town is named by where it lies)
    let name = `${t.name} ${label}`;
    if (sites.some((p) => p.name === name || p.name === `${name.replace(/ Reserve$/, '')} Park`)) {
      const ang = Math.atan2(best.z - t.z, best.x - t.x);
      const dir = ['East', 'South', 'West', 'North'][((Math.round(ang / (Math.PI / 2)) % 4) + 4) % 4]; // (+z is south on the map)
      name = `${t.name} ${dir} ${label}`;
      for (let k = 2; sites.some((p) => p.name === name); k++) name = `${t.name} ${dir} ${label} ${k}`;
    }
    site = { id: 'pk' + Math.random().toString(36).slice(2, 8), town: t.num, name, kind: best.kind, kinds: [best.kind], oldOwn: !!best.own, species: best.sp >= 0 ? SPECIES[best.sp].id : null,
      features: [feature], x: best.x, z: best.z, r, year, parts: 1, points, restrict };
    sites.push(site);
    from = { x: t.x, z: t.z };
  }
  (world.newParks ||= []).push({ id: site.id, name: site.name, points: site.points, restrict: { ...site.restrict } });
  // A trail loop through the new ground, from the side nearest the town, walked out to from the town
  // (or, for ground joining a park, from the middle of the park it joins)
  // (a beach park's trail instead runs along the beach itself, end to end, walked out to from town)
  const before = new Set((world.footpaths || []).map((f) => f.id));
  const along = best.kind === 'beach' ? beachPath(world, points) : null;
  let fp;
  if (along) {
    const near = Math.hypot(along[0].x - from.x, along[0].z - from.z) <= Math.hypot(along[along.length - 1].x - from.x, along[along.length - 1].z - from.z);
    if (!near) along.reverse();
    fp = addFootpath(world, from, along[0], false);
    if (fp) { fp.pts.push(...along.slice(1)); markFootpaths(world); }
  } else if (pathDensity(world, best.x, best.z, Math.max(8, r)) < CROWDED) {
    // (no new trail where the ground is already laced with them: otherwise one carried on from a
    // dead end of the trails there, or walked in from the town, wandering through the park)
    fp = parkTrail(world, site, from);
  }
  if (fp && (!before.has(fp.id) || !fp.park)) { fp.park = site.id; if (!(site.trails ||= []).includes(fp.id)) site.trails.push(fp.id); }
  // (an old-growth trail out to a stand inside the park becomes one of its trails)
  for (const f of world.footpaths || []) if (f.spot && !f.park && (inPark(site, f.spot.x, f.spot.z) || edgeDist(site, f.spot.x, f.spot.z) < 3)) { f.park = site.id; (site.trails ||= []).push(f.id); }
  // (the park's trails are named after it, numbered if there are several)
  const trails = (world.footpaths || []).filter((f) => f.park === site.id);
  site.trails = trails.map((f) => f.id);
  trails.forEach((f, k) => { f.name = `${site.name} Trail${trails.length > 1 ? ` ${k + 1}` : ''}`; });
  t.lastPark = year;
}

/**
 * Where an old town hemmed in by its own development makes a Commons: a block of its own fields
 * (mostly fields: no streets, works or roads inside), a little way out from the middle of town.
 */
function commonsSite(world, t) {
  const N = world.N, LU = world.landUse, OW = world.civOwner, sites = world.parkSites || [];
  let best = null;
  for (let k = 0; k < 120; k++) {
    const a = Math.random() * Math.PI * 2, d = 6 + Math.random() * 30;
    const x = Math.round(t.x + Math.cos(a) * d), z = Math.round(t.z + Math.sin(a) * d);
    if (x < 6 || z < 6 || x >= N - 6 || z >= N - 6) continue;
    const i = z * N + x;
    if (LU[i] !== 1 || OW[i] !== t.num) continue;
    if (sites.some((p) => p.kind !== 'national' && (inPark(p, x, z) || edgeDist(p, x, z) < 3))) continue;
    let fields = 0, blocked = false;
    for (let dz = -5; dz <= 5 && !blocked; dz++) for (let dx = -5; dx <= 5; dx++) {
      if (dx * dx + dz * dz > 25) continue;
      const u = LU[i + dz * N + dx];
      if (u === 1) fields++;
      else if (u && u !== 0) { blocked = true; break; } // (streets, works, roads, plantations…)
    }
    if (blocked || fields < 55) continue;
    const score = 0.3 + fields * 0.002 - d * 0.004 + (sites.some((p) => edgeDist(p, x, z) < 9) ? 0.1 : 0);
    if (!best || score > best.score) best = { x, z, score, kind: 'commons', sp: -1 };
  }
  return best;
}

/**
 * Wilderness Areas: a town of 1,500 people or more now and then sets aside a very large tract
 * (36–70 cells across) of the remotest wild land it can find, 40–130 cells away: the place farthest
 * from any town, field, road or works, kept that way. No timber, fields, new towns, roads, fires or
 * earthworks; hunting is allowed. Its outline stops at the sea, lakes and anything built, like other
 * parks', and a long trail leads out to it from the town. Each town makes one; they don't merge with
 * other parks and don't count toward its other parks. Named after the town, or by where it lies if
 * that is taken.
 */
export function wildernessStep(world, t) {
  if (t.pop < 1500 || Math.random() > 0.004 * (civParams.parkRate ?? 1) * Math.max(0.5, civParams.growth)) return;
  const sites = (world.parkSites ||= []);
  if (sites.some((p) => p.kind === 'wilderness' && p.town === t.num)) return;
  const N = world.N, n = N * N, LU = world.landUse, H = world.height, V = world.vegetation, sea = seaOf(world), FP = world.footpath;
  // How far every cell is from anything developed (or from a park's middle: no wilderness on one)
  const dist = new Int16Array(n).fill(-1), q = new Int32Array(n);
  let head = 0, tail = 0;
  for (let i = 0; i < n; i++) if (LU[i] && !(FP && FP[i])) { dist[i] = 0; q[tail++] = i; }
  for (const p of sites) { if (p.kind === 'national') continue; const i = p.z * N + p.x; if (dist[i] < 0) { dist[i] = 0; q[tail++] = i; } }
  if (!tail) return;
  while (head < tail) {
    const i = q[head++], x = i % N, d = dist[i] + 1;
    if (x > 0 && dist[i - 1] < 0) { dist[i - 1] = d; q[tail++] = i - 1; }
    if (x < N - 1 && dist[i + 1] < 0) { dist[i + 1] = d; q[tail++] = i + 1; }
    if (i >= N && dist[i - N] < 0) { dist[i - N] = d; q[tail++] = i - N; }
    if (i < n - N && dist[i + N] < 0) { dist[i + N] = d; q[tail++] = i + N; }
  }
  let best = null;
  for (let k = 0; k < 300; k++) {
    const a = Math.random() * Math.PI * 2, d = 40 + Math.random() * 90;
    const x = Math.round(t.x + Math.cos(a) * d), z = Math.round(t.z + Math.sin(a) * d);
    if (x < 10 || z < 10 || x >= N - 10 || z >= N - 10) continue;
    const i = z * N + x;
    if ((H[i] < sea + 0.5 && !DRY[i]) || world.water[i] > 0.1 || dist[i] < 20) continue;
    if (sites.some((p) => p.kind === 'wilderness' && Math.hypot(p.x - x, p.z - z) < p.r + 20)) continue;
    // (mostly wild, living land around it: not bare rock or open water)
    let live = 0, c = 0;
    for (let dz = -15; dz <= 15; dz += 3) for (let dx = -15; dx <= 15; dx += 3) {
      const j = (z + dz) * N + x + dx;
      if (j < 0 || j >= n) continue;
      c++;
      if ((H[j] >= sea || DRY[j]) && V[j] > 0.3) live++;
    }
    if (live < c * 0.5) continue;
    const score = dist[i] + live * 0.2 - d * 0.05;
    if (!best || score > best.score) best = { x, z, score, remote: dist[i] };
  }
  if (!best) return;
  const r = Math.min(35, Math.max(18, best.remote * 0.85));
  const points = parkOutline(world, best.x, best.z, r, false);
  let name = `${t.name} Wilderness`;
  if (sites.some((p) => p.name === name)) {
    const ang = Math.atan2(best.z - t.z, best.x - t.x);
    name = `${t.name} ${['East', 'South', 'West', 'North'][((Math.round(ang / (Math.PI / 2)) % 4) + 4) % 4]} Wilderness`;
  }
  const restrict = {};
  for (const k of PARK_TYPES.wilderness.restrict) restrict[k] = true;
  const site = { id: 'pk' + Math.random().toString(36).slice(2, 8), town: t.num, name, kind: 'wilderness', kinds: ['wilderness'], species: null,
    features: ['wilderness'], x: best.x, z: best.z, r, year: seasonParams.year || 1, parts: 0, points: points.map((p) => ({ x: +p.x.toFixed(2), z: +p.z.toFixed(2) })), restrict, noMerge: true };
  sites.push(site);
  (world.newParks ||= []).push({ id: site.id, name, points: site.points, restrict: { ...restrict } });
  // (a long trail out to it, from the trails already there or the town, wandering on through its heart)
  const fp = parkTrail(world, site, { x: t.x, z: t.z }, 6);
  if (fp) { fp.park = site.id; fp.name = `${name} Trail`; site.trails = [fp.id]; }
}

/**
 * National Forests: every map gets one or two (decided once, world.nationalTarget) large forest
 * parks, set aside for the whole map rather than by a town: the most heavily forested stretch of the
 * map, about 80–150 cells across. Its outline is drawn as real ones are (nfOutline): the straight
 * lines and stair-steps of the land survey's square sections, and a river, lake shore, coast or
 * ridgeline where one crosses its edge. No
 * timber is cut inside (no plantations planted or felled); towns, farms and roads can still go there,
 * and town parks can be made inside it. A trail runs through it. Named after the nearest town, or
 * with a name of its own if none is near. They wait until the map has enough forest (a young map may
 * take a while), and until there is a civilization: no town, no National Forest. Add National Forest
 * (Settings → Life) makes one at once, anywhere there's forest enough (force).
 */
/**
 * A National Forest's outline as real ones are drawn: made of whole survey sections (S cells
 * square) that are mostly forest, joined to the one at its middle, within R; then, in the sections
 * along its outer edge, the line follows a natural boundary where one runs through: the sea or a
 * lake shore, a big river, or a ridgeline (the forest stops at it). Returns the outline as polygon
 * points (on the cell corners, straight runs merged), or null if there's too little forest.
 */
function nfOutline(world, c, R, forest, others = []) {
  const N = world.N, n = N * N, H = world.height, sea = seaOf(world);
  const S = Math.max(6, Math.round(N / 32)), G = Math.ceil(N / S);
  // (each section: how much of it is forest)
  const share = new Float32Array(G * G);
  for (let gz = 0; gz < G; gz++) for (let gx = 0; gx < G; gx++) {
    let f = 0, t = 0;
    for (let z = gz * S; z < Math.min(N, gz * S + S); z++) for (let x = gx * S; x < Math.min(N, gx * S + S); x++) { t++; if (forest(z * N + x)) f++; }
    // (a section another National Forest already has is not to be had)
    const mx = gx * S + S / 2, mz = gz * S + S / 2;
    share[gz * G + gx] = t && !others.some((p) => inPark(p, mx, mz)) ? f / t : 0;
  }
  const cg = Math.floor(c.z / S) * G + Math.floor(c.x / S);
  const inR = (g) => Math.hypot((g % G) * S + S / 2 - c.x, Math.floor(g / G) * S + S / 2 - c.z) <= R;
  const SEL = new Uint8Array(G * G), q = [cg];
  SEL[cg] = 1;
  for (let h = 0; h < q.length; h++) {
    const g = q[h], gx = g % G;
    for (const k of [g - 1, g + 1, g - G, g + G]) {
      if (k < 0 || k >= G * G || SEL[k] || (k === g - 1 && gx === 0) || (k === g + 1 && gx === G - 1)) continue;
      if (share[k] >= 0.5 && inR(k)) { SEL[k] = 1; q.push(k); }
    }
  }
  // (a notch with forest sections on three sides is taken in too: no ragged single-section bites)
  for (let pass = 0; pass < 2; pass++) for (let g = 0; g < G * G; g++) {
    if (SEL[g] || share[g] < 0.3 || !inR(g)) continue;
    const gx = g % G;
    const nb = (gx > 0 && SEL[g - 1]) + (gx < G - 1 && SEL[g + 1]) + (g >= G && SEL[g - G]) + (g < G * G - G && SEL[g + G]);
    if (nb >= 3) SEL[g] = 1;
  }
  if (q.length < 6) return null;
  // Cells: the sections' cells, joined to the middle; across the edge sections the fill doesn't
  // cross the sea, a lake, a big river or a ridge crest, so there the line follows it
  const secOf = (i) => Math.floor(((i / N) | 0) / S) * G + Math.floor((i % N) / S);
  const edgeSec = new Uint8Array(G * G);
  for (let g = 0; g < G * G; g++) {
    if (!SEL[g]) continue;
    const gx = g % G;
    if (!(gx > 0 && SEL[g - 1]) || !(gx < G - 1 && SEL[g + 1]) || !(g >= G && SEL[g - G]) || !(g < G * G - G && SEL[g + G])) edgeSec[g] = 1;
  }
  const VY = world.valley, FA = world.flowAvg;
  const secCells = (g, f) => { const gx = g % G, gz = Math.floor(g / G); for (let z = gz * S; z < Math.min(N, gz * S + S); z++) for (let x = gx * S; x < Math.min(N, gx * S + S); x++) f(z * N + x); };
  // (the sea or a lake, a stream of any size, a ridge crest; or another National Forest's land)
  const taken = others.length ? new Uint8Array(n) : null;
  if (taken) for (let g = 0; g < G * G; g++) {
    const gx = g % G, gz = Math.floor(g / G);
    if (!others.some((p) => Math.hypot(p.x - (gx * S + S / 2), p.z - (gz * S + S / 2)) < p.r + S * 2)) continue;
    secCells(g, (i) => { if (others.some((p) => inPark(p, i % N, (i / N) | 0))) taken[i] = 1; });
  }
  const barrier = (i) => (H[i] < sea && !DRY[i]) || world.water[i] > 0.3 || (FA && FA[i] > 0.3) || (VY && VY[i] < -0.2) || (taken && taken[i]);
  const M = new Uint8Array(n);
  // (the inner sections whole, but not the water in them)
  for (let g = 0; g < G * G; g++) if (SEL[g] && (!edgeSec[g] || (g === cg && !edgeSec.some((e, k) => SEL[k] && !e)))) secCells(g, (i) => { if ((H[i] >= sea || DRY[i]) && world.water[i] <= 0.3 && !(taken && taken[i])) M[i] = 1; });
  // (one section filled from the cells already in, not crossing a barrier and not leaving the section;
  // returns how many cells it took in)
  const fillSec = (g, commit, maxShare = 1) => {
    const got = [], seen = new Set(), st = [];
    secCells(g, (i) => {
      if (barrier(i)) return;
      const x = i % N;
      if ((x > 0 && M[i - 1]) || (x < N - 1 && M[i + 1]) || (i >= N && M[i - N]) || (i < n - N && M[i + N])) { seen.add(i); st.push(i); }
    });
    while (st.length) {
      const i = st.pop(), x = i % N;
      got.push(i);
      for (const j of [x > 0 ? i - 1 : -1, x < N - 1 ? i + 1 : -1, i - N, i + N]) {
        if (j < 0 || j >= n || seen.has(j) || M[j] || secOf(j) !== g || barrier(j)) continue;
        seen.add(j); st.push(j);
      }
    }
    if (commit && got.length && got.length <= maxShare * S * S) for (const i of got) M[i] = 1;
    return got.length;
  };
  // Edge sections: each filled from the inside, so a river, lake shore or ridge crossing one cuts off
  // its far side, and the line follows it (a few passes, for edge sections reached only by others)
  for (let pass = 0; pass < 3; pass++) for (let g = 0; g < G * G; g++) if (SEL[g] && edgeSec[g]) fillSec(g, true);
  // Forested sections just outside: taken in as far as a river or ridge that crosses them (only when
  // one does: one that doesn't stays out, and the survey line stands)
  for (let g = 0; g < G * G; g++) {
    if (SEL[g] || share[g] < 0.2 || !inR(g)) continue;
    const got = fillSec(g, false);
    if (got > S * S * 0.12 && got < S * S * 0.7) fillSec(g, true, 0.7);
  }
  return simplifyOutline(traceOutline(world, M), 2.2, 60);
}

/** The outer edge of the cells marked in M, as polygon points on the cell corners (straight runs merged), or null. */
export function traceOutline(world, M) {
  const N = world.N, n = N * N;
  // Trace its outer edge along the cell sides (clockwise, inside on the right)
  const key = (x, z) => z * (N + 1) + x;
  const out = new Map();
  for (let i = 0; i < n; i++) {
    if (!M[i]) continue;
    const x = i % N, z = (i / N) | 0;
    const add = (ax, az, bx, bz) => { const k = key(ax, az); (out.get(k) || out.set(k, []).get(k)).push([bx, bz]); };
    if (z === 0 || !M[i - N]) add(x, z, x + 1, z);
    if (x === N - 1 || !M[i + 1]) add(x + 1, z, x + 1, z + 1);
    if (z === N - 1 || !M[i + N]) add(x + 1, z + 1, x, z + 1);
    if (x === 0 || !M[i - 1]) add(x, z + 1, x, z);
  }
  let bestLoop = null;
  const usedE = new Set();
  for (const [k0, list0] of out) for (let e0 = 0; e0 < list0.length; e0++) {
    if (usedE.has(k0 + ':' + e0)) continue;
    const loop = [];
    let k = k0, e = e0, guard = 0;
    while (guard++ < 4 * n) {
      usedE.add(k + ':' + e);
      const ax = k % (N + 1), az = Math.floor(k / (N + 1));
      loop.push([ax, az]);
      const [bx, bz] = out.get(k)[e];
      const kb = key(bx, bz);
      if (kb === k0) break;
      const nexts = out.get(kb) || [];
      let ne = nexts.findIndex((_, m) => !usedE.has(kb + ':' + m));
      if (ne < 0) break;
      k = kb; e = ne;
    }
    if (!bestLoop || loop.length > bestLoop.length) bestLoop = loop;
  }
  if (!bestLoop || bestLoop.length < 8) return null;
  // (straight runs merged into one side)
  const L = bestLoop.length, pts = [];
  for (let k = 0; k < L; k++) {
    const a = bestLoop[(k + L - 1) % L], p = bestLoop[k], b = bestLoop[(k + 1) % L];
    if ((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]) !== 0) pts.push({ x: p[0] - 0.5, z: p[1] - 0.5 });
  }
  return pts.length >= 4 ? pts : null;
}

const NF_NAMES = ['Silverpine', 'Blackwater', 'Ironwood', 'Stillwater', 'Bear Creek', 'Eagle Ridge', 'Greenhollow', 'Misty Hills', 'Elk Valley', 'Thornbury', 'Coldspring', 'Ravenwood'];
export function nationalForestStep(world, force = false) {
  if (world.nationalTarget === undefined) world.nationalTarget = Math.random() < 0.5 ? 1 : 2;
  const sites = (world.parkSites ||= []);
  const have = sites.filter((p) => p.kind === 'national');
  if (!force && (have.length >= world.nationalTarget || Math.random() > 0.03)) return null;
  ensureCiv(world);
  const N = world.N, V = world.vegetation, H = world.height, LU = world.landUse, sea = seaOf(world);
  const forest = (j) => V[j] > 0.55 && (H[j] >= sea || DRY[j]) && LU[j] !== 10;
  // (no bigger than what is left under the cap on conserved land)
  const room = conservedRoom(world), R = Math.round(Math.min(75, N * 0.28, Math.sqrt(Math.max(0, room * 0.65) / 2.2)));
  if (R < 14) return null;
  let best = null;
  for (const need of force ? [0.45, 0.3, 0.15] : [0.45]) {
    for (let k = 0; k < 160; k++) {
      const x = Math.round(R * 0.3 + Math.random() * (N - R * 0.6)), z = Math.round(R * 0.3 + Math.random() * (N - R * 0.6));
      if (have.some((p) => Math.hypot(p.x - x, p.z - z) < p.r * 0.7 + R * 0.6)) continue;
      let f = 0, c = 0;
      for (let dz = -R; dz <= R; dz += 4) for (let dx = -R; dx <= R; dx += 4) {
        if (dx * dx + dz * dz > R * R) continue;
        const xx = x + dx, zz = z + dz;
        if (xx < 0 || zz < 0 || xx >= N || zz >= N) continue;
        c++;
        if (forest(zz * N + xx)) f++;
      }
      const cover = f / Math.max(1, c);
      if (cover > need && forest(z * N + x) && (!best || cover > best.cover)) best = { x, z, cover };
    }
    if (best) break;
  }
  if (!best) return null;
  // Outline: like a real National Forest, mostly the straight lines of the land survey (whole
  // square sections, so long straight edges and stair-steps), and in places a natural boundary: a
  // river, a lake or the coast, or a ridgeline, where one runs through its edge (nfOutline);
  // where that can't be made, the old way: out along each ray to where the forest gives out
  let points = nfOutline(world, best, R, forest, have);
  const K = 96;
  if (!points) {
    // Outline: out along each ray to where the forest gives out (the sea, or several cells of open
    // ground), as far as its own reach that way: great lobes and bays (a few broad swells of different
    // sizes round the compass, each forest its own), and a ragged edge on top
    const pts = [];
    const waves = [2, 3, 5, 7, 11].map((m) => ({ m, ph: Math.random() * Math.PI * 2, amp: (0.5 + Math.random()) / Math.sqrt(m) }));
    const lobe = (a) => { let v = 0; for (const w of waves) v += w.amp * Math.sin(w.m * a + w.ph); return v; };
    for (let k = 0; k < K; k++) {
      const a = (k / K) * Math.PI * 2, rr = R * Math.max(0.35, Math.min(1.6, 1 + 0.42 * lobe(a))) * (0.9 + Math.random() * 0.2);
      let reach = R * 0.25, gap = 0;
      for (let t = 1; t <= rr; t += 1) {
        const x = Math.round(best.x + Math.cos(a) * t), z = Math.round(best.z + Math.sin(a) * t);
        if (x < 0 || z < 0 || x >= N || z >= N) break;
        const j = z * N + x;
        if ((H[j] < sea && !DRY[j])) break;
        if (forest(j)) { gap = 0; reach = Math.max(reach, t); } else if (++gap > 8) break;
      }
      pts.push({ x: +(best.x + Math.cos(a) * reach).toFixed(2), z: +(best.z + Math.sin(a) * reach).toFixed(2) });
    }
    // (smoothed a little, so the edge doesn't jag from ray to ray)
    points = pts.map((p, k) => {
      const a = pts[(k + K - 1) % K], b = pts[(k + 1) % K];
      return { x: +((a.x + 2 * p.x + b.x) / 4).toFixed(2), z: +((a.z + 2 * p.z + b.z) / 4).toFixed(2) };
    });

  }
  let near = null, nd = 60;
  for (const t of world.towns || []) { const d = Math.hypot(t.x - best.x, t.z - best.z); if (d < nd) { nd = d; near = t; } }
  const used = new Set(sites.map((p) => p.name));
  let name = near ? `${near.name} National Forest` : null;
  if (!name || used.has(name)) {
    const free = NF_NAMES.filter((w) => !used.has(`${w} National Forest`));
    name = `${free.length ? free[(Math.random() * free.length) | 0] : 'Great'} National Forest`;
  }
  let r = 0;
  for (const p of points) r = Math.max(r, Math.hypot(p.x - best.x, p.z - best.z));
  const site = { id: 'nf' + Math.random().toString(36).slice(2, 8), town: 0, name, kind: 'national', kinds: ['national'], species: null, features: ['national'],
    x: best.x, z: best.z, r, year: seasonParams.year || 1, parts: 0, points, restrict: { ...NF_RULES }, noMerge: true };
  sites.push(site);
  (world.newParks ||= []).push({ id: site.id, name, points, restrict: { ...NF_RULES }, color: '#3fae5a' });
  // (a trail through it, end to end the long way)
  let p1 = points[0], p2 = points[0], best2 = 0;
  const stepP = Math.max(1, Math.floor(points.length / 48));
  for (let k = 0; k < points.length; k += stepP) for (let m = k + 1; m < points.length; m += stepP) { const d = Math.hypot(points[k].x - points[m].x, points[k].z - points[m].z); if (d > best2) { best2 = d; p1 = points[k]; p2 = points[m]; } }
  const lerp = (p, f) => ({ x: Math.round(best.x + (p.x - best.x) * f), z: Math.round(best.z + (p.z - best.z) * f) });
  const fp = addFootpath(world, lerp(p1, 0.85), lerp(p2, 0.85), false);
  if (fp) { fp.park = site.id; fp.name = `${name} Trail`; site.trails = [fp.id]; }
  world.dirty = true;
  return site;
}

/**
 * Where a town makes a beach park: an unbuilt stretch of sand, shingle or basalt beach within 55
 * cells, at least six cells of it together. The park's middle is set a few cells inland, so it takes
 * in the beach and the land behind it. Each beach park the map has already makes another count for
 * less. Returns { x, z, score, kind: 'beach', shore: 0 sand / 1 shingle / 2 basalt } or null.
 */
function beachSite(world, t) {
  if (!world.shore) return null;
  const N = world.N, SH = world.shore, LU = world.landUse, H = world.height, sea = seaOf(world), sites = world.parkSites || [];
  const kinds = [SHORE.sand, SHORE.shingle, SHORE.basalt];
  const beaches = sites.filter((p) => p.features && p.features.includes('beach')).length;
  let best = null;
  for (let k = 0; k < 200; k++) {
    const a = Math.random() * Math.PI * 2, d = 8 + Math.random() * 47;
    const x = Math.round(t.x + Math.cos(a) * d), z = Math.round(t.z + Math.sin(a) * d);
    if (x < 8 || z < 8 || x >= N - 8 || z >= N - 8) continue;
    const i = z * N + x, kind = kinds.indexOf(SH[i]);
    if (kind < 0 || LU[i] || (H[i] < sea - 0.5 && !DRY[i])) continue;
    let cnt = 0, built = 0, sx = 0, sz = 0, sc = 0;
    for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) {
      if (dx * dx + dz * dz > 36) continue;
      const j = i + dz * N + dx;
      if (SH[j] === SH[i]) cnt++;
      if (LU[j] && !(world.footpath && world.footpath[j])) built++;
      if ((H[j] < sea && !DRY[j])) { sx += dx; sz += dz; sc++; }
    }
    if (cnt < 6 || built > 6 || !sc) continue;
    // (a few cells inland, away from the sea)
    const L = Math.hypot(sx, sz) || 1;
    const cx = Math.round(x - (sx / L) * 3), cz = Math.round(z - (sz / L) * 3);
    if (cx < 8 || cz < 8 || cx >= N - 8 || cz >= N - 8 || (H[cz * N + cx] < sea + 0.3 && !DRY[cz * N + cx]) || LU[cz * N + cx]) continue;
    if (sites.some((p) => p.kind !== 'national' && (inPark(p, cx, cz) || edgeDist(p, cx, cz) < 4))) continue;
    const score = (0.45 + Math.min(0.3, cnt * 0.008)) * Math.pow(0.55, beaches) - d * 0.004;
    if (score > 0.25 && (!best || score > best.score)) best = { x: cx, z: cz, score, kind: 'beach', sp: -1, shore: kind };
  }
  return best;
}

/**
 * A path along the beach inside a park outline: from one end of the beach to the other, cell by
 * cell over the beach itself (sand, shingle or boulders above the water). Null if there's too
 * little beach for one.
 */
function beachPath(world, poly) {
  const N = world.N, SH = world.shore, H = world.height, LU = world.landUse, sea = seaOf(world);
  if (!SH) return null;
  const beach = new Set([SHORE.sand, SHORE.shingle, SHORE.basalt]);
  let x0 = N, x1 = 0, z0 = N, z1 = 0;
  for (const p of poly) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  // (the beach just outside the outline counts too: the outline stops at the water's edge)
  x0 = Math.max(0, Math.floor(x0) - 4); z0 = Math.max(0, Math.floor(z0) - 4); x1 = Math.min(N - 1, Math.ceil(x1) + 4); z1 = Math.min(N - 1, Math.ceil(z1) + 4);
  const site = { points: poly };
  const ok = new Set();
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const i = z * N + x;
    if (!beach.has(SH[i]) || (H[i] < sea - 0.2 && !DRY[i]) || LU[i]) continue;
    if (inPark(site, x, z) || edgeDist(site, x, z) < 4) ok.add(i);
  }
  if (ok.size < 5) return null;
  const bfs = (start) => {
    const dist = new Map([[start, 0]]), prev = new Map(), q = [start];
    for (let h = 0; h < q.length; h++) {
      const i = q[h], x = i % N;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        if ((dx === 1 && x === N - 1) || (dx === -1 && x === 0)) continue;
        const j = i + dz * N + dx;
        if (!ok.has(j) || dist.has(j)) continue;
        dist.set(j, dist.get(i) + 1); prev.set(j, i); q.push(j);
      }
    }
    let far = start, fd = 0;
    for (const [j, d] of dist) if (d > fd) { fd = d; far = j; }
    return { far, fd, prev };
  };
  // (the two ends of the longest stretch of beach: on the biggest connected stretch, its farthest
  // cell from anywhere, then the farthest from that)
  let start = -1, most = 0;
  const seen = new Set();
  for (const i of ok) {
    if (seen.has(i)) continue;
    const r = bfs(i);
    let size = 0;
    for (const j of r.prev.keys()) { seen.add(j); size++; }
    seen.add(i);
    if (size + 1 > most) { most = size + 1; start = r.far; }
  }
  const a = start;
  const { far: b, fd, prev } = bfs(a);
  if (fd < 4) return null;
  const pts = [];
  for (let i = b; i !== undefined; i = prev.get(i)) pts.push({ x: i % N, z: (i / N) | 0 });
  return pts;
}

/**
 * Old-growth trails: a town of 300 or more now and then lays a trail out to a stand of old growth
 * near it (older than 0.75, wild, outside any park), ending in a short loop through the stand. People
 * walk there, and a stand with a trail to it is much more likely to become an Old Growth Reserve
 * later, which then takes the trail in as its own. A town keeps about one such trail for every 2,000
 * people, plus one (times the Park frequency slider). Named after the town (the "Old Forest Trail").
 */
export function oldTrailStep(world, t) {
  const rate = civParams.parkRate ?? 1;
  if (t.pop < 300 || rate <= 0 || Math.random() > 0.012 * rate) return;
  // (every trail it has laid counts, including those a park has since taken over)
  const mine = (world.footpaths || []).filter((f) => f.spot && f.town === t.num).length;
  if (mine >= Math.max(1, Math.round((1 + t.pop / 2000) * rate))) return;
  const N = world.N, LU = world.landUse, V = world.vegetation, A = world.forestAge, sites = world.parkSites || [];
  let best = null;
  for (let k = 0; k < 120; k++) {
    const a = Math.random() * Math.PI * 2, d = 10 + Math.random() * 35;
    const x = Math.round(t.x + Math.cos(a) * d), z = Math.round(t.z + Math.sin(a) * d);
    if (x < 6 || z < 6 || x >= N - 6 || z >= N - 6) continue;
    const i = z * N + x;
    if (LU[i] || V[i] < 0.6) continue;
    if (sites.some((p) => p.kind !== 'national' && inPark(p, x, z))) continue;
    if ((world.footpaths || []).some((f) => f.spot && Math.hypot(f.spot.x - x, f.spot.z - z) < 10)) continue;
    if (pathDensity(world, x, z, 8) >= CROWDED) continue; // (not where trails are thick already)
    let age = 0, c = 0, built = false;
    for (let dz = -3; dz <= 3 && !built; dz++) for (let dx = -3; dx <= 3; dx++) {
      const j = i + dz * N + dx;
      if (LU[j] && LU[j] !== 10 && !(world.footpath && world.footpath[j])) { built = true; break; }
      age += A[j]; c++;
    }
    if (built) continue;
    age /= c;
    if (age < 0.75) continue;
    const score = age - d * 0.004;
    if (!best || score > best.score) best = { x, z, score };
  }
  if (!best) return;
  const rl = 3, ta = Math.atan2(t.z - best.z, t.x - best.x);
  const at = (a) => ({ x: Math.round(best.x + Math.cos(a) * rl), z: Math.round(best.z + Math.sin(a) * rl) });
  const loop = [at(ta), at(ta + 2.1), at(ta + 4.2), at(ta)];
  let fp = addFootpath(world, trailStart(world, loop[0], { x: t.x, z: t.z }), loop[0], false);
  for (let k = 0; k < 3; k++) fp = addFootpath(world, loop[k], loop[k + 1]) || fp;
  if (!fp) return;
  const n = (world.footpaths || []).filter((f) => f.spot && f.town === t.num).length;
  fp.spot = { x: best.x, z: best.z }; fp.town = t.num;
  fp.name = `${t.name} Old Forest Trail${n ? ` ${n + 1}` : ''}`;
}

/**
 * Old Growth Reserves, set aside on their own (apart from the town's other parks, with an allowance
 * of their own, so the rare groves, preserves and beaches don't crowd them out): a town of 400 or
 * more looks up to 120 cells out for old growth (older than 0.78 over the stand, forest, outside any
 * park but a National Forest) in wild country (little development within 12 cells; plantations
 * beside it don't count), preferring the biggest old stands, and reserves it. The reserve is larger
 * than other parks (12–26 cells across, times Park size) and its outline follows the old growth out
 * to where the forest gets younger (below 0.7), meets the sea or anything built. A stand on one of the
 * town's Old Forest Trails is preferred, and next to an existing reserve it joins it. A town keeps
 * about one for every 1,200 people, plus one (times Park frequency).
 */
export function oldGrowthStep(world, t) {
  const rate = civParams.parkRate ?? 1;
  if (t.pop < 400 || rate <= 0 || Math.random() > 0.025 * rate * Math.max(0.5, civParams.growth)) return;
  const sites = world.parkSites || [];
  let mine = 0;
  for (const p of sites) if (p.oldOwn && (p.town === t.num || (p.towns && p.towns.includes(t.num)))) mine += p.parts || 1;
  if (mine >= Math.max(1, Math.round((1 + t.pop / 1200) * rate))) return;
  const N = world.N, LU = world.landUse, V = world.vegetation, A = world.forestAge, H = world.height, sea = seaOf(world);
  const FP = world.footpath;
  let best = null;
  for (let k = 0; k < 250; k++) {
    const a = Math.random() * Math.PI * 2, d = 12 + Math.random() * 108;
    const x = Math.round(t.x + Math.cos(a) * d), z = Math.round(t.z + Math.sin(a) * d);
    if (x < 8 || z < 8 || x >= N - 8 || z >= N - 8) continue;
    const i = z * N + x;
    if (LU[i] || V[i] < 0.6 || (H[i] < sea + 0.3 && !DRY[i]) || A[i] < 0.75) continue;
    if (sites.some((p) => p.kind !== 'national' && (inPark(p, x, z) || edgeDist(p, x, z) < 4))) continue;
    // (the stand: how old, and how much old growth there is within 10 cells)
    let age = 0, c = 0, old = 0, oc = 0;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const j = i + dz * N + dx; if (!LU[j]) { age += A[j]; c++; } }
    age /= Math.max(1, c);
    if (age < 0.78) continue;
    let dv = 0, dc = 0;
    for (let dz = -12; dz <= 12; dz += 2) for (let dx = -12; dx <= 12; dx += 2) {
      const j = i + dz * N + dx;
      if (j < 0 || j >= N * N) continue;
      dc++;
      if (LU[j] && LU[j] !== 10 && !(FP && FP[j])) dv++;
      if (dx * dx + dz * dz <= 100) { oc++; if (A[j] > 0.75 && V[j] > 0.55 && !LU[j]) old++; }
    }
    if (dv / dc > 0.2) continue;
    const walked = (world.footpaths || []).some((f) => f.spot && !f.park && Math.hypot(f.spot.x - x, f.spot.z - z) < 8);
    const score = age + (old / oc) * 0.8 - (dv / dc) * 2 - d * 0.001 + (walked ? 0.3 : 0);
    if (!best || score > best.score) best = { x, z, score };
  }
  if (!best) return;
  const r = (6 + Math.random() * 7) * (civParams.parkSize ?? 1);
  // Outline: out along each ray while the forest stays old (a few younger cells are let through)
  const K = 32, pts = [];
  for (let k = 0; k < K; k++) {
    const a = (k / K) * Math.PI * 2;
    let reach = r * 0.35, gap = 0;
    for (let s = 0.5; s <= r * 1.4; s += 0.5) {
      const x = Math.round(best.x + Math.cos(a) * s), z = Math.round(best.z + Math.sin(a) * s);
      if (x < 0 || z < 0 || x >= N || z >= N) break;
      const j = z * N + x;
      if ((H[j] < sea && !DRY[j]) || world.water[j] > 0.3 || (LU[j] && !(FP && FP[j]))) break;
      if (A[j] >= 0.7 && V[j] > 0.5) { gap = 0; reach = s; } else if (++gap > 4) break;
    }
    pts.push({ x: best.x + Math.cos(a) * reach, z: best.z + Math.sin(a) * reach });
  }
  const outline = pts.map((p, k) => {
    const a = pts[(k + K - 1) % K], b = pts[(k + 1) % K];
    return { x: Math.max(0, Math.min(N - 1, (a.x + 2 * p.x + b.x) / 4)), z: Math.max(0, Math.min(N - 1, (a.z + 2 * p.z + b.z) / 4)) };
  });
  parkStep(world, t, { x: best.x, z: best.z, score: best.score, kind: 'old', sp: -1, r, outline, own: true });
}

/**
 * Where the people live (the Population overlay): each town's people spread over the cells it owns,
 * most in its streets and houses (by how built up), some in its works, a few on its farmland and
 * plantations (farmers and foresters), then blurred a little into a heatmap. world.popDensity holds
 * people per cell (rebuilt every town step; not saved).
 */
const POP_WEIGHT = { 16: 0.08, 2: 1, 4: 0.25, 5: 0.2, 6: 0.15, 1: 0.05, 10: 0.01, 11: 0.05 };
export function populationField(world) {
  const N = world.N, n = N * N, LU = world.landUse, OW = world.civOwner, P = world.paved;
  const sum = {}, raw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = OW[i];
    if (!o) continue;
    let wgt = POP_WEIGHT[LU[i]] || 0;
    if (LU[i] === 2) wgt *= 0.3 + 0.7 * Math.min(1, P[i]);
    if (!wgt) continue;
    raw[i] = wgt;
    sum[o] = (sum[o] || 0) + wgt;
  }
  // (thickest in the middle, up to the most a cell there will hold, the town's crowding limit; past
  // that people spread out to the next cells, and on to the suburbs)
  const byNum = {}, wsum = {};
  for (const t of world.towns || []) byNum[t.num] = t;
  for (let i = 0; i < n; i++) if (raw[i]) {
    const t = byNum[OW[i]];
    if (!t) { raw[i] = 0; continue; }
    const s0 = 4 + 0.8 * Math.sqrt(sum[t.num]);
    raw[i] *= 0.35 + Math.exp(-Math.hypot((i % N) - t.x, ((i / N) | 0) - t.z) / s0);
    wsum[t.num] = (wsum[t.num] || 0) + raw[i];
  }
  const got = new Float32Array(n), left = {};
  for (const k in wsum) left[k] = byNum[k].pop;
  for (let pass = 0; pass < 4; pass++) {
    const w2 = {}, took = {};
    for (let i = 0; i < n; i++) if (raw[i]) {
      const o = OW[i], cap = pass === 3 ? Infinity : (byNum[o].densLimit || 60) * 1.4;
      const add = Math.min(Math.max(0, cap - got[i]), (left[o] * raw[i]) / (wsum[o] || 1));
      got[i] += add; took[o] = (took[o] || 0) + add;
      if (got[i] < cap - 1e-3) w2[o] = (w2[o] || 0) + raw[i]; else if (pass < 2) raw[i] = 0;
    }
    for (const k in left) left[k] = Math.max(0, left[k] - (took[k] || 0));
    for (const k in w2) wsum[k] = w2[k];
    if (Object.values(left).every((v) => v < 0.5)) break;
  }
  raw.set(got);
  const blur = boxBlur(raw, N, 2);
  // (mostly the blurred heat, with the built-up cells still standing out)
  for (let i = 0; i < n; i++) blur[i] = 0.65 * blur[i] + 0.35 * raw[i];
  world.popDensity = blur;
}

/**
 * A wildlife crossing (an overpass or underpass, world.crossing): built on a busy stretch of the
 * town's roads where land animals live thickly on both sides and there's no crossing near, so they
 * can cross without being killed by the traffic.
 */
function buildCrossing(world, t) {
  const N = world.N, n = N * N, LU = world.landUse, TR = world.roadTraffic;
  if (!world.crossing || world.crossing.length !== n) world.crossing = new Uint8Array(n);
  const CX = world.crossing;
  const land = (world.animals || []).filter((a) => ['land', 'forest', 'meadow', 'mountains'].includes(a.habitat));
  if (!land.length) return;
  const R = 30 + Math.sqrt(t.pop) / 2;
  let best = -1, bs = 0.05;
  for (let k = 0; k < 200; k++) {
    const a = Math.random() * Math.PI * 2, d = Math.random() * R;
    const x = Math.round(t.x + Math.cos(a) * d), z = Math.round(t.z + Math.sin(a) * d);
    if (x < 3 || z < 3 || x >= N - 3 || z >= N - 3) continue;
    const i = z * N + x;
    if (LU[i] !== 3 || TR[i] < 150) continue;
    let near = false;
    for (let dz = -12; dz <= 12 && !near; dz += 2) for (let dx = -12; dx <= 12; dx += 2) { const j = i + dz * N + dx; if (j >= 0 && j < n && CX[j]) { near = true; break; } }
    if (near) continue;
    // (animals thick around it: where the road cuts their range)
    let dens = 0;
    for (const an of land) { const F = world['animal_' + an.id]; if (F) for (const j of [i - 2, i + 2, i - 2 * N, i + 2 * N]) dens += F[j] || 0; }
    const score = dens * (1 + TR[i] / 1000);
    if (score > bs) { bs = score; best = i; }
  }
  if (best < 0) return;
  // (the crossing spans the road: the road cells right around it)
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const j = best + dz * N + dx; if (LU[j] === 3) CX[j] = 1; }
  t.crossings = (t.crossings || 0) + 1;
}

// --- Interstates ---------------------------------------------------------------------------------

/**
 * An interstate (the Interstate tool): one long highway straight across the whole map, edge to edge,
 * along the line you drag. It doesn't wind round the land like a town's road: it's driven straight
 * through, two lanes wide, the hills cut down and the hollows filled to a steady grade (at most
 * civParams.interstateGrade %, smoothed), with bridges over rivers, lakes and the sea. The state keeps it up: it never
 * wears out, towns or none (world.interstate marks its cells; 2 is the centre line), and towns grow
 * along it like any road.
 */
export function buildInterstate(world, a, b, via = null, auto = false) {
  ensureCiv(world);
  const N = world.N;
  let dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
  if (L < 2) { dx = 1; dz = 0; L = 1; }
  dx /= L; dz /= L;
  // (out to the map's edges both ways)
  const t = edgeSpan(N, a, dx, dz);
  if (!t) return null;
  // The route: from where the line you drew meets the map's edge at one end to where it meets it at
  // the other, but not straight: the cheapest way across (interstateRoute), running along the
  // contours rather than over the hills, and bending to pass by the towns, trail junctions, lakes,
  // coasts and parks on the way, smoothed into long, sweeping curves.
  // (through the given towns on the way, when it's built for them)
  const stops = [{ x: a.x + dx * t[0], z: a.z + dz * t[0] }, ...(via || []).map((p) => ({ x: p.x, z: p.z, t: (p.x - a.x) * dx + (p.z - a.z) * dz })).sort((p, q) => p.t - q.t), { x: a.x + dx * t[1], z: a.z + dz * t[1] }];
  const route = [];
  for (let k = 0; k < stops.length - 1; k++) { const part = interstateRoute(world, stops[k], stops[k + 1]); route.push(...(k ? part.slice(1) : part)); }
  return layInterstate(world, route, auto);
}

/** Where the line through p in direction (dx, dz) meets the map's edges: [t0, t1], or null. */
function edgeSpan(N, p, dx, dz) {
  let t0 = -Infinity, t1 = Infinity;
  for (const [q, d] of [[p.x, dx], [p.z, dz]]) {
    if (Math.abs(d) < 1e-6) continue;
    const ta = (1 - q) / d, tb = (N - 2 - q) / d;
    t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb));
  }
  return t1 > t0 ? [t0, t1] : null;
}

/**
 * An interstate along a curve you drew (the Interstate tool, dragged while paused): it follows your
 * curve, smoothed, and carries on from each end to the map's edge the way the curve was heading
 * (the cheapest way there, as any interstate).
 */
export function buildInterstateAlong(world, trail) {
  ensureCiv(world);
  const N = world.N;
  if (!trail || trail.length < 2) return null;
  // (evenly spaced points along what you drew, every 2 cells, smoothed)
  let path = [trail[0]];
  for (const p of trail) { const q = path[path.length - 1]; if (Math.hypot(p.x - q.x, p.z - q.z) >= 2) path.push({ x: p.x, z: p.z }); }
  if (path.length < 2) path.push(trail[trail.length - 1]);
  for (let pass = 0; pass < 3; pass++) path = path.map((p, k) => k === 0 || k === path.length - 1 ? p : { x: (path[k - 1].x + 2 * p.x + path[k + 1].x) / 4, z: (path[k - 1].z + 2 * p.z + path[k + 1].z) / 4 });
  // (and on to the edges, each end the way it was heading)
  const dirAt = (p, q) => { const l = Math.hypot(p.x - q.x, p.z - q.z) || 1; return [(p.x - q.x) / l, (p.z - q.z) / l]; };
  const head = path[0], tail = path[path.length - 1];
  const hd = dirAt(head, path[Math.min(path.length - 1, 3)]), td = dirAt(tail, path[Math.max(0, path.length - 4)]);
  const he = edgeSpan(N, head, hd[0], hd[1]), te = edgeSpan(N, tail, td[0], td[1]);
  const route = [];
  if (he && he[1] > 4) route.push(...interstateRoute(world, { x: head.x + hd[0] * he[1], z: head.z + hd[1] * he[1] }, head).slice(0, -1));
  // Where what you drew runs over water (a lake, a bay, along a river), that stretch is routed again
  // close by: round the water along its shore if it can, or across it at its narrowest; the rest
  // keeps to your curve
  const wetAt = (p) => { const x = Math.round(p.x), z = Math.round(p.z); if (x < 0 || z < 0 || x >= N || z >= N) return false; const i = z * N + x; return (world.height[i] < seaOf(world) && !DRY[i]) || world.water[i] > 0.4; };
  const wetK = path.map(wetAt);
  let doneTo = 0; // (path points before this are already on the route, possibly as a detour)
  for (let k = 0; k < path.length;) {
    if (!wetK[k]) { route.push(path[k]); k++; continue; }
    // (the wet stretch, and some dry ground either side of it to come back to)
    let e = k; while (e < path.length && wetK[e]) e++;
    const s0 = Math.max(doneTo, k - 8), s1 = Math.min(path.length - 1, e + 7);
    while (route.length && path.indexOf(route[route.length - 1]) >= s0) route.pop();
    const from = path[s0], to = path[s1];
    const span = Math.hypot(to.x - from.x, to.z - from.z);
    const detour = interstateRoute(world, from, to, { devScale: Math.max(10, span * 0.6) });
    route.push(...detour);
    k = doneTo = s1 + 1;
  }
  if (te && te[1] > 4) route.push(...interstateRoute(world, tail, { x: tail.x + td[0] * te[1], z: tail.z + td[1] * te[1] }).slice(1));
  return layInterstate(world, route);
}

/**
 * Lay an interstate along a route (a list of points): two carriageways, each two lanes, graded to
 * follow the land within limits. The grade is a smoothed profile never steeper than
 * civParams.interstateGrade %, and a cut is never dug deeper than civParams.interstateMaxCut below the
 * land: where the hill is too big for that, the road is carried up to it on an embankment, of at most
 * MAX_FILL (past that the road is steeper than the limit, up the mountain itself). On ground
 * steeper than the limit, along the road or across it, the two carriageways part and each finds its
 * own way up, one above the other. Bridges over rivers, lakes and the
 * sea. In a narrow valley with steep sides (now and then: civParams.interstateSplit) the two
 * carriageways part, one on each side of the valley, each on its own grade, and come together again
 * below it, the way I-90 runs over Snoqualmie Pass.
 */
const MAX_FILL = 3, APPROACH = 60; // the highest embankment an interstate is built on; how far before a pass (half cells) it may start to climb
function layInterstate(world, route, auto = false) {
  const N = world.N, n = N * N, H = world.height, sea = seaOf(world);
  if (!world.interstate || world.interstate.length !== n) world.interstate = new Uint8Array(n);
  const IST = world.interstate;
  const pts = [];
  for (let k = 0; k < route.length - 1; k++) {
    const p = route[k], q = route[k + 1], seg = Math.hypot(q.x - p.x, q.z - p.z);
    for (let t = 0; t < seg; t += 0.5) pts.push({ x: p.x + ((q.x - p.x) * t) / seg, z: p.z + ((q.z - p.z) * t) / seg });
  }
  pts.push(route[route.length - 1]);
  // (it ends at the coast rather than running on over the open sea to the map's edge)
  const atSea = (p) => { const x = Math.max(0, Math.min(N - 1, Math.round(p.x))), z = Math.max(0, Math.min(N - 1, Math.round(p.z))); return H[z * N + x] < sea && !DRY[z * N + x]; };
  let from = 0, to = pts.length;
  while (from < to && atSea(pts[from])) from++;
  while (to > from && atSea(pts[to - 1])) to--;
  if (to - from < 20) return null;
  if (from > 24 || to < pts.length - 24) { pts.length = to; pts.splice(0, from); }
  // (each point's direction, for laying the road across it)
  for (let k = 0; k < pts.length; k++) {
    const p = pts[Math.max(0, k - 2)], q = pts[Math.min(pts.length - 1, k + 2)], l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
    pts[k].dx = (q.x - p.x) / l; pts[k].dz = (q.z - p.z) / l;
  }
  const hAt = (x, z) => world.sampleHeight(Math.max(0, Math.min(N - 1, x)), Math.max(0, Math.min(N - 1, z)));
  const maxCut = Math.max(0.2, civParams.interstateMaxCut ?? 3);
  const G = Math.max(0.02, (civParams.interstateGrade ?? 10) / 100), maxStep = G * 0.5;
  // The grade along a line of ground heights: smoothed, above the sea, no steeper than the limit,
  // then lifted where it would cut deeper than the limit (and eased into and out of the lift)
  const grade = (raw) => {
    const prof = raw.slice();
    for (let pass = 0; pass < 3; pass++) {
      const sm = prof.slice();
      for (let k = 0; k < prof.length; k++) { let s = 0, c = 0; for (let q = -8; q <= 8; q++) { const j = k + q; if (j >= 0 && j < prof.length) { s += prof[j]; c++; } } sm[k] = s / c; }
      for (let k = 0; k < prof.length; k++) prof[k] = sm[k];
    }
    const base = prof.slice(); // (the land itself, smoothed)
    if (sea > -1e8) for (let k = 0; k < prof.length; k++) prof[k] = Math.max(prof[k], sea + 1.2);
    for (let k = 1; k < prof.length; k++) prof[k] = Math.min(Math.max(prof[k], prof[k - 1] - maxStep), prof[k - 1] + maxStep);
    for (let k = prof.length - 2; k >= 0; k--) prof[k] = Math.min(Math.max(prof[k], prof[k + 1] - maxStep), prof[k + 1] + maxStep);
    for (let k = 0; k < prof.length; k++) prof[k] = Math.max(prof[k], raw[k] - maxCut);
    for (let k = 1; k < prof.length; k++) prof[k] = Math.max(prof[k], prof[k - 1] - maxStep);
    for (let k = prof.length - 2; k >= 0; k--) prof[k] = Math.max(prof[k], prof[k + 1] - maxStep);
    // (but no embankment higher than MAX_FILL: where a mountain can't be climbed within the limit
    // without a wall across the plain below it, the road is steeper there instead. On the approach
    // to a pass it may stand higher, so the climb is spread over as long a way as there is)
    if (prof.some((v, k) => v > base[k] + MAX_FILL)) {
      const cap = base.map((v, k) => {
        let up = 0;
        for (let q = -APPROACH; q <= APPROACH; q += 4) { const j = k + q; if (j >= 0 && j < base.length) up = Math.max(up, (base[j] - v) * (1 - Math.abs(q) / (APPROACH + 1))); }
        return Math.max(v, sea > -1e8 ? sea + 1.2 : -Infinity) + Math.min(9, Math.max(MAX_FILL, 0.75 * up));
      });
      for (let k = 0; k < prof.length; k++) prof[k] = Math.min(prof[k], cap[k]);
      for (let pass = 0; pass < 3; pass++) {
        const sm = prof.map((_, k) => { let s = 0, c = 0; for (let q = -8; q <= 8; q++) { const j = k + q; if (j >= 0 && j < prof.length) { s += prof[j]; c++; } } return s / c; });
        for (let k = 0; k < prof.length; k++) prof[k] = Math.max(sm[k], raw[k] - maxCut);
      }
    }
    return prof;
  };
  const raw = pts.map((p) => hAt(p.x, p.z));
  const prof = grade(raw);
  // How steep the land is under the road: along it (over about 6 cells), and across it
  const along = raw.map((h, k) => { const a = Math.max(0, k - 6), b = Math.min(raw.length - 1, k + 6); return Math.abs(raw[b] - raw[a]) / Math.max(1, (b - a) * 0.5); });
  if (auto && along.filter((v) => v > 2.5 * G).length > pts.length * 0.12) return null; // (no way across that isn't too steep: not built)
  // Split carriageways: where the road runs up a narrow valley with steep sides both ways
  const split = new Float32Array(pts.length);
  const chance = civParams.interstateSplit ?? 0.3;
  if (chance > 0) {
    const steep = pts.map((p, k) => {
      const px = -p.dz, pz = p.dx, h0 = raw[k];
      const side = (sgn) => Math.max(hAt(p.x + px * 3 * sgn, p.z + pz * 3 * sgn) - h0, (hAt(p.x + px * 6 * sgn, p.z + pz * 6 * sgn) - h0) * 0.75);
      return Math.min(side(-1), side(1)) > 1.6;
    });
    const SMAX = 2.5, RAMP = 14;
    for (let k = 0; k < pts.length;) {
      if (!steep[k]) { k++; continue; }
      let e = k; while (e < pts.length && steep[e]) e++;
      if (e - k >= 24 && Math.random() < chance) {
        for (let j = k; j < e; j++) { const r = Math.min(1, (j - k) / RAMP, (e - 1 - j) / RAMP); split[j] = SMAX * r * r * (3 - 2 * r); }
      }
      k = e;
    }
    // (and on ground too steep for one wide road: a long climb, or the side of a mountain)
    const hard = pts.map((p, k) => along[k] > G * 1.1 || Math.abs(hAt(p.x - p.dz * 3, p.z + p.dx * 3) - hAt(p.x + p.dz * 3, p.z - p.dx * 3)) / 6 > 0.3);
    for (let k = 0; k < pts.length;) {
      if (!hard[k]) { k++; continue; }
      let e = k, gap = 0, last = k;
      while (e < pts.length && gap < 10) { if (hard[e]) { gap = 0; last = e; } else gap++; e++; }
      const s0 = Math.max(0, k - RAMP), s1 = Math.min(pts.length, last + RAMP);
      if (last - k >= 16 && !atSea(pts[Math.min(pts.length - 1, (k + last) >> 1)])) for (let j = s0; j < s1; j++) { const r = Math.min(1, (j - s0) / RAMP, (s1 - 1 - j) / RAMP); split[j] = Math.max(split[j], SMAX * r * r * (3 - 2 * r)); }
      k = Math.max(e, last + 1);
    }
  }
  // Where it runs along an interstate that's already there, it shares that road: nothing new is laid
  const IFd = interstateField(world, 9);
  const shared = IFd ? sharedStretches(pts.map((p) => IFd[Math.round(p.z) * N + Math.round(p.x)]), 7, 24, 20) : new Uint8Array(pts.length);
  if (shared.reduce((q, v) => q + v, 0) > pts.length * (auto ? 0.6 : 0.95)) return null; // (nothing much of its own: not built)
  // (parted carriageways come together again before they join it)
  for (let k = 0; k < pts.length; k++) if (shared[k]) for (let d = -30; d <= 30; d++) if (split[k + d] > 0) split[k + d] *= Math.max(0, Math.min(1, (Math.abs(d) - 10) / 20));
  // Each carriageway's own grade where they part (blended back into the shared one as they meet)
  const lane = (sgn) => {
    if (!split.some((v) => v > 0.05)) return prof;
    const r = pts.map((p, k) => hAt(p.x - p.dz * sgn * (0.5 + split[k]), p.z + p.dx * sgn * (0.5 + split[k])));
    const g = grade(r);
    return g.map((v, k) => prof[k] + (v - prof[k]) * Math.min(1, split[k] / 1.5));
  };
  const profL = lane(-1), profR = lane(1);
  const done = new Set(), crossings = [];
  pts.forEach((p, k) => {
    if (shared[k]) return;
    const px = -p.dz, pz = p.dx; // (across the road)
    for (const o of [-0.75, -0.25, 0.25, 0.75]) {
      const off = o + Math.sign(o) * split[k];
      const x = Math.round(p.x + px * off), z = Math.round(p.z + pz * off);
      if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue;
      const i = z * N + x;
      if (done.has(i)) continue;
      done.add(i);
      // (where it crosses another interstate: an interchange)
      if (IST[i] && !crossings.some((c) => Math.hypot(c.x - x, c.z - z) < 12)) crossings.push({ x, z });
      const over = world.water[i] > 0.4 || (H[i] < sea && !DRY[i]) || (world.channel && world.channel[i]);
      if (over) {
        // (a bridge: the deck carried over the water at the grade, or just above the water)
        world.landUse[i] = 3; world.bridge[i] = 1; world.paved[i] = 1; world.roadCond[i] = 1; world.roadCore[i] = 1;
      } else {
        const target = Math.max(o < 0 ? profL[k] : profR[k], H[i] - maxCut); // (never deeper than the limit, even at the edge of the cut)
        H[i] = target; world.prevHeight[i] = target;
        if (world.terraform) world.terraform[i] = 1; // (cut and fill: kept, not left to gully)
        world.water[i] = 0;
        pave(world, i, 0, 3);
        H[i] = target; world.prevHeight[i] = target; // (pave smooths toward its neighbours: keep the grade)
        if (!world.istH || world.istH.length !== n) world.istH = new Float32Array(n).fill(NaN);
        world.istH[i] = target; if (world.istDamage) world.istDamage[i] = 0;
        world.roadCond[i] = 1; world.roadCore[i] = 1;
      }
      world.vegetation[i] = 0; if (world.forestAge) world.forestAge[i] = 0;
      if (world.civOwner) world.civOwner[i] = 0;
      // (2: the dashed line down each carriageway's middle once they've parted, else the centre)
      IST[i] = (split[k] > 0.6 ? Math.abs(o) > 0.5 : Math.abs(o) < 0.5 && o < 0) && (k % 6) < 3 ? 2 : 1;
    }
  });
  // (the cut and fill blend into the slopes either side of each carriageway)
  pts.forEach((p, k) => {
    if (k % 2 || shared[k]) return;
    const px = -p.dz, pz = p.dx;
    for (const o of [-2, -1.5, 1.5, 2]) {
      const sgn = Math.sign(o), off = o + sgn * split[k];
      // (inside, between parted carriageways: the same, from each side)
      const offs = split[k] > 1 ? [off, sgn * (split[k] + 0.5) - sgn * (Math.abs(o) - 0.5)] : [off];
      for (const of2 of offs) {
        const x = Math.round(p.x + px * of2), z = Math.round(p.z + pz * of2);
        if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue;
        const i = z * N + x;
        if (IST[i] || world.landUse[i] || (H[i] < sea && !DRY[i])) continue;
        const f = Math.abs(o) < 1.8 ? 0.6 : 0.3;
        H[i] += ((sgn < 0 ? profL[k] : profR[k]) - H[i]) * f; world.prevHeight[i] = H[i];
      }
    }
  });
  world.interstates = (world.interstates || 0) + 1;
  let rec = null;
  for (let k = 0; k < pts.length; k++) {
    if (shared[k]) continue;
    let e = k; while (e + 1 < pts.length && !shared[e + 1]) e++;
    // (its ends brought in to the interstate it joins)
    if (k > 0) joinInterstate(world, pts[k], IFd);
    if (e < pts.length - 1) joinInterstate(world, pts[e], IFd);
    const part = pts.slice(k, e + 1).map((p) => ({ x: Math.round(p.x), z: Math.round(p.z) }));
    if (!rec) rec = addNamedRoad(world, 'interstate', part);
    else if (part.length > 6) { const r2 = addNamedRoad(world, 'interstate', part); if (r2) r2.name = rec.name; }
    k = e;
  }
  clearAlongside(world); // (old roads it now runs over or beside: only the ones that cross it stay)
  // (the interchanges: where towns like to spring up, interchangeTowns)
  for (const c of crossings) (world.interchanges ||= []).push(c);
  world.dirty = true;
  let splitCells = 0; for (let k = 0; k < split.length; k++) if (split[k] > 1) splitCells++;
  return { cells: done.size, interchanges: crossings.length, split: Math.round(splitCells / 2) };
}

/**
 * The cheapest way for an interstate from edge point a to edge point b: a least-cost path over a
 * coarse grid (about 128 across), where each step costs its length, much more on a steep grade (so
 * the road runs along the contours and climbs gently, the grade still rising and falling a little),
 * a lot over water (bridges are dear), and less near what it's built to serve: towns, junctions of
 * the footpaths, the shores of lakes and the sea, and parks. A slow, broad wobble in the costs keeps
 * it from running ruler-straight over open plains. Smoothed into long curves at the end.
 */
function interstateRoute(world, a, b, opts = {}) {
  const N = world.N, H = world.height, sea = seaOf(world);
  // Water: an interstate goes round a lake or a bay rather than across it if it reasonably can
  // (a long bridge is the dearest thing on the road), and where it does have to cross (a river, a
  // strait) it crosses at the narrowest place. Along the water's edge, on the dry ground of a lake
  // shore, a river bank or the coast, it is cheap: flat, and what the road is there to serve.
  const wetF = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) wetF[i] = (H[i] < sea && !DRY[i]) || world.water[i] > 0.4 ? 1 : 0;
  const wetNear = boxBlur(wetF, N, 3);
  const s = Math.max(1, Math.round(N / 128)), M = Math.ceil(N / s), m = M * M;
  // What draws the road: a field 0…1 of the places worth passing
  const pull = new Float32Array(N * N);
  for (const t of world.towns || []) { const x = Math.round(t.x), z = Math.round(t.z); if (x >= 0 && z >= 0 && x < N && z < N) pull[z * N + x] = 1; }
  const FP = world.footpath;
  for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) {
    const i = z * N + x;
    if (FP && FP[i] && (FP[i - 1] ? 1 : 0) + (FP[i + 1] ? 1 : 0) + (FP[i - N] ? 1 : 0) + (FP[i + N] ? 1 : 0) >= 3) pull[i] = Math.max(pull[i], 0.7); // (a junction of trails)
    const wet = (j) => (H[j] < sea && !DRY[j]) || world.water[j] > 0.4;
    if (!wet(i) && (wet(i - 1) || wet(i + 1) || wet(i - N) || wet(i + N))) pull[i] = Math.max(pull[i], 0.35); // (a lake shore or the coast)
  }
  for (const p of world.parkSites || []) { const x = Math.round(p.x), z = Math.round(p.z); if (x >= 0 && z >= 0 && x < N && z < N) pull[z * N + x] = Math.max(pull[z * N + x], 0.8); }
  let near = boxBlur(boxBlur(pull, N, 4), N, 6);
  let top = 0; for (let i = 0; i < near.length; i++) if (near[i] > top) top = near[i];
  if (top > 0) for (let i = 0; i < near.length; i++) near[i] = Math.min(1, (near[i] / top) * 1.6);
  // The coarse grid's heights, water and pull
  const ch = new Float32Array(m), cw = new Uint8Array(m), cp = new Float32Array(m), cs = new Float32Array(m), cg = new Float32Array(m);
  const G = Math.max(0.02, (civParams.interstateGrade ?? 10) / 100);
  for (let Z = 0; Z < M; Z++) for (let X = 0; X < M; X++) {
    const x = Math.min(N - 1, X * s), z = Math.min(N - 1, Z * s), i = z * N + x;
    cg[Z * M + X] = slopeAt(world, i); ch[Z * M + X] = H[i]; cw[Z * M + X] = wetF[i]; cp[Z * M + X] = near[i];
    // (how much of a shore this dry cell is: water within a few cells of it)
    cs[Z * M + X] = wetF[i] ? 0 : Math.min(1, wetNear[i] * 5);
  }
  const devScale = opts.devScale || 0.2 * N;
  // (an interstate already there: this one joins it and shares its way, or keeps well off; it doesn't
  // run along beside it)
  const IF = interstateField(world, 20);
  const seed = Math.random() * 1000;
  const wob = (X, Z) => 0.8 + 0.4 * (0.5 + 0.25 * Math.sin(X * 0.09 + seed) + 0.25 * Math.sin(Z * 0.07 + seed * 1.7));
  const clampC = (v) => Math.max(0, Math.min(M - 1, Math.round(v / s)));
  const A = clampC(a.z) * M + clampC(a.x), B = clampC(b.z) * M + clampC(b.x);
  const dist = new Float32Array(m).fill(Infinity), from = new Int32Array(m).fill(-1);
  const heap = new MinHeap(m * 8);
  dist[A] = 0; heap.push(A, 0);
  const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const bx = B % M, bz = (B / M) | 0;
  const ll = Math.hypot(b.x - a.x, b.z - a.z) || 1, lx = (b.x - a.x) / ll, lz = (b.z - a.z) / ll;
  while (heap.size) {
    const c = heap.pop();
    if (c === B) break;
    const cx = c % M, cz = (c / M) | 0;
    const dc = dist[c];
    for (const [ox, oz] of D8) {
      const nx = cx + ox, nz = cz + oz;
      if (nx < 0 || nz < 0 || nx >= M || nz >= M) continue;
      const j = nz * M + nx, len = (ox && oz ? 1.414 : 1) * s;
      const grade = Math.abs(ch[j] - ch[c]) / len;
      let cost = len * (1 + 90 * grade * grade + (grade > G ? 200 * (grade - G) : 0) + (grade > 2.5 * G ? 12 : 0) + 5 * Math.max(0, cg[j] - G)); // (steeper than an interstate may climb: round it, if there's any way round)
      if (cw[j]) cost += len * 30;
      if (IF) { const q = IF[Math.min(N - 1, nz * s) * N + Math.min(N - 1, nx * s)]; if (q <= s + 1) cost *= 0.5; else if (q < 20) cost *= 1 + 1.5 * (1 - q / 20); }
      cost *= (1 - 0.55 * cp[j]) * (1 - 0.4 * cs[j]) * wob(nx, nz);
      // (it doesn't stray far from the way it's going, nor run along the map's edge)
      const dev = Math.abs((nx * s - a.x) * lz - (nz * s - a.z) * lx) / devScale;
      cost *= 1 + 2 * dev * dev;
      const edge = Math.min(nx, nz, M - 1 - nx, M - 1 - nz) * s;
      if (edge < 14 && Math.hypot(nx * s - a.x, nz * s - a.z) > 20 && Math.hypot(nx * s - b.x, nz * s - b.z) > 20) cost *= 1 + 3 * (1 - edge / 14);
      const nd = dc + cost;
      if (nd < dist[j]) { dist[j] = nd; from[j] = c; heap.push(j, nd + 0.5 * s * Math.hypot(nx - bx, nz - bz)); }
    }
  }
  // (back from b to a)
  let path = [];
  for (let c = B; c >= 0; c = from[c]) { path.push({ x: (c % M) * s, z: ((c / M) | 0) * s }); if (c === A) break; }
  if (path.length < 2 || from[B] < 0 && B !== A) path = [{ x: a.x, z: a.z }, { x: b.x, z: b.z }];
  path.reverse();
  path[0] = { x: a.x, z: a.z }; path[path.length - 1] = { x: b.x, z: b.z };
  // Smoothed into broad curves (the ends stay on the map's edges)
  for (let pass = 0; pass < 6; pass++) {
    const q = path.map((p) => ({ ...p }));
    for (let k = 1; k < path.length - 1; k++) {
      let sx = 0, sz = 0, c = 0;
      for (let d = -3; d <= 3; d++) { const p = path[Math.max(0, Math.min(path.length - 1, k + d))]; sx += p.x; sz += p.z; c++; }
      q[k].x = sx / c; q[k].z = sz / c;
    }
    path = q;
  }
  return path.map((p) => ({ x: Math.max(1, Math.min(N - 2, p.x)), z: Math.max(1, Math.min(N - 2, p.z)) }));
}

/**
 * Towns get interstates of their own once the civilization is big enough (six towns or more, 4,000
 * people): now and then one is laid through a big town that no interstate passes near, towards
 * another big town well away from it, and on to the map's edges both ways (buildInterstate). The
 * first few (Interstates before the limit) need only that. After them the density rule applies,
 * so the map doesn't fill up with them however many towns there are: a new one only while the
 * interstates cover less than the set share of the land, through a town at least the set distance
 * from every one, and less often the more there are.
 */
function autoInterstate(world) {
  const towns = world.towns, N = world.N, n = N * N;
  if (towns.length < 6) return;
  const pop = towns.reduce((s, t) => s + t.pop, 0);
  if (pop < 4000) return;
  const count = world.interstates || 0, limited = count >= civParams.interstateFree;
  if (Math.random() > (limited ? 0.006 / (1 + count - civParams.interstateFree) : 0.012) * civParams.growth) return;
  const IST = world.interstate, H = world.height, sea = seaOf(world);
  if (limited && IST) {
    let land = 0, on = 0;
    for (let i = 0; i < n; i += 3) if ((H[i] >= sea || DRY[i])) { land++; if (IST[i]) on++; }
    if (land && (on / land) * 100 >= civParams.interstateDensity) return;
  }
  const gap = limited ? civParams.interstateSpacing : 20;
  const far = (t) => {
    if (!IST) return true;
    const r = Math.ceil(gap);
    for (let dz = -r; dz <= r; dz += 2) for (let dx = -r; dx <= r; dx += 2) {
      if (dx * dx + dz * dz > r * r) continue;
      const x = Math.round(t.x) + dx, z = Math.round(t.z) + dz;
      if (x >= 0 && z >= 0 && x < N && z < N && IST[z * N + x]) return false;
    }
    return true;
  };
  const big = towns.filter((t) => t.pop >= 600 && far(t)).sort((p, q) => q.pop - p.pop);
  if (!big.length) return;
  const t = big[0];
  const other = towns.filter((u) => u !== t && u.pop >= 250 && Math.hypot(u.x - t.x, u.z - t.z) > 50).sort((p, q) => q.pop - p.pop)[0];
  if (!other) return;
  const r = buildInterstate(world, { x: t.x, z: t.z }, { x: other.x, z: other.z }, [t, other], true);
  if (r) world.civNews = `Interstate construction has begun at ${t.name || 'a town'}`;
}

/**
 * Interstate interchanges draw settlers: a junction with no town near it gets one now and then (on
 * the best ground close by), linked by road to the nearest town. siteScore also rates ground near
 * an interchange higher, so towns spreading out settle there first.
 */
function interchangeTowns(world, fields) {
  const X = world.interchanges;
  if (!X || !X.length || !world.towns.length) return;
  const N = world.N;
  // (interchanges the road has gone from no longer count)
  world.interchanges = X.filter((c) => { const IST = world.interstate; if (!IST) return false; for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const x = c.x + dx, z = c.z + dz; if (x >= 0 && z >= 0 && x < N && z < N && IST[z * N + x]) return true; } return false; });
  for (const c of world.interchanges) {
    if (world.towns.some((t) => Math.hypot(t.x - c.x, t.z - c.z) < 18)) continue;
    if (Math.random() > 0.04 * civParams.growth) continue;
    const site = bestSite(world, c.x, c.z, 10, fields);
    if (!site) continue;
    let near = null, bd = Infinity;
    for (const t of world.towns) { const d = Math.hypot(t.x - site.x, t.z - site.z); if (d < bd) { bd = d; near = t; } }
    const v = foundTown(world, site.i, 40);
    v.interchange = true;
    if (near && bd < 90) linkTowns(world, near, v);
  }
}

/**
 * Erase the interstate within r of (x, z) (the Interstate eraser brush): only that stretch, the rest
 * left standing as separate sections. Its road, bridges and graded record go; the ground stays as it
 * was graded, open again for anything to grow or be built.
 */
export function eraseInterstateAt(world, x, z, r) {
  const IST = world.interstate;
  if (!IST) return 0;
  const N = world.N, LU = world.landUse;
  let n = 0;
  for (let zz = Math.max(0, Math.floor(z - r)); zz <= Math.min(N - 1, Math.ceil(z + r)); zz++) for (let xx = Math.max(0, Math.floor(x - r)); xx <= Math.min(N - 1, Math.ceil(x + r)); xx++) {
    if ((xx - x) ** 2 + (zz - z) ** 2 > r * r) continue;
    const i = zz * N + xx;
    if (!IST[i]) continue;
    IST[i] = 0; n++;
    if (LU && LU[i] === 3) LU[i] = 0;
    if (world.paved) world.paved[i] = 0;
    if (world.roadCond) world.roadCond[i] = 0;
    if (world.roadCore) world.roadCore[i] = 0;
    if (world.bridge) world.bridge[i] = 0;
    if (world.civOwner) world.civOwner[i] = 0;
    if (world.istH) world.istH[i] = NaN;
    if (world.istDamage) world.istDamage[i] = 0;
    if (world.roadH) world.roadH[i] = NaN;
  }
  if (n) world.dirty = true;
  return n;
}

/** Remove the interstate(s) the line from a to b crosses: every cell joined to where it's crossed. */
export function removeInterstateNear(world, a, b) {
  const N = world.N, IST = world.interstate;
  if (!IST) return 0;
  const L = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
  const seeds = [];
  for (let k = 0; k <= L; k++) {
    const x = Math.round(a.x + ((b.x - a.x) * k) / L), z = Math.round(a.z + ((b.z - a.z) * k) / L);
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const i = (z + dz) * N + x + dx; if (i >= 0 && i < N * N && IST[i]) seeds.push(i); }
  }
  let removed = 0;
  const stack = [...seeds];
  while (stack.length) {
    const i = stack.pop();
    if (!IST[i]) continue;
    IST[i] = 0; removed++;
    if (world.landUse[i] === 3) { world.landUse[i] = 0; world.paved[i] = 0; world.roadCond[i] = 0; world.roadCore[i] = 0; world.bridge[i] = 0; }
    const x = i % N;
    for (const j of [x > 0 ? i - 1 : -1, x < N - 1 ? i + 1 : -1, i - N, i + N, x > 0 ? i - N - 1 : -1, x < N - 1 ? i - N + 1 : -1, x > 0 ? i + N - 1 : -1, x < N - 1 ? i + N + 1 : -1]) if (j >= 0 && j < N * N && IST[j]) stack.push(j);
  }
  world.dirty = true;
  return removed;
}


/**
 * Clear all the invasive pine off the map at once (the Clear all invasive trees button): the pine
 * is cut out of the wild forest (leaving gaps the native trees fill) and its seed in the soil dies.
 * Plantations stay pine while Invasive plantation pine is on: they are replanted with it.
 * Returns how many cells had pine.
 */
export function clearAllInvasive(world) {
  const I = world.invasive;
  if (!I) return 0;
  const LU = world.landUse, V = world.vegetation;
  let cleared = 0;
  for (let i = 0; i < I.length; i++) {
    if (I[i] <= 0) continue;
    if (LU && LU[i] === 10 && civParams.invasive) continue;
    if (I[i] > 0.1) cleared++;
    if (I[i] > 0.3 && !(LU && LU[i])) V[i] = Math.min(V[i], 0.55); // (a gap where the pines were)
    I[i] = 0;
  }
  if (world.seedInv) world.seedInv.fill(0);
  world.dirty = true;
  return cleared;
}

/** What the Clear panel can clear, in order: [key, label, help]. */
export const CLEAR_ITEMS = [
  ['towns', 'Towns', 'Every town and its people: its streets and houses, downtown, estates, industry and paved lots.'],
  ['fields', 'Farmland', 'The fields go back to the wild (old-field succession: weeds, then scrub, then forest).'],
  ['plantations', 'Timber plantations', 'The plantations are left as wild forest, as they stand.'],
  ['roads', 'Roads & bridges', 'Town roads and their bridges (not the interstates).'],
  ['interstates', 'Interstates', 'The interstate highways, their bridges and interchanges.'],
  ['loggingRoads', 'Logging roads', 'The dirt tracks out to the plantations and the forest.'],
  ['harbours', 'Harbours & waterfronts', 'Harbours (and their fishing fleets), quays, docks and breakwaters.'],
  ['mines', 'Mines & spoil heaps', 'Open pits and the heaps of waste rock (the pits stay dug).'],
  ['dams', 'Dams', 'The walls are knocked down to the valley floor, letting the reservoirs go.'],
  ['canals', 'Canals & sewers', 'Irrigation canals and sewers are filled in.'],
  ['trails', 'Town trails', 'Park and old trails the towns made (your own footpaths are a separate item).'],
  ['myPaths', 'My footpaths', 'The footpaths you drew yourself.'],
  ['invasiveTrees', 'Invasive trees', 'Invasive pine cut out of the wild forest and its seed in the soil killed; the native trees fill the gaps. (Pine plantations stay pine while Invasive plantation pine is on.)'],
  ['weeds', 'Invasive weeds', 'Exotic weeds (cheatgrass, knapweed…) pulled from the land they hold, and their seed left in abandoned fields and along roads killed; native plants take the land back. (While Invasive weeds is on, they escape again from fields, roads and towns that remain.)'],
  ['pollution', 'Pollution', 'Smoke in the air and the pollution in the rivers cleared at once.'],
];

/**
 * Clear the ticked kinds of things off the map at once (the Clear panel under Civilization;
 * `what` has a true key for each item of CLEAR_ITEMS to clear). Paved ground cleared is left bare
 * and packed, slow to grow back (breakLot); fields and plantations go back to the wild. The
 * terraces and cuttings stay in the land. Returns a count of what was cleared, per key.
 */
export function clearCivilization(world, what = Object.fromEntries(CLEAR_ITEMS.map(([k]) => [k, true]))) {
  ensureCiv(world);
  const N = world.N, n = N * N, H = world.height, LU = world.landUse, sea = seaOf(world);
  const IST = world.interstate, done = {};
  const count = (k) => { done[k] = (done[k] || 0) + 1; };
  const wipe = (i, scar) => {
    const wasPaved = scar && (world.paved[i] > 0.3 || LU[i] === 15);
    LU[i] = 0; world.civOwner[i] = 0; world.paved[i] = 0;
    world.roadCond[i] = 0; world.roadCore[i] = 0; world.bridge[i] = 0; world.irrigated[i] = 0;
    if (wasPaved && (H[i] >= sea || DRY[i])) breakLot(world, i);
  };
  // Towns first (their harbours go with them)
  if (what.towns) {
    done.towns = world.towns.length;
    for (const t of world.towns) logPopEvent(world, t, 'cleared away');
    world.towns = [];
    if (world.townCore) world.townCore.fill(0);
    if (world.popDensity) world.popDensity.fill(0);
    world.civPop = 0;
  }
  if (what.harbours) for (const t of world.towns) if (t.harbor !== undefined) { t.harbor = undefined; t.boats = 0; t.harborLake = false; t.moleDir = undefined; t.mole = 0; }
  for (let i = 0; i < n; i++) {
    const lu = LU[i];
    const x = i % N, z = (i / N) | 0, inside = x > 0 && z > 0 && x < N - 1 && z < N - 1;
    if (what.dams && (lu === 7 || (world.dam && world.dam[i]))) {
      if (lu === 7 && inside) { H[i] = Math.min(H[i], H[i - 1], H[i + 1], H[i - N], H[i + N]); world.prevHeight[i] = H[i]; }
      if (world.dam) world.dam[i] = 0;
      if (world.fishLadder) world.fishLadder[i] = 0;
      if (lu === 7) { wipe(i, false); count('dams'); }
      continue;
    }
    if (what.canals && (lu === 8 || lu === 9 || world.channel[i])) {
      if (inside) { H[i] = Math.max(H[i], (H[i - 1] + H[i + 1] + H[i - N] + H[i + N]) * 0.25); world.prevHeight[i] = H[i]; }
      world.channel[i] = 0;
      if (lu === 8 || lu === 9) { wipe(i, false); count('canals'); }
      continue;
    }
    if (!lu) continue;
    if (lu === 3) {
      const ist = IST && IST[i];
      if (ist ? what.interstates : what.roads) { if (ist) IST[i] = 0; wipe(i, true); count(ist ? 'interstates' : 'roads'); }
    } else if (lu === 2 || lu === 4 || lu === 15 || lu === 16 || lu === 17) { if (what.towns) { wipe(i, true); count('townCells'); } }
    else if (lu === 1) { if (what.fields) { markOldField(world, i); world.vegetation[i] = Math.min(world.vegetation[i], 0.3); wipe(i, false); count('fields'); } }
    else if (lu === 10) { if (what.plantations) { wipe(i, false); if (world.timberRest) world.timberRest[i] = 0; count('plantations'); } }
    else if (lu === 5 || lu === 6 || lu === 13 || lu === 14) { if (what.harbours || (what.towns && lu === 5)) { wipe(i, lu !== 14); count('harbours'); } }
    else if (lu === 11 || lu === 12) { if (what.mines) { wipe(i, false); count('mines'); } }
  }
  if (what.interstates) { world.istDamage = null; world.interchanges = []; }
  if (what.loggingRoads && world.dirtRoad) { for (let i = 0; i < n; i++) if (world.dirtRoad[i] > 0.05) count('loggingRoads'); world.dirtRoad = null; world.dirtKeep = null; }
  if ((what.trails || what.myPaths) && world.footpaths) {
    const before = world.footpaths.length;
    world.footpaths = world.footpaths.filter((fp) => (fp.user ? !what.myPaths : !what.trails));
    done.paths = before - world.footpaths.length;
    world.footpathsChanged = true;
    markFootpaths(world);
  }
  if (what.invasiveTrees) done.invasiveTrees = clearAllInvasive(world);
  if (what.weeds) {
    // (and the seed they'd come back from: left in abandoned fields and along the roads)
    if (world.invWeed) { for (let i = 0; i < n; i++) if (world.invWeed[i] > 0.1) count('weeds'); world.invWeed.fill(0); }
    if (world.oldField) world.oldField.fill(0);
    if (world.roadSeed) world.roadSeed.fill(0);
  }
  if (what.pollution) {
    for (const k of ['airPollution', 'riverPollution']) if (world[k]) world[k].fill(0);
    done.pollution = 1;
  }
  if (world.roadTraffic && (what.roads || what.interstates || what.towns)) world.roadTraffic.fill(0);
  world._civFields = null; world._landComp = null;
  world.dirty = true;
  return done;
}


// --- Road names -------------------------------------------------------------------------------------
// Every road gets a name when it is laid (world.roadNames: {id, kind, name, pts}): the roads of the
// towns ordinary street and road names (a road between towns is named for the town it goes to),
// forest service roads (the logging tracks) just a number, FS-####, as in the National Forests,
// and the interstates I-numbers (odd running north–south, even east–west). Rename any road by
// clicking its name on the map (Show road names). A road whose ground is no longer road anywhere
// along it is dropped from the list.

const STREET_WORDS = ['Maple', 'Oak', 'Pine', 'Cedar', 'Elm', 'Main', 'Lake', 'River', 'Hill', 'Park', 'Mill', 'Church', 'Spring', 'Ridge', 'Valley', 'Washington', 'Lincoln', 'Jefferson', 'Madison', 'Franklin', 'Highland', 'Sunset', 'Meadow', 'Forest', 'Willow', 'Birch', 'Aspen', 'Chestnut', 'Walnut', 'Cherry', 'Market', 'Bridge', 'Station', 'School', 'Union', 'Center', 'Front', 'Water', 'High', 'North', 'South', 'East', 'West', 'Harbor', 'Canyon', 'Summit', 'Prospect', 'Pleasant', 'Grove', 'Orchard', 'Fairview', 'Mountain View', 'Lakeview', 'Riverside', 'Old Mill', 'Ferry', 'Mission', 'Pioneer', 'Granite', 'Elk', 'Deer', 'Fox', 'Eagle', 'Hawk', 'Salmon', 'Alder', 'Hemlock', 'Spruce', 'Juniper', 'Laurel', 'Magnolia', 'Poplar', 'Sycamore', 'Hickory', 'Dogwood', 'Linden', 'Jackson', 'Adams', 'Monroe', 'Grant', 'Garfield', 'Kennedy', 'Wilson', 'Clay', 'Dewey', 'Academy', 'College', 'Depot', 'Quarry', 'Wharf', 'Bay', 'Cove', 'Brook', 'Creek', 'Falls', 'Glen', 'Hollow', 'Crest'];
const STREET_KINDS = ['Street', 'Street', 'Street', 'Avenue', 'Avenue', 'Road', 'Drive', 'Lane', 'Way', 'Boulevard', 'Place', 'Court'];

function newRoadName(world, kind, pts) {
  const used = new Set((world.roadNames || []).map((r) => r.name));
  const pick = (a) => a[(Math.random() * a.length) | 0];
  for (let k = 0; k < 200; k++) {
    let name;
    if (kind === 'fs') name = `FS-${1000 + ((Math.random() * 9000) | 0)}`;
    else if (kind === 'interstate') {
      const a = pts[0], b = pts[pts.length - 1];
      const ns = Math.abs(b.z - a.z) > Math.abs(b.x - a.x);
      let num = 5 + ((Math.random() * 90) | 0);
      if ((num % 2 === 1) !== ns) num++;
      name = `I-${num}`;
    } else name = `${pick(STREET_WORDS)} ${pts.length > 60 ? pick(['Road', 'Road', 'Highway', 'Avenue']) : pick(STREET_KINDS)}`;
    if (!used.has(name)) return name;
  }
  return `${kind === 'fs' ? 'FS-' : 'Road '}${(world.roadNameId || 0) + 1}`;
}

/** Record a road just laid (kind 'road', 'fs' or 'interstate'), named `name` or given a fresh name. */
export function addNamedRoad(world, kind, pts, name = null) {
  if (!pts || pts.length < 2) return null;
  if (!world.roadNames) world.roadNames = [];
  // (kept light: every other point of a long road)
  const step = pts.length > 300 ? 3 : pts.length > 120 ? 2 : 1;
  const keep = pts.filter((_, k) => k % step === 0 || k === pts.length - 1).map((p) => ({ x: p.x, z: p.z }));
  if (name && (world.roadNames || []).some((r) => r.name === name)) name = null;
  const rec = { id: (world.roadNameId = (world.roadNameId || 0) + 1), kind, name: name || newRoadName(world, kind, keep), pts: keep };
  world.roadNames.push(rec);
  world.roadNamesChanged = true;
  return rec;
}

/** Whether cell i is still road of this kind. */
export function roadCellLives(world, kind, i) {
  if (kind === 'fs') return !!(world.dirtRoad && world.dirtRoad[i] > 0.05);
  if (!world.landUse || world.landUse[i] !== 3) return false;
  return kind === 'interstate' ? !!(world.interstate && world.interstate[i]) : true;
}

/** Drop the named roads that are no longer there (none of their ground is road any more). */
export function pruneRoadNames(world) {
  const R = world.roadNames;
  if (!R || !R.length) return;
  const N = world.N;
  const keep = R.filter((r) => r.pts.some((p) => roadCellLives(world, r.kind, p.z * N + p.x)));
  if (keep.length !== R.length) { world.roadNames = keep; world.roadNamesChanged = true; }
}

/** The named road at cell (x, z), within a cell or so, or null (for the inspector). */
export function roadNameAt(world, x, z) {
  const R = world.roadNames;
  if (!R || !R.length) return null;
  const N = world.N, n = N * N;
  if (!world._roadNameGrid || world._roadNameGrid.length !== n || world.roadNamesChanged) {
    const G = new Int32Array(n);
    R.forEach((r, k) => { for (const p of r.pts) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const xx = p.x + dx, zz = p.z + dz; if (xx >= 0 && zz >= 0 && xx < N && zz < N && (!G[zz * N + xx] || (!dx && !dz))) G[zz * N + xx] = k + 1; } });
    world._roadNameGrid = G; world.roadNamesChanged = false;
  }
  const k = world._roadNameGrid[Math.round(z) * N + Math.round(x)];
  return k ? R[k - 1] : null;
}

/**
 * A map whose roads were built before roads had names: each connected stretch of road is traced
 * end to end (its two farthest-apart ends, and the way between them) and named, as a new road would
 * be. Run once (world.roadNames still undefined).
 */
export function nameExistingRoads(world) {
  if (world.roadNames) return;
  world.roadNames = [];
  const N = world.N, n = N * N;
  const kinds = [
    ['interstate', (i) => world.landUse && world.landUse[i] === 3 && world.interstate && world.interstate[i]],
    ['road', (i) => world.landUse && world.landUse[i] === 3 && !(world.interstate && world.interstate[i])],
    ['fs', (i) => world.dirtRoad && world.dirtRoad[i] > 0.3 && !(world.landUse && world.landUse[i] === 3)],
  ];
  const dist = new Int32Array(n), prev = new Int32Array(n), comp = new Int32Array(n);
  for (const [kind, on] of kinds) {
    comp.fill(0);
    let c = 0;
    for (let s0 = 0; s0 < n; s0++) {
      if (comp[s0] || !on(s0)) continue;
      c++;
      // (one stretch: everything joined to it, 8-way)
      const bfs = (start, mark) => {
        dist.fill(-1); const q = [start]; dist[start] = 0; prev[start] = -1; let far = start;
        for (let h = 0; h < q.length; h++) {
          const i = q[h], x = i % N;
          if (mark) comp[i] = c;
          if (dist[i] > dist[far]) far = i;
          for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dz) continue;
            const xx = x + dx, j = i + dz * N + dx;
            if (xx < 0 || xx >= N || j < 0 || j >= n || dist[j] >= 0 || !on(j)) continue;
            dist[j] = dist[i] + 1; prev[j] = i; q.push(j);
          }
        }
        return { far, size: q.length };
      };
      const a = bfs(s0, true);
      if (a.size < 4) continue;
      const b = bfs(a.far, false);
      const pts = [];
      for (let i = b.far; i >= 0; i = prev[i]) pts.push({ x: i % N, z: (i / N) | 0 });
      if (pts.length >= 3) addNamedRoad(world, kind, pts);
    }
  }
}

// (shared with roads.js, farmDistricts.js and parkDeals.js)
export { buildHarbor, markBerth, seaOf, slopeAt, zoneHas, Z, isLimited, pave, makeFarm, forestSuitability, inPark, edgeDist, newRoadName };
