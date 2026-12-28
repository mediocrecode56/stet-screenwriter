// The save session (renderer/session.js) when things overlap or go wrong: a call to the main process
// that fails outright, another document opened while a save is still on its way, several saves waiting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Editor, pos } from '../../src/core/editor.js';
import { makeBlock, newDocument } from '../../src/core/model.js';

let answer = async () => ({ ok: true }); // what the main process says: each test's own
async function session() {
  globalThis.window ??= {}; // (session.js keeps the bridge it finds when first loaded, whichever test loads it)
  window.stet ??= {};
  window.stet.invoke = (ch, arg) => answer(ch, arg);
  const { Session } = await import('../../src/renderer/session.js');
  const ed = new Editor([makeBlock('action', 'One')]);
  const s = new Session({ editor: ed, onState: () => {}, onLoaded: () => {}, appVersion: 't' });
  clearInterval(s.backupTimer);
  s.load(newDocument(), 'C:/a/one.stet');
  return { s, type: (x) => { ed.setSel(pos(0, 0)); ed.insertText(x); s.changed(); } };
}
const done = (s) => clearTimeout(s.timer);
const soon = () => new Promise((r) => setTimeout(r, 5));

test('a save whose call fails outright is an error that is tried again, never a save without end', async () => {
  const { s, type } = await session();
  answer = async () => { throw new Error('the bridge is gone'); };
  type('x');
  const r = await s.writeFile();
  assert.equal(r.ok, false);
  assert.equal(s.status, 'error');
  assert.match(s.error, /bridge is gone/);
  assert.equal(s.saving, null, 'the next save is not kept waiting');
  answer = async () => ({ ok: true });
  assert.equal((await s.writeFile()).ok, true);
  assert.equal(s.dirty, false);
  done(s);
});

test('a save that ends after another document was opened says nothing about that one', async () => {
  const { s, type } = await session();
  let finish;
  answer = (ch) => (ch === 'doc:save' ? new Promise((r) => { finish = r; }) : Promise.resolve({ ok: true }));
  type('x');
  const saving = s.writeFile();
  await soon();
  s.load(newDocument(), 'C:/a/two.stet');
  type('y');
  finish({ ok: false, error: 'disk full' });
  await saving;
  assert.equal(s.error, null);
  assert.equal(s.status, 'dirty');
  assert.equal(s.path, 'C:/a/two.stet');
  done(s);
});

test('a Save As that fails after another document was opened leaves that document its own path', async () => {
  const { s } = await session();
  let finish;
  answer = (ch) => (ch === 'doc:save' ? new Promise((r) => { finish = r; }) : Promise.resolve({ ok: true }));
  const saving = s.saveTo('C:/a/elsewhere.stet');
  await soon();
  s.load(newDocument(), 'C:/a/two.stet');
  finish({ ok: false, error: 'no' });
  await saving;
  assert.equal(s.path, 'C:/a/two.stet');
  done(s);
});

test('a recovery copy that ends late is not taken for the next document\'s', async () => {
  const { s, type } = await session();
  let finish;
  answer = () => new Promise((r) => { finish = r; });
  type('x');
  const writing = s.writeRecovery();
  answer = async () => ({ ok: true });
  s.load(newDocument(), 'C:/a/two.stet');
  finish({ ok: true });
  await writing;
  assert.equal(s.ownsRecovery, false);
  assert.equal(s.recoveryRev, -1);
  done(s);
});

test('a recovery copy still being written when the screenplay is saved is removed all the same', async () => {
  const { s, type } = await session();
  const asked = [];
  let finish;
  answer = (ch) => { asked.push(ch); return ch === 'recovery:write' ? new Promise((r) => { finish = r; }) : Promise.resolve({ ok: true }); };
  type('x');
  const writing = s.writeRecovery();
  assert.equal((await s.writeFile()).ok, true);
  finish({ ok: true });
  await writing;
  assert.deepEqual(asked, ['recovery:write', 'doc:save', 'recovery:clear']);
  type('y');
  finish = null;
  s.writeRecovery();
  assert.ok(finish, 'the next change is copied again');
  done(s);
});

test('several saves waiting for the same one are written one at a time', async () => {
  const { s, type } = await session();
  let active = 0, most = 0;
  answer = async (ch) => {
    if (ch !== 'doc:save') return { ok: true };
    most = Math.max(most, ++active);
    await soon();
    active--;
    return { ok: true };
  };
  type('x');
  const first = s.writeFile();
  await Promise.resolve();
  type('y'); // (so the one under way does not cover those that follow)
  await Promise.all([first, s.writeFile(), s.writeFile(), s.writeFile()]);
  assert.equal(most, 1);
  assert.equal(s.dirty, false);
  done(s);
});
