// Spelling (the toolbar's SPELLING menu): obvious slips underlined with a thin pale red line,
// fixed from a right-click (with Add to dictionary and Ignore in this script), and, with Auto on,
// corrected as Space moves on to the next word. A right-click on a flagged word inside a selection
// that holds several does the same for all of them at once: the obvious fixes in one undo step, or
// every one of them added to the dictionary or ignored.
//
// With no dictionary on the computer, STET offers once a start to download the one for its
// language (a small notice above the status bar, never a window to dismiss): DOWNLOAD fetches it in
// the background, NOT NOW leaves it for the next start, DON'T ASK AGAIN ends the offers for good.
// Either way the SPELLING button carries a small "!" until there is one, and says why.
//
// The words are checked against a dictionary installed on the computer, in the main process
// (src/main/spell.js); a Mac can use its own checker.
// Its dictionary (settings.dictionary, every screenplay) is spelling's own: Claude's revision keeps
// guidelines of its own (core/guidelines.js). Words ignored are kept with the script
// (doc.revision.ignored, as "spelling"), so neither comes up again.

import { pos, cmp } from '../core/editor.js';
import { SPELLED, wordsToCheck, namesIn, inCaseOf, oneEdit, languageName } from '../core/spell.js';
import { isExtraWord } from '../core/extrawords.js';
import { normalize as normal } from '../core/revision.js';
import { BlockMemo } from '../core/blockmemo.js';
import { h, esc, open as openDialog } from './ui/dialog.js';
import { closeMenu } from './ui/commands.js';
import { menuKey, isModifier, take } from './ui/menukeys.js';
import { arrive, leave, DUR_FAST } from './ui/motion.js';

const DEFAULTS = { on: true, lang: null, suggest: true, auto: false, noOffer: false }; // (noOffer: never offer to download a dictionary again)
// The languages Add a Language offers to download (any installed one is simply chosen instead).
const LANGUAGES = ['en-US', 'en-GB', 'en-AU', 'en-CA', 'en-ZA', 'fr-FR', 'fr-CA', 'de-DE', 'de-AT', 'de-CH', 'es-ES', 'es-MX', 'it-IT', 'pt-BR', 'pt-PT',
  'nl-NL', 'sv-SE', 'da-DK', 'nb-NO', 'fi-FI', 'pl-PL', 'cs-CZ', 'sk-SK', 'hu-HU', 'ro-RO', 'el-GR', 'tr-TR', 'ru-RU', 'uk-UA', 'ca-ES'];
const BOOK = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 3.2C5 2.4 3.6 2 1.5 2v7.4c2.1 0 3.5.4 4.5 1.2 1-.8 2.4-1.2 4.5-1.2V2C8.4 2 7 2.4 6 3.2zm0 0v7.4" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/></svg>';
const IGNORE = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 6s1.8-3.4 5-3.4S11 6 11 6 9.2 9.4 6 9.4 1 6 1 6z" fill="none" stroke="currentColor" stroke-width="1.1"/><circle cx="6" cy="6" r="1.5" fill="currentColor"/><path d="M2 10.5l8-9" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>';

/** A word as the lists compare it: any case, its accents and apostrophes written either way. */
const normalize = (w) => normal(w).normalize('NFC').replace(/’/g, "'");

export class Spelling {
  constructor({ api, editor, view, session, getSettings, setSettings, after, onState, notify }) {
    this.notify = notify;
    this.installing = false; // the language of a dictionary on its way (install())
    this.api = api; this.ed = editor; this.view = view; this.session = session;
    this.getSettings = getSettings; this.setSettings = setSettings; this.after = after; this.onState = onState;
    this.list = [];          // the dictionaries installed: [{ id, code, label }]
    this.ready = false;      // the chosen one is loaded
    this.results = new Map(); // word → null (fine) | { fixes, auto }, with the loaded dictionary
    this.asking = null;      // words on their way to the checker
    this.tokens = new BlockMemo((b) => wordsToCheck(b.text)); // block → its words to check (blocks are replaced, never changed)
    this.nameCache = new BlockMemo((b) => [...namesIn(b.text)]); // paragraph -> the names in it
    this.forgetFlagged();    // this.flagged: block → its words the dictionary has a fix for (paint())
    this.marks = [];         // [{ b, s, e, word, fixes, auto }] in script order
    this.timer = 0;
    this.pop = null;
    this.offered = false;    // the download was offered (or started) since STET started
    this.offerEl = null;     // the offer, while it is up
  }

