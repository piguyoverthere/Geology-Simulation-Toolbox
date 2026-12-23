// Volcanic zones (the Volcanic zone tool, 🌋): areas you outline over a volcanic system, live on
// their own, on top of the eruptions you start by hand with the Erupt tool.
//
// Each zone (world.vzones, saved) sits over a magma chamber, worked out from the zone: under its
// middle, wider the bigger the zone, deeper the stronger the volcano (see it in the Underground
// overlay and the Cross-section tool). The chamber fills with magma over the years (Eruptions per
// decade); when it's full it erupts, with the zone's Eruption type (or the Next eruption override,
// once), at a size around its Average strength: more stable zones erupt less often but bigger. Now
// and then (Giant eruptions) one is gigantic: its sulfur dioxide veils the sky for 0.1–2 years and
// cools the whole climate, and its ash darkens the sky (shown with clouds on).
//
// Before an eruption the ground over the chamber swells (by as much as the coming eruption is big),
// swarms of small quakes grow on the seismograph, the sulfur vents puff harder (gas surges) and the
// hot springs heat up. Between eruptions the heat keeps the groundwater hot: where it seeps into
// thin cracks in the hot rock it flashes to steam, cracking the rock in small underground
// earthquakes (steam quakes), and now and then it blows out a small crater (steam explosion). Hot
// springs rise in the low ground, with archaea in the hottest, most acid ones and banded mats of
// heat-loving microbes as their water cools; sulfur vents (fumaroles) hiss on the hot high ground,
// puffing more often the hotter the groundwater; some springs are geysers, erupting on a cycle set
// by how hot and full the groundwater is; and the springs build up sinter terraces, their minerals
// carried off downstream (the Water minerals & pH overlay).
//
// Eruptions melt snow and empty crater lakes into lahars (mudflows racing down the valleys), drop
// ash downwind that smothers crops for a season but weathers into rich volcanic soil over the
// years, and the biggest leave the chamber empty, so the ground over it collapses into a caldera;
// the rain fills craters and calderas into lakes by itself. Hot springs and geysers draw visitors to the towns near
// them (tourism). Every one of these is a setting (vzParams), all on to begin with.

import { recordShock } from './seismo.js';
import { startEruption, ERUPTION_TYPES, rimWobble, wreckGround, volcanoSettings, ashIntoWater } from './volcanism.js';
import { seasonParams, climateParams } from './climate.js';
import { windNow } from './wind.js';
import { ROCK_INDEX } from '../core/rocks.js';
import { thermalStep } from './thermal.js';
import { collapseWalls, despikeArea, addLaharArea } from './landslides.js';
import { createNoise2D, fbm } from '../core/noise.js';
import { DRY } from './seaReach.js';

export const vzParams = {
  enabled: true,
  steamQuakes: true,   // groundwater flashing to steam in hot cracks: small underground quakes
  swelling: true,      // the ground over the chamber swells before an eruption
  swarms: true,        // quake swarms in the run-up to an eruption
  gasSurges: true,     // sulfur vents puff harder before an eruption
  springsHeat: true,   // hot springs heat up (and acidify) as the magma rises
  hotSprings: true,    // hot springs in the low ground, with archaea
  vents: true,         // sulfur vents (fumaroles) puffing steam
  geysers: true,       // some springs erupt on a cycle
  sinter: true,        // springs build sinter terraces and add minerals to the water
  thermophiles: true,  // banded mats of heat-loving microbes around the springs
  lahars: true,        // eruptions melt snow and empty crater lakes into mudflows
  ashfall: true,       // ash smothers crops downwind for a season
  steamBlasts: true,   // steam explosions blow out small craters
  calderas: true,      // the biggest eruptions leave a collapsed caldera
  giants: true,        // now and then a gigantic eruption cools the climate and darkens the sky
  tourism: true,       // hot springs and geysers draw visitors to towns
  volcanicSoils: true, // old ash weathers into rich soil
  slideTrigger: true,  // landslides off a volcano unload its chamber and can set off an eruption
  unloadTrigger: true, // rock taken off the chamber by any means sets it off early, with the magma it has
  hydroFreq: 1,        // how many hydrothermal areas (springs, geysers) and vents a zone has (× its own 1–3)
};

export const NEXT_TYPES = { auto: 'Same as the zone' };
for (const [k, v] of Object.entries(ERUPTION_TYPES)) NEXT_TYPES[k] = v.label;

export const SHOCK_KINDS = { steam: 'Steam quake', swarm: 'Quake swarm', phreatic: 'Steam explosion', giant: 'Giant eruption', zone: 'Zone eruption' };

const rnd = Math.random;
// Rocks hot water travels far through: porous sandstone, conglomerate and tuff, cavernous limestone,
// fractured basalt
const POROUS = new Set(['sandstone', 'conglomerate', 'tuff', 'limestone', 'basalt'].map((r) => ROCK_INDEX[r]));

