// The workflows a release must not break, in one start of the real app, each in well under a
// second: writing from the keyboard, element and alignment changes, the Tab cycle, scene
// navigation, the timeline (stepping with Ctrl held, timecodes, a scene's own), a changed
// shortcut, saving, reopening, the PDF, the Project Manager and the performance probe. `npm run quick` runs it after the unit tests.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { App, scratch } from './harness.js';

let tmp, app;
before(async () => {
  tmp = await scratch('stet-smoke');
  app = await App.launch({ userData: path.join(tmp, 'ud'), focus: true }); // (the window's real focus: stepping locks the pointer)
  await app.eval('__stet.input.focus()');
});
after(() => app?.close());
afterEach(() => app?.releaseAll()); // a failure while Ctrl is held must not spill into the next test

test('starts with the script font, the elements in their order, the timeline on', async () => {
  await app.until(`!!document.querySelector('#docname #st-drive.d-off') && !document.querySelector('#status .drive-st')`);
  const r = await app.eval(`(async () => { await document.fonts.ready; return {
    font: document.fonts.check('16px "STET Courier"') && [...document.fonts].some((f) => f.family === 'STET Courier' && f.status === 'loaded'),
    types: [...document.querySelectorAll('#eltypes .tb')].map((b) => b.dataset.t),
    boxes: document.querySelectorAll('#tabcycle .cyc-box').length,
    timeline: !document.getElementById('timeline').hidden,
  }; })()`);
  assert.deepEqual(r, { font: true, types: ['scene', 'action', 'character', 'dialogue', 'paren', 'transition', 'shot'], boxes: 1, timeline: true });
});

test('writing a scene from the keyboard: each element leads to the next', async () => {
  await app.load([['scene', '']]);
  await app.type('int. coffee shop - night');
  await app.key('Escape'); // any suggestion
  await app.key('Enter');
  await app.type('Rain on the glass.');
  await app.key('Enter');
  await app.key('Tab');
  await app.type('mara');
  await app.key('Enter');
  await app.type('You came.');
  await app.key('Tab');
  await app.type('softly');
  await app.key('Enter');
  await app.type('I always do.');
  assert.deepEqual(await app.blocks(), [['scene', 'INT. COFFEE SHOP - NIGHT'], ['action', 'Rain on the glass.'], ['character', 'MARA'], ['dialogue', 'You came.'], ['paren', '(softly)'], ['dialogue', 'I always do.']]);
  // Set as written: no bold of STET's own, characters 7pt apart (format.js PITCH).
  const r = await app.eval(`(() => { const l = [...document.querySelectorAll('.page .l')].find((l) => l.textContent === 'MARA');
    return { weight: getComputedStyle(l).fontWeight, pitch: __stet.view.cw / __stet.view.col * 7.2 }; })()`);
  assert.equal(r.weight, '400');
  assert.ok(Math.abs(r.pitch - 7) < 0.02, `pitch ${r.pitch}pt`);
  // Ctrl+number turns the selected text into another element; undo and redo from the keyboard.
  await app.key('Home'); await app.key('Shift+End');
  await app.key('Mod+6');
  assert.deepEqual((await app.blocks()).at(-1), ['transition', 'I ALWAYS DO.']);
  await app.key('Mod+Z');
  assert.deepEqual((await app.blocks()).at(-1), ['dialogue', 'I always do.']);
  await app.key('Mod+Y');
  assert.equal(await app.eval('__stet.editor.block.type'), 'transition');
});

test('the Tab cycle: Ctrl+click and dragging the outline choose the types; Tab steps only through them', async () => {
  await app.load([['action', '']]);
  await app.down('Mod');
  await app.clickOn('.tb[data-t="character"]');
  await app.clickOn('.tb[data-t="paren"]');
  await app.up('Mod');
  assert.equal(await app.eval('document.querySelectorAll("#tabcycle .cyc-box").length'), 3, 'three boxes: the types kept, apart');
  const seen = [];
  for (let i = 0; i < 5; i++) { await app.key('Tab'); seen.push(await app.eval('__stet.editor.block.type')); }
  assert.deepEqual(seen, ['dialogue', 'transition', 'shot', 'scene', 'action']);
  // Drag the right end of the first box (Scene, Action) over to Shot: every type between is taken in.
  const h = await app.rect('#tabcycle .cyc-box .cyc-h.r'), shot = await app.rect('.tb[data-t="shot"]');
  await app.drag(h.x, h.y, shot.x, h.y);
  assert.equal(await app.eval('__stet.editor.tabTypes'), null, 'all of them again');
  assert.equal(await app.eval(`window.stet.invoke('settings:get').then((s) => s.tabTypes)`), null, 'and remembered');
  await app.clickOn('.tb[data-t="dialogue"]'); // a plain click still changes the element
  assert.equal(await app.eval('__stet.editor.block.type'), 'dialogue');
});

test('element and alignment changes touch only the selection, or what is written next', async () => {
  await app.load([['action', 'She waits. He comes.'], ['action', 'Below.']]);
  await app.caret(0, 11);
  await app.key('Mod+4');
  await app.type('Hello.');
  assert.deepEqual(await app.blocks(), [['action', 'She waits.'], ['dialogue', 'Hello.'], ['action', 'He comes.'], ['action', 'Below.']]);
  await app.caret(2, 0, 9);
  await app.key('Mod+E');
  assert.deepEqual(await app.eval('__stet.editor.blocks.map((b) => b.align || null)'), [null, null, 'center', null]);
  for (let i = 0; i < 3; i++) await app.key('Mod+Z'); // the alignment, the typing, the new element
  assert.deepEqual(await app.blocks(), [['action', 'She waits. He comes.'], ['action', 'Below.']]);
});

const SCRIPT = [];
for (let i = 1; i <= 12; i++) {
  SCRIPT.push(['scene', `INT. ROOM ${i} - DAY`]);
  for (let j = 0; j < 5; j++) SCRIPT.push(['action', `Scene ${i}, line ${j}. Something happens here that takes a little room.`]);
}
const glided = () => app.until('!__stet.view.glide', { what: 'the glide to end' });

test('scene navigation glides to the heading, nothing of the scene before it in view', async () => {
  for (const spacing of [2, 1]) {
    await app.load(SCRIPT, { sceneSpacing: spacing });
    await app.eval('document.getElementById("scroller").scrollTop = 0');
    for (let i = 0; i < 4; i++) await app.key('Alt+ArrowDown');
    // It glides there (a few frames in between), then stops on the heading.
    const seen = await app.eval(`new Promise((done) => { const s = document.getElementById('scroller'), out = []; const tick = () => { out.push(Math.round(s.scrollTop)); __stet.view.glide ? requestAnimationFrame(tick) : done(out); }; tick(); })`);
    if (!(await app.eval(`matchMedia('(prefers-reduced-motion: reduce)').matches`))) assert.ok(new Set(seen).size > 3, `it glides (${new Set(seen).size} positions)`); // (with motion reduced it goes straight there)
    await glided();
    const r = await app.eval(`(() => { const { view, editor } = __stet; const s = view.scroller.scrollTop, b = editor.caret.b;
      const end = view.caretRect({ b: b - 1, o: editor.blocks[b - 1].text.length });
      return { text: editor.block.text, off: view.caretRect().y - s, blank: view.blankAbove(editor.caret), row: view.row, prevBottom: end.y + view.row - s }; })()`);
    assert.equal(r.text, 'INT. ROOM 5 - DAY');
    assert.ok(Math.abs(r.off - r.blank * r.row) <= 1 && r.blank <= spacing, `spacing ${spacing}: heading ${r.off}px down`);
    assert.ok(r.prevBottom <= 0, `spacing ${spacing}: the line before is out of view (${r.prevBottom}px)`);
  }
  // The scene list does the same: a click on a scene glides there and stops on its heading.
  await app.eval(`__stet.cmd.run('panel-scenes')`);
  await app.until(`!!document.querySelector('#scenes .row[data-b="${9 * 6}"]') && !document.getElementById('left').getAnimations().length`, { what: 'the scene list' });
  const row = await app.rect(`#scenes .row[data-b="${9 * 6}"]`);
  await app.click(row.x, row.y);
  await glided();
  const p = await app.eval(`(() => { const { view, editor } = __stet; return { text: editor.block.text, off: view.caretRect().y - view.scroller.scrollTop, blank: view.blankAbove(editor.caret), row: view.row }; })()`);
  assert.equal(p.text, 'INT. ROOM 10 - DAY');
  assert.ok(Math.abs(p.off - p.blank * p.row) <= 1, `from the scene list too (${p.off}px down)`);
  // A double-click on a scene renames it, in the script (in capitals, as a heading is), one undo away.
  await app.click(row.x, row.y);
  await app.click(row.x, row.y, { count: 2 });
  await app.until(`!!document.querySelector('#scenes .row .t.editing')`, { what: 'the scene name a field' });
  await app.type('ext. roof - night');
  await app.key('Enter');
  await app.until(`__stet.editor.blocks[${9 * 6}].text === 'EXT. ROOF - NIGHT' && document.querySelector('#scenes .row[data-b="${9 * 6}"] .t').textContent === 'EXT. ROOF - NIGHT'`, { what: 'the scene renamed' });
  await app.eval(`__stet.editor.undo()`);
  assert.equal(await app.eval(`__stet.editor.blocks[${9 * 6}].text`), 'INT. ROOM 10 - DAY', 'undone in one step');
  await app.eval(`__stet.cmd.run('panel-scenes')`);
  await app.until('document.getElementById("left").hidden');
});

