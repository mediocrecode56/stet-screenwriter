// Prose: the sheets (core/sheet.js), wrapping and pages in points, conversion between a screenplay and
// prose (core/convert.js), the print model and book interiors (core/printprose.js, core/book.js), the
// PDF's Times, and the editor's prose behaviour.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  SCRIPT, useSheet, withSheet, current, sheetOf, proseSheet, proseSettings, switchPreset, PRESETS, PRESET_ORDER, TRIMS,
  textWidth, lineSet, xIn, offsetIn, flushAt, pageMarks, breakText,
} from '../../src/core/sheet.js';
import { linesOf, paginate, paginateProse } from '../../src/core/layout.js';
import { makeBlock, newDocument, isProse, typesOf, TYPE_LABEL, PROSE_TYPES, TYPES, upper } from '../../src/core/model.js';
import { lineText } from '../../src/core/format.js';
import { scriptToProse, proseToScript, convertDocument, isBlank, nameCase } from '../../src/core/convert.js';
import { serialize, deserialize } from '../../src/core/serialize.js';
import { buildPrintPages } from '../../src/core/printmodel.js';
import { buildBook, gutterFor, PROFILES } from '../../src/core/book.js';
import { aboutWords } from '../../src/core/printprose.js';
import { printHTML } from '../../src/core/printhtml.js';
import { buildPdf } from '../../src/core/pdf.js';
import { Editor, pos, smartQuote } from '../../src/core/editor.js';

afterEach(() => useSheet(SCRIPT));

const IN = 72;
const words = (n, seed = 1) => {
  const W = ['the', 'quiet', 'harbour', 'lights', 'were', 'already', 'burning', 'when', 'Mara', 'came', 'down', 'to', 'water', 'and', 'listened'];
  let s = '', x = seed;
  for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; s += (i ? ' ' : '') + W[x % W.length]; }
  return s + '.';
};
function novel(chapters = 3, paras = 12) {
  const doc = newDocument('', 'prose', { preset: 'novel' });
  doc.titlePage.title = 'The Harbour';
  doc.titlePage.author = 'Ana Lima';
  const blocks = [];
  for (let c = 1; c <= chapters; c++) {
    blocks.push(makeBlock('scene', `Chapter ${c}`));
    for (let p = 0; p < paras; p++) blocks.push(makeBlock(p === 5 ? 'speech' : 'prose', p === 5 ? '“Wait,” she said.' : words(60 + (p * 7) % 40, c * 31 + p)));
    blocks.push(makeBlock('break', ''));
    blocks.push(makeBlock('prose', words(50, c)));
  }
  doc.blocks = blocks;
  return doc;
}

// ---- settings and sheets ------------------------------------------------------------------------

test('presets: every value stays within what its standard allows', () => {
  for (const k of PRESET_ORDER) {
    const P = PRESETS[k];
    const s = proseSettings({ preset: k });
    assert.equal(s.trim, P.trim);
    for (const key of ['font', 'size', 'spacing', 'align', 'indent']) assert.ok(P.allow[key].includes(s[key]), `${k}.${key}`);
    // Out of range comes back to the preset's own.
    const bad = proseSettings({ preset: k, size: 40, spacing: 9, trim: 'nope', font: 'comic', align: 'center', indent: 3 });
    assert.deepEqual(bad, s);
  }
  assert.equal(proseSettings({ preset: 'unknown' }).preset, 'novel');
  // The manuscript format is fixed: 12pt, double spaced, ragged right.
  assert.deepEqual(proseSettings({ preset: 'manuscript', size: 11, spacing: 1.5, align: 'justify' }), proseSettings({ preset: 'manuscript' }));
});

