// Event visuals: eruption plumes (ash clouds or lava fountains) with a glow light at the vent,
// fault traces drawn on the ground, and earthquake camera shake.

import * as THREE from 'three';
import { intensityAt } from '../sim/weather.js';
import { windNow } from '../sim/wind.js';

/** The wind's direction today (the prevailing wind, veered by the day's weather: sim/wind.js). */
const windAngleNow = (cp) => (cp ? cp.windAngle : 20) + windNow.veer;

const MAX_PARTICLES = 4000; // wildfire smoke

let dot = null;
/** A soft round sprite (white, fading to transparent at the edge) so particles look like puffs, not squares. */
function hash(v) { const s = Math.sin(v * 12.9898) * 43758.5453; return s - Math.floor(s); }
/** A repeatable random point inside a disc of radius r. */
function disc(seed, r) {
  const a = hash(seed) * Math.PI * 2, d = Math.sqrt(hash(seed + 0.37)) * r;
  return [Math.cos(a) * d, Math.sin(a) * d];
}
function clampCell(v, N) { return Math.min(N - 1, Math.max(0, Math.round(v))); }

let puff = null;
/** A lumpy, billowing puff (several overlapping blobs) for ash clouds. */
function puffDot() {
  if (puff) return puff;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const blob = (x, y, r, a) => {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(255,255,255,${a})`);
    grad.addColorStop(0.6, `rgba(255,255,255,${a * 0.55})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  };
  blob(64, 70, 50, 0.9); blob(44, 56, 30, 0.7); blob(86, 52, 32, 0.7); blob(62, 38, 28, 0.6); blob(36, 84, 24, 0.5); blob(92, 84, 26, 0.5);
  puff = new THREE.CanvasTexture(c);
  return puff;
}

/** The mushroom cloud's billows: each with its place on the stem or round the cap. */
function mushLayer(scene, n, size) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3).fill(-9999), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.4), 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  const points = new THREE.Points(geo, new THREE.PointsMaterial({ map: puffDot(), alphaTest: 0.02, vertexColors: true, size, sizeAttenuation: true, transparent: true, opacity: 0.5, depthWrite: false }));
  points.renderOrder = 3; points.visible = false;
  scene.add(points);
  const th = new Float32Array(n), ph = new Float32Array(n), u = new Float32Array(n), kind = new Uint8Array(n);
  // (kind 0: the stem; 1: the rolling ring of the cap; 2: billows heaped on top of the cap)
  const jr = new Float32Array(n), jy = new Float32Array(n), v = new Float32Array(n);
  for (let q = 0; q < n; q++) {
    kind[q] = q % 4 === 0 ? 0 : q % 5 === 0 ? 2 : 1;
    th[q] = Math.random() * 6.283; ph[q] = Math.random() * 6.283; u[q] = Math.random(); v[q] = Math.random();
    jr[q] = (Math.random() - 0.5) * 2; jy[q] = (Math.random() - 0.5) * 2;
  }
  // (no two alike: the cap bulges out one way and in another, rides higher on one side, and the
  // whole cloud leans; the stem meanders)
  const harm = () => { const t = []; for (let k = 1; k <= 5; k++) t.push([k, (0.34 / Math.sqrt(k)) * (0.4 + Math.random()), Math.random() * 6.283]); return (a) => t.reduce((s, [k, am, p]) => s + am * Math.sin(k * a + p), 0); };
  const leanA = Math.random() * 6.283;
  return { points, n, th, ph, u, v, kind, jr, jy, lump: harm(), tilt: harm(), meander: Math.random() * 6.283, lean: [Math.cos(leanA), Math.sin(leanA)], grow: 0, fade: 1, roll: 0, spread: 0, dx: 0, dz: 0 };
}

/** Shockwave rings (white, thin, spreading over the ground), hidden until the eruption opens. */
function shockRings(scene, n) {
  const out = [];
  for (let q = 0; q < n; q++) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 120), new THREE.MeshBasicMaterial({ color: 0xf4f6ff, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 4;
    scene.add(m); out.push(m);
  }
  return out;
}

/** A lightning bolt: a jagged line, shown for a flash. */
function boltLine(scene) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 3), 3));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xeef3ff, transparent: true, opacity: 0.95 }));
  line.visible = false; line.renderOrder = 5;
  scene.add(line);
  return line;
}

/** Fine falling ash grains (sharp little dots, dark grey). */
function fallLayer(scene, n, size) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3).fill(-9999), 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  const points = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x3a3632, size, sizeAttenuation: true, transparent: true, opacity: 0.7, depthWrite: false }));
  points.renderOrder = 2;
  scene.add(points);
  return { points, n, next: 0, spawn: 0, life: new Float32Array(n), vel: new Float32Array(n * 3) };
}

function softDot() {
  if (dot) return dot;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  dot = new THREE.CanvasTexture(c);
  return dot;
}

// (marks the opening burst's particles in the column layer, apart from the umbrella's)
const BURST = -1e9;
/** Whether a point in the scene lies beyond the map's edge. */
function offMap(r, w, x, z) {
  const g = r.toGrid({ x, z });
  return g.x < 0 || g.z < 0 || g.x > w.N - 1 || g.z > w.N - 1;
}

