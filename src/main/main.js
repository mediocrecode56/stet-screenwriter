// Electron main process: window, app protocol, and all disk I/O on behalf of
// the renderer (which is sandboxed and never touches the filesystem).

import { app, BrowserWindow, ipcMain, dialog, protocol, net, nativeTheme, shell, screen, Menu, powerMonitor, safeStorage, systemPreferences } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { JsonStore } from './store.js';
import { StatsStore } from './statsstore.js';
import { effectiveTheme, DEFAULT_SCHEDULE } from '../core/schedule.js';
import { ClaudeService } from './claude.js';
import {
  SaveQueue, Recovery, readDocument, isValidDocument, atomicWrite, cleanTemps, exists,
  backupDirFor, createBackup, listBackups, pruneBackups, deleteBackup, docBase, folderFrom, folderThere,
} from './files.js';
import { inReach } from './bounds.js';
import { Updater, installKind, cleanupPortable, UpdateError, urlFor } from './update.js';
import { Drive, URLS as DRIVE_URLS, TIMING as DRIVE_TIMING } from './drive.js';
import { GOOGLE_DESKTOP } from './drive-config.js';
import { Projects } from './projects.js';
import { check as checkContainer } from './container.js';
import { patchRoot, confirmLaunch, cleanupPatches } from './patch.js';
import { linkFiles } from './assoc.js';
import { zipEntries, ZipError } from './zip.js';
import { DOCX_PARTS } from '../core/docx.js';
import { printerPage } from '../core/printhtml.js';
import { serifFonts } from './fonts.js';
import { SpellService, findDictionaries, pickDictionary, dictionaryDirs } from './spell.js';
import { installDictionary, localeCode } from './dictinstall.js';
import { languageName } from '../core/spell.js';
import { setDayOffset, getDayOffset } from '../core/stats.js';
import { followSystemClock, systemUtcOffset } from './osclock.js';

// STET_STARTUP_TRACE=1: when each step of starting is reached, in ms since the process began (docs/PERFORMANCE.md, "Startup").
const STARTUP_TRACE = !!process.env.STET_STARTUP_TRACE;
const trace = STARTUP_TRACE ? (what) => process.stderr.write(`[startup] ${performance.now().toFixed(1)} ms main: ${what}\n`) : () => {};
trace('main.js loaded');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = path.join(ROOT, 'src');
const pkg = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));

