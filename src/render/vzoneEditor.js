// Drawing volcanic zones (the Volcanic zone tool, 🌋). Click points around the area; click the first
// point again, double-click or press Enter to close it (Backspace takes a point back, Escape
// cancels); shift-click inside a zone removes it. Only the outline being drawn is shown on the map:
// a finished zone is hidden, seen only in the Volcanic zones and Underground overlays. The zones
// themselves live in sim/vzones.js.

import * as THREE from 'three';
import { newZone, removeZoneAt } from '../sim/vzones.js';

export class VZoneEditor {
  constructor(scene, world, renderer, onChange) {
    this.scene = scene; this.world = world; this.renderer = renderer; this.onChange = onChange || (() => {});
    this.draft = null; this.obj = null;
    this.mat = new THREE.LineBasicMaterial({ color: 0xff7a3d, transparent: true, opacity: 0.95, depthTest: false });
  }

  click(p, shift) {
    if (shift) { if (removeZoneAt(this.world, p.x, p.z)) { this.world.dirty = true; this.onChange(); } return; }
    if (!this.draft) this.draft = [];
    const d = this.draft;
    if (d.length >= 3 && Math.hypot(p.x - d[0].x, p.z - d[0].z) < 3) { this.finish(); return; }
    const last = d[d.length - 1];
    if (last && Math.hypot(p.x - last.x, p.z - last.z) < 0.3) return;
    d.push({ x: p.x, z: p.z });
    this.build();
  }

  finish() {
    const d = this.draft;
    this.cancel();
    if (!d || d.length < 3) return;
    const zone = newZone(this.world, d);
    this.world.dirty = true;
    this.onChange(zone);
  }

  cancel() { this.draft = null; this.clear(); }

  undoPoint() {
    if (!this.draft) return;
    this.draft.pop();
    if (!this.draft.length) { this.cancel(); return; }
    this.build();
  }

  clear() { if (this.obj) { this.scene.remove(this.obj); this.obj.geometry.dispose(); this.obj = null; } }

  build() {
    this.clear();
    const d = this.draft;
    if (!d || !d.length) return;
    const pts = [];
    const pts2 = d.length > 2 ? [...d, d[0]] : d.length === 1 ? [d[0], { x: d[0].x + 0.01, z: d[0].z }] : d;
    for (let s = 0; s < pts2.length - 1; s++) {
      const a = pts2[s], b = pts2[s + 1], L = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 1.5));
      for (let j = 0; j <= L; j++) {
        const x = a.x + ((b.x - a.x) * j) / L, z = a.z + ((b.z - a.z) * j) / L;
        const v = this.renderer.toWorld(x, z, this.world.sampleHeight(x, z) + 0.6);
        pts.push(v.x, v.y, v.z);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
    this.obj = new THREE.Line(g, this.mat);
    this.obj.renderOrder = 12;
    this.scene.add(this.obj);
  }
}
