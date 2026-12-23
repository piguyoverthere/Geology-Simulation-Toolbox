// Biomes: what the land surface looks like, decided by plant cover, soil water, slope and height.
// The Natural view blends between them smoothly; the Biomes view shows the hard categories.

import { COAST_BIOMES, coastBiomeAt } from '../sim/coastBiomes.js';
import { FOREST_TYPES, forestTypeAt } from '../sim/forests.js';
import { climateParams, snowAt, treeLineTemp } from '../sim/climate.js';
import { SUCCESSION, successionStage, exposure } from '../sim/vegetation.js';
import { ergAt, coldDesertAt } from '../sim/deserts.js';
import { coastParams, SHORE } from '../sim/coast.js';

const forestBiomes = Object.fromEntries(FOREST_TYPES.map((f) => [f.id, { label: f.label, color: f.color, help: f.help }]));

/** Colours are sRGB 0..1. Order is the legend order. */
export const BIOMES = {
  ...forestBiomes,
  ...COAST_BIOMES,
  fen:       { label: 'Fen (filling pond)', color: [0.50, 0.58, 0.36], help: 'A pond or wet hollow filling in: a mat of sedges and bog moss creeps out over the still water from the shore, floating at first, and the peat it lays down fills the pond. In time the peat lifts the surface out of reach of the ground water and it becomes a bog.' },
  bog:       { label: 'Peat bog',  color: [0.55, 0.47, 0.33], help: 'A raised bog: metres of peat built up from sphagnum moss over thousands of years on cool, flat, waterlogged ground, with dwarf shrubs, cotton grass and a few stunted trees. It holds its own water, so it lasts, and it stores huge amounts of carbon. Drained, it dries out, rots away (giving its carbon off) and turns to heath shrubland.' },
  wetland:   { label: 'Wetland',   color: [0.27, 0.40, 0.31], help: 'Flat, waterlogged ground beside rivers and lakes: marsh and swamp.' },
  grassland: { label: 'Grassland', color: [0.52, 0.66, 0.30], help: 'Moderately moist ground, or slopes too steep for forest.' },
  shrubland: { label: 'Shrubland', color: [0.67, 0.62, 0.37], help: 'Semi-arid scrub and savanna: sparse cover on drying soil.' },
  desert:    { label: 'Sand sea (dunes)', color: [0.88, 0.78, 0.48], help: 'An erg: dunes of loose, wind-blown sand with almost nothing growing. Much rarer than the picture of a desert suggests \u2014 only about a fifth of the hot deserts \u2014 and only on the flattest, driest, lowest ground, where the wind has gathered the sand. Erodes and drifts easily.' },
  rockdesert: { label: 'Rocky desert', color: [0.64, 0.55, 0.43], help: 'The usual desert: hamada and reg \u2014 bare rock, and pavements of wind-polished gravel and stones left behind once the fine dust and sand blew away, with a few hardy shrubs in the washes. Most hot desert looks like this, not like dunes.' },
  sagebrush: { label: 'Sagebrush steppe', color: [0.60, 0.64, 0.52], help: 'Cold desert and semi-desert: grey-green sagebrush and saltbush with bunchgrass between, on dry ground with cold, often snowy winters \u2014 the Great Basin, the high plateaus and the steppes of continental interiors. Burns readily in dry summers; cheatgrass makes that worse.' },
  mesa:      { label: 'Mesa',      color: [0.78, 0.42, 0.24], help: 'A flat-topped hill with cliffs round it (a small one is a butte): a leftover of a plateau. It forms only where the rock lies in level layers with a hard one on top of softer ones, in dry country. The soft rock wears back, the hard cap breaks off in a cliff, and the plateau is eaten away into separate tables, all of one height.' },
  badlands:  { label: 'Badlands',  color: [0.74, 0.62, 0.52], help: 'Dry, steep ground on soft rock (shale, volcanic ash) with hardly a plant on it: every storm cuts it into a maze of gullies and sharp ridges.' },
  barren:    { label: 'Barren',    color: [0.55, 0.43, 0.30], help: 'Bare soil and rock: recently eroded, buried or too steep to grow on.' },
  krummholz: { label: 'Krummholz', color: [0.19, 0.29, 0.20], help: 'The crooked wood: the last trees below the tree line, stunted by wind and cold. Every shoot that climbs above the winter snow is killed by frost and blown grit, so they grow outward instead of upward \u2014 knee-high thickets flagged downwind, bent flat over the rock, often centuries old. They give way upward to alpine meadow and tundra, and downward to ordinary forest in the sheltered gullies.' },
  alpine:    { label: 'Alpine meadow', color: [0.49, 0.63, 0.39], help: 'Treeless herb and grass meadow above the forest, and on the raw ground a glacier has left \u2014 moraine and outwash gravel, stony and free-draining with no soil in it yet. Grasses, sedges, cushion plants and dwarf willow live on it; trees cannot root in it for a very long time.' },
  oxbow:     { label: 'Oxbow lake', color: [0.20, 0.42, 0.52], help: 'A loop of river the river has left: its bends grew until the neck between two of them was cut through, and the river took the short way, leaving the old loop as a curved lake of still water. It slowly silts up and grows over into marsh.' },
  avalancheChute: { label: 'Avalanche chute', color: [0.47, 0.60, 0.30], help: 'A strip down a mountainside where snow avalanches run most winters, snapping any tree that grows tall: alder, willow and avalanche lilies, which bend under the snow and spring back, between walls of old forest. Each run makes the next more likely, so the tracks last.' },
  riparian:  { label: 'Riparian woodland', color: [0.30, 0.55, 0.30], help: 'A strip of willow, alder and cottonwood along a stream, kept green by the water even where the country round is too dry for trees: it shades and cools the water and is where most of the wildlife of dry country lives.' },
  lavaFlow:  { label: 'Basalt lava flow', color: [0.14, 0.13, 0.13], help: 'New lava, cooled to black basalt: bare rock with no soil, rough and cracked. Nothing can root in it yet; only lichens and mosses can live on it.' },
  lavaLichen: { label: 'Lichen lava field', color: [0.50, 0.54, 0.46], help: 'A lava flow crusted over by lichens and mosses, the specialists that need no soil. They rot the rock and trap dust, making the first soil in its cracks; ferns and grasses follow, then, as the basalt weathers, ordinary grassland.' },
  snags:     { label: 'Snag forest', color: [0.50, 0.46, 0.40], help: 'Standing dead trees, killed by fire, beetles or drowning. Snags are full of life: woodpeckers nest in them and insects feed in them. They come down over the years and lie as logs, which hold water and moss, and in wet forest the seedlings come up on them (nurse logs).' },
  beaverMeadow: { label: 'Beaver meadow', color: [0.52, 0.70, 0.36], help: 'The bed of a drained beaver pond: when the beavers have eaten out the trees round them they move on, the dam breaks and the pond drains, leaving flat, wet, silt-rich ground that grows lush grasses and sedges for decades before the forest wins it back.' },
  invweeds:  { label: 'Invasive weedland', color: [0.70, 0.58, 0.36], help: 'Bared ground taken over by exotic weeds and grasses \u2014 cheatgrass, knapweed, thistles \u2014 escaped from the fields, roadsides and towns nearby (Civilization: Invasive weeds). Unlike native weeds they don\u2019t give way to a meadow after a season: they hold the ground, burn often and keep the natives out, until trees seed in from a forest or along a road and shade them out. With no trees near, it can stay weedland for good.' },
  weeds:     { label: 'Annual weedland', color: [0.69, 0.71, 0.35], help: 'The first season after the ground was stripped bare: annual weeds, up in weeks from the seed in the soil and the seed on the wind, flowering, seeding and dying by autumn. They hold nothing \u2014 bare soil between them washes straight off a slope.' },
  perennial: { label: 'Perennial herbs', color: [0.56, 0.68, 0.33], help: 'A few years on from bare ground: perennial herbs and grasses have taken over from the annual weeds, their roots knitting a sward through the top few centimetres of soil. It holds the surface, but nothing deeper.' },
  meadow:    { label: 'Perennial meadow', color: [0.47, 0.64, 0.30], help: 'Grassland left alone for a few decades: the short-lived grasses have given way to deep-rooted perennial bunchgrasses and wildflowers (clover, yarrow, knapweed, scabious, orchids) that come back from the same roots every year. Richer, taller and more flowery than young grassland, full of pollinators, and its roots hold the soil deep. Ploughing, heavy grazing or a stripping takes it back to young grassland.' },
  outwashMeadow: { label: 'Outwash meadow', color: [0.60, 0.64, 0.46], help: 'Open meadow on loose, freshly laid ground: the gravel and sand of river bars and outwash plains, alluvial fans, landslide runouts, glacial till and volcanic ash. It drains at once and has no humus in it, so trees find little to hold to; instead a thin, stony meadow of grasses, fireweed, lupine, mountain avens and dwarf willow grows, the gravel showing between. Over a century or two roots and litter weather it into soil and the forest comes in.' },
  heath:     { label: 'Heather', color: [0.52, 0.40, 0.47], help: 'Heather and the other low woody shrubs, a decade or two after the ground was cleared: slow, evergreen, acid-littered, shading out the grasses. On poor or exposed ground the succession can stop here for a very long time.' },
  brush:     { label: 'Brush', color: [0.40, 0.51, 0.26], help: 'Thickets of willow, birch scrub, bramble and young broadleaves \u2014 decades after clearance and well on the way to forest, which closes over them once the trees are tall enough to shade them out.' },
  dwarfscrub: { label: 'Dwarf shrub mat', color: [0.45, 0.49, 0.35], help: 'What brush becomes up where wind and cold keep anything tall down: mats of dwarf willow, crowberry and prostrate juniper lying flat along the ground, inches high and decades old.' },
  pioneer:   { label: 'Pioneer woodland', color: [0.40, 0.55, 0.27], help: 'Twenty-odd years after the ground was cleared: light-seeded, fast-growing, sun-loving trees (birch, aspen, alder, willow, pine) come up through the brush as an open, sunny young wood. They shelter the shade-tolerant trees that will one day replace them.' },
  pole:      { label: 'Young forest (pole stage)', color: [0.18, 0.36, 0.19], help: 'Thirty-odd years on: a dense, even-aged thicket of young trees all of one height, so crowded the floor beneath is dark and bare. They thin themselves out as they grow, and the shade-tolerant trees come up underneath; it takes decades more to open into mature forest.' },
  parkland:  { label: 'Subalpine parkland', color: [0.33, 0.47, 0.28], help: 'Just below the tree line: clumps and islands of subalpine fir, high pine and larch set in wildflower meadow, where deep, late-lying snow keeps trees off the open ground between.' },
  alpineFlowers: { label: 'Alpine wildflower meadow', color: [0.52, 0.62, 0.38], help: 'Moist, sheltered ground just above the tree line: lush meadow of grasses and wildflowers (lupine, paintbrush, glacier lilies, gentians) crammed into a summer a few weeks long.' },
  alpineHeath: { label: 'Alpine heath', color: [0.47, 0.45, 0.36], help: 'Dwarf shrubs above the tree line: mountain heather, crowberry, bilberry, mountain avens and creeping azalea, ankle- to knee-high, on fairly sheltered slopes where the snow covers them in winter.' },
  alpineTurf: { label: 'Alpine sedge turf', color: [0.55, 0.56, 0.38], help: 'Windswept ridges and shoulders high up: the wind blows the snow off, so the plants face the winter bare. A short, tough, wind-clipped turf of sedges, rushes and grasses, with crusts of lichen.' },
  snowbed:   { label: 'Snowbed', color: [0.45, 0.53, 0.41], help: 'Hollows high up where the snow drifts deep and lies far into summer: a growing season of a few weeks, so only mosses, tiny creeping dwarf willow and a few quick flowers live on the wet ground it leaves.' },
  fellfield: { label: 'Fellfield', color: [0.58, 0.57, 0.52], help: 'High, stony, windswept ground: mostly frost-shattered rock and gravel, with tight cushion plants (moss campion, saxifrages) and crusts of lichen in the gaps. The last plants below the bare rock and ice.' },
  tundra:    { label: 'Sedge tundra', color: [0.56, 0.58, 0.48], help: 'Flat, waterlogged ground too cold for trees: tussocks of cottongrass and sedge, mosses and lichens over cold, wet soil.' },
  mangrove:  { label: 'Mangrove forest', color: [0.13, 0.33, 0.18], help: 'Salt-tolerant forest standing in the tide on warm, sheltered mudflats.' },
  dunes:     { label: 'Coastal dunes', color: [0.86, 0.82, 0.62], help: 'Wind-blown sand behind sand beaches: dune grass, with shore pine on the stabilised dunes.' },
  farmland:  { label: 'Farmland',  color: [0.74, 0.68, 0.40], help: 'Fields cleared, levelled or terraced and irrigated by a town: crops, no forest. Their irrigation draws down the nearest river or lake, and their runoff pollutes it.' },
  canal:     { label: 'Irrigation canal', color: [0.56, 0.52, 0.44], help: 'A stone-lined channel dug from a river or lake out to a town\'s dry fields, carrying water so they can be irrigated; it draws down the river it taps.' },
  timber:    { label: 'Timber plantation', color: [0.16, 0.30, 0.15], help: 'Woodland a town grows for timber, on land where forest grows: planted, left to grow to full forest, clear-felled a stand at a time when grown (bare brown ground with slash), then replanted. A road runs out to each from the town.' },
  mine:      { label: 'Mine', color: [0.30, 0.27, 0.25], help: 'A town\'s mine: an open pit sunk into hard, ore-bearing rock (granite, basalt, gneiss…), deepened year by year. It makes the town richer.' },
  spoil:     { label: 'Spoil heap', color: [0.70, 0.48, 0.26], help: 'The waste rock from a mine, piled beside it: raw and poisonous. Nothing grows on it, little near it, and the water running off it fouls the streams.' },
  sewer:     { label: 'Sewer',     color: [0.30, 0.26, 0.20], help: 'A town\'s drain: a foul channel from the town centre to its outfall, where the town\'s runoff pours into one river or bay instead of seeping out everywhere.' },
  dam:       { label: 'Dam',       color: [0.76, 0.75, 0.72], help: 'A concrete wall across a river valley, a reservoir filling behind it: water for the town; it blocks fish swimming upriver, traps the river\'s sediment and pollutes the river.' },
  quay:      { label: 'Quay (sea wall)', color: [0.62, 0.61, 0.57], help: 'A town\'s armoured shore: raised above the tide and walled, deep water dredged in front (a steep drop-off with no tidal flats). Easy to build harbours on; hard on the sea bed and the water beside it.' },
  harbor:    { label: 'Harbour',   color: [0.50, 0.40, 0.30], help: 'A coastal town\'s docks: home to its fishing boats, which also carry settlers across the water.' },
  industry:  { label: 'Industrial area', color: [0.42, 0.45, 0.50], help: 'A town\'s industry on the water\'s edge: mass-paved, pouring pollution into the water beside it and down the rivers on a very large scale.' },
  towncenter: { label: 'Town centre', color: [0.45, 0.44, 0.44], help: 'A town\'s downtown: entirely paved, solid streets, squares and buildings, sprawling out from its centre as it grows.' },
  estate:    { label: 'Beachfront estate', color: [0.80, 0.74, 0.62], help: 'Houses in their own grounds, on small lots all much the same size, each at the end of a short private driveway: they gather on flat land along the coast, on streets laid out in blocks. A coastal town gives more land to them than to anything but its fields.' },
  town:      { label: 'Town',      color: [0.62, 0.52, 0.48], help: 'Paved streets and buildings: flat, sealed ground where nothing grows.' },
  snow:      { label: 'Snow',      color: [0.95, 0.96, 0.98], help: 'Below freezing with enough moisture, on slopes gentle enough to hold snow.' },
  beach:     { label: 'Sand beach', color: [0.90, 0.83, 0.62], help: 'Sand the waves have laid down: bare ground within reach of the tide and storm surges, where sand gathers on gentle shores; and grassland the sea once covered, its turf stripped (out of the water again it stays beach for decades, then dune grass creeps back and it slowly turns back into grassland).' },
  mudflat:   { label: 'Mudflat', color: [0.46, 0.41, 0.33], help: 'Bare mud within reach of the tide and storm surges, on flat, sheltered shores: floods and drains with every tide.' },
  shingle:   { label: 'Shingle beach', color: [0.60, 0.58, 0.54], help: 'Pebbles and cobbles within reach of the tide and storm surges, on steeper or exposed shores with little sand (black boulders where the rock is basalt).' },
  seacliff:  { label: 'Sea cliff', color: [0.50, 0.46, 0.42], help: 'A steep rock face the waves are undercutting: it retreats as they erode it.' },
  breakwater: { label: 'Breakwater or jetty', color: [0.52, 0.52, 0.50], help: 'A long mound of boulders piled up out at sea off a busy waterfront, a little above high tide, to break the waves before they reach the harbour. The water behind it is calm: the shore erodes less and sand builds up.' },
  dock:      { label: 'Dock (pier)', color: [0.46, 0.40, 0.34], help: 'A paved deck built out over the water from a town\'s waterfront, deep water dredged on both sides for ships to tie up.' },
};

