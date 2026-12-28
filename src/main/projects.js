// File > Project Manager, on the disk: every project STET knows on this computer and in the writer's
// Google Drive, and the work done on them (rename, move, duplicate, find again, take off the list, move
// to the bin, sync). Whatever happens to a project happens everywhere it is known: its file and its
// backups on the disk, Open Recent, the screenplay reopened at launch, the save queue, and its copy in
// Google Drive (renamed, moved to the matching folder). The folders are STET's own (core/projects.js).
//
// Where projects are found: Open Recent, every project opened or saved since (kept in projects.json),
// the ones Google Drive knows on this computer, everything in the screenplays folder and the folders
// inside it, and the other screenplays in the folders those projects are in.

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { decode, encode, check } from './container.js';
import { atomicWrite, backupDirFor, listBackups, docBase, exists } from './files.js';
import { fileKey } from './drive.js';
import * as P from '../core/projects.js';

const SCAN_DEPTH = 3;      // how deep into the screenplays folder
const SCAN_MAX = 2000;     // and at most this many files looked at in all
const GONE = 'The file no longer exists.';
const isStet = (f) => typeof f === 'string' && /\.stet$/i.test(f);
const skipDir = (name) => name.startsWith('.') || / Backups$/i.test(name) || name === 'node_modules';

/** A project only in Google Drive, as the list shows it (`f`: what Drive last said of it). */
const driveRow = (id, f, s) => ({ key: 'drive:' + id, driveId: id, name: f.name, where: 'drive', exists: false, created: f.created || 0, modified: f.modified || 0, folder: f.folder && s.folders[f.folder] ? f.folder : null, sync: 'cloud' });

export class Projects {
  /**
   * store: a JsonStore for projects.json; settings: the settings JsonStore (recent, lastEdited);
   * drive: main/drive.js; queue: the SaveQueue; defaultDir(): the screenplays folder;
   * trash(file): to the system's bin; current(): the path open in the window (or null).
   */
  constructor({ store, settings, drive, queue, defaultDir, trash, current = () => null, platform = process.platform, recoveryDir = null }) {
    Object.assign(this, { store, settings, drive, queue, defaultDir, trash, current, platform, recoveryDir });
    this.cache = new Map(); // key -> { mtimeMs, size, info }: what a file says about itself, read once per change
    this.seen = new Set();  // the keys the last list showed: only these can be changed from the window
    this.remote = new Map(); // Drive id -> { name, folder, created, modified }: the projects only in Drive, as Drive last listed them
  }

  key(file) { return fileKey(file, this.platform); }
  get state() { return P.cleanState(this.store.get()); }
  commit(s) { this.store.replace(s); }

  /** A project opened or saved: on the list from now on (back on it, if it had been taken off). */
  remember(file) {
    if (!isStet(file)) return;
    const s = this.state, t = P.remember(s, this.key(file), file);
    if (t !== s) this.commit(t);
  }

  /** The folders a project is filed in, from the top (Google Drive mirrors them). */
  dirOf(file) { const s = this.state; return P.chainOf(s, s.place[this.key(file)]); }

  // ---- finding them ------------------------------------------------------------------------

  /** Every project file STET can name: [path], one per file, none taken off the list. */
  async scan() {
    const s = this.state, found = new Map();
    const add = (f) => { if (isStet(f) && !s.hidden[this.key(f)] && !found.has(this.key(f))) found.set(this.key(f), f); };
    for (const r of this.settings.get().recent || []) add(r.path);
    for (const f of Object.values(s.known)) add(f);
    for (const l of Object.values(this.drive.data().links || {})) add(l.path);
    let budget = SCAN_MAX;
    const walk = async (dir, depth) => {
      let ents;
      try { ents = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const e of ents) {
        if (budget-- <= 0) return;
        if (e.isFile() && isStet(e.name)) add(path.join(dir, e.name));
        else if (e.isDirectory() && depth > 0 && !skipDir(e.name)) await walk(path.join(dir, e.name), depth - 1);
      }
    };
    await walk(this.defaultDir(), SCAN_DEPTH);
    // The neighbours of the projects known so far (not the folders inside theirs).
    const dirs = new Set([...found.values()].map((f) => path.dirname(f)));
    dirs.delete(this.defaultDir());
    for (const d of dirs) if (!this.recoveryDir || !d.startsWith(this.recoveryDir)) await walk(d, 0);
    return [...found.values()];
  }

