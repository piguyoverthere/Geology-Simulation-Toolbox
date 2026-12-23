// Biomes & trees window: a small window at the top right of the map with two line graphs over
// time, one line per biome (share of the land, the same categories as the Biomes overlay) and one
// line per tree species (share of the trees). The shares are recorded every couple of seconds
// whether or not the window is open (world.biomeHistory, world.treeHistory, saved with the level),
// so the graph has the whole story when it's opened. Long histories are thinned (every other
// point dropped) rather than cut, so the graph always runs from the start. Hover a name below the
// graph to pick out its line.

import { BIOMES, classifyBiome } from '../render/biomes.js';
import { SPECIES, treeShares, steadyCover, hardinessText } from '../sim/species.js';
import { seasonParams, snowAt, seasonName } from '../sim/climate.js';
import { ledgerStep, speciesClimate, CAUSES, ledgerWindow, KEEP_YEARS } from '../sim/changeLedger.js';
import { animalWhy } from '../sim/ecology.js';

// (colours too dark to see on the dark panel are lifted towards white, keeping their hue)
const lift = (c) => {
  const lum = (q) => 0.2126 * q[0] + 0.7152 * q[1] + 0.0722 * q[2];
  if (lum(c) >= 0.55) return c;
  let lo = 0, hi = 1;
  for (let k = 0; k < 12; k++) { const t = (lo + hi) / 2; lum(c.map((v) => v + (1 - v) * t)) < 0.55 ? (lo = t) : (hi = t); }
  return c.map((v) => v + (1 - v) * hi);
};
import { spotlight, speciesMask, biomeMask } from './spotlight.js';
const rgb = (c, a = 1) => { c = lift(c); return `rgba(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)}, ${a})`; };
const MAX_POINTS = 400;

/**
 * Share of the land in each biome (0…1), the sea's share of the map, and the share of the land under
 * snow and under glacier ice. With noSnow (the default) snow is looked through to the biome beneath,
 * so the biome lines don't swing with the winters; snow has a graph of its own.
 */
export function biomeShares(world, noSnow = true) {
  const N = world.N, H = world.height;
  const sea = world.meanSea !== undefined && world.meanSea > -999 ? world.meanSea : -1e9;
  const count = {};
  let land = 0, seaN = 0, snowN = 0, iceN = 0;
  const ice = world.ice;
  for (let z = 0; z < N; z += 2) for (let x = 0; x < N; x += 2) { // (every fourth cell is plenty)
    const i = z * N + x;
    if ((H[i] < sea && !DRY[i])) { seaN++; continue; }
    const gx = (H[x < N - 1 ? i + 1 : i] - H[x > 0 ? i - 1 : i]) * 0.5;
    const gz = (H[z < N - 1 ? i + N : i] - H[z > 0 ? i - N : i]) * 0.5;
    const slope = Math.sqrt(gx * gx + gz * gz);
    const b = classifyBiome(world, i, slope, noSnow);
    count[b] = (count[b] || 0) + 1;
    if (snowAt(world, i, slope) > 0.5) snowN++;
    if (ice && ice[i] > 0.05) iceN++;
    land++;
  }
  const shares = Object.entries(count).map(([id, c]) => ({ id, share: c / Math.max(1, land) })).sort((a, b) => b.share - a.share);
  return { shares, sea: seaN / Math.max(1, land + seaN), snow: snowN / Math.max(1, land), ice: iceN / Math.max(1, land) };
}

/**
 * How much of the land each tree species covers (weighted by tree cover): so a fire, an eruption's
 * ash or blast, or a felling shows as the lines falling, not just a reshuffle of the shares.
 */
