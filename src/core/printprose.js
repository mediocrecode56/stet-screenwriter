// Print model for prose: the pages a novel, manuscript or essay prints as, in points.
//
// The same source as the editor (sheet.js, layout.js): a page is laid out exactly as it is on screen.
// A prose page is { pt: true, kind, number, w, h, font, size, lead, lines, rects, notes }, every
// position in points from the page's top left corner: a line { x, y, text, st?, ws?, size?, h? } is
// set from x on a row whose top is y and whose height is h (the sheet's leading unless it says),
// ws is the extra space after each space of a justified line. pdf.js, printhtml.js and the preview
// draw these as they draw a screenplay's grid pages.

import { lineText } from './format.js';
import { linesOf, paginateProse } from './layout.js';
import { styleRuns } from './model.js';
import { countWords, wrapText } from './text.js';
import {
  current, withSheet, lineSet, xIn, flushAt, breakText, pageMarks, textWidth, faceOf,
} from './sheet.js';
import { UPM, ASCENT, DESCENT } from './metrics.js';

/** Where the baseline of `size`-point type sits in a row `h` points tall (as a browser centres it). */
export function baselineIn(h, size) {
  return (h - (ASCENT + DESCENT) / UPM * size) / 2 + ASCENT / UPM * size;
}

/** The lines, highlights and note marks of one laid-out page, `dx` points to the right (a mirrored left-hand page). */
export function bodyOf(blocks, page, S = current, { highlights = false, comments = false, dx = 0, noteIndex = null, onNote = null } = {}) {
  const lines = [], rects = [], notes = [];
  const top = S.margins.top;
  for (const it of page.items) {
    const b = blocks[it.bi];
    const starts = linesOf(b), flush = flushAt(blocks, it.bi, S), face = (S.el[b.type] || S.el.prose).face;
    for (let l = it.l0; l < it.l1; l++) {
      const y = top + (it.y + l - it.l0) * S.lead;
      const set = lineSet(b, starts, l, flush, S);
      const text = lineText(b.text, starts, l);
      const ls = starts[l];
      const at = (k) => xIn(b, starts, l, set, k) + dx;
      const mark = breakText(b, S);
      if (mark) lines.push({ x: S.textLeft + (S.textWidth - textWidth(mark, S.size, '', S.mono)) / 2 + dx, y, text: mark });
      if (text) {
        for (const r of styleRuns(b.marks, ls, ls + text.length)) {
          const st = faceOf(face, r.st);
          const ln = { x: at(r.s - ls), y, text: text.slice(r.s - ls, r.e - ls) };
          if (st) ln.st = st;
          if (set.ws) ln.ws = set.ws;
          lines.push(ln);
        }
      }
      if (!b.marks.length || (!highlights && !comments)) continue;
      const le = ls + text.length;
      for (const m of b.marks) {
        const a = Math.max(m.s, ls), z = Math.min(m.e, le);
        if (z <= a) continue;
        if (m.k === 'hl' && highlights) rects.push({ x: at(a - ls), y: y + (S.lead - S.size * 1.25) / 2, w: at(z - ls) - at(a - ls), h: S.size * 1.25, color: m.v });
        if (m.k === 'cm' && comments) {
          notes.push({ x: at(a - ls), y: y + baselineIn(S.lead, S.size) + 1.5, w: at(z - ls) - at(a - ls) });
          if (onNote) onNote(m.v, y);
        }
      }
    }
  }
  return { lines, rects, notes };
}

/** An empty page of `kind`. */
export function pageShell(S, kind, number) {
  return { pt: true, kind, number, w: S.page.w, h: S.page.h, font: S.font, size: S.size, lead: S.lead, lines: [], rects: [], notes: [] };
}

/** A word count the way manuscripts state it: to the nearest hundred, or thousand from 10,000 on. */
export function aboutWords(n) {
  if (n < 100) return `${n} words`;
  const r = n >= 10000 ? Math.round(n / 1000) * 1000 : Math.round(n / 100) * 100;
  return `about ${r.toLocaleString('en-US')} words`;
}

/**
 * The title page of a prose document. A manuscript's carries the contact details at the top left, the
 * word count at the top right and the title and byline in the middle; a book's, the title a third of
 * the way down in larger type with the byline under it.
 */