// ---- the timeline ----

const lbl = (sec) => { const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, p2 = (n) => String(n).padStart(2, '0'); return h ? `${h}:${p2(m)}:${p2(sec % 60)}` : `${m}:${p2(sec % 60)}`; };
const hms = (sec) => [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60].map((n) => String(n).padStart(2, '0')).join(':');
// The system grants the pointer lock only to the window with the focus, which a writer's always is.
// On Linux each test window is (a display of its own); on Windows and a CI Mac it may or may not be,
// and then the cover stands in. Each step waits for the lock where it is sure to come, else a moment
// for it, and goes on in whichever way stepping got: locked, or under the cover.
const LOCKS = process.platform === 'linux';
// Locked, two moves on the spot first: on Windows a move after the lock comes with a jump to where the
// system put the cursor, which stepping leaves out (and with it, that move's own distance). It can be the
// second one: the first may still be measured from before the lock.
const locked = async (x, y) => {
  const lock = 'document.pointerLockElement === __stet.timeline.inner';
  await app.until(lock, { what: 'the pointer locked to the bar', ...(LOCKS ? {} : { timeout: process.env.STET_WINTEST ? 5000 : 1500 }) }).catch(() => {});
  const on = await app.eval(lock);
  if (on) for (let i = 0; i < 2; i++) { await app.move(x, y); await app.frame(); }
  return on;
};
// The band's edges every frame while `go` runs: it goes where it goes in one move, never past and back.
const oneWay = async (go) => {
  await app.eval(`(() => { const v = document.querySelector('#timeline .tl-view'), seen = window.__band = []; const f = () => { if (seen.done) return; const r = v.getBoundingClientRect(); seen.push([r.left, r.right]); requestAnimationFrame(f); }; f(); })()`);
  await go();
  await app.frame();
  const xs = await app.eval('(window.__band.done = true, window.__band)');
  for (const e of [0, 1]) {
    const s = xs.map((r) => r[e]), d = Math.sign(s[s.length - 1] - s[0]);
    assert.ok(s.every((x, i) => !i || (x - s[i - 1]) * d >= -0.5), `the band's ${e ? 'end' : 'start'} goes one way only (${s.map((x) => x.toFixed(1)).join(' ')})`);
  }
};
const tl = (expr) => app.eval(`(() => { const t = __stet.timeline; return ${expr}; })()`);
// Where the caret's line sits once a jump is over: its middle, as a share of the window's height from the top
// (0.4 for a key point), and whether the script was already as far as it scrolls that way.
const keyed = () => app.eval(`(() => { const v = __stet.view, sc = v.scroller, r = v.caretRect();
  return { at: (r.y + r.h / 2 - sc.scrollTop) / sc.clientHeight, px: r.y + r.h / 2 - sc.scrollTop - 0.4 * sc.clientHeight, end: sc.scrollTop <= 0 || sc.scrollTop >= sc.scrollHeight - sc.clientHeight - 1 }; })()`);

