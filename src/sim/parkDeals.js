// Parks and National Forests that change with the times. Each is a drawn area with its own rules
// (Rules, in the Parks & forests list or the Drawings list), and:
//
// • Easing: a town that has been short of timber for a while gets the No plantations rule lifted on
//   the park or forest nearest it; the rule goes back on once no town near it is short any more.
// • Selling: a town still short of timber, or with nowhere left to farm, buys land at the edge of
//   the nearest one: a strip cut off along a straight line, turned into a plantation or its fields.
// • Growing: where no one is short and there's wild forest just outside, the park takes some in.
//
// A park you have set to Protect is locked: none of this touches it. The Parks may change switch
// (Civilization) turns it all off; the buttons in the list do the same things by hand.

import { civParams, forestSuitability, inPark, slopeAt, zoneHas, Z, isLimited, seaOf, makeFarm, traceOutline } from './civilization.js';
import { simplifyOutline } from './parkBounds.js';
import { logPopEvent } from './popLog.js';
import { DRY } from './seaReach.js';

export const NF_RULES = { timber: true, fields: true, towns: true, roads: true, earthworks: true, fires: true };
const NEAR = 60;

/** The cells inside a park's outline. */
export function parkCells(world, site) {
  const N = world.N, out = [], P = site.points;
  if (!P || P.length < 3) return out;
  let x0 = N, x1 = 0, z0 = N, z1 = 0;
  for (const p of P) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  // (row by row, between the outline's crossings)
  for (let z = Math.max(0, Math.floor(z0)); z <= Math.min(N - 1, Math.ceil(z1)); z++) {
    const xs = [];
    for (let a = 0, b = P.length - 1; a < P.length; b = a++) if ((P[a].z > z) !== (P[b].z > z)) xs.push(((P[b].x - P[a].x) * (z - P[a].z)) / (P[b].z - P[a].z) + P[a].x);
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k])); x <= Math.min(N - 1, Math.floor(xs[k + 1])); x++) if (x < xs[k + 1]) out.push(z * N + x);
  }
  return out;
}

/**
 * How many more cells parks and National Forests may take before they hold civParams.conservedCap %
 * of the land between them (below 0: over the cap). Counted afresh every few steps, and whenever a
 * park changes; ground in two parks at once counts once.
 */
export function conservedRoom(world) {
  const sites = world.parkSites || [], N = world.N, n = N * N, H = world.height, sea = seaOf(world);
  const C = world._conserved, key = sites.length + ':' + sites.reduce((q, p) => q + (p.r || 0) + (p.points ? p.points.length : 0), 0).toFixed(1);
  if (!C || C.key !== key || C.age++ > 10) {
    const M = new Uint8Array(n);
    let land = 0, held = 0;
    for (const p of sites) for (const i of parkCells(world, p)) M[i] = 1;
    for (let i = 0; i < n; i++) if (H[i] >= sea || DRY[i]) { land++; if (M[i]) held++; }
    world._conserved = { key, age: 0, land, held };
  }
  const { land, held } = world._conserved;
  world.conservedPct = land ? (100 * held) / land : 0;
  return (land * Math.max(0, civParams.conservedCap ?? 30)) / 100 - held;
}

/** The part of outline P on the near side of the line x·ux + z·uz = d. */
function clipOutline(P, ux, uz, d) {
  const out = [], side = (p) => p.x * ux + p.z * uz - d;
  for (let k = 0; k < P.length; k++) {
    const p = P[k], q = P[(k + 1) % P.length], sp = side(p), sq = side(q);
    if (sp <= 0) out.push({ x: p.x, z: p.z });
    if ((sp <= 0) !== (sq <= 0)) { const f = sp / (sp - sq); out.push({ x: p.x + (q.x - p.x) * f, z: p.z + (q.z - p.z) * f }); }
  }
  return out;
}

