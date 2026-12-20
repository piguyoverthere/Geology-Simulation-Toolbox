// Weather: storms that cross the map.
//
// Real rain doesn't fall evenly everywhere: it comes in storms, regional, ragged patches of cloud
// carried along by the prevailing wind. Each storm here is a cluster of rain cells that drift
// around inside it, with heavier and lighter bands that shift as it goes. It rains hardest where
// the ground forces its air upward (windward slopes: the same orographic effect as the
// Precipitation overlay).
//
// Fuel: a storm carries a fixed store of water vapour. Every drop it rains out is gone, and it
// rains out fastest while climbing over mountains, so storms that cross a range arrive on the far
// side weakened or spent: the *rain shadow*. Passing over the sea or a lake tops the store back up.
// When the fuel runs out the storm breaks up.
//
// Rain or snow is decided at the cloud base above each spot (see climate.cloudTempAt), which
// includes today's season. Rain goes straight into the water simulation, so storms raise streams
// and can trigger floods and landslides. Snow piles onto the snowpack. Through a winter, storm
// after storm builds the pack up on the mountains. In spring the warmth melts it, and the meltwater
// (climate.updateSnow) swells the rivers: the spring flood.
//
// Wet season: from late October to mid-March storms are practically constant.
//
// Mountain storms: the wet season reaches the high country first. From mid-September through
// mid-March storms build over the ranges one after another and cling to the peaks, so the mountains
// get many storms weeks before the lowlands; with cold air aloft they fall as snow, building the
// high snowpack. The rest of the year storms are the ordinary, travelling kind.
// Snow comes only from storms (unless the Storms slider is at 0).
//
// Thunderstorms: in warm weather the air near the ground is warm and buoyant, and storms grow into
// towering, compact, violent cumulonimbus cells: short-lived, with intense downpours, and with
// lightning. A strike on forest can start a wildfire, most easily in dry woodland and in resinous
// pine, and much less often where the downpour has soaked everything ("dry lightning" at the edge
// of a storm, or under a storm that has rained itself out, is the dangerous kind). A strike often
// smoulders for a while (a *holdover* fire) and only breaks out once the rain has moved on.
// *Dry* thunderstorms (common in dry summers and hot weather) are high-based: their rain
// evaporates on the way down (virga) but their lightning still reaches the ground.
//
// world.storms: [{ x, z, vx, vz, r, lobes, fuel, peak, age, life, thunder, … }] (grid cells,
// simulated seconds). world.strikes: recent lightning strikes for the renderer.

import { climateParams, seasonParams, cloudTempAt, seasonalRain, seasonalSnow, snowLiftAt, drySeason, coldSnapActive } from './climate.js';
import { createNoise2D } from '../core/noise.js';

export const weatherParams = {
  lightning: 1,    // how often thunderstorms throw lightning (0 = never)
};

const noise = createNoise2D(911);