  /** Spelling is on and has nothing to check with (and none is on its way). */
  get missing() { return this.opts.on && !this.list.length && !this.installing; }

  get opts() { return { ...DEFAULTS, ...(this.getSettings().spelling || {}) }; }
  get lang() { return this.list.find((d) => d.id === this.opts.lang) || null; }

  /** Find the dictionaries and load the chosen one (or the one for this computer's language). */
  async init() {
    try {
      const { list, pick } = await this.api.invoke('spell:list');
      this.list = list;
      if (!this.lang && pick) await this.setSettings({ spelling: { ...this.opts, lang: pick } });
    } catch { this.list = []; }
    await this.load();
    this.offer();
  }

  async load() {
    this.ready = false;
    this.results.clear();
    this.forgetFlagged();
    this.paint();
    const o = this.opts, lang = this.lang;
    if (!o.on || !lang) { this.api.invoke('spell:off').catch(() => {}); this.onState(); return; }
    try { await this.api.invoke('spell:load', lang.id); this.ready = this.lang === lang; } catch { this.ready = false; }
    this.onState();
    this.scan();
  }

  /** Change a setting (on, lang, suggest, auto); the checker follows. */
  async set(patch) {
    const was = this.opts;
    await this.setSettings({ spelling: { ...was, ...patch } });
    if (was.on !== this.opts.on || was.lang !== this.opts.lang) await this.load();
    else { this.paint(); this.onState(); }
    if (this.opts.on && !was.on) this.offer(); // (turned on with none to check with)
    else if (!this.opts.on) this.closeOffer();
  }

  // ---- no dictionary: the offer to download one ------------------------------------------------

  /** Offer the dictionary for this computer's language: once a start, and never after DON'T ASK AGAIN. */
  async offer() {
    if (!this.missing || this.offered || this.opts.noOffer) return;
    this.offered = true;
    const lang = await this.api.invoke('spell:install-offer').catch(() => null);
    if (!this.missing || this.offerEl) return;
    const el = this.offerEl = h('div', { class: 'offer sp-offer', role: 'status' },
      h('span', { class: 'offer-t' }, `Spelling needs a dictionary${lang ? `: ${lang.label} can be downloaded now` : ''}.`),
      h('button', { class: 'tb primary', 'data-o': 'get', title: 'Download it in the background; spelling starts as soon as it is in' }, 'DOWNLOAD'),
      h('button', { class: 'tb', 'data-o': 'later', title: 'Ask again the next time STET starts' }, 'NOT NOW'),
      h('button', { class: 'tb', 'data-o': 'never', title: 'Never offer again. SPELLING > Add a Language downloads one whenever you want' }, 'DON’T ASK AGAIN'));
    el.addEventListener('mousedown', (e) => e.preventDefault()); // the script keeps the keyboard
    el.addEventListener('click', async (e) => {
      const o = e.target.closest('[data-o]')?.dataset.o;
      if (!o) return;
      this.closeOffer();
      if (o === 'get') this.install();
      else if (o === 'never') { await this.setSettings({ spelling: { ...this.opts, noOffer: true } }); this.onState(); }
    });
    document.body.appendChild(el);
    arrive(el, { dist: -3, dur: DUR_FAST * 2 });
  }

  closeOffer() {
    const el = this.offerEl;
    if (!el) return;
    this.offerEl = null;
    leave(el, () => el.remove(), { dist: -3 });
  }

  // ---- what is flagged ----------------------------------------------------------------------

  /** The script changed: look again, a moment after the last key. */
  changed() { clearTimeout(this.timer); this.timer = setTimeout(() => this.scan(), 250); }

