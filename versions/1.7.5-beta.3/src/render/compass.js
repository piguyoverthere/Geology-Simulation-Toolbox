// A small 3D compass rose in the top-left corner of the map view. It turns and tilts with the camera,
// so it always lies the way the map does as you see it. Its bearings are the ones the settings use
// (Blast direction, Wind direction): 0° along the map's x-axis, 90° a quarter turn round towards +z,
// and the compass letters follow the app's own convention (0° east, 90° south, 180° west, 270° north).
// Drawn in its own little scene after the map (View → Show compass).

import * as THREE from 'three';

const SIZE = 150;     // px on screen
const MARGIN = 12;

function labelSprite(text, color, scale) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 34px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 7; g.strokeStyle = 'rgba(10,12,16,0.85)';
  g.strokeText(text, 64, 34);
  g.fillStyle = color; g.fillText(text, 64, 34);
  const tex = new THREE.CanvasTexture(c);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(scale * 2, scale, 1);
  return s;
}

export class Compass {
  constructor(gl) {
    this.gl = gl;
    this.visible = true;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    const rose = (this.rose = new THREE.Group());
    // The ring and its ticks
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.02, 1.1, 64), new THREE.MeshBasicMaterial({ color: 0xd8dde4, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
    ring.rotation.x = -Math.PI / 2;
    rose.add(ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.02, 64), new THREE.MeshBasicMaterial({ color: 0x15181c, side: THREE.DoubleSide, transparent: true, opacity: 0.55 }));
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = -0.01;
    rose.add(disc);
    // The star: eight points, the four main ones long; each half light, half dark, raised a little
    // to look solid
    const point = (ang, len, wid, light, dark) => {
      const ca = Math.cos(ang), sa = Math.sin(ang), cp = Math.cos(ang + Math.PI / 2), sp = Math.sin(ang + Math.PI / 2);
      const tip = [ca * len, 0.02, sa * len], left = [cp * wid, 0.06, sp * wid], right = [-cp * wid, 0.06, -sp * wid], mid = [0, 0.12, 0];
      const mk = (a, b, c, color) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3));
        g.computeVertexNormals();
        return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
      };
      rose.add(mk(tip, left, mid, light), mk(tip, mid, right, dark));
    };
    for (let k = 0; k < 8; k++) {
      const main = k % 2 === 0, ang = (k * Math.PI) / 4;
      // (0°, the blast/wind bearing's origin, picked out in orange)
      point(ang, main ? 0.95 : 0.6, main ? 0.16 : 0.1, k === 0 ? 0xffb070 : main ? 0xf2f4f7 : 0xb8c0cc, k === 0 ? 0xd96a28 : main ? 0x8a93a0 : 0x6a7280);
    }
    // Labels: the bearing, and the compass letter
    const labels = [[0, '0° E', '#ffb070'], [90, '90° S', '#f2f4f7'], [180, '180° W', '#f2f4f7'], [270, '270° N', '#9fd0ff']];
    for (const [deg, text, color] of labels) {
      const a = (deg * Math.PI) / 180, s = labelSprite(text, color, 0.46);
      s.position.set(Math.cos(a) * 1.5, 0.05, Math.sin(a) * 1.5);
      rose.add(s);
    }
    this.scene.add(rose);
  }

  /** Draw the rose in the corner, turned as the main camera looks. */
  render(mainCamera) {
    if (!this.visible) return;
    const gl = this.gl, size = gl.getSize(new THREE.Vector2());
    const dir = new THREE.Vector3();
    mainCamera.getWorldDirection(dir);
    this.camera.position.copy(dir).multiplyScalar(-5.4);
    this.camera.quaternion.copy(mainCamera.quaternion);
    const s = Math.min(SIZE, size.x * 0.25);
    const x = MARGIN, y = size.y - s - MARGIN - 36; // (below the month bar's height, top left)
    const auto = gl.autoClear;
    gl.autoClear = false;
    gl.setScissorTest(true);
    gl.setScissor(x, y, s, s);
    gl.setViewport(x, y, s, s);
    gl.clearDepth();
    gl.render(this.scene, this.camera);
    gl.setScissorTest(false);
    gl.setViewport(0, 0, size.x, size.y);
    gl.autoClear = auto;
  }
}
