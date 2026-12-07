// Flicker and stuck states: every frame the window paints while the document changes form (Script /
// Prose), its preset or page changes, a new document is made or another opened, the page must show
// text (never a blank frame where text was), the toolbar its buttons, and the window must not jump to
// the top and back. Each frame is sampled just before it is painted: a ResizeObserver's callback runs
// after the frame's animation callbacks and layout, so it sees what the frame shows.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { App, scratch, userData } from './harness.js';

let app, tmp;
before(async () => {
  tmp = await scratch('stet-flicker');
  app = await App.launch({ userData: await userData({}) });
  await app.until('!!__stet.session.doc');
});
after(() => app?.close());

const PARA = 'The harbour lights were already burning when Mara came down to the water, and for a long while she stood at the end of the pier.';
const script = [];
for (let i = 1; i <= 12; i++) script.push(['scene', `INT. HOUSE ${i} - NIGHT`], ['action', PARA], ['character', 'MARA'], ['dialogue', 'You came back.'], ['action', PARA]);

/** Starts sampling every painted frame. */
const startProbe = () => app.eval(`(() => {
  const sc = document.getElementById('scroller') || __stet.view.scroller, out = window.__probe = [];
  const dummy = document.createElement('div');
  dummy.style.cssText = 'position:fixed;left:-50px;top:0;height:1px;width:1px;pointer-events:none';
  document.body.appendChild(dummy);
  const sample = () => {
    const r = sc.getBoundingClientRect();
    const pages = [...document.querySelectorAll('#content .page')].filter((p) => { const q = p.getBoundingClientRect(); return q.bottom > r.top && q.top < r.bottom; });
    out.push({
      t: performance.now(), top: Math.round(sc.scrollTop),
      pages: pages.length, text: pages.reduce((n, p) => n + p.textContent.trim().length, 0),
      buttons: document.querySelectorAll('#eltypes .tb').length,
    });
  };
  const ro = new ResizeObserver(sample);
  ro.observe(dummy);
  let w = 1;
  const tick = () => { if (window.__probe !== out) { ro.disconnect(); dummy.remove(); return; } dummy.style.width = (w = 3 - w) + 'px'; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
})()`);
const stopProbe = async () => { await app.frame(); await app.frame(); await app.frame(); return app.eval('(() => { const f = window.__probe; window.__probe = null; return f; })()'); };

/** Frames that showed no text, the toolbar without its buttons, or a jump to the top and back. */
function faults(frames, { hadText = true } = {}) {
  const bad = [];
  frames.forEach((f, i) => {
    if (hadText && f.pages && !f.text) bad.push(`frame ${i}: a blank page`);
    if (!f.pages) bad.push(`frame ${i}: no page at all`);
    if (!f.buttons) bad.push(`frame ${i}: no element buttons`);
    const a = frames[i - 1], b = frames[i + 1];
    if (a && b && a.top > 300 && f.top < 50 && b.top > 300) bad.push(`frame ${i}: jumped to the top and back (${a.top} → ${f.top} → ${b.top})`);
  });
  return bad;
}

const log = [];
async function during(fn, what = '') {
  await startProbe();
  await fn();
  const f = await stopProbe();
  assert.ok(f.length >= 2, 'frames sampled: ' + f.length);
  const gaps = f.slice(1).map((x, i) => x.t - f[i].t);
  log.push(`${what}: ${f.length} frames, longest ${Math.round(Math.max(...gaps))} ms`);
  return f;
}
after(() => console.log(log.join(' | ')));

test('changing the form, the preset and the page: no blank frame, the toolbar always there, the place kept', async () => {
  await app.load(script);
  assert.equal((await app.saveTo(path.join(tmp, 'Harbour.stet'))).ok, true);
  await app.caret(30, 10);
  await app.eval('__stet.view.revealCaret(true)');
  await app.frame();
  const top0 = await app.eval('__stet.view.scroller.scrollTop');
  assert.ok(top0 > 600, 'well into the script: ' + top0);
  let f = await during(() => app.eval(`__stet.switchMode('prose', { copy: false })`), 'to prose');
  assert.deepEqual(faults(f), [], 'to prose');
  assert.equal(await app.eval('__stet.session.doc.settings.mode'), 'prose');
  const caret = await app.eval('__stet.editor.caret');
  assert.ok(caret.b > 10, 'the caret stays where the writer was, not at the top: ' + JSON.stringify(caret));
  assert.ok(await app.eval('__stet.view.scroller.scrollTop') > 300, 'the window stays down there too');
  for (const patch of [{ preset: 'manuscript' }, { preset: 'novel' }, { trim: '6x9' }, { size: 12 }]) {
    f = await during(() => app.eval(`__stet.setProse(${JSON.stringify(patch)})`), JSON.stringify(patch));
    assert.deepEqual(faults(f), [], 'setProse ' + JSON.stringify(patch));
  }
  f = await during(() => app.eval(`__stet.switchMode('script', { copy: false })`), 'to script');
  assert.deepEqual(faults(f), [], 'back to a screenplay');
});

test('a new document and opening one: no blank frame, never stuck without the toolbar', async () => {
  const file = await app.eval('__stet.session.path');
  let f = await during(async () => {
    void app.eval('__stet.cmd.run("new")');
    await app.dialogMatching(/^NEW/);
    await app.press('Not now');
    await app.noDialog();
  }, 'new');
  assert.deepEqual(faults(f, { hadText: false }), [], 'a new document');
  assert.equal(await app.eval('__stet.session.path'), null);
  f = await during(() => app.eval(`__stet.openPath(${JSON.stringify(file)})`), 'open');
  assert.deepEqual(faults(f, { hadText: false }), [], 'opening one');
  await app.until(() => app.eval(`document.querySelector('#content .page') && document.querySelector('#content').textContent.includes('HOUSE')`), { what: 'the script shown' });
});
