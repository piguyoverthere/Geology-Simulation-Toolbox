// Tree species and forest composition.
//
// A forest is a mix of species, each competing where conditions suit it best:
//   temperature    – spruce and larch take the cold, tropical hardwoods and palms the heat
//   moisture       – alder and willow (young) and cedar (old growth) need wet ground by water; acacia and juniper tolerate drought
//   the coast      – salt spray and sea wind keep most trees back from the shore; shore pine (on
//                    dunes) and Sitka spruce (in the sea fog) are the coastal specialists
//   forest age     – pioneers (aspen in every young forest, plus pine, birch, larch, acacia)
//                    colonise young or disturbed ground;
//                    shade-tolerant species (fir, beech, tropical hardwoods) take over old growth
//   soil depth     – beech and maple need deep soil; pine, juniper and fir manage on thin, rocky soil
//   slope          – pine and juniper cling to steep, rocky ground
//   soil chemistry – set by the rock beneath: granite, rhyolite and sandstone weather into acidic,
//                    nutrient-poor soil (pine, spruce, birch); limestone and marble into alkaline soil
//                    (beech, juniper); basalt into fertile, base-rich soil (maple, beech)
//
// Deciduous species (larch, birch, aspen, oak, beech, maple, alder & willow) carry an `autumn`
// colour: what their leaves turn before they fall (maple varies from red to orange, `autumn2`).
// See sim/phenology.js for when that happens.
//
// Each cell gets a share for every species, plus "open" ground (gaps, meadow, scrub) where the
// canopy is thin. The mix sets the forest's colour, how readily it burns and how fast it builds soil.

import { ROCK_CHEM } from '../core/rocks.js';
import { seasonParams, climateParams } from './climate.js';
import { vegetationParams } from './vegetation.js';

/** color: natural canopy colour; mapColor: distinct colour for the Tree species overlay.
 * temp/moist: comfortable range [lo, hi] (°C, soil moisture 0..1). age: preferred forest age
 * (0 pioneer … 1 old growth). soil: 'deep' needs deep soil, 'thin' copes with (and wins on) thin
 * soil, 'any'. slope: how steep (relative to the map's typical slope) it tolerates. chem: preferred
 * soil chemistry (−1 acidic … +1 alkaline) and how fussy it is (width). */
