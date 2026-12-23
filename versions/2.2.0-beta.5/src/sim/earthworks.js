// What moving earth costs. Cutting hills down, quarrying, filling hollows and digging ship canals
// takes gangs of workers, far more than keeping a road does, and they come out of a town's people:
// the town can feed and house that many fewer while they dig (t.diggers, used in civStep). Only so
// many can be spared at once, so a town digs where it counts: a hill in the way close to the middle
// of a big town first, one out in the country hardly ever.

import { civParams } from './civilization.js';

const SPARE = 0.08; // the share of its people a town can put to digging
const REST = 0.96;  // how fast the gangs go home again (what is left of them after a step)

/** Start of a town's step: some of the workers are done and go back to their lives. */
export function restDiggers(t) { t.diggers = (t.diggers || 0) * REST; if (t.diggers < 0.5) t.diggers = 0; }

/** How much more earth (cells × height) town t can move now. `share`: how far it will stretch itself. */
export function digRoom(t, share = 1) {
  const cost = civParams.earthCost ?? 1;
  return cost > 0 ? Math.max(0, SPARE * share * t.pop - (t.diggers || 0)) / cost : Infinity;
}

/** Take on the workers for moving `volume` of earth. */
export function spendDig(t, volume) {
  t.diggers = (t.diggers || 0) + Math.max(0, volume) * (civParams.earthCost ?? 1);
  t.earthMoved = (t.earthMoved || 0) + Math.max(0, volume);
}

/** How much level ground at (x, z) would be worth: how many people live how near, all towns together. */
export function worthLevelling(world, x, z) {
  let v = 0;
  for (const u of world.towns || []) { const d = Math.hypot(u.x - x, u.z - z) / 9; if (d < 6) v += u.pop / (1 + d * d * d); }
  return v;
}