  /** Words not seen yet go to the checker; then the marks are drawn. */
  async scan() {
    clearTimeout(this.timer);
    if (!this.ready) return;
    const unseen = new Set();
    for (const b of this.ed.blocks) for (const t of this.wordsOf(b)) if (!this.results.has(t.word)) unseen.add(t.word);
    if (unseen.size) {
      const words = [...unseen].slice(0, 4000);
      const ask = this.asking = this.check(words);
      const got = await ask.catch(() => null);
      if (ask !== this.asking || !this.ready) return; // the dictionary changed meanwhile
      this.asking = null;
      if (got) this.learn(words, got); // (no answer: they are asked again after the next change)
      if (got && unseen.size > words.length) return this.scan();
    }
    this.paint();
  }

  learn(words, got) {
    for (const w of words) this.results.set(w, got[w] ?? null);
    if (words.some((w) => got[w])) this.forgetFlagged(); // (words that are fine change nothing drawn)
  }

  /** { word: null | { fixes, auto } }: the installed dictionary's answer, or a Mac's own. */
  check(words) {
    if (this.lang?.id !== 'macos') return this.api.invoke('spell:check', words);
    const out = {};
    for (const w of words) {
      if (isExtraWord(w) || !window.stet.misspelled(w)) { out[w] = null; continue; }
      const fixes = window.stet.suggestions(w).filter((f) => oneEdit(w.toLowerCase(), f.toLowerCase())).slice(0, 6).map((f) => inCaseOf(w, f));
      out[w] = fixes.length ? { fixes, auto: fixes.length === 1 ? fixes[0] : null } : null;
    }
    return Promise.resolve(out);
  }

  wordsOf(b) {
    return SPELLED.has(b.type) ? this.tokens.get(b) : [];
  }

  /** Recompute the marks from the answers (no checking): after an edit, a move of the caret, a word added or ignored. */
  paint() {
    const marks = [];
    if (this.ready) {
      const ed = this.ed, c = ed.caret, typing = !ed.hasSelection();
      const skip = this.skipped();
      ed.blocks.forEach((b, bi) => {
        for (const t of this.flagged.get(b)) {
          if (skip.has(normalize(t.word))) continue;
          if (typing && bi === c.b && c.o === t.e) continue; // still being typed
          marks.push({ b: bi, ...t });
        }
      });
      this.flagged.keep(ed.blocks); // (only the paragraphs the screenplay holds: not every version undo keeps)
      this.tokens.keep(ed.blocks);
    }
    this.marks = marks;
    this.view.spelling = this.ready && this.opts.suggest && marks.length ? { marks } : null;
    this.view.schedule();
  }

  /** The words of each paragraph the dictionary has a fix for, worked out once until it has another. */
  forgetFlagged() {
    this.flagged = new BlockMemo((b) => this.wordsOf(b).flatMap((t) => {
      const r = this.results.get(t.word);
      return r ? [{ s: t.s, e: t.e, word: t.word, fixes: r.fixes, auto: r.auto }] : [];
    }));
  }

  /** Words never flagged: in the dictionary, ignored in this script, the cast and the names in it. */
  skipped() {
    const dict = this.getSettings().dictionary || [], ign = this.session.doc.revision?.ignored || [];
    const key = `${this.session.doc.meta.id}|${this.ed.rev}|${dict.join('')}|${ign.map((x) => x.text).join('')}`; // (looked at on every move of the caret: kept until something changes, a word swapped for another included)
    if (this.skip && this.skip.key === key) return this.skip.set;
    const s = new Set(dict.map(normalize));
    for (const x of ign) if (x.category === 'spelling') s.add(normalize(x.text));
    for (const n of this.ed.characterNames()) for (const w of n.split(/\s+/)) s.add(normalize(w));
    for (const b of this.ed.blocks) if (SPELLED.has(b.type)) for (const n of this.nameCache.get(b)) s.add(normalize(n));
    this.nameCache.keep(this.ed.blocks);
    this.skip = { key, set: s };
    return s;
  }

