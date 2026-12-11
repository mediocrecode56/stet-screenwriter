// Composition root: builds the editor, view and session and wires them to
// the UI. Document logic lives in ../core, persistence in ./session.js.

import './ui/wake.js'; // (first: the click that wakes the window reaches nothing else)
import { Editor, pos, cmp } from '../core/editor.js';
import { makeBlock, TYPES, TYPE_LABEL, HIGHLIGHT_COLORS, STYLES, newDocument, uuid, typesOf, isProse } from '../core/model.js';
import { useSheet, sheetOf, PRESETS, PRESET_ORDER, TRIMS, TRIM_ORDER, FONTS, switchPreset, proseSettings, alignOf } from '../core/sheet.js';
import { convertDocument, isBlank } from '../core/convert.js';
import { serialize as serializeDoc } from '../core/serialize.js';
import { buildBook, PROFILES, PROFILE_ORDER, PAPER } from '../core/book.js';
import { buildPrintPages } from '../core/printmodel.js';
import { printHTML } from '../core/printhtml.js';
import { View } from './view.js';
import { Input } from './input.js';
import { Session } from './session.js';
import { DriveUI } from './drive.js';
import { projectManager } from './ui/projects.js';
import { ScenePanel, NotesPanel } from './ui/panels.js';
import { setPanel, isOpen, reducedMotion } from './ui/motion.js';
import { started } from './ui/startup.js';
import { FocusMode } from './ui/focus.js';
import { Dino } from './dino.js';
import { WritingStats } from './writing.js';
import { setDayOffset, msToNextDay } from '../core/stats.js';
import { FindBar } from './ui/find.js';
import * as cmd from './ui/commands.js';
import * as dlg from './ui/dialog.js';
import * as dialogs from './ui/dialogs.js';
import { initUpdates } from './ui/update.js';
import { runPerfProbe, stopPerfProbe } from './perf.js';
import { Revision, keyDialog } from './revision.js';
import { guidelinesDialog } from './ui/guidelines.js';
import { Spelling } from './spelling.js';
import { toast } from './ui/toast.js';
import { resizable } from './ui/resize.js';
import { Timeline } from './timeline.js';
import { selectionMenu } from './ui/selmenu.js';
import { alignIcon, styleIcon, swatch, lockIcon, DROP } from './ui/icons.js';
import { launchOrder, rememberPlace, placeFor } from '../core/recent.js';
import { effectiveTheme, label as timeLabel, DEFAULT_SCHEDULE, THEME_FADE } from '../core/schedule.js';
import { MAC, macKeys } from '../core/keys.js';
import { stepZoom, panelScale } from '../core/wheelzoom.js';
import { castOrder, touchCast } from '../core/cast.js';
import { parseFdx } from '../core/fdx.js';
import { parseDocx } from '../core/docx.js';
import { restoredName } from '../core/when.js';
import { documentWords } from '../core/text.js';
import { cleanWpm, READING_SPEEDS, WPM_MIN, WPM_MAX } from '../core/timeline.js';

const api = window.stet;
// On a Mac the window buttons sit at the left of the top bar (style.css), and shortcuts read ⌘.
if (MAC) {
  document.documentElement.classList.add('mac');
  for (const el of document.querySelectorAll('[title]')) el.title = macKeys(el.title);
}
const $ = (id) => document.getElementById(id);

const info = await api.invoke('app:info');
// STET_STARTUP_TRACE=1 (main.js): each step of starting, in ms since the page began.
const trace = info.trace ? (what) => { api.invoke('app:trace', `${what} at ${performance.now().toFixed(0)} ms`); } : () => {};
trace('modules loaded, info in');
let settings = await api.invoke('settings:get');
$('ver').textContent = `${info.version} β`;
$('brand').title = `STET ${info.version} β — click for the changelog`;

// ---- core objects -------------------------------------------------------------

const editor = new Editor([makeBlock('scene')]);
const placeholderDoc = newDocument();
const view = new View({ scroller: $('scroller'), content: $('content'), editor, doc: placeholderDoc });
const session = new Session({ editor, appVersion: info.version, onState: renderSaveState, onLoaded: onDocLoaded });
// Google Drive (drive.js): the File menu's section, the cloud in the status bar, changes made elsewhere.
const drive = new DriveUI({
  api, session, el: $('st-drive'),
  openPath: (file) => openPath(file),
  backup: () => api.invoke('backup:create', { ...session.ref(), json: session.serialize() }),
  reload: async (file) => { const r = await Session.readFile(file); if (r.ok) session.load(r.doc, file); else dlg.alertBox('CANNOT OPEN', r.error); },
  notify: (text) => toast(text, 6000),
});
drive.init();
// The day is the computer's own (core/stats.js, "the day"): the main process asks the system and says here.
setDayOffset(await api.invoke('clock:offset'));
api.on('clock:offset', (off) => { if (setDayOffset(off)) dayTurns(); });
// Writing statistics are recorded only for real use, never for probes or screenshots.
const writing = new WritingStats(api, await api.invoke('stats:get'), { enabled: !info.perf && !info.shot && !info.sample });

const input = new Input({
  textarea: $('input'), view, editor,
  onCommandKey: (e) => cmd.handleKey(e),
  onCommentClick: (id) => openNote(id, true),
});
input.onEscape = () => {
  if (find.open) { find.close(); return true; }
  if (focus.on) { focus.exit(); return true; } // Esc leaves focus mode
  return false;
};
input.onZoom = () => { renderZoom(); persistZoom(); };
// Character cues complete from the script's cast, most recently used first (core/cast.js).
input.names = () => castOrder(session.doc.cast, editor.characterNames());
input.onCue = (name) => { session.doc.cast = touchCast(session.doc.cast, name); };
input.comments = () => session.doc && session.doc.comments;

// glide: true glides until the passage is in the middle, 'top' until it is at the top of the view,
// 'key' until its start is 10% of the view above the middle (a note, a highlight, a timecode),
// { y } to the scroll position y() gives (the timeline: the middle of its band).
const jump = (p, center = false, end = null, glide = false) => {
  editor.setSel(p, end || p);
  view.relayout();
  // (the glide under way before the frame: the timeline's band then travels from where it was,
  // rather than first leaping to where the caret is)
  if (glide) view.glideTo(p, end || p, typeof glide === 'object' ? glide : { top: glide === 'top', key: glide === 'key' });
  view.frame();
  if (!glide) view.revealCaret(center);
  input.focus();
  input.placeTextarea();
};

const scenes = new ScenePanel($('left'), $('scenes'), $('scene-count'), {
  editor, view, jump: (p) => jumpScene(p.b),
  times: () => timeline.sceneTimes(), // each scene's time, as the timeline has it
  runtime: () => timeline.runtime(), // and the script's whole length
  editTime: (b, box) => timeline.editScene(b, box),
  focusEditor: () => input.focus(),
  prose: () => isProse(), wpm: () => readingWpm(), chooseWpm: (el) => cmd.popup(el, speedItems), // (prose: reading time)
});

// Prose is timed by reading (core/timeline.js READING_WPM): the reader's speed, the writer's choice, kept
// with STET's settings. Tools > Reading Speed… and the chapters panel's WPM both change it.
const readingWpm = () => cleanWpm(settings.readingWpm);
async function setReadingWpm(n) {
  settings = await api.invoke('settings:set', { readingWpm: cleanWpm(n) });
  timeline.update(true);
  scenes.lastKey = '';
  scenes.refresh(true);
}
const speedItems = () => [
  ...READING_SPEEDS.map(([n, name]) => ({ label: `${name} · ${n} WPM`, checked: () => readingWpm() === n, run: () => setReadingWpm(n) })),
  '-', { label: 'Other Speed…', run: () => cmd.run('reading-speed') },
];
// One row: − [speed] + words a minute. The buttons step by 10; the field takes any speed (kept within
// WPM_MIN..WPM_MAX). Nothing to scroll, nothing to read first.
async function readingSpeedDialog() {
  const clamp = (n) => Math.max(WPM_MIN, Math.min(WPM_MAX, Math.round(n)));
  const field = dlg.h('input', { type: 'number', min: WPM_MIN, max: WPM_MAX, step: 10, value: readingWpm(), 'aria-label': 'Words a minute' });
  const by = (d) => { const n = Number(field.value); field.value = clamp((Number.isFinite(n) && n > 0 ? Math.round(n / 10) * 10 : readingWpm()) + d); field.focus(); field.select(); };
  const v = await dlg.open({
    title: 'READING SPEED', cls: 'wpm-dlg',
    body: dlg.h('div', { class: 'body wpm' },
      dlg.h('button', { class: 'btn wpm-step', title: '10 fewer words a minute', 'aria-label': 'Slower', onclick: () => by(-10) }, '−'),
      field,
      dlg.h('button', { class: 'btn wpm-step', title: '10 more words a minute', 'aria-label': 'Faster', onclick: () => by(10) }, '+'),
      dlg.h('span', { class: 'wpm-unit' }, 'words a minute')),
    buttons: [{ label: 'Cancel', value: null }, { label: 'OK', value: () => field.value, primary: true }],
    init: () => setTimeout(() => field.select(), 0),
  });
  const n = Number(v);
  if (v != null && v !== '' && Number.isFinite(n) && n > 0) setReadingWpm(clamp(n));
}
const notes = new NotesPanel($('right'), $('notes'), $('note-count'), { editor, view, session, jump, onChange: () => session.touch(), onMark: () => { timeline.update(true); view.schedule(); } });
const find = new FindBar({ editor, view, jump, focusEditor: () => input.focus(), onFound: (m) => timeline.markFound(m) });

const revision = new Revision({
  host: $('rev'), editor, view, session, jump,
  getSettings: () => settings,
  setSettings: async (patch) => { settings = await api.invoke('settings:set', patch); },
  onShow: (on) => { $('btn-rev').classList.toggle('on', on); view.layoutDirty = true; view.schedule(); },
});

// Spelling with the dictionaries installed on the computer (the toolbar's SPELLING menu).
const spelling = new Spelling({
  api, editor, view, session,
  getSettings: () => settings,
  setSettings: async (patch) => { settings = await api.invoke('settings:set', patch); },
  after: (reveal) => { input.after(reveal); input.focus(); },
  onState: () => renderSpelling(),
  notify: (text) => toast(text, 5000),
});
input.onSpace = () => spelling.spaced();
// The Mac's Edit menu (main.js): in a text field, the field's own undo, redo or select all; anywhere
// else, the script's (behind a window, nothing). One press of Cmd+Z is one step (input.history()).
api.on('menu:edit', (what) => {
  const t = document.activeElement;
  if (t && t !== $('input') && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) {
    document.execCommand(what === 'select-all' ? 'selectAll' : what);
    return;
  }
  if (dlg.isOpen()) return;
  if (what === 'select-all') { editor.selectAll(); input.after(); } else input.history(what, 'menu');
  input.focus();
});
// A right-click on a misspelt word: its fixes; on selected text: its element type (those in the Tab
// cycle), style, alignment and a note.
view.scroller.addEventListener('contextmenu', (e) => {
  if (spelling.contextMenu(e) || !e.target.closest || !e.target.closest('.page') || !editor.hasSelection()) return;
  const p = view.posAt(e.clientX, e.clientY), [s, z] = editor.ordered();
  if (!p || cmp(p, s) < 0 || cmp(p, z) > 0) return;
  e.preventDefault();
  selectionMenu(e.clientX, e.clientY, {
    types: () => tabList().map(slotOf),
    typeLabel: () => { const ts = new Set(selectedBlocks().map((b) => b.type)); return ts.size === 1 ? typeShort([...ts][0]) : 'MIXED'; },
    styles: styleCmds.map((c) => c.id), aligns: alignCmds.map((c) => c.id), align: () => alignOf(editor.block),
    highlights: [...hlCmds.map((c) => c.id), 'hl-none'],
  });
});

const timeline = new Timeline($('timeline'), {
  editor, view, session, jump,
  // (the caret at the note's start, as for a scene: its text not selected; the notes panel open on it)
  openNote: (id, b, s) => { jump(pos(b, s), true, null, 'key'); view.activeComment = id; openNote(id); view.invalidate(); },
  onToggle: (on) => api.invoke('settings:set', { timeline: on }),
  lockPointer: () => api.invoke('pointer:lock'),
  onTimecodes: () => scenes.refresh(),
  wpm: () => readingWpm(),
});

view.onTitleInput = () => session.touch();
view.showTitle = settings.showTitlePage !== false;
document.documentElement.classList.toggle('focus-dino', settings.focusDino === true);
document.body.classList.toggle('no-note-lines', settings.noteLines === false);

// ---- change propagation ----------------------------------------------------------

let lastRev = -1;
editor.onChange = () => {
  view.schedule();
  if (editor.rev !== lastRev) {
    lastRev = editor.rev;
    session.changed();
    trackWords();
    scenes.refresh();
    notes.refresh();
    if (find.open) find.schedule();
    revision.documentChanged();
    spelling.changed();
  }
  spelling.paint(); // (the word being typed is flagged only once the caret leaves it)
  // Caret inside commented text makes that note current.
  const b = editor.block;
  {
    const o = editor.caret.o;
    const m = b && b.marks.find((x) => x.k === 'cm' && o >= x.s && o <= x.e);
    const id = m ? m.v : null;
    if (id && id !== view.activeComment) { view.activeComment = id; notes.markCurrent(); }
  }
  if (scenes.visible) scenes.refresh();
  keepPlace();
};

view.onFrame = () => { renderStatus(); timeline.update(); };