  /** What a project's file says about itself: { mode, leftOut, title, backupDir } (or { damaged }). */
  async info(file, st) {
    const k = this.key(file), c = this.cache.get(k);
    if (c && c.mtimeMs === st.mtimeMs && c.size === st.size) return c.info;
    let info;
    try {
      const p = JSON.parse(await decode(await fs.readFile(file)));
      const made = Date.parse(p.meta?.created);
      info = { created: Number.isFinite(made) ? made : 0, mode: p.settings?.mode === 'prose' ? 'prose' : 'script', leftOut: p.drive === false, title: String(p.titlePage?.title || '').trim().slice(0, 120), backupDir: typeof p.settings?.backup?.dir === 'string' && p.settings.backup.dir ? p.settings.backup.dir : null };
    } catch { info = { damaged: true, backupDir: null }; }
    this.cache.set(k, { mtimeMs: st.mtimeMs, size: st.size, info });
    return info;
  }

  /** The backups folder a project's file names (null: beside it, or no file there to say). */
  async backupDirIn(file) {
    const st = await fs.stat(file).catch(() => null);
    return st ? (await this.info(file, st)).backupDir : null;
  }

  /** Everything the Project Manager shows. `remote`: Google Drive asked for the ones only there too. */
  async list({ remote = true } = {}) {
    // Google Drive first (it can take seconds): what is on this computer is then read as it is now, not as
    // it was when Drive was asked, so a rename made meanwhile is never shown undone.
    const account = await this.drive.status();
    const there = remote && account.signedIn ? await this.drive.list() : null;
    const s = this.state, files = await this.scan();
    const recent = new Map((this.settings.get().recent || []).map((r) => [this.key(r.path), r]));
    const projects = await Promise.all(files.map(async (f) => {
      const k = this.key(f), st = await fs.stat(f).catch(() => null), exists = !!st && st.isFile();
      const inf = exists ? await this.info(f, st) : {};
      const backups = exists ? (await listBackups(backupDirFor(f, inf.backupDir))).length : 0;
      return {
        key: k, path: f, name: docBase(f), dir: path.dirname(f), exists, where: 'here',
        // (made: as the file itself says, which a copy keeps; else when the system made the file)
        created: exists ? inf.created || st.birthtimeMs || 0 : 0, modified: exists ? st.mtimeMs : recent.get(k)?.opened || 0, size: exists ? st.size : 0, opened: recent.get(k)?.opened || 0, recent: recent.has(k),
        mode: inf.mode || null, title: inf.title || '', damaged: !!inf.damaged, leftOut: !!inf.leftOut, backups,
        folder: s.place[k] || null, sync: exists ? this.drive.syncOf(f, inf.leftOut) : 'off',
      };
    }));
    this.seen = new Set(projects.map((p) => p.key));
    if (!account.signedIn) this.remote.clear();
    if (there?.ok) {
      const here = new Set(projects.filter((p) => p.exists).map((p) => p.key));
      this.remote.clear();
      for (const f of there.files) {
        if (f.path && (here.has(this.key(f.path)) || s.hidden[this.key(f.path)])) continue; // (one taken off the list here is off it in Drive too)
        this.remote.set(f.id, { name: f.name, folder: f.dir, created: Date.parse(f.created) || 0, modified: Date.parse(f.modified) || 0 });
      }
    }
    // The ones only in Drive, as Drive last said (now, or before it stopped answering).
    for (const [id, f] of this.remote) if (!s.hidden['drive:' + id]) projects.push(driveRow(id, f, s));
    for (const p of projects) this.seen.add(p.key);
    const driveError = there && !there.ok ? there.error : null;
    return { projects, folders: P.folderList(s), counts: P.counts(s, projects), pins: s.pins, sort: s.sort, widths: P.widthsOf(s), drive: account, driveError, defaultDir: this.defaultDir(), current: this.current() };
  }

