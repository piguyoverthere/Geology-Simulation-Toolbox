// Volcanism: eruptions, lava flows, ash fall and intrusions.
//
// How runny lava is depends mostly on its silica content:
//   basalt    – low silica, hot and runny. Flows far in thin sheets, building broad, gentle
//               *shield volcanoes* (Hawaii) or flooding whole regions from long fissures.
//   andesite  – medium silica, sticky. Short, thick flows plus ash explosions build the steep
//               layered cones of *stratovolcanoes* (Fuji, Mount St Helens).
//   rhyolite  – high silica, very viscous and gas-rich. Erupts explosively (craters, huge ash
//               blankets) and the lava that does come out piles up as a steep *lava dome*.
//
// Lava is simulated as a thick, sticky fluid: it only moves when its surface slope beats a yield
// strength (stickier lava needs a steeper slope), runs more slowly as it cools, and solidifies into
// new rock of its type when it gets cold. Ash settles as soft tuff that buries plants.
//
// The most violent eruptions also produce *pyroclastic flows*: when the eruption column collapses,
// a dense avalanche of hot ash, pumice and gas (several hundred °C) races down the volcano's flanks
// at highway speeds, hugging the ground and pouring into valleys. It buries the land in ash
// (ignimbrite) and sets fire to everything it passes over.
//
// Magma that never reaches the surface forms *intrusions*: a pluton (a big body of granite that
// domes the ground above it, exposed only once erosion strips the cover) or a dike (a vertical
// sheet of basalt that, being hard, is left standing as a wall when the softer rock around wears away).

import { recordShock } from './seismo.js';
import { ROCK_INDEX } from '../core/rocks.js';
import { fireParams } from './fire.js';
import { thermalStep } from './thermal.js';
import { simYear } from './crustAge.js';

export const ERUPTION_TYPES = {
  basaltic: {
    label: 'Basaltic (shield / fissure)', rock: ROCK_INDEX.basalt,
    yield: 0.03, fluidity: 3.5, cool: 0.018, rate: 22, duration: 28,
    crater: 0, ash: 0, flows: null, blast: 0, column: 0,
    help: 'Hot, runny basalt lava that flows far and builds broad shields. Drag to open a fissure.',
  },
  andesitic: {
    label: 'Andesitic (stratovolcano)', rock: ROCK_INDEX.andesite,
    yield: 0.35, fluidity: 1.0, cool: 0.04, rate: 12, duration: 26,
    crater: 1.5, ash: 1.6, ashRadius: 28,
    flows: { count: 10, speed: 13, mass: 1.0, pulses: 2 }, blast: 0.6, column: 1,
    help: 'Sticky andesite lava in short, thick flows with ash bursts: builds a steep layered cone.',
  },
  rhyolitic: {
    label: 'Rhyolitic (explosive / dome)', rock: ROCK_INDEX.rhyolite,
    yield: 1.3, fluidity: 0.25, cool: 0.08, rate: 7, duration: 22,
    crater: 9, ash: 2.4, ashRadius: 48,
    flows: { count: 48, speed: 40, mass: 5, pulses: 4, fast: true }, blast: 1.5, column: 1.9, flattens: true,
    help: 'Violent, gas-rich rhyolite: a large earthquake, a huge blast crater and ash column whose collapses send burning pyroclastic flows racing down the valleys at great speed, then a steep lava dome grows. At VEI 4 and up a blast of hot ash sweeps out from the vent, flattening forests and towns: a third of the map at VEI 4, more than half at VEI 5, the whole map at VEI 6 and above.',
  },
};
const TYPE_LIST = Object.values(ERUPTION_TYPES);

export const INTRUSION_TYPES = {
  pluton: { label: 'Pluton (granite)', help: 'A large body of magma that cools underground into granite, doming the ground above it. Click; brush size sets its size.' },
  dike: { label: 'Dike (basalt)', help: 'Magma forced up a vertical crack, cooling to a hard basalt wall. Drag to draw it.' },
};

export const volcanoSettings = {
  eruption: 'basaltic',
  size: 1,          // scales eruption volume / ash
  intrusion: 'pluton',
  wind: [1, 0.35],  // ash drifts downwind
};