export function speciesShares(world) {
  const N = world.N, LU = world.landUse, K = SPECIES.length, H = world.height;
  const sea = world.meanSea !== undefined && world.meanSea > -999 ? world.meanSea : -1e9;
  const sum = new Float64Array(K), sh = new Float32Array(K);
  let land = 0;
  for (let z = 1; z < N; z += 3) for (let x = 1; x < N; x += 3) { // (every ninth cell)
    const i = z * N + x;
    if ((H[i] < sea && !DRY[i])) continue;
    land++;
    const v = steadyCover(world, i); // (steady through the seasons; regrowth, and real losses, counted at once)
    if (v < 0.4 || (LU && LU[i] && LU[i] !== 10)) continue;
    const w = Math.min(1, (v - 0.35) * 2);
    treeShares(world, i, sh);
    for (let k = 0; k < K; k++) sum[k] += sh[k] * w;
  }
  return SPECIES.map((s, k) => ({ id: s.id, share: land > 0 ? sum[k] / land : 0 })).sort((a, b) => b.share - a.share);
}

/** Add one point to a history { t: [], s: { id: [] } }, thinning it when it grows long. */
function record(h, time, shares) {
  const n = h.t.length;
  h.t.push(time);
  for (const id of Object.keys(h.s)) h.s[id].push(0);
  for (const { id, share } of shares) {
    if (!h.s[id]) h.s[id] = new Array(n + 1).fill(0);
    h.s[id][n] = +share.toFixed(4);
  }
  if (h.t.length > MAX_POINTS) {
    const keep = (a) => a.filter((_, k) => k % 2 === 0 || k === a.length - 1);
    h.t = keep(h.t);
    for (const id of Object.keys(h.s)) h.s[id] = keep(h.s[id]);
  }
}

const SNOW = {
  snow: { label: 'Snow cover', color: [0.92, 0.95, 1.0], help: 'Land under lying snow.' },
  ice: { label: 'Glacier ice', color: [0.45, 0.70, 0.95], help: 'Land under glacier ice.' },
};
const TABS = {
  biomes: { label: 'Biomes', key: 'biomeHistory', info: (id) => BIOMES[id], color: (id) => BIOMES[id]?.color, what: 'of the land' },
  snow: { label: 'Snow & ice', key: 'snowHistory', info: (id) => SNOW[id], color: (id) => SNOW[id]?.color, what: 'of the land' },
  trees: { label: 'Trees', key: 'treeHistory', info: (id) => SPECIES.find((s) => s.id === id), color: (id) => SPECIES.find((s) => s.id === id)?.mapColor, what: 'of the land' },
  // (no graph of its own here: a list of the animals, each with what's affecting it)
  animals: { label: 'Animals', key: null, info: () => null, color: () => null, what: '' },
};
const pct = (v) => (Math.abs(v) * 100 < 0.1 && v !== 0 ? '<0.1' : (Math.abs(v) * 100).toFixed(1));
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** A list of bars: [{label, v, color}] as shares of their total. */
function bars(rows, total, unit = '') {
  return rows.map((r) => `<div class="why-bar" title="${esc(r.label)}"><span class="why-lab">${esc(r.label)}</span><span class="why-track"><span style="width:${Math.max(2, Math.round((r.v / Math.max(1e-9, total)) * 100))}%;background:${r.color}"></span></span><span class="why-val">${Math.round((r.v / Math.max(1e-9, total)) * 100)}%${unit ? ` <small>${unit(r.v)}</small>` : ''}</span></div>`).join('');
}
// (the animal panel's causes of death)
const DEATHS = {
  starve: ['Starvation (not enough food)', '#d8b040'], predators: ['Predators', '#d0532c'], crowding: ['Crowding (more than the land can carry)', '#b8a04a'],
  heat: ['Too hot (heat stress)', '#e06a6a'], cold: ['Too cold (cold stress)', '#8fb8e0'], snow: ['Deep snow', '#bcd8f0'], frost: ['Hard frost', '#8fb8e0'], disease: ['Disease outbreaks', '#a58fb8'],
  pollution: ['Pollution', '#7a6a2a'], oxygen: ['Low oxygen in the water', '#2f6fb0'], roads: ['Roadkill', '#8a8a8a'],
};
const LIMITS = { food: ['Food', '#6fbf6a'], habitat: ['Habitat (somewhere to live)', '#6f8f3a'], heat: ['Too hot', '#e06a6a'], cold: ['Too cold', '#8fb8e0'], roads: ['Roads (noise and traffic)', '#8a8a8a'] };

