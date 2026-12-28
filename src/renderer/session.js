// Document session: owns the open document's persistence state.
//
// Revision model: `rev` = editor revision + metadata revision. Both only grow,
// so rev is monotonic. A save carries the rev it serialised; the main process
// refuses to write a rev older than one already written, and `savedRev` only
// moves forward — a slow save can never mark newer edits as saved.

import { serialize, deserialize } from '../core/serialize.js';
import { newDocument } from '../core/model.js';
import { useSheet, sheetOf } from '../core/sheet.js';
import { stetName } from '../core/filename.js';

const api = window.stet;

/** Ask the main process, a call that fails outright answered like any other refusal: it is tried again
 *  and said in the status bar, never left as a save that seems to go on for ever. */
const ask = (channel, arg) => Promise.resolve(api.invoke(channel, arg)).catch((e) => ({ ok: false, error: e?.message || String(e) }));

export class Session {
  constructor({ editor, onState, onLoaded, appVersion }) {
    this.editor = editor;
    this.onState = onState;     // UI refresh for save status
    this.onLoaded = onLoaded;   // a new document was loaded
    this.appVersion = appVersion;
    this.doc = null;
    this.path = null;
    this.metaRev = 0;
    this.savedRev = 0;
    this.status = 'saved';      // saved | dirty | saving | error | conflict
    this.error = null;
    this.autosave = true;
    this.autosaveDelay = 1200;
    this.timer = 0;
    this.saving = null;
    this.held = null;           // holdWrites(): writes wait for this
    this.retryMs = 2000;
    this.lastBackupRev = -1;
    this.lastBackupAt = Date.now();
    this.recoveryRev = -1;
    this.ownsRecovery = false; // only clear recovery copies this session wrote or restored
    this.backupTimer = setInterval(() => this.maybeBackup(), 20000);
    this.quiet = false; // the performance probe: no autosave, recovery copy or backup of what it types
  }

  get rev() { return this.editor.rev + this.metaRev; }
  get dirty() { return this.rev !== this.savedRev; }
  get name() { return this.path ? stetName(this.path) : 'Untitled'; }
  ref() { return { path: this.path, id: this.doc.meta.id, dir: this.doc.settings.backup.dir }; }

  /** Load a document object into the editor. */
  load(doc, path, { dirty = false } = {}) {
    clearTimeout(this.timer);
    this.doc = doc;
    this.path = path;
    useSheet(sheetOf(doc)); // (a screenplay's page or a prose sheet: core/sheet.js)
    this.editor.reset(doc.blocks);
    this.editor.autoCapitalize = doc.settings.autoCapitalize;
    this.metaRev++; // (grows from one document to the next too: a file opened again is never "already saved")
    this.savedRev = dirty ? -1 : this.rev;
    this.lastBackupRev = dirty ? -1 : this.rev;
    this.lastBackupAt = Date.now();
    this.recoveryRev = -1;
    this.ownsRecovery = dirty;
    this.status = dirty ? 'dirty' : 'saved';
    this.error = null;
    this.onLoaded(this);
    this.emit();
    if (dirty) this.changed();
  }

  newUntitled() { this.load(newDocument(), null); }

  /** Mark a non-editor change (title page, settings, comment text). */
  touch() {
    this.metaRev++;
    this.changed();
  }