const LAVA_DT = 0.05;
let dL = null, dHeat = null;

/** Start an eruption at a point, or along a fissure from a to b. Returns the event. */
export function startEruption(world, a, b, settings = volcanoSettings) {
  const typeKey = settings.eruption;
  const type = ERUPTION_TYPES[typeKey];
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const vents = [];
  if (len < 4) vents.push({ x: a.x, z: a.z });
  else for (let t = 0; t <= len; t += 3) vents.push({ x: a.x + (b.x - a.x) * t / len, z: a.z + (b.z - a.z) * t / len });
  // How explosive (VEI 1–8): from its size, a step higher for gas-rich rhyolite
  const vei = settings.vei ?? Math.max(1, Math.min(8, Math.round((typeKey === 'rhyolitic' ? 2 : 1) + 2 * settings.size)));
  const ev = {
    kind: 'eruption', typeKey, type, vents, size: settings.size, t: 0, vei,
    // (the blast front of a VEI 4+ rhyolitic eruption: how far it will reach, and how far it has)
    blastR: type.flattens && vei >= 4 ? world.N * (vei >= 6 ? 1.5 : vei === 5 ? 0.55 : 0.3) : 0, blastFront: 0,
    // (the biggest explosive eruptions can empty the chamber so fast the whole mountain falls in)
    collapse: type.ash > 0 && settings.collapse !== false && Math.random() < (vei >= 7 ? 0.8 : vei === 6 ? 0.5 : vei === 5 ? 0.16 : 0),
    duration: type.duration * (0.6 + 0.4 * settings.size),
    // Explosive eruptions blast at the start; andesite also has smaller ash bursts later on
    ashLeft: type.ash * settings.size, crater: type.crater * Math.sqrt(settings.size),
    get active() { return this.t < this.duration; },
    update(world, dt) { return eruptionUpdate(world, this, dt); },
  };
  world.events.push(ev);
  return ev;
}