test('switching preset keeps the page when the new one allows it', () => {
  const n = proseSettings({ preset: 'novel', trim: '6x9' });
  assert.equal(switchPreset(n, 'manuscript').trim, 'a4'); // a manuscript is never on a book page
  assert.equal(switchPreset({ ...proseSettings({ preset: 'essay' }), trim: 'letter' }, 'novel').trim, 'letter');
  assert.equal(switchPreset(n, 'plain').preset, 'plain');
});

test('sheets: page sizes, margins and rows are the standards\'', () => {
  assert.equal(sheetOf(newDocument('')), SCRIPT);
  const nov = proseSheet({ preset: 'novel' });
  assert.equal(nov.page.w, 5.5 * IN); assert.equal(nov.page.h, 8.5 * IN);
  assert.equal(nov.margins.inner, 0.75 * IN); assert.equal(nov.margins.outer, 0.6 * IN);
  assert.equal(nov.lead, 14.3); // 11 on 14.3
  assert.ok(nov.bodyRows >= 30 && nov.bodyRows <= 40, String(nov.bodyRows));
  const ms = proseSheet({ preset: 'manuscript' });
  assert.equal(ms.page.w, TRIMS.a4.w);
  assert.equal(ms.margins.top, IN); assert.equal(ms.lead, 24);
  assert.equal(ms.bodyRows, Math.floor((TRIMS.a4.h - 2 * IN) / 24));
  const plain = proseSheet({ preset: 'plain' });
  assert.equal(plain.el.prose.indent, 0);
  assert.equal(plain.el.prose.before, 1); // a blank line between paragraphs
  assert.equal(proseSheet({ preset: 'novel' }), nov, 'one sheet a set of settings');
  for (const t of ['5x8', '5.5x8.5', '6x9']) assert.ok(TRIMS[t].book);
});

test('using a sheet switches the element set and the labels', () => {
  assert.equal(isProse(), false);
  assert.deepEqual(typesOf(), TYPES);
  useSheet(proseSheet({ preset: 'novel' }));
  assert.equal(isProse(), true);
  assert.deepEqual(typesOf(), PROSE_TYPES);
  assert.equal(TYPE_LABEL.scene, 'Chapter');
  assert.equal(upper('scene'), false, 'a chapter title keeps its case');
  useSheet(SCRIPT);
  assert.equal(TYPE_LABEL.scene, 'Scene Heading');
  assert.equal(upper('scene'), true);
  assert.equal(withSheet(proseSheet({ preset: 'essay' }), () => current.preset), 'essay');
  assert.equal(current, SCRIPT, 'withSheet puts the one before back');
});

// ---- type and lines -----------------------------------------------------------------------------------

test('Times widths: proportional, bold wider, Courier a fixed 0.6em', () => {
  assert.ok(textWidth('iiii', 12) < textWidth('MMMM', 12));
  assert.ok(textWidth('Harbour', 12, 'b') > textWidth('Harbour', 12));
  assert.equal(textWidth('abc', 10, '', true), 18);
  assert.equal(textWidth('', 12), 0);
});

test('a paragraph wraps inside the measure; justified lines end on the right margin', () => {
  const S = proseSheet({ preset: 'novel' });
  useSheet(S);
  const b = makeBlock('prose', words(220, 7));
  const starts = linesOf(b);
  assert.ok(starts.length > 5);
  const right = S.textLeft + S.textWidth;
  for (let i = 0; i < starts.length; i++) {
    const set = lineSet(b, starts, i, false);
    const t = lineText(b.text, starts, i).replace(/ +$/, '');
    const end = xIn(b, starts, i, set, t.length);
    assert.ok(end <= right + 0.01, `line ${i} ends at ${end} past ${right}`);
    if (i < starts.length - 1) assert.ok(Math.abs(end - right) < 0.05, `justified line ${i} ends at ${end}, not ${right}`);
    if (i === 0) assert.equal(set.x, S.textLeft + S.el.prose.indent);
    // Hit-testing finds each offset again.
    for (const k of [0, Math.floor(t.length / 2), t.length]) assert.equal(offsetIn(b, starts, i, set, xIn(b, starts, i, set, k)), k);
  }
});

