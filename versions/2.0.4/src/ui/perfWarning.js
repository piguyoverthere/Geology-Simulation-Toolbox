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
    // (so it never gets in the way: collapse it to a small tag in the corner, which stays collapsed
    // and can be opened again; close it for this session; or never show it again on this device)
    const collapse = document.createElement('button');
    collapse.className = 'save-warning-close';
    collapse.textContent = '▾';
    collapse.title = 'Collapse to a small indicator';
    collapse.addEventListener('click', () => this.setCollapsed(true));
    const never = document.createElement('button');
    never.className = 'perf-never';
    never.textContent = 'Do not show again';
    never.title = 'Never show this on this device';
    never.addEventListener('click', () => { try { localStorage.setItem('geo.perfWarning', 'off'); } catch { /* storage blocked */ } this.off = true; this.hideAll(); });
    const close = document.createElement('button');
    close.className = 'save-warning-close';
    close.textContent = '✕';
    close.title = 'Dismiss for this session';
    close.addEventListener('click', () => { this.dismissed = true; this.hideAll(); });
    el.append(this.text, this.clouds, this.res, this.both, never, collapse, close);
    parent.append(el);
    // (the collapsed tag)
    const tag = (this.tag = document.createElement('button'));
    tag.className = 'perf-tag';
    tag.hidden = true;
    tag.title = 'The map is running slowly. Click for options to improve performance.';
    tag.addEventListener('click', () => this.setCollapsed(false));
    parent.append(tag);
    try { this.off = localStorage.getItem('geo.perfWarning') === 'off'; } catch { this.off = false; }
    this.collapsed = false;
  }

  hideAll() { this.el.hidden = true; this.tag.hidden = true; }

  setCollapsed(c) {
    this.collapsed = c;
    if (c) { this.el.hidden = true; this.tag.hidden = false; this.refreshTag(); } else { this.tag.hidden = true; this.refresh(); this.el.hidden = false; }
  }

  refreshTag() { this.tag.textContent = `Running slowly · ${Math.round(this.app.fps)} fps`; }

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
    this.text.textContent = `The map is running slowly (${fps} frames per second). Disabling clouds and reducing the rendering resolution (Map → Resolution %) will improve performance; the simulation itself is unaffected.`;
  }

  /** Each frame: dt seconds, at the app's smoothed frame rate. */
  update(dt) {
    const app = this.app;
    // (fast-forwarding is slow on purpose: it trades frame rate for speed, so it's not a slow map)
    if (this.off || this.dismissed || !app.sim.running || app.loadingLevel || document.hidden || (app.sim.fastForward || 1) > 1) { this.slowFor = 0; return; }
    if (app.fps < SLOW) { this.slowFor += dt; this.fastFor = 0; } else { this.slowFor = 0; if (app.fps > RECOVER) this.fastFor += dt; }
    const showing = !this.el.hidden || !this.tag.hidden;
    if (!showing && this.slowFor > WAIT) {
      const clouds = !!app.renderer.showClouds, res = (app.display?.resolution ?? 100) > 25;
      // (once collapsed, it comes back only as the small tag)
      if (clouds || res) { if (this.collapsed) { this.refreshTag(); this.tag.hidden = false; } else { this.refresh(); this.el.hidden = false; } }
    } else if (showing) {
      if (this.fastFor > 5) { this.hideAll(); this.fastFor = 0; }
      else if (Math.random() < 0.05) { if (!this.el.hidden) this.refresh(); else this.refreshTag(); } // (keep the frame rate it quotes up to date)
    }
  }
}
