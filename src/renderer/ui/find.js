// Find & replace bar. Searching is debounced and only reruns when the query,
// options or document revision change. It slides in from under the toolbar like
// the side panels do from their edges (ui/motion.js); the field has focus at
// once, so typing never waits for the animation.

import { pos, cmp } from '../../core/editor.js';
import { setPanel, isOpen } from './motion.js';

const ONE_LINE = 660; // px the bar needs to be a single line

export class FindBar {
  constructor({ editor, view, jump, focusEditor, onFound }) {
    this.ed = editor; this.view = view; this.jump = jump; this.focusEditor = focusEditor; this.onFound = onFound || (() => {});
    const $ = (id) => document.getElementById(id);
    this.bar = $('findbar'); this.q = $('find-q'); this.r = $('find-r');
    this.cs = $('find-case'); this.ww = $('find-word'); this.countEl = $('find-count');
    this.matches = []; this.cur = -1; this.key = ''; this.timer = 0;
    this.q.addEventListener('input', () => this.schedule());
    this.cs.addEventListener('change', () => this.search(true));
    this.ww.addEventListener('change', () => this.search(true));
    $('find-next').addEventListener('click', () => this.next(1));
    $('find-prev').addEventListener('click', () => this.next(-1));
    $('find-one').addEventListener('click', () => this.replaceOne());
    $('find-all').addEventListener('click', () => this.replaceAll());
    $('find-close').addEventListener('click', () => this.close());
    // The box's right edge on the script's (the side panels beside it stay uncovered).
    const main = $('main'), sc = $('scroller');
    // No wider than the script either: beside two open panels the fields take a line of their own.
    this.place = () => {
      const m = main.getBoundingClientRect(), s = sc.getBoundingClientRect(), room = s.width - 16;
      this.bar.style.right = Math.max(0, m.right - s.right) + 'px';
      this.bar.style.maxWidth = room + 'px';
      this.bar.classList.toggle('narrow', room < ONE_LINE);
    };
    new ResizeObserver(() => { if (this.open) this.place(); }).observe(sc);
    this.bar.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') { e.preventDefault(); this.close(); }
      else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { // (Enter on a button presses it)
        e.preventDefault();
        if (e.target === this.r) { if (e.ctrlKey || e.metaKey) this.replaceAll(); else this.replaceOne(); }
        else this.next(e.shiftKey ? -1 : 1);
      }
    });
  }

  get open() { return isOpen(this.bar); }

  show(replace = false) {
    this.place();
    setPanel(this.bar, true);
    const sel = this.ed.hasSelection() ? this.ed.selectedText() : '';
    if (sel && !sel.includes('\n') && sel.length < 80) this.q.value = sel;
    (replace && this.q.value ? this.r : this.q).focus();
    this.q.select();
    this.search(true);
  }

  close() {
    setPanel(this.bar, false);
    this.view.find = null;
    this.view.schedule();
    this.focusEditor();
  }

  schedule() { clearTimeout(this.timer); this.timer = setTimeout(() => this.search(), 90); }

  /** Re-run the search if anything relevant changed (called after edits too). */
  search(force = false) {
    if (!this.open) return;
    const key = `${this.q.value}\u0000${this.cs.checked}${this.ww.checked}\u0000${this.ed.rev}`;
    if (!force && key === this.key) return;
    this.key = key;
    this.matches = this.ed.findAll(this.q.value, { caseSensitive: this.cs.checked, wholeWord: this.ww.checked });
    // Current match: the first one at or after the caret (past the last one, the first).
    const c = this.ed.ordered()[0];
    this.cur = this.matches.length ? Math.max(0, this.matches.findIndex((m) => cmp(pos(m.b, m.s), c) >= 0)) : -1;
    this.update();
  }

  update() {
    this.view.find = { matches: this.matches, cur: this.cur };
    this.countEl.textContent = this.q.value ? (this.matches.length ? `${this.cur + 1} / ${this.matches.length}` : 'no matches') : '';
    this.view.schedule();
  }

  /** Whether match m is what is selected. */
  selected(m) {
    const [a, z] = this.ed.ordered();
    return cmp(a, pos(m.b, m.s)) === 0 && cmp(z, pos(m.b, m.e)) === 0;
  }

  next(dir) {
    this.search();
    if (!this.matches.length) return;
    if (dir < 0 || this.selected(this.matches[this.cur])) this.cur = (this.cur + dir + this.matches.length) % this.matches.length;
    const m = this.matches[this.cur];
    const field = this.bar.contains(document.activeElement) ? document.activeElement : null;
    // It glides to 10% of the window above the middle, as a highlight or note clicked on the timeline does.
    this.jump(pos(m.b, m.s), false, pos(m.b, m.e), 'key');
    this.onFound(m);
    if (field) field.focus({ preventScroll: true }); // (Enter again in the field: the next one)
    this.update();
  }

  replaceOne() {
    this.search();
    const m = this.matches[this.cur];
    if (!m) return;
    if (!this.selected(m)) { this.next(1); return; }
    this.ed.replaceMatches([m], this.r.value);
    this.search(true);
    if (this.matches.length) { this.cur = Math.min(this.cur, this.matches.length - 1); this.next(0); }
  }

  replaceAll() {
    this.search(true);
    const n = this.ed.replaceMatches(this.matches, this.r.value);
    this.search(true);
    this.countEl.textContent = `replaced ${n}`;
  }
}