function hash2(x, z, s) {
  let h = (x * 374761393 + z * 668265263 + s * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth value noise 0..1, patches about `scale` cells across. */
function vnoise(x, z, scale, s) {
  const fx = x / scale, fz = z / scale, x0 = Math.floor(fx), z0 = Math.floor(fz);
  let tx = fx - x0, tz = fz - z0;
  tx = tx * tx * (3 - 2 * tx); tz = tz * tz * (3 - 2 * tz);
  const a = hash2(x0, z0, s), b = hash2(x0 + 1, z0, s), c = hash2(x0, z0 + 1, s), d = hash2(x0 + 1, z0 + 1, s);
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
}

/**
 * Sinter terraces below a spring at cell i. Its water runs off downhill; each cell it crosses is
 * built up toward the level of the step above it (steps STEP high, counted down from the spring),
 * the cells beside the run-off too, so the slope turns into level treads with a drop at each rim.
 */
const STEP = 0.55;
function terraces(world, i, heat, SI) {
  const N = world.N, H = world.height, top = H[i];
  const rate = 0.0025 * heat;
  let j = i;
  const sx = i % N, sz = (i / N) | 0, seen = new Set([i]);
  for (let s = 0; s < 14; s++) {
    // (downhill; across a level tread, on away from the spring to its rim)
    const jx = j % N, jz = (j / N) | 0;
    let dn = -1, best = Infinity;
    for (const q of [j - 1, j + 1, j - N, j + N]) {
      if (seen.has(q)) continue;
      const qx = q % N, qz = (q / N) | 0;
      if (H[q] > H[j] + 0.03 || Math.hypot(qx - sx, qz - sz) <= Math.hypot(jx - sx, jz - sz)) continue;
      const score = H[q] - 0.01 * Math.hypot(qx - sx, qz - sz);
      if (score < best) { best = score; dn = q; }
    }
    if (dn < 0) break;
    seen.add(dn);
    j = dn;
    if (top - H[j] > 6) break; // (the water has cooled and dropped its load)
    const x = j % N, z = (j / N) | 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (x + dx < 1 || z + dz < 1 || x + dx > N - 2 || z + dz > N - 2) continue;
      const q = j + dz * N + dx;
      const below = top - H[q];
      if (below <= 0.02) continue;
      // (the level of this step: the next one up from where the ground is)
      const level = top - STEP * Math.max(1, Math.floor(below / STEP));
      const add = Math.min(rate * (dx || dz ? 0.6 : 1), level - H[q]);
      if (add <= 0) continue;
      H[q] += add; if (world.prevHeight) world.prevHeight[q] = H[q];
      SI[q] = Math.min(3, SI[q] + add * 2.5);
    }
  }
  SI[i] = Math.min(3, SI[i] + rate);
}
/**
 * A zone's hydrothermal areas (zone.fields): one to three, chosen once over the zone's hot ground
 * near the chamber, well apart; each 5–12 cells across its heart depending on the zone's size, an
 * irregular shape, either a great prismatic spring or a geyser mound, with one or two rifts opening
 * out from it. Their rifts are cut into the ground when they're first made.
 */
function hotFields(world, zone, k) {
  // (each zone its own one to three, times the Hydrothermal features setting, up to eight; when the
  // setting changes, existing zones gain new areas or their extra ones die away as relics)
  zone.fieldBase ??= 1 + Math.floor(rnd() * 3);
  const freq = vzParams.hydroFreq ?? 1;
  const want = Math.max(0, Math.min(8, Math.round(zone.fieldBase * freq)));
  // (version 2: on flat ground; areas chosen before that are chosen again)
  const have = zone.fields && zone.fieldsV === 2 ? zone.fields : [];
  if (zone.fieldsV === 2 && have.length === want) return have;
  if (zone.fieldsV === 2 && have.length < want && zone.fieldsTried === want) return have; // (no room for more: tried already)
  if (have.length > want) {
    const gone = have.splice(want);
    if (gone.length) (world.vzRelics ||= []).push({ fields: JSON.parse(JSON.stringify(gone)), life: 1 });
    zone.fields = have; zone.fieldsV = 2;
    return have;
  }
  const N = world.N, M = world.vzMask, H = world.height, ch = zone.ch;
  const count = want;
  const rr = Math.max(4, Math.min(11, ch.R * 0.35));
  // How much the ground rises and falls across a spot (its relief over the radius, per cell): hot
  // water pools and spreads on the flats, valley floors and benches, not on slopes
  const relief = (x, z, r) => {
    let lo = Infinity, hi = -Infinity;
    for (let q = 0; q < 16; q++) { const a = (q / 16) * 6.283; for (const f of [0.5, 1]) { const xx = Math.round(x + Math.cos(a) * r * f), zz = Math.round(z + Math.sin(a) * r * f); if (xx < 1 || zz < 1 || xx > N - 2 || zz > N - 2) continue; const h = H[zz * N + xx]; if (h < lo) lo = h; if (h > hi) hi = h; } }
    return (hi - lo) / r;
  };
  // (many candidates, the flattest kept)
  const cands = [];
  for (let tries = 0; tries < 400; tries++) {
    const a = rnd() * 6.283, d = rnd() * ch.R * 0.9;
    const x = Math.round(ch.x + Math.cos(a) * d), z = Math.round(ch.z + Math.sin(a) * d);
    if (x < 4 || z < 4 || x > N - 5 || z > N - 5 || M[z * N + x] !== k + 1) continue;
    const r = rr * (0.7 + 0.6 * rnd());
    cands.push({ x, z, r, rel: relief(x, z, r) + 0.05 * rnd() });
  }
  cands.sort((p, q) => p.rel - q.rel);
  const out = have.slice(), added = [];
  // (more areas wanted: room made for them, on less perfectly flat ground)
  const flatEnough = 0.45 + 0.12 * Math.max(0, count - 3), gap = count > 3 ? 1.2 : 1.6;
  for (const c of cands) {
    if (out.length >= count) break;
    if (out.length && c.rel > flatEnough) break; // (another only if there is flat ground for it)
    const { x, z, r } = c;
    if (out.some((f) => Math.hypot(f.x - x, f.z - z) < (f.r + r) * gap)) continue;
    const kind = out.length === 0 ? (rnd() < 0.5 ? 'geyser' : 'prismatic') : out[0].kind === 'geyser' && out.length === 1 ? 'prismatic' : rnd() < 0.5 ? 'geyser' : 'prismatic';
    const f = { x, z, r, kind, seed: rnd() * 6.283, vent: z * N + x, rifts: [] };
    const nr = 1 + (rnd() < 0.5 ? 1 : 0);
    for (let q = 0; q < nr; q++) f.rifts.push({ a: rnd() * 6.283, len: r * (1.6 + 1.6 * rnd()) });
    out.push(f); added.push(f);
  }
  zone.fields = out; zone.fieldsV = 2;
  // (if there wasn't room for as many as wanted, don't keep trying every step)
  zone.fieldsTried = want;
  // (the new ones' rifts cut a shallow, ragged crack into the ground)
  for (const f of added) for (const rf of f.rifts) {
    const ex = Math.cos(rf.a), ez = Math.sin(rf.a);
    for (let s = f.r * 0.6; s < f.r * 0.6 + rf.len; s += 0.5) {
      const wig = Math.sin(s * 0.45 + f.seed) * 1.2;
      const x = Math.round(f.x + ex * s - ez * wig), z = Math.round(f.z + ez * s + ex * wig);
      if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue;
      const i = z * N + x;
      const depth = 0.7 * Math.sin(Math.PI * Math.min(1, (s - f.r * 0.6) / rf.len));
      H[i] -= depth * 0.15; if (world.prevHeight) world.prevHeight[i] = H[i];
    }
  }
  world.dirty = true;
  return out;
}

/**
 * Notice zones that have gone (removed by you, or their outline deleted) since last time, and keep
 * their hydrothermal areas on as relics (world.vzRelics: the areas, and life 1 → 0 as they die).
 */
function noteRemovedZones(world, zs) {
  const now = new Map(zs.map((z) => [z.id, z]));
  const known = world.vzKnown || {};
  for (const id of Object.keys(known)) {
    if (now.has(+id)) continue;
    const fields = known[id];
    if (fields && fields.length) (world.vzRelics ||= []).push({ fields: JSON.parse(JSON.stringify(fields)), life: 1 });
  }
  const next = {};
  for (const z of zs) if (z.fields && z.fields.length) next[z.id] = z.fields;
  world.vzKnown = next;
}

/** One step of a removed zone's relic hydrothermal areas, at strength R.life (1 → 0). */
function relicStep(world, R, o) {
  const N = world.N, H = world.height, life = R.life, { HS, TM, FU, GT, SI, geysers, seenGeyser, vents, stepSec } = o;
  for (const f of R.fields) {
    const B = f.r * 1.3 + 2;
    for (let z = Math.max(1, Math.floor(f.z - B)); z <= Math.min(N - 2, Math.ceil(f.z + B)); z++) for (let x = Math.max(1, Math.floor(f.x - B)); x <= Math.min(N - 2, Math.ceil(f.x + B)); x++) {
      const fd = fieldDist(f, x, z) / Math.max(0.05, life); // (shrinking in towards its heart)
      const i = z * N + x;
      if (fd < 1) {
        const t = (96 - 62 * fd) * (0.45 + 0.55 * life); // (and cooling)
        if (t > GT[i]) GT[i] = t;
        if (f.kind === 'prismatic') {
          if (fd < 0.32) { HS[i] = Math.max(HS[i], t); world.water[i] = Math.max(world.water[i], 0.1 + 0.3 * life); }
          else if (vzParams.thermophiles && t > 35) TM[i] = Math.max(TM[i], t - 30 * (fd - 0.32));
        } else if (fd < 0.14) {
          HS[i] = Math.max(HS[i], t);
          if (vzParams.geysers && i === f.vent && life > 0.3) {
            seenGeyser.add(i);
            const gy = geysers[i] || (geysers[i] = { t: 5 + 30 * hash(i, 17) });
            gy.period = Math.max(8, 40 / life); // (longer and longer between eruptions)
            gy.t -= stepSec * 4;
            if (gy.t <= 0) { gy.t = gy.period * (0.8 + 0.4 * rnd()); vents.push({ i, burst: 1 }); }
          }
        } else if (fd < 0.95 && life > 0.25) {
          const band = Math.floor(fd * 7 + 0.6 * Math.sin(Math.atan2(z - f.z, x - f.x) * 3 + f.seed));
          if (band % 2 === 0) { if (rnd() < life) FU[i] = Math.max(FU[i], 0.35 * life); }
          else if (vzParams.thermophiles && t > 35) TM[i] = Math.max(TM[i], t - 55 * fd);
        }
        if (fd < 0.5 && rnd() < 0.03 * life) vents.push({ i, burst: 0, size: 0.4 * life });
      }
    }
    // (the rifts steam less and less, then fall quiet)
    if (life > 0.35 && vzParams.vents) for (const rf of f.rifts || []) {
      const ex = Math.cos(rf.a), ez = Math.sin(rf.a);
      for (let st = f.r * 0.6; st < f.r * 0.6 + rf.len * life; st += 1) {
        const wig = Math.sin(st * 0.45 + f.seed) * 1.2;
        const x = Math.round(f.x + ex * st - ez * wig), z = Math.round(f.z + ez * st + ex * wig);
        if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue;
        const i = z * N + x;
        FU[i] = Math.max(FU[i], 0.4 * life);
        if (rnd() < 0.04 * life) vents.push({ i, burst: 0, size: 0.4 * life });
      }
    }
  }
  void H; void SI;
}

const fieldNoises = new Map();
/** Smooth gradient noise for a hydrothermal area (by its seed), made once. */
function fieldNoise(sd) {
  let nz = fieldNoises.get(sd);
  if (!nz) { nz = createNoise2D(sd + 1); fieldNoises.set(sd, nz); }
  return nz;
}

function flattenField(world, f, SI) {
  const N = world.N, H = world.height, R = f.r * 1.3 * 1.8;
  const x0 = Math.max(1, Math.floor(f.x - R)), x1 = Math.min(N - 2, Math.ceil(f.x + R)), z0 = Math.max(1, Math.floor(f.z - R)), z1 = Math.min(N - 2, Math.ceil(f.z + R));
  // (the area's level: the median of its ground, under any mound)
  const hs = [];
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (fieldDist(f, x, z) < 1) hs.push(H[z * N + x] - (f.kind === 'geyser' ? SI[z * N + x] : 0));
  if (!hs.length) return;
  hs.sort((p, q) => p - q);
  const level = hs[hs.length >> 1];
  // (not a neat terrace: its edge wanders in and out in lobes and bays, its floor undulates a little
  // and tilts gently the way the land falls)
  const sd = Math.round(f.seed * 1000);
  const nz = fieldNoise(sd);
  const gx = (H[f.z * N + Math.min(N - 2, f.x + 3)] - H[f.z * N + Math.max(1, f.x - 3)]) / 6, gz = (H[Math.min(N - 2, f.z + 3) * N + f.x] - H[Math.max(1, f.z - 3) * N + f.x]) / 6;
  const tilt = Math.min(0.12, Math.hypot(gx, gz) * 0.35), tl = Math.hypot(gx, gz) || 1;
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const d = fieldDist(f, x, z) + 0.4 * fbm(nz, x / 9, z / 9, 3); // (its edge wandering in lobes and bays: smooth noise, no grid)
    if (d >= 1.8) continue;
    const i = z * N + x;
    if (world.builtUp && world.builtUp(i)) continue;
    const w = (d < 0.9 ? 1 : 1 - (d - 0.9) / 0.9) * (0.8 + 0.2 * fbm(nz, x / 7 + 40, z / 7 + 40, 2)); // (fading out unevenly round its edge)
    // (its floor: broad, gentle swells, no grid of bumps (value noise on a 5-cell grid laid a
    // regular pattern of dimples that filled with water), and a gentle tilt)
    const lie = 0.2 * fbm(nz, x / 16 + 90, z / 16 + 90, 3) + tilt * (((x - f.x) * gx + (z - f.z) * gz) / tl);
    const target = level + lie + (f.kind === 'geyser' ? SI[i] : 0);
    const dh = (target - H[i]) * 0.02 * w;
    H[i] += dh; if (world.prevHeight) world.prevHeight[i] = H[i];
  }
}

/** How far (x, z) is into hydrothermal area f: 0 at its heart, 1 at its ragged edge. */
function fieldDist(f, x, z) {
  const dx = x - f.x, dz = z - f.z, a = Math.atan2(dz, dx);
  const wob = 1 + 0.2 * Math.sin(2 * a + f.seed) + 0.12 * Math.sin(3 * a + f.seed * 2.1) + 0.06 * Math.sin(5 * a + f.seed * 0.7);
  return Math.hypot(dx, dz) / (f.r * wob);
}

/** How close (x, z) is to one of the areas' rifts (0 on the crack, 1 at its edge, more beyond). */
function riftDist(fields, x, z) {
  let best = 9;
  for (const f of fields) for (const rf of f.rifts) {
    const ex = Math.cos(rf.a), ez = Math.sin(rf.a);
    const s = (x - f.x) * ex + (z - f.z) * ez;
    if (s < f.r * 0.6 || s > f.r * 0.6 + rf.len) continue;
    const wig = Math.sin(s * 0.45 + f.seed) * 1.2;
    const across = Math.abs(-(x - f.x) * ez + (z - f.z) * ex - wig);
    const w = 1.1 * Math.sin(Math.PI * Math.min(1, (s - f.r * 0.6) / rf.len)) + 0.3;
    best = Math.min(best, across / w);
  }
  return best;
}

const fieldV = (x, z, zone) => vnoise(x, z, 5, zone.id * 3 + 2);

const hash = (i, s = 1) => (((Math.imul(i + s * 7919, 2654435761) >>> 0) % 100000) / 100000);

