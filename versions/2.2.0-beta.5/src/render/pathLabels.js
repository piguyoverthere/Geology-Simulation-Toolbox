// Footpath names on the map: written small along the path itself, curving with it as it winds (SVG
// text on a path), the right way up, and repeated along a long trail, one every couple of hundred
// pixels of it on screen, so you can follow a trail by its name wherever you look.

import * as THREE from 'three';

const NS = 'http://www.w3.org/2000/svg';
const FONT = 8;               // px
const CHAR_W = FONT * 0.56;   // rough width of a character (italic, semi-bold)
const GAP = 170;              // px of trail between one label and the next
const CLEAR = 10;             // px kept between one name and another
const MAX_BEND = 0.9;         // radians of turning a name may be written around

// Where names have been written on screen this frame, shared by every label layer (roads, then
// footpaths), so no name is written over another: points along each name, in a grid of cells
const taken = { frame: -1, grid: new Map() };
const CELL = 16;
function takenNear(x, y) {
  const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const pts = taken.grid.get((cx + dx) * 100003 + (cy + dy));
    if (pts) for (let k = 0; k < pts.length; k += 2) if (Math.hypot(pts[k] - x, pts[k + 1] - y) < CLEAR) return true;
  }
  return false;
}
function take(x, y) {
  const key = Math.floor(x / CELL) * 100003 + Math.floor(y / CELL);
  let pts = taken.grid.get(key);
  if (!pts) taken.grid.set(key, (pts = []));
  pts.push(x, y);
}
/** Points every few px along a screen polyline (where its name would sit). */
function along(piece) {
  const out = [];
  for (let k = 1; k < piece.length; k++) {
    const [x0, y0] = piece[k - 1], [x1, y1] = piece[k], d = Math.hypot(x1 - x0, y1 - y0), m = Math.max(1, Math.ceil(d / 4));
    for (let j = 0; j < m; j++) out.push([x0 + (x1 - x0) * (j / m), y0 + (y1 - y0) * (j / m)]);
  }
  out.push(piece[piece.length - 1]);
  return out;
}
/** How much a polyline turns along its length (radians), to keep names off sharp bends. */
function bend(piece) {
  let t = 0;
  for (let k = 2; k < piece.length; k++) {
    const a = Math.atan2(piece[k - 1][1] - piece[k - 2][1], piece[k - 1][0] - piece[k - 2][0]);
    const b = Math.atan2(piece[k][1] - piece[k - 1][1], piece[k][0] - piece[k - 1][0]);
    let d = Math.abs(b - a);
    if (d > Math.PI) d = 2 * Math.PI - d;
    t += d;
  }
  return t;
}

export class PathLabels {
  /**
   * opts (all optional; the defaults are the footpaths): items(world) → [{pts, name}], show(app),
   * cls (the labels' CSS class), alive(world, item, x, z) (is the line still there at that point:
   * where not, no label), onClick(item) (a label clicked).
   */
  constructor(container, app, opts = {}) {
    this.container = container;
    this.app = app;
    this.opts = opts;
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.setAttribute('class', 'path-labels');
    container.append(this.svg);
    this.defs = document.createElementNS(NS, 'defs');
    this.svg.append(this.defs);
    this.pool = [];   // reusable { path, text, tp }
    this.v = new THREE.Vector3();
    this.uid = Math.random().toString(36).slice(2, 7);
  }

  /** A label slot (its curve in <defs>, its text on the map). */
  slot(k) {
    if (this.pool[k]) return this.pool[k];
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('id', `pl-${this.uid}-${k}`);
    this.defs.append(path);
    const text = document.createElementNS(NS, 'text');
    text.setAttribute('class', this.opts.cls || 'path-label');
    const slotRec = {};
    if (this.opts.onClick) text.addEventListener('click', (e) => { e.stopPropagation(); if (slotRec.item) this.opts.onClick(slotRec.item); });
    const tp = document.createElementNS(NS, 'textPath');
    tp.setAttribute('href', `#pl-${this.uid}-${k}`);
    tp.setAttribute('startOffset', '50%');
    tp.setAttribute('text-anchor', 'middle');
    text.append(tp);
    this.svg.append(text);
    return (this.pool[k] = Object.assign(slotRec, { path, text, tp }));
  }

