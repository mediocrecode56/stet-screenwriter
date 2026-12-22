// Revise > SCOPE: the elements a review checks (every screenplay) and the scenes left out (this one).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildChunks, chunkPrompt, reviewTypes, skippedBlocks, reviewableOf, SYSTEM_PROMPT } from '../../src/core/revision.js';
import { makeBlock, newDocument } from '../../src/core/model.js';
import { serialize, deserialize } from '../../src/core/serialize.js';

function script() {
  return [
    makeBlock('scene', 'INT. KITCHEN - NIGHT'),
    makeBlock('action', 'Mara enter in the kitchen.'),
    makeBlock('character', 'TEO'),
    makeBlock('dialogue', 'Nobody is awake.'),
    makeBlock('scene', 'EXT. YARD - DAY'),
    makeBlock('action', 'The dog bark at nobody.'),
    makeBlock('scene', 'INT. HALL - DAY'),
    makeBlock('action', 'Silence.'),
  ];
}

test('the usual elements unless the writer chose others, in the screenplay order', () => {
  assert.deepEqual([...reviewTypes(undefined)], [...reviewableOf('script')]);
  assert.deepEqual([...reviewTypes(null)], [...reviewableOf('script')]);
  assert.deepEqual([...reviewTypes(['dialogue', 'character', 'bogus'])], ['character', 'dialogue']);
  assert.equal(reviewTypes([]).size, 0);
});