test('the timeline: a tick for each scene, note and highlight; a click goes there, drawn to what is near', async () => {
  await app.load(SCRIPT);
  await app.eval(`(() => { const ed = __stet.editor; ed.setSel({ b: 1, o: 0 }, { b: 1, o: 5 }); ed.highlight('pink'); __stet.session.doc.comments.n1 = { text: 'Why?', created: '', modified: '' }; ed.setSel({ b: 8, o: 0 }, { b: 8, o: 5 }); ed.attachComment('n1'); })()`);
  await app.until(`document.querySelectorAll('#timeline .tl-note').length === 1`, { what: 'the bar to catch up' });
  const r = await app.eval(`(() => { const q = (s) => document.querySelectorAll('#timeline ' + s).length; return { scenes: q('.tl-scene'), notes: q('.tl-note'), pink: q('.tl-hl.hl-pink'), end: document.querySelector('#timeline .tl-end').textContent, pages: __stet.view.pages.length }; })()`);
  assert.deepEqual([r.scenes, r.notes, r.pink], [12, 1, 1]);
  assert.equal(r.end, lbl(60 * r.pages), 'a minute a page: the length at the end of the ruler');
  // A click on the tick for scene 9: the caret goes to its heading.
  const s9 = await app.rect('#timeline .tl-scene', 8);
  await app.click(s9.left + 1, s9.top + 6);
  assert.equal(await app.eval('__stet.editor.block.text'), 'INT. ROOM 9 - DAY');
  // Outside the band, the script glides it to the top: the band then begins exactly on its tick.
  await app.until(`!__stet.view.glide && Math.abs(document.querySelector('#timeline .tl-view').getBoundingClientRect().left - ${s9.left}) < 1`, { what: 'the band to begin on scene 9' });
  // Its scene: a thicker stretch of the line from its tick to the next; the playhead's cap centred on the line.
  const s10 = await app.rect('#timeline .tl-scene', 9);
  await app.until(async () => { const c = await app.rect('#timeline .tl-cur'); return Math.abs(c.left - s9.left) < 1 && Math.abs(c.right - s10.left) < 1; }, { what: 'the stretch of scene 9' });
  assert.equal(await app.eval(`(() => { const h = document.querySelector('#timeline .tl-head').getBoundingClientRect(), c = getComputedStyle(document.querySelector('#timeline .tl-head'), '::before'); return h.left + h.width / 2 - (h.left + parseFloat(c.left) + (parseFloat(c.width) + parseFloat(c.borderLeftWidth) + parseFloat(c.borderRightWidth)) / 2); })()`), 0, 'the cap centred on the line');
  // A click inside the band (whatever the window's height): that line glides to 10% of the window above its middle.
  const view = await app.rect('#timeline .tl-view');
  await oneWay(async () => {
    await app.click(view.left + view.width * 0.5, view.top + 8);
    await app.until('!__stet.view.glide', { what: 'the glide' });
  });
  const k1 = await keyed();
  assert.ok(Math.abs(k1.px) <= 1 || k1.end, `the line clicked at 40% of the window (${k1.at.toFixed(3)})`);
  assert.equal(await tl('((s) => Math.abs(s - Math.round(s)) < 1e-6)(t.time.at(parseFloat(t.head.style.left) / t.drawn))'), true, 'the playhead on a whole second');
  // The cursor says what a press does: drawn to a mark, on the ruler too, it is a click on it, not a zoom.
  const note = await app.rect('#timeline .tl-note');
  const bar0 = await app.rect('#timeline .tl-inner');
  await app.move(note.left + 3, bar0.bottom - 5);
  assert.equal(await tl('t.inner.dataset.zone'), 'mark', 'on the ruler under a note');
  await app.move(note.left + 40, bar0.bottom - 5);
  assert.equal(await tl('t.inner.dataset.zone'), 'ruler', 'away from it, the ruler zooms');
  // Pointing a few pixels off a scene: the tick lights up and the line sits on it.
  const s5 = await app.rect('#timeline .tl-scene', 4);
  await app.move(s5.left + 4, s5.top + 6);
  assert.ok(await app.eval(`document.querySelectorAll('#timeline .tl-scene')[4].classList.contains('near')`), 'drawn to the scene');
  assert.ok(Math.abs(await tl('t.hover.getBoundingClientRect().left') - s5.left) < 1, 'the line on the tick');
  assert.equal(await tl('[...t.tl.scenes, ...t.tl.notes].concat(t.tl.highlights.map((h) => ({ x: h.x0 }))).every((m) => Math.abs(t.time.at(m.x) - Math.round(t.time.at(m.x))) < 1e-6)'), true, 'every mark on a whole second');
  const pink = await app.rect('#timeline .tl-hl.hl-pink');
  await app.move(pink.left + 1, pink.top + 3);
  assert.match(await tl('t.hover.textContent'), /pink highlight/, 'a highlight says which');
  // A note outside the band: it glides to 10% of the window above its middle; the playhead on its square.
  await app.eval('__stet.view.scroller.scrollTop = __stet.view.scroller.scrollHeight');
  await app.until(`__stet.timeline.bandA > ${await tl('t.tl.notes[0].x')} + 0.2`, { what: 'the band past the note' });
  // (the notes panel open first: on a narrow window, opening it may bring a horizontal scrollbar, a shorter view)
  const right = `document.getElementById('right')`;
  // (its shortcut, not the NOTES button: on a 1024-pixel window, such as the Mac runner's, the button is past the right edge)
  if (!(await app.eval(`${right}.dataset.open === '1'`))) await app.key('Mod+Shift+\\');
  await app.until(`${right}.dataset.open === '1' && !${right}.hidden && !${right}._anim`, { what: 'the notes panel open' });
  const sq = await app.rect('#timeline .tl-note');
  await oneWay(async () => {
    await app.click(sq.left + 3, sq.top + 6);
    await app.until(`__stet.editor.caret.b === 8 && !__stet.view.glide`, { what: 'the glide to the note' });
  });
  const k2 = await keyed();
  assert.ok(Math.abs(k2.px) <= 1 && !k2.end, `the note at 40% of the window (${k2.at.toFixed(3)})`);
  await app.until(async () => { const h = await app.rect('#timeline .tl-head'), n = await app.rect('#timeline .tl-note'); return Math.abs(h.left + 0.5 - (n.left + n.width / 2)) < 0.5; }, { what: 'the playhead on the note' });
  // The band has the note as far along it as the note's line is down the window (40%).
  await app.until(async () => { const v = await app.rect('#timeline .tl-view'), n = await app.rect('#timeline .tl-note'); return Math.abs((n.left + n.width / 2 - v.left) / v.width - k2.at) < 0.01; }, { what: 'the note at 40% of the band' });
  // The notes panel goes there the same way: F8 to the note, at 40% of the window.
  await app.caret(0, 0);
  await app.eval('__stet.view.stopGlide(); __stet.view.scroller.scrollTop = 0');
  await app.until('__stet.view.scroller.scrollTop === 0', { what: 'the script back at the top' });
  await app.key('F8');
  await app.until(`__stet.editor.caret.b === 8 && !__stet.view.glide`, { what: 'F8 to the note' });
  const k3 = await keyed();
  assert.ok(Math.abs(k3.px) <= 1 || k3.end, `F8: the note at 40% of the window (${k3.at.toFixed(3)})`);
});

test('the timeline: zoom by dragging the ruler, the whole script again by double-clicking it, scroll by dragging the band', async () => {
  const fit = await tl('t.drawn');
  assert.equal(await app.eval('document.querySelector("#timeline .tl-reset").hidden'), true, 'no reset while it all fits');
  const bar = await app.rect('#timeline .tl-inner');
  await app.drag(bar.left + bar.width * 0.3, bar.bottom - 5, bar.left + bar.width * 0.3 + 60, bar.bottom - 5);
  await app.until(`__stet.timeline.drawn > ${fit * 1.9} && !__stet.timeline.zoomRaf`, { what: 'dragging right on the ruler zooms in' });
  // The right end, under the fade behind the reset button: nothing there lights up, shows its time or takes a click.
  const sr = await app.rect('#timeline .tl-scroll'), hoverShown = '!document.querySelector("#timeline .tl-hover").hidden';
  // The fade comes up only near the right end, not anywhere on the bar.
  const fading = `document.getElementById('timeline').classList.contains('tl-end-near') && getComputedStyle(document.querySelector('#timeline .tl-fade')).opacity === '1'`;
  await app.move(bar.left + bar.width * 0.5, bar.top + 20);
  await app.until(hoverShown, { what: 'the readout in the middle of the bar' });
  assert.equal(await app.eval(`document.getElementById('timeline').classList.contains('tl-end-near')`), false, 'no fade in the middle of the bar');
  await app.move(sr.right - 120, bar.top + 20);
  await app.until(hoverShown, { what: 'the readout, clear of the fade' });
  assert.equal(await app.eval(`document.getElementById('timeline').classList.contains('tl-end-near')`), false, 'nor just before it');
  await app.move(sr.right - 40, bar.top + 20);
  await app.until(`!(${hoverShown}) && !document.querySelector('#timeline .near') && __stet.timeline.inner.dataset.zone === 'covered' && ${fading}`, { what: 'nothing in play under the fade, which is up' });
  const before = await app.eval('[JSON.stringify(__stet.editor.caret), __stet.timeline.drawn]');
  await app.click(sr.right - 40, bar.top + 20);
  await app.frame();
  assert.deepEqual(await app.eval('[JSON.stringify(__stet.editor.caret), __stet.timeline.drawn]'), before, 'a click under the fade goes nowhere');
  // Dragging on and on zooms in no closer than two minutes across the bar.
  for (let i = 0; i < 3; i++) await app.drag(bar.left + bar.width * 0.3, bar.bottom - 5, bar.left + bar.width * 0.3 + 300, bar.bottom - 5);
  await app.until('!__stet.timeline.zoomRaf', { what: 'the zoom settled, all the way in' });
  const across = await tl('(t.scroll.clientWidth - 28) / t.drawn * t.time.at(t.length) / t.length');
  assert.ok(Math.abs(across - 120) < 0.5, `two minutes across the bar at the closest (${across}s)`);
  await app.clickOn('#timeline .tl-reset');
  await app.until(`__stet.timeline.drawn === ${fit} && !__stet.timeline.zoomRaf`, { what: 'the corner button: the whole script, in one smooth zoom' });
  await app.drag(bar.left + bar.width * 0.3, bar.bottom - 5, bar.left + bar.width * 0.3 + 60, bar.bottom - 5);
  const r = await app.rect('#timeline .tl-scroll'); // (zoomed in, the strip itself runs off the window)
  await app.until('!__stet.timeline.zoomRaf', { what: 'the zoom settled' });
  await app.click(r.left + 50, r.bottom - 5); await app.click(r.left + 50, r.bottom - 5, { count: 2 });
  await app.until(`__stet.timeline.drawn === ${fit}`, { what: 'double-click on the ruler: the whole script again' });
  await app.eval('__stet.view.scroller.scrollTop = 0');
  await app.frame();
  const band = await tl('(() => { const r = t.inner.getBoundingClientRect(); return { x: (t.bandA + t.bandB) / 2 * t.drawn + r.left, y: r.top + 20 }; })()');
  await app.drag(band.x, band.y, band.x + 120, band.y);
  assert.ok(await app.eval('__stet.view.scroller.scrollTop') > 300, 'dragging the band moves the window');
});