/** A new zone from its outline (grid points). */
export function newZone(world, pts) {
  const zs = world.vzones || (world.vzones = []);
  const id = (zs.reduce((m, z) => Math.max(m, z.id), 0) || 0) + 1;
  const z = {
    id, name: `Volcanic zone ${id}`, pts: pts.map((p) => ({ x: +p.x.toFixed(2), z: +p.z.toFixed(2) })),
    freq: 1, strength: 1, stability: 0.5, type: 'andesitic', next: 'auto',
    fill: 0.15 + 0.5 * rnd(), infl: 0, so2: 0, history: [],
  };
  zs.push(z);
  world.vzKey = null;
  return z;
}

export function removeZoneAt(world, x, z) {
  const zs = world.vzones || [];
  const k = zs.findIndex((zz) => inPoly(zz.pts, x, z));
  if (k < 0) return false;
  zs.splice(k, 1);
  world.vzKey = null;
  return true;
}

function inPoly(pts, x, z) {
  let inside = false;
  for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
    const A = pts[a], B = pts[b];
    if ((A.z > z) !== (B.z > z) && x < ((B.x - A.x) * (z - A.z)) / (B.z - A.z) + A.x) inside = !inside;
  }
  return inside;
}

/** The zones rasterised (world.vzMask: zone index + 1) and each zone's chamber, when they change. */
export function ensureZones(world) {
  const N = world.N, n = N * N, zs = world.vzones || [];
  const key = `${N}:${zs.map((z) => `${z.id}/${z.pts.length}/${z.pts[0] && z.pts[0].x}/${z.strength.toFixed(2)}`).join(',')}`;
  if (world.vzKey === key && world.vzMask && world.vzMask.length === n) return;
  world.vzKey = key;
  const M = world.vzMask && world.vzMask.length === n ? world.vzMask.fill(0) : (world.vzMask = new Uint8Array(n));
  const H = world.height;
  zs.forEach((zone, k) => {
    let x0 = N, x1 = 0, z0 = N, z1 = 0;
    for (const p of zone.pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    x0 = Math.max(1, Math.floor(x0)); x1 = Math.min(N - 2, Math.ceil(x1)); z0 = Math.max(1, Math.floor(z0)); z1 = Math.min(N - 2, Math.ceil(z1));
    let cnt = 0, sx = 0, sz = 0, sh = 0, top = -Infinity;
    const cells = [];
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      if (!inPoly(zone.pts, x, z)) continue;
      const i = z * N + x;
      M[i] = k + 1; cnt++; sx += x; sz += z; sh += H[i]; top = Math.max(top, H[i]); cells.push(i);
    }
    zone.box = { x0, x1, z0, z1 };
    zone.area = cnt;
    if (!cnt) return;
    // The chamber: under the zone's middle, wider for a bigger zone, deeper for a stronger volcano
    const cx = sx / cnt, cz = sz / cnt, R = Math.max(3, Math.min(34, Math.sqrt(cnt) * 0.38));
    const depth = 7 + 5 * zone.strength + R * 0.25;
    zone.ch = { x: +cx.toFixed(1), z: +cz.toFixed(1), R: +R.toFixed(1), rv: +(R * 0.32 + 1.5).toFixed(1), top: +(sh / cnt - depth).toFixed(1) };
    zone.topH = top;
  });
}

/** Expected size (startEruption's 0.3–2.5) of a zone's next eruption: rolled once, when it starts filling. */
export function rollNext(zone) {
  const giant = vzParams.giants && rnd() < 0.035 * (0.5 + zone.stability) * (0.6 + 0.4 * zone.strength);
  const base = zone.strength * (0.55 + 0.9 * rnd()) * (0.75 + 0.6 * zone.stability);
  zone.nextSize = +Math.max(0.3, Math.min(2.5, giant ? 2.5 : base)).toFixed(2);
  zone.nextGiant = giant;
}
/** The size (the Erupt tool's 0.3–2.5) a chosen VEI needs, for this type; VEI 7–8 are giant eruptions. */
export function sizeForVEI(vei, type) {
  const base = type === 'rhyolitic' ? 2 : 1;
  return Math.max(0.3, Math.min(2.5, (vei - base) / 2));
}
export const NEXT_VEI = { auto: 'Rolled (the zone\'s own)', vei1: 'VEI 1', vei2: 'VEI 2', vei3: 'VEI 3', vei4: 'VEI 4', vei5: 'VEI 5', vei6: 'VEI 6', vei7: 'VEI 7 (giant)', vei8: 'VEI 8 (giant)' };
/** The VEI chosen for a zone's next eruption (0: rolled). */
export const chosenVEI = (z) => (z && z.nextVEI && z.nextVEI !== 'auto' ? parseInt(String(z.nextVEI).replace(/\D/g, ''), 10) || 0 : 0);

/** A volcanic explosivity index (1–8) for a size. */
export const veiOf = (size, giant, type, chosen) => {
  if (chosen && chosen !== 'auto') return parseInt(String(chosen).replace(/\D/g, ''), 10) || 7;
  if (giant) return 7;
  const rh = type === 'rhyolitic', s = Math.min(2.5, size * (rh ? 1.35 : 1));
  return Math.max(1, Math.min(8, Math.round((rh ? 2 : 1) + 2 * s)));
};

let lastPhase = null;

/** The weight over a zone's chamber: the mean height of the ground (and any lava on it) over it. */
function chamberLoad(world, ch) {
  const N = world.N, H = world.height, L = world.lava, R = ch.R;
  let s = 0, c = 0;
  for (let z = Math.max(1, Math.floor(ch.z - R)); z <= Math.min(N - 2, Math.ceil(ch.z + R)); z++) for (let x = Math.max(1, Math.floor(ch.x - R)); x <= Math.min(N - 2, Math.ceil(ch.x + R)); x++) {
    if ((x - ch.x) ** 2 + (z - ch.z) ** 2 > R * R) continue;
    const i = z * N + x;
    s += H[i] + (L ? L[i] : 0); c++;
  }
  return c ? s / c : 0;
}

