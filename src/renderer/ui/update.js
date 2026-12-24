// In-app updates: the check when STET starts, the UPDATE button in the status bar, and
// the download → restart flow. The work happens in the main process (src/main/update.js);
// this is the interface. One update at a time.
//
// Found on its own (the check on start), a new version is offered in one line above the status
// bar, never a window (docs/DESIGN_DIRECTION.md): UPDATE, WHAT'S NEW, LATER. That same line, never
// replaced, follows the download (its share and a hairline of progress) and then offers the restart.
// Asked for (Help > Check for Updates, the status bar button), it is a window instead, which also
// carries on from one stage to the next in place. Closing either doesn't stop the download: the
// status bar shows how far it has got. Before restarting, everything is saved as when closing.

import { open, h } from './dialog.js';
import { mdToHtml } from './dialogs.js';
import { arrive, leave, DUR_FAST } from './motion.js';

const mb = (n) => (n / 1048576).toFixed(n < 10 * 1048576 ? 1 : 0);
const p = (text, cls) => h('p', { class: cls || null }, text);
const body = (...kids) => h('div', { class: 'body upd' }, ...kids);
const pctOf = ({ received, total }) => (total ? Math.min(100, Math.floor((received / total) * 100)) : 0);

/**
 * api: the preload bridge; button: the status-bar button; getSettings / saveSettings(patch);
 * prepareQuit(): saves everything as when closing, resolves false if the person cancelled.
 */
