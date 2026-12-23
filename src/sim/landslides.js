// Landslides.
//
// A slope stands because friction between grains (and roots, and rock strength) resists gravity.
// Water in the ground pushes grains apart (*pore pressure*) and cancels much of that friction, which
// is why most landslides happen during or just after heavy rain, on ground that is already soaked.
// Small failures are handled continuously by thermal erosion (sim/thermal.js), with its stable
// angle lowered as the ground saturates. Large failures are discrete events here: a whole section
// of hillside detaches along a deep failure surface and pours downhill as a debris avalanche,
// stripping plants and soil and spreading into a debris fan. Where relief is large, the failure can
// be a *sector collapse* that takes out an entire mountain flank (Mount St Helens 1980 began this way).

import { recordShock } from './seismo.js';
import { addSiltAt } from './waterQuality.js';
import { waterParams } from './water.js';
import { thermalParams, thermalStep } from './thermal.js';
import { breachDepressions } from '../core/grid.js';
import { logPop, logPopEvent } from './popLog.js';

export const landslideParams = {
  enabled: true,
  frequency: 1,        // multiplies how often large slides are triggered
  satWeakening: 0.45,  // how much full saturation lowers the stable slope angle (0.45 = by 45%)
};

/** Ground saturation 0..1 at cell i: soil moisture, standing water and current rainfall. */
/** Built ground the land is torn away from under (a slide's scar, a lahar's ravine) goes with it (as sim/volcanism.js wreckGround). */
function wreck(world, i) {
  if (world.interstate && world.interstate[i]) {
    if (!world.istDamage || world.istDamage.length !== world.height.length) world.istDamage = new Uint8Array(world.height.length);
    world.istDamage[i] = 1; world._istNew = true;
  } else if (world.landUse && world.landUse[i]) { world.landUse[i] = 0; if (world.civOwner) world.civOwner[i] = 0; if (world.bridge) world.bridge[i] = 0; }
  if (world.paved) world.paved[i] = 0;
  if (world.terraform) world.terraform[i] = 0;
  if (world.roadCond) world.roadCond[i] = 0;
}

export function saturation(world, i) {
  const soil = world.soil ? world.soil[i] : 0.5;
  const s = soil * 0.7 - 0.2 + waterParams.rain * 9 + (world.water[i] > 0.05 ? 0.3 : 0);
  return s < 0 ? 0 : s > 1 ? 1 : s;
}

/** Steepest stable slope (rise/run) at cell i: rock, roots, forest age and water all count. */
export function stableSlope(world, i) {
  if (world.builtUp(i)) return 10; // (kept ground is walled and drained: it does not slide)
  if (world.seaCliff && world.seaCliff[i]) return 10; // (sea cliffs fall by undercutting instead: sim/coast.js)
  const h = world.height[i];
  const base = Math.tan((thermalParams.talusAngle * Math.PI) / 180);
  return base * (0.8 + 0.5 * world.hardnessAt(h, i)) * (1 + 0.3 * world.vegetation[i] + 0.25 * world.forestAge[i])
    * (1 - landslideParams.satWeakening * saturation(world, i));
}

function slopeAt(world, x, z) {
  const N = world.N, H = world.height, i = z * N + x;
  const gx = (H[i + 1] - H[i - 1]) * 0.5, gz = (H[i + N] - H[i - N]) * 0.5;
  return { gx, gz, tan: Math.sqrt(gx * gx + gz * gz) };
}

/**
 * Look for a slope about to fail; with some chance (more in heavy rain) trigger a big landslide
 * there. Call a few times a second.
 */