/** Every 30 frames: the zones live. */
export function vzoneStep(world) {
  const N = world.N, n = N * N, H = world.height;
  // (years since last time, from the calendar; a jump in it doesn't count)
  const ph = seasonParams.phase;
  let years = seasonParams.enabled && lastPhase !== null ? (ph - lastPhase + 1) % 1 : 1 / 240;
  if (years > 0.05) years = 0.05;
  lastPhase = ph;
  decayAtmosphere(world, years);
  ashAndSoils(world, years);
  waterMinerals(world);
  const zs = world.vzones || [];
  // (a zone removed: its hydrothermal areas linger as relics, dying away over a few years)
  noteRemovedZones(world, zs);
  const relics = world.vzRelics || [];
  if (!vzParams.enabled || (!zs.length && !relics.length)) {
    world.steamVents = null; world.vzActive = false; if (world.vzOpen) world.vzOpen = null;
    // (sulfur an eruption left in the soil still weathers out, zones or none)
    const SS = world.soilSulfur;
    if (SS && SS.length === n) { const keep = Math.exp(-years / 40); for (let i = 0; i < n; i++) if (SS[i] > 0) { SS[i] *= keep; if (SS[i] < 0.005) SS[i] = 0; } }
    return;
  }
  world.vzActive = zs.length > 0;
  ensureZones(world);
  const M = world.vzMask, GW = world.groundwater;
  const field = (k, T = Float32Array) => (world[k] && world[k].length === n ? world[k] : (world[k] = new T(n)));
  const HEAT = field('geoHeat'), GT = field('gwTemp'), HS = field('hotSpring'), FU = field('fumarole'), TM = field('thermoMat'), SI = field('sinter');
  HEAT.fill(0); GT.fill(0); HS.fill(0); FU.fill(0); TM.fill(0);
  const vents = [];
  const geysers = world.geysers || (world.geysers = {});
  const seenGeyser = new Set();
  const stepSec = 0.5; // (30 frames)
  zs.forEach((zone, k) => {
    if (!zone.ch || !zone.area) return;
    if (zone.nextSize === undefined) rollNext(zone);
    const ch = zone.ch, b = zone.box;
    // (the weight of rock over the chamber now, before this step's own swelling and so on: what
    // changed since the last step was done to it from outside, by erosion, slides, digging…)
    const loadNow = chamberLoad(world, ch), chKey = `${ch.x},${ch.z},${ch.R}`;
    // --- The chamber fills ---
    const rate = (zone.freq / 10) * (1.25 - 0.6 * zone.stability);
    zone.fill = Math.min(1.2, (zone.fill || 0) + years * rate * (0.85 + 0.3 * rnd()));
    const fill = Math.min(1, zone.fill);
    // --- The heat in the ground: strongest over the chamber, more the fuller it is ---
    // (hot water spreads out through the ground beyond the outline, up to 14 cells: mostly through
    // porous rock full of groundwater, so springs and geysers can rise out there too)
    const pad = 14;
    const bx0 = Math.max(1, b.x0 - pad), bx1 = Math.min(N - 2, b.x1 + pad), bz0 = Math.max(1, b.z0 - pad), bz1 = Math.min(N - 2, b.z1 + pad);
    const bw = bx1 - bx0 + 1, bh = bz1 - bz0 + 1, dist = new Uint8Array(bw * bh).fill(255), queue = [];
    for (let z = bz0; z <= bz1; z++) for (let x = bx0; x <= bx1; x++) if (M[z * N + x] === k + 1) { dist[(z - bz0) * bw + (x - bx0)] = 0; queue.push((z - bz0) * bw + (x - bx0)); }
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q], cx = c % bw, cz = (c / bw) | 0, dd = dist[c] + 1;
      if (dd > pad) continue;
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = cx + ox, nz = cz + oz; if (nx < 0 || nz < 0 || nx >= bw || nz >= bh) continue; const j = nz * bw + nx; if (dist[j] > dd) { dist[j] = dd; queue.push(j); } }
    }
    // The zone's hydrothermal areas: one to three big ones, scattered over it, where the cracks let
    // the hot water up (hotFields); springs, pools, geysers, mats and vents gather in them and
    // along their rifts, not all over the zone
    const fieldsHere = hotFields(world, zone, k);
    // …and the hot, acid water slowly eats down and spreads out over the ground round each one,
    // laying sinter in the hollows, so it wears into a flat basin at the area's own level (a geyser's
    // mound standing up from the flat)
    for (const f of fieldsHere) flattenField(world, f, SI);
    let hot = 0, hotN = 0;
    for (let z = bz0; z <= bz1; z++) for (let x = bx0; x <= bx1; x++) {
      const i = z * N + x;
      const inside = M[i] === k + 1;
      const dOut = dist[(z - bz0) * bw + (x - bx0)];
      if (dOut > pad) continue;
      const d = Math.hypot(x - ch.x, z - ch.z) / (ch.R * 1.3);
      let h = (inside ? 0.28 : 0) + Math.max(0, 1 - d) * (0.45 + 0.35 * fill) * (0.7 + 0.3 * zone.strength);
      let porous = false;
      if (!inside) {
        // (beyond the outline: the zone's edge heat, carried out by the groundwater, farthest through
        // porous rock that's full of it)
        porous = POROUS.has(world.rockAt(H[i], i));
        const g0 = GW ? GW[i] : 0.5;
        h = Math.max(h, 0.42 + 0.2 * fill) * (porous ? Math.sqrt(1 - dOut / (pad + 1)) : (1 - dOut / (pad + 1)) * 0.35) * (0.35 + 0.65 * Math.min(1, g0 / 0.6));
      }
      h = Math.min(1, h * (0.85 + 0.3 * hash(i, 3)));
      if (h <= HEAT[i]) continue;
      HEAT[i] = h;
      const g = GW ? GW[i] : 0.5;
      // Groundwater temperature: heated from below (and hotter as the magma rises)
      GT[i] = Math.min(98, 12 + 80 * h + (vzParams.springsHeat ? 14 * fill * fill * h : 0));
      if (inside) { hot += h * g; hotN++; }
      // (out beyond the outline only hot springs and their kin, and only in porous, wet ground)
      if ((H[i] < (world.meanSea ?? -1e9) && !DRY[i])) {
        // (on the sea floor: hydrothermal vents, their hot water and gas bubbling up to the surface
        // as a slick of steam where the sea over them is shallow enough)
        if (vzParams.vents && inside && h > 0.5 && world.meanSea - H[i] < 8 && vnoise(x, z, 5, zone.id * 3 + 2) + 0.3 * h > 0.95 && rnd() < 0.08) vents.push({ i, burst: 0, size: 0.4 });
        continue;
      }
      if (!inside && !(porous && g > 0.5)) continue;
      // In which of the zone's hydrothermal areas (if any), and how far in (0 at its heart, 1 at its edge)
      let fd = 9, F0 = null;
      for (const f of fieldsHere) { const d = fieldDist(f, x, z); if (d < fd) { fd = d; F0 = f; } }
      const rift = fieldsHere.length ? riftDist(fieldsHere, x, z) : 9;
      if (vzParams.hotSprings && F0 && fd < 1 && g > 0.3) {
        // the area's ground is hot whatever the heat map says (the cracks bring it up here)
        const t = Math.max(GT[i], 96 - 62 * fd);
        GT[i] = t;
        if (F0.kind === 'prismatic') {
          // A great prismatic spring: a deep blue pool, ringed out from its rim with bands of
          // microbial mats in the colours of the water's heat as it spills and cools (white,
          // yellow, orange, green, brown)
          if (fd < 0.32) { HS[i] = t; world.water[i] = Math.max(world.water[i], 0.3 + 0.35 * (1 - fd / 0.32)); if (rnd() < 0.06) vents.push({ i, burst: 0, size: 0.7 }); }
          else if (vzParams.thermophiles) { TM[i] = 96 - 70 * (fd - 0.32) / 0.68; world.water[i] = Math.max(world.water[i], 0.03); }
          // (a sheet of sinter under it all)
          if (vzParams.sinter && SI[i] < 0.4) SI[i] += 0.002;
        } else {
          // A geyser mound: sinter built up into a low dome by its spills, the geyser in a little
          // pool on top, its run-off stepping down the sides in terraces crusted with yellow sulfur
          const mound = (F0.r * 0.16) * Math.max(0, 1 - fd * fd);
          if (vzParams.sinter && SI[i] < mound) { const add = Math.min(0.01, mound - SI[i]); SI[i] += add; H[i] += add; if (world.prevHeight) world.prevHeight[i] = H[i]; }
          if (fd < 0.14) {
            HS[i] = t; world.water[i] = Math.max(world.water[i], 0.12);
            if (vzParams.geysers && i === F0.vent) {
              seenGeyser.add(i);
              const gy = geysers[i] || (geysers[i] = { t: 5 + 30 * hash(i, 17) });
              gy.period = Math.max(8, (20 + 160 * (1 - (t - 62) / 36)) * (1.35 - Math.min(1, g)));
              gy.t -= stepSec * 4; // (a cycle of a few to tens of seconds as you watch)
              if (gy.t <= 0) { gy.t = gy.period * (0.8 + 0.4 * rnd()); vents.push({ i, burst: 1 }); world.water[i] += 0.25; }
              if (vzParams.sinter && rnd() < 0.3) terraces(world, i, h, SI);
            }
          } else if (fd < 0.95) {
            // (the steps: bands of sulfur crust and of mats in turn, down the mound)
            const band = Math.floor(fd * 7 + 0.6 * Math.sin(Math.atan2(z - F0.z, x - F0.x) * 3 + F0.seed));
            if (band % 2 === 0) FU[i] = Math.max(FU[i], 0.35);
            else if (vzParams.thermophiles) TM[i] = 90 - 55 * fd;
            if (fd < 0.5 && rnd() < 0.02) vents.push({ i, burst: 0, size: 0.4 });
          }
        }
      } else if (vzParams.vents && fieldsHere.length && rift < 1 && h > 0.25) {
        // A rift: a crack opening out from the hydrothermal area, steaming, its lips crusted with sulfur
        FU[i] = Math.max(FU[i], 0.5 + 0.3 * h);
        if (rnd() < 0.08) vents.push({ i, burst: 0, size: 0.5 });
      } else if (vzParams.vents && inside && F0 && fd < 1.2 + 0.4 * Math.min(2, vzParams.hydroFreq ?? 1) && h > 0.55 && fieldV(x, z, zone) + 0.3 * h > 1.05 - 0.1 * Math.min(3, vzParams.hydroFreq ?? 1)) {
        // (and a few sulfur vents on the hot ground just round it)
        FU[i] = h;
        const surge = vzParams.gasSurges ? 1 + 4 * Math.pow(fill, 3) : 1;
        if (rnd() < Math.min(0.9, ((GT[i] - 40) / 60) * 0.5 * surge)) vents.push({ i, burst: 0, size: 0.6 + 0.4 * surge / 5 });
      }
    }
    // (geysers whose spring has gone cold stop)
    // --- Gas: sulfur dioxide, tonnes a day ---
    const surge = vzParams.gasSurges ? 1 + 6 * Math.pow(fill, 3) : 1;
    zone.so2 = Math.round((40 + 400 * (hotN ? hot / hotN : 0)) * surge * (0.6 + 0.4 * zone.strength));
    // --- Swelling: the ground over the chamber rises by as much as the coming eruption is big ---
    const cv = chosenVEI(zone);
    const swellSize = cv ? sizeForVEI(cv, zone.next && zone.next !== 'auto' ? zone.next : zone.type) : zone.nextSize, swellGiant = cv ? cv >= 7 : zone.nextGiant;
    const target = vzParams.swelling ? fill * (0.6 + 1.1 * swellSize) * (swellGiant ? 1.8 : 1) : 0;
    const dInfl = (target - (zone.infl || 0)) * 0.25;
    if (Math.abs(dInfl) > 0.0005) {
      const R = ch.R * 1.4;
      for (let z = Math.max(1, Math.floor(ch.z - R)); z <= Math.min(N - 2, Math.ceil(ch.z + R)); z++) for (let x = Math.max(1, Math.floor(ch.x - R)); x <= Math.min(N - 2, Math.ceil(ch.x + R)); x++) {
        const d2 = ((x - ch.x) ** 2 + (z - ch.z) ** 2) / (R * R);
        if (d2 >= 1) continue;
        const i = z * N + x, s = (1 - d2) * (1 - d2);
        H[i] += dInfl * s; if (world.prevHeight) world.prevHeight[i] = H[i];
      }
      zone.infl = (zone.infl || 0) + dInfl;
      world.dirty = true;
    }
    // --- Steam quakes: groundwater flashing to steam in the hot cracks ---
    const wetHeat = hotN ? hot / hotN : 0;
    if (vzParams.steamQuakes && rnd() < Math.min(0.5, wetHeat * 0.25 * (0.5 + zone.freq * 0.2))) {
      const r = rnd() * ch.R, a = rnd() * 6.283;
      recordShock(world, 'steam', 1 + 1.6 * rnd() * (0.5 + wetHeat), ch.x + Math.cos(a) * r, ch.z + Math.sin(a) * r);
    }
    // --- Quake swarms as it nears eruption ---
    if (vzParams.swarms && fill > 0.72 && rnd() < (fill - 0.72) * 3) {
      const r = rnd() * ch.R * 0.6, a = rnd() * 6.283;
      recordShock(world, 'swarm', 1.8 + 2 * rnd() * fill, ch.x + Math.cos(a) * r, ch.z + Math.sin(a) * r);
      world.quake = Math.min(1.2, (world.quake || 0) + 0.06);
    }
    // --- Steam explosions: groundwater flashing all at once blows out a small crater ---
    if (vzParams.steamBlasts && rnd() < wetHeat * 0.012 * (0.5 + zone.freq * 0.25)) steamBlast(world, zone, k, vents);
    // --- Steam eruptions (phreatic): in the few years before an eruption, as the rising magma heats
    // the groundwater over it, and the few after, while the fresh rock cools under it, the water
    // flashes to steam in bigger bursts: a white column of steam and rock, a crater ringed with the
    // blocks it threw out, a quake, but no ash and no magma. Strongest just before and just after ---
    if (vzParams.steamBlasts) {
      const yrsTo = rate > 0 ? Math.max(0, (1 - fill) / rate) : Infinity;
      const nowY = (seasonParams.year || 1) + (seasonParams.phase || 0);
      const since = zone.lastEruptY !== undefined ? nowY - zone.lastEruptY : Infinity;
      const pre = yrsTo < 3 ? 1 - yrsTo / 3 : 0, post = since >= 0 && since < 3 ? 1 - since / 3 : 0;
      const win = Math.max(pre, post * 0.8);
      if (win > 0 && rnd() < 1 - Math.exp(-years * 5 * win * win * (0.6 + 0.4 * Math.min(1, wetHeat * 2)))) {
        steamBlast(world, zone, k, vents, true);
        world.vzNews = `${zone.name}: phreatic (steam) eruption, without ash`;
      }
    }
    // --- The flank bulges before a sideways blast ---
    flankBulge(world, zone, fill);
    // --- Landslides unloading the volcano: rock sliding off its flanks takes weight off the chamber,
    // the pressure on the magma drops, its gas comes out of solution and, if it's well filled, it
    // erupts (Mount St Helens, 1980). Only a big slide does it: a giant one, or one 24+ cells across,
    // over the chamber, with the chamber more than a third full ---
    if (vzParams.slideTrigger) {
      let big = false;
      for (const sl of world.landslides || []) {
        if (!(sl.time > (world.vzSlideT ?? -Infinity))) continue;
        if ((sl.mega || sl.r >= 12) && Math.hypot(sl.x - ch.x, sl.z - ch.z) < ch.R * 1.8) { big = true; zone.slideDir = Math.atan2(sl.z - ch.z, sl.x - ch.x); }
      }
      if (big && zone.fill > 0.35 && zone.fill < 1) {
        zone.earlyFill = Math.min(1, zone.fill);
        zone.fill = 1; zone.slideTriggered = true;
        world.vzNews = `${zone.name}: landslides off its flanks have unloaded the magma chamber, and it is erupting early, with the magma it has`;
      }
    }
    // --- Unloading the chamber, by any means: rock taken off the ground over it (worn away, slid off,
    // dug out, blown off by a neighbour) lowers the pressure that holds the gas in the magma. Take off
    // enough while it's filling and the gas comes out of solution all at once: it erupts there and
    // then, early, with only the magma it has so far (a smaller eruption the less full it was). The
    // fuller the chamber, the less it takes. Slow wearing down over the decades is made up for as the
    // pressure settles (zone.unload fades over several years) ---
    if (zone.loadKey === chKey && zone.loadEnd !== undefined && !zone.activeEv && zone.fill >= 0.25 && zone.fill < 1) {
      zone.unload = Math.max(0, (zone.unload || 0) * Math.exp(-years / 8) + (zone.loadEnd - loadNow));
      // (as a share of the rock over the chamber: from the surface down to its roof)
      const over = Math.max(4, zone.loadEnd - ch.top);
      const share = zone.unload / over, needed = 0.05 + 0.25 * (1 - Math.min(1, zone.fill));
      zone.unloadShare = +(share / needed).toFixed(3); // (how close it is to going: 1 = now)
      if (vzParams.unloadTrigger !== false && share > needed) {
        zone.earlyFill = Math.min(1, zone.fill);
        zone.fill = 1; zone.unloaded = true;
        world.vzNews = `${zone.name}: so much rock has been taken off the magma chamber that the pressure has dropped and it is erupting early, with the magma it has (${Math.round(zone.earlyFill * 100)}% full)`;
      }
    } else { zone.unload = 0; zone.unloadShare = 0; }
    // --- After an eruption: the ground smoothed over once it's done ---
    if (zone.activeEv && !(world.events || []).includes(zone.activeEv)) { zone.activeEv = null; zoneAftermath(world, zone, k); }
    // --- Eruption ---
    if (zone.fill >= 1 && !zone.activeEv) erupt(world, zone, k, vents);
    // (the weight over it after this step's own doings, for the next step to compare with)
    zone.loadEnd = chamberLoad(world, zone.ch); zone.loadKey = `${zone.ch.x},${zone.ch.z},${zone.ch.R}`;
  });
  // (the heat in the ground has no hard edge at the zone's outline: heat spreads through rock, so it
  // eases off over several cells either side of it; blurred twice, about a Gaussian 4 cells across)
  softenHeat(HEAT, N, 4);
  // The relics of removed zones: their springs shrinking in to their hearts and cooling, the
  // geysers going off more and more rarely before they stop, the sulfur and the vents dying away
  for (let r = relics.length - 1; r >= 0; r--) {
    const R = relics[r];
    R.life -= years / 4; // (gone in about four years)
    if (R.life <= 0) { relics.splice(r, 1); continue; }
    relicStep(world, R, { HS, TM, FU, GT, SI, geysers, seenGeyser, vents, stepSec });
  }
  // Sulfur stays in the soil: the crusts, vents and rifts (and, less, the acid springs and their
  // mats) leave it behind, and it weathers out only over decades, so the ground stays sour long after
  // the heat has gone (world.soilSulfur, 0…1: it turns the soil acid, sim/species.js)
  {
    const SS = field('soilSulfur');
    const keep = Math.exp(-years / 40);
    for (let i = 0; i < n; i++) {
      let v = SS[i];
      const add = FU[i] > 0 ? 0.6 * FU[i] : HS[i] > 0 ? 0.25 : TM[i] > 0 ? 0.12 : 0;
      if (add > 0) v = Math.min(1, v + add * years * 2 * (1 - v));
      else if (v > 0) { v *= keep; if (v < 0.005) v = 0; }
      SS[i] = v;
    }
  }
  for (const key of Object.keys(geysers)) if (!seenGeyser.has(+key)) delete geysers[key];
  // Round each active hydrothermal area, out to nearly three times its size, the hot, acid,
  // mineral-crusted ground holds only open country: grassland, shrubs and a few heat-tolerant trees
  // such as cork oak (world.vzOpen, 0…1: sim/vegetation.js, sim/species.js)
  const OPEN = field('vzOpen');
  OPEN.fill(0);
  for (const f of [...zs.flatMap((zone) => zone.fields || []), ...relics.flatMap((R) => R.fields.map((f) => ({ ...f, fade: R.life })))]) {
    const R = f.r * 1.3 * 2.8;
    for (let z = Math.max(1, Math.floor(f.z - R)); z <= Math.min(N - 2, Math.ceil(f.z + R)); z++) for (let x = Math.max(1, Math.floor(f.x - R)); x <= Math.min(N - 2, Math.ceil(f.x + R)); x++) {
      const d = fieldDist(f, x, z);
      if (d >= 2.8) continue;
      const o = (d < 1.6 ? 1 : 1 - (d - 1.6) / 1.2) * (f.fade ?? 1); // (a relic's hold on the land loosening as it dies)
      const i = z * N + x;
      if (o > OPEN[i]) OPEN[i] = o;
    }
  }
  for (const sl of world.landslides || []) if (sl.time > (world.vzSlideT ?? -Infinity)) world.vzSlideT = sl.time;
  world.steamVents = vents;
}