/** A document is in (opened, new, or `at`: the same one turned into the other form, the caret there). */
function onDocLoaded(s, { at = null } = {}) {
  drive.opened();
  view.doc = s.doc;
  view.measure(); // (the sheet: session.load() set it for this document)
  renderMode();
  view.pages = [];
  view.relayout();
  view.refreshTitleFields();
  view.activeComment = null;
  view.invalidate();
  view.stopGlide(); // (a glide still running in the last script would carry this one off)
  if (!at) view.scroller.scrollTop = 0; // (the same document in its other form stays where the writer is)
  describeDoc();
  lastRev = editor.rev;
  scenes.lastKey = ''; notes.lastKey = '';
  revision.reset();
  spelling.changed();
  scenes.refresh(); notes.refresh(true);
  renderTitle();
  if (find.open) find.search(true);
  // Back where it was left (the caret, and the line at the top of the window), or else writing on the
  // first script page, not the title page.
  const place = !at && s.path ? placeFor(settings.places, s.doc.meta.id, editor.blocks) : null;
  placeDoc = s.doc;
  editor.setSel(at || (place ? pos(place.caret.b, place.caret.o) : pos(0, 0)));
  // The keyboard goes to the script, unless something else took it meanwhile (a note begun at once):
  // its keys must not end up in the script.
  const had = document.activeElement;
  requestAnimationFrame(() => {
    const r = place && place.top && view.caretRect(pos(place.top.b, place.top.o));
    if (r) view.scroller.scrollTop = r.y + place.dy * view.row;
    else if (place || at) view.revealCaret(true);
    else view.scrollToPage(0);
    view.frame();
    const now = document.activeElement;
    if (now === had || now === document.body || now === $('input') || !now) input.focus();
    input.placeTextarea();
  });
}

// ---- where each screenplay was left ------------------------------------------------

// Kept a moment after the caret or the window last moved, and at once before another screenplay opens
// or STET closes: the caret, and the line at the top of the window (with how far into it), so the
// screenplay opens again looking just as it did. Only for saved screenplays (by their id).
let placeDoc = null, placeTimer = 0;
function placeNow() {
  const doc = session.doc;
  if (!doc || doc !== placeDoc || !session.path || !view.pages.length) return null;
  const sc = view.scroller, r = sc.getBoundingClientRect(), c = editor.caret;
  const onScript = sc.scrollTop >= view.pageTop(view.offset) - 8; // (the title page at the top: none)
  const top = onScript ? view.posAt(r.left + sc.clientWidth / 2, r.top + 1) : null, tr = top && view.caretRect(top);
  return { id: doc.meta.id, caret: { b: c.b, o: c.o }, top: tr ? { b: top.b, o: top.o } : null, dy: tr ? (sc.scrollTop - tr.y) / view.row : 0 };
}
function keepPlace(now = false) {
  clearTimeout(placeTimer);
  if (!now) { placeTimer = setTimeout(() => keepPlace(true), 800); return; }
  const place = placeNow();
  if (!place) return;
  settings.places = rememberPlace(settings.places, place);
  return api.invoke('settings:set', { places: settings.places });
}
view.scroller.addEventListener('scroll', () => keepPlace(), { passive: true });

// ---- statistics --------------------------------------------------------------------

// The editor turns every edit into word credits (see "writing activity" in
// core/editor.js); they're drained and booked synchronously on every change,
// so a document switch or a quick close can never attribute them to the wrong
// screenplay. Only redrawing is deferred.
let statsTimer = 0, verifyAt = 0, dino = null;
function trackWords() {
  if (!session.doc) return;
  const credits = editor.takeCredits();
  if (!credits.length || session.quiet) return; // the performance probe's typing is never counted
  const net = writing.record(session.doc.meta.id, credits);
  if (net > 0 && dino) dino.wrote(net);
  scheduleStats();
}
function describeDoc() {
  if (!session.doc) return;
  writing.describe(session.doc.meta.id, { title: session.path ? session.name : session.doc.titlePage.title || '', path: session.path || null });
}
function scheduleStats() {
  if (statsTimer) return;
  statsTimer = setTimeout(() => {
    statsTimer = 0;
    if (!session.doc) return;
    renderGoal();
    // Belt and braces: the running count is kept incrementally; now and then
    // check it against a full recount (a few ms even for a feature script).
    if (performance.now() > verifyAt) { verifyAt = performance.now() + 15000; editor.verifyWords(); }
  }, 300);
}

// ---- status & chrome ------------------------------------------------------------------

let statusKey = '';
function renderStatus() {
  const p = editor.caret;
  const b = editor.block;
  const page = view.currentPage() + 1;
  let scene = 0;
  // Scene index of the caret: count scene blocks up to caret (cheap: cached per rev+block).
  if (renderStatus._k !== editor.rev + ':' + p.b) {
    renderStatus._k = editor.rev + ':' + p.b;
    let n = 0;
    for (let i = 0; i <= p.b && i < editor.blocks.length; i++) if (editor.blocks[i].type === 'scene') n++;
    renderStatus._scene = n;
  }
  scene = renderStatus._scene;
  const styles = STYLES.map((k) => (editor.styleActive(k) ? k : '')).join('');
  const align = alignOf(b);
  const key = `${b.type}|${page}|${view.pages.length}|${scene}|${editor.words}|${styles}|${align}|${isProse()}`;
  if (key !== statusKey) {
    statusKey = key;
    $('st-el').textContent = TYPE_LABEL[b.type].toUpperCase();
    $('st-page').textContent = `PAGE ${page} / ${view.pages.length}`;
    $('st-scene').textContent = isProse() ? (scene ? `CHAPTER ${scene}` : 'NO CHAPTER') : scene ? `SCENE ${scene}` : 'NO SCENE';
    $('st-words').textContent = `${editor.words.toLocaleString()} WORDS`;
    for (const btn of $('eltypes').querySelectorAll('.tb')) btn.classList.toggle('on', btn.dataset.t === b.type);
    for (const btn of $('stbar').children) btn.classList.toggle('on', styles.includes(btn.dataset.s));
    if (alignBtn.dataset.a !== align) { alignBtn.dataset.a = align; alignBtn.firstChild.outerHTML = alignIcon(align); }
  }
}

let goalState = { today: 0, goal: 0 }, streakShown = null;
// A pixel flame for the writing streak (drawn in the text colour, crisp at any zoom).
const FLAME = '<svg class="flame" viewBox="0 0 6 8" width="6" height="8" aria-hidden="true" shape-rendering="crispEdges">'
  + [[2, 0], [2, 1], [3, 1], [1, 2], [2, 2], [3, 2], [1, 3], [2, 3], [3, 3], [4, 3], [0, 4], [1, 4], [2, 4], [3, 4], [4, 4], [5, 4], [0, 5], [1, 5], [3, 5], [4, 5], [5, 5], [0, 6], [1, 6], [4, 6], [5, 6], [1, 7], [2, 7], [3, 7], [4, 7]].map(([x, y]) => `<rect x="${x}" y="${y}" width="1" height="1"/>`).join('') + '</svg>';
// A pixel shield for the week's rest days: an outline with a peaked top, a one-pixel gap and a
// solid shield inside, drawn in the text colour and crisp at any zoom.
const SHIELD_ART = [
  '...###...',
  '#########',
  '#.......#',
  '#.#####.#',
  '#.#####.#',
  '#.#####.#',
  '#.#####.#',
  '.#.###.#.',
  '.#..#..#.',
  '..#...#..',
  '...#.#...',
  '....#....',
];
const SHIELD = `<svg class="shield" viewBox="0 0 9 12" width="9" height="12" aria-hidden="true" shape-rendering="crispEdges">`
  + SHIELD_ART.flatMap((row, y) => [...row.matchAll(/#+/g)].map((m) => `<rect x="${m.index}" y="${y}" width="${m[0].length}" height="1"/>`)).join('') + '</svg>';
function renderGoal() {
  writing.setGoal(settings.goals && settings.goals.daily); // the streak counts the days that reach it
  const s = writing.summary(settings.goals);
  const today = s.today.words, goal = s.goals.daily;
  goalState = { today, goal };
  const pct = goal ? Math.min(100, (today / goal) * 100) : 0;
  const el = $('st-goal');
  const k = s.writing;
  // The streak counts the days that reach the daily goal (any new word, with no goal set).
  const aim = goal ? `reach your daily goal (${goal.toLocaleString()} words)` : 'write at least one new word';
  const missed = goal ? 'misses the daily goal' : 'goes by without writing';
  const streakTip = k.days
    ? `Streak: ${k.days} day${k.days === 1 ? '' : 's'}${k.best > k.days ? ` (best ${k.best})` : ''}${k.today ? '' : ` — ${aim} today to add today`}.`
      + ` The dinosaur has grown ${k.growth} px${k.next ? `; it grows again at ${k.next} days` : ', its full size'}.${k.unlocked ? ` Special routines unlocked: ${k.unlocked} of 3.` : ''}`
    : `Streak: none yet — ${aim} to start one; up to two days a week that miss it don’t break it (the dinosaur grows at 2, 4, 6, 8, 16 and 32 days).`;
  // Beside the flame, a shield with this week's rest days left: two days a week may miss the goal.
  const restTip = `Rest days left this week: ${k.rest.left} of 2. Each day that ${missed} uses one, and the streak carries on; a third in the same week ends it. Today counts once it is over. Two new ones every Monday.`;
  // (written only when it changed: the readout is redrawn after every pause in writing, and once a minute)
  const html = `TODAY ${today.toLocaleString()}${goal ? ' / ' + goal.toLocaleString() : ''} <span class="meter"><i style="width:${pct}%"></i></span>`
    + `<span id="st-streak" class="streak${k.days ? '' : ' none'}${k.today ? ' lit' : ''}" title="${streakTip}">${FLAME}${k.days}</span>`
    + `<span id="st-rest" class="rest${k.rest.left ? '' : ' none'}" title="${restTip}">${SHIELD}${k.rest.left}</span>`;
  if (el._html !== html) { el.innerHTML = html; el._html = html; }
  const title = `Today: ${today.toLocaleString()} words written${goal ? (today >= goal ? ' — goal met' : ` — ${(goal - today).toLocaleString()} to go`) : ''}. This week: ${s.week.total.toLocaleString()}${s.goals.weekly ? ' of ' + s.goals.weekly.toLocaleString() : ''}. Click for your week.`;
  if (el.title !== title) el.title = title;
  // The dinosaur's size and special routines follow the streak: restored as they were at
  // start-up, a milestone reached while writing shown with a little ceremony.
  const key = `${k.growth}/${k.unlocked}`;
  if (dino && key !== streakShown) { dino.setStreak({ growth: k.growth, unlocked: k.unlocked }, streakShown != null); streakShown = key; }
}
// The streak ends at midnight after a day without writing: check now and then, not only when writing.
// The theme schedule is checked on a short poll too (refreshTheme). While the app rests (the dinosaur
// dormant, or the window long in the background) they rest too: no goal check, the theme and the
// clock once a minute.
let goalPoll = 0, themePoll = 0;
function polls(resting = false) {
  clearInterval(goalPoll); clearInterval(themePoll);
  goalPoll = resting ? 0 : setInterval(() => { if (!document.hidden) renderGoal(); }, 60000);
  themePoll = setInterval(() => refreshTheme(THEME_FADE.auto), resting ? 60000 : 15000);
  clockRest = resting;
  tickClock();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) renderGoal(); });
// And exactly as the day turns over (a moment past midnight on the computer's clock), resting or not.
function dayTurns() {
  clearTimeout(dayTurns.timer);
  dayTurns.timer = setTimeout(dayTurns, msToNextDay() + 500);
  if (session.doc) renderGoal();
}

// The square beside the title is the one sign of the save state: hollow when saved, filled while
// there are unsaved changes, blinking when saving fails (a click on it then saves again).
function renderSaveState(s) {
  drive.sessionChanged(); // (a save under a new name: Drive follows the new path)
  const dot = $('docdot');
  const problem = s.status === 'error' || s.status === 'conflict';
  dot.className = problem ? 'error' : s.status === 'saving' || s.status === 'dirty' ? 'dirty' : '';
  dot.title = s.status === 'error' ? 'Save failed; retrying (a recovery copy is kept). Click to save now.'
    : s.status === 'conflict' ? 'The file changed on disk. Click to resolve.'
    : s.status === 'saved' ? (s.path ? 'Saved' : 'Not saved yet') : 'Unsaved changes';
  renderTitle();
}

// A plain digital clock in the status bar. Checked every second, so it is right again at once
// after sleep or a change of time or time zone; while the app rests, just as each minute turns.
let clockTimer = 0, clockRest = false;
function tickClock() {
  clearTimeout(clockTimer);
  const now = new Date(), t = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if ($('st-clock').textContent !== t) $('st-clock').textContent = t;
  clockTimer = setTimeout(tickClock, clockRest ? 60050 - (now.getTime() % 60000) : 1000);
}
tickClock();

function renderTitle() {
  const name = session.path ? session.name : (session.doc && session.doc.titlePage.title) || 'Untitled';
  if (!$('doctitle').isContentEditable) $('doctitle').textContent = name; // (not while it is being renamed)
  fitTitle();
  document.title = `${session.dirty ? '• ' : ''}${name} — STET`;
  describeDoc();
}

// The side panels' text follows the zoom too, but only part of it (style.css --pz-notes, --pz-scenes).
function renderZoom() {
  $('zoom-val').textContent = Math.round(view.z * 100) + '%';
  const root = document.documentElement.style;
  root.setProperty('--pz-notes', panelScale(view.z, 0.5)); // the notes and Revise
  root.setProperty('--pz-scenes', panelScale(view.z, 0.1));
}
let zoomTimer = 0;
function persistZoom() { clearTimeout(zoomTimer); zoomTimer = setTimeout(() => api.invoke('settings:set', { zoom: view.z }), 500); }

// ---- theme: manual choice or AM/PM schedule ----------------------------------------
// The schedule only ever decides while it is enabled; picking LIGHT or DARK
// switches it off, so the clock never overrides a manual choice.

const systemDark = matchMedia('(prefers-color-scheme: dark)');
function schedule() { return { ...DEFAULT_SCHEDULE, ...(settings.schedule || {}) }; }

/** The theme shown, or fading in: set at once, while the page may still be fading towards it. */
let shownTheme = null, themeFade = 0; // (null until the first paint, which never fades)

/** Show whatever theme the settings call for right now (cheap; safe to poll). A change fades over
 *  `fade` ms (THEME_FADE: quicker when the writer switches, slow when the schedule does). */
function refreshTheme(fade = THEME_FADE.manual) {
  const t = effectiveTheme({ ...settings, schedule: schedule() }, new Date(), systemDark.matches);
  if (shownTheme !== t) {
    const first = !shownTheme;
    shownTheme = t;
    fadeTheme(t, first ? 0 : fade);
    api.invoke('theme:apply', t);
    if (schedule().enabled && dino) dino.themeChanged(t); // the schedule turned it: a sunset or a sunrise
  }
  renderThemeSeg(t);
}

/** The window takes theme `t` at once, its colours fading there over `ms` (style.css .theme-fading):
 *  everything stays live and takes every click and key meanwhile. No fade on the first paint, with
 *  motion reduced, or out of sight. */
function fadeTheme(t, ms) {
  const root = document.documentElement, fade = !!ms && !reducedMotion() && !document.hidden;
  clearTimeout(themeFade);
  themeFade = 0;
  if (fade) {
    root.style.setProperty('--theme-fade', ms + 'ms');
    root.classList.add('theme-fading'); // (with the new theme in the same style change: its colours transition)
    themeFade = setTimeout(() => { themeFade = 0; root.classList.remove('theme-fading'); }, ms + 60);
  } else root.classList.remove('theme-fading');
  root.dataset.theme = t;
}

function setManualTheme(theme) {
  settings.theme = theme;
  settings.schedule = { ...schedule(), enabled: false };
  refreshTheme();
  api.invoke('settings:set', { theme, schedule: settings.schedule });
}

function setAutoTheme(on) {
  settings.schedule = { ...schedule(), enabled: on };
  refreshTheme();
  api.invoke('settings:set', { schedule: settings.schedule });
}

function renderThemeSeg(t) {
  const auto = schedule().enabled;
  $('th-light').classList.toggle('on', !auto && t === 'light');
  $('th-dark').classList.toggle('on', !auto && t === 'dark');
  $('th-light').classList.toggle('cur', auto && t === 'light');
  $('th-dark').classList.toggle('cur', auto && t === 'dark');
  $('th-auto').classList.toggle('on', auto);
  const s = schedule();
  const title = `${auto ? 'Automatic: ' : 'Switch automatically — '}dark from ${timeLabel(s.darkAt)}, light from ${timeLabel(s.lightAt)}. Right-click to change the times.`;
  if ($('th-auto').title !== title) $('th-auto').title = title; // (the theme poll runs every 15 s: no change, no DOM write)
}

async function editSchedule() {
  const v = await dialogs.scheduleDialog(schedule());
  if (!v) return;
  settings.schedule = v;
  refreshTheme();
  api.invoke('settings:set', { schedule: v });
}

// Re-check on a short poll (polls()) and whenever the window regains attention, so
// sleep/wake, clock changes and time-zone changes take effect promptly.
polls();
window.addEventListener('focus', () => refreshTheme(THEME_FADE.auto));
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshTheme(THEME_FADE.auto); });
systemDark.addEventListener('change', () => refreshTheme(THEME_FADE.auto));

