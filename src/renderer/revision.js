// Revise: review controller + panel, in whatever language the script is written. Claude is only called when the
// writer presses REVIEW; every change to the script is a click the writer makes.
//
// The latest review lives in the document (doc.revision.review) and is saved in
// the .stet file, so suggestions and decisions survive restarts. A suggestion
// keeps its text, replacement, explanation, category and decision until the
// writer decides; edits only move (or lose track of) the passage it points at.
// Running a new review replaces the previous one entirely.

import {
  buildChunks, chunkPrompt, validateFindings, planApply, afterApply, locateAll, shownRange,
  applyUserLists, listsPrompt, estimate, normalize, ignoreEntry, isApplied, sortByText, revisionIgnores,
  CATEGORIES, CATEGORY_LABEL, DECISION_LABEL, MODEL, reviewTypes, elementOrder, reviewableOf, wordsOf, settingKey, pageRange, outsidePages,
} from '../core/revision.js';
import { TYPE_LABEL, isProse } from '../core/model.js';
import { dateText, timeText } from '../core/when.js';
import { macKeys } from '../core/keys.js';
import { applyGuidelines, guidelinesPrompt, flagOf, addFlag, cleanFlags, flagsKey, localDirection, directionRequest, cleanDirection, NO_GUIDELINES } from '../core/guidelines.js';
import { pos } from '../core/editor.js';
import { pageOf, linesOf } from '../core/layout.js';
import { lineIndexOf } from '../core/nav.js';
import * as dlg from './ui/dialog.js';
import { setPanel, isOpen, arrive, leave, DUR_FAST } from './ui/motion.js';
import { guidelinesDialog } from './ui/guidelines.js';

const api = window.stet;
const esc = dlg.esc;

const STAGE = {
  connecting: (t) => `Sending the ${t} to Claude…`,
  reviewing: (t) => `Claude is reviewing your ${t}…`,
  processing: () => 'Checking the suggestions…',
  cancelling: () => 'Cancelling…',
};

export class Revision {
  constructor({ host, editor, view, session, jump, getSettings, setSettings, onShow }) {
    Object.assign(this, { host, editor, view, session, jump, getSettings, setSettings, onShow });
    this.run = null;       // transient: { id, chunks, refs, done, failed: Map, cancelled, finished, stage, started, rejected, suppressed, fatal }
    this.cur = null;       // selected suggestion id
    this.hover = null;     // suggestion id under the pointer
    this.locs = new Map(); // id -> {b, s, e} | null
    this.showDecided = false;
    this.showHeld = false;
    this.directing = null; // the direction being written: { key }
    this.onDirection = null; // the guidelines window, while it is open
    this.timer = 0;
    this.ticker = 0;
    host.addEventListener('mousedown', (e) => { if (e.button === 0) this.onClick(e); });
    host.addEventListener('click', (e) => { if (!e.detail) this.onClick(e); }); // (from the keyboard)
    host.addEventListener('mouseover', (e) => this.setHover(e.target.closest('.rv-item')?.dataset.id || null));
    host.addEventListener('mouseleave', () => { this.setHover(null); this.nearEnd(false); });
    host.addEventListener('mousemove', (e) => this.nearEnd(this.atListEnd(e)));
    host.addEventListener('scroll', () => this.nearEnd(this.near), true);
    api.on('review:chunk', (m) => this.onChunk(m));
    api.on('review:done', (m) => this.onDone(m));
    this.editor.history.add((how, t) => this.onHistory(how, t));
    // The card on a passage: the pointer resting on an underline in the script shows its suggestion.
    this.card = null;      // { id, el, off }
    const sc = view.scroller;
    sc.addEventListener('mousemove', (e) => this.pointerAt(e));
    sc.addEventListener('mouseleave', () => this.aimCard(null));
    sc.addEventListener('scroll', () => this.closeCard(), { passive: true });
    this.render();
  }

  /** Ctrl+Z on the step that accepted suggestions puts the text back and the suggestions with it, open
   *  again where they were; Ctrl+Y accepts them again. (Only the step's own suggestions, as it left them.) */
  onHistory(how, t) {
    if (!t.accepted || !this.review) return;
    let n = 0;
    for (const a of t.accepted) {
      const f = this.byId(a.id);
      if (!f) continue;
      if (how === 'undo' && f.decision === 'accepted') { f.decision = null; f.appliedText = null; n++; }
      else if (how === 'redo' && !f.decision) { f.decision = 'accepted'; f.appliedText = a.appliedText; n++; }
    }
    // The guidelines as that step left them (only if nothing else changed them since).
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    if (t.flags && same(this.flags, cleanFlags(how === 'undo' ? t.flags.after : t.flags.before))) this.saveFlags(how === 'undo' ? t.flags.before : t.flags.after);
    if (!n) return;
    this.session.touch();
    this.refresh();
  }

  get visible() { return isOpen(this.host); }
  /** The open document's form: a review, its scope and its guidelines follow it ('script' or 'prose'). */
  get mode() { return isProse() ? 'prose' : 'script'; }
  /** What the form calls things: its document, "every" document, its scenes (core/revision.js WORDS). */
  get words() { return wordsOf(this.mode); }
  /** A setting kept apart for each form (core/revision.js settingKey()). */
  setting(name) { return this.getSettings()[settingKey(name, this.mode)]; }
  get doc() { return this.session.doc; }
  get review() { return this.doc?.revision?.review || null; }
  get findings() { return this.review ? this.review.findings : []; }
  lists() { return { ignored: revisionIgnores((this.doc.revision && this.doc.revision.ignored) || []) }; }
  /** The writer's guidelines for this form (every screenplay, or all their prose; core/guidelines.js), as flags. */
  get flags() { return cleanFlags(this.setting('guidelines')); }
  async saveFlags(flags) { await this.setSettings({ [settingKey('guidelines', this.mode)]: flags }); this.direct(); }
  open() { return this.findings.filter((f) => !f.decision); }
  /** The suggestions the guidelines held back in this review. */
  held() { return this.findings.filter((f) => f.decision === 'held'); }

  // ---- the direction: one sentence about where the guidelines are taking the review ----------

  /** The sentence to show now: { text, by: 'claude' | 'codex' | null (a plain count), busy }. */
  direction() {
    const flags = this.flags, d = this.setting('guidelineDirection'), fresh = d && d.key === flagsKey(flags) && d.text;
    if (!directionRequest(flags, this.mode)) return { text: NO_GUIDELINES, by: null, busy: false };
    return { text: fresh ? d.text : localDirection(flags), by: fresh ? d.via || null : null, busy: !!this.directing };
  }

