// Closing STET and starting it again: whatever was left open and wherever the writer was, the last
// project comes back at the same place, and Preferences can turn that off.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { App, scratch, userData } from './harness.js';

let tmp, ud, app, script, prose;
const launch = () => App.launch({ userData: ud });
const saved = async () => JSON.parse(await fs.readFile(path.join(ud, 'settings.json'), 'utf8'));
/** Closed as from the window (everything saved first), at once after the last thing done, and started again. */
const restart = async () => {
  assert.equal(await app.eval('__stet.prepareQuit()'), true);
  await app.close();
  app = await launch();
  await app.frame();
};
const where = () => app.eval(`({ path: __stet.session.path, b: __stet.editor.caret.b, o: __stet.editor.caret.o, top: __stet.view.scroller.scrollTop, zoom: __stet.view.z })`);
const same = (now, was, what) => {
  assert.deepEqual([now.path, now.b, now.o, now.zoom], [was.path, was.b, was.o, was.zoom], what);
  assert.ok(Math.abs(now.top - was.top) <= 3, `${what}: the window at ${now.top}, left at ${was.top}`);
};
const long = (scene, line) => Array.from({ length: 24 }, (_, s) => [[...scene(s)], ...Array.from({ length: 12 }, (_, a) => [line, `Line ${a} of part ${s}. The harbour lights were already burning when Mara came down to the water, and she stood there listening to the boats.`])]).flat();

before(async () => {
  tmp = await scratch('stet-reopen');
  script = path.join(tmp, 'Script.stet'); prose = path.join(tmp, 'Prose.stet');
  // As a writer who keeps everything open leaves it.
  ud = await userData({ 'settings.json': { zoom: 1.2, showTitlePage: false, timeline: true, timelineDefault: true, panels: { scenes: true, notes: true }, window: { x: 40, y: 30, width: 1280, height: 860, maximized: false } } });
  app = await launch();
});
after(() => app?.close());

for (const kind of ['script', 'prose']) {
  test(`with every panel left open, the last ${kind} opens again where it was left`, async () => {
    const file = kind === 'script' ? script : prose;
    if (kind === 'script') await app.load(long((s) => ['scene', `INT. ROOM ${s} - DAY`], 'action'));
    else await app.load(long((s) => ['scene', `Chapter ${s}`], 'prose'), { mode: 'prose', prose: { preset: 'novel' } });
    assert.equal((await app.saveTo(file)).ok, true);
    await app.caret(200, 30);
    const was = await where();
    assert.ok(was.top > 2000, 'well into it');
    await restart();
    same(await where(), was, 'the caret');
    assert.deepEqual(await app.eval(`['left', 'right', 'timeline'].map((id) => !document.getElementById(id).hidden)`), [true, true, true], 'the panels too');
    assert.ok(await app.eval(`document.querySelectorAll('#scenes .row').length`) === 24, 'its scenes listed');
    // Only read on, the caret left behind.
    await app.eval('__stet.view.scroller.scrollTop += 3000');
    const read = await where();
    await restart();
    same(await where(), read, 'read on');
    // Typed at the end and closed before anything had time to be saved.
    await app.caret(311, (await app.blocks())[311][1].length);
    await app.type(' More.');
    const typed = await where();
    await restart();
    same(await where(), typed, 'typed');
    assert.match(await app.eval('__stet.editor.blocks[311].text'), / More\.$/);
  });
}

test('left on the way to a scene, or just zoomed: there, at that zoom', async () => {
  await app.caret(120, 4);
  await app.eval(`__stet.cmd.run('zoom-in')`);
  const to = await app.eval(`(() => { __stet.cmd.run('scene-prev'); return __stet.view.glide.goal(); })()`);
  const zoom = await app.eval('__stet.view.z');
  assert.notEqual(zoom, 1.2);
  await restart();
  same(await where(), { path: prose, b: 117, o: 0, top: to, zoom }, 'the scene');
});

test('left with the title page in sight: the title page, the caret where it was', async () => {
  await app.eval(`__stet.cmd.run('title-toggle')`);
  await app.eval('__stet.view.stopSlide()');
  await app.eval('__stet.view.scroller.scrollTop = 90');
  const was = await where();
  await restart();
  same(await where(), was, 'the title page');
});

test('Preferences: carrying on is on unless turned off; then STET starts blank and projects open at the beginning', async () => {
  const box = async (on) => {
    void app.eval(`__stet.cmd.run('prefs')`);
    await app.dialogMatching(/^PREFERENCES[\s\S]*carry on where I left off/i);
    const was = await app.eval(`document.getElementById('pref-resume').checked`);
    if (was !== on) await app.clickOn('#pref-resume');
    await app.press('Apply');
    await app.noDialog();
    await app.until(`__stet.settings().resume === ${on}`);
    return was;
  };
  await app.caret(200, 30);
  assert.equal(await box(false), true, 'on by default');
  assert.equal(await app.eval('__stet.session.dirty'), false, 'the project itself is not changed by it');
  const was = await where();
  await restart();
  assert.equal((await saved()).resume, false);
  assert.equal((await where()).path, null, 'a blank page');
  assert.equal(await app.eval(`__stet.openPath(${JSON.stringify(prose)})`), true);
  await app.frame();
  const at = await where();
  assert.deepEqual([at.b, at.o], [0, 0]);
  // On again: the place is still known.
  assert.equal(await box(true), false);
  await app.caret(200, 30);
  await app.eval(`__stet.view.scroller.scrollTop = ${was.top}`);
  await restart();
  same(await where(), was, 'on again');
});