function eruptionUpdate(world, ev, dt) {
  const N = world.N, type = ev.type;
  // A small eruption in a lake builds a cinder cone that rises out of the water: a conical island
  // with a little crater on top (Wizard Island, in Crater Lake)
  if (ev.t === 0 && (ev.vei || 3) <= 3) {
    const v0 = ev.vents[0], i0 = Math.round(v0.z) * N + Math.round(v0.x);
    if (world.water[i0] > 0.4) { coneIsland(world, ev, v0, world.height[i0] + world.water[i0]); ev.cone = true; }
  }
  // Opening blast: excavate a crater and shake the ground
  if (ev.t === 0 && ev.crater > 0 && !ev.cone) {
    for (const v of ev.vents) {
      forDisc(N, v.x, v.z, 2 + ev.crater, (i, f) => {
        world.height[i] -= ev.crater * f * f;
        world.vegetation[i] = 0;
      });
    }
    world.quake = Math.min(2.5, world.quake + type.blast * Math.sqrt(ev.size));
    // (gas-rich rhyolite tears the rock apart as it bursts out: a large earthquake)
    const M = ev.typeKey === 'rhyolitic' ? 4.5 + 1.3 * ev.size : 3 + 1.5 * type.blast * Math.sqrt(ev.size);
    recordShock(world, 'eruption', M, ev.vents[0]?.x ?? 0, ev.vents[0]?.z ?? 0);
    if (ev.typeKey === 'rhyolitic') world.quake = 2.5;
  }
  // The mountain collapses into its emptied chamber (a third of the way through): a caldera
  if (ev.collapse && !ev.collapsed && ev.t >= ev.duration * 0.35) { ev.collapsed = true; collapseMountain(world, ev); }
  // The blast front: hot ash and gas racing out from the vent, flattening all it passes
  if (ev.blastR > 0 && ev.blastFront < ev.blastR) {
    const from = ev.blastFront;
    ev.blastFront = Math.min(ev.blastR, ev.blastFront + dt * 12); // (fast, but you can watch it come)
    blastRing(world, ev, from, ev.blastFront);
    // (and a fresh wave of fast flows riding out with it now and then)
    if (Math.floor(ev.blastFront / 25) > Math.floor(from / 25)) for (const v of ev.vents) launchFlows(world, v, { count: 24, speed: 55, mass: 1.5, fast: true }, 1);
  }
  // Column collapses send out pyroclastic flows, spread over the explosive first part of the eruption
  if (type.flows) {
    ev.pulsesDone ??= 0;
    const due = Math.floor((ev.t / (ev.duration * 0.4)) * type.flows.pulses) + 1;
    if (ev.pulsesDone < Math.min(type.flows.pulses, due)) {
      ev.pulsesDone++;
      for (const v of ev.vents) launchFlows(world, v, type.flows, ev.size / ev.vents.length);
      world.quake = Math.min(2.5, world.quake + type.blast * 0.5);
      recordShock(world, 'blast', 2.5 + type.blast, ev.vents[0]?.x ?? 0, ev.vents[0]?.z ?? 0);
    }
  }
  ev.t += dt;
  if (ev.t >= ev.duration) return true;

  // Lava pours out of each vent, fastest early on and tapering off
  const pulse = 1 - 0.7 * (ev.t / ev.duration);
  const perVent = (type.rate * ev.size * pulse * dt * (ev.collapsed ? 0.15 : ev.cone ? 0.2 : 1)) / ev.vents.length; // (after a collapse, only a trickle on the caldera floor)
  for (const v of ev.vents) {
    let w = 0;
    forDisc(N, v.x, v.z, 2, (i, f) => { w += f; });
    forDisc(N, v.x, v.z, 2, (i, f) => {
      const add = perVent * f / w;
      const L = world.lava[i];
      world.lavaTemp[i] = (world.lavaTemp[i] * L + 1 * add) / (L + add);
      world.lava[i] = L + add;
      world.lavaType[i] = TYPE_LIST.indexOf(type);
      world.water[i] = 0;
    });
  }

  // Ash: most falls in the first third of the eruption
  if (ev.ashLeft > 0 && ev.t < ev.duration * 0.35) {
    const amount = Math.min(ev.ashLeft, type.ash * ev.size * dt / (ev.duration * 0.35));
    ev.ashLeft -= amount;
    for (const v of ev.vents) ashFall(world, v.x, v.z, type.ashRadius * Math.sqrt(ev.size), amount / ev.vents.length);
  }
  world.dirty = true;
  return false;
}

/** Spread a layer of ash (peak thickness `amount`) around a vent, drifting downwind. */
function ashFall(world, vx, vz, radius, amount) {
  const N = world.N, H = world.height;
  const [wx, wz] = volcanoSettings.wind;
  const cx = vx + wx * radius * 0.35, cz = vz + wz * radius * 0.35;
  forDisc(N, cx, cz, radius * 1.4, (i, f, x, z) => {
    const d = Math.hypot(x - vx, z - vz) / radius;
    const thick = amount * Math.exp(-2.2 * d) * Math.min(1, f * 2);
    if (thick < 0.002) return;
    depositRock(world, i, thick, ROCK_INDEX.tuff);
    ashCover(world, i, thick * 4); // (grey ash over everything, bare ground too)
    // A dusting of ash weighs plants down a little; only a thick fall buries them
    world.vegetation[i] *= 1 - Math.min(0.5, thick * 3);
    // Ash weathers into soil fairly quickly; thick beds take longer
    world.freshRock[i] = Math.min(0.85, world.freshRock[i] + thick * 2);
  });
}

/** Launch a ring of pyroclastic flows from a vent. */
function launchFlows(world, vent, spec, size) {
  const n = Math.round(spec.count * Math.sqrt(size));
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + Math.random() * 0.4;
    const speed = spec.speed * (0.6 + 0.6 * Math.random()) * Math.sqrt(size);
    world.flows.push({
      x: vent.x + Math.cos(a) * 2, z: vent.z + Math.sin(a) * 2,
      vx: Math.cos(a) * speed, vz: Math.sin(a) * speed,
      mass: spec.mass * (0.6 + 0.8 * Math.random()) * Math.sqrt(size), age: 0, fast: !!spec.fast,
    });
  }
}

/**
 * Advance pyroclastic flows: each is a heavy, fast parcel that runs downhill under gravity, slows
 * by friction and climbing, drops ash as it goes, and ignites whatever it passes over.
 */