import { Seismograph } from './seismograph.js';
import { DRY } from '../sim/seaReach.js';

export class BiomeChart {
  constructor(app, parent) {
    this.app = app;
    const win = (this.win = document.createElement('div'));
    win.className = 'biome-win';
    const head = document.createElement('button');
    head.className = 'graph-head';
    this.body = document.createElement('div');
    this.body.className = 'biome-body';
    let open = false;
    try { open = localStorage.getItem('geo.biomes') === '1'; this.tab = localStorage.getItem('geo.biomeTab') || 'biomes'; } catch { /* storage blocked */ }
    if (!TABS[this.tab] && this.tab !== 'seismo') this.tab = 'biomes';
    this.setOpen = (o) => {
      this.open = o; this.body.hidden = !o; win.classList.toggle('open', o);
      head.textContent = o ? 'Biomes & trees ▾' : 'Biomes & trees ▸';
      try { localStorage.setItem('geo.biomes', o ? '1' : '0'); } catch { /* storage blocked */ }
      if (o) this.draw(); else this.seismo?.setOpen(false);
    };
    head.title = 'How the share of the land in each biome, and of the trees in each species, changes over time; and the seismograph.';
    head.addEventListener('click', () => this.setOpen(!this.open));
    // Tabs, graph and legend
    this.tabs = document.createElement('div');
    this.tabs.className = 'biome-tabs';
    for (const [k, t] of Object.entries(TABS)) {
      const b = document.createElement('button');
      b.textContent = t.label;
      b.dataset.tab = k;
      b.addEventListener('click', () => { this.tab = k; try { localStorage.setItem('geo.biomeTab', k); } catch { /* storage blocked */ } this.draw(); });
      this.tabs.append(b);
    }
    // (and the seismograph, as a tab of its own)
    {
      const b = document.createElement('button');
      b.textContent = 'Seismograph';
      b.dataset.tab = 'seismo';
      b.addEventListener('click', () => { this.tab = 'seismo'; try { localStorage.setItem('geo.biomeTab', 'seismo'); } catch { /* storage blocked */ } this.draw(); });
      this.tabs.append(b);
    }
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'biome-graph';
    // (hover: a line at the pointer, with every line's value at that time)
    this.canvas.addEventListener('mousemove', (e) => { this.cursorX = e.offsetX; this.paint(); });
    this.canvas.addEventListener('mouseleave', () => { this.cursorX = null; this.paint(); });
    this.legend = document.createElement('div');
    this.legend.className = 'biome-legend';
    this.note = document.createElement('div');
    this.note.className = 'biome-note';
    // (one window for every "What's affecting it" panel: how many years back the gains, losses,
    // births and deaths are added up over; remembered between visits)
    this.whyYears = Math.max(1, Math.min(KEEP_YEARS, +localStorage.getItem('geo.whyYears') || 20));
    this.yearsBar = document.createElement('label');
    this.yearsBar.className = 'why-years';
    this.yearsBar.title = 'How many years back the gains, losses, births and deaths are added up over (the same for every biome, tree and animal)';
    this.yearsBar.innerHTML = `<span>Last</span><input type="range" min="1" max="${KEEP_YEARS}" step="1"><b></b>`;
    const yIn = this.yearsBar.querySelector('input'), yOut = this.yearsBar.querySelector('b');
    yIn.value = this.whyYears;
    yOut.textContent = `${this.whyYears} ${this.whyYears === 1 ? 'year' : 'years'}`;
    yIn.addEventListener('input', () => {
      this.whyYears = +yIn.value;
      yOut.textContent = `${this.whyYears} ${this.whyYears === 1 ? 'year' : 'years'}`;
      localStorage.setItem('geo.whyYears', String(this.whyYears));
      if (this.detail) this.renderWhy();
    });
    this.yearsBar.hidden = true;
    this.body.append(this.tabs, this.canvas, this.yearsBar, this.legend, this.note);
    win.append(head, this.body);
    parent.append(win);
    this.seismo = new Seismograph(app, this.body);
    this.hot = null;
    this.setOpen(open);
  }