/** A small crater blown out by steam (no lava). */
function steamBlast(world, zone, k, vents, big = false) {
  const N = world.N, H = world.height, M = world.vzMask, HEAT = world.geoHeat;
  let best = -1, bh = 0;
  for (let t = 0; t < 40; t++) {
    const x = zone.box.x0 + Math.floor(rnd() * (zone.box.x1 - zone.box.x0 + 1)), z = zone.box.z0 + Math.floor(rnd() * (zone.box.z1 - zone.box.z0 + 1));
    const i = z * N + x;
    if (M[i] !== k + 1) continue;
    const s = HEAT[i] * (world.groundwater ? world.groundwater[i] : 0.5);
    if (s > bh) { bh = s; best = i; }
  }
  if (best < 0) return;
  const x0 = best % N, z0 = (best / N) | 0, r = (big ? 3 : 2) + (big ? 2.5 : 1.5) * rnd(), depth = (big ? 1.6 : 1.2) + (big ? 1.8 : 1.2) * rnd();
  const B = Math.ceil(r * 2.2);
  let thrown = 0;
  for (let dz = -B; dz <= B; dz++) for (let dx = -B; dx <= B; dx++) {
    const x = x0 + dx, z = z0 + dz;
    if (x < 1 || z < 1 || x >= N - 1 || z >= N - 1) continue;
    const d = Math.hypot(dx, dz) / r, i = z * N + x;
    if (d < 1) { const cut = depth * (1 - d * d); if (cut > 0.3) wreckGround(world, i); H[i] -= cut; thrown += cut; if (world.prevHeight) world.prevHeight[i] = H[i]; }
    if (d < 1.8) { world.vegetation[i] *= 0.2; if (world.forestAge) world.forestAge[i] = 0; }
  }
  // (a steam eruption throws the rock it blew out round the crater: a low, rough rim of blocks)
  if (big && thrown > 0) {
    let wsum = 0; const ring = [];
    for (let dz = -B; dz <= B; dz++) for (let dx = -B; dx <= B; dx++) { const d = Math.hypot(dx, dz) / r; if (d >= 1 && d < 2.2) { const wgt = (1 - Math.abs(d - 1.3) / 0.9) * (0.6 + 0.8 * rnd()); if (wgt > 0) { ring.push([dx, dz, wgt]); wsum += wgt; } } }
    for (const [dx, dz, wgt] of ring) { const x = x0 + dx, z = z0 + dz; if (x < 1 || z < 1 || x >= N - 1 || z >= N - 1) continue; const i = z * N + x; H[i] += (thrown * 0.7 * wgt) / wsum; if (world.prevHeight) world.prevHeight[i] = H[i]; }
  }
  recordShock(world, 'phreatic', big ? 2.8 + rnd() : 2.4 + 1.2 * rnd(), x0, z0);
  world.quake = Math.min(1.5, (world.quake || 0) + (big ? 0.5 : 0.3));
  vents.push({ i: best, burst: big ? 3 : 2 });
  // (a big one's white column keeps roaring up for several seconds: sim's effects)
  if (big) (world.steamColumns ||= []).push({ i: best, t: 5 + 4 * rnd(), size: r });
  world.dirty = true;
}


/**
 * Before a VEI 4+ eruption that will burst out sideways (as at Mount St Helens in 1980), magma
 * pushing into the volcano's flank makes it bulge outward, more the fuller the chamber, until the
 * flank gives way. Decided once the chamber is half full (as the card says, or by chance as for
 * any sideways blast), out of the zone's set blast direction or its steepest, lowest flank. The
 * sideways blast then tears the bulge away; if it doesn't come after all, the bulge sinks back.
 */