export function flowStep(world, dt) {
  const N = world.N, fl = world.flows;
  if (!fl.length) return false;
  const settled = [];
  for (let k = fl.length - 1; k >= 0; k--) {
    const p = fl[k];
    p.age += dt;
    const gx = (world.sampleHeight(p.x + 1, p.z) - world.sampleHeight(p.x - 1, p.z)) * 0.5;
    const gz = (world.sampleHeight(p.x, p.z + 1) - world.sampleHeight(p.x, p.z - 1)) * 0.5;
    p.vx -= gx * 30 * dt; p.vz -= gz * 30 * dt;   // pulled downhill
    const drag = 1 - (p.fast ? 0.2 : 0.45) * dt;  // friction and air entrainment (rhyolite's are faster, riding on their gas)
    p.vx *= drag; p.vz *= drag;
    p.x += p.vx * dt; p.z += p.vz * dt;
    const speed = Math.hypot(p.vx, p.vz);
    const ix = Math.round(p.x), iz = Math.round(p.z);
    const out = ix < 1 || iz < 1 || ix > N - 2 || iz > N - 2;
    const wet = !out && world.water[iz * N + ix] > 0.3;
    if (wet) { p.mass *= 0.6; p.vx *= 0.6; p.vz *= 0.6; } // flashing water to steam saps it
    // Ash settles out of the current along its path. Rhyolite's are avalanches of hot, half-molten
    // rock and ash: they hold on to their load while they're fast, pour down the valleys, and spread
    // it out wide and thick where they slow, burying the land in broad fans of ignimbrite
    const drop = Math.min(p.mass, p.fast ? p.mass * (speed > 8 ? 0.08 : 0.4) * dt + 0.003 : p.mass * 0.35 * dt + 0.004);
    p.mass -= drop;
    const dead = out || p.mass < 0.03 || p.age > (p.fast ? 16 : 9) || (speed < 2 && p.age > 0.5);
    const r = p.fast ? (dead ? 6 + Math.min(8, Math.sqrt(drop + p.mass) * 3) : 3.5 + Math.min(3, p.mass)) : dead ? 3.5 : 2.5;
    if (!out) layAshAndBurn(world, p.x, p.z, dead ? drop + p.mass : drop, r);
    if (!out && p.fast) flatten(world, p.x, p.z, r + 1);
    if (dead) { fl.splice(k, 1); if (!out && p.fast) settled.push({ x: p.x, z: p.z, r: r + 4 }); }
  }
  // (a deposit can't stand steeper than its loose ash and rock will: slump the fresh lobes into fans)
  for (const s of settled) for (let q = 0; q < 4; q++) thermalStep(world, s, 1);
  world.dirty = true;
  return true;
}

/** A cinder cone built up from the lake floor to a little above the water at `level`. */
function coneIsland(world, ev, v, level) {
  const N = world.N, H = world.height;
  const top = level + 1.5 + 1.2 * ev.size, slope = 0.75; // (cinder piles at ~35°)
  const rc = Math.min(14, (top - H[Math.round(v.z) * N + Math.round(v.x)]) / slope + 1);
  forDisc(N, v.x, v.z, rc, (i) => {
    const x = i % N, z = (i / N) | 0, d = Math.hypot(x - v.x, z - v.z);
    let target = top - d * slope;
    if (d < 1.2) target -= 0.7 * (1 - d / 1.2); // (the little crater on top)
    if (target > H[i]) {
      const add = target - H[i];
      depositRock(world, i, add, ev.type.rock);
      world.water[i] = Math.max(0, world.water[i] - add);
    }
  });
  world.dirty = true;
}

/**
 * The whole volcano falls into its emptied magma chamber: the mountain around the vent, out to where
 * its slopes level off, drops into a wide, flat-floored caldera a few units below its rim. Nothing
 * fills it by hand: the rain and the streams running in fill it into a crater lake over time
 * (Crater Lake, Oregon, from Mount Mazama), and small eruptions in the lake later build cone
 * islands (Wizard Island).
 */