  /**
   * Have Claude (or Codex) write the direction again: a moment after the guidelines last changed, once
   * for a run of changes, and never for guidelines it was already written for. A failure leaves the
   * plain count showing; it is tried again at the next change, or when the window is next opened.
   */
  direct(delay = 1200) {
    clearTimeout(this.directTimer);
    this.directTimer = setTimeout(async () => {
      const mode = this.mode, flags = this.flags, key = flagsKey(flags), req = directionRequest(flags, mode), d = this.setting('guidelineDirection');
      if (!req || (d && d.key === key) || (this.directing && this.directing.key === key)) return;
      const mine = this.directing = { key };
      if (this.onDirection) this.onDirection();
      const r = await api.invoke('claude:ask', req).catch(() => null);
      const text = r && r.ok ? cleanDirection(r.text) : '';
      // (kept only if the guidelines are still the ones it was written for)
      if (text && this.mode === mode && flagsKey(this.flags) === key) await this.setSettings({ [settingKey('guidelineDirection', mode)]: { text, key, via: r.via || 'claude' } });
      if (this.directing === mine) this.directing = null;
      if (this.onDirection) this.onDirection();
    }, delay);
  }

  /** A document was loaded: stop any running review and show the one stored in it. */
  reset() {
    if (this.run && !this.run.finished) api.invoke('review:cancel', this.run.id);
    this.stopTicker();
    this.run = null;
    this.cur = null;
    this.hover = null;
    if (this.review?.state === 'running') this.review.state = 'interrupted';
    this.refresh();
  }

  /** Find every passage again, and keep the list in script order. */
  relocate() {
    this.locs = locateAll(this.findings, this.editor.blocks);
    sortByText(this.findings, this.editor.blocks);
  }
  /** The passages found again, the panel and the marks drawn. */
  refresh() {
    this.relocate();
    this.render();
    this.paint();
  }
  located(f) { return this.locs.get(f.id) || null; }

  // ---- running a review ------------------------------------------------------------

  /** Review the script. A strict review leaves the writer's guidelines out: nothing is held back or marked by them. */
  async start(opts) {
    if (this.starting || (this.run && !this.run.finished)) return; // (one at a time, its questions included)
    this.starting = true;
    try { await this.begin(opts); } finally { this.starting = false; }
  }

  async begin({ strict = false } = {}) {
    let status = await api.invoke('claude:key-status');
    if (status.source === 'none') {
      const ok = await keyDialog(status.provider === 'api' ? 'Revise is set to use an API key, and none is set up.' : 'Revise needs Claude. Claude Code was not found on this computer.');
      if (!ok) return;
      status = await api.invoke('claude:key-status');
    }
    const viaCli = status.source === 'claude-code';
    const blocks = this.editor.blocks.slice(); // snapshot: blocks are immutable values
    const range = this.pageRange();
    const mode = this.mode, w = this.words;
    const types = this.types(), chunks = buildChunks(blocks, { mode, types, skip: this.skipped(), outside: outsidePages(blocks, this.view.pages, range) });
    if (!chunks.length) { dlg.alertBox('NOTHING TO REVIEW', types.size ? `There is nothing to review yet in the elements, ${w.scenes} and pages chosen under SCOPE.` : 'No element is chosen under SCOPE.'); return; }
    const where = range ? (range[0] === range[1] ? ` on page ${range[0]}` : ` on pages ${range[0]}–${range[1]}`) : '';
    const est = estimate(chunks);
    const words = this.editor.words;
    if (!this.getSettings().reviewConsent) {
      const remember = dlg.h('input', { type: 'checkbox' });
      const v = await dlg.open({
        title: strict ? 'STRICT REVIEW' : 'REVIEW', sub: MODEL,
        body: dlg.h('div', { class: 'body', style: 'max-width:560px' },
          dlg.h('p', {}, `Send this ${w.doc}'s ${typesText(types, mode)}${where}${range ? '' : ` (about ${words.toLocaleString()} words)`} to Claude for a review? Claude reads it in the language it is written in.`),
          dlg.h('p', { class: 'hint' }, `${est.requests} request${est.requests === 1 ? '' : 's'}, roughly ${est.inputTokens.toLocaleString()} input tokens plus Claude's reasoning and answers, ${viaCli ? 'through Claude Code on your Claude sign-in (counts toward your plan usage)' : 'billed to your Anthropic API account'}. ${mode === 'prose' ? 'Chapter titles are' : 'Scene headings and character names are'} sent as context; the title page and your notes are not sent. Factual claims are each checked with a few web searches by a smaller model. Nothing in the ${w.text} changes until you accept a suggestion.`),
          strict ? dlg.h('p', { class: 'hint' }, 'A strict review leaves your guidelines out: everything Claude finds is shown.') : null,
          this.findings.length ? dlg.h('p', { class: 'hint' }, 'The current suggestions and your decisions on them will be replaced by the new review.') : null,
          dlg.h('label', { class: 'chk' }, remember, "don't ask again")),
        buttons: [{ label: 'Cancel', value: null }, { label: 'Review', value: true, primary: true }],
      });
      if (!v) return;
      if (remember.checked) this.setSettings({ reviewConsent: true });
    } else if (this.open().length) {
      const n = this.open().length;
      if (!(await dlg.confirm(strict ? 'STRICT REVIEW' : 'REVIEW', `A new review replaces the current suggestions (${n} still undecided) and their decisions.`, 'Review'))) return;
    }
    const id = 'r' + Date.now().toString(36);
    const refs = new Map(blocks.map((b) => [b.id, b]));
    // A new review replaces the previous one completely: suggestions and decisions.
    this.doc.revision = this.doc.revision || { ignored: [] };
    this.doc.revision.review = { id, at: new Date().toISOString(), model: MODEL, state: 'running', ...(strict ? { strict: true } : {}), findings: [] };
    this.session.touch();
    this.cur = null;
    this.locs = new Map();
    this.run = { id, mode, chunks, refs, strict, done: 0, failed: new Map(), cancelled: false, finished: false, stage: 'connecting', started: Date.now(), rejected: 0, suppressed: 0, held: 0, facts: 0, fatal: null };
    this.show(true);
    this.startTicker();
    this.render();
    this.paint();
    this.send(chunks);
  }

