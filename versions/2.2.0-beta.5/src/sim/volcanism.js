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
import { despikeArea, collapseWalls, addLaharArea } from './landslides.js';
import { ensureQuality } from './waterQuality.js';
import { createNoise2D, fbm } from '../core/noise.js';
import { simYear } from './crustAge.js';
import { climateParams } from './climate.js';
import { logPop, logPopEvent } from './popLog.js';
import { DRY } from './seaReach.js';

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
  lateral: 'auto',  // the Erupt tool's sideways blasts: 'auto' (now and then), 'always' or 'never'
  lateralDir: 'auto', // 'auto' (down the steepest flank) or 'a<degrees>' (towards that bearing, as Wind direction)
  lateralChance: 1, // how likely a sideways blast is when it is left to chance (× the natural odds; 0 = never)
  intrusion: 'pluton',
  wind: [1, 0.35],  // ash drifts downwind
};

const LAVA_DT = 0.05;
let dL = null, moving = null, dHeat = null;

/** Whether an eruption blasts sideways: told to (a bearing, true/'always'), told not to, or by chance. */
function lateralWanted(settings, vei) {
  const L = settings.lateral;
  if (typeof L === 'number' || L === true || L === 'always') return (volcanoSettings.lateralChance ?? 1) > 0 || L === 'always' || L === true;
  if (L === false || L === 'never') return false;
  const odds = vei >= 6 ? 0.4 : vei === 5 ? 0.25 : vei === 4 ? 0.08 : 0;
  return Math.random() < odds * (volcanoSettings.lateralChance ?? 1);
}

/** Start an eruption at a point, or along a fissure from a to b. Returns the event. */
/**
 * Stop an eruption now (or every eruption going on, with no ev given): it ends where it is, as an
 * eruption that had run its course would (the lava already out still flows and cools, flows and
 * lahars already on their way finish their run, the cloud drifts off and fades).
 */
export function stopEruption(world, ev = null) {
  let n = 0;
  for (const e of world.events) if (e.kind === 'eruption' && (!ev || e === ev) && e.t < e.duration) { e.t = e.duration; n++; }
  return n;
}

