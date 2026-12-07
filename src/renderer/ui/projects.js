// File > Project Manager: every project on this computer and in the writer's Google Drive, in one
// window. On the left, STET's own folders (core/projects.js), where projects are filed by dragging
// them; on the right, the projects in the folder chosen, each with its cloud (filled: in Google Drive),
// its kind, where it is on the disk and when it last changed. The row's own buttons and its right-click
// menu do the rest: rename, move on the disk, duplicate, show it or its backups, sync or leave out,
// take off the list, move to the bin (a second press, as everywhere). The disk work is the main
// process's (main/projects.js); the one open in the window is renamed or moved with its saving held.

import { h, open } from './dialog.js';
import { arm } from './arm.js';
import { menuAt, popup } from './commands.js';
import { STATE_TEXT, cloudMarkup } from './cloud.js';
import { ago } from '../../core/when.js';
import { MAC } from '../../core/keys.js';
import { viewOf, chainOf, MAX_NAME } from '../../core/projects.js';

const BIN = MAC ? 'Trash' : 'Recycle Bin';
const SHOW = MAC ? 'Show in Finder' : 'Show in Folder';
const SYNC_TEXT = {
  ...STATE_TEXT,
  synced: 'In Google Drive: click to stop syncing it',
  none: 'Not in Google Drive yet: click to sync it',
  out: 'Left out of Google Drive: click to sync it',
  off: 'Google Drive is not connected',
  cloud: 'In Google Drive only, not on this computer: click to download it',
};
const icon = (d, w = 12) => `<svg width="${w}" height="12" viewBox="0 0 ${w} 12" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1"/></svg>`;
const I = {
  reveal: icon('M1.5 2.5h3.5l1 1.5h4.5v5.5h-9z'),
  rename: icon('M1.5 10.5h2l6-6-2-2-6 6zM6.5 3.5l2 2'),
  move: icon('M1.5 6h8M6.5 3l3 3-3 3'),
  copy: icon('M3.5 3.5h7v7h-7zM1.5 8.5v-7h7'),
  more: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6h1M5.5 6h1M9 6h1" stroke="currentColor" stroke-width="1.6"/></svg>',
  forget: icon('M2.5 2.5l7 7M9.5 2.5l-7 7'),
  trash: icon('M1.5 3.5h9M4.5 3.5v-2h3v2M3 3.5l.5 7h5l.5-7M5 5.5v3M7 5.5v3'),
  folder: icon('M1.5 2.5h3.5l1 1.5h4.5v5.5h-9z'),
  add: icon('M6 2v8M2 6h8'),
  locate: icon('M5 1.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7zM7.5 7.5l3 3'),
  down: icon('M6 1.5v7M3 5.5l3 3 3-3M1.5 10.5h9'),
};

/**
 * Opens the Project Manager; resolves with the path of a project to open (or null).
 * `app` = { api, current(), withOpen(path, fn), toggleCurrent(), connect(), onDrive(fn) }.
 */