export function collapseMountain(world, ev) {
  const N = world.N, H = world.height, v = ev.vents[Math.floor(ev.vents.length / 2)];
  const cx = Math.round(v.x), cz = Math.round(v.z);
  // How far the mountain reaches: out until the ground stops falling away from the vent
  const ringMean = (r) => { let s = 0, c = 0; for (let a = 0; a < 48; a++) { const x = Math.round(cx + Math.cos(a / 48 * 6.283) * r), z = Math.round(cz + Math.sin(a / 48 * 6.283) * r); if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue; s += H[z * N + x]; c++; } return c ? s / c : -Infinity; };
  const minR = 8 + 4 * ev.size, maxR = Math.min(N * 0.3, 16 + 14 * ev.size);
  let R = minR, prev = ringMean(minR);
  for (let r = minR + 2; r <= maxR; r += 2) { const m = ringMean(r); if (prev - m < 0.35) { R = r; break; } prev = m; R = r; }
  // The rim: the lowest point on the ring (where a lake would spill out)
  let rim = Infinity;
  for (let a = 0; a < 96; a++) {
    const x = Math.round(cx + Math.cos(a / 96 * 6.283) * R), z = Math.round(cz + Math.sin(a / 96 * 6.283) * R);
    if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue;
    rim = Math.min(rim, H[z * N + x]);
  }
  if (!isFinite(rim)) return;
  const sea = world.meanSea !== undefined && world.meanSea > -999 ? world.meanSea : -Infinity;
  // (a few units deep, not a pit: and kept above the sea, unless the rim itself is that low, so the
  // sea doesn't pour in and the coast doesn't treat its walls as sea cliffs)
  const depth = 3 + 1.6 * ev.size;
  const floor = rim > sea + 2.5 ? Math.max(rim - depth, sea + 1.2) : rim - depth;
  for (let z = Math.max(1, cz - R - 1); z <= Math.min(N - 2, cz + R + 1); z++) for (let x = Math.max(1, cx - R - 1); x <= Math.min(N - 2, cx + R + 1); x++) {
    const d = Math.hypot(x - cx, z - cz) / R;
    if (d >= 1) continue;
    const i = z * N + x;
    // (a flat floor, then walls sloping up to the rim)
    const t = d < 0.55 ? 0 : (d - 0.55) / 0.45, target = floor + (rim - 0.3 - floor) * t * t * (3 - 2 * t);
    if (H[i] > target) { H[i] = target; if (world.prevHeight) world.prevHeight[i] = target; }
    world.vegetation[i] = 0; if (world.forestAge) world.forestAge[i] = 0;
    world.lava[i] = 0;
  }
  // (the broken walls slump to a stable slope: no spires left standing)
  for (let q = 0; q < 8; q++) thermalStep(world, { x: cx, z: cz, r: R + 3 }, 1);
  // The basin fills with a lake by itself, from the rain and the water running into it (sim/water.js)
  world.quake = 2.5;
  recordShock(world, 'collapse', 6.2 + 0.6 * ev.size, cx, cz);
  world.dirty = true;
}

/**
 * The blast front between radii r0 and r1 from the vent: trees knocked flat (strongest near the vent,
 * fading towards the blast's edge; ridges facing away shelter a little), towns wrecked, a skin of
 * ash laid down.
 */
