// Prose pages: book and manuscript geometry, set in proportional type.
//
// A screenplay is laid out on its character grid (format.js). Prose is set in Times (or in the
// script's Courier, for a manuscript), so a line's width is the sum of its characters' advances,
// taken from the font's own widths (metrics.js) and never measured in the window: wrapping, the
// caret, the PDF and printing are the same arithmetic, in points. A page is still counted in rows,
// one row a line of the preset's leading, so pagination, the caret's row and every overlay keep
// the shape they have for a screenplay.
//
// `useSheet()` makes one sheet current: the open document's (sheetOf(doc)). Layout (layout.js) and
// everything that places text asks for the current one, so the editor, view and print model need no
// sheet of their own. A screenplay's sheet is SCRIPT, which changes nothing.

import { UPM, ASCENT, DESCENT, CODES, WIDTHS } from './metrics.js';
import { lineText, alignOf as scriptAlign, ELEMENT } from './format.js';
import { setProseMode, styleRuns } from './model.js';

// ---- the current sheet -------------------------------------------------------------------

export const SCRIPT = Object.freeze({ prose: false, key: 'script' });
export let current = SCRIPT;

/** Make `sheet` the one layout uses (SCRIPT for a screenplay). */
export function useSheet(sheet) {
  current = sheet || SCRIPT;
  setProseMode(current.prose);
  return current;
}

/** Run fn with `sheet` current, then put the one before back. */
export function withSheet(sheet, fn) {
  const was = current;
  useSheet(sheet);
  try { return fn(); } finally { useSheet(was); }
}

// ---- page sizes and presets --------------------------------------------------------------

const IN = 72; // points an inch

/** Pages a writer can choose (Format > Page Size), in points. The three book sizes are the trade
 *  paperback trims printers offer most (KDP, IngramSpark): 5 × 8, 5.5 × 8.5 and 6 × 9 inches. */
export const TRIMS = {
  a4: { label: 'A4', w: 595.28, h: 841.89 },
  letter: { label: 'US Letter', w: 612, h: 792 },
  '5x8': { label: '5 × 8 in', w: 5 * IN, h: 8 * IN, book: true },
  '5.5x8.5': { label: '5.5 × 8.5 in', w: 5.5 * IN, h: 8.5 * IN, book: true },
  '6x9': { label: '6 × 9 in', w: 6 * IN, h: 9 * IN, book: true },
};
export const TRIM_ORDER = ['a4', 'letter', '5x8', '5.5x8.5', '6x9'];

export const FONTS = { serif: 'Times', mono: 'Courier' };

/**
 * The styles a prose document can take, each after an established standard, and how far each may be
 * changed and still be that standard (`allow`). Lengths are in inches, sizes in points; `spacing` is
 * the leading as a multiple of the type size (2: double spaced).
 *
 *  - Novel: a trade paperback's interior. Justified, 11 on 14, a 0.25in first-line indent, the first
 *    paragraph after a heading or a break set flush, chapters on a new page a third of the way down,
 *    folios at the foot.
 *  - Manuscript: standard manuscript format, as agents and editors ask for it. 12pt, double spaced,
 *    ragged right, a 0.5in indent, 1in margins, "#" for a scene break, chapters on a new page a third
 *    down, and "Surname / TITLE / page" at the top right.
 *  - Essay: MLA style. 12pt, double spaced, a 0.5in indent, 1in margins, "Surname page" at the top right.
 *  - Plain A4: a blank page with standard margins and nothing else: no indents, a blank line between
 *    paragraphs, no page numbers.
 */