export async function projectManager(app) {
  const { api } = app;
  let data = null, chosen = null, folder = 'all', show = 'all', sort = 'recent', query = '', msg = '', busy = false;
  let openBtn = null, closeDlg = null, dragging = null;
  const say = (text) => { msg = text || ''; status.textContent = msg; status.classList.toggle('on', !!msg); };

  // ---- the parts -----------------------------------------------------------------------------
  const search = h('input', { class: 'pm-search', type: 'search', placeholder: 'Find a project', spellcheck: false, 'aria-label': 'Find a project' });
  const seg = (items, get, set) => {
    const el = h('div', { class: 'pm-seg', role: 'group' });
    const paint = () => { for (const b of el.children) b.classList.toggle('cur', b.dataset.v === get()); };
    for (const [v, label, title] of items) el.appendChild(h('button', { class: 'tb', 'data-v': v, title, onclick: () => { set(v); paint(); render(); } }, label));
    paint();
    return el;
  };
  const showSeg = seg([['all', 'ALL', 'Every project'], ['synced', 'SYNCED', 'In Google Drive'], ['unsynced', 'NOT SYNCED', 'Only on this computer']], () => show, (v) => { show = v; });
  const sortSeg = seg([['recent', 'RECENT', 'Newest first'], ['name', 'A–Z', 'By name']], () => sort, (v) => { sort = v; });
  const syncAll = h('button', { class: 'btn pm-syncall', onclick: () => doSyncAll() }, 'SYNC ALL');
  const account = h('span', { class: 'pm-account hint' });
  const side = h('nav', { class: 'pm-side', 'aria-label': 'Folders' });
  const newFolder = h('button', { class: 'pm-newf', title: 'A new folder (inside the one chosen)', onclick: () => addFolder() }, h('span', { html: I.add }), 'NEW FOLDER');
  const list = h('div', { class: 'pm-list', role: 'listbox', tabindex: '0', 'aria-label': 'Projects' });
  const status = h('div', { class: 'pm-status', role: 'status' });
  const detail = h('div', { class: 'pm-detail' });
  const body = h('div', { class: 'body pm' },
    h('div', { class: 'pm-bar' }, search, showSeg, sortSeg, h('span', { class: 'grow' }), account, syncAll),
    h('div', { class: 'pm-main' }, h('div', { class: 'pm-sidewrap' }, side, newFolder), h('div', { class: 'pm-listwrap' }, list, status)),
    detail);

  search.addEventListener('input', () => { query = search.value; render(); });
  search.setAttribute('data-own-enter', ''); // (Enter in the search opens the project chosen: handled below)
  search.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); step(e.key === 'ArrowDown' ? 1 : -1); }
    else if (e.key === 'Enter') { e.preventDefault(); const ps = shown(); if (!ps.some((p) => p.key === chosen)) chosen = ps[0]?.key || null; openChosen(); }
  });
  list.addEventListener('keydown', (e) => {
    if (e.target.isContentEditable) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); step(e.key === 'ArrowDown' ? 1 : -1); }
    else if (e.key === 'F2') { e.preventDefault(); const p = sel(); if (p && p.exists) renameRow(p); }
    else if (e.key === 'Delete') { e.preventDefault(); const p = sel(); if (p && p.exists) binKey(p); }
  });

  // ---- loading --------------------------------------------------------------------------------
  const load = async (remote = true) => {
    data = await api.invoke('projects:list', { remote });
    if (chosen && !data.projects.some((p) => p.key === chosen)) chosen = null;
    if (folder !== 'all' && folder !== 'none' && !data.folders.some((f) => f.id === folder)) folder = 'all';
    render();
  };
  // (what Google Drive says while the window is open: the clouds follow, without asking again)
  const unhook = app.onDrive((s) => {
    const p = data?.projects.find((x) => x.path === s.path);
    if (!p || p.sync === 'out') return;
    p.sync = s.state === 'off' ? 'none' : s.state;
    const row = list.querySelector(`[data-key="${CSS.escape(p.key)}"] .pm-cloud`);
    if (row) paintCloud(row, p);
  });

  const state = () => ({ folders: Object.fromEntries(data.folders.map((f) => [f.id, { name: f.name, parent: f.parent }])) });
  const shown = () => viewOf(state(), data.projects, { folder, show, query, sort });
  const sel = () => data?.projects.find((p) => p.key === chosen) || null;
  const isOpenDoc = (p) => { const c = app.current(); return !!(p && p.path && c) && p.path.toLowerCase() === c.toLowerCase(); };
  const step = (d) => {
    const ps = shown();
    if (!ps.length) return;
    const i = ps.findIndex((p) => p.key === chosen);
    chosen = ps[Math.max(0, Math.min(ps.length - 1, i < 0 ? 0 : i + d))].key;
    render();
    list.querySelector('.pm-row.on')?.scrollIntoView({ block: 'nearest' });
  };

  // ---- painting -------------------------------------------------------------------------------
  function render() {
    if (!data) return;
    if (chosen && !shown().some((p) => p.key === chosen)) chosen = null; // (one hidden by the folder or the search is not the one Open opens)
    const synced = data.projects.filter((p) => p.sync === 'synced').length, here = data.projects.filter((p) => p.where === 'here').length;
    titleSub.textContent = `${here} on this computer${data.drive.signedIn ? ` · ${synced} synced` : ''}`;
    account.textContent = data.drive.signedIn ? data.drive.email : data.drive.configured ? 'Google Drive not connected' : '';
    account.title = data.driveError ? `Google Drive could not be read: ${data.driveError}` : '';
    syncAll.hidden = !data.drive.configured;
    syncAll.textContent = data.drive.signedIn ? 'SYNC ALL' : 'CONNECT GOOGLE DRIVE';
    syncAll.title = data.drive.signedIn ? 'Send every project on this computer to Google Drive' : 'Sign in to keep your projects in Google Drive';
    syncAll.disabled = busy;
    renderSide();
    renderList();
    renderDetail();
    if (openBtn) { const p = sel(); openBtn.disabled = !p || (!p.exists && p.where !== 'drive'); openBtn.textContent = p && p.where === 'drive' ? 'Download' : 'Open'; }
  }

  function renderSide() {
    const c = data.counts;
    const row = (id, name, n, depth = 0, f = null) => {
      const r = h('div', { class: 'pm-f' + (folder === id ? ' cur' : '') + (f ? ' user' : ''), 'data-f': id, style: `--depth:${depth}`, title: f ? 'Drag projects here to file them; drag the folder to move it (double-click to rename)' : '' },
        h('span', { class: 'pm-fi', html: f ? I.folder : '' }), h('span', { class: 'pm-fn' }, name), h('span', { class: 'pm-fc' }, n ? String(n) : ''));
      if (f) {
        const del = h('button', { class: 'ra pm-fdel', title: 'Delete the folder (its projects stay, one level up)', 'aria-label': `Delete folder ${name}`, html: I.forget });
        del.addEventListener('click', (e) => { e.stopPropagation(); arm(del, () => removeFolder(id), { icon: I.trash, title: 'Press again to delete the folder (its projects are kept)' }); });
        r.appendChild(del);
        r.draggable = true;
        r.addEventListener('dragstart', (e) => { dragging = { folder: id }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', name); r.classList.add('dragging'); });
        r.addEventListener('dragend', () => { dragging = null; r.classList.remove('dragging'); clearDrop(); });
        r.addEventListener('dblclick', () => renameFolder(id, r.querySelector('.pm-fn')));
        r.addEventListener('contextmenu', (e) => { e.preventDefault(); folderMenu(e, id); });
      }
      r.addEventListener('click', () => { folder = id; render(); });
      // A drop target: projects filed here, a folder moved inside (All Projects: back to the top; Not in
      // a Folder: projects out of their folder).
      r.addEventListener('dragover', (e) => { if (canDrop(id)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; clearDrop(); r.classList.add('drop'); } });
      r.addEventListener('dragleave', (e) => { if (!r.contains(e.relatedTarget)) r.classList.remove('drop'); });
      r.addEventListener('drop', (e) => { if (!canDrop(id)) return; e.preventDefault(); clearDrop(); dropOn(id === 'all' || id === 'none' ? null : id); });
      return r;
    };
    side.replaceChildren(
      row('all', 'All Projects', c.all),
      ...(data.folders.length ? [row('none', 'Not in a Folder', c.none)] : []),
      ...(data.folders.length ? [h('div', { class: 'pm-sep' }, 'FOLDERS')] : []),
      ...data.folders.map((f) => row(f.id, f.name, c[f.id], f.depth, f)),
      ...(data.folders.length ? [] : [h('div', { class: 'pm-tip hint' }, 'Folders sort your projects here and in Google Drive. Your files stay where they are.')]));
  }
  const clearDrop = () => { for (const el of side.querySelectorAll('.drop')) el.classList.remove('drop'); };
  const canDrop = (id) => {
    if (!dragging) return false;
    if (dragging.folder) return id !== 'none' && id !== dragging.folder && !(id !== 'all' && chainOf(state(), id).some((c) => c.id === dragging.folder));
    return true;
  };

  function renderList() {
    const ps = shown();
    if (!ps.length) {
      const empty = query ? `No project matches “${query}”.` : show !== 'all' ? (show === 'synced' ? 'No project here is in Google Drive yet.' : 'Every project here is in Google Drive.') : folder === 'all' ? 'No projects yet. Save one and it appears here.' : 'This folder is empty. Drag projects onto it to file them here.';
      list.replaceChildren(h('div', { class: 'empty' }, empty));
      return;
    }
    const names = new Map(data.folders.map((f) => [f.id, f.name]));
    list.replaceChildren(...ps.map((p) => {
      const cur = isOpenDoc(p);
      const cloud = h('button', { class: 'pm-cloud rc-cloud', 'aria-label': 'Google Drive' });
      paintCloud(cloud, p);
      cloud.addEventListener('click', (e) => { e.stopPropagation(); syncOne(p); });
      const acts = h('span', { class: 'pm-acts' });
      const act = (cls, title, svg, run, disabled = false) => {
        const b = h('button', { class: 'ra ' + cls, title, 'aria-label': `${title}: ${p.name}`, html: svg, disabled });
        b.addEventListener('click', (e) => { e.stopPropagation(); run(b); });
        acts.appendChild(b);
        return b;
      };
      if (p.where === 'drive') act('pm-down', 'Download to this computer', I.down, () => download(p));
      else if (!p.exists) {
        act('pm-locate', 'Find it: show STET where the file is now', I.locate, () => locate(p));
        act('pm-forget', 'Take off the list', I.forget, () => forget(p));
      } else {
        act('pm-reveal', SHOW, I.reveal, () => api.invoke('shell:reveal', p.path));
        act('pm-rename', 'Rename (F2)', I.rename, () => renameRow(p));
        act('pm-move', 'Move to another location on this computer…', I.move, () => move(p));
        act('pm-dup', 'Duplicate', I.copy, () => duplicate(p));
        act('pm-more mbtn', 'More', I.more, (b) => { chosen = p.key; markChosen(); popup(b, () => rowItems(p)); });
      }
      const where = p.where === 'drive' ? 'Google Drive only' : p.dir;
      const kind = p.where === 'drive' ? 'DRIVE' : p.damaged ? 'DAMAGED' : p.mode === 'prose' ? 'PROSE' : p.exists ? 'SCRIPT' : 'MISSING';
      const row = h('div', { class: 'pm-row' + (p.key === chosen ? ' on' : '') + (p.exists || p.where === 'drive' ? '' : ' missing') + (cur ? ' open' : ''), role: 'option', 'aria-selected': String(p.key === chosen), 'data-key': p.key, draggable: p.where === 'here' ? 'true' : null },
        cloud,
        h('span', { class: 'pm-name' }, h('span', { class: 'pm-label', title: p.title && p.title !== p.name ? `${p.name} (title: ${p.title})` : p.name }, p.name), cur ? h('span', { class: 'pm-tag cur' }, 'OPEN') : null),
        h('span', { class: 'pm-kind' }, kind),
        h('span', { class: 'pm-where hint', title: p.path || '' }, p.folder && folder === 'all' ? h('span', { class: 'pm-in' }, names.get(p.folder)) : null, where),
        h('span', { class: 'pm-when', title: p.modified ? new Date(p.modified).toLocaleString() : '' }, p.exists || p.where === 'drive' ? (p.modified ? ago(p.modified) : '') : 'missing'),
        acts);
      row.addEventListener('click', (e) => { if (e.target.closest('[contenteditable="plaintext-only"]')) return; chosen = p.key; markChosen(); list.focus({ preventScroll: true }); });
      row.addEventListener('dblclick', (e) => { if (e.target.closest('.pm-acts, .pm-cloud, [contenteditable="plaintext-only"]')) return; chosen = p.key; openChosen(); });
      row.addEventListener('contextmenu', (e) => { e.preventDefault(); chosen = p.key; markChosen(); menuAt(e.clientX, e.clientY, rowItems(p)); });
      row.addEventListener('dragstart', (e) => { dragging = { files: [p.path] }; chosen = p.key; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.name); row.classList.add('dragging'); });
      row.addEventListener('dragend', () => { dragging = null; row.classList.remove('dragging'); clearDrop(); });
      return row;
    }));
  }

  function paintCloud(el, p) {
    const st = p.sync === 'cloud' ? 'synced' : p.sync;
    el.className = `pm-cloud rc-cloud d-${st}${p.sync === 'out' ? ' out' : ''}`;
    el.innerHTML = cloudMarkup(st);
    el.title = SYNC_TEXT[p.sync] || STATE_TEXT[p.sync] || 'Not synced with Google Drive';
    el.disabled = !data.drive.signedIn || (!p.exists && p.where !== 'drive') || p.damaged;
  }

  function renderDetail() {
    const p = sel();
    if (!p) { detail.replaceChildren(h('span', { class: 'hint' }, 'Choose a project to see where it is. Drag it onto a folder to file it.')); return; }
    const bits = [];
    if (p.where === 'drive') bits.push(h('span', {}, `In Google Drive only. Download keeps a copy in ${data.defaultDir}.`));
    else {
      bits.push(h('span', { class: 'pm-path', title: p.path }, p.path));
      if (p.exists) {
        if (p.backups) {
          const bk = h('button', { class: 'klink', onclick: () => api.invoke('projects:backups', p.path) }, `${p.backups} backup${p.backups === 1 ? '' : 's'}`);
          bk.title = 'Show the backups folder';
          bits.push(bk);
        } else bits.push(h('span', { class: 'hint' }, 'no backups yet'));
      } else bits.push(h('span', {}, 'The file is not there any more.'));
    }
    detail.replaceChildren(...bits);
  }

  // The row chosen, marked without painting the list again (a menu or a field on the row stays put).
  function markChosen() {
    for (const r of list.querySelectorAll('.pm-row')) { const on = r.dataset.key === chosen; r.classList.toggle('on', on); r.setAttribute('aria-selected', String(on)); }
    renderDetail();
    if (openBtn) { const p = sel(); openBtn.disabled = !p || (!p.exists && p.where !== 'drive'); openBtn.textContent = p && p.where === 'drive' ? 'Download' : 'Open'; }
  }

  // ---- menus ------------------------------------------------------------------------------------
  function rowItems(p) {
    if (p.where === 'drive') return [{ label: 'Download to This Computer', run: () => download(p) }];
    if (!p.exists) return [{ label: 'Find It…', run: () => locate(p) }, { label: 'Take Off the List', run: () => forget(p) }];
    // Move to: one of STET's folders (or a new one), or another place on the disk (Location…).
    const to = () => Promise.resolve([
      { pick: true, label: 'Not in a Folder', current: !p.folder, title: 'Out of every folder', run: () => fileIn([p.path], null) },
      ...data.folders.map((f) => ({ pick: true, label: '\u2003'.repeat(f.depth) + f.name, current: p.folder === f.id, title: `File it in ${f.name}`, run: () => fileIn([p.path], f.id) })),
      { label: 'New Folder…', title: 'A new folder, with this project in it', run: () => addFolder(null, [p.path]) },
      '-',
      { label: 'Location…', title: 'Move the file to another folder on this computer (its backups go with it)', run: () => move(p) },
    ]);
    const signedIn = data.drive.signedIn;
    return [
      { label: isOpenDoc(p) ? 'Already Open' : 'Open', disabled: isOpenDoc(p), run: () => { chosen = p.key; openChosen(); } },
      '-',
      { label: 'Rename', run: () => renameRow(p) },
      { label: 'Move to', sub: to, run: () => {} },
      { label: 'Duplicate', run: () => duplicate(p) },
      '-',
      { label: SHOW, run: () => api.invoke('shell:reveal', p.path) },
      { label: 'Show Backups', run: () => api.invoke('projects:backups', p.path) },
      '-',
      { label: p.sync === 'out' || p.sync === 'none' || !signedIn ? 'Sync with Google Drive' : 'Stop Syncing', disabled: !signedIn || p.damaged, run: () => syncOne(p) },
      '-',
      { label: 'Take Off the List', run: () => forget(p) },
      { label: `Move to ${BIN}…`, disabled: isOpenDoc(p), run: () => { const b = list.querySelector(`[data-key="${CSS.escape(p.key)}"] .pm-more`); if (b) armTrash(b, p); } },
    ];
  }

  function folderMenu(e, id) {
    const f = data.folders.find((x) => x.id === id);
    menuAt(e.clientX, e.clientY, [
      { label: 'New Folder Inside', run: () => addFolder(id) },
      { label: 'Rename', run: () => renameFolder(id, side.querySelector(`[data-f="${CSS.escape(id)}"] .pm-fn`)) },
      { label: 'Move to the Top', disabled: !f?.parent, run: () => act('projects:folder-move', id, null) },
      '-',
      { label: 'Delete Folder', run: () => { const b = side.querySelector(`[data-f="${CSS.escape(id)}"] .pm-fdel`); if (b) arm(b, () => removeFolder(id), { icon: I.trash, title: 'Press again to delete the folder (its projects are kept)' }); } },
    ]);
  }

  // Delete on the list: the bin armed on the row, as its menu does (Delete again moves it there).
  function binKey(p) {
    if (isOpenDoc(p)) return say(`“${p.name}” is open. Open another project first, then move this one to the ${BIN}.`);
    const b = list.querySelector(`[data-key="${CSS.escape(p.key)}"] .pm-more`);
    if (!b) return;
    if (b.classList.contains('armed')) arm(b, () => trash(p)); else armTrash(b, p);
  }

  // The bin: the row's last button turns into the bin, armed; a second press moves it there.
  function armTrash(btn, p) {
    arm(btn, () => trash(p), { icon: I.trash, title: `Press again to move “${p.name}” to the ${BIN} (its backups are kept)` });
    say(`Press the bin again to move “${p.name}” to the ${BIN}. You can restore it from there.`);
  }

  // ---- the work ---------------------------------------------------------------------------------
  /** Run a main-process job; a refusal is said in the status line, never a window over this one. */
  async function act(channel, ...args) {
    const r = await api.invoke(channel, ...args);
    if (r && r.ok === false && !r.cancelled) say(r.error);
    else say('');
    await load(false);
    return r;
  }
  /** The same for a job that changes the project's path: the open one with its saving held. */
  async function pathJob(p, channel, ...args) {
    const r = await app.withOpen(p.path, () => api.invoke(channel, p.path, ...args));
    if (r && r.ok === false && !r.cancelled) say(r.error); else say(r?.warning || '');
    if (r && r.ok && r.path && chosen === p.key) chosen = null;
    await load(false);
    if (r && r.ok && r.path) { const n = data.projects.find((x) => x.path === r.path); if (n) { chosen = n.key; render(); } }
    return r;
  }

  const fileIn = (files, id) => act('projects:place', files, id);
  const dropOn = (id) => {
    const d = dragging;
    dragging = null;
    if (!d) return;
    if (d.folder) act('projects:folder-move', d.folder, id);
    else fileIn(d.files, id);
  };
  const move = async (p) => {
    const r = await pathJob(p, 'projects:move');
    const n = r?.ok && !r.same && !r.warning && data.projects.find((x) => x.path === r.path);
    if (n) say(`“${n.name}” is in ${n.dir} now.`);
    return r;
  };
  const locate = (p) => pathJob(p, 'projects:locate');
  const duplicate = async (p) => { const r = await act('projects:duplicate', p.path); if (r.ok) { const n = data.projects.find((x) => x.path === r.path); if (n) { chosen = n.key; render(); say(`“${n.name}” made beside it.`); } } };
  const forget = (p) => act('projects:forget', p.path).then(() => say(`“${p.name}” is off the list. Its file is kept; opening it puts it back.`));
  const trash = async (p) => {
    if (isOpenDoc(p)) return say(`“${p.name}” is open. Open another project first, then move this one to the ${BIN}.`);
    const r = await act('projects:trash', p.path);
    if (r.ok) say(`“${p.name}” is in the ${BIN}.`);
  };
  async function download(p) {
    say('Downloading…');
    const r = await api.invoke('drive:download', p.driveId);
    if (!r.ok) return say(r.error);
    await load(false);
    const n = data.projects.find((x) => x.path === r.path);
    if (n) { chosen = n.key; render(); }
    say(`“${p.name}” is on this computer now.`);
  }
  async function syncOne(p) {
    if (p.where === 'drive') return download(p);
    if (!data.drive.signedIn || !p.exists) return;
    const on = p.sync === 'out' || p.sync === 'none';
    if (isOpenDoc(p)) { if (p.sync === 'none') await api.invoke('drive:sync', { path: p.path, on: true }); else await app.toggleCurrent(); }
    else { p.sync = on ? 'syncing' : 'out'; renderList(); const r = await api.invoke('projects:sync', p.path, on); if (!r.ok) say(r.error); }
    await load(false);
  }
  async function doSyncAll() {
    if (!data.drive.signedIn) { closeDlg?.(null); app.connect(); return; }
    busy = true;
    say('Sending every project to Google Drive…');
    render();
    const r = await api.invoke('projects:sync-all');
    if (r.ok && r.current) await app.toggleCurrent();
    busy = false;
    await load(false);
    say(!r.ok ? r.error : r.failed?.length ? `Could not send: ${r.failed.join(', ')}.` : r.sent || r.current ? 'Every project is in Google Drive.' : 'Every project was already in Google Drive.');
  }

  // Rename in place: the name becomes a field (Enter or a click away renames, Esc doesn't), as the title does.
  function editInPlace(el, was, done) {
    if (!el || el.isContentEditable) return;
    el.textContent = was;
    el.contentEditable = 'plaintext-only';
    el.classList.add('editing');
    el.focus();
    getSelection().selectAllChildren(el);
    let over = false;
    const finish = (keep) => {
      if (over) return;
      over = true;
      el.removeEventListener('keydown', onKey, true);
      el.removeEventListener('blur', onBlur);
      el.contentEditable = 'false';
      el.classList.remove('editing');
      const name = el.textContent.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
      el.textContent = keep && name ? name : was;
      if (keep && name && name !== was) done(name); else list.focus({ preventScroll: true });
    };
    const onKey = (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    };
    const onBlur = () => finish(true);
    el.addEventListener('keydown', onKey, true);
    el.addEventListener('blur', onBlur);
  }
  function renameRow(p) {
    chosen = p.key;
    render();
    const el = list.querySelector(`[data-key="${CSS.escape(p.key)}"] .pm-label`);
    editInPlace(el, p.name, (name) => pathJob(p, 'projects:rename', name));
  }
  const renameFolder = (id, el) => { const f = data.folders.find((x) => x.id === id); if (f) editInPlace(el, f.name, (name) => act('projects:folder-rename', id, name)); };
  async function addFolder(parent = folder !== 'all' && folder !== 'none' ? folder : null, files = null) {
    const r = await api.invoke('projects:folder-add', 'New Folder', parent);
    if (!r.ok) return say(r.error);
    if (files) await api.invoke('projects:place', files, r.id);
    folder = files ? folder : r.id;
    await load(false);
    renameFolder(r.id, side.querySelector(`[data-f="${CSS.escape(r.id)}"] .pm-fn`));
  }
  const removeFolder = async (id) => { const f = data.folders.find((x) => x.id === id); await act('projects:folder-remove', id); if (f) say(`Folder “${f.name}” deleted. Its projects are kept, one level up.`); };

  function openChosen() {
    const p = sel();
    if (!p) return;
    if (p.where === 'drive') return download(p);
    if (p.exists) closeDlg?.(p.path);
  }

  // ---- the window -------------------------------------------------------------------------------
  const titleSub = h('small', {});
  await load(false); // (this computer at once; Google Drive's own list follows)
  load(true).catch(() => {});
  try {
    return await open({
      title: 'PROJECTS', body, cls: 'pm-dlg',
      buttons: [{ label: 'Close', value: null }, { label: 'Open', value: () => { const p = sel(); return p && p.exists ? p.path : null; }, primary: true, disabled: true }],
      init: (dlg, close, btns) => {
        closeDlg = close;
        openBtn = btns[1];
        // (one only in Google Drive: the button downloads it, and the window stays)
        openBtn.addEventListener('click', (e) => { const p = sel(); if (p && p.where === 'drive') { e.stopImmediatePropagation(); download(p); } }, true);
        dlg.querySelector('h2').appendChild(titleSub);
        render();
        search.focus();
      },
    });
  } finally { unhook(); }
}
