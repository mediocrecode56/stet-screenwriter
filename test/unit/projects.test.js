// File > Project Manager: its folders (src/core/projects.js), the work on the disk (src/main/projects.js),
// and Google Drive mirroring its folders (src/main/drive.js against test/helpers/fake-drive.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import * as P from '../../src/core/projects.js';
import { Projects, moveItem, carryBackups } from '../../src/main/projects.js';
import { Drive, fileKey } from '../../src/main/drive.js';
import { atomicWrite, SaveQueue, createBackup, listBackups, backupDirFor } from '../../src/main/files.js';
import { encode, decode, check } from '../../src/main/container.js';
import { serialize } from '../../src/core/serialize.js';
import { newDocument, makeBlock } from '../../src/core/model.js';
import { fakeDrive } from '../helpers/fake-drive.js';

let dir, g;
before(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'stet-projects-')); g = await fakeDrive(); });
after(async () => { await g.close(); await fs.rm(dir, { recursive: true, force: true }); });

const memStore = (data = {}) => ({ get: () => data, set: (p) => { data = { ...data, ...p }; return data; }, replace: (d) => { data = d; }, flush: async () => {} });
const docJson = (text, extra = {}) => { const d = newDocument(); d.blocks = [makeBlock('action', text)]; Object.assign(d, extra); return serialize(d); };
async function project(rel, text = 'x', extra = {}) {
  const file = path.join(dir, rel);
  await atomicWrite(file, await encode(docJson(text, extra)));
  return file;
}
const stubDrive = (over = {}) => ({
  calls: [], data: () => ({ links: {} }), status: async () => ({ configured: true, signedIn: false, email: '' }), syncOf: () => 'off',
  renamed(a, b) { this.calls.push(['renamed', a, b]); }, place(f) { this.calls.push(['place', f]); }, renameDir(id, n) { this.calls.push(['renameDir', id, n]); },
  saved(f) { this.calls.push(['saved', f]); }, flush: async () => {}, flushAll: async () => {}, forgetJob() {}, list: async () => ({ ok: true, files: [] }),
  ...over,
});
function service(root, extra = {}) {
  const settings = memStore({ recent: [] });
  return new Projects({ store: memStore(), settings, drive: stubDrive(), queue: new SaveQueue(), defaultDir: () => root, trash: (f) => fs.rm(f), ...extra });
}

// ---- the folders ----------------------------------------------------------------------------

test('folders: made, named uniquely among neighbours, renamed, nested, never inside themselves', () => {
  let s = P.emptyState();
  const a = P.addFolder(s, '  Features ', null, 'a'); s = a.state;
  assert.equal(s.folders.a.name, 'Features');
  s = P.addFolder(s, 'features', null, 'b').state;
  assert.equal(s.folders.b.name, 'features 2', 'a second of the same name gets a number');
  s = P.addFolder(s, 'Drafts', 'a', 'c').state;
  assert.deepEqual(P.chainOf(s, 'c'), [{ id: 'a', name: 'Features' }, { id: 'c', name: 'Drafts' }]);
  assert.match(P.moveFolder(s, 'a', 'c').error, /inside itself/);
  assert.match(P.addFolder(s, ' / ', null).error, /name/);
  s = P.renameFolder(s, 'c', 'Old: drafts?').state;
  assert.equal(s.folders.c.name, 'Old drafts', 'no characters a file name cannot hold');
  s = P.moveFolder(s, 'c', 'b').state;
  assert.equal(s.folders.c.parent, 'b');
  assert.deepEqual(P.folderList(s).map((f) => [f.name, f.depth]), [['Features', 0], ['features 2', 0], ['Old drafts', 1]], 'by name, each folder followed by what it holds');
});

test('folders: deleting one keeps everything it held, one level up', () => {
  let s = P.emptyState();
  s = P.addFolder(s, 'Top', null, 't').state;
  s = P.addFolder(s, 'Mid', 't', 'm').state;
  s = P.addFolder(s, 'Low', 'm', 'l').state;
  s = P.placeProject(s, 'k1', 'm').state;
  s = P.placeProject(s, 'k2', 'l').state;
  const r = P.removeFolder(s, 'm');
  assert.deepEqual(r.moved, ['k1']);
  assert.equal(r.state.place.k1, 't');
  assert.equal(r.state.place.k2, 'l');
  assert.equal(r.state.folders.l.parent, 't');
  const top = P.removeFolder(r.state, 't').state;
  assert.equal(top.place.k1, undefined, 'out of every folder');
  assert.equal(top.folders.l.parent, null);
});