test('only the chosen elements are reviewable; the others stay as context', () => {
  const [c] = buildChunks(script(), { types: new Set(['character', 'dialogue']) });
  assert.deepEqual(c.ids.map((x) => x.type), ['character', 'dialogue']);
  const p = chunkPrompt(c);
  assert.match(p, /e1 \[CHARACTER\] "TEO"/);
  assert.match(p, /-- \[ACTION\] "Mara enter/);
  assert.equal(buildChunks(script(), { types: new Set() }).length, 0, 'nothing chosen, nothing to send');
  assert.match(SYSTEM_PROMPT, /never its capitals/, 'capitals elements: words only');
});

test('a scene left out is not sent at all, not even as context', () => {
  const blocks = script();
  const skip = new Set([blocks[4].id]);
  assert.deepEqual(skippedBlocks(blocks, skip), [false, false, false, false, true, true, false, false]);
  const chunks = buildChunks(blocks, { skip });
  const text = chunks.map(chunkPrompt).join('\n');
  assert.ok(!text.includes('YARD') && !text.includes('dog'), 'the yard scene is left out');
  assert.ok(text.includes('Mara') && text.includes('Silence'));
  // Small chunks: the context of the next chunk skips it too.
  const small = buildChunks(blocks, { skip, target: 10 });
  assert.ok(!small.map(chunkPrompt).join('\n').includes('dog'));
  assert.equal(buildChunks(blocks, { skip: new Set(blocks.filter((b) => b.type === 'scene').map((b) => b.id)) }).length, 0, 'every scene left out: nothing to send');
});

test('the scenes left out are saved in the file by their headings, and come back', () => {
  const d = newDocument();
  d.blocks = script();
  d.revision = { ignored: [], skip: [d.blocks[4].id, d.blocks[6].id, 'gone'] };
  const json = serialize(d);
  assert.deepEqual(JSON.parse(json).revision.skip, [4, 6]);
  const back = deserialize(json).doc;
  assert.deepEqual(back.revision.skip, [back.blocks[4].id, back.blocks[6].id]);
  assert.equal(serialize(back), json);
  // Nothing skipped: nothing written. Indices that aren't scene headings are dropped on load.
  d.revision = { ignored: [] };
  assert.equal('revision' in JSON.parse(serialize(d)), false);
  const odd = JSON.parse(json);
  odd.revision.skip = [1, 4, 99, 'x'];
  assert.deepEqual(deserialize(JSON.stringify(odd)).doc.revision.skip.length, 1);
});

test('a page range: only the blocks printed on those pages are sent, not even the others as context', async () => {
  const { pageRange, outsidePages } = await import('../../src/core/revision.js');
  assert.equal(pageRange(null, 10), null);
  assert.equal(pageRange([1, 10], 10), null, 'every page: the whole screenplay');
  assert.equal(pageRange([0, 99], 10), null);
  assert.deepEqual(pageRange([7, 3], 10), [3, 7], 'reversed: put right');
  assert.deepEqual(pageRange(['2', '4'], 10), [2, 4], 'from the inputs');
  assert.deepEqual(pageRange([12, 15], 10), [10, 10], 'past the end: the last page');
  assert.equal(pageRange(['x', 2], 10), null);
  const blocks = script();
  // Three pages: the kitchen, the yard (whose action runs on to page 3), the hall.
  const pages = [
    { items: [{ bi: 0 }, { bi: 1 }, { bi: 2 }, { bi: 3 }] },
    { items: [{ bi: 4 }, { bi: 5 }] },
    { items: [{ bi: 5 }, { bi: 6 }, { bi: 7 }] },
  ];
  assert.deepEqual(outsidePages(blocks, pages, null), new Array(8).fill(false));
  assert.deepEqual(outsidePages(blocks, pages, [3, 3]), [true, true, true, true, true, false, false, false], 'a block split over pages counts on both');
  const text = buildChunks(blocks, { outside: outsidePages(blocks, pages, [2, 2]), target: 10 }).map(chunkPrompt).join('\n');
  assert.ok(text.includes('dog') && !text.includes('Mara') && !text.includes('KITCHEN') && !text.includes('Silence'), text);
});

test('the page range is saved in the file and comes back; a bad one is dropped', () => {
  const d = newDocument();
  d.blocks = script();
  d.revision = { ignored: [], pages: [2, 5] };
  const json = serialize(d);
  assert.deepEqual(JSON.parse(json).revision.pages, [2, 5]);
  assert.deepEqual(deserialize(json).doc.revision.pages, [2, 5]);
  for (const bad of [[5, 2], [0, 3], [1.5, 2], 'x', [1]]) {
    const j = JSON.parse(json);
    j.revision.pages = bad;
    assert.equal(deserialize(JSON.stringify(j)).doc.revision.pages, undefined, JSON.stringify(bad));
  }
});

test('prose is reviewed as prose: its own elements and defaults, chapter titles as context, its own prompt and settings', async () => {
  const { reviewTypes: rt, elementOrder, reviewableOf, systemPrompt, settingKey, wordsOf } = await import('../../src/core/revision.js');
  const { directionRequest } = await import('../../src/core/guidelines.js');
  assert.deepEqual(elementOrder('prose'), ['scene', 'prose', 'speech', 'quote', 'section', 'epigraph'], 'no scene break: it has no words');
  assert.deepEqual([...rt(null, 'prose')], ['prose', 'speech'], 'narration and dialogue by default; titles and quoted words are context');
  assert.deepEqual([...rt(['quote', 'action', 'prose'], 'prose')], ['prose', 'quote'], 'only prose elements');
  assert.deepEqual([...reviewableOf('script')], ['action', 'dialogue', 'paren'], 'the screenplay keeps its own');
  const blocks = [
    { id: 'c', type: 'scene', text: 'One' },
    { id: 'p', type: 'prose', text: 'She walk to the door.' },
    { id: 's', type: 'speech', text: '“Who is there?”' },
    { id: 'q', type: 'quote', text: 'All the world is a stage.' },
  ];
  const [c] = buildChunks(blocks, { mode: 'prose', types: rt(null, 'prose') });
  const p = chunkPrompt(c);
  assert.match(p, /^Manuscript section 1 of 1/);
  assert.match(p, /-- \[CHAPTER\] "One"/);
  assert.match(p, /e1 \[PROSE\] "She walk/);
  assert.match(p, /e2 \[DIALOGUE\] /);
  assert.match(p, /-- \[QUOTE\] /, 'a quote is context by default');
  const sp = systemPrompt('prose');
  assert.match(sp, /reviewing prose/);
  assert.match(sp, /Narration is the author's voice/);
  assert.ok(!/screenplay|action lines|CUT TO/.test(sp.split('Factual claims')[0]), 'nothing about screenplays');
  assert.match(systemPrompt('script'), /action lines/);
  assert.equal(settingKey('guidelines', 'prose'), 'guidelinesProse');
  assert.equal(settingKey('guidelines', 'script'), 'guidelines', 'a screenplay keeps the names it always had');
  assert.equal(wordsOf('prose').scenes, 'chapters');
  assert.match(directionRequest([{ text: 'gonna', category: 'awkward', replacement: 'going to', edit: '', note: '', at: 1 }], 'prose').system, /prose/);
});
