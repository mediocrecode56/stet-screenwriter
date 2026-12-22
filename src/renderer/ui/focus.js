// Focus mode (View > Focus Mode, F11): the window full screen with nothing but the page, the text
// and what comes up as you write (spelling fixes, completions, find). Everything else slides away
// in one move: the menus and toolbar up, the status bar down, the side panels to their edges.
//   - the pointer at the top edge brings the menus and toolbar back down over the page;
//   - Tab brings just the toolbar's element buttons (SCENE, ACTION...) to the top left corner for a few
//     seconds, the rest of the toolbar clipped away. They are the toolbar's own buttons and do all they
//     do there: a click, Ctrl+click and dragging the Tab cycle's ends. The pointer on them keeps them, a
//     press gives them their few seconds again, and up against the top edge they open out into the
//     whole toolbar;
//   - the pointer at the right edge brings a small rail: WINDOW (back to the window, as Esc does)
//     and REVISE, SCENES and NOTES, which open their panels beside the page.
// Leaving puts everything back as it was, the panels open before included.

import { h } from './dialog.js';
import { EASE_OUT, EASE_IN_OUT, reducedMotion } from './motion.js';

const DUR = 220;
const LINGER = 260; // ms the toolbar or rail stays after the pointer leaves it
const SHOW_ELEMENT = 3000; // ms the element buttons stay after Tab
const EXIT_ICON = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1.5 4.5V1.5h3M10.5 4.5V1.5h-3M1.5 7.5v3h3M10.5 7.5v3h-3" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';

export class FocusMode {
  /** panels: [{ key, label, isOpen(), set(on) }] (REVISE, SCENES, NOTES); onChange(on) after each switch. */
  constructor({ api, panels, onChange = () => {}, fit = () => {} }) {
    this.api = api; this.panels = panels; this.onChange = onChange; this.fit = fit; // fit(): the toolbar laid out afresh
    this.on = false;
    this.saved = null; // the panels open before
    this.anims = [];   // the bars on their way out (enter())
    this.edgeTop = h('div', { id: 'focus-edge-top', 'aria-hidden': 'true' });
    this.edgeRight = h('div', { id: 'focus-edge-right', 'aria-hidden': 'true' });
    this.rail = h('div', { id: 'focus-rail', role: 'toolbar', 'aria-label': 'Focus mode' },
      h('button', { class: 'tb fr-exit', 'data-f': 'exit', title: 'Back to the window (Esc)', html: `${EXIT_ICON}<span>WINDOW</span>` }),
      ...panels.map((p) => h('button', { class: 'tb', 'data-f': p.key, title: p.title || '' }, p.label)));
    this.edges = [this.edgeTop, this.edgeRight];
    for (const el of [...this.edges, this.rail]) { el.hidden = true; document.body.appendChild(el); }
    this.rail.addEventListener('mousedown', (e) => {
      e.preventDefault(); // the script keeps the keyboard
      const b = e.target.closest('[data-f]');
      if (!b) return;
      if (b.dataset.f === 'exit') return this.exit();
      const p = this.panels.find((x) => x.key === b.dataset.f);
      p.set(!p.isOpen());
      this.renderRail();
    });
    this.edgeTop.addEventListener('mouseenter', () => this.peek('top'));
    this.edgeRight.addEventListener('mouseenter', () => this.peek('rail'));
    // The element buttons cover the top edge in their corner: up against it, the whole toolbar comes.
    // (The pointer reaching them as they leave keeps them.)
    document.getElementById('elbar').addEventListener('mousemove', (e) => {
      if (e.clientY <= 2) this.peek('top');
      else if (!document.documentElement.classList.contains('peek')) this.peek('el');
    });
    document.getElementById('eltypes').addEventListener('mousedown', () => { if (document.documentElement.classList.contains('peek-el')) this.hold = performance.now() + SHOW_ELEMENT; });
    addEventListener('resize', () => { if (this.on) this.measure(); });
    this.timers = {};
    this.hold = 0; // until when the element buttons stay without the pointer
  }

  toggle() { return this.on ? this.exit() : this.enter(); }

  /** The top bars, as they stand in the window (the toolbar only when it is shown). */
  bars() { return ['top', 'elbar', 'timeline'].map((id) => document.getElementById(id)).filter((el) => el && !el.hidden); }

  /** How much of the toolbar is the element buttons (to their rule). */
  measure() {
    const bar = document.getElementById('elbar').getBoundingClientRect(), types = document.getElementById('eltypes').getBoundingClientRect();
    document.documentElement.style.setProperty('--el-w', Math.ceil(types.right - bar.left) + 7 + 'px');
  }