  send(chunks) {
    const r = this.run;
    Promise.resolve(api.invoke('review:start', { reviewId: r.id, mode: r.mode, chunks: chunks.map((c) => ({ index: c.index, prompt: chunkPrompt(c), ids: c.ids.map(({ id, text }) => ({ id, text })) })), extra: [listsPrompt(this.lists()), r.strict ? '' : guidelinesPrompt(this.flags)].filter(Boolean).join('\n\n') }))
      .then(() => { if (this.run === r && !r.finished && r.stage === 'connecting') { r.stage = 'reviewing'; this.renderStatus(); } })
      .catch((e) => this.onDone({ reviewId: r.id, error: { code: 'ipc', message: String(e && e.message || e) } }));
  }

  retryFailed() {
    const r = this.run;
    if (!r || !r.finished || !r.failed.size) return;
    const chunks = [...r.failed.keys()].map((i) => r.chunks[i]);
    r.failed.clear();
    Object.assign(r, { finished: false, cancelled: false, fatal: null, stage: 'connecting', started: Date.now(), id: 'r' + Date.now().toString(36) });
    r.done -= chunks.length;
    if (this.review) { this.review.state = 'running'; this.review.id = r.id; }
    this.startTicker();
    this.render();
    this.send(chunks);
  }

  cancel() {
    const r = this.run;
    if (!r || r.finished) return;
    r.cancelled = true;
    r.stage = 'cancelling';
    api.invoke('review:cancel', r.id);
    this.renderStatus();
  }

  onChunk(m) {
    const r = this.run;
    if (!r || m.reviewId !== r.id || !this.review) return; // stale event from a cancelled/replaced run
    r.done++;
    if (r.stage === 'connecting') r.stage = 'reviewing';
    if (!m.ok) {
      if (m.error && m.error.code !== 'cancelled') r.failed.set(m.index, m.error);
    } else {
      const v = validateFindings(r.chunks[m.index], m.findings, r.refs);
      r.rejected += v.rejected;
      const u = applyUserLists(v.findings, this.lists());
      r.suppressed += u.suppressed;
      const g = applyGuidelines(u.findings, this.flags, { strict: r.strict }); // (those held back stay in the review, marked)
      r.held += g.held;
      r.facts += m.facts?.checked || 0; // (the factual claims checked against the web: main/claude.js)
      this.review.findings.push(...g.findings);
      this.session.touch();
    }
    if (r.done >= r.chunks.length && !r.cancelled) r.stage = 'processing';
    this.refresh();
  }

  onDone(m) {
    const r = this.run;
    if (!r || m.reviewId !== r.id) return;
    r.finished = true;
    if (m.cancelled) r.cancelled = true;
    if (m.error) r.fatal = m.error;
    // The request (the script's text in sections, and every paragraph as it was) is needed again only to
    // retry sections that failed; otherwise it is let go now rather than held until the next review.
    // (Every section's answer has arrived: the main process says done after the last of them.)
    if (!r.failed.size) { r.chunks = []; r.refs = null; }
    if (this.review) {
      this.review.state = r.fatal ? 'failed' : r.cancelled ? 'cancelled' : r.failed.size ? 'partial' : 'complete';
      this.session.touch();
    }
    this.stopTicker();
    this.render();
  }

  startTicker() { this.stopTicker(); this.ticker = setInterval(() => this.tick(), 1000); }
  stopTicker() { clearInterval(this.ticker); this.ticker = 0; }
  tick() {
    const el = this.host.querySelector('.rv-el');
    if (el && this.run) el.textContent = elapsed(this.run.started);
  }

  // ---- edits made elsewhere ----------------------------------------------------------