function blastRing(world, ev, r0, r1) {
  const N = world.N, v = ev.vents[0], H = world.height, R = ev.blastR;
  const x0 = Math.max(1, Math.floor(v.x - r1)), x1 = Math.min(N - 2, Math.ceil(v.x + r1));
  const z0 = Math.max(1, Math.floor(v.z - r1)), z1 = Math.min(N - 2, Math.ceil(v.z + r1));
  const vh = H[Math.round(v.z) * N + Math.round(v.x)];
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const d = Math.hypot(x - v.x, z - v.z);
    if (d < r0 || d >= r1) continue;
    const i = z * N + x;
    // (strength fades with distance; high ground well above the vent breaks it a little)
    const f = Math.max(0, 1 - d / Math.max(R, N * 0.3)) * (H[i] > vh + 15 ? 0.6 : 1);
    if (f <= 0.02) continue;
    const V = world.vegetation[i];
    if (V > 0.05) {
      // (the felled trees lie where they fell: dead wood)
      if (world.deadWood) world.deadWood[i] = Math.min(1, world.deadWood[i] + V * f);
      world.vegetation[i] = V * (1 - Math.min(0.97, 0.4 + 0.8 * f));
      if (world.forestAge) world.forestAge[i] = 0;
      if (world.treeDensity) world.treeDensity[i] *= 1 - Math.min(1, f + 0.3);
    }
    if (f > 0.1) { depositRock(world, i, 0.15 * f, ROCK_INDEX.tuff); ashCover(world, i, 0.5 * f); }
    world.water[i] *= 1 - 0.5 * f;
  }
  for (const t of world.towns || []) {
    const d = Math.hypot(t.x - v.x, t.z - v.z);
    if (d >= r0 && d < r1) t.pop *= 1 - Math.min(0.9, 0.9 * Math.max(0, 1 - d / Math.max(R, N * 0.3)) + 0.1);
  }
  world.dirty = true;
}

/** Everything in the flow's path knocked down and buried: trees felled, the young growth gone. */
function flatten(world, cx, cz, r) {
  forDisc(world.N, cx, cz, r, (i, f) => {
    const V = world.vegetation[i];
    if (V <= 0.05) return;
    if (world.deadWood) world.deadWood[i] = Math.min(1, world.deadWood[i] + V * f * 0.6);
    world.vegetation[i] = V * (1 - 0.9 * f);
    if (world.forestAge) world.forestAge[i] *= 1 - f;
  });
}

function layAshAndBurn(world, cx, cz, amount, r) {
  const N = world.N;
  let wsum = 0;
  forDisc(N, cx, cz, r, (i, f) => { wsum += f; });
  if (wsum <= 0) return;
  forDisc(N, cx, cz, r + 1, (i, f) => {
    if (f > 0 && amount > 0) {
      const thick = amount * f / wsum;
      depositRock(world, i, thick, ROCK_INDEX.tuff);
      world.freshRock[i] = Math.min(0.9, world.freshRock[i] + thick * 3);
      ashCover(world, i, thick * 3);
    }
    // Hot enough to set plants alight (the wildfire then does the rest)
    if (fireParams.enabled && world.vegetation[i] > 0.1 && world.fire[i] <= 0) world.fire[i] = 0.9;
    world.water[i] *= 0.8;
  });
}

/** Fresh grey ash lying on the ground at cell i (fades into soil: sim/vzones.js), bare ground included. */
function ashCover(world, i, amt) {
  const n = world.height.length;
  if (!world.ashFall || world.ashFall.length !== n) world.ashFall = new Float32Array(n);
  world.ashFall[i] = Math.min(1, world.ashFall[i] + amt);
}

function bornIntrusion(world, i) {
  if (!world.intrusionBorn || world.intrusionBorn.length !== world.height.length) world.intrusionBorn = new Float32Array(world.height.length);
  world.intrusionBorn[i] = simYear();
}

/** Add `thick` of new rock on top of cell i, recording it as a surface deposit. */
function depositRock(world, i, thick, rock) {
  const h = world.height[i];
  // Continue an existing deposit of the same rock, otherwise start a new one at the current ground
  const exposed = world.surfaceRock[i] >= 0 && h > world.surfaceBase[i] + 1e-3;
  if (!(exposed && world.surfaceRock[i] === rock)) {
    world.surfaceRock[i] = rock;
    world.surfaceBase[i] = h;
    // (when it formed: sim/crustAge.js)
    if (!world.rockBorn || world.rockBorn.length !== world.height.length) world.rockBorn = new Float32Array(world.height.length);
    world.rockBorn[i] = simYear();
  }
  world.height[i] = h + thick;
  world.prevHeight[i] = world.height[i]; // the vegetation step shouldn't count this as erosion
  world.humus[i] = 0;                    // the old soil is buried
  world.forestAge[i] = 0;
}

/**
 * Advance lava flow one step. Lava moves toward lower lava-surface neighbours when the drop beats
 * its yield strength, carrying its heat; it cools (thin flows faster) and solidifies into rock.
 */