export function weatherStep(world, simDt) {
  const p = climateParams, N = world.N;
  if (!world.storms) world.storms = [];
  if (!world.strikes) world.strikes = [];
  if (!world.holdovers) world.holdovers = [];
  holdovers(world, simDt);
  galeStep(world, simDt);
  const list = world.storms;
  // New storms arrive from upwind: more often in winter, and hardly at all in a dry summer
  // (fewer than before, since each one covers so much more ground)
  let rate = 0.012 * p.storms * seasonalRain();
  // …and hot weather adds thunderstorms that bubble up over the land
  rate *= 1 + 1.5 * thunderChance(world);
  const nRegular = list.reduce((c, s) => c + (s.mountain ? 0 : 1), 0);
  // The wet season (late October to mid-March): one storm after another, so there's practically
  // always a storm somewhere; if the map falls quiet, the next one rolls in almost at once
  const wet = wetSeason();
  if (wet > 0) rate *= 1 + 1.5 * wet * (nRegular < 2 ? 15 : 1);
  if (Math.random() < rate * simDt && nRegular < 8) list.push(newStorm(world));
  // Mountain storms: the autumn storm season reaches the high country weeks before the lowlands.
  // Moist air forced up over the ranges breeds storms that cling to the peaks, and as soon as it's
  // cold aloft they come down as snow: the first snowstorms of the year build the high snowpack
  // while the lowlands are still dry.
  // They come in waves: a run of storm fronts rolls in off the ocean one after another, then a break
  // of a few days before the next wave (about two waves a month in the season)
  const nMountain = list.reduce((c, s) => c + (s.mountain ? 1 : 0), 0);
  const wave = snowWave(world);
  // (even more of them in the depths of winter)
  const deepWinter = seasonParams.enabled ? 1 + 0.6 * smooth(0.68, 0.74, seasonParams.phase) * (1 - smooth(0.9, 0.96, seasonParams.phase)) : 1;
  const mRate = 0.1 * p.snowstorms * deepWinter * mountainSeason() * wave * (nMountain === 0 ? 4 : 1);
  if (mRate > 0 && Math.random() < mRate * simDt && nMountain < 5) list.push(newMountainStorm(world));

  const a = (p.windAngle * Math.PI) / 180, wx = Math.cos(a), wz = Math.sin(a);
  const D = world.water, S = world.snow, P = world.precip, W = world.lastWet, now = world.time, H = world.height;
  const SM = world.soil, V = world.vegetation, G_PAVED = world.paved, GWT = world.groundwater;
  if (!world.snowingAt || world.snowingAt.length !== N * N) world.snowingAt = new Float32Array(N * N).fill(-1e9);
  const SNW = world.snowingAt;
  const lowCut = lowlandCut(world);
  // In a cold snap every storm snows down to the lowlands (and doesn't rain the snow away)
  const snapNow = coldSnapActive(world);
  // Snow per storm-second scales with season speed, so a season gets the same snow at any speed
  const sf = seasonParams.enabled ? seasonParams.speed : 1;
  const monthSnow = seasonalSnow(); // (the Climate timeline's snowfall for this time of year)
  const sea = world.seaLevel;
  for (let s = list.length - 1; s >= 0; s--) {
    const st = list[s];
    st.age += simDt;
    // Once the fall storm season is over, the mountain storms break up
    if (st.mountain && seasonParams.enabled && mountainSeason() < 0.05) st.life = Math.min(st.life, st.age + 10);
    // Steered by the wind, with a slow wander of its own
    const wob = Math.sin(st.age * 0.05 + st.seed) * 0.6;
    const dx = wx * Math.cos(wob) - wz * Math.sin(wob), dz = wz * Math.cos(wob) + wx * Math.sin(wob);
    st.vx += (dx * st.speed - st.vx) * 0.02 * simDt; st.vz += (dz * st.speed - st.vz) * 0.02 * simDt;
    // Snowstorm fronts slow and stall as they pile up against the mountains, unloading their snow
    let slow = 1;
    if (st.mountain) {
      const ci = Math.min(N - 1, Math.max(0, Math.round(st.z))) * N + Math.min(N - 1, Math.max(0, Math.round(st.x)));
      slow = 1 - 0.8 * smooth(st.hLow, st.hHigh, H[ci]);
    }
    st.x += st.vx * simDt * slow; st.z += st.vz * simDt * slow;
    // Rain cells churn around inside the storm, growing and fading
    for (const l of st.lobes) {
      l.a += l.spin * simDt;
      l.ox = Math.cos(l.a) * l.d; l.oz = Math.sin(l.a) * l.d;
      l.w = st.mountain || st.arctic ? 0.85 + 0.15 * Math.sin(st.age * l.pulse + l.ph) : 0.55 + 0.45 * Math.sin(st.age * l.pulse + l.ph);
    }
    // Spent (out of fuel), past its life, or blown off the map
    const fuelF = smooth(0.08, 0.3, st.fuel);
    const fade = Math.min(1, st.age / 10, (st.life - st.age) / 10) * fuelF;
    if (fade <= 0 || (st.age > 20 && (st.x < -st.r * 1.5 || st.z < -st.r * 1.5 || st.x > N + st.r * 1.5 || st.z > N + st.r * 1.5))) {
      list.splice(s, 1); continue;
    }
    st.strength = fade * st.peak;
    const r = st.r * 1.4;
    const x0 = Math.max(1, Math.floor(st.x - r)), x1 = Math.min(N - 2, Math.ceil(st.x + r));
    const z0 = Math.max(1, Math.floor(st.z - r)), z1 = Math.min(N - 2, Math.ceil(st.z + r));
    let snowCells = 0, cells = 0, total = 0, overWater = 0;
    const nt = st.age * 0.015;
    // Big storms: sample the rain pattern on a 2×2 grid (it's smooth at that scale), then rain on
    // every cell
    const b = st.r > 60 ? 3 : st.r > 24 ? 2 : 1;
    for (let zb = z0; zb <= z1; zb += b) {
      for (let xb = x0; xb <= x1; xb += b) {
        const q = intensityAt(st, xb + (b - 1) / 2, zb + (b - 1) / 2, nt);
        if (q <= 0.01) continue;
        for (let z = zb; z < zb + b && z <= z1; z++) for (let x = xb; x < xb + b && x <= x1; x++) {
        const i = z * N + x;
        // Heaviest on windward slopes, light in rain shadows
        // A dry thunderstorm's rain mostly evaporates on the way down (virga): little reaches the ground
        let amount = st.strength * q * (0.35 + 1.3 * (P ? P[i] : 0.5)) * simDt * (st.dry ? 0.08 : 1);
        // Mountain storms drop most of their load on the high ground
        if (st.mountain) amount *= 0.2 + 1.3 * smooth(st.hLow, st.hHigh, H[i]);
        // Snow or rain at the cloud base. Below the snow level (the lowlands) storms bring rain, except
        // for the one or two Arctic outbreaks a winter that bring snow right down to sea level
        let snow = S ? smooth(1, -1, cloudTempAt(world, i) - (st.arctic || snapNow ? 4 : 0)) : 0;
        if (snow > 0 && !st.arctic && !st.lowlandSnow && !snapNow && H[i] < lowCut + 2) snow *= smooth(lowCut - 1, lowCut + 2, H[i]);
        if (snow > 0) {
          // Snow is spread more evenly than rain (it drifts on the wind instead of being wrung out
          // on the windward slopes), so rain shadows get less but not much less
          const shadow = (0.6 + 0.8 * (P ? P[i] : 0.5)) / (0.35 + 1.3 * (P ? P[i] : 0.5));
          // The high ground is snowier: air forced up over a range drops far more of its water
          // there (Snow with height), and the Climate timeline's snowfall month scales it
          const lift = snowLiftAt(world, i) * monthSnow;
          S[i] = Math.min(6, S[i] + amount * shadow * lift * (st.arctic || st.lowlandSnow ? 0.26 : st.mountain ? 0.18 : 0.15) * snow * sf);
          // Mark it as snowing here: falling snow chills the air, so the ground barely melts it meanwhile
          if (snow > 0.3) SNW[i] = now;
        }
        // Rain on snow: warm rain falling on a snowpack melts it fast (the usual end of lowland snow
        // in a maritime climate), and the meltwater runs off with the rain
        if (snow < 0.5 && S && S[i] > 0) {
          const m = Math.min(S[i], amount * (1 - snow) * 1.5);
          S[i] -= m;
          D[i] += m * 0.3;
        }
        if (snow < 1) {
          // Most rain soaks into the ground: on all but saturated or sealed ground, a storm's rain
          // goes into the soil, and reaches the streams underground. Water running over the
          // surface (overland flow) needs ground that is already full, bare rock or pavement.
          // (At the scale of a map cell, the thin film that does run off would be far too small
          // to see anyway: it is the streams and rivers it feeds that show.)
          const sm = SM ? SM[i] : 0.5, veg = V[i];
          const sealed = Math.max(G_PAVED ? G_PAVED[i] : 0, 1 - smoothSat(0.05, 0.3, sm + veg)); // (bare rock and pavement shed it)
          // (even soaked ground sheds only part of it: the rest moves down through the ground)
          const runoff = H[i] < sea ? 1 : Math.min(0.55, 0.04 + 0.35 * smoothSat(0.8, 1, sm) + 0.45 * sealed) * (1 - 0.3 * veg);
          const fall = amount * 0.045 * (1 - snow);
          D[i] += fall * runoff * (H[i] < sea ? 1 : 0.6);
          if (H[i] >= sea) {
            // The rest soaks in: the soil first, then on down to the water table, which feeds the
            // streams from below over the following days (sim/groundwater.js)
            const soak = fall * (1 - runoff);
            if (SM) SM[i] = Math.min(1, sm + soak * 0.3);
            if (GWT) GWT[i] = Math.min(1, GWT[i] + soak * 0.15);
          }
          W[i] = now;
        }
        total += amount; cells++;
        if (snow > 0.5) snowCells++;
        if (H[i] < sea || D[i] > 1) overWater++;
        }
      }
    }
    st.snow = cells ? snowCells / cells : 0;
    // Raining uses up the storm's water vapour; open water feeds it
    const area = Math.PI * st.r * st.r;
    st.fuel -= (total / area) * (st.thunder ? 0.05 : 0.03);
    st.fuel = Math.min(st.maxFuel, st.fuel + (overWater / area) * 0.004 * simDt);

    if (st.thunder && weatherParams.lightning > 0) lightning(world, st, simDt);
  }
}

