import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { folderFrom, folderThere, atomicWrite, SaveQueue, createBackup, listBackups, pruneBackups, deleteBackup, backupTime, Recovery, cleanTemps, readDocument, readNow, backupDirFor } from '../../src/main/files.js';
import { encode, decode, check } from '../../src/main/container.js';
import { inReach } from '../../src/main/bounds.js';
import { serialize } from '../../src/core/serialize.js';
import { newDocument, makeBlock } from '../../src/core/model.js';

let dir;
before(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'stet-test-')); });
after(async () => { await fs.rm(dir, { recursive: true, force: true }); });

const docJson = (text) => { const d = newDocument(); d.blocks = [makeBlock('action', text)]; return serialize(d); };

test('atomicWrite replaces content and leaves no temp files', async () => {
  const f = path.join(dir, 'a.stet');
  await atomicWrite(f, await encode(docJson('one')));
  await atomicWrite(f, await encode(docJson('two')));
  assert.match(await decode(await fs.readFile(f)), /two/);
  const left = (await fs.readdir(dir)).filter((n) => n.endsWith('.tmp'));
  assert.deepEqual(left, []);
});

test('a failed verification never touches the existing file', async () => {
  const f = path.join(dir, 'b.stet');
  await atomicWrite(f, await encode(docJson('good')));
  await assert.rejects(atomicWrite(f, Buffer.from('garbage')));
  assert.match(await decode(await fs.readFile(f)), /good/);
  assert.deepEqual((await fs.readdir(dir)).filter((n) => n.endsWith('.tmp')), []);
});

test('SaveQueue drops stale revisions and serialises writes', async () => {
  const f = path.join(dir, 'q.stet');
  const q = new SaveQueue();
  const results = await Promise.all([q.save(f, 3, docJson('rev3')), q.save(f, 2, docJson('rev2')), q.save(f, 5, docJson('rev5')), q.save(f, 4, docJson('rev4'))]);
  assert.deepEqual(results.map((r) => !!r.skipped), [false, true, false, true]);
  assert.match(await decode(await fs.readFile(f)), /rev5/);
});

test('SaveQueue detects external modification and refuses to overwrite', async () => {
  const f = path.join(dir, 'ext.stet');
  const q = new SaveQueue();
  assert.ok((await q.save(f, 1, docJson('mine'))).ok);
  await new Promise((r) => setTimeout(r, 30));
  await atomicWrite(f, await encode(docJson('theirs'))); // another program
  const r = await q.save(f, 2, docJson('mine again'));
  assert.equal(r.conflict, true);
  assert.match(await decode(await fs.readFile(f)), /theirs/);
  assert.ok((await q.save(f, 3, docJson('forced'), { force: true })).ok);
});

test('backups: naming, listing, retention keeps the newest valid copy', async () => {
  const doc = path.join(dir, 'Script.stet');
  await atomicWrite(doc, await encode(docJson('main')));
  const bdir = backupDirFor(doc);
  assert.equal(bdir, path.join(dir, 'Script Backups'));
  const day = 86400000;
  const now = Date.now();
  const files = [];
  for (const age of [40, 35, 10, 1]) files.push(await createBackup(bdir, 'Script', docJson('age' + age), new Date(now - age * day)));
  const list = await listBackups(bdir);
  assert.equal(list.length, 4);
  assert.ok(list[0].time > list[3].time, 'newest first');
  assert.ok(backupTime(path.basename(files[0])) > 0);
  const removed = await pruneBackups(bdir, 30, true, now);
  assert.equal(removed.length, 2);
  assert.equal((await listBackups(bdir)).length, 2);
});

test('retention never deletes the only copy', async () => {
  const bdir = path.join(dir, 'Only Backups');
  const old = Date.now() - 400 * 86400000;
  await createBackup(bdir, 'Only', docJson('ancient'), new Date(old));
  await createBackup(bdir, 'Only', docJson('older'), new Date(old - 86400000));
  // Primary missing/invalid: nothing is deleted at all.
  assert.deepEqual(await pruneBackups(bdir, 30, false), []);
  // Primary valid: everything is expired, but the newest valid backup survives.
  const removed = await pruneBackups(bdir, 30, true);
  assert.equal(removed.length, 1);
  const left = await listBackups(bdir);
  assert.equal(left.length, 1);
  assert.match(await decode(await fs.readFile(left[0].file)), /ancient/);
});