export const SPECIES = [
  { id: 'pine', height: 30, label: 'Pine', color: [0.16, 0.31, 0.20], mapColor: [0.20, 0.58, 0.26], temp: [-2, 22], moist: [0.05, 0.65], age: 0.15, ageW: 0.5, soil: 'thin', slope: 1.25, chem: -0.4, chemW: 2.4, cold: -5, flam: 1.6, soilBuild: 0.6, fireSeeding: 0.6,
    help: 'Very drought-hardy conifer (deep taproot, waxy needles that lose little water): forms open woodland on ground far too dry for other trees, and is first to colonise burnt or bare ground. Copes with thin, acidic soil and steep slopes. Resinous: burns readily.' },
  { id: 'fir', height: 55, label: 'Fir (abietoid)', color: [0.05, 0.21, 0.15], mapColor: [0.12, 0.32, 0.62], temp: [-4, 13], moist: [0.28, 1.1], age: 0.75, ageW: 0.45, soil: 'shallow', slope: 1.9, chem: -0.2, chemW: 2.0, cold: -9, flam: 1.1, soilBuild: 0.9,
    help: 'Fir, Douglas fir and hemlock of wet, cool climates: mild rainy lowlands (like the Pacific Northwest) up to high mountain slopes. Clings to steep slopes and thin, rocky mountain soil, and grows on fairly dry ground too, mixed with pine (like Douglas fir with ponderosa pine on the dry side of the Cascades). Shade-tolerant, so it thickens as the forest ages.' },
  { id: 'spruce', height: 40, label: 'Spruce', color: [0.08, 0.19, 0.17], mapColor: [0.40, 0.28, 0.65], temp: [-6, 9], moist: [0.5, 1.05], age: 0.6, ageW: 0.6, soil: 'any', slope: 0.9, chem: -0.6, chemW: 1.2, cold: -12, flam: 1.4, soilBuild: 0.7,
    help: 'Cold-climate conifer of the boreal forest on acidic soil.' },
  { id: 'larch', height: 30, label: 'Larch', autumn: [0.95, 0.72, 0.12], color: [0.40, 0.50, 0.22], mapColor: [0.88, 0.76, 0.22], temp: [-8, 6], moist: [0.35, 0.85], age: 0.1, ageW: 0.7, soil: 'any', slope: 1.1, chem: -0.3, chemW: 1.6, cold: -16, decid: true, season: 0.26, flam: 0.9, soilBuild: 0.9,
    help: 'Deciduous conifer of the coldest forests near the tree line; a pioneer on open ground.' },
  { id: 'birch', height: 20, label: 'Birch', autumn: [1.00, 0.84, 0.12], color: [0.47, 0.60, 0.28], mapColor: [0.96, 0.92, 0.78], temp: [-4, 15], moist: [0.45, 0.95], age: 0.1, ageW: 0.8, soil: 'any', slope: 0.9, chem: -0.5, chemW: 1.4, cold: -8, decid: true, season: 0.34, flam: 0.8, soilBuild: 1.2,
    help: 'Pioneer broadleaf of cool climates: quickly fills clearings, then gives way to longer-lived trees.' },
  { id: 'aspen', height: 20, label: 'Aspen', autumn: [1.00, 0.74, 0.04], color: [0.50, 0.64, 0.28], mapColor: [0.95, 0.55, 0.85], temp: [-8, 14], moist: [0.25, 1.0], age: 0, ageW: 1.1, youngBoost: 0.6, maxAge: 0.6, soil: 'any', slope: 1.2, chem: 0, chemW: 2.5, cold: -9, decid: true, season: 0.34, flam: 0.5, soilBuild: 1.3,
    help: 'Fast pioneer of cool, high country (mountain slopes and the north): it sprouts in young forest there (often from root suckers after fire), then is shaded out completely as longer-lived trees take over. Never in old growth, and not in warm lowlands.' },
  { id: 'oak', height: 30, label: 'Oak', autumn: [0.70, 0.34, 0.08], color: [0.21, 0.36, 0.13], mapColor: [0.55, 0.35, 0.15], temp: [11, 24], moist: [0.45, 0.85], age: 0.6, ageW: 0.5, soil: 'any', slope: 0.9, chem: -0.2, chemW: 1.5, cold: 5, decid: true, season: 0.5, flam: 1.0, soilBuild: 1.2,
    help: 'Long-lived broadleaf of warm temperate forests; tolerates moderately dry and acidic soil.' },
  { id: 'beech', height: 35, label: 'Beech', autumn: [0.92, 0.50, 0.08], color: [0.17, 0.40, 0.15], mapColor: [0.90, 0.50, 0.20], temp: [5, 18], moist: [0.6, 0.95], age: 0.95, ageW: 0.9, soil: 'deep', slope: 0.8, chem: 0.4, chemW: 1.2, cold: 2, decid: true, season: 0.47, flam: 0.6, soilBuild: 1.5,
    help: 'Shade-tolerant broadleaf that dominates moist old-growth forest on deep, lime-rich or neutral soil.' },
  { id: 'maple', height: 25, label: 'Maple', autumn: [0.92, 0.12, 0.05], autumn2: [1.00, 0.48, 0.04], color: [0.26, 0.43, 0.12], mapColor: [0.82, 0.18, 0.22], temp: [4, 19], moist: [0.55, 0.95], age: 0.5, ageW: 0.5, soil: 'deep', slope: 0.8, chem: 0.4, chemW: 1.0, cold: 1, decid: true, season: 0.45, flam: 0.8, soilBuild: 1.5,
    help: 'Broadleaf of fertile, base-rich soils (e.g. over basalt or limestone).' },
  { id: 'alder', height: 15, label: 'Alder & willow', autumn: [0.66, 0.62, 0.16], color: [0.23, 0.40, 0.24], mapColor: [0.22, 0.72, 0.78], temp: [-2, 24], moist: [0.75, 1.1], age: 0.05, ageW: 1.1, youngBoost: 0.5, soil: 'any', slope: 0.6, chem: 0, chemW: 2, riparian: true, cold: -3, decid: true, season: 0.38, flam: 0.4, soilBuild: 1.4,
    help: 'Fast-growing pioneers of waterlogged ground beside streams, lakes and swamps: the first trees in a young wetland forest, shaded out by cedar as it ages.' },
  { id: 'juniper', height: 8, label: 'Juniper', color: [0.30, 0.37, 0.24], mapColor: [0.50, 0.56, 0.34], temp: [2, 26], moist: [0.15, 0.55], age: 0.5, ageW: 0.3, soil: 'thin', slope: 1.4, chem: 0.7, chemW: 1.2, cold: -1, flam: 1.4, soilBuild: 0.5,
    help: 'Tough, drought-hardy conifer of dry, rocky and limestone slopes.' },
  { id: 'tropical', height: 45, label: 'Tropical hardwoods', color: [0.04, 0.38, 0.14], mapColor: [0.02, 0.45, 0.30], temp: [19, 40], moist: [0.8, 1.1], age: 0.85, ageW: 0.8, soil: 'any', slope: 1.0, chem: 0, chemW: 2, cold: 16, flam: 0.3, soilBuild: 1.3,
    help: 'Towering evergreen canopy trees of hot, wet old-growth jungle.' },
  { id: 'palm', height: 20, label: 'Palm', color: [0.32, 0.52, 0.18], mapColor: [0.68, 0.88, 0.30], temp: [21, 40], moist: [0.65, 1.1], age: 0.25, ageW: 0.5, soil: 'any', slope: 0.7, chem: 0, chemW: 2, nearWater: true, cold: 18, flam: 0.6, soilBuild: 1.0,
    help: 'Palms of hot, humid lowlands, especially near water.' },
  { id: 'acacia', height: 12, label: 'Acacia', color: [0.47, 0.49, 0.21], mapColor: [0.92, 0.62, 0.55], temp: [18, 40], moist: [0.15, 0.6], age: 0.2, ageW: 0.5, soil: 'any', slope: 1.0, chem: 0, chemW: 2, cold: 15, flam: 1.3, soilBuild: 0.8,
    help: 'Drought-hardy tree of hot, dry savanna and dry forest; fixes nitrogen.' },
  { id: 'shorepine', height: 12, label: 'Shore pine', color: [0.20, 0.33, 0.22], mapColor: [0.62, 0.84, 0.62], temp: [-2, 18], moist: [0.05, 1.1], age: 0.2, ageW: 0.4, soil: 'any', slope: 1.3, chem: -0.3, chemW: 2.5, coastal: true, dune: true, cold: -4, flam: 1.2, soilBuild: 0.7, fireSeeding: 0.75,
    help: 'Salt- and wind-tolerant pine of the coast: the first tree on stabilised dunes and coastal bogs, often stunted and wind-twisted.' },
  { id: 'sitka', height: 70, label: 'Sitka spruce', color: [0.07, 0.24, 0.18], mapColor: [0.12, 0.52, 0.46], temp: [2, 16], moist: [0.55, 1.1], age: 0.8, ageW: 0.5, soil: 'any', slope: 1.3, chem: -0.2, chemW: 2, coastal: true, cold: 0, flam: 0.8, soilBuild: 1.0,
    help: 'Giant spruce of the foggy, salt-sprayed coastal strip (the Pacific coast rainforests); thrives on sea fog and spray that other trees cannot take.' },
  { id: 'mangrove', height: 10, label: 'Mangrove', color: [0.10, 0.30, 0.16], mapColor: [0.35, 0.75, 0.20], temp: [18, 40], moist: [0.5, 1.2], age: 0.5, ageW: 0.2, soil: 'any', slope: 1.5, chem: 0, chemW: 3, mangrove: true, cold: 15, flam: 0.2, soilBuild: 1.4,
    help: 'Salt-tolerant trees of warm tidal mudflats, standing in the sea on stilt roots; they trap mud, build land and shelter the coast from waves.' },
  { id: 'cedar', height: 50, label: 'Cedar (wetland)', color: [0.09, 0.27, 0.19], mapColor: [0.62, 0.20, 0.45], temp: [-2, 22], moist: [0.7, 1.15], age: 0.9, ageW: 1.0, soil: 'any', slope: 0.7, chem: -0.2, chemW: 2, riparian: true, cold: -4, flam: 0.7, soilBuild: 1.2,
    help: 'Long-lived, shade-tolerant cedars of old wetland forest (like western red cedar and white cedar swamps): they grow up slowly under the alder and willow and take over as the forest ages.' },
  // Fire-resistant trees: thick, spongy bark that won't catch, and crowns held high above the
  // flames. A stand of them lives through smaller fires (they burn as surface fires, the
  // undergrowth only); fire clears their competitors, so they gain ground where fires come every few
  // decades. A megafire still kills most of them.
  { id: 'sequoia', height: 90, label: 'Giant sequoia', color: [0.21, 0.31, 0.16], mapColor: [0.72, 0.30, 0.16], temp: [4, 17], moist: [0.3, 0.85], age: 0.95, ageW: 0.7, soil: 'deep', slope: 1.0, chem: -0.1, chemW: 2, cold: 1, flam: 0.5, soilBuild: 1.1, fireproof: 0.9, giant: true,
    help: 'The largest trees on Earth (up to about 90 m, thousands of years old), on cool, fairly dry mountain slopes with deep soil. Bark half a metre thick shrugs off smaller fires, and its cones open in the heat of a fire, so it seeds into the ash where fire has cleared the competition. It needs centuries to reach full size.' },
  { id: 'redwood', height: 110, label: 'Coast redwood', color: [0.13, 0.26, 0.14], mapColor: [0.86, 0.44, 0.32], temp: [8, 18], moist: [0.6, 1.1], age: 0.9, ageW: 0.6, soil: 'deep', slope: 1.1, chem: -0.2, chemW: 2, fog: true, cold: 5, flam: 0.4, soilBuild: 1.2, fireproof: 0.8, giant: true,
    help: 'The tallest trees on Earth (over 100 m), in the summer fog a little way in from a cool coast, on deep soil. Thick, tannin-rich bark resists fire and rot; a burnt redwood sprouts again from its trunk and roots.' },
  { id: 'corkoak', height: 20, label: 'Cork oak', autumn: null, color: [0.31, 0.39, 0.19], mapColor: [0.78, 0.64, 0.40], temp: [13, 26], moist: [0.2, 0.6], age: 0.6, ageW: 0.5, soil: 'any', slope: 1.0, chem: -0.1, chemW: 2, cold: 9, flam: 0.6, soilBuild: 1.0, fireproof: 0.75,
    help: 'Evergreen oak of warm, dry country with hot summers (like the Mediterranean), wrapped in thick cork bark: after a fire it sprouts fresh leaves along its scorched branches within weeks.' },
  { id: 'highpine', height: 14, label: 'High pine (five-needle)', color: [0.19, 0.30, 0.22], mapColor: [0.45, 0.80, 0.95], temp: [-8, 6], moist: [0.12, 0.8], age: 0.7, ageW: 0.5, soil: 'thin', slope: 1.7, chem: -0.2, chemW: 2.0, cold: -15, flam: 0.9, soilBuild: 0.6,
    help: 'The five-needle pines of the high mountains (whitebark, limber, bristlecone, stone pine): slow, twisted and centuries old, on thin rocky soil and windswept ridges right up to the tree line, often the last trees standing. Birds cache their big seeds and plant the next ones. Badly hit by blister rust.' },
];
export const OPEN = { label: 'Open ground', color: [0.52, 0.66, 0.30], mapColor: [0.80, 0.84, 0.70], help: 'Gaps, meadow and scrub between trees.' };