function flankBulge(world, zone, fill) {
  const N = world.N, H = world.height, ch = zone.ch;
  // (the plan, made once the chamber is half full)
  if (zone.bulgePlan === undefined && fill >= 0.5) {
    const type = zone.next && zone.next !== 'auto' ? zone.next : zone.type;
    const chosen = chosenVEI(zone), vei = chosen || veiOf(zone.nextSize ?? zone.strength, zone.nextGiant, type);
    const nl = zone.nextLateral || 'auto';
    let side = false;
    if (type !== 'basaltic' && vei >= 4 && vei < 7 && nl !== 'no') {
      const odds = (vei >= 6 ? 0.4 : vei === 5 ? 0.25 : 0.08) * (volcanoSettings.lateralChance ?? 1);
      side = nl === 'yes' || rnd() < odds;
    }
    let dir = null;
    if (side) {
      if (zone.lateralDir && String(zone.lateralDir).startsWith('a')) dir = (parseFloat(String(zone.lateralDir).slice(1)) * Math.PI) / 180;
      else { let lo = Infinity; for (let q = 0; q < 24; q++) { const a = (q / 24) * 6.283, x = Math.round(ch.x + Math.cos(a) * ch.R * 0.8), z = Math.round(ch.z + Math.sin(a) * ch.R * 0.8); if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue; const h = H[z * N + x]; if (h < lo) { lo = h; dir = a; } } }
    }
    zone.bulgePlan = side && dir !== null ? { dir, vei, height: 1.5 + 1.4 * (vei - 4) } : null;
    zone.bulge = 0;
  }
  // (called off: the card says no now)
  if (zone.bulgePlan && zone.nextLateral === 'no') zone.bulgePlan = null;
  const P = zone.bulgePlan;
  const target = P ? P.height * Math.pow(Math.max(0, (Math.min(1, fill) - 0.5) / 0.5), 1.4) : 0;
  const d = target - (zone.bulge || 0);
  if (Math.abs(d) < 0.002) return;
  const dir = P ? P.dir : zone.bulgeLastDir;
  if (dir === undefined || dir === null) { zone.bulge = 0; return; }
  zone.bulgeLastDir = dir;
  const cx = ch.x + Math.cos(dir) * ch.R * 0.55, cz = ch.z + Math.sin(dir) * ch.R * 0.55, R = ch.R * 0.6;
  for (let z = Math.max(1, Math.floor(cz - R)); z <= Math.min(N - 2, Math.ceil(cz + R)); z++) for (let x = Math.max(1, Math.floor(cx - R)); x <= Math.min(N - 2, Math.ceil(cx + R)); x++) {
    // (a dome pushed out of the flank, a little longer up and down the slope than across it)
    const ax = x - cx, az = z - cz, along = ax * Math.cos(dir) + az * Math.sin(dir), across = -ax * Math.sin(dir) + az * Math.cos(dir);
    const q = (along * along) / (R * R) + (across * across) / (R * R * 0.6);
    if (q >= 1) continue;
    const i = z * N + x;
    H[i] += d * (1 - q) * (1 - q); if (world.prevHeight) world.prevHeight[i] = H[i];
  }
  zone.bulge = (zone.bulge || 0) + d;
  world.dirty = true;
}

/** The zone erupts. */
function erupt(world, zone, k, vents) {
  const N = world.N, M = world.vzMask, HEAT = world.geoHeat, ch = zone.ch;
  // The vent: the hottest spot near the middle (a fissure for basalt)
  let best = Math.round(ch.z) * N + Math.round(ch.x), bh = -1;
  for (let t = 0; t < 60; t++) {
    const r = rnd() * ch.R * 0.7, a = rnd() * 6.283;
    const x = Math.round(ch.x + Math.cos(a) * r), z = Math.round(ch.z + Math.sin(a) * r);
    if (x < 2 || z < 2 || x >= N - 2 || z >= N - 2) continue;
    const i = z * N + x;
    if (M[i] !== k + 1) continue;
    const s = HEAT[i] + world.height[i] * 0.01 + rnd() * 0.1;
    if (s > bh) { bh = s; best = i; }
  }
  const vx = best % N, vz = (best / N) | 0;
  const type = zone.next && zone.next !== 'auto' ? zone.next : zone.type;
  // (gas-rich rhyolite erupts more explosively than the zone's average)
  // (the size you chose for it, Next eruption VEI, or the zone's own roll)
  // (set off early, by unloading: only as big as the magma it had by then allows)
  const early = zone.earlyFill !== undefined ? Math.max(0.25, Math.min(1, zone.earlyFill)) : 1;
  zone.earlyFill = undefined;
  const chosen0 = chosenVEI(zone);
  const full = chosen0 ? sizeForVEI(chosen0, type) : Math.min(2.5, (zone.nextSize ?? zone.strength) * (type === 'rhyolitic' ? 1.35 : 1));
  const size = Math.max(0.3, full * early);
  const chosen = chosen0 && early < 1 ? 0 : chosen0; // (early: its size, not the VEI chosen for it full)
  const giant = early < 0.9 ? false : chosen0 ? chosen0 >= 7 : !!zone.nextGiant;
  const a = { x: vx, z: vz };
  let b2 = a;
  if (type === 'basaltic') { const ang = rnd() * Math.PI; const L = 4 + 6 * size; b2 = { x: Math.max(2, Math.min(N - 3, vx + Math.cos(ang) * L)), z: Math.max(2, Math.min(N - 3, vz + Math.sin(ang) * L)) }; }
  // (basalt is runny and lets its gas go: fountains and flows, not great explosions; VEI 4 at most
  // unless you choose bigger)
  const vei = chosen || (giant && type !== 'basaltic' ? 7 : Math.max(1, Math.min(type === 'basaltic' ? 4 : 8, Math.round((type === 'rhyolitic' ? 2 : 1) + 2 * size))));
  // (set off by a landslide: the flank it took away gives way, and the blast goes out that side)
  // (sideways: set off by a landslide, out the side it took away; or as the card says)
  const nl = zone.nextLateral || 'auto';
  // (and a flank that has been bulging out bursts that way: flankBulge)
  const bulged = zone.bulgePlan && nl !== 'no' ? zone.bulgePlan.dir : null;
  const lateral = zone.slideTriggered && zone.slideDir !== undefined && nl !== 'no' ? zone.slideDir : bulged !== null ? bulged : nl === 'yes' ? 'always' : nl === 'no' ? 'never' : 'auto';
  // (VEI 6+: the zone's own crater, below, rather than the mountain's collapse)
  const evx = startEruption(world, a, b2, { eruption: type, size, vei, collapse: vzParams.calderas && vei < 6 ? undefined : false, lateral, lateralDir: zone.lateralDir || 'auto' });
  zone.activeEv = evx; // (smoothed over when it ends: zoneAftermath)
  zone.lastEruptY = (seasonParams.year || 1) + (seasonParams.phase || 0); // (steam eruptions go on for a few years after)
  // (the bulge: torn away by the sideways blast, or sinking back if it didn't come that way)
  if (zone.bulgePlan && evx && evx.lateral) zone.bulge = 0;
  zone.bulgePlan = undefined;
  zone.history = (zone.history || []).slice(-19);
  zone.history.push({ year: +((seasonParams.year || 1) + (seasonParams.phase || 0)).toFixed(2), type, size, vei, giant, early: early < 1 ? +early.toFixed(2) : undefined, unloaded: zone.unloaded || undefined, slides: zone.slideTriggered || undefined, sideways: (evx && evx.lateral) || undefined, by: zone.triggeredBy || undefined });
  zone.triggeredBy = undefined;
  zone.slideTriggered = false;
  zone.unloaded = false; zone.unload = 0;
  zone.last = zone.history[zone.history.length - 1];
  recordShock(world, giant ? 'giant' : 'zone', giant ? 7.2 : 3.5 + 1.2 * size, vx, vz);
  // Lahars: snow melted and crater lakes emptied pour down the valleys as mudflows
  // (a zone under the sea erupts as a submarine volcano, sim/volcanism.js: no lahars; ash only from shallow water)
  const sub = evx && evx.submarine;
  if (sub) zone.submarine = sub;
  if (vzParams.lahars && !sub) lahars(world, zone, k, vx, vz, size);
  // Ash downwind
  if (vzParams.ashfall && type !== 'basaltic' && sub !== 'deep') ashfall(world, vx, vz, size * (giant ? 3 : 1) * (sub ? 0.5 : 1));
  // The chamber empties; after the biggest the ground over it collapses into a caldera
  // (a giant one brings the whole mountain down: sim/volcanism.js; a big one, the ground over the chamber)
  if (vzParams.calderas && vei >= 6) zoneCrater(world, zone, k, vei);
  else if (vzParams.calderas && vei === 5) caldera(world, zone, false, 1.25, type);
  // (the shaking and the emptying chamber stir up the volcanic zones round about)
  if (vei >= 4) stirNeighbours(world, zone, vei);
  // (a giant eruption's sulfur veil and ash sky: sim/volcanism.js, for every giant eruption)
  zone.fill = 0.02; zone.next = 'auto'; zone.nextVEI = 'auto'; zone.nextLateral = 'auto'; zone.nextSize = undefined; zone.nextGiant = false;
  rollNext(zone);
  vents.push({ i: best, burst: 3 });
}

/**
 * A VEI 6+ eruption from a zone empties its chamber so far that the whole zone falls in: the land
 * inside the outline drops into one wide crater a few units below the lowest point of its rim (kept
 * above the sea unless the rim is lower), its walls sloping up to the outline; the rain fills it.
 */
