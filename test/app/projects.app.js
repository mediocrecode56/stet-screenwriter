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
import { serialize } from '../../src/core/serialize.js';
import { newDocument, makeBlock } from '../../src/core/model.js';
import { fakeDrive } from '../helpers/fake-drive.js';

let g, tmp, away, app, open;
const rows = () => app.eval(`[...document.querySelectorAll('#overlay .pm-row .pm-label')].map((e) => e.textContent)`);
const row = (name) => `[...document.querySelectorAll('#overlay .pm-row')].find((r) => r.querySelector('.pm-label').textContent === ${JSON.stringify(name)})`;

before(async () => {
  g = await fakeDrive();
  tmp = await scratch('stet-pm');
  away = path.join(tmp, 'elsewhere');
  await fs.mkdir(away, { recursive: true });
  const d = newDocument();
  d.blocks = [makeBlock('action', 'Far away.')];
  await fs.writeFile(path.join(away, 'Far.stet'), await encode(serialize(d)));
  app = await App.launch({ userData: await userData({ 'settings.json': { defaultDir: tmp, recent: [{ path: path.join(away, 'Far.stet'), name: 'Far', opened: Date.now() - 86400000 }] } }), env: { STET_DRIVE_URL: g.base } });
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
  await app.eval(`${row('Hall')}.querySelector('.pm-rename').click()`);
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

test('taken off the list: the file is kept, and Open Recent forgets it', async () => {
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