  /** Called after every document change: re-find passages when idle. Never changes a suggestion. */
  documentChanged() {
    if (!this.findings.length) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = 0;
      const seen = () => this.findings.map((f) => f.id + (this.located(f) ? 1 : 0)).join();
      const before = seen();
      this.relocate();
      const after = seen();
      if (before !== after) this.render();
      this.paint();
    }, 120);
  }

  // ---- decisions -------------------------------------------------------------------------

  byId(id) { return this.findings.find((f) => f.id === id); }

  decide(f, decision) {
    f.decision = decision;
    // Reopening keeps what accepting put in, so the suggestion still finds its passage and can be accepted again.
    if (decision && decision !== 'accepted') f.appliedText = null;
    this.session.touch();
    this.refresh();
  }

  accept(ids) {
    const list = ids.map((id) => this.byId(id)).filter((f) => f && !f.decision);
    // Reopened ones whose change is still in the script: nothing to edit, only the decision.
    const already = list.filter((f) => isApplied(f, this.located(f), this.editor.blocks));
    for (const f of already) f.decision = 'accepted';
    const plan = planApply(list.filter((f) => !already.includes(f)), this.editor.blocks);
    if (!plan.applied.length && !already.length) { this.render(); return 0; }
    let t = null;
    if (plan.applied.length) {
      this.editor.replaceRanges(plan.matches, plan.replacements); // one undo step
      afterApply(this.findings, plan, this.editor.blocks);
      // (that step remembers what it accepted: undoing it brings the suggestions back, onHistory())
      t = this.editor.undoStack.at(-1);
      if (t) t.accepted = plan.applied.map((f) => ({ id: f.id, appliedText: f.appliedText }));
    }
    // Accepted although it looked like a guideline: the guideline was wrong about this one. (Undone, it
    // never was: the step keeps the guidelines from before and after, onHistory().)
    const counter = [...already, ...plan.applied].filter((f) => f.guide);
    if (counter.length) {
      const before = this.flags, after = counter.reduce((fl, f) => addFlag(fl, flagOf(f, { against: true })), before);
      if (t && plan.applied.some((f) => f.guide)) t.flags = { before, after };
      this.saveFlags(after);
    }
    this.session.touch();
    this.refresh();
    return plan.applied.length + already.length;
  }

  /** Accept every open suggestion that can be applied, or only those of one kind: the dialog offers the kinds. */
  async acceptAll(category) {
    const open = this.open().filter((f) => (!category || f.category === category) && this.canApply(f));
    if (!open.length) return;
    let pick = category || 'all';
    if (category) {
      if (!(await dlg.confirm('ACCEPT SUGGESTIONS', `Apply all ${open.length} ${CATEGORY_LABEL[category]} suggestion${open.length === 1 ? '' : 's'}? You can undo the text change in one step (Ctrl+Z).`, 'Accept'))) return;
    } else {
      const kinds = CATEGORIES.map((c) => [c, open.filter((f) => f.category === c).length]).filter(([, n]) => n);
      pick = await dlg.open({
        title: 'ACCEPT SUGGESTIONS',
        body: dlg.h('div', { class: 'body', style: 'max-width:520px' },
          dlg.h('p', {}, macKeys(`Apply all ${open.length} open suggestions, or only one kind? You can undo the text change in one step (Ctrl+Z).`))),
        buttons: [{ label: 'Cancel', value: null }, ...(kinds.length > 1 ? kinds.map(([c, n]) => ({ label: `${CATEGORY_LABEL[c]} · ${n}`, value: c })) : []), { label: `All · ${open.length}`, value: 'all', primary: true }],
      });
      if (!pick) return;
    }
    this.accept(open.filter((f) => pick === 'all' || f.category === pick).map((f) => f.id));
  }

  /** The original passage is where the suggestion says, unchanged (or, reopened, still holds the accepted change). */
  canApply(f) {
    const at = this.located(f);
    return !!at && !f.decision && (this.editor.blocks[at.b].text.slice(at.s, at.e) === f.original || isApplied(f, at, this.editor.blocks));
  }

  discard(id) { const f = this.byId(id); if (f && !f.decision) this.decide(f, 'discarded'); }
  reopen(id) { const f = this.byId(id); if (f && f.decision) this.decide(f, null); }

  /** Ignore: remembered in this .stet file so future reviews never flag the passage again. */
  ignore(id) {
    const f = this.byId(id);
    if (!f || f.decision) return;
    if (!this.doc.revision) this.doc.revision = { ignored: [] };
    const e = ignoreEntry(f);
    if (!this.doc.revision.ignored.some((x) => x.category === e.category && normalize(x.text) === normalize(e.text))) this.doc.revision.ignored.push(e);
    this.decide(f, 'ignored');
  }

  /** Set a suggestion aside as a guideline (every document of this form), with a note in the writer's words if
   *  they want; the guidelines learn from it (core/guidelines.js), so similar ones stop coming up. */
  async addToGuidelines(id, note) {
    const f = this.byId(id);
    if (!f || f.decision) return;
    const v = note ?? await dlg.prompt('ADD TO GUIDELINES', 'Why it is fine (optional)', '', `Revise learns from it, in ${this.words.every}.`);
    if (v == null) return;
    await this.saveFlags(addFlag(this.flags, flagOf(f, { note: v })));
    this.decide(f, 'guideline');
  }

  select(id, focus = true) {
    const f = this.byId(id);
    if (!f) return;
    this.cur = id;
    const at = this.located(f);
    if (at) this.jump(pos(at.b, at.s), true, pos(at.b, at.e), true); // a glide to its passage, not a jump
    this.render();
    this.paint();
    if (focus) {
      const n = this.host.querySelector(`[data-id="${CSS.escape(id)}"]`);
      if (n) n.scrollIntoView({ block: 'nearest' });
    }
  }

  step(dir) {
    const open = this.open().filter((f) => this.located(f));
    if (!open.length) return;
    const i = open.findIndex((f) => f.id === this.cur);
    const next = open[(i + dir + open.length) % open.length] || open[0];
    if (!this.visible) this.show(true);
    this.select(next.id);
  }

  show(on) {
    const want = on ?? !this.visible;
    setPanel(this.host, want);
    if (!want) { this.closeCard(); this.setHover(null); }
    if (this.onShow) this.onShow(want);
    this.paint();
    if (want) this.render();
  }

  // ---- marks in the script -------------------------------------------------------------

  /** The pointer is over the lower end of the list. */
  atListEnd(e) {
    const list = this.host.querySelector('.rv-list');
    if (!list) return false;
    const r = list.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY <= r.bottom && e.clientY >= r.bottom - Math.min(96, r.height / 3);
  }

  /** Near the lower end, a floating DECIDED button while the decided ones are out of sight below. */
  nearEnd(on) {
    this.near = on;
    const btn = this.host.querySelector('.rv-jump'), head = this.host.querySelector('.rv-decided'), list = this.host.querySelector('.rv-list');
    if (!btn) return;
    const below = !!head && !!list && head.getBoundingClientRect().top > list.getBoundingClientRect().bottom - 8;
    btn.classList.toggle('on', !!on && below);
  }

  /** Scroll the decided suggestions into view, unfolded. */
  toDecided() {
    if (!this.showDecided) { this.showDecided = true; this.render(); }
    const list = this.host.querySelector('.rv-list'), head = this.host.querySelector('.rv-decided');
    if (list && head) list.scrollTop += head.getBoundingClientRect().top - list.getBoundingClientRect().top;
    this.nearEnd(false);
  }

  setHover(id) {
    if (id === this.hover) return;
    this.hover = id;
    for (const n of this.host.querySelectorAll('.rv-item.hov')) n.classList.remove('hov');
    if (id) this.host.querySelector(`.rv-item[data-id="${CSS.escape(id)}"]`)?.classList.add('hov');
    this.paint();
  }

  paint() {
    if (!this.visible || !this.findings.length) { if (this.view.revision) { this.view.revision = null; this.view.schedule(); } return; }
    const marks = [];
    for (const f of this.findings) {
      const hov = f.id === this.hover;
      if (f.decision && !hov) continue;
      const at = hov ? shownRange(f, this.located(f), this.editor.blocks) : this.located(f);
      if (!at) continue; // never point at a passage we can't identify
      marks.push({ b: at.b, s: at.s, e: Math.max(at.e, at.s + 1), cat: f.decision ? 'decided' : f.category, cur: f.id === this.cur, hov, id: f.decision ? null : f.id });
    }
    marks.sort((x, y) => (x.b - y.b) || (x.s - y.s));
    this.view.revision = { marks };
    this.view.schedule();
    if (this.card && !this.open().some((f) => f.id === this.card.id)) this.closeCard();
  }

  // ---- the card on a passage ------------------------------------------------------------

  /** The open suggestion whose underline is under the pointer, if any (the underlines are drawn by view.js). */
  markAt(x, y) {
    for (const el of this.view.revLayer.children) {
      if (!el.dataset.f) continue;
      const r = el.getBoundingClientRect();
      if (x >= r.left && x < r.right && y >= r.top && y < r.bottom + 2) return el.dataset.f;
    }
    return null;
  }

  pointerAt(e) {
    if (e.buttons || !this.visible || !this.findings.length) return this.aimCard(null);
    this.aimCard(this.markAt(e.clientX, e.clientY));
  }

  /** The pointer rests on a suggestion's passage (or on none): its card opens after a moment, and goes
   *  a moment after the pointer leaves both the passage and the card. */
  aimCard(id) {
    clearTimeout(this.cardTimer);
    if (this.card && this.card.id === id) { clearTimeout(this.cardLeave); this.cardLeave = 0; return; }
    if (!id) {
      if (this.card && !this.cardLeave) this.cardLeave = setTimeout(() => { this.cardLeave = 0; this.closeCard(); }, 280);
      return;
    }
    this.cardTimer = setTimeout(() => this.openCard(id), this.card ? 120 : 380);
  }

  /** The suggestion as the panel shows it, under its passage: its kind and explanation, the change to
   *  make, and what else can be done with it (the spelling menu's look). */
  openCard(id) {
    const f = this.byId(id);
    const mark = [...this.view.revLayer.children].find((el) => el.dataset.f === id);
    if (!f || f.decision || !mark) return;
    this.closeCard(false);
    const ok = this.canApply(f);
    const el = dlg.h('div', { class: 'menu sp-menu rv-card k-' + f.category, role: 'dialog', 'aria-label': CATEGORY_LABEL[f.category] });
    el.innerHTML = `<div class="rvc-head"><span class="rv-kind">${esc(CATEGORY_LABEL[f.category])}</span><span class="rv-conf c-${f.confidence}" title="Confidence">${f.confidence}</span></div>`
      + `<div class="rvc-why" dir="auto">${esc(f.explanation)}</div>`
      + `<div class="mi sp-fix rvc-fix${ok ? '' : ' off'}" role="menuitem" data-act="accept" title="${ok ? `Replace “${esc(f.original)}” with this` : 'The original text is no longer there to replace'}"><span class="rv-new" dir="auto">${esc(f.replacement) || '(remove)'}</span></div>`
      + '<div class="sp-acts"><button class="sp-act" data-act="discard" title="Keep your text; drop this suggestion">DISCARD</button>'
      + `<button class="sp-act" data-act="ignore" title="Keep your text and never flag this passage again in this ${this.words.doc}">IGNORE</button>`
      + `<button class="sp-act" data-act="guide" title="Fine in ${this.words.every}: add to your guidelines, so similar suggestions stop coming up">+GUIDELINE</button></div>`;
    el.addEventListener('mousedown', (e) => e.preventDefault()); // the script keeps the keyboard
    el.addEventListener('mouseenter', () => { clearTimeout(this.cardLeave); this.cardLeave = 0; });
    el.addEventListener('mouseleave', () => this.aimCard(null));
    el.addEventListener('mouseup', (e) => {
      const act = e.button === 0 && e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      this.closeCard();
      if (act === 'accept') this.accept([id]);
      else if (act === 'discard') this.discard(id);
      else if (act === 'ignore') this.ignore(id);
      else if (act === 'guide') this.addToGuidelines(id);
    });
    document.body.appendChild(el);
    // Under the passage's line, from its start (above it if there's no room below).
    const r = mark.getBoundingClientRect(), below = r.bottom + 4 + el.offsetHeight <= innerHeight;
    el.style.left = Math.max(0, Math.min(r.left, innerWidth - el.offsetWidth)) + 'px';
    el.style.top = Math.max(0, below ? r.bottom + 4 : r.top - 4 - el.offsetHeight) + 'px';
    arrive(el, { dist: below ? 2 : -2, dur: DUR_FAST, scale: 0.98 }); // (as every menu opens)
    const off = new AbortController();
    this.card = { id, el, off };
    this.setHover(id); // (its card in the panel lights up too)
    addEventListener('mousedown', (e) => { if (!el.contains(e.target)) this.closeCard(); }, { capture: true, signal: off.signal });
    addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.closeCard(); } }, { capture: true, signal: off.signal });
    addEventListener('blur', () => this.closeCard(), { signal: off.signal });
  }

  closeCard(animated = true) {
    clearTimeout(this.cardTimer);
    clearTimeout(this.cardLeave);
    this.cardLeave = 0;
    const c = this.card;
    if (!c) return;
    this.card = null;
    c.off.abort();
    if (this.hover === c.id) this.setHover(null);
    if (animated) leave(c.el, () => c.el.remove(), { dist: 2 }); else c.el.remove();
  }

  // ---- what a review covers ---------------------------------------------------------------

  /** The element types a review checks (every document of this form). */
  types() { return reviewTypes(this.setting('reviewTypes'), this.mode); }
  /** The scenes left out of reviews in this screenplay: their headings' block ids. */
  skipped() { return new Set(this.doc?.revision?.skip || []); }

  /** The pages reviews cover in this screenplay, [from, to], or null for all of them. */
  pageRange() { return pageRange(this.doc?.revision?.pages, this.view.pages.length); }

  /** SCOPE: which elements Revise reviews (every document of this form) and which scenes (chapters) of this one. */
  async scopeDialog() {
    const mode = this.mode, w = this.words, usual = reviewableOf(mode), types = this.types(), skip = this.skipped();
    const row = (label, detail, on, data) => dlg.h('label', { class: 'sc-row', ...data }, dlg.h('input', { type: 'checkbox', checked: on }),
      dlg.h('span', { class: 'sc-main' }, label), detail ? dlg.h('span', { class: 'sc-meta' }, detail) : null);
    const els = elementOrder(mode).map((t) => row(TYPE_LABEL[t], '', types.has(t), { 'data-t': t, ...(usual.has(t) ? {} : { title: CONTEXT_TIP[mode] }) }));
    const blocks = this.editor.blocks, scenes = [];
    blocks.forEach((b, i) => { if (b.type === 'scene') scenes.push({ b, i }); });
    const sceneRows = scenes.map(({ b, i }, k) => row(b.text.trim() || `Untitled ${w.scene}`, `${k + 1} · page ${pageOf(this.view.pages, i, 0) + 1}`, !skip.has(b.id), { 'data-id': b.id }));
    const count = dlg.h('span', { class: 'sc-count' });
    const list = dlg.h('div', { class: 'sc-list' }, ...(sceneRows.length ? sceneRows : [dlg.h('div', { class: 'empty' }, `No ${w.scenes} yet.`)]));
    const all = (on) => { for (const r of sceneRows) r.querySelector('input').checked = on; recount(); };
    const recount = () => { const n = sceneRows.filter((r) => r.querySelector('input').checked).length; count.textContent = `${n} of ${sceneRows.length}`; };
    list.addEventListener('change', recount);
    recount();
    // PAGES: a range instead of the whole screenplay.
    const nPages = Math.max(1, this.view.pages.length), cur = this.pageRange() || [1, nPages];
    const num = (v) => dlg.h('input', { type: 'number', class: 'sc-pg', min: 1, max: nPages, value: v, 'aria-label': 'page' });
    const from = num(cur[0]), to = num(cur[1]);
    const pages = dlg.h('div', { class: 'sc-pages' }, 'Pages', from, 'to', to, dlg.h('span', { class: 'sc-meta' }, `of ${nPages}`));
    const body = dlg.h('div', { class: 'body scope' },
      dlg.h('div', { class: 'sc-k' }, 'ELEMENTS', dlg.h('span', { class: 'sc-note' }, w.every)),
      dlg.h('div', { class: 'sc-els' }, ...els),
      dlg.h('div', { class: 'sc-k' }, 'PAGES', dlg.h('span', { class: 'sc-note' }, `this ${w.doc}`), dlg.h('span', { class: 'grow' }),
        dlg.h('button', { class: 'tb', onclick: () => { from.value = 1; to.value = nPages; } }, 'ALL')),
      pages,
      dlg.h('div', { class: 'sc-k' }, w.scenes.toUpperCase(), dlg.h('span', { class: 'sc-note' }, `this ${w.doc}`), count,
        dlg.h('span', { class: 'grow' }),
        sceneRows.length ? dlg.h('button', { class: 'tb', onclick: () => all(true) }, 'ALL') : null,
        sceneRows.length ? dlg.h('button', { class: 'tb', onclick: () => all(false) }, 'NONE') : null),
      list);
    const v = await dlg.open({
      title: 'SCOPE', sub: 'what Revise reviews', cls: 'scope-dlg', body,
      buttons: [{ label: 'Cancel', value: null }, { label: 'Save', value: true, primary: true }],
    });
    if (!v) return;
    const chosen = els.filter((r) => r.querySelector('input').checked).map((r) => r.dataset.t);
    const same = chosen.length === usual.size && chosen.every((t) => usual.has(t));
    await this.setSettings({ [settingKey('reviewTypes', mode)]: same ? null : chosen }); // (the form's usual ones: no setting)
    const off = sceneRows.filter((r) => !r.querySelector('input').checked).map((r) => r.dataset.id);
    const before = [...skip].sort().join(), after = [...off].sort().join();
    const range = pageRange([from.value, to.value], this.view.pages.length);
    const oldRange = String(this.pageRange());
    if (before !== after || String(range) !== oldRange) {
      this.doc.revision = this.doc.revision || { ignored: [] };
      if (off.length) this.doc.revision.skip = off; else delete this.doc.revision.skip;
      if (range) this.doc.revision.pages = range; else delete this.doc.revision.pages;
      this.session.touch();
    }
    this.render();
  }

  // ---- panel ------------------------------------------------------------------------------

  onClick(e) {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    e.preventDefault();
    const id = t.closest('[data-id]')?.dataset.id;
    switch (t.dataset.act) {
      case 'run': return this.start();
      case 'run-strict': return this.start({ strict: true });
      case 'fold-held': this.showHeld = !this.showHeld; return this.render();
      case 'cancel': return this.cancel();
      case 'retry': return this.retryFailed();
      case 'key': return keyDialog();
      case 'guides': return guidelinesDialog(this);
      case 'scope': return this.scopeDialog();
      case 'select': return this.select(id, false);
      case 'accept': return this.accept([id]);
      case 'discard': return this.discard(id);
      case 'reopen': return this.reopen(id);
      case 'ignore': return this.ignore(id);
      case 'guide': return this.addToGuidelines(id);
      case 'all': return this.acceptAll(null);
      case 'fold': this.showDecided = !this.showDecided; return this.render();
      case 'to-decided': return this.toDecided();
    }
  }

  statusHTML() {
    const r = this.run, rv = this.review;
    if (r && !r.finished) {
      const sub = r.chunks.length > 1 ? `${r.done} of ${r.chunks.length} sections done` : 'Reviewing in one request';
      return `<div class="rv-progress" role="status" aria-live="polite">
        <div class="rv-indet" aria-hidden="true"><i></i></div>
        <div class="rv-stage"><span class="rv-stage-t">${(STAGE[r.stage] || STAGE.reviewing)(this.words.text)}</span><span class="rv-el">${elapsed(r.started)}</span></div>
        <div class="rv-stage"><span class="hint">${sub} · you can keep writing</span>${r.stage === 'cancelling' ? '' : '<button class="tb" data-act="cancel">CANCEL</button>'}</div></div>`;
    }
    // The last review in one line at the top (all of it in the tooltip), the button centred under it.
    let msg;
    const n = this.open().length;
    if (r && r.fatal) msg = 'Review failed';
    else if (rv) {
      const when = rv.at ? `${dateText(rv.at, false)}, ${timeText(rv.at)}` : '';
      const state = { cancelled: 'Review cancelled', interrupted: 'Review interrupted', partial: 'Review incomplete', failed: 'Review failed', running: 'Review interrupted' }[rv.state] || (rv.strict ? 'Strict review' : 'Reviewed');
      const held = this.held().length, shown = this.findings.length - held;
      msg = `${state}${when ? ' ' + when : ''} · ${n ? `${n} of ${shown} open` : `${shown} decided`}`;
      if (r && r.suppressed) msg += ` · ${r.suppressed} ignored`;
      if (held) msg += ` · ${held} held back by your guidelines`;
      if (r && r.facts) msg += ` · ${r.facts} fact${r.facts === 1 ? '' : 's'} checked`;
      if (r && r.rejected) msg += ` · ${r.rejected} unverifiable dropped`;
    } else msg = 'Nothing changes until you accept it';
    // The two reviews side by side, set alike: the usual one, and the strict one that leaves the guidelines out.
    let html = `<div class="rv-status"><div class="rv-line" title="${esc(msg)}">${esc(msg)}</div><div class="rv-runs"><button class="btn primary rv-run" data-act="run" title="Review the ${this.words.doc}; what your guidelines cover is held back">REVIEW</button><button class="btn rv-run rv-strict" data-act="run-strict" title="Review the ${this.words.doc} without your guidelines: everything Claude finds is shown (passages ignored in this ${this.words.doc} stay ignored)">STRICT REVIEW</button></div></div>`;
    if (r && r.fatal) html += `<div class="rv-fail">${esc(r.fatal.message)}</div>`;
    if (r && r.finished && r.failed.size) {
      const first = [...r.failed.values()][0];
      html += `<div class="rv-fail">${r.failed.size} section${r.failed.size === 1 ? '' : 's'} failed: ${esc(first.message)} <button class="tb" data-act="retry">RETRY</button></div>`;
    }
    return html;
  }

  renderStatus() {
    const el = this.host.querySelector('.rv-head');
    if (el) el.innerHTML = this.statusHTML(); else this.render();
  }

  render() {
    if (!this.visible) return;
    const open = this.open(), held = this.held();
    const decided = this.findings.filter((f) => f.decision && f.decision !== 'held');
    let body = '';
    // One list in script order; each card names its kind.
    if (open.length) {
      body += '<div class="rv-group">';
      for (const f of open) body += this.item(f);
      body += '</div>';
    }
    // What the guidelines held back: out of the way, never out of sight (REOPEN brings one back).
    if (held.length) {
      body += `<div class="rv-group rv-held"><div class="rv-gh"><button class="tb" data-act="fold-held" title="Suggestions your guidelines cover. REOPEN brings one back.">${this.showHeld ? '▾' : '▸'} HELD BACK · ${held.length}</button></div>`;
      if (this.showHeld) for (const f of held) body += this.item(f);
      body += '</div>';
    }
    if (decided.length) {
      body += `<div class="rv-group rv-decided"><div class="rv-gh"><button class="tb" data-act="fold">${this.showDecided ? '▾' : '▸'} DECIDED · ${decided.length}</button></div>`;
      if (this.showDecided) for (const f of decided) body += this.item(f);
      body += '</div>';
    }
    const r = this.run;
    if (!body && this.review && (!r || r.finished) && this.review.state === 'complete') body = '<div class="empty">No problems found. The writing reads naturally.</div>';
    const nApply = open.filter((f) => this.canApply(f)).length;
    const foot = `<div class="rv-foot">${nApply > 1 ? '<button class="tb" data-act="all">ACCEPT ALL…</button>' : ''}<span class="grow"></span><button class="tb" data-act="scope" title="Choose the elements, pages and ${this.words.scenes} Revise reviews">SCOPE</button><button class="tb" data-act="guides">GUIDELINES</button><button class="tb" data-act="key">CONNECTION</button></div>`;
    const list = this.host.querySelector('.rv-list');
    const scroll = list ? list.scrollTop : 0;
    const jump = decided.length ? `<button class="rv-jump" data-act="to-decided" title="Go to the decided suggestions">DECIDED · ${decided.length} ↓</button>` : '';
    this.host.innerHTML = `<div class="rv-head">${this.statusHTML()}</div><div class="rv-wrap"><div class="list rv-list">${body}</div>${jump}</div>${foot}`;
    this.host.querySelector('.rv-list').scrollTop = scroll;
    if (this.near) this.nearEnd(true);
  }

  /** Where a suggestion is: the scene (its heading, ending in "…" if it doesn't fit) and the page. */
  whereHTML(at) {
    if (!at) return '';
    const blocks = this.editor.blocks, b = blocks[at.b];
    if (!b) return '';
    let k = at.b;
    while (k >= 0 && blocks[k].type !== 'scene') k--;
    const w = this.words, scene = k < 0 ? `Before the first ${w.scene}` : blocks[k].text.trim() || `Untitled ${w.scene}`;
    const pg = pageOf(this.view.pages, at.b, lineIndexOf(linesOf(b), at.s)) + 1;
    return `<div class="rv-where" title="${esc(scene)} · page ${pg}"><span class="rv-sc">${esc(scene)}</span><span class="rv-pg">PAGE ${pg}</span></div>`;
  }

  item(f) {
    const cls = [f.id === this.cur ? 'cur' : '', f.id === this.hover ? 'hov' : '', f.decision ? 'decided' : ''].join(' ');
    const at = this.located(f);
    const guide = f.guide && !f.decision ? `<span class="rv-guide" title="${esc(`Close to something you set aside before${f.guide.notes.length ? ': ' + f.guide.notes.join('; ') : ''}`)}">GUIDELINE?</span>` : '';
    const head = `<div class="nh"><span class="rv-kind">${CATEGORY_LABEL[f.category]}</span>${guide}<span class="rv-conf c-${f.confidence}" title="Confidence">${f.confidence}</span></div>${this.whereHTML(at)}`;
    const diff = `<span class="rv-old">${esc(f.shownOriginal)}</span> <span class="rv-arrow">→</span> <span class="rv-new">${esc(f.shownReplacement)}</span>`;
    let actions, note = '';
    if (!f.decision) {
      const ok = this.canApply(f);
      if (!at) note = `<div class="rv-lost">The original passage can no longer be located in the ${this.words.text}.</div>`;
      else if (isApplied(f, at, this.editor.blocks)) note = `<div class="rv-lost">The change is still in the ${this.words.text}; accepting keeps it.</div>`;
      else if (!ok) note = '<div class="rv-lost">The passage has been edited since the review.</div>';
      actions = `<button class="tb" data-act="accept"${ok ? '' : ' disabled title="The original text is no longer there to replace"'}>ACCEPT</button><button class="tb" data-act="discard" title="Keep your text; drop this suggestion">DISCARD</button><button class="tb" data-act="ignore" title="Keep your text and never flag this passage again in this ${this.words.doc}">IGNORE</button><button class="tb" data-act="guide" title="Fine in ${this.words.every}: add to your guidelines, so similar suggestions stop coming up">+GUIDELINE</button>`;
    } else {
      const extra = f.decision === 'accepted' && !at ? ` · change no longer found in the ${this.words.text}` : f.decision === 'held' && f.heldBy ? `: “${esc(f.heldBy)}”` : '';
      actions = `<span class="rv-dec">${DECISION_LABEL[f.decision]}${extra}</span><button class="tb" data-act="reopen" title="Make this suggestion undecided again (does not change the ${this.words.text})">REOPEN</button>`;
    }
    // A press anywhere on the card shows its passage; the buttons on it keep their own jobs (the nearest data-act wins).
    return `<div class="rv-item k-${f.category} ${cls}" data-id="${esc(f.id)}" data-act="select" title="${at ? `Show in the ${this.words.text}` : 'Passage not found'}">
      ${head}<div class="rv-diff" dir="auto">${diff}</div>
      <div class="rv-why" dir="auto">${esc(f.explanation)}</div>${note}
      <div class="rv-acts">${actions}</div></div>`;
  }
}