const argv = process.argv.slice(1);
const flag = (name) => argv.find((a) => a === name || a.startsWith(name + '='));
const flagValue = (name) => { const f = flag(name); return f && f.includes('=') ? f.slice(name.length + 1) : null; };
const PERF = !!flag('--perf-probe');
const SHOT = flagValue('--screenshot');
const SAMPLE = !!flag('--sample');
const E2E = !!flag('--e2e');
const RUN = flagValue('--run'); // dev: run a command after startup (used for screenshots)
if (process.env.STET_USER_DATA) app.setPath('userData', path.resolve(process.env.STET_USER_DATA));
protocol.registerSchemesAsPrivileged([{ scheme: 'stet', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

// Memory (docs/PERFORMANCE.md, "Memory"): the network service runs inside this process instead of
// a process of its own. STET fetches little (an update, a dictionary, its own files), and a process
// costs about 7 MB just to exist (about 5 MB saved in all: the window takes a little more).
app.commandLine.appendSwitch('enable-features', 'NetworkServiceInProcess2');

const second = !PERF && !SHOT && !E2E && !app.requestSingleInstanceLock();
if (second) app.quit();
// The system's clock (osclock.js) is asked now, while Electron starts up, not after: on a PC whose
// antivirus looks at every program started, that one reg.exe could hold the window back. (Not by a
// second launch, which only hands its file to the first.)
const firstClock = second ? null : systemUtcOffset();

let win = null;
let revealWin = () => {}; // shows the window (createWindow); the renderer asks once it has started
let allowClose = false;
let closeAsked = 0;
let settings, stats, recovery, claude, updater, drive, projects;
const queue = new SaveQueue();
const spell = new SpellService();

const defaultDir = () => path.join(app.getPath('documents'), 'STET');
/** The screenplays folder: the writer's (Preferences), or Documents/STET. */
const homeDir = () => folderFrom(settings.get().defaultDir, defaultDir());
/** Where a new document starts: the folder the last one was saved in, while it is there, or the screenplays folder. */
async function newDir() {
  const last = settings.get().lastNewDir;
  return last && await folderThere(last) ? last : homeDir();
}

/** Something for the window to hear about, while there is one. */
function send(channel, payload) { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); }

// A development run or a test may stand in another server for Google's or GitHub's; a released STET never.
const standIn = (name) => ((E2E || !app.isPackaged) && process.env[name]) || undefined;

const THEME_BAR = {
  dark: { color: '#161616', symbolColor: '#f0f0ed', bg: '#0f0f0f' },
  light: { color: '#e9e9e6', symbolColor: '#000000', bg: '#d9d9d5' },
};

function resolvedTheme() {
  return effectiveTheme(settings.get(), new Date(), nativeTheme.shouldUseDarkColors);
}

function fileArg(args) {
  return args.find((a) => /\.(stet|fdx|docx)$/i.test(a) && !a.startsWith('--'));
}

/** A window on screen but transparent comes up in a short fade (at once, where animations are off). */
function appear(w) {
  w.setIgnoreMouseEvents(false);
  const steps = systemPreferences.getAnimationSettings().prefersReducedMotion ? 1 : 8;
  let i = 0;
  const step = () => { if (w.isDestroyed()) return; w.setOpacity(++i / steps); if (i < steps) setTimeout(step, 15); };
  step();
}

function createWindow() {
  const s = settings.get();
  const theme = resolvedTheme();
  const b = s.window || {};
  // (where it was, unless that screen is no longer connected: then the system places it)
  const at = inReach(b, screen.getAllDisplays().map((d) => d.workArea)) ? { x: b.x, y: b.y } : {};
  win = new BrowserWindow({
    width: b.width || 1280, height: b.height || 860, ...at,
    minWidth: 720, minHeight: 480,
    icon: path.join(ROOT, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    show: false,
    backgroundColor: THEME_BAR[theme].bg,
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: 12, y: 8 }, // a Mac's window buttons, centred in the top bar (style.css leaves them room)
    titleBarOverlay: process.platform === 'darwin' ? true : { color: THEME_BAR[theme].color, symbolColor: THEME_BAR[theme].symbolColor, height: 30 },
    webPreferences: {
      preload: path.join(SRC, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: process.platform === 'darwin', // a Mac's own checker (spelling.js); elsewhere the installed dictionaries, checked in a worker
      backgroundThrottling: false,
    },
  });
  win.loadURL('stet://app/renderer/index.html');
  // Started as a patch (src/main/boot.js): it works, so it is kept.
  if (process.env.STET_PATCH) win.webContents.once('did-finish-load', () => confirmLaunch(process.env.STET_PATCH).catch(() => {}));
  // Shown only once STET has started (app:ready): its theme, panels, toolbar and screenplay all in
  // place and painted, so it appears in one go, with nothing sliding in, swapping or jumping after.
  // (Should that never come, it is shown a little after the first paint anyway.)
  // On Windows a maximized window is maximized at once, while nobody can see it: wholly transparent, and
  // clicks go through it. Windows plays its opening animation of a maximized window without a title bar
  // of its own stretched, and at the end everything in it drops 13 px into place in one frame. That is
  // over by the time STET has started, and the page is laid out at its real size from the beginning.
  const unseen = process.platform === 'win32' && !!b.maximized && !SHOT && !flag('--hidden');
  if (unseen) { win.setOpacity(0); win.setIgnoreMouseEvents(true); win.maximize(); setTimeout(() => revealWin(), 10000); } // (never left unseen, whatever happens)
  let shown = false;
  revealWin = () => {
    if (shown || !win || win.isDestroyed() || SHOT || flag('--hidden')) return;
    shown = true;
    if (unseen) appear(win);
    else if (b.maximized) win.maximize();
    // (app tests run side by side: one shown without taking the focus never takes it from another's test)
    else if (E2E && process.env.STET_E2E_BACKGROUND) win.showInactive();
    else win.show();
  };
  win.once('ready-to-show', () => setTimeout(revealWin, 2500));
  for (const [ev, on] of [['enter-full-screen', true], ['leave-full-screen', false]]) win.on(ev, () => send('app:fullscreen', on));
  win.on('focus', () => drive?.focused());
  win.on('close', (e) => {
    saveBounds();
    if (allowClose) return;
    e.preventDefault();
    // If the renderer doesn't answer (hung), a second close request within 4s forces it.
    if (closeAsked && Date.now() - closeAsked > 4000) { allowClose = true; win.close(); return; }
    closeAsked = Date.now();
    send('app:before-close');
  });
  win.on('closed', () => { win = null; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('render-process-gone', (_e, d) => { console.error('renderer gone', d); removeProbeDir(); });
  if (SHOT || PERF || process.env.STET_DEBUG) {
    win.webContents.on('console-message', (e) => console.log(`[renderer:${e.level}] ${e.message} (${e.sourceId}:${e.lineNumber})`));
  }
  if (SHOT) {
    win.webContents.once('did-finish-load', async () => {
      await new Promise((r) => setTimeout(r, Number(process.env.STET_SHOT_DELAY || 1500)));
      const img = await win.webContents.capturePage();
      await fs.writeFile(SHOT, img.toPNG());
      allowClose = true;
      app.quit();
    });
  }
}

function saveBounds() {
  if (!win || SHOT || PERF || win.isFullScreen()) return; // (full screen, focus mode: the window's own size stays as it was)
  const maximized = win.isMaximized();
  const bounds = maximized ? (settings.get().window || {}) : win.getBounds();
  settings.set({ window: { ...bounds, maximized } });
}

let probeDir = null; // the performance probe's scratch folder while it runs

function addRecent(file, edited = false) {
  const s = settings.get();
  if (edited && s.lastEdited !== file) settings.set({ lastEdited: file }); // the one launch reopens
  projects.remember(file); // (on the Project Manager's list for good)
  // Autosave calls this every few seconds: only touch settings.json when the list changes.
  if (s.recent && s.recent[0] && s.recent[0].path === file) return;
  const recent = (s.recent || []).filter((r) => r.path !== file);
  recent.unshift({ path: file, name: docBase(file), opened: Date.now() });
  settings.set({ recent: recent.slice(0, 12) });
  if (process.platform === 'win32' || process.platform === 'darwin') app.addRecentDocument(file);
}

function backupDirOf({ path: file, id, dir }) {
  return file ? backupDirFor(file, dir) : recovery.backupDir(id);
}

/** Google's addresses, or the stand-in's (tests). */
function driveUrls() {
  const base = standIn('STET_DRIVE_URL');
  if (!base) return DRIVE_URLS;
  return { auth: base + '/auth', token: base + '/token', revoke: base + '/revoke', api: base + '/drive/v3', upload: base + '/upload/drive/v3', folder: base + '/folders/' };
}

/** Only STET's own page may ask the main process for anything (files, settings, Drive, Claude). */
function fromApp(e) {
  const url = e.senderFrame?.url || '';
  return !!win && !win.isDestroyed() && e.sender === win.webContents && url.startsWith('stet://app/');
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (e, ...args) => {
    if (!fromApp(e)) throw new Error('Refused: not from the STET window.');
    return fn(...args);
  });
}

function registerIpc() {
  handle('app:info', () => ({
    version: pkg.version, platform: process.platform, perf: PERF, shot: !!SHOT, sample: SAMPLE, e2e: E2E, run: RUN, trace: STARTUP_TRACE,
    defaultDir: defaultDir(), userData: app.getPath('userData'), electron: process.versions.electron,
    // A packaged STET checks for updates when it starts (unless turned off in Preferences); tests point it at a mock.
    updateCheck: (app.isPackaged || !!process.env.STET_UPDATE_URL) && !PERF && !SHOT && !SAMPLE,
    updateDelay: E2E && Number(process.env.STET_UPDATE_DELAY_MS) || 3000, // a few seconds after starting (tests: sooner)
  }));
  handle('app:link-files', (file) => (E2E && !process.env.STET_E2E_LINK ? { ok: true, message: 'e2e' } : linkFiles({ file: typeof file === 'string' && /\.stet$/i.test(file) ? file : null })));
  handle('app:open-url', (which) => shell.openExternal(urlFor(which)));

  handle('update:check', () => updater.check());
  handle('update:download', async () => {
    let last = 0;
    const progress = (received, total) => {
      const now = Date.now();
      if (received < total && now - last < 100) return;
      last = now;
      send('update:progress', { received, total });
    };
    try { await updater.download(progress); return { ok: true }; } catch (e) {
      return { ok: false, cancelled: !!e.cancelled, error: e instanceof UpdateError ? e.message : 'The update could not be downloaded. Try again.' };
    }
  });
  handle('update:cancel', () => updater.cancel());
  // The window has already saved everything (as when closing); STET quits once the new version is in place.
  handle('update:install', async () => {
    try {
      await updater.apply({ spawn, pid: process.pid, relaunch: (exe) => { if (!E2E) app.relaunch(exe ? { execPath: exe, args: [] } : undefined); } });
    } catch (e) {
      return { ok: false, error: e instanceof UpdateError ? e.message : 'The update could not be installed.' };
    }
    if (!E2E) { allowClose = true; setTimeout(() => app.quit(), 50); }
    return { ok: true };
  });
  handle('app:changelog', () => fs.readFile(path.join(ROOT, 'CHANGELOG.md'), 'utf8').catch(() => ''));
  handle('app:close-ready', () => { allowClose = true; setImmediate(() => win && win.close()); });
  handle('app:close-cancel', () => { closeAsked = 0; });

  // Google Drive (drive.js): connecting, the open screenplay, and the STET folder.
  handle('drive:status', () => drive.status());
  handle('drive:connect', () => drive.signIn());
  handle('drive:cancel', () => drive.cancelSignIn());
  handle('drive:disconnect', () => drive.signOut());
  handle('drive:opened', ({ path: file, sync }) => {
    if (file && probeDir && path.dirname(file) === probeDir) file = null; // (the Performance Probe's scratch screenplay never goes anywhere)
    drive.opened(file, { sync: sync !== false });
    return file ? drive.stateOf(file) : { state: 'off' };
  });
  handle('drive:sync', ({ path: file, on }) => { if (file) drive.setSync(file, !!on); return true; });
  handle('drive:state', (file) => drive.stateOf(file));
  handle('drive:pull', (file) => drive.pull(file));
  handle('drive:keep', async (file) => { await drive.keepLocal(file); return drive.stateOf(file); });
  handle('drive:list', () => drive.list());
  handle('drive:download', (id) => projects.download(String(id)));
  handle('drive:folder', async () => { const { folderUrl } = await drive.status(); if (folderUrl.startsWith(driveUrls().folder)) await shell.openExternal(folderUrl); return !!folderUrl; });

  handle('settings:get', () => settings.get());
  handle('settings:set', (patch) => settings.set(patch));

  // Spelling: the dictionaries installed on this computer (and, on a Mac, its own checker).
  const ownDicts = () => path.join(app.getPath('userData'), 'dictionaries'); // the ones STET installed
  handle('spell:list', async () => {
    const list = await findDictionaries([...dictionaryDirs(), ownDicts()]);
    if (process.platform === 'darwin') list.unshift({ id: 'macos', code: 'auto', label: 'macOS (automatic)' });
    return { list, pick: pickDictionary(list, app.getLocale())?.id ?? null };
  });
  handle('spell:load', (id) => {
    const mac = id === 'macos';
    win.webContents.session.setSpellCheckerEnabled(mac); // the Mac's own checker answers webFrame (preload)
    return mac ? (spell.stop(), true) : spell.load(id);
  });
  handle('spell:check', (words) => spell.check(words));
  // None installed: one for this computer's language, downloaded in the background once the writer agrees.
  // (Or another language, chosen from the SPELLING menu's Add a Language.)
  handle('spell:install-offer', (locale) => { const c = localeCode(locale || app.getLocale()); return { code: c.code, label: languageName(c.code) }; });
  handle('spell:install', async (locale) => {
    try { return { ok: true, ...(await installDictionary({ locale: locale || app.getLocale(), dir: ownDicts(), fetch: (url, opts) => net.fetch(url, opts) })) }; }
    catch (e) { return { ok: false, error: e.message }; }
  });
  handle('spell:off', () => { spell.stop(); win.webContents.session.setSpellCheckerEnabled(false); });

  handle('path:default-dir', () => homeDir());
  handle('path:new-dir', newDir);
  handle('path:target', async (dir, name) => path.join(folderFrom(dir, homeDir()), name)); // (a new file, in the folder typed)
  handle('path:join', (...parts) => path.join(...parts));

  // The system's own pickers: the path chosen, or null.
  const pick = async (options) => { const r = await dialog.showOpenDialog(win, options); return (!r.canceled && r.filePaths[0]) || null; };
  const pickFile = (filters, title) => pick({ title, defaultPath: homeDir(), filters, properties: ['openFile'] });
  const testPick = E2E && process.env.STET_TEST_PICK_DIR; // tests only: stands in for the folder picker
  const pickFolder = (title, defaultPath) => testPick || pick({ title, defaultPath, properties: ['openDirectory', 'createDirectory'] });
  const STET_FILES = { name: 'STET Screenplay', extensions: ['stet'] }, ALL_FILES = { name: 'All files', extensions: ['*'] };
  handle('dialog:folder', (defaultPath) => pick({ defaultPath, properties: ['openDirectory', 'createDirectory'] }));

  handle('doc:open-dialog', () => pickFile([STET_FILES, { name: 'Final Draft', extensions: ['fdx'] }, { name: 'Word Document', extensions: ['docx'] }, ALL_FILES]));
  // File > Import: a file picked here (unless one was dropped or opened), read for the window to convert.
  const importer = ({ name, ext, maxMB, read, damaged }) => async (file) => {
    file = file || await pickFile([{ name, extensions: [ext] }, ALL_FILES]);
    if (!file) return null;
    try {
      if ((await fs.stat(file)).size > maxMB * 1024 * 1024) return { ok: false, file, error: 'The file is too large to import.' };
      const base = path.basename(file), title = path.extname(base).toLowerCase() === '.' + ext ? base.slice(0, -ext.length - 1) : base;
      return { ok: true, file, name: title, ...read(await fs.readFile(file)) };
    } catch (e) {
      return { ok: false, file, error: e.code === 'ENOENT' ? 'The file no longer exists.' : e instanceof ZipError ? damaged : e.message };
    }
  };
  handle('doc:import-fdx', importer({ name: 'Final Draft', ext: 'fdx', maxMB: 64, read: (buf) => ({ xml: buf.toString('utf8') }) }));
  // (the XML parts core/docx.js reads: the zip is opened here, the window has no zlib)
  handle('doc:import-docx', importer({ name: 'Word Document', ext: 'docx', maxMB: 128, read: (buf) => ({ parts: readDocxParts(buf) }), damaged: 'This is not a Word (.docx) document, or it is damaged.' }));
  handle('doc:save-dialog', async ({ name, dir }) => {
    const r = await dialog.showSaveDialog(win, {
      defaultPath: path.join(dir || homeDir(), (name || 'Untitled') + '.stet'),
      filters: [STET_FILES],
    });
    if (r.canceled || !r.filePath) return null;
    return /\.stet$/i.test(r.filePath) ? r.filePath : r.filePath + '.stet';
  });
  handle('doc:read', async (file) => {
    try {
      await cleanTemps(path.dirname(file));
      const r = await readDocument(file);
      queue.known(file, r.mtimeMs);
      addRecent(file);
      return { ok: true, ...r };
    } catch (e) {
      return { ok: false, code: e.code, error: e.code === 'ENOENT' ? 'The file no longer exists.' : e.message };
    }
  });
  handle('doc:save', async ({ path: file, rev, json, force, sync }) => {
    if (typeof file !== 'string' || !/\.stet$/i.test(file)) return { ok: false, error: 'STET saves only .stet screenplays.' };
    const r = await queue.save(file, rev, json, { force });
    if (r.ok && !r.skipped && !(probeDir && path.dirname(file) === probeDir)) {
      addRecent(file, true);
      drive.saved(file, { sync: sync !== false }); // (a copy to Google Drive a moment later, if connected)
    }
    return r;
  });
  handle('doc:forget', (file) => queue.forget(file));
  handle('doc:exists', (file) => exists(file));
  handle('doc:rename', ({ path: file, name, backupDir }) => (typeof file === 'string' && /\.stet$/i.test(file) ? projects.rename(file, String(name || ''), backupDir || null) : { ok: false, error: 'Invalid file.' }));

  handle('recovery:write', ({ id, info, json }) => recovery.write(id, info, json).then(() => ({ ok: true }), (e) => ({ ok: false, error: e.message })));
  handle('recovery:clear', (id) => recovery.clear(id));
  handle('recovery:list', () => recovery.list());
  const readKept = async (file) => {
    try { return { ok: true, ...(await readDocument(file)) }; } catch (e) { return { ok: false, error: e.message }; }
  };
  handle('recovery:read', readKept);

  handle('backup:dir', (ref) => backupDirOf(ref));
  handle('backup:create', async (ref) => {
    try {
      const dir = backupDirOf(ref);
      const base = ref.path ? docBase(ref.path) : 'Untitled';
      const file = await createBackup(dir, base, ref.json);
      return { ok: true, file };
    } catch (e) { return { ok: false, error: e.message }; }
  });
  handle('backup:list', (ref) => listBackups(backupDirOf(ref)));
  handle('backup:delete', ({ ref, file }) => deleteBackup(backupDirOf(ref), file)); // (only this screenplay's own backups)
  handle('backup:prune', async (ref) => {
    const dir = backupDirOf(ref);
    const primaryValid = ref.path ? await isValidDocument(ref.path) : await isValidDocument(path.join(recovery.dir, ref.id + '.stet'));
    try { return { ok: true, removed: await pruneBackups(dir, ref.retentionDays, primaryValid) }; } catch (e) { return { ok: false, error: e.message }; }
  });
  handle('backup:read', readKept);
  handle('backup:reveal', async (ref) => {
    const dir = backupDirOf(ref);
    await fs.mkdir(dir, { recursive: true });
    return shell.openPath(dir);
  });
  handle('shell:reveal', (file) => shell.showItemInFolder(file));

  // Open Recent: dismissing only edits the list; trashing moves the file to the
  // system Recycle Bin / Trash (never a permanent delete) and then drops it from the list.
  handle('recent:list', async () => {
    const list = settings.get().recent || [];
    const inDrive = (await drive.status()).signedIn;
    return Promise.all(list.map(async (r) => ({ ...r, exists: await fs.stat(r.path).then((st) => st.isFile(), () => false), driveState: inDrive ? drive.stateOf(r.path).state : 'off' })));
  });
  handle('recent:dismiss', (file) => { projects.dropRecent(file); return { ok: true, recent: settings.get().recent }; });
  handle('recent:trash', async (file) => {
    if (!(settings.get().recent || []).some((r) => r.path === file)) return { ok: false, error: 'That project is not in the recent list.' };
    return { ...(await projects.toBin(file)), recent: settings.get().recent };
  });

  // File > Project Manager (projects.js): every project here and in Google Drive, and the work on them.
  // Only a project the last list showed can be changed (projects.listed).
  const listed = (fn) => async (file, ...rest) => (projects.listed(file) ? fn(file, ...rest) : { ok: false, error: 'That project is not on the list any more.' });
  handle('projects:list', (opts) => projects.list({ remote: opts?.remote !== false }));
  handle('projects:rename', listed((file, name) => projects.rename(file, String(name || ''))));
  handle('projects:move', listed(async (file) => {
    const dir = await pickFolder('Move to', path.dirname(file));
    return dir ? projects.move(file, dir) : { ok: false, cancelled: true };
  }));
  handle('projects:duplicate', listed((file) => projects.duplicate(file)));
  handle('projects:locate', listed(async (file) => {
    const found = await pickFile([STET_FILES], `Where is “${docBase(file)}”?`);
    return found ? projects.locate(file, found) : { ok: false, cancelled: true };
  }));
  handle('projects:forget', listed((file) => projects.forget(file)));
  handle('projects:trash', listed((file) => projects.toBin(file)));
  handle('projects:sync', listed((file, on) => projects.setSync(file, !!on)));
  handle('projects:sync-all', () => projects.syncAll());
  handle('projects:backups', listed(async (file) => { const dir = await projects.backupsOf(file); await fs.mkdir(dir, { recursive: true }); return shell.openPath(dir); }));
  handle('projects:place', (files, folder) => projects.place(Array.isArray(files) ? files : [], typeof folder === 'string' ? folder : null));
  handle('projects:folder-add', (name, parent) => projects.addFolder(String(name || ''), typeof parent === 'string' ? parent : null));
  handle('projects:folder-rename', (id, name) => projects.renameFolder(String(id), String(name || '')));
  handle('projects:folder-move', (id, parent) => projects.moveFolder(String(id), typeof parent === 'string' ? parent : null));
  handle('projects:folder-remove', (id) => projects.removeFolder(String(id)));
  handle('projects:pin', (key, view, on) => projects.pin(String(key), String(view || 'all'), !!on));
  handle('projects:sort', (by, reverse) => projects.sort(String(by), !!reverse));
  handle('projects:width', (col, px) => projects.width(String(col), px == null ? null : Number(px)));
  handle('projects:drive', async (action, id, arg) => {
    const r = await projects.inDrive(String(action), String(id), arg == null ? null : String(arg));
    if (r.url) { if (r.url.startsWith(driveUrls().folder)) await shell.openExternal(r.url); return { ok: true }; }
    return r;
  });

  handle('claude:key-status', () => claude.keyStatus());
  handle('claude:key-set', (key) => claude.setKey(key));
  handle('claude:key-clear', () => claude.clearKey());
  handle('claude:key-test', () => claude.testKey());
  handle('claude:provider-set', (p) => claude.setProvider(p));
  handle('review:start', (req) => { claude.start(req); return true; });
  handle('review:cancel', (id) => claude.cancel(id));
  handle('claude:ask', (req) => claude.ask(req)); // the guidelines' direction, in one sentence

  handle('win:fullscreen', (on) => { if (win && !win.isDestroyed() && win.isFullScreen() !== !!on) win.setFullScreen(!!on); return true; }); // focus mode
  // Stepping on the timeline locks the pointer; a modifier key held is no user gesture, so the
  // page can't ask for the lock itself. The code is fixed: nothing from the page runs here.
  ipcMain.handle('pointer:lock', (e) => !fromApp(e) ? false : e.sender.executeJavaScript('window.__stetPointerLock?.()', true).then(() => true, () => false));
  // Tests and `npm run mem` only: the memory of each of STET's processes (and of this one's own JavaScript).
  handle('e2e:memory', () => E2E && {
    main: process.memoryUsage(),
    processes: app.getAppMetrics().map((m) => ({ type: m.type, service: m.serviceName || m.name || null, workingSetKB: m.memory.workingSetSize, privateKB: m.memory.privateBytes ?? null })),
  });
  handle('clock:offset', () => getDayOffset());
  handle('stats:get', () => stats.state());
  handle('stats:add', (batch) => stats.add(batch));
  handle('stats:flush', () => stats.flush().then(() => true));
  handle('stats:reset', async () => {
    try { const r = await stats.reset(); return { ok: true, data: r.data }; } catch (e) { return { ok: false, error: e.message || String(e) }; }
  });

  // The renderer decides the theme (manual choice or schedule); main just matches the window chrome.
  handle('theme:apply', (resolved) => {
    const t = THEME_BAR[resolved === 'light' ? 'light' : 'dark'];
    if (win && process.platform !== 'darwin') { try { win.setTitleBarOverlay({ color: t.color, symbolColor: t.symbolColor, height: 30 }); } catch { /* unsupported */ } }
    if (win) win.setBackgroundColor(t.bg);
    return true;
  });

  handle('export:pdf', async ({ json, options, name, file }) => {
    let target = typeof file === 'string' && /\.pdf$/i.test(file) ? file : null; // (a file named by the window: a PDF, nothing else)
    if (!target) {
      const r = await dialog.showSaveDialog(win, {
        defaultPath: path.join(settings.get().lastExportDir || homeDir(), (name || 'Screenplay') + '.pdf'),
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      });
      if (r.canceled || !r.filePath) return { ok: false, canceled: true };
      target = r.filePath;
    }
    try {
      const t0 = performance.now();
      const bytes = await renderPdf(json, options);
      await atomicWrite(target, Buffer.from(bytes), { verify: (b) => { if (b.subarray(0, 5).toString() !== '%PDF-') throw new Error('PDF verification failed'); } });
      settings.set({ lastExportDir: path.dirname(target) });
      return { ok: true, file: target, ms: performance.now() - t0, bytes: bytes.byteLength };
    } catch (e) { return { ok: false, error: e.message }; }
  });

  handle('print:html', async ({ html, page }) => {
    // In a folder of its own (only this user can read it), gone once printed.
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'stet-print-'));
    const tmp = path.join(tmpDir, 'print.html');
    // The page names the script font's files bare; they are read from the app's own folder.
    const fonts = pathToFileURL(path.join(SRC, 'fonts') + path.sep).href;
    await fs.writeFile(tmp, html.replaceAll('url("STETCourier-', `url("${fonts}STETCourier-`), 'utf8');
    const pw = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
    pw.webContents.on('will-navigate', (e) => e.preventDefault());
    pw.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    try {
      await pw.loadFile(tmp);
      return await new Promise((resolve) => {
        pw.webContents.print({ silent: false, printBackground: true, margins: { marginType: 'none' }, pageSize: printerPage(page) }, (success, reason) => {
          resolve({ ok: success, error: success ? null : reason });
        });
      });
    } finally {
      pw.destroy();
      fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  // The performance probe saves into a scratch folder of its own, which never reaches Open Recent
  // and is deleted as soon as the probe ends.
  handle('perf:scratch', async () => {
    await removeProbeDir(); // (one left by a run that never finished)
    probeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'stet-probe-'));
    return path.join(probeDir, 'probe.stet');
  });
  handle('perf:cleanup', removeProbeDir);
  // What the computer says about itself, shown beside the score and never part of it. Any of it can
  // be missing on a computer or system that will not say; asking never holds the test up.
  handle('perf:system', async () => {
    const ask = (fn) => { try { return fn(); } catch { return null; } };
    const gpu = ask(() => app.getGPUFeatureStatus()) || {};
    return {
      cpu: ask(() => os.cpus()[0]?.model) || null,
      cores: ask(() => os.availableParallelism()) || null,
      memGB: ask(() => os.totalmem() / 2 ** 30),
      platform: ask(() => `${os.type()} ${os.release()}`), arch: process.arch,
      electron: process.versions.electron, chrome: process.versions.chrome,
      software: /software|disabled/.test(gpu.gpu_compositing || ''),
      battery: !!ask(() => powerMonitor.isOnBatteryPower()),
    };
  });

  handle('perf:report', async (data) => {
    const dir = app.isPackaged ? path.join(app.getPath('userData'), 'perf') : path.join(ROOT, '.perf');
    await fs.mkdir(dir, { recursive: true });
    const out = path.join(dir, 'renderer-results.json');
    await fs.writeFile(out, JSON.stringify(data, null, 2));
    if (PERF) { allowClose = true; setTimeout(() => app.quit(), 100); }
    return out;
  });
}

/** The probe's scratch folder gone (and its file forgotten by the save queue). */
async function removeProbeDir() {
  if (!probeDir) return;
  const dir = probeDir;
  probeDir = null;
  queue.forget(path.join(dir, 'probe.stet'));
  await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
}

/** Scratch folders a run could not clear (STET was killed during it), an hour old or more. */
async function removeStaleProbeDirs() {
  const tmp = os.tmpdir();
  for (const name of await fs.readdir(tmp).catch(() => [])) {
    if (!name.startsWith('stet-probe-')) continue;
    const dir = path.join(tmp, name), st = await fs.stat(dir).catch(() => null);
    if (st && Date.now() - st.mtimeMs > 3600000) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

let pdfFonts = null; // the script font's four faces, read once (src/fonts)
async function scriptFonts() {
  if (!pdfFonts) pdfFonts = await Promise.all(['Regular', 'Bold', 'Italic', 'BoldItalic'].map((f) => fs.readFile(path.join(SRC, 'fonts', `STETCourier-${f}.ttf`))));
  return pdfFonts.map((b) => new Uint8Array(b));
}

/** Generate a PDF on a worker thread so neither window nor main loop stalls. */
async function renderPdf(json, options) {
  const fonts = await scriptFonts();
  const serif = /"mode":\s*"prose"/.test(json) || options.book ? await serifFonts() : null; // (prose's Times: core/pdf.js)
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./pdf-worker.js', import.meta.url), { workerData: { json, options, fonts, serif } });
    w.once('message', (m) => { m.ok ? resolve(m.bytes) : reject(new Error(m.error)); w.terminate(); });
    w.once('error', reject);
    // A worker that dies without a word (out of memory) must not leave the export waiting forever.
    w.once('exit', (code) => reject(new Error(`The PDF could not be made (${code}).`)));
  });
}

app.on('second-instance', (_e, args) => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
  const f = fileArg(args);
  if (f) openInWindow(f);
});

app.on('open-file', (e, file) => { // macOS
  e.preventDefault();
  openInWindow(file);
});
// A screenplay STET was started with, or asked to open before its window could listen: the window asks for it
// once it is ready (app:pending-open), and from then on is told of each.
let pendingOpen = fileArg(argv), listening = false;
function openInWindow(file) { if (win && listening) send('app:open-file', file); else pendingOpen = file; }

if (process.platform === 'win32') app.setAppUserModelId('app.stet.screenwriting');

app.whenReady().then(async () => {
  trace('electron ready');
  const ud = app.getPath('userData');
  settings = new JsonStore(path.join(ud, 'settings.json'), {
    theme: 'dark', zoom: 1, defaultDir: null, lastNewDir: null, recent: [], autosave: true, autosaveDelayMs: 1200,
    goals: { daily: 1000, weekly: 5000 }, schedule: DEFAULT_SCHEDULE, dictionary: [], guidelines: [], reviewConsent: false, showTitlePage: true, focusDino: false, noteLines: true, timeline: true, panels: { scenes: false, notes: false },
    updateCheck: true, updateNotified: null, resume: true,
  });
  // 0.33 shows the timeline by default: once, also for those whose settings still hold the old default.
  if (!settings.get().timelineDefault) settings.set({ timeline: true, timelineDefault: true });
  // The day turns over with the computer's own clock (core/stats.js, "the day"): asked of the system before
  // the statistics are read, again every few minutes and whenever the computer wakes, and the window told.
  const checkClock = await followSystemClock((off) => { if (setDayOffset(off)) send('clock:offset', getDayOffset()); }, { first: firstClock });
  powerMonitor.on('resume', checkClock);
  trace('system clock read');
  stats = new StatsStore(ud);
  recovery = new Recovery(path.join(ud, 'recovery'));
  // Google Drive: nothing is sent until the writer connects (File menu). Tests and development runs can
  // stand in another Google (STET_DRIVE_URL, test/helpers/fake-drive.js), whose "browser" is a fetch.
  const fakeGoogle = standIn('STET_DRIVE_URL');
  drive = new Drive({
    store: new JsonStore(path.join(ud, 'drive.json'), { links: {} }),
    tokenFile: path.join(ud, 'drive-token.bin'),
    secret: { available: () => safeStorage.isEncryptionAvailable(), encrypt: (t) => safeStorage.encryptString(t), decrypt: (b) => safeStorage.decryptString(b) },
    fetch: (url, opts) => net.fetch(url, opts),
    open: fakeGoogle ? (url) => net.fetch(url).then((r) => r.text()) : (url) => shell.openExternal(url),
    config: fakeGoogle ? { clientId: 'test-client', clientSecret: '' } : { clientId: process.env.STET_DRIVE_CLIENT || GOOGLE_DESKTOP.clientId, clientSecret: process.env.STET_DRIVE_SECRET || GOOGLE_DESKTOP.clientSecret },
    emit: send,
    write: atomicWrite, verify: checkContainer,
    known: async (file) => { const st = await fs.stat(file); queue.known(file, st.mtimeMs); },
    dirOf: (file) => projects?.dirOf(file) || [], // (the Project Manager's folders, mirrored in Drive)
    urls: driveUrls(),
    timing: fakeGoogle ? { ...DRIVE_TIMING, quiet: 300, maxWait: 2000, focusGap: 0 } : DRIVE_TIMING, // (tests: sooner)
  });
  projects = new Projects({
    store: new JsonStore(path.join(ud, 'projects.json'), {}), settings, drive, queue, recoveryDir: recovery.dir,
    defaultDir: homeDir,
    current: () => drive.current?.file || null,
    trash: (file) => {
      const testBin = E2E && process.env.STET_TEST_TRASH_DIR; // tests only: stands in for the Recycle Bin
      return testBin ? fs.rename(file, path.join(testBin, path.basename(file))) : shell.trashItem(file);
    },
  });
  claude = new ClaudeService(ud, send);
  // E2E tests can stand in a portable STET.exe (STET_UPDATE_TARGET) to run the whole update short of quitting.
  const kind = E2E && process.env.STET_UPDATE_TARGET ? { kind: 'portable', target: process.env.STET_UPDATE_TARGET }
    : installKind({ platform: process.platform, packaged: app.isPackaged, execPath: process.execPath, env: process.env, exists: existsSync });
  // Most updates are a small patch of STET's code (src/main/patch.js); a new Electron needs the full download.
  const patches = (app.isPackaged || process.env.STET_PATCH_DIR) ? patchRoot() : null;
  updater = new Updater({ current: pkg.version, fetch: (url, opts) => net.fetch(url, opts), kind, patches, electron: process.versions.electron, dir: path.join(app.getPath('temp'), 'STET-update'), url: standIn('STET_UPDATE_URL') });
  if (kind.kind === 'portable') cleanupPortable(kind.target);
  cleanupPatches({ root: patches, running: pkg.version, keep: process.env.STET_PATCH });
  await fs.mkdir(recovery.dir, { recursive: true });

  protocol.handle('stet', (req) => {
    const { pathname } = new URL(req.url);
    const file = path.normalize(path.join(SRC, decodeURIComponent(pathname)));
    if (!file.startsWith(SRC + path.sep)) return new Response('forbidden', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });

  if (process.platform === 'darwin') {
    // Undo, Redo and Select All go to the window, which decides: in a text field they are the field's,
    // anywhere else the script's (and never twice for one press: renderer input.js history()). The
    // built-in roles would run the hidden text field's own undo instead of the script's.
    const edit = (what) => () => send('menu:edit', what);
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, {
      label: 'Edit',
      submenu: [
        { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: edit('undo') },
        { label: 'Redo', accelerator: 'Shift+CmdOrCtrl+Z', click: edit('redo') },
        { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' },
        { label: 'Select All', accelerator: 'CmdOrCtrl+A', click: edit('select-all') },
      ],
    }, { role: 'windowMenu' }]));
  } else {
    Menu.setApplicationMenu(null);
  }
  registerIpc();
  // (answers with the size the window has now: a maximized one has just grown, and the page hears of it a moment later)
  handle('app:ready', () => { trace('renderer started: window shown'); revealWin(); const [width, height] = win.getContentSize(); return { width, height }; });
  handle('app:trace', (what) => { trace('renderer: ' + String(what).slice(0, 80)); return true; });
  handle('app:pending-open', () => { const f = pendingOpen; pendingOpen = null; listening = true; return f; });
  createWindow();
  trace('window created');
  if (STARTUP_TRACE) {
    win.webContents.once('dom-ready', () => trace('page parsed'));
    win.webContents.once('did-finish-load', () => trace('page loaded'));
  }
  if (PERF) win.webContents.once('did-finish-load', () => setTimeout(() => send('perf:start'), 800));
  if (PERF) setTimeout(() => { allowClose = true; app.quit(); }, 120000).unref(); // (npm run perf always ends)
  setTimeout(removeStaleProbeDirs, 60000).unref(); // (well after starting: nothing here is urgent)
  // Temporary files a settings or statistics write left when STET was stopped in the middle of one.
  setTimeout(() => cleanTemps(ud), 60000).unref();
});

const flushStores = () => [settings, stats, projects?.store, drive?.store].map((s) => s?.flush());
app.on('before-quit', flushStores);
app.on('window-all-closed', async () => {
  await Promise.all([...flushStores(), drive?.close(4000)]);
  app.quit();
});

/** The XML parts of a .docx core/docx.js reads, as text (a part the file lacks is left out). */
function readDocxParts(buf) {
  const entries = zipEntries(buf);
  const parts = {};
  for (const [key, name] of Object.entries(DOCX_PARTS)) {
    const e = entries.find((x) => x.name.replace(/\\/g, '/').toLowerCase() === name);
    if (e) parts[key] = e.read().toString('utf8');
  }
  if (!parts.document) throw new ZipError('no document');
  return parts;
}
