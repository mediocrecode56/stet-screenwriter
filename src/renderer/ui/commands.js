// Command registry: one definition drives the menu bar, the command palette
// and keyboard shortcuts, so every function is discoverable in the same place.

import { recentCloud } from './cloud.js';
import { arrive, leave, DUR_FAST } from './motion.js';
import { h, open, pressed } from './dialog.js';
import { menuKey, mark, marked, markFirst, isModifier, take } from './menukeys.js';
import { Keymap, comboOf, showKeys, MAC } from '../../core/keys.js';

const SUB_GRACE = 110; // ms a flyout waits before closing, so the pointer can cross a neighbouring row to reach it
const commands = new Map();
const keymap = new Keymap(); // shortcut -> command, with the writer's own changes (Help > Keyboard Shortcuts)
const listeners = [];

export function register(list) {
  for (const c of list) {
    commands.set(c.id, c);
    keymap.define(c.id, c.keys);
  }
}

export function get(id) { return commands.get(id); }
export function all() { return [...commands.values()]; }
/** A command's name as it reads now (some name what they would do). */
export const labelOf = (c) => (typeof c.label === 'function' ? c.label() : c.label);
export { keymap };

export function run(id, ...args) {
  const c = commands.get(id);
  if (!c || (c.enabled && !c.enabled())) return false;
  c.run(...args);
  return true;
}

/** The writer's changed shortcuts ({ id: [shortcut] }) are in effect from now on. */
export function setShortcuts(over) {
  keymap.setOverrides(over);
  for (const f of listeners) f();
}
/** Called whenever shortcuts change (tooltips, menus). */
export function onShortcuts(f) { listeners.push(f); }
export function changed() { for (const f of listeners) f(); }

/**
 * A key event: { cmd } when it completes a shortcut, { pending: true } when it begins one
 * (the rest of the sequence is still to come), or null.
 */
export function resolve(e) {
  const r = keymap.feed(comboOf(e));
  if (!r) return null;
  if (r.pending) return r;
  return { cmd: commands.get(r.id) };
}

/** Run the command bound to a key event. Returns true if the key was taken. */
export function handleKey(e) {
  const r = resolve(e);
  if (!r) return false;
  return r.cmd ? run(r.cmd.id) : true;
}

export function waiting() { return keymap.waiting; }

/** The shortcut shown for a command (its first), the Mac way on a Mac. */
export function keyLabel(c) {
  if (c.display) return showKeys(c.display);
  const k = keymap.keysOf(c.id)[0];
  return k ? showKeys(k) : '';
}
/** The same, by command id. */
export const keyText = (id) => { const c = commands.get(id); return c ? keyLabel(c) : ''; };


// ---- menu bar ---------------------------------------------------------------

let openMenu = null;
let bar = []; // the menu bar's own: [{ btn, items }]

export function buildMenubar(host, menus) {
  host.replaceChildren();
  bar = [];
  for (const m of menus) {
    const b = h('button', { class: 'mb' }, m.label);
    pressed(b, () => popup(b, m.items));
    b.addEventListener('mouseenter', () => { if (openMenu && openMenu.btn !== b) showMenu(b, m.items); });
    host.appendChild(b);
    bar.push({ btn: b, items: m.items });
  }
  window.addEventListener('mousedown', (e) => { if (openMenu && !openMenu.el.contains(e.target) && !e.target.closest('.mb, .mbtn')) closeMenu(); });
  window.addEventListener('keydown', onMenuKey, true);
  window.addEventListener('blur', closeMenu);
}

/** A key while a menu is open. The arrows and Enter are the menu's (ui/menukeys.js); Right opens a
 *  row's flyout, Left leaves it, and both go along the menu bar. Escape closes the menu only: a window it
 *  was opened from stays open. Any other key closes the menu and does what it always does. */
function onMenuKey(e) {
  if (!openMenu || e.isComposing || isModifier(e)) return;
  const el = openMenu.el, sub = flyout(el), inSub = sub && marked(sub), row = marked(el);
  if (e.key === 'Escape') { take(e); return closeMenu(); }
  if (inSub && e.key === 'ArrowLeft') { take(e); return hideSub(el); }
  if (menuKey(inSub ? sub : el, e)) { take(e); if (openMenu && !inSub && sub && marked(el) !== sub._row) hideSub(el); return; }
  if (e.key === 'ArrowRight' && !inSub && row?._open) { take(e); row._open(); const s = flyout(el); if (s) markFirst(s); return; }
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    take(e);
    const i = bar.findIndex((m) => m.btn === openMenu.btn);
    if (i < 0) return;
    const to = bar[(i + (e.key === 'ArrowRight' ? 1 : -1) + bar.length) % bar.length];
    showMenu(to.btn, to.items);
    return markFirst(openMenu.el);
  }
  if (e.key === 'Enter' || e.key === 'Tab') take(e); // (nothing marked: the menu closes, the script is left alone)
  closeMenu();
}