export function startEruption(world, a, b, settings = volcanoSettings) {
  const typeKey = settings.eruption;
  let type = ERUPTION_TYPES[typeKey];
  // A vent under the sea: a submarine eruption. Deep down (more than ~6 below the surface) the
  // weight of the water holds the gas in: no ash column, no blast, no pyroclastic flows, just lava
  // quenched into pillows as it comes out (lavaStep), building a seamount, with steam and pumice
  // boiling up at the surface. In shallow water the magma meets the sea explosively (Surtseyan):
  // jets of steam and black ash, weaker than on land, and the cone builds until it breaks the
  // surface as a new island (Surtsey, 1963; Hunga Tonga).
  const iv = Math.round(a.z) * world.N + Math.round(a.x), seaL = world.meanSea;
  const depth = waterDepth(world, iv); void seaL;
  const submarine = depth > 1.5 ? (depth > 6 ? 'deep' : 'shallow') : null;
  if (submarine === 'deep') type = { ...type, ash: 0, blast: type.blast * 0.3, flows: null, flattens: false, crater: 0, rate: type.rate * 1.4 };
  else if (submarine === 'shallow') type = { ...type, ash: Math.max(0.3, type.ash * 0.6), flows: null, flattens: false, column: Math.max(0.8, (type.column || 1) * 0.8), rate: type.rate * 1.2 };
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const vents = [];
  if (len < 4) vents.push({ x: a.x, z: a.z });
  else for (let t = 0; t <= len; t += 3) vents.push({ x: a.x + (b.x - a.x) * t / len, z: a.z + (b.z - a.z) * t / len });
  // How explosive (VEI 1–8): from its size, a step higher for gas-rich rhyolite
  const vei = settings.vei ?? Math.max(1, Math.min(8, Math.round((typeKey === 'rhyolitic' ? 2 : 1) + 2 * settings.size)));
  // A giant eruption (VEI 7–8, explosive): in a different league from the rest. Two to three times
  // the ash, flows and blast, the whole mountain always falls in, and its sulfur and ash veil the sky
  // for years, cooling the whole climate
  const giant = type.ash > 0 && vei >= 7, big = giant ? (vei >= 8 ? 3 : 2) : 1;
  const ev = {
    kind: 'eruption', typeKey, type, vents, size: settings.size, t: 0, vei, giant, big, submarine,
    // (the blast front of a VEI 4+ rhyolitic eruption, or any giant one: how far it will reach, and how far it has)
    // (every explosive eruption sends out a ground-hugging surge of hot ash; a rhyolitic VEI 4+ or a
    // giant one a blast that sweeps much of the map, the whole of it at VEI 6 and up)
    blastR: submarine === 'deep' || !(type.ash > 0) ? 0 : !submarine && (type.flattens || giant) && vei >= 4 ? world.N * (giant ? 2.2 : vei >= 6 ? 1.5 : vei === 5 ? 0.55 : 0.3) : (10 + 12 * vei) * (submarine ? 0.5 : 1), blastFront: 0,
    // (the biggest explosive eruptions can empty the chamber so fast the whole mountain falls in)
    collapse: !submarine && type.ash > 0 && settings.collapse !== false && (giant || Math.random() < (vei === 6 ? 0.5 : vei === 5 ? 0.16 : 0)),
    // (a sideways blast: one flank of the mountain gives way and the eruption bursts out through the
    // gap, as at Mount St Helens in 1980. Set off by landslides always; otherwise now and then in a
    // big explosive eruption)
    lateral: !submarine && type.ash > 0 && !giant && lateralWanted(settings, vei),
    lateralDir: typeof settings.lateral === 'number' ? settings.lateral : typeof settings.lateralDir === 'string' && settings.lateralDir.startsWith('a') ? (parseFloat(settings.lateralDir.slice(1)) * Math.PI) / 180 : null,
    // (big ones last longer, but not without end: at most about twice a moderate one)
    duration: type.duration * (0.6 + 0.4 * Math.min(1.5, settings.size)) * (giant ? 1.25 : 1) * (typeKey === 'basaltic' ? 2.5 : 1), // (a basaltic eruption goes on, pouring out lava for a long time)
    // Explosive eruptions blast at the start; andesite also has smaller ash bursts later on
    ashLeft: type.ash * settings.size * big * 1.8, // (thick enough to see piled on the ground) crater: type.crater * Math.sqrt(settings.size) * (giant ? 1.5 : 1),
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
    if (!ev.submarine && world.water[i0] > 0.4) { coneIsland(world, ev, v0, world.height[i0] + world.water[i0]); ev.cone = true; }
  }
  // A flank gives way first, and the blast bursts out sideways through the gap
  if (ev.t === 0 && ev.lateral && !ev.cone) lateralBlast(world, ev);
  // Opening blast: excavate a crater and shake the ground
  if (ev.t === 0 && ev.crater > 0 && !ev.cone) {
    for (const v of ev.vents) {
      forDisc(N, v.x, v.z, 2 + ev.crater, (i, f) => {
        if (ev.crater * f * f > 0.3) wreckGround(world, i);
        world.height[i] -= ev.crater * f * f;
        world.vegetation[i] = 0;
      });
    }
    world.quake = Math.min(2.5, world.quake + type.blast * Math.sqrt(ev.size));
    // (gas-rich rhyolite tears the rock apart as it bursts out: a large earthquake)
    const M = ev.giant ? 7.5 + 0.5 * (ev.vei - 7) + 0.3 * Math.random() : ev.typeKey === 'rhyolitic' ? 4.5 + 1.3 * ev.size : 3 + 1.5 * type.blast * Math.sqrt(ev.size);
    recordShock(world, 'eruption', M, ev.vents[0]?.x ?? 0, ev.vents[0]?.z ?? 0);
    if (ev.typeKey === 'rhyolitic' || ev.giant) world.quake = 2.5;
    // A giant eruption's sulfur veils the sky and cools the whole climate for years (sim/vzones.js
    // lets it fade), and its ash darkens the sky (shown with clouds on)
    if (ev.giant) {
      const v8 = ev.vei >= 8;
      climateParams.aerosol = Math.max(climateParams.aerosol || 0, v8 ? 4 + 2 * Math.random() : 2 + 1.5 * Math.random());
      world.aerosolYears = Math.max(world.aerosolYears || 0, v8 ? 2.5 + 1.5 * Math.random() : 1 + 1.5 * Math.random());
      world.ashSky = Math.max(world.ashSky || 0, v8 ? 1.4 : 1.1);
    }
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
      const spec = ev.giant ? { ...type.flows, count: type.flows.count * ev.big, speed: type.flows.speed * 1.3, mass: type.flows.mass * ev.big, fast: true } : type.flows;
      for (const v of ev.vents) launchFlows(world, v, spec, ev.size / ev.vents.length);
      world.quake = Math.min(2.5, world.quake + type.blast * 0.5);
      recordShock(world, 'blast', 2.5 + type.blast, ev.vents[0]?.x ?? 0, ev.vents[0]?.z ?? 0);
    }
  }
  ev.t += dt;
  if (ev.t >= ev.duration) {
    // (the eruption over: smooth away the clusters of needles its blasts and craters left)
    const v = ev.vents[0];
    despikeArea(world, v.x, v.z, Math.min(world.N, Math.max(40, (ev.blastR || 0) * 0.6)));
    return true;
  }

  // (submarine: steam boiling up over the vent the whole time)
  if (ev.submarine) { const v0 = ev.vents[0]; if (Math.random() < (ev.submarine === 'shallow' ? 0.9 : 0.5)) (world.quenchSteam ||= []).push(Math.round(v0.z) * N + Math.round(v0.x)); }
  // Lava pours out of each vent, fastest early on and tapering off
  const pulse = 1 - 0.7 * (ev.t / ev.duration);
  const perVent = (type.rate * ev.size * pulse * dt * (ev.collapsed ? 0.15 : ev.cone ? 0.2 : 1) * (ev.typeKey === 'basaltic' ? 0.7 : 1)) / ev.vents.length; // (basalt: longer, steadier) // (after a collapse, only a trickle on the caldera floor)
  // (a basaltic eruption fountains part of its lava up into the air: it rains back down round the
  // vent as spatter, out to farther the bigger the eruption, and piles up into a spatter cone)
  const fountainShare = ev.typeKey === 'basaltic' && !ev.submarine ? Math.min(0.45, 0.12 + 0.07 * (ev.vei || 2)) : 0;
  const reach = 2 + 1.3 * (ev.vei || 2) * Math.sqrt(Math.max(0.3, ev.size));
  for (const v of ev.vents) {
    if (fountainShare > 0) {
      const spat = perVent * fountainShare, drops = 6;
      for (let q = 0; q < drops; q++) {
        const a = Math.random() * 6.283, r = reach * Math.sqrt(0.15 + 0.85 * Math.random());
        const x = Math.round(v.x + Math.cos(a) * r), z = Math.round(v.z + Math.sin(a) * r);
        if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue;
        const i = z * N + x, add = spat / drops, L = world.lava[i];
        world.lavaTemp[i] = (world.lavaTemp[i] * L + 0.85 * add) / (L + add); // (a little cooled in the air)
        world.lava[i] = L + add;
        world.lavaType[i] = TYPE_LIST.indexOf(ERUPTION_TYPES[ev.typeKey]);
        if (!underWater(world, i)) world.water[i] = 0;
      }
    }
    let w = 0;
    forDisc(N, v.x, v.z, 2, (i, f) => { w += f; });
    forDisc(N, v.x, v.z, 2, (i, f) => {
      const add = perVent * (1 - fountainShare) * f / w;
      const L = world.lava[i];
      world.lavaTemp[i] = (world.lavaTemp[i] * L + 1 * add) / (L + add);
      world.lava[i] = L + add;
      world.lavaType[i] = TYPE_LIST.indexOf(ERUPTION_TYPES[ev.typeKey]); // (the type itself: a submarine eruption runs on a modified copy)
      if (!underWater(world, i)) world.water[i] = 0; // (under the sea or a lake the water stays: the lava freezes in it)
    });
  }

  // Lahars: once the ash is down, rain and snowmelt turn it to mud that pours off the mountain
  // Bigger eruptions melt the snow and ice off the mountain and far around it, fast
  if ((ev.vei || 0) >= 2 && !ev.submarine && ev.t < ev.duration * 0.3) meltSnow(world, ev, dt); // (the heat melts the snow off the mountain and round it, more the bigger)
  // (snowmelt lahars: the meltwater pours off early, mud and all)
  if (!ev.meltLahars && (ev.melt || 0) > 60 && ev.t >= ev.duration * 0.15) { ev.meltLahars = true; launchLahars(world, ev, Math.min(3, ev.melt / 250)); }
  if (!ev.laharsGone && !ev.submarine && ev.type.ash > 0 && (ev.vei || 0) >= 3 && ev.t >= ev.duration * 0.45) { ev.laharsGone = true; launchLahars(world, ev); }
  // Volcanic bombs: blocks of rock hurled out of the vent on high arcs while it blasts
  if (ev.bombs === undefined) ev.bombs = Math.random() < 0.65; // (not every eruption throws them)
  if (ev.bombs && ev.type.ash > 0 && (ev.vei || 0) >= 2 && ev.t < ev.duration * 0.4) {
    ev.bombAcc = (ev.bombAcc || 0) + dt * (ev.vei - 1) * 1.3 * (ev.giant ? 3 : 1);
    // (not without end: at most a few dozen blocks big enough to leave a crater, even from a giant)
    while (ev.bombAcc >= 1) { ev.bombAcc--; if ((ev.bombsThrown = (ev.bombsThrown || 0) + 1) <= 20 + 5 * (ev.vei || 3)) throwBomb(world, ev); }
  }
  // Pollution over the eruption's whole reach, through its first half (gas, ash and acid)
  if (ev.t < ev.duration * 0.5) {
    ev.polAcc = (ev.polAcc || 0) + dt;
    if (ev.polAcc >= 0.5) { eruptionPollution(world, ev, ev.polAcc); ev.polAcc = 0; }
  }
  // Ash: most falls in the first third of the eruption
  if (ev.ashLeft > 0 && ev.t < ev.duration * 0.35) {
    const amount = Math.min(ev.ashLeft, type.ash * ev.size * dt / (ev.duration * 0.35));
    ev.ashLeft -= amount;
    for (const v of ev.vents) ashFall(world, v.x, v.z, type.ashRadius * Math.sqrt(ev.size) * (ev.giant ? 2.2 : 1), amount / ev.vents.length, ev);
  }
  world.dirty = true;
  return false;
}

