// Print-ready book interiors (File > Export Book for Print…).
//
// A printer (KDP, IngramSpark, a local press) takes a book's interior as a PDF of single pages at the
// trim size, fonts embedded, margins mirrored for binding. What goes into one follows the trade's
// guidelines rather than the editor's page:
//
//  - The inside (gutter) margin grows with the page count, so text never disappears into the binding:
//    0.375in up to 150 pages, 0.5in to 300, 0.625in to 500, 0.75in to 700, 0.875in beyond (KDP's
//    table, the strictest of the usual printers'). It is worked out from the pages the book comes to,
//    then the book is laid out again at that gutter until the two agree. That table is the least the
//    binding swallows; a quarter inch more (three eighths in a hardcover) is the margin the reader sees.
//  - Front matter: a half title, a blank page, the title page and a copyright page, unnumbered.
//  - The first chapter and every chapter after it open on a right-hand (odd) page, with a blank page
//    before when needed; numbering starts at 1 on the first page of the text.
//  - Running heads (the author on left-hand pages, the title on right-hand ones) and folios at the
//    foot, but neither on a chapter's opening page nor on a blank page.
//  - An even number of pages in all.
//
// Profiles: a trade paperback, a hardcover (wider margins for the case) and a large-print edition
// (16pt type, ragged right, as large-print guidelines ask). The spine width for the cover is the page
// count times the paper's thickness.

import { proseSheet, withSheet, pageMarks, textWidth, TRIMS, PRESETS } from './sheet.js';
import { paginateProse } from './layout.js';
import { bodyOf, proseTitlePage } from './printprose.js';

export const PROFILES = {
  paperback: {
    label: 'Paperback', hint: 'Trade paperback (KDP, IngramSpark): mirrored margins, gutter by page count',
    trims: ['5x8', '5.5x8.5', '6x9'], trim: '5.5x8.5', outer: 0.5, top: 0.75, bottom: 0.75, gutterAdd: 0.25,
  },
  hardcover: {
    label: 'Hardcover', hint: 'Case-bound: wider margins for the hinge and the case',
    trims: ['5.5x8.5', '6x9'], trim: '6x9', outer: 0.625, top: 0.8, bottom: 0.8, gutterAdd: 0.375,
  },
  large: {
    label: 'Large Print', hint: '16pt type, ragged right, generous margins',
    trims: ['5.5x8.5', '6x9'], trim: '6x9', outer: 0.6, top: 0.75, bottom: 0.75, gutterAdd: 0.25, size: 16, spacing: 1.3, align: 'left',
  },
};
export const PROFILE_ORDER = ['paperback', 'hardcover', 'large'];

/** Paper thickness in inches a page (KDP's figures). */
export const PAPER = { white: { label: 'White paper', inch: 0.002252 }, cream: { label: 'Cream paper', inch: 0.0025 } };

const GUTTER = [[150, 0.375], [300, 0.5], [500, 0.625], [700, 0.75], [Infinity, 0.875]];
/** The inside margin (inches) a book of `pages` needs. */
export function gutterFor(pages) { return GUTTER.find(([n]) => pages <= n)[1]; }

/** Settings that make a book of a document's prose: a novel's page, whatever the document is set as for writing. */
function bookSettings(prose) {
  const P = PRESETS.novel;
  const from = prose && prose.preset === 'novel' ? prose : {};
  return { ...from, preset: 'novel', chapterPage: true, font: 'serif', size: from.size || P.size, spacing: from.spacing || P.spacing };
}

/**
 * The book: { pages, info: { pages, trim, gutter, spine, warnings } }.
 * opts: { profile, trim, paper ('cream' | 'white'), frontMatter (bool) }.
 */