export const DRY_SOIL = 0.28;     // soil moisture below this is arid (desert / mesa)

/**
 * Hard biome category of a cell.
 * @param {import('../core/world.js').World} world
 * @param {number} i      cell index
 * @param {number} slope  rise/run at the cell
 */
/**
 * Which plants live above the tree line at cell i, by how much colder than the tree line it is, how
 * steep, how windswept, how wet and whether the snow drifts into it. Bare, steep or very cold
 * ground is fellfield; hollows where the snow lies late are snowbeds; flat waterlogged ground is
 * sedge tundra; windswept ridges carry sedge turf; moist ground just above the tree line is
 * wildflower meadow; the rest is alpine heath.
 */
export function alpineCommunity(world, i, slope, T, v) {
  const d = treeLineTemp() - T; // (how many degrees colder than the tree line)
  const m = world.moisture ? world.moisture[i] : world.soil ? world.soil[i] : 0.5;
  const hollow = world.valley ? world.valley[i] : 0;
  const g = world.gentleSlope || 0.4; // (steep and flat by this map's own measure: its relief varies)
  if (slope > 2.2 * g || v < 0.2 || (d > 5 && v < 0.35)) return 'fellfield';
  if (hollow > 0.45 && m > 0.4) return 'snowbed';
  if (slope < 0.25 * g && m > 0.55) return 'tundra';
  if (exposure(world, i) > 0.62) return 'alpineTurf';
  if (d < 3 && m > 0.42) return 'alpineFlowers';
  return 'alpineHeath';
}