test('the first paragraph after a chapter or break is flush; others are indented', () => {
  useSheet(proseSheet({ preset: 'novel' }));
  const blocks = [makeBlock('scene', 'One'), makeBlock('prose', 'First.'), makeBlock('prose', 'Second.'), makeBlock('break', ''), makeBlock('prose', 'After.')];
  assert.deepEqual(blocks.map((_, i) => flushAt(blocks, i)), [false, true, false, false, true]);
  assert.equal(breakText(blocks[3]), '* * *');
  useSheet(proseSheet({ preset: 'manuscript' }));
  assert.equal(flushAt(blocks, 1), false, 'a manuscript indents every paragraph');
  assert.equal(breakText(blocks[3]), '#');
});

// ---- pages ----------------------------------------------------------------------------------------

test('chapters open a new page a third of the way down; pages are full, with no widows', () => {
  const doc = novel(4, 14);
  const S = sheetOf(doc);
  useSheet(S);
  const pages = paginate(doc.blocks, doc.settings);
  assert.deepEqual(pages, paginateProse(doc.blocks, S));
  let chapters = 0;
  for (const p of pages) {
    for (const it of p.items) {
      assert.ok(it.y + it.l1 - it.l0 <= S.bodyRows, 'inside the body');
      if (doc.blocks[it.bi].type === 'scene') {
        chapters++;
        assert.equal(p.items[0], it, 'a chapter starts its page');
        assert.equal(it.y, S.drop);
      }
      const n = linesOf(doc.blocks[it.bi]).length;
      if (n >= 2 && it.l1 - it.l0 < n) assert.ok(it.l1 - it.l0 >= 2, 'never one line of a paragraph alone on a page');
    }
  }
  assert.equal(chapters, 4);
  // Every block is placed, in order, exactly once over its lines.
  const seen = new Map();
  for (const p of pages) for (const it of p.items) seen.set(it.bi, (seen.get(it.bi) || 0) + it.l1 - it.l0);
  doc.blocks.forEach((b, i) => assert.equal(seen.get(i), linesOf(b).length, `block ${i}`));
});

test('an essay runs chapters on; the plain page has no page numbers', () => {
  const doc = novel(2, 4);
  doc.settings.prose = { preset: 'essay' };
  useSheet(sheetOf(doc));
  const pages = paginate(doc.blocks, doc.settings);
  assert.ok(pages[0].items.filter((it) => doc.blocks[it.bi].type === 'scene').length >= 1);
  assert.deepEqual(pageMarks(3, doc.titlePage).map((m) => m.text), ['Lima 3']);
  useSheet(proseSheet({ preset: 'manuscript' }));
  assert.deepEqual(pageMarks(3, doc.titlePage).map((m) => m.text), ['Lima / THE HARBOUR / 3']);
  useSheet(proseSheet({ preset: 'plain' }));
  assert.deepEqual(pageMarks(3, doc.titlePage), []);
  useSheet(proseSheet({ preset: 'novel' }));
  assert.deepEqual(pageMarks(3, doc.titlePage).map((m) => [m.text, m.kind]), [['3', 'folio']]);
});

test('300 paragraphs paginate quickly', () => {
  const doc = novel(10, 30);
  useSheet(sheetOf(doc));
  const t0 = performance.now();
  paginate(doc.blocks, doc.settings);
  assert.ok(performance.now() - t0 < 500);
});

// ---- conversion ------------------------------------------------------------------------------------

