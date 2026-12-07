// File > Project Manager: every project on this computer and in the writer's Google Drive, in one
// window. On the left, STET's own folders (core/projects.js), where projects are filed by dragging
// them; on the right, the projects in the folder chosen, each with its cloud (filled: in Google Drive),
// its kind, where it is and when it last changed: the pinned ones first, then by Recent, A–Z or the
// writer's own order (Custom: dragged into place), any of them reversed. The row's own buttons and its
// right-click menu do the rest: rename, move, duplicate, show it or its backups, pin, sync or leave
// out, take off the list, move to the bin (a second press, as everywhere). One only in Google Drive
// gets the same, done in Drive. The disk work is the main process's (main/projects.js); the one open in
// the window is renamed or moved with its saving held.

import { h, open } from './dialog.js';
import { arm } from './arm.js';
import { menuAt, popup } from './commands.js';
import { STATE_TEXT, cloudMarkup } from './cloud.js';
import { ago } from '../../core/when.js';
import { MAC } from '../../core/keys.js';
import { viewOf, chainOf, pinsOf, MAX_NAME } from '../../core/projects.js';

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
  more: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6h1M5.5 6h1M9 6h1" stroke="currentColor" stroke-width="1.6"/></svg>',
  forget: icon('M2.5 2.5l7 7M9.5 2.5l-7 7'),
  trash: icon('M1.5 3.5h9M4.5 3.5v-2h3v2M3 3.5l.5 7h5l.5-7M5 5.5v3M7 5.5v3'),
  folder: icon('M1.5 2.5h3.5l1 1.5h4.5v5.5h-9z'),
  all: icon('M1.5 1.5h9v3h-9zM1.5 7.5h9v3h-9z'),
  add: icon('M6 2v8M2 6h8'),
  locate: icon('M5 1.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7zM7.5 7.5l3 3'),
  down: icon('M6 1.5v7M3 5.5l3 3 3-3M1.5 10.5h9'),
  pin: icon('M4 1.5h4M4.5 1.5v4l-2 2h7l-2-2v-4M6 7.5v3.5'),
  flip: icon('M3.5 1.5v9M1.5 8.5l2 2 2-2M8.5 10.5v-9M6.5 3.5l2-2 2 2'),
};
const DRIVE_BIN = 'Google Drive’s Bin';

/**
 * Opens the Project Manager; resolves with the path of a project to open (or null).
 * `app` = { api, current(), withOpen(path, fn), toggleCurrent(), connect(), onDrive(fn) }.
 */