export function landslideCheck(world, dt) {
  const p = landslideParams;
  if (!p.enabled || !world.erosionEnabled) return;
  const N = world.N, H = world.height;
  let best = null, bestScore = 0;
  for (let k = 0; k < 300; k++) {
    const x = 3 + ((Math.random() * (N - 6)) | 0), z = 3 + ((Math.random() * (N - 6)) | 0);
    const i = z * N + x;
    if (world.ice && world.ice[i] > 0.3) continue; // slopes held up by glacier ice do not fail
    const { gx, gz, tan } = slopeAt(world, x, z);
    if (tan < 0.3) continue;
    const sat = saturation(world, i);
    const index = tan / stableSlope(world, i);
    // Local relief: how far the ground drops within ~20 cells downslope (bigger relief → bigger slide)
    const len = tan || 1;
    const dx = -gx / len, dz = -gz / len;
    const fx = Math.round(x + dx * 20), fz = Math.round(z + dz * 20);
    const relief = world.inBounds(fx, fz) ? Math.max(0, H[i] - H[fz * N + fx]) : 0;
    const score = index * (0.3 + sat) * (0.6 + relief / 25);
    if (score > bestScore) { bestScore = score; best = { x, z, i, dx, dz, relief, sat, index }; }
  }
  if (!best || bestScore < 1.1 || best.index < 0.85) return;
  // Heavy rain makes failures far more likely; a dry hillside rarely goes
  const chance = p.frequency * dt * (0.02 + waterParams.rain * 12) * best.sat * Math.min(3, bestScore);
  if (Math.random() < chance) triggerLandslide(world, best);
}

/** Detach a section of hillside around `site` and send it downhill as a debris avalanche. */
export function triggerLandslide(world, site) {
  const N = world.N, H = world.height;
  // Tall, soaked slopes sometimes fail as a whole flank (sector collapse)
  const mega = site.relief > 10 && Math.random() < 0.03 + 0.06 * site.sat + site.relief / 300;
  let R = Math.min(42, 4 + site.relief * (0.5 + 0.5 * Math.random()));
  if (mega) R = Math.min(60, R * 1.7);
  const depth = Math.min(site.relief * (mega ? 0.4 : 0.25), R * (mega ? 0.5 : 0.4));
  // The failure zone sits mostly upslope of the trigger point
  const cx = site.x - site.dx * R * 0.35, cz = site.z - site.dz * R * 0.35;
  // Failure surface: a plane dipping downslope at a gentle residual angle through the slide's
  // centre, bowed down into a spoon shape (deepest in the middle). Everything above it goes.
  const Hc = world.sampleHeight(cx, cz);
  const residual = stableSlope(world, site.i) * 0.5;
  const x0 = Math.max(1, Math.floor(cx - R)), x1 = Math.min(N - 2, Math.ceil(cx + R));
  const z0 = Math.max(1, Math.floor(cz - R)), z1 = Math.min(N - 2, Math.ceil(cz + R));
  const bw = x1 - x0 + 1, bh = z1 - z0 + 1;
  let cut = new Float32Array(bw * bh);
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      const r = Math.hypot(x - cx, z - cz) / R;
      if (r >= 1) continue;
      const along = (x - cx) * site.dx + (z - cz) * site.dz; // + is downslope
      const surface = Hc - along * residual - depth * (1 - r * r);
      const taper = 1 - smooth01((r - 0.7) / 0.3); // fades to nothing at the rim: no walls
      cut[(z - z0) * bw + (x - x0)] = Math.min(depth * 1.2 * (1 - r * r), Math.max(0, H[z * N + x] - surface)) * taper;
    }
  }
  cut = boxBlur(boxBlur(cut, bw, bh, 1), bw, bh, 1); // soften the scar edges
  let removed = 0;
  const cells = [];
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      const c = cut[(z - z0) * bw + (x - x0)];
      if (c <= 0.05) continue;
      const i = z * N + x;
      if (c > 0.3) wreck(world, i);
      H[i] -= c;
      removed += c;
      if (c > 0.3) { world.vegetation[i] = 0; world.humus[i] = 0; world.forestAge[i] = 0; }
      // (the snowpack on the slope goes down with it)
      if (world.snow) world.snow[i] *= c > 0.3 ? 0 : 0.4;
      world.prevHeight[i] = H[i];
      cells.push(i);
    }
  }
  if (removed < 1 || !cells.length) return null;
  // Debris parcels start from across the scar, moving downslope
  const n = Math.min(60, Math.max(6, Math.round(cells.length / 12)));
  for (let k = 0; k < n; k++) {
    const i = cells[(Math.random() * cells.length) | 0];
    const speed = 6 + Math.random() * 6;
    world.debris.push({
      x: i % N, z: (i / N) | 0, vx: site.dx * speed, vz: site.dz * speed,
      mass: removed / n, age: 0,
    });
  }
  world.quake = Math.min(2.5, world.quake + 0.3 + R / (mega ? 25 : 60));
  world.landslides.push({ x: cx, z: cz, r: R, mega, volume: removed, time: world.time });
  recordShock(world, mega ? 'megaslide' : 'landslide', Math.min(5.5, 1.5 + Math.log10(1 + removed) * 0.9), cx, cz);
  world.slideAreas.push({ x: cx, z: cz, r: R + 35 });
  world.dirty = true;
  return { R, mega, removed };
}

