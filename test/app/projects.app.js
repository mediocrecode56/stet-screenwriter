// File > Project Manager in the real app, against a stand-in for Google (test/helpers/fake-drive.js):
// every project listed wherever it is, a folder made and a project dragged into it, the open project
// renamed from there (the window, Open Recent and its backups follow), Sync All (the folder mirrored in
// Google Drive), and taking a project off the list.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { App, scratch, userData } from './harness.js';
import { encode } from '../../src/main/container.js';
import { createBackup, backupDirFor, listBackups } from '../../src/main/files.js';
import { serialize } from '../../src/core/serialize.js';
import { newDocument, makeBlock } from '../../src/core/model.js';
import { fakeDrive } from '../helpers/fake-drive.js';

let g, tmp, away, shelf, app, open;
const rows = () => app.eval(`[...document.querySelectorAll('#overlay .pm-row .pm-label')].map((e) => e.textContent)`);
const row = (name) => `[...document.querySelectorAll('#overlay .pm-row')].find((r) => r.querySelector('.pm-label').textContent === ${JSON.stringify(name)})`;

before(async () => {
  g = await fakeDrive();
  tmp = await scratch('stet-pm');
  away = path.join(tmp, 'elsewhere');
  shelf = path.join(tmp, 'shelf'); // where Location… moves a project (the folder picker's answer)
  await fs.mkdir(away, { recursive: true });
  await fs.mkdir(shelf, { recursive: true });
  const d = newDocument();
  d.blocks = [makeBlock('action', 'Far away.')];
  await fs.writeFile(path.join(away, 'Far.stet'), await encode(serialize(d)));
  app = await App.launch({ userData: await userData({ 'settings.json': { defaultDir: tmp, recent: [{ path: path.join(away, 'Far.stet'), name: 'Far', opened: Date.now() - 86400000 }] } }), env: { STET_DRIVE_URL: g.base, STET_TEST_PICK_DIR: shelf } });
  await app.until('!!__stet.session.doc');
  await app.eval('__stet.session.autosaveDelay = 40');
  await app.load([['scene', 'INT. HALL - NIGHT'], ['action', 'Footsteps.']]);
  open = path.join(tmp, 'Hall.stet');
  assert.equal((await app.saveTo(open)).ok, true);
});
after(async () => { await app?.close(); await g?.close(); });

test('every project is listed, wherever it is; a folder is made and a project dragged into it', async () => {
  void app.eval('__stet.openProjects()');
  await app.until(`document.querySelectorAll('#overlay .pm-row').length >= 2`, { what: 'the projects' });
  assert.deepEqual((await rows()).sort(), ['Far', 'Hall']);
  assert.match(await app.eval(`${row('Hall')}.textContent`), /OPEN/, 'the open one says so');
  // A new folder, named in place.
  await app.clickOn('#overlay .pm-newf');
  await app.until(`document.activeElement?.classList.contains('pm-fn')`, { what: 'the folder name field' });
  await app.type('Features');
  await app.key('Enter');
  await app.until(`[...document.querySelectorAll('#overlay .pm-f.user .pm-fn')].some((e) => e.textContent === 'Features')`, { what: 'the folder' });
  // The new folder is the one shown (empty); back to All Projects, and Far dragged onto it (the drag as
  // the page sees it: dragstart on the row, drop on the folder).
  await app.eval(`[...document.querySelectorAll('#overlay .pm-f')][0].click()`);
  await app.until(`!!(${row('Far')})`, { what: 'all projects again' });
  await app.eval(`(() => {
    const dt = new DataTransfer(), r = ${row('Far')}, f = [...document.querySelectorAll('#overlay .pm-f.user')].find((e) => e.textContent.includes('Features'));
    r.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }));
    f.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
    f.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    r.dispatchEvent(new DragEvent('dragend', { dataTransfer: dt, bubbles: true }));
  })()`);
  await app.until(`[...document.querySelectorAll('#overlay .pm-f.user')].find((e) => e.textContent.includes('Features'))?.querySelector('.pm-fc').textContent === '1'`, { what: 'one project in the folder' });
  await app.eval(`[...document.querySelectorAll('#overlay .pm-f.user')].find((e) => e.textContent.includes('Features')).click()`);
  await app.until(`document.querySelectorAll('#overlay .pm-row').length === 1`);
  assert.deepEqual(await rows(), ['Far']);
});