  update() {
    const app = this.app, w = app.world, paths = (this.opts.items ? this.opts.items(w) : w.footpaths) || [];
    const alive = this.opts.alive;
    const rect = app.gl.domElement.getBoundingClientRect();
    this.svg.setAttribute('width', rect.width);
    this.svg.setAttribute('height', rect.height);
    let used = 0;
    const show = this.opts.show ? this.opts.show(app) : app.renderer.showTrailNames !== false;
    if (taken.frame !== app.frame) {
      taken.frame = app.frame; taken.grid.clear();
      // (the town name tags are already up: names along the roads go around them)
      for (const el of document.querySelectorAll('.town-label')) {
        if (el.style.display === 'none' || !el.offsetParent) continue;
        const b = el.getBoundingClientRect();
        if (b.width === 0) continue;
        for (let y = b.top - rect.top; y <= b.bottom - rect.top; y += 5) for (let x = b.left - rect.left; x <= b.right - rect.left; x += 5) take(x, y);
      }
    }
    // (the longest first: the main roads get their names in before the side streets crowd them out)
    const order = show ? paths.filter((fp) => fp.pts && fp.pts.length >= 2 && fp.name).sort((a, b) => b.pts.length - a.pts.length) : [];
    for (const fp of order) {
      if (!fp.pts || fp.pts.length < 2 || !fp.name) continue;
      // The trail on screen: projected, gaps where it goes off screen or behind the camera
      const runs = [];
      let run = [];
      const step = fp.pts.length > 400 ? 2 : 1;
      for (let k = 0; k < fp.pts.length; k += step) {
        const p = fp.pts[k];
        this.v.copy(app.renderer.toWorld(p.x, p.z, w.sampleHeight(p.x, p.z) + 0.6)).project(app.camera);
        const on = this.v.z < 1 && Math.abs(this.v.x) < 1.15 && Math.abs(this.v.y) < 1.15 && (!alive || alive(w, fp, p.x, p.z));
        if (!on) { if (run.length > 1) runs.push(run); run = []; continue; }
        run.push([((this.v.x + 1) / 2) * rect.width, ((1 - this.v.y) / 2) * rect.height]);
      }
      if (run.length > 1) runs.push(run);
      const textW = fp.name.length * CHAR_W + 6;
      for (const r of runs) {
        const s = smooth(r);
        // cumulative length along it
        const L = [0];
        for (let k = 1; k < s.length; k++) L.push(L[k - 1] + Math.hypot(s[k][0] - s[k - 1][0], s[k][1] - s[k - 1][1]));
        const total = L[L.length - 1];
        if (total < textW + 8) continue; // (too short on screen to write along)
        // As many labels as fit, spaced evenly along it
        const n = Math.max(1, Math.floor((total + GAP) / (textW + GAP)));
        const spacing = total / n;
        for (let j = 0; j < n; j++) {
          // Where along its stretch to write it: the middle if that's clear of other names and of
          // sharp bends, else a little either way; if nowhere is, this one is left out
          let piece = null, pts = null;
          for (const off of [0, -0.3, 0.3, -0.45, 0.45]) {
            const c = spacing * (j + 0.5 + off);
            if (c < textW / 2 + 2 || c > total - textW / 2 - 2) continue;
            const pc = slice(s, L, c - textW / 2 - 4, c + textW / 2 + 4);
            if (pc.length < 2 || bend(pc) > MAX_BEND) continue;
            const ps = along(pc);
            if (ps.some((q) => takenNear(q[0], q[1]))) continue;
            piece = pc; pts = ps;
            break;
          }
          if (!piece) continue;
          for (const q of pts) take(q[0], q[1]);
          // (kept the right way up: written left to right)
          if (piece[piece.length - 1][0] < piece[0][0]) piece.reverse();
          const sl = this.slot(used++);
          sl.path.setAttribute('d', 'M' + piece.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join('L'));
          if (sl.tp.textContent !== fp.name) sl.tp.textContent = fp.name;
          sl.item = fp;
          sl.text.style.display = '';
        }
      }
    }
    for (let k = used; k < this.pool.length; k++) this.pool[k].text.style.display = 'none';
  }
}

/** Smooth a screen polyline (the trail steps cell by cell): a few passes of neighbour averaging. */
function smooth(pts) {
  let a = pts.map((p) => [p[0], p[1]]);
  for (let pass = 0; pass < 3; pass++) {
    const b = a.map((p) => [p[0], p[1]]);
    for (let k = 1; k < a.length - 1; k++) {
      b[k][0] = (a[k - 1][0] + 2 * a[k][0] + a[k + 1][0]) / 4;
      b[k][1] = (a[k - 1][1] + 2 * a[k][1] + a[k + 1][1]) / 4;
    }
    a = b;
  }
  return a;
}

/** The part of polyline `s` (with cumulative lengths L) between lengths a and b. */
function slice(s, L, a, b) {
  const total = L[L.length - 1];
  a = Math.max(0, a); b = Math.min(total, b);
  const at = (d) => {
    let k = 1;
    while (k < L.length - 1 && L[k] < d) k++;
    const t = (d - L[k - 1]) / Math.max(1e-6, L[k] - L[k - 1]);
    return [s[k - 1][0] + (s[k][0] - s[k - 1][0]) * t, s[k - 1][1] + (s[k][1] - s[k - 1][1]) * t];
  };
  const out = [at(a)];
  for (let k = 0; k < s.length; k++) if (L[k] > a && L[k] < b) out.push(s[k]);
  out.push(at(b));
  return out;
}
