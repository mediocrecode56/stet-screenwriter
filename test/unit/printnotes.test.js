// Printed notes and title pages with more text than usually fits: nothing is ever cut off.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { buildPrintPages } from '../../src/core/printmodel.js';
import { wrapText } from '../../src/core/text.js';
import { makeBlock, newDocument } from '../../src/core/model.js';
import { PAGE } from '../../src/core/format.js';
import { useSheet, sheetOf, textWidth } from '../../src/core/sheet.js';

afterEach(() => useSheet(sheetOf(newDocument())));

const LONG = Array.from({ length: 1400 }, (_, i) => `w${i}`).join(' ');
const URL = 'https://example.com/' + 'x'.repeat(150);
function noted(mode, notes) {
  const doc = newDocument('', mode);
  doc.blocks = notes.map((text, i) => { doc.comments['n' + i] = { text, created: '', modified: '' }; return makeBlock(mode === 'prose' ? 'prose' : 'action', 'Some words here.', [{ s: 0, e: 4, k: 'cm', v: 'n' + i }]); });
  useSheet(sheetOf(doc));
  return buildPrintPages(doc, { titlePage: false, comments: true }).pages.filter((p) => p.kind === 'notes');
}

test('wrapText: between words, and a word longer than a line cut across lines', () => {
  const fits = (s) => s.length <= 5;
  assert.deepEqual(wrapText('one two three\n\nabcdefghijkl m', fits), ['one', 'two', 'three', '', 'abcde', 'fghij', 'kl m']);
  assert.deepEqual(wrapText('', fits), ['']);
});

for (const mode of ['script', 'prose']) {
  test(`${mode}: a note longer than a page runs on over the next, every word of it, inside the page`, () => {
    const pages = noted(mode, ['short', LONG, URL]);
    const text = pages.flatMap((p) => p.lines.map((l) => l.text)).join(' ');
    for (const w of ['w0 ', 'w700 ', 'w1399']) assert.ok(text.includes(w), w);
    assert.equal(pages.flatMap((p) => p.lines.map((l) => l.text)).join('').split('x').length - 1 >= 150, true, 'the whole address');
    assert.ok(pages.length > 1);
    assert.ok(pages[0].lines.some((l) => l.text === '[1] page 1'), 'the first page holds the first note, never the heading alone');
    for (const p of pages) for (const l of p.lines) {
      if (mode === 'script') { assert.ok(l.row < PAGE.topRows + PAGE.bodyRows, `row ${l.row}`); assert.ok(l.text.length <= 60, l.text); }
      else { assert.ok(l.y + l.h <= p.h - 40, `y ${l.y}`); assert.ok(l.x + textWidth(l.text, p.size, l.st || '', p.font === 'mono') <= p.w); }
    }
  });

  test(`${mode}: a very long first note does not leave the heading on a page of its own`, () => {
    const [first] = noted(mode, [LONG]);
    assert.ok(first.lines.length > 20);
  });

  test(`${mode}: a long title, author and contact are printed whole`, () => {
    const doc = newDocument('', mode);
    const title = 'The Extraordinarily Long And Winding Title Of A Work That Nobody Thought Would Ever Fit On One Line Of Its Page';
    Object.assign(doc.titlePage, { title, author: 'Ana Lima, Bruno Costa, Clara Dias, Diego Esteves, Elena Fonseca and Francisco Gomes', contact: 'Ana Lima\n12 Long Street' });
    doc.blocks = [makeBlock(mode === 'prose' ? 'prose' : 'action', 'x')];
    useSheet(sheetOf(doc));
    const [tp] = buildPrintPages(doc, { titlePage: true }).pages;
    const text = tp.lines.map((l) => l.text).join(' ').toLowerCase();
    for (const w of [...title.split(' '), 'Gomes', 'Street']) assert.ok(text.includes(w.toLowerCase()), w);
  });
}