  /** Record the shares now (always), and redraw if open. */
  update() {
    const w = this.app.world;
    let time = +((seasonParams.year || 1) + (seasonParams.phase || 0)).toFixed(3);
    w.biomeHistory ||= { t: [], s: {} };
    w.treeHistory ||= { t: [], s: {} };
    w.snowHistory ||= { t: [], s: {} };
    // Only a real jump back in time — a different level loaded, or the year itself reset — empties
    // the history. A date a little earlier than the last point is the clock itself stumbling (a long
    // frame), and the graph just carries on from where it was rather than throwing away its record.
    const prev = w.biomeHistory.t.length ? w.biomeHistory.t[w.biomeHistory.t.length - 1] : null;
    if (prev !== null && time < prev - 2) {
      for (const h of [w.biomeHistory, w.treeHistory, w.snowHistory]) { h.t = []; h.s = {}; }
    } else if (prev !== null && time < prev) time = prev;
    if (w.biomeHistory.s.snow) delete w.biomeHistory.s.snow; // (snow has its own graph now)
    const b = biomeShares(w);
    this.sea = b.sea;
    record(w.biomeHistory, time, b.shares.filter((s) => BIOMES[s.id]));
    const sp = speciesShares(w);
    // (a history kept before the graph was of the land: scaled down once by how much of the land had
    // trees, so the old points and the new meet without a jump)
    if (!w.treeHistory.ofLand) {
      const total = sp.reduce((t, s) => t + s.share, 0);
      for (const id of Object.keys(w.treeHistory.s)) w.treeHistory.s[id] = w.treeHistory.s[id].map((v) => v * total);
      w.treeHistory.ofLand = true;
    }
    record(w.treeHistory, time, sp);
    record(w.snowHistory, time, [{ id: 'snow', share: b.snow }, { id: 'ice', share: b.ice }]);
    ledgerStep(w); // (what's been gaining and losing ground, and why)
    if (this.open) this.draw();
  }