/** Spread a layer of ash (peak thickness `amount`) around a vent, drifting downwind. */
function ashFall(world, vx, vz, radius, amount, ev = null) {
  const N = world.N;
  const [wx, wz] = volcanoSettings.wind;
  const cx = vx + wx * radius * 0.35, cz = vz + wz * radius * 0.35;
  // Not a neat disc: the fall reaches farther one way than another (gusts, the column leaning), it
  // lies in drifts and patches, and it thins out to nothing at its edge rather than stopping at a
  // line (each eruption keeps its own shape through all its falls)
  const sh = ev ? (ev.ashShape ||= ashShape()) : ashShape();
  forDisc(N, cx, cz, radius * 1.4 * 1.45, (i, f, x, z) => {
    const ang = Math.atan2(z - cz, x - cx), reach = sh.wob(ang);
    const e = Math.hypot(x - cx, z - cz) / (radius * 1.4 * reach); // (0 at the centre, 1 at this side's edge)
    if (e >= 1) return;
    const d = Math.hypot(x - vx, z - vz) / (radius * reach);
    const edge = 1 - smooth(Math.max(0, (e - 0.45) / 0.55)); // (thinning to nothing over the outer half)
    const thick = amount * Math.exp(-2.2 * d) * edge * sh.lay(x, z); // (the depth: smooth; the patches are only in how grey it lies)
    // (how grey it lies: thick near the vent, a thinning dusting farther out, fading to nothing at
    // the irregular edge; not a cut-off where each fall gets too thin to count, which, with the
    // falls adding up, left a full grey disc ending at a sharp circle)
    if (!world.ashFall || world.ashFall.length !== world.height.length) world.ashFall = new Float32Array(world.height.length);
    const cap = Math.min(1, edge * 1.15 * sh.patch(x, z) * Math.min(1, 0.3 + Math.exp(-1.6 * d)));
    if (world.ashFall[i] < cap) world.ashFall[i] = Math.min(cap, world.ashFall[i] + Math.max(thick * 10, 0.01));
    // (snow under the falling ash melts: the dark ash soaks up the sun, and fresh ash is warm; the
    // meltwater runs off)
    if (world.snow && world.snow[i] > 0) { const m = world.snow[i] * Math.min(1, 0.04 + thick * 30); world.snow[i] -= m; world.water[i] += m * 0.35; }
    if (thick < 0.002) return;
    ashIntoWater(world, i, thick);
    depositRock(world, i, thick, ROCK_INDEX.tuff);
    // A dusting of ash weighs plants down a little; only a thick fall buries them
    world.vegetation[i] *= 1 - Math.min(0.5, thick * 3);
    // Ash weathers into soil fairly quickly; thick beds take longer
    world.freshRock[i] = Math.min(0.85, world.freshRock[i] + thick * 2);
  });
}

/** An irregular outline (by direction) and a patchiness (by place) for a fall of ash or a melt. */
function ashShape() {
  const wob = rimWobble(null, 1.6);
  // (patches in no pattern: fractal noise, not crossed waves, which lay a regular grid of spots)
  const noise = createNoise2D((Math.random() * 1e9) | 0);
  const patch = (x, z) => Math.max(0.25, Math.min(1.2, 0.72 + 0.45 * fbm(noise, x / 22, z / 22, 4)));
  // (the layer itself: very nearly even, a fall of ash settles like snow; only a slight unevenness)
  const lay = (x, z) => 0.92 + 0.16 * (0.5 + 0.5 * fbm(noise, x / 40 + 31.7, z / 40 + 7.3, 3));
  return { wob, patch, lay };
}

/** Launch a ring of pyroclastic flows from a vent. */
function launchFlows(world, vent, spec, size) {
  const n = Math.round(spec.count * Math.sqrt(size));
  for (let k = 0; k < n; k++) {
    // (not an even ring: they go out unevenly round the vent, some far stronger than others, each
    // with its own drag, so on open ground they don't all stop at the same distance and leave a
    // neat circle of ash; the valleys still steer them)
    const a = (k / n) * Math.PI * 2 + (Math.random() - 0.5) * (Math.PI * 2 / n) * 1.6;
    const strong = Math.random() < 0.25 ? 1.5 + Math.random() * 0.6 : 0.35 + Math.random() * 0.9;
    const speed = spec.speed * strong * Math.sqrt(size);
    world.flows.push({
      x: vent.x + Math.cos(a) * 2, z: vent.z + Math.sin(a) * 2,
      vx: Math.cos(a) * speed, vz: Math.sin(a) * speed,
      mass: spec.mass * (0.4 + 1.2 * Math.random()) * Math.sqrt(size), age: 0, fast: !!spec.fast,
      drag: 0.55 + 0.9 * Math.random(),
    });
  }
}

/**
 * Advance pyroclastic flows: each is a heavy, fast parcel that runs downhill under gravity, slows
 * by friction and climbing, drops ash as it goes, and ignites whatever it passes over.
 */
