// Claude access for the English revision tool. Runs only in the main
// process: the API key is stored encrypted with the OS keychain/DPAPI
// (Electron safeStorage) and never crosses into the renderer or a .stet file.
//
// Two ways to reach Claude, chosen under Tools → Claude Connection… (stored in
// claude-connection.json, never in a script):
//   'auto'  an API key if one is set (saved, else ANTHROPIC_API_KEY), otherwise
//           Claude Code on the user's own Claude sign-in (the default)
//   'cli'   always Claude Code, never a key
//   'api'   always an API key, never Claude Code
// A review never switches between them by itself: when the chosen way fails,
// the error says what to do, and mentions the other way when it is set up.
// The one exception is OpenAI Codex (codex.js), a backup used only when Claude has no
// usage left (or, in 'auto', when no Claude is set up at all) and Codex is signed in.

import { safeStorage } from 'electron';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { atomicWrite } from './files.js';
import { findClaudeCode, signedIn, reviewChunkCli, askCli, checkFactCli, NO_CLI } from './claude-code.js';
import { findCodex, codexSignedIn, prepareCodex, reviewChunkCodex, askCodex } from './codex.js';
import { MODEL, EFFORT, SUMMARY_MODEL, FACT_MODEL, FACT_SYSTEM, systemPrompt, FINDINGS_SCHEMA, factPrompt, parseVerdict, factFinding, claimsOf } from '../core/revision.js';

const CONCURRENCY = 3;
// Claims checked at once in a section, each by its own small checker (FACT_MODEL with web search).
const FACT_CONCURRENCY = 4;
// The Claude SDK is loaded the first time a review needs it, not with every start of STET.
let Anthropic = null;
const sdk = async () => (Anthropic ||= (await import('@anthropic-ai/sdk')).default);

const NO_KEY = 'Claude is not set up. Install Claude (the desktop app or Claude Code) and sign in, or add an Anthropic API key under Tools → Claude Connection….';
const NO_API_KEY = 'No Anthropic API key is set up. Add one under Tools → Claude Connection….';
const USE_KEY = ' Or choose the API key under Tools → Claude Connection….';
const PROVIDERS = ['auto', 'cli', 'api'];
/** The words of an answer. */
const textOf = (msg) => msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');

export class ClaudeService {
  constructor(userData, send) {
    this.keyFile = path.join(userData, 'claude-key.bin');
    this.prefFile = path.join(userData, 'claude-connection.json');
    this.send = send; // (channel, payload) -> renderer
    this.runs = new Map(); // reviewId -> AbortController
  }

  async savedKey() {
    try {
      const buf = await fs.readFile(this.keyFile);
      return safeStorage.decryptString(buf);
    } catch { return null; }
  }

  async provider() {
    try { const p = JSON.parse(await fs.readFile(this.prefFile, 'utf8')).provider; return PROVIDERS.includes(p) ? p : 'auto'; } catch { return 'auto'; }
  }

  async setProvider(p) {
    if (!PROVIDERS.includes(p)) return { ok: false, error: 'Unknown connection.' };
    await atomicWrite(this.prefFile, JSON.stringify({ provider: p }), { verify: null });
    return { ok: true };
  }

  /**
   * Which way a review will reach Claude (`source`: 'saved' key, 'env' key,
   * 'claude-code' or 'none') for the chosen `provider`, and what else is set up.
   */
  async keyStatus() {
    const provider = await this.provider();
    const saved = await this.savedKey();
    const key = saved ? 'saved' : process.env.ANTHROPIC_API_KEY ? 'env' : null;
    const cli = await findClaudeCode();
    let source = provider === 'cli' ? (cli ? 'claude-code' : 'none')
      : provider === 'api' ? key || 'none'
      : key || (cli ? 'claude-code' : 'none');
    const codex = await findCodex();
    if (source === 'none' && provider === 'auto' && codex) source = 'codex';
    return {
      provider, source,
      hint: saved ? saved.slice(0, 10) + '…' + saved.slice(-4) : null,
      key, // an API key that is set up, used or not
      cli: cli ? cli.label : null, // Claude Code that was found, used or not
      codex: codex ? codex.label : null, // the backup when Claude has no usage left
      canStore: safeStorage.isEncryptionAvailable(),
    };
  }