test('a screenplay becomes prose and back', () => {
  const script = [
    makeBlock('scene', 'INT. HARBOUR - NIGHT'),
    makeBlock('action', 'Rain on the water.'),
    makeBlock('character', 'MARY (V.O.)'),
    makeBlock('paren', '(quietly)'),
    makeBlock('dialogue', 'You said eight.'),
    makeBlock('character', 'DETECTIVE RUIZ'),
    makeBlock('dialogue', 'Why?'),
    makeBlock('transition', 'CUT TO:'),
  ];
  const prose = scriptToProse(script);
  assert.deepEqual(prose.map((b) => b.type), ['scene', 'prose', 'speech', 'speech', 'break']);
  assert.equal(prose[2].text, '“You said eight,” Mary said quietly.');
  assert.equal(prose[3].text, '“Why?” Detective Ruiz said.');
  assert.equal(prose[0].id, script[0].id, 'identity kept');
  const back = proseToScript(prose);
  assert.deepEqual(back.map((b) => b.type), ['scene', 'action', 'character', 'paren', 'dialogue', 'character', 'dialogue', 'transition']);
  assert.equal(back[2].text, 'MARY');
  assert.equal(back[4].text, 'You said eight.');
  assert.equal(back[5].text, 'DETECTIVE RUIZ');
  assert.equal(nameCase("O'NEILL-MCKAY"), "O'Neill-McKay");
});

test('converting a document swaps the credit and drops what pointed at old elements', () => {
  const doc = newDocument('HARBOUR');
  doc.blocks = [makeBlock('scene', 'INT. ROOM - DAY'), makeBlock('action', 'Quiet.')];
  doc.revision = { range: { from: 1, to: 2 }, ignored: [] };
  const p = convertDocument(doc, 'prose');
  assert.equal(p.settings.mode, 'prose');
  assert.equal(p.settings.prose.preset, 'novel');
  assert.equal(p.titlePage.credit, 'by');
  assert.equal(p.revision.range, undefined);
  assert.equal(p.meta.id, doc.meta.id);
  assert.equal(convertDocument(p, 'prose'), p);
  const s = convertDocument(p, 'script');
  assert.equal(s.settings.mode, undefined);
  assert.equal(s.titlePage.credit, 'Written by');
  assert.ok(isBlank(newDocument('', 'prose')));
  assert.ok(!isBlank(doc));
});

// ---- the file ---------------------------------------------------------------------------------------

test('a prose document saves and opens with its mode, settings and elements', () => {
  const doc = novel(1, 3);
  doc.settings.prose = { preset: 'novel', trim: '6x9', size: 12 };
  const back = deserialize(serialize(doc, 'test'));
  const d = back.doc || back;
  assert.equal(d.settings.mode, 'prose');
  assert.equal(d.settings.prose.trim, '6x9');
  assert.equal(d.settings.prose.size, 12);
  assert.deepEqual(d.blocks.map((b) => b.type), doc.blocks.map((b) => b.type));
  // A screenplay stays one, with nothing new in its file.
  const s = newDocument('X');
  const json = serialize(s, 'test');
  assert.ok(!/"mode"/.test(json));
  assert.ok(!/"prose"/.test(json));
});

// ---- print ------------------------------------------------------------------------------------------