test('a right-click on selected text: element, style, alignment, highlight and a note, as five square buttons; note underlines can be hidden', async () => {
  await app.load(SCRIPT);
  await app.caret(1, 0, 20);
  await app.frame();
  const bar = '.menu.selbar';
  const rightClick = async () => { const r = await app.rect('.selr'); await app.click(r.left + r.width / 2, r.top + r.height / 2, { button: 'right' }); await app.until(`document.querySelectorAll('${bar} .selb').length === 5`, { what: 'the selection menu' }); };
  const choose = async (k, label) => {
    await app.clickOn(`${bar} .selb[data-k="${k}"]`);
    await app.until(`!!document.querySelector('${bar} .seldrop')`, { what: `the ${k} dropdown` });
    const i = await app.eval(`[...document.querySelectorAll('${bar} .seldrop .mi')].findIndex((r) => (r.getAttribute('aria-label') || r.firstChild.textContent) === ${JSON.stringify(label)})`);
    assert.ok(i >= 0, `${label} in the ${k} dropdown`);
    const row = await app.rect(`${bar} .seldrop .mi`, i);
    await app.click(row.left + row.width / 2, row.top + row.height / 2);
    await app.until(`!document.querySelector('${bar}')`, { what: 'the menu closed' });
  };
  // On a Mac, Control-click is the right-click: the same menu, the selection kept (it arrives as a left press first).
  if (process.platform === 'darwin') {
    const r = await app.rect('.selr');
    await app.down('Control');
    await app.click(r.left + r.width / 2, r.top + r.height / 2);
    await app.up('Control');
    await app.until(`document.querySelectorAll('${bar} .selb').length === 5`, { what: 'the selection menu on Control-click' });
    assert.equal(await app.eval('__stet.editor.hasSelection()'), true, 'the selection kept');
    await app.key('Escape');
    await app.until(`!document.querySelector('${bar}')`, { what: 'the menu closed' });
  }
  await rightClick();
  assert.equal(await app.eval(`getComputedStyle(document.querySelector('${bar}')).borderRadius`), '0px', 'square');
  // Resting on a button opens nothing; a click opens its dropdown. The element one lists the types
  // in the Tab cycle, the paragraph's own marked.
  const tb = await app.rect(`${bar} .selb[data-k="type"]`);
  await app.move(tb.left + tb.width / 2, tb.top + tb.height / 2);
  await app.until(`document.querySelector('${bar} .selb[data-k="type"]').matches(':hover')`, { what: 'the pointer on the element button' });
  await app.frame();
  assert.equal(await app.eval(`!!document.querySelector('${bar} .seldrop')`), false, 'no dropdown on hover');
  await app.clickOn(`${bar} .selb[data-k="type"]`);
  await app.until(`document.querySelector('${bar} .seldrop')?.dataset.k === 'type'`, { what: 'the element dropdown on a click' });
  assert.deepEqual(await app.eval(`[...document.querySelectorAll('${bar} .seldrop .mi')].map((r) => r.dataset.id + (r.classList.contains('cur') ? '*' : ''))`),
    ['type-scene', 'type-action*', 'type-character', 'type-dialogue', 'type-paren', 'type-transition', 'type-shot'], 'every type, action marked');
  await app.key('Escape');
  await app.until(`!document.querySelector('${bar} .seldrop') || document.querySelector('${bar} .seldrop').style.pointerEvents === 'none'`, { what: 'the dropdown closed' });
  await app.key('Escape');
  await app.until(`!document.querySelector('${bar}')`, { what: 'the menu closed' });
  await app.eval(`__stet.editor.tabTypes = ['scene', 'action', 'character', 'dialogue']`);
  await rightClick();
  await choose('type', 'Character');
  await app.until(`__stet.editor.blocks[1].type === 'character'`, { what: 'the selection a character' });
  await app.eval(`__stet.editor.tabTypes = null`);
  assert.equal(await app.eval(`(() => { const s = __stet.editor.sel; return s.a.o !== s.f.o; })()`), true, 'the selection kept');
  await app.eval(`__stet.cmd.run('undo')`);
  await app.until(`__stet.editor.blocks[1].type === 'action'`, { what: 'undone' });
  await app.caret(1, 0, 20);
  await app.frame();
  await rightClick();
  assert.equal(await app.eval(`document.querySelector('${bar} .selb[data-k="type"] .tl').textContent`), 'ACTION', 'the element named on its button');
  await app.key('Escape');
  await app.until(`!document.querySelector('${bar}')`, { what: 'the menu closed' });
  await rightClick();
  // Style, alignment and highlight: the toolbar's own icons in a row, not words.
  await app.clickOn(`${bar} .selb[data-k="style"]`);
  await app.until(`document.querySelector('${bar} .seldrop')?.dataset.k === 'style'`, { what: 'the style dropdown' });
  assert.deepEqual(await app.eval(`[...document.querySelectorAll('${bar} .seldrop .mi')].map((r) => r.classList.contains('ic') && !!r.querySelector('.st-ic') && r.dataset.id)`), ['style-b', 'style-i', 'style-u', 'style-s', 'style-clear'], 'the style icons');
  await app.key('Escape');
  await app.key('Escape');
  await app.until(`!document.querySelector('${bar}')`, { what: 'the menu closed' });
  await rightClick();
  await choose('style', 'Bold');
  await app.until(`__stet.editor.styleActive('b')`, { what: 'the selection bold' });
  assert.deepEqual(await app.eval('[__stet.editor.sel.a, __stet.editor.sel.f].map((p) => p.o)'), [0, 20], 'the selection kept');
  await rightClick();
  await choose('align', 'Center');
  await app.until(`document.getElementById('btn-align').dataset.a === 'center'`, { what: 'the paragraph centred' });
  await rightClick();
  await choose('highlight', 'Highlight green');
  await app.until(`__stet.editor.blocks[1].marks.some((m) => m.k === 'hl' && m.v === 'green')`, { what: 'the selection highlighted green' });
  // The note: added on the selection at once, the notes panel open to write it.
  await rightClick();
  const before = await app.eval('Object.keys(__stet.session.doc.comments).length');
  await app.clickOn(`${bar} .selb[data-k="note"]`);
  await app.until(`Object.keys(__stet.session.doc.comments).length === ${before + 1} && document.getElementById('right').dataset.open === '1' && document.activeElement && document.activeElement.closest('#right')`, { what: 'a note, the panel open to write it' });
  await app.until(`!document.querySelector('${bar}')`, { what: 'the menu closed' });
  // No selection: a right-click opens nothing of it.
  await app.caret(3, 2);
  await app.frame();
  const c = await app.eval(`(() => { const v = __stet.view, r = v.caretRect(), q = v.scroller.getBoundingClientRect(); return { x: r.x - v.scroller.scrollLeft + q.left + 4, y: r.y - v.scroller.scrollTop + q.top + r.h / 2 }; })()`);
  await app.click(c.x, c.y, { button: 'right' });
  await app.frame();
  assert.equal(await app.eval(`!!document.querySelector('${bar}')`), false, 'no menu without a selection');
  // View > Hide Note Underlines: the dotted line goes (the setting kept), and comes back.
  await app.eval(`__stet.cmd.run('note-lines')`);
  await app.until(`document.body.classList.contains('no-note-lines') && __stet.settings().noteLines === false`, { what: 'note underlines hidden' });
  await app.eval(`__stet.cmd.run('note-lines')`);
  await app.until(`!document.body.classList.contains('no-note-lines') && __stet.settings().noteLines === true`, { what: 'and shown again' });
});

