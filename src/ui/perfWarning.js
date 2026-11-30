// Warning when the map is running slowly: if the frame rate stays below 18 frames a second for a
// few seconds while the simulation runs, a banner over the map says so and offers the two things
// that help most, right there: turning the clouds off, and lowering the resolution the 3D view is
// drawn at (Map → Resolution %). It goes away by itself once things run smoothly again; closing it
// keeps it away for the rest of the session.

const SLOW = 18;        // frames a second below which it counts as slow
const WAIT = 6;         // seconds of running slowly before it shows
const RECOVER = 30;     // frames a second at which it hides again (after a few seconds)

export class PerfWarning {
  constructor(app, parent) {
    this.app = app;
    this.slowFor = 0; this.fastFor = 0; this.dismissed = false;
    const el = (this.el = document.createElement('div'));
    el.className = 'save-warning perf-warning';
    el.hidden = true;
    this.text = document.createElement('div');
    this.text.className = 'save-warning-text';
    const btn = (label, fn) => { const b = document.createElement('button'); b.textContent = label; b.addEventListener('click', () => { fn(); this.refresh(); }); return b; };
    this.clouds = btn('Turn off clouds', () => this.cloudsOff());
    this.res = btn('Lower resolution', () => this.lowerRes());
    this.both = btn('Both', () => { this.cloudsOff(); this.lowerRes(); });
    const close = document.createElement('button');
    close.className = 'save-warning-close';
    close.textContent = '✕';
    close.title = 'Hide this (it won\'t come back this session)';
    close.addEventListener('click', () => { el.hidden = true; this.dismissed = true; });
    el.append(this.text, this.clouds, this.res, this.both, close);
    parent.append(el);
  }

  cloudsOff() {
    const r = this.app.renderer;
    r.showClouds = false;
    this.app.toolbox?.refresh?.();
  }

  lowerRes() {
    const d = this.app.display;
    if (!d) return;
    d.resolution = Math.max(25, (d.resolution || 100) - 25);
    this.app.applyResolution?.();
    this.app.toolbox?.refresh?.();
  }

  /** What there is left to turn down: show only those buttons. */
  refresh() {
    const clouds = !!this.app.renderer.showClouds, res = (this.app.display?.resolution ?? 100) > 25;
    this.clouds.hidden = !clouds; this.res.hidden = !res; this.both.hidden = !(clouds && res);
    if (!clouds && !res) { this.el.hidden = true; return; }
    const fps = Math.round(this.app.fps);
    this.text.textContent = `The map is running slowly (${fps} frames a second). Turning off the clouds and lowering the resolution (Map → Resolution %) make it smoother; the simulation is the same either way.`;
  }

  /** Each frame: dt seconds, at the app's smoothed frame rate. */
  update(dt) {
    const app = this.app;
    if (this.dismissed || !app.sim.running || app.loadingLevel || document.hidden) { this.slowFor = 0; return; }
    if (app.fps < SLOW) { this.slowFor += dt; this.fastFor = 0; } else { this.slowFor = 0; if (app.fps > RECOVER) this.fastFor += dt; }
    if (this.el.hidden && this.slowFor > WAIT) {
      const clouds = !!app.renderer.showClouds, res = (app.display?.resolution ?? 100) > 25;
      if (clouds || res) { this.refresh(); this.el.hidden = false; }
    } else if (!this.el.hidden) {
      if (this.fastFor > 5) { this.el.hidden = true; this.fastFor = 0; }
      else if (Math.random() < 0.05) this.refresh(); // (keep the frame rate it quotes up to date)
    }
  }
}
