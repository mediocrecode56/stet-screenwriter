// What the clipboard brings (core/clipfragment.js, core/plaintext.js), fitted to the open document.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { cleanFragment } from '../../src/core/clipfragment.js';
import { parsePlainText } from '../../src/core/plaintext.js';
import { newDocument, typesOf } from '../../src/core/model.js';
import { useSheet, sheetOf } from '../../src/core/sheet.js';

const SCRIPT = newDocument(), PROSE = newDocument('', 'prose');
const inForm = (doc) => useSheet(sheetOf(doc));
afterEach(() => inForm(SCRIPT));

test('a screenplay pasted into prose: every element becomes one prose has', () => {
  inForm(PROSE);
  const frag = ['scene', 'action', 'character', 'dialogue', 'paren', 'transition', 'shot'].map((type) => ({ type, text: 'x', marks: [] }));
  const out = cleanFragment(frag);
  assert.deepEqual(out.map((b) => b.type), ['scene', 'prose', 'prose', 'speech', 'prose', 'break', 'prose']);
  assert.ok(out.every((b) => typesOf().includes(b.type)));
});

test('prose pasted into a screenplay: its elements become a screenplay\'s, an empty scene break a CUT TO:', () => {
  const out = cleanFragment([{ type: 'prose', text: 'He ran.' }, { type: 'break', text: '' }, { type: 'section', text: 'Later' }, { type: 'quote', text: 'q' }]);
  assert.deepEqual(out.map((b) => [b.type, b.text]), [['action', 'He ran.'], ['transition', 'CUT TO:'], ['shot', 'Later'], ['action', 'q']]);
});

test('a fragment is checked: marks outside the text, unknown elements and things that are no fragment', () => {
  const out = cleanFragment([null, { type: 'what', text: 'a\r\nb', marks: [{ s: 0, e: 3, k: 'b' }, { s: 0, e: 9, k: 'b' }, { s: 1, e: 2, k: 'hl', v: 'mud' }] }]);
  assert.deepEqual(out, [{ type: 'action', text: 'a\nb', marks: [{ s: 0, e: 3, k: 'b' }] }]);
  assert.equal(cleanFragment('no'), null);
  assert.equal(cleanFragment([{ text: 3 }]), null);
});

test('plain text pasted into prose: a paragraph for each, never a screenplay\'s elements', () => {
  inForm(PROSE);
  assert.deepEqual(parsePlainText('INT. HOUSE\r\n\r\nMARY\r\nHello there.\n\n\n').map((b) => [b.type, b.text]), [['prose', 'INT. HOUSE'], ['prose', 'MARY\nHello there.']]);
  inForm(SCRIPT);
  assert.equal(parsePlainText('INT. HOUSE\n\nMARY\nHello there.')[0].type, 'scene');
});