// What shows where the caret is: the element and alignment in the toolbar, the status bar, the current scene.
const shown = () => app.eval(`[...document.querySelectorAll('#eltypes .tb.on, #stbar .on')].map((b) => b.dataset.t || b.dataset.s).join() + '|' + document.getElementById('btn-align').dataset.a + '|' + ['st-el', 'st-page', 'st-scene'].map((id) => document.getElementById(id).textContent).join('|') + '|' + document.querySelector('#scenes .cur')?.dataset.b`);
// Every change anywhere in the window but the script, the timeline and what lives on its own (the dinosaur, the clock).
// (#st-goal: the day's word count catches up on its own schedule after the script before changed, as the clock ticks)
const watch = () => app.eval(`(() => { const log = window.__changed = [];
  window.__watch?.disconnect();
  window.__watch = new MutationObserver((ms) => { for (const m of ms) { const t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
    if (t === document.body || t.closest('#content, #timeline, #dino, #st-clock, #st-goal, .tl-cover') || [...m.addedNodes, ...m.removedNodes].some((n) => n.classList?.contains('tl-cover'))) continue;
    log.push((t.id || t.className || t.nodeName) + ' ' + (m.attributeName || m.type)); } });
  window.__watch.observe(document.body, { attributes: true, childList: true, characterData: true, subtree: true }); })()`);
const changed = async () => { await app.frame(); return app.eval('[...new Set(window.__changed)].join(", ")'); };

test('the timeline: holding Ctrl steps a second at a time with the pointer locked; the script follows, nothing else in the window changes', async () => {
  await app.eval(`__stet.cmd.run('panel-scenes')`); // (the scene list open, to see it stay as it is)
  await app.caret(0, 0);
  await app.until(`document.querySelector('#scenes .cur')?.dataset.b === '0'`, { what: 'the scene list' });
  await app.eval('__stet.view.scroller.scrollTop = 0');
  await app.frame();
  const bar = await app.rect('#timeline .tl-inner');
  const x = bar.left + bar.width * 0.3, y = bar.top + 12; // clear of the band at the start
  await app.move(x, y);
  const tab = await app.eval('JSON.stringify(__stet.editor.tabTypes)'), shown0 = await shown();
  const t0 = await tl(`Math.round(t.time.at(t.posAt(${x})))`);
  const top = () => app.eval('__stet.view.scroller.scrollTop');
  const caretAt = () => app.eval('JSON.stringify(__stet.editor.sel)'), caret0 = await caretAt();
  await watch();
  // Ctrl pressed with the pointer resting on the bar: the line shows and the pointer is locked to
  // the bar; the script stays put until the line moves (Ctrl+S and the like leave it alone).
  await app.down('Mod');
  await app.until('!!__stet.timeline.stepping', { what: 'stepping' });
  const locks = await locked(x, y);
  assert.equal(await top(), 0, 'Ctrl alone moves nothing');
  // The mouse wanders up over the toolbar while it moves 400px: ever further on, wherever it goes up or down.
  for (let i = 1; i <= 10; i++) await app.move(x + i * 12, y - i * 4); // (up into the toolbar, within the window)
  // (Chromium hands mouse moves on with the next frame: a busy machine may still be on its way there)
  await app.until(`__stet.timeline.stepping.t >= ${t0 + 10}`, { what: 'ten seconds on' }).catch(() => {});
  assert.equal(await tl('t.stepping.t'), t0 + 10, '120px with Ctrl held is ten seconds on');
  for (let i = 11; i <= 34; i++) await app.move(x + i * 12, y - (i % 10) * 4);
  assert.equal(await tl('t.drawn'), await tl('t.fit'), 'Ctrl steps, it does not zoom');
  await app.until(`__stet.timeline.stepping.t >= ${t0 + 34}`, { what: 'thirty-four seconds on' });
  await app.until(async () => (await top()) > 300, { what: 'the script follows the line' });
  // Nothing outside the bar lights up or takes the pointer: no hover, nothing selected.
  const hovered = await app.eval(`[...document.querySelectorAll(':hover')].map((e) => e.id || e.className).filter(Boolean).at(-1)`);
  assert.ok(['tl-inner', 'tl-cover'].includes(hovered), `the pointer is the timeline's while Ctrl is held (hovering ${hovered})`);
  assert.equal(await caretAt(), caret0, 'the caret itself stays put');
  assert.equal(await changed(), '', 'nothing else in the window changes while Ctrl is held');
  assert.equal(await app.eval(`(() => { const p = __stet.view.scrubAt || {}, r = __stet.view.caretRect(p), c = document.getElementById('caret');
    return p.b > 6 && c.style.display !== 'none' && parseFloat(c.style.top) === r.y; })()`), true, 'the caret drawn on the line stepped to');
  // Letting go ends it: the pointer is free again, on the bar where it was locked, now on the second
  // stepped to (the bar slid under it); the script stays there, and still nothing else changes.
  await app.move(x + 34 * 12, y); // (back down onto the bar, no further on: off it, the bar slides back)
  const stepped = await top();
  await app.up('Mod');
  await app.until('!__stet.timeline.stepping && !document.pointerLockElement && !document.querySelector(".tl-cover")', { what: 'stepping to end' });
  assert.equal(await top(), stepped, 'the script stays where it stepped to');
  const at = locks ? x : x + 34 * 12; // the pointer: let go where it was locked, or where it went
  await app.frame();
  await app.move(at, y);
  assert.equal(await tl(`Math.round(t.time.at(t.posAt(${at})))`), t0 + 34, 'the pointer is left on the second stepped to');
  assert.equal(await tl('t.hover.hidden'), false, 'and the line with it');
  assert.equal(await caretAt(), caret0);
  assert.equal(await shown(), shown0);
  assert.equal(await changed(), '', 'nor after letting go of Ctrl');
  // Esc while stepping puts the script back.
  await app.move(x, y);
  await app.down('Mod');
  await app.until('!!__stet.timeline.stepping');
  await locked(x, y);
  for (let i = 1; i <= 30; i++) await app.move(x + i * 12, y);
  await app.until(async () => (await top()) !== stepped, { what: 'stepped on' });
  await app.key('Escape'); // (Chromium takes it to let go of the pointer; the page never sees the key)
  await app.until('!__stet.timeline.stepping && !document.pointerLockElement', { what: 'Esc to end stepping' });
  assert.equal(await top(), stepped, 'Esc: back where it was');
  await app.until(`!__stet.timeline.shift && !__stet.timeline.inner.getAnimations().length`, { what: 'the bar back as well' });
  await app.move(x + 80, y); // Ctrl still held: no stepping again until it is pressed afresh
  assert.equal(await tl('!!t.stepping'), false, 'not again until Ctrl is pressed afresh');
  assert.equal(await top(), stepped);
  await app.up('Mod');
  assert.equal(await changed(), '', 'nor with Esc');
  // A right-click pins a timecode at that second, at once; a click puts the caret there, and only
  // then does the toolbar show where it is.
  await app.move(x, y);
  await app.down('Mod');
  await app.until('!!__stet.timeline.stepping');
  await locked(x, y); // (just after an Esc, Chromium may refuse the lock: the cover stands in)
  for (let i = 1; i <= 10; i++) await app.move(x + i * 12, y - i * 4);
  const type = await app.rect('.tb[data-t="character"]');
  await app.click(type.x, type.y, { button: 'right' });
  assert.deepEqual(await app.eval('__stet.session.doc.timecodes.map((t) => t.t)'), [t0 + 10], 'Ctrl + right-click pins the second stepped to');
  assert.equal(await caretAt(), caret0, 'pinning leaves the caret');
  await app.click(type.x, type.y);
  assert.equal(await app.eval('JSON.stringify(__stet.editor.tabTypes)'), tab, 'a click over the toolbar is no Ctrl+click on an element type');
  assert.equal(await app.eval('JSON.stringify(__stet.editor.sel.f) === JSON.stringify(__stet.view.scrubAt)'), true, 'a click puts the caret on the line');
  await app.up('Mod');
  await app.until('!__stet.timeline.stepping');
  assert.equal(await app.eval('getSelection().toString()'), '', 'and selects nothing');
  await app.until(async () => /^action\|/.test(await shown()), { what: 'the toolbar to show where the caret went' });
  // With Ctrl held nothing draws the pointer: right beside the timecode it starts where the pointer is.
  await app.until('!__stet.timeline.inner.getAnimations().length', { what: 'the bar settled' }); // (easing back if the pointer was let go off it)
  const tc = await app.rect('#timeline .tl-tcm');
  await app.move(tc.left + 4, y);
  await app.down('Mod');
  await app.until('!!__stet.timeline.stepping');
  assert.equal(await tl(`t.stepping.t0 === Math.round(t.time.at(t.posAt(${tc.left + 4}))) && t.stepping.t0 !== ${t0 + 10}`), true, 'no magnetism with Ctrl held');
  await app.up('Mod'); // (a quick tap: the lock it asked for may come after it ended, and is let go at once)
  await app.until(`!__stet.timeline.stepping && new Promise((r) => setTimeout(() => r(!document.pointerLockElement), 100))`, { what: 'the pointer free after a quick tap' });
  await app.eval(`(() => { window.__watch.disconnect(); __stet.cmd.run('panel-scenes'); })()`);
});