test('damaged newest backup is not treated as the keeper', async () => {
  const bdir = path.join(dir, 'Dmg Backups');
  const old = Date.now() - 100 * 86400000;
  const good = await createBackup(bdir, 'Dmg', docJson('good'), new Date(old));
  const bad = await createBackup(bdir, 'Dmg', docJson('bad'), new Date(old + 3600000));
  await fs.writeFile(bad, 'corrupted');
  await pruneBackups(bdir, 30, true);
  const names = (await listBackups(bdir)).map((b) => b.file);
  assert.ok(names.includes(good), 'the newest *valid* backup is kept');
});

test('recovery snapshots: write, list, clear; temp files left by another process are cleaned, never a write under way', async () => {
  const rec = new Recovery(path.join(dir, 'recovery'));
  await rec.write('doc1', { path: null, name: 'Untitled', rev: 4 }, docJson('unsaved words'));
  const dead = process.pid === 123 ? 124 : 123;
  await fs.writeFile(path.join(rec.dir, `.doc2.stet.${dead}.deadbeef.tmp`), 'partial');
  const list = await rec.list();
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'doc1');
  assert.match((await readDocument(list[0].file)).json, /unsaved words/);
  assert.deepEqual((await fs.readdir(rec.dir)).filter((n) => n.endsWith('.tmp')), []);
  // Listing (as opening a screenplay does) while a copy is being written: the write still lands.
  let listing = true;
  const lists = (async () => { while (listing) await rec.list(); })();
  try { for (let i = 0; i < 20; i++) await rec.write('doc3', { path: null, name: 'Untitled', rev: i }, docJson('more words ' + i)); } finally { listing = false; await lists; }
  assert.match((await readDocument((await rec.list()).find((x) => x.id === 'doc3').file)).json, /more words 19/);
  await rec.clear('doc3');
  await rec.clear('doc1');
  assert.equal((await rec.list()).length, 0);
  assert.equal(await cleanTemps(path.join(dir, 'nope')), 0);
});

test('a recovery copy removed while it is being written stays removed', async () => {
  const rec = new Recovery(path.join(dir, 'recovery-turns'));
  await Promise.all([rec.write('doc1', { name: 'A', rev: 1 }, docJson('late')), rec.clear('doc1')]);
  assert.deepEqual(await fs.readdir(rec.dir), []);
  await assert.rejects(rec.write('../out', {}, docJson('x')));
  await rec.write('doc1', { name: 'A', rev: 2 }, docJson('again')); // (one that failed holds nothing up)
  assert.equal((await rec.list()).length, 1);
});

test('a settings file another program holds for a moment is read, not taken for damaged', () => {
  const busy = () => { throw Object.assign(new Error('locked'), { code: 'EBUSY' }); };
  let tries = 0;
  assert.equal(readNow('x', () => (++tries < 3 ? busy() : 'read')), 'read');
  assert.equal(tries, 3);
  assert.throws(() => readNow('x', busy), { code: 'EBUSY' });
  tries = 0;
  assert.throws(() => readNow('x', () => { tries++; throw Object.assign(new Error('none'), { code: 'ENOENT' }); }), { code: 'ENOENT' });
  assert.equal(tries, 1, 'a file that is not there is not waited for');
});

test('killing a writer mid-save never leaves a corrupt document', { timeout: 60000 }, async () => {
  const writer = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'helpers', 'crash-writer.js');
  // Twelve writers side by side, each on its own file, each killed at a moment of its own.
  await Promise.all(Array.from({ length: 12 }, async (_, round) => {
    const f = path.join(dir, `crash${round}.stet`);
    await atomicWrite(f, await encode(docJson('seed')));
    const child = spawn(process.execPath, [writer, f], { stdio: 'ignore' });
    const exited = new Promise((r) => child.once('exit', r)); // (heard from the start: it may end before the kill)
    await new Promise((r) => setTimeout(r, 120 + Math.random() * 300));
    child.kill('SIGKILL');
    await exited;
    check(await fs.readFile(f)); // throws if damaged
    assert.match(await decode(await fs.readFile(f)), /"format":"stet"/);
  }));
  await cleanTemps(dir);
});