function zoneCrater(world, zone, k, vei) {
  const N = world.N, n = N * N, H = world.height, M = world.vzMask, b = zone.box;
  const sea = world.meanSea !== undefined && world.meanSea > -999 ? world.meanSea : -Infinity;
  // (the rim: the land just outside the zone's outline, 2–6 cells out, at its lowest quarter; not
  // the zone's own edge, which the last collapse may already have taken down, so collapse after
  // collapse doesn't dig an ever deeper hole)
  const ringH = [];
  for (let z = Math.max(1, b.z0 - 6); z <= Math.min(N - 2, b.z1 + 6); z++) for (let x = Math.max(1, b.x0 - 6); x <= Math.min(N - 2, b.x1 + 6); x++) {
    const i = z * N + x;
    if (M[i] === k + 1) continue;
    let near = false;
    for (let dz = -6; dz <= 6 && !near; dz += 2) for (let dx = -6; dx <= 6; dx += 2) { const j = (z + dz) * N + (x + dx); if (z + dz >= 0 && z + dz < N && x + dx >= 0 && x + dx < N && M[j] === k + 1 && Math.abs(dx) + Math.abs(dz) >= 2) { near = true; break; } }
    if (near) ringH.push(H[i]);
  }
  if (!ringH.length) return;
  ringH.sort((p, q) => p - q);
  const rim = ringH[Math.floor(ringH.length * 0.25)];
  const depth = 2 + 0.8 * (vei - 5) + 0.4 * zone.strength; // (a few units: 3.2 at VEI 6, 4.8 at VEI 8)
  const floor = rim > sea + 2.5 ? Math.max(rim - depth, sea + 1.2) : Math.max(rim - depth, rim - 2); // (a low-lying zone: barely sinks, the sea is not let in)
  // (the crater's shape: not the outline you drew, straight sides and all, but a natural one of
  // about the zone's size, round the chamber, with a wandering, ragged rim; the walls slope up
  // over the outer half)
  const shape = zoneShape(world, zone, k);
  const { x0, x1, z0, z1 } = shape.box;
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const e = shape.e(x, z);
    if (e >= 1.15) continue;
    const i = z * N + x;
    const t = 1 - Math.max(0, Math.min(1, (e - 0.5) / 0.65)), s = t * t * (3 - 2 * t);
    const target = rim - 0.3 + (floor - (rim - 0.3)) * s;
    if (H[i] > target) { if (H[i] - target > 0.3) wreckGround(world, i); H[i] = target; if (world.prevHeight) world.prevHeight[i] = target; world.vegetation[i] *= 0.2; if (world.forestAge) world.forestAge[i] = 0; }
  }
  collapseWalls(world, zone.ch.x, zone.ch.z, Math.max(b.x1 - b.x0, b.z1 - b.z0) * 0.65 + 6); // (the walls fall in where too steep)
  for (let q = 0; q < 4; q++) thermalStep(world, { x: zone.ch.x, z: zone.ch.z, r: Math.max(b.x1 - b.x0, b.z1 - b.z0) * 0.6 + 4 }, 1);
  zone.infl = 0;
  zone.calderas = (zone.calderas || 0) + 1;
  world.vzKey = null; // (the chamber sits under the new floor)
  recordShock(world, 'collapse', 6 + 0.4 * (vei - 6), zone.ch.x, zone.ch.z);
  world.dirty = true;
}

/**
 * A big eruption (VEI 4+) stirs up the volcanic zones round about: the quakes crack their rock and
 * the shift in pressure draws magma up, so their chambers fill by (VEI − 3) × 0.25, less the farther
 * away (out to 60 + 25 per VEI cells). One already well filled erupts early.
 */
function stirNeighbours(world, zone, vei) {
  const reach = 60 + 25 * vei;
  for (const o of world.vzones || []) {
    if (o === zone || !o.ch) continue;
    const d = Math.hypot(o.ch.x - zone.ch.x, o.ch.z - zone.ch.z);
    if (d >= reach) continue;
    const boost = (vei - 3) * 0.25 * (1 - d / reach);
    if (boost < 0.01) continue;
    const before = o.fill || 0;
    o.fill = Math.min(1.2, before + boost);
    if (o.fill >= 1 && before < 1) { o.triggeredBy = zone.name; world.vzNews = `${zone.name}'s eruption has set off ${o.name}`; }
  }
}

/** After a zone's eruption ends, the rough ground inside the zone is smoothed over (the shape stays). */
function zoneAftermath(world, zone, k) {
  const N = world.N, H = world.height;
  // (over the zone's natural shape, not its drawn outline, and fading out past its edge, so no seam
  // is left along the lines you drew)
  // Only what stands out from all round it is trimmed: a needle above every neighbour, a pit below
  // every one. Ridges, valleys, flows and cones stay as they are (blurring the whole zone, as it once
  // did, wore the land round a long basaltic eruption flat)
  const shape = zoneShape(world, zone, k);
  const { x0, x1, z0, z1 } = shape.box;
  for (let pass = 0; pass < 3; pass++) {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = z * N + x;
      const e = shape.e(x, z);
      if (e >= 1.4 || world.builtUp(i)) continue;
      const wgt = e < 1 ? 1 : 1 - (e - 1) / 0.4;
      let hi = -Infinity, lo = Infinity;
      for (const j of [i - 1, i + 1, i - N, i + N, i - N - 1, i - N + 1, i + N - 1, i + N + 1]) { if (H[j] > hi) hi = H[j]; if (H[j] < lo) lo = H[j]; }
      let t = H[i];
      if (H[i] > hi + 0.6) t = hi + 0.6;
      else if (H[i] < lo - 0.6) t = lo - 0.6;
      if (t !== H[i]) { H[i] += (t - H[i]) * wgt; if (world.prevHeight) world.prevHeight[i] = H[i]; }
    }
  }
  despikeArea(world, zone.ch.x, zone.ch.z, shape.R * 1.4);
  world.dirty = true;
}

/**
 * A zone's natural shape, for what happens to the ground there (its crater, the smoothing after an
 * eruption): a round-ish area as big as the zone, centred on its chamber, its edge wandering in and
 * out with direction (the zone's own ring faults, the same each time) and ragged in detail. e(x, z)
 * is 0 at the centre and 1 at the edge. Not the drawn outline: land doesn't sink in straight lines.
 */
function zoneShape(world, zone, k) {
  const N = world.N, M = world.vzMask, b = zone.box;
  let cells = 0;
  for (let z = b.z0; z <= b.z1; z++) for (let x = b.x0; x <= b.x1; x++) if (M[z * N + x] === k + 1) cells++;
  const R = Math.max(4, Math.sqrt(Math.max(1, cells) / Math.PI));
  zone.rimSeed ??= (Math.random() * 2 ** 31) | 0;
  const wob = rimWobble(zone.rimSeed, 1.6), sd = zone.rimSeed % 1000;
  const cx = zone.ch.x, cz = zone.ch.z;
  const e = (x, z) => {
    const r = Math.hypot(x - cx, z - cz) / (R * wob(Math.atan2(z - cz, x - cx)));
    const rag = 0.07 * Math.sin(x * 0.31 + sd) * Math.sin(z * 0.27 + sd * 1.3) + 0.05 * Math.sin((x + z) * 0.53 + sd * 0.7);
    return r + rag;
  };
  const B = R * 1.45 * 1.45 + 3;
  return { e, R, box: { x0: Math.max(1, Math.floor(cx - B)), x1: Math.min(N - 2, Math.ceil(cx + B)), z0: Math.max(1, Math.floor(cz - B)), z1: Math.min(N - 2, Math.ceil(cz + B)) } };
}

function lahars(world, zone, k, vx, vz, size) {
  const N = world.N, M = world.vzMask, W = world.water, S = world.snow, H = world.height;
  let snow = 0, lake = 0;
  const b = zone.box;
  for (let z = b.z0; z <= b.z1; z++) for (let x = b.x0; x <= b.x1; x++) {
    const i = z * N + x;
    if (M[i] !== k + 1) continue;
    if (S && S[i] > 0.05) { snow += S[i]; S[i] *= 0.2; }
    if (W[i] > 0.4 && Math.hypot(x - vx, z - vz) < zone.ch.R) { lake += W[i]; W[i] *= 0.3; }
  }
  const mass = snow * 0.04 * size + lake * 0.4;
  if (mass < 2) return;
  if (!world.debris) world.debris = [];
  // Mudflows set off down the steepest ways from the vent
  const parcels = Math.min(24, 4 + Math.floor(mass / 4));
  for (let p = 0; p < parcels; p++) {
    const a = (p / parcels) * 6.283 + rnd() * 0.4, r = 2 + rnd() * 3;
    const x = vx + Math.cos(a) * r, z = vz + Math.sin(a) * r;
    if (x < 2 || z < 2 || x > N - 3 || z > N - 3) continue;
    const i = Math.round(z) * N + Math.round(x);
    if (H[i] > H[vz * N + vx]) continue;
    world.debris.push({ x, z, vx: Math.cos(a) * 9, vz: Math.sin(a) * 9, mass: Math.min(6, mass / parcels), age: 0, lahar: true });
  }
  world.laharCount = (world.laharCount || 0) + 1;
  addLaharArea(world, vx, vz, Math.min(N, 60));
}

function ashfall(world, vx, vz, strength) {
  const N = world.N, n = N * N;
  const A = world.ashFall && world.ashFall.length === n ? world.ashFall : (world.ashFall = new Float32Array(n));
  const ang = (((climateParams.windAngle || 0) + windNow.veer) * Math.PI) / 180, ux = Math.cos(ang), uz = Math.sin(ang);
  const L = 18 + 22 * strength, Wd = 6 + 6 * strength;
  const ph0 = rnd() * 6.283, ph1 = rnd() * 6.283, ph2 = rnd() * 6.283;
  for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) {
    const dx = x - vx, dz = z - vz;
    const along = dx * ux + dz * uz, across = -dx * uz + dz * ux;
    if (along < -Wd || along > L) continue;
    const spread = Wd * (0.6 + Math.max(0, along) / L);
    if (Math.abs(across) > spread) continue;
    const f0 = (1 - Math.max(0, along) / L) * (1 - Math.abs(across) / spread);
    // (patchy, and fading out at its edges rather than ending at a line)
    const f = f0 * f0 * (0.6 + 0.4 * vnoise(x + ph0 * 40, z + ph1 * 40, 9, 77 + Math.round(ph2 * 10))); // (patchy, in no pattern)
    const i = z * N + x;
    A[i] = Math.min(1, A[i] + f * Math.min(1, 0.4 * strength));
    if (world.snow && world.snow[i] > 0) world.snow[i] *= 1 - Math.min(0.9, f * 0.8); // (ash on snow: it melts)
    ashIntoWater(world, i, f * 0.04 * Math.min(2, strength)); // (and fouls the water it falls on)
    if (A[i] > 0.3) world.vegetation[i] *= 1 - 0.3 * A[i];
  }
}

