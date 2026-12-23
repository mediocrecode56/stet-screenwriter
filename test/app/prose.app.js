// Prose in the real app: File > New… as a screenplay or prose, the Script / Prose switch and its
// conversion (a copy in the old form kept), prose pages drawn in Times where the caret and the mouse
// find each letter, the Format menu's prose settings, the preview and the print-ready book PDF.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { App, scratch, userData } from './harness.js';

let app, tmp;
before(async () => {
  tmp = await scratch('stet-prose');
  app = await App.launch({ userData: await userData({}) });
  await app.until('!!__stet.session.doc');
});
after(() => app?.close());

const NOVEL = { mode: 'prose', prose: { preset: 'novel' } };
const PARA = 'The harbour lights were already burning when Mara came down to the water, and for a long while she stood at the end of the pier listening to the boats knock against each other in the dark.';
const toolbar = () => app.eval(`({ types: [...document.querySelectorAll('#eltypes .tb')].map((b) => b.textContent.replace(/\\d+$/, '')), mode: document.getElementById('btn-mode')?.dataset.m, prose: !!document.querySelector('#content .page.prose') })`);

test('File > New… offers a screenplay or prose; prose brings its own elements', async () => {
  await app.load([['action', '']]);
  void app.eval('__stet.cmd.run("new")');
  await app.dialogMatching(/NEW[\s\S]*SCRIPT[\s\S]*PROSE/);
  await app.eval(`[...document.querySelectorAll('#overlay .kind-seg .tb')].find((b) => b.dataset.m === 'prose').click()`);
  assert.match(await app.eval(`document.querySelector('#overlay .dlg input[type=text]').value`), /^Untitled Novel$/);
  await app.press('Not now');
  await app.noDialog();
  await app.until(`!!document.querySelector('#content .page.prose')`, { what: 'a prose page' });
  const t = await toolbar();
  assert.deepEqual(t.types, ['CHAPTER', 'PROSE', 'DIALOGUE', 'QUOTE', 'SECTION', 'EPIGRAPH', 'BREAK']);
  assert.equal(t.mode, 'prose');
  assert.equal(await app.eval('__stet.editor.blocks[0].type'), 'prose');
  // A 5.5 × 8.5 in page.
  const w = await app.eval(`document.querySelector('#content .page.prose:not(.title-page)').getBoundingClientRect().width / __stet.view.z`);
  assert.ok(Math.abs(w - 5.5 * 96) < 1, String(w));
  assert.match(await app.eval(`document.getElementById('st-scene').textContent`), /CHAPTER/);
  assert.equal(await app.eval(`document.getElementById('scene-head').textContent`), 'CHAPTERS');
});

test('the caret and the mouse find each letter where Times draws it, on justified lines too', async () => {
  await app.load([['scene', 'Chapter One'], ['prose', PARA], ['prose', PARA + ' ' + PARA]], NOVEL);
  await app.frame();
  // For several offsets: where the caret goes, and where the browser drew that letter.
  const r = await app.eval(`(() => {
    const out = [];
    const v = __stet.view, ed = __stet.editor;
    const lines = [...document.querySelectorAll('#content .page.prose .l')];
    for (const [b, o] of [[1, 0], [1, 40], [1, 90], [2, 5], [2, 150], [2, 260]]) {
      ed.setSel({ b, o }); __stet.input.after();
      const c = v.caretRect();
      const want = ed.blocks[b].text.slice(o, o + 6);
      // the drawn line holding that text at that place
      let best = null;
      for (const el of lines) {
        const t = el.textContent, i = t.indexOf(want);
        if (i < 0) continue;
        const node = el.firstChild.nodeType === 3 ? el.firstChild : el.firstChild.firstChild;
        const range = document.createRange(); range.setStart(node, i); range.setEnd(node, i + 1);
        const rr = range.getBoundingClientRect(), cr = document.getElementById('content').getBoundingClientRect();
        const dy = Math.abs(rr.top - cr.top - c.y) ;
        if (!best || dy < best.dy) best = { dx: rr.left - cr.left - c.x, dy };
      }
      out.push(best);
    }
    return out;
  })()`);
  for (const x of r) {
    assert.ok(x, 'drawn');
    assert.ok(Math.abs(x.dx) < 1.5, `caret ${x.dx.toFixed(2)}px from the letter`);
  }
  // A click lands between the letters it is on.
  const hit = await app.eval(`(() => {
    const el = [...document.querySelectorAll('#content .page.prose .l')].find((e) => e.textContent.includes('pier'));
    const node = el.firstChild, i = el.textContent.indexOf('pier');
    const range = document.createRange(); range.setStart(node, i + 2); range.setEnd(node, i + 3);
    const rr = range.getBoundingClientRect();
    const p = __stet.view.posAt(rr.left + 1, rr.top + rr.height / 2);
    return __stet.editor.blocks[p.b].text.slice(p.o, p.o + 2);
  })()`);
  assert.equal(hit, 'er');
});