  /** Where a project's backups are kept (beside it, or in the folder its settings name). */
  async backupsOf(file) {
    return backupDirFor(file, await this.backupDirIn(file));
  }

  /** A path the window names: one the last list showed (nothing else can be renamed, moved or binned from it). */
  listed(file) { return isStet(file) && this.seen.has(this.key(file)); }

  // ---- what follows a project to a new path ---------------------------------------------------

  /** Project `from` is now at `to`: Open Recent, the one reopened at launch, the save queue, its folder,
   *  Google Drive's link (the same file in Drive, renamed at its next upload) all follow. */
  async moved(from, to) {
    this.queue.forget(from);
    const st = await fs.stat(to).catch(() => null);
    if (st) this.queue.known(to, st.mtimeMs);
    this.drive.renamed(from, to);
    const s = this.settings.get();
    const old = this.key(from), now = this.key(to);
    // (a file found again that Open Recent has already, under its new place: one entry, not two)
    const list = s.recent || [], twice = now !== old && list.some((r) => this.key(r.path) === old);
    const recent = list.filter((r) => !(twice && this.key(r.path) === now)).map((r) => (this.key(r.path) === old ? { ...r, path: to, name: docBase(to) } : r));
    this.settings.set({ recent, ...(s.lastEdited && this.key(s.lastEdited) === this.key(from) ? { lastEdited: to } : {}) });
    this.commit(P.retarget(this.state, this.key(from), this.key(to), to));
    this.cache.delete(this.key(from));
    this.seen.add(this.key(to));
  }

  dropRecent(file) {
    const s = this.settings.get();
    this.settings.set({ recent: (s.recent || []).filter((r) => this.key(r.path) !== this.key(file)) });
  }

  // ---- the work ---------------------------------------------------------------------------------

  /** Rename on the disk: the file, its backups folder and the backups in it (they carry its name). */
  async rename(file, name, backupDir) {
    const clean = P.cleanName(name);
    if (!clean) return { ok: false, error: 'Invalid name.' };
    const target = path.join(path.dirname(file), clean + '.stet');
    if (target === file) return { ok: true, path: file };
    // Only the capitals changed: on Windows and macOS that is the same file, which is not "taken".
    const sameFile = this.platform !== 'linux' && target.toLowerCase() === file.toLowerCase();
    if (!sameFile && await exists(target)) return { ok: false, error: 'A file with that name already exists.' };
    if (backupDir === undefined) backupDir = await this.backupDirIn(file);
    try {
      await fs.rename(file, target);
      const oldB = backupDirFor(file, backupDir), newB = backupDirFor(target, backupDir);
      if (!(await exists(newB)) && await fs.rename(oldB, newB).then(() => true, () => false)) {
        // Backup files carry the document name; rename them so they stay associated.
        for (const bk of await listBackups(newB)) {
          const nn = bk.name.replace(docBase(file), () => clean); // (a "$" in the name is just a "$")
          if (nn !== bk.name) await fs.rename(bk.file, path.join(newB, nn)).catch(() => {});
        }
      }
      await this.moved(file, target);
      return { ok: true, path: target };
    } catch (e) {
      return { ok: false, error: e.code === 'ENOENT' ? GONE : e.message };
    }
  }

  /** Move to another folder on the disk, its backups with it (when they are kept beside it). */
  async move(file, dir) {
    const target = path.join(dir, path.basename(file));
    if (this.key(target) === this.key(file)) return { ok: true, path: file, same: true };
    if (await exists(target)) return { ok: false, error: `That folder already has a file named “${path.basename(file)}”.` };
    const backupDir = await this.backupDirIn(file);
    try {
      await moveItem(file, target, { verify: check });
      // Backups in the default place (beside it) go with it; in a folder of the writer's choosing they stay.
      const left = backupDir ? 0 : await carryBackups(backupDirFor(file), backupDirFor(target));
      await this.moved(file, target);
      return { ok: true, path: target, ...(left ? { warning: `Moved. ${left} backup${left === 1 ? '' : 's'} could not be moved and ${left === 1 ? 'is' : 'are'} still in ${backupDirFor(file)}.` } : {}) };
    } catch (e) {
      return { ok: false, error: e.code === 'ENOENT' ? GONE : e.code === 'EACCES' || e.code === 'EPERM' ? 'STET may not write in that folder.' : e.message };
    }
  }