export const PRESETS = {
  novel: {
    label: 'Novel', hint: 'Book interior: justified, chapters on a new page',
    trim: '5.5x8.5', font: 'serif', size: 11, spacing: 1.3, align: 'justify', indent: 0.25, gap: 0,
    chapterPage: true, flushFirst: true, breakMark: '* * *', folio: 'foot', head: null,
    allow: { font: ['serif'], size: [10, 10.5, 11, 11.5, 12], spacing: [1.2, 1.25, 1.3, 1.35, 1.4, 1.5], align: ['justify', 'left'], indent: [0.2, 0.25, 0.3, 0.35], trims: ['5x8', '5.5x8.5', '6x9', 'a4', 'letter'] },
  },
  manuscript: {
    label: 'Manuscript', hint: 'Standard manuscript format: double spaced, for agents and editors',
    trim: 'a4', font: 'serif', size: 12, spacing: 2, align: 'left', indent: 0.5, gap: 0,
    chapterPage: true, flushFirst: false, breakMark: '#', folio: 'head', head: 'manuscript',
    allow: { font: ['serif', 'mono'], size: [12], spacing: [2], align: ['left'], indent: [0.5], trims: ['a4', 'letter'] },
  },
  essay: {
    label: 'Essay', hint: 'MLA style: double spaced, the surname and page at the top',
    trim: 'a4', font: 'serif', size: 12, spacing: 2, align: 'left', indent: 0.5, gap: 0,
    chapterPage: false, flushFirst: false, breakMark: '* * *', folio: 'head', head: 'essay',
    allow: { font: ['serif'], size: [11, 12], spacing: [1.5, 2], align: ['left', 'justify'], indent: [0.5], trims: ['a4', 'letter'] },
  },
  plain: {
    label: 'Plain A4', hint: 'A blank A4 page with standard margins, nothing else',
    trim: 'a4', font: 'serif', size: 12, spacing: 1.2, align: 'left', indent: 0, gap: 1,
    chapterPage: false, flushFirst: false, breakMark: '* * *', folio: null, head: null, plain: true,
    allow: { font: ['serif', 'mono'], size: [11, 12, 14], spacing: [1.2, 1.5, 2], align: ['left', 'justify'], indent: [0], trims: ['a4', 'letter'] },
  },
};
export const PRESET_ORDER = ['novel', 'manuscript', 'essay', 'plain'];

const pick = (v, list, d) => (list.includes(v) ? v : d);

/** A prose document's settings, every value within what its preset allows (unknown ones: its default). */
export function proseSettings(raw = {}) {
  const preset = PRESETS[raw.preset] ? raw.preset : 'novel';
  const P = PRESETS[preset], A = P.allow;
  return {
    preset,
    trim: pick(raw.trim, A.trims, P.trim),
    font: pick(raw.font, A.font, P.font),
    size: pick(raw.size, A.size, P.size),
    spacing: pick(raw.spacing, A.spacing, P.spacing),
    align: pick(raw.align, A.align, P.align),
    indent: pick(raw.indent, A.indent, P.indent),
    chapterPage: typeof raw.chapterPage === 'boolean' && !P.plain ? raw.chapterPage : P.chapterPage,
  };
}

/** Settings for `preset`, keeping the page and what else still fits it from `from`. */
export function switchPreset(from, preset) {
  return proseSettings({ ...from, preset, chapterPage: undefined, ...(from && PRESETS[preset].allow.trims.includes(from.trim) ? {} : { trim: undefined }) });
}

// ---- the sheet -----------------------------------------------------------------------------

// The margins of a page, in inches: top, bottom, inside (the binding edge, at the left on screen), outside.
function marginsFor(preset, trim) {
  if (preset !== 'novel' || !TRIMS[trim].book) return { top: 1, bottom: 1, inner: 1, outer: 1 };
  // A trade paperback's: room for a running head above and a folio below, a wider binding edge.
  return { top: 0.75, bottom: 0.75, inner: 0.75, outer: 0.6 };
}

// The elements of prose: [left inset, right inset] in inches (on a book page, six tenths of it), blank rows before, face (b/i), alignment
// (null: the paragraph alignment), whether the first line is indented, kept with what follows.
const ELEMENTS = {
  scene:    { inset: [0, 0], before: 2, after: 2, face: '', align: 'center', indent: false, keep: true },   // Chapter
  prose:    { inset: [0, 0], before: 0, face: '', align: null, indent: true },
  speech:   { inset: [0, 0], before: 0, face: '', align: null, indent: true },                   // Dialogue
  quote:    { inset: [0.5, 0.5], before: 1, after: 1, face: '', align: null, indent: false },
  section:  { inset: [0, 0], before: 1, face: 'b', align: 'left', indent: false, keep: true },
  epigraph: { inset: [1, 0.5], before: 0, face: 'i', align: 'left', indent: false },
  break:    { inset: [0, 0], before: 1, after: 1, face: '', align: 'center', indent: false, keep: false },
};
/** Elements after which a paragraph starts flush in a book (no first-line indent). */
const FLUSH_AFTER = new Set(['scene', 'section', 'break', 'epigraph', 'quote']);

const sheets = new Map();

/** The sheet for a document's settings (SCRIPT for a screenplay). One object per set of settings. */
export function sheetOf(doc) {
  const s = doc && doc.settings;
  if (!s || s.mode !== 'prose') return SCRIPT;
  return proseSheet(s.prose);
}

