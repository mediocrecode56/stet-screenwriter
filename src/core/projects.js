// The Project Manager's own records (File > Project Manager): the folders the writer sorts projects
// into, which project is in which, the projects it has seen, and the ones taken off its list. Pure: no
// disk, no DOM, so the main process (main/projects.js) keeps it on disk and the tests run it in Node.
//
// The folders are STET's own, not folders on the disk: a project can live anywhere (Documents, a USB
// stick, the desktop) and still be filed under "Features / Drafts" here. Google Drive mirrors them as
// folders inside its STET folder. Moving a file on the disk is a separate action (Move to…).
//
// State: { folders: { id: { name, parent } }, place: { key: folderId }, known: { key: path },
//          hidden: { key: true } }. A key is a file's path as the system compares it (main/drive.js fileKey).

export const MAX_NAME = 60;
export const MAX_DEPTH = 6;

export function emptyState() { return { folders: {}, place: {}, known: {}, hidden: {} }; }

/** A state read from disk, with anything malformed dropped (a folder whose parent is gone moves to the top). */
export function cleanState(raw) {
  const s = emptyState();
  if (!raw || typeof raw !== 'object') return s;
  const obj = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
  for (const [id, f] of Object.entries(obj(raw.folders))) {
    if (!/^[\w-]{1,40}$/.test(id) || !f || typeof f.name !== 'string' || !cleanName(f.name)) continue;
    s.folders[id] = { name: cleanName(f.name), parent: typeof f.parent === 'string' ? f.parent : null };
  }
  for (const [id, f] of Object.entries(s.folders)) {
    if (f.parent && (!s.folders[f.parent] || chainOf(s, f.parent).some((c) => c.id === id))) f.parent = null; // (gone, or a loop)
  }
  for (const [k, p] of Object.entries(obj(raw.known))) if (typeof p === 'string' && p) s.known[k] = p;
  for (const [k, id] of Object.entries(obj(raw.place))) if (s.folders[id]) s.place[k] = id;
  for (const [k, on] of Object.entries(obj(raw.hidden))) if (on === true) s.hidden[k] = true;
  return s;
}

