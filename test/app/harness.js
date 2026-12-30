// Drives the real app over the Chrome DevTools Protocol: one start per test file, real key and
// mouse events (Chromium's own input pipeline, not DOM events made up in the page), and waits that
// end the moment what they wait for is true (never a fixed sleep). Node's WebSocket and fetch only.
//
//   const app = await App.launch({ userData });
//   await app.load([['scene', 'INT. HOUSE']]);   // a fresh screenplay
//   await app.type('Rain.'); await app.key('Ctrl+Z');
//   await app.until('__stet.session.dirty === false');
//
// STET_E2E_EXE runs them against a packaged build instead of the dev tree.
//
// On Windows they run only inside WinTest's hidden Sandbox (scripts/wintest.js sets STET_WINTEST),
// never on the owner's desktop; there the guest must animate as a real desktop does (no reduced motion).
// For timing and motion: app.frames(during) (frame times), app.animations(during) (every CSS animation
// and transition started meanwhile, with its timing), app.metrics() (layouts, style passes, script time).

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ELECTRON = process.env.STET_E2E_EXE || path.join(ROOT, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
// Chromium refuses to run as root (a Linux container) without --no-sandbox.
const APP_ARGS = [...(process.env.STET_E2E_EXE ? [] : [ROOT]), ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])];
// How long STET may take to start. A Mac checks a newly downloaded app once, on its first start (the release workflow).
const START_MS = Number(process.env.STET_E2E_START_MS) || 15000;
const SEND_MS = 30000;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** A Mac, where STET's shortcuts and timeline stepping use Cmd for Ctrl ('Mod' in a key combo). */
export const MAC = process.platform === 'darwin';
/** The window every app test sees (App.size()). */
export const STANDARD = { width: 1280, height: 860, deviceScaleFactor: 1 };

// Every app and folder still around when the test process ends goes with it, so a failed test
// can never leave one behind (or keep the run waiting on it).
const live = new Set(), dirs = new Set();
process.on('exit', () => {
  for (const c of live) try { c.kill('SIGKILL'); } catch { /* gone */ }
  for (const d of dirs) try { rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ }
});
/** A fresh temporary folder, removed with the test process. */
export async function scratch(name = 'stet') {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), name + '-'));
  dirs.add(d);
  return d;
}