export function flowStep(world, dt) {
  if (world.bombs && world.bombs.length) bombStep(world, dt);
  // (the heat a surge left in the ground fades)
  if (world.surgeHeat) {
    const SH = world.surgeHeat, k = Math.exp(-dt * 0.15);
    let any = false;
    for (let i = 0; i < SH.length; i++) if (SH[i] > 0) { SH[i] = SH[i] < 0.01 ? 0 : SH[i] * k; any = true; }
    if (!any) world.surgeHeat = null;
  }
  const N = world.N, fl = world.flows;
  if (!fl.length) return false;
  const settled = [];
  for (let k = fl.length - 1; k >= 0; k--) {
    const p = fl[k];
    p.age += dt;
    const gx = (world.sampleHeight(p.x + 1, p.z) - world.sampleHeight(p.x - 1, p.z)) * 0.5;
    const gz = (world.sampleHeight(p.x, p.z + 1) - world.sampleHeight(p.x, p.z - 1)) * 0.5;
    p.vx -= gx * 30 * dt; p.vz -= gz * 30 * dt;   // pulled downhill
    const drag = 1 - (p.fast ? 0.2 : 0.45) * (p.drag || 1) * dt;  // friction and air entrainment (rhyolite's are faster, riding on their gas)
    p.vx *= drag; p.vz *= drag;
    const px = p.x, pz = p.z;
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
    // (where it stops, what it still carries spreads out in a wide, thin fan, not a heap: heaps where
    // the flows stopped left a ring of lumps round the vent)
    const r = p.fast ? (dead ? 6 + Math.min(8, Math.sqrt(drop + p.mass) * 3) : 3.5 + Math.min(3, p.mass)) : dead ? 5 + Math.min(6, Math.sqrt(drop + p.mass) * 3) : 2.5;
    if (!out) {
      // (laid evenly along the way it went this step, not in one heap where it ended up: a fast flow
      // dropping a heap every step left a string of beads with a hollow between each pair, and the
      // hollows filled with water in rows)
      const load = dead ? drop + p.mass : drop, seg = Math.hypot(p.x - px, p.z - pz), k = Math.max(1, Math.ceil(seg / Math.max(1, r * 0.5)));
      if (dead) layAshAndBurn(world, p.x, p.z, load, r);
      else for (let q = 1; q <= k; q++) layAshAndBurn(world, px + ((p.x - px) * q) / k, pz + ((p.z - pz) * q) / k, load / k, r);
    }
    if (!out && p.fast) flatten(world, p.x, p.z, r + 1);
    if (dead) { fl.splice(k, 1); if (!out) settled.push({ x: p.x, z: p.z, r: r + 4 }); }
  }
  // (a deposit can't stand steeper than its loose ash and rock will: slump the fresh lobes into fans)
  for (const s of settled) for (let q = 0; q < 4; q++) thermalStep(world, s, 1);
  world.dirty = true;
  return true;
}

/**
 * Lahars: torrents of mud (fresh ash and rock with rain, snowmelt or a crater lake) set off down the
 * steepest flanks of the volcano. More, and bigger, the bigger the eruption. They run far down the
 * valleys, scouring narrow, deep ravines into the slopes as they go and carrying the spoil, then
 * spread it in broad fans where they slow (sim/landslides.js: debrisStep).
 */
function launchLahars(world, ev, melt = 0) {
  const N = world.N, H = world.height, v = ev.vents[0], cx = Math.round(v.x), cz = Math.round(v.z);
  // (with meltwater from snow and ice, more and much bigger: melt 0–3)
  const n = Math.round((8 + 5 * (ev.vei - 2)) * (ev.giant ? 2 : 1) * (1 + 0.5 * melt));
  if (!world.debris) world.debris = [];
  for (let k = 0; k < n; k++) {
    // (from a ring a little way down the cone, heading downhill)
    const ang = (k / n) * 6.283 + Math.random() * 0.5, r0 = 3 + 5 * Math.random();
    const x = cx + Math.cos(ang) * r0, z = cz + Math.sin(ang) * r0;
    if (x < 2 || z < 2 || x > N - 3 || z > N - 3) continue;
    const gx = (world.sampleHeight(x + 1, z) - world.sampleHeight(x - 1, z)) * 0.5, gz = (world.sampleHeight(x, z + 1) - world.sampleHeight(x, z - 1)) * 0.5;
    const g = Math.hypot(gx, gz) || 1, sp = 10 + 6 * Math.random();
    world.debris.push({ x, z, vx: (-gx / g) * sp * (1 + 0.15 * melt), vz: (-gz / g) * sp * (1 + 0.15 * melt), mass: (3 + 1.3 * ev.vei) * (0.7 + 0.6 * Math.random()) * (1 + melt), age: 0, lahar: true, carve: true });
  }
  world.laharCount = (world.laharCount || 0) + n;
  addLaharArea(world, cx, cz, Math.min(N, 50 + 12 * (ev.vei || 3)));
}

/**
 * The eruption's heat melts the snow and glacier ice: over the first part of a VEI 4+ eruption, near
 * all of it within reach (12 + 10 per VEI above 3 cells, twice that for a giant), less towards the
 * edge. The meltwater floods down, and feeds the lahars (ev.melt).
 */
function meltSnow(world, ev, dt) {
  const N = world.N, S = world.snow, I = world.ice, W = world.water, v = ev.vents[0];
  if (!S && !I) return;
  const R = Math.min(N * 0.7, Math.max(8, 12 + 10 * (ev.vei - 3)) * (ev.giant ? 2 : 1));
  const k = Math.min(1, (dt / (ev.duration * 0.3)) * 2.5);
  let melted = 0;
  // (the heat doesn't reach out evenly: an uneven edge, the melt fading out towards it)
  const sh = (ev.meltShape ||= ashShape());
  forDisc(N, v.x, v.z, R * 1.45, (i, f0, x, z) => {
    const e = Math.hypot(x - v.x, z - v.z) / (R * sh.wob(Math.atan2(z - v.z, x - v.x)));
    if (e >= 1) return;
    const f = 1 - e;
    const m = k * Math.min(1, 1.6 * f) * Math.min(1, sh.patch(x, z) * 1.3);
    if (S && S[i] > 0) { const d = S[i] * m; S[i] -= d; melted += d; W[i] += d * 0.35; }
    if (I && I[i] > 0) { const d = I[i] * m * 0.4; I[i] -= d; melted += d * 2; W[i] += d * 0.6; }
  });
  ev.melt = (ev.melt || 0) + melted;
}

/** A volcanic bomb: a block of rock thrown out of the vent on a high arc (it lands as bombLand). */
function throwBomb(world, ev) {
  const v = ev.vents[(Math.random() * ev.vents.length) | 0], N = world.N;
  const range = (3 + Math.random() * (5 + 5 * ev.vei)) * (ev.giant ? 1.8 : 1);
  const a = Math.random() * 6.283, vy = 28 + Math.random() * 22, g = 40, flight = (2 * vy) / g;
  (world.bombs ||= []).push({ x: v.x, z: v.z, y: world.sampleHeight(v.x, v.z) + 2, vx: (Math.cos(a) * range) / flight, vz: (Math.sin(a) * range) / flight, vy, size: 0.5 + Math.random() * (0.4 + 0.15 * ev.vei), rock: ev.type.rock });
  if (world.bombs.length > 400) world.bombs.splice(0, world.bombs.length - 400);
}

