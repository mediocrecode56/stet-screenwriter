// Print model: the single source for PDF export, printing and print preview.
// It is built from the document structure and the same pagination the editor
// uses — never from the editor's screen, zoom or theme.

import { PAGE, ELEMENT, PITCH, lineText, lineX, lineGaps, colIn, setText } from './format.js';
import { paginate, linesOf, pageOf } from './layout.js';
import { TITLE_FIELDS_SPEC } from './titlepage.js';
import { styleRuns } from './model.js';
import { wrapText } from './text.js';
import { sheetOf, withSheet, SCRIPT } from './sheet.js';
import { buildProsePages } from './printprose.js';
import { buildBook } from './book.js';

/**
 * Parse a page-range string ("1-3, 7, 10-") into a predicate over script page
 * numbers (1-based; the title page is never numbered). Empty = all pages.
 * Throws on malformed input so the UI can report it.
 */
export function parseRange(spec, max) {
  const s = (spec || '').trim();
  if (!s || /^all$/i.test(s)) return () => true;
  const parts = s.split(/[,;\s]+/).filter(Boolean);
  const ranges = [];
  for (const p of parts) {
    const m = /^(\d+)?\s*(-)?\s*(\d+)?$/.exec(p);
    if (!m || (!m[1] && !m[3])) throw new Error(`Invalid page range "${p}".`);
    const a = m[1] ? +m[1] : 1;
    const b = m[2] ? (m[3] ? +m[3] : max) : a;
    if (a < 1 || b < a) throw new Error(`Invalid page range "${p}".`);
    if (a > max) throw new Error(`Page ${a} does not exist (the script has ${max} pages).`);
    ranges.push([a, Math.min(b, max)]);
  }
  return (n) => ranges.some(([a, b]) => n >= a && n <= b);
}

/** The pages a range chooses, as a set of page numbers (throws as parseRange does). */
export function pagesOf(spec, max) {
  const inRange = parseRange(spec, max), out = new Set();
  for (let n = 1; n <= max; n++) if (inRange(n)) out.add(n);
  return out;
}

/** The range for a set of pages, the way a writer types it: "1-5, 9, 12-14"; every page is "" (all). */
export function rangeOf(pages, max) {
  const list = [...pages].filter((n) => n >= 1 && n <= max).sort((a, b) => a - b);
  if (list.length === max) return '';
  const runs = [];
  for (const n of list) {
    const r = runs.at(-1);
    if (r && n === r[1] + 1) r[1] = n; else runs.push([n, n]);
  }
  return runs.map(([a, b]) => (a === b ? String(a) : `${a}-${b}`)).join(', ');
}

export function hasTitlePage(tp) {
  // "Written by" on its own (every new screenplay has it) is no title page.
  return TITLE_FIELDS_SPEC.some((f) => f.key !== 'credit' && (tp[f.key] || '').trim());
}

/**
 * Build printable pages.
 * options: { titlePage: bool, highlights: bool, comments: bool, range: string }
 * Returns { pages: [{ kind, number, lines:[{col,row,text,st?}] (characters at PITCH columns), rects:[{col,row,w,color}], notes:[{col,row,w}] }], total, notes: [...] }
 */
export function buildPrintPages(doc, options = {}) {
  const opt = { titlePage: true, highlights: false, comments: false, range: '', ...options };
  // Prose (core/printprose.js): its own pages, in points; a print-ready book (core/book.js) the same.
  if (opt.book) { const b = buildBook(doc, opt.book); return { pages: b.pages, total: b.pages.length, book: b.info }; }
  const S = sheetOf(doc);
  if (S.prose) return buildProsePages(doc, S, opt, parseRange, hasTitlePage);
  return withSheet(SCRIPT, () => buildScriptPages(doc, opt));
}