export class Effects {
  /** @param {THREE.Scene} scene  @param {import('../core/world.js').World} world  @param {object} renderer TerrainRenderer */
  constructor(scene, world, renderer) {
    this.scene = scene;
    this.world = world;
    this.renderer = renderer;
    this.plumes = new Map();     // eruption event → plume
    this.faultGroup = new THREE.Group();
    scene.add(this.faultGroup);
    this.faultCount = -1;
    this.frame = 0;
    this.shake = new THREE.Vector3();
    this.smoke = this.makeSmoke();
    this.steam = this.makeSteam();
    // Volcanic bombs in flight (sim/volcanism.js): glowing blocks on their arcs
    {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(400 * 3).fill(-9999), 3));
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
      this.bombs = new THREE.Points(geo, new THREE.PointsMaterial({ map: softDot(), alphaTest: 0.05, color: 0xff7a30, size: 1.8, sizeAttenuation: true, transparent: true, depthWrite: false }));
      this.scene.add(this.bombs);
    }
    this.flowCloud = this.makeFlowCloud(0x8f857a);
    this.dustCloud = this.makeFlowCloud(0x9a7f60); // landslide debris dust
    this.clouds = this.makeClouds();
    this.fog = this.makeLayer(1200, 0xe6eaee, 10, 0.22);   // valley fog: low, flat, faint
    this.cirrus = this.makeLayer(500, 0xffffff, 40, 0.12); // high, thin wisps above everything
    this.stormCloud = this.makeLayer(3000, 0x7d858f, 34, 0.3); // dark storm cloud decks
    this.rain = this.makeLayer(6000, 0xa9c0da, 0.7, 0.55);       // falling rain
    this.snowfall = this.makeLayer(6000, 0xffffff, 1.1, 0.9);    // falling snow
    this.thunderCloud = this.makeLayer(1200, 0x575d66, 28, 0.32);
    this.snowCloud = this.makeLayer(4000, 0xdde3ea, 32, 0.38); // pale, soft snowstorm clouds
    this.deck = this.makeLayer(1400, 0xb9c0c8, 42, 0.0);      // the fall/winter overcast deck
    this.overcast = 0; // towering dark thunderheads
    this.time = 0;
    // Lightning bolts: jagged line segments, plus a flash of light
    const BOLTS = 12, SEG = 14;
    const bgeo = new THREE.BufferGeometry();
    bgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BOLTS * SEG * 2 * 3), 3));
    bgeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.bolts = new THREE.LineSegments(bgeo, new THREE.LineBasicMaterial({ color: 0xf2f4ff, transparent: true, opacity: 0.95 }));
    this.bolts.frustumCulled = false;
    this.boltCap = { BOLTS, SEG };
    scene.add(this.bolts);
    this.flash = new THREE.PointLight(0xdfe6ff, 0, 160, 1.2);
    scene.add(this.flash);
  }

  /** Lightning: a jagged bolt from the cloud base to the ground for a moment, and a flash. */
  updateLightning(dt) {
    const w = this.world, strikes = w.strikes || [];
    // Bolts flash in real time (also while paused), then are forgotten
    for (let k = strikes.length - 1; k >= 0; k--) if ((strikes[k].age += dt) > 1) strikes.splice(k, 1);
    const { BOLTS, SEG } = this.boltCap;
    const pos = this.bolts.geometry.attributes.position;
    let k = 0, flash = 0;
    for (const st of strikes) {
      if (st.age > 0.6 || k >= BOLTS) continue;
      // Flickers: on, off, on again
      if (st.age > 0.2 && st.age < 0.32) continue;
      const i = st.z * w.N + st.x;
      const ground = w.height[i], top = Math.max(st.top, ground + 6);
      let px = st.x, pz = st.z, py = top;
      for (let s = 0; s < SEG; s++) {
        const t = (s + 1) / SEG;
        const nx = s === SEG - 1 ? st.x : st.x + (hash(st.seed + s * 3.1) - 0.5) * 3 * (1 - t);
        const nz = s === SEG - 1 ? st.z : st.z + (hash(st.seed + s * 7.7) - 0.5) * 3 * (1 - t);
        const ny = top + (ground - top) * t;
        const a = this.renderer.toWorld(px, pz, py), b = this.renderer.toWorld(nx, nz, ny);
        const o = (k * SEG + s) * 6;
        pos.array[o] = a.x; pos.array[o + 1] = a.y; pos.array[o + 2] = a.z;
        pos.array[o + 3] = b.x; pos.array[o + 4] = b.y; pos.array[o + 5] = b.z;
        px = nx; pz = nz; py = ny;
      }
      if (flash === 0) {
        const c = this.renderer.toWorld(st.x, st.z, (top + ground) / 2);
        this.flash.position.copy(c);
      }
      flash = Math.max(flash, 1 - st.age / 0.6);
      k++;
    }
    for (let j = k * SEG * 6; j < pos.array.length; j++) pos.array[j] = 0;
    pos.needsUpdate = true;
    this.bolts.visible = k > 0;
    this.flash.intensity = flash * 2500;
  }

  /** A grey stratus deck over the whole map in the wet season, drifting with the wind. */
  updateDeck(dt) {
    const d = this.deck, w = this.world, N = w.N;
    const target = this.overcast * 0.2;
    d.points.material.opacity += (target - d.points.material.opacity) * Math.min(1, dt * 0.5);
    d.points.visible = this.renderer.cloudsOn && d.points.material.opacity > 0.01;
    if (!d.points.visible) return;
    const pos = d.points.geometry.attributes.position;
    if (!d.ready || d.N !== N) {
      // Deck height: well above most of the land, the peaks poking up into it
      let hi = 0;
      for (let i = 0; i < N * N; i += 97) hi = Math.max(hi, w.height[i]);
      for (let j = 0; j < d.M; j++) {
        d.anchor[j * 3] = Math.random() * N * 1.2 - N * 0.1;
        d.anchor[j * 3 + 1] = hi * 0.85 + 8 + Math.random() * 5;
        d.anchor[j * 3 + 2] = Math.random() * N * 1.2 - N * 0.1;
      }
      d.ready = true; d.N = N; d.drift = 0;
    }
    const a = (windAngleNow(this.climateParams) * Math.PI) / 180;
    d.drift += dt * 2; d.ox = (d.ox || 0) + Math.cos(a) * dt * 2 * windNow.factor; d.oz = (d.oz || 0) + Math.sin(a) * dt * 2 * windNow.factor;
    const span = N * 1.2;
    for (let j = 0; j < d.M; j++) {
      // Wrap around so the deck flows on endlessly
      const x = ((d.anchor[j * 3] + d.ox + N * 0.1) % span + span) % span - N * 0.1;
      const z = ((d.anchor[j * 3 + 2] + d.oz + N * 0.1) % span + span) % span - N * 0.1;
      const p = this.renderer.toWorld(x, z, d.anchor[j * 3 + 1]);
      pos.setXYZ(j, p.x, p.y, p.z);
    }
    pos.needsUpdate = true;
  }

  /** Storms (sim/weather.js): a dark cloud deck over each, with rain or snow falling beneath it. */
  updateStorms(dt) {
    const w = this.world, show = this.renderer.cloudsOn;
    this.time += dt;
    this.updateLightning(dt);
    const layers = [this.stormCloud, this.thunderCloud, this.snowCloud, this.rain, this.snowfall];
    for (const l of layers) l.points.visible = show;
    const storms = w.storms || [];
    if (!show) return;
    const N = w.N, t = this.time;
    const cp = this.stormCloud.points.geometry.attributes.position;
    const tp = this.thunderCloud.points.geometry.attributes.position;
    const sp2 = this.snowCloud.points.geometry.attributes.position;
    let kt = 0, ks2 = 0;
    const rp = this.rain.points.geometry.attributes.position;
    const sp = this.snowfall.points.geometry.attributes.position;
    let kc = 0, kr = 0, ks = 0;
    // Share the particles out so a dozen storms all get clouds and rain
    const share = Math.max(1, storms.length);
    const per = Math.floor(Math.min(this.stormCloud.M / 4, 3600 / share)), drops = Math.floor(Math.min(this.rain.M / 4, 5400 / share));
    for (const st of storms) {
      const amount = Math.min(1, st.strength / 0.8);
      const ci = clampCell(st.x, N) + clampCell(st.z, N) * N;
      const base = w.cloudBase ? Math.max(w.cloudBase[ci], w.height[ci] + 4) + 3 : w.height[ci] + 10;
      const nPuff = Math.floor(per * amount);
      for (let j = 0; j < nPuff; j++) {
        // Puffs sit over the storm's rain cells, so the cloud is as ragged as the rain
        const l = st.lobes[j % st.lobes.length];
        const [ox, oz] = disc(st.seed + j * 7.13, l.r * 0.9);
        const tall = st.thunder ? hash(st.seed + j * 2.3) * 12 : hash(st.seed + j * 3.7) * 3;
        const p = this.renderer.toWorld(st.x + l.ox + ox, st.z + l.oz + oz, base + tall);
        // Dark thunderheads, pale snowstorms, grey rain clouds
        if (st.thunder) { if (kt < this.thunderCloud.M) tp.setXYZ(kt++, p.x, p.y, p.z); }
        else if (st.snow > 0.5) { if (ks2 < this.snowCloud.M) sp2.setXYZ(ks2++, p.x, p.y, p.z); }
        else if (kc < this.stormCloud.M) cp.setXYZ(kc++, p.x, p.y, p.z);
      }
      const nDrop = Math.floor(drops * amount);
      for (let j = 0; j < nDrop; j++) {
        const [ox, oz] = disc(st.seed + 500 + j * 5.31, st.r * 1.2);
        const x = st.x + ox, z = st.z + oz;
        if (x < 0 || z < 0 || x > N - 1 || z > N - 1) continue;
        if (hash(st.seed + j * 4.3) > intensityAt(st, x, z)) continue; // only where it is raining
        const i = clampCell(x, N) + clampCell(z, N) * N;
        const ground = w.height[i] + w.water[i];
        const top = Math.max(base, ground + 2);
        // Virga: a dry storm's rain evaporates partway down and never reaches the ground
        const range = (top - ground) * (st.dry ? 0.45 : 1);
        const isSnow = hash(st.seed + j * 1.91) < st.snow;
        const fall = isSnow ? 3 : 22;
        const y = top - ((t * fall + hash(st.seed + j * 9.7) * range) % range);
        // Snow drifts sideways as it falls
        const sway = isSnow ? Math.sin(t * 1.3 + j) * 0.6 : 0;
        const p = this.renderer.toWorld(x + sway, z, y);
        if (isSnow) { if (ks < this.snowfall.M) sp.setXYZ(ks++, p.x, p.y, p.z); }
        else if (kr < this.rain.M) rp.setXYZ(kr++, p.x, p.y, p.z);
      }
    }
    for (let j = kc; j < this.stormCloud.M; j++) cp.setXYZ(j, 0, -9999, 0);
    for (let j = kt; j < this.thunderCloud.M; j++) tp.setXYZ(j, 0, -9999, 0);
    for (let j = ks2; j < this.snowCloud.M; j++) sp2.setXYZ(j, 0, -9999, 0);
    tp.needsUpdate = true; sp2.needsUpdate = true;
    for (let j = kr; j < this.rain.M; j++) rp.setXYZ(j, 0, -9999, 0);
    for (let j = ks; j < this.snowfall.M; j++) sp.setXYZ(j, 0, -9999, 0);
    cp.needsUpdate = rp.needsUpdate = sp.needsUpdate = true;
  }

  /** Weather clouds: soft puffs over places where moist air is being lifted and dropping its water. */
  makeClouds() {
    const M = 1400;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(M * 3).fill(-9999), 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ map: softDot(), alphaTest: 0.01,
      color: 0xf4f6fa, size: 24, sizeAttenuation: true, transparent: true, opacity: 0.35, depthWrite: false,
    }));
    this.scene.add(points);
    return { points, M, anchor: new Float32Array(M * 3), drift: 0, refresh: 0 };
  }

  updateClouds(dt) {
    const c = this.clouds, w = this.world;
    c.points.visible = this.renderer.cloudsOn;
    if (!c.points.visible || !w.cloud) return;
    const pos = c.points.geometry.attributes.position;
    // Re-seed the puffs every couple of seconds from where clouds are forming now
    c.refresh -= dt;
    if (c.refresh <= 0) {
      c.refresh = 2;
      const N = w.N;
      let k = 0;
      for (let tries = 0; tries < c.M * 6 && k < c.M; tries++) {
        const i = (Math.random() * N * N) | 0;
        if (Math.random() > w.cloud[i] * 1.4) continue;
        const x = i % N, z = (i / N) | 0;
        // At the cloud base (low in humid air, higher in drier air), billowing a little above it
        const base = w.cloudBase ? w.cloudBase[i] : w.height[i] + 6;
        const p = this.renderer.toWorld(x + Math.random() - 0.5, z + Math.random() - 0.5, base + Math.random() * 4);
        c.anchor[k * 3] = p.x; c.anchor[k * 3 + 1] = p.y; c.anchor[k * 3 + 2] = p.z;
        k++;
      }
      for (let j = k; j < c.M; j++) c.anchor[j * 3 + 1] = -9999;
      // (the drift starts again from where the clouds are now: it used to run on and on, so the
      // puffs were drawn farther and farther downwind of the clouds they belong to, until they hung
      // off the map's edges and stayed there)
      c.drift = 0; c.ox = 0; c.oz = 0;
    }
    // Drift gently downwind
    c.drift += dt;
    const { climateParams } = this;
    const a = (windAngleNow(climateParams) * Math.PI) / 180;
    c.ox = (c.ox || 0) + Math.cos(a) * dt * 1.5 * windNow.factor; c.oz = (c.oz || 0) + Math.sin(a) * dt * 1.5 * windNow.factor;
    const dx = c.ox, dz = c.oz;
    for (let j = 0; j < c.M; j++) pos.setXYZ(j, c.anchor[j * 3] + dx, c.anchor[j * 3 + 1], c.anchor[j * 3 + 2] + dz);
    pos.needsUpdate = true;
  }

  /** A plain sprite layer (used for fog and high cloud). */
  makeLayer(M, color, size, opacity) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(M * 3).fill(-9999), 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    const points = new THREE.Points(geo, new THREE.PointsMaterial({
      map: softDot(), alphaTest: 0.01, color, size, sizeAttenuation: true, transparent: true, opacity, depthWrite: false,
    }));
    this.scene.add(points);
    return { points, M, anchor: new Float32Array(M * 3), drift: 0, refresh: 0 };
  }

  /** Fog pooled in damp, cool valley bottoms, hugging the ground. */
  updateFog(dt) {
    const f = this.fog, w = this.world;
    f.points.visible = this.renderer.cloudsOn;
    if (!f.points.visible || !w.fog) return;
    const pos = f.points.geometry.attributes.position;
    f.refresh -= dt;
    if (f.refresh <= 0) {
      f.refresh = 3;
      const N = w.N;
      let k = 0;
      for (let tries = 0; tries < f.M * 6 && k < f.M; tries++) {
        const i = (Math.random() * N * N) | 0;
        if (Math.random() > w.fog[i]) continue;
        const x = i % N, z = (i / N) | 0;
        const p = this.renderer.toWorld(x + Math.random() - 0.5, z + Math.random() - 0.5, w.height[i] + w.water[i] + 0.8 + Math.random() * 1.5);
        f.anchor[k * 3] = p.x; f.anchor[k * 3 + 1] = p.y; f.anchor[k * 3 + 2] = p.z;
        k++;
      }
      for (let j = k; j < f.M; j++) f.anchor[j * 3 + 1] = -9999;
    }
    for (let j = 0; j < f.M; j++) pos.setXYZ(j, f.anchor[j * 3], f.anchor[j * 3 + 1], f.anchor[j * 3 + 2]);
    pos.needsUpdate = true;
  }

  /** High, thin cloud far above the terrain, drifting faster than the low cloud. */
  updateCirrus(dt) {
    const c = this.cirrus, w = this.world;
    c.points.visible = this.renderer.cloudsOn;
    if (!c.points.visible) return;
    const pos = c.points.geometry.attributes.position;
    const N = w.N, half = N / 2;
    if (c.top === undefined || (c.refresh -= dt) <= 0) {
      c.refresh = 10;
      let top = 0;
      for (let i = 0; i < N * N; i += 7) if (w.height[i] > top) top = w.height[i];
      c.top = top + 25;
      // Streaks: a few long bands of puffs
      let k = 0;
      while (k < c.M) {
        const sx = (Math.random() - 0.5) * N * 1.2, sz = (Math.random() - 0.5) * N * 1.2;
        const len = 20 + Math.random() * 40, ang = Math.random() * 0.5;
        for (let s = 0; s < 25 && k < c.M; s++, k++) {
          const t = s / 25;
          c.anchor[k * 3] = sx + Math.cos(ang) * len * t + (Math.random() - 0.5) * 4;
          c.anchor[k * 3 + 1] = c.top + Math.random() * 3;
          c.anchor[k * 3 + 2] = sz + Math.sin(ang) * len * t + (Math.random() - 0.5) * 4;
        }
      }
    }
    c.drift += dt;
    const a = (windAngleNow(this.climateParams) * Math.PI) / 180;
    c.ox = (c.ox || 0) + Math.cos(a) * dt * 4 * windNow.factor; c.oz = (c.oz || 0) + Math.sin(a) * dt * 4 * windNow.factor;
    for (let j = 0; j < c.M; j++) {
      // Wrap around so the layer keeps covering the map as it drifts
      let x = c.anchor[j * 3] + c.ox, z = c.anchor[j * 3 + 2] + c.oz;
      x = ((x + half * 1.2) % (N * 1.2) + N * 1.2) % (N * 1.2) - half * 1.2;
      z = ((z + half * 1.2) % (N * 1.2) + N * 1.2) % (N * 1.2) - half * 1.2;
      pos.setXYZ(j, x, c.anchor[j * 3 + 1], z);
    }
    pos.needsUpdate = true;
  }

  /** Billowing grey-brown clouds riding on each pyroclastic flow, hugging the ground. */
  makeFlowCloud(color) {
    const M = 2000;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(M * 3).fill(-9999), 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ map: softDot(), alphaTest: 0.01,
      color, size: 7, sizeAttenuation: true, transparent: true, opacity: 0.6, depthWrite: false,
    }));
    this.scene.add(points);
    return { points, M, life: new Float32Array(M), vel: new Float32Array(M * 3), next: 0 };
  }

  /** Advance a ground-hugging cloud fed by a list of moving parcels (pyroclastic flows or debris). */
  updateFlowCloud(c, parcels, dt) {
    const w = this.world;
    const pos = c.points.geometry.attributes.position;
    for (const f of parcels) {
      const n = Math.ceil(2 + f.mass * 3);
      for (let s = 0; s < n; s++) {
        const k = c.next; c.next = (c.next + 1) % c.M;
        const x = f.x + (Math.random() - 0.5) * 3, z = f.z + (Math.random() - 0.5) * 3;
        const p = this.renderer.toWorld(x, z, w.sampleHeight(x, z) + 0.5 + Math.random() * 2);
        pos.setXYZ(k, p.x, p.y, p.z);
        // The cloud lags the dense current and boils upward
        c.vel[k * 3] = f.vx * 0.35 + (Math.random() - 0.5) * 2;
        c.vel[k * 3 + 1] = 1.5 + Math.random() * 4;
        c.vel[k * 3 + 2] = f.vz * 0.35 + (Math.random() - 0.5) * 2;
        c.life[k] = 1 + Math.random() * 1.5;
      }
    }
    for (let k = 0; k < c.M; k++) {
      if (c.life[k] <= 0) continue;
      c.life[k] -= dt;
      if (c.life[k] <= 0) { pos.setY(k, -9999); continue; }
      c.vel[k * 3] *= 1 - dt; c.vel[k * 3 + 2] *= 1 - dt;
      pos.setXYZ(k, pos.getX(k) + c.vel[k * 3] * dt, pos.getY(k) + c.vel[k * 3 + 1] * dt, pos.getZ(k) + c.vel[k * 3 + 2] * dt);
    }
    pos.needsUpdate = true;
  }

  /** One shared particle system for wildfire smoke, fed from random burning cells. */
  makeSmoke() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 3).fill(-9999), 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ map: softDot(), alphaTest: 0.01,
      color: 0x3a3632, size: 8, sizeAttenuation: true, transparent: true, opacity: 0.45, depthWrite: false,
    }));
    this.scene.add(points);
    // Smog: a low, long-lived brown haze that spreads downwind from big fires
    const SM = 3000;
    const sgeo = new THREE.BufferGeometry();
    sgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SM * 3).fill(-9999), 3));
    sgeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    const smog = new THREE.Points(sgeo, new THREE.PointsMaterial({ map: softDot(), alphaTest: 0.01,
      color: 0x8f7d68, size: 34, sizeAttenuation: true, transparent: true, opacity: 0.22, depthWrite: false,
    }));
    this.scene.add(smog);
    return {
      points, life: new Float32Array(MAX_PARTICLES), vel: new Float32Array(MAX_PARTICLES * 3), next: 0, spawn: 0,
      smog, sM: SM, sLife: new Float32Array(SM), sVel: new Float32Array(SM * 2), sNext: 0, sSpawn: 0,
    };
  }

  updateSmoke(dt) {
    const s = this.smoke, w = this.world, cells = w.fireCells;
    // (the Land use overlay is a clear view: no smoke over it)
    s.points.visible = this.renderer.colorMode !== 'landuse';
    const pos = s.points.geometry.attributes.position;
    const a = (windAngleNow(this.climateParams) * Math.PI) / 180;
    const wx = Math.cos(a), wz = Math.sin(a);
    // Wildfires pour out smoke: dense columns that rise, then bend over and spread downwind
    if (cells.length) {
      s.spawn += dt * Math.min(1500, 60 + cells.length * 6);
      while (s.spawn >= 1) {
        s.spawn--;
        const i = cells[(Math.random() * cells.length) | 0];
        const x = i % w.N, z = (i / w.N) | 0;
        const p = this.renderer.toWorld(x + Math.random() - 0.5, z + Math.random() - 0.5, w.height[i] + 1.5);
        const k = s.next; s.next = (s.next + 1) % MAX_PARTICLES;
        pos.setXYZ(k, p.x, p.y, p.z);
        s.vel[k * 3] = (Math.random() - 0.5) * 2; s.vel[k * 3 + 1] = 5 + Math.random() * 7; s.vel[k * 3 + 2] = (Math.random() - 0.5) * 2;
        s.life[k] = 5 + Math.random() * 6;
      }
      // …and feed the smog haze
      s.sSpawn += dt * Math.min(120, 6 + cells.length * 0.4);
    }
    for (let k = 0; k < MAX_PARTICLES; k++) {
      if (s.life[k] <= 0) continue;
      s.life[k] -= dt;
      if (s.life[k] <= 0) { pos.setY(k, -9999); continue; }
      // Rising smoke slows, spreads and is carried off downwind
      s.vel[k * 3] += 3 * wx * dt; s.vel[k * 3 + 2] += 3 * wz * dt;
      s.vel[k * 3 + 1] *= 1 - 0.25 * dt;
      pos.setXYZ(k, pos.getX(k) + s.vel[k * 3] * dt, pos.getY(k) + s.vel[k * 3 + 1] * dt, pos.getZ(k) + s.vel[k * 3 + 2] * dt);
    }
    pos.needsUpdate = true;

    // Smog: settles a little above the ground and drifts with the wind for a long time
    const sp = s.smog.geometry.attributes.position;
    while (s.sSpawn >= 1 && cells.length) {
      s.sSpawn--;
      const i = cells[(Math.random() * cells.length) | 0];
      const x = i % w.N + (Math.random() - 0.5) * 10, z = ((i / w.N) | 0) + (Math.random() - 0.5) * 10;
      const p = this.renderer.toWorld(x, z, w.height[i] + 6 + Math.random() * 10);
      const k = s.sNext; s.sNext = (s.sNext + 1) % s.sM;
      sp.setXYZ(k, p.x, p.y, p.z);
      s.sVel[k * 2] = wx * (1 + Math.random()) + (Math.random() - 0.5); s.sVel[k * 2 + 1] = wz * (1 + Math.random()) + (Math.random() - 0.5);
      s.sLife[k] = 30 + Math.random() * 40;
    }
    let live = 0;
    for (let k = 0; k < s.sM; k++) {
      if (s.sLife[k] <= 0) continue;
      s.sLife[k] -= dt;
      if (s.sLife[k] <= 0) { sp.setY(k, -9999); continue; }
      live++;
      sp.setXYZ(k, sp.getX(k) + s.sVel[k * 2] * dt, sp.getY(k), sp.getZ(k) + s.sVel[k * 2 + 1] * dt);
    }
    sp.needsUpdate = true;
    // How smoky the air is overall (the app tints the sky and dims the sun with it)
    this.smogLevel = Math.min(1, live / 900);
  }

  /** Steam from volcanic zones (sim/vzones.js): wisps off vents and springs, columns from geysers and steam blasts. */
  makeSteam() {
    const M = 2500, geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(M * 3).fill(-9999), 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ map: softDot(), alphaTest: 0.01, color: 0xf4f6f8, size: 3.2, sizeAttenuation: true, transparent: true, opacity: 0.55, depthWrite: false }));
    this.scene.add(points);
    return { points, M, life: new Float32Array(M), vel: new Float32Array(M * 3), next: 0, seen: null };
  }

  updateSteam(dt) {
    const s = this.steam, w = this.world, V = w.steamVents;
    s.points.visible = this.renderer.colorMode !== 'landuse';
    const pos = s.points.geometry.attributes.position, N = w.N;
    const a = (windAngleNow(this.climateParams) * Math.PI) / 180, wx = Math.cos(a) * windNow.factor, wz = Math.sin(a) * windNow.factor;
    const emit = (i, up, spread, life) => {
      const x = i % N + (Math.random() - 0.5) * spread, z = ((i / N) | 0) + (Math.random() - 0.5) * spread;
      const p = this.renderer.toWorld(x, z, Math.max(w.height[i] + (w.water[i] || 0), w.meanSea > -999 ? w.meanSea : -1e9) + 0.3); // (off the water's surface, the sea's included)
      const k = s.next; s.next = (s.next + 1) % s.M;
      pos.setXYZ(k, p.x, p.y, p.z);
      s.vel[k * 3] = (Math.random() - 0.5) * 0.6; s.vel[k * 3 + 1] = up * (0.7 + 0.6 * Math.random()); s.vel[k * 3 + 2] = (Math.random() - 0.5) * 0.6;
      s.life[k] = life * (0.7 + 0.6 * Math.random());
    };
    // (a steam eruption, sim/vzones.js: a white column roaring up for several seconds, no ash)
    const SC = w.steamColumns;
    if (SC && SC.length && dt > 0) {
      for (let q = SC.length - 1; q >= 0; q--) {
        const c = SC[q];
        c.t -= dt;
        const n = Math.round(dt * 90 * Math.min(1, c.t / 2 + 0.3));
        for (let e = 0; e < n; e++) emit(c.i, 10 + 6 * Math.random(), 1 + (c.size || 3) * 0.6, 3.5);
        if (c.t <= 0) SC.splice(q, 1);
      }
    }
    // (lava quenched under water, sim/volcanism.js: steam boiling up off the surface)
    const Q = w.quenchSteam;
    if (Q && Q.length) {
      for (let q = 0; q < Math.min(Q.length, 40); q++) emit(Q[(Math.random() * Q.length) | 0], 5, 2, 2.6);
      Q.length = 0;
    }
    if (V && V.length) {
      // (bursts once, when a new list arrives: geysers and blasts)
      if (V !== s.seen) {
        s.seen = V;
        for (const v of V) if (v.burst) { const n = v.burst === 3 ? 120 : v.burst === 2 ? 90 : 60; for (let q = 0; q < n; q++) emit(v.i, v.burst === 1 ? 9 : 6, v.burst === 2 ? 4 : 1.2, v.burst === 1 ? 2.2 : 3.2); }
      }
      // (wisps off the vents and springs, all the time)
      const puffs = dt * 60;
      for (let q = 0; q < puffs; q++) { const v = V[(Math.random() * V.length) | 0]; if (!v.burst) emit(v.i, 1.6 * (v.size || 0.6), 0.8, 2.5); }
    }
    for (let k = 0; k < s.M; k++) {
      if (s.life[k] <= 0) continue;
      s.life[k] -= dt;
      if (s.life[k] <= 0) { pos.setY(k, -9999); continue; }
      s.vel[k * 3] += wx * 1.2 * dt; s.vel[k * 3 + 2] += wz * 1.2 * dt; s.vel[k * 3 + 1] *= 1 - 0.6 * dt;
      pos.setXYZ(k, pos.getX(k) + s.vel[k * 3] * dt, pos.getY(k) + s.vel[k * 3 + 1] * dt, pos.getZ(k) + s.vel[k * 3 + 2] * dt);
    }
    pos.needsUpdate = true;
  }

  /**
   * `dt` moves the particles (clamped per frame, so nothing jumps across the map when a frame is
   * slow); `rdt` is the real time that passed, which is what the clouds' own clocks run on. The two
   * differ when the frame rate drops — and a big eruption is exactly what drops it, so without this
   * its ash would outlive it by minutes of real time while every other eruption cleared in seconds.
   * `lifeK` is how much faster a lifetime runs than the motion (1 when the frame rate is healthy).
   */
  update(dt, rdt = dt) {
    this.lifeK = dt > 0 ? Math.max(1, Math.min(8, rdt / dt)) : 1;
    this.frame++;
    {
      const B = this.world.bombs || [], pos = this.bombs.geometry.attributes.position;
      for (let k = 0; k < 400; k++) {
        if (k < B.length) { const p = this.renderer.toWorld(B[k].x, B[k].z, B[k].y); pos.setXYZ(k, p.x, p.y, p.z); }
        else if (pos.getY(k) !== -9999) pos.setXYZ(k, 0, -9999, 0);
      }
      pos.needsUpdate = true;
    }
    this.updatePlumes(dt);
    this.updateSteam(dt);
    this.updateSmoke(dt);
    this.updateFlowCloud(this.flowCloud, this.world.flows, dt);
    this.updateFlowCloud(this.dustCloud, this.world.debris, dt);
    this.updateClouds(dt);
    this.updateFog(dt);
    this.updateCirrus(dt);
    this.updateStorms(dt);
    this.updateDeck(dt);
    this.updateFaults();
  }

  updatePlumes(dt) {
    const w = this.world;
    for (const ev of w.events) {
      if (ev.kind === 'eruption' && !this.plumes.has(ev)) { const pl = this.makePlume(ev); if (pl.explosive) pl.cloud = this.makeAshCloud(ev); this.plumes.set(ev, pl); }
    }
    for (const [ev, p] of this.plumes) {
      const erupting = w.events.includes(ev);
      let alive = 0;
      const pos = p.points.geometry.attributes.position;
      // Spawn new particles while the eruption runs, more early on
      if (erupting) {
        p.spawn += dt * p.rate * (1 - 0.6 * ev.t / ev.duration);
        while (p.spawn >= 1) { p.spawn--; this.spawn(p, ev); }
      }
      for (let k = 0; k < MAX_PARTICLES; k++) {
        if (p.life[k] <= 0) continue;
        p.life[k] -= dt * this.lifeK;
        if (p.life[k] <= 0) { pos.setY(k, -9999); continue; }
        alive++;
        p.vel[k * 3 + 1] -= p.gravity * dt;
        // Ash spreads out and drifts downwind as it rises
        p.vel[k * 3] += p.drift[0] * dt; p.vel[k * 3 + 2] += p.drift[1] * dt;
        pos.setXYZ(k, pos.getX(k) + p.vel[k * 3] * dt, pos.getY(k) + p.vel[k * 3 + 1] * dt, pos.getZ(k) + p.vel[k * 3 + 2] * dt);
        if (p.fountain) {
          // (white-hot as it leaves the vent, orange at the top of its arc, darkening to red as it
          // falls back and cools)
          const t = 1 - p.life[k] / (p.maxLife[k] || 1), col = p.points.geometry.attributes.color;
          // (yellow-white → orange → deep red; squared, as the renderer's colours are linear)
          const r = t < 0.7 ? 1 : 1 - 1.2 * (t - 0.7), g = t < 0.25 ? 0.86 - 0.9 * t : Math.max(0.1, 0.64 - 0.75 * (t - 0.25)), b = t < 0.2 ? 0.42 - 1.6 * t : 0.06;
          col.setXYZ(k, r * r, g * g, b * b);
        }
      }
      pos.needsUpdate = true;
      if (p.fountain) p.points.geometry.attributes.color.needsUpdate = true;
      if (dt > 0) p.light.intensity = erupting ? p.glow * (0.85 + 0.3 * Math.random()) : Math.max(0, p.light.intensity - dt * p.glow); // (held still while paused)
      const cloudAlive = p.cloud ? this.updateAshCloud(p.cloud, ev, erupting, dt) : 0;
      if (!erupting && alive === 0 && cloudAlive === 0) {
        this.scene.remove(p.points, p.light);
        p.points.geometry.dispose();
        if (p.cloud) { for (const L of [...p.cloud.layers, p.cloud.fall, p.cloud.haze, p.cloud.mush].filter(Boolean)) { this.scene.remove(L.points); L.points.geometry.dispose(); } this.scene.remove(p.cloud.flash); for (const r of p.cloud.shock || []) this.scene.remove(r); if (p.cloud.bolt) this.scene.remove(p.cloud.bolt); }
        this.plumes.delete(ev);
      }
    }
  }

  /**
   * The ash cloud of an explosive eruption: a thick column of billowing ash rising to where it's no
   * lighter than the air around it (higher the bigger the eruption: VEI), then spreading out
   * sideways into a wide umbrella that drifts downwind, dark near the vent and paler aloft. It opens
   * with a ring of ash bursting out along the ground, and at VEI 4+ lightning flickers in it.
   */
  makeAshCloud(ev) {
    const vei = ev.vei || 3, k = Math.max(0.6, this.world.N / 256);
    const layer = (n, size, opacity) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3).fill(-9999), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.5), 3));
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
      const points = new THREE.Points(geo, new THREE.PointsMaterial({ map: puffDot(), alphaTest: 0.02, vertexColors: true, size, sizeAttenuation: true, transparent: true, opacity, depthWrite: false }));
      points.renderOrder = 3;
      this.scene.add(points);
      return { points, n, next: 0, spawn: 0, life: new Float32Array(n), vel: new Float32Array(n * 3), top: new Float32Array(n), up: new Uint8Array(n) };
    };
    // (a giant eruption, VEI 7–8, is in another league: twice the height, several times the ash)
    const giant = !!ev.giant, s = giant ? (vei >= 8 ? 3.2 : 2.6) : Math.min(1.8, 0.5 + (vei - 2) * 0.3);
    const flash = new THREE.PointLight(0xcfe0ff, 0, 160 * k, 1);
    this.scene.add(flash);
    const v = ev.vents[Math.floor(ev.vents.length / 2)];
    return {
      vei, s, k, v, flash, flashT: 0, burst: false, giant,
      top: (30 + 28 * vei) * k * (giant ? 1.8 : 1), // where the column stops rising and spreads
      // (thick: dense, heavy billows, the column and its umbrella near opaque; and a third layer, the
      // surge: the ground-hugging cloud of hot ash racing out at the sim's surge front)
      layers: [layer(Math.round(2600 * Math.min(s, 2.2)), 44 * s * k, 0.7), layer(Math.round(1700 * Math.min(s, 2.2)), 92 * s * k, 0.55), layer(Math.round(1800 * Math.min(s, 2.2)), 34 * s * k, 0.66)],
      shock: shockRings(this.scene, giant ? 2 : 1),
      bolt: boltLine(this.scene),
      // (the ash falling out of the cloud: fine dark grains drifting down to the ground)
      fall: fallLayer(this.scene, Math.round(3000 * Math.min(s, 2.2)), 1.6 * k),
      // (and after it, the ash that hangs low: a haze of big, soft, dark clouds lying over the land)
      haze: layer(Math.round(500 * Math.min(s, 2.2)), 120 * s * k, 0.3),
      hazeLeft: 0,
      // (VEI 4+: the mushroom cloud, a rolling cap over a stem, forming as the blast goes up and
      // slowly drifting apart afterwards)
      mush: vei >= 4 ? mushLayer(this.scene, Math.round(900 * Math.min(s, 2.2)), 70 * s * k) : null,
    };
  }

  updateAshCloud(c, ev, erupting, dt) {
    const w = this.world, base = this.renderer.toWorld(c.v.x, c.v.z, w.sampleHeight(c.v.x, c.v.z));
    const a = (windAngleNow(this.climateParams) * Math.PI) / 180, wx = Math.cos(a) * windNow.factor, wz = Math.sin(a) * windNow.factor;
    const active = erupting && ev.t < ev.duration * 0.55; // (the explosive phase)
    let alive = 0;
    c.layers.forEach((L, li) => {
      const pos = L.points.geometry.attributes.position, col = L.points.geometry.attributes.color;
      const emit = (x, y, z, vx, vy, vz, life, top, up) => {
        const q = L.next; L.next = (L.next + 1) % L.n;
        pos.setXYZ(q, x, y, z); L.vel[q * 3] = vx; L.vel[q * 3 + 1] = vy; L.vel[q * 3 + 2] = vz;
        L.life[q] = life; L.top[q] = top; L.up[q] = up;
        const g = 0.17 + Math.random() * 0.09; col.setXYZ(q, g * 1.06, g, g * 0.94);
      };
      // The opening blast: a ring of ash bursting out along the ground
      if (!c.burst && li === 0 && erupting) {
        for (let q = 0; q < Math.min(L.n * 0.3, 260 * c.s); q++) {
          const ang = Math.random() * 6.283, sp = (25 + Math.random() * 30) * c.s * c.k;
          emit(base.x, base.y + 2, base.z, Math.cos(ang) * sp, 2 + Math.random() * 4, Math.sin(ang) * sp, 6 + Math.random() * 5, BURST, 0);
        }
      }
      if (active && li < 2) {
        L.spawn += dt * (li === 0 ? 420 : 230) * c.s;
        while (L.spawn >= 1) {
          L.spawn--;
          emit(base.x + (Math.random() - 0.5) * 6 * c.k, base.y + 2, base.z + (Math.random() - 0.5) * 6 * c.k,
            (Math.random() - 0.5) * 20 * c.s, (40 + Math.random() * 32) * (0.6 + 0.4 * c.s) * c.k, (Math.random() - 0.5) * 20 * c.s,
            (15 + Math.random() * 17) * (c.giant ? 1.5 : 1), base.y + c.top * (0.8 + 0.35 * Math.random()), 1);
        }
      }
      for (let q = 0; q < L.n; q++) {
        if (L.life[q] <= 0) continue;
        L.life[q] -= dt * this.lifeK;
        if (L.life[q] <= 0) { pos.setY(q, -9999); continue; }
        alive++;
        let x = pos.getX(q), y = pos.getY(q), z = pos.getZ(q);
        const o = q * 3;
        if (L.up[q]) {
          // rising in the column (slowing as it nears its height), widening a little
          if (y < L.top[q]) {
            L.vel[o + 1] = Math.max(3, L.vel[o + 1] - 4 * dt);
            // (the column widens as it rises, churning: billows rolling out of it)
            const dx = x - base.x, dz = z - base.z, d = Math.hypot(dx, dz) || 1;
            L.vel[o] += ((dx / d) * 2.2 * c.s + (Math.random() - 0.5) * 26) * dt; L.vel[o + 2] += ((dz / d) * 2.2 * c.s + (Math.random() - 0.5) * 26) * dt;
          }
          else {
            // spreading out into the umbrella, away from the column
            L.up[q] = 0;
            const dx = x - base.x, dz = z - base.z, d = Math.hypot(dx, dz) || 1, sp = (12 + Math.random() * 15) * c.s * c.k * (c.giant ? 1.6 : 1);
            L.vel[o] = (dx / d) * sp; L.vel[o + 1] = (Math.random() - 0.4) * 2; L.vel[o + 2] = (dz / d) * sp;
          }
          // (paler as it climbs)
          const g = Math.min(0.5, 0.2 + 0.3 * Math.max(0, (y - base.y) / (L.top[q] - base.y + 1))) * (0.9 + 0.2 * ((q * 7919) % 13) / 13);
          col.setXYZ(q, g * 1.04, g, g * 0.96);
        } else if (li === 2) {
          // the surge's ash: still rolling outward, then lifting off as the hot ash rises (the
          // cloud that climbs off a pyroclastic surge), and carried off by the wind; never a wall
          L.vel[o] = L.vel[o] * (1 - 0.25 * dt) + wx * 6 * dt; L.vel[o + 2] = L.vel[o + 2] * (1 - 0.25 * dt) + wz * 6 * dt;
          L.vel[o + 1] = Math.min(14 * c.k, L.vel[o + 1] + 3.2 * c.k * dt);
          if (offMap(this.renderer, w, x, z)) L.life[q] -= 2 * dt;
        } else if (L.top[q] === BURST) {
          // the opening burst along the ground: slowing as it rolls out, then the hot ash lifting off
          // the ground and climbing away on the wind (it doesn't lie in a bank round the map)
          L.vel[o] = L.vel[o] * (1 - 0.5 * dt) + wx * 5 * dt; L.vel[o + 2] = L.vel[o + 2] * (1 - 0.5 * dt) + wz * 5 * dt;
          L.vel[o + 1] = Math.min(16 * c.k, L.vel[o + 1] + 4 * c.k * dt);
          if (offMap(this.renderer, w, x, z)) L.life[q] -= 2 * dt; // (gone faster once past the map's edge)
        } else {
          // the umbrella: slow down, drift downwind
          // (the umbrella keeps spreading out from the column, slowing only a little, and on with the wind)
          L.vel[o] = L.vel[o] * (1 - 0.08 * dt) + wx * 4 * dt; L.vel[o + 2] = L.vel[o + 2] * (1 - 0.08 * dt) + wz * 4 * dt;
          L.vel[o + 1] *= 1 - 0.5 * dt;
        }
        pos.setXYZ(q, x + L.vel[o] * dt, y + L.vel[o + 1] * dt, z + L.vel[o + 2] * dt);
      }
      pos.needsUpdate = true; col.needsUpdate = true;
    });
    c.burst = true;
    alive += this.updateAshFall(c, ev, erupting, dt, base, wx, wz);
    if (c.mush) alive += this.updateMushroom(c, ev, erupting, dt, base, wx, wz);
    // The surge: a wall of hot ash billowing along the ground at the sim's front (sim/volcanism.js
    // blastRing), so what the cloud reaches is what it has set alight, buried and flattened
    if (dt > 0 && ev.blastR > 0 && ev.blastFront > 0 && ev.blastFront < ev.blastR) { // (only while it's still racing out: then it lifts off and clears)
      const S = c.layers[2], spos = S.points.geometry.attributes.position, scol = S.points.geometry.attributes.color;
      const n = Math.round(Math.min(160, dt * 700 * Math.min(c.s, 2.2) * (0.6 + Math.min(1.6, ev.blastFront / 40))));
      const wob = ev.blastWob, v0 = c.v;
      for (let q = 0; q < n; q++) {
        let ang = Math.random() * 6.283;
        if (ev.blastDir !== undefined && Math.random() < 0.85) ang = ev.blastDir + (Math.random() - 0.5) * 2 * ev.blastHalf;
        const r = ev.blastFront * (wob ? wob(ang) : 1) - Math.random() * 4;
        const gx = v0.x + Math.cos(ang) * r, gz = v0.z + Math.sin(ang) * r;
        if (gx < 1 || gz < 1 || gx > w.N - 2 || gz > w.N - 2) continue;
        const p = this.renderer.toWorld(gx, gz, w.sampleHeight(gx, gz) + 1.5 + Math.random() * 5 * c.k);
        const kk = S.next; S.next = (S.next + 1) % S.n;
        spos.setXYZ(kk, p.x, p.y, p.z);
        S.vel[kk * 3] = Math.cos(ang) * (8 + 10 * Math.random()) * c.k; S.vel[kk * 3 + 1] = 1 + 3 * Math.random(); S.vel[kk * 3 + 2] = Math.sin(ang) * (8 + 10 * Math.random()) * c.k;
        S.life[kk] = 3.2 + 2.6 * Math.random(); S.up[kk] = 0;
        const g = 0.2 + Math.random() * 0.12; scol.setXYZ(kk, g * 1.1, g, g * 0.9); // (dark, hot ash)
      }
      spos.needsUpdate = true; scol.needsUpdate = true;
    }
    // The opening: a blinding flash, and a shockwave racing out across the ground ahead of it all
    if (!c.opened && erupting) {
      c.opened = true; c.shockT = 0;
      c.flash.position.set(base.x, base.y + 12 * c.k, base.z); c.flash.intensity = 500 + 200 * c.vei; c.flashT = 0.25;
    }
    if (c.shockT !== undefined && dt > 0) {
      c.shockT += dt;
      c.shock.forEach((ring, q) => {
        const t = c.shockT - q * 0.35;
        if (t <= 0 || t > 1.8) { ring.visible = false; return; }
        ring.visible = true;
        const rad = t * 150 * c.k * (c.giant ? 1.8 : 0.6 + 0.15 * c.vei);
        ring.position.set(base.x, base.y + 1.5, base.z); ring.scale.set(rad, rad, rad);
        ring.material.opacity = 0.6 * (1 - t / 1.8);
      });
      if (c.shockT > 3) c.shockT = undefined;
    }
    // Volcanic lightning in the column and the cloud, a jagged bolt with each flash; more the
    // bigger the eruption (from VEI 2 up)
    c.flashT -= dt;
    if (active && c.vei >= 2 && dt > 0 && Math.random() < dt * 3 * (c.vei - 1) * (c.giant ? 3 : 1)) {
      const top = base.y + c.top * (0.45 + 0.45 * Math.random()), bx = base.x + (Math.random() - 0.5) * 24 * c.k, bz = base.z + (Math.random() - 0.5) * 24 * c.k;
      c.flash.position.set(bx, top, bz);
      c.flash.intensity = 80 + 80 * Math.random(); c.flashT = 0.1;
      // (the bolt: from the cloud down through the column, zig-zagging)
      const bp = c.bolt.geometry.attributes.position, low = base.y + c.top * (0.05 + 0.25 * Math.random());
      for (let q = 0; q < 12; q++) { const t = q / 11; bp.setXYZ(q, bx + (Math.random() - 0.5) * 8 * c.k * (q && q < 11 ? 1 : 0), top + (low - top) * t, bz + (Math.random() - 0.5) * 8 * c.k * (q && q < 11 ? 1 : 0)); }
      bp.needsUpdate = true; c.bolt.visible = true;
    }
    if (c.flashT <= 0) { c.flash.intensity = 0; c.bolt.visible = false; }
    return alive;
  }

  /**
   * The ash coming down out of the cloud: first as a fall of fine grains from under the spreading
   * umbrella, drifting downwind as they drop and gone where they reach the ground (where the ash
   * layer lies: sim/volcanism.js); then, once the explosive phase is past, low-hanging ash clouds,
   * big soft dark puffs lying close over the land downwind, slowly drifting and thinning, for a
   * while after the eruption ends.
   */
  updateAshFall(c, ev, erupting, dt, base, wx, wz) {
    const w = this.world, r = this.renderer, F = c.fall, Hz = c.haze;
    const active = erupting && ev.t < ev.duration * 0.55;
    let alive = 0;
    // The fall: from wherever the umbrella has spread to
    const U = c.layers[0], up = U.points.geometry.attributes.position;
    const fpos = F.points.geometry.attributes.position;
    if (dt > 0 && (erupting || c.fallTail > 0)) {
      if (!erupting) c.fallTail -= dt * this.lifeK; else c.fallTail = 3; // (it keeps coming down a little after)
      F.spawn += dt * (active ? 900 : 350) * c.s * (erupting ? 1 : Math.max(0, c.fallTail / 6));
      let tries = 0;
      while (F.spawn >= 1 && tries++ < 4000) {
        const q = (Math.random() * U.n) | 0;
        if (U.life[q] <= 0 || U.up[q] || U.top[q] === BURST) continue; // (only from the spreading umbrella, not the column or the burst)
        F.spawn--;
        const k = F.next; F.next = (F.next + 1) % F.n;
        fpos.setXYZ(k, up.getX(q) + (Math.random() - 0.5) * 6 * c.k, up.getY(q) - 2, up.getZ(q) + (Math.random() - 0.5) * 6 * c.k);
        F.vel[k * 3] = wx * 4 + (Math.random() - 0.5) * 2; F.vel[k * 3 + 1] = -(5 + Math.random() * 7) * c.k; F.vel[k * 3 + 2] = wz * 4 + (Math.random() - 0.5) * 2;
        F.life[k] = 18; // (grains that never reach the ground — over water, or past the map's edge — still settle out)
      }
      if (tries >= 4000) F.spawn = 0;
    }
    for (let k = 0; k < F.n; k++) {
      if (F.life[k] <= 0) continue;
      F.life[k] -= dt * this.lifeK;
      const x = fpos.getX(k) + F.vel[k * 3] * dt, y = fpos.getY(k) + F.vel[k * 3 + 1] * dt, z = fpos.getZ(k) + F.vel[k * 3 + 2] * dt;
      const g = r.toGrid({ x, z });
      const ground = g.x >= 0 && g.z >= 0 && g.x < w.N - 1 && g.z < w.N - 1 ? w.sampleHeight(g.x, g.z) : -1e9;
      // (landed: it is in the ash layer now; and a grain carried out past the map's edge is gone too)
      if (F.life[k] <= 0 || y <= ground + 0.2 || ground === -1e9) { F.life[k] = 0; fpos.setY(k, -9999); continue; }
      alive++;
      fpos.setXYZ(k, x, y, z);
    }
    fpos.needsUpdate = true;
    // The low-hanging clouds: once the blast is past, and for a while after it's over
    if (erupting && !active && !c.hazeStarted) { c.hazeStarted = true; c.hazeLeft = 13 + 4 * c.s; }
    if (!erupting && !c.hazeStarted) { c.hazeStarted = true; c.hazeLeft = 10 + 4 * c.s; }
    const hpos = Hz.points.geometry.attributes.position, hcol = Hz.points.geometry.attributes.color;
    if (dt > 0 && c.hazeStarted && c.hazeLeft > 0) {
      c.hazeLeft -= dt * this.lifeK;
      Hz.spawn += dt * 30 * c.s;
      const reach = (25 + 12 * c.vei) * c.k * (c.giant ? 2 : 1);
      while (Hz.spawn >= 1) {
        Hz.spawn--;
        // (lying downwind of the vent mostly, out over the ground the ash has fallen on)
        const along = Math.random() * reach, across = (Math.random() - 0.5) * reach * 0.9;
        const len = Math.hypot(wx, wz) || 1, ux = len > 0.05 ? wx / len : Math.cos(Math.random() * 6.283), uz = len > 0.05 ? wz / len : Math.sin(Math.random() * 6.283);
        const x = base.x + ux * along * 0.8 - uz * across, z = base.z + uz * along * 0.8 + ux * across;
        const g = r.toGrid({ x, z });
        if (g.x < 1 || g.z < 1 || g.x > w.N - 2 || g.z > w.N - 2) continue;
        const y = Math.max(w.sampleHeight(g.x, g.z), w.meanSea > -999 ? w.meanSea : -1e9) + (4 + Math.random() * 10) * c.k;
        const k = Hz.next; Hz.next = (Hz.next + 1) % Hz.n;
        hpos.setXYZ(k, x, y, z);
        // (rolling on outward from the vent as well as downwind, and gone in a few seconds: it doesn't
        // settle in one place)
        const ox = x - base.x, oz = z - base.z, od = Math.hypot(ox, oz) || 1, out = (5 + 6 * Math.random()) * c.k;
        Hz.vel[k * 3] = wx * 3 + (ox / od) * out; Hz.vel[k * 3 + 1] = 0.5 + Math.random() * 0.8; Hz.vel[k * 3 + 2] = wz * 3 + (oz / od) * out;
        Hz.life[k] = 6 + Math.random() * 5;
        const gr = 0.2 + Math.random() * 0.08; hcol.setXYZ(k, gr * 1.05, gr, gr * 0.95);
      }
    }
    for (let k = 0; k < Hz.n; k++) {
      if (Hz.life[k] <= 0) continue;
      Hz.life[k] -= dt * this.lifeK;
      if (Hz.life[k] <= 0) { hpos.setY(k, -9999); continue; }
      alive++;
      // (warm ash: it rises slowly off the ground as it drifts, and thins out fast past the map's edge)
      Hz.vel[k * 3 + 1] = Math.min(7 * c.k, Hz.vel[k * 3 + 1] + 1.4 * c.k * dt);
      if (offMap(r, w, hpos.getX(k), hpos.getZ(k))) Hz.life[k] -= 2 * dt;
      hpos.setXYZ(k, hpos.getX(k) + Hz.vel[k * 3] * dt, hpos.getY(k) + Hz.vel[k * 3 + 1] * dt, hpos.getZ(k) + Hz.vel[k * 3 + 2] * dt);
    }
    hpos.needsUpdate = true; hcol.needsUpdate = true;
    if (c.hazeLeft > 0) alive++;
    return alive;
  }

  /**
   * The mushroom cloud (VEI 4+): a stem of ash rising from the vent into a broad cap that rolls over
   * on itself (rising in the middle, turning outward over the top and down round its rim). It grows
   * as the blast goes up, over the first third of the eruption, keeps rolling while it lasts, and
   * afterwards slowly comes apart: the cap spreads wider and flatter, drifts off downwind and thins
   * away over about a minute.
   */
  updateMushroom(c, ev, erupting, dt, base, wx, wz) {
    const M = c.mush, pos = M.points.geometry.attributes.position, col = M.points.geometry.attributes.color;
    if (dt > 0) {
      M.grow = erupting ? Math.max(M.grow, Math.min(1, ev.t / (ev.duration * 0.33))) : M.grow;
      if (!erupting) M.fade = Math.max(0, M.fade - (dt * this.lifeK) / 22); // (a cap comes apart over about twenty seconds)
      M.roll += dt * 0.5;
      M.spread += dt * (erupting ? 0.004 : 0.02);
      M.dx += (wx * 2.5 * (erupting ? 0.3 : 1)) * dt; M.dz += (wz * 2.5 * (erupting ? 0.3 : 1)) * dt;
    }
    const g = M.grow * M.grow * (3 - 2 * M.grow);
    if (g <= 0.001 || M.fade <= 0) { M.points.visible = false; return M.fade > 0 && erupting ? 1 : 0; }
    M.points.visible = true;
    M.points.material.opacity = 0.5 * Math.min(1, M.fade * 1.5);
    const top = c.top * (0.55 + 0.4 * g), Rm = c.top * 0.32 * (0.3 + 0.7 * g) * (1 + M.spread), rm = Rm * 0.5 * (1 - 0.3 * Math.min(1, M.spread));
    // (the cap off to one side of the vent, leaning, and farther downwind than the stem's foot)
    const lean = c.top * 0.2 * g;
    const cx = base.x + M.dx * 1.25 + M.lean[0] * lean, cz = base.z + M.dz * 1.25 + M.lean[1] * lean;
    const flat = 1 - 0.5 * Math.min(1, M.spread);
    for (let q = 0; q < M.n; q++) {
      const th = M.th[q], u = M.u[q], kind = M.kind[q];
      const lump = Math.max(0.55, 1 + M.lump(th)), tilt = M.tilt(th) * rm * 1.3;
      if (kind === 1) {
        // (the cap: a ring of billows rolling over and over, bulging and sagging round it)
        const ph = M.ph[q] + M.roll * (0.6 + 0.8 * u);
        const rr = Rm * lump + rm * Math.cos(ph) * (0.6 + 0.6 * u) + M.jr[q] * rm * 0.35;
        const y = base.y + top + tilt + rm * Math.sin(ph) * 0.75 * flat + M.jy[q] * rm * 0.25;
        pos.setXYZ(q, cx + rr * Math.cos(th), y, cz + rr * Math.sin(th));
        const gr = 0.27 + 0.14 * (0.5 + 0.5 * Math.sin(ph)) + 0.06 * M.v[q]; col.setXYZ(q, gr * 1.04, gr, gr * 0.96);
      } else if (kind === 2) {
        // (billows heaped up on top of the cap, unevenly: a cauliflower crown)
        const r = Rm * lump * Math.sqrt(u) * 0.95, bump = (0.5 + 0.5 * Math.sin(th * 3 + M.meander + u * 4)) * rm * 0.9;
        const y = base.y + top + tilt * (r / (Rm * lump + 1e-3)) + rm * 0.55 * flat + bump * (1 - u) * flat + M.jy[q] * rm * 0.3;
        const a = th + M.roll * 0.15 * (1 - u);
        pos.setXYZ(q, cx + r * Math.cos(a) + M.jr[q] * rm * 0.3, y, cz + r * Math.sin(a) + M.jy[q] * rm * 0.3);
        const gr = 0.36 + 0.1 * M.v[q]; col.setXYZ(q, gr * 1.04, gr, gr * 0.96);
      } else {
        // (the stem: up from the vent to the cap, wandering and thickening unevenly, leaning
        // downwind as it drifts, thinning as the eruption dies)
        const h = u * top * g, rs = c.top * 0.07 * (0.6 + 0.8 * u) * (0.5 + 0.5 * g) * (0.75 + 0.5 * M.v[q]);
        const wig = c.top * 0.035 * Math.sin(u * 5.5 + M.meander) * g;
        const sx = base.x + (cx - base.x) * u * u + wig * Math.cos(M.meander), sz = base.z + (cz - base.z) * u * u + wig * Math.sin(M.meander);
        pos.setXYZ(q, sx + rs * Math.cos(th + M.roll * 0.6), base.y + h + M.jy[q] * 2, sz + rs * Math.sin(th + M.roll * 0.6));
        const gr = 0.2 + 0.12 * u + 0.04 * M.v[q]; col.setXYZ(q, gr * 1.04, gr, gr * 0.96);
        if (!erupting && u < 1 - M.fade) pos.setY(q, -9999); // (the stem goes first, from the bottom up)
      }
    }
    pos.needsUpdate = true; col.needsUpdate = true;
    return M.fade > 0 ? 1 : 0;
  }

  makePlume(ev) {
    const explosive = ev.type.ash > 0;
    const column = ev.type.column || 1;
    const steamy = ev.submarine === 'deep'; // (a deep submarine eruption: only white steam at the surface) // how tall and dense the eruption column is
    // (a lava fountain, for an effusive eruption: the bigger, the higher and wider it throws, from
    // a few metres at VEI 1 to a towering curtain of fire at VEI 4 and up)
    const fountain = !explosive && !steamy;
    const power = fountain ? 0.6 + 0.5 * Math.max(0, (ev.vei || 2) - 1) * Math.sqrt(Math.max(0.3, ev.size || 1)) : 1;
    const geo = new THREE.BufferGeometry();
    const arr = new Float32Array(MAX_PARTICLES * 3).fill(-9999);
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    if (fountain) geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 3).fill(1), 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    const mat = new THREE.PointsMaterial({ map: softDot(), alphaTest: 0.01, vertexColors: fountain,
      color: steamy ? 0xf2f4f6 : explosive ? (ev.submarine ? 0x55524f : 0x8a8580) : 0xffffff, size: steamy ? 3.5 : explosive ? 4 + 2 * column : 1.3 + 0.55 * power, sizeAttenuation: true,
      transparent: true, opacity: steamy ? 0.5 : explosive ? 0.55 : 0.95, depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    // (glowing lava drawn after the ash clouds: they don't record their depth, so drawn first it was
    // painted over by any ash cloud behind it; incandescent lava shows through a thin cloud anyway)
    if (fountain) points.renderOrder = 6;
    const v = ev.vents[Math.floor(ev.vents.length / 2)];
    const light = new THREE.PointLight(0xff6a20, 0, 90, 1);
    light.position.copy(this.renderer.toWorld(v.x, v.z, this.world.sampleHeight(v.x, v.z) + 4));
    this.scene.add(points, light);
    return {
      points, light, spawn: 0, life: new Float32Array(MAX_PARTICLES), vel: new Float32Array(MAX_PARTICLES * 3), next: 0,
      rate: explosive ? 160 * column : fountain ? Math.min(1400, 110 * (0.6 + 0.7 * power) * Math.min(4, ev.vents.length)) : 120, gravity: explosive || steamy ? 1.5 : 18,
      drift: explosive || steamy ? [2.5, 0.9] : [0, 0], glow: steamy ? 0 : explosive ? 6 * column : 8 + 6 * power, explosive, column, fountain, power,
      maxLife: fountain ? new Float32Array(MAX_PARTICLES) : null,
    };
  }

  spawn(p, ev) {
    const k = p.next; p.next = (p.next + 1) % MAX_PARTICLES;
    const v = ev.vents[(Math.random() * ev.vents.length) | 0];
    const sea = this.world.meanSea > -999 ? this.world.meanSea : -1e9; // (under the sea: from its surface)
    const base = this.renderer.toWorld(v.x, v.z, Math.max(sea, this.world.sampleHeight(v.x, v.z) + this.world.lava[this.world.idx(Math.round(v.x), Math.round(v.z))]));
    const pos = p.points.geometry.attributes.position;
    pos.setXYZ(k, base.x + (Math.random() - 0.5) * 2, base.y + 0.5, base.z + (Math.random() - 0.5) * 2);
    if (p.fountain) {
      // (thrown up in a jet and arcing out, the bigger the eruption the higher and wider; back down
      // about when it reaches the ground again)
      const vy = (9 + Math.random() * 9) * p.power, spread = 3.6 * p.power;
      p.vel[k * 3] = (Math.random() - 0.5) * spread; p.vel[k * 3 + 1] = vy; p.vel[k * 3 + 2] = (Math.random() - 0.5) * spread;
      p.life[k] = p.maxLife[k] = (2 * vy) / p.gravity * (0.95 + 0.15 * Math.random());
      return;
    }
    const spread = p.explosive ? 5 * p.column : 3;
    p.vel[k * 3] = (Math.random() - 0.5) * spread;
    p.vel[k * 3 + 1] = p.explosive ? (18 + Math.random() * 22) * p.column : 9 + Math.random() * 9;
    p.vel[k * 3 + 2] = (Math.random() - 0.5) * spread;
    p.life[k] = p.explosive ? (3 + Math.random() * 3) * Math.sqrt(p.column) : 0.8 + Math.random() * 0.8;
  }

  /** Draw each fault trace as a line following the ground. */
  updateFaults() {
    const w = this.world;
    if (this.faultCount !== w.faults.length) {
      this.faultGroup.clear();
      for (const f of w.faults) {
        const geo = new THREE.BufferGeometry().setFromPoints(new Array(40).fill(0).map(() => new THREE.Vector3()));
        const color = f.type === 'normal' ? 0xff5a4a : f.type === 'reverse' ? 0x4ab0ff : 0xffd24a;
        const line = new THREE.Line(geo, new THREE.LineDashedMaterial({ color, dashSize: 2, gapSize: 1.2, depthTest: false, transparent: true, opacity: 0.9 }));
        line.renderOrder = 9;
        line.userData.fault = f;
        this.faultGroup.add(line);
      }
      this.faultCount = w.faults.length;
      this.frame = 0;
    }
    if (this.frame % 15 !== 0) return;
    for (const line of this.faultGroup.children) {
      const f = line.userData.fault;
      const pos = line.geometry.attributes.position;
      for (let k = 0; k < 40; k++) {
        const t = k / 39;
        const x = f.ax + (f.bx - f.ax) * t, z = f.az + (f.bz - f.az) * t;
        const p = this.renderer.toWorld(x, z, w.sampleHeight(x, z) + 0.6);
        pos.setXYZ(k, p.x, p.y, p.z);
      }
      pos.needsUpdate = true;
      line.computeLineDistances();
      line.geometry.computeBoundingSphere();
    }
  }

  /** Offset the camera for earthquake shaking; call before rendering and undo after. */
  applyShake(camera, dt) {
    const w = this.world;
    if (dt <= 0) { this.shake.set(0, 0, 0); return; } // (paused: the ground holds still)
    w.quake *= Math.exp(-dt * 2.2);
    if (w.quake < 0.02) { w.quake = 0; this.shake.set(0, 0, 0); return; }
    const a = w.quake * 1.4;
    this.shake.set((Math.random() - 0.5) * a, (Math.random() - 0.5) * a * 0.6, (Math.random() - 0.5) * a);
    camera.position.add(this.shake);
  }

  removeShake(camera) { camera.position.sub(this.shake); this.shake.set(0, 0, 0); }
}