test('the open project renamed from here: the file, the window and Open Recent follow', async () => {
  await app.eval(`[...document.querySelectorAll('#overlay .pm-f')][0].click()`); // All Projects
  await app.until(`!!(${row('Hall')})`);
  assert.equal(await app.eval(`!!${row('Hall')}.querySelector('.pm-rename, .pm-move, .pm-dup')`), false, 'rename, move and duplicate only in the menu');
  await app.eval(`${row('Hall')}.click()`);
  await app.key('F2');
  await app.until(`document.activeElement?.classList.contains('pm-label')`, { what: 'the name field' });
  await app.key('Mod+a');
  await app.type('Grand Hall');
  await app.key('Enter');
  const renamed = path.join(tmp, 'Grand Hall.stet');
  await app.until(`__stet.session.path === ${JSON.stringify(renamed)}`, { what: 'the window on the new path' });
  await fs.access(renamed);
  await assert.rejects(fs.access(open));
  await app.until(`!!(${row('Grand Hall')})`, { what: 'the new name listed' });
  const recent = await app.eval('__stet.api.invoke("recent:list")');
  assert.ok(recent.some((r) => r.path === renamed) && !recent.some((r) => r.path === open), 'Open Recent follows');
  open = renamed;
  // Typing goes on into the renamed file.
  await app.key('Escape');
  await app.noDialog();
  await app.eval('__stet.input.focus()');
  await app.key('Mod+End');
  await app.type(' Doors.');
  await app.until('!__stet.session.dirty', { what: 'saved' });
  await assert.rejects(fs.access(path.join(tmp, 'Hall.stet')), 'never written back under the old name');
});

test('Sync All: every project goes to Google Drive, the filed one into the same folder there', async () => {
  await app.eval('__stet.drive.connect()');
  await app.until('__stet.drive.connected', { what: 'connected' });
  void app.eval('__stet.openProjects()');
  await app.until(`!!(${row('Far')})`);
  await app.until(`!!document.querySelector('#overlay .pm-syncall') && document.querySelector('#overlay .pm-syncall').textContent === 'SYNC ALL'`);
  await app.clickOn('#overlay .pm-syncall');
  await app.until(`[...document.querySelectorAll('#overlay .pm-row .pm-cloud')].every((c) => c.classList.contains('d-synced'))`, { timeout: 15000, what: 'every cloud filled' });
  const far = [...g.files.values()].find((f) => f.name === 'Far.stet');
  assert.ok(far, 'Far is in Drive');
  assert.equal(g.files.get(far.parents[0]).name, 'Features', 'in the same folder there');
  assert.ok([...g.files.values()].some((f) => f.name === 'Grand Hall.stet'));
  assert.match(await app.eval(`document.querySelector('#overlay .dlg h2 small').textContent`), /2 synced/);
});

// A menu item at its middle, clicked for real: what is under the pointer there must be the menu, not
// the window behind it (menus drawn under the Project Manager closed it instead).
async function clickItem(sel, label) {
  const r = await app.eval(`(() => { const m = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.startsWith(${JSON.stringify(label)})); if (!m) return null; const b = m.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2; const at = document.elementFromPoint(x, y); return { x, y, hit: m.contains(at), at: at ? at.className + " < " + at.parentElement?.className : null }; })()`);
  assert.ok(r, `the item ${label}`);
  assert.equal(r.hit, true, `${label} is in front, under the pointer (${JSON.stringify(r)})`);
  await app.click(r.x, r.y);
  await app.until(`!document.querySelector('.menu')`, { what: 'the menu gone' }); // (faded out: the next one is the only one)
}