/** A folder or project name as kept: one line, no characters a file name can't hold, at most MAX_NAME. */
export function cleanName(s) {
  return String(s ?? '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, MAX_NAME).trim();
}

/** `name`, or "name 2", "name 3"… the first one not in `taken` (compared without case). */
export function uniqueName(taken, name) {
  const used = new Set([...taken].map((n) => n.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  for (let i = 2; ; i++) if (!used.has(`${name} ${i}`.toLowerCase())) return `${name} ${i}`;
}

const kids = (s, parent) => Object.entries(s.folders).filter(([, f]) => f.parent === parent);
const clone = (s) => ({ folders: { ...s.folders }, place: { ...s.place }, known: { ...s.known }, hidden: { ...s.hidden } });

/** The folders from the top down to `id`: [{ id, name }] ([] for the top, or a folder that isn't there). */
export function chainOf(s, id) {
  const out = [], seen = new Set();
  while (id && s.folders[id] && !seen.has(id)) { seen.add(id); out.unshift({ id, name: s.folders[id].name }); id = s.folders[id].parent; }
  return out;
}

/** `id` and every folder inside it, at any depth. */
export function within(s, id) {
  const out = new Set([id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const [fid, f] of Object.entries(s.folders)) if (!out.has(fid) && out.has(f.parent)) { out.add(fid); grew = true; }
  }
  return out;
}

/** How deep the folders inside `id` go below it (0: none). */
function depthBelow(s, id) {
  let d = 0;
  for (const [fid] of kids(s, id)) d = Math.max(d, 1 + depthBelow(s, fid));
  return d;
}

/** A new folder in `parent` (null: the top): { state, id } or { error }. Its name is made unique among its neighbours. */
export function addFolder(s, name, parent = null, id = newId()) {
  const n = cleanName(name);
  if (!n) return { error: 'A folder needs a name.' };
  if (parent && !s.folders[parent]) return { error: 'That folder is no longer there.' };
  if (chainOf(s, parent).length >= MAX_DEPTH) return { error: `Folders go at most ${MAX_DEPTH} deep.` };
  const t = clone(s);
  t.folders[id] = { name: uniqueName(kids(s, parent).map(([, f]) => f.name), n), parent };
  return { state: t, id };
}

export function renameFolder(s, id, name) {
  const n = cleanName(name);
  if (!s.folders[id]) return { error: 'That folder is no longer there.' };
  if (!n) return { error: 'A folder needs a name.' };
  if (n === s.folders[id].name) return { state: s };
  const t = clone(s), parent = s.folders[id].parent;
  t.folders[id] = { ...s.folders[id], name: uniqueName(kids(s, parent).filter(([fid]) => fid !== id).map(([, f]) => f.name), n) };
  return { state: t };
}

/** Folder `id` into `parent` (null: the top). Never into itself or a folder inside it. */
export function moveFolder(s, id, parent = null) {
  if (!s.folders[id]) return { error: 'That folder is no longer there.' };
  if (parent && !s.folders[parent]) return { error: 'That folder is no longer there.' };
  if (parent && within(s, id).has(parent)) return { error: 'A folder can’t go inside itself.' };
  if (s.folders[id].parent === parent) return { state: s };
  if (chainOf(s, parent).length + 1 + depthBelow(s, id) > MAX_DEPTH) return { error: `Folders go at most ${MAX_DEPTH} deep.` };
  const t = clone(s);
  t.folders[id] = { name: uniqueName(kids(s, parent).map(([, f]) => f.name), s.folders[id].name), parent };
  return { state: t };
}

/** Folder `id` removed: what it held (folders and projects) goes up to its parent. No project is touched. */
export function removeFolder(s, id) {
  if (!s.folders[id]) return { state: s, moved: [] };
  const t = clone(s), parent = s.folders[id].parent;
  delete t.folders[id];
  for (const [fid, f] of Object.entries(t.folders)) if (f.parent === id) t.folders[fid] = { name: uniqueName(kids(t, parent).filter(([x]) => x !== fid).map(([, g]) => g.name), f.name), parent };
  const moved = [];
  for (const [k, fid] of Object.entries(t.place)) if (fid === id) { moved.push(k); if (parent) t.place[k] = parent; else delete t.place[k]; }
  return { state: t, moved };
}

/** Project `key` filed in `folder` (null: none). */
export function placeProject(s, key, folder = null) {
  if (folder && !s.folders[folder]) return { error: 'That folder is no longer there.' };
  if ((s.place[key] || null) === folder) return { state: s };
  const t = clone(s);
  if (folder) t.place[key] = folder; else delete t.place[key];
  return { state: t };
}

/** A project seen (opened, saved, made): known, and back on the list if it had been taken off. */
export function remember(s, key, file) {
  if (s.known[key] === file && !s.hidden[key]) return s;
  const t = clone(s);
  t.known[key] = file;
  delete t.hidden[key];
  return t;
}

/** A project taken off the list (its file untouched). Its folder is forgotten too. */
export function hide(s, key) {
  const t = clone(s);
  t.hidden[key] = true;
  delete t.known[key];
  delete t.place[key];
  return t;
}

/** A project now at another path (renamed, moved, found again): everything about it follows. */
export function retarget(s, fromKey, toKey, file) {
  const t = clone(s);
  if (fromKey !== toKey) {
    if (t.place[fromKey]) t.place[toKey] = t.place[fromKey];
    delete t.place[fromKey];
    delete t.known[fromKey];
    delete t.hidden[fromKey];
  }
  t.known[toKey] = file;
  delete t.hidden[toKey];
  return t;
}

/** Folder tree for display: [{ id, name, depth, parent }] in order, each folder's children after it, by name. */
export function folderList(s) {
  const out = [];
  const walk = (parent, depth) => {
    for (const [id, f] of kids(s, parent).sort((a, b) => a[1].name.localeCompare(b[1].name, undefined, { numeric: true, sensitivity: 'base' }))) {
      out.push({ id, name: f.name, parent, depth });
      walk(id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/** The projects a view shows: in `folder` ('all', 'none' for unfiled, or a folder id with all inside it),
 *  of `show` ('all', 'synced', 'unsynced'), matching `query` (in its name or path), sorted by `sort`
 *  ('recent', 'name'). Each project: { key, name, path, folder, sync, modified }. */
export function viewOf(s, projects, { folder = 'all', show = 'all', query = '', sort = 'recent' } = {}) {
  const inside = folder !== 'all' && folder !== 'none' && s.folders[folder] ? within(s, folder) : null;
  const q = query.trim().toLowerCase();
  const list = projects.filter((p) => {
    if (folder === 'none' && p.folder) return false;
    if (inside && !inside.has(p.folder)) return false;
    if (show === 'synced' && p.sync !== 'synced') return false;
    if (show === 'unsynced' && (p.sync === 'synced' || p.where === 'drive')) return false;
    return !q || p.name.toLowerCase().includes(q) || (p.path || '').toLowerCase().includes(q);
  });
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  return list.sort(sort === 'name' ? byName : (a, b) => (b.modified || 0) - (a.modified || 0) || byName(a, b));
}

/** How many projects each folder holds, counting those in folders inside it: { id: n, all, none }. */
export function counts(s, projects) {
  const c = { all: projects.length, none: 0 };
  for (const id of Object.keys(s.folders)) c[id] = 0;
  for (const p of projects) {
    if (!p.folder || !s.folders[p.folder]) { c.none++; continue; }
    for (const f of chainOf(s, p.folder)) c[f.id]++;
  }
  return c;
}

let seq = 0;
export function newId() { return 'f' + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6); }