  /** Called after every document change. Debounces autosave / recovery. */
  changed() {
    if (!this.dirty || this.quiet) return;
    if (this.status !== 'saving' && this.status !== 'error' && this.status !== 'conflict') this.status = 'dirty';
    this.emit();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flushQuiet(), this.autosaveDelay);
  }

  emit() { if (this.onState) this.onState(this); }

  serialize() {
    this.doc.blocks = this.editor.blocks;
    this.doc.meta.modified = new Date().toISOString();
    return serialize(this.doc, this.appVersion);
  }

  /** Autosave tick: save to the file if possible, otherwise to recovery. */
  async flushQuiet() {
    if (!this.dirty || this.quiet) return;
    if (this.path && this.autosave && this.status !== 'conflict') {
      const r = await this.writeFile();
      if (!r.ok) await this.writeRecovery();
    } else {
      await this.writeRecovery();
    }
  }

  async writeRecovery() {
    const rev = this.rev, doc = this.doc;
    if (rev === this.recoveryRev) return;
    const json = this.serialize();
    this.ownsRecovery = true; // (from here on: a save that ends before the copy does still removes it)
    const r = await ask('recovery:write', { id: doc.meta.id, info: { path: this.path, name: this.name, rev }, json });
    if (r.ok && this.doc === doc && this.ownsRecovery) this.recoveryRev = rev; // (another document opened, or the copy removed, meanwhile: there is none)
  }

  /** Remove this document's recovery copy, if this session is responsible for it. */
  clearRecovery() {
    if (!this.ownsRecovery || !this.doc) return Promise.resolve();
    this.ownsRecovery = false;
    this.recoveryRev = -1;
    return api.invoke('recovery:clear', this.doc.meta.id);
  }

  /**
   * Run `work` (a rename, a version from Google Drive written over the file) with every write to
   * the file held until it is done: a save issued meanwhile would land on the old path, or over
   * what `work` just wrote. Edits made meanwhile are saved afterwards, to wherever the file is then.
   */
  async holdWrites(work) {
    clearTimeout(this.timer);
    while (this.held || this.saving) await (this.held || this.saving);
    const p = Promise.resolve().then(work);
    const held = this.held = p.then(() => {}, () => {});
    try { return await p; } finally {
      if (this.held === held) this.held = null;
      if (this.dirty) this.changed();
    }
  }

  async writeFile({ force = false } = {}) {
    // One write at a time, looked at again after each wait: several saves may have been waiting for the same one.
    while (this.held || this.saving) {
      if (this.held) { await this.held; continue; }
      // A save already under way covers this one only if it went to the same file (a Save As
      // meanwhile still has to write the new one).
      const to = this.savingTo;
      await this.saving;
      if (!this.dirty && to === this.path) return { ok: true };
    }
    const rev = this.rev, doc = this.doc;
    const json = this.serialize();
    this.status = 'saving';
    this.emit();
    const p = ask('doc:save', { path: this.path, rev, json, force, sync: this.doc.drive !== false }); // (sync: to Google Drive as well, unless left out)
    this.saving = p;
    this.savingTo = this.path;
    const r = await p;
    if (this.saving === p) this.saving = null;
    if (this.doc !== doc) return r; // (another document was opened meanwhile: its state is its own)
    if (r.ok) {
      if (rev > this.savedRev) this.savedRev = rev;
      this.error = null;
      this.retryMs = 2000;
      this.status = this.dirty ? 'dirty' : 'saved';
      if (!this.dirty) this.clearRecovery();
      else this.changed();
    } else if (r.conflict) {
      this.status = 'conflict';
      this.error = r.error;
    } else {
      this.status = 'error';
      this.error = r.error || 'Unknown error';
      // Keep trying in the background; the recovery copy covers us meanwhile.
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.flushQuiet(), this.retryMs);
      this.retryMs = Math.min(60000, this.retryMs * 2);
    }
    this.emit();
    return r;
  }

  /** Explicit save to a known path. */
  async saveTo(path, { force = false } = {}) {
    const prev = this.path, doc = this.doc;
    this.path = path;
    if (prev !== path) { this.savedRev = -1; if (prev) ask('doc:forget', prev); }
    const r = await this.writeFile({ force });
    if (this.doc !== doc) return r; // (another document opened meanwhile: this path is not its own)
    if (r.ok) {
      if (prev !== path) this.lastBackupRev = -1;
    } else if (prev !== path && !r.conflict) {
      this.path = prev;
    }
    return r;
  }

  /** Make sure everything is on disk (before close / switching documents). */
  async flushAll() {
    clearTimeout(this.timer);
    while (this.saving) await this.saving;
    if (!this.dirty) return true;
    if (this.path) {
      const r = await this.writeFile();
      if (r.ok) return true;
    }
    await this.writeRecovery();
    return false;
  }

  // ---- backups -------------------------------------------------------------------

  async maybeBackup(force = false) {
    if (!this.doc || this.quiet) return;
    const b = this.doc.settings.backup;
    if (!b.enabled && !force) return;
    const rev = this.rev;
    if (rev === this.lastBackupRev && !force) return;
    if (!force && Date.now() - this.lastBackupAt < b.intervalMin * 60000) return;
    if (!this.path && this.editor.blocks.length === 1 && !this.editor.blocks[0].text) return; // nothing to protect
    const json = this.serialize(), doc = this.doc, ref = this.ref();
    const r = await ask('backup:create', { ...ref, json });
    if (r.ok) {
      if (this.doc === doc) { this.lastBackupRev = rev; this.lastBackupAt = Date.now(); }
      ask('backup:prune', { ...ref, retentionDays: b.retentionDays });
    }
    return r;
  }

  // ---- opening -------------------------------------------------------------------

  /** Read and parse a file. Returns { ok, doc, warnings } or { ok:false, error }. */
  static async readFile(path, channel = 'doc:read') {
    const r = await api.invoke(channel, path);
    if (!r.ok) return r;
    try {
      const { doc, warnings, migratedFrom } = deserialize(r.json);
      return { ok: true, doc, warnings, migratedFrom, mtimeMs: r.mtimeMs, raw: r.json };
    } catch (e) {
      return { ok: false, error: e.message, code: e.code };
    }
  }
}