  async setKey(key) {
    key = String(key || '').trim();
    if (!/^sk-ant-[\w-]{20,}$/.test(key)) return { ok: false, error: 'That does not look like an Anthropic API key (it starts with "sk-ant-").' };
    if (!safeStorage.isEncryptionAvailable()) return { ok: false, error: 'This system cannot encrypt secrets. Set the ANTHROPIC_API_KEY environment variable instead.' };
    await atomicWrite(this.keyFile, safeStorage.encryptString(key), { verify: null });
    return { ok: true };
  }

  async clearKey() { await fs.rm(this.keyFile, { force: true }); return { ok: true }; }

  async client() {
    const apiKey = (await this.savedKey()) || undefined; // undefined -> SDK's own credential chain (env, profile)
    const Anthropic = await sdk();
    return new Anthropic({
      apiKey,
      baseURL: process.env.STET_ANTHROPIC_BASE_URL || undefined, // tests only
      maxRetries: 4, // 429 / 5xx / connection errors, with backoff honouring retry-after
      timeout: 10 * 60 * 1000,
    });
  }

  async testKey() {
    const { source } = await this.keyStatus();
    if (source === 'claude-code') return signedIn(await findClaudeCode());
    if (source === 'codex') return await codexSignedIn(await findCodex()) ? { ok: true } : { ok: false, code: 'auth', message: 'Codex is not signed in. Open a terminal, run "codex login", then try again.' };
    try {
      const c = await this.client();
      await c.models.retrieve(MODEL);
      return { ok: true };
    } catch (e) { return { ok: false, ...describeError(e) }; }
  }

