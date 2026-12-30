// STET coming up: once its contents begin to show, nothing in the window moves or changes size, in a
// maximized window and in one
// that is not, with the last screenplay opened again well into it.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { App, scratch, userData } from './harness.js';
import { newDocument, makeBlock } from '../../src/core/model.js';
import { serialize } from '../../src/core/serialize.js';

// Where everything stands, at every frame from the first one that can be seen.
const WATCH = `
  const seen = window.__seen = [], late = window.__late = [];
  let size = '';
  addEventListener('resize', () => { const was = size; size = innerWidth + 'x' + innerHeight; if (size !== was && !document.documentElement.matches('.starting')) late.push(size); });
  const box = (sel) => { const e = document.querySelector(sel), r = e?.getBoundingClientRect(); return r ? [r.left, r.top, r.width, r.height].map((x) => Math.round(x * 10) / 10).join(' ') : ''; };
  const look = () => {
    if (!document.documentElement.matches('.starting, .opening')) seen.push({ t: performance.now(), window: innerWidth + ' ' + innerHeight, scroll: document.getElementById('scroller').scrollTop,
      page: box('.page:not(.metric-probe)'), toolbar: box('#elright'), timeline: box('#timeline'), playhead: box('.tl-head'), scene: box('.tl-cur'), title: box('#doctitle'), status: box('#st-goal') });
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);`;

let file, doc;
before(async () => {
  file = path.join(await scratch('stet-startup'), 'Harbour.stet');
  doc = newDocument('HARBOUR');
  doc.settings.backup.enabled = false;
  doc.blocks = Array.from({ length: 300 }, (_, i) => (i % 12 ? makeBlock('action', `Line ${i}. The harbour lights were already burning when Mara came down to the water, and she stood there listening to the boats.`) : makeBlock('scene', `INT. ROOM ${i} - DAY`)));
  await fs.writeFile(file, await (await import('../../src/main/container.js')).encode(serialize(doc)));
});

for (const maximized of [true, false]) {
  test(`${maximized ? 'maximized' : 'at its own size'}: nothing moves once it can be seen`, async () => {
    const ud = await userData({ 'settings.json': {
      theme: 'light', zoom: 1.2, showTitlePage: false, timeline: true, timelineDefault: true, recent: [{ path: file, name: 'Harbour', opened: 1 }], lastEdited: file,
      places: [{ id: doc.meta.id, caret: { b: 150, o: 10 }, top: { b: 148, o: 0 }, dy: 0.4 }], window: { x: 60, y: 40, width: 1000, height: 640, maximized } } });
    const app = await App.launch({ userData: ud, real: true, watch: WATCH });
    try {
      await app.until(`window.__seen.length > 1 && performance.now() - __seen[0].t > 700`, { what: 'the first moments on screen' });
      const { seen, late } = await app.eval('({ seen: window.__seen, late: window.__late })');
      assert.equal(await app.eval('__stet.session.path'), file, 'the last screenplay open');
      assert.ok(seen[0].scroll > 1000, 'where it was left');
      // (on Windows it is maximized while unseen: Windows' own opening animation ends in a jump of 13 px, main.js)
      if (process.platform === 'win32') assert.deepEqual(late, [], 'it has its size before it is shown');
      for (const k of Object.keys(seen[0])) if (k !== 't') assert.deepEqual([...new Set(seen.map((s) => s[k]))], [seen[0][k]], `the ${k} stays where it first shows`);
    } finally { await app.close(); }
  });
}
