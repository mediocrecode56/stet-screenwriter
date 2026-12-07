// Prose is timed by reading (core/timeline.js): its words at the reader's speed, page by page.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readingTimes, readingLabel, cleanWpm, timeScale, READING_WPM, WPM_MIN, WPM_MAX } from '../../src/core/timeline.js';
import { paginate } from '../../src/core/layout.js';
import { SCRIPT, useSheet, proseSheet } from '../../src/core/sheet.js';
import { newDocument, makeBlock } from '../../src/core/model.js';
import { documentWords } from '../../src/core/text.js';

afterEach(() => useSheet(SCRIPT));

function novel(chapters = 6, paras = 30) {
  useSheet(proseSheet({ preset: 'novel' }));
  const blocks = [];
  for (let c = 0; c < chapters; c++) {
    blocks.push(makeBlock('scene', `Chapter ${c + 1}`));
    for (let p = 0; p < paras; p++) blocks.push(makeBlock('action', 'The rain kept on through the night and nobody in the house could sleep for the noise of it on the roof. '.repeat(1 + (p % 3))));
  }
  const doc = newDocument();
  doc.settings.mode = 'prose';
  doc.blocks = blocks;
  return { blocks, pages: paginate(blocks, doc.settings) };
}

test('reading time: every word read once, at the reader’s speed, rising page by page', () => {
  const { blocks, pages } = novel();
  assert.ok(pages.length > 5);
  const words = documentWords(blocks), pts = readingTimes(blocks, pages, 240);
  assert.equal(pts.at(-1).x, pages.length);
  assert.ok(Math.abs(pts.at(-1).t - words / 4) < 0.5, 'the whole book: its words at 240 a minute (4 a second)');
  for (let i = 1; i < pts.length; i++) assert.ok(pts[i].x > pts[i - 1].x && pts[i].t >= pts[i - 1].t);
  const scale = timeScale(pts);
  assert.ok(Math.abs(scale.at(pages.length) - words / 4) < 0.5);
  assert.ok(Math.abs(scale.pos(scale.at(2.5)) - 2.5) < 1e-6, 'time and place lead back to each other');
  // Twice as fast: half the time.
  assert.ok(Math.abs(readingTimes(blocks, pages, 480).at(-1).t * 2 - pts.at(-1).t) < 0.5);
});

test('a chapter starts exactly when the words before it are read, wherever it falls on its page', async () => {
  const { blocks, pages } = novel(5, 7);
  const { scriptPos } = await import('../../src/core/timeline.js');
  const scale = timeScale(readingTimes(blocks, pages, 300));
  let before = 0;
  blocks.forEach((b, bi) => {
    if (b.type === 'scene') assert.ok(Math.abs(scale.at(scriptPos(pages, bi)) - before / 5) < 1e-6, `chapter at block ${bi}`);
    before += documentWords([b]);
  });
});

test('reading speed: the default is the average adult’s; nonsense falls back to it', () => {
  assert.equal(READING_WPM, 238);
  assert.equal(cleanWpm(300.4), 300);
  for (const bad of [null, undefined, 'fast', NaN, WPM_MIN - 1, WPM_MAX + 1, -5]) assert.equal(cleanWpm(bad), READING_WPM);
  const { blocks, pages } = novel(1, 4);
  assert.deepEqual(readingTimes(blocks, pages, 'nonsense'), readingTimes(blocks, pages, READING_WPM));
  assert.deepEqual(readingTimes([], [], 238), []);
});

test('reading labels say it briefly', () => {
  assert.equal(readingLabel(0), '0 min');
  assert.equal(readingLabel(20), '< 1 min');
  assert.equal(readingLabel(12 * 60 + 10), '12 min');
  assert.equal(readingLabel(3600), '1 h');
  assert.equal(readingLabel(3900), '1 h 5 min');
});