export async function projectManager(app) {
  const { api } = app;
  let data = null, chosen = null, folder = 'all', sort = null, query = '', msg = '', busy = false;
  let openBtn = null, closeDlg = null, dragging = null;
  const say = (text) => { msg = text || ''; status.textContent = msg; status.classList.toggle('on', !!msg); };

  // ---- the parts -----------------------------------------------------------------------------
  const search = h('input', { class: 'pm-search', type: 'search', placeholder: 'Find a project', spellcheck: false, 'aria-label': 'Find a project' });
  // The sort: Recent, A–Z or Custom (the writer's own order, dragged), and the button that reverses it.
  const sortSeg = h('div', { class: 'pm-seg', role: 'group', 'aria-label': 'Sort' });
  for (const [v, label, title] of [['recent', 'RECENT', 'The last changed first'], ['name', 'A–Z', 'By name'], ['custom', 'CUSTOM', 'Your own order: drag projects into place']]) {
    sortSeg.appendChild(h('button', { class: 'tb', 'data-v': v, title, onclick: () => setSort(v, v === sort.by ? sort.reverse : false) }, label));
  }
  const flip = h('button', { class: 'tb pm-flip', title: 'Reverse the order', 'aria-label': 'Reverse the order', 'aria-pressed': 'false', html: I.flip, onclick: () => setSort(sort.by, !sort.reverse) });
  sortSeg.appendChild(flip);
  const setSort = (by, reverse) => { sort = { by, reverse }; render(); api.invoke('projects:sort', by, reverse); };
  const syncAll = h('button', { class: 'btn pm-syncall', onclick: () => doSyncAll() }, 'SYNC ALL');
  const account = h('span', { class: 'pm-account hint' });
  const side = h('nav', { class: 'pm-side', 'aria-label': 'Folders' });
  const newFolder = h('button', { class: 'pm-newf', title: 'A new folder (inside the one chosen)', onclick: () => addFolder() }, h('span', { html: I.add }), 'NEW FOLDER');
  const list = h('div', { class: 'pm-list', role: 'listbox', tabindex: '0', 'aria-label': 'Projects' });
  const status = h('div', { class: 'pm-status', role: 'status' });
  const detail = h('div', { class: 'pm-detail' });
  const body = h('div', { class: 'body pm' },
    h('div', { class: 'pm-bar' }, search, sortSeg, h('span', { class: 'grow' }), account, syncAll),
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
    else if (e.key === 'F2') { e.preventDefault(); const p = sel(); if (p && (p.exists || p.where === 'drive')) renameRow(p); }
    else if (e.key === 'Delete') { e.preventDefault(); const p = sel(); if (p && (p.exists || p.where === 'drive')) binKey(p); }
    else if (e.key === 'Enter' && e.target === list) { e.preventDefault(); openChosen(); }
  });

  // ---- loading --------------------------------------------------------------------------------
  const load = async (remote = true) => {
    data = await api.invoke('projects:list', { remote });
    sort ||= data.sort || { by: 'recent', reverse: false };
    if (chosen && !data.projects.some((p) => p.key === chosen)) chosen = null;
    if (folder !== 'all' && !data.folders.some((f) => f.id === folder)) folder = 'all';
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

  const state = () => ({ folders: Object.fromEntries(data.folders.map((f) => [f.id, { name: f.name, parent: f.parent }])), pins: data.pins || {}, order: data.order || [] });
  const shown = () => viewOf(state(), data.projects, { folder, query, sort });
  const pinned = () => pinsOf(state(), folder);
  const viewName = () => (folder === 'all' ? 'All Projects' : data.folders.find((f) => f.id === folder)?.name || '');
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
    const n = (f) => data.projects.filter(f).length, only = n((p) => p.where === 'drive');
    titleSub.textContent = `${n((p) => p.where === 'here')} on this computer${data.drive.signedIn ? ` · ${n((p) => p.sync === 'synced')} synced` : ''}${only ? ` · ${only} only in Google Drive` : ''}`;
    account.textContent = data.drive.signedIn ? data.drive.email : data.drive.configured ? 'Google Drive not connected' : '';
    account.title = data.driveError ? `Google Drive could not be read: ${data.driveError}` : '';
    syncAll.hidden = !data.drive.configured;
    syncAll.textContent = data.drive.signedIn ? 'SYNC ALL' : 'CONNECT GOOGLE DRIVE';
    syncAll.title = data.drive.signedIn ? 'Send every project on this computer to Google Drive' : 'Sign in to keep your projects in Google Drive';
    syncAll.disabled = busy;
    for (const b of sortSeg.querySelectorAll('[data-v]')) b.classList.toggle('cur', b.dataset.v === sort.by);
    flip.classList.toggle('cur', sort.reverse);
    flip.setAttribute('aria-pressed', String(sort.reverse));
    flip.title = sort.reverse ? 'Back to the usual order' : { recent: 'Reverse: the oldest first', name: 'Reverse: Z to A', custom: 'Reverse your order' }[sort.by];
    renderSide();
    renderList();
    renderDetail();
    paintOpen();
  }
  function paintOpen() {
    if (!openBtn) return;
    const p = sel();
    openBtn.disabled = !p || (!p.exists && p.where !== 'drive');
    openBtn.title = p && p.where === 'drive' ? 'Download it to this computer and open it' : '';
  }

  function renderSide() {
    const c = data.counts;
    const row = (id, name, n, depth = 0, f = null) => {
      const r = h('div', { class: 'pm-f' + (folder === id ? ' cur' : '') + (f ? ' user' : ''), 'data-f': id, style: `--depth:${depth}`, title: f ? 'Drag projects here to file them; drag the folder to move it (double-click to rename)' : '' },
        h('span', { class: 'pm-fi', html: f ? I.folder : I.all }), h('span', { class: 'pm-fn' }, name), h('span', { class: 'pm-fc' }, n ? String(n) : ''));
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
      // A drop target: projects filed here, a folder moved inside (All Projects: projects out of their
      // folder, a folder back to the top).
      r.addEventListener('dragover', (e) => { if (canDrop(id)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; clearDrop(); r.classList.add('drop'); } });
      r.addEventListener('dragleave', (e) => { if (!r.contains(e.relatedTarget)) r.classList.remove('drop'); });
      r.addEventListener('drop', (e) => { if (!canDrop(id)) return; e.preventDefault(); clearDrop(); dropOn(id === 'all' ? null : id); });
      return r;
    };
    side.replaceChildren(
      row('all', 'All Projects', c.all),
      ...(data.folders.length ? [h('div', { class: 'pm-sep' }, 'FOLDERS')] : []),
      ...data.folders.map((f) => row(f.id, f.name, c[f.id], f.depth, f)),
      ...(data.folders.length ? [] : [h('div', { class: 'pm-tip hint' }, 'Folders sort your projects here and in Google Drive. Your files stay where they are.')]));
  }
  const clearDrop = () => { for (const el of body.querySelectorAll('.drop, .drop-above, .drop-below')) el.classList.remove('drop', 'drop-above', 'drop-below'); };
  const canDrop = (id) => {
    if (!dragging) return false;
    if (dragging.folder) return id !== dragging.folder && !(id !== 'all' && chainOf(state(), id).some((c) => c.id === dragging.folder));
    return true;
  };

  function renderList() {
    const ps = shown();
    if (!ps.length) {
      const empty = query ? `No project matches “${query}”.` : folder === 'all' ? 'No projects yet. Save one and it appears here.' : 'This folder is empty. Drag projects onto it to file them here.';
      list.replaceChildren(h('div', { class: 'empty' }, empty));
      return;
    }
    const names = new Map(data.folders.map((f) => [f.id, f.name])), pins = pinned();
    list.classList.toggle('custom', sort.by === 'custom');
    list.replaceChildren(...ps.map((p, i) => {
      const cur = isOpenDoc(p), pin = pins.has(p.key);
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
      if (p.where === 'drive') {
        act('pm-down', 'Download to this computer', I.down, () => download(p));
        act('pm-more mbtn', 'More', I.more, (b) => { chosen = p.key; markChosen(); popup(b, () => rowItems(p)); });
      } else if (!p.exists) {
        act('pm-locate', 'Find it: show STET where the file is now', I.locate, () => locate(p));
        act('pm-forget', 'Take off the list', I.forget, () => forget(p));
        act('pm-more mbtn', 'More', I.more, (b) => { chosen = p.key; markChosen(); popup(b, () => rowItems(p)); });
      } else {
        act('pm-reveal', SHOW, I.reveal, () => api.invoke('shell:reveal', p.path));
        act('pm-more mbtn', 'More', I.more, (b) => { chosen = p.key; markChosen(); popup(b, () => rowItems(p)); });
      }
      const where = p.where === 'drive' ? 'Google Drive only' : p.dir;
      const kind = p.where === 'drive' ? 'DRIVE' : p.damaged ? 'DAMAGED' : p.mode === 'prose' ? 'PROSE' : p.exists ? 'SCRIPT' : 'MISSING';
      const pinBtn = pin ? h('button', { class: 'pm-pin', title: `Pinned to the top of ${viewName()}: click to unpin`, 'aria-label': `Unpin ${p.name}`, html: I.pin }) : null;
      pinBtn?.addEventListener('click', (e) => { e.stopPropagation(); setPin(p, false); });
      const lastPin = pin && !pins.has(ps[i + 1]?.key);
      const row = h('div', { class: 'pm-row' + (p.key === chosen ? ' on' : '') + (p.exists || p.where === 'drive' ? '' : ' missing') + (cur ? ' open' : '') + (pin ? ' pinned' : '') + (lastPin ? ' last-pin' : ''), role: 'option', 'aria-selected': String(p.key === chosen), 'data-key': p.key, draggable: 'true' },
        cloud,
        h('span', { class: 'pm-name' }, h('span', { class: 'pm-label', title: p.title && p.title !== p.name ? `${p.name} (title: ${p.title})` : p.name }, p.name), cur ? h('span', { class: 'pm-tag cur' }, 'OPEN') : null, pinBtn),
        h('span', { class: 'pm-kind' }, kind),
        h('span', { class: 'pm-where hint', title: p.path || '' }, p.folder && folder === 'all' ? h('span', { class: 'pm-in' }, names.get(p.folder)) : null, where),
        h('span', { class: 'pm-when', title: p.modified ? new Date(p.modified).toLocaleString() : '' }, p.exists || p.where === 'drive' ? (p.modified ? ago(p.modified) : '') : 'missing'),
        acts);
      row.addEventListener('click', (e) => { if (e.target.closest('[contenteditable="plaintext-only"]')) return; chosen = p.key; markChosen(); list.focus({ preventScroll: true }); });
      row.addEventListener('dblclick', (e) => { if (e.target.closest('.pm-acts, .pm-cloud, [contenteditable="plaintext-only"]')) return; chosen = p.key; openChosen(); });
      row.addEventListener('contextmenu', (e) => { e.preventDefault(); chosen = p.key; markChosen(); menuAt(e.clientX, e.clientY, rowItems(p)); });
      row.addEventListener('dragstart', (e) => { dragging = { project: p, pinned: pin }; chosen = p.key; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.name); row.classList.add('dragging'); });
      row.addEventListener('dragend', () => { dragging = null; row.classList.remove('dragging'); clearDrop(); });
      // Custom: a project dragged onto another goes above or below it (among the pinned, or the rest).
      const below = (e) => e.clientY > row.getBoundingClientRect().top + row.offsetHeight / 2;
      const canPlace = () => sort.by === 'custom' && dragging?.project && dragging.project.key !== p.key && dragging.pinned === pin;
      row.addEventListener('dragover', (e) => {
        if (!canPlace()) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const b = below(e);
        if (!row.classList.contains(b ? 'drop-below' : 'drop-above')) { clearDrop(); row.classList.add(b ? 'drop-below' : 'drop-above'); }
      });
      row.addEventListener('dragleave', (e) => { if (!row.contains(e.relatedTarget)) row.classList.remove('drop-above', 'drop-below'); });
      row.addEventListener('drop', (e) => { if (!canPlace()) return; e.preventDefault(); const b = below(e); clearDrop(); place(dragging.project, p, b); dragging = null; });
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
    if (p.where === 'drive') bits.push(h('span', { class: 'pm-path' }, `In Google Drive only. Open or Download keeps a copy in ${data.defaultDir}.`));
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
    paintOpen();
  }

  // ---- menus ------------------------------------------------------------------------------------
  function rowItems(p) {
    const drive = p.where === 'drive', open = isOpenDoc(p), pin = pinned().has(p.key);
    // Move to: one of STET's folders (or a new one), or (one on this computer) another place on the disk.
    const to = () => Promise.resolve([
      ...data.folders.map((f) => ({ pick: true, label: '\u2003'.repeat(f.depth) + f.name, current: p.folder === f.id, title: `File it in ${f.name}`, run: () => fileIn([p], f.id) })),
      ...(p.folder ? [{ label: 'Out of Its Folder', title: 'In no folder: under All Projects only', run: () => fileIn([p], null) }] : []),
      ...(data.folders.length || p.folder ? ['-'] : []),
      { label: 'New Folder…', title: 'A new folder, with this project in it', run: () => addFolder(null, [p]) },
      ...(drive ? [] : ['-', { label: 'Location…', title: 'Move the file to another folder on this computer (its backups go with it)', disabled: !p.exists, run: () => move(p) }]),
    ]);
    const pinItem = { label: pin ? 'Unpin' : 'Pin to Top', title: pin ? `Back among the others in ${viewName()}` : `Always at the top of ${viewName()}, whatever the order`, run: () => setPin(p, !pin) };
    const bin = (label) => ({ label, display: 'Delete', disabled: open, run: () => { const b = moreOf(p); if (b) armTrash(b, p); } });
    if (drive) return [
      { label: 'Open', title: 'Download it to this computer and open it', run: () => { chosen = p.key; openChosen(); } },
      { label: 'Download to This Computer', run: () => download(p) },
      '-',
      { label: 'Rename', display: 'F2', run: () => renameRow(p) },
      { label: 'Move to', sub: to, run: () => {} },
      { label: 'Duplicate', title: 'A copy beside it in Google Drive', run: () => duplicate(p) },
      '-',
      { label: 'Show in Google Drive', run: () => act('projects:drive', 'show', p.driveId) },
      '-',
      pinItem,
      '-',
      { label: 'Take Off the List', run: () => forget(p) },
      bin(`Move to ${DRIVE_BIN}…`),
    ];
    if (!p.exists) return [{ label: 'Find It…', run: () => locate(p) }, { label: 'Move to', sub: to, run: () => {} }, '-', pinItem, '-', { label: 'Take Off the List', run: () => forget(p) }];
    const signedIn = data.drive.signedIn;
    return [
      { label: open ? 'Already Open' : 'Open', disabled: open, run: () => { chosen = p.key; openChosen(); } },
      '-',
      { label: 'Rename', display: 'F2', run: () => renameRow(p) },
      { label: 'Move to', sub: to, run: () => {} },
      { label: 'Duplicate', run: () => duplicate(p) },
      '-',
      { label: SHOW, run: () => api.invoke('shell:reveal', p.path) },
      { label: 'Show Backups', run: () => api.invoke('projects:backups', p.path) },
      '-',
      pinItem,
      { label: p.sync === 'out' || p.sync === 'none' || !signedIn ? 'Sync with Google Drive' : 'Stop Syncing', disabled: !signedIn || p.damaged, run: () => syncOne(p) },
      '-',
      { label: 'Take Off the List', run: () => forget(p) },
      bin(`Move to ${BIN}…`),
    ];
  }
  const moreOf = (p) => list.querySelector(`[data-key="${CSS.escape(p.key)}"] .pm-more`);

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
    const b = moreOf(p);
    if (!b) return;
    if (b.classList.contains('armed')) arm(b, () => trash(p)); else armTrash(b, p);
  }

  // The bin: the row's last button turns into the bin, armed; a second press moves it there.
  function armTrash(btn, p) {
    const where = p.where === 'drive' ? DRIVE_BIN : `the ${BIN}`;
    arm(btn, () => trash(p), { icon: I.trash, title: `Press again to move “${p.name}” to ${where}${p.where === 'drive' ? '' : ' (its backups are kept)'}` });
    say(`Press the bin again to move “${p.name}” to ${where}. You can restore it from there.`);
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

  /** Projects filed in folder `id` (null: out of their folder): those here by path, those in Drive there. */
  async function fileIn(ps, id) {
    const here = ps.filter((p) => p.where === 'here').map((p) => p.path);
    if (here.length) await api.invoke('projects:place', here, id);
    for (const p of ps.filter((x) => x.where === 'drive')) { const r = await api.invoke('projects:drive', 'place', p.driveId, id); if (!r.ok) say(r.error); }
    await load(false);
  }
  const dropOn = (id) => {
    const d = dragging;
    dragging = null;
    if (!d) return;
    if (d.folder) act('projects:folder-move', d.folder, id);
    else fileIn([d.project], id);
  };
  /** Custom: `p` dragged above (or below) `target`; the order kept is the view's, top to bottom unreversed. */
  function place(p, target, after) {
    const pins = pinned(), mine = pins.has(p.key);
    const keys = shown().filter((x) => pins.has(x.key) === mine && x.key !== p.key).map((x) => x.key);
    keys.splice(keys.indexOf(target.key) + (after ? 1 : 0), 0, p.key);
    const seq = sort.reverse ? keys.reverse() : keys;
    data.order = [...seq, ...(data.order || []).filter((k) => !seq.includes(k))]; // (at once; the main process keeps the rest in place)
    renderList();
    act('projects:arrange', seq);
  }
  function setPin(p, on) {
    const view = folder;
    data.pins = { ...(data.pins || {}), [view]: on ? [...(data.pins?.[view] || []), p.key] : (data.pins?.[view] || []).filter((k) => k !== p.key) };
    renderList();
    act('projects:pin', p.key, view, on);
  }
  const move = async (p) => {
    const r = await pathJob(p, 'projects:move');
    const n = r?.ok && !r.same && !r.warning && data.projects.find((x) => x.path === r.path);
    if (n) say(`“${n.name}” is in ${n.dir} now.`);
    return r;
  };
  const locate = (p) => pathJob(p, 'projects:locate');
  const duplicate = async (p) => {
    if (p.where === 'drive') {
      say('Copying in Google Drive…');
      const r = await api.invoke('projects:drive', 'copy', p.driveId);
      if (!r.ok) return say(r.error);
      await load(true);
      return say(`A copy of “${p.name}” is beside it in Google Drive.`);
    }
    const r = await act('projects:duplicate', p.path);
    if (r.ok) { const n = data.projects.find((x) => x.path === r.path); if (n) { chosen = n.key; render(); say(`“${n.name}” made beside it.`); } }
  };
  const forget = async (p) => {
    const r = p.where === 'drive' ? await act('projects:drive', 'forget', p.driveId) : await act('projects:forget', p.path);
    if (r.ok) say(p.where === 'drive' ? `“${p.name}” is off the list. It stays in Google Drive.` : `“${p.name}” is off the list. Its file is kept; opening it puts it back.`);
  };
  const trash = async (p) => {
    if (isOpenDoc(p)) return say(`“${p.name}” is open. Open another project first, then move this one to the ${BIN}.`);
    const r = p.where === 'drive' ? await act('projects:drive', 'trash', p.driveId) : await act('projects:trash', p.path);
    if (r.ok) say(`“${p.name}” is in ${p.where === 'drive' ? DRIVE_BIN : `the ${BIN}`}.`);
  };
  /** One only in Drive brought to this computer; resolves with its path there (or null). */
  async function download(p) {
    say('Downloading…');
    const r = await api.invoke('drive:download', p.driveId);
    if (!r.ok) { say(r.error); return null; }
    await load(false);
    const n = data.projects.find((x) => x.path === r.path);
    if (n) { chosen = n.key; render(); }
    say(`“${p.name}” is on this computer now.`);
    return r.path;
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
    editInPlace(el, p.name, (name) => (p.where === 'drive' ? act('projects:drive', 'rename', p.driveId, name) : pathJob(p, 'projects:rename', name)));
  }
  const renameFolder = (id, el) => { const f = data.folders.find((x) => x.id === id); if (f) editInPlace(el, f.name, (name) => act('projects:folder-rename', id, name)); };
  async function addFolder(parent = folder !== 'all' ? folder : null, ps = null) {
    const r = await api.invoke('projects:folder-add', 'New Folder', parent);
    if (!r.ok) return say(r.error);
    if (ps) await fileIn(ps, r.id);
    folder = ps ? folder : r.id;
    await load(false);
    renameFolder(r.id, side.querySelector(`[data-f="${CSS.escape(r.id)}"] .pm-fn`));
  }
  const removeFolder = async (id) => { const f = data.folders.find((x) => x.id === id); await act('projects:folder-remove', id); if (f) say(`Folder “${f.name}” deleted. Its projects are kept, one level up.`); };

  async function openChosen() {
    const p = sel();
    if (!p) return;
    if (p.where === 'drive') { const file = await download(p); if (file) closeDlg?.(file); return; }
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
        // (one only in Google Drive: downloaded first, then opened)
        openBtn.addEventListener('click', (e) => { const p = sel(); if (p && p.where === 'drive') { e.stopImmediatePropagation(); openChosen(); } }, true);
        dlg.querySelector('h2').appendChild(titleSub);
        render();
        search.focus();
      },
    });
  } finally { unhook(); }
}