/** Precipitation intensity 0..~1 at (x, z) from storm st: a ragged cluster of rain cells. */
export function intensityAt(st, x, z, nt = st.age * 0.015) {
  let q = 0;
  for (const l of st.lobes) {
    const ddx = x - st.x - l.ox, ddz = z - st.z - l.oz, r2 = l.r * l.r;
    const d2 = ddx * ddx + ddz * ddz;
    if (d2 >= r2) continue;
    const t = 1 - d2 / r2;
    q += t * t * l.w;
  }
  if (q <= 0) return 0;
  // Bands and holes that drift through the storm
  const s = 5 + st.r * 0.25; // band size scales with the storm
  const n = noise((x - st.x) / s + st.seed, (z - st.z) / s + nt);
  // Regional snowstorms are a broad, even blanket; other storms are ragged with holes
  return st.mountain || st.arctic ? Math.min(1, q) * (0.8 + 0.25 * n) : Math.min(1.2, q) * Math.max(0, 0.45 + 0.75 * n);
}

/** Lightning: strikes the ground under a thunderstorm; can ignite forest. */
function lightning(world, st, simDt) {
  const N = world.N;
  // Dry thunderstorms throw more ground strikes (and nothing to douse them)
  if (Math.random() > 0.06 * weatherParams.lightning * st.strength * (st.dry ? 1.6 : 1) * simDt) return;
  // Somewhere under the storm; strikes favour tall things: high ground and trees
  let best = -1, bh = -Infinity;
  for (let k = 0; k < 4; k++) {
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * st.r * 1.1;
    const x = Math.round(st.x + Math.cos(a) * d), z = Math.round(st.z + Math.sin(a) * d);
    if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue;
    const i = z * N + x;
    const h = world.height[i] * 0.3 + 4 * world.vegetation[i] + Math.random() * 3;
    if (h > bh) { bh = h; best = i; }
  }
  if (best >= 0) strike(world, best);
}