/**
 * Over the cap: the biggest park or forest (not one set to Protect) gives up a strip of up to `area`
 * cells on the side facing the nearest town, which then has room to grow there.
 */
function releaseLand(world, area) {
  const N = world.N, list = (world.parkSites || []).filter((p) => !p.locked).map((p) => [p, parkCells(world, p)]).filter(([, c]) => c.length > 60).sort((a, b) => b[1].length - a[1].length);
  if (!list.length) return 0;
  const [site, cells] = list[0];
  let t = null, bd = Infinity;
  for (const u of world.towns || []) { const d = Math.hypot(u.x - site.x, u.z - site.z); if (d < bd) { bd = d; t = u; } }
  const a = t && bd > 1 ? Math.atan2(t.z - site.z, t.x - site.x) : 0, ux = Math.cos(a), uz = Math.sin(a);
  const proj = cells.map((i) => (i % N) * ux + ((i / N) | 0) * uz).sort((p, q) => q - p);
  const out = clipOutline(site.points, ux, uz, proj[Math.min(proj.length - 1, Math.min(area, cells.length - 40))] + 0.5);
  if (out.length < 3) return 0;
  site.points = out;
  changed(world, site);
  world._conserved = null;
  return area;
}

/** Tell the map's drawing of the park (main.js, addTownParks): a new outline, rules set on or off. */
export function changed(world, site, set = null) {
  if (set) site.restrict = { ...site.restrict, ...set };
  let r = 0;
  for (const p of site.points || []) r = Math.max(r, Math.hypot(p.x - site.x, p.z - site.z));
  if (r) site.r = r;
  (world.newParks ||= []).push({ id: site.id, name: site.name, points: site.points, restrict: {}, set: set || {}, update: true });
  world.dirty = true;
}

/** National Forests made before they had proper rules (only No timber plantations) get them, once. */
export function tightenForests(world) {
  for (const p of world.parkSites || []) if (p.kind === 'national') changed(world, p, { ...NF_RULES });
}

/** Can town t use cell i for `use` ('fields' or 'timber')? */
function usable(world, t, i, use) {
  if (world.landUse[i] || (world.height[i] < seaOf(world) + 0.8 && !DRY[i]) || world.water[i] > 0.1) return false;
  if (use === 'timber') return forestSuitability(world, i) > 0.3;
  const T = world.temperature[i];
  return T > 4 && T < 27 && slopeAt(world, i) < Math.tan((civParams.farmSlope * Math.PI) / 180) && (world.soil ? world.soil[i] : 0.5) > 0.2 && world.farmSoil[i] >= 0.35;
}

/**
 * Sell about `area` cells at the edge of a park to town t for 'fields' or 'timber': cut off along a
 * straight line, on whichever side has the most land it can use nearest the town. At least half the
 * park as it was first made is always kept. Returns the cells put to use, or a string saying why not.
 */