/**
 * The sheet for prose settings. `over` sets a page for print beyond what the editor offers (the book
 * export, core/book.js): trim, margins ({ top, bottom, inner, outer } in inches), size, spacing,
 * align, and mirror (the inside margin on the left of odd pages and the right of even ones).
 */
export function proseSheet(raw, over = {}) {
  const cfg = proseSettings(raw);
  for (const k of ['trim', 'size', 'spacing', 'align']) if (over[k] != null) cfg[k] = over[k];
  const mirror = !!over.mirror;
  const key = JSON.stringify(cfg) + (mirror ? '|m' : '') + (over.margins ? JSON.stringify(over.margins) : '');
  let S = sheets.get(key);
  if (S) return S;
  const P = PRESETS[cfg.preset], T = TRIMS[cfg.trim], M = over.margins || marginsFor(cfg.preset, cfg.trim);
  const size = cfg.size, lead = Math.round(size * cfg.spacing * 100) / 100;
  const inset = T.book ? 0.6 * IN : IN;
  const top = M.top * IN, bottom = M.bottom * IN;
  const bodyRows = Math.floor((T.h - top - bottom) / lead + 1e-6);
  const plain = !!P.plain;
  const el = {};
  for (const [t, e] of Object.entries(ELEMENTS)) {
    el[t] = {
      left: plain ? 0 : e.inset[0] * inset, right: plain ? 0 : e.inset[1] * inset,
      before: plain ? (t === 'scene' ? 0 : cfg.spacing >= 2 ? 0 : 1) : e.before, after: plain ? 0 : (e.after || 0),
      face: plain ? '' : e.face,
      align: plain ? null : e.align,
      indent: !plain && e.indent ? cfg.indent * IN : 0,
      keep: !!e.keep,
    };
  }
  // A blank line between paragraphs (Plain A4) needs none of its own: the gap is the line.
  if (plain && cfg.spacing >= 2) for (const t of Object.keys(el)) el[t].before = 0;
  // Double spacing gives quotes and breaks their room already.
  if (cfg.spacing >= 2) { for (const t of ['quote', 'break', 'section']) { el[t].before = 0; el[t].after = 0; } if (!plain) { el.scene.before = 1; el.scene.after = 1; } }
  S = {
    prose: true, key, cfg, preset: cfg.preset, P,
    font: cfg.font, mono: cfg.font === 'mono',
    page: { w: T.w, h: T.h }, trim: cfg.trim,
    margins: { top, bottom, inner: M.inner * IN, outer: M.outer * IN },
    mirror,
    size, lead,
    // where a line's baseline sits in its row, the way a browser sets it (half the leading above the font's own box)
    baseline: (lead - (ASCENT + DESCENT) / UPM * size) / 2 + ASCENT / UPM * size,
    textLeft: M.inner * IN, textWidth: T.w - (M.inner + M.outer) * IN,
    topRows: top / lead, bodyRows,
    align: cfg.align, flushFirst: P.flushFirst, chapterPage: cfg.chapterPage,
    // a chapter starting a page begins about a third of the way down
    drop: cfg.chapterPage ? Math.max(2, Math.round(bodyRows / 3) - 1) : 0,
    breakMark: P.breakMark, folio: P.folio, head: P.head, plain,
    el,
    cache: new WeakMap(), adv: new WeakMap(),
  };
  sheets.set(key, S);
  if (sheets.size > 64) sheets.delete(sheets.keys().next().value);
  return S;
}

// ---- type ------------------------------------------------------------------------------------

const INDEX = new Map(CODES.map((c, i) => [c, i]));
const N = INDEX.get(110); // "n"
const FACE = (st) => (st.includes('b') ? 1 : 0) + (st.includes('i') ? 2 : 0);

/** Advance of character code c in a face (0 regular, 1 bold, 2 italic, 3 bold italic), in ems. */
export function charEm(c, face = 0, mono = false) {
  if (c === 10) return 0;
  if (mono) return 0.6;
  const i = INDEX.get(c);
  if (i !== undefined) return WIDTHS[face][i] / UPM;
  if (c >= 0x2e80 && c <= 0xffef) return 1; // a wide character (CJK)
  if (c >= 0xdc00 && c <= 0xdfff) return 0;  // the second half of a pair: the first took the width
  return WIDTHS[face][N] / UPM;
}

/** Width of a string in a face, in points at `size`. */
export function textWidth(text, size, st = '', mono = false) {
  const f = FACE(st);
  let w = 0;
  for (let i = 0; i < text.length; i++) w += charEm(text.charCodeAt(i), f, mono);
  return w * size;
}