let K = SPECIES.length;
const MIXA = [0, 0, 0];
const CONIFER_IDS = ['pine', 'fir', 'spruce', 'larch', 'juniper', 'shorepine', 'sitka', 'cedar', 'sequoia', 'redwood', 'highpine'];
let CONIFER = SPECIES.map((s) => s.conifer || CONIFER_IDS.includes(s.id));
// (mangrove counts as broadleaf; it is evergreen and never turns colour)
// Broadleaf trees give way to conifers with height: their thin leaves and soft wood can't take the
// short, cold growing season and heavy snow. The change is gradual and patchy (aspect, shelter,
// soil), not a line on the mountain. Pioneers (birch, aspen) climb a few degrees higher.
// (a mod's species that names no hardiness of its own: broadleaf gives way to conifer as before)
let BROAD_COLD = SPECIES.map((s, k) => (CONIFER[k] || s.cold !== undefined ? null : s.id === 'birch' || s.id === 'aspen' ? -2.5 : 1.5));
// Leaves cost a tree a whole summer's growth to build. An evergreen keeps the same needles for
// years and can photosynthesise on any mild day; a deciduous tree has to build a new canopy every
// spring and pay it back before autumn. So where the warm season is short — high up a mountain, or
// far enough north — a deciduous tree can't break even, and it gives way to evergreens. `season` is
// the shortest growing season (the share of the year over LEAF_OUT) each deciduous species manages.
const LEAF_OUT = 5; // °C: trees only put on growth above this
const PINE = SPECIES.findIndex((s) => s.id === 'pine');
let scratch = new Float32Array(K);
let fireYears = null, nowYear = 0; // (when each fire burnt, for the fire-resistant trees)
// Trees whose roots partner closely with many kinds of fungi (ectomycorrhizal): forests of them
// carry the richest fungal life (sim/fungi.js). The rest partner with fewer, more general fungi.
const ECTO_IDS = ['pine', 'fir', 'spruce', 'larch', 'birch', 'aspen', 'oak', 'beech', 'alder', 'shorepine', 'sitka', 'corkoak', 'highpine'];
let ECTO = SPECIES.map((s) => s.ecto ?? ECTO_IDS.includes(s.id));