test('typing in prose: curly quotes, a Dialogue opens with its mark, a keystroke repaints one page', async () => {
  await app.load([['prose', '']], NOVEL);
  await app.type('She said "go" and didn\'t.');
  assert.equal(await app.eval('__stet.editor.blocks[0].text'), 'She said “go” and didn’t.');
  await app.key('Enter');
  await app.key('Mod+3');
  assert.equal(await app.eval('__stet.editor.block.type'), 'speech');
  await app.type('Wait,');
  assert.equal(await app.eval('__stet.editor.block.text'), '“Wait,');
  // A keystroke changes only the page it is on: every other page node stays as it was.
  await app.load(Array.from({ length: 40 }, (_, i) => ['prose', PARA + ' ' + i]), NOVEL);
  await app.caret(0, 5);
  await app.frame();
  const before = await app.eval(`(() => { window.__pg = [...document.querySelectorAll('#content .page:not(.title-page)')]; window.__h = window.__pg.map((p) => p.innerHTML); return window.__pg.length; })()`);
  await app.type('x');
  await app.frame();
  const changed = await app.eval(`window.__pg.filter((p, i) => p.isConnected && p.innerHTML !== window.__h[i]).length`);
  assert.ok(before >= 2);
  assert.equal(changed, 1);
});

test('Format: presets, page sizes and the blank A4 page; the menu groups its commands in submenus', async () => {
  await app.load([['scene', 'One'], ['prose', PARA]], NOVEL);
  const width = () => app.eval(`(document.querySelector('#content .page.prose:not(.title-page)')?.getBoundingClientRect().width || 0) / __stet.view.z`);
  await app.eval(`__stet.setProse({ trim: '6x9' })`);
  await app.until(async () => Math.abs((await width()) - 6 * 96) < 1, { what: 'a 6 × 9 page' });
  await app.eval(`__stet.setProse({ preset: 'plain' })`);
  await app.until(async () => Math.abs((await width()) - 793.7) < 1, { what: 'an A4 page' });
  assert.equal(await app.eval('__stet.session.doc.settings.prose.preset'), 'plain');
  await app.eval(`__stet.setProse({ preset: 'manuscript' })`);
  assert.equal(await app.eval('__stet.session.doc.settings.prose.spacing'), 2);
  // The Format menu: its submenus, and the prose settings only in prose.
  const menu = async () => {
    await app.eval(`[...document.querySelectorAll('#menubar .mb')].find((b) => b.textContent === 'Format').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))`);
    await app.until(`!!document.querySelector('.menu')`);
    const items = await app.eval(`[...document.querySelectorAll('.menu > .mi')].map((m) => m.firstChild.textContent)`);
    await app.key('Escape');
    await app.until(`!document.querySelector('.menu')`);
    return items;
  };
  const prose = await menu();
  for (const x of ['Script', 'Prose', 'Preset', 'Page Size', 'Type Size', 'Line Spacing', 'Text Style', 'Alignment', 'Highlight', 'Notes']) assert.ok(prose.includes(x), x + ' in ' + prose);
  await app.load([['action', 'x']]);
  const script = await menu();
  assert.ok(!script.includes('Preset') && script.includes('Text Style') && !script.includes('Bold'));
});