/** A small menu under a toolbar button (class mbtn); pressing the button again closes it. */
export function popup(btn, items) {
  if (openMenu && openMenu.btn === btn) return closeMenu();
  showMenu(btn, items);
}

/** A context menu at a point in the window. */
export function menuAt(x, y, items) {
  const at = { getBoundingClientRect: () => ({ left: x, top: y, bottom: y }), classList: { add() {}, remove() {} } };
  showMenu(at, items);
  // Kept inside the window.
  const el = openMenu.el;
  el.style.left = Math.max(0, Math.min(x, window.innerWidth - el.offsetWidth)) + 'px';
  el.style.top = Math.max(0, Math.min(y, window.innerHeight - el.offsetHeight)) + 'px';
}

/** A release that picks a row: the left button's only. On a Mac a context menu opens on the press, so
 *  letting go of that right-click (or Control-click) over the menu must not choose what is under it. */
const chooses = (e) => e.button === 0 && !(MAC && e.ctrlKey);

function showMenu(btn, items) {
  const switching = !!openMenu; // moving along the menu bar: the next menu is simply there
  closeMenu(false);
  const el = h('div', { class: 'menu' });
  el.addEventListener('mousedown', (e) => e.preventDefault()); // the script keeps the keyboard
  for (const it of typeof items === 'function' ? items() : items) {
    if (it === '-') { el.appendChild(h('div', { class: 'msep' })); continue; }
    const c = typeof it === 'string' ? commands.get(it) : it;
    if (!c) continue;
    // (a command says it with enabled(); an item of a context menu with disabled: true)
    const disabled = c.disabled === true || (c.enabled && !c.enabled());
    const label = labelOf(c);
    const row = h('div', { class: 'mi' + (disabled ? ' disabled' : '') + (c.sub ? ' has-sub' : '') + (c.checked && c.checked() ? ' cur' : '') + (c.highlight ? ' hi' : ''), title: c.title || '' }, h('span', {}, label), h('span', { class: 'k' }, keyLabel(c)));
    row.addEventListener('mouseup', (e) => { if (disabled || !chooses(e)) return; closeMenu(); if (c.run) setTimeout(() => (c.id ? run(c.id) : c.run()), 0); });
    if (c.sub && !disabled) quickSub(el, row, c.sub()); else row.addEventListener('mouseenter', () => hideSub(el, SUB_GRACE));
    el.appendChild(row);
  }
  document.body.appendChild(el);
  const r = btn.getBoundingClientRect();
  el.style.left = Math.max(0, Math.min(r.left, window.innerWidth - el.offsetWidth)) + 'px'; // (a button at the right edge: the menu stays in the window)
  // Under the button; above it when there is no room below (a button low in a window), never off the screen.
  const hgt = el.offsetHeight, below = r.bottom + hgt <= window.innerHeight;
  el.style.top = Math.max(0, below || r.top - hgt < 0 ? Math.min(r.bottom, window.innerHeight - hgt) : r.top - hgt) + 'px';
  btn.classList.add('open');
  openMenu = { btn, el };
  if (!switching) arrive(el, { dist: 2, dur: DUR_FAST, scale: 0.98 });
}

// A quick flyout beside a menu row (Open Recent): its items load as the menu opens and show
// while the row is hovered. Clicking the row itself still runs its command.
function quickSub(menu, row, load) {
  let items = null;
  row._open = () => { if (items) showSub(menu, row, items); }; // (the Right arrow)
  load.then((list) => { items = list; if (row.matches(':hover')) showSub(menu, row, items); }, () => {});
  row.addEventListener('mouseenter', () => { if (items) showSub(menu, row, items); });
}

/** The flyout showing in `menu` (not one already on its way out). */
const flyout = (menu) => menu.querySelector('.msub:not(.leaving)');