test('right-click: Move to a folder, or to another Location on the disk; the ⋯ button opens the same menu', async () => {
  await app.key('Escape'); // (the window the last test left open)
  await app.noDialog();
  void app.eval('__stet.openProjects()');
  await app.until(`!!(${row('Grand Hall')})`, { what: 'the projects' });
  // The ⋯ button: its menu in front of the window, and a second press closes it.
  await app.eval(`${row('Grand Hall')}.click()`);
  await app.clickOn('#overlay .pm-row.on .pm-more');
  await app.until(`[...document.querySelectorAll('.menu .mi')].some((m) => m.textContent.startsWith('Move to'))`, { what: 'the menu' });
  assert.equal(await app.eval(`getComputedStyle(document.querySelector('.menu')).zIndex > getComputedStyle(document.getElementById('overlay')).zIndex`), true);
  await app.clickOn('#overlay .pm-row.on .pm-more');
  await app.until(`!document.querySelector('.menu')`, { what: 'the menu closed' });
  // Escape closes the menu only, never the window under it.
  const r = await app.rect(`#overlay .pm-row.on .pm-label`);
  await app.click(r.x, r.y, { button: 'right' });
  await app.until(`!!document.querySelector('.menu')`);
  await app.key('Escape');
  await app.until(`!document.querySelector('.menu')`);
  assert.equal(await app.eval(`document.getElementById('overlay').hidden`), false, 'the window stays');
  // Move to > the folder.
  await app.click(r.x, r.y, { button: 'right' });
  await app.until(`[...document.querySelectorAll('.menu .mi')].some((m) => m.textContent.startsWith('Move to'))`);
  await app.eval(`[...document.querySelectorAll('.menu > .mi')].find((m) => m.textContent.startsWith('Move to')).dispatchEvent(new MouseEvent('mouseenter'))`);
  await app.until(`!!document.querySelector('.menu .msub')`, { what: 'the folders' });
  assert.deepEqual(await app.eval(`[...document.querySelectorAll('.menu .msub .mi')].map((m) => m.textContent.trim())`), ['Features', 'New Folder…', 'Location…']);
  await clickItem('.menu .msub .mi', 'Features');
  await app.until(`[...document.querySelectorAll('#overlay .pm-f.user')].find((e) => e.textContent.includes('Features'))?.querySelector('.pm-fc').textContent === '2'`, { what: 'filed in Features' });
  // Move to > Location…: the file and its backups to another folder; the window, Open Recent and the
  // Project Manager follow, and it stays in its STET folder.
  await createBackup(backupDirFor(open), 'Grand Hall', '{}');
  await app.eval(`(() => { const r = ${row('Grand Hall')}; r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 300, clientY: 300 })); })()`);
  await app.until(`[...document.querySelectorAll('.menu > .mi')].some((m) => m.textContent.startsWith('Move to'))`);
  await app.eval(`[...document.querySelectorAll('.menu > .mi')].find((m) => m.textContent.startsWith('Move to')).dispatchEvent(new MouseEvent('mouseenter'))`);
  await app.until(`!!document.querySelector('.menu .msub')`);
  await clickItem('.menu .msub .mi', 'Location…');
  const moved = path.join(shelf, 'Grand Hall.stet');
  await app.until(`__stet.session.path === ${JSON.stringify(moved)}`, { what: 'the window on the new path' });
  await fs.access(moved);
  await assert.rejects(fs.access(open));
  assert.equal((await listBackups(backupDirFor(moved))).length, 1, 'its backups went with it');
  await assert.rejects(fs.access(backupDirFor(open)), 'nothing left behind');
  await app.until(`${row('Grand Hall')}?.querySelector('.pm-where').textContent.endsWith(${JSON.stringify(shelf)})`, { what: 'listed at the new place' });
  assert.match(await app.eval(`document.querySelector('#overlay .pm-status').textContent`), /is in .* now/);
  const recent = await app.eval('__stet.api.invoke("recent:list")');
  assert.ok(recent.some((x) => x.path === moved) && !recent.some((x) => x.path === open), 'Open Recent follows');
  const listed = await app.eval('__stet.api.invoke("projects:list", { remote: false })');
  assert.equal(listed.projects.find((x) => x.path === moved).folder, listed.folders.find((f) => f.name === 'Features').id, 'still in its STET folder');
  open = moved;
  await app.key('Escape');
  await app.noDialog();
  // Typing goes on into the moved file.
  await app.eval('__stet.input.focus()');
  await app.key('Mod+End');
  await app.type(' Moved.');
  await app.until('!__stet.session.dirty', { what: 'saved' });
  await assert.rejects(fs.access(path.join(tmp, 'Grand Hall.stet')), 'never written back at the old place');
});