test('Script / Prose: a blank document changes at once; one with text asks, converts and keeps a copy', async () => {
  await app.load([['action', '']]);
  await app.eval(`__stet.switchMode('prose')`);
  assert.equal(await app.dialog(), '');
  assert.equal((await toolbar()).mode, 'prose');
  await app.eval(`__stet.switchMode('script')`);
  assert.equal((await toolbar()).mode, 'script');
  // With text, saved: asked, converted in place, the screenplay kept beside it.
  await app.load([['scene', 'INT. HARBOUR - NIGHT'], ['action', 'Rain.'], ['character', 'MARY'], ['paren', '(quietly)'], ['dialogue', 'You said eight.']]);
  const file = path.join(tmp, 'Harbour.stet');
  assert.ok((await app.saveTo(file)).ok);
  const done = app.eval(`__stet.switchMode('prose')`);
  await app.dialogMatching(/TURN INTO PROSE[\s\S]*Keep a copy of the screenplay/);
  await app.press('Convert');
  assert.equal(await done, true);
  assert.deepEqual(await app.blocks(), [['scene', 'INT. HARBOUR - NIGHT'], ['prose', 'Rain.'], ['speech', '“You said eight,” Mary said quietly.']]);
  assert.equal(await app.eval('__stet.session.path'), file, 'the same file');
  await fs.access(path.join(tmp, 'Harbour (Screenplay).stet'));
  const read = (f) => app.eval(`window.stet.invoke('doc:read', ${JSON.stringify(f)}).then((r) => r.json)`);
  const copy = await read(path.join(tmp, 'Harbour (Screenplay).stet'));
  assert.match(copy, /INT\. HARBOUR/);
  assert.doesNotMatch(copy, /"mode":\s*"prose"/);
  await app.until(`!__stet.session.dirty`, { what: 'the converted document saved', timeout: 10000 });
  assert.match(await read(file), /"mode":\s*"prose"/);
  // Back, without a copy: Cancel changes nothing; then convert.
  let p = app.eval(`__stet.switchMode('script')`);
  await app.dialogMatching(/TURN INTO A SCREENPLAY/);
  await app.press('Cancel');
  assert.equal(await p, false);
  assert.equal((await toolbar()).mode, 'prose');
  p = app.eval(`__stet.switchMode('script', { copy: false })`);
  assert.equal(await p, true);
  assert.deepEqual((await app.blocks()).map((b) => b[0]), ['scene', 'action', 'character', 'paren', 'dialogue']);
  await assert.rejects(fs.access(path.join(tmp, 'Harbour (Prose).stet')));
});

test('the preview shows prose pages; the book exports print-ready with Times embedded and a TrimBox', async () => {
  const blocks = [];
  for (let c = 1; c <= 3; c++) { blocks.push(['scene', `Chapter ${c}`]); for (let i = 0; i < 12; i++) blocks.push(['prose', PARA]); }
  await app.load(blocks, NOVEL, 'The Harbour');
  await app.eval(`__stet.session.doc.titlePage.author = 'Ana Lima'`);
  void app.eval('__stet.cmd.run("print")');
  await app.until(`!!document.querySelector('#overlay .preview .sheet.prose .l')`, { what: 'the prose preview drawn' });
  assert.match(await app.dialog(), /5\.5 × 8\.5 in · Times 11/);
  await app.press('Cancel');
  await app.noDialog();
  void app.eval('__stet.exportBook()');
  await app.until(`/pages/.test(document.querySelector('#overlay .book-info')?.textContent || '')`, { what: 'the book dialog' });
  assert.match(await app.dialog(), /EXPORT BOOK FOR PRINT[\s\S]*inside margin[\s\S]*spine/);
  await app.press('Cancel');
  await app.noDialog();
  const pdf = path.join(tmp, 'book.pdf');
  const r = await app.eval(`window.stet.invoke('export:pdf', { json: __stet.session.serialize(), options: { book: { profile: 'paperback', trim: '6x9' } }, name: 'b', file: ${JSON.stringify(pdf)} })`);
  assert.ok(r.ok, r.error);
  const bytes = (await fs.readFile(pdf)).toString('latin1');
  assert.match(bytes, /\/TrimBox \[0 0 432 648\]/);
  assert.match(bytes, /\/BaseFont \/(TimesNewRoman|Times-Roman|LiberationSerif)/);
  const prose = path.join(tmp, 'prose.pdf');
  const r2 = await app.eval(`window.stet.invoke('export:pdf', { json: __stet.session.serialize(), options: { titlePage: true }, name: 'p', file: ${JSON.stringify(prose)} })`);
  assert.ok(r2.ok, r2.error);
  assert.match((await fs.readFile(prose)).toString('latin1'), /\/MediaBox \[0 0 396 612\]/);
});