/**
 * The walls of a fresh caldera or crater fall in (within r of (cx, cz)): wherever a wall is steeper
 * than the slope a landslide would start at (stableSlope, without the hold that built ground gets:
 * whatever stands on the wall goes with it), rock slides off it onto the floor below, pass after
 * pass, until the wall stands no steeper than that. So a collapse leaves a wider, shallower bowl
 * with rubble slopes round a filled-in floor, never a deep shaft; and each later collapse in the
 * same place fills the old one in as it goes.
 */
export function collapseWalls(world, cx, cz, r, passes = 24) {
  const N = world.N, H = world.height;
  const x0 = Math.max(1, Math.floor(cx - r)), x1 = Math.min(N - 2, Math.ceil(cx + r)), z0 = Math.max(1, Math.floor(cz - r)), z1 = Math.min(N - 2, Math.ceil(cz + r));
  const bw = x1 - x0 + 1, bh = z1 - z0 + 1, lim = new Float32Array(bw * bh);
  const base = Math.tan((thermalParams.talusAngle * Math.PI) / 180);
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const i = z * N + x;
    // (the landslide threshold here, built ground or not; a fresh wall is shattered rock, so
    // hardness counts for less)
    lim[(z - z0) * bw + (x - x0)] = base * (0.8 + 0.3 * world.hardnessAt(H[i], i)) * (1 - landslideParams.satWeakening * saturation(world, i));
  }
  let moved = 0;
  for (let pass = 0; pass < passes; pass++) {
    let any = 0;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = z * N + x, L = lim[(z - z0) * bw + (x - x0)];
      let j = -1, best = 0;
      for (const q of [i - 1, i + 1, i - N, i + N]) { const d = H[i] - H[q] - L; if (d > best) { best = d; j = q; } }
      if (j < 0 || best < 0.05) continue;
      const m = best * 0.45; // (half the excess over the threshold slides down, so the pair levels out to it)
      H[i] -= m; H[j] += m; any += m;
      world.prevHeight[i] = H[i]; world.prevHeight[j] = H[j];
      if (m > 0.2) {
        world.vegetation[i] *= 0.5; world.vegetation[j] *= 0.5;
        if (world.landUse && world.landUse[i] && !(world.interstate && world.interstate[i])) { world.landUse[i] = 0; if (world.paved) world.paved[i] = 0; if (world.terraform) world.terraform[i] = 0; }
      }
    }
    moved += any;
    if (any < 0.5) break;
  }
  if (moved > 0) world.dirty = true;
  return moved;
}

/**
 * Smooth down clusters of spires within r of (cx, cz): a cell more than 2.5 above five or more of
 * its eight neighbours is brought down toward them, pass after pass, and one standing well above its
 * second-highest side too. Run after an eruption and its lahars, whose blasts, craters and ravines
 * can leave knife-edge ribs and needles between them. Straight cliff edges (about three lower
 * neighbours) and anything built are left alone.
 */
