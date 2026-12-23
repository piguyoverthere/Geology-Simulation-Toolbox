import { DRY, updateSeaReach } from './sim/seaReach.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { World } from './core/world.js';
import { checkSpotlight } from './ui/spotlight.js';
import { PerfWarning } from './ui/perfWarning.js';
import { generateTerrain, PRESETS } from './core/generate.js';
import { generateGeology } from './core/rocks.js';
import { TerrainRenderer } from './render/terrainRenderer.js';
import { TOOLS, TOOL_KEYS, History } from './tools/brushes.js';
import { runDroplets } from './sim/droplet.js';
import { thermalStep, thermalParams } from './sim/thermal.js';
import { waterStep, waterParams } from './sim/water.js';
import { initVegetation, vegetationStep, compositionStep, vegetationParams } from './sim/vegetation.js';
import { climateParams, seasonParams, advanceSeason, seasonName, updateTemperature, updatePrecip, updateSnow, drySeason, seasonalCloud } from './sim/climate.js';
import { phenologyStep } from './sim/phenology.js';
import { updateForestComposition, steadySiteInputs } from './sim/species.js';
import { weatherStep, weatherParams } from './sim/weather.js';
import { glacierFlow, glacierBalance, glacierParams } from './sim/glacier.js';
import { flourStep } from './sim/flour.js';
import { avalancheStep, avalancheParams } from './sim/avalanche.js';
import { coastParams, coastStep, seaStep, tideLevel, drownedGrassStep } from './sim/coast.js';
import { qualityParams } from './sim/waterQuality.js';
import { oceanParams } from './sim/ocean.js';
import { windParams, updateWind, windErosion } from './sim/wind.js';
import { CurrentPaths } from './render/currentPaths.js';
import { vzoneStep, vzParams, newZone, removeZoneAt } from './sim/vzones.js';
import { ecoParams, ecologyStep } from './sim/ecology.js';
import { fireFollowerStep } from './sim/fireFollowers.js';
import { fungiStep } from './sim/fungi.js';
import { riverStep, riverParams } from './sim/rivers.js';
import { dynamicsStep, dynParams } from './sim/dynamics.js';
import { WildlifeMarkers } from './render/wildlife.js';
import { recordStats } from './sim/stats.js';
import { groundwaterStep, groundwaterParams } from './sim/groundwater.js';
import { climateChangeStep } from './sim/climateChange.js';
import { seismoSample } from './sim/seismo.js';
import { carbonStep } from './sim/forestCarbon.js';
import { pollinatorStep } from './sim/pollinators.js';
import { recordProbes, watchProbeHeat } from './sim/probes.js';
import { civParams, civStep, washAway as washAwayCiv, buildInterstateAlong, roadCellLives } from './sim/civilization.js';
import { TownLabels } from './render/townLabels.js';
import { PathLabels } from './render/pathLabels.js';
import { Boats } from './render/boats.js';
import { Toolbox } from './ui/toolbox.js';
import { BiomeChart } from './ui/biomeChart.js';
import { SaveWarning } from './ui/saveWarning.js';
import { diseaseStep } from './sim/disease.js';
import { trackFires } from './sim/fireHistory.js';
import { FireLabels } from './render/fireLabels.js';
import { TopoLabels } from './render/topoLabels.js';
import { Inspector } from './ui/inspector.js';
import { MonthBar } from './ui/monthbar.js';
import { CrossSection } from './ui/section.js';
import { captureDefaults, resetParams, snapshot, applySnapshot, encodeLevel, decodeLevel, storeLevel, fetchLevel, deleteLevel } from './core/save.js';
import { showLoading, loadingStep, hideLoading } from './ui/loading.js';
import { loadMods, runModSteps, MOD } from './core/mods.js';
import { armAutoFullscreen } from './ui/fullscreen.js';
import { getSim, updateSim, pushHistory, newSimMeta, addSim, wasDeleted } from './core/sims.js';
// (tells this tab's saves from another's, so a tab left open on an old copy can't overwrite newer saves)
const TAB_ID = Math.random().toString(36).slice(2, 10);
import { Home } from './ui/home.js';
import { MenuBar } from './ui/menubar.js';
import { APP_VERSION, tooNew, IS_PRERELEASE } from './version.js';
import { loadGrid, saveGrid, resetGrid, gridTick, gridStartup, travelTo, thumbnail, freshen, blankWorld } from './core/worldGrid.js';
import { Drawings, drawSettings, VZONE_COLOR } from './render/drawings.js';
import { Compass } from './render/compass.js';
import { lavaStep, flowStep, volcanoSettings, stopEruption } from './sim/volcanism.js';
import { fireStep, fireParams, fuelStep } from './sim/fire.js';
import { landslideCheck, debrisStep, landslideParams } from './sim/landslides.js';
import { faultSettings } from './sim/tectonics.js';
import { Effects } from './render/effects.js';

// Map size (cells per side) comes from the URL (?size=384), so changing it reloads the page.
export const MAP_SIZES = [128, 192, 256, 384, 512];
const params = new URLSearchParams(location.search);
const GRID = MAP_SIZES.includes(+params.get('size')) ? +params.get('size') : 256;