test('reading time: a slim timeline with nothing to pin, each chapter its reading time, the speed changed from the panel or Tools', async () => {
  const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ') + '.';
  await app.load([['scene', 'One'], ['prose', words(476)], ['scene', 'Two'], ['prose', words(238)]], NOVEL);
  if (!(await app.eval('__stet.timeline.visible'))) await app.eval('__stet.timeline.show(true)');
  await app.until(`document.getElementById('timeline').classList.contains('prose')`, { what: 'the prose timeline' });
  assert.equal(await app.eval(`document.getElementById('timeline').offsetHeight`), 36, 'slimmer than the screenplay’s 48');
  assert.equal(await app.eval('Math.round(__stet.timeline.runtime())'), Math.round((476 + 238 + 2) * 60 / 238), 'every word at 238 a minute');
  // No timecodes: a right-click on the bar offers nothing; the script shows none beside its chapters.
  const r = await app.rect('#timeline .tl-inner');
  await app.click(r.x, r.y, { button: 'right' });
  assert.equal(await app.eval(`!!document.querySelector('.menu') || !!document.querySelector('.tc-pop')`), false);
  // The chapters panel: each chapter's reading time; its WPM offers the speeds.
  if (!(await app.eval(`document.getElementById('left').dataset.open === '1'`))) await app.eval('__stet.cmd.run("panel-scenes")');
  await app.until(`document.querySelectorAll('#scenes .row').length === 2`, { what: 'the chapters' });
  assert.deepEqual(await app.eval(`[...document.querySelectorAll('#scenes .row .n')].map((e) => e.textContent)`), ['2 min', '1 min']);
  assert.equal(await app.eval(`document.getElementById('scene-wpm').textContent`), '238 WPM');
  await app.until(`document.getElementById('scene-wpm').getBoundingClientRect().left >= 0 && !document.getElementById('left').getAnimations({ subtree: true }).length`, { what: 'the panel in place' });
  await app.clickOn('#scene-wpm');
  await app.until(`[...document.querySelectorAll('.menu .mi')].some((m) => /Skimming · 400 WPM/.test(m.textContent))`, { what: 'the speeds' });
  await app.eval(`[...document.querySelectorAll('.menu .mi')].find((m) => /Skimming/.test(m.textContent)).dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))`);
  await app.until(`document.getElementById('scene-wpm').textContent === '400 WPM'`, { what: 'the new speed' });
  assert.equal(await app.eval('Math.round(__stet.timeline.runtime())'), Math.round((476 + 238 + 2) * 60 / 400));
  assert.equal((await app.eval('__stet.settings()')).readingWpm, 400, 'kept with the settings');
  // Tools > Reading Speed…: any speed.
  assert.ok(await app.eval(`__stet.cmd.get('reading-speed').enabled()`));
  void app.eval('__stet.cmd.run("reading-speed")');
  await app.dialogMatching(/READING SPEED/);
  // One row, nothing to scroll and nothing to read: − speed + words a minute.
  assert.deepEqual(await app.eval(`(() => { const d = document.querySelector('#overlay .dlg'), b = d.querySelector('.body'); return { wide: d.scrollWidth <= d.clientWidth && b.scrollWidth <= b.clientWidth, hint: !!d.querySelector('.hint') }; })()`), { wide: true, hint: false });
  await app.clickOn('#overlay .wpm-step:last-of-type');
  assert.equal(await app.eval(`document.querySelector('#overlay input[type=number]').value`), '410', '+ is ten more');
  await app.eval(`(() => { const f = document.querySelector('#overlay input[type=number]'); f.value = '250'; })()`);
  await app.press('OK');
  await app.noDialog();
  await app.until(`document.getElementById('scene-wpm').textContent === '250 WPM'`);
  await app.eval('__stet.cmd.run("panel-scenes")');
});

test('spelling works on prose: slips in the text underlined, chapter titles left alone', async () => {
  await app.load([['scene', 'Teh Harbour'], ['prose', 'Rain on teh glass.'], ['speech', '“I recieve nothing,” she said.']], NOVEL);
  await app.until('__stet.spelling.marks.length >= 2', { what: 'the slips' });
  assert.deepEqual(await app.eval('__stet.spelling.marks.map((m) => m.word)'), ['teh', 'recieve']);
  await app.until(`document.querySelectorAll('.spr').length === 2`, { what: 'two underlines' });
});