/**
 * A lightning strike at cell i: draws the bolt and may start a fire. Fire needs fuel; dry ground,
 * a dry season and resinous trees (pine) catch far more easily, and a soaking downpour (water on
 * the ground) usually smothers it. A natural strike usually smoulders first (a holdover fire);
 * `direct` (the Lightning tool) ignites at once if it catches.
 */
export function strike(world, i, direct = false) {
  const N = world.N, V = world.vegetation;
  if (!world.strikes) world.strikes = [];
  if (!world.holdovers) world.holdovers = [];
  world.strikes.push({ x: i % N, z: (i / N) | 0, age: 0, seed: Math.random() * 1000, top: (world.cloudBase ? world.cloudBase[i] : world.height[i] + 8) + 4 });
  world.lightningCount = (world.lightningCount || 0) + 1;
  world.dirty = true;
  if (V[i] < 0.2 || world.fire[i] > 0 || world.water[i] > 0.15 || (world.snow && world.snow[i] > 0.02)) return false;
  const soil = world.soil ? world.soil[i] : 0.5;
  const flam = world.forestFlam ? world.forestFlam[i] : 1;
  const pine = world.pineShare ? world.pineShare[i] : 0;
  const chance = 0.55 * (1 + drySeason()) * Math.min(1.5, flam) * (1 - smooth(0.35, 0.85, soil)) * (1 + 1.5 * pine) * smooth(0.2, 0.7, V[i]);
  if (direct) {
    if (Math.random() < Math.min(1, 0.35 + chance * 2)) { world.fire[i] = 0.7; world.lightningFires = (world.lightningFires || 0) + 1; return true; }
    return false;
  }
  if (Math.random() < chance) world.holdovers.push({ i, t: 4 + Math.random() * 20 });
  return false;
}

/** Smouldering strikes: once the rain has moved on, those that survived break out into fire. */
function holdovers(world, simDt) {
  const list = world.holdovers;
  for (let k = list.length - 1; k >= 0; k--) {
    const h = list[k];
    // A soaking puts most of them out; dry ground and pine keep them alive
    const wet = world.water[h.i] > 0.05;
    const keep = (world.soil ? 1 - world.soil[h.i] : 0.5) + (world.pineShare ? world.pineShare[h.i] : 0);
    if (wet && Math.random() < 0.02 * simDt / Math.max(0.2, keep)) { list.splice(k, 1); continue; }
    if (!wet) h.t -= simDt;
    if (h.t <= 0) {
      list.splice(k, 1);
      if (world.vegetation[h.i] > 0.3 && world.fire[h.i] <= 0 && !(world.snow && world.snow[h.i] > 0.02)) {
        world.fire[h.i] = 0.6;
        world.lightningFires = (world.lightningFires || 0) + 1;
      }
    }
  }
}