// element, highlight and text style bars
const STYLE_CMDS = [
  { k: 'b', label: 'Bold', keys: 'Ctrl+B' },
  { k: 'i', label: 'Italic', keys: 'Ctrl+I' },
  { k: 'u', label: 'Underline', keys: 'Ctrl+U' },
  { k: 's', label: 'Strikethrough', keys: 'Ctrl+D' },
];
// Alignment: a small menu on the toolbar, its button showing the paragraph's alignment.
const ALIGN_CMDS = [
  { a: 'left', label: 'Align Left', keys: 'Ctrl+L' },
  { a: 'center', label: 'Center', keys: 'Ctrl+E' },
  { a: 'right', label: 'Align Right', keys: 'Ctrl+R' },
  { a: 'justify', label: 'Justify', keys: 'Ctrl+J' },
];

// Tooltips name each command's shortcut as it is now, so they follow changes made in Help > Keyboard Shortcuts.
const tips = [];
const tip = (el, text, id, after = '') => tips.push({ el, text, id, after });
function renderTips() {
  for (const t of tips) { const k = cmd.keyText(t.id); t.el.title = k ? `${t.text} (${k}${t.after})` : t.text; }
}

// Each element type's name on the toolbar (the part after the bar is left out on the narrowest
// windows: fitToolbar()), and whole (the selection menu).
const TYPE_NAME = {
  scene: 'SCENE', action: 'ACTION', character: 'CHAR|ACTER', paren: 'PAREN', dialogue: 'DIAL|OGUE', transition: 'TRANS', shot: 'SHOT',
  prose: 'PROSE', speech: 'DIAL|OGUE', quote: 'QUOTE', section: 'SECT|ION', epigraph: 'EPI|GRAPH', break: 'BREAK',
};
const typeName = (t) => (t === 'scene' && isProse() ? 'CHAP|TER' : TYPE_NAME[t] || 'PROSE');
const typeShort = (t) => typeName(t).replace('|', '');
// The Element command for type t: one for each place in the list (Ctrl+1…7), the same in a screenplay and in prose.
const slotOf = (t) => 'type-' + TYPES[Math.max(0, typesOf().indexOf(t))];

// ---- Script / Prose -------------------------------------------------------------------------
//
// The switch left of the element buttons. A blank document changes at once; one with text is
// converted (core/convert.js) after the writer agrees, a copy in the form it had kept by default.

// One button: it names the document's form, and a click turns it into the other.
const modeBtn = dlg.h('button', { class: 'tb', id: 'btn-mode', 'data-m': 'script' }, 'SCRIPT');
modeBtn.addEventListener('mousedown', (e) => { e.preventDefault(); if (e.button === 0) cmd.run(isProse() ? 'mode-script' : 'mode-prose'); });
$('modebar').appendChild(modeBtn);

/** The toolbar, panel and status for the document's mode. */
function renderMode() {
  const prose = isProse();
  modeBtn.dataset.m = prose ? 'prose' : 'script';
  // (a narrow window shortens it as it does CHAR|ACTER: SCR, then S)
  modeBtn.innerHTML = prose ? 'P<span class="m1">RO</span><span class="more">SE</span>' : 'S<span class="m1">CR</span><span class="more">IPT</span>';
  modeBtn.title = prose ? 'Prose: click to turn it into a screenplay' : 'Screenplay: click to turn it into prose';
  if (renderMode.was === prose) return;
  renderMode.was = prose;
  buildTypeButtons();
  $('scene-head').textContent = prose ? 'CHAPTERS' : 'SCENES';
  $('btn-scenes').textContent = prose ? 'CHAPTERS' : 'SCENES';
  $('btn-scenes').title = prose ? 'Chapter navigator (Ctrl+\\)' : 'Scene navigator (Ctrl+\\)';
  statusKey = '';
  if (typeof fitToolbar === 'function' && $('elbar').offsetWidth) fitToolbar(); else renderTabTypes();
}

/** The document laid out again on its sheet (a preset, page size or type changed). */
function applySheet() {
  useSheet(sheetOf(session.doc));
  view.resheet();
  renderMode();
  scenes.lastKey = '';
  if (scenes.visible) scenes.refresh();
  view.revealCaret(true);
}

/** A copy of doc beside the open file (or in the default folder), as "<name> (<label>).stet". */
async function saveCopy(doc, label) {
  const clean = (n) => n.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().replace(/[. ]+$/, '') || 'Untitled';
  const dir = session.path ? session.path.replace(/[\\/][^\\/]*$/, '') : await api.invoke('path:default-dir');
  const base = clean(session.path ? session.path.replace(/^.*[\\/]/, '').replace(/\.stet$/i, '') : (doc.titlePage.title || 'Untitled').trim()) + ` (${label})`;
  let file = null;
  for (let i = 1; i < 100; i++) {
    file = await api.invoke('path:join', dir, base + (i > 1 ? ` ${i}` : '') + '.stet');
    if (!(await api.invoke('doc:exists', file))) break;
  }
  const json = serializeDoc({ ...doc, meta: { ...doc.meta, id: uuid(), modified: new Date().toISOString() } }, info.version);
  const r = await api.invoke('doc:save', { path: file, rev: 1, json, sync: false });
  return { ...r, path: file };
}

/** Turn the open document into a screenplay ('script') or prose. Returns whether it changed. */
async function switchMode(mode, { copy = null } = {}) {
  if (!session.doc || (mode === 'prose') === isProse()) return false;
  const doc = { ...session.doc, blocks: editor.blocks };
  let keep = false;
  if (!isBlank(doc)) {
    if (copy === null) {
      const box = dlg.h('input', { type: 'checkbox', checked: true });
      const toProse = mode === 'prose';
      const v = await dlg.open({
        title: toProse ? 'TURN INTO PROSE' : 'TURN INTO A SCREENPLAY',
        sub: toProse ? 'scenes become chapters · speeches become dialogue' : 'chapters become scenes · dialogue becomes speeches',
        body: dlg.h('div', { class: 'body' },
          dlg.h('p', {}, toProse
            ? 'Each scene becomes a chapter, action becomes prose and each speech a line of quoted dialogue.'
            : 'Each chapter becomes a scene, prose becomes action and quoted dialogue becomes speeches.'),
          dlg.h('label', { class: 'chk' }, box, toProse ? 'Keep a copy of the screenplay' : 'Keep a copy of the prose')),
        buttons: [{ label: 'Cancel', value: null }, { label: 'Convert', value: true, primary: true }],
      });
      if (!v) { input.focus(); return false; }
      keep = box.checked;
    } else keep = copy;
  }
  const was = session.doc;
  if (keep) {
    // Typing waits while the copy is written: a word typed meanwhile would be in neither form.
    input.hold(true);
    let r;
    try { r = await saveCopy({ ...session.doc, blocks: editor.blocks }, isProse() ? 'Prose' : 'Screenplay'); } finally { input.hold(false); }
    if (!r.ok) { await dlg.alertBox('COPY NOT SAVED', 'The copy could not be written, so nothing was changed.', r.error); return false; }
    toast(`A copy was kept as ${r.path.replace(/^.*[\\/]/, '')}`);
  }
  if (session.doc !== was) return false; // (another document opened meanwhile)
  // In place: the same file and identity, its history starting again (an undo cannot cross the change).
  // The caret stays on the element it was in (its id carries over), and the window stays there with it.
  const at = editor.blocks[editor.caret.b], atId = at && at.id, atO = editor.caret.o;
  const next = convertDocument({ ...session.doc, blocks: editor.blocks }, mode);
  Object.assign(session.doc, next);
  useSheet(sheetOf(session.doc));
  editor.reset(session.doc.blocks);
  session.touch();
  const i = atId ? session.doc.blocks.findIndex((b) => b.id === atId) : -1;
  onDocLoaded(session, { at: i >= 0 ? pos(i, Math.min(atO, session.doc.blocks[i].text.length)) : pos(0, 0) });
  return true;
}

/** Change the prose settings (Format menu): a preset, the page, the type, within what the preset allows. */
const proseNow = () => proseSettings(session.doc.settings.prose);
function setProse(patch) {
  if (!isProse()) return;
  const was = proseNow();
  const next = patch.preset ? switchPreset(was, patch.preset) : proseSettings({ ...was, ...patch });
  if (JSON.stringify(next) === JSON.stringify(was)) return;
  session.doc.settings.prose = next;
  session.touch();
  applySheet();
  input.focus();
}

// ---- the Tab cycle ---------------------------------------------------------------------------
//
// The element types Tab steps through are outlined in the toolbar: one box around each run of
// neighbouring types kept. Ctrl+click (⌘-click) takes a type in or out; dragging either end of
// a box takes in or leaves out the types it passes over. All of them by default; at least one.

const tabTypesEl = dlg.h('div', { id: 'tabcycle', 'aria-hidden': 'true' });
$('eltypes').appendChild(tabTypesEl);
const typeButtons = () => [...$('eltypes').querySelectorAll('.tb')];
let tabDrag = null;

// The element buttons, for a screenplay's elements or prose's (rebuilt when the document changes mode).
function buildTypeButtons() {
  for (const b of typeButtons()) b.remove();
  for (let i = tips.length - 1; i >= 0; i--) if (tips[i].el.dataset && tips[i].el.dataset.t) tips.splice(i, 1);
  for (const [i, t] of typesOf().entries()) {
    const [short, more = ''] = typeName(t).split('|');
    const b = dlg.h('button', { class: 'tb', 'data-t': t }, short, ...(more ? [dlg.h('span', { class: 'more' }, more)] : []), dlg.h('sup', {}, String(i + 1)));
    tip(b, TYPE_LABEL[t], slotOf(t), MAC ? ' · ⌘-click: in or out of the Tab cycle' : ' · Ctrl+click: in or out of the Tab cycle');
    b.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (e.button !== 0) return;
      if (e.ctrlKey || e.metaKey) toggleTabType(t); else cmd.run(slotOf(t));
    });
    $('eltypes').insertBefore(b, tabTypesEl);
  }
  renderTips();
}