test('a narrow window keeps the row buttons in reach; Delete arms the bin; a project the folder hides is not chosen', async () => {
  void app.eval('__stet.openProjects()');
  await app.until(`!!(${row('Far')})`, { what: 'the projects' });
  await app.eval(`${row('Far')}.click()`);
  await app.size({ width: 760, height: 560 });
  try {
    await app.until(`(() => { const b = document.querySelector('#overlay .pm-row.on .pm-more').getBoundingClientRect(), l = document.querySelector('#overlay .pm-list').getBoundingClientRect(); return b.width > 0 && b.right <= l.right + 0.5; })()`, { what: 'the ⋯ button inside the list' });
  } finally { await app.size(); }
  // Delete: the bin armed on the row (a press anywhere else takes it back; nothing moved).
  await app.eval(`document.querySelector('#overlay .pm-list').focus()`);
  await app.key('Delete');
  await app.until(`document.querySelector('#overlay .pm-row.on .pm-more').classList.contains('armed')`, { what: 'the bin armed' });
  await app.clickOn('#overlay .pm-search');
  await app.until(`!document.querySelector('#overlay .armed')`, { what: 'the bin taken back' });
  await fs.access(path.join(away, 'Far.stet'));
  // A search that hides Far: it is no longer the one Open opens.
  await app.type('Hall');
  await app.until(`!(${row('Far')})`, { what: 'Far hidden' });
  assert.equal(await app.eval(`[...document.querySelectorAll('#overlay .dlg button')].find((b) => /^open$/i.test(b.textContent)).disabled`), true);
  assert.equal(await app.eval(`!!document.querySelector('#overlay .pm-f[data-f="none"]')`), false, 'no Not in a Folder');
  await app.key('Escape');
  await app.noDialog();
});

test('taken off the list: the file is kept, and Open Recent forgets it', async () => {
  void app.eval('__stet.openProjects()');
  await app.until(`!!(${row('Far')})`, { what: 'the projects' });
  await app.eval(`(() => { const r = ${row('Far')}; r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 300, clientY: 300 })); })()`);
  await app.until(`[...document.querySelectorAll('.menu .mi')].some((m) => m.textContent.startsWith('Take Off the List'))`, { what: 'the menu' });
  await app.eval(`[...document.querySelectorAll('.menu .mi')].find((m) => m.textContent.startsWith('Take Off the List')).dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))`);
  await app.until(`!(${row('Far')})`, { what: 'off the list' });
  await fs.access(path.join(away, 'Far.stet'));
  const recent = await app.eval('__stet.api.invoke("recent:list")');
  assert.ok(!recent.some((r) => r.name === 'Far'));
  await app.key('Escape');
  await app.noDialog();
});