/** An element's face combined with the text's own styles. */
export const faceOf = (base, st) => (base && !st.includes(base) ? st + base : st);

/** Prefix advances of a block (cached): adv[k] is the width of text [0, k) in points. */
export function advOf(b, S = current) {
  let a = S.adv.get(b);
  if (a) return a;
  const el = S.el[b.type] || S.el.prose;
  const n = b.text.length;
  a = new Float64Array(n + 1);
  const runs = b.marks.length ? styleRuns(b.marks, 0, n) : [{ s: 0, e: n, st: '' }];
  let x = 0;
  for (const r of runs) {
    const f = FACE(faceOf(el.face, r.st));
    for (let k = r.s; k < r.e; k++) { a[k] = x; x += charEm(b.text.charCodeAt(k), f, S.mono) * S.size; }
  }
  a[n] = x;
  S.adv.set(b, a);
  return a;
}

const HYPHENS = new Set([0x2d, 0x2014, 0x2013]);
function wordBreak(text, i) {
  const a = text.charCodeAt(i - 1), z = text.charCodeAt(i + 1);
  return a !== 32 && a !== 10 && !HYPHENS.has(a) && z !== 32 && z !== 10 && !HYPHENS.has(z) && !Number.isNaN(z);
}

/** The width of an element's text column on the sheet, in points. */
export function columnOf(type, S = current) {
  const e = S.el[type] || S.el.prose;
  return S.textWidth - e.left - e.right;
}

/**
 * Wrap a prose block: the start offset of each line, as format.js wrap() gives them (a breaking space
 * ends the line it is on; "\n" belongs to the line it ends). Lines break at spaces and after a hyphen
 * or dash inside a word; the first line leaves room for the paragraph's indent.
 */
export function wrapProse(b, S = current) {
  const text = b.text, n = text.length, adv = advOf(b, S);
  const e = S.el[b.type] || S.el.prose;
  const width = columnOf(b.type, S) + 0.01;
  const starts = [0];
  let ls = 0;
  while (ls < n) {
    const w = width - (starts.length === 1 ? e.indent : 0);
    const nl = text.indexOf('\n', ls);
    const hard = nl === -1 ? n : nl;
    let fitEnd = hard;
    while (fitEnd > ls && text.charCodeAt(fitEnd - 1) === 32) fitEnd--;
    if (adv[fitEnd] - adv[ls] <= w) {
      if (nl === -1) break;
      ls = nl + 1;
      starts.push(ls);
      continue;
    }
    let next = -1;
    for (let i = ls + 1; i < hard; i++) {
      const c = text.charCodeAt(i);
      if (c === 32) {
        if (text.charCodeAt(i - 1) === 32) continue;
        if (adv[i] - adv[ls] > w) break;
        next = i + 1;
      } else if (HYPHENS.has(c) && wordBreak(text, i)) {
        if (adv[i + 1] - adv[ls] > w) break;
        next = -(i + 1); // (after the hyphen, no space to skip)
      }
    }
    if (next === -1) {
      // A word longer than the line: as much of it as fits, at least a character.
      let k = ls + 1;
      while (k < hard && adv[k + 1] - adv[ls] <= w) k++;
      ls = k;
    } else if (next < 0) {
      ls = -next;
    } else {
      ls = next;
      while (ls < hard && text.charCodeAt(ls) === 32) ls++;
    }
    starts.push(ls);
  }
  return starts;
}

// ---- where text goes on a line -------------------------------------------------------------------

/** Whether paragraph bi starts flush (no first-line indent), as a book sets one after a heading or break. */
export function flushAt(blocks, bi, S = current) {
  if (!S.flushFirst) return false;
  const t = blocks[bi] && blocks[bi].type;
  if (t !== 'prose' && t !== 'speech') return false;
  return bi === 0 || FLUSH_AFTER.has(blocks[bi - 1].type);
}

/** The alignment a block's lines take, screenplay or prose. */
export function alignOf(b, S = current) {
  return S.prose ? proseAlign(b, S) : scriptAlign(b);
}

/** The alignment an element takes when its paragraph has none of its own. */
export function ownAlign(type, S = current) {
  if (!S.prose) return ELEMENT[type] && ELEMENT[type].right ? 'right' : 'left';
  const e = S.el[type] || S.el.prose;
  return e.align || S.align;
}

/** The alignment line i of block b is set with. */
export function proseAlign(b, S = current) {
  const e = S.el[b.type] || S.el.prose;
  return b.align || e.align || S.align;
}