function band(x, lo, hi, soft) {
  return smooth(lo - soft, lo + soft, x) * (1 - smooth(hi - soft, hi + soft, x));
}

/** How well each species suits cell i (writes into `out`); returns the total. */
// How well each tree copes with hot, acid volcanic ground (1 = thrives near the vents)
const GEO_TOL = { pine: 1, shorepine: 0.9, juniper: 0.55, birch: 0.25, corkoak: 0.95 };

/**
 * How much of the year a place is warm enough to grow in (0 … 1): the share of the year its
 * temperature stands above LEAF_OUT, from its annual mean and how far the seasons swing there
 * (maritime climates swing little, continental ones a lot: world.seasonScale). Falls away with
 * height as the mean falls, so the growing season shortens up every mountain.
 */
function growingSeason(world, i, T) {
  const A = Math.max(0.5, seasonParams.swing * (world.seasonScale ? world.seasonScale[i] : 1));
  if (T - A >= LEAF_OUT) return 1;
  if (T + A <= LEAF_OUT) return 0;
  return Math.acos((LEAF_OUT - T) / A) / Math.PI;
}

function suitability(world, i, out) {
  const geo = SF.geoHeat ? SF.geoHeat[i] : 0;
  const T = (SF.vegTemp || SF.temperature)[i]; // the climate the forest has adapted to
  // (wetness averaged over about a year: the trees that grow here answer to the climate, not to one
  // wet spring)
  const m = (SF.soilAvg || SF.soil) ? (SF.soilAvg || SF.soil)[i] : 0.5;
  const age = SF.forestAge[i];
  const soil = SF.humus[i];
  const slope = (SF.standSlope ? SF.standSlope[i] : 0.5) / (SF.gentleSlope || 0.6);
  const chem = world.soilChem ? world.soilChem[i] : 0;
  const near = (SF.nearAvg || SF.nearWater) ? (SF.nearAvg || SF.nearWater)[i] : 0;
  const coastal = SF.coastal ? SF.coastal[i] : 0, dune = SF.dune ? SF.dune[i] : 0;
  const mang = SF.mangrove ? SF.mangrove[i] : 0;
  const spray = SF.spray ? SF.spray[i] : 0, sandy = SF.sandy ? SF.sandy[i] : 0;
  // A patchy ±1.5 °C offset so the broadleaf limit wanders up and down the slopes
  const px = i % SF.N, pz = (i / SF.N) | 0;
  const patch = 1.5 * Math.sin(px * 0.21 + pz * 0.13) * Math.cos(pz * 0.17 - px * 0.08);
  const season = growingSeason(world, i, T);
  // Tree hardiness: the whole table shifted at once, so every species takes this many more degrees
  // of cold (+) or fewer (−). The tree line moves with it (climate.treeLineTemp).
  const hardy = climateParams.hardiness || 0;
  // (how recently fire went through here: 1 this year, fading over about 30 years)
  let fireRecent = 0;
  if (fireYears && SF.fireScar && SF.fireScar[i]) {
    const y = fireYears.get(SF.fireScar[i]);
    if (y !== undefined) fireRecent = Math.exp(-Math.max(0, nowYear - y) / 30);
  }
  let total = 0;
  const here = SF.speciesHere && SF.speciesHere.length === SF.N * SF.N ? SF.speciesHere[i] : null;
  for (let k = 0; k < K; k++) {
    const s = SPECIES[k];
    let f = band(T, s.temp[0], s.temp[1], 3) * band(m, s.moist[0], s.moist[1], 0.08);
    // Cold hardiness: every species has its own limit, from larch and spruce (which take the
    // bitterest cold) through pine and birch to the tropical trees that die at the first frost.
    // The limit wanders up and down the slopes with shelter and aspect, so no species ends at a line.
    if (f > 0 && s.cold !== undefined) f *= smooth(s.cold - hardy, s.cold - hardy + 5, T + patch);
    // Deciduous trees also need a long enough warm season to pay for a new canopy
    if (f > 0 && s.decid) f *= smooth(s.season - 0.07, s.season + 0.07, season + patch * 0.012);
    if (f > 0 && BROAD_COLD[k] !== null) f *= smooth(BROAD_COLD[k] - hardy, BROAD_COLD[k] - hardy + 6, T + patch);
    if (f <= 0) { out[k] = 0; continue; }
    f *= Math.max(0.1, 1 - s.ageW * Math.abs(age - s.age));
    if (s.youngBoost) f *= 1 + s.youngBoost * Math.max(0, 1 - age / 0.4); // thrives in young stands
    if (s.maxAge !== undefined) f *= 1 - smooth(s.maxAge - 0.15, s.maxAge + 0.1, age); // (shaded out entirely as the stand ages)
    if (s.soil === 'deep') f *= 0.2 + 0.8 * smooth(0.15, 0.55, soil);
    else if (s.soil === 'thin') f *= 1 - 0.45 * smooth(0.45, 0.9, soil); // out-competed on rich, deep soil
    else if (s.soil === 'shallow') f *= 1.3 - 0.3 * smooth(0.15, 0.5, soil); // roots in rock cracks: at home on thin mountain soil, fine on deep
    f *= 1 - 0.85 * smooth(s.slope, s.slope + 0.6, slope);
    f *= Math.max(0.08, 1 - Math.abs(chem - s.chem) / s.chemW);
    // Salt spray and sea wind: only the coastal specialists thrive right by the sea (and only there)
    // Mangroves only grow in the tidal mangrove zone, and nothing else can grow there
    if (s.mangrove) f *= smooth(0.1, 0.4, mang) * 4;
    else f *= 1 - 0.95 * smooth(0.1, 0.4, mang);
    if (s.coastal) f *= 0.03 + smooth(0.15, 0.6, Math.max(coastal, dune));
    else f *= 1 - 0.8 * smooth(0.45, 0.95, coastal);
    // Sandy ground and salt spray: hard on ordinary trees, home ground for the coastal ones
    // (Sitka spruce and shore pine thrive on spray-soaked, sandy coastal soil)
    if (s.coastal) f *= (1 + 2.5 * sandy) * (1 + 1.5 * spray);
    else f *= (1 - 0.85 * sandy) * (1 - 0.7 * spray);
    if (s.dune) f *= 0.25 + 6 * dune + 0.6 * (1 - Math.min(1, soil * 1.5)); // dunes and poor, thin coastal soil
    else f *= 1 - 0.7 * dune; // loose, salty dune sand
    // (summer fog: a little way in from a cool coast, out of the salt spray)
    if (s.fog) f *= 0.05 + smooth(0.08, 0.4, coastal) * (1 - 0.8 * spray);
    // (fire-resistant trees gain where fire has been through in the last few decades: they lived,
    // their competitors didn't, and the ash is their seedbed)
    // (without fire they grow slowly and lose out to faster neighbours)
    if (s.fireproof) f *= 0.4 + 2.6 * fireRecent * s.fireproof;
    // Fire-adapted trees (sealed cones that open in a fire): the stand they leave after a burn is
    // theirs, thick and even-aged; long without fire, the shade-tolerant trees overtake them
    if (s.fireSeeding && vegetationParams.fireAdapted !== false) f *= 0.55 + 2.4 * fireRecent * s.fireSeeding;
    // (hot, steaming, acid ground in a volcanic zone, sim/vzones.js: only the hardiest grow near the
    // vents: pines, above all lodgepole/shore pine as in Yellowstone's geyser basins, then juniper and
    // a little pioneer birch; every other tree fades out as the ground gets hotter)
    if (geo > 0.3) {
      const tol = GEO_TOL[s.id] || 0;
      f *= tol + (1 - tol) * (1 - smooth(0.3, 0.6, geo));
    }
    // (round a hydrothermal area's open country, SF.vzOpen: cork oak and the other trees that
    // stand scattered over grassland; the tall forest trees give way)
    const vo = SF.vzOpen ? SF.vzOpen[i] : 0;
    if (s.id === 'corkoak') f *= 1 + 4 * vo;
    else if (vo > 0.05) f *= 1 - 0.75 * vo * Math.min(1, (s.height || 25) / 30);
    // (seed dispersal, sim/dynamics.js: a species grows only where its seeds have reached)
    if (here !== null && k < 31 && !(here & (1 << k))) f *= 0.03;
    if (s.riparian) f *= smooth(0.3, 0.8, near);
    else if (s.nearWater) f *= 0.4 + 0.6 * smooth(0.2, 0.7, near);
    f = f * f; // sharpen: the best-suited species dominate
    out[k] = f;
    total += f;
  }
  return total;
}