// The types Tab steps through, a screenplay's and prose's each kept apart.
const tabList = () => (isProse() ? editor.proseTabTypes : editor.tabTypes) || typesOf();
function setTabTypes(list, save = true) {
  const T = typesOf();
  const keep = T.filter((t) => list.includes(t));
  if (!keep.length) return;
  const v = keep.length === T.length ? null : keep;
  if (isProse()) editor.proseTabTypes = v; else editor.tabTypes = v;
  renderTabTypes();
  if (save) api.invoke('settings:set', isProse() ? { proseTabTypes: v } : { tabTypes: v });
}
function toggleTabType(t) {
  const cur = tabList();
  setTabTypes(cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]);
}
function renderTabTypes() {
  const keep = tabList();
  const btns = typeButtons();
  tabTypesEl.classList.toggle('some', keep.length < typesOf().length);
  if (!$('eltypes').offsetWidth) { for (const b of btns) b.classList.toggle('cyc', keep.includes(b.dataset.t)); return; } // (hidden: nothing to measure, and it is fitted when it shows)
  const runs = [];
  btns.forEach((b, i) => {
    b.classList.toggle('cyc', keep.includes(b.dataset.t));
    if (!keep.includes(b.dataset.t)) return;
    const last = runs[runs.length - 1];
    if (last && last[1] === i - 1) last[1] = i; else runs.push([i, i]);
  });
  // Each button is a whole number of pixels wide, so every edge (a fill's, a box's) falls on a pixel
  // and none is drawn soft or a part of a pixel off. Each box is exactly its buttons' edges, its line
  // drawn inwards (style.css .cyc-box), so it never stands outside them.
  for (const b of btns) b.style.width = '';
  const ws = btns.map((b) => Math.ceil(b.getBoundingClientRect().width - 0.01));
  btns.forEach((b, i) => { b.style.width = ws[i] + 'px'; });
  const x0 = $('eltypes').getBoundingClientRect().left;
  tabTypesEl.replaceChildren(...runs.map(([a, z]) => {
    const l = Math.round(btns[a].getBoundingClientRect().left - x0), r = Math.round(btns[z].getBoundingClientRect().right - x0);
    const box = dlg.h('div', { class: 'cyc-box' + (tabDrag ? ' drag' : ''), style: `left:${l}px;width:${r - l}px` },
      dlg.h('i', { class: 'cyc-h l', 'data-a': a, 'data-z': z }), dlg.h('i', { class: 'cyc-h r', 'data-a': a, 'data-z': z }));
    box.title = 'Tab steps through the outlined elements. Drag an end to take more in or leave some out.';
    return box;
  }));
}
tabTypesEl.addEventListener('mousedown', (e) => {
  const h = e.target.closest('.cyc-h');
  if (!h || e.button !== 0) return;
  e.preventDefault();
  const a = +h.dataset.a, z = +h.dataset.z, left = h.classList.contains('l');
  const start = tabList(), T = typesOf();
  const outside = start.filter((t) => { const i = T.indexOf(t); return i < a || i > z; });
  tabDrag = { a, z, left };
  document.body.classList.add('cyc-dragging');
  const at = (x) => {
    // The type under the pointer, or the nearest one at either end.
    const btns = typeButtons();
    let best = 0, dist = Infinity;
    btns.forEach((b, i) => { const r = b.getBoundingClientRect(); const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0; if (d < dist) { dist = d; best = i; } });
    return best;
  };
  const move = (ev) => {
    if (!(ev.buttons & 1)) return up(); // (let go where no mouseup reached us)
    const i = at(ev.clientX);
    const [na, nz] = left ? [Math.min(i, z), z] : [a, Math.max(i, a)];
    setTabTypes([...outside, ...T.slice(na, nz + 1)], false);
  };
  const up = () => {
    removeEventListener('mousemove', move, true);
    removeEventListener('mouseup', up, true);
    removeEventListener('blur', up);
    tabDrag = null;
    document.body.classList.remove('cyc-dragging');
    setTabTypes(tabList());
  };
  addEventListener('mousemove', move, true);
  addEventListener('mouseup', up, true);
  addEventListener('blur', up); // (Alt+Tab mid-drag: no mouseup comes)
});
for (const c of HIGHLIGHT_COLORS) {
  const b = dlg.h('button', { class: 'tb sq', html: swatch(c) });
  tip(b, `Highlight ${c}`, 'hl-' + c);
  b.addEventListener('mousedown', (e) => { e.preventDefault(); cmd.run('hl-' + c); });
  $('hlbar').appendChild(b);
}
{
  const b = dlg.h('button', { class: 'tb sq', html: swatch('none') });
  tip(b, 'Remove highlight', 'hl-none');
  b.addEventListener('mousedown', (e) => { e.preventDefault(); cmd.run('hl-none'); });
  $('hlbar').appendChild(b);
}
for (const s of STYLE_CMDS) {
  const b = dlg.h('button', { class: 'tb sq st', 'data-s': s.k, html: styleIcon(s.k) });
  tip(b, s.label, 'style-' + s.k);
  b.addEventListener('mousedown', (e) => { e.preventDefault(); cmd.run('style-' + s.k); });
  $('stbar').appendChild(b);
}
{ // Clear Formatting: a T struck through, in the same type and size as the four styles beside it
  const b = dlg.h('button', { class: 'tb sq st', id: 'btn-unstyle', html: styleIcon('clear') });
  tip(b, 'Clear formatting', 'style-clear');
  b.addEventListener('mousedown', (e) => { e.preventDefault(); cmd.run('style-clear'); });
  $('stbar').appendChild(b);
}
const alignBtn = dlg.h('button', { class: 'tb mbtn', id: 'btn-align', title: 'Alignment', 'aria-haspopup': 'menu', html: alignIcon('left') + DROP });
alignBtn.addEventListener('mousedown', (e) => { e.preventDefault(); cmd.popup(alignBtn, ALIGN_CMDS.map((x) => 'align-' + x.a)); });
$('albar').appendChild(alignBtn);
// Spelling: its switch, Suggestions, Auto and the dictionaries installed, in a small menu.
const spellBtn = dlg.h('button', { class: 'tb mbtn', id: 'btn-spell', title: 'Spelling', 'aria-haspopup': 'menu', html: '<span>SPELL<span class="more">ING</span></span>' + DROP });
spellBtn.addEventListener('mousedown', (e) => { e.preventDefault(); cmd.popup(spellBtn, () => spelling.menuItems()); });
$('btn-comment').after(dlg.h('div', { class: 'sep' }), spellBtn);
// On a narrow window the toolbar tightens a step at a time, only as far as it must for every button,
// NOTES at the right end too, to stay in the window: closer buttons, then without the element
// shortcuts' small numbers, then closer still, twice, then CHAR, DIAL and SPELL, and at the narrowest closer again. (Hidden, it is fitted again when shown.)
const TIGHT = ['tight-1', 'tight-2', 'tight-3', 'tight-4', 'tight-5', 'tight-6'];
function fitToolbar() {
  const bar = $('elbar'), end = $('elright');
  const fits = () => end.getBoundingClientRect().right <= bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight) + 0.5;
  bar.classList.remove(...TIGHT);
  for (const b of typeButtons()) b.style.width = ''; // (their whole-pixel widths of the last fit: each step measured afresh)
  for (const t of TIGHT) { if (fits()) break; bar.classList.add(t); }
  renderTabTypes(); // (the Tab-cycle boxes on the buttons' new edges)
}
addEventListener('resize', fitToolbar);
document.fonts.ready.then(fitToolbar);
fitToolbar();
function renderSpelling() {
  const o = spelling.opts, lang = spelling.lang;
  spellBtn.classList.toggle('off', !o.on || !spelling.ready);
  spellBtn.classList.toggle('need', spelling.missing); // a small "!": on, with nothing to check with
  spellBtn.classList.toggle('busy', !!spelling.installing);
  spellBtn.title = spelling.installing ? `Spelling: downloading the ${spelling.installing} dictionary…`
    : spelling.missing ? 'Spelling can’t check anything: there is no dictionary on this computer. Click here and choose Add a Language to download one.'
    : !spelling.list.length ? 'Spelling: off (no dictionary on this computer; Add a Language downloads one)'
    : !o.on ? 'Spelling: off' : `Spelling: ${lang ? lang.label : 'no dictionary'}${o.suggest ? '' : ', no suggestions'}${o.auto ? ', corrects as you type' : ''}`;
}
tip($('btn-comment'), 'Comment on selection', 'note-add');
tip($('btn-rev'), 'Revise with Claude', 'revise-next', ' next suggestion');
tip($('btn-scenes'), 'Scene navigator', 'panel-scenes');
tip($('btn-notes'), 'Comments', 'panel-notes');
tip($('th-light'), 'Light mode', 'theme-toggle', ' toggles');
tip($('th-dark'), 'Dark mode', 'theme-toggle', ' toggles');
tip($('zoom-out'), 'Zoom out', 'zoom-out');
tip($('zoom-val'), 'Reset zoom', 'zoom-reset');
tip($('zoom-in'), 'Zoom in', 'zoom-in');
const tbClick = (id, c) => $(id).addEventListener('mousedown', (e) => { e.preventDefault(); cmd.run(c); });
tbClick('btn-comment', 'note-add');
tbClick('btn-scenes', 'panel-scenes');
tbClick('btn-notes', 'panel-notes');
tbClick('btn-rev', 'revise-panel');
tip($('btn-title'), 'Show or hide the title page', 'title-toggle');
tbClick('btn-title', 'title-toggle');
const renderTitleBtn = () => { $('btn-title').classList.toggle('on', view.showTitle); $('btn-title').setAttribute('aria-pressed', String(view.showTitle)); };
renderTitleBtn();
// The title page slides in or away (view.setTitle()); the choice is kept.
function setTitlePage(on) {
  if (on === view.showTitle) return;
  if (!on && document.activeElement?.closest('.title-page')) input.focus(); // (the script takes the keyboard back)
  view.setTitle(on);
  api.invoke('settings:set', { showTitlePage: on });
  renderTitleBtn();
}

// The side panels widen by dragging their inner edge (up to twice their usual width); the lock beside
// REVISE keeps them as they are. Their widths are kept, and the page re-centres as they change.
function renderLock() {
  const on = !!settings.panelsLocked, b = $('btn-lock');
  b.innerHTML = lockIcon(on);
  b.classList.toggle('locked', on);
  b.setAttribute('aria-pressed', String(on));
  b.title = on ? 'Side panel sizes locked (click to unlock)' : 'Lock the side panel sizes (drag a panel\'s edge to widen it)';
  b.setAttribute('aria-label', on ? 'Unlock side panel sizes' : 'Lock side panel sizes');
}
$('btn-lock').addEventListener('mousedown', (e) => e.preventDefault()); // the script keeps the keyboard
$('btn-lock').addEventListener('click', async () => { settings = await api.invoke('settings:set', { panelsLocked: !settings.panelsLocked }); renderLock(); });
renderLock();
for (const [id, edge, base] of [['left', 'right', 260], ['right', 'left', 300], ['rev', 'left', 360]]) {
  const r = resizable($(id), {
    edge, base, locked: () => !!settings.panelsLocked,
    onDone: (w) => { api.invoke('settings:set', { panelWidths: { [id]: Math.round(w) } }).then((s) => { settings = s; }); },
  });
  const w = settings.panelWidths?.[id];
  if (w) r.set(w);
}
tbClick('th-light', 'theme-light');
tbClick('th-dark', 'theme-dark');
tbClick('th-auto', 'theme-auto');
$('th-auto').addEventListener('contextmenu', (e) => { e.preventDefault(); editSchedule(); });
tbClick('zoom-in', 'zoom-in');
tbClick('zoom-out', 'zoom-out');
tbClick('zoom-val', 'zoom-reset');
$('st-goal').addEventListener('click', () => cmd.run('stats'));
$('docdot').addEventListener('click', () => { if (session.status === 'conflict' || session.status === 'error') cmd.run('save'); });
$('doctitle').addEventListener('dblclick', () => (session.path ? renameInPlace() : cmd.run('save-as')));

// Rename in place: the title becomes a field. Enter (or clicking away) renames the file on disk,
// its backups and its place in Open Recent; Escape leaves it as it was.
function renameInPlace() {
  const t = $('doctitle');
  if (!session.path || t.isContentEditable) return;
  const was = session.name;
  t.textContent = was;
  t.contentEditable = 'plaintext-only';
  t.classList.add('editing');
  t.focus();
  getSelection().selectAllChildren(t);
  let done = false;
  const finish = async (keep) => {
    if (done) return;
    done = true;
    $('top').classList.remove('renaming');
    t.removeEventListener('keydown', onKey);
    t.removeEventListener('blur', onBlur);
    removeEventListener('mousedown', onDown, true);
    t.contentEditable = 'false';
    t.classList.remove('editing');
    getSelection().removeAllRanges();
    const name = t.textContent.replace(/\s+/g, ' ').trim();
    renderTitle();
    input.focus();
    if (!keep || !name || name === was) return;
    t.textContent = name; // shown at once; the disk catches up
    const doc = session.doc, from = session.path; // (another screenplay opened meanwhile is left alone)
    await session.flushAll();
    if (session.doc !== doc || session.path !== from) return renderTitle();
    // (no save meanwhile: it would write the old name back beside the renamed file)
    const r = await session.holdWrites(async () => {
      const r = await api.invoke('doc:rename', { path: from, name, backupDir: doc.settings.backup.dir });
      if (r.ok && session.doc === doc && session.path === from) session.path = r.path;
      return r;
    });
    if (!r.ok) { renderTitle(); return dlg.alertBox('RENAME FAILED', r.error); }
    renderTitle(); session.emit();
  };
  const onKey = (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  };
  const onBlur = () => finish(true);
  // Any click outside ends it, the menus and toolbar too: they keep the focus where it is, so the
  // title would never blur. The title bar stops dragging the window meanwhile, or a click on it
  // would never reach the page.
  const onDown = (e) => {
    if (t.contains(e.target)) return;
    if (e.target.closest('#top')) e.preventDefault(); // the bar takes no focus: typing goes on in the script
    finish(true);
  };
  $('top').classList.add('renaming');
  t.addEventListener('keydown', onKey);
  t.addEventListener('blur', onBlur);
  addEventListener('mousedown', onDown, true);
  fitTitle();
}
$('brand').addEventListener('click', () => cmd.run('changelog'));
// The title is centred on the window; it gets equal room on both sides, up to wherever the menus
// (or the window controls) begin; a long title is shortened with an ellipsis. Only in a window so
// narrow that hardly any centred room is left does it use the space between them instead.
function fitTitle() {
  const menus = $('menubar').getBoundingClientRect().right, controls = $('drag').offsetWidth;
  const top = $('top');
  top.style.setProperty('--title-side', Math.max(menus, controls) + 16 + 'px');
  top.style.setProperty('--title-left', menus + 16 + 'px');
  top.style.setProperty('--title-right', controls + 16 + 'px');
  const need = $('doctitle').scrollWidth + 15; // + the saved/unsaved square
  const centred = window.innerWidth - 2 * (Math.max(menus, controls) + 16);
  top.classList.toggle('narrow', centred < 160 && need > centred);
}
new ResizeObserver(fitTitle).observe($('menubar'));
window.addEventListener('resize', fitTitle);
fitTitle();

// Immediate pressed state for every control, independent of what the command does.
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest && e.target.closest('.tb, .mb, .btn');
  if (!b || e.button !== 0) return;
  b.classList.add('pressed');
  const up = () => { b.classList.remove('pressed'); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); };
  addEventListener('pointerup', up, true);
  addEventListener('pointercancel', up, true);
}, true);

// ---- document operations ----------------------------------------------------------------