function caldera(world, zone, giant, scale = 1, type = zone.type) {
  const N = world.N, H = world.height, ch = zone.ch, R = ch.R * (giant ? 1 : 0.8) * scale;
  // (a basaltic caldera is a pit the lava drains out of, shallower)
  const depth = (giant ? 5 : 3) * (0.7 + 0.3 * zone.strength) * (type === 'basaltic' ? 0.6 : 1);
  const sea = world.meanSea !== undefined && world.meanSea > -999 ? world.meanSea : -Infinity;
  // (ring faults don't run in a perfect circle, and each zone keeps its own: a collapse follows the
  // same faults as the last one, so collapses one after another don't round it off)
  zone.rimSeed ??= (Math.random() * 2 ** 31) | 0;
  const wob = rimWobble(zone.rimSeed, 1.4);
  // (no deeper than so far below the land round it: repeated collapses widen and settle the floor,
  // they don't dig an ever deeper pit)
  let ring = 0, rc = 0;
  for (let a = 0; a < 48; a++) {
    const ang = (a / 48) * 6.283, r = R * 1.5 * wob(ang);
    const x = Math.round(ch.x + Math.cos(ang) * r), z = Math.round(ch.z + Math.sin(ang) * r);
    if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue;
    ring += H[z * N + x]; rc++;
  }
  const minFloor = rc ? ring / rc - (giant ? 7 : 4) * (0.7 + 0.3 * zone.strength) : -Infinity;
  const B = R * 1.85 + 2;
  for (let z = Math.max(1, Math.floor(ch.z - B)); z <= Math.min(N - 2, Math.ceil(ch.z + B)); z++) for (let x = Math.max(1, Math.floor(ch.x - B)); x <= Math.min(N - 2, Math.ceil(ch.x + B)); x++) {
    const d = Math.hypot(x - ch.x, z - ch.z) / (R * wob(Math.atan2(z - ch.z, x - ch.x)));
    if (d >= 1.3) continue;
    // (a flat floor dropped inside ring faults, a wall sloping up to the edge)
    const t = d < 0.7 ? 1 : 1 - (d - 0.7) / 0.6, s = t * t * (3 - 2 * t);
    const i = z * N + x;
    // (not below the sea, so the sea doesn't pour in: the rain fills it into a lake by itself)
    const target = Math.max(H[i] - depth * s, minFloor + (1 - s) * (H[i] - minFloor), H[i] > sea + 2 ? sea + 1.2 : -Infinity);
    if (target < H[i]) { if (H[i] - target > 0.3) wreckGround(world, i); H[i] = target; }
    if (world.prevHeight) world.prevHeight[i] = H[i];
    if (s > 0.5) { world.vegetation[i] *= 0.3; if (world.forestAge) world.forestAge[i] = 0; }
  }
  collapseWalls(world, ch.x, ch.z, R * 1.6 + 4); // (walls steeper than a landslide's slope fall in onto the floor)
  for (let q = 0; q < 6; q++) thermalStep(world, { x: ch.x, z: ch.z, r: R * 1.3 + 3 }, 1); // (no spires left on the walls)
  zone.calderas = (zone.calderas || 0) + 1; // (the swelling still sinks back gradually, as after any eruption)
  ensureZones(world); world.vzKey = null; // (the chamber sits lower under the collapsed ground)
  world.dirty = true;
}


/** The sulfur veil and the ash in the sky fade. */
function decayAtmosphere(world, years) {
  const tau = Math.max(0.1, world.aerosolYears || 1);
  if (climateParams.aerosol) {
    climateParams.aerosol *= Math.exp(-years * 2.3 / tau); // (mostly gone after its time)
    if (climateParams.aerosol < 0.02) climateParams.aerosol = 0;
  }
  if (world.ashSky) {
    world.ashSky *= Math.exp(-years * 3 / tau);
    if (world.ashSky < 0.01) world.ashSky = 0;
  }
}

/** Ash fades from the ground into rich soil over the years. */
function ashAndSoils(world, years) {
  const A = world.ashFall;
  if (!A) return;
  const n = A.length, S = world.ashSoil && world.ashSoil.length === n ? world.ashSoil : (world.ashSoil = new Float32Array(n));
  const k = Math.min(1, years * 1.5);
  let any = false;
  for (let i = 0; i < n; i++) {
    if (A[i] <= 0) continue;
    any = true;
    const d = A[i] * k;
    A[i] -= d; if (A[i] < 0.005) A[i] = 0;
    if (vzParams.volcanicSoils) S[i] = Math.min(1, S[i] + d * 0.8);
  }
  if (vzParams.volcanicSoils) for (let i = 0; i < n; i++) if (S[i] > 0.02) {
    if (world.humus && world.humus[i] < 1) world.humus[i] = Math.min(1, world.humus[i] + 0.0015 * S[i]);
    if (world.farmSoil && world.farmSoil[i] < 1) world.farmSoil[i] = Math.min(1, world.farmSoil[i] + 0.002 * S[i]);
  }
  if (!any && !world.ashSoil) world.ashFall = null;
}

// --- Water minerals & pH ------------------------------------------------------------------------
// Dissolved minerals in the water (world.waterMineral, 0..1) and its pH (world.waterPH): from the
// rock it runs over (limestone and marble hard and alkaline, granite and peat soft and acid), from
// hot springs (mineral-laden; sinter springs alkaline, sulfur springs very acid), carried off down
// the drainage (sim/rivers.js) and fading downstream.
const LIME = new Set(['limestone', 'marble'].map((r) => ROCK_INDEX[r]));
const ACIDROCK = new Set(['granite', 'rhyolite', 'gneiss'].map((r) => ROCK_INDEX[r]));
function waterMinerals(world) {
  const N = world.N, n = N * N, H = world.height, D = world.water;
  if (!world.waterMineral || world.waterMineral.length !== n) { world.waterMineral = new Float32Array(n); world.waterPH = new Float32Array(n); }
  const WM = world.waterMineral, PH = world.waterPH, HS = world.hotSpring, FU = world.fumarole, SI = world.sinter, PT = world.peat;
  const sea = world.meanSea !== undefined && world.meanSea > -999 ? world.meanSea : -1e9;
  for (let i = 0; i < n; i++) {
    if ((H[i] < sea && !DRY[i])) { WM[i] = 0.55; PH[i] = 8.1; continue; } // (seawater)
    const r = world.rockAt(H[i], i);
    let m = LIME.has(r) ? 0.4 : 0.12, ph = LIME.has(r) ? 8.1 : ACIDROCK.has(r) ? 6.4 : 7.1;
    if (PT && PT[i] > 0.3) { ph = Math.min(ph, 4.4); m = Math.min(m, 0.06); }
    if (HS && HS[i] > 0) {
      m = 0.9;
      // (very hot springs over the vents run sulfuric; the sinter-building ones alkaline)
      ph = HS[i] > 85 && hash(i, 23) < 0.5 ? 2.4 : 8.6;
    }
    if (FU && FU[i] > 0) { m = Math.max(m, 0.7); ph = 2.6; }
    if (SI && SI[i] > 0.05) { m = Math.max(m, 0.5 + 0.15 * SI[i]); ph = Math.max(ph, 8.2); }
    WM[i] = m; PH[i] = ph;
  }
  // Carried downstream along the drainage, fading as fresh water joins
  const O = world.drainOrder, DN = world.drainDown;
  if (O && DN && O.length === n) {
    for (let k = 0; k < n; k++) {
      const i = O[k], d = DN[i];
      if (d < 0 || D[i] < 0.02) continue;
      const carried = WM[i] * 0.93;
      if (carried > WM[d]) { const f = 0.7; WM[d] = WM[d] * (1 - f) + carried * f; PH[d] = PH[d] * (1 - f) + PH[i] * f; }
    }
  }
  riverPollutionFlow(world);
}

/**
 * Pollution in the rivers is washed downstream (world.riverPollution: ash fallen in, mine spoil,
 * spills, a town's runoff): each step every stretch passes most of what's in it on to the next one
 * down, so a slug of it travels down the river, thinning as it goes, and pools in the lakes on its
 * way (which pass it on slowly). Where the river reaches the sea, its load goes into the sea's
 * pollution (sim/waterQuality.js).
 */
function riverPollutionFlow(world) {
  const RP = world.riverPollution, O = world.drainOrder, DN = world.drainDown;
  const N = world.N, n = N * N, D = world.water, H = world.height;
  if (!RP || RP.length !== n || !O || !DN || O.length !== n) return;
  const sea = world.meanSea !== undefined && world.meanSea > -999 ? world.meanSea : -Infinity;
  for (let k = 0; k < n; k++) {
    const i = O[k], p = RP[i];
    if (p < 1e-4 || D[i] < 0.02) continue;
    const d = DN[i];
    if (d < 0) continue;
    const f = D[i] > 1 ? 0.15 : 0.6; // (a lake holds it; a stream carries it on)
    const go = p * f;
    RP[i] = p - go;
    if ((H[d] < sea && !DRY[d])) { if (world.pollution) world.pollution[d] = Math.min(4, world.pollution[d] + go * 0.5); }
    else RP[d] += go;
  }
}

/** Food and trade a town gets from visitors to the hot springs and geysers near it (sim/civilization.js). */
export function tourismFor(world, t) {
  t.tourists = 0;
  if (!vzParams.enabled || !vzParams.tourism || !world.hotSpring || !world.vzActive) return 0;
  const N = world.N, HS = world.hotSpring, G = world.geysers || {};
  let springs = 0, geysers = 0;
  const R = 26;
  for (let z = Math.max(1, t.z - R); z <= Math.min(N - 2, t.z + R); z += 2) for (let x = Math.max(1, t.x - R); x <= Math.min(N - 2, t.x + R); x += 2) {
    const i = z * N + x;
    if (HS[i] > 0) springs++;
    if (G[i]) geysers++;
  }
  t.tourists = Math.round(Math.min(5000, springs * 40 + geysers * 300) * (t.pop > 50 ? 1 : 0.3));
  return Math.min(700, springs * 12 + geysers * 90);
}

/** Crops smothered by fresh ash (and the bonus of rich volcanic soil), for cropHealth. */
export function ashCropFactor(world, i) {
  let f = 1;
  if (world.ashFall) f *= 1 - 0.85 * Math.min(1, world.ashFall[i]);
  if (world.ashSoil && vzParams.volcanicSoils) f *= 1 + 0.25 * world.ashSoil[i];
  return f;
}


/** Blur a heat field in place with two passes of a box of radius r each way (zero stays zero far off). */
function softenHeat(F, N, r) {
  const tmp = new Float32Array(F.length);
  let any = false; for (let i = 0; i < F.length; i++) if (F[i] > 0) { any = true; break; }
  if (!any) return;
  for (let pass = 0; pass < 2; pass++) {
    for (let z = 0; z < N; z++) {
      let s = 0; const row = z * N;
      for (let x = -r; x <= r; x++) s += F[row + Math.max(0, Math.min(N - 1, x))];
      for (let x = 0; x < N; x++) {
        tmp[row + x] = s / (2 * r + 1);
        s += F[row + Math.min(N - 1, x + r + 1)] - F[row + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < N; x++) {
      let s = 0;
      for (let z = -r; z <= r; z++) s += tmp[Math.max(0, Math.min(N - 1, z)) * N + x];
      for (let z = 0; z < N; z++) {
        F[z * N + x] = s / (2 * r + 1);
        s += tmp[Math.min(N - 1, z + r + 1) * N + x] - tmp[Math.max(0, z - r) * N + x];
      }
    }
  }
}