  /** Redraw the graph and its list of names. */
  draw() {
    for (const b of this.tabs.children) b.classList.toggle('on', b.dataset.tab === this.tab);
    // (the Seismograph tab: its trace and shocks in place of the graph)
    const seis = this.tab === 'seismo', animals = this.tab === 'animals';
    this.canvas.hidden = seis || animals; this.canvas.style.display = seis || animals ? 'none' : ''; this.legend.hidden = seis; this.note.hidden = seis;
    this.seismo.setOpen(seis && this.open);
    if (seis) return;
    if (this.detail && this.detail.tab !== this.tab) this.detail = null;
    this.yearsBar.hidden = !this.detail;
    this.yearsBar.style.display = this.detail ? '' : 'none';
    if (this.detail) { this.hot = this.detail.id; if (!animals) this.paint(); this.renderWhy(); return; }
    if (animals) { this.renderAnimals(); return; }
    const ids = this.paint();
    const tab = TABS[this.tab], h = this.app.world[tab.key];
    this.legend.textContent = '';
    if (!ids) { this.note.textContent = ''; return; }
    // Legend: every line, largest now first, with its share now (hover one to pick out its line)
    const n = h.t.length;
    const now = ids.map((id) => ({ id, v: h.s[id][n - 1] || 0 })).sort((a, b) => b.v - a.v);
    for (const { id, v } of now) {
      const info = tab.info(id);
      const row = document.createElement('div');
      row.className = 'biome-row';
      row.title = info ? `${info.help || ''}${info.cold !== undefined ? ` ${hardinessText(info)}` : ''}` : '';
      row.innerHTML = `<span class="biome-sw" style="background:${rgb(tab.color(id))}"></span><span class="biome-name"></span><span class="biome-pct">${v * 100 < 0.1 ? '<0.1' : (v * 100).toFixed(1)}%</span>`;
      row.querySelector('.biome-name').textContent = info?.label || id;
      row.addEventListener('mouseenter', () => {
        this.hot = id; row.classList.add('hot'); this.paint();
        // (and the map shows just this biome, species, or the snow or ice)
        const w = this.app.world;
        try {
          const M = this.tab === 'trees' ? (id === 'open' ? null : speciesMask(w, id))
            : this.tab === 'snow' ? Float32Array.from(id === 'ice' ? (w.ice || []) : (w.snow || []), (v) => (v > (id === 'ice' ? 0.05 : 0.1) ? 1 : 0))
            : biomeMask(w, id, true);
          spotlight(this.app, M);
        } catch { /* nothing to show */ }
      });
      row.addEventListener('mouseleave', () => { if (this.hot === id) this.hot = null; row.classList.remove('hot'); this.paint(); spotlight(this.app, null); });
      // (click: what's affecting it)
      if (this.tab !== 'snow') { row.classList.add('more'); row.title = `${row.title ? row.title + '\n' : ''}Click to see what\u2019s affecting it.`; }
      if (this.tab !== 'snow') row.addEventListener('click', () => { spotlight(this.app, null); this.detail = { tab: this.tab, id }; this.draw(); });
      this.legend.append(row);
    }
    this.note.textContent = this.tab === 'biomes'
      ? `Share of the land (looking through snow to the biome beneath)${this.sea > 0 ? ` · the sea covers ${Math.round(this.sea * 100)}% of the map` : ''}`
      : this.tab === 'snow' ? 'Share of the land under snow and under glacier ice'
      : 'Share of the land covered by each tree species (by tree cover): fires, ash and felling show as the lines falling';
    if (this.tab !== 'snow') this.note.textContent += ' · Click a name to see what\u2019s affecting it.';
  }

  /** The Animals tab: each animal, its numbers now and which way they're going; click one for why. */
  renderAnimals() {
    const w = this.app.world, hist = w.popHistory || {};
    this.legend.textContent = '';
    const list = w.animals || [];
    for (const a of list) {
      const h = hist[a.id] || [], now = h.length ? h[h.length - 1] : 0, was = h.length > 20 ? h[h.length - 21] : h[0] || 0;
      const trend = was > 0 ? (now - was) / was : 0;
      const row = document.createElement('div');
      row.className = 'biome-row more';
      row.innerHTML = `<span class="biome-sw" style="background:${rgb(a.color)}"></span><span class="biome-name"></span><span class="biome-pct">${Math.round(now)} ${trend > 0.05 ? '▲' : trend < -0.05 ? '▼' : '·'}</span>`;
      row.querySelector('.biome-name').textContent = a.name;
      row.addEventListener('click', () => { this.detail = { tab: 'animals', id: a.id }; this.draw(); });
      this.legend.append(row);
    }
    this.note.textContent = list.length ? 'Each animal\u2019s numbers now (▲ rising, ▼ falling over the last while) · Click one to see what\u2019s affecting it.' : 'No animals on this map (add them under Life → Wildlife).';
  }