/** Bombs fly on their arcs and, where they hit the ground, punch out small impact craters. */
function bombStep(world, dt) {
  const B = world.bombs, N = world.N, H = world.height;
  for (let k = B.length - 1; k >= 0; k--) {
    const b = B[k];
    b.vy -= 40 * dt;
    b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt;
    if (b.x < 1 || b.z < 1 || b.x > N - 2 || b.z > N - 2) { B.splice(k, 1); continue; }
    const ground = world.sampleHeight(b.x, b.z);
    if (b.vy < 0 && b.y <= ground) {
      // (a little crater, its rim thrown up round it, the block left in the middle; plants
      // flattened and, hot from the vent, set alight)
      // (into thick fresh ash it just sinks, leaving a shallow dent and no rim)
      const ci = Math.round(b.z) * N + Math.round(b.x), soft = (world.freshRock && world.freshRock[ci] > 0.5) || (world.ashFall && world.ashFall[ci] > 0.5);
      // (a cell is far wider than a bomb is: only the biggest dent the ground enough to see, and
      // even they barely; a scatter of deep pits with raised rims round each left the land round the
      // vent pocked with lumps)
      const big = b.size > 1;
      const r = 1 + b.size * 1.2, depth = big ? (0.06 + 0.12 * (b.size - 1)) * (soft ? 0.35 : 1) : 0;
      forDisc(N, b.x, b.z, r + 1.2, (i, f, x, z) => {
        const d = Math.hypot(x - b.x, z - b.z) / r;
        const dh = depth === 0 ? 0 : d < 1 ? -depth * (1 - d * d) * (1 - d * d) : 0;
        if (d < 0.6 && b.size > 1.1) wreckGround(world, i);
        H[i] += dh; if (world.prevHeight) world.prevHeight[i] = H[i];
        if (d < 1.4) { world.vegetation[i] *= 0.3; if (world.forestAge) world.forestAge[i] *= 0.5; }
        if (d < 0.8 && fireParams.enabled && world.vegetation[i] > 0.1 && world.fire[i] <= 0 && Math.random() < 0.3) world.fire[i] = 0.8;
      });
      world.bombCraters = (world.bombCraters || 0) + 1;
      B.splice(k, 1);
      world.dirty = true;
    }
  }
}

/**
 * An irregular rim: how far out, × the radius, the edge lies in each direction (about 0.8–1.2),
 * wandering round in bays and bulges, so calderas, craters and blasts aren't perfect circles.
 */
export function rimWobble(seed = null, amp = 1) {
  // (a seed gives the same rim every time: a zone's repeated collapses follow its own ring faults
  // instead of averaging out into a circle)
  let st = seed === null ? (Math.random() * 2 ** 31) | 0 : seed | 0;
  const rand = () => { st = (Math.imul(st, 1103515245) + 12345) | 0; return ((st >>> 8) & 0xffff) / 65536; };
  const terms = [];
  for (let k = 2; k <= 7; k++) terms.push([k, ((0.09 * amp) / Math.sqrt(k - 1)) * (0.6 + 0.8 * rand()), rand() * 6.283]);
  const lo = 1 - 0.28 * amp, hi = 1 + 0.28 * amp;
  return (ang) => { let s = 1; for (const [k, a, ph] of terms) s += a * Math.sin(k * ang + ph); return Math.max(lo, Math.min(hi, s)); };
}

/**
 * Ground that collapses (a caldera, a crater) takes whatever was built on it down with it: fields,
 * roads, buildings, terraces and the like are wrecked, so the new walls slump to a natural slope
 * instead of standing as sheer, kept faces and pillars. An interstate is closed for rebuilding.
 */
export function wreckGround(world, i) {
  const LU = world.landUse;
  if (world.interstate && world.interstate[i]) {
    if (!world.istDamage || world.istDamage.length !== world.height.length) world.istDamage = new Uint8Array(world.height.length);
    world.istDamage[i] = 1; world._istNew = true;
  } else if (LU && LU[i]) { LU[i] = 0; if (world.civOwner) world.civOwner[i] = 0; if (world.bridge) world.bridge[i] = 0; }
  if (world.paved) world.paved[i] = 0;
  if (world.terraform) world.terraform[i] = 0;
  if (world.roadCond) world.roadCond[i] = 0;
}

/** The extent of the volcano around (cx, cz): out to where its slopes level off, and its base there. */
function edifice(world, cx, cz, size) {
  const N = world.N, H = world.height;
  const ringMean = (r) => { let s = 0, c = 0; for (let a = 0; a < 48; a++) { const x = Math.round(cx + Math.cos(a / 48 * 6.283) * r), z = Math.round(cz + Math.sin(a / 48 * 6.283) * r); if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue; s += H[z * N + x]; c++; } return c ? s / c : -Infinity; };
  const minR = 8 + 4 * size, maxR = Math.min(N * 0.3, 16 + 14 * size);
  let R = minR, prev = ringMean(minR);
  for (let r = minR + 2; r <= maxR; r += 2) { const m = ringMean(r); if (prev - m < 0.35) { R = r; break; } prev = m; R = r; }
  return { R, base: ringMean(R) };
}

/**
 * A sideways blast (Mount St Helens, 1980): a whole sector of the mountain, a third to a half of it,
 * gives way down to its base in a giant landslide, leaving a horseshoe-shaped crater open on that
 * side, and the eruption bursts out sideways through the gap. The debris avalanche pours down that
 * way, fast pyroclastic flows race out behind it, and the blast front, aimed through the gap, flattens
 * all before it far out, while the other sides get little. In the biggest (VEI 6) the rest of the
 * mountain is stripped down too: the volcano is all but flattened.
 */