/** Tree share of the ground (the rest is open), from plant cover. */
function treeCover(v) { return smooth(0.35, 0.85, v); }

/**
 * Recompute the soil chemistry and the per-cell forest mix: blended colour, flammability and
 * soil-building rate (world.forestColor / forestFlam / forestSoilBuild) and the dominant species.
 */
export function updateForestComposition(world, stride = 1, phase = 0) {
  cacheFields(world); // (the grids, gathered once: see cacheFields)
  const N = SF.N, n = N * N, H = SF.height, V = SF.vegetation;
  if (!world.forestColor) {
    world.forestColor = new Float32Array(n * 3);
    world.forestFlam = new Float32Array(n).fill(1);
    world.forestSoilBuild = new Float32Array(n).fill(1);
    world.domSpecies = new Int8Array(n).fill(-1);
    world.soilChem = new Float32Array(n);
    world.decid = new Float32Array(n);            // deciduous share of the ground
    world.decidColor = new Float32Array(n * 3);   // their summer colour × share
    world.autumnColor = new Float32Array(n * 3);  // their autumn colour × share
    world.pineShare = new Float32Array(n);        // pine share of the ground (fire behaviour)
    world.conifer = new Float32Array(n);          // conifer share of the trees (forest type)
  }
  if (!world.fireproof || world.fireproof.length !== n) {
    world.fireproof = new Float32Array(n);        // how fire-resistant the trees are (0 none … 1 all thick-barked)
    world.giants = new Float32Array(n);           // giant trees' share of the trees (sequoia, redwood)
    world.canopyHeight = new Float32Array(n);     // typical height of the grown trees here (m)
  }
  if (!world.treeRichness || world.treeRichness.length !== n) {
    world.treeRichness = new Float32Array(n);     // how mixed the trees are (0 one kind … 1 many)
    world.ectoShare = new Float32Array(n);        // share of trees partnering closely with fungi
  }
  const TR = world.treeRichness, EC = world.ectoShare;
  fireYears = world.fireLog && world.fireLog.length ? new Map(world.fireLog.map((f) => [f.id, f.endYear ?? f.year])) : null;
  nowYear = seasonParams.year || 1;
  if (!world.fireAdapted || world.fireAdapted.length !== n) world.fireAdapted = new Float32Array(n); // (share of trees whose cones open in fire)
  const FAD = world.fireAdapted;
  const FPR = world.fireproof, GI = world.giants, CHT = world.canopyHeight;
  const CF = world.conifer;
  const PS = world.pineShare;
  const DS = world.decid, DC = world.decidColor, AC = world.autumnColor;
  const C = world.forestColor, F = world.forestFlam, B = world.forestSoilBuild, D = world.domSpecies, CH = world.soilChem;
  // With stride > 1 only every stride-th row is redone (the mix changes slowly, so the map is
  // refreshed in interleaved passes to spread the cost over several steps)
  for (let i = 0; i < n; i++) {
    if (stride > 1 && ((i / N) | 0) % stride !== phase) { i += N - 1; continue; }
    CH[i] = world.rocksEnabled ? ROCK_CHEM[world.rockAt(H[i], i)] : 0;
    // (sulfur left in the soil by volcanic vents and springs, sim/vzones.js: sour, acid ground)
    if (SF.soilSulfur && SF.soilSulfur[i] > 0) CH[i] = Math.max(-1, CH[i] - 1.6 * SF.soilSulfur[i]);
    FPR[i] = 0; FAD[i] = 0; GI[i] = 0; CHT[i] = 0; TR[i] = 0; EC[i] = 0;
    DS[i] = 0; PS[i] = 0; CF[i] = 0; DC[i * 3] = DC[i * 3 + 1] = DC[i * 3 + 2] = 0; AC[i * 3] = AC[i * 3 + 1] = AC[i * 3 + 2] = 0;
    if (V[i] < 0.3) { D[i] = -1; F[i] = 1; B[i] = 1; continue; }
    const total = suitability(world, i, scratch);
    const tc = treeCover(V[i]);
    let r = OPEN.color[0] * (1 - tc), g = OPEN.color[1] * (1 - tc), b = OPEN.color[2] * (1 - tc);
    let flam = 0, build = 0, best = -1, bestShare = 0;
    if (total > 1e-6) {
      for (let k = 0; k < K; k++) {
        const share = (scratch[k] / total) * tc;
        if (share <= 0) continue;
        const s = SPECIES[k];
        r += s.color[0] * share; g += s.color[1] * share; b += s.color[2] * share;
        flam += s.flam * share; build += s.soilBuild * share;
        if (k === PINE) PS[i] = share;
        if (s.fireproof) FPR[i] += (s.fireproof * share) / tc;
        if (s.fireSeeding) FAD[i] += (s.fireSeeding * share) / tc;
        if (s.giant) GI[i] += share / tc;
        CHT[i] += ((s.height || 25) * share) / tc;
        if (ECTO[k]) EC[i] += share / tc;
        const sh = share / tc;
        if (sh > 0.01) TR[i] -= sh * Math.log(sh); // (Shannon diversity of the mix, scaled below)
        if (CONIFER[k]) CF[i] += share / tc;
        if (s.autumn) {
          let a = s.autumn;
          if (s.autumn2) { // vary tree to tree (smoothly, in patches)
            const x = i % N, z = (i / N) | 0, t = 0.5 + 0.5 * Math.sin(x * 0.29 + z * 0.13) * Math.cos(z * 0.21 - x * 0.09);
            a = MIXA; a[0] = s.autumn[0] + (s.autumn2[0] - s.autumn[0]) * t; a[1] = s.autumn[1] + (s.autumn2[1] - s.autumn[1]) * t; a[2] = s.autumn[2] + (s.autumn2[2] - s.autumn[2]) * t;
          }
          DS[i] += share;
          DC[i * 3] += s.color[0] * share; DC[i * 3 + 1] += s.color[1] * share; DC[i * 3 + 2] += s.color[2] * share;
          AC[i * 3] += a[0] * share; AC[i * 3 + 1] += a[1] * share; AC[i * 3 + 2] += a[2] * share;
        }
        if (share > bestShare) { bestShare = share; best = k; }
      }
      flam /= tc; build /= tc;
      TR[i] = Math.min(1, TR[i] / 1.4);
    } else {
      // Nothing suits: the canopy is just generic forest
      const base = [0.15, 0.34, 0.12];
      r += base[0] * tc; g += base[1] * tc; b += base[2] * tc; flam = 1; build = 1;
    }
    C[i * 3] = r; C[i * 3 + 1] = g; C[i * 3 + 2] = b;
    F[i] = flam || 1; B[i] = build || 1; D[i] = best;
  }
}