function buildScriptPages(doc, opt) {
  const blocks = doc.blocks;
  const pages = paginate(blocks, doc.settings);
  const total = pages.length;
  const inRange = parseRange(opt.range, total);
  const out = [];

  if (opt.titlePage && hasTitlePage(doc.titlePage)) out.push(titlePage(doc.titlePage));

  const noteIndex = new Map(); // comment id -> number
  const noteList = [];
  pages.forEach((page, pi) => {
    const number = pi + 1;
    if (!inRange(number)) return;
    const lines = [], rects = [], notes = [], markers = [];
    { const label = `${number}.`; lines.push({ col: PAGE.numberCol - label.length * PITCH, row: PAGE.numberRow, text: label }); } // (every script page, the first too)
    const top = PAGE.topRows;
    if (page.cont) lines.push({ col: ELEMENT.character.left, row: top, text: page.cont });
    for (const it of page.items) {
      const b = blocks[it.bi];
      const starts = linesOf(b);
      for (let l = it.l0; l < it.l1; l++) {
        const row = top + it.y + l - it.l0;
        const col = lineX(b, starts, l);
        const text = lineText(b.text, starts, l);
        const gaps = lineGaps(b, starts, l); // a justified line's widened spaces
        const at = (k) => col + colIn(gaps, k) * PITCH;
        // Text styles always print; a styled line goes out as runs (st: e.g. 'bu').
        if (text) {
          const ls = starts[l];
          for (const r of styleRuns(b.marks, ls, ls + text.length)) {
            const ln = { col: at(r.s - ls), row, text: setText(text, gaps, r.s - ls, r.e - ls) };
            if (r.st) ln.st = r.st;
            lines.push(ln);
          }
        }
        if (!b.marks.length || (!opt.highlights && !opt.comments)) continue;
        const ls = starts[l], le = ls + text.length;
        for (const m of b.marks) {
          const a = Math.max(m.s, ls), z = Math.min(m.e, le);
          if (z <= a) continue;
          if (m.k === 'hl' && opt.highlights) rects.push({ col: at(a - ls), row, w: at(z - ls) - at(a - ls), color: m.v });
          if (m.k === 'cm' && opt.comments) {
            notes.push({ col: at(a - ls), row, w: at(z - ls) - at(a - ls) });
            if (!noteIndex.has(m.v)) {
              noteIndex.set(m.v, noteList.length + 1);
              noteList.push({ n: noteList.length + 1, page: number, text: (doc.comments[m.v] || {}).text || '' });
            }
            if (!markers.some((x) => x.id === m.v)) markers.push({ id: m.v, row });
          }
        }
      }
    }
    for (const mk of markers) lines.push({ col: PAGE.rightCol + 2, row: mk.row, text: `[${noteIndex.get(mk.id)}]` });
    if (page.more >= 0) lines.push({ col: ELEMENT.character.left, row: top + page.more, text: '(MORE)' });
    out.push({ kind: 'script', number, lines, rects, notes });
  });

  if (opt.comments && noteList.length) out.push(...notesPages(noteList));
  return { pages: out, total };
}

const CORNER_W = 57; // characters a line in a corner of the title page may take (the page's full measure)

function titlePage(tp) {
  const lines = [];
  for (const f of TITLE_FIELDS_SPEC) {
    const v = (tp[f.key] || '').trim();
    if (!v) continue;
    // Nothing the writer typed is cut: a centred line too long for the page goes on under itself (the
    // title above, so it stays clear of the byline); contact details, the revision and the date, which
    // stand in a corner, run on towards the middle.
    const wide = f.align === 'c' ? f.w : CORNER_W;
    const rows = v.split('\n').slice(0, f.rows || 1).flatMap((t) => (t.length <= wide ? [t] : wrapText(t, (s) => s.length <= wide)));
    const row0 = f.key === 'title' ? f.row - (rows.length - 1) : f.row;
    rows.forEach((t, i) => {
      const col = f.col + (f.align === 'c' ? Math.floor((f.w - t.length) / 2) : f.align === 'r' ? f.w - t.length : 0) * PITCH;
      lines.push({ col, row: row0 + i, text: t });
    });
  }
  return { kind: 'title', number: 0, lines, rects: [], notes: [] };
}

function notesPages(list) {
  const pages = [], end = PAGE.topRows + PAGE.bodyRows;
  let lines, row;
  const open = () => { lines = []; row = PAGE.topRows; pages.push({ kind: 'notes', number: 0, lines, rects: [], notes: [] }); };
  open();
  lines.push({ col: PAGE.leftCol, row, text: 'NOTES' }); row += 2;
  for (const n of list) {
    const body = wrapText(n.text || '(empty note)', (s) => s.length <= 56);
    // A new page when it would not fit on this one but fits on the next, or has no room here for its number
    // and a line. (One longer than a page starts here and runs on.)
    const need = body.length + 1;
    if (row + need > end && (need <= PAGE.bodyRows || row + 2 > end)) open();
    lines.push({ col: PAGE.leftCol, row: row++, text: `[${n.n}] page ${n.page}` });
    for (const t of body) {
      if (row >= end) open();
      lines.push({ col: PAGE.leftCol + 4, row: row++, text: t });
    }
    row++;
  }
  return pages;
}

/** The page cells a print preview shows a chapter or scene starting on: page number -> headings. */
export function sceneStartsByPage(blocks, layout) {
  const scenes = new Map();
  blocks.forEach((b, i) => {
    if (b.type !== 'scene') return;
    const page = pageOf(layout, i) + 1;
    if (!scenes.has(page)) scenes.set(page, []);
    scenes.get(page).push(b.text || 'Untitled scene');
  });
  return scenes;
}