function hasContent() {
  return editor.blocks.length > 1 || editor.blocks[0].text !== '' || Object.values(session.doc.titlePage).some((v, i) => v && i !== 1);
}

/** Make the current document safe to leave. Returns false if the user cancelled. */
async function releaseCurrent() {
  if (!session.doc) return true;
  keepPlace(true);
  const ok = await session.flushAll();
  if (ok || !session.dirty) return true;
  if (!session.path) {
    if (!hasContent()) { api.invoke('recovery:clear', session.doc.meta.id); return true; }
    const v = await dlg.choose('UNSAVED SCREENPLAY', 'This screenplay has never been saved. Save it before continuing?', [
      { label: 'Cancel', value: null }, { label: "Don't save", value: 'discard' }, { label: 'Save…', value: 'save', primary: true },
    ]);
    if (!v) return false;
    if (v === 'discard') { await api.invoke('recovery:clear', session.doc.meta.id); return true; }
    return saveUntitled();
  }
  // Saved document whose write failed: the recovery copy holds the edits.
  const v = await dlg.choose('SAVE FAILED', `The latest changes could not be written to ${session.path}. They are kept in a recovery copy and will be offered next time STET starts.`, [
    { label: 'Cancel', value: null }, { label: 'Continue', value: true, primary: true },
  ]);
  return !!v;
}

/** The new file a setup window chose (`cfg`: its folder and name), or null when a file is there already:
 *  then the writer is told (`hint`: what to do instead) and chooses again. A new file never replaces one. */
async function newTarget(cfg, hint = 'Choose another name or folder.') {
  const file = await api.invoke('path:join', cfg.dir, cfg.name + '.stet');
  if (!(await api.invoke('doc:exists', file))) return file;
  await dlg.alertBox('FILE EXISTS', `${file} already exists. ${hint}`);
  return null;
}

async function saveUntitled() {
  const dir = await api.invoke('path:default-dir');
  const cfg = await dialogs.setupDialog({ title: isProse() ? 'SAVE DOCUMENT' : 'SAVE SCREENPLAY', name: (session.doc.titlePage.title || (isProse() ? 'Untitled' : 'Untitled Screenplay')).trim(), dir, backup: session.doc.settings.backup, allowUntitled: false });
  if (!cfg) return false;
  const file = await newTarget(cfg, 'Choose another name or folder — STET never overwrites an existing screenplay from this dialog.');
  if (!file) return false;
  session.doc.settings.backup = cfg.backup;
  const r = await session.saveTo(file);
  if (!r.ok) { await dlg.alertBox('SAVE FAILED', 'The screenplay could not be saved.', r.error); return false; }
  await session.clearRecovery();
  return true;
}

async function save() {
  if (!session.path) return saveUntitled();
  if (session.status === 'conflict') {
    const v = await dlg.choose('FILE CHANGED ON DISK', `${session.path} was modified by another program after STET opened it.`, [
      { label: 'Cancel', value: null }, { label: 'Save as copy…', value: 'as' }, { label: 'Overwrite', value: 'force', primary: true },
    ]);
    if (v === 'as') return saveAs();
    if (v !== 'force') return false;
    const r = await session.writeFile({ force: true });
    return r.ok;
  }
  const r = await session.writeFile();
  if (!r.ok && !r.conflict) await dlg.alertBox('SAVE FAILED', 'The screenplay could not be saved. Your work is kept in a recovery copy; STET will keep retrying.', r.error);
  if (r.conflict) return save();
  return r.ok;
}

async function saveAs() {
  const file = await api.invoke('doc:save-dialog', { name: session.name, dir: null });
  if (!file) return false;
  if (file === session.path) return save();
  const oldId = session.doc.meta.id;
  session.doc.meta.id = uuid(); // a copy is a new document (own recovery & statistics)
  const r = await session.saveTo(file, { force: true });
  if (!r.ok) { session.doc.meta.id = oldId; await dlg.alertBox('SAVE FAILED', 'The copy could not be saved.', r.error); return false; }
  api.invoke('recovery:clear', oldId);
  writing.describe(session.doc.meta.id, { title: session.name, path: session.path, from: oldId });
  renderTitle();
  return true;
}

/** Opens a screenplay; true once it is open. `quiet`: a file that can't be read is skipped without a word. */
/** Open a screenplay. `quiet`: no message if it can't be read. `onlyOver`: only in place of that
 *  document, untouched (the reopening on launch gives way to anything the writer does meanwhile). */
const BUSY = new Set(['EBUSY', 'EPERM', 'EACCES', 'EAGAIN', 'EIO', 'UNKNOWN']);

/**
 * On launch: the last screenplay edited, else the newest in Open Recent that still opens. A drive
 * that has to spin up can take seconds, longer than the window waits to show itself, so until it is
 * in, typing waits (a word typed into the blank page would otherwise call the reopening off), with a
 * notice once it takes long. After half a minute the blank page is the writer's again.
 */
async function reopenLast(blank) {
  const order = launchOrder(settings.recent, settings.lastEdited);
  if (!order.length) return false;
  const name = (settings.recent || []).find((r) => r.path === order[0])?.name || 'your screenplay';
  input.hold(true);
  let told = false;
  const tell = setTimeout(() => { told = true; toast(`Opening “${name}”…`, 30000); }, 1500);
  const release = setTimeout(() => input.hold(false), 30000);
  try {
    for (const p of order) if (session.doc !== blank || await openPath(p, { quiet: true, onlyOver: blank })) break;
  } finally {
    clearTimeout(tell); clearTimeout(release);
    input.hold(false);
  }
  const opened = session.doc !== blank;
  if (told) toast(opened ? `Opened “${(session.path || '').split(/[\\/]/).pop().replace(/\.stet$/i, '') || name}”` : `“${name}” could not be opened. Open Recent has the others.`, 2500);
  return opened;
}

async function openPath(file, { quiet = false, onlyOver = null } = {}) {
  const movedOn = () => onlyOver && (session.doc !== onlyOver || session.dirty);
  if (/\.fdx$/i.test(file)) return importFdx(file);
  if (/\.docx$/i.test(file)) return importDocx(file);
  if (onlyOver ? movedOn() : !(await releaseCurrent())) return false; // (in place of an untouched document there is nothing to release)
  let r = await Session.readFile(file);
  // A file another program holds for a moment (a backup or sync tool, an antivirus scan): tried again.
  for (let i = 0; i < 3 && !r.ok && BUSY.has(r.code) && !movedOn(); i++) {
    await new Promise((ok) => setTimeout(ok, 300 * (i + 1)));
    r = await Session.readFile(file);
  }
  if (movedOn()) return false;
  if (!r.ok) {
    if (quiet) return false;
    const v = await dlg.choose('CANNOT OPEN', `${file}\n\n${r.error}`, [{ label: 'Close', value: null }, { label: 'Look for backups…', value: 'backups', primary: true }]);
    if (v === 'backups') await restoreFromBackups({ path: file, id: '', dir: null }, true);
    return false;
  }
  if (r.migratedFrom) {
    // Keep the pre-migration original before anything rewrites it.
    await api.invoke('backup:create', { path: file, id: r.doc.meta.id, dir: r.doc.settings.backup.dir, json: r.raw });
  }
  // Unsaved changes to this very script from a session that crashed?
  const pending = (await api.invoke('recovery:list')).find((x) => x.id === r.doc.meta.id);
  if (pending) {
    const v = await dlg.choose('UNSAVED CHANGES FOUND', `"${pending.name}" has changes from ${new Date(pending.time).toLocaleString()} that never reached the file. Restore them? (The file on disk is backed up first.)`, [
      { label: 'Discard them', value: 'discard' }, { label: 'Restore', value: 'restore', primary: true },
    ]);
    if (v === 'restore') {
      const rec = await Session.readFile(pending.file, 'recovery:read');
      if (rec.ok) {
        await api.invoke('backup:create', { path: file, id: r.doc.meta.id, dir: r.doc.settings.backup.dir, json: r.raw });
        session.load(rec.doc, file, { dirty: true });
        return true;
      }
    } else if (v === 'discard') {
      await api.invoke('recovery:clear', pending.id);
    }
  }
  if (movedOn()) return false;
  session.load(r.doc, file);
  if (r.warnings.length) dlg.alertBox('OPENED WITH WARNINGS', 'The document was opened, but some parts needed repair:', [...new Set(r.warnings)].join('\n'));
  return true;
}

async function newDoc() {
  if (!(await releaseCurrent())) return;
  let prev = null; // what the writer chose, kept when a name is taken and the window comes back
  for (;;) {
    const dir = prev ? prev.dir : await api.invoke('path:default-dir');
    const cfg = await dialogs.setupDialog({
      title: 'NEW', dir, backup: prev ? prev.backup : newDocument().settings.backup,
      kind: prev ? prev.mode : isProse() ? 'prose' : 'script', preset: prev ? prev.preset : isProse() ? proseNow().preset : 'novel',
      ...(prev ? { name: prev.name, keepName: true } : {}),
    });
    if (!cfg) return;
    const untitled = /^Untitled( Screenplay| Novel| Manuscript| Essay| Document)?$/.test(cfg.name);
    const doc = cfg.mode === 'prose'
      ? newDocument(untitled ? '' : cfg.name, 'prose', { preset: cfg.preset })
      : newDocument(untitled ? '' : cfg.name.toUpperCase());
    doc.settings.backup = cfg.backup;
    if (cfg.untitled) { session.load(doc, null); return; }
    const file = await newTarget(cfg, 'Choose another name or folder, or open it with Ctrl+O.');
    // (back to the window with everything as chosen, rather than an untitled document the writer didn't ask for)
    if (!file) { prev = cfg; continue; }
    session.load(doc, null);
    const r = await session.saveTo(file);
    if (!r.ok) dlg.alertBox('COULD NOT CREATE FILE', 'The document is open but not saved yet.', r.error);
    return;
  }
}

/** File > Import Final Draft: converts an .fdx into a new screenplay, saved where the writer says, with its backups. */
async function importFdx(file = null) {
  const r = await api.invoke('doc:import-fdx', file);
  if (!r) return false;
  let fd;
  try {
    if (!r.ok) throw new Error(r.error);
    fd = parseFdx(r.xml);
  } catch (e) {
    await dlg.alertBox('CANNOT IMPORT', `${r.file}\n\n${e.message}`);
    return false;
  }
  if (!(await releaseCurrent())) return false;
  let dir = await api.invoke('path:default-dir');
  let name = r.name;
  const doc = newDocument();
  for (;;) {
    const cfg = await dialogs.setupDialog({ title: 'IMPORT FINAL DRAFT', name, dir, backup: doc.settings.backup, allowUntitled: false, ok: 'Import' });
    if (!cfg) return false;
    ({ name, dir } = cfg);
    doc.settings.backup = cfg.backup;
    const target = await newTarget(cfg);
    if (!target) continue;
    doc.blocks = fd.blocks;
    doc.titlePage = fd.titlePage;
    if (!doc.titlePage.title) doc.titlePage.title = cfg.name.toUpperCase();
    doc.cast = fd.cast;
    session.load(doc, null);
    const w = await session.saveTo(target);
    if (!w.ok) { await dlg.alertBox('COULD NOT CREATE FILE', 'The screenplay is imported and open but not saved yet.', w.error); return true; }
    if (fd.warnings.length) dlg.alertBox('IMPORTED WITH CHANGES', 'The screenplay was imported. STET has no place for some parts of it:', fd.warnings.join('\n'));
    return true;
  }
}

/**
 * File > Import Word Document: a .docx as a new document of its own, saved where the writer says. Prose
 * by default, in the preset of the prose open now (else a novel), its chapters, title and the rest found
 * by core/docx.js; turned into a screenplay if the writer chooses Script. The Word file is never changed.
 */
async function importDocx(file = null) {
  const r = await api.invoke('doc:import-docx', file);
  if (!r) return false;
  let wd;
  try {
    if (!r.ok) throw new Error(r.error);
    wd = parseDocx(r.parts);
  } catch (e) {
    await dlg.alertBox('CANNOT IMPORT', `${r.file}\n\n${e.message}`);
    return false;
  }
  if (!(await releaseCurrent())) return false;
  let dir = await api.invoke('path:default-dir');
  let name = r.name, kind = 'prose', preset = isProse() ? proseNow().preset : 'novel';
  let backup = newDocument().settings.backup;
  for (;;) {
    const cfg = await dialogs.setupDialog({ title: 'IMPORT WORD DOCUMENT', name, dir, backup, allowUntitled: false, ok: 'Import', kind, preset, keepName: true });
    if (!cfg) return false;
    ({ name, dir, backup } = cfg);
    kind = cfg.mode; preset = cfg.preset;
    const target = await newTarget(cfg);
    if (!target) continue;
    let doc = newDocument('', 'prose', { preset });
    doc.settings.backup = cfg.backup;
    doc.blocks = wd.blocks;
    doc.comments = wd.comments;
    for (const [k, v] of Object.entries(wd.titlePage)) if (v && k !== 'credit') doc.titlePage[k] = v;
    if (!doc.titlePage.title) doc.titlePage.title = cfg.name;
    if (kind === 'script') { doc = convertDocument(doc, 'script'); doc.titlePage.title = doc.titlePage.title.toUpperCase(); }
    session.load(doc, null);
    const w = await session.saveTo(target);
    if (!w.ok) { await dlg.alertBox('COULD NOT CREATE FILE', 'The document is imported and open but not saved yet.', w.error); return true; }
    const n = wd.chapters, what = kind === 'script' ? 'scene' : 'chapter';
    const found = n ? `${n} ${what}${n > 1 ? 's' : ''} found` : `no ${what}s found, the text came in as it is`;
    if (wd.warnings.length) dlg.alertBox('IMPORTED', `“${cfg.name}” is imported: ${found}. Some parts came in differently:`, wd.warnings.join('\n'));
    else toast(`Imported “${cfg.name}”: ${found}.`, 4000);
    return true;
  }
}

/** File > Restore Backup: the open screenplay's backups (or, `asNew`, those of one that can't be opened).
 *  A backup chosen comes back as a new screenplay of its own, named after the one it came from and when
 *  it was made, saved by default in the same folder (with its own backups beside it): the one open now is
 *  left as it is, never replaced. */