test('folders: depth is limited, and a damaged record is cleaned on reading', () => {
  let s = P.emptyState(), parent = null;
  for (let i = 0; i < P.MAX_DEPTH; i++) { const r = P.addFolder(s, 'F' + i, parent, 'f' + i); s = r.state; parent = r.id; }
  assert.match(P.addFolder(s, 'Too deep', parent).error, /deep/);
  const c = P.cleanState({ folders: { x: { name: 'X', parent: 'y' }, y: { name: 'Y', parent: 'x' }, z: { name: '' }, '../bad': { name: 'B' } }, place: { k: 'gone', j: 'x' }, hidden: { h: true, i: 'yes' } });
  assert.deepEqual(Object.keys(c.folders).sort(), ['x', 'y']);
  assert.ok(c.folders.x.parent === null || c.folders.y.parent === null, 'a loop is broken');
  assert.deepEqual(c.place, { j: 'x' });
  assert.deepEqual(c.hidden, { h: true });
});

test('the view: a folder shows what is inside it at any depth; filters, search and sort', () => {
  let s = P.emptyState();
  s = P.addFolder(s, 'A', null, 'a').state;
  s = P.addFolder(s, 'B', 'a', 'b').state;
  const ps = [
    { key: '1', name: 'Zeta', path: '/x/Zeta.stet', folder: 'b', sync: 'synced', modified: 3 },
    { key: '2', name: 'alpha', path: '/x/alpha.stet', folder: null, sync: 'none', modified: 5 },
    { key: '3', name: 'Beta', path: '/y/Beta.stet', folder: 'a', sync: 'out', modified: 1 },
    { key: 'drive:9', name: 'Gamma', where: 'drive', folder: null, sync: 'cloud', modified: 4 },
  ];
  assert.deepEqual(P.viewOf(s, ps, { folder: 'a' }).map((p) => p.key), ['1', '3']);
  assert.deepEqual(P.viewOf(s, ps, { folder: 'none' }).map((p) => p.key), ['2', 'drive:9']);
  assert.deepEqual(P.viewOf(s, ps, { show: 'synced' }).map((p) => p.key), ['1']);
  assert.deepEqual(P.viewOf(s, ps, { show: 'unsynced' }).map((p) => p.key), ['2', '3'], 'one only in Drive is not "not synced"');
  assert.deepEqual(P.viewOf(s, ps, { query: '/y/' }).map((p) => p.key), ['3']);
  assert.deepEqual(P.viewOf(s, ps, { sort: 'name' }).map((p) => p.name), ['alpha', 'Beta', 'Gamma', 'Zeta']);
  assert.deepEqual(P.counts(s, ps), { all: 4, none: 2, a: 2, b: 1 });
});

test('a project followed to a new path keeps its folder; one taken off the list comes back when opened', () => {
  let s = P.emptyState();
  s = P.addFolder(s, 'A', null, 'a').state;
  s = P.placeProject(P.remember(s, 'k', '/k.stet'), 'k', 'a').state;
  s = P.retarget(s, 'k', 'n', '/n.stet');
  assert.equal(s.place.n, 'a');
  assert.equal(s.place.k, undefined);
  s = P.hide(s, 'n');
  assert.equal(s.hidden.n, true);
  s = P.remember(s, 'n', '/n.stet');
  assert.equal(s.hidden.n, undefined);
});

// ---- on the disk --------------------------------------------------------------------------------

test('list: Open Recent, the screenplays folder (and inside it), and the neighbours of known projects', async () => {
  const root = path.join(dir, 'list');
  const a = await project('list/A.stet'), b = await project('list/Sub/B.stet', 'b');
  await project('list/Sub/B Backups/B 2026-01-01 000000.stet');
  const away = await project('away/Far.stet'), neighbour = await project('away/Next.stet');
  const pr = await project('list/Prose.stet', 'p');
  const pdoc = newDocument(); pdoc.settings.mode = 'prose'; pdoc.blocks = [makeBlock('action', 'p')];
  await atomicWrite(pr, await encode(serialize(pdoc)));
  const s = service(root);
  s.settings.set({ recent: [{ path: away, name: 'Far', opened: 1 }, { path: path.join(dir, 'gone.stet'), name: 'gone', opened: 2 }] });
  const r = await s.list();
  const by = Object.fromEntries(r.projects.map((p) => [p.name, p]));
  assert.deepEqual(Object.keys(by).sort(), ['A', 'B', 'Far', 'Next', 'Prose', 'gone'], 'backups are never projects');
  assert.equal(by.gone.exists, false);
  assert.equal(by.Prose.mode, 'prose');
  assert.equal(by.A.mode, 'script');
  assert.equal(by.Far.recent, true);
  assert.ok(s.listed(a) && s.listed(b) && s.listed(neighbour));
  assert.equal(s.listed(path.join(dir, 'never.stet')), false, 'nothing unlisted can be changed from the window');
});