export function initUpdates({ api, button, getSettings, saveSettings, prepareQuit }) {
  let found = null;       // the newest release found: { version, current, notes, kind }
  let state = 'idle';     // idle | available | downloading | ready | installing
  let progress = { received: 0, total: 0 };
  let paint = null;       // redraws the progress window while it is open
  let closeProgress = null;
  let downloading = null;
  let line = null;        // the one-line offer: { el, stage, paint() }

  api.on('update:progress', (pr) => { progress = pr; renderButton(); if (paint) paint(); if (line) line.paint(); });
  button.addEventListener('click', () => show());

  function renderButton() {
    button.hidden = state === 'idle' || !found;
    if (button.hidden) return;
    button.disabled = state === 'installing';
    button.textContent = state === 'downloading' ? `UPDATING ${pctOf(progress)}%` : state === 'available' ? `UPDATE ${found.version}` : state === 'installing' ? 'RESTARTING…' : 'RESTART TO UPDATE';
    button.title = state === 'downloading' ? `Downloading STET ${found.version}` : state === 'available' ? `STET ${found.version} is available` : state === 'installing' ? `Installing STET ${found.version}` : `STET ${found.version} is ready to install`;
  }

  function show() {
    closeLine();
    if (state === 'available') return offer();
    if (state === 'downloading') return progressWindow();
    if (state === 'ready') return restartPrompt();
  }

  const openPage = () => api.invoke('app:open-url', 'releases');

  /** manual: from Help → Check for Updates (says what it found); otherwise quiet unless there is news. */
  async function check(manual) {
    if (state === 'downloading' || state === 'installing') return manual ? show() : undefined;
    // A version already downloaded doesn't end the search: a newer one may have come out since.
    // The "Checking…" window waits a moment before it shows: a quick answer replaces nothing, so nothing flashes.
    let closeChecking = null, dismissed = false;
    const waiting = manual ? setTimeout(() => {
      open({
        title: 'UPDATES', body: body(p('Checking for a new version…'), h('div', { class: 'upd-bar indet' }, h('i'))),
        buttons: [{ label: 'Cancel', value: null }], init: (_d, close) => { closeChecking = close; },
      }).then((v) => { if (v !== 'done') dismissed = true; });
    }, 250) : null;
    const r = await api.invoke('update:check').catch((e) => ({ status: 'error', message: e.message }));
    clearTimeout(waiting);
    if (manual) { if (dismissed) return; if (closeChecking) closeChecking('done'); }
    if (r.status === 'available') {
      if (state === 'ready' && r.version === found.version) return manual ? show() : undefined;
      found = r;
      state = r.ready ? 'ready' : 'available';
      renderButton();
      if (manual) return show();
      // The first time a version is found, say so once, in a line; afterwards the status bar button is enough.
      if (getSettings().updateNotified !== r.version) {
        saveSettings({ updateNotified: r.version });
        showLine(state);
      }
      return;
    }
    if (!manual) return;
    if (state === 'ready') return show();
    if (r.status === 'current') {
      return open({ title: 'UPDATES', body: body(p(`STET ${r.version} is up to date.`)), buttons: [{ label: 'OK', value: null, primary: true }] });
    }
    const v = await open({
      title: 'UPDATES', body: body(p("Couldn't check for updates."), p(r.message, 'hint')),
      buttons: [{ label: 'Close', value: null }, { label: 'Open download page', value: 'page', primary: true }],
    });
    if (v === 'page') openPage();
  }

  // ---- the line: offered unasked, it follows the update to the restart -------------------------

  function showLine(stage, error = '') {
    if (!line) {
      const el = h('div', { class: 'offer upd-offer', role: 'status' });
      el.addEventListener('mousedown', (e) => e.preventDefault()); // the script keeps the keyboard
      el.addEventListener('click', (e) => { const o = e.target.closest('[data-o]')?.dataset.o; if (o) lineAction(o); });
      // Above any other offer already showing (a dictionary, a Drive change), never over it.
      const others = [...document.querySelectorAll('.offer')].filter((o) => !o.classList.contains('upd-offer'));
      if (others.length) el.style.bottom = `${34 + 30 * others.length}px`;
      line = { el, stage: null, paint: () => {} };
      document.body.appendChild(el);
      arrive(el, { dist: -3, dur: DUR_FAST * 2 });
    }
    if (line.stage === stage && stage !== 'error') return;
    line.stage = stage;
    const { el } = line;
    const btn = (o, label, title, primary = false) => h('button', { class: 'tb' + (primary ? ' primary' : ''), 'data-o': o, title }, label);
    const manual = found.kind === 'manual';
    line.paint = () => {};
    if (stage === 'available') {
      el.replaceChildren(
        h('span', { class: 'offer-t' }, `STET ${found.version} is available.`),
        manual ? btn('page', 'DOWNLOAD PAGE', 'This copy of STET updates from the website', true) : btn('update', 'UPDATE', `Download it${found.size ? ` (${mb(found.size)} MB)` : ''} while you write; STET asks before restarting`, true),
        btn('notes', 'WHAT’S NEW', 'What this version changes'),
        btn('later', 'LATER', 'The UPDATE button in the status bar stays'));
    } else if (stage === 'downloading') {
      const t = h('span', { class: 'offer-t upd-num' }), bar = h('i');
      el.replaceChildren(t, btn('hide', 'HIDE', 'The download carries on; the status bar shows how far it has got'), h('div', { class: 'upd-line' }, bar));
      line.paint = () => {
        const done = progress.total && progress.received >= progress.total;
        t.textContent = done ? `Checking STET ${found.version}…` : `Downloading STET ${found.version} · ${pctOf(progress)}%`;
        bar.style.width = pctOf(progress) + '%';
      };
      line.paint();
    } else if (stage === 'ready') {
      el.replaceChildren(
        h('span', { class: 'offer-t' }, `STET ${found.version} is ready. Your work is saved first.`),
        btn('restart', 'RESTART NOW', found.kind === 'installer' ? 'STET closes, updates and opens again by itself' : 'STET restarts with the new version', true),
        btn('later', 'LATER', 'RESTART TO UPDATE in the status bar, whenever you like'));
    } else if (stage === 'error') {
      el.replaceChildren(
        h('span', { class: 'offer-t', title: error }, `The update couldn't be downloaded. ${error}`),
        btn('retry', 'TRY AGAIN', 'Download it again', true),
        btn('later', 'CLOSE', 'The UPDATE button in the status bar stays'));
    }
  }

  function closeLine() {
    if (!line) return;
    const { el } = line;
    line = null;
    leave(el, () => el.remove(), { dist: -3 });
  }

  function lineAction(o) {
    if (o === 'update' || o === 'retry') { startDownload(); showLine('downloading'); return; }
    if (o === 'notes') { closeLine(); offer(); return; }
    if (o === 'page') { closeLine(); openPage(); return; }
    if (o === 'restart') { closeLine(); restart(); return; }
    closeLine(); // later, hide, close
  }

  // ---- the windows: asked for, they follow the update the same way ------------------------------

  async function offer() {
    const r = found, manual = r.kind === 'manual';
    const v = await open({
      title: 'UPDATE', sub: 'v' + r.version,
      body: body(
        p(`STET ${r.version} is available. You have ${r.current}.`),
        r.notes ? h('div', { class: 'md upd-notes', html: mdToHtml(r.notes) }) : null,
        p(manual ? 'This copy of STET updates from the website.' : `${r.size ? `A ${mb(r.size)} MB download. ` : ''}Your screenplays, settings and statistics stay as they are.`, 'hint'),
      ),
      buttons: [{ label: 'Later', value: null }, manual ? { label: 'Open download page', value: 'page', primary: true } : { label: 'Update now', value: 'update', primary: true }],
    });
    if (v === 'page') openPage();
    if (v === 'update') { startDownload(); progressWindow(); }
  }

  function startDownload() {
    if (downloading) return;
    state = 'downloading';
    progress = { received: 0, total: 0 };
    renderButton();
    downloading = api.invoke('update:download').catch((e) => ({ ok: false, error: e.message })).then(async (res) => {
      downloading = null;
      const inWindow = !!closeProgress;
      if (closeProgress) closeProgress('done');
      if (res.ok) {
        state = 'ready';
        renderButton();
        // Where the writer was watching it: the window goes on to the restart; otherwise the line does,
        // and nothing opens over the script unasked.
        if (inWindow) restartPrompt();
        else showLine('ready');
        return;
      }
      state = 'available';
      renderButton();
      if (res.cancelled) { closeLine(); return; }
      if (!inWindow) { showLine('error', res.error); return; }
      const v = await open({
        title: 'UPDATE', body: body(p("The update couldn't be downloaded."), p(res.error, 'hint')),
        buttons: [{ label: 'Close', value: null }, { label: 'Try again', value: 'retry', primary: true }],
      });
      if (v === 'retry') { startDownload(); progressWindow(); }
    });
  }

  function progressWindow() {
    closeLine();
    const bar = h('i'), amount = h('span', { class: 'upd-amt' }), stage = h('span', {}, 'Downloading…');
    paint = () => {
      const { received, total } = progress;
      bar.style.width = total ? ((received / total) * 100).toFixed(1) + '%' : '0';
      amount.textContent = total ? `${mb(received)} of ${mb(total)} MB` : '';
      if (total && received >= total) stage.textContent = found.kind === 'patch' ? 'Checking and unpacking…' : 'Checking the download…';
    };
    open({
      title: 'UPDATE', sub: 'v' + found.version,
      body: body(h('div', { class: 'upd-stage' }, stage, amount), h('div', { class: 'upd-bar' }, bar),
        p('You can keep writing. Hide this and the download carries on.', 'hint')),
      buttons: [{ label: 'Cancel update', value: 'cancel' }, { label: 'Hide', value: null, primary: true }],
      init: (_d, close) => { closeProgress = close; },
    }).then((v) => {
      paint = null;
      closeProgress = null;
      if (v === 'cancel') api.invoke('update:cancel');
    });
    paint();
  }

  async function restartPrompt() {
    const how = found.kind === 'installer' ? 'STET closes, updates and opens again by itself.' : 'STET restarts with the new version.';
    const v = await open({
      title: 'UPDATE', sub: 'v' + found.version,
      body: body(p(`STET ${found.version} is ready.`), p(how + ' Your work is saved first.', 'hint')),
      buttons: [{ label: 'Later', value: null }, { label: 'Restart now', value: 'go', primary: true }],
    });
    if (v === 'go') restart();
  }

  async function restart() {
    if (state !== 'ready') return;
    state = 'installing';
    renderButton();
    if (!(await prepareQuit())) { state = 'ready'; renderButton(); return; }
    open({ title: 'UPDATE', sub: 'v' + found.version, body: body(p(found.kind === 'installer' ? 'Updating… STET opens again in a moment.' : 'Restarting…'), h('div', { class: 'upd-bar indet' }, h('i'))), buttons: [] });
    const res = await api.invoke('update:install').catch((e) => ({ ok: false, error: e.message }));
    if (res.ok) return; // STET quits now
    state = 'ready';
    renderButton();
    const w = await open({
      title: 'UPDATE', body: body(p("The update couldn't be installed."), p(res.error, 'hint')),
      buttons: [{ label: 'Close', value: null }, { label: 'Open download page', value: 'page', primary: true }],
    });
    if (w === 'page') openPage();
  }

  return { check, get state() { return state; } };
}
