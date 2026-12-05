// Privacy and safety: what a crafted screenplay file, a tampered update or a stray request cannot do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Recovery, safeId } from '../../src/main/files.js';
import { trustedAsset, REPO_URL, LATEST_API } from '../../src/main/update.js';
import { serialize, deserialize } from '../../src/core/serialize.js';
import { newDocument, makeBlock } from '../../src/core/model.js';
import { reviewFromJSON } from '../../src/core/revision.js';

test('a screenplay id from a file is never a path: an unsafe one is replaced', () => {
  const d = newDocument();
  d.blocks = [makeBlock('action', 'x')];
  const j = JSON.parse(serialize(d));
  for (const bad of ['../../evil', 'a/b', 'a\b', 'C:x', '', 'x'.repeat(65), 'a b']) {
    j.meta.id = bad;
    const id = deserialize(JSON.stringify(j)).doc.meta.id;
    assert.ok(safeId(id) && id !== bad, JSON.stringify(bad));
  }
  j.meta.id = 'sample-0000';
  assert.equal(deserialize(JSON.stringify(j)).doc.meta.id, 'sample-0000', 'a good one is kept');
});

test('recovery copies stay in the recovery folder whatever id they are given', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'stet-priv-'));
  const r = new Recovery(path.join(root, 'recovery'));
  await fs.mkdir(r.dir);
  await assert.rejects(r.write('../outside', { name: 'x' }, '{}'), /Invalid recovery id/);
  assert.throws(() => r.backupDir('../../x'), /Invalid recovery id/);
  await fs.writeFile(path.join(root, 'keep.stet'), 'mine');
  await r.clear('../keep'); // (refused quietly)
  assert.equal(await fs.readFile(path.join(root, 'keep.stet'), 'utf8'), 'mine');
  // A sidecar pointing elsewhere is not listed.
  await fs.writeFile(path.join(r.dir, 'x.json'), JSON.stringify({ id: '../keep', name: 'x' }));
  assert.deepEqual(await r.list(), []);
  await fs.rm(root, { recursive: true, force: true });
});

test('stored suggestion ids from a file can carry no markup', () => {
  const blocks = [makeBlock('action', 'The dog bark.')];
  const f = (id) => ({ id, el: 0, s: 8, e: 12, original: 'bark', replacement: 'barks', category: 'grammar' });
  const r = reviewFromJSON({ id: 'r"><b>', findings: [f('f1'), f('x" style="position:fixed'), f('<img>')] }, blocks);
  assert.deepEqual(r.findings.map((x) => x.id), ['f1']);
  assert.equal(r.id, 'r0');
});

test('an update is downloaded only from STET\'s own GitHub releases, with GitHub\'s checksum', () => {
  const sha256 = 'a'.repeat(64);
  const url = `${REPO_URL}/releases/download/v1.0.0/STET-Windows.zip`;
  assert.equal(trustedAsset({ url, sha256 }), true);
  assert.equal(trustedAsset({ url, sha256: null }), false, 'no checksum: not installed');
  assert.equal(trustedAsset({ url: 'https://evil.example/STET-Windows.zip', sha256 }), false);
  assert.equal(trustedAsset({ url: url.replace('https:', 'http:'), sha256 }), false);
  assert.equal(trustedAsset({ url: 'https://github.com/someone-else/stet/releases/download/v1/x.zip', sha256 }), false);
  assert.equal(trustedAsset({ url: 'http://127.0.0.1:1/zip', sha256: null }, 'http://127.0.0.1:1/latest'), true, 'a test source is taken as it is');
  assert.equal(LATEST_API.startsWith('https://api.github.com/'), true);
});