function lateralBlast(world, ev) {
  const N = world.N, H = world.height, v = ev.vents[0], cx = Math.round(v.x), cz = Math.round(v.z);
  const { R, base } = edifice(world, cx, cz, ev.size);
  // (towards the steepest, lowest flank unless the landslide that set it off says which way)
  let dir = ev.lateralDir;
  if (dir === null || dir === undefined) {
    let best = Infinity;
    for (let a = 0; a < 16; a++) {
      const ang = a / 16 * 6.283, x = Math.round(cx + Math.cos(ang) * R * 0.6), z = Math.round(cz + Math.sin(ang) * R * 0.6);
      if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue;
      const h = H[z * N + x] + Math.random() * 2;
      if (h < best) { best = h; dir = ang; }
    }
    if (dir === null || dir === undefined) dir = Math.random() * 6.283;
  }
  const half = ev.vei >= 6 ? 1.3 : 0.9; // (half the sector's width: ~150° or ~100°)
  let removed = 0;
  for (let z = Math.max(1, cz - R); z <= Math.min(N - 2, cz + R); z++) for (let x = Math.max(1, cx - R); x <= Math.min(N - 2, cx + R); x++) {
    const d = Math.hypot(x - cx, z - cz);
    if (d >= R) continue;
    const i = z * N + x;
    let da = Math.abs(Math.atan2(z - cz, x - cx) - dir); if (da > Math.PI) da = 2 * Math.PI - da;
    // (the sector gone, its edges ragged; the heart of the cone round the vent gone too: the horseshoe)
    let w = da < half * 0.8 ? 1 : da < half * 1.15 ? 1 - (da - half * 0.8) / (half * 0.35) : 0;
    if (d < R * 0.3) w = Math.max(w, 1 - d / (R * 0.3) * 0.4);
    const above = H[i] - base;
    if (above <= 0) continue;
    let target = base + 0.5 + above * (1 - w);
    if (ev.vei >= 6) target = Math.min(target, base + 0.5 + above * 0.55); // (the biggest strip the rest down too)
    if (target < H[i]) { if (H[i] - target > 0.3) wreckGround(world, i); removed += H[i] - target; H[i] = target; if (world.prevHeight) world.prevHeight[i] = target; world.vegetation[i] = 0; if (world.forestAge) world.forestAge[i] = 0; }
  }
  for (let q = 0; q < 4; q++) thermalStep(world, { x: cx, z: cz, r: R + 2 }, 1);
  // The debris avalanche: the fallen flank pours down that way
  if (!world.debris) world.debris = [];
  const parcels = Math.min(30, 8 + Math.floor(removed / 40));
  for (let p = 0; p < parcels; p++) {
    const ang = dir + (Math.random() - 0.5) * half * 1.4, r0 = R * (0.3 + 0.5 * Math.random()), sp = 14 + 10 * Math.random();
    world.debris.push({ x: cx + Math.cos(ang) * r0, z: cz + Math.sin(ang) * r0, vx: Math.cos(ang) * sp, vz: Math.sin(ang) * sp, mass: Math.min(8, removed / parcels * 0.6), age: 0 });
  }
  // The blast, aimed through the gap: fast flows racing out that way, and the blast front
  for (let p = 0; p < 40 * ev.size; p++) {
    const ang = dir + (Math.random() - 0.5) * half * 1.6, sp = 45 * (0.7 + 0.6 * Math.random()) * Math.sqrt(ev.size);
    world.flows.push({ x: cx + Math.cos(ang) * 2, z: cz + Math.sin(ang) * 2, vx: Math.cos(ang) * sp, vz: Math.sin(ang) * sp, mass: 3 * (0.6 + 0.8 * Math.random()) * Math.sqrt(ev.size), age: 0, fast: true });
  }
  ev.blastDir = dir; ev.blastHalf = half;
  ev.blastR = Math.max(ev.blastR, N * (ev.vei >= 6 ? 1.2 : ev.vei === 5 ? 0.8 : 0.5));
  ev.lateralDone = { dir: +dir.toFixed(2), R, removed: Math.round(removed) };
  world.quake = 2.5;
  recordShock(world, 'lateral', 5.6 + 0.7 * ev.size, cx, cz);
  world.dirty = true;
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
  const depth = 2.5 + 1.1 * ev.size; // (shallow: a few units below the rim)
  const floor = rim > sea + 2.5 ? Math.max(rim - depth, sea + 1.2) : rim - depth;
  const wob = rimWobble(), Rx = Math.ceil(R * 1.3); // (its rim irregular, not a circle)
  for (let z = Math.max(1, cz - Rx); z <= Math.min(N - 2, cz + Rx); z++) for (let x = Math.max(1, cx - Rx); x <= Math.min(N - 2, cx + Rx); x++) {
    const d = Math.hypot(x - cx, z - cz) / (R * wob(Math.atan2(z - cz, x - cx)));
    if (d >= 1) continue;
    const i = z * N + x;
    // (a flat floor, then walls sloping up to the rim)
    const t = d < 0.55 ? 0 : (d - 0.55) / 0.45, target = floor + (rim - 0.3 - floor) * t * t * (3 - 2 * t);
    if (H[i] > target) { if (H[i] - target > 0.3) wreckGround(world, i); H[i] = target; if (world.prevHeight) world.prevHeight[i] = target; }
    world.vegetation[i] = 0; if (world.forestAge) world.forestAge[i] = 0;
    world.lava[i] = 0;
  }
  // (the broken walls slump to a stable slope: no spires left standing)
  collapseWalls(world, cx, cz, R * 1.4 + 4); // (walls steeper than a landslide's slope fall in onto the floor)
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
  // (the surge reaches half as far again as the front's nominal reach, thinning out over its outer
  // part, and its edge is ragged at every scale: lobes and fingers, patches left and patches caught,
  // not a line)
  const SPREAD = 1.5, rb = r1 * SPREAD * 1.45;
  const x0 = Math.max(1, Math.floor(v.x - rb)), x1 = Math.min(N - 2, Math.ceil(v.x + rb));
  const z0 = Math.max(1, Math.floor(v.z - rb)), z1 = Math.min(N - 2, Math.ceil(v.z + rb));
  const vh = H[Math.round(v.z) * N + Math.round(v.x)];
  const wob = ev.blastWob || (ev.blastWob = rimWobble()); // (the blast's reach ragged, not a ring)
  const nz = ev.blastNz || (ev.blastNz = createNoise2D((Math.random() * 2 ** 31) | 0));
  const scale = Math.max(8, R / 10);
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const raw = Math.hypot(x - v.x, z - v.z) / wob(Math.atan2(z - v.z, x - v.x));
    // (how far out, counted in the front's own distance: pushed in and out by the lobes)
    const dn = raw * (1 + 0.28 * fbm(nz, x / scale, z / scale, 4));
    const d = dn / SPREAD;
    if (d < r0 || d >= r1) continue;
    const i = z * N + x;
    // How fully it's caught: all of it out to half the full reach, then less and less, patchily,
    // to nothing at the edge
    const e = d / Math.max(1, R);
    let g = e < 0.5 ? 1 : Math.max(0, 1 - (e - 0.5) / 0.5);
    if (g < 1) g = Math.max(0, Math.min(1, g * (1 + 0.7 * fbm(nz, x / 4 + 71, z / 4 + 37, 2)) + 0.15 * fbm(nz, x / 2 + 13, z / 2 + 91, 1)));
    g = g * g * (3 - 2 * g);
    // (strength fades with distance; high ground well above the vent breaks it a little)
    let f = Math.max(0, 1 - d / Math.max(R, N * 0.3)) * (H[i] > vh + 15 ? 0.6 : 1);
    // (a sideways blast: full force through the gap and far beyond, weak elsewhere)
    if (ev.blastDir !== undefined) {
      let da = Math.abs(Math.atan2(z - v.z, x - v.x) - ev.blastDir); if (da > Math.PI) da = 2 * Math.PI - da;
      const sf = da < ev.blastHalf ? 1.4 : da < ev.blastHalf * 1.6 ? 1.4 - 1.2 * (da - ev.blastHalf) / (ev.blastHalf * 0.6) : 0.2;
      f = Math.min(1, f * sf);
      if (sf < 0.5 && d > R * 0.3) f = 0;
      if (f <= 0.02) g = 0;
    }
    if (g <= 0.02) continue;
    // Where the surge of hot ash reaches, everything is obliterated: set alight, flattened, buried in
    // ash, scorched; standing water boils off, snow and ice are gone (out at its thin edge, only some)
    const V = world.vegetation[i];
    if (V > 0.05) {
      const kill = Math.min(0.97, g * 1.4);
      // (the felled, charred trees lie where they fell: dead wood; and what's left burns)
      if (world.deadWood) world.deadWood[i] = Math.min(1, world.deadWood[i] + V * Math.min(1, f + 0.4) * kill);
      if (fireParams.enabled && world.fire[i] <= 0 && Math.random() < g * 1.3) world.fire[i] = 0.95;
      world.vegetation[i] = V * (1 - kill);
      if (world.forestAge) world.forestAge[i] *= 1 - kill;
      if (world.treeDensity) world.treeDensity[i] *= 1 - Math.min(1, (f + 0.5) * g);
    }
    if (world.burnt) world.burnt[i] = Math.max(world.burnt[i], Math.min(1, 0.5 + f) * g);
    // (fields, buildings and roads in its path destroyed: towns left as ruins)
    if (world.landUse && world.landUse[i] && f > 0.05 && Math.random() < g * 1.5) {
      if (world.landUse[i] === 2 && world.ruins) world.ruins[i] = Math.max(world.ruins[i], 0.8);
      wreckGround(world, i);
    }
    // (buried: a blanket of ash, thick enough at VEI 6 and up to raise the ground well up, an
    // ignimbrite sheet thinning out from the vent)
    const dd = Math.min(1, d / Math.max(1, Math.min(R, N * 0.45))); // (the thick blanket within half the map of the vent)
    const raise = (ev.vei || 0) >= 6 ? ((ev.vei - 5) * 2.5) * Math.pow(1 - dd, 1.3) : 0;
    depositRock(world, i, (raise + (ev.giant ? 0.45 : 0.15) * f) * g, ROCK_INDEX.tuff);
    ashCover(world, i, Math.max(0.7, 0.5 + f) * g);
    // (scorched: the ground left hot, fading over a minute or two of play; probes feel it)
    if (!world.surgeHeat || world.surgeHeat.length !== H.length) world.surgeHeat = new Float32Array(H.length);
    world.surgeHeat[i] = Math.max(world.surgeHeat[i], Math.min(1, 0.45 + f) * g);
    world.water[i] *= 1 - Math.min(0.9, 0.5 + f) * g;
    if (world.snow) world.snow[i] *= 1 - g;
    if (world.ice && world.ice[i] > 0) world.ice[i] *= 1 - 0.5 * g;
  }
  for (const t of world.towns || []) {
    const d = Math.hypot(t.x - v.x, t.z - v.z);
    if (d >= r0 && d < r1) { const b = t.pop; t.pop *= 1 - Math.min(0.9, 0.9 * Math.max(0, 1 - d / Math.max(R, N * 0.3)) + 0.1); logPop(world, t, 'eruption', t.pop - b); logPopEvent(world, t, 'hit by an eruption'); }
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
      ashIntoWater(world, i, thick);
      depositRock(world, i, thick, ROCK_INDEX.tuff);
      world.freshRock[i] = Math.min(0.9, world.freshRock[i] + thick * 3);
      // (the lobe's ash thinning out to its edge, not stopping at a line)
      if (!world.ashFall || world.ashFall.length !== world.height.length) world.ashFall = new Float32Array(world.height.length);
      const cap = Math.min(1, 1.3 * f);
      if (world.ashFall[i] < cap) world.ashFall[i] = Math.min(cap, world.ashFall[i] + thick * 3);
    }
    // Hot enough to set plants alight (the wildfire then does the rest)
    if (fireParams.enabled && world.vegetation[i] > 0.1 && world.fire[i] <= 0) world.fire[i] = 0.9;
    world.water[i] *= 0.8;
  });
}

