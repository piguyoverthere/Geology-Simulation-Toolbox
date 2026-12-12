// Altitude labels for the *Topographic map* overlay: the number of each contour, written on the
// line itself at a cell that lies on it and turned to run along it, the way a paper map labels its
// contours. Written like the trail names (render/pathLabels.js): small SVG text laid on the ground,
// outlined rather than boxed, so it reads over anything without a label hovering over the map.
// Index contours (every fifth, drawn bold) are labelled more often than the ones between.
//
// Spots are looked for every couple of seconds rather than every frame: the ground moves as it
// erodes, but slowly, and a label that jumped about the map each frame would be unreadable.

import * as THREE from 'three';

const NS = 'http://www.w3.org/2000/svg';
const MAJOR_PER_LEVEL = 4; // labels for one bold (index) contour
const MINOR_PER_LEVEL = 2; // labels for one contour between them
const SEP = 16;            // cells apart, so labels don't crowd together
const RESCAN = 90;         // frames between looking for the spots again
const CHAR_W = 4.6;        // rough width of a digit at the label's size, px

export class TopoLabels {
  constructor(container, app) {
    this.app = app;
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.setAttribute('class', 'topo-labels');
    container.append(this.svg);
    this.els = [];
    this.spots = [];
    this.v = new THREE.Vector3();
    this.v2 = new THREE.Vector3();
    this.left = 0;
    this.int = 1; // (the contour interval the spots were found with)
  }

  /** One cell on each contour line, spread out over the map, turned to run along the line. */
  findSpots() {
    const w = this.app.world, topo = this.app.renderer.topo;
    this.spots = [];
    if (!topo || !(topo.interval > 0)) return;
    const N = w.N, H = w.height, int = topo.interval;
    this.int = int;
    const sea = w.seaLevel > -999 ? w.seaLevel : -1e9;
    const per = new Map(); // contour level → labels placed on it so far
    const step = N > 320 ? 2 : 1;
    for (let z = 2; z < N - 2; z += step) {
      for (let x = 2; x < N - 2; x += step) {
        const i = z * N + x, h = H[i];
        if (h < sea) continue;
        const k = Math.floor(h / int);
        if (k <= 0) continue;
        // On a contour: the same test the renderer draws the lines with
        const below = Math.min(Math.floor(H[i - 1] / int), Math.floor(H[i + 1] / int),
          Math.floor(H[i - N] / int), Math.floor(H[i + N] / int));
        if (below >= k) continue;
        const major = k % 5 === 0;
        if ((per.get(k) || 0) >= (major ? MAJOR_PER_LEVEL : MINOR_PER_LEVEL)) continue;
        let near = false;
        for (const s of this.spots) if (Math.abs(s.x - x) < SEP && Math.abs(s.z - z) < SEP) { near = true; break; }
        if (near) continue;
        // The contour runs across the slope: at right angles to the way the ground falls
        const gx = H[i + 1] - H[i - 1], gz = H[i + N] - H[i - N];
        const len = Math.hypot(gx, gz) || 1;
        per.set(k, (per.get(k) || 0) + 1);
        this.spots.push({ x, z, i, level: k * int, major, tx: -gz / len, tz: gx / len });
      }
    }
    // Bold contours first, so where two labels fight for the same spot on screen the index
    // contour's is the one that stays
    this.spots.sort((a, b) => (b.major ? 1 : 0) - (a.major ? 1 : 0));
  }

  /** A label slot: one piece of SVG text. */
  el(k) {
    let e = this.els[k];
    if (!e) {
      e = document.createElementNS(NS, 'text');
      e.setAttribute('text-anchor', 'middle');
      e.setAttribute('dominant-baseline', 'central');
      this.svg.append(e);
      this.els[k] = e;
    }
    return e;
  }

  update() {
    const app = this.app, w = app.world;
    if (app.renderer.colorMode !== 'topo') {
      if (this.spots.length || this.left) { for (const e of this.els) e.style.display = 'none'; this.spots = []; this.left = 0; }
      return;
    }
    if (this.left-- <= 0) { this.findSpots(); this.left = RESCAN; }
    const H = w.height, R = app.renderer;
    const rect = app.gl.domElement.getBoundingClientRect();
    this.svg.setAttribute('width', rect.width);
    this.svg.setAttribute('height', rect.height);
    const placed = [];
    let n = 0;
    for (const s of this.spots) {
      const h = H[s.i];
      // The ground has moved since the spots were found (erosion, a brush, a new map altogether):
      // a label whose cell is now a whole interval off its contour waits for the next scan rather
      // than lying about it. (Erosion of less than that leaves it on the line to the eye.)
      if (h < s.level - this.int || h >= s.level + this.int) continue;
      this.v.copy(R.toWorld(s.x, s.z, h + 0.35)).project(app.camera);
      if (!(this.v.z < 1 && Math.abs(this.v.x) < 1.04 && Math.abs(this.v.y) < 1.04)) continue;
      const px = ((this.v.x + 1) / 2) * rect.width, py = ((1 - this.v.y) / 2) * rect.height;
      // A step along the contour, projected too: that is the angle to write the number at, so it
      // lies along the line on the ground rather than flat against the screen
      this.v2.copy(R.toWorld(s.x + s.tx * 3, s.z + s.tz * 3, h + 0.35)).project(app.camera);
      const qx = ((this.v2.x + 1) / 2) * rect.width, qy = ((1 - this.v2.y) / 2) * rect.height;
      let a = Math.atan2(qy - py, qx - px) * 180 / Math.PI;
      if (a > 90) a -= 180; else if (a < -90) a += 180; // (kept the right way up)
      const text = `${+s.level.toFixed(2)}`; // (a 2.5 interval labels 12.5 as 12.5, not 13)
      // (estimated box: centred on the point, big enough to keep the numbers from touching)
      const hw = text.length * CHAR_W * 0.5 + 5, box = [px - hw, py - 7, px + hw, py + 7];
      let clash = false;
      for (const b of placed) if (box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]) { clash = true; break; }
      if (clash) continue;
      placed.push(box);
      const e = this.el(n++);
      e.style.display = '';
      e.setAttribute('class', s.major ? 'topo-label major' : 'topo-label');
      e.setAttribute('transform', `translate(${px.toFixed(1)},${py.toFixed(1)}) rotate(${a.toFixed(1)})`);
      if (e.textContent !== text) e.textContent = text;
    }
    for (let k = n; k < this.els.length; k++) this.els[k].style.display = 'none';
  }
}