export function proseTitlePage(tp, S = current, words = 0, { book = false } = {}) {
  const p = pageShell(S, 'title', 0);
  const L = S.margins.inner, R = S.page.w - S.margins.outer, mid = (L + R) / 2;
  const put = (text, align, y, size = S.size, st = '') => {
    if (!text) return;
    const w = textWidth(text, size, st, S.mono);
    const x = align === 'center' ? mid - w / 2 : align === 'right' ? R - w : L;
    const ln = { x, y, text };
    if (size !== S.size) { ln.size = size; ln.h = Math.round(size * 1.25 * 100) / 100; }
    if (st) ln.st = st;
    p.lines.push(ln);
  };
  // A line too long for the page goes on under itself; returns how much taller that made it.
  const putCentred = (text, y, size = S.size, st = '') => {
    const fits = (t) => textWidth(t, size, st, S.mono) <= R - L;
    const rows = fits(text) ? [text] : wrapText(text, fits);
    const step = size === S.size ? S.lead : size * 1.25;
    rows.forEach((t, i) => put(t, 'center', y + i * step, size, st));
    return (rows.length - 1) * step;
  };
  const title = (tp.title || '').trim(), credit = (tp.credit || '').trim(), author = (tp.author || '').trim();
  const lineH = S.size * 1.2;
  if (S.preset === 'manuscript' && !book) {
    let y = S.margins.top;
    for (const t of (tp.contact || '').split('\n').slice(0, 5)) { put(t.trim(), 'left', y); y += lineH; }
    if (words) put(aboutWords(words), 'right', S.margins.top);
    let my = S.page.h / 2 - S.lead;
    my += putCentred(title.toUpperCase(), my) + S.lead;
    my += putCentred([credit, author].filter(Boolean).join(' '), my) + S.lead;
    if (tp.source) putCentred(tp.source.trim(), my + S.lead);
    return p;
  }
  const big = Math.min(28, Math.round(S.size * 2.2));
  let y = S.margins.top + (S.page.h - S.margins.top - S.margins.bottom) / 4;
  y += putCentred(title, y, big) + big * 1.25 + S.size * 2;
  if (author) {
    if (credit && !book) { put(credit, 'center', y); y += lineH * 1.5; }
    y += putCentred(author, y, Math.round(S.size * 1.3)) + S.size * 3;
  }
  if (tp.source) putCentred(tp.source.trim(), y, S.size, 'i');
  if (!book) {
    let cy = S.page.h - S.margins.bottom - 5 * lineH;
    for (const t of (tp.contact || '').split('\n').slice(0, 5)) { put(t.trim(), 'left', cy); cy += lineH; }
    let ry = S.page.h - S.margins.bottom - 2 * lineH;
    put((tp.revision || '').trim(), 'right', ry); ry += lineH;
    put((tp.draftDate || '').trim(), 'right', ry);
  }
  return p;
}

/**
 * Printable pages of a prose document, laid out as the editor shows them.
 * options: { titlePage, highlights, comments, range } as buildPrintPages() takes them.
 */
export function buildProsePages(doc, S, opt, parseRange, hasTitlePage) {
  return withSheet(S, () => {
    const blocks = doc.blocks;
    const pages = paginateProse(blocks, S);
    const total = pages.length;
    const inRange = parseRange(opt.range, total);
    const out = [];
    if (opt.titlePage && hasTitlePage(doc.titlePage)) out.push(proseTitlePage(doc.titlePage, S, blocks.reduce((n, b) => n + countWords(b.text), 0)));
    const noteIndex = new Map(), noteList = [];
    pages.forEach((page, pi) => {
      const number = pi + 1;
      if (!inRange(number)) return;
      const p = pageShell(S, 'script', number);
      const markers = [];
      const body = bodyOf(blocks, page, S, {
        highlights: opt.highlights, comments: opt.comments,
        onNote: (id, y) => {
          if (!noteIndex.has(id)) {
            noteIndex.set(id, noteList.length + 1);
            noteList.push({ n: noteList.length + 1, page: number, text: (doc.comments[id] || {}).text || '' });
          }
          if (!markers.some((m) => m.id === id)) markers.push({ id, y });
        },
      });
      Object.assign(p, body);
      for (const m of markers) p.lines.push({ x: S.page.w - S.margins.outer + 6, y: m.y, text: `[${noteIndex.get(m.id)}]`, size: S.size * 0.75, h: S.lead });
      for (const m of pageMarks(number, doc.titlePage, S)) p.lines.push({ x: m.x, y: m.y, text: m.text });
      out.push(p);
    });
    if (opt.comments && noteList.length) out.push(...proseNotes(noteList, S));
    return { pages: out, total };
  });
}

function proseNotes(list, S) {
  const pages = [];
  const top = S.margins.top, bottom = S.page.h - S.margins.bottom, lineH = S.size * 1.3, width = S.textWidth - 18;
  let p, y;
  const open = () => { p = pageShell(S, 'notes', 0); y = top; pages.push(p); };
  const add = (text, x, st = '') => {
    if (y + lineH > bottom) open(); // (a note longer than a page runs on over the next)
    const ln = { x, y, text, h: lineH };
    if (st) ln.st = st;
    p.lines.push(ln);
    y += lineH;
  };
  open();
  add('Notes', S.margins.inner, 'b');
  y += lineH;
  for (const n of list) {
    const body = wrapText(n.text || '(empty note)', (t) => textWidth(t, S.size, '', S.mono) <= width);
    // A new page when it would not fit on this one but fits on the next, or has no room here for its number and a line.
    const need = (body.length + 1) * lineH;
    if (y + need > bottom && (need <= bottom - top || y + 2 * lineH > bottom)) open();
    add(`[${n.n}] page ${n.page}`, S.margins.inner, 'b');
    for (const t of body) add(t, S.margins.inner + 18);
    y += lineH / 2;
  }
  return pages;
}