/**
 * An eruption pollutes everything within its reach, not just where its ash happens to land: its
 * gas (sulfur dioxide) fouls the air (world.airPollution, drifting downwind and falling as acid
 * rain), its acid fallout sours the soil (world.soilSulfur), and the ash, acid and debris washed in
 * foul every river, lake and pond (world.riverPollution, carried on downstream) and the sea (silt
 * and pollution, sim/waterQuality.js). Strongest at the vent, fading out to the edge of its reach:
 * as far as its ash falls (or a blast reaches, if farther), or for a basaltic eruption, with no ash,
 * the haze of its fumes (vog). The bigger the eruption, the more: totals over its first half.
 */
function eruptionPollution(world, ev, dt) {
  const N = world.N, n = N * N, H = world.height, D = world.water, type = ev.type, v = ev.vents[0];
  const ashR = type.ash > 0 ? (type.ashRadius || 30) * Math.sqrt(ev.size) * (ev.giant ? 2.2 : 1) * 1.4 : 0;
  const R = Math.min(N * 1.5, Math.max(ashR, Math.min(ev.blastR || 0, N), 10 + 8 * ev.size));
  const share = dt / (ev.duration * 0.5); // (this call's part of the total)
  const vei = Math.max(1, ev.vei || 2), strength = (vei / 5) * (ev.giant ? 1.6 : 1) * (type.ash > 0 ? 1 : 0.5);
  const sea = world.meanSea !== undefined && world.meanSea > -999 ? world.meanSea : -Infinity;
  if (!world.airPollution || world.airPollution.length !== n) world.airPollution = new Float32Array(n);
  if (!world.soilSulfur || world.soilSulfur.length !== n) world.soilSulfur = new Float32Array(n);
  if (!world.riverPollution || world.riverPollution.length !== n) world.riverPollution = new Float32Array(n);
  ensureQuality(world);
  const AP = world.airPollution, SS = world.soilSulfur, RP = world.riverPollution;
  const [wx, wz] = volcanoSettings.wind;
  // (its reach leans downwind, as the plume does)
  const cx = v.x + wx * R * 0.25, cz = v.z + wz * R * 0.25;
  const sh = ev.ashShape || (ev.ashShape = ashShape());
  const x0 = Math.max(0, Math.floor(cx - R * 1.45)), x1 = Math.min(N - 1, Math.ceil(cx + R * 1.45)), z0 = Math.max(0, Math.floor(cz - R * 1.45)), z1 = Math.min(N - 1, Math.ceil(cz + R * 1.45));
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const e = Math.hypot(x - cx, z - cz) / (R * sh.wob(Math.atan2(z - cz, x - cx)));
    if (e >= 1) continue;
    const f = (1 - e) * (1 - e) * strength * share, i = z * N + x;
    AP[i] = Math.min(3, AP[i] + 1.2 * f);
    if ((H[i] < sea && !DRY[i]) && (!world.openSea || world.openSea[i])) { world.pollution[i] = Math.min(4, world.pollution[i] + 0.6 * f); world.silt[i] = Math.min(4, world.silt[i] + 1.5 * f); }
    else if (D[i] > 0.05) RP[i] = Math.min(3, RP[i] + 2 * f);
    else SS[i] = Math.min(1, SS[i] + 0.25 * f);
  }
}

/**
 * Ash falling on water fouls it: into the sea, silt (turning it brown and cutting off the light
 * the sea beds need) and pollution (poisoning sea life, sim/waterQuality.js); into rivers, lakes and
 * ponds, river pollution (fouling their banks and the animals that need clean water). Both spread
 * and wash away in time.
 */
export function ashIntoWater(world, i, thick) {
  if (thick <= 0) return;
  const sea = world.meanSea, H = world.height;
  if (sea !== undefined && sea > -999 && (H[i] < sea && !DRY[i]) && (!world.openSea || world.openSea[i])) {
    ensureQuality(world);
    world.silt[i] = Math.min(4, world.silt[i] + thick * 25);
    world.pollution[i] = Math.min(1, world.pollution[i] + thick * 3);
  } else if (world.water[i] > 0.05) {
    const n = H.length;
    if (!world.riverPollution || world.riverPollution.length !== n) world.riverPollution = new Float32Array(n);
    world.riverPollution[i] = Math.min(3, world.riverPollution[i] + thick * 8);
  }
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
  world.prevHeight[i] = world.height[i]; // the vegetation step should not count this as erosion
  world.humus[i] = 0;                    // the old soil is buried
  world.forestAge[i] = 0;
}