/**
 * How active the mountain storm season is (0..1). With Seasons on it switches on in mid-September,
 * is in full swing from October through the winter, and fades out in early spring. Without
 * seasons, mountain storms come at a steady moderate rate.
 */
function mountainSeason() {
  if (!seasonParams.enabled) return 0.4;
  const ph = seasonParams.phase;
  // Starts in mid-September, then one snowstorm after another builds over the peaks right through
  // the wet season, ending around mid-March. The rest of the year storms are the ordinary kind
  // (mostly rain, or snow only where it's cold enough).
  return smooth(0.46, 0.52, ph) * (1 - smooth(0.97, 0.995, ph));
}

/**
 * The wet season, 0..1 (with Seasons on): from late October to mid-March storms are practically
 * constant (the winter storm track sits over the region). Phase 0.6 ≈ 25 October, 0.986 ≈ 15 March.
 */
export function wetSeason() {
  if (!seasonParams.enabled) return 0;
  const ph = seasonParams.phase;
  return smooth(0.57, 0.6, ph) * (1 - smooth(0.975, 0.995, ph));
}

/**
 * Bring a storm in at (x, z) (the Storm tool). It's a snowstorm or a rainstorm depending on how
 * cold it is up there; `thunder` makes it a thunderstorm instead. Slow-moving, so it stays where
 * it was called for a while.
 */
export function spawnStormAt(world, x, z, r, thunder = false) {
  if (!world.storms) world.storms = [];
  const N = world.N, i = Math.min(N - 1, Math.max(0, Math.round(z))) * N + Math.min(N - 1, Math.max(0, Math.round(x)));
  const st = newStorm(world, { thunder });
  const cold = cloudTempAt(world, i) < 0;
  const a = (climateParams.windAngle * Math.PI) / 180;
  st.x = x; st.z = z; st.r = r;
  st.lobes = makeLobes(r, cold && !thunder);
  st.speed = 0.3; st.vx = Math.cos(a) * 0.3; st.vz = Math.sin(a) * 0.3;
  st.thunder = thunder; st.dry = false; st.arctic = false;
  if (cold && !thunder) {
    st.mountain = true; st.hLow = -1e9; st.hHigh = -1e9 + 1; // an even snow blanket over the area
    st.lowlandSnow = true; // snows right down to the lowest ground
    startColdSnap(world, 0.5);
  }
  st.fuel = st.maxFuel = 1.3; st.peak = thunder ? 1.8 : 1.2;
  st.age = 0; st.life = 60 + Math.random() * 30;
  world.storms.push(st);
  return st;
}

function makeLobes(r, smooth) {
  const lobes = [], nl = smooth ? 4 : 3 + Math.floor(Math.random() * 4);
  for (let k = 0; k < nl; k++) {
    lobes.push({
      a: Math.random() * Math.PI * 2, d: (k === 0 ? 0 : (smooth ? 0.3 : 0.35) + Math.random() * (smooth ? 0.4 : 0.55)) * r,
      r: r * (k === 0 ? (smooth ? 1 : 0.75) : (smooth ? 0.6 : 0.35) + Math.random() * (smooth ? 0.3 : 0.45)),
      spin: (Math.random() - 0.5) * (smooth ? 0.01 : 0.03), pulse: (smooth ? 0.01 : 0.03) + Math.random() * (smooth ? 0.02 : 0.06),
      ph: Math.random() * 6, ox: 0, oz: 0, w: 1,
    });
  }
  return lobes;
}

/**
 * Waves of snowstorms: 1 while a wave of fronts is rolling in, near 0 in the breaks between waves
 * (about two waves a month, each lasting around a week).
 */
function snowWave(world) {
  const t = seasonParams.enabled ? seasonParams.phase * 24 : (world.time || 0) / 120;
  const f = t - Math.floor(t);
  return 0.08 + 0.92 * smooth(0, 0.08, f) * (1 - smooth(0.45, 0.6, f));
}