// On Linux each app gets a virtual display of its own (Xvfb), so files running side by side never
// share a screen: each window has the focus as a writer's would, the pointer can be locked, and no
// window pops up on a desktop.
// (STET_E2E_DISPLAY=shared keeps them on the current display: to watch them, or to drive them with xdotool.)
const XVFB = process.platform === 'linux' && process.env.STET_E2E_DISPLAY !== 'shared' && spawnSync('which', ['Xvfb']).status === 0;
async function display() {
  // Xvfb picks a free display itself and says which (-displayfd), so two never share one.
  const x = spawn('Xvfb', ['-displayfd', '3', '-screen', '0', '1280x900x24', '-nolisten', 'tcp'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe'] });
  live.add(x);
  x.once('exit', () => live.delete(x));
  const n = await new Promise((resolve) => {
    let out = '';
    x.stdio[3].on('data', (d) => { out += d; if (out.includes('\n')) resolve(out.trim()); });
    x.once('exit', () => resolve(null));
    setTimeout(() => resolve(null), 5000);
  });
  if (!n) { x.kill(); throw new Error('no virtual display'); }
  return { name: ':' + n, x };
}

const KEYS = {
  Enter: [13, 'Enter'], Tab: [9, 'Tab'], Backspace: [8, 'Backspace'], Delete: [46, 'Delete'], Escape: [27, 'Escape'],
  ArrowLeft: [37, 'ArrowLeft'], ArrowUp: [38, 'ArrowUp'], ArrowRight: [39, 'ArrowRight'], ArrowDown: [40, 'ArrowDown'],
  Home: [36, 'Home'], End: [35, 'End'], PageDown: [34, 'PageDown'], PageUp: [33, 'PageUp'], F3: [114, 'F3'], F8: [119, 'F8'], F9: [120, 'F9'],
  '=': [187, 'Equal'], '-': [189, 'Minus'], '\\': [220, 'Backslash'],
  Control: [17, 'ControlLeft'], Meta: [91, 'MetaLeft'], Shift: [16, 'ShiftLeft'], Alt: [18, 'AltLeft'],
};
const BIT = { Alt: 1, Ctrl: 2, Control: 2, Meta: 4, Cmd: 4, Shift: 8 };

export class App {
  /** `real`: the window keeps its own size (a maximized one, say) instead of the standard one. `watch`: a
   *  script run once, as soon as the page has its elements, while STET is still starting. */
  static async launch({ userData, args = [], hidden = false, focus = false, env = {}, real = false, watch = '' }) {
    if (process.platform === 'win32' && !process.env.STET_WINTEST && !process.env.CI) throw new Error('App tests open real windows: on Windows they run inside WinTest (npm run quick, npm run e2e, or node scripts/wintest.js app <file>), never on the desktop.');
    const screen = XVFB ? await display() : null;
    const child = spawn(ELECTRON, [...APP_ARGS, '--e2e', ...(hidden ? ['--hidden'] : []), '--remote-debugging-port=0', ...args], {
      // Spelling with the tests' own small dictionary (test/fixtures/hunspell), whatever the machine has installed.
      env: { ...process.env, STET_USER_DATA: userData, ELECTRON_ENABLE_LOGGING: '0', STET_DICT_DIRS: path.join(ROOT, 'test', 'fixtures', 'hunspell'), STET_DICT_ONLY: '1', STET_CODEX: 'none', ...(screen ? { DISPLAY: screen.name } : {}),
        // In WinTest's guest, shown without taking the focus (files run side by side), unless a test needs the
        // window's real focus (pointer lock, Alt+Tab). Elsewhere (the Mac release runner) as a writer's window.
        ...(focus || !process.env.STET_WINTEST ? {} : { STET_E2E_BACKGROUND: '1' }), ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    live.add(child);
    child.once('exit', () => { live.delete(child); screen?.x.kill(); });
    child.stdout.on('data', () => {});
    // The system picks a free port for each app (two picking the same one would leave the second
    // driven through the first), and Chromium says which: "DevTools listening on ws://127.0.0.1:PORT/…".
    let err = '', port = 0;
    // What the main process reports going wrong (an error it didn't catch, a write that failed, the page gone) fails the file as a page error does.
    const failed = child.failed = [];
    child.stderr.on('data', (d) => { err = child.err = (err + d).slice(-2000); port ||= +(/DevTools listening on ws:\/\/[^/]*:(\d+)\//.exec(err)?.[1] || 0); for (const l of String(d).split('\n')) if (/Uncaught|JavaScript error|Error occurred in handler|renderer gone|write failed|could not start/.test(l)) failed.push(l.trim()); });
    let target = null;
    for (const end = Date.now() + START_MS; Date.now() < end && !target && child.exitCode === null;) {
      await sleep(25); // (STET is up in about a quarter of a second: a short poll finds it sooner)
      if (!port) continue;
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
        target = list.find((t) => t.type === 'page' && t.url.startsWith('stet://app/'));
      } catch { /* not up yet */ }
    }
    if (!target) { child.kill(); throw new Error('app did not start' + (err ? ':\n' + err : '')); }
    const app = new App(child, target.webSocketDebuggerUrl, userData);
    await app.open();
    if (watch) {
      const source = `(() => { const go = () => { if (window.__watched) return; if (!document.getElementById('scroller')) return void setTimeout(go, 1); window.__watched = true; ${watch} }; go(); })()`;
      await app.send('Page.enable');
      await app.send('Page.addScriptToEvaluateOnNewDocument', { source }); // (the page may not be loaded yet)
      await app.eval(source);
    }
    await app.send('Emulation.setFocusEmulationEnabled', { enabled: true }); // keys reach it like the focused window it would be
    // In WinTest's guest every test sees the same window, 1280 × 860 at 100%, whatever screen the shared guest
    // has at the time. (Elsewhere, such as the Mac release runner's 1024-pixel screen, the real window.)
    if (!hidden && !real && process.env.STET_WINTEST) await app.standardSize();
    await app.send('Runtime.enable');
    // A guest with Windows' animation effects off would skip every glide and fade and measure nothing (WinTest prepares it).
    if (process.env.STET_WINTEST && await app.eval(`matchMedia('(prefers-reduced-motion: reduce)').matches`)) { await app.kill(); throw new Error('The WinTest guest reports reduced motion: its animations are off (WinTest start prepares them; try start -Fresh).'); }
    // Started: the screenplay to reopen is open, or STET is asking about unsaved work from a crash.
    await app.until(`!!window.__stet && (__stet.started || !!document.querySelector('#overlay:not([hidden]) .dlg'))`, { what: 'STET to finish starting', timeout: START_MS });
    // Its window is shown a moment after STET says it has started, its contents fading up (ui/startup.js);
    // a press sent before it is on screen is simply lost. The tests begin once it has come up.
    // (the fade itself, not the class that outlasts it by a moment)
    if (!hidden) await app.until(`!document.documentElement.matches('.starting, .opening') && document.getAnimations().every((a) => a.animationName !== 'stet-open' || a.playState === 'finished')`, { timeout: 3000, what: 'the window to come up' }).catch(() => {});
    return app;
  }

  constructor(child, wsUrl, userData) { this.child = child; this.wsUrl = wsUrl; this.userData = userData; this.id = 0; this.pending = new Map(); this.mods = 0; this.errors = []; this.expected = []; this.listeners = new Map(); }

  /** Call fn with each DevTools event `method`, until the function this returns is called. */
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(fn);
    return () => this.listeners.get(method).delete(fn);
  }

  /** The page as in a window of `width` × `height` at `deviceScaleFactor` (the standard window: 1280 × 860 at 100%). */
  size(o = {}) { return this.send('Emulation.setDeviceMetricsOverride', { ...STANDARD, ...o, mobile: false }); }
  standardSize() { return this.size(); }

  /** An error the main process will report on purpose (a test of how STET copes with it). */
  expect(re) { this.expected.push(re); }

  open() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = resolve;
      this.ws.onerror = reject;
      // The app going away answers nothing more: fail what is still waiting rather than hang.
      this.ws.onclose = () => {
        // (what the app said last, and how it ended, so a closed connection explains itself)
        const c = this.child, how = c.exitCode !== null ? 'exited with ' + c.exitCode : c.signalCode ? 'killed by ' + c.signalCode : 'still running';
        const why = ` (app ${how})${c.err ? ':\n' + c.err.split('\n').slice(-12).join('\n') : ''}`;
        for (const { rej } of this.pending.values()) rej(new Error('connection closed' + why));
        this.pending.clear();
      };
      this.ws.onmessage = (m) => {
        const msg = JSON.parse(m.data);
        if (msg.method === 'Runtime.exceptionThrown') { const d = msg.params.exceptionDetails; this.errors.push(d.exception?.description || d.text); }
        if (msg.method) for (const fn of this.listeners.get(msg.method) || []) fn(msg.params);
        if (msg.id && this.pending.has(msg.id)) {
          const { res, rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
        }
      };
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((res, rej) => {
      const t = setTimeout(() => { this.pending.delete(id); rej(new Error(`${method}: no answer from the app in ${SEND_MS / 1000} s`)); }, SEND_MS);
      this.pending.set(id, { res: (v) => { clearTimeout(t); res(v); }, rej: (e) => { clearTimeout(t); rej(e); } });
    });
  }

  /** Evaluate in the page (awaiting a promise), returning the value. */
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('eval failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + '\n  in: ' + expr.slice(0, 200));
    return r.result.value;
  }

  /** Wait until `cond` (an expression evaluated in the page, or an async function here) is truthy;
   *  returns its value. Fails after `timeout` ms with `what` and the last value seen. */
  async until(cond, { timeout = 8000, every = 20, what = String(cond).slice(0, 120) } = {}) {
    const end = Date.now() + timeout;
    let v;
    for (;;) {
      v = typeof cond === 'function' ? await cond() : await this.eval(cond);
      if (v) return v;
      if (Date.now() > end) throw new Error(`timed out after ${timeout} ms waiting for ${what} (last: ${JSON.stringify(v)})`);
      await sleep(every);
    }
  }

  // ---- the keyboard ----

  async type(text) {
    for (const ch of text) {
      await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch, unmodifiedText: ch, modifiers: this.mods });
      await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch, modifiers: this.mods });
    }
  }

  /** Press a key: "Enter", "Tab", "Ctrl+Z", "Shift+Tab", "Ctrl+1", "Alt+ArrowDown", "Mod+S" (Ctrl, or Cmd on a Mac) … */
  async key(combo) {
    const { base, modifiers } = keyOf(combo, this.mods);
    await this.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base, modifiers });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base, modifiers });
  }

  /** Hold a modifier down ("Control", "Meta", "Shift", "Alt"; "Mod" for Ctrl or Cmd) until up(). */
  async down(name) {
    name = name === 'Mod' ? (MAC ? 'Meta' : 'Control') : name;
    this.mods |= BIT[name];
    const [vk, code] = KEYS[name];
    await this.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: name, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: this.mods });
  }
  async up(name) {
    name = name === 'Mod' ? (MAC ? 'Meta' : 'Control') : name;
    this.mods &= ~BIT[name];
    const [vk, code] = KEYS[name];
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: this.mods });
  }

  /** Let go of every modifier still held (a failed test must not leave Ctrl down for the next). */
  async releaseAll() { for (const [name, bit] of [['Control', 2], ['Meta', 4], ['Shift', 8], ['Alt', 1]]) if (this.mods & bit) await this.up(name); }

  // ---- the mouse (with whatever modifiers are held) ----

  mouse(type, x, y, { button = 'none', buttons = 0, clickCount = 0, ...rest } = {}) {
    return this.send('Input.dispatchMouseEvent', { type, x, y, button, buttons, clickCount, modifiers: this.mods, ...rest });
  }
  move(x, y, o = {}) { return this.mouse('mouseMoved', x, y, o); }
  async click(x, y, { button = 'left', count = 1 } = {}) {
    const b = { left: 1, right: 2, middle: 4 }[button];
    await this.mouse('mousePressed', x, y, { button, buttons: b, clickCount: count });
    await this.mouse('mouseReleased', x, y, { button, buttons: 0, clickCount: count });
  }
  /** Press at (x0, y0), move in `steps` to (x1, y1), let go. */
  async drag(x0, y0, x1, y1, steps = 6) {
    await this.mouse('mousePressed', x0, y0, { button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= steps; i++) await this.move(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, { button: 'left', buttons: 1 });
    await this.mouse('mouseReleased', x1, y1, { button: 'left', clickCount: 1 });
  }
  wheel(x, y, deltaY, deltaX = 0) { return this.mouse('mouseWheel', x, y, { deltaX, deltaY }); }
  /** The box of the first element matching `sel` (or the i-th), in window coordinates, with its middle. */
  async rect(sel, i = 0) {
    const r = await this.eval(`(() => { const e = document.querySelectorAll(${JSON.stringify(sel)})[${i}]; if (!e) return null; const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; })()`);
    if (!r) throw new Error('no element ' + sel);
    return { ...r, x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  /** Click the middle of the element matching `sel`, for real. */
  async clickOn(sel, o) { const r = await this.rect(sel); await this.click(r.x, r.y, o); }

  // ---- STET ----

  /** Open a new screenplay of [type, text] blocks (no backups), the caret at the start, ready to type into. */
  load(list, settings = {}, title = 'T') {
    return this.eval(`(async () => {
      const { newDocument, makeBlock } = await import('../core/model.js');
      const d = newDocument(${JSON.stringify(title)}); d.settings.backup.enabled = false; Object.assign(d.settings, ${JSON.stringify(settings)});
      d.blocks = ${JSON.stringify(list.length ? list : [['action', '']])}.map(([t, x]) => makeBlock(t, x));
      __stet.session.load(d, null);
      await new Promise((r) => { requestAnimationFrame(() => r()); setTimeout(r, 100); }); // drawn (or, with no frames coming, a moment later)
      __stet.input.focus();
    })()`);
  }
  blocks() { return this.eval('__stet.editor.blocks.map((b) => [b.type, b.text])'); }
  /** Put the caret (or a selection from o to f) in block b. */
  caret(b, o, f = o) { return this.eval(`(() => { __stet.editor.setSel({ b: ${b}, o: ${o} }, { b: ${b}, o: ${f} }); __stet.input.after(); })()`); }
  /** Paste plain text into the script, as the clipboard would. */
  paste(text) {
    return this.eval(`(() => { const dt = new DataTransfer(); dt.setData('text/plain', ${JSON.stringify(text)}); const ta = document.getElementById('input'); ta.focus(); ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); })()`);
  }
  saveTo(file) { return this.eval(`__stet.session.saveTo(${JSON.stringify(file)})`); }
  /** The open dialog's title and text ('' when none). */
  dialog() { return this.eval(`(() => { const d = document.querySelector('#overlay:not([hidden]) .dlg:not([inert])'); return d ? d.innerText : ''; })()`); }
  /** Wait for a dialog whose text matches `re`. */
  dialogMatching(re, timeout) { return this.until(async () => re.test(await this.dialog()), { what: 'a dialog matching ' + re, timeout }); }
  /** Click the dialog button labelled `label`. */
  async press(label) {
    const ok = await this.eval(`(() => { const b = [...document.querySelectorAll('#overlay .dlg:not([inert]) button')].find((x) => x.textContent === ${JSON.stringify(label)}); if (!b) return false; b.click(); return true; })()`);
    if (!ok) throw new Error('no button ' + label + ' in: ' + await this.dialog());
  }
  /** Wait for no dialog to be showing. */
  noDialog() { return this.until(`document.getElementById('overlay').hidden`, { what: 'the dialog to close' }); }
  /** A frame drawn: what the last change shows is on screen. */
  frame() { return this.eval('new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => r(true))); setTimeout(() => r(true), 150); })'); }

  // ---- timing and motion ----

  /** Frame times while `during` runs (an async function here) or for `during` milliseconds: how many
   *  frames, the frame rate, the median, 95th percentile and longest frame (ms), and how many took over
   *  twice the median (a stutter). */
  async frames(during) {
    await this.eval(`(() => { const f = window.__frames = [], tick = (t) => { if (window.__frames !== f) return; f.push(t); requestAnimationFrame(tick); }; requestAnimationFrame(tick); })()`);
    if (typeof during === 'function') await during(); else await sleep(during);
    const t = await this.eval('(() => { const f = window.__frames; window.__frames = null; return f; })()');
    const d = t.slice(1).map((x, i) => x - t[i]).sort((a, b) => a - b), at = (q) => d[Math.min(d.length - 1, Math.floor(q * d.length))] ?? 0;
    const median = at(0.5);
    return { frames: d.length, fps: d.length ? (1000 * d.length) / (t.at(-1) - t[0]) : 0, median, p95: at(0.95), worst: d.at(-1) ?? 0, long: d.filter((x) => x > 2 * median).length };
  }

  /** Every CSS animation and transition that starts while `during` runs, with its timing as the page set
   *  it: { type, name (the animation, or the property a transition moves), duration, delay, easing, node }. */
  async animations(during) {
    const seen = [];
    await this.send('Animation.enable');
    const off = this.on('Animation.animationStarted', ({ animation: a }) => seen.push(a));
    try { await during(); await this.frame(); } finally { off(); await this.send('Animation.disable'); }
    const out = [];
    for (const a of seen) {
      let node = '';
      try {
        const { object } = await this.send('DOM.resolveNode', { backendNodeId: a.source.backendNodeId });
        node = (await this.send('Runtime.callFunctionOn', { objectId: object.objectId, returnByValue: true,
          functionDeclaration: 'function () { return this.id ? "#" + this.id : (this.tagName || "").toLowerCase() + [...(this.classList || [])].map((c) => "." + c).join(""); }' })).result.value;
      } catch { /* gone already */ }
      out.push({ type: a.type, name: a.name, duration: a.source.duration, delay: a.source.delay, easing: a.source.easing, node });
    }
    return out;
  }

  /** Chromium's counters for the page (LayoutCount, RecalcStyleCount, ScriptDuration, TaskDuration …). */
  async metrics() {
    await this.send('Performance.enable');
    const { metrics } = await this.send('Performance.getMetrics');
    return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
  }

  async screenshot(file) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(file, Buffer.from(r.data, 'base64'));
  }

  get exited() { return this.child.exitCode !== null || this.child.signalCode !== null; }

  /** Quit the way STET does on closing its window (statistics flushed, nothing asked). Fails if
   *  anything in the page threw without being caught while it ran, or the main process reported an
   *  error, whatever the tests checked. */
  async close() {
    try { await this.quit(); } finally { this.ws.onmessage = null; }
    const failed = this.child.failed.filter((l) => !this.expected.some((re) => re.test(l)));
    if (failed.length) throw new Error('the main process reported:\n' + [...new Set(failed)].slice(0, 5).join('\n'));
    if (this.errors.length) throw new Error(`the page threw ${this.errors.length} uncaught error(s):\n` + [...new Set(this.errors.map((e) => e.split('\n').slice(0, 2).join(' ')))].slice(0, 5).join('\n'));
  }

  async quit() {
    if (!this.exited) {
      const gone = new Promise((r) => this.child.once('exit', r));
      try { await Promise.race([this.eval('window.stet.invoke("app:close-ready")'), sleep(3000)]); } catch { /* gone */ }
      await Promise.race([gone, sleep(5000)]);
      if (!this.exited) await this.kill();
    }
    try { this.ws.close(); } catch { /* closed */ }
  }

  /** A crash or a power cut: no shutdown handlers run. */
  kill() {
    if (this.exited) return Promise.resolve();
    const gone = new Promise((r) => this.child.once('exit', r));
    if (process.platform === 'win32') spawn('taskkill', ['/PID', String(this.child.pid), '/T', '/F'], { stdio: 'ignore' });
    else this.child.kill('SIGKILL');
    return gone;
  }
}

function keyOf(combo, held = 0) {
  const parts = combo.split('+');
  let key = parts.pop();
  if (key === '' && combo.endsWith('+')) key = '+';
  let modifiers = held;
  for (const m of parts) modifiers |= m === 'Mod' ? (MAC ? 4 : 2) : BIT[m];
  let vk, code;
  if (KEYS[key]) [vk, code] = KEYS[key];
  else if (/^\d$/.test(key)) { vk = 48 + +key; code = 'Digit' + key; }
  else { vk = key.toUpperCase().charCodeAt(0); code = 'Key' + key.toUpperCase(); }
  return { base: { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }, modifiers };
}

/** A user-data folder with these files written into it first ({ 'settings.json': {...}, … }). */
export async function userData(files = {}) {
  const d = path.join(await scratch('stet-ud'), 'ud');
  await fs.mkdir(d, { recursive: true });
  for (const [name, v] of Object.entries(files)) await fs.writeFile(path.join(d, name), typeof v === 'string' ? v : JSON.stringify(v));
  return d;
}

/** A date as the statistics key it (yyyy-mm-dd, local), `n` days ago. */
export function dayAgo(n = 0) {
  const d = new Date(); d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