test('the timeline: a click on a timecode edits it; a right-click on a scene gives it its own, shown beside the heading', async () => {
  // Stepping leaves the strip slid to where the pointer let go of it, until the pointer is off the bar:
  // over it and off it, so that nothing measured here moves later.
  const strip = await app.rect('#timeline .tl-inner'), host = await app.rect('#timeline');
  await app.until(async () => {
    await app.move(host.x, strip.top + 12); await app.frame();
    await app.move(host.x, host.bottom + 200); await app.frame();
    return app.eval('!__stet.timeline.shift && !__stet.timeline.inner.getAnimations().length');
  }, { what: 'the bar back in its place' });
  if (!(await app.eval('__stet.session.doc.timecodes?.length'))) await tl(`t.setTimecodes([{ id: __stet.editor.blocks[2].id, line: 0, t: 100 }])`);
  await app.frame();
  const t0 = await app.eval('__stet.session.doc.timecodes[0].t');
  const tc = await app.rect('#timeline .tl-tcm');
  // High on the bar a timecode's line is like any other: a click there goes to the line. Low, by its label, it edits it.
  await app.move(tc.left + 9, tc.top + 6);
  assert.notEqual(await tl('t.inner.dataset.zone'), 'tc', 'high on the bar: no editing');
  const low = (await app.rect('#timeline .tl-inner')).bottom - 7;
  await app.move(tc.left + 9, low);
  assert.equal(await tl('t.inner.dataset.zone'), 'tc', 'drawn to it from 9px off, with the edit pointer');
  await app.click(tc.left + 9, low);
  assert.equal(await app.eval(`document.querySelector('.tc-pop .tc-time').value`), hms(t0));
  await app.clickOn('.tc-pop .tc-del');
  assert.equal(await app.eval('__stet.session.doc.timecodes.length + document.querySelectorAll(".tc-pop, #timeline .tl-tcm").length'), 0, 'the bin removes it');
  // A right-click on the tick for scene 4: the editor names the scene and offers its second. A click
  // away makes nothing; typed in, the check keeps it.
  const s4 = await app.rect('#timeline .tl-scene', 3);
  await app.click(s4.left + 1, s4.top + 6, { button: 'right' });
  assert.equal(await app.eval(`document.querySelector('.tc-pop .tc-head .tc-name').textContent`), 'INT. ROOM 4 - DAY');
  assert.match(await app.eval(`document.querySelector('.tc-pop .tc-head .tc-wpm').textContent`), /^\d+ WPM$/, 'its dialogue\'s words a minute');
  assert.equal(await app.eval(`document.querySelector('.tc-pop .tc-time').value`), hms(await tl('Math.round(t.time.at(t.tl.scenes[3].x))')), 'on its second');
  await app.click(s4.left + 200, s4.bottom + 120); // (on the script)
  assert.equal(await app.eval('__stet.session.doc.timecodes.length + document.querySelectorAll(".tc-pop").length'), 0, 'not confirmed: no timecode');
  await app.click(s4.left + 1, s4.top + 6, { button: 'right' });
  await app.until(`document.activeElement.className === 'tc-time'`, { what: 'the time, ready to type over' });
  await app.type('00:09:00');
  await app.eval(`document.querySelector('.tc-pop .tc-tag').value = 'Turn'`);
  await app.clickOn('.tc-pop .tc-ok');
  assert.deepEqual(await app.eval(`(() => { const b = __stet.editor.blocks; return __stet.session.doc.timecodes.map((t) => [b.find((x) => x.id === t.id).text, t.line, t.t, t.tag]); })()`), [['INT. ROOM 4 - DAY', 0, 540, 'Turn']]);
  assert.equal(await app.eval('document.querySelector("#timeline .tl-tcm").classList.contains("sc")'), true, 'on a scene: the stronger line');
  await app.caret(18, 0);
  await app.until(`[...document.querySelectorAll('#content .sctc')].map((e) => e.textContent).join() === '00:09:00 · Turn'`, { what: 'the timecode beside the heading' });
  const beside = await app.eval(`(() => { const t = document.querySelector('#content .sctc'), h = [...document.querySelectorAll('#content .l')].find((e) => e.textContent === 'INT. ROOM 4 - DAY');
    const a = t.getBoundingClientRect(), b = h.getBoundingClientRect(); return a.left > b.right && a.left - b.right < 40 && Math.abs(a.top - b.top) < 6; })()`);
  assert.equal(beside, true, 'on the heading’s line, just after it');
  assert.equal(await tl('Math.round(t.time.at(t.tl.scenes[3].x))'), 540, 'the ruler there reads 9:00');
  await tl('t.setTimecodes([])');
});

test('the scene list: each scene at its time; a right-click gives it its own timecode, as on the timeline', async () => {
  await app.load(SCRIPT);
  await app.eval(`__stet.cmd.run('panel-scenes')`);
  await app.until(`[...document.querySelectorAll('#scenes .row')].map((r) => r.dataset.b).join() === __stet.editor.scenes().map((s) => s.b).join() && !document.getElementById('left').getAnimations().length`, { what: 'the scene list, open' });
  const times = await app.eval(`[...document.querySelectorAll('#scenes .row .n')].map((n) => n.textContent)`);
  assert.equal(times[0], '0:00');
  assert.ok(times.every((t) => /^\d+:\d\d$/.test(t)), times.join());
  const r = await app.rect('#scenes .row', 4);
  await app.click(r.x, r.y, { button: 'right' });
  await app.until(`!!document.querySelector('.tc-pop')`, { what: 'the editor' });
  assert.equal(await app.eval(`document.querySelector('.tc-pop .tc-head .tc-name').textContent`), 'INT. ROOM 5 - DAY');
  await app.key('Mod+A'); await app.type('00:09:00'); await app.key('Enter');
  await app.until(`document.querySelectorAll('#scenes .row .n')[4].textContent === '9:00'`, { what: 'the list showing it' });
  assert.ok(await app.eval(`document.querySelectorAll('#scenes .row .n')[4].classList.contains('pin')`), 'pinned');
  assert.equal(await app.eval(`__stet.session.doc.timecodes.length`), 1);
  // Its edge widens it, up to twice its width (the page re-centres); the lock beside REVISE keeps it; a double-click puts it back.
  const L = await app.rect('#left'), y = L.top + 150;
  await app.move(L.right - 2, y);
  assert.equal(await app.eval(`getComputedStyle(document.getElementById('scenes')).cursor`), 'col-resize', 'the resize cursor at the edge');
  await app.drag(L.right - 2, y, L.right + 600, y, 6);
  assert.equal((await app.rect('#left')).width, 2 * L.width, 'twice its width at most');
  assert.equal(await app.eval('__stet.settings().panelWidths.left'), 2 * L.width, 'kept');
  await app.clickOn('#btn-lock');
  await app.until('__stet.settings().panelsLocked === true');
  await app.drag(2 * L.width + L.left - 2, y, L.right - 100, y, 4);
  assert.equal((await app.rect('#left')).width, 2 * L.width, 'locked: as it was');
  await app.clickOn('#btn-lock');
  await app.until('__stet.settings().panelsLocked === false');
  await app.click(2 * L.width + L.left - 2, y, { count: 2 });
  await app.until(async () => (await app.rect('#left')).width === L.width, { what: 'back to its usual width' });
  await app.eval(`__stet.cmd.run('panel-scenes')`);
  await tl('t.setTimecodes([])'); // (the next test starts from none)
});