/** A regional snowstorm front rolling in onto the high ground. */
function newMountainStorm(world) {
  const N = world.N, H = world.height;
  // Rough height percentiles of the map: where "high ground" starts
  const sample = [];
  for (let k = 0; k < 1500; k++) sample.push(H[(Math.random() * N * N) | 0]);
  sample.sort((a, b) => a - b);
  const hLow = sample[Math.floor(sample.length * 0.55)], hHigh = sample[Math.floor(sample.length * 0.9)];
  // Over any part of the high ground (not just the very highest peaks), so every range gets them
  const cut = hLow + 0.4 * (hHigh - hLow);
  let best = -1;
  for (let k = 0; k < 200 && best < 0; k++) {
    const i = (Math.random() * N * N) | 0;
    if (H[i] >= cut) best = i;
  }
  if (best < 0) best = (Math.random() * N * N) | 0;
  const p = climateParams, a = (p.windAngle * Math.PI) / 180;
  // A regional system, a third to half of the map across. It forms upwind and rolls in onto the
  // range with the wind, stalling over the high ground
  const r = N * (0.17 + Math.random() * 0.08);
  const sp = seasonParams.enabled ? Math.max(1, seasonParams.speed) : 1;
  const speed = (0.6 + Math.random() * 0.4) * sp;
  const dist = r * 0.8 + Math.random() * N * 0.15;
  const tx = best % N, tz = (best / N) | 0;
  const lobes = [];
  const nl = 3 + Math.floor(Math.random() * 2);
  for (let k = 0; k < nl; k++) {
    lobes.push({
      a: Math.random() * Math.PI * 2, d: (k === 0 ? 0 : 0.3 + Math.random() * 0.4) * r,
      r: r * (k === 0 ? 1.0 : 0.6 + Math.random() * 0.3), spin: (Math.random() - 0.5) * 0.01,
      pulse: 0.01 + Math.random() * 0.02, ph: Math.random() * 6, ox: 0, oz: 0, w: 1,
    });
  }
  const fuel = 1 + Math.random() * 0.4;
  return {
    x: tx - Math.cos(a) * dist, z: tz - Math.sin(a) * dist, vx: Math.cos(a) * speed, vz: Math.sin(a) * speed, speed, r, lobes,
    thunder: false, dry: false, mountain: true, hLow, hHigh: Math.max(hHigh, hLow + 1),
    fuel, maxFuel: fuel * 1.2, peak: 1.0 + Math.random() * 0.4,
    // A few days each (seconds of play); shorter at fast season speeds so they stay seasonal
    age: 0, life: (dist / speed) + (45 + Math.random() * 40) / sp,
    strength: 0, snow: 0, seed: Math.random() * 1000,
  };
}

/**
 * A cold snap: Arctic air sits over the region for a week or two (length 1 ≈ 12 days), so snow that
 * falls on the lowlands stays instead of melting the next day.
 */
export function startColdSnap(world, length = 1) {
  if (seasonParams.enabled) world.coldSnapUntil = (seasonParams.phase + 0.033 * length) % 1;
  else world.coldSnapUntil = (world.time || 0) + 400 * length;
  world.coldSnapSeasons = seasonParams.enabled;
}

/** Height below which ordinary storms rain (the lowlands): the lower ~45% of the map. */
function lowlandCut(world) {
  if (world.lowCut === undefined || (world.lowCutAge = (world.lowCutAge || 0) + 1) > 200) {
    const H = world.height, n = H.length, s = [];
    for (let k = 0; k < 600; k++) s.push(H[(Math.random() * n) | 0]);
    s.sort((a, b) => a - b);
    world.lowCut = s[Math.floor(s.length * 0.45)];
    world.lowCutAge = 0;
  }
  return world.lowCut;
}

/** Share of new storms that are thunderstorms: they need warm, buoyant air near the ground. */
function thunderChance(world) {
  return 0.75 * smooth(14, 24, climateParams.seaTemp + (world.seasonT || 0));
}