class App {
  constructor() {
    this.world = new World(GRID);
    this.history = new History();
    this.waterParams = waterParams;
    this.thermalParams = thermalParams;
    this.vegetationParams = vegetationParams;
    this.climateParams = climateParams;
    this.seasonParams = seasonParams;
    this.weatherParams = weatherParams;
    this.volcanoSettings = volcanoSettings;
    this.faultSettings = faultSettings;
    this.fireParams = fireParams;
    this.landslideParams = landslideParams;
    this.glacierParams = glacierParams;
    this.coastParams = coastParams;
    this.qualityParams = qualityParams;
    this.oceanParams = oceanParams;
    this.windParams = windParams;
    this.ecoParams = ecoParams;
    this.dynParams = dynParams;
    this.avalancheParams = avalancheParams;
    this.riverParams = riverParams;
    this.vzParams = vzParams;
    this.civParams = civParams;
    this.groundwaterParams = groundwaterParams;

    this.tool = 'raise';
    this.brush = { radius: 12, strength: 0.5 };
    this.sim = {
      running: true,
      substeps: 6,
      fastForward: 1, // ticks of the whole simulation per frame drawn (the ⏩ slider on the season bar)
      frameBudget: 24,   // ms a frame may spend on water before it gives up and draws (smoothness vs sim speed)
      dropletsPerFrame: 0,
      thermal: true,
      vegetation: true,
      seaEnabled: false,
      seaLevel: 12,
    };
    this.gen = { preset: PRESETS[params.get('preset')] ? params.get('preset') : 'mountains', seed: +params.get('seed') || 7, size: GRID };

    this.setupThree();
    // (the code's own defaults, before any preset's climate, are what levels are compared against)
    this.drawSettings = this.drawSettings || drawSettings;
    this.brush = this.brush || { radius: 12, strength: 0.5 };
    captureDefaults(this);
    this.applyPresetSettings(this.gen.preset);
    generateTerrain(this.world, this.gen.preset, this.gen.seed);
    this.world.seaLevel = this.sim.seaEnabled ? this.sim.seaLevel : -1000; // (coast is set up in applySea below)
    this.renderer = new TerrainRenderer(this.world, this.scene);
    this.effects = new Effects(this.scene, this.world, this.renderer);
    this.drawSettings = drawSettings;
    this.drawings = new Drawings(this.scene, this.world, this.renderer, document.getElementById('labels'));
    // Volcanic zones are drawn polygons like parks (thinner): the outline makes the zone (sim/vzones.js)
    this.drawings.onZone = (s) => { const z = newZone(this.world, s.points); s.vzone = z.id; s.name = z.name; this.world.dirty = true; this.toolbox?.renderZones?.(); };
    this.drawings.onZoneRemoved = (s) => {
      const zs = this.world.vzones || [], k = zs.findIndex((z) => z.id === s.vzone);
      if (k >= 0) zs.splice(k, 1);
      this.world.vzKey = null; this.world.dirty = true; this.toolbox?.renderZones?.();
    };
    this.currentPaths = new CurrentPaths(this.scene, this.world, this.renderer);

    this.wildlife = new WildlifeMarkers(this.scene, this.world, this.renderer);
    this.townLabels = new TownLabels(document.getElementById('labels'), this);
    this.pathLabels = new PathLabels(document.getElementById('labels'), this);
    // (road names, written along the roads: View → Show road names; click one to rename it)
    this.roadLabels = new PathLabels(document.getElementById('labels'), this, {
      items: (w) => w.roadNames,
      show: (app) => !!app.renderer.showRoadNames,
      cls: 'path-label road-label',
      alive: (w, r, x, z) => roadCellLives(w, r.kind, Math.round(z) * w.N + Math.round(x)),
      onClick: (r) => {
        const name = prompt(`Rename ${r.name}:`, r.name);
        if (name && name.trim()) { r.name = name.trim().slice(0, 60); this.world.roadNamesChanged = true; }
      },
    });
    this.fireLabels = new FireLabels(document.getElementById('labels'), this);
    this.topoLabels = new TopoLabels(document.getElementById('labels'), this);
    this.boats = new Boats(this.scene, this);
    this.effects.climateParams = climateParams;
    this.setupCursor();
    this.setupInput();

    // Keep the level across reloads (autosave to the browser, restore on start-up)
    let keep = true;
    try { keep = localStorage.getItem('geo.keepLevel') !== '0'; } catch { /* storage blocked */ }
    this.keepLevel = { on: keep };
    this.toolbox = new Toolbox(document.getElementById('toolbox'), document.getElementById('toolbar'), this);
    this.menubar = new MenuBar(this, document.getElementById('menubar'));
    this.biomeChart = new BiomeChart(this, document.getElementById('viewport'));

    this.saveWarning = new SaveWarning(this, document.getElementById('viewport'));
    this.perfWarning = new PerfWarning(this, document.getElementById('viewport')); // (running slowly: turn off clouds, lower the resolution)
    { // (which version this is, faintly in the map's top-left corner just under the menu bar)
      const tag = document.createElement('div');
      tag.className = 'version-tag';
      tag.textContent = `v${APP_VERSION}${IS_PRERELEASE ? ' (prerelease)' : ''}`;
      document.getElementById('viewport').append(tag);
    }
    if (keep) this.saveWarning.check();
    this.inspector = new Inspector(document.getElementById('inspector'), this);
    this.monthBar = new MonthBar(document.getElementById('monthbar'), this);
    this.section = new CrossSection(document.getElementById('viewport'), this);
    setInterval(() => this.autosave(), 30000);
    addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.autosave(); });
    addEventListener('pagehide', () => this.autosave());
    this.startup();
    this.setTool(this.tool);

    this.clock = new THREE.Clock();
    this.frame = 0;
    this.fps = 60;
    // (one bad frame must not stop the app: three.js only asks for the next frame after this one
    // returns, so an error thrown out of the loop would freeze everything for good. Log it, once
    // per kind, and carry on.)
    this.loopErrors = new Set();
    this.gl.setAnimationLoop(() => {
      try { this.loop(); } catch (e) {
        const key = String(e && e.stack || e).split('\n').slice(0, 2).join(' ');
        if (!this.loopErrors.has(key)) { this.loopErrors.add(key); console.error(e); }
      }
    });
  }

  // --- Scene -----------------------------------------------------------------------------------

  setupThree() {
    const container = document.getElementById('viewport');
    this.container = container;
    const gl = new THREE.WebGLRenderer({ antialias: true });
    // Resolution (View settings): a share of the screen's full sharpness, remembered on this device
    this.display = { resolution: 100 };
    try { const r = parseFloat(localStorage.getItem('geo.resolution')); if (r >= 25 && r <= 100) this.display.resolution = r; } catch { /* storage blocked */ }
    this.applyResolution = () => {
      gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * this.display.resolution / 100);
      gl.setSize(container.clientWidth, container.clientHeight);
      try { localStorage.setItem('geo.resolution', String(this.display.resolution)); } catch { /* storage blocked */ }
    };
    gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * this.display.resolution / 100);
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    container.append(gl.domElement);
    this.gl = gl;
    this.compass = new Compass(gl);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9cc4e4);
    const k = GRID / 256; // camera, fog and shadows scale with the map
    scene.fog = new THREE.Fog(0x9cc4e4, 400 * k, 900 * k);
    this.scene = scene;

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.5, 3000 * k);
    this.camera.position.set(190 * k, 170 * k, 220 * k);

    this.controls = new OrbitControls(this.camera, gl.domElement);
    this.controls.target.set(0, 15, 0);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minDistance = 20;
    this.controls.maxDistance = 900 * k;

    this.hemi = new THREE.HemisphereLight(0xcfe6ff, 0x4a3b2a, 1.1);
    scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
    this.sun = sun;
    sun.position.set(-160 * k, 220 * k, 90 * k);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -180 * k; sc.right = 180 * k; sc.top = 180 * k; sc.bottom = -180 * k; sc.near = 10; sc.far = 700 * k;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.6;
    scene.add(sun);

    const resize = () => {
      const w = container.clientWidth, h = container.clientHeight;
      gl.setSize(w, h);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    };
    new ResizeObserver(resize).observe(container);
    resize();
  }

  /** Turn the camera to look at grid cell (x, z) (keeping its distance and angle). */
  focusOn(x, z) {
    const N = this.world.N, i = Math.max(0, Math.min(N - 1, z)) * N + Math.max(0, Math.min(N - 1, x));
    const p = this.renderer.toWorld(x, z, Math.max(this.world.height[i], this.world.meanSea ?? -1e9));
    const d = p.clone().sub(this.controls.target);
    this.controls.target.add(d); this.camera.position.add(d);
  }

  setupCursor() {
    const pts = [];
    for (let k = 0; k <= 64; k++) pts.push(new THREE.Vector3());
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    this.cursor = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.85 }));
    this.cursor.renderOrder = 10;
    this.cursor.visible = false;
    this.scene.add(this.cursor);

    // Preview of a dragged line (fissures, dikes, faults)
    const lpts = new Array(40).fill(0).map(() => new THREE.Vector3());
    this.linePreview = new THREE.Line(new THREE.BufferGeometry().setFromPoints(lpts),
      new THREE.LineBasicMaterial({ color: 0xffd27a, depthTest: false, transparent: true, opacity: 0.95 }));
    this.linePreview.renderOrder = 11;
    this.linePreview.visible = false;
    this.scene.add(this.linePreview);
  }

  /**
   * A curve laid out for an interstate while paused (the Interstate tool dragged with the
   * simulation paused): drawn on the map until the simulation runs again, when the interstate is
   * built along it (buildInterstateAlong).
   */
  trailLine(trail, color = 0xffd27a) {
    const pts = trail.map((p) => this.renderer.toWorld(p.x, p.z, this.world.sampleHeight(p.x, p.z) + 0.6));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 }));
    line.renderOrder = 11;
    this.scene.add(line);
    return line;
  }

  buildPendingInterstates() {
    for (const p of this.pendingInterstates || []) {
      this.scene.remove(p.line); p.line.geometry.dispose();
      if (p.world !== this.world) continue; // (laid out on a map since closed)
      this.history.push(this.world);
      const r = buildInterstateAlong(this.world, p.trail);
      if (r) this.setSaveStatus(r.split ? 'Interstate built along your curve (its carriageways part up a steep valley)' : 'Interstate built along your curve');
    }
    this.pendingInterstates = [];
    this.world.dirty = true;
  }

  updateLinePreview(a, b) {
    this.linePreview.visible = !!(a && b);
    if (!this.linePreview.visible) return;
    const pos = this.linePreview.geometry.attributes.position;
    for (let k = 0; k < 40; k++) {
      const t = k / 39;
      const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      const p = this.renderer.toWorld(x, z, this.world.sampleHeight(x, z) + 0.5);
      pos.setXYZ(k, p.x, p.y, p.z);
    }
    pos.needsUpdate = true;
    this.linePreview.geometry.computeBoundingSphere();
  }

  updateCursor(hit) {
    const show = !!hit && this.tool !== 'camera';
    this.cursor.visible = show;
    if (!show) return;
    const pos = this.cursor.geometry.attributes.position;
    const small = { spring: 3, inspect: 1.5, erupt: 3, fault: 1.5, draw: 1.2, lightning: 2, section: 1.2, lake: 2 };
    if (this.tool === 'storm') small.storm = Math.max(12, this.brush.radius * 2);
    const r = this.tool === 'intrude' && volcanoSettings.intrusion === 'dike' ? 1.5 : small[this.tool] ?? this.brush.radius;
    for (let k = 0; k <= 64; k++) {
      const a = (k / 64) * Math.PI * 2;
      const gx = hit.x + Math.cos(a) * r, gz = hit.z + Math.sin(a) * r;
      const y = this.world.sampleHeight(gx, gz) + this.world.water[this.world.idx(clampI(gx, GRID), clampI(gz, GRID))] + 0.4;
      const p = this.renderer.toWorld(gx, gz, y);
      pos.setXYZ(k, p.x, p.y, p.z);
    }
    pos.needsUpdate = true;
    this.cursor.geometry.computeBoundingSphere();
  }

  // --- Input -----------------------------------------------------------------------------------

  setupInput() {
    const canvas = this.gl.domElement;
    this.pointer = new THREE.Vector2();
    this.pointerInside = false;
    this.painting = false;
    this.shift = false;
    this.raycaster = new THREE.Raycaster();

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('dblclick', () => { if (TOOLS[this.tool].draw || TOOLS[this.tool].drawZone) this.drawings.finish(); if (TOOLS[this.tool].drawCurrent) this.currentPaths.finish(); });
    const track = (e) => {
      const rect = canvas.getBoundingClientRect();
      this.pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      this.pointerInside = true;
      this.shift = e.shiftKey;
    };
    canvas.addEventListener('pointermove', track);
    canvas.addEventListener('pointerleave', () => { this.pointerInside = false; });
    // (middle-drag pans the view: stop Windows browsers starting their autoscroll on a middle click)
    canvas.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });
    canvas.addEventListener('auxclick', (e) => { if (e.button === 1) e.preventDefault(); });
    canvas.addEventListener('pointerdown', (e) => {
      track(e);
      if (e.button !== 0 || this.tool === 'camera') return;
      const hit = this.pick();
      if (!hit) return;
      const t = TOOLS[this.tool];
      if (t.draw) { this.drawings.click(hit); return; }
      if (t.drawZone) {
        // (shift-click: remove the zone under the pointer, and its outline)
        if (e.shiftKey) { const zs = this.world.vzones || [], z = zs.find((q) => inZone(q, hit)); if (z) { const s = this.drawings.shapes.find((q) => q.vzone === z.id); if (s) this.drawings.remove(s.id); else removeZoneAt(this.world, hit.x, hit.z); this.toolbox.renderZones?.(); } return; }
        this.drawings.click(hit, { vzone: true });
        return;
      }
      if (t.drawCurrent) { this.currentPaths.click(hit, e.shiftKey, 0.4 + 1.6 * this.brush.strength, Math.max(3, Math.min(20, this.brush.radius))); return; }
      if (t.line) {
        // Drag tools: remember the start; placed on release
        this.lineStart = hit;
        // (an interstate dragged while paused: the whole curve you draw is its route)
        this.lineTrail = this.tool === 'interstate' && !this.sim.running && !e.shiftKey ? [{ x: hit.x, z: hit.z }] : null;
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (t.editsTerrain) this.history.push(this.world);
      if (t.click) {
        this.applyBrush(t, this.brushCtx(hit, 0));
        this.world.dirty = true; // (the view redraws even while paused)
        return;
      }
      this.painting = true;
      this.stroke = {};
      this.applyBrush(t, this.brushCtx(hit, 1 / 60)); // first dab, so a quick click still does something
      this.world.dirty = true;
      canvas.setPointerCapture(e.pointerId);
    });
    window.addEventListener('pointerup', () => {
      this.painting = false;
      if (this.lineStart) {
        const end = this.pick() || this.lastHit || this.lineStart;
        const t = TOOLS[this.tool];
        if (this.lineTrail && this.lineTrail.length > 1) {
          // (laid out now, built when the simulation runs again)
          this.lineTrail.push({ x: end.x, z: end.z });
          (this.pendingInterstates ||= []).push({ trail: this.lineTrail, line: this.trailLine(this.lineTrail), world: this.world });
          this.setSaveStatus('Interstate route laid out: it is built along your curve when you unpause');
        } else if (t.line) {
          if (t.editsTerrain) this.history.push(this.world);
          t.place(this.brushCtx(this.lineStart, 0), this.lineStart, end);
          this.world.dirty = true;
        }
        if (this.trailPreview) { this.scene.remove(this.trailPreview); this.trailPreview.geometry.dispose(); this.trailPreview = null; }
        this.lineTrail = null;
        this.lineStart = null;
        this.updateLinePreview(null, null);
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      this.shift = e.shiftKey;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); return; }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); this.redo(); return; } // (Ctrl+Y: redo, as on Windows)
      if (e.key === ' ') { e.preventDefault(); this.toggleSim(); return; }
      if ((TOOLS[this.tool].draw || TOOLS[this.tool].drawZone) && this.drawings.current) {
        if (e.key === 'Enter') { this.drawings.finish(); return; }
        if (e.key === 'Escape') { this.drawings.cancel(); return; }
        if (e.key === 'Backspace') { e.preventDefault(); this.drawings.undoPoint(); return; }
      }
      if (TOOLS[this.tool].drawCurrent && this.currentPaths.draft) {
        if (e.key === 'Enter') { this.currentPaths.finish(); return; }
        if (e.key === 'Escape') { this.currentPaths.cancel(); return; }
        if (e.key === 'Backspace') { e.preventDefault(); this.currentPaths.undoPoint(); return; }
      }
      if (e.key === 'd' && !mod) { this.setTool('draw'); return; }
      if (e.key === 'l' && !mod) { this.setTool('lightning'); return; }
      if (e.key === 'f' && !mod) { this.setTool('wildfire'); return; }
      const letters = { c: 'storm', w: 'drain', n: 'snow', g: 'glacier', b: 'subside', u: 'uplift', a: 'age', k: 'lake', p: 'section', o: 'shoreline', x: 'pollute', v: 'clean', m: 'stir', j: 'current', y: 'freshen', t: 'bloom', e: 'oxygen', i: 'seaice', r: 'surge', q: 'waves', h: 'outfall', s: 'currentPath', z: 'probe' };
      if (letters[e.key] && !mod) { this.setTool(letters[e.key]); return; }
      if (e.key === '[') { this.brush.radius = Math.max(2, this.brush.radius - 2); this.toolbox.refresh(); }
      if (e.key === ']') { this.brush.radius = Math.min(60, this.brush.radius + 2); this.toolbox.refresh(); }
      const k = TOOL_KEYS.indexOf(e.key);
      const ids = Object.keys(TOOLS);
      if (k >= 0 && k < ids.length && !mod) this.setTool(ids[k]);
    });
    window.addEventListener('keyup', (e) => { this.shift = e.shiftKey; });
  }

  /** March the mouse ray across the height field; returns grid coords of the hit or null. */
  pick() {
    if (!this.pointerInside) return null;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const { origin, direction } = this.raycaster.ray;
    const off = this.renderer.offset;
    const w = this.world;
    const step = 0.5;
    let prevT = 0;
    for (let t = 0; t < 2500 * GRID / 256; t += step) {
      const x = origin.x + direction.x * t + off, z = origin.z + direction.z * t + off, y = origin.y + direction.y * t;
      if (x < 0 || z < 0 || x > GRID - 1 || z > GRID - 1) { prevT = t; continue; }
      if (y <= w.sampleHeight(x, z)) {
        // Refine with a few bisection steps
        let a = prevT, b = t;
        for (let k = 0; k < 8; k++) {
          const m = (a + b) / 2;
          const mx = origin.x + direction.x * m + off, mz = origin.z + direction.z * m + off, my = origin.y + direction.y * m;
          if (my <= w.sampleHeight(mx, mz)) b = m; else a = m;
        }
        return { x: origin.x + direction.x * b + off, z: origin.z + direction.z * b + off };
      }
      prevT = t;
    }
    return null;
  }

  /**
   * Use a brush. While paused, reshaping the land (raise, lower, smooth, flatten, roughen) is
   * shaping the map rather than something happening in it: the plants are moved with the ground,
   * so when the simulation runs again they aren't counted as buried or scoured away.
   */
  applyBrush(t, ctx) {
    const w = this.world;
    if (this.sim.running || t.group !== 'Sculpt' || !w.prevHeight) { t.apply(ctx); return; }
    const N = w.N, r = Math.ceil(ctx.radius) + 2;
    const x0 = Math.max(0, Math.floor(ctx.x) - r), x1 = Math.min(N - 1, Math.ceil(ctx.x) + r);
    const z0 = Math.max(0, Math.floor(ctx.z) - r), z1 = Math.min(N - 1, Math.ceil(ctx.z) + r);
    t.apply(ctx);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const i = z * N + x; w.prevHeight[i] = w.height[i]; }
  }

  brushCtx(hit, dt) {
    return {
      world: this.world, app: this, x: hit.x, z: hit.z, radius: this.brush.radius, strength: this.brush.strength,
      dt, stroke: this.stroke || {}, invert: this.shift,
    };
  }

  // --- Actions (called by the toolbox) ---------------------------------------------------------

  setTool(id) {
    if ((this.tool === 'draw' || this.tool === 'vzone') && id !== this.tool && this.drawings) this.drawings.finish();
    this.tool = id;
    const M = THREE.MOUSE;
    // Free the left button for painting unless the orbit tool is active
    this.controls.mouseButtons = id === 'camera'
      ? { LEFT: M.ROTATE, MIDDLE: M.DOLLY, RIGHT: M.PAN }
      : { LEFT: -1, MIDDLE: M.PAN, RIGHT: M.ROTATE };
    this.toolbox.refresh();
  }

  toggleSim() { this.sim.running = !this.sim.running; this.toolbox.refresh(); this.menubar?.refresh(); }

  // --- Saving levels -----------------------------------------------------------------------------

  /** Rebuild everything derived from the saved fields after a level is loaded. */
  /** Parks the towns have just set aside: added as drawn polygons with their restrictions. */
  addTownParks() {
    const w = this.world, d = this.drawings;
    if (!w.newParks || !w.newParks.length) return;
    for (const p of w.newParks) {
      let s = d.shapes.find((sh) => sh.park === p.id);
      if (s) {
        // (a park that has grown: new outline and name, and the new ground's restrictions added to
        // whatever is set on it now)
        s.points = p.points.map((q) => ({ ...q }));
        s.name = p.name;
        s.restrict ||= {};
        for (const [k, v] of Object.entries(p.restrict)) if (v) s.restrict[k] = true;
        // (rules set on or off as towns ease or restore them, sim/parkDeals.js)
        for (const [k, v] of Object.entries(p.set || {})) s.restrict[k] = v;
      } else if (p.update) continue; // (a change to a park you have since deleted)
      else {
        s = { id: d.nextId++, name: p.name, points: p.points.map((q) => ({ ...q })), closed: true, color: p.color || '#7dff6a', protected: false, limited: false, restrict: { ...p.restrict }, park: p.id, obj: null, label: null };
        d.shapes.push(s);
      }
      d.build(s);
    }
    w.newParks = [];
    d.onChange(); // (rasterises their restrictions)
    this.toolbox.renderFootpaths?.();
  }

  /** The sea washes away the towns and parks it has covered (and says so in the status line). */
  washAway() {
    const w = this.world, sea = w.meanSea;
    if (sea === undefined || sea <= -999) return;
    const lost = washAwayCiv(w);
    if (lost.length) this.toolbox.renderTowns?.();
    // Parks: one that is mostly under the sea now is gone (its polygon and its record)
    const N = w.N, H = w.height, gone = [];
    for (const s of [...this.drawings.shapes]) {
      if (!s.park || !s.closed || s.points.length < 3) continue;
      let x0 = N, x1 = 0, z0 = N, z1 = 0;
      for (const p of s.points) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
      const P = s.points;
      let inside = 0, wet = 0;
      for (let z = Math.max(0, Math.floor(z0)); z <= Math.min(N - 1, Math.ceil(z1)); z++) {
        for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(N - 1, Math.ceil(x1)); x++) {
          let o = false;
          for (let a = 0, b = P.length - 1; a < P.length; b = a++) if ((P[a].z > z) !== (P[b].z > z) && x < ((P[b].x - P[a].x) * (z - P[a].z)) / (P[b].z - P[a].z) + P[a].x) o = !o;
          if (!o) continue;
          inside++;
          if (H[z * N + x] < sea) wet++;
        }
      }
      if (inside > 0 && wet / inside > 0.6) {
        gone.push(s.name);
        w.parkSites = (w.parkSites || []).filter((p) => p.id !== s.park);
        this.drawings.remove(s.id);
      }
    }
    const names = [...lost.map((t) => t.name), ...gone];
    if (names.length) this.setSaveStatus(`Washed away by the sea: ${names.join(', ')}`);
  }

  /** Every volcanic zone has its outline among the drawings (and every zone outline its zone). */
  syncZoneShapes() {
    const d = this.drawings, zs = this.world.vzones || [];
    for (const z of zs) {
      const s = d.shapes.find((q) => q.vzone === z.id);
      if (!s) {
        const sh = { id: d.nextId++, name: z.name, points: z.pts.map((p) => ({ ...p })), closed: true, color: VZONE_COLOR, protected: false, limited: false, restrict: {}, vzone: z.id, obj: null, label: null };
        d.shapes.push(sh); d.build(sh);
      } else if (s.name !== z.name) { s.name = z.name; d.updateLabel(s); }
    }
    for (const s of [...d.shapes]) if (s.vzone && !zs.some((z) => z.id === s.vzone)) { d.dispose(s); d.shapes.splice(d.shapes.indexOf(s), 1); }
  }

  afterLoad() {
    this.syncZoneShapes();
    const w = this.world;
    updateTemperature(w);
    updatePrecip(w);
    phenologyStep(w);
    updateForestComposition(w);
    this.history = new History();
    this.history.push(w);
    this.applySea(true);
    w.dirty = true;
    this.renderer.update(true);
    this.toolbox.refresh();
    this.toolbox.updateLegend();
    this.toolbox.updateDrawList();
    this.monthBar.update();
  }

  /** Download the current level as a .geolevel file. */
  async saveLevelFile() {
    const blob = await encodeLevel(snapshot(this));
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    a.href = URL.createObjectURL(blob);
    a.download = `geology-${this.gen.preset}-${GRID}-${stamp}.geolevel`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    this.setSaveStatus(`Saved to file (${(blob.size / 1e6).toFixed(1)} MB)`);
  }

  /** Pick a .geolevel file and load it (reloading at its map size if different). */
  loadLevelFile() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.geolevel';
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      try {
        const snap = await decodeLevel(file);
        if (tooNew(snap.meta.appVersion) && !confirm(`"${file.name}" was saved by version ${snap.meta.appVersion}, newer than this one (${APP_VERSION}). Opening it in an older version may lose or break things the newer version added, and saving it here saves it in this older form. Open it anyway?`)) return;
        if (snap.meta.N !== GRID) {
          // Different map size: it becomes a simulation of its own (opened at its size)
          const gen = (snap.meta.params && snap.meta.params.gen) || {};
          const meta = newSimMeta({ name: file.name.replace(/\.geolevel$/i, '').slice(0, 60), N: snap.meta.N, preset: gen.preset, seed: gen.seed });
          meta.fresh = false;
          await storeLevel(meta.saveKey, snap);
          await addSim(meta);
          this.openSim(meta.id);
          return;
        }
        resetParams(this); blankWorld(this); applySnapshot(this, snap); // (nothing of the level open before lingers)
        this.setSaveStatus(`Loaded ${file.name}`);
        this.autosave();
      } catch (err) {
        this.setSaveStatus(`Could not load: ${err.message}`);
      }
    };
    input.click();
  }

  /** Save to the browser so a reload (or an update) picks up where you left off. */
  async autosave() {
    if (!this.keepLevel.on || this.loadingLevel || !this.simMeta) return; // (nothing open: the home screen)
    // (on the home screen the simulation was saved on the way there, and is paused: saving it again
    // would undo a rollback to an earlier save made there)
    if (this.home && !this.home.root.hidden) return;
    // (opening it failed partway: what's in memory isn't this simulation, so it mustn't be saved over it)
    if (this.openFailed === this.simMeta.id) { this.setSaveStatus('Not saved: the simulation did not open properly'); return; }
    try {
      const meta = this.simMeta;
      if (await wasDeleted(meta.id)) return; // (deleted from the home screen meanwhile: don't bring it back)
      // Another tab or window has saved this simulation since this one last did (it was opened
      // there too): this tab's copy is out of date, so it stops saving rather than overwrite the
      // newer save every 30 seconds with its older one
      const cur = await getSim(meta.id);
      if (this.staleSim === meta.id || (cur && cur.writer && cur.writer !== TAB_ID && (cur.updated || 0) > (this.lastSaveAt || 0))) {
        this.staleSim = meta.id;
        this.sim.running = false;
        this.setSaveStatus('Not saved: this simulation is open in another tab');
        this.saveWarning?.show(`"${meta.name}" was saved from another tab or window after this one opened it, so this tab has stopped saving it and paused (it would overwrite the newer save). Close this tab, or go Home and open the simulation again to carry on from the newest save.`);
        // (nothing here to lose by closing the tab: the newest save is the other tab's)
        const sw = this.saveWarning;
        if (sw && sw.guarding) { removeEventListener('beforeunload', sw.guard); sw.guarding = false; }
        return;
      }
      const snap = snapshot(this);
      await storeLevel(meta.saveKey, snap);
      await saveGrid(this);
      let thumb = null;
      try { thumb = thumbnail(this.world); } catch { /* no canvas */ }
      const now = Date.now();
      await updateSim(meta.id, { updated: now, thumb, fresh: false, appVersion: APP_VERSION, writer: TAB_ID });
      this.lastSaveAt = now;
      // (an earlier save to roll back to, once an hour of play)
      if (Date.now() - (this.lastHistory || 0) > 3600e3) { this.lastHistory = Date.now(); await pushHistory(meta.id, snap, 'Hourly save'); }
      this.setSaveStatus(`Autosaved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
      this.saveWarning?.saved();
    } catch (err) {
      this.setSaveStatus(`Autosave failed: ${err.message}`);
      this.saveWarning?.saveFailed(err);
    }
  }

  /**
   * On start-up: the home screen, or straight into a simulation when the page was reloaded to open
   * one at its map size (?open=<id>).
   */
  async startup() {
    this.home = new Home(this);
    // Ask the browser to keep this site's storage (the simulations) when the disk runs low: without
    // it, a browser short of space may clear the site's data (Chrome grants it to sites you use)
    try { if (navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())) this.storagePersisted = await navigator.storage.persist(); else this.storagePersisted = true; } catch { /* not supported */ }
    const id = params.get('open');
    if (id) {
      window.history.replaceState(null, '', `?size=${GRID}`);
      try { await this.openSim(id); } catch (err) { console.warn('Opening the simulation failed', err); this.home.show(`Could not open the simulation: ${err.message}`); }
      await hideLoading(); // (never left covering the page)
    } else await this.home.show();
  }

  /** Open a simulation (reloading at its map size if it's a different size from this page's). */
  async openSim(id) {
    try { return await this.openSimNow(id); } catch (err) {
      console.warn('Opening the simulation failed', err);
      this.loadingLevel = false;
      await hideLoading();
      this.home.show(`Could not open the simulation: ${err.message}`);
    }
  }

  async openSimNow(id) {
    const meta = await getSim(id);
    if (!meta) { await hideLoading(); this.home.show('That simulation could not be found.'); return; }
    if (meta.N !== GRID) {
      // (the page reloads at the simulation's map size; the loading screen stays up through it)
      try { sessionStorage.setItem('loadingName', meta.name); } catch { /* no storage */ }
      await showLoading(`Opening \u201c${meta.name}\u201d`, `Switching to a ${meta.N}×${meta.N} map…`, 0.05);
      location.search = new URLSearchParams({ size: meta.N, open: id }).toString();
      return;
    }
    await showLoading(`${meta.fresh ? 'Creating' : 'Opening'} \u201c${meta.name}\u201d`, this.simMeta ? 'Saving the open simulation…' : 'Reading the save…', 0.1);
    if (this.simMeta && this.simMeta.id !== id) await this.autosave();
    this.loadingLevel = true;
    this.simMeta = meta;
    this.gridKey = meta.gridKey;
    this.grid = null;
    let snap = null, failed = false;
    try {
      await loadingStep(meta.fresh ? 'Preparing…' : 'Reading the save…', 0.2);
      snap = meta.fresh ? null : await fetchLevel(meta.saveKey);
      // (a save from a newer version of the app: opened here only after a warning)
      if (snap && tooNew(snap.meta.appVersion) && !confirm(`"${meta.name}" was saved by version ${snap.meta.appVersion}, newer than this one (${APP_VERSION}). Opening it in an older version may lose or break things the newer version added, and saving it here saves it in this older form. Open it anyway?`)) {
        this.loadingLevel = false; this.simMeta = null;
        await hideLoading();
        this.home.show(`"${meta.name}" was not opened (it was saved by version ${snap.meta.appVersion}, newer than this one). It is best opened in version ${snap.meta.appVersion} or later.`);
        return;
      }
      // (from a blank world and the settings' defaults: nothing of the simulation open before, its
      // volcanic zones, ash, settings and the rest, may linger in this one where its save says nothing)
      if (snap && snap.meta.N === GRID) { await loadingStep('Rebuilding the world…', 0.45); resetParams(this); blankWorld(this); applySnapshot(this, snap); }
      else { snap = null; await this.startNewSim(meta); }
    } catch (err) {
      console.warn('Opening the simulation failed', err);
      failed = !meta.fresh;
      this.setSaveStatus(`Could not open "${meta.name}": ${err.message}`);
    }
    this.openFailed = failed ? meta.id : null;
    if (failed) this.saveWarning?.show(`"${meta.name}" did not open properly, so it is not being saved (its save is untouched). Reload the page and try again, or restore an earlier save from the home screen.`);
    this.loadingLevel = false;
    await loadingStep('Loading the world grid…', 0.75);
    try { await loadGrid(this); gridStartup(this); this.toolbox?.renderGrid?.(); } catch (err) { console.warn('World grid unavailable', err); }
    // (the save as it was when this session began: something to roll back to)
    // (this tab now has the newest copy: saves from other tabs after this moment make it stale)
    this.staleSim = null; this.lastSaveAt = Date.now();
    if (snap) { await pushHistory(meta.id, snap, 'Start of a session'); this.lastHistory = Date.now(); }
    else this.lastHistory = 0;
    this.home.hide();
    this.sim.running = true;
    document.title = `${meta.name} — Geology Simulation Toolbox`;
    this.toolbox.setSimName?.(meta.name);
    this.menubar?.refresh();
    this.toolbox.refresh();
    await loadingStep('Drawing the map…', 0.9);
    await hideLoading();
    this.setSaveStatus(snap ? `Opened "${meta.name}" (saved ${new Date(snap.meta.savedAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })})` : `Created "${meta.name}"`);
    await this.autosave();
  }

  /** A new simulation: every setting back to its default, then the terrain and world asked for. */
  async startNewSim(meta) {
    const st = meta.settings || {};
    resetParams(this);
    this.presetKeys = [];
    blankWorld(this); // (a new simulation starts from a world with nothing of the last one in it)
    const w = this.world;
    for (const k of ['fireLog', 'parkSites', 'newParks', 'animals']) w[k] = [];
    for (const k of ['fireCount', 'nationalTarget', 'siteAvgCount', 'biomeHistory', 'treeHistory', 'snowHistory']) delete w[k];
    this.drawings.clear();
    this.gen = { preset: meta.preset, seed: meta.seed, size: GRID };
    this.applyPresetSettings(meta.preset);
    if (st.sea === 'on') { this.sim.seaEnabled = true; this.sim.seaLevel = st.seaLevel ?? this.sim.seaLevel; }
    else if (st.sea === 'off') this.sim.seaEnabled = false;
    else if (st.seaLevel !== undefined && this.sim.seaEnabled && st.seaLevel !== 12) this.sim.seaLevel = st.seaLevel;
    if (st.seasons !== undefined) this.seasonParams.enabled = st.seasons;
    if (st.civ !== undefined) civParams.enabled = st.civ;
    await loadingStep('Generating the terrain…', 0.35);
    generateTerrain(w, meta.preset, meta.seed);
    if (st.erosion !== undefined) w.erosionEnabled = st.erosion;
    if (st.wildlife) { const { addStarterFoodWeb } = await import('./sim/ecology.js'); addStarterFoodWeb(w); }
    if (st.beavers) { const { addBeavers } = await import('./sim/ecology.js'); addBeavers(w); }
    this.renderer.dispD = null; this.renderer.wVis = null;
    await loadingStep('Working out the wind and climate…', 0.6);
    updateWind(w, true);
    this.effects.deck.ready = false;
    this.afterLoad();
    // (the volcanic cone comes with its volcanic zone already drawn round the summit: a magma
    // chamber under it, its springs and vents, ready to fill and erupt)
    if (meta.preset === 'volcano') this.placePresetZone();
    await resetGrid(this);
  }

  /** A volcanic zone round the cone's summit (the Volcanic cone preset): an irregular outline. */
  placePresetZone() {
    const N = this.world.N, c = N / 2, R = N * 0.15, d = this.drawings;
    const k = 11, ph = Math.random() * 6.283;
    for (let q = 0; q < k; q++) {
      const a = (q / k) * 6.283 + (Math.random() - 0.5) * 0.25;
      const r = R * (0.8 + 0.25 * Math.sin(2 * a + ph) + 0.15 * Math.random());
      d.click({ x: c + Math.cos(a) * r, z: c + Math.sin(a) * r }, { vzone: true });
    }
    d.finish(true);
  }

  /** End every eruption going on now (Simulation → Stop all eruptions). */
  stopEruptions() { return stopEruption(this.world); }

  /** Back to the home screen (the open simulation is saved first). */
  async goHome() {
    await this.autosave();
    this.home.show();
  }

  /** The level as it is now, as a file (for exporting the open simulation). */
  async encodeCurrent() { return encodeLevel(snapshot(this)); }

  /** Travel to another cell of the world grid. */
  async travel(x, z) {
    if (this.travelling) return;
    await showLoading('Travelling', 'Saving this cell…', 0.1);
    try { return await travelTo(this, x, z, (msg) => { this.setSaveStatus(msg); loadingStep(msg, 0.5); }); }
    finally { await hideLoading(); }
  }

  setSaveStatus(text) { this.saveStatus = text; this.toolbox.setSaveStatus?.(text); }

  /**
   * Overcast fall and winter: from late September to mid-March a grey cloud deck covers the region,
   * the light is dim and flat and the sky grey. Storms darken it further at any time of year.
   */
  updateSky() {
    const ph = seasonParams.phase;
    const season = seasonalCloud(); // (the Climate timeline's overcast for this time of year)
    const storms = this.world.storms ? Math.min(1, this.world.storms.length / 6) : 0;
    const o = Math.min(1, season * 0.85 + storms * 0.35 * (this.renderer.cloudsOn ? 1 : 0.5));
    this.overcast = o;
    this.sun.intensity = 2.6 * (1 - 0.55 * o);
    this.hemi.intensity = 1.1 * (1 - 0.15 * o);
    // Wildfire smoke: a brown-orange sky and a dim, reddened sun
    const smog = this.effects.smogLevel || 0;
    this.sun.intensity *= 1 - 0.55 * smog;
    this.sun.color.copy(SUN_CLEAR).lerp(SUN_SMOKY, smog);
    let sky = SKY_CLEAR.clone().lerp(SKY_GREY, o).lerp(SKY_SMOKE, Math.min(1, smog * 1.1));
    // A giant eruption's ash darkens the sky and dims the sun for months (shown with clouds on)
    const ash = this.renderer.cloudsOn ? (this.world.ashSky || 0) : 0;
    // (a VEI 8's ash sky is nearly black: ashSky up to 1.4)
    if (ash > 0.01) { sky = sky.lerp(SKY_ASH, Math.min(0.94, 0.8 * ash)); this.sun.intensity *= 1 - Math.min(0.88, 0.62 * ash); this.hemi.intensity = 1.1 * (1 - Math.min(0.6, 0.38 * ash)); this.sun.color.lerp(SUN_SMOKY, Math.min(1, ash * 0.6)); }
    this.scene.background.copy(sky);
    this.scene.fog.color.copy(sky);
    this.effects.overcast = season;
  }

  /** Reload with a different map size, keeping the preset and seed. */
  async setMapSize(size) {
    // (a map's size is fixed: a new simulation at the new size, with the same terrain and seed)
    const name = `${this.simMeta ? this.simMeta.name : 'Simulation'} (${size}×${size})`;
    const meta = newSimMeta({ name, N: +size, preset: this.gen.preset, seed: this.gen.seed, settings: { sea: this.sim.seaEnabled ? 'on' : 'off', seaLevel: this.sim.seaLevel, seasons: this.seasonParams.enabled, civ: civParams.enabled } });
    await addSim(meta);
    await this.autosave();
    this.openSim(meta.id);
  }

  /**
   * Presets come with their own settings (the Cascades' westerly wind and dry summers, Puget Sound's
   * sea, tides and ocean fog). Settings the previous preset set are put back first, so switching to a
   * plain preset doesn't leave the sea or fog on.
   */
  applyPresetSettings(preset) {
    if (this.presetKeys) for (const [obj, key, val] of this.presetKeys) obj[key] = val;
    this.presetKeys = [];
    const set = (obj, vals) => { for (const [k, v] of Object.entries(vals || {})) { this.presetKeys.push([obj, k, obj[k]]); obj[k] = v; } };
    const pr = PRESETS[preset] || {};
    set(climateParams, pr.climate);
    set(coastParams, pr.coast);
    set(this.seasonParams, pr.seasons);
    set(this.weatherParams, pr.weather);
    set(oceanParams, pr.ocean);
    set(vegetationParams, pr.vegetation);
    set(fireParams, pr.fire);
    set(this.civParams, pr.civ);
    set(this.waterParams, pr.water);
    if (pr.sea) set(this.sim, { seaEnabled: pr.sea.enabled, seaLevel: pr.sea.level });
  }

  generate() {
    this.applyPresetSettings(this.gen.preset);
    this.toolbox?.refresh();
    // (nothing of the old map's eruptions left on the new one: its ash cover, the surge's heat, the
    // sulfur in the soil, and anything still erupting or flowing)
    {
      const w = this.world;
      for (const k of ['ashFall', 'surgeHeat', 'soilSulfur', 'dirtRoad', 'burnDepth']) if (w[k]) w[k] = null;
      // (and the slow averages of the site the forests answer to, sim/species.js: they describe the
      // old map, and a new one must not be classified by the last one's wetness)
      for (const k of ['soilAvg', 'nearAvg', 'vegAvg']) if (w[k]) w[k] = null;
      w.siteAvgCount = 0;
      w.resetEvents?.();
      for (const k of ['flows', 'bombs', 'debris']) if (Array.isArray(w[k])) w[k].length = 0;
      if (w.lava) { w.lava.fill(0); w.lavaTemp?.fill(0); }
    }
    generateTerrain(this.world, this.gen.preset, this.gen.seed);
    this.history.push(this.world);
    this.renderer.dispD = null; this.renderer.wVis = null; // (draw the new map's water as it is)
    this.applySea();
    updateWind(this.world, true);
    this.effects.deck.ready = false; // rebuild the cloud deck for the new terrain
    this.autosave(); // a new level replaces the kept one
    resetGrid(this).then(() => this.toolbox?.renderGrid?.()); // (and starts a new world grid around it)
  }

  applySea(loading = false) {
    this.world.seaLevel = this.sim.seaEnabled ? this.sim.seaLevel : -1000;
    this.world.meanSea = this.world.seaLevel;
    this.world.tide = 0;
    updateSeaReach(this.world);
    if (this.sim.seaEnabled) {
      // Fill (or lower) the sea straight away, even while paused. Lowering it drains the strip it
      // used to cover, rather than leaving the old seawater standing there.
      const H = this.world.height, D = this.world.water, sea = this.world.seaLevel;
      // (on loading a level, its water is already as it was: nothing to drain)
      const prev = loading ? sea : this.lastSea ?? sea;
      for (let i = 0; i < D.length; i++) {
        if (DRY[i]) continue; // (cut off from the sea)
        if (H[i] < sea) D[i] = sea - H[i];
        else if (H[i] < prev && Math.abs(H[i] + D[i] - prev) < 0.5) D[i] = 0;
      }
    }
    this.lastSea = this.sim.seaEnabled ? this.world.seaLevel : undefined;
    coastStep(this.world);
    if (!this.sim.seaEnabled && !loading) {
      // Drain the old ocean (when the sea is turned off; not on loading a level with no sea, where
      // it would empty every river, pond and lake lower than the sea-level setting)
      const H = this.world.height, D = this.world.water;
      for (let i = 0; i < D.length; i++) if (H[i] + D[i] <= this.sim.seaLevel + 0.01) D[i] = 0;
    }
    this.world.dirty = true;
  }

  bulkErode(n) {
    if (!this.world.erosionEnabled) return;
    this.history.push(this.world);
    const t0 = performance.now();
    runDroplets(this.world, n);
    for (let k = 0; k < 5; k++) thermalStep(this.world);
    // This stands for centuries, so plants have had time to re-establish rather than being wiped out
    this.world.prevHeight.set(this.world.height);
    console.log(`Eroded ${n} droplets in ${(performance.now() - t0).toFixed(0)} ms`);
  }

  clearWater() { this.world.clearWater(); this.world.sources.length = 0; this.applySea(); }
  undo() { this.history.undo(this.world); }
  redo() { this.history.redo(this.world); }
  /** Recompute temperatures after the climate changes, and redraw. */
  climateChanged() {
    updateWind(this.world, true);
    updateTemperature(this.world);
    updatePrecip(this.world);
    updateSnow(this.world, 30); // let the snowpack respond quickly to the new climate
    phenologyStep(this.world);
    updateForestComposition(this.world); // all of it, so the new climate shows at once
    this.world.dirty = true;
  }

  setBaseline() { this.world.setBaseline(); this.world.dirty = true; }

  exportPNG() {
    const N = GRID, H = this.world.height;
    let min = Infinity, max = -Infinity;
    for (const h of H) { if (h < min) min = h; if (h > max) max = h; }
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(N, N);
    for (let i = 0; i < N * N; i++) {
      const v = Math.round(((H[i] - min) / (max - min || 1)) * 255);
      img.data.set([v, v, v, 255], i * 4);
    }
    ctx.putImageData(img, 0, 0);
    const a = document.createElement('a');
    a.download = `heightmap-${min.toFixed(1)}-${max.toFixed(1)}.png`;
    a.href = c.toDataURL('image/png');
    a.click();
  }

  /**
   * Import a heightmap: any greyscale image (brighter = higher), resampled to this map's size. Its
   * greys are spread between the Lowest and Highest heights in the Map section (one of our own
   * exports carries its range in its file name), smoothed so an 8-bit image's 256 levels don't come
   * out as terraces. The land takes the new shape: water, geology, plants and the sea start afresh
   * on it (Undo takes it back).
   */
  importPNG() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => {
      const file = input.files[0];
      if (!file) return;
      const img = new Image();
      img.onload = () => {
        const w = this.world, N = w.N, n = N * N;
        const c = document.createElement('canvas');
        c.width = c.height = N;
        const ctx = c.getContext('2d');
        ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, N, N);
        const data = ctx.getImageData(0, 0, N, N).data;
        this.history.push(w);
        // (the range: from the file name if it's one of our exports, else the Lowest/Highest settings)
        const m = file.name.match(/heightmap-(-?[\d.]+)-(-?[\d.]+)/);
        const hr = this.heightmapRange || { lo: 0, hi: 60 };
        const lo = m ? parseFloat(m[1]) : hr.lo, hi = m ? parseFloat(m[2]) : hr.hi;
        // (grey: the image's luminance, so a coloured image works too)
        let v = new Float32Array(n);
        for (let i = 0; i < n; i++) v[i] = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255;
        // (smoothed a little: 256 grey levels would otherwise show as terraces)
        for (let pass = 0; pass < 2; pass++) {
          const o = new Float32Array(n);
          for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
            let s = 0, cnt = 0;
            for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, zz = z + dz; if (xx < 0 || zz < 0 || xx >= N || zz >= N) continue; s += v[zz * N + xx]; cnt++; }
            o[z * N + x] = s / cnt;
          }
          v = o;
        }
        for (let i = 0; i < n; i++) { w.height[i] = lo + v[i] * (hi - lo); w.prevHeight[i] = w.height[i]; }
        w.resetEvents();
        w.setBaseline();
        w.clearWater();
        generateGeology(w, 'imported', this.gen.seed);
        initVegetation(w, this.gen.seed);
        this.renderer.dispD = null; this.renderer.wVis = null;
        this.applySea();
        updateWind(w, true);
        this.effects.deck.ready = false;
        w.despiked = 4; // (an imported shape is taken as it is)
        w.dirty = true;
        this.setSaveStatus(`Imported heightmap ${file.name} (${img.width}×${img.height} → ${N}×${N}, heights ${lo}–${hi})`);
        URL.revokeObjectURL(img.src);
      };
      img.src = URL.createObjectURL(file);
    };
    input.click();
  }

  // --- Main loop -------------------------------------------------------------------------------

  /** One tick of the simulation: everything in the world moves on by one frame's worth. */
  simTick(dt, rawDt) {
    this.simFrame = (this.simFrame || 0) + 1;
    advanceSeason(dt);
    // Tides: the sea rises and falls about its mean level
    if (this.sim.seaEnabled) this.world.seaLevel = tideLevel(this.world, this.sim.seaLevel);
    // Water substeps, within a time budget so big maps stay responsive (the simulation then runs
    // slower than the Sim speed setting asks for, rather than the frame rate collapsing).
    // The budget is what sets the frame rate on a big map: the water is by far the dearest thing
    // in a frame, so the loop below runs as many steps as fit and the rest of the frame follows.
    // Smoothness (Display) is that budget.
    const t0 = performance.now();
    const budget = Math.max(4, this.sim.frameBudget ?? 24);
    let done = 0, last = 0;
    while (done < this.sim.substeps) {
      const s0 = performance.now();
      waterStep(this.world);
      done++;
      const now = performance.now();
      last = now - s0;
      // (stop before a step that would run past the budget, not after it has: a frame then
      // keeps to its budget instead of overshooting it by most of a step)
      if (now - t0 + last > budget) break;
    }
    this.stepsDone = (this.stepsDone ?? done) * 0.9 + done * 0.1;
    // Weather runs every other frame with the time of both (half the cost; storms move slowly)
    this.weatherDt = (this.weatherDt || 0) + done * this.waterParams.dt;
    if (this.simFrame % 2 === 0) {
      if (this.climateParams.storms > 0 || this.climateParams.windstorms > 0 || this.world.storms?.length || this.world.holdovers?.length || this.world.gales?.length) weatherStep(this.world, this.weatherDt);
      this.weatherDt = 0;
    }
    seismoSample(this.world); // (the seismograph's trace)
    if (this.simFrame % 3 === 0) watchProbeHeat(this.world); // (probes catch a passing blast or pyroclastic flow's heat)
    if (this.simFrame % 300 === 150) clearPillars(this.world); // (no columns of built ground left standing)
    if (this.simFrame % 30 === 21) levelWaterSpikes(this.world); // (no columns of water standing up out of a lake or river)
    if (!(this.world.despiked >= 4)) despike(this.world); // (once per world: lone one-cell needles left by older versions smoothed down)
    if (this.sim.dropletsPerFrame > 0) runDroplets(this.world, this.sim.dropletsPerFrame);
    // Landslides keep pace with the water: faster sim speed means more relaxation per frame
    if (this.sim.thermal && this.simFrame % 2 === 0) thermalStep(this.world, null, Math.min(1, 0.25 * this.sim.substeps / 6 * 2));
    if (this.simFrame % 10 === 0) {
      if (this.sim.vegetation) vegetationStep(this.world, 'climate'); // (temperature, rain, snow; the growing itself is three frames on)
      else { updateTemperature(this.world); updatePrecip(this.world); updateSnow(this.world, 1, true); } // terrain may have changed
      if (seasonParams.enabled || this.seasonWasOn) this.world.dirty = true;
      this.seasonWasOn = seasonParams.enabled;
    }
    if (this.simFrame % 10 === 3 && this.sim.vegetation && this.simFrame > 3) vegetationStep(this.world, 'grow');
    // (the other every-ten-frames steps each on a frame of its own, so no one frame carries them all)
    if (this.simFrame % 10 === 1) { phenologyStep(this.world); glacierBalance(this.world); }
    if (this.simFrame % 6 === 4) flourStep(this.world); // (glacial flour carried down the meltwater rivers)
    if (this.simFrame % 20 === 13) avalancheStep(this.world); // (deep snow on steep slopes lets go)
    if (this.simFrame % 10 === 6) coastStep(this.world);
    // Look for slopes about to fail a few times a second (scaled with sim speed)
    if (this.simFrame % 10 === 5 && this.sim.vegetation) compositionStep(this.world);
    if (this.simFrame % 10 === 3) seaStep(this.world);
    // Wind (recomputed only when the wind, sea or land changes) and its very slow erosion
    if (this.simFrame % 30 === 15) {
      civStep(this.world); this.addTownParks(); gridTick(this);
      if (this.world.footpathsChanged) { this.world.footpathsChanged = false; this.toolbox.renderFootpaths?.(); } // (trails no one walks have grown over)
      this.washAway(); // (towns, roads and parks the sea has covered)
      carbonStep(this.world); // (the land's carbon: released by clearing and fire, taken up by regrowth)
      // (climate change: the sea creeps up as it warms, applied a little at a time)
      this.seaRise = (this.seaRise || 0) + climateChangeStep(this.world, this.sim.seaEnabled);
      if (this.seaRise >= 0.05) { this.sim.seaLevel += this.seaRise; this.seaRise = 0; this.applySea(); }
      // (climate change moves the settings themselves: show it on the sliders)
      if (Math.abs((this.world.warmed || 0) - (this._shownWarmed || 0)) > 0.02) { this._shownWarmed = this.world.warmed || 0; document.querySelectorAll('[data-sync]').forEach((el) => el.sync()); }
    } // (towns, farms, roads and their pollution)
    if (this.simFrame % 30 === 25) diseaseStep(this.world); // (tree diseases you have introduced)
    if (this.simFrame % 30 === 5) steadySiteInputs(this.world); // (year-averaged wetness for the tree species)
    if (this.simFrame % 30 === 28) fireFollowerStep(this.world);
    if (this.simFrame % 30 === 27) { vzoneStep(this.world); if (this.world.vzNews) { this.setSaveStatus(this.world.vzNews); this.world.vzNews = null; }  if (this.world.civNews) { this.setSaveStatus(this.world.civNews); this.world.civNews = null; } } // (volcanic zones: chambers, springs, vents, quakes, eruptions) // (fireweed and fire poppies on recent small burns)
    if (this.simFrame % 30 === 18) drownedGrassStep(this.world); // (grassland the sea covers becomes beach)
    if (this.simFrame % 30 === 22) fungiStep(this.world); // (fungal diversity, and honey-mushroom root rot)
    if (this.simFrame % 30 === 24) riverStep(this.world); // (rivers fed by their catchments)
    if (this.simFrame % 30 === 12) { // (floods, quakes, beetles, trade and the rest, sim/dynamics.js)
      const news = dynamicsStep(this.world);
      if (news.length) this.setSaveStatus(news[news.length - 1]);
    }
    if (MOD.steps.length) runModSteps(this); // (what the mods do each step)
    if (this.simFrame % 30 === 0) pollinatorStep(this.world); // (bees and the like: where they live, pesticides)
    if (this.simFrame % 30 === 10) groundwaterStep(this.world); // (the aquifer: recharge, seepage, base flow, wells)
    if (this.simFrame % 30 === 20) fuelStep(this.world, civParams.enabled ? this.world.towns : [], { suppression: civParams.fireSuppression ?? 0.5, prescribed: civParams.prescribedBurns, fireSeason: drySeason() > 0.2 }); // (fuel on the forest floor, firefighting, prescribed burns)
    if (this.simFrame % 10 === 9) { this.ecoPart = ((this.ecoPart ?? -1) + 1) % 3; ecologyStep(this.world, this.ecoPart); }
    if (this.simFrame % 10 === 7) { updateWind(this.world); if (this.world.erosionEnabled) windErosion(this.world); }
    // Glacier ice creeps a little every frame (faster at higher sim speed)
    if (this.world.ice) glacierFlow(this.world, this.sim.substeps / 6);
    if (this.simFrame % 5 === 0) landslideCheck(this.world, 0.25 * this.sim.substeps / 6);
    // Eruptions, intrusions and faults advance in simulated time, faster at higher sim speed, and
    // by the clock, not the frame: 20 steps a second at standard speed (2 seconds of eruption a
    // second: a VEI 8 lasts about a quarter of a minute), however many frames there are, so a
    // heavy eruption slowing the frame rate doesn't drag it out (up to 6 steps a frame: below a
    // few frames a second it slows after all, rather than stall)
    const steps = Math.max(1, Math.round(this.sim.substeps / 3));
    this.eventAcc = Math.min(steps * 6, (this.eventAcc || 0) + Math.min(rawDt, 0.25) * 20 * steps);
    const todo = Math.floor(this.eventAcc);
    this.eventAcc -= todo;
    for (let k = 0; k < todo; k++) {
      const w = this.world;
      for (let e = w.events.length - 1; e >= 0; e--) if (w.events[e].update(w, 0.05)) w.events.splice(e, 1);
      lavaStep(w, 0.05);
      flowStep(w, 0.05);
      debrisStep(w, 0.05);
      fireStep(w, 0.05);
      trackFires(w);
    }
  }

  loop() {
    const rawDt = this.clock.getDelta(), dt = Math.min(rawDt, 0.1);
    this.frame++;
    this.fps = this.fps * 0.95 + (1 / Math.max(dt, 1e-3)) * 0.05;
    this.perfWarning?.update(rawDt);

    const hit = this.pick();
    if (hit) this.lastHit = hit;
    this.updateCursor(hit);
    if (this.lineStart && this.lineTrail) {
      // (the curve as you draw it)
      const q = this.lineTrail[this.lineTrail.length - 1];
      if (hit && Math.hypot(hit.x - q.x, hit.z - q.z) >= 1) {
        this.lineTrail.push({ x: hit.x, z: hit.z });
        if (this.trailPreview) { this.scene.remove(this.trailPreview); this.trailPreview.geometry.dispose(); }
        this.trailPreview = this.trailLine(this.lineTrail);
      }
    } else if (this.lineStart) {
      this.updateLinePreview(this.lineStart, hit || this.lastHit);
      // The cross-section follows the line live while dragging
      if (this.tool === 'section' && this.frame % 3 === 0) this.section.show(this.lineStart, hit || this.lastHit);
    }
    if (this.tool === 'inspect' && this.frame % 3 === 0) this.inspector.update(hit);
    else if (this.tool !== 'inspect') this.inspector.update(null);
    // Your own drawing always shows at once: the brushes mark the view for redrawing themselves, so
    // a stroke appears as you make it even with the simulation paused.
    if (this.painting && hit) { this.applyBrush(TOOLS[this.tool], this.brushCtx(hit, dt)); this.world.dirty = true; }

    if (this.sim.running && this.pendingInterstates && this.pendingInterstates.length) this.buildPendingInterstates();
    // Fast-forward (the slider on the season bar): the whole simulation, every process in it, runs
    // several ticks per frame drawn; the view is drawn once. It stops adding ticks once a frame has
    // taken a quarter of a second, so a big map slows down rather than freezing.
    this.ticksDone = 0;
    if (this.sim.running) {
      const want = Math.max(1, Math.round(this.sim.fastForward || 1)), t0 = performance.now();
      for (let k = 0; k < want; k++) {
        // (each tick gets the frame's whole time, so the calendar keeps pace with everything else:
        // the usual 0.1 s cap would lose time at the lower frame rates fast-forward brings)
        this.simTick(want > 1 ? Math.min(rawDt, 0.25) : dt, rawDt);
        this.ticksDone++;
        if (performance.now() - t0 > 250) break;
      }
      this.ticksAvg = (this.ticksAvg ?? this.ticksDone) * 0.9 + this.ticksDone * 0.1;
    }

    checkSpotlight(this); // (a highlighted zone, park or path deleted while highlighted: the map comes back)
    this.renderer.update();
    // (paused: everything in the world stands still, the eruption's particles, ash clouds and
    // bombs, the steam, the clouds and storms, the animals, the currents and the boats; only the
    // camera and your own drawing still move)
    const simDt = this.sim.running ? Math.min(0.3, dt * Math.max(1, this.ticksDone)) : 0; // (fast-forwarded: the clouds, animals and boats keep pace)
    // (the effects also get the real time that passed, so the clouds of a big eruption clear in the
    // same number of seconds whether or not the eruption itself is slowing the frame rate down)
    this.effects.update(simDt, this.sim.running ? Math.min(rawDt, 0.5) : 0);
    this.drawings.update(dt, this.camera, hit, this.tool === 'draw');
    this.currentPaths.update(simDt);
    this.wildlife.update(simDt);
    this.townLabels.update();
    this.fireLabels.update();
    this.topoLabels.update();
    // (roads first: where names would collide, the road keeps its name over a footpath)
    this.roadLabels.update();
    this.pathLabels.update();
    this.boats.update(simDt);
    if (this.frame % 30 === 0) { this.toolbox.drawGraphs(); this.toolbox.drawStats(); } // (population and map graphs)
    if (this.frame % 120 === 90) this.biomeChart.update(); // (biome and tree-species shares, recorded always, drawn while that window is open)
    if (this.sim.running && this.frame % 120 === 60) { recordStats(this.world); recordProbes(this.world); } // (whole-map statistics and probes, every couple of seconds)
    this.controls.update();
    this.effects.applyShake(this.camera, simDt);
    this.gl.render(this.scene, this.camera);
    if (this.compass) { this.compass.visible = this.renderer.showCompass !== false; this.compass.render(this.camera); } // (the compass rose, top left)
    this.effects.removeShake(this.camera);

    if (this.frame % 6 === 0) { this.monthBar.update(); this.updateSky(); }
    if (this.frame % 2 === 0) this.biomeChart.seismo?.draw();
    if (this.frame % 15 === 0) {
      const s = this.world.stats();
      this.toolbox.setStats(
        `<span>${this.fps.toFixed(0)} fps</span><span>water ${fmt(s.water)}</span>` +
        (this.stepsDone !== undefined && this.stepsDone < this.sim.substeps - 0.5 ? `<span title="Water steps per frame actually run: the map is too big for the requested sim speed">speed ${this.stepsDone.toFixed(1)}/${this.sim.substeps}</span>` : '') +
        `<span>sediment ${fmt(s.sed)}</span><span class="ero">eroded ${fmt(s.eroded)}</span>` +
        `<span class="dep">deposited ${fmt(s.deposited)}</span><span>springs ${this.world.sources.length}</span>` +
        (this.world.events.length ? `<span class="evt">events ${this.world.events.length}</span>` : '') +
        (this.world.storms?.length ? `<span>storms ${this.world.storms.length}</span>` : '') +
        ((this.world.warmed || 0) > 0.05 ? `<span class="evt" title="Climate change: warming from the towns' greenhouse gas (${Math.round(this.world.carbonPPM || 280)} ppm), added to the Temperature setting">+${this.world.warmed.toFixed(1)} °C</span>` : ''));
    }
  }
}

const SKY_CLEAR = new THREE.Color(0x9cc4e4), SKY_GREY = new THREE.Color(0x98a1aa), SKY_SMOKE = new THREE.Color(0xb59a78), SKY_ASH = new THREE.Color(0x4a4440);
const SUN_CLEAR = new THREE.Color(0xfff1dc), SUN_SMOKY = new THREE.Color(0xffa060);
function smoothstep(e0, e1, x) { const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1); return t * t * (3 - 2 * t); }
function fmt(v) { return v >= 1000 ? (v / 1000).toFixed(1) + 'k' : v.toFixed(0); }
function clampI(v, n) { return Math.min(n - 1, Math.max(0, Math.round(v))); }

// Mods first (they add species, tools, overlays and settings the app is then built with)
loadMods().catch((err) => console.warn('Mods could not be loaded', err)).finally(() => { window.app = new App(); });
// (full screen with the first click or key press, if the setting is on: ui/fullscreen.js)
armAutoFullscreen();

/** Whether grid point p is inside a volcanic zone's outline. */
function inZone(z, p) {
  const pts = z.pts;
  let inside = false;
  for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
    const A = pts[a], B = pts[b];
    if ((A.z > p.z) !== (B.z > p.z) && p.x < ((B.x - A.x) * (p.z - A.z)) / (B.z - A.z) + A.x) inside = !inside;
  }
  return inside;
}

/**
 * Lone one-cell needles (cells standing more than 3.5 above all four neighbours, which no real hill
 * does on this grid: older versions' sea stacks and caldera walls left some) are brought down to just
 * above their surroundings, once per world.
 */
/**
 * Pillars: a cell standing more than 3 above every one of its eight neighbours is brought down onto
 * them, and whatever was built on it cleared (an interstate is left to its own regrading). Built
 * ground never slumps, so where the land round a field, road or town has collapsed, blown away or
 * worn down, it could otherwise stand as a column. Run once on opening an old world (several passes)
 * and every 300 frames as a check (one pass).
 */
/**
 * Columns of water: a cell whose water stands far above the water (or ground) all round it, which
 * the flow can leave behind where something pours water into one spot faster than it spreads (a
 * lahar's mud, a geyser, meltwater into a crater). The excess is shared out to its neighbours, all of
 * it kept, so the surface lies level again.
 */
function levelWaterSpikes(w) {
  const N = w.N, H = w.height, D = w.water;
  let fixed = 0;
  for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) {
    const i = z * N + x, d = D[i];
    if (d < 0.6) continue;
    const s = H[i] + d;
    let top = -Infinity;
    for (const j of [i - 1, i + 1, i - N, i + N]) { const sj = H[j] + D[j]; if (sj > top) top = sj; }
    if (s <= top + 1.2) continue;
    // (down to just over the highest surface beside it, the rest shared four ways)
    const excess = Math.min(d, s - (top + 0.3));
    D[i] -= excess;
    for (const j of [i - 1, i + 1, i - N, i + N]) D[j] += excess / 4;
    fixed++;
  }
  if (fixed) w.dirty = true;
  return fixed;
}

function clearPillars(w, passes = 1) {
  const N = w.N, H = w.height;
  let fixed = 0;
  for (let pass = 0; pass < passes; pass++) {
    let n = 0;
    for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) {
      const i = z * N + x;
      const h0 = H[i];
      // (quick reject: not above its four sides by 3)
      if (h0 - H[i - 1] <= 3 || h0 - H[i + 1] <= 3 || h0 - H[i - N] <= 3 || h0 - H[i + N] <= 3) continue;
      let hi = -Infinity, sum = 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dz) continue; const h = H[i + dz * N + dx]; sum += h; if (h > hi) hi = h; }
      if (h0 - hi <= 3) continue;
      H[i] = sum / 8 + 0.5; if (w.prevHeight) w.prevHeight[i] = H[i];
      if (!(w.interstate && w.interstate[i])) { if (w.landUse) w.landUse[i] = 0; if (w.paved) w.paved[i] = 0; if (w.terraform) w.terraform[i] = 0; }
      n++;
    }
    fixed += n;
    if (!n) break;
  }
  if (fixed) w.dirty = true;
  return fixed;
}

function despike(w) {
  if (!w || w.despiked >= 4) return;
  const N = w.N, H = w.height;
  let fixed = 0;
  // (4: pillars of built ground, fields, roads and the like, left standing over land that collapsed
  // or blew away round them in 1.7.4 and before: anything standing more than 3 above every one of
  // its eight neighbours is brought down onto them, and what was built on it is wrecked; repeated so
  // a cluster comes down from its edges in)
  fixed += clearPillars(w, 12);
  if (w.despiked >= 3) { w.despiked = 4; if (fixed) w.dirty = true; return fixed; }
  // (clusters of spires: a cell standing more than 2.5 above five or more of its eight neighbours is
  // brought down toward them, pass after pass, so a block of spires wears down from all sides; a
  // straight cliff edge, with only about three lower neighbours, is left as it is)
  for (let pass = 0; pass < 8; pass++) {
    for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) {
      const i = z * N + x;
      if (w.builtUp && w.builtUp(i)) continue;
      let low = 0, sum = 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const h = H[i + dz * N + dx];
        sum += h;
        if (H[i] - h > 2.5) low++;
      }
      if (low >= 5) { const m = sum / 8; H[i] = m + 0.8; if (w.prevHeight) w.prevHeight[i] = H[i]; fixed++; }
    }
  }
  for (let pass = 0; pass < 3; pass++) {
    for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) {
      const i = z * N + x;
      if (w.builtUp && w.builtUp(i)) continue;
      // (standing above its second-highest side catches pairs and zigzags of needles too)
      const nb = [H[i - 1], H[i + 1], H[i - N], H[i + N]].sort((p, q) => q - p);
      if (H[i] - nb[1] > 3.5) { H[i] = nb[1] + 0.8; if (w.prevHeight) w.prevHeight[i] = H[i]; fixed++; }
    }
  }
  w.despiked = 4; // (3: the clean-up of spire clusters too; 4: pillars of built ground)
  if (fixed) w.dirty = true;
  return fixed;
}