/** Full mix at one cell for the Inspect readout: [{label, color, share}] sorted, including open ground. */
export function compositionAt(world, i) {
  cacheFields(world);
  const total = suitability(world, i, scratch);
  const tc = treeCover(steadyCover(world, i));
  const out = [];
  if (total > 1e-6) {
    for (let k = 0; k < K; k++) {
      const share = (scratch[k] / total) * tc;
      if (share >= 0.01) out.push({ label: SPECIES[k].label, color: SPECIES[k].mapColor, share });
    }
  }
  if (1 - tc >= 0.01) out.push({ label: OPEN.label, color: OPEN.mapColor, share: 1 - tc });
  return out.sort((a, b) => b.share - a.share);
}

function smooth(e0, e1, x) {
  const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
  return t * t * (3 - 2 * t);
}

/**
 * A sentence on how much cold a species takes, and (if it is deciduous) how long a growing season
 * it needs, for the species help in the overlay legend and the Trees chart.
 */
export function hardinessText(sp) {
  if (sp.cold === undefined) return '';
  const rank = SPECIES.filter((s) => s.cold !== undefined && s.cold < sp.cold).length;
  const how = rank === 0 ? 'the hardiest tree there is' : rank < 4 ? 'one of the hardiest' : sp.cold > 12 ? 'no frost at all' : sp.cold > 4 ? 'little cold' : 'moderate cold';
  // (the Tree hardiness setting shifts the whole table, so quote what it actually comes to here)
  const hardy = climateParams.hardiness || 0;
  const limit = +(sp.cold - hardy).toFixed(1);
  const shift = hardy ? ` (${sp.cold}\u2009°C by nature, ${hardy > 0 ? 'hardier' : 'more tender'} by the Tree hardiness setting)` : '';
  const t = `Cold hardiness: ${how} — it holds where the year averages about ${limit}\u2009°C${shift} and fades out over the 5\u2009°C below that.`;
  if (!sp.decid) return `${t} Evergreen: it keeps its leaves, so it can grow on any mild day, however short the season.`;
  return `${t} Deciduous: it builds a new canopy every spring, so it needs at least about ${Math.round(sp.season * 100)}% of the year above 5\u2009°C to pay for it, and gives way to evergreens where the season is shorter (higher up, or colder country).`;
}