async function restoreFromBackups(ref, asNew = false) {
  const name = asNew ? (ref.path || 'Untitled').split(/[\\/]/).pop().replace(/\.stet$/i, '') : session.name;
  const v = await dialogs.backupsDialog(ref, asNew ? (ref.path || 'untitled').split(/[\\/]/).pop() : session.name, {
    words: asNew ? null : editor.words,
    readWords: async (file) => { const r = await Session.readFile(file, 'backup:read'); return r.ok ? documentWords(r.doc.blocks) : null; },
    backupNow: () => (asNew ? Promise.resolve({ ok: false, error: 'This screenplay is not open.' }) : session.maybeBackup(true)),
    remove: (file) => api.invoke('backup:delete', { ref, file }),
    reveal: () => api.invoke('backup:reveal', ref),
  });
  if (!v || !v.file) return;
  const r = await Session.readFile(v.file, 'backup:read');
  if (!r.ok) { dlg.alertBox('BACKUP DAMAGED', 'This backup cannot be read. Try an older one.', r.error); return; }
  if (!asNew && !(await releaseCurrent())) return;
  let dir = ref.path ? ref.path.replace(/[\\/][^\\/]*$/, '') : await api.invoke('path:default-dir');
  let as = restoredName(name, v.time);
  const doc = r.doc;
  for (;;) {
    const cfg = await dialogs.setupDialog({ title: 'RESTORE AS NEW SCREENPLAY', name: as, dir, backup: doc.settings.backup, allowUntitled: false, ok: 'Restore' });
    if (!cfg) return;
    ({ name: as, dir } = cfg);
    const target = await newTarget(cfg, 'Choose another name or folder: a restored backup never replaces a screenplay.');
    if (!target) continue;
    doc.meta.id = uuid(); // (a screenplay of its own: its own recovery, statistics and backups)
    doc.settings.backup = cfg.backup;
    session.load(doc, null);
    const w = await session.saveTo(target);
    if (!w.ok) dlg.alertBox('COULD NOT CREATE FILE', 'The backup is open as a new screenplay but not saved yet.', w.error);
    return;
  }
}

async function checkRecovery(auto = true) {
  const items = await api.invoke('recovery:list');
  const live = session.doc ? items.filter((i) => i.id !== session.doc.meta.id) : items;
  if (!live.length) { if (!auto) dlg.alertBox('RECOVERY', 'There is no unsaved work to recover.'); return false; }
  const { action, item } = await dialogs.recoveryDialog(live);
  if (action === 'discard') {
    if (await dlg.confirm('DISCARD RECOVERED WORK', `Permanently discard the unsaved changes to "${item.name}"?`, 'Discard')) await api.invoke('recovery:clear', item.id);
    return false;
  }
  if (action !== 'restore') return false;
  const r = await Session.readFile(item.file, 'recovery:read');
  if (!r.ok) { dlg.alertBox('RECOVERY FAILED', 'The recovery copy could not be read.', r.error); return false; }
  // (File > Recover Unsaved Work with a screenplay open: it is saved first, as when opening another)
  if (!(await releaseCurrent())) return false;
  if (item.path && (await api.invoke('doc:exists', item.path))) {
    // Back up what is on disk before the recovered text replaces it.
    const disk = await api.invoke('doc:read', item.path);
    if (disk.ok) await api.invoke('backup:create', { path: item.path, id: r.doc.meta.id, dir: r.doc.settings.backup.dir, json: disk.json });
  }
  session.load(r.doc, item.path || null, { dirty: true });
  return true;
}

// ---- notes ----------------------------------------------------------------------------------

function openNote(id, focusText = false) {
  showPanel('notes', true);
  notes.refresh(true);
  requestAnimationFrame(() => notes.select(id, false, focusText));
}

// The note +NOTE made last, and the selection and script it was made for: pressed again before
// either changes, +NOTE goes back to that note instead of making a second one.
let lastNote = null;
function addNote() {
  const [s, e] = editor.ordered(), at = `${s.b}:${s.o}-${e.b}:${e.o}`;
  if (lastNote && lastNote.at === at && lastNote.rev === editor.rev && editor.commentAnchors().some((a) => a.id === lastNote.id)) { openNote(lastNote.id, true); return; }
  const id = uuid().slice(0, 8);
  const now = new Date().toISOString();
  session.doc.comments[id] = { text: '', created: now, modified: now };
  if (!editor.attachComment(id)) { delete session.doc.comments[id]; return; }
  lastNote = { id, at, rev: editor.rev };
  showPanel('notes', true);
  notes.lastKey = '';
  notes.render();
  notes.select(id, false, true);
}

function stepNote(dir) {
  const a = notes.step(dir);
  if (!a) return;
  jump(pos(a.b, a.s), true, null, 'key');
  view.activeComment = a.id;
  if (notes.visible) notes.select(a.id);
  view.invalidate();
}

function showPanel(which, on, keep = !focus.on) { // (what focus mode opens or closes is not remembered)
  const host = which === 'scenes' ? $('left') : $('right');
  const want = on ?? !isOpen(host);
  setPanel(host, want);
  $(which === 'scenes' ? 'btn-scenes' : 'btn-notes').classList.toggle('on', want);
  if (keep) api.invoke('settings:set', { panels: { [which]: want } });
  // The view's ResizeObserver re-centres and repaints only what moved; no full teardown.
  view.layoutDirty = true;
  view.schedule();
  if (want) (which === 'scenes' ? scenes : notes).refresh(true);
}

// Scenes are reached with the same glide as suggestions and notes, their heading at the top of the view.
const jumpScene = (b) => jump(pos(b, 0), false, null, 'top');
// The toolbar (View > Hide Toolbar) slides up out of the way, and back; the choice is kept.
function showToolbar(on) {
  setPanel($('elbar'), on);
  if (on) fitToolbar();
  view.layoutDirty = true;
  view.schedule();
  api.invoke('settings:set', { toolbar: on });
}

// Focus mode: full screen, the page alone (ui/focus.js).
const focus = new FocusMode({
  api,
  panels: [
    { key: 'rev', label: 'REVISE', title: 'Revise with Claude', isOpen: () => revision.visible, set: (on) => revision.show(on) },
    { key: 'scenes', label: 'SCENES', title: 'Scene navigator', isOpen: () => isOpen($('left')), set: (on) => showPanel('scenes', on) },
    { key: 'notes', label: 'NOTES', title: 'Comments', isOpen: () => isOpen($('right')), set: (on) => showPanel('notes', on) },
  ],
  fit: fitToolbar,
  onChange: () => { view.layoutDirty = true; view.schedule(); fitTitle(); dino.place(); input.focus(); },
});

editor.onTab = () => focus.showElement();

function sceneStep(dir) {
  const s = editor.scenes();
  const c = editor.caret.b;
  const t = dir > 0 ? s.find((x) => x.b > c) : [...s].reverse().find((x) => x.b < c);
  if (t) jumpScene(t.b);
}

// ---- export / print ----------------------------------------------------------------------------

let lastPrintOpts = { titlePage: true, highlights: false, comments: false, range: '' };
async function preview() {
  const snapshot = { ...session.doc, blocks: editor.blocks };
  const v = await dialogs.previewDialog(snapshot, lastPrintOpts);
  if (!v) return;
  lastPrintOpts = v.options;
  if (v.action === 'pdf') return exportPdf(v.options);
  const { pages } = buildPrintPages(snapshot, v.options);
  const r = await api.invoke('print:html', { html: printHTML(pages, session.name) });
  if (!r.ok && r.error && r.error !== 'cancelled') dlg.alertBox('PRINT FAILED', 'The document could not be printed.', r.error);
}

/** File > Export Book for Print: a print-ready interior (core/book.js), as a printer takes it. */
let lastBook = null;
async function exportBook() {
  if (!isProse()) return;
  const doc = { ...session.doc, blocks: editor.blocks };
  const v = await dialogs.bookDialog(doc, lastBook);
  if (!v) return;
  lastBook = v;
  const r = await api.invoke('export:pdf', { json: session.serialize(), options: { book: v, appVersion: info.version }, name: session.name + ' (Print)' });
  if (r.canceled) return;
  if (!r.ok) return dlg.alertBox('EXPORT FAILED', 'The PDF could not be written.', r.error);
}

async function exportPdf(options = lastPrintOpts) {
  const r = await api.invoke('export:pdf', { json: session.serialize(), options: { ...options, appVersion: info.version }, name: session.name });
  if (r.canceled) return;
  if (!r.ok) return dlg.alertBox('EXPORT FAILED', 'The PDF could not be written.', r.error);
}

// ---- commands -----------------------------------------------------------------------------------

// The paragraphs a selection touches (or the caret's).
const selectedBlocks = () => (editor.hasSelection() ? editor._touched() : [editor.block]);
const typeCmds = TYPES.map((t0, i) => ({
  id: 'type-' + t0, cat: 'Element', label: () => TYPE_LABEL[typesOf()[i]], keys: `Ctrl+${i + 1}`,
  checked: () => selectedBlocks().every((b) => b.type === typesOf()[i]),
  run: () => { editor.applyType(typesOf()[i]); input.after(); input.focus(); },
}));
// A highlight with no selection covers the whole paragraph.
function highlight(color) {
  if (!editor.hasSelection()) editor.setSel(pos(editor.caret.b, 0), pos(editor.caret.b, editor.block.text.length));
  editor.highlight(color); input.after(); input.focus();
}
const alignCmds = ALIGN_CMDS.map((x) => ({
  id: 'align-' + x.a, cat: 'Format', label: x.label, keys: x.keys, checked: () => alignOf(editor.block) === x.a,
  run: () => { editor.applyAlign(x.a); input.after(); input.focus(); },
}));
const hlCmds = HIGHLIGHT_COLORS.map((c, i) => ({ id: 'hl-' + c, cat: 'Format', label: `Highlight ${c}`, keys: `Alt+${i + 1}`, run: () => highlight(c) }));
// With a selection a style toggles across it; without one it applies to what is typed next.
const styleCmds = STYLE_CMDS.map((s) => ({
  id: 'style-' + s.k, cat: 'Format', label: s.label, keys: s.keys, checked: () => editor.styleActive(s.k),
  run: () => { editor.toggleStyle(s.k); input.after(); input.focus(); },
}));
styleCmds.push({ id: 'style-clear', cat: 'Format', label: 'Clear Formatting', keys: 'Ctrl+Shift+Space', run: () => { editor.clearStyles(); input.after(); input.focus(); } });

// A submenu of commands: their names, shortcuts and ticks as the menu shows them.
function subOf(ids) {
  return Promise.resolve(ids.map((id) => {
    const c = cmd.get(id);
    return { pick: true, label: typeof c.label === 'function' ? c.label() : c.label, keys: cmd.keyText(id), current: !!(c.checked && c.checked()), disabled: !!(c.enabled && !c.enabled()), run: () => cmd.run(id) };
  }));
}
// A submenu of choices, the one in effect ticked.
function choices(list, label, current, run, title = () => '') {
  return Promise.resolve(list.map((v) => ({ pick: true, label: label(v), current: current(v), run: () => run(v), title: title(v) })));
}
// The values a prose setting may take in the document's preset (core/sheet.js PRESETS allow).
function allowed(key, label) {
  const P = PRESETS[proseNow().preset];
  return choices(P.allow[key], label, (v) => proseNow()[key] === v, (v) => setProse({ [key]: v }));
}

// The File menu's hover list of recent screenplays: one click opens one; the full Open Recent
// window (dismiss, move to bin, details) is still the row itself.
async function recentList() {
  const list = await api.invoke('recent:list');
  return list.map((r) => ({ ...r, driveState: !r.exists ? 'off' : r.path === session.path ? drive.displayState : r.driveState }));
}

async function quickRecent() {
  const list = await recentList();
  return list.slice(0, 10).map((r) => ({
    driveState: r.driveState, label: r.name, title: r.exists ? r.path : r.path + ' (not found)', disabled: !r.exists, current: r.path === session.path,
    run: () => { if (r.path !== session.path) openPath(r.path); },
  }));
}

// File > Project Manager (ui/projects.js). A job that moves the open project (rename, move, find it
// again) runs with its saving held, as renaming the title does, and the window follows it to its new path.
const samePath = (a, b) => !!a && !!b && (info.platform === 'linux' ? a === b : a.toLowerCase() === b.toLowerCase());
const driveHooks = new Set();
api.on('drive:state', (st) => { for (const fn of driveHooks) fn(st); });
async function withOpen(file, fn) {
  if (!samePath(file, session.path)) return fn();
  const doc = session.doc, from = session.path;
  await session.flushAll();
  if (session.doc !== doc || session.path !== from) return fn();
  const r = await session.holdWrites(async () => {
    const r = await fn();
    if (r && r.ok && r.path && session.doc === doc && session.path === from) session.path = r.path;
    return r;
  });
  renderTitle();
  session.emit();
  return r;
}
async function openProjects() {
  const f = await projectManager({
    api, current: () => session.path, withOpen,
    toggleCurrent: () => drive.toggle(), connect: () => drive.connect(),
    onDrive: (fn) => { driveHooks.add(fn); return () => driveHooks.delete(fn); },
  });
  settings = await api.invoke('settings:get');
  if (f && !samePath(f, session.path)) openPath(f);
}