export function lavaStep(world, dt = LAVA_DT) {
  const N = world.N, n = N * N;
  const L = world.lava, T = world.lavaTemp, K = world.lavaType, H = world.height;
  if (!dL || dL.length !== n) { dL = new Float32Array(n); dHeat = new Float32Array(n); }
  dL.fill(0); dHeat.fill(0);
  let any = false;
  const nb = [0, 0, 0, 0], wts = [0, 0, 0, 0];

  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const i = z * N + x;
      if (L[i] < 1e-3) continue;
      any = true;
      const type = TYPE_LIST[K[i]];
      const s = H[i] + L[i];
      nb[0] = x > 0 ? i - 1 : -1; nb[1] = x < N - 1 ? i + 1 : -1;
      nb[2] = z > 0 ? i - N : -1; nb[3] = z < N - 1 ? i + N : -1;
      // Lava reaching the map edge flows off it instead of piling up against the border
      if (x === 0 || z === 0 || x === N - 1 || z === N - 1) {
        L[i] -= Math.min(L[i], L[i] * 0.3 + 0.02);
        if (L[i] < 1e-3) { L[i] = 0; T[i] = 0; continue; }
      }
      let total = 0;
      for (let k = 0; k < 4; k++) {
        const j = nb[k];
        wts[k] = 0;
        if (j < 0) continue;
        const d = s - (H[j] + L[j]) - type.yield;
        if (d > 0) { wts[k] = d; total += d; }
      }
      if (total <= 0) continue;
      // Hot lava runs; cooling lava stiffens
      const temp = T[i];
      const amount = Math.min(L[i] * 0.45, type.fluidity * temp * temp * total * dt * 6);
      for (let k = 0; k < 4; k++) {
        if (wts[k] <= 0) continue;
        const q = amount * wts[k] / total;
        dL[nb[k]] += q; dHeat[nb[k]] += q * temp;
        if (L[nb[k]] < 1e-3) K[nb[k]] = K[i];
      }
      dL[i] -= amount; dHeat[i] -= amount * temp;
    }
  }
  if (!any) return false;

  for (let i = 0; i < n; i++) {
    if (dL[i] === 0 && L[i] < 1e-3) continue;
    const heat = L[i] * T[i] + dHeat[i];
    L[i] += dL[i];
    if (L[i] < 1e-4) { L[i] = 0; T[i] = 0; continue; }
    T[i] = Math.max(0, heat / L[i]);
    const type = TYPE_LIST[K[i]];
    // Thin lava loses heat faster; a thick flow keeps a hot core
    T[i] -= type.cool * dt * (0.4 + 0.6 / (L[i] + 0.4));
    world.water[i] = 0;
    world.vegetation[i] = 0;
    if (T[i] < 0.08 || (L[i] < 0.03 && T[i] < 0.4)) {
      depositRock(world, i, L[i], type.rock);
      world.freshRock[i] = 1; // bare new rock: no soil for plants to root in yet
      L[i] = 0; T[i] = 0;
    }
  }
  world.dirty = true;
  return true;
}

/** Start an intrusion: a pluton at point a (radius r), or a dike along a→b. */
export function startIntrusion(world, a, b, radius, settings = volcanoSettings) {
  const ev = settings.intrusion === 'dike'
    ? { kind: 'dike', a, b, t: 0, duration: 4 }
    : { kind: 'pluton', x: a.x, z: a.z, r: Math.max(6, radius), t: 0, duration: 10, lift: 0 };
  ev.update = (world, dt) => (ev.kind === 'dike' ? dikeUpdate(world, ev, dt) : plutonUpdate(world, ev, dt));
  world.events.push(ev);
  return ev;
}