test('rename: the file, its backups and Open Recent follow; a taken name is refused', async () => {
  const root = path.join(dir, 'ren');
  const f = await project('ren/Old.stet', 'text');
  await createBackup(backupDirFor(f), 'Old', docJson('bk'));
  await project('ren/Taken.stet');
  const s = service(root);
  s.settings.set({ recent: [{ path: f, name: 'Old', opened: 1 }], lastEdited: f });
  await s.list();
  assert.match((await s.rename(f, 'Taken')).error, /already exists/);
  const r = await s.rename(f, 'New: One');
  assert.equal(r.ok, true);
  assert.equal(path.basename(r.path), 'New One.stet');
  assert.equal(s.settings.get().recent[0].path, r.path);
  assert.equal(s.settings.get().lastEdited, r.path);
  const bks = await listBackups(backupDirFor(r.path));
  assert.equal(bks.length, 1);
  assert.match(bks[0].name, /^New One /);
  assert.deepEqual(s.drive.calls.find((c) => c[0] === 'renamed'), ['renamed', f, r.path]);
});

test('move: to another folder on the disk with its backups; duplicate is a project of its own', async () => {
  const root = path.join(dir, 'mv');
  const f = await project('mv/Story.stet', 'story');
  await createBackup(backupDirFor(f), 'Story', docJson('bk'));
  const dest = path.join(dir, 'mv-dest');
  await fs.mkdir(dest, { recursive: true });
  const s = service(root);
  let st = P.addFolder(P.emptyState(), 'Shelf', null, 'shelf').state;
  st = P.placeProject(st, fileKey(f), 'shelf').state;
  s.store.replace(st);
  await s.list();
  const r = await s.move(f, dest);
  assert.equal(r.ok, true);
  assert.equal(r.path, path.join(dest, 'Story.stet'));
  await assert.rejects(fs.access(f));
  assert.equal((await listBackups(backupDirFor(r.path))).length, 1, 'the backups went with it');
  assert.equal(s.state.place[fileKey(r.path)], 'shelf', 'still in its folder');
  const d = await s.duplicate(r.path);
  assert.equal(path.basename(d.path), 'Story copy.stet');
  const [a, b] = await Promise.all([r.path, d.path].map(async (x) => JSON.parse(await decode(await fs.readFile(x)))));
  assert.notEqual(a.meta.id, b.meta.id, 'its own id: its own statistics and recovery');
  assert.equal(b.blocks[0].x, 'story');
  assert.equal(s.state.place[fileKey(d.path)], 'shelf');
  assert.equal(path.basename((await s.duplicate(r.path)).path), 'Story copy 2.stet');
});

test('move: into a folder that already has a backups folder by its name, the backups join it', async () => {
  const root = path.join(dir, 'mv2');
  const f = await project('mv2/Play.stet', 'play');
  const t0 = new Date(2026, 0, 1, 10, 0, 0), t1 = new Date(2026, 0, 2, 10, 0, 0);
  await createBackup(backupDirFor(f), 'Play', docJson('old'), t0);
  await createBackup(backupDirFor(f), 'Play', docJson('newer'), t1);
  const dest = path.join(dir, 'mv2-dest');
  await createBackup(backupDirFor(path.join(dest, 'Play.stet')), 'Play', docJson('there'), t0); // (same name: kept, ours left)
  const s = service(root);
  await s.list();
  const r = await s.move(f, dest);
  assert.equal(r.ok, true);
  const there = await listBackups(backupDirFor(r.path));
  assert.equal(there.length, 2, 'the one already there, and ours beside it');
  assert.equal(JSON.parse(await decode(await fs.readFile(there.find((b) => b.time === t0.getTime()).file))).blocks[0].x, 'there', 'never overwritten');
  assert.match(r.warning, /1 backup could not be moved/);
  assert.equal((await listBackups(backupDirFor(f))).length, 1, 'the one left behind is where it was');
  // Nothing in the way: the whole folder goes, and nothing is left behind.
  const a = path.join(dir, 'cb', 'A Backups'), b = path.join(dir, 'cb-to', 'A Backups');
  await createBackup(a, 'A', docJson('a'), t0);
  await fs.mkdir(path.dirname(b), { recursive: true });
  assert.equal(await carryBackups(a, b), 0);
  assert.equal((await listBackups(b)).length, 1);
  await assert.rejects(fs.access(a));
  assert.equal(await carryBackups(path.join(dir, 'none Backups'), b), 0, 'no backups: nothing to do');
});

test('moveItem: across drives (EXDEV) a checked copy, then the original removed', async () => {
  const f = await project('xdev/A.stet');
  const real = fs.rename;
  fs.rename = async () => { throw Object.assign(new Error('cross-device'), { code: 'EXDEV' }); };
  try {
    await moveItem(f, path.join(dir, 'xdev', 'B.stet'), { verify: check });
  } finally { fs.rename = real; }
  await assert.rejects(fs.access(f));
  check(await fs.readFile(path.join(dir, 'xdev', 'B.stet')));
});