/** Why an element outside the usual ones is mostly context, in each form. */
const CONTEXT_TIP = {
  script: 'Only a misspelt or wrong word is flagged here; capitals and abbreviations are left alone',
  prose: 'Only a misspelt or wrong word, or an obvious typo, is flagged here: titles and quoted words are left as they are',
};
const PLURAL = {
  scene: 'scene headings', action: 'action', character: 'character names', dialogue: 'dialogue', paren: 'parentheticals', transition: 'transitions', shot: 'shots',
  prose: 'prose', speech: 'dialogue', quote: 'quotes', section: 'section headings', epigraph: 'epigraphs',
};
/** "action, dialogue and parentheticals": the elements a review sends, in plain words. */
function typesText(types, mode) {
  const w = elementOrder(mode).filter((t) => types.has(t)).map((t) => (t === 'scene' && mode === 'prose' ? 'chapter titles' : PLURAL[t]));
  return w.length > 1 ? w.slice(0, -1).join(', ') + ' and ' + w.at(-1) : w[0] || 'nothing';
}

function elapsed(t0) {
  const s = Math.max(0, Math.round((Date.now() - t0) / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}

// ---- dialogs -------------------------------------------------------------------------------

const CONNECTIONS = [
  ['auto', 'Automatic: a saved API key, else your sign-in'],
  ['cli', 'Claude sign-in (Claude Code), no API key'],
  ['api', 'API key (billed to an Anthropic API account)'],
];

/** What a status means for the next review, in a sentence. */
function connectionText(st) {
  const via = st.source === 'saved' ? `a saved API key (${st.hint}), encrypted by the operating system`
    : st.source === 'env' ? 'the ANTHROPIC_API_KEY environment variable'
    : st.source === 'claude-code' ? `${st.cli} on your existing Claude sign-in, no key needed`
    : st.source === 'codex' ? `${st.codex} on your OpenAI sign-in, since no Claude is set up` : null;
  const backup = st.codex && st.source !== 'codex' ? ` If Claude has no usage left, ${st.codex} takes over.` : '';
  if (via) return `Reviews use ${via}.${backup}`;
  if (st.provider === 'cli') return 'Claude Code was not found. Install the Claude desktop app (or Claude Code) and sign in; STET then finds it by itself.' + (st.key ? ' Or choose the API key below.' : '');
  if (st.provider === 'api') return 'No API key is set up yet: paste one below (console.anthropic.com).' + (st.cli ? ` Or choose your Claude sign-in (${st.cli} was found).` : '');
  return 'Claude Code was not found. Install the Claude desktop app or Claude Code and sign in: STET then uses that sign-in automatically. Or paste an Anthropic API key (console.anthropic.com).';
}

export async function keyDialog(lead = '') {
  let st = await api.invoke('claude:key-status');
  const input = dlg.h('input', { type: 'password', placeholder: 'sk-ant-…', spellcheck: false, autocomplete: 'off' });
  const where = dlg.h('p', { class: st.source === 'none' ? '' : 'hint' }, connectionText(st));
  const choice = dlg.h('select', {
    onchange: async () => {
      await api.invoke('claude:provider-set', choice.value);
      st = await api.invoke('claude:key-status');
      where.textContent = connectionText(st);
      where.className = st.source === 'none' ? '' : 'hint';
    },
  }, ...CONNECTIONS.map(([v, label]) => dlg.h('option', { value: v, selected: st.provider === v }, label)));
  const v = await dlg.open({
    title: 'CLAUDE CONNECTION', sub: 'a key is stored encrypted',
    body: dlg.h('div', { class: 'body', style: 'max-width:560px' },
      lead ? dlg.h('p', {}, lead) : null,
      dlg.h('div', { class: 'field' }, dlg.h('label', {}, 'Connect through'), choice),
      where,
      dlg.h('div', { class: 'field' }, dlg.h('label', {}, 'API key (optional)'), input),
      dlg.h('p', { class: 'hint' }, 'A key is never in your files, and is only sent to the Anthropic API when you start a review. STET never switches between your sign-in and a key by itself: if the chosen one fails, the review says so.')),
    buttons: [
      ...(st.key === 'saved' ? [{ label: 'Remove key', value: 'clear' }] : []),
      { label: 'Check', value: 'check' },
      { label: 'Close', value: null },
      { label: 'Save', value: 'save', primary: true },
    ],
  });
  if (v === 'clear') { await api.invoke('claude:key-clear'); return (await api.invoke('claude:key-status')).source !== 'none'; }
  if (v === 'save' && input.value.trim()) {
    const r = await api.invoke('claude:key-set', input.value);
    input.value = '';
    if (!r.ok) { await dlg.alertBox('KEY NOT SAVED', r.error); return false; }
    st = await api.invoke('claude:key-status');
  }
  if (v === 'check' || (v === 'save' && st.key === 'saved' && st.source === 'saved')) {
    if (st.source === 'none') { await dlg.alertBox('NOT SET UP', connectionText(st)); return false; }
    const t = await api.invoke('claude:key-test');
    if (!t.ok) { await dlg.alertBox(st.source === 'claude-code' ? 'CLAUDE CODE CHECK FAILED' : st.source === 'codex' ? 'CODEX CHECK FAILED' : 'KEY TEST FAILED', t.message); return st.source !== 'none'; }
    if (v === 'check') await dlg.alertBox('READY', st.source === 'claude-code' ? `${st.cli} is signed in. Reviews use your Claude plan.` : st.source === 'codex' ? 'Codex is signed in. Reviews use your OpenAI plan.' : 'The API key works.');
  }
  return (await api.invoke('claude:key-status')).source !== 'none';
}