function plutonUpdate(world, ev, dt) {
  const N = world.N, H = world.height;
  const total = ev.r * 0.45;          // final dome height
  if (ev.t === 0) {
    // The granite body: its top sits a few units below the surface at the centre and dives deeper
    // toward the edges, so erosion of the dome exposes the core first.
    forDisc(N, ev.x, ev.z, ev.r, (i, f) => {
      world.intrusionRock[i] = ROCK_INDEX.granite; bornIntrusion(world, i);
      world.intrusionTop[i] = H[i] - 3 - (1 - f) * ev.r * 0.8;
    });
  }
  const before = ev.lift;
  ev.t = Math.min(ev.duration, ev.t + dt);
  ev.lift = total * smooth(ev.t / ev.duration);
  const step = ev.lift - before;
  // Uplift the dome; the rock layers above it bend upward with the ground
  forDisc(N, ev.x, ev.z, ev.r * 1.3, (i, f) => {
    const up = step * f * f * (3 - 2 * f);
    H[i] += up;
    world.intrusionTop[i] += up;
    world.strataWarp[i] -= up;
    if (world.surfaceRock[i] >= 0) world.surfaceBase[i] += up;
    world.prevHeight[i] = H[i];
  });
  world.dirty = true;
  return ev.t >= ev.duration;
}

function dikeUpdate(world, ev, dt) {
  // The sheet propagates from a to b over its duration
  const N = world.N;
  const p0 = ev.t / ev.duration;
  ev.t = Math.min(ev.duration, ev.t + dt);
  const p1 = ev.t / ev.duration;
  const len = Math.max(1, Math.hypot(ev.b.x - ev.a.x, ev.b.z - ev.a.z));
  for (let s = p0 * len; s <= p1 * len; s += 0.5) {
    const x = ev.a.x + (ev.b.x - ev.a.x) * s / len, z = ev.a.z + (ev.b.z - ev.a.z) * s / len;
    forDisc(N, x, z, 1.6, (i) => {
      world.intrusionRock[i] = ROCK_INDEX.basalt; bornIntrusion(world, i);
      world.intrusionTop[i] = Infinity; // reaches the surface
      world.height[i] += 0.04;          // magma pressure bulges the ground a little
      world.prevHeight[i] = world.height[i];
    });
  }
  world.dirty = true;
  return ev.t >= ev.duration;
}

/** Visit cells within radius r of (cx, cz) with falloff f (1 at the centre, 0 at the edge). */
function forDisc(N, cx, cz, r, fn) {
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(N - 1, Math.ceil(cx + r));
  const z0 = Math.max(0, Math.floor(cz - r)), z1 = Math.min(N - 1, Math.ceil(cz + r));
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x - cx, z - cz);
      if (d < r) fn(z * N + x, 1 - d / r, x, z);
    }
  }
}

function smooth(t) { return t * t * (3 - 2 * t); }

/**
 * Extra heat at cell (x, z) from volcanism right now, in °C above the weather: lava there (up to
 * ~1,150 °C as it erupts, cooling), right by an erupting vent (~1,000 °C), a pyroclastic flow passing
 * within a few cells (300–800 °C), a blast front sweeping over it (a few hundred, less far from the
 * vent), a wildfire burning there. 0 when nothing's going on.
 */
export function volcanicHeatAt(world, x, z) {
  const N = world.N, i = Math.max(0, Math.min(N - 1, Math.round(z))) * N + Math.max(0, Math.min(N - 1, Math.round(x)));
  let heat = 0;
  if (world.lava[i] > 0.02) heat = Math.max(heat, 1150 * Math.max(0.15, world.lavaTemp[i] || 0));
  for (const ev of world.events || []) {
    if (ev.kind !== 'eruption') continue;
    for (const v of ev.vents) { const d = Math.hypot(x - v.x, z - v.z); if (d < 3.5) heat = Math.max(heat, 1000 * (1 - d / 5)); }
    if (ev.blastR > 0 && ev.blastFront > 0) {
      const v = ev.vents[0], d = Math.hypot(x - v.x, z - v.z), R = Math.max(ev.blastR, N * 0.3);
      if (d < ev.blastR && Math.abs(d - ev.blastFront) < 10) heat = Math.max(heat, (100 + 400 * Math.max(0, 1 - d / R)) * (1 - Math.abs(d - ev.blastFront) / 10));
    }
  }
  for (const f of world.flows || []) {
    const d = Math.hypot(x - f.x, z - f.z);
    if (d < 4.5) heat = Math.max(heat, (300 + 500 * Math.min(1, f.mass / 4)) * (1 - d / 6));
  }
  if (world.fire && world.fire[i] > 0) heat = Math.max(heat, 600 * world.fire[i]);
  return heat;
}