export function despikeArea(world, cx, cz, r) {
  const N = world.N, H = world.height;
  const x0 = Math.max(1, Math.floor(cx - r)), x1 = Math.min(N - 2, Math.ceil(cx + r)), z0 = Math.max(1, Math.floor(cz - r)), z1 = Math.min(N - 2, Math.ceil(cz + r));
  let fixed = 0;
  for (let pass = 0; pass < 8; pass++) {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = z * N + x;
      if (world.builtUp && world.builtUp(i)) continue;
      let low = 0, sum = 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const h = H[i + dz * N + dx];
        sum += h;
        if (H[i] - h > 2.5) low++;
      }
      if (low >= 5) { H[i] = sum / 8 + 0.8; world.prevHeight[i] = H[i]; fixed++; }
    }
  }
  for (let pass = 0; pass < 3; pass++) {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = z * N + x;
      if (world.builtUp && world.builtUp(i)) continue;
      const a = H[i - 1], b = H[i + 1], c = H[i - N], d = H[i + N];
      const nb = [a, b, c, d].sort((p, q) => q - p);
      if (H[i] - nb[1] > 3.5) { H[i] = nb[1] + 0.8; world.prevHeight[i] = H[i]; fixed++; }
    }
  }
  if (fixed) world.dirty = true;
  return fixed;
}

