// Accents: a letter and its accent kept apart (as some PDFs and Macs give them) are one letter for
// words, whole-word search and a character's first appearance, and pasted text comes in as it is typed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Editor } from '../../src/core/editor.js';
import { makeBlock } from '../../src/core/model.js';
import { wordAt, wordLeft, wordRight } from '../../src/core/text.js';
import { parseFdx } from '../../src/core/fdx.js';
import { parseDocx } from '../../src/core/docx.js';
import { pdfString } from '../../src/core/pdf.js';
import { parsePlainText } from '../../src/core/plaintext.js';

const ATRAS = 'atra\u0301s';

test('a word goes on past an accent kept apart from its letter', () => {
  const t = `ve ${ATRAS} ya`;
  assert.deepEqual(wordAt(t, 5), [3, 9]);
  assert.equal(wordRight(t, 3), 9);
  assert.equal(wordLeft(t, 9), 3);
});

test('whole-word search never finds part of such a word', () => {
  const ed = new Editor([makeBlock('action', `${ATRAS} e\u0301toile atra`)]);
  assert.deepEqual(ed.findAll('atra', { wholeWord: true }).map((m) => m.s), [15]);
  assert.equal(ed.findAll('toile', { wholeWord: true }).length, 0);
  assert.equal(ed.findAll(ATRAS, { wholeWord: true }).length, 1);
});

test('pasted text comes in with its accents on their letters', () => {
  assert.equal(parsePlainText(`Mira hacia ${ATRAS}.`)[0].text, 'Mira hacia atrás.');
});

test('so do Final Draft and Word files, and a PDF prints them', () => {
  const { blocks } = parseFdx(`<FinalDraft><Content><Paragraph Type="Action"><Text>Mira </Text><Text Style="Bold">${ATRAS}</Text><Text>.</Text></Paragraph></Content></FinalDraft>`);
  assert.equal(blocks[0].text, 'Mira atrás.');
  assert.deepEqual([blocks[0].marks[0].s, blocks[0].marks[0].e], [5, 10]);
  const r = parseDocx({ document: `<w:document><w:body><w:p><w:r><w:t>Mira hacia ${ATRAS}.</w:t></w:r></w:p></w:body></w:document>` });
  assert.ok(JSON.stringify(r).includes('atrás'));
  assert.equal(pdfString(ATRAS), 'atrás');
});