/**
 * Is cell i under the sea or a lake (deep enough that lava meeting it is quenched)? Only real water:
 * the open sea (joined to the map's edge: sim/coast.js) or water standing on the ground. A dry hollow
 * that happens to dip below sea level, a deep crater say, isn't under anything.
 */
function underWater(world, i) {
  if (world.water[i] > 0.3) return true;
  const sea = world.meanSea, O = world.openSea;
  return sea !== undefined && sea > -999 && (world.height[i] < sea - 0.3 && !DRY[i]) && !!(O && O.length === world.height.length && O[i]);
}

/** How deep the water over cell i is (the open sea's, or what stands on it). */
function waterDepth(world, i) {
  const sea = world.meanSea, O = world.openSea;
  const s = sea !== undefined && sea > -999 && O && O.length === world.height.length && O[i] ? sea - world.height[i] : 0;
  return Math.max(s, world.water[i] || 0);
}

/**
 * Advance lava flow one step. Lava moves toward lower lava-surface neighbours when the drop beats
 * its yield strength, carrying its heat; it cools (thin flows faster) and solidifies into rock.
 */
export function lavaStep(world, dt = LAVA_DT) {
  const N = world.N, n = N * N;
  const L = world.lava, T = world.lavaTemp, K = world.lavaType, H = world.height;
  if (!dL || dL.length !== n) { dL = new Float32Array(n); dHeat = new Float32Array(n); moving = new Uint8Array(n); }
  dL.fill(0); dHeat.fill(0); moving.fill(0);
  let any = false;
  const frozen = [];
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
      let total = 0, wsum = 0;
      // (runny basalt gathers into the steepest way down: the drops squared, so most of it goes the
      // one way and it runs as a stream, a lava river, rather than spreading as a sheet)
      const chan = type.rock === ROCK_INDEX.basalt;
      for (let k = 0; k < 4; k++) {
        const j = nb[k];
        wts[k] = 0;
        if (j < 0) continue;
        const d = s - (H[j] + L[j]) - type.yield;
        if (d > 0) { wts[k] = chan ? d * d : d; total += d; wsum += wts[k]; }
      }
      if (total <= 0) continue;
      // Hot lava runs; cooling lava stiffens
      const temp = T[i];
      const amount = Math.min(L[i] * 0.45, type.fluidity * temp * temp * total * dt * 6);
      if (chan && amount > 1e-4) moving[i] = 1;
      for (let k = 0; k < 4; k++) {
        if (wts[k] <= 0) continue;
        const q = amount * wts[k] / wsum;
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
    let coolK = 1;
    if (type.rock === ROCK_INDEX.basalt) {
      // (a lava river: its deep, moving core, roofed and banked by its own crust, keeps its heat and
      // runs on a long way; its thin, still edges chill fast and freeze into levees that hold it in)
      let open = 0;
      for (const j of [i - 1, i + 1, i - N, i + N]) if (j >= 0 && j < n && L[j] < 1e-3) open++;
      if (moving[i] && L[i] > 0.2) coolK = 0.35;
      else if (open >= 2 && L[i] < 0.25) coolK = 2.6;
    }
    T[i] -= type.cool * dt * (0.4 + 0.6 / (L[i] + 0.4)) * coolK;
    world.vegetation[i] = 0;
    // Under water the lava doesn't push the water aside: it's quenched the moment it meets it, into
    // pillow lava and glassy rubble, in a cloud of steam. It piles up where it comes out, only
    // tumbling on down the side of the pile when that gets steep, so the vent builds a mound (a
    // seamount) that the water closes over.
    const x = i % N, z = (i / N) | 0;
    if (x > 0 && z > 0 && x < N - 1 && z < N - 1 && underWater(world, i)) {
      const avg = (H[i - 1] + H[i + 1] + H[i - N] + H[i + N]) * 0.25;
      const keep = Math.min(L[i], Math.max(0.02, avg + 0.7 - H[i])); // (pillow rubble stands at about its angle of repose)
      const rest = L[i] - keep;
      depositRock(world, i, keep, type.rock);
      world.freshRock[i] = 1;
      if (world.water[i] > 0) world.water[i] = Math.max(0, world.water[i] - keep);
      if (rest > 1e-3) {
        let j = i - 1;
        for (const q of [i + 1, i - N, i + N]) if (H[q] + L[q] < H[j] + L[j]) j = q;
        if (L[j] < 1e-3) { T[j] = T[i]; K[j] = K[i]; }
        L[j] += rest;
      }
      L[i] = 0; T[i] = 0;
      if (Math.random() < 0.15) (world.quenchSteam ||= []).push(i);
      continue;
    }
    world.water[i] = 0;
    if (T[i] < 0.08 || (L[i] < 0.03 && T[i] < 0.4)) {
      depositRock(world, i, L[i], type.rock);
      world.freshRock[i] = 1; // bare new rock: no soil for plants to root in yet
      L[i] = 0; T[i] = 0;
      frozen.push(i);
    }
  }
  // (each cell freezes on its own, at its own moment and thickness, so a flow froze into a field of
  // knobs and pits; a cooling flow really sags and spreads as its crust sets, and sets into a fairly
  // even sheet with its levees and lobes: let what stands up off its neighbours settle into them)
  if (frozen.length) settleFrozen(world, frozen);
  world.dirty = true;
  return true;
}

/** Start an intrusion: a pluton at point a (radius r), or a dike along a→b. */
/**
 * New lava rock settles: a cell standing more than a little above the mean of its four neighbours
 * gives the excess to them (the rock kept, only moved), twice over, for the cells just frozen and
 * those round them. Flows keep their thickness, edges and levees; the single-cell knobs go.
 */
function settleFrozen(world, cells) {
  const N = world.N, H = world.height, L = world.lava, KNOB = 0.06;
  const todo = new Set();
  for (const i of cells) { todo.add(i); todo.add(i - 1); todo.add(i + 1); todo.add(i - N); todo.add(i + N); }
  for (let pass = 0; pass < 2; pass++) {
    for (const i of todo) {
      const x = i % N, z = (i / N) | 0;
      if (x < 1 || z < 1 || x > N - 2 || z > N - 2 || L[i] > 1e-3 || !world.freshRock[i]) continue;
      const m = (H[i - 1] + H[i + 1] + H[i - N] + H[i + N]) * 0.25, up = H[i] - m - KNOB;
      if (up <= 0) continue;
      const give = up * 0.4, each = give / 4;
      H[i] -= give;
      for (const j of [i - 1, i + 1, i - N, i + N]) H[j] += each;
      if (world.prevHeight) { world.prevHeight[i] = H[i]; for (const j of [i - 1, i + 1, i - N, i + N]) world.prevHeight[j] = H[j]; }
    }
  }
}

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
  if (world.surgeHeat && world.surgeHeat[i] > 0) heat = Math.max(heat, 450 * world.surgeHeat[i]); // (scorched by a surge)
  return heat;
}