  /** A copy beside it ("Name copy"), a project of its own (its own id, so its own statistics and recovery). */
  async duplicate(file) {
    try {
      const p = JSON.parse(await decode(await fs.readFile(file)));
      const now = new Date().toISOString();
      p.meta = { ...(p.meta || {}), id: crypto.randomUUID(), created: now, modified: now };
      const dir = path.dirname(file), names = new Set((await fs.readdir(dir)).map((n) => n.replace(/\.stet$/i, '')));
      const target = path.join(dir, P.uniqueName(names, `${docBase(file)} copy`) + '.stet');
      await atomicWrite(target, await encode(JSON.stringify(p)));
      this.remember(target);
      const s = this.state, folder = s.place[this.key(file)];
      if (folder) this.commit(P.placeProject(s, this.key(target), folder).state);
      this.seen.add(this.key(target));
      return { ok: true, path: target };
    } catch (e) { return { ok: false, error: e.message }; }
  }

  /** A missing project found again at `found` (the writer picked it): everything follows it there. */
  async locate(file, found) {
    if (!isStet(found)) return { ok: false, error: 'That is not a STET file.' };
    try { check(await fs.readFile(found)); } catch { return { ok: false, error: 'That file is not a STET screenplay, or it is damaged.' }; }
    await this.moved(file, found);
    return { ok: true, path: found };
  }

  /** Off the Project Manager and Open Recent; the file is kept. */
  forget(file) {
    this.dropRecent(file);
    this.commit(P.hide(this.state, this.key(file)));
    this.seen.delete(this.key(file));
    return { ok: true };
  }

  /** To the system's bin (never a permanent delete), then off every list. */
  async toBin(file) {
    try { if (!(await fs.stat(file)).isFile()) throw Object.assign(new Error('not a file'), { code: 'ENOENT' }); } catch (e) {
      if (e.code !== 'ENOENT') return { ok: false, error: e.message };
      this.forget(file);
      return { ok: false, missing: true, error: 'The file no longer exists, so there is nothing to move to the bin. It has been taken off the list.' };
    }
    try { await this.trash(file); } catch (e) { return { ok: false, error: `Could not move it to the bin: ${e.message}` }; }
    this.queue.forget(file);
    this.forget(file);
    return { ok: true };
  }

  /** A project not open in the window synced or left out: the choice written into its file (where it
   *  travels with it, as File > Stop Syncing does), and its copy sent now when turned on. */
  async setSync(file, on) {
    const r = await this.writeFlag(file, on);
    if (!r.ok) return r;
    if (on) { this.drive.saved(file); await this.drive.flush(this.key(file)); } else this.drive.forgetJob(file);
    return { ok: true };
  }