  /** What's affecting the picked biome, tree species or animal. */
  renderWhy() {
    const w = this.app.world, { tab, id } = this.detail;
    const back = '<button class="why-back">‹ All</button>';
    let html = '';
    if (tab === 'animals') {
      const a = (w.animals || []).find((q) => q.id === id);
      if (!a) { this.detail = null; this.draw(); return; }
      const h = (w.popHistory || {})[id] || [], now = h.length ? h[h.length - 1] : 0, was = h.length > 20 ? h[h.length - 21] : h[0] || 0;
      const Y = this.whyYears, aw = animalWhy(w, a, Y), t = aw.t, lim = aw.lim;
      const spanTxt = aw.span > 0 && aw.span < Y - 0.5 ? ` (only ${Math.max(1, Math.round(aw.span))} recorded so far)` : '';
      const deaths = Object.keys(DEATHS).reduce((s, k) => s + (t[k] || 0), 0), births = t.births || 0;
      html += `<div class="why-head">${back}<b>${esc(a.name)}</b></div>`;
      html += `<div class="why-sum">Numbers now ${Math.round(now)}${h.length > 2 ? `, ${now >= was ? 'up' : 'down'} ${was > 0 ? Math.round(Math.abs(now - was) / was * 100) : 0}% lately` : ''}. ${births + deaths > 0 ? `Over the last ${Y} ${Y === 1 ? 'year' : 'years'}${spanTxt}: ` + (births > deaths * 1.05 ? 'more were born than died, so it\u2019s growing.' : deaths > births * 1.05 ? 'more died than were born, so it\u2019s falling.' : 'births and deaths about balanced.') : `Nothing recorded in the last ${Y} ${Y === 1 ? 'year' : 'years'}: let it run a little.`}</div>`;
      if (deaths > 0) {
        const rows = Object.entries(DEATHS).map(([k, [label, color]]) => ({ label, color, v: t[k] || 0 })).filter((r) => r.v > deaths * 0.005).sort((x, y) => y.v - x.v);
        html += `<div class="why-title">What kills them</div>${bars(rows, deaths)}`;
      }
      const limSum = Object.values(lim).reduce((s, v) => s + v, 0);
      if (limSum > 0) {
        const rows = Object.entries(LIMITS).map(([k, [label, color]]) => ({ label, color, v: lim[k] || 0 })).filter((r) => r.v > 0.005).sort((x, y) => y.v - x.v);
        html += `<div class="why-title">What holds their numbers down where they live</div>${bars(rows, limSum)}`;
      }
      if (a.starving > 0.05) html += `<div class="why-note">${Math.round(a.starving * 100)}% of them are going hungry.</div>`;
      if (a.outbreak > 0) html += '<div class="why-note">A disease outbreak is running through them.</div>';
      this.note.textContent = `Added up over the last ${Y} ${Y === 1 ? 'year' : 'years'} (the slider, the same for every panel). Deaths are shares of all deaths; the limits are, where each one lives, which of food, habitat, warmth or coolness, and roads is shortest.`;
    } else {
      const T = TABS[tab], info = T.info(id), hh = w[T.key];
      const n = hh ? hh.t.length : 0, s = hh && hh.s[id] ? hh.s[id] : [];
      const now = n ? s[n - 1] || 0 : 0, tNow = n ? hh.t[n - 1] : 0;
      const Y = this.whyYears;
      let k10 = 0;
      for (let k = 0; k < n; k++) if (hh.t[k] >= tNow - Y) { k10 = k; break; }
      const d10 = now - (s[k10] || 0), d0 = now - (s[0] || 0);
      html += `<div class="why-head">${back}<span class="biome-sw" style="background:${rgb(T.color(id) || [0.5, 0.5, 0.5])}"></span><b>${esc(info?.label || id)}</b></div>`;
      html += `<div class="why-sum">${pct(now)}% of the land now; ${d10 >= 0 ? '+' : '−'}${pct(d10)} points in the last ${((yy) => `${yy} ${yy === 1 ? 'year' : 'years'}`)(Math.max(1, Math.round(tNow - (hh?.t[k10] ?? tNow))))}, ${d0 >= 0 ? '+' : '−'}${pct(d0)} since year ${Math.floor(hh?.t[0] ?? 1)}.</div>`;
      const e = ledgerWindow(w, tab === 'trees' ? 'tree' : 'biome', id, Y);
      const spanTxt = e.span > 0 && e.span < Y - 0.5 ? ` (only ${Math.max(1, Math.round(e.span))} recorded so far)` : '';
      const sum = (o) => Object.values(o || {}).reduce((q, v) => q + v, 0);
      const rowsOf = (o) => Object.entries(o || {}).map(([c, v]) => ({ label: CAUSES[c]?.label || c, color: CAUSES[c]?.color || '#888', v })).filter((r) => r.v > 0).sort((x, y) => y.v - x.v);
      const loss = sum(e?.loss), gain = sum(e?.gain);
      const ofLand = (v) => `${pct(v)}%`;
      if (loss + gain > 0) {
        html += `<div class="why-sum">Over the last ${Y} ${Y === 1 ? 'year' : 'years'}${spanTxt} it has gained about ${pct(gain)}% of the land and lost about ${pct(loss)}%.</div>`;
        if (loss > 0) html += `<div class="why-title">What it has lost ground to</div>${bars(rowsOf(e.loss), loss, ofLand)}`;
        if (gain > 0) html += `<div class="why-title">What it has gained ground from</div>${bars(rowsOf(e.gain), gain, ofLand)}`;
      } else html += `<div class="why-note">No gains or losses recorded in the last ${Y} ${Y === 1 ? 'year' : 'years'}: let the simulation run a while.</div>`;
      if (tab === 'trees') {
        const c = speciesClimate(w, id);
        if (c) {
          const rows = [['Suits it', c.ok, '#6fbf6a'], ['Too cold', c.cold, '#8fb8e0'], ['Too warm', c.warm, '#e06a6a'], ['Too dry', c.dry, '#d8b040'], ['Too wet', c.wet, '#4f8ce0']]
            .map(([label, v, color]) => ({ label, v, color })).filter((r) => r.v > 0.005);
          html += `<div class="why-title">The climate across the land, for it</div>${bars(rows, 1)}`;
        }
      }
      this.note.textContent = `Each change on the land is put down to what was going on there at the time, added up over the last ${Y} ${Y === 1 ? 'year' : 'years'} (the slider, the same for every panel; up to ${KEEP_YEARS} years are kept). Amounts are shares of the land.`;
    }
    this.legend.innerHTML = html;
    this.legend.querySelector('.why-back')?.addEventListener('click', () => { this.detail = null; this.hot = null; this.draw(); });
  }

