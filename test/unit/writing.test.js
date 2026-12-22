// The window's side of the writing statistics (src/renderer/writing.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WritingStats } from '../../src/renderer/writing.js';

test('two flushes at once, and the next batch fails to send: it is kept and sent again', async () => {
  const calls = []; // [batch, answer]
  const w = new WritingStats({ invoke: (_, batch) => new Promise((ok) => calls.push([batch, ok])) }, { data: null });
  const t = Date.now(), write = (n) => { w.record('d1', [{ n, t }]); clearTimeout(w.timer); w.timer = 0; };
  const turn = () => new Promise((r) => setImmediate(r));
  write(1);
  const a = w.flush(), b = w.flush(); // (the quarter-second timer, and a document closing)
  assert.equal(calls[0][0].id, calls[1][0].id, 'the same batch twice: the main process books it once');
  write(2);
  calls[0][1]({ ok: true });
  await turn();
  const second = calls[2][0];
  assert.equal(second.entries[0].n, 2);
  calls[1][1]({ ok: true }); // (the late answer is about the first batch, not this one)
  await turn();
  for (const c of calls.slice(2)) c[1]({ ok: false });
  assert.ok((await Promise.all([a, b])).includes(false));
  clearTimeout(w.timer); w.timer = 0;
  const n = calls.length, again = w.flush();
  assert.equal(calls[n]?.[0], second, 'the same batch, under its own number');
  calls[n][1]({ ok: true });
  assert.equal(await again, true);
  assert.equal(w.inflight, null);
});