test('one only in Google Drive has the whole menu; pins stay on top; the columns sort and widen', async () => {
  const stet = [...g.files.values()].find((f) => f.name === 'STET');
  const bytes = [...g.files.values()].find((f) => f.name === 'Grand Hall.stet').bytes;
  g.files.set('cloudy', { id: 'cloudy', name: 'Cloudy.stet', mimeType: 'application/octet-stream', parents: [stet.id], bytes, modifiedTime: new Date().toISOString() });
  void app.eval('__stet.openProjects()');
  await app.until(`!!(${row('Cloudy')})`, { what: 'the one only in Drive' });
  // (the open one's menu: what can't be done is greyed and can't be pressed)
  await app.eval(`(() => { const r = ${row('Grand Hall')}; r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 300, clientY: 200 })); })()`);
  await app.until(`!!document.querySelector('.menu')`);
  assert.deepEqual(await app.eval(`[...document.querySelectorAll('.menu > .mi.disabled')].map((m) => m.textContent.trim().split(/Delete$/)[0])`), ['Already Open', `Move to ${process.platform === 'darwin' ? 'Trash' : 'Recycle Bin'}…`]);
  await app.key('Escape');
  await app.until(`!document.querySelector('.menu')`);
  await app.eval(`(() => { const r = ${row('Cloudy')}; r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 300, clientY: 200 })); })()`);
  await app.until(`!!document.querySelector('.menu')`, { what: 'its menu' });
  const items = await app.eval(`[...document.querySelectorAll('.menu > .mi')].map((m) => m.textContent.trim())`);
  for (const want of ['Open', 'Download to This Computer', 'Rename', 'Move to', 'Duplicate', 'Show in Google Drive', 'Pin to Top', 'Take Off the List', 'Move to Google Drive’s Bin…']) assert.ok(items.some((t) => t.startsWith(want)), `${want} in ${JSON.stringify(items)}`);
  await app.eval(`[...document.querySelectorAll('.menu .mi')].find((m) => m.textContent.startsWith('Pin to Top')).dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))`);
  await app.until(`${row('Cloudy')}?.classList.contains('pinned') && document.querySelector('#overlay .pm-row') === ${row('Cloudy')}`, { what: 'pinned, at the top' });
  assert.equal(await app.eval(`!!(${row('Far')})`), false, 'taken off the list: its copy in Drive is not listed either');
  // Sorted by name, Z to A (a heading pressed twice): Grand Hall would come first, but the pinned one stays on top.
  const order = `JSON.stringify([...document.querySelectorAll('#overlay .pm-row .pm-label')].map((e) => e.textContent).filter((t) => t === 'Cloudy' || t === 'Grand Hall'))`;
  assert.equal(await app.eval(`!!document.querySelector('#overlay .pm-seg')`), false, 'no Recent / A–Z / Custom buttons');
  assert.deepEqual(await app.eval(`[...document.querySelectorAll('#overlay .pm-h .pm-hl')].map((e) => e.textContent)`), ['NAME', 'TYPE', 'LOCATION', 'CREATED', 'LAST MODIFIED']);
  await app.eval(`document.querySelector('#overlay .pm-h[data-c="name"] .pm-sort').click()`);
  await app.until(`document.querySelector('#overlay .pm-h[data-c="name"]').getAttribute('aria-sort') === 'ascending'`, { what: 'by name, A to Z' });
  await app.eval(`document.querySelector('#overlay .pm-h[data-c="name"] .pm-sort').click()`);
  await app.until(`document.querySelector('#overlay .pm-h[data-c="name"]').getAttribute('aria-sort') === 'descending'`, { what: 'by name, Z to A' });
  await app.until(`${order} === '["Cloudy","Grand Hall"]'`, { what: 'the pinned one on top' });
  // The faint pin on the row unpins it, and the rows glide to their places.
  assert.equal(await app.eval(`${row('Grand Hall')}.querySelector('.pm-pin').classList.contains('on')`), false, 'every row has its pin, faint until pinned');
  await app.eval(`${row('Cloudy')}.querySelector('.pm-pin').click()`);
  await app.until(`${order} === '["Grand Hall","Cloudy"]'`, { what: 'unpinned: Z to A' });
  await app.until(`__stet.api.invoke('projects:list', { remote: false }).then((r) => r.sort.by === 'name' && r.sort.reverse && !(r.pins.all || []).includes('drive:cloudy'))`, { what: 'the sort and the pin kept' });
  // Pinned again from its own pin.
  await app.eval(`${row('Cloudy')}.querySelector('.pm-pin').click()`);
  await app.until(`${row('Cloudy')}?.querySelector('.pm-pin.on') && ${order} === '["Cloudy","Grand Hall"]'`, { what: 'pinned from the row' });
  // A column's edge dragged: wider, and kept.
  const grip = await app.rect(`#overlay .pm-h[data-c="kind"] .pm-grip`);
  const before = await app.eval(`document.querySelector('#overlay .pm-h[data-c="kind"]').getBoundingClientRect().width`);
  await app.drag(grip.x, grip.y, grip.x + 60, grip.y);
  await app.until(`document.querySelector('#overlay .pm-h[data-c="kind"]').getBoundingClientRect().width > ${before + 40}`, { what: 'the column wider' });
  await app.until(`__stet.api.invoke('projects:list', { remote: false }).then((r) => r.widths.kind > ${before + 40})`, { what: 'the width kept' });
  // Renamed in Google Drive, in place (F2).
  await app.eval(`${row('Cloudy')}.click()`);
  await app.key('F2');
  await app.until(`document.activeElement?.classList.contains('pm-label')`, { what: 'the name field' });
  await app.key('Mod+a');
  await app.type('Cloud Nine');
  await app.key('Enter');
  await app.until(`!!(${row('Cloud Nine')})`, { what: 'the new name' });
  assert.equal(g.files.get('cloudy').name, 'Cloud Nine.stet');
  await app.key('Escape');
  await app.noDialog();
});
