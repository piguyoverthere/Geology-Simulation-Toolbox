// The country the sea makes. For some way inland the coast decides what grows as much as rain and
// warmth do: salt spray and wind near the shore, fog drifting in off cold water, winters without hard
// frost, tides running up into the low ground. In order from the water's edge inland:
//
//   salt marsh          low, sheltered ground the highest tides reach, too cool for mangroves
//   maritime heath      windy, salty slopes and cliff tops on cool coasts
//   coastal prairie     deep-rooted grass on windswept terraces above the sea, where trees can't stand the salt
//   coastal scrub       soft-leaved, summer-dry scrub of mild, dry coasts (sage scrub, maquis)
//   maritime forest     the trees nearest the sea, salt-pruned into a low, dense, slanting canopy
//   coastal fog forest  tall forest farther in, watered through dry summers by fog dripping off its needles
//   fog desert          desert right beside a cold sea: hardly any rain, but lichens and a few plants live on fog
//
// world.coastal (salt spray, 0 … 1) and world.seasonScale (how much the sea evens out the seasons:
// 0.5 at the shore … 1.25 far inland) come from sim/coast.js.

import { climateParams } from './climate.js';
import { coastParams } from './coast.js';
import { DRY } from './seaReach.js';

export const COAST_BIOMES = {
  saltMarsh:       { label: 'Salt marsh', color: [0.47, 0.55, 0.33], help: 'Low, sheltered ground that only the highest tides cover: cordgrass, glasswort and rushes that can live with salt, cut by winding tidal creeks. It traps mud and builds itself up as the sea rises, and it takes the force out of storm waves. In warm seas mangroves take its place.' },
  coastHeath:      { label: 'Maritime heath', color: [0.50, 0.46, 0.38], help: 'Windy, salt-sprayed slopes and cliff tops on cool coasts: low mats of heather, crowberry, thrift and gorse, clipped short by the wind. No tree can get its head up.' },
  coastPrairie:    { label: 'Coastal prairie', color: [0.60, 0.69, 0.40], help: 'Grassland on the terraces and headlands above the sea: deep-rooted bunchgrass and wildflowers, kept green well into summer by fog and open by wind and salt.' },
  coastScrub:      { label: 'Coastal scrub', color: [0.55, 0.57, 0.38], help: 'Scrub of mild, dry coasts: sagebrush, buckwheat, rosemary and other soft, scented, grey-green shrubs that grow in the wet winter and drop their leaves in the dry summer (coastal sage scrub, maquis).' },
  maritimeForest:  { label: 'Maritime forest', color: [0.20, 0.40, 0.24], help: 'The trees nearest the sea. Salt spray kills the buds on the windward side, so the canopy grows low, dense and slanting up away from the shore, sheltering the taller forest behind it.' },
  fogForest:       { label: 'Coastal fog forest', color: [0.11, 0.30, 0.22], help: 'Tall forest a little way in from a cool sea, where summer fog drifts in night after night and drips off the needles like rain: the redwoods and Sitka spruce of the Pacific coast. It needs the Ocean fog setting on.' },
  fogDesert:       { label: 'Fog desert', color: [0.76, 0.70, 0.60], help: 'Desert right beside a cold sea, like the Atacama and the Namib: it hardly ever rains, but fog rolls in off the water, and lichens, succulents and beetles live on what they catch of it.' },
};

/** How far the sea's influence reaches cell i, 0 (none) … 1 (the shore). */
export function seaInfluence(world, i) {
  const SC = world.seasonScale;
  return SC ? Math.max(0, Math.min(1, (1.25 - SC[i]) / 0.75)) : world.coastal ? world.coastal[i] : 0;
}

/** The coastal biome at cell i (a key of COAST_BIOMES), or null where the sea doesn't decide it. */
export function coastBiomeAt(world, i, slope, v, soil, T) {
  if (!(world.meanSea > -999) || !world.coastal) return null;
  const spray = world.coastal[i], sea = seaInfluence(world, i);
  if (spray < 0.12 && sea < 0.35) return null;
  const h = world.height[i] - world.meanSea, tide = 0.5 * coastParams.tideRange, fog = climateParams.oceanFog * sea * (h < 20 ? 1 : Math.max(0, 1 - (h - 20) / 12));
  if (h < 0 && !DRY[i]) return null;
  if (!DRY[i] && h < tide + 1 && spray > 0.3 && slope < 0.22 && v > 0.22 && v <= 0.66 && T < 21) return 'saltMarsh';
  if (v > 0.66) {
    if (spray > 0.6) return 'maritimeForest';
    if (fog > 0.18 && T > 5 && T < 17) return 'fogForest';
    return null;
  }
  if (soil < 0.24 && v < 0.35) return fog > 0.15 && T < 26 ? 'fogDesert' : null;
  if (v <= 0.22 || spray < 0.2) return null;
  if (T < 10 && (spray > 0.45 || slope > 0.35)) return 'coastHeath';
  if (soil < 0.42 && T >= 10) return 'coastScrub';
  return spray > 0.3 && slope < 0.6 ? 'coastPrairie' : null;
}