  /** Review chunks concurrently; streams one 'review:chunk' event per chunk, then 'review:done'. */
  async start({ reviewId, chunks, extra, mode }) {
    const ac = new AbortController();
    this.runs.set(reviewId, ac);
    const systemText = [systemPrompt(mode), extra].filter(Boolean).join('\n\n');
    // check: a claim's checker for this way of reaching Claude (none through Codex: it has no search here).
    let review, check = null, cleanup = async () => {};
    // Codex as the backup, set up the first time it is needed.
    let codexDir = null, codexReady = null, useCodex = false;
    const codex = () => (codexReady ||= (async () => {
      const cli = await findCodex();
      if (!cli || !(await codexSignedIn(cli))) return null;
      codexDir = await fs.mkdtemp(path.join(os.tmpdir(), 'stet-codex-'));
      return { cli, schema: await prepareCodex(codexDir) };
    })().catch(() => null));
    const viaCodex = async (chunk) => {
      const c = await codex();
      return c ? reviewChunkCodex(c.cli, codexDir, c.schema, systemText, chunk, ac.signal) : null;
    };
    try {
      const status = await this.keyStatus();
      if (status.source === 'claude-code') {
        // Claude Code on the user's existing sign-in, checked first (a fraction of a second), so a
        // signed-out CLI is one clear message instead of every section failing.
        const cli = await findClaudeCode();
        const alt = status.key ? USE_KEY : '';
        const auth = await signedIn(cli);
        if (!auth.ok) throw Object.assign(new Error(auth.message + (auth.code === 'auth' ? alt : '')), { code: auth.code });
        const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'stet-review-'));
        const spFile = path.join(dir, 'system.txt');
        await fs.writeFile(spFile, systemText);
        cleanup = () => fs.rm(dir, { recursive: true, force: true }).catch(() => {});
        review = (chunk) => reviewChunkCli(cli, dir, spFile, chunk, ac.signal, alt);
        check = (c) => checkFactCli(cli, FACT_SYSTEM, factPrompt(c), ac.signal);
      } else if (status.source === 'codex') {
        if (!(await codex())) throw Object.assign(new Error('Codex was found but is not signed in. Open Codex and sign in, or set up Claude under Tools → Claude Connection….'), { code: 'auth' });
        useCodex = true;
        review = async () => ({ ok: false, error: { code: 'cli', message: 'Codex is not available.' } });
      } else if (status.source === 'none') {
        const message = status.provider === 'cli' ? NO_CLI + (status.key ? USE_KEY : '')
          : status.provider === 'api' ? NO_API_KEY + (status.cli ? ' Or choose your Claude sign-in there.' : '')
          : NO_KEY;
        throw Object.assign(new Error(message), { code: 'no_key' });
      } else {
        const client = await this.client();
        const system = [{ type: 'text', text: systemText, cache_control: { type: 'ephemeral' } }];
        review = (chunk) => this.reviewChunk(client, system, chunk, ac.signal);
        check = (c) => this.checkFact(client, c, ac.signal);
      }
    } catch (e) {
      this.send('review:done', { reviewId, error: ['no_key', 'auth', 'cli'].includes(e.code) ? { code: e.code, message: e.message } : describeError(e) });
      this.runs.delete(reviewId);
      return;
    }
    const queue = [...chunks];
    const worker = async () => {
      while (queue.length && !ac.signal.aborted) {
        const chunk = queue.shift();
        let res = useCodex ? await viaCodex(chunk) : await review(chunk);
        if (!useCodex && res?.error?.code === 'rate_limit' && !ac.signal.aborted) {
          // Claude has no usage left: this section and the rest go to Codex, when it is there.
          const alt = await viaCodex(chunk);
          if (alt) { useCodex = true; res = alt; }
        }
        if (res?.ok && check && !useCodex && !ac.signal.aborted) res = { ...res, ...(await this.checkClaims(chunk, res, check, ac.signal)) };
        if (res) delete res.claims;
        this.send('review:chunk', { reviewId, index: chunk.index, ...(res || { ok: false, error: { code: 'cli', message: 'Codex is not available.' } }) });
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, chunks.length) }, worker));
    await cleanup();
    if (codexDir) await fs.rm(codexDir, { recursive: true, force: true }).catch(() => {});
    this.send('review:done', { reviewId, cancelled: ac.signal.aborted, ...(useCodex ? { via: 'codex' } : {}) });
    this.runs.delete(reviewId);
  }

  async reviewChunk(client, system, chunk, signal) {
    try {
      const stream = client.beta.messages.stream({
        model: MODEL,
        max_tokens: 32000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: { effort: EFFORT, format: { type: 'json_schema', schema: FINDINGS_SCHEMA } },
        system,
        messages: [{ role: 'user', content: chunk.prompt }],
      }, { signal });
      const msg = await stream.finalMessage();
      if (msg.stop_reason === 'refusal') return { ok: false, error: { code: 'refusal', message: 'Claude declined to review this section.' } };
      if (msg.stop_reason === 'max_tokens') return { ok: false, error: { code: 'incomplete', message: 'The response was cut off before it was complete.' } };
      const text = textOf(msg);
      let parsed;
      try { parsed = JSON.parse(text); } catch { return { ok: false, error: { code: 'bad_output', message: 'The response could not be read.' } }; }
      if (!parsed || !Array.isArray(parsed.findings)) return { ok: false, error: { code: 'bad_output', message: 'The response had no findings list.' } };
      return { ok: true, findings: parsed.findings, claims: Array.isArray(parsed.claims) ? parsed.claims : [], usage: { input: msg.usage.input_tokens, output: msg.usage.output_tokens } };
    } catch (e) {
      return { ok: false, error: describeError(e) };
    }
  }

  /**
   * The factual claims of a reviewed section, each checked by its own small checker, a few at a time.
   * A claim found wrong or out of date joins the section's findings (category 'fact', with the source);
   * one confirmed, unsure or unchecked adds nothing. `facts`: how many were checked, and found wrong.
   */
  async checkClaims(chunk, res, check, signal) {
    const claims = chunk.ids ? claimsOf(chunk, res.claims) : [];
    if (!claims.length) return { facts: { checked: 0, wrong: 0 } };
    const queue = [...claims], found = [];
    let checked = 0;
    const worker = async () => {
      while (queue.length && !signal.aborted) {
        const c = queue.shift();
        const r = await check(c);
        if (!r?.ok) continue; // (a checker that failed says nothing: the claim is left as written)
        checked++;
        const f = factFinding(c, parseVerdict(r.text));
        if (f) found.push(f);
      }
    };
    await Promise.all(Array.from({ length: Math.min(FACT_CONCURRENCY, claims.length) }, worker));
    // A fact and a language finding on the same words: the fact wins (it changes them anyway).
    const facts = new Set(found.map((f) => f.element + '\n' + f.original));
    const findings = [...res.findings.filter((f) => !facts.has(f.element + '\n' + f.original)), ...found];
    return { findings, facts: { checked, wrong: found.length } };
  }

  /** One claim checked by the smallest model with its own web search. { ok, text } | { ok: false, error }. */
  async checkFact(client, c, signal) {
    try {
      const messages = [{ role: 'user', content: factPrompt(c) }];
      // (streamed like a review, so one stand-in serves the tests; a long search may pause the turn: go on, twice at most)
      for (let turn = 0; turn < 3; turn++) {
        const msg = await client.messages.stream({
          model: FACT_MODEL, max_tokens: 4000, output_config: { effort: 'low' }, system: FACT_SYSTEM, messages,
          tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }],
        }, { signal }).finalMessage();
        if (msg.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: msg.content }); continue; }
        if (msg.stop_reason === 'refusal') return { ok: false, error: { code: 'refusal', message: 'Claude declined to check this claim.' } };
        return { ok: true, text: textOf(msg) };
      }
      return { ok: false, error: { code: 'incomplete', message: 'The check did not finish.' } };
    } catch (e) { return { ok: false, error: describeError(e) }; }
  }

  /**
   * A short answer in plain words from the smallest model (the guidelines' direction), by the same
   * way a review would go: the API key or Claude Code, and Codex when Claude has no usage left or is
   * not set up. Resolves { ok, text, via: 'claude' | 'codex' } or { ok: false, error }.
   */
  async ask({ system, prompt }) {
    const viaCodex = async () => {
      const cli = await findCodex();
      if (!cli || !(await codexSignedIn(cli))) return null;
      const r = await askCodex(cli, { system, prompt });
      return r.ok ? { ...r, via: 'codex' } : r;
    };
    let res;
    try {
      const status = await this.keyStatus();
      if (status.source === 'none') return { ok: false, error: { code: 'no_key', message: NO_KEY } };
      if (status.source === 'codex') return (await viaCodex()) || { ok: false, error: { code: 'auth', message: 'Codex is not signed in.' } };
      if (status.source === 'claude-code') res = await askCli(await findClaudeCode(), { system, prompt });
      else {
        const client = await this.client();
        // (streamed like a review, so one stand-in serves the tests; Haiku takes no refusal fallback)
        const msg = await client.messages.stream({ model: SUMMARY_MODEL, max_tokens: 2000, output_config: { effort: 'low' }, system, messages: [{ role: 'user', content: prompt }] }).finalMessage();
        const text = textOf(msg);
        res = msg.stop_reason === 'refusal' || !text.trim() ? { ok: false, error: { code: 'bad_output', message: 'Claude gave no answer.' } } : { ok: true, text };
      }
    } catch (e) { res = { ok: false, error: describeError(e) }; }
    if (res.ok) return { ...res, via: 'claude' };
    return (res.error?.code === 'rate_limit' && await viaCodex()) || res;
  }

  cancel(reviewId) {
    const ac = this.runs.get(reviewId);
    if (ac) ac.abort();
    return !!ac;
  }
}

function describeError(e) {
  if (Anthropic) { // else nothing reached the SDK
    if (e instanceof Anthropic.APIUserAbortError) return { code: 'cancelled', message: 'Cancelled.' };
    if (e instanceof Anthropic.AuthenticationError) return { code: 'auth', message: 'The API key was rejected. Check it under Tools → Claude Connection….' };
    if (e instanceof Anthropic.PermissionDeniedError) return { code: 'auth', message: 'This API key is not allowed to use ' + MODEL + '.' };
    if (e instanceof Anthropic.RateLimitError) return { code: 'rate_limit', message: 'Rate limited by the API, even after retrying. Try the failed sections again in a minute.' };
    if (e instanceof Anthropic.BadRequestError) return { code: 'bad_request', message: e.message };
    if (e instanceof Anthropic.APIConnectionError) return { code: 'network', message: 'Could not reach the Claude API. Check the connection.' };
    if (e instanceof Anthropic.APIError) return { code: 'api', message: `Claude API error ${e.status ?? ''}: ${e.message}` };
  }
  if (/api.?key|credential|authentication/i.test(e?.message || '')) return { code: 'no_key', message: NO_KEY };
  return { code: 'unknown', message: e?.message || String(e) };
}