function showSub(menu, row, items) {
  clearTimeout(menu._hide);
  const open = flyout(menu);
  if (open && open._row === row) return; // already showing
  if (open) hideSub(menu); // (another row's)
  if (!items.length) return;
  const sub = h('div', { class: 'menu msub' });
  sub._row = row;
  if (items.some((it) => it.pick)) sub.classList.add('pick'); // (a choice: the one in effect marked)
  sub.addEventListener('mouseenter', () => clearTimeout(menu._hide));
  row.classList.add('sub-open');
  for (const it of items) {
    if (it === '-') { sub.appendChild(h('div', { class: 'msep' })); continue; }
    const r = h('div', { class: 'mi' + (it.disabled ? ' disabled' : '') + (it.current ? ' cur' : ''), title: it.title || '' }, h('span', { class: 'mi-t' }, it.label), ...(it.keys ? [h('span', { class: 'k' }, it.keys)] : []));
    if (it.driveState) r.prepend(recentCloud(it.driveState));
    r.addEventListener('mouseup', (e) => { e.stopPropagation(); if (it.disabled || !chooses(e)) return; closeMenu(); setTimeout(it.run, 0); });
    sub.appendChild(r);
  }
  menu.appendChild(sub);
  // Inside the menu (so a click in it is a click in the menu), placed beside it level with the
  // row; on the left instead if it would leave the window.
  const m = menu.getBoundingClientRect();
  sub.style.left = (m.right + sub.offsetWidth > window.innerWidth ? -sub.offsetWidth : m.width - 1) + 'px';
  const inset = sub.clientTop + parseFloat(getComputedStyle(sub).paddingTop); // its first row level with this one
  sub.style.top = Math.min(row.offsetTop - inset, window.innerHeight - m.top - sub.offsetHeight) + 'px';
  arrive(sub, { dist: 0, dur: DUR_FAST });
}

// Hidden after a short grace, so the pointer can cross a neighbouring row on its way into the flyout.
function hideSub(menu, delay = 0) {
  clearTimeout(menu._hide);
  // (left behind by the pointer it fades as every menu does; another taking its place, it is simply gone)
  const go = () => { const s = flyout(menu); if (s && delay) { s.classList.add('leaving'); leave(s, () => s.remove(), { dist: 0 }); } else s?.remove(); for (const r of menu.querySelectorAll('.sub-open')) r.classList.remove('sub-open'); };
  if (delay) menu._hide = setTimeout(go, delay); else go();
}

export function closeMenu(animated = true) {
  if (!openMenu) return;
  const el = openMenu.el;
  if (animated) leave(el, () => el.remove(), { dist: 2 }); else el.remove();
  openMenu.btn.classList.remove('open');
  openMenu = null;
}

// ---- command palette -------------------------------------------------------------

export function palette() {
  const input = h('input', { placeholder: 'type a command…', spellcheck: false });
  const list = h('div', { class: 'list' });
  let items = [];
  let sel = 0;
  const visible = () => all().filter((c) => c.label && !c.hidden && (!c.enabled || c.enabled()));
  const render = () => {
    const q = input.value.toLowerCase().trim();
    const words = q.split(/\s+/).filter(Boolean);
    items = visible().filter((c) => {
      const label = labelOf(c).toLowerCase() + ' ' + (c.cat || '').toLowerCase();
      return words.every((w) => label.includes(w));
    });
    sel = Math.min(sel, Math.max(0, items.length - 1));
    list.replaceChildren(...items.map((c, i) => {
      const row = h('div', { class: 'mi' },
        h('span', {}, h('span', { style: 'color:var(--ink-3)' }, (c.cat || '') + ' / '), labelOf(c)),
        h('span', { class: 'k' }, keyLabel(c)));
      row.addEventListener('mousedown', (e) => { e.preventDefault(); pick(i); });
      // One row is lit, the one Enter runs: the pointer chooses it too, by moving (not by resting where the list opened).
      row.addEventListener('mousemove', (e) => { if ((e.movementX || e.movementY) && sel !== i) { sel = i; show(false); } });
      return row;
    }));
    if (!items.length) list.append(h('div', { class: 'empty' }, 'No command by that name.'));
    show();
  };
  /** Light the chosen row, and bring it into sight when the keys chose it. */
  const show = (reveal = true) => {
    list.querySelector('.active')?.classList.remove('active');
    const a = items.length && list.children[sel];
    if (!a) return;
    a.classList.add('active');
    if (reveal) a.scrollIntoView({ block: 'nearest' });
  };
  let closeFn = null;
  const pick = (i) => { const c = items[i]; if (!c) return; closeFn(null); setTimeout(() => run(c.id), 0); };
  input.addEventListener('input', () => { sel = 0; render(); });
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown') { sel = Math.max(0, Math.min(items.length - 1, sel + 1)); show(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); show(); e.preventDefault(); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); pick(sel); }
  });
  render();
  return open({ cls: 'palette', body: h('div', {}, input, list), buttons: [], init: (d, close) => { closeFn = close; d.querySelector('.foot').remove(); } });
}
