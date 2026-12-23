// Asks GitHub again for a Mac when a release's Mac job never got one (.github/workflows/mac-retry.yml).
// GitHub drops a job that waited 15 minutes for a Mac, which happens for hours on a busy day: nothing
// of ours ran, so nothing of ours failed, and only this version's STET-macOS.dmg is missing.
//
//   node scripts/mac-retry.js <run id> [--dry]     (needs gh, and GH_REPO or a checkout)
//
// It stops when the job has run (whatever the result: a real failure is for a person to look at),
// when a newer version is out, or after HOURS; it then prints "again" so the workflow can start a new
// one of itself (a GitHub job lasts 6 hours at most).

import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HOURS = 5.5, EVERY_MS = 60000, MOST = 45; // (GitHub allows 50 attempts of a run)

/**
 * What to do about a Release run now.
 * run: { id, status, attempt, headSha }; jobs: its latest attempt's [{ name, conclusion, steps }];
 * latestSha: the commit of the newest release; newer: whether a later Release run is still going.
 */
export function decide({ run, jobs, latestSha, newer }) {
  if (run.status !== 'completed') return 'wait';
  const job = (name) => jobs.find((j) => j.name === name), mac = job('mac');
  if (!mac || mac.conclusion === 'success' || mac.conclusion === 'skipped') return 'done';
  if (mac.steps > 0) return 'failed'; // (it had its Mac: a real failure, or someone stopped it)
  if (job('release')?.conclusion !== 'success') return 'unpublished';
  if (newer) return 'wait'; // (asking now would take the newer version's place in the queue)
  if (latestSha !== run.headSha) return 'superseded';
  return run.attempt >= MOST ? 'too many' : 'retry';
}

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim();
const api = (path, q) => JSON.parse(gh('api', path, '-q', q));

function look(id) {
  const run = api(`repos/{owner}/{repo}/actions/runs/${id}`, '{id, status, attempt: .run_attempt, headSha: .head_sha}');
  const jobs = api(`repos/{owner}/{repo}/actions/runs/${id}/jobs?per_page=50`, '[.jobs[] | {name, conclusion, steps: (.steps | length)}]');
  const tag = api('repos/{owner}/{repo}/releases/latest', '{tag: .tag_name}').tag;
  const latestSha = api(`repos/{owner}/{repo}/commits/${tag}`, '{sha}').sha;
  const newer = api('repos/{owner}/{repo}/actions/workflows/release.yml/runs?per_page=20', '[.workflow_runs[] | {id, status}]').some((r) => r.id > run.id && r.status !== 'completed');
  return { run, jobs, latestSha, newer };
}

async function main([id, dry]) {
  if (!/^\d+$/.test(id || '')) { console.error('usage: node scripts/mac-retry.js <run id> [--dry]'); process.exit(2); }
  let missed = 0;
  for (const end = Date.now() + HOURS * 3600e3; Date.now() < end;) {
    let state, what;
    try { state = look(id); what = decide(state); missed = 0; } catch (e) {
      if (++missed > 10) throw e; // (GitHub not answering for a moment is no reason to give up)
      what = 'wait';
    }
    console.error(`${new Date().toISOString()} ${state ? `attempt ${state.run.attempt}: ` : ''}${what}`);
    if (dry) return;
    if (what === 'retry') { try { gh('run', 'rerun', id, '--failed'); } catch (e) { console.error(String(e.stderr || e)); } }
    else if (what !== 'wait') return;
    await new Promise((r) => setTimeout(r, EVERY_MS));
  }
  console.log('again');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