/**
 * How line i of block b is set: { x (points from the page's left edge, before the first character),
 * ws (extra points after each space: a justified line), len (characters on the line) }.
 */
export function lineSet(b, starts, i, flush = false, S = current) {
  const e = S.el[b.type] || S.el.prose;
  const adv = advOf(b, S);
  const ls = starts[i], txt = lineText(b.text, starts, i), len = txt.length;
  const left = S.textLeft + e.left, width = columnOf(b.type, S);
  const ind = i === 0 && !flush ? e.indent : 0;
  const w = adv[ls + len] - adv[ls];
  const a = proseAlign(b, S);
  if (a === 'center') return { x: left + (width - w) / 2, ws: 0, len };
  if (a === 'right') return { x: left + width - w, ws: 0, len };
  let ws = 0;
  if (a === 'justify' && i + 1 < starts.length && b.text.charCodeAt(starts[i + 1] - 1) !== 10) {
    let spaces = 0;
    for (let k = 0; k < len; k++) if (txt.charCodeAt(k) === 32) spaces++;
    const free = width - ind - w;
    if (spaces && free > 0) ws = free / spaces;
  }
  return { x: left + ind, ws, len };
}

/** Points from the page's left edge of offset k (counted from the line's start) on a line set as `set`. */
export function xIn(b, starts, i, set, k) {
  const adv = advOf(b), ls = starts[i];
  let x = set.x + adv[ls + k] - adv[ls];
  if (set.ws) for (let j = 0; j < k; j++) if (b.text.charCodeAt(ls + j) === 32) x += set.ws;
  return x;
}

/** The offset on a line (counted from its start, 0..len) nearest to x points from the page's left edge. */
export function offsetIn(b, starts, i, set, x) {
  let best = 0, bd = Infinity;
  for (let k = 0; k <= set.len; k++) {
    const d = Math.abs(xIn(b, starts, i, set, k) - x);
    if (d < bd) { bd = d; best = k; }
  }
  return best;
}

// ---- pages ------------------------------------------------------------------------------------------

/** Blank rows before block bi when it follows another on the page. */
export function rowsBefore(blocks, bi, S = current) {
  const b = blocks[bi], e = S.el[b.type] || S.el.prose;
  const prev = bi > 0 ? blocks[bi - 1] : null;
  if (!prev) return 0;
  const pe = S.el[prev.type] || S.el.prose;
  return Math.max(e.before, pe.after);
}

/** The text a scene break shows and prints when it has none of its own. */
export function breakText(b, S = current) {
  return b.type === 'break' && !b.text ? S.breakMark : '';
}

/**
 * The running head and folio of page `n` (1-based) of a prose sheet, from the title page:
 * [{ text, x, y }] in points from the page's top left corner (x where the text starts, y the top of a
 * row of the sheet's leading). A manuscript and an essay carry theirs at the top right; a novel its
 * folio at the foot. `book` (the print-ready export) adds running heads, the author's name on the left
 * hand pages and the title on the right, never on a page a chapter opens (`opening`); with `mirror`
 * the inside margin alternates.
 */
export function pageMarks(n, tp, S = current, { opening = false, mirror = false, book = false, folio = n } = {}) {
  const out = [];
  const author = ((tp && tp.author) || '').trim(), title = ((tp && tp.title) || '').trim();
  const surname = author.split(/\s+/).pop() || '';
  const recto = !mirror || n % 2 === 1;
  const l = recto ? S.margins.inner : S.margins.outer, r = S.page.w - (recto ? S.margins.outer : S.margins.inner);
  const set = (text, align, y, kind = 'head', size = S.size, st = '') => {
    const w = textWidth(text, size, st, S.mono);
    out.push({ text, x: align === 'right' ? r - w : align === 'center' ? (l + r - w) / 2 : l, y, kind, size, st });
  };
  const headY = Math.max(0, S.margins.top / 2 - S.lead / 2);
  if (S.head === 'manuscript') set([surname, title.toUpperCase(), String(n)].filter(Boolean).join(' / '), 'right', headY);
  else if (S.head === 'essay') set([surname, String(n)].filter(Boolean).join(' '), 'right', headY);
  else if (book && !opening) {
    const head = mirror && !recto ? author : title;
    if (head) set(head, 'center', headY, 'head', Math.round(S.size * 0.9 * 10) / 10, 'i');
  }
  if (S.folio === 'foot') set(String(folio), 'center', S.page.h - S.margins.bottom / 2 - S.lead / 2, 'folio');
  return out;
}