  async writeFlag(file, on) {
    try {
      const p = JSON.parse(await decode(await fs.readFile(file)));
      if ((p.drive !== false) === on) return { ok: true };
      if (on) delete p.drive; else p.drive = false;
      await atomicWrite(file, await encode(JSON.stringify(p)));
      this.cache.delete(this.key(file));
      return { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
  }

  /** Every project on this computer that isn't in Google Drive (or whose last try failed) sent now, the
   *  ones left out included (their choice turned back on). The one open in the window is the window's:
   *  `current` says whether it needs turning on there. */
  async syncAll() {
    if (!(await this.drive.status()).signedIn) return { ok: false, error: 'Google Drive is not connected.' };
    const { projects } = await this.list({ remote: false });
    const open = this.current() && this.key(this.current());
    let sent = 0, current = false;
    const failed = [];
    for (const p of projects) {
      if (!p.exists || p.damaged || !['none', 'out', 'error', 'offline'].includes(p.sync)) continue;
      if (p.key === open) { current = p.sync === 'out'; if (!current) this.drive.saved(p.path); continue; }
      if (p.sync === 'out') { const r = await this.writeFlag(p.path, true); if (!r.ok) { failed.push(p.name); continue; } }
      this.drive.saved(p.path);
      sent++;
    }
    await this.drive.flushAll();
    return { ok: true, sent, current, failed };
  }

  // ---- folders ---------------------------------------------------------------------------------

  /** The synced projects filed in folder `id` or inside it, re-placed in Google Drive. */
  replace(ids) {
    const s = this.state;
    for (const [k, fid] of Object.entries(s.place)) if (ids.has(fid) && s.known[k]) this.drive.place(s.known[k]);
  }

  /** The outcome of a change to the state (core/projects.js: { state } or { error }), kept when it worked. */
  apply(r) {
    if (r.error) return { ok: false, error: r.error };
    this.commit(r.state);
    return { ok: true };
  }

  addFolder(name, parent = null) {
    const r = P.addFolder(this.state, name, parent);
    return { ...this.apply(r), id: r.id };
  }

  renameFolder(id, name) {
    const r = P.renameFolder(this.state, id, name), done = this.apply(r);
    if (done.ok) this.drive.renameDir(id, r.state.folders[id].name);
    return done;
  }

  moveFolder(id, parent = null) {
    const r = P.moveFolder(this.state, id, parent), done = this.apply(r);
    if (!done.ok) return done;
    this.replace(P.within(r.state, id));
    // (its folder in Drive moves too, with the ones only there inside it, even when nothing here is filed in it)
    if ((this.drive.data().dirs || {})[id]) this.drive.remote(() => this.drive.dirId(P.chainOf(r.state, id)));
    return done;
  }

  removeFolder(id) {
    const s = this.state, r = P.removeFolder(s, id);
    this.commit(r.state);
    for (const k of r.moved) if (s.known[k]) this.drive.place(s.known[k]);
    // (the folders it held moved up a level: so do their copies in Drive, as their projects are placed)
    const up = new Set();
    for (const [fid, f] of Object.entries(s.folders)) if (f.parent === id) for (const x of P.within(r.state, fid)) up.add(x);
    this.replace(up);
    // The ones only in Drive that were in it: up a level there too.
    const parent = s.folders[id]?.parent || null;
    for (const [did, f] of this.remote) if (f.folder === id) { f.folder = parent; this.drive.moveRemote(did, P.chainOf(r.state, parent)); }
    const dirs = this.drive.data().dirs || {};
    for (const [fid, f] of Object.entries(s.folders)) if (f.parent === id && dirs[fid]) this.drive.remote(() => this.drive.dirId(P.chainOf(r.state, fid)));
    return { ok: true };
  }

  /** Projects (by path) filed in `folder` (null: none). */
  place(files, folder = null) {
    let s = this.state;
    for (const f of files) {
      if (!this.listed(f)) continue;
      const r = P.placeProject(P.remember(s, this.key(f), f), this.key(f), folder);
      if (r.error) return { ok: false, error: r.error };
      s = r.state;
    }
    this.commit(s);
    for (const f of files) if (this.listed(f)) this.drive.place(f);
    return { ok: true };
  }

  // ---- order: pins, the sort, the columns' widths --------------------------------------------

  /** Project `key` pinned to the top of `view` ('all' or a folder id), or unpinned. */
  pin(key, view, on) {
    if (!this.seen.has(key)) return { ok: false, error: 'That project is not on the list any more.' };
    return this.apply(P.pin(this.state, view, key, on));
  }

  sort(by, reverse) { return this.apply(P.setSort(this.state, by, reverse)); }

  /** A column as wide as the writer dragged it (null: its own width again). */
  width(col, px) { return this.apply(P.setWidth(this.state, col, px)); }

  // ---- a project only in Google Drive ------------------------------------------------------------

  /** The work on one only in Drive (`id`): rename, trash (Drive's bin), place (in a folder), copy, forget
   *  (off the list), download (to this computer, where it keeps its folder and pins). */
  async inDrive(action, id, arg) {
    const f = this.remote.get(id), key = 'drive:' + id;
    if (action === 'download') return this.download(id);
    if (!f) return { ok: false, error: 'That project is not on the list any more.' };
    const s = this.state;
    if (action === 'rename') {
      const name = P.cleanName(arg);
      if (!name) return { ok: false, error: 'Invalid name.' };
      const r = await this.drive.renameRemote(id, name);
      if (r.ok) f.name = name;
      return r;
    }
    if (action === 'trash') {
      const r = await this.drive.trashRemote(id);
      if (r.ok) { this.remote.delete(id); this.commit(P.hide(s, key)); this.seen.delete(key); }
      return r;
    }
    if (action === 'place') {
      const folder = typeof arg === 'string' && s.folders[arg] ? arg : null;
      if (arg && !folder) return { ok: false, error: 'That folder is no longer there.' };
      const r = await this.drive.moveRemote(id, P.chainOf(s, folder));
      if (r.ok) f.folder = folder;
      return r;
    }
    if (action === 'copy') {
      const taken = [...this.remote.values()].map((x) => x.name);
      const r = await this.drive.copyRemote(id, P.uniqueName(taken, `${f.name} copy`));
      return r.ok ? { ok: true, refresh: true } : r;
    }
    if (action === 'show') { // (the Drive folder it is in, for main.js to open)
      const d = this.drive.data(), dir = (f.folder && (d.dirs || {})[f.folder]) || d.folderId;
      return dir ? { ok: true, url: this.drive.urls.folder + dir } : { ok: false, error: 'Google Drive is not connected.' };
    }
    if (action === 'forget') { this.remote.delete(id); this.commit(P.hide(s, key)); this.seen.delete(key); return { ok: true }; }
    return { ok: false, error: 'Unknown action.' };
  }

  /** A screenplay from Drive to this computer (Open from Google Drive, or the Project Manager): it keeps
   *  the folder it was in there and its pins. */
  async download(id) {
    const f = this.remote.get(id), key = 'drive:' + id;
    const r = await this.drive.download(id, this.defaultDir());
    if (!r.ok) return r;
    const k = this.key(r.path);
    let t = P.retarget(P.remember(this.state, k, r.path), key, k, r.path);
    if (f?.folder && t.folders[f.folder] && !t.place[k]) t = P.placeProject(t, k, f.folder).state;
    this.commit(t);
    this.remote.delete(id);
    this.seen.add(k);
    return r;
  }
}

/** A project's backups folder `from` moved to `to`: the whole folder when `to` isn't there yet, otherwise
 *  each backup into it (one already there by that name is kept, the moved one beside it skipped) and the
 *  old folder removed once empty. Resolves with how many backups were left behind. */
export async function carryBackups(from, to) {
  if (!(await exists(from))) return 0;
  if (!(await exists(to))) { try { await moveItem(from, to); return 0; } catch { /* each file instead */ } }
  await fs.mkdir(to, { recursive: true }).catch(() => {});
  let left = 0;
  for (const bk of await listBackups(from)) {
    const dest = path.join(to, bk.name);
    if (await exists(dest)) { left++; continue; }
    await moveItem(bk.file, dest).catch(() => { left++; });
  }
  await fs.rmdir(from).catch(() => {}); // (only when nothing is left in it)
  return left;
}

/** Rename `from` to `to`; across drives (EXDEV), a copy (checked, for a file) and then the original removed. */
export async function moveItem(from, to, { verify = null } = {}) {
  try { await fs.rename(from, to); return; } catch (e) { if (e.code !== 'EXDEV') throw e; }
  const st = await fs.stat(from);
  if (st.isDirectory()) {
    await fs.cp(from, to, { recursive: true, errorOnExist: true, force: false });
    await fs.rm(from, { recursive: true, force: true });
    return;
  }
  await fs.copyFile(from, to, fs.constants?.COPYFILE_EXCL ?? 1);
  try { if (verify) verify(await fs.readFile(to)); } catch (e) { await fs.rm(to, { force: true }); throw e; }
  await fs.rm(from, { force: true });
}