  /** The flagged word at offset o of block b. */
  markAt(b, o) { return (this.view.spelling && this.marks.find((m) => m.b === b && o >= m.s && o <= m.e)) || null; }

  // ---- fixing -------------------------------------------------------------------------------

  /** Put `word` in place of the flagged one (one undo step), the caret where it was. From the menu
   *  (`reveal` false) the script stays where it is: a right-click leaves the caret wherever it was,
   *  pages away perhaps, and the fix must not scroll there. */
  fix(m, word, reveal = true) {
    const ed = this.ed, b = ed.blocks[m.b];
    if (!b || b.text.slice(m.s, m.e) !== m.word) return false;
    const c = ed.caret, d = word.length - (m.e - m.s);
    ed.replaceRanges([{ b: m.b, s: m.s, e: m.e }], [word]);
    ed.setSel(c.b === m.b && c.o >= m.e ? pos(c.b, c.o + d) : c);
    this.after(reveal);
    return true;
  }

  /** Ignore a word (or several) in this screenplay. */
  ignore(words) {
    const rv = this.session.doc.revision || (this.session.doc.revision = { ignored: [] });
    for (const word of [].concat(words)) if (!rv.ignored.some((x) => x.category === 'spelling' && normalize(x.text) === normalize(word))) rv.ignored.push({ text: word, category: 'spelling' });
    this.session.touch();
    this.paint();
  }

  /** Space after a word (Auto): an obvious slip in it is corrected there and then. */
  async spaced() {
    const o = this.opts;
    if (!o.on || !o.auto || !this.ready) return;
    const ed = this.ed, c = ed.caret, b = ed.blocks[c.b];
    if (ed.hasSelection() || !b || b.text[c.o - 1] !== ' ') return;
    const t = this.wordsOf(b).find((x) => x.e === c.o - 1);
    if (!t || this.skipped().has(normalize(t.word))) return;
    if (!this.results.has(t.word)) {
      const got = await this.check([t.word]).catch(() => null);
      if (!got || !this.ready) return;
      this.learn([t.word], got);
    }
    const r = this.results.get(t.word);
    if (r && r.auto && ed.blocks[c.b]?.text.slice(t.s, t.e) === t.word) this.fix({ b: c.b, ...t }, r.auto);
  }

  // ---- the right-click menu ------------------------------------------------------------------

  /** The flagged words inside the selection, in script order ([] with no selection). */
  marksInSelection() {
    if (!this.view.spelling || !this.ed.hasSelection()) return [];
    const [s, z] = this.ed.ordered();
    return this.marks.filter((m) => cmp(pos(m.b, m.s), s) >= 0 && cmp(pos(m.b, m.e), z) <= 0);
  }

  /** A right-click at a point in the script: the flagged word's fixes, if it is on one; on one of
   *  several inside the selection, what can be done with them all. */
  contextMenu(e) {
    if (!e.target.closest || !e.target.closest('.page')) return false;
    const p = this.view.posAt(e.clientX, e.clientY);
    const m = p && this.markAt(p.b, p.o);
    if (!m) return false;
    e.preventDefault();
    const many = this.marksInSelection();
    this.openMenu(many.length > 1 && many.includes(m) ? many : [m], e.clientX, e.clientY);
    return true;
  }

  /** Put each flagged word's obvious fix in its place: one undo step, the selection kept around them. Returns how many. */
  fixAll(marks) {
    const ed = this.ed, list = marks.filter((m) => m.auto && ed.blocks[m.b]?.text.slice(m.s, m.e) === m.word);
    if (!list.length) return 0;
    ed.replaceRanges(list.map((m) => ({ b: m.b, s: m.s, e: m.e })), list.map((m) => m.auto)); // (keeps the selection where it was, around the words)
    this.after(false);
    return list.length;
  }

  async addAllToDictionary(words) {
    const dict = [...(this.getSettings().dictionary || [])];
    for (const w of words) if (!dict.some((d) => normalize(d) === normalize(w))) dict.push(w);
    await this.setSettings({ dictionary: dict });
    this.paint();
  }