export function buildBook(doc, opts = {}) {
  const prof = PROFILES[opts.profile] || PROFILES.paperback;
  const trim = prof.trims.includes(opts.trim) ? opts.trim : (prof.trims.includes(doc.settings.prose && doc.settings.prose.trim) ? doc.settings.prose.trim : prof.trim);
  const paper = PAPER[opts.paper] || PAPER.cream;
  const front = opts.frontMatter !== false;
  const raw = bookSettings(doc.settings.prose);
  let gutter = gutterFor(1), result = null;
  for (let k = 0; k < 4; k++) {
    const S = proseSheet(raw, {
      trim, mirror: true, size: prof.size, spacing: prof.spacing, align: prof.align,
      margins: { top: prof.top, bottom: prof.bottom, inner: gutter + prof.gutterAdd, outer: prof.outer },
    });
    result = withSheet(S, () => assemble(doc, S, front));
    const need = gutterFor(result.length);
    if (need === gutter) break;
    gutter = need;
  }
  const n = result.length;
  const warnings = [];
  if (n < 24) warnings.push(`Most printers need at least 24 pages; this book has ${n}.`);
  if (n > 828) warnings.push(`Most printers bind at most 828 pages; this book has ${n}.`);
  if (!(doc.titlePage.title || '').trim()) warnings.push('The title page has no title (View > Edit Title Page).');
  if (!(doc.titlePage.author || '').trim()) warnings.push('The title page has no author: the running heads and copyright page need one.');
  return {
    pages: result,
    info: { pages: n, trim, trimLabel: TRIMS[trim].label, gutter: gutter + prof.gutterAdd, spine: Math.round(n * paper.inch * 1000) / 1000, warnings, profile: prof.label },
  };
}

function blank(S) {
  return { pt: true, kind: 'blank', number: 0, w: S.page.w, h: S.page.h, font: S.font, size: S.size, lead: S.lead, lines: [], rects: [], notes: [], box: 'trim' };
}

function assemble(doc, S, front) {
  const tp = doc.titlePage, out = [];
  const title = (tp.title || '').trim(), author = (tp.author || '').trim();
  if (front) {
    // Half title (title alone), its blank back, the title page and the copyright page.
    const half = proseTitlePage({ title }, S, 0, { book: true });
    half.kind = 'front'; half.box = 'trim';
    for (const l of half.lines) { l.size = Math.round(S.size * 1.4); l.h = l.size * 1.25; l.x = (S.page.w - textWidth(l.text, l.size)) / 2; }
    out.push(half, blank(S));
    const t = proseTitlePage(tp, S, 0, { book: true });
    t.kind = 'front'; t.box = 'trim';
    out.push(t);
    const c = blank(S);
    c.kind = 'front';
    const year = new Date().getFullYear();
    const lines = [`Copyright © ${year}${author ? ' ' + author : ''}`, 'All rights reserved.'];
    let y = S.page.h - S.margins.bottom - lines.length * S.size * 1.4;
    for (const text of lines) { c.lines.push({ x: S.margins.outer, y, text, size: S.size * 0.85, h: S.size * 1.4 }); y += S.size * 1.4; }
    out.push(c);
  }
  const frontCount = out.length;
  const pages = paginateProse(doc.blocks, S);
  for (const page of pages) {
    const first = page.items[0];
    const opening = !!first && first.l0 === 0 && doc.blocks[first.bi].type === 'scene';
    // A chapter opens on a right-hand page: a blank one before it if this would be a left-hand one.
    if (opening && (out.length + 1) % 2 === 0) out.push(blank(S));
    const physical = out.length + 1, number = physical - frontCount;
    const recto = physical % 2 === 1;
    const p = { pt: true, kind: 'script', number, w: S.page.w, h: S.page.h, font: S.font, size: S.size, lead: S.lead, lines: [], rects: [], notes: [], box: 'trim' };
    const body = bodyOf(doc.blocks, page, S, { dx: recto ? 0 : S.margins.outer - S.margins.inner });
    p.lines = body.lines;
    for (const m of pageMarks(physical, tp, S, { opening, mirror: true, book: true, folio: number })) {
      const ln = { x: m.x, y: m.y, text: m.text };
      if (m.st) ln.st = m.st;
      if (m.size !== S.size) { ln.size = m.size; ln.h = S.lead; }
      p.lines.push(ln);
    }
    out.push(p);
  }
  if (out.length % 2) out.push(blank(S));
  return out;
}