/** The biome at cell i. With noSnow, snow lying on the ground is looked through to the biome beneath. */
export function classifyBiome(world, i, slope, noSnow = false) {
  const v = world.vegetation[i];
  const soil = world.soil ? world.soil[i] : 0.5;
  const near = world.nearWater ? world.nearWater[i] : 0;
  const T = (world.vegTemp || world.temperature) ? (world.vegTemp || world.temperature)[i] : 12;
  if (world.landUse && world.landUse[i] === 5) return 'harbor';
  if (world.landUse && world.landUse[i] === 6) return 'quay';
  if (world.landUse && world.landUse[i] === 7) return 'dam';
  if (world.landUse && world.landUse[i] === 8) return 'canal';
  if (world.landUse && world.landUse[i] === 9) return 'sewer';
  if (world.landUse && world.landUse[i] === 10) return 'timber';
  if (world.landUse && world.landUse[i] === 11) return 'mine';
  if (world.landUse && world.landUse[i] === 12) return 'spoil';
  if (world.landUse && world.landUse[i] === 13) return 'dock';
  if (world.landUse && world.landUse[i] === 14) return 'breakwater';
  if (world.landUse && world.landUse[i] === 16) return 'estate';
  if (world.landUse && world.landUse[i] === 4 && world.paved[i] > 0.5) return 'industry';
  if (world.landUse && world.landUse[i] === 2 && world.townCore && world.townCore[i]) return 'towncenter';
  if (world.landUse && world.landUse[i] === 2 && world.paved[i] > 0.5) return 'town';
  if (world.landUse && world.landUse[i] === 1) return 'farmland';
  if (!noSnow && snowAt(world, i, slope) > 0.5) return 'snow';
  // The tree line: stunted krummholz where there are still trees, treeless meadow on the glacier's
  // leavings, then tundra
  // New lava: black basalt, then lichen-crusted, until it has weathered into soil
  const fr = world.freshRock ? world.freshRock[i] : 0;
  if (fr > 0.12 && v < 0.45) return fr > 0.5 && v < 0.1 ? 'lavaFlow' : 'lavaLichen';
  if (world.krummholz && world.krummholz[i] > 0.3 && v > 0.2) return 'krummholz';
  if (world.alpine && world.alpine[i] > 0.4 && v > 0.18) return 'alpine';
  if (T < treeLineTemp() - 0.5 && v > 0.12 && v <= 0.66) return alpineCommunity(world, i, slope, T, v); // (high fir forest stays forest)
  if (world.mangrove && world.mangrove[i] > 0.3) return 'mangrove';
  // (land the sea once covered: beach of the kind it became, until plants take it back)
  if (world.beachSand && world.beachSand[i] > 0.35 && v <= 0.66) {
    const bt = world.beachType ? world.beachType[i] : SHORE.sand;
    return bt === SHORE.mudflat ? 'mudflat' : bt === SHORE.shingle || bt === SHORE.basalt ? 'shingle' : 'beach';
  }
  // A sheer sea cliff the waves are cutting back (sim/coast.js), bare of all but the odd clinging plant
  if (world.seaCliff && world.seaCliff[i] && v <= 0.5) return 'seacliff';
  // Bare ground within reach of the tide and the storm surges is shore: mudflat, sand or shingle
  // (or a sea cliff), whatever the waves have made of it (sim/coast.js)
  if (v <= 0.25 && world.meanSea > -999) {
    const reach = world.meanSea + 0.5 * coastParams.tideRange + 1.2 + Math.max(0, world.surge || 0);
    if (world.height[i] < reach && (world.shore ? world.shore[i] >= 0 || world.water[i] > 0.05 : true)) {
      const sh = world.shore ? world.shore[i] : -1;
      if (sh < 0) return slope < 0.18 ? 'mudflat' : 'shingle'; // (flooded well inland: flat ground silts to mud)
      return sh === SHORE.mudflat ? 'mudflat' : sh === SHORE.sand ? 'beach' : sh === SHORE.cliff ? 'seacliff' : 'shingle';
    }
  }
  if (world.dune && world.dune[i] > 0.3 && v <= 0.66) return 'dunes';
  const byTheSea = coastBiomeAt(world, i, slope, v, soil, T); // (sim/coastBiomes.js)
  if (byTheSea === 'saltMarsh' || byTheSea === 'fogDesert') return byTheSea;
  // Ground on its way back from bare: weeds, perennials, heather, then brush (or dwarf mats high up)
  if (world.deadWood && world.deadWood[i] > 0.4 && v > 0.15) return 'snags';
  if (world.riparian && world.riparian[i] > 0.35 && v > 0.5 && (world.moisture ? world.moisture[i] < 0.45 : soil < 0.5)) return 'riparian';
  if (world.oldChannel && world.oldChannel[i] > 0.35 && world.water[i] > 0.25 && world.flowAvg && world.flowAvg[i] < 0.1) return 'oxbow';
  if (world.avalanche && world.avalanche[i] > 0.2 && v > 0.2 && v < 0.66) return 'avalancheChute';
  if (world.beaverPond && world.beaverPond[i] > 0.25 && v > 0.25 && v < 0.7 && world.water[i] < 0.15) return 'beaverMeadow';
  if (world.invWeed && world.invWeed[i] > 0.4 && v > 0.1 && v < 0.62) return 'invweeds';
  if (byTheSea) return byTheSea;
  const st = successionStage(world, i);
  if (st >= 0 && st < SUCCESSION.length - 1) {
    const id = SUCCESSION[st].id;
    if (id === 'brush') return T > treeLineTemp() + 4 ? 'brush' : 'dwarfscrub';
    if (id === 'pioneer' && T < treeLineTemp() + 3) return 'parkland';
    if ((id === 'perennial' || id === 'heath') && world.looseSoil && world.looseSoil[i] > 0.35) return 'outwashMeadow';
    return id;
  }
  // Just below the tree line, open ground with trees in it: islands of trees in meadow
  if (T < treeLineTemp() + 2 && v > 0.3 && v <= 0.66 && slope < 1.5 * (world.gentleSlope || 0.4)) return 'parkland';
  if (v > 0.66) return FOREST_TYPES[forestTypeAt(world, i)].id;
  const peat = world.peat ? world.peat[i] : 0;
  if (peat > 0.8 && !(world.drained && world.drained[i]) && v > 0.25) return 'bog';
  if (peat > 0.15 && !(world.drained && world.drained[i]) && v > 0.15 && world.soil && world.soil[i] > 0.7) return 'fen';
  if (peat > 0.2 && world.drained && world.drained[i] && v > 0.25) return 'shrubland'; // (a drained bog: heath)
  if (near > 0.5 && soil > 0.7 && slope < 0.25 && v > 0.4) return 'wetland';
  // (dry scrub where the winters are cold is sagebrush, not the hot-country scrub)
  const cold = coldDesertAt(world, i);
  if (v > 0.42) {
    if (soil < 0.36) return cold > 0.5 ? 'sagebrush' : 'shrubland';
    // (grassland on loose gravel and sand is outwash meadow; grassland left alone ages into meadow)
    if (world.looseSoil && world.looseSoil[i] > 0.35) return 'outwashMeadow';
    if (world.meadowAge && world.meadowAge[i] > 30) return 'meadow';
    return 'grassland';
  }
  if (v > 0.25 && soil >= DRY_SOIL) return cold > 0.5 ? 'sagebrush' : 'shrubland';
  // Desert is judged by the lie of the land around, not one cell, so it forms whole regions
  const stand = world.standSlope ? world.standSlope[i] : slope;
  if (soil < DRY_SOIL) {
    // (steep and dry is not enough for a mesa: level layers with a hard cap, sim/mesas.js)
    const mk = world.mesaKind ? world.mesaKind[i] : 0;
    if (mk === 1) return 'mesa';
    if (mk === 2) return 'badlands';
    if (stand >= world.gentleSlope * 1.1) return cold > 0.5 && v > 0.08 ? 'sagebrush' : 'rockdesert';
    // Cold dry country is sagebrush wherever anything grows at all
    if (cold > 0.5 && v > 0.08) return 'sagebrush';
    // Dunes only where the sand has gathered; everywhere else, rock and gravel
    return ergAt(world, i) > 0.45 ? 'desert' : 'rockdesert';
  }
  return 'barren';
}