  /** The menu for one flagged word (its fixes) or for several selected ones (what can be done with them all). */
  openMenu(marks, x, y) {
    closeMenu(false);
    this.closeMenu(false);
    const m = marks[0], many = marks.length > 1;
    const words = [...new Set(marks.map((k) => k.word))], what = many ? `${words.length} words` : `"${m.word}"`;
    const pop = this.pop = h('div', { class: 'menu sp-menu', role: 'menu' });
    pop.addEventListener('mousedown', (e) => e.preventDefault()); // the script keeps the keyboard
    const item = (label, title, run) => {
      const row = h('div', { class: 'mi sp-fix', role: 'menuitem', title }, h('span', {}, label));
      row.addEventListener('mouseup', (e) => { if (e.button !== 0) return; this.closeMenu(); run(); });
      pop.appendChild(row);
    };
    if (many) {
      const sure = marks.filter((k) => k.auto);
      if (sure.length) item(sure.length === marks.length ? `Correct all ${sure.length}` : `Correct ${sure.length} of ${marks.length}`, sure.slice(0, 8).map((k) => `${k.word} → ${k.auto}`).join(', ') + (sure.length > 8 ? '…' : ''), () => this.fixAll(marks));
      else pop.appendChild(h('div', { class: 'mi sp-fix off', role: 'menuitem', 'aria-disabled': 'true' }, h('span', {}, 'No obvious fixes')));
    } else for (const f of m.fixes) item(f, null, () => this.fix(m, f, false));
    const acts = h('div', { class: 'sp-acts' });
    acts.innerHTML = `<button class="sp-act sp-dict" title="Add ${esc(what)} to your dictionary (every screenplay)" aria-label="Add to dictionary">${BOOK}<span>DICTIONARY</span></button>`
      + `<button class="sp-act sp-ign" title="Ignore ${esc(what)} in this screenplay" aria-label="Ignore in this screenplay">${IGNORE}<span>IGNORE</span></button>`;
    acts.querySelector('.sp-dict').addEventListener('click', () => { this.closeMenu(); this.addAllToDictionary(words); });
    acts.querySelector('.sp-ign').addEventListener('click', () => { this.closeMenu(); this.ignore(words); });
    pop.appendChild(acts);
    document.body.appendChild(pop);
    pop.style.left = Math.max(0, Math.min(x, innerWidth - pop.offsetWidth)) + 'px';
    pop.style.top = Math.max(0, Math.min(y, innerHeight - pop.offsetHeight)) + 'px';
    arrive(pop, { dist: 2, dur: DUR_FAST, scale: 0.98 });
    const off = this.popOff = new AbortController();
    addEventListener('mousedown', (e) => { if (!pop.contains(e.target)) this.closeMenu(); }, { capture: true, signal: off.signal });
    addEventListener('keydown', (e) => {
      if (e.isComposing || isModifier(e)) return;
      if (menuKey(pop, e)) return take(e); // (the arrows and Enter pick a fix)
      if (/^(Escape|Arrow|Enter$|Tab$)/.test(e.key)) take(e);
      this.closeMenu();
    }, { capture: true, signal: off.signal });
    addEventListener('blur', () => this.closeMenu(), { signal: off.signal });
  }

  closeMenu(animated = true) {
    const pop = this.pop;
    if (!pop) return;
    this.pop = null;
    this.popOff.abort();
    if (animated) leave(pop, () => pop.remove(), { dist: 2 }); else pop.remove();
  }

  // ---- installing one ------------------------------------------------------------------------

  /** A dictionary downloaded in the background, for this computer's language when it has none or for
   *  `locale` (Add a Language); a notice says when it is ready (or why not), and spelling uses it. */
  async install(locale) {
    if (this.installing) return;
    this.offered = true;
    this.closeOffer();
    this.installing = '…'; // (at once: a second call meanwhile does nothing)
    const offer = await this.api.invoke('spell:install-offer', locale).catch(() => ({ label: locale || 'the' }));
    this.installing = offer.label;
    this.onState();
    const r = await this.api.invoke('spell:install', locale).catch((e) => ({ ok: false, error: e.message }));
    this.installing = false;
    if (!r.ok) {
      console.warn('Spelling:', r.error); // (what each source answered)
      this.onState();
      this.notify(`The ${offer.label} dictionary could not be downloaded. Choose one in SPELLING > Add a Language to try again.`);
      return;
    }
    await this.setSettings({ spelling: { ...this.opts, on: true, lang: r.path } });
    await this.init();
    this.notify(`${offer.label} dictionary installed: spelling is on.`);
  }