export function sellPark(world, site, t, use, area = 90) {
  if (site.locked) return `${site.name} is protected`;
  const cells = parkCells(world, site), N = world.N;
  site.full ||= cells.length;
  area = Math.min(area, Math.floor(cells.length - site.full * 0.5));
  if (area < 12) return `${site.name} has no more land to spare (half of it is always kept)`;
  let best = null;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a);
    const proj = cells.map((i) => [(i % N) * ux + ((i / N) | 0) * uz, i]).sort((p, q) => q[0] - p[0]);
    const cut = proj.slice(0, area);
    const good = cut.filter(([, i]) => usable(world, t, i, use)).map(([, i]) => i);
    if (good.length < area * 0.25) continue;
    let mx = 0, mz = 0;
    for (const i of good) { mx += i % N; mz += (i / N) | 0; }
    mx /= good.length; mz /= good.length;
    const score = good.length / area - Math.hypot(mx - t.x, mz - t.z) / 80;
    if (!best || score > best.score) best = { score, ux, uz, d: proj[area - 1][0] - 0.5, cut, good, mx, mz };
  }
  if (!best) return `no part of ${site.name} is any good for ${use === 'timber' ? 'timber' : 'farming'}`;
  // (the outline clipped along the line)
  const out = clipOutline(site.points, best.ux, best.uz, best.d);
  if (out.length < 3) return `${site.name} is too small to sell any of`;
  site.points = out;
  const ZF = world.zoneFlags;
  for (const [, i] of best.cut) if (ZF) ZF[i] = 0; // (its rules no longer hold there; redrawn in full straight after)
  if (use === 'timber') {
    for (const i of best.good) { world.landUse[i] = 10; world.civOwner[i] = t.num; if (world.vegetation[i] < 0.35) world.vegetation[i] = 0.35; }
    (t.plantations ||= []).push({ x: Math.round(best.mx), z: Math.round(best.mz), cells: best.good, alive: best.good.length, bought: site.id });
  } else {
    for (const i of best.good) makeFarm(world, i, t.num);
    // (its farming moves there)
    t.farmDist = { x: Math.round(best.mx), z: Math.round(best.mz), r: Math.max(5, (t.farmDist && t.farmDist.r) || 5), since: world.simYears || 0, rest: 60 };
  }
  site.sold = (site.sold || 0) + best.cut.length;
  changed(world, site);
  logPopEvent(world, t, `bought ${best.cut.length} cells of ${site.name} for ${use === 'timber' ? 'timber' : 'farmland'}`);
  return best.good.length;
}

/** Wild, unclaimed ground a park could take in. */
const wild = (world, i) => !world.landUse[i] && !world.civOwner[i] && (world.height[i] >= seaOf(world) || DRY[i]) && world.water[i] < 0.3 && world.vegetation[i] > 0.45;

/**
 * Grow a park a little way into the wild land round it: a National Forest by whole survey sections,
 * as it was laid out; any other by a couple of cells. Never over another park. Returns the cells
 * gained, 0 if there was nowhere to go.
 */
export function growPark(world, site) {
  if (!site.points || site.points.length < 3 || site.kind === 'shore' || conservedRoom(world) < 40) return 0; // (or parks hold all the land they may)
  const N = world.N, n = N * N, before = parkCells(world, site), M = new Uint8Array(n);
  for (const i of before) M[i] = 1;
  const others = new Uint8Array(n);
  for (const p of world.parkSites || []) if (p !== site && (p.kind === 'national') === (site.kind === 'national')) for (const i of parkCells(world, p)) others[i] = 1;
  const ok = (i) => !M[i] && !others[i] && wild(world, i);
  if (site.kind === 'national') {
    const S = Math.max(6, Math.round(N / 32)), G = Math.ceil(N / S), cand = [];
    for (let gz = 0; gz < G; gz++) for (let gx = 0; gx < G; gx++) {
      let free = 0, inn = 0, all = 0;
      for (let z = gz * S; z < Math.min(N, gz * S + S); z++) for (let x = gx * S; x < Math.min(N, gx * S + S); x++) { const i = z * N + x; all++; if (M[i]) inn++; else if (ok(i)) free++; }
      if (inn > all * 0.6 || free < all * 0.45) continue;
      let touch = 0;
      for (let k = 0; k < S; k++) for (const [x, z] of [[gx * S - 1, gz * S + k], [gx * S + S, gz * S + k], [gx * S + k, gz * S - 1], [gx * S + k, gz * S + S]]) if (x >= 0 && z >= 0 && x < N && z < N && M[z * N + x]) touch++;
      if (touch >= S * 0.5) cand.push([touch + (free / all) * S, gx, gz]);
    }
    cand.sort((a, b) => b[0] - a[0]);
    for (const [, gx, gz] of cand.slice(0, 3)) for (let z = gz * S; z < Math.min(N, gz * S + S); z++) for (let x = gx * S; x < Math.min(N, gx * S + S); x++) if (ok(z * N + x)) M[z * N + x] = 1;
    const pts = cand.length ? simplifyOutline(traceOutline(world, M), 1.1) : null;
    if (!pts) return 0;
    const old = site.points;
    site.points = pts;
    if (parkCells(world, site).length <= before.length) { site.points = old; return 0; }
  } else {
    // (its sides moved out by up to two cells where there's wild land, and the boundary drawn afresh)
    const old = site.points;
    let edge = before;
    for (let k = 0; k < 2; k++) {
      const next = [];
      for (const i of edge) { const x = i % N; for (const j of [x > 1 ? i - 1 : -1, x < N - 2 ? i + 1 : -1, i - N, i + N]) if (j >= N && j < n - N && ok(j)) { M[j] = 1; next.push(j); } }
      edge = next;
    }
    site.points = simplifyOutline(traceOutline(world, M), 1.1, 16) || old;
    if (parkCells(world, site).length <= before.length) { site.points = old; return 0; }
  }
  const gain = parkCells(world, site).length - before.length;
  site.full = Math.max(site.full || 0, before.length + gain);
  if (gain) changed(world, site);
  return gain;
}

