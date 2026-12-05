// The bug sweep after 0.60.5: notes travel with copied text, an anchor with no note saves cleanly,
// and the save session holds its writes while a rename or a Drive version is put in place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Editor, pos } from '../../src/core/editor.js';
import { makeBlock, newDocument } from '../../src/core/model.js';
import { serialize, deserialize } from '../../src/core/serialize.js';
import { notesOf, adoptNotes } from '../../src/core/clipnotes.js';

test('copied text carries its notes; pasted into another screenplay, the note comes with it', () => {
  const from = new Editor([makeBlock('action', 'He runs.', [{ s: 0, e: 2, k: 'cm', v: 'n1' }])]);
  const comments = { n1: { text: 'Too fast?', created: 'c', modified: 'm', pinned: true }, other: { text: 'not copied', created: '', modified: '' } };
  from.selectAll();
  const frag = from.fragment();
  const notes = notesOf(frag, comments);
  assert.deepEqual(notes, { n1: { text: 'Too fast?', created: 'c', modified: 'm' } }, 'only the notes on the copied text');

  const doc = newDocument();
  const to = new Editor(doc.blocks);
  assert.equal(adoptNotes(doc.comments, frag, JSON.parse(JSON.stringify(notes))), 1);
  to.paste(frag);
  doc.blocks = to.blocks;
  const back = deserialize(serialize(doc));
  assert.deepEqual(back.warnings, [], 'opens without a lost note');
  assert.equal(back.doc.comments.n1.text, 'Too fast?');
});

test('a note the screenplay already has is never replaced by a pasted one', () => {
  const comments = { n1: { text: 'mine', created: '', modified: '' } };
  const frag = [{ type: 'action', text: 'x', marks: [{ s: 0, e: 1, k: 'cm', v: 'n1' }] }];
  assert.equal(adoptNotes(comments, frag, { n1: { text: 'theirs' } }), 0);
  assert.equal(comments.n1.text, 'mine');
});

test('notes from the clipboard are checked: nothing malformed or prototype-shaped is taken', () => {
  const comments = {};
  const frag = [{ type: 'action', text: 'abc', marks: [{ s: 0, e: 1, k: 'cm', v: 'a' }, { s: 1, e: 2, k: 'cm', v: '__proto__' }, { s: 2, e: 3, k: 'cm', v: 'c' }] }];
  assert.equal(adoptNotes(comments, frag, JSON.parse('{"a":{"text":5},"__proto__":{"text":"x"},"c":{"text":"ok","created":7}}')), 1);
  assert.deepEqual(comments, { c: { text: 'ok', created: '', modified: '' } });
  assert.equal(Object.getPrototypeOf(comments), Object.prototype);
  assert.equal(adoptNotes(comments, frag, 'nonsense'), 0);
  assert.equal(adoptNotes(comments, frag, null), 0);
});

test('an anchor whose note is missing saves with an empty note, so the file reopens without a warning', () => {
  const doc = newDocument();
  doc.blocks = [makeBlock('action', 'Pasted.', [{ s: 0, e: 6, k: 'cm', v: 'gone' }])];
  const json = serialize(doc);
  const back = deserialize(json);
  assert.deepEqual(back.warnings, []);
  assert.equal(back.doc.comments.gone.text, '');
  assert.equal(serialize(back.doc), json, 'and saves the same again');
});

test('serialising existing notes is unchanged: sorted, unreferenced ones left out', () => {
  const doc = newDocument();
  doc.blocks = [makeBlock('action', 'ab', [{ s: 1, e: 2, k: 'cm', v: 'z' }, { s: 0, e: 1, k: 'cm', v: 'a' }])];
  doc.comments = { z: { text: 'Z', created: '', modified: '' }, a: { text: 'A', created: '', modified: '' }, unused: { text: 'U', created: '', modified: '' } };
  assert.deepEqual(Object.keys(JSON.parse(serialize(doc)).comments), ['a', 'z']);
});

// ---- the save session (renderer/session.js) with a stand-in for the main process -----------------

async function session() {
  const calls = [];
  // (session.js keeps the bridge it found when first loaded: one bridge, each test's own record)
  globalThis.window ??= { stet: { invoke: async (ch, arg) => { window.stet.calls.push([ch, arg && arg.path]); return { ok: true }; } } };
  window.stet.calls = calls;
  globalThis.performance ??= { now: () => Date.now() };
  const { Session } = await import('../../src/renderer/session.js');
  const ed = new Editor([makeBlock('action', 'One')]);
  const s = new Session({ editor: ed, onState: () => {}, onLoaded: () => {}, appVersion: 't' });
  clearInterval(s.backupTimer);
  s.load(newDocument(), 'C:/a/old.stet');
  return { s, ed, calls };
}

test('a save asked for while writes are held waits, then goes to where the file is by then', async () => {
  const { s, ed, calls } = await session();
  let release;
  const hold = s.holdWrites(() => new Promise((r) => { release = r; }));
  ed.setSel(pos(0, 0));
  ed.insertText('x');
  const saving = s.writeFile();
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(calls.filter((c) => c[0] === 'doc:save'), [], 'nothing written while held');
  s.path = 'C:/a/new.stet'; // (the rename moved it)
  release();
  await hold;
  await saving;
  assert.deepEqual(calls.filter((c) => c[0] === 'doc:save'), [['doc:save', 'C:/a/new.stet']]);
  clearTimeout(s.timer);
});

test('edits made while writes are held are saved once the hold ends', async () => {
  const { s, ed } = await session();
  await s.holdWrites(async () => { ed.setSel(pos(0, 0)); ed.insertText('y'); s.changed(); });
  assert.ok(s.dirty);
  assert.ok(s.timer, 'an autosave is on its way');
  clearTimeout(s.timer);
});

test('a hold whose work fails still lets writes through', async () => {
  const { s, calls } = await session();
  await assert.rejects(s.holdWrites(async () => { throw new Error('rename failed'); }));
  s.metaRev++;
  const r = await s.writeFile();
  assert.equal(r.ok, true);
  assert.equal(calls.filter((c) => c[0] === 'doc:save').length, 1);
  clearTimeout(s.timer);
});