test('the timeline: a timecode sets the pace of the ruler; crowded labels give way to the newest; Ctrl+Shift+T hides it', async () => {
  const pages = await app.eval('__stet.view.pages.length');
  // At the start of the last page at twice its minutes (Up nudges a second on): twice the running time.
  await tl('t.editTimecode(__stet.view.pages.length - 1)');
  await app.eval(`document.querySelector('.tc-pop .tc-time').value = '${hms(120 * (pages - 1) - 1)}'`);
  await app.key('ArrowUp');
  await app.eval(`(() => { const p = document.querySelector('.tc-pop'); p.querySelector('.tc-tag').value = 'Act three'; p.querySelector('[aria-label="pink"]').click(); p.querySelector('.tc-tag').focus(); })()`);
  await app.key('Enter');
  assert.equal(await app.eval('!!document.querySelector(".tc-pop")'), false, 'Enter closes it');
  assert.equal(await app.eval(`document.querySelector('#timeline .tl-end').textContent`), lbl(120 * pages));
  assert.equal(await app.eval(`document.querySelector('#timeline .tl-tc.c-pink b').textContent`), 'Act three');
  assert.match(await app.eval('__stet.session.serialize()'), /"timecodes".*"n":"Act three","c":"pink"/s, 'saved with the script');
  await tl(`(() => { const b = __stet.editor.blocks; t.setTimecodes([{ id: b[1].id, line: 0, t: 60, tag: 'Older' }, { id: b[2].id, line: 0, t: 62, tag: 'Newer' }]); })()`);
  assert.deepEqual(await app.eval(`[...document.querySelectorAll('#timeline .tl-tc:not(.gone)')].map((e) => e.classList.contains('mute') + ':' + e.textContent)`), ['true:1:00Older', 'false:1:02Newer']);
  await app.key('Mod+Shift+T');
  assert.equal(await app.eval('document.getElementById("timeline").hidden'), true);
  await app.key('Mod+Shift+T');
  await app.until(`!document.getElementById('timeline').hidden && !document.getElementById('timeline').getAnimations().length`, { what: 'the timeline back in place' });
});

// ---- spelling ----