function newStorm(world, force = null) {
  const N = world.N, p = climateParams;
  const a = (p.windAngle * Math.PI) / 180, wx = Math.cos(a), wz = Math.sin(a);
  // Warm weather breeds thunderstorms: compact, violent and short-lived
  const thunder = force ? !!force.thunder : Math.random() < thunderChance(world);
  // One or two Arctic outbreaks a winter: cold air pours in from the interior and a storm meeting it
  // brings snow all the way down to the lowlands
  // (each winter gets one or two, on random dates between mid-December and late February)
  const ph = seasonParams.phase;
  let a2 = world.arctic;
  if (!a2 || (seasonParams.enabled && ph > 0.3 && ph < 0.5 && a2.used)) {
    const n = Math.random() < 0.5 ? 1 : 2, dates = [];
    for (let k = 0; k < n; k++) dates.push(0.74 + Math.random() * 0.2);
    a2 = world.arctic = { dates: dates.sort(), count: 0, used: false };
  }
  let arctic = false;
  if (!force && seasonParams.enabled && !thunder && a2.count < a2.dates.length && ph >= a2.dates[a2.count] && ph < 0.97) {
    arctic = true; a2.count++; a2.used = true;
    startColdSnap(world, 1);
  }
  // Frontal storms are big, regional systems; thunderstorms are smaller cells (but still sizeable);
  // an Arctic outbreak storm is the biggest of all, blanketing the lowlands
  const r = arctic ? N * (0.55 + Math.random() * 0.1) : thunder ? 14 + Math.random() * 16 : 30 + Math.random() * 50;
  // Pick a spot on the map and start upwind of it, just off the edge
  const tx = Math.random() * N, tz = Math.random() * N, m = r * 0.6;
  const back = Math.min(
    Math.abs(wx) > 1e-3 ? (wx > 0 ? tx + m : N + m - tx) / Math.abs(wx) : Infinity,
    Math.abs(wz) > 1e-3 ? (wz > 0 ? tz + m : N + m - tz) / Math.abs(wz) : Infinity);
  // Thunderstorms often build over the land itself rather than blowing in
  const inland = thunder && Math.random() < 0.6;
  let cx = inland ? tx : tx - wx * back, cz = inland ? tz : tz - wz * back;
  if (arctic) {
    // Cold air pours out over the whole lowland at once: centre the storm on the low ground
    const cut = lowlandCut(world), H = world.height;
    let sx = 0, sz = 0, cnt = 0;
    for (let k = 0; k < 800; k++) {
      const i = (Math.random() * N * N) | 0;
      if (H[i] < cut) { sx += i % N; sz += (i / N) | 0; cnt++; }
    }
    if (cnt) { cx = sx / cnt; cz = sz / cnt; }
    // (pulled toward the middle of the map so it blankets all the low ground, both sides of a range)
    cx = cx * 0.5 + N * 0.25; cz = cz * 0.5 + N * 0.25;
  }
  const speed = arctic ? 0.8 + Math.random() * 0.4 : (thunder ? 1.2 : 2.2) + Math.random() * 1.6; // cells per simulated second
  // A ragged cluster of 3–6 rain cells
  const lobes = [];
  const nl = 3 + Math.floor(Math.random() * 4);
  for (let k = 0; k < nl; k++) {
    lobes.push({
      a: Math.random() * Math.PI * 2, d: (k === 0 ? 0 : 0.35 + Math.random() * 0.55) * r,
      r: r * (k === 0 ? 0.75 : 0.35 + Math.random() * 0.45), spin: (Math.random() - 0.5) * 0.03,
      pulse: 0.03 + Math.random() * 0.06, ph: Math.random() * 6, ox: 0, oz: 0, w: 1,
    });
  }
  const fuel = thunder ? 0.5 + Math.random() * 0.4 : 0.7 + Math.random() * 0.6;
  // Dry thunderstorms: high-based storms over hot, dry country whose rain evaporates before it lands
  // but whose lightning still reaches the ground. The classic wildfire starter of dry summers.
  const dry = thunder && Math.random() < 0.15 + 0.7 * drySeason() + 0.3 * smooth(26, 34, p.seaTemp + (world.seasonT || 0));
  return {
    x: cx, z: cz, vx: wx * speed, vz: wz * speed, speed, r, lobes, thunder, dry, arctic,
    fuel, maxFuel: fuel * 1.2,
    peak: thunder ? 1.4 + Math.random() * 0.8 : arctic ? 1.3 : 0.5 + Math.random() * 0.8,
    // (shorter at fast season speeds, so a storm doesn't outlast the season it belongs to)
    age: 0, life: (thunder ? 60 + Math.random() * 80 : (N + 2 * r) / speed * (0.7 + Math.random() * 0.5)) / Math.max(1, seasonParams.enabled ? seasonParams.speed : 1),
    strength: 0, snow: 0, seed: Math.random() * 1000,
  };
}

function smooth(e0, e1, x) {
  const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
  return t * t * (3 - 2 * t);
}

// --- Windstorms ---------------------------------------------------------------------------------

/**
 * Gales: now and then a windstorm sweeps across the map with the prevailing wind, fast and wide. It
 * throws trees: in forest, patches go down (windthrow), worst on exposed ground (ridges, coasts:
 * see sim/wind.js), in old, tall stands, and on wet ground where the roots don't hold. The fallen
 * trees are dead wood and their litter goes into the soil; a stand thins out, or in a bad storm is
 * flattened outright. In autumn the gale strips the leaves off the broadleaf trees early (they stay
 * off till spring). A windstorm year (one year in ten or so) brings them often, and fierce enough to
 * clear whole forests.
 */