const gapTo = (site, t) => (inPark(site, t.x, t.z) ? 0 : Math.max(0, Math.hypot(site.x - t.x, site.z - t.z) - site.r));

/** The town nearest a park (within its reach), or null. */
export function parkBuyer(world, site) {
  let best = null, bd = NEAR;
  for (const t of world.towns || []) { const d = gapTo(site, t); if (d < bd) { bd = d; best = t; } }
  return best;
}

/** Each civilization step: towns in need ease or buy into the parks near them; the others grow. */
export function parkDealsStep(world) {
  // (the cap on conserved land holds whether or not towns may deal in parks)
  if ((world.parkSites || []).length) { const room = conservedRoom(world); if (room < -30) releaseLand(world, Math.min(120, Math.ceil(-room))); }
  if (civParams.parkDeals === false || !world.parkSites || !world.parkSites.length) return;
  const towns = world.towns || [];
  for (const t of towns) {
    if (t.dealRest > 0) { t.dealRest--; continue; }
    const wood = t.woodShort > 40, land = t.landShort > 20;
    if (!wood && !land) continue;
    const near = world.parkSites.filter((p) => !p.locked && p.kind !== 'shore' && gapTo(p, t) < NEAR).sort((a, b) => (b.kind === 'national') - (a.kind === 'national') || gapTo(a, t) - gapTo(b, t));
    if (!near.length) { t.dealRest = 30; continue; }
    if (wood) {
      // (first the rule is lifted; only if that isn't enough is land sold)
      const s = near.find((p) => p.restrict && p.restrict.timber && !p.eased);
      if (s && !near.some((p) => p.eased)) {
        s.eased = true;
        changed(world, s, { timber: false });
        logPopEvent(world, t, `short of timber: plantations allowed in ${s.name}`);
        t.dealRest = 60;
        continue;
      }
    }
    for (const s of near) if (typeof sellPark(world, s, t, land ? 'fields' : 'timber') === 'number') break;
    t.dealRest = 80;
  }
  for (const s of world.parkSites) {
    if (s.locked || s.kind === 'shore') continue; // (a Shore Reserve stays the strip it is: sim/estates.js)
    const need = towns.some((t) => (t.woodShort > 0 || t.landShort > 10) && gapTo(s, t) < NEAR);
    if (need) { s.calm = 0; continue; }
    s.calm = (s.calm || 0) + 1;
    if (s.eased && s.calm > 60) { s.eased = false; changed(world, s, { timber: true }); }
    // (up to half as big again as it was first made)
    s.first ||= parkCells(world, s).length;
    if (s.calm > 90 && Math.random() < 0.006 && (s.full || s.first) < s.first * 1.5) growPark(world, s);
  }
}