cmd.register([
  { id: 'new', cat: 'File', label: 'New…', keys: 'Ctrl+N', global: true, run: newDoc },
  { id: 'open', cat: 'File', label: 'Open…', keys: 'Ctrl+O', global: true, run: async () => { const f = await api.invoke('doc:open-dialog'); if (f) openPath(f); } },
  { id: 'recent', cat: 'File', label: 'Open Recent…', keys: 'Ctrl+Shift+O', global: true, sub: quickRecent, run: async () => {
    const f = await dialogs.recentDialog({
      list: recentList,
      dismiss: (p) => api.invoke('recent:dismiss', p),
      trash: (p) => api.invoke('recent:trash', p),
      reveal: (p) => api.invoke('shell:reveal', p),
      confirm: dlg.confirm, alert: dlg.alertBox, currentPath: session.path,
    });
    settings = await api.invoke('settings:get');
    if (f) openPath(f);
  } },
  { id: 'projects', cat: 'File', label: 'Project Manager…', keys: 'Ctrl+Alt+O', global: true, run: openProjects },
  { id: 'import-fdx', cat: 'File', label: 'Import Final Draft…', run: () => importFdx() },
  { id: 'import-docx', cat: 'File', label: 'Import Word Document…', run: () => importDocx() },
  { id: 'save', cat: 'File', label: 'Save', keys: 'Ctrl+S', global: true, run: save },
  { id: 'save-as', cat: 'File', label: 'Save As…', keys: 'Ctrl+Shift+S', global: true, run: saveAs },
  { id: 'rename', cat: 'File', label: 'Rename…', enabled: () => !!session.path, run: () => renameInPlace() },
  { id: 'reveal', cat: 'File', label: MAC ? 'Show in Finder' : 'Show in Folder', enabled: () => !!session.path, run: () => api.invoke('shell:reveal', session.path) },
  // Google Drive: the section of the File menu (drive.js).
  { id: 'drive-connect', cat: 'File', label: 'Connect Google Drive…', enabled: () => drive.account.configured, run: () => drive.connect() },
  { id: 'drive-folder', cat: 'File', label: 'Open Google Drive Folder', enabled: () => drive.connected, run: () => drive.folder() },
  { id: 'drive-open', cat: 'File', label: 'Open from Google Drive…', enabled: () => drive.connected, run: () => drive.openFromDrive() },
  { id: 'drive-sync', cat: 'File', label: () => (drive.syncing ? 'Stop Syncing This Screenplay' : 'Sync This Screenplay with Google Drive'), enabled: () => drive.connected, run: () => drive.toggle() },
  { id: 'drive-disconnect', cat: 'File', label: 'Disconnect Google Drive…', enabled: () => drive.connected, run: () => drive.disconnect() },
  { id: 'backups', cat: 'File', label: 'Restore Backup…', keys: 'Ctrl+Shift+B', global: true, run: () => restoreFromBackups(session.ref()) },
  { id: 'backup-now', cat: 'File', label: 'Backup Now', run: async () => { const r = await session.maybeBackup(true); if (r && !r.ok) dlg.alertBox('BACKUP FAILED', 'The backup could not be written.', r.error); } },
  { id: 'recover', cat: 'File', label: 'Recover Unsaved Work…', run: () => checkRecovery(false) },
  { id: 'print', cat: 'File', label: 'Print / Export Preview…', keys: 'Ctrl+P', global: true, run: preview },
  { id: 'export-pdf', cat: 'File', label: 'Export PDF…', keys: 'Ctrl+Shift+E', global: true, run: () => exportPdf() },
  { id: 'export-book', cat: 'File', label: 'Export Book for Print…', enabled: () => isProse(), run: exportBook },
  { id: 'prefs', cat: 'File', label: 'Preferences…', keys: 'Ctrl+,', global: true, run: async () => {
    const v = await dialogs.preferencesDialog(settings, session.doc, focus.on);
    if (!v) return;
    settings = await api.invoke('settings:set', v.app);
    refreshTheme();
    session.autosave = settings.autosave; session.autosaveDelay = settings.autosaveDelayMs;
    const spacingChanged = v.doc.sceneSpacing !== session.doc.settings.sceneSpacing;
    Object.assign(session.doc.settings, v.doc);
    editor.autoCapitalize = v.doc.autoCapitalize;
    session.touch();
    if (spacingChanged) { view.pages = []; view.relayout(); view.invalidate(); }
    renderGoal(); renderSaveState(session);
    if (v.focus !== focus.on) focus.toggle();
    if (v.keys) cmd.run('keys');
  } },

  { id: 'undo', cat: 'Edit', label: 'Undo', display: 'Ctrl+Z', run: () => { editor.undo(); input.after(); input.focus(); } },
  { id: 'redo', cat: 'Edit', label: 'Redo', display: MAC ? 'Ctrl+Shift+Z' : 'Ctrl+Y', run: () => { editor.redo(); input.after(); input.focus(); } },
  { id: 'cut', cat: 'Edit', label: 'Cut', display: 'Ctrl+X', run: () => { input.focus(); document.execCommand('cut'); } },
  { id: 'copy', cat: 'Edit', label: 'Copy', display: 'Ctrl+C', run: () => { input.focus(); document.execCommand('copy'); } },
  { id: 'paste', cat: 'Edit', label: 'Paste', display: 'Ctrl+V', run: () => { input.focus(); document.execCommand('paste'); } },
  { id: 'select-all', cat: 'Edit', label: 'Select All', display: 'Ctrl+A', run: () => { editor.selectAll(); input.after(); input.focus(); } },
  { id: 'find', cat: 'Edit', label: () => (find.open ? 'Close Find' : 'Find…'), keys: 'Ctrl+F', global: true, run: () => (find.open ? find.close() : find.show(false)) },
  { id: 'replace', cat: 'Edit', label: 'Find & Replace…', keys: 'Ctrl+H', global: true, run: () => find.show(true) },
  { id: 'find-next', cat: 'Edit', label: 'Find Next', keys: 'F3', global: true, run: () => { if (!find.open) find.show(); else find.next(1); } },
  { id: 'find-prev', cat: 'Edit', label: 'Find Previous', keys: 'Shift+F3', global: true, run: () => { if (!find.open) find.show(); else find.next(-1); } },

  ...typeCmds,
  { id: 'type-cycle', cat: 'Element', label: 'Next Element Type', display: 'Tab', run: () => { editor.tab(false); input.after(); input.focus(); } },

  ...styleCmds,
  ...alignCmds,
  ...hlCmds,
  { id: 'hl-none', cat: 'Format', label: 'Remove Highlight', keys: 'Alt+0', run: () => highlight(null) },
  { id: 'note-add', cat: 'Format', label: 'Add Note', keys: 'Ctrl+Alt+M', global: true, run: addNote },
  { id: 'note-next', cat: 'Format', label: 'Next Note', keys: 'F8', global: true, run: () => stepNote(1) },
  { id: 'note-prev', cat: 'Format', label: 'Previous Note', keys: 'Shift+F8', global: true, run: () => stepNote(-1) },
  // Format's submenus: each groups commands above (their shortcuts shown) or the prose settings.
  { id: 'fmt-style', cat: 'Format', label: 'Text Style', hidden: true, sub: () => subOf([...styleCmds.map((c) => c.id)]) },
  { id: 'fmt-align', cat: 'Format', label: 'Alignment', hidden: true, sub: () => subOf(alignCmds.map((c) => c.id)) },
  { id: 'fmt-hl', cat: 'Format', label: 'Highlight', hidden: true, sub: () => subOf([...hlCmds.map((c) => c.id), 'hl-none']) },
  { id: 'fmt-notes', cat: 'Format', label: 'Notes', hidden: true, sub: () => subOf(['note-add', 'note-next', 'note-prev']) },
  { id: 'mode-script', cat: 'Format', label: 'Script', checked: () => !isProse(), run: () => switchMode('script') },
  { id: 'mode-prose', cat: 'Format', label: 'Prose', checked: () => isProse(), run: () => switchMode('prose') },
  { id: 'fmt-preset', cat: 'Format', label: 'Preset', hidden: true, sub: () => choices(PRESET_ORDER, (k) => PRESETS[k].label, (k) => proseNow().preset === k, (k) => setProse({ preset: k }), (k) => PRESETS[k].hint) },
  { id: 'fmt-page', cat: 'Format', label: 'Page Size', hidden: true, sub: () => {
    const P = PRESETS[proseNow().preset];
    const list = TRIM_ORDER.filter((t) => P.allow.trims.includes(t)).map((t) => ({ pick: true, label: TRIMS[t].label + (TRIMS[t].book ? ' (book)' : ''), current: proseNow().trim === t, run: () => setProse({ trim: t }) }));
    if (!P.plain) list.push({ label: 'A4 Blank Page', title: PRESETS.plain.hint, run: () => setProse({ preset: 'plain' }) });
    return Promise.resolve(list);
  } },
  { id: 'fmt-font', cat: 'Format', label: 'Font', hidden: true, sub: () => allowed('font', (f) => (f === 'serif' ? 'Times New Roman' : 'Courier')) },
  { id: 'fmt-size', cat: 'Format', label: 'Type Size', hidden: true, sub: () => allowed('size', (n) => n + ' pt') },
  { id: 'fmt-spacing', cat: 'Format', label: 'Line Spacing', hidden: true, sub: () => allowed('spacing', (n) => (n === 2 ? 'Double' : n === 1.5 ? '1.5 lines' : n + '×')) },
  { id: 'fmt-body', cat: 'Format', label: 'Body Text', hidden: true, sub: () => allowed('align', (a) => (a === 'justify' ? 'Justified' : 'Ragged right')) },
  { id: 'fmt-indent', cat: 'Format', label: 'First-Line Indent', hidden: true, sub: () => allowed('indent', (n) => (n ? n + ' in' : 'None')) },
  { id: 'fmt-chapters', cat: 'Format', label: 'Chapters Start a New Page', enabled: () => isProse() && !PRESETS[proseNow().preset].plain, checked: () => isProse() && proseNow().chapterPage, run: () => setProse({ chapterPage: !proseNow().chapterPage }) },

  { id: 'palette', cat: 'View', label: 'Command Palette…', keys: ['Ctrl+K', 'Ctrl+Shift+P'], global: true, run: () => cmd.palette() },
  { id: 'theme-toggle', cat: 'View', label: () => (shownTheme === 'dark' ? 'Light Mode' : 'Dark Mode'), keys: 'Ctrl+Shift+L', global: true, run: () => setManualTheme(shownTheme === 'dark' ? 'light' : 'dark') },
  { id: 'theme-light', cat: 'View', label: 'Light Mode (manual)', run: () => setManualTheme('light') },
  { id: 'theme-dark', cat: 'View', label: 'Dark Mode (manual)', run: () => setManualTheme('dark') },
  { id: 'theme-auto', cat: 'View', label: () => (schedule().enabled ? 'Turn Off Automatic Theme' : 'Turn On Automatic Theme'), run: () => setAutoTheme(!schedule().enabled) },
  { id: 'theme-schedule', cat: 'View', label: 'Theme Schedule…', run: editSchedule },
  { id: 'zoom-in', cat: 'View', label: 'Zoom In', keys: ['Ctrl+=', 'Ctrl+Shift+='], global: true, run: () => { view.setZoom(stepZoom(view.z, 1)); renderZoom(); persistZoom(); } },
  { id: 'zoom-out', cat: 'View', label: 'Zoom Out', keys: 'Ctrl+-', global: true, run: () => { view.setZoom(stepZoom(view.z, -1)); renderZoom(); persistZoom(); } },
  { id: 'zoom-reset', cat: 'View', label: 'Actual Size (100%)', keys: 'Ctrl+0', global: true, run: () => { view.setZoom(1); renderZoom(); persistZoom(); } },
  { id: 'panel-scenes', cat: 'View', label: () => (isOpen($('left')) ? 'Hide Scene Navigator' : 'Show Scene Navigator'), keys: 'Ctrl+\\', global: true, run: () => showPanel('scenes') },
  { id: 'panel-notes', cat: 'View', label: () => (isOpen($('right')) ? 'Hide Notes Panel' : 'Show Notes Panel'), keys: 'Ctrl+Shift+\\', global: true, run: () => showPanel('notes') },
  { id: 'toolbar', cat: 'View', label: () => (isOpen($('elbar')) ? 'Hide Toolbar' : 'Show Toolbar'), run: () => showToolbar(!isOpen($('elbar'))) },
  { id: 'focus', cat: 'View', label: () => (focus.on ? 'Leave Focus Mode' : 'Enter Focus Mode'), keys: 'F11', global: true, run: () => focus.toggle() },
  { id: 'timeline', cat: 'View', label: () => (timeline.visible ? 'Hide Timeline' : 'Show Timeline'), keys: 'Ctrl+Shift+T', global: true, run: () => timeline.show() },
  { id: 'companion', cat: 'View', label: () => (dino && dino.enabled ? 'Hide Writing Companion' : 'Show Writing Companion'), run: () => { dino.setEnabled(!dino.enabled); api.invoke('settings:set', { companion: dino.enabled }); } },
  { id: 'focus-dino', cat: 'View', label: () => (settings.focusDino === true ? 'Hide Writing Companion in Focus Mode' : 'Show Writing Companion in Focus Mode'), run: async () => { const on = settings.focusDino !== true; document.documentElement.classList.toggle('focus-dino', on); settings = await api.invoke('settings:set', { focusDino: on }); dino.place(); } },
  { id: 'note-lines', cat: 'View', label: () => (document.body.classList.contains('no-note-lines') ? 'Show Note Underlines' : 'Hide Note Underlines'), run: async () => { const on = document.body.classList.toggle('no-note-lines'); settings = await api.invoke('settings:set', { noteLines: !on }); } },
  { id: 'title-toggle', cat: 'View', label: () => (view.showTitle ? 'Hide Title Page' : 'Show Title Page'), run: () => setTitlePage(!view.showTitle) },
  { id: 'title-edit', cat: 'View', label: 'Edit Title Page', run: () => { setTitlePage(true); if (view.scroller.scrollTop) { view.scroller.scrollTop = 0; view.frame(); } setTimeout(() => { const f = document.querySelector('.tp-f'); if (f) f.focus({ preventScroll: !!view.slide }); }, 30); } },
  { id: 'goto-page', cat: 'View', label: 'Go to Page…', keys: 'Ctrl+G', global: true, run: async () => {
    const v = await dlg.prompt('GO TO PAGE', `Page (1–${view.pages.length})`, String(view.currentPage() + 1));
    const n = parseInt(v, 10);
    if (!n) return;
    const p = view.pages[Math.max(0, Math.min(view.pages.length - 1, n - 1))];
    const it = p.items[0];
    jump(it ? pos(it.bi, 0) : pos(p.startBi, 0));
    view.scrollToPage(Math.max(0, Math.min(view.pages.length - 1, n - 1)));
  } },
  { id: 'scene-next', cat: 'View', label: 'Next Scene', keys: 'Alt+ArrowDown', run: () => sceneStep(1) },
  { id: 'scene-prev', cat: 'View', label: 'Previous Scene', keys: 'Alt+ArrowUp', run: () => sceneStep(-1) },

  { id: 'stats', cat: 'Tools', label: 'Writing Goals & Statistics…', keys: 'F9', global: true, run: async () => {
    trackWords();
    await dialogs.statsDialog({
      summary: (offset) => writing.summary(settings.goals, offset),
      words: () => editor.words,
      notice: () => writing.notice || (writing.readOnly ? 'Statistics are read-only in this version.' : null),
      saveGoals: async (goals) => { settings = await api.invoke('settings:set', { goals }); renderGoal(); },
      reset: async () => { const r = await writing.reset(); renderGoal(); return r; },
    });
  } },
  { id: 'reading-speed', cat: 'Tools', label: 'Reading Speed…', enabled: () => isProse(), run: readingSpeedDialog },
  { id: 'revise-panel', cat: 'Tools', label: () => (revision.visible ? 'Hide Revise' : 'Revise'), keys: 'Ctrl+Shift+R', global: true, run: () => revision.show() },
  { id: 'revise-run', cat: 'Tools', label: 'Review with Claude…', run: () => { revision.show(true); revision.start(); } },
  { id: 'revise-strict', cat: 'Tools', label: 'Strict Review with Claude…', run: () => { revision.show(true); revision.start({ strict: true }); } },
  { id: 'revise-next', cat: 'Tools', label: 'Next Suggestion', keys: 'F7', global: true, run: () => revision.step(1) },
  { id: 'revise-prev', cat: 'Tools', label: 'Previous Suggestion', keys: 'Shift+F7', global: true, run: () => revision.step(-1) },
  { id: 'spell-toggle', cat: 'Tools', label: 'Spelling', checked: () => spelling.opts.on, run: () => spelling.set({ on: !spelling.opts.on }) },
  { id: 'spell-suggest', cat: 'Tools', label: 'Spelling Suggestions', checked: () => spelling.opts.suggest, enabled: () => spelling.opts.on, run: () => spelling.set({ suggest: !spelling.opts.suggest }) },
  { id: 'spell-auto', cat: 'Tools', label: 'Correct Spelling as You Type', checked: () => spelling.opts.auto, enabled: () => spelling.opts.on, run: () => spelling.set({ auto: !spelling.opts.auto }) },
  { id: 'revise-guides', cat: 'Tools', label: 'Revise Guidelines…', run: () => guidelinesDialog(revision) },
  { id: 'spell-dict', cat: 'Tools', label: 'Spelling Dictionary…', run: () => spelling.listsDialog() },
  { id: 'claude-key', cat: 'Tools', label: 'Claude Connection…', run: () => keyDialog() },
  { id: 'browser-version', cat: 'Tools', label: 'Open STET in the Browser', run: () => api.invoke('app:open-url', 'web') },
  { id: 'perf', cat: 'Tools', label: 'Run Performance Probe', run: () => runPerfProbe({ editor, view, input, session, writing, api, report: false, ...(info.e2e && window.__stetPerfSizes ? { sizes: window.__stetPerfSizes } : {}) }) },

  { id: 'keys', cat: 'Help', label: 'Keyboard Shortcuts', keys: 'F1', global: true, run: () => dialogs.shortcutsDialog({
    cmds: cmd.all(), keymap: cmd.keymap,
    save: (shortcuts) => { cmd.changed(); api.invoke('settings:set', { shortcuts: null }).then(() => api.invoke('settings:set', { shortcuts })).then((v) => { settings = v; }); },
  }) },
  { id: 'changelog', cat: 'Help', label: 'Changelog', run: async () => dialogs.changelogDialog(await api.invoke('app:changelog'), info.version) },
  { id: 'check-updates', cat: 'Help', label: 'Check for Updates…', run: () => updates.check(true) },
  { id: 'link-files', cat: 'Help', label: 'Open .stet Files with STET', run: async () => {
    let r;
    try { r = await api.invoke('app:link-files', session.path); } catch { r = { ok: false, error: 'STET could not link .stet files.' }; }
    dlg.alertBox('STET FILES', r.ok ? r.message : r.error);
  } },
  { id: 'github', cat: 'Help', label: 'STET on GitHub', run: () => api.invoke('app:open-url', 'repo') },
  { id: 'about', cat: 'Help', label: 'About STET', run: () => dlg.alertBox('STET ' + info.version + ' β', 'A fast, minimal, dependable screenwriting instrument. Built on Electron ' + info.electron + '.', `Settings & recovery: ${info.userData}`) },
]);