/** Move debris avalanches: they run downhill, slow on gentle ground and pile up as a debris fan. */
export function debrisStep(world, dt) {
  const N = world.N, D = world.debris;
  world.debrisTick = (world.debrisTick || 0) + 1;
  if (!D.length) {
    // (lahars that were running when the level was saved: tidy their ravines now)
    if (world.laharArea) { const L = world.laharArea; world.laharArea = null; despikeArea(world, L.x, L.z, L.r); world.dirty = true; }
    return false;
  }
  const settled = [];
  for (let k = D.length - 1; k >= 0; k--) {
    const p = D[k];
    p.age += dt;
    const gx = (world.sampleHeight(p.x + 1, p.z) - world.sampleHeight(p.x - 1, p.z)) * 0.5;
    const gz = (world.sampleHeight(p.x, p.z + 1) - world.sampleHeight(p.x, p.z - 1)) * 0.5;
    p.vx -= gx * 30 * dt; p.vz -= gz * 30 * dt;
    const drag = 1 - (p.lahar ? 0.35 : 0.9) * dt; // rock debris is draggier than a pyroclastic flow; a lahar's mud runs far
    p.vx *= drag; p.vz *= drag;
    const px = p.x, pz = p.z;
    p.x += p.vx * dt; p.z += p.vz * dt;
    const speed = Math.hypot(p.vx, p.vz);
    const out = p.x < 1 || p.z < 1 || p.x > N - 2 || p.z > N - 2;
    // Drops more of its load as it slows on flatter ground
    const drop = out ? 0 : Math.min(p.mass, p.mass * dt * (0.25 + 2 / (1 + speed)));
    p.mass -= drop;
    // A lahar scours its path while it's fast on steep ground: a narrow, deep ravine, the spoil
    // carried on with it
    if (p.carve && !out && speed > 5 && p.age < 10) {
      const steep = Math.hypot(gx, gz);
      if (steep > 0.15) carveRavine(world, p, px, pz, Math.min(0.8, 0.3 * dt * speed * Math.min(2, steep * 2)) * 2.2);
    }
    // The avalanche of rock strips the snow off the ground it runs over
    if (!out && world.snow) {
      const cx = Math.round(p.x), cz = Math.round(p.z), sr = p.mass > 3 ? 2 : 1;
      for (let dz = -sr; dz <= sr; dz++) for (let dx = -sr; dx <= sr; dx++) {
        const x = cx + dx, z = cz + dz;
        if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue;
        world.snow[z * N + x] *= dx || dz ? 0.6 : 0.2;
      }
    }
    const dead = out || p.mass < 0.05 || p.age > (p.lahar ? 14 : 6) || (speed < 1.2 && p.age > 0.6);
    // Spread each load over an area that grows with its volume, so debris forms a broad fan
    // rather than piling into a tower where several parcels come to rest together
    const load = dead ? drop + p.mass : drop;
    const r = Math.min(18, (dead ? 4 : 2.5) + Math.sqrt(load) * 0.9);
    if (!out) {
      // (spread along the way it went this step, so a fast parcel doesn't leave a string of heaps
      // with water-filled hollows between them)
      const seg = Math.hypot(p.x - px, p.z - pz), k = dead ? 1 : Math.max(1, Math.ceil(seg / Math.max(1, r * 0.5)));
      for (let q = 1; q <= k; q++) spread(world, px + ((p.x - px) * q) / k, pz + ((p.z - pz) * q) / k, load / k, r);
    }
    // (a lahar: a slurry of ash, rock and meltwater that buries and drowns what it runs over)
    if (p.lahar && !out) {
      const cx = Math.round(p.x), cz = Math.round(p.z), rr = Math.ceil(r);
      for (let dz = -rr; dz <= rr; dz++) for (let dx = -rr; dx <= rr; dx++) {
        const x = cx + dx, z = cz + dz;
        if (x < 1 || z < 1 || x > N - 2 || z > N - 2 || dx * dx + dz * dz > r * r) continue;
        const i = z * N + x;
        world.vegetation[i] *= 0.4; if (world.forestAge) world.forestAge[i] = 0;
        world.water[i] += 0.05 * load;
      }
      // (a town in a lahar's path loses some of its people: once a step however many parcels of the
      // mudflow reach it, so a big lahar doesn't take 3% over and over in the same step)
      for (const t of world.towns || []) if (t.laharStep !== world.debrisTick && Math.hypot(t.x - p.x, t.z - p.z) < r + 2) { t.laharStep = world.debrisTick; const b = t.pop; t.pop *= 0.97; logPop(world, t, 'lahar', t.pop - b); logPopEvent(world, t, 'lahars ran through it'); }
    }
    // Debris that runs into the sea churns up a cloud of mud
    if (!out && world.meanSea > -999 && world.sampleHeight(p.x, p.z) < world.meanSea + 0.5) addSiltAt(world, p.x, p.z, load * 0.6, r + 3);
    if (dead) { D.splice(k, 1); if (!out) settled.push({ x: p.x, z: p.z, r: r + 8 }); }
    else if (!out && !p.carve) thermalStep(world, { x: p.x, z: p.z, r: r + 3 }, 1); // slumps as it goes (not a lahar's fresh ravine)
  }
  // Loose debris can't stand steeper than its angle of repose: slump fresh piles into a fan
  for (const s of settled) for (let k = 0; k < 8; k++) thermalStep(world, s, 1);
  if (!D.length) {
    drainSlideAreas(world);
    // (the lahars have stopped: tidy the needles their ravines left)
    if (world.laharArea) { const L = world.laharArea; world.laharArea = null; despikeArea(world, L.x, L.z, L.r); }
  }
  world.dirty = true;
  return true;
}

/**
 * Once the debris has stopped, give any hollow left in the scar or behind a debris dam an outlet,
 * so water runs on through instead of filling a staircase of ponds. Only basins in the disturbed
 * area are opened (lakes elsewhere, e.g. ones you dug, are left alone).
 */
function drainSlideAreas(world) {
  const areas = world.slideAreas;
  if (!areas.length) return;
  const N = world.N, keep = world.keepBasin;
  breachDepressions(world.height, N, 0.02, (i) => {
    if (keep && keep(i)) return true;
    const x = i % N, z = (i / N) | 0;
    return !areas.some((a) => (x - a.x) ** 2 + (z - a.z) ** 2 < a.r * a.r);
  }, 2); // (a deep hollow stays a lake: no slot cut through the hill to drain it)
  world.prevHeight.set(world.height);
  areas.length = 0;
  world.dirty = true;
}

/**
 * A lahar's ravine, cut along the way it went this step: sampled every half cell along the path and
 * cut with a smooth, rounded profile about four cells across, deepest down the middle. (It used to
 * stamp a little cross at its position rounded to the nearest cell each step; moving half a cell a
 * step, those stamps fell on a jagged staircase of whole cells, and a dozen or two lahars down a
 * flank left it ridged with zigzag trenches like waves.) `total` is the whole cut, as before.
 */