  enter() {
    if (this.on) return;
    this.on = true;
    this.saved = this.panels.map((p) => p.isOpen());
    this.panels.forEach((p, i) => { if (this.saved[i]) p.set(false); });
    this.api.invoke('win:fullscreen', true);
    const root = document.documentElement, bars = this.bars(), status = document.getElementById('status');
    const up = bars.reduce((n, el) => n + el.offsetHeight, 0), down = status.offsetHeight;
    const done = () => {
      if (!this.on || root.classList.contains('focus')) return; // (left again on the way)
      root.classList.add('focus');
      this.fit(); // (a toolbar hidden in the window shows here, and has never been measured)
      this.measure();
      this.stopAnims();
      void root.offsetHeight; // (the bars arrive out of sight at once; only peeking slides them)
      root.classList.add('focus-ready');
      for (const el of this.edges) el.hidden = false;
      this.onChange(true);
    };
    if (reducedMotion()) return done();
    // One move: the bars glide up and out, the status bar down, the page taking the room as they go.
    const opt = { duration: DUR, easing: EASE_IN_OUT, fill: 'forwards' };
    this.anims = [
      bars[0].animate([{ marginTop: '0px' }, { marginTop: -up + 'px' }], opt),
      ...bars.map((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], opt)),
      status.animate([{ marginBottom: '0px', opacity: 1 }, { marginBottom: -down + 'px', opacity: 0 }], opt),
    ];
    this.anims[0].onfinish = done;
    this.settle = setTimeout(done, DUR + 120); // (a hidden window runs no animations)
  }

  stopAnims() {
    for (const a of this.anims) a.cancel();
    this.anims = [];
  }

  exit() {
    if (!this.on) return;
    this.on = false;
    clearTimeout(this.settle);
    this.unpeek();
    for (const el of [...this.edges, this.rail]) el.hidden = true;
    this.api.invoke('win:fullscreen', false);
    const root = document.documentElement;
    root.classList.remove('focus', 'focus-ready', 'peek', 'peek-el');
    // The bars come back the way they went.
    if (!reducedMotion()) {
      const bars = this.bars(), status = document.getElementById('status');
      const up = bars.reduce((n, el) => n + el.offsetHeight, 0), down = status.offsetHeight;
      const opt = { duration: DUR, easing: EASE_OUT };
      // (left while they were still on their way out: from where they have got to)
      const mid = this.anims.length > 0, t = getComputedStyle(bars[0]), b = getComputedStyle(status);
      const from = { top: mid ? t.marginTop : -up + 'px', bottom: mid ? b.marginBottom : -down + 'px', opacity: mid ? t.opacity : 0 };
      this.stopAnims();
      bars[0].animate([{ marginTop: from.top }, { marginTop: '0px' }], opt);
      for (const el of bars) el.animate([{ opacity: from.opacity }, { opacity: 1 }], opt);
      status.animate([{ marginBottom: from.bottom, opacity: from.opacity }, { marginBottom: '0px', opacity: 1 }], opt);
    }
    // The panels as they were before, whatever was opened meanwhile.
    this.panels.forEach((p, i) => { if (p.isOpen() !== !!this.saved?.[i]) p.set(!!this.saved?.[i]); });
    this.saved = null;
    this.onChange(false);
  }

  /** The window left full screen some other way (a Mac's green button): focus mode ends with it. */
  fullscreenChanged(full) { if (!full && this.on) this.exit(); }

  // ---- what comes back on the pointer ------------------------------------------------------------

  /** Tab: the element buttons come to the corner for a few seconds. */
  showElement() {
    if (document.documentElement.classList.contains('focus-ready')) this.peek('el', SHOW_ELEMENT);
  }

  /** The menus and toolbar ('top'), the element buttons ('el', at least `hold` ms) or the rail ('rail') shown while the pointer is on them (or a menu of theirs is open). */
  peek(what, hold = 0) {
    if (!this.on) return;
    if (what === 'top') document.documentElement.classList.add('peek');
    else if (what === 'el') { document.documentElement.classList.add('peek-el'); this.hold = Math.max(this.hold, performance.now() + hold); }
    else { this.renderRail(); this.rail.hidden = false; requestAnimationFrame(() => this.rail.classList.add('on')); }
    clearInterval(this.timers[what]);
    let away = 0;
    this.timers[what] = setInterval(() => {
      const dragging = document.body.classList.contains('cyc-dragging'); // (an end of the Tab cycle, wherever the pointer has gone)
      const keep = what === 'top'
        ? dragging || document.querySelector('#top:hover, #elbar:hover, #focus-edge-top:hover, .menu') || document.getElementById('doctitle').classList.contains('editing')
        : what === 'el' ? dragging || performance.now() < this.hold || document.querySelector('#elbar:hover')
          : document.querySelector('#focus-rail:hover, #focus-edge-right:hover');
      away = keep ? 0 : away + 1;
      if (away * 90 >= LINGER) this.unpeek(what);
    }, 90);
  }

  /** Hide what peek() showed (both, when `what` is not given). */
  unpeek(what) {
    for (const w of what ? [what] : ['top', 'el', 'rail']) clearInterval(this.timers[w]);
    if (!what || what === 'top') document.documentElement.classList.remove('peek');
    if (!what || what === 'el') { document.documentElement.classList.remove('peek-el'); this.hold = 0; }
    if (!what || what === 'rail') this.rail.classList.remove('on');
  }

  renderRail() {
    for (const p of this.panels) this.rail.querySelector(`[data-f="${p.key}"]`).classList.toggle('on', p.isOpen());
  }
}