test('deleting a backup from Restore Backup removes only a backup of this screenplay, inside its folder', async () => {
  const bdir = path.join(dir, 'Pilot Backups');
  await fs.mkdir(bdir, { recursive: true });
  const json = serialize({ ...(await import('../../src/core/model.js')).newDocument() });
  const a = await createBackup(bdir, 'Pilot', json, new Date(2026, 9, 24, 10, 0, 0));
  const keep = await createBackup(bdir, 'Pilot', json, new Date(2026, 9, 24, 11, 0, 0));
  const other = path.join(dir, 'Other 2026-10-24 100000.stet'); // a backup's name, but outside the folder
  await fs.writeFile(other, 'x');
  const notes = path.join(bdir, 'notes.txt'); // inside the folder, but not a backup
  await fs.writeFile(notes, 'x');
  assert.equal(await deleteBackup(bdir, a), true);
  assert.equal(await deleteBackup(bdir, a), false, 'already gone');
  assert.equal(await deleteBackup(bdir, other), false);
  assert.equal(await deleteBackup(bdir, notes), false);
  assert.equal(await deleteBackup(bdir, path.join(bdir, '..', 'Other 2026-10-24 100000.stet')), false, 'no way out of the folder');
  assert.deepEqual((await listBackups(bdir)).map((b) => b.file), [keep]);
  await fs.access(other); await fs.access(notes);
});

test('a file opened again, or deleted since, is always written: never taken for one saved already', async () => {
  const f = path.join(dir, 'again.stet'), q = new SaveQueue();
  assert.ok((await q.save(f, 40, docJson('first'))).ok);
  q.known(f, (await fs.stat(f)).mtimeMs); // opened again: its revisions start over
  const r = await q.save(f, 3, docJson('second'));
  assert.ok(r.ok && !r.skipped);
  assert.match(await decode(await fs.readFile(f)), /second/);
  await fs.rm(f);
  assert.ok(!(await q.save(f, 1, docJson('third'))).skipped, 'gone from the disk: written');
  assert.match(await decode(await fs.readFile(f)), /third/);
});

test('a folder typed: whole, from the home folder, or inside the usual one, never where STET runs from', async () => {
  const base = path.join(dir, 'usual'), home = path.join(dir, 'me');
  assert.equal(folderFrom('', base, home), base);
  assert.equal(folderFrom(null, base, home), base);
  assert.equal(folderFrom(' ' + dir + ' ', base, home), dir);
  assert.equal(folderFrom('Drafts', base, home), path.join(base, 'Drafts'));
  assert.equal(folderFrom('~', base, home), home);
  assert.equal(folderFrom('~/Scripts', base, home), path.join(home, 'Scripts'));
  assert.equal(folderFrom('~old', base, home), path.join(base, '~old'));
  assert.equal(await folderThere(dir), true);
  assert.equal(await folderThere(path.join(dir, 'nowhere')), false);
  assert.equal(await folderThere(fileURLToPath(import.meta.url)), false, 'a file is not a folder');
});

test('the window comes back where it was only while that screen is there', () => {
  const one = { x: 0, y: 0, width: 1920, height: 1040 }, left = { x: -1920, y: 0, width: 1920, height: 1040 };
  const at = { x: -1500, y: 100, width: 1200, height: 800 };
  assert.equal(inReach(at, [one, left]), true);
  assert.equal(inReach(at, [one]), false, 'its screen was unplugged');
  assert.equal(inReach({ x: -7, y: 0, width: 960, height: 1040 }, [one]), true, 'snapped to the edge');
  assert.equal(inReach({ x: 100, y: 1500, width: 900, height: 700 }, [one]), false);
  assert.equal(inReach({}, [one]), false, 'never placed yet');
});