function carveRavine(world, p, px, pz, total) {
  const N = world.N, H = world.height, RR = 2.3;
  const seg = Math.hypot(p.x - px, p.z - pz), n = Math.max(1, Math.ceil(seg / 0.5));
  const cells = new Map();
  let wsum = 0;
  for (let q = 1; q <= n; q++) {
    const sx = px + ((p.x - px) * q) / n, sz = pz + ((p.z - pz) * q) / n;
    for (let z = Math.ceil(sz - RR); z <= Math.floor(sz + RR); z++) for (let x = Math.ceil(sx - RR); x <= Math.floor(sx + RR); x++) {
      if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue;
      const d = Math.hypot(x - sx, z - sz) / RR;
      if (d >= 1) continue;
      const wgt = (1 - d * d) * (1 - d * d), i = z * N + x;
      cells.set(i, (cells.get(i) || 0) + wgt); wsum += wgt;
    }
  }
  if (wsum <= 0) return;
  for (const [i, wgt] of cells) {
    const cut = (total * wgt) / wsum * (world.erodibilityAt ? Math.min(2, 0.5 + world.erodibilityAt(H[i], i)) : 1);
    if (cut > 0.2) wreck(world, i);
    H[i] -= cut; if (world.prevHeight) world.prevHeight[i] = H[i];
    world.vegetation[i] *= 1 - 0.7 * Math.min(1, wgt);
    p.mass = Math.min(14, p.mass + cut * 0.7);
  }
}

/** Where lahars have run since the last clean-up: one circle covering this one and any before it. */
export function addLaharArea(world, x, z, r) {
  const A = world.laharArea;
  if (!A) { world.laharArea = { x, z, r }; return; }
  const d = Math.hypot(x - A.x, z - A.z);
  if (d + r <= A.r) return;
  if (d + A.r <= r) { world.laharArea = { x, z, r }; return; }
  const R = (d + r + A.r) / 2, t = (R - A.r) / d;
  world.laharArea = { x: A.x + (x - A.x) * t, z: A.z + (z - A.z) * t, r: Math.min(world.N, R) };
}

function smooth01(t) { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }

/** Box blur of a w×h array (radius r), for smoothing the scar. */
function boxBlur(src, w, h, r) {
  const out = new Float32Array(src.length);
  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      let s = 0, n = 0;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        const xx = x + dx, zz = z + dz;
        if (xx < 0 || zz < 0 || xx >= w || zz >= h) continue;
        s += src[zz * w + xx]; n++;
      }
      out[z * w + x] = s / n;
    }
  }
  return out;
}

function spread(world, cx, cz, amount, r) {
  if (amount <= 0) return;
  const N = world.N;
  let wsum = 0;
  const cells = [];
  for (let z = Math.max(0, Math.floor(cz - r)); z <= Math.min(N - 1, Math.ceil(cz + r)); z++) {
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(N - 1, Math.ceil(cx + r)); x++) {
      const f = 1 - Math.hypot(x - cx, z - cz) / r;
      if (f > 0) { cells.push(z * N + x, f); wsum += f; }
    }
  }
  for (let k = 0; k < cells.length; k += 2) {
    const i = cells[k];
    world.height[i] += amount * cells[k + 1] / wsum;
    world.prevHeight[i] = world.height[i];
    // Buried and smashed: plants, soil and forest age go
    world.vegetation[i] *= 0.3; world.humus[i] *= 0.5; world.forestAge[i] = 0;
    // ...and the snow is buried under the rubble (a thin skim only partly)
    const dep = amount * cells[k + 1] / wsum;
    if (world.snow && world.snow[i] > 0) world.snow[i] *= Math.max(0, 1 - dep * 6);
    if (world.ice && world.ice[i] > 0 && dep > 0.3) world.ice[i] *= 0.7;
  }
}