/** Species index by id. */
export const SPECIES_INDEX = Object.fromEntries(SPECIES.map((s, k) => [s.id, k]));

/** After species are added (by a mod): rebuild the tables worked out from the list. */
export function refreshSpecies() {
  K = SPECIES.length;
  CONIFER = SPECIES.map((s) => s.conifer || CONIFER_IDS.includes(s.id));
  BROAD_COLD = SPECIES.map((s, k) => (CONIFER[k] || s.cold !== undefined ? null : s.id === 'birch' || s.id === 'aspen' ? -2.5 : 1.5));
  scratch = new Float32Array(K);
  ECTO = SPECIES.map((s) => s.ecto ?? ECTO_IDS.includes(s.id));
  SPECIES.forEach((s, k) => { SPECIES_INDEX[s.id] = k; });
}

/**
 * The world's grids on one small object of a fixed shape, refreshed once a pass. Reading a field of
 * a world (170 of them, added as a simulation goes along) costs several times what reading a field
 * of a small, settled object does, and this runs over every forested cell on the map.
 */
let SF = null;
const SF_KEYS = ['N', 'coastal', 'dune', 'fireScar', 'forestAge', 'gentleSlope', 'geoHeat', 'height', 'humus', 'mangrove', 'nearAvg', 'nearWater', 'sandy', 'soil', 'soilAvg', 'soilSulfur', 'speciesHere', 'spray', 'standSlope', 'temperature', 'vegTemp', 'vegetation', 'vzOpen'];
function cacheFields(world) {
  if (!SF) { SF = {}; for (const k of SF_KEYS) SF[k] = null; }
  for (let k = 0; k < SF_KEYS.length; k++) SF[SF_KEYS[k]] = world[SF_KEYS[k]];
  return SF;
}