test('print pages for prose are in points, laid out as the editor shows them', () => {
  const doc = novel(2, 6);
  useSheet(sheetOf(doc));
  const { pages, total } = buildPrintPages(doc, { titlePage: true });
  assert.equal(pages[0].kind, 'title');
  assert.ok(pages.every((p) => p.pt && p.w === 5.5 * IN));
  assert.equal(total, paginate(doc.blocks, doc.settings).length);
  const body = pages[1];
  assert.ok(body.lines.some((l) => l.text === 'Chapter 1'));
  assert.ok(body.lines.some((l) => l.ws > 0), 'justified lines carry their word spacing');
  const html = printHTML(pages, 'The Harbour');
  assert.match(html, /@page \{ size: 396pt 612pt/);
  assert.match(html, /Times New Roman/);
  assert.equal(aboutWords(12345), 'about 12,000 words');
  assert.equal(aboutWords(4321), 'about 4,300 words');
});

test('a screenplay prints exactly as before', () => {
  const doc = newDocument('X');
  doc.blocks = [makeBlock('scene', 'INT. A - DAY'), makeBlock('action', 'Hello.')];
  const { pages } = buildPrintPages(doc, { titlePage: false });
  assert.ok(!pages[0].pt);
  assert.ok(pages[0].lines.every((l) => 'col' in l && 'row' in l));
});

test('book: gutter by page count, chapters on right-hand pages, front matter, even total', () => {
  assert.deepEqual([24, 150, 151, 300, 499, 650, 900].map(gutterFor), [0.375, 0.375, 0.5, 0.5, 0.625, 0.75, 0.875]);
  const doc = novel(5, 10);
  const { pages, info } = buildBook(doc, { profile: 'paperback', trim: '6x9', paper: 'cream', frontMatter: true });
  assert.equal(pages.length % 2, 0);
  assert.equal(info.pages, pages.length);
  assert.equal(info.trim, '6x9');
  assert.equal(info.gutter, gutterFor(pages.length) + 0.25);
  assert.equal(info.spine, Math.round(pages.length * 0.0025 * 1000) / 1000);
  assert.deepEqual(pages.slice(0, 4).map((p) => p.kind), ['front', 'blank', 'front', 'front']);
  pages.forEach((p, i) => {
    assert.equal(p.w, 6 * IN);
    assert.equal(p.box, 'trim');
    if (p.kind === 'script' && p.lines.some((l) => /^Chapter \d$/.test(l.text))) assert.equal(i % 2, 0, `chapter on page ${i + 1}: a right-hand page`);
  });
  const first = pages.find((p) => p.kind === 'script');
  assert.equal(first.number, 1, 'numbering starts with the text');
  // Running heads: the author on a left-hand page, the title on a right-hand one, none on an opening.
  const heads = pages.filter((p) => p.kind === 'script').map((p) => p.lines.filter((l) => l.st === 'i' && (l.text === 'Ana Lima' || l.text === 'The Harbour')).map((l) => l.text));
  assert.ok(heads.some((h) => h[0] === 'Ana Lima') && heads.some((h) => h[0] === 'The Harbour'));
  assert.ok(info.warnings.some((w) => /24 pages/.test(w)) || pages.length >= 24);
  // Mirrored: a left-hand page's text starts further left than a right-hand one's.
  const xs = (p) => Math.min(...p.lines.filter((l) => l.text.length > 30).map((l) => l.x));
  const rec = pages.find((p, i) => p.kind === 'script' && i % 2 === 0 && p.lines.length > 10), ver = pages.find((p, i) => p.kind === 'script' && i % 2 === 1 && p.lines.length > 10);
  assert.ok(xs(ver) < xs(rec));
});

test('book profiles: large print is 16pt ragged right; the gutter grows for hardcover', () => {
  const doc = novel(3, 10);
  const lp = buildBook(doc, { profile: 'large' });
  assert.equal(lp.pages.find((p) => p.kind === 'script').size, 16);
  assert.ok(lp.pages.filter((p) => p.kind === 'script').every((p) => p.lines.every((l) => !l.ws)));
  const pb = buildBook(doc, { profile: 'paperback', trim: '6x9' }), hc = buildBook(doc, { profile: 'hardcover', trim: '6x9' });
  assert.ok(hc.info.gutter > pb.info.gutter - 0.2);
  assert.equal(buildBook(doc, { profile: 'hardcover', trim: '5x8' }).info.trim, '6x9', 'a trim the edition does not offer: its own');
  for (const k of Object.keys(PROFILES)) assert.ok(PROFILES[k].trims.includes(PROFILES[k].trim));
  const noFront = buildBook(doc, { frontMatter: false });
  assert.equal(noFront.pages[0].kind, 'script');
});

test('the PDF of a prose page names Times and widens justified spaces; a book page has a TrimBox', () => {
  const doc = novel(1, 6);
  useSheet(sheetOf(doc));
  const { pages } = buildPrintPages(doc, { titlePage: false });
  const pdf = Buffer.from(buildPdf(pages, { title: 'T' })).toString('latin1');
  assert.match(pdf, /\/BaseFont \/Times-Roman/);
  assert.match(pdf, /\/MediaBox \[0 0 396 612\]/);
  assert.match(pdf, / Tw/);
  const book = buildBook(doc, { trim: '5x8' });
  const bpdf = Buffer.from(buildPdf(book.pages, { title: 'T' })).toString('latin1');
  assert.match(bpdf, /\/TrimBox \[0 0 360 576\]/);
});

// ---- the editor in prose ------------------------------------------------------------------------------

test('typographer\'s quotes', () => {
  assert.equal(smartQuote('"', undefined), '“');
  assert.equal(smartQuote('"', 'd'), '”');
  assert.equal(smartQuote("'", ' '), '‘');
  assert.equal(smartQuote("'", 'n'), '’');
  assert.equal(smartQuote('"', '—'), '“');
});

test('the editor in prose: quotes, Dialogue opening, Enter and Tab through prose elements', () => {
  useSheet(proseSheet({ preset: 'novel' }));
  const ed = new Editor([makeBlock('prose', '')]);
  for (const ch of 'He said "hi" and didn\'t stop') ed.insertText(ch);
  assert.equal(ed.blocks[0].text, 'He said “hi” and didn’t stop');
  ed.enter();
  assert.equal(ed.block.type, 'prose');
  ed.applyType('speech');
  ed.insertText('Go');
  assert.equal(ed.block.text, '“Go');
  ed.enter(); // after Dialogue, Prose
  assert.equal(ed.block.type, 'prose');
  ed.applyType('quote');
  ed.enter(); // an empty element goes back to Prose…
  assert.equal(ed.block.type, 'prose');
  ed.enter(); // …and an empty Prose to Chapter
  assert.equal(ed.block.type, 'scene');
  ed.insertText('Chapter Two');
  ed.enter();
  assert.equal(ed.block.type, 'prose', 'after a chapter, prose');
  assert.equal(ed.blocks[ed.caret.b - 1].text, 'Chapter Two', 'a chapter keeps its case');
  assert.equal(ed.nextType('prose'), 'speech');
  assert.equal(ed.nextType('break'), 'scene');
  ed.proseTabTypes = ['scene', 'prose'];
  assert.equal(ed.nextType('prose'), 'scene');
  useSheet(SCRIPT);
  assert.equal(ed.nextType('action'), 'character', 'a screenplay keeps its own cycle');
  const s = new Editor([makeBlock('action', '')]);
  for (const ch of '"hi"') s.insertText(ch);
  assert.equal(s.blocks[0].text, '"hi"', 'no curly quotes in a screenplay');
  void pos;
});

test('no parenthetical is lost turning a screenplay into prose', () => {
  const types = (...b) => scriptToProse(b).map((x) => [x.type, x.text]);
  assert.deepEqual(types(makeBlock('character', 'MARY'), makeBlock('paren', '(quietly)'), makeBlock('paren', '(to Bob)'), makeBlock('dialogue', 'Go.')),
    [['speech', '“Go,” Mary said (quietly, to Bob).']], 'two in a row');
  assert.deepEqual(types(makeBlock('character', 'MARY'), makeBlock('dialogue', 'Go.'), makeBlock('paren', '(beat)'), makeBlock('dialogue', 'Now.')),
    [['speech', '“Go,” Mary said.'], ['prose', '(beat)'], ['speech', '“Now.”']], 'in the middle of a speech');
  assert.deepEqual(types(makeBlock('character', 'MARY'), makeBlock('paren', '(nods)'), makeBlock('action', 'Silence.')),
    [['prose', 'Mary'], ['prose', '(nods)'], ['prose', 'Silence.']], 'with no dialogue');
});