test('take off the list, locate, the bin, and the sync choice written into the file', async () => {
  const root = path.join(dir, 'misc');
  const f = await project('misc/One.stet'), g2 = await project('misc/Two.stet');
  const s = service(root);
  await s.list();
  s.forget(f);
  assert.ok(!(await s.list()).projects.some((p) => p.path === f), 'off the list, though it is in the screenplays folder');
  await fs.access(f);
  s.remember(f);
  assert.ok((await s.list()).projects.some((p) => p.path === f), 'opening it puts it back');
  // A file moved away by hand, found again.
  const elsewhere = path.join(dir, 'misc-found', 'One.stet');
  await fs.mkdir(path.dirname(elsewhere), { recursive: true });
  await fs.rename(f, elsewhere);
  assert.match((await s.locate(f, path.join(dir, 'nope.txt'))).error, /not a STET/);
  assert.equal((await s.locate(f, elsewhere)).path, elsewhere);
  assert.ok(s.state.known[fileKey(elsewhere)]);
  // Left out, then synced again: the choice is in the file.
  assert.equal((await s.setSync(g2, false)).ok, true);
  assert.equal(JSON.parse(await decode(await fs.readFile(g2))).drive, false);
  assert.equal((await s.setSync(g2, true)).ok, true);
  assert.equal(JSON.parse(await decode(await fs.readFile(g2))).drive, undefined);
  assert.ok(s.drive.calls.some((c) => c[0] === 'saved' && c[1] === g2), 'sent at once');
  assert.equal((await s.toBin(g2)).ok, true);
  await assert.rejects(fs.access(g2));
});

// ---- Google Drive mirrors the folders --------------------------------------------------------------

test('Google Drive: a project filed in a folder moves to the same folder in Drive; renamed folders follow; Sync All', async () => {
  const root = path.join(dir, 'gd');
  const a = await project('gd/Alpha.stet', 'a'), b = await project('gd/Beta.stet', 'b');
  const out = await project('gd/Out.stet', 'o', { drive: false });
  const settings = memStore({ recent: [] }), store = memStore();
  let projects = null;
  const drive = new Drive({
    store: memStore(), tokenFile: path.join(dir, 'gd-token.bin'),
    secret: { available: () => true, encrypt: (t) => Buffer.from(t), decrypt: (x) => x.toString() },
    fetch: (url, opts) => fetch(url, opts), open: (url) => fetch(url).then((r) => r.text()),
    config: { clientId: 'test-client', clientSecret: '' }, write: atomicWrite, verify: check,
    dirOf: (f) => projects.dirOf(f), urls: g.urls, timing: { quiet: 20, maxWait: 100, poll: 1e9, focusGap: 0, backoff: 20, backoffMax: 80, signIn: 3000 },
  });
  projects = new Projects({ store, settings, drive, queue: new SaveQueue(), defaultDir: () => root, trash: (f) => fs.rm(f) });
  assert.equal((await drive.signIn()).ok, true);
  let r = await projects.list();
  assert.deepEqual(r.projects.map((p) => [p.name, p.sync]).sort(), [['Alpha', 'none'], ['Beta', 'none'], ['Out', 'out']]);
  const all = await projects.syncAll();
  assert.equal(all.sent, 3, 'the one left out too, its choice turned back on');
  r = await projects.list();
  assert.ok(r.projects.every((p) => p.sync === 'synced'));
  assert.equal(JSON.parse(await decode(await fs.readFile(out))).drive, undefined);
  // Filed in Scripts / Drafts: the same folders in Drive, inside STET.
  const top = projects.addFolder('Scripts').id, sub = projects.addFolder('Drafts', top).id;
  projects.place([a], sub);
  await drive.chain;
  const id = drive.link(a).id, file = g.files.get(id), parent = g.files.get(file.parents[0]);
  assert.equal(parent.name, 'Drafts');
  assert.equal(g.files.get(parent.parents[0]).name, 'Scripts');
  assert.equal(g.files.get(g.files.get(parent.parents[0]).parents[0]).name, 'STET');
  projects.renameFolder(sub, 'Second Drafts');
  await drive.chain;
  assert.equal(parent.name, 'Second Drafts');
  // Drive's list reaches into the folders: a project in one, gone from this computer, is "in Drive only".
  await fs.rm(a);
  r = await projects.list();
  assert.ok(r.projects.some((p) => p.where === 'drive' && p.name === 'Alpha'));
  // The folder deleted: its project back in Scripts, in Drive too.
  await fs.writeFile(a, await fs.readFile(b));
  projects.place([b], sub);
  await drive.chain;
  projects.removeFolder(sub);
  await drive.chain;
  assert.equal(g.files.get(g.files.get(drive.link(b).id).parents[0]).name, 'Scripts');
  drive.stop();
});
