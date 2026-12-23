// When a release's Mac job is asked for again (scripts/mac-retry.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide } from '../../scripts/mac-retry.js';

const run = { id: 7, status: 'completed', attempt: 1, headSha: 'aaa' };
const jobs = (mac, steps, release = 'success') => [{ name: 'check', conclusion: 'success', steps: 4 }, { name: 'release', conclusion: release, steps: 15 }, { name: 'mac', conclusion: mac, steps }];
const at = (o = {}) => decide({ run, jobs: jobs('cancelled', 0), latestSha: 'aaa', newer: false, ...o });

test('a Mac job that never got a Mac is asked for again, only while its version is the newest one out', () => {
  assert.equal(at(), 'retry');
  assert.equal(at({ jobs: jobs('failure', 0) }), 'retry', 'however GitHub words it');
  assert.equal(at({ latestSha: 'bbb' }), 'superseded');
  assert.equal(at({ newer: true }), 'wait', 'a newer release is on its way: its Mac job keeps its place');
  assert.equal(at({ run: { ...run, status: 'in_progress' } }), 'wait');
  assert.equal(at({ run: { ...run, attempt: 45 } }), 'too many');
});

test('a Mac job that ran is left alone: done, or failed for a person to look at; so is a release that was not published', () => {
  assert.equal(at({ jobs: jobs('success', 12) }), 'done');
  assert.equal(at({ jobs: jobs('skipped', 0) }), 'done');
  assert.equal(at({ jobs: jobs('failure', 12) }), 'failed');
  assert.equal(at({ jobs: jobs('cancelled', 5) }), 'failed');
  assert.equal(at({ jobs: jobs('cancelled', 0, 'failure') }), 'unpublished');
  assert.equal(at({ jobs: [] }), 'done');
});