function galeStep(world, simDt) {
  const N = world.N, n = N * N;
  if (!world.gales) world.gales = [];
  const windy = seasonParams.enabled && seasonParams.yearKind === 'windy';
  // A new gale comes in from upwind (much more often, and stronger, in a windstorm year)
  if (climateParams.windstorms > 0 && Math.random() < (windy ? 0.02 : 0.0015) * climateParams.windstorms * simDt * (0.6 + 0.8 * seasonalRain())) {
    const a = ((climateParams.windAngle || 0) * Math.PI) / 180 + (Math.random() - 0.5) * 0.5;
    const r = N * (0.12 + Math.random() * 0.12), speed = 5 + Math.random() * 3;
    const off = (Math.random() - 0.5) * N * 0.8; // (across the wind)
    const cx = N / 2 - Math.cos(a) * (N * 0.6 + r) - Math.sin(a) * off, cz = N / 2 - Math.sin(a) * (N * 0.6 + r) + Math.cos(a) * off;
    world.gales.push({ x: cx, z: cz, vx: Math.cos(a) * speed, vz: Math.sin(a) * speed, r, strength: (windy ? 0.9 : 0.5) + Math.random() * (windy ? 0.8 : 0.5), age: 0 });
  }
  if (!world.gales.length) return;
  const V = world.vegetation, W = world.wind, FA = world.forestAge, TD = world.treeDensity, SO = world.soil;
  const HU = world.humus, L = world.leafOn, DC = world.decid;
  if (!world.deadWood || world.deadWood.length !== n) world.deadWood = new Float32Array(n);
  if (!world.stripped || world.stripped.length !== n) world.stripped = new Float32Array(n);
  const DW = world.deadWood, ST = world.stripped;
  // (autumn: from late September to the end of November)
  const ph = seasonParams.phase, autumn = seasonParams.enabled && ph > 0.5 && ph < 0.75;
  for (let g = world.gales.length - 1; g >= 0; g--) {
    const gl = world.gales[g];
    gl.x += gl.vx * simDt; gl.z += gl.vz * simDt; gl.age += simDt;
    if (gl.age > 4 * N / Math.hypot(gl.vx, gl.vz)) { world.gales.splice(g, 1); continue; }
    const x0 = Math.max(1, Math.floor(gl.x - gl.r)), x1 = Math.min(N - 2, Math.ceil(gl.x + gl.r));
    const z0 = Math.max(1, Math.floor(gl.z - gl.r)), z1 = Math.min(N - 2, Math.ceil(gl.z + gl.r));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x - gl.x, z - gl.z);
      if (d > gl.r) continue;
      const i = z * N + x;
      const gust = gl.strength * (1 - d / gl.r) * (0.4 + 0.6 * Math.min(1.5, W ? W[i] : 1));
      // Autumn leaves stripped early
      if (autumn && DC && DC[i] > 0.05 && L) { ST[i] = Math.max(ST[i], Math.min(1, gust)); L[i] = Math.min(L[i], 1 - ST[i]); }
      // Windthrow in the forest
      const v = V[i];
      if (v < 0.55) continue;
      const sus = 0.4 + 0.5 * (FA ? FA[i] : 0.5) + 0.4 * Math.max(0, (SO ? SO[i] : 0.5) - 0.6);
      if (Math.random() > gust * sus * simDt * 0.25) continue;
      // (a severe gale flattens the stand; a lesser one thins it)
      const dmg = Math.min(0.85, (gl.strength > 1.1 ? 0.45 : 0.15) + 0.4 * gust * sus) * v;
      V[i] = v - dmg;
      if (TD) TD[i] *= 1 - dmg;
      if (FA) FA[i] *= 1 - dmg;
      DW[i] = Math.min(1, DW[i] + dmg * 1.5);
      if (HU) HU[i] = Math.min(1, HU[i] + dmg * 0.12); // (the litter of the fallen trees: into the soil)
      // (the young trees already growing under the old ones survive: the gap grows back to forest)
      if (!world.regrow || world.regrow.length !== n) world.regrow = new Uint8Array(n);
      world.regrow[i] = 1;
      // (one tree takes the next down with it)
      if (gl.strength > 1.1) for (const j of [i - 1, i + 1, i - N, i + N]) if (V[j] > 0.55 && Math.random() < 0.4) {
        const dj = 0.5 * dmg * V[j];
        V[j] -= dj; if (TD) TD[j] *= 1 - dj; DW[j] = Math.min(1, DW[j] + dj * 1.5); if (world.regrow) world.regrow[j] = 1;
      }
    }
  }
  world.dirty = true;
}

function smoothSat(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