cmd.setShortcuts(settings.shortcuts);
cmd.onShortcuts(renderTips);
renderTips();

cmd.buildMenubar($('menubar'), [
  { label: 'File', items: () => ['new', 'open', 'recent', 'import-fdx', 'import-docx', '-', 'projects', '-', 'save', 'save-as', 'rename', 'reveal', '-', 'backups', 'backup-now', 'recover', '-', 'print', 'export-pdf', ...(isProse() ? ['export-book'] : []), '-',
    ...(!drive.account.configured ? [] : drive.connected ? ['drive-folder', 'drive-open', 'drive-sync', 'drive-disconnect', '-'] : ['drive-connect', '-']), 'prefs'] }, // (no Google setup in this copy: no section)
  { label: 'Edit', items: ['undo', 'redo', '-', 'cut', 'copy', 'paste', 'select-all', '-', 'find', 'replace', 'find-next', 'find-prev'] },
  { label: 'Element', items: [...typeCmds.map((c) => c.id), '-', 'type-cycle'] },
  { label: 'Format', items: () => ['mode-script', 'mode-prose', '-', ...(isProse() ? ['fmt-preset', 'fmt-page', 'fmt-font', 'fmt-size', 'fmt-spacing', 'fmt-body', 'fmt-indent', 'fmt-chapters', '-'] : []), 'fmt-style', 'fmt-align', 'fmt-hl', 'fmt-notes'] },
  { label: 'View', items: () => ['palette', '-', 'theme-toggle', 'theme-auto', 'theme-schedule', 'zoom-in', 'zoom-out', 'zoom-reset', '-', 'focus', 'toolbar', 'panel-scenes', 'panel-notes', 'timeline', 'note-lines', 'title-toggle', 'title-edit', 'companion', 'focus-dino', '-', 'goto-page', 'scene-next', 'scene-prev'] },
  { label: 'Tools', items: () => ['stats', ...(isProse() ? ['reading-speed'] : []), '-', 'revise-panel', 'revise-run', 'revise-strict', 'revise-next', 'revise-prev', 'revise-guides', 'claude-key', '-', 'spell-toggle', 'spell-suggest', 'spell-auto', 'spell-dict', '-', 'perf', 'browser-version'] },
  { label: 'Help', items: ['keys', 'changelog', '-', 'check-updates', ...(info.platform === 'win32' || info.platform === 'darwin' ? ['link-files'] : []), 'github', '-', 'about'] },
]);

// Global shortcuts when focus is outside the editor (title page fields, notes, panels).
window.addEventListener('keydown', (e) => {
  if (e.target === $('input') || dlg.isOpen()) return;
  const t = e.target;
  const inField = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  if (!cmd.waiting() && !e.ctrlKey && !e.metaKey && !e.altKey && !/^F\d+$/.test(e.key)) return;
  // Inside text fields only application-level commands run; editing keys stay with the field.
  const r = cmd.resolve(e);
  // Undo and redo outside any field (after a click on a panel, say) are the script's.
  const k = e.key.toLowerCase(), mod = MAC ? e.metaKey : e.ctrlKey;
  if (!r && !inField && mod && !e.altKey && (k === 'z' || (k === 'y' && !MAC))) {
    e.preventDefault();
    input.history(k === 'y' || e.shiftKey ? 'redo' : 'undo');
    input.focus();
    return;
  }
  if (!r) return;
  if (r.pending) { e.preventDefault(); return; } // the first keys of a longer shortcut
  const c = r.cmd;
  if (inField && (!c.global || !isGlobalKey(e))) return;
  e.preventDefault();
  cmd.run(c.id);
});
function isGlobalKey(e) {
  const mods = e.ctrlKey || e.metaKey;
  if (mods && ['z', 'y', 'a', 'c', 'v', 'x'].includes(e.key.toLowerCase()) && !e.shiftKey) return false;
  if (e.altKey && !mods) return false; // Alt+n highlight shortcuts belong to the editor
  return true;
}

// ---- lifecycle ------------------------------------------------------------------------------------

// Everything STET does before it closes: statistics written, the screenplay saved (or a
// never-saved one asked about). false if the person cancelled.
async function prepareQuit() {
  await stopPerfProbe(); // (the writer's own screenplay back first)
  trackWords();
  await keepPlace(true);
  await writing.flush();
  await api.invoke('stats:flush');
  if (!(await releaseCurrent())) return false;
  if (!session.dirty) await session.clearRecovery();
  return true;
}
api.on('app:before-close', async () => {
  api.invoke((await prepareQuit()) ? 'app:close-ready' : 'app:close-cancel');
});

const updates = initUpdates({
  api, button: $('st-update'), prepareQuit,
  getSettings: () => settings,
  saveSettings: async (patch) => { settings = await api.invoke('settings:set', patch); },
});
api.on('app:open-file', async (file) => { await stopPerfProbe(); openPath(file); });
api.on('app:fullscreen', (on) => { document.documentElement.classList.toggle('fullscreen', on); fitTitle(); focus.fullscreenChanged(on); }); // a Mac hides its window buttons
api.on('perf:start', () => runPerfProbe({ editor, view, input, session, writing, api, report: true }));

window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  const f = e.dataTransfer.files[0];
  if (f && /\.(stet|fdx|docx)$/i.test(f.name)) { const file = api.pathForFile(f); stopPerfProbe().then(() => openPath(file)); }
});

// Test hook for the end-to-end driver (only with --e2e).
if (info.e2e) window.__stet = { openProjects, switchMode, setProse, exportBook, editor, view, session, input, writing, notes, cmd, revision, timeline, spelling, focus, openPath, importFdx, importDocx, save, exportPdf, checkRecovery, api, renderGoal, drive, settings: () => settings, theme: () => shownTheme, themeFading: () => !!themeFade, get dino() { return dino; } };

// ---- startup -----------------------------------------------------------------------------------------

refreshTheme();
session.autosave = settings.autosave;
session.autosaveDelay = settings.autosaveDelayMs;
if (settings.zoom && settings.zoom !== 1) view.setZoom(settings.zoom);
renderZoom();
if (settings.toolbar === false) { $('elbar').hidden = true; $('elbar').dataset.open = '0'; }
if (settings.panels?.scenes) showPanel('scenes', true);
editor.tabTypes = Array.isArray(settings.tabTypes) && settings.tabTypes.length && settings.tabTypes.length < TYPES.length ? TYPES.filter((t) => settings.tabTypes.includes(t)) : null;
editor.proseTabTypes = Array.isArray(settings.proseTabTypes) && settings.proseTabTypes.length ? typesOf('prose').filter((t) => settings.proseTabTypes.includes(t)) : null;
if (editor.proseTabTypes && (!editor.proseTabTypes.length || editor.proseTabTypes.length === typesOf('prose').length)) editor.proseTabTypes = null;
if (editor.tabTypes && !editor.tabTypes.length) editor.tabTypes = null;
renderMode();
if (document.fonts) document.fonts.ready.then(renderTabTypes);
// The writing companion above TODAY: fed by trackWords() and the TODAY numbers.
dino = new Dino({ anchor: $('st-goal'), area: $('scroller'), getProgress: () => goalState });
// Dormant (deep asleep, the app long in the background, or just long minimised): the app rests with
// it. CSS animations pause and the polls and the clock slow down; focus brings everything back at
// once (Dino tells us first).
dino.onDormant = (on) => {
  document.documentElement.classList.toggle('dormant', on);
  polls(on);
  if (!on) { renderGoal(); refreshTheme(THEME_FADE.auto); }
};
dino.setEnabled(settings.companion !== false);
if (settings.panels?.notes) showPanel('notes', true);
if (settings.timeline) timeline.show(true);

session.newUntitled();
spelling.init();
dayTurns();
input.focus();
trace('everything set up');

if (info.sample) {
  const { sampleDocument } = await import('../dev/sample.js');
  session.load(sampleDocument(), null);
} else if (!info.perf && !info.shot) {
  const recovered = await checkRecovery(true);
  if (!recovered) {
    // A file STET was launched with, or else the last screenplay edited (then the newest entry in
    // Open Recent) that can still be opened.
    const pending = await api.invoke('app:pending-open');
    const blank = session.doc;
    if (pending) await openPath(pending);
    else await reopenLast(blank);
  }
}
trace('screenplay open');
// Shown once it is all in place, the fonts in (main.js keeps the window hidden till then). Not waiting for
// it to be painted: a hidden window's first frame comes only once the compositor is up (about 200 ms
// later, whatever the page does), and the contents are faded out until then anyway (ui/startup.js), so
// the window comes up in the bar colour and its contents fade in on the frames that follow, as before.
// With motion reduced there is no fade to cover them: then it still waits until they are painted.
await Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 400))]);
trace('fonts in');
if (matchMedia('(prefers-reduced-motion: reduce)').matches) await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
started();
requestAnimationFrame(() => trace('first frame'));
if (info.e2e) window.__stet.started = true; // the tests begin once STET has finished starting
// The first start of each version: a short word that STET is a free beta, written with AI, used at one's own risk.
if (!info.e2e && !info.perf && !info.shot && settings.betaNotice !== info.version) {
  setTimeout(async () => {
    await dlg.open({
      title: `STET ${info.version} β`,
      cls: 'beta-note',
      body: dlg.h('div', { class: 'body' },
        dlg.h('p', {}, 'STET is a free beta, written largely with AI tools. It may have bugs, so keep backups of your work.'),
        dlg.h('p', { class: 'fine' }, 'It is provided "as is", without warranty of any kind. You use it at your own risk: its author is not liable for any loss of work, data or any other damage arising from its use.')),
      buttons: [{ label: 'I understand', value: true, primary: true }],
    });
    settings = await api.invoke('settings:set', { betaNotice: info.version });
  }, 450);
}
if (info.run) setTimeout(() => cmd.run(info.run), 300);
if (info.updateCheck && settings.updateCheck !== false) setTimeout(() => updates.check(false), info.updateDelay);