  /** Draw the graph; returns the ids drawn (null if there's nothing yet). */
  paint() {
    const tab = TABS[this.tab], w = this.app.world, h = w[tab.key];
    const cv = this.canvas, dpr = window.devicePixelRatio || 1, W = 318, Hh = 140;
    cv.width = W * dpr; cv.height = Hh * dpr; cv.style.width = `${W}px`; cv.style.height = `${Hh}px`;
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, Hh);
    const L = 30, R = 6, T = 6, B = 16, pw = W - L - R, ph = Hh - T - B;
    if (!h || h.t.length < 2) {
      g.fillStyle = '#8a93a0'; g.font = '11px sans-serif';
      g.fillText('Collecting…', L, T + ph / 2);
      return null;
    }
    const n = h.t.length, t0 = h.t[0], t1 = h.t[n - 1];
    // (lines worth drawing: any that reached half a percent)
    const ids = Object.keys(h.s).filter((id) => tab.color(id) && (this.tab === 'snow' || Math.max(...h.s[id]) >= 0.005));
    let top = 0;
    for (const id of ids) for (const v of h.s[id]) top = Math.max(top, v);
    top = Math.min(1, Math.ceil((top * 1.1) * 10) / 10 || 0.1);
    const X = (t) => L + ((t - t0) / Math.max(1e-6, t1 - t0)) * pw, Y = (v) => T + ph - (v / top) * ph;
    // Axes and grid
    g.strokeStyle = 'rgba(255,255,255,0.08)'; g.fillStyle = '#8a93a0'; g.font = '9.5px sans-serif'; g.lineWidth = 1;
    for (let k = 0; k <= 4; k++) {
      const v = (top * k) / 4, y = Y(v);
      g.beginPath(); g.moveTo(L, y + 0.5); g.lineTo(L + pw, y + 0.5); g.stroke();
      g.fillText(`${Math.round(v * 100)}%`, 2, y + 3);
    }
    g.fillText(`yr ${Math.floor(t0)}`, L, Hh - 3);
    const endLabel = `yr ${Math.floor(t1)}`;
    g.fillText(endLabel, L + pw - g.measureText(endLabel).width, Hh - 3);
    // Lines (the one hovered drawn last and bold, the rest faded while one is picked out)
    const order = ids.filter((id) => id !== this.hot).concat(ids.includes(this.hot) ? [this.hot] : []);
    for (const id of order) {
      const c = tab.color(id), hot = id === this.hot;
      g.strokeStyle = rgb(c, this.hot && !hot ? 0.18 : 0.95);
      g.lineWidth = hot ? 2.4 : 1.4;
      g.beginPath();
      const s = h.s[id];
      for (let k = 0; k < n; k++) { const x = X(h.t[k]), y = Y(s[k] || 0); if (k) g.lineTo(x, y); else g.moveTo(x, y); }
      g.stroke();
    }
    // The pointer: a line at that time, a dot on each line, and the values then
    if (this.cursorX !== null && this.cursorX !== undefined && this.cursorX >= L && this.cursorX <= L + pw) {
      const tc = t0 + ((this.cursorX - L) / pw) * (t1 - t0);
      let k = 0;
      for (let j = 1; j < n; j++) if (Math.abs(h.t[j] - tc) < Math.abs(h.t[k] - tc)) k = j;
      const x = X(h.t[k]);
      g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x + 0.5, T); g.lineTo(x + 0.5, T + ph); g.stroke();
      const vals = ids.map((id) => ({ id, v: h.s[id][k] || 0 })).sort((a, b) => (b.id === this.hot) - (a.id === this.hot) || b.v - a.v);
      for (const { id, v } of vals) { g.fillStyle = rgb(tab.color(id), 1); g.beginPath(); g.arc(x, Y(v), 2.2, 0, Math.PI * 2); g.fill(); }
      // (the readout box: the time, then the biggest values)
      const rows = vals.filter((r) => r.v >= 0.001).slice(0, 6), time = `Year ${Math.floor(h.t[k])} · ${seasonName(((h.t[k] % 1) + 1) % 1)}`;
      g.font = '9.5px sans-serif';
      const bw = Math.max(g.measureText(time).width, ...rows.map((r) => g.measureText(`${(tab.info(r.id)?.label || r.id)} ${(r.v * 100).toFixed(1)}%`).width)) + 18;
      const bh = 13 + rows.length * 12, bx = x + 8 + bw > W ? x - 8 - bw : x + 8, by = T + 2;
      g.fillStyle = 'rgba(16,18,22,0.9)'; g.fillRect(bx, by, bw, bh);
      g.fillStyle = '#e8eaed'; g.fillText(time, bx + 5, by + 10);
      rows.forEach((r, j) => {
        const yy = by + 22 + j * 12;
        g.fillStyle = rgb(tab.color(r.id), 1); g.fillRect(bx + 5, yy - 7, 7, 7);
        g.fillStyle = r.id === this.hot ? '#ffffff' : '#c9ced6';
        g.fillText(`${(tab.info(r.id)?.label || r.id)} ${(r.v * 100).toFixed(1)}%`, bx + 15, yy);
      });
    }
    return ids;
  }
}