  // ---- the toolbar menu -----------------------------------------------------------------------

  /** The SPELLING menu: the switch, Suggestions, Auto, and the dictionaries installed. With none,
   *  one is on its way (install()), or Add a Language stands out. */
  menuItems() {
    const o = this.opts, off = () => !this.opts.on;
    const langs = this.list.length
      ? this.list.map((d) => ({ label: d.label, checked: () => this.opts.lang === d.id, enabled: () => !off(), run: () => this.set({ lang: d.id }) }))
      : [{ label: this.installing ? `Installing ${this.installing}…` : 'No dictionary on this computer', enabled: () => false }];
    return [
      { label: 'Spelling', checked: () => o.on, run: () => this.set({ on: !o.on }) },
      { label: 'Suggestions', checked: () => o.suggest, enabled: () => !off(), run: () => this.set({ suggest: !o.suggest }) },
      { label: 'Auto', checked: () => o.auto, enabled: () => !off(), run: () => this.set({ auto: !o.auto }) },
      '-', ...langs,
      { label: 'Add a Language', enabled: () => !this.installing, highlight: !this.list.length && !this.installing, sub: () => Promise.resolve(this.languageItems()) },
      '-', 'spell-dict',
    ];
  }

  /** The words added to the dictionary (every screenplay) and those ignored in this one; each can be removed. */
  listsDialog() {
    const render = () => {
      const dict = this.getSettings().dictionary || [], ign = this.ignored();
      const row = (text, act, i) => `<tr><td>${esc(text)}</td><td style="text-align:right"><button class="tb" data-x="${act}" data-i="${i}">REMOVE</button></td></tr>`;
      return `<p class="hint">Dictionary, for every screenplay (${dict.length})</p><table class="t">${dict.map((d, i) => row(d, 'd', i)).join('') || '<tr><td class="hint">No words yet.</td></tr>'}</table>
        <p class="hint" style="margin-top:14px">Ignored in this screenplay (${ign.length})</p><table class="t">${ign.map((x, i) => row(x.text, 'i', i)).join('') || '<tr><td class="hint">No words ignored.</td></tr>'}</table>`;
    };
    const body = h('div', { class: 'body', style: 'width:480px', html: render() });
    body.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-x]');
      if (!b) return;
      const i = +b.dataset.i;
      if (b.dataset.x === 'd') {
        const dict = [...(this.getSettings().dictionary || [])];
        dict.splice(i, 1);
        await this.setSettings({ dictionary: dict });
      } else {
        const x = this.ignored()[i], all = this.session.doc.revision.ignored;
        all.splice(all.indexOf(x), 1);
        this.session.touch();
      }
      body.innerHTML = render();
      this.paint();
    });
    return openDialog({ title: 'SPELLING DICTIONARY', body, buttons: [{ label: 'Close', value: null, primary: true }] });
  }

  /** The words ignored in this script (the revision keeps its own ignores in the same list). */
  ignored() { return (this.session.doc.revision?.ignored || []).filter((x) => x.category === 'spelling'); }

  /** Add a Language: the common languages, an installed one chosen at once, any other downloaded. */
  languageItems() {
    return LANGUAGES.map((loc) => {
      const code = loc.replace('-', '_'), have = this.list.find((d) => d.code.toLowerCase() === code.toLowerCase());
      return have
        ? { label: languageName(code), current: this.opts.lang === have.id, title: 'Installed', run: () => this.set({ on: true, lang: have.id }) }
        : { label: languageName(code), title: 'Download this dictionary in the background', run: () => this.install(loc) };
    }).sort((a, b) => a.label.localeCompare(b.label));
  }
}