/** Click a row of the open menu by its text, for real (not one still fading out). */
async function menuRow(text) {
  const r = await app.eval(`(() => { const m = [...document.querySelectorAll('.menu .mi, .sp-menu .sp-act')].find((x) => !x.closest('[style*="pointer-events: none"]') && x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!m) return null; const b = m.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  assert.ok(r, 'a menu row ' + text);
  await app.click(r.x, r.y);
}

test('spelling: obvious slips underlined (names left alone), fixed, added or ignored from a right-click; Auto corrects on Space', async () => {
  await app.load([['action', 'Mara opens teh door. Rain on the glass, dorr open.'], ['character', 'MARA'], ['dialogue', 'I recieve nothing, Mara.'], ...Array.from({ length: 160 }, () => ['action', 'Rain on the glass.'])]);
  const flagged = () => app.eval('__stet.spelling.marks.map((m) => m.word)');
  await app.until(`document.querySelectorAll('.spr').length === 3`, { what: 'three underlines' });
  assert.deepEqual(await flagged(), ['teh', 'dorr', 'recieve'], 'the slips, not the name');
  const rightClick = async () => { const r = await app.rect('.spr'); await app.click(r.x, r.y, { button: 'right' }); await app.until(`[...document.querySelectorAll('.sp-menu')].some((m) => m.style.pointerEvents !== 'none')`, { what: 'the spelling menu' }); };
  // A fix from the menu: one undo step, the caret where it was, and the script stays where it is
  // (the caret pages away: no jump to it).
  const last = await app.eval('__stet.editor.blocks.length - 1'), top = await app.eval('__stet.view.scroller.scrollTop');
  await app.caret(last, 0);
  await app.eval(`__stet.view.scroller.scrollTop = ${top}`);
  await app.until(`document.querySelectorAll('.spr').length === 3`, { what: 'the first page back' });
  await rightClick();
  assert.equal(await app.eval(`[...document.querySelectorAll('.sp-menu .sp-fix')].map((x) => x.textContent).join()`), 'the', 'its one fix');
  await menuRow('the');
  await app.until(`__stet.editor.blocks[0].text.startsWith('Mara opens the door.')`, { what: 'the fix' });
  assert.deepEqual(await app.eval('new Promise((r) => requestAnimationFrame(() => r([__stet.view.scroller.scrollTop, __stet.editor.caret.b])))'), [top, last],'no jump: the page stays, the caret too');
  // Ignored in this script (kept with it), added to the dictionary (every script).
  const drawn = (n) => app.until(`document.querySelectorAll('.spr').length === ${n}`, { what: n + ' underlines drawn' });
  await drawn(2);
  assert.deepEqual(await flagged(), ['dorr', 'recieve']);
  await rightClick(); await menuRow('IGNORE');
  await drawn(1);
  assert.deepEqual(await flagged(), ['recieve'], 'dorr ignored');
  assert.deepEqual(await app.eval('__stet.session.doc.revision.ignored'), [{ text: 'dorr', category: 'spelling' }]);
  await rightClick(); await menuRow('DICTIONARY');
  await drawn(0);
  assert.ok((await app.eval('__stet.settings().dictionary')).includes('recieve'));
  // Auto, from the toolbar's SPELLING menu: Space corrects the word just finished; Ctrl+Z takes it back.
  await app.clickOn('#btn-spell'); await menuRow('Auto');
  await app.until('__stet.spelling.opts.auto');
  const end = await app.eval('__stet.editor.blocks[0].text.length');
  await app.caret(0, end);
  await app.type(' Rain wlak ');
  await app.until(`__stet.editor.blocks[0].text.endsWith(' Rain walk ')`, { what: 'wlak corrected (and the keyboard still with the script after the menus)' });
  await app.key('Mod+Z');
  assert.ok((await app.eval('__stet.editor.blocks[0].text')).endsWith(' Rain wlak '), 'undone, the space kept');
  await app.clickOn('#btn-spell'); await menuRow('Auto');
  await app.until('!__stet.spelling.opts.auto');
});

test('spelling on several selected words at once: the obvious fixes in one undo step, or all of them ignored', async () => {
  await app.load([['action', 'Mara opens teh door.'], ['action', 'She says ghe wlak. A dorr.']]);
  const flagged = () => app.eval('__stet.spelling.marks.map((m) => m.word)');
  await app.until(`document.querySelectorAll('.spr').length === 4`, { what: 'four underlines' });
  const rightClick = async () => { const r = await app.rect('.spr'); await app.click(r.x, r.y, { button: 'right' }); await app.until(`[...document.querySelectorAll('.sp-menu')].some((m) => m.style.pointerEvents !== 'none')`, { what: 'the spelling menu' }); };
  // With nothing selected, a right-click is about that one word, as before.
  await rightClick();
  assert.equal(await app.eval(`[...document.querySelectorAll('.sp-menu .sp-fix')].map((x) => x.textContent).join()`), 'the');
  await app.key('Escape');
  // With both paragraphs selected: every flagged word in the selection.
  await app.eval(`(() => { const e = __stet.editor; e.setSel({ b: 0, o: 0 }, { b: 1, o: e.blocks[1].text.length }); __stet.input.after(); })()`);
  await app.until(`document.querySelectorAll('.spr').length === 4`, { what: 'the underlines drawn again' });
  const sure = await app.eval('__stet.spelling.marks.filter((m) => m.auto).length');
  assert.ok(sure >= 2 && sure < 4, 'some have one obvious fix, some none: ' + sure);
  await rightClick();
  assert.equal(await app.eval(`[...document.querySelectorAll('.sp-menu')].find((m) => m.style.pointerEvents !== 'none').querySelector('.sp-fix').textContent`), `Correct ${sure} of 4`, 'the menu is about them all');
  await menuRow('Correct');
  await app.until(`__stet.editor.blocks[0].text === 'Mara opens the door.'`, { what: 'the fixes' });
  assert.match(await app.eval('__stet.editor.blocks[1].text'), /^She says ghe walk\. A door\.$/, 'the one with several possible fixes left for the writer');
  await app.key('Mod+Z');
  assert.deepEqual(await app.blocks(), [['action', 'Mara opens teh door.'], ['action', 'She says ghe wlak. A dorr.']], 'one undo step takes them all back');
  await app.eval(`(() => { const e = __stet.editor; e.setSel({ b: 1, o: 0 }, { b: 1, o: e.blocks[1].text.length }); __stet.input.after(); })()`);
  await app.until(`document.querySelectorAll('.spr').length === 4`, { what: 'the underlines back' });
  const r = await app.eval(`(() => { const b = [...document.querySelectorAll('.spr')].at(-1).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  await app.click(r.x, r.y, { button: 'right' });
  await app.until(`[...document.querySelectorAll('.sp-menu')].some((m) => m.style.pointerEvents !== 'none')`, { what: 'the menu for the second paragraph' });
  await menuRow('IGNORE');
  await app.until(`document.querySelectorAll('.spr').length === 1`, { what: 'only the word outside the selection left' });
  assert.deepEqual(await flagged(), ['teh']);
  assert.equal((await app.eval('__stet.session.doc.revision.ignored')).length, 3, 'the three in the selection, kept with the script');
});

test('a changed shortcut works, and the old keys no longer do', async () => {
  await app.load([['action', 'Text.']]);
  await app.caret(0, 0, 5);
  await app.eval(`__stet.cmd.setShortcuts({ 'type-character': ['Ctrl+T C'] })`);
  await app.key('Mod+3');
  assert.equal(await app.eval('__stet.editor.block.type'), 'action', 'Ctrl+3 is free now');
  await app.key('Mod+T'); await app.key('C'); // (shortcuts written with Ctrl are Cmd on a Mac; Cmd+M would be the Mac's Minimize)
  assert.deepEqual(await app.blocks(), [['character', 'TEXT.']]);
  await app.eval(`__stet.cmd.setShortcuts({})`);
});

test('Script / Prose: a blank document switches at once, its elements and page with it, and back', async () => {
  await app.load([['action', '']]);
  const state = () => app.eval(`({ mode: document.getElementById('btn-mode')?.dataset.m, first: document.querySelector('#eltypes .tb')?.dataset.t, n: document.querySelectorAll('#eltypes .tb').length, prose: !!document.querySelector('#content .page.prose') })`);
  await app.clickOn('#btn-mode'); // (one button: a click turns the blank screenplay into prose)
  await app.until(async () => (await state()).prose, { what: 'a prose page' });
  assert.deepEqual(await state(), { mode: 'prose', first: 'scene', n: 7, prose: true });
  assert.equal(await app.dialog(), '', 'a blank document is not asked about');
  await app.type('Once.');
  assert.equal(await app.eval('__stet.editor.blocks[0].type'), 'prose');
  await app.load([['action', '']]);
  assert.deepEqual(await state(), { mode: 'script', first: 'scene', n: 7, prose: false });
});

test('save, reopen and export a PDF on A4 in the script font', async () => {
  await app.load([['scene', 'INT. HARBOUR - NIGHT'], ['character', 'MARA'], ['dialogue', 'And instead of a Watson he always has with him a cute twenty-year-old.']]);
  const file = path.join(tmp, 'smoke.stet'), pdf = path.join(tmp, 'smoke.pdf');
  assert.ok((await app.saveTo(file)).ok, 'saved');
  await app.load([['action', 'Something else.']]);
  assert.equal(await app.eval(`__stet.openPath(${JSON.stringify(file)})`), true);
  assert.deepEqual((await app.blocks()).map((b) => b[0]), ['scene', 'character', 'dialogue'], 'reopened');
  const r = await app.eval(`window.stet.invoke('export:pdf', { json: __stet.session.serialize(), options: { titlePage: false }, name: 'smoke', file: ${JSON.stringify(pdf)} })`);
  assert.ok(r.ok, r.error);
  const bytes = (await fs.readFile(pdf)).toString('latin1');
  assert.match(bytes, /^%PDF-/);
  assert.match(bytes, /\/MediaBox \[0 0 595\.32 841\.92\]/);
  assert.match(bytes, /\/BaseFont \/STETCourier-Regular/);
  assert.match(bytes, /\/FontFile2/);
});

test('File > Project Manager: the open project listed and renamed there; the window writes on under the new name', async () => {
  await app.load([['scene', 'INT. DOCK - DAY'], ['action', 'Gulls.']]);
  const file = path.join(tmp, 'Dock.stet'), renamed = path.join(tmp, 'Pier.stet');
  assert.ok((await app.saveTo(file)).ok, 'saved');
  void app.eval('__stet.openProjects()');
  const row = (name) => `[...document.querySelectorAll('#overlay .pm-row')].find((r) => r.querySelector('.pm-label').textContent === ${JSON.stringify(name)})`;
  await app.until(`!!(${row('Dock')})`, { what: 'the open project listed' });
  await app.eval(`${row('Dock')}.click()`);
  await app.key('F2');
  await app.until(`document.activeElement?.classList.contains('pm-label')`, { what: 'the name field' });
  await app.key('Mod+a');
  await app.type('Pier');
  await app.key('Enter');
  await app.until(`__stet.session.path === ${JSON.stringify(renamed)}`, { what: 'the window on the new path' });
  await app.key('Escape');
  await app.noDialog();
  await app.eval('__stet.input.focus()');
  await app.key('Mod+End');
  await app.type(' Rope.');
  await app.until('!__stet.session.dirty', { what: 'saved' });
  await assert.rejects(fs.access(file), 'nothing written back under the old name');
});

// Every step of the probe drives the real editor and view: a change that breaks one fails here.
test('the performance probe runs every step and gives a score', async () => {
  await app.load([['action', 'Mine.']]);
  await app.eval('window.__stetPerfSizes = [3]');
  const r = await app.eval(`(async () => { const x = await __stet.cmd.get('perf').run(); return { score: x.score, failed: x.stages.failed, errors: x.stages.errors, coverage: x.coverage }; })()`);
  assert.deepEqual(r.errors, {});
  assert.deepEqual(r.failed, []);
  // (a shared Mac runner may draw no frames, and then the probe rightly measures less: what must never happen is a step failing)
  assert.ok(r.coverage >= 0.5, `coverage ${r.coverage}`);
  assert.ok(Number.isInteger(r.score) && r.score >= 0 && r.score <= 100, `score ${r.score}`);
  await app.key('Escape');
  await app.noDialog();
  assert.equal(await app.eval('__stet.editor.blocks[0].text'), 'Mine.');
});

test('Tools has the one way to the browser version, and it only opens a link', async () => {
  const c = await app.eval(`(() => { const c = __stet.cmd.get('browser-version'); return { label: c.label, cat: c.cat, run: String(c.run) }; })()`);
  assert.equal(c.cat, 'Tools');
  assert.match(c.run, /app:open-url/);
});