/** Each species' share of the trees at cell i (summing to 1 where any suit), written into `out`. */
export function treeShares(world, i, out) {
  cacheFields(world);
  const total = suitability(world, i, out);
  if (total > 1e-6) for (let k = 0; k < K; k++) out[k] /= total;
  else out.fill(0);
  return out;
}

/**
 * Keep running averages (over roughly a year) of the ground wetness and nearness to water that the
 * tree species answer to (world.soilAvg, world.nearAvg), and of the tree cover (world.vegAvg, which
 * the species graph and readouts weigh the mix by), so the mix of species doesn't swing with the
 * seasons: a spring flood or a flush of leaves doesn't fill the forest with alder for a few weeks. Called every
 * 30 frames.
 */
export function steadySiteInputs(world) {
  const n = world.N * world.N;
  // (a true running mean of everything seen so far for the first ~year of updates, so the averages
  // settle in weeks rather than carrying the season they started in for a year; after that a slow
  // moving average, so they follow a changing climate)
  const fresh = !world.soilAvg || world.soilAvg.length !== n;
  if (fresh) world.siteAvgCount = 0;
  else if (world.siteAvgCount === undefined) world.siteAvgCount = 60; // (a level that already has averages: carry on from them)
  const k = (world.siteAvgCount = (world.siteAvgCount || 0) + 1);
  const rate = Math.max(0.004, 1 / k);
  for (const [src, dst] of [['soil', 'soilAvg'], ['nearWater', 'nearAvg'], ['vegetation', 'vegAvg']]) {
    const S = world[src];
    if (!S) continue;
    if (!world[dst] || world[dst].length !== n) { world[dst] = S.slice(); continue; }
    const D = world[dst];
    for (let i = 0; i < n; i++) D[i] += (S[i] - D[i]) * rate;
  }
}

/**
 * Tree cover for the species readouts: the greater of the cover now and its year's average, so a
 * seasonal dip doesn't hide a forest and forest that has grown back shows at once (the average
 * alone lags a year behind regrowth).
 */
export function steadyCover(world, i) {
  const v = world.vegetation[i], a = world.vegAvg ? world.vegAvg[i] : v;
  // (a real loss, far below the season's dip, or ground under fresh ash, counts at once: it isn't
  // winter, it's gone)
  if (v < a * 0.45 || (world.ashFall && world.ashFall[i] > 0.3)) return v;
  return v > a ? v : a;
}

/**
 * How tall the canopy stands at cell i now (m): the grown height of the species there, times how
 * far the stand has grown (young stands are short), cut down where the wind is strong (exposed
 * ridges and coasts: wind-shorn, stunted trees, down to krummholz). 0 where there's no forest.
 */
export function canopyHeightAt(world, i) {
  const v = world.vegetation[i];
  if (v <= 0.45 || !world.canopyHeight) return 0;
  const grown = world.canopyHeight[i], age = world.forestAge ? world.forestAge[i] : 0.5;
  const wind = world.wind ? world.wind[i] : 0.6;
  const shorn = 1 - 0.55 * Math.max(0, Math.min(1, (wind - 0.75) / 0.7));
  return grown * (0.3 + 0.7 * age) * shorn * Math.min(1, (v - 0.45) / 0.25);
}

