// Population log: what is changing each town's population, year by year (shown under
// Civilization → Population log). Every place that adds or takes people calls logPop with a cause;
// the amounts are summed per town per year into world.popLog (saved with the level), newest last:
//   { y: year, id: town id, n: town name, c: { cause: people (+ gained, − lost) }, e: [events] }

import { seasonParams } from './climate.js';

/** The causes, in the order they are listed, with how each reads in the log. */
export const POP_CAUSES = {
  births: 'Births and newcomers',
  hunger: 'Left: more people than its land feeds',
  migIn: 'Moved in from other towns',
  migOut: 'Moved away to other towns',
  settlers: 'Sent out to found new villages',
  fire: 'Killed by wildfire',
  flood: 'Killed by floods',
  lava: 'Killed by lava',
  sea: 'Lost to the sea',
  fled: 'Fled a disaster',
  returned: 'Came back after a disaster',
  epidemic: 'Died in an epidemic',
  smoke: 'Died of wildfire smoke',
  smog: 'Died of smog',
  quake: 'Killed by an earthquake',
  tsunami: 'Killed by a tsunami',
  levee: 'Lost when a levee broke',
  eruption: 'Killed by an eruption',
  lahar: 'Killed by lahars',
  invasive: 'Lost clearing invasive pine',
};

const KEEP_YEARS = 40, MAX_ENTRIES = 1500;

function entry(world, t) {
  if (!world.popLog) world.popLog = [];
  const L = world.popLog, y = seasonParams.year || 1;
  // (this year's entries are at the end)
  for (let k = L.length - 1; k >= 0 && L[k].y === y; k--) if (L[k].id === t.id) return L[k];
  const e = { y, id: t.id, n: t.name, c: {} };
  L.push(e);
  // (old years drop off)
  if (L.length > MAX_ENTRIES || (L.length && L[0].y < y - KEEP_YEARS)) {
    let cut = 0;
    while (cut < L.length && (L.length - cut > MAX_ENTRIES || L[cut].y < y - KEEP_YEARS)) cut++;
    L.splice(0, cut);
  }
  return e;
}

/** Record `amount` people gained (+) or lost (−) by town `t` to `cause` (a key of POP_CAUSES). */
export function logPop(world, t, cause, amount) {
  if (!t || !amount || !isFinite(amount)) return;
  const e = entry(world, t);
  e.c[cause] = (e.c[cause] || 0) + amount;
}

/** Record something that happened to a town (founded, abandoned, an outbreak…), as words. */
export function logPopEvent(world, t, text) {
  if (!t) return;
  const e = entry(world, t);
  if (!e.e) e.e = [];
  if (!e.e.includes(text)) e.e.push(text);
}
