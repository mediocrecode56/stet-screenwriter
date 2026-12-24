// Minimal modal dialogs. One at a time; Esc cancels, Enter triggers the primary button.
// A dialog drops into place as it fades in and fades out as it closes (ui/motion.js);
// one dialog replaced by the next (a confirmation, a week browsed) just swaps, without
// a second entrance. Closing never waits for the animation: the result, focus and
// keyboard are back at once.

import { arrive, leave, reducedMotion, DUR_FAST, EASE_IN_OUT } from './motion.js';
import { macKeys } from '../../core/keys.js';
import { started } from './startup.js';

const overlay = () => document.getElementById('overlay');
let active = null;
let leaving = null; // cancels the fade-out of the dialog that just closed
let restoreTo = null; // where focus goes back to when a chain of dialogs ends

export function h(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'html') n.innerHTML = v;
    else if (k in n && typeof v !== 'string') n[k] = v;
    else n.setAttribute(k, v === true ? '' : k === 'title' ? macKeys(v) : v); // shortcuts in tooltips the Mac way on a Mac
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : String(c));
  return n;
}

/** A button beside the script: pressed with the mouse (the left button only, at once) it leaves the
 *  keyboard in the script; pressed from the keyboard, a click with no mouse behind it, it works too. */
export function pressed(el, run) {
  el.addEventListener('mousedown', (e) => { e.preventDefault(); if (e.button === 0) run(e); });
  el.addEventListener('click', (e) => { if (!e.detail) run(e); });
}

export { escapeHtml as esc } from '../../core/text.js';

/**
 * open({ title, sub, body: Node, buttons: [{label, value, primary, disabled}], cls, onKey })
 * Resolves with the clicked button's value (or null on cancel).
 */
export function open({ title, sub = '', body, buttons = [{ label: 'Close', value: null }], cls = '', foot = null, init = null }) {
  if (active) active.close(null);
  const ov = overlay();
  const swap = !!leaving;
  if (leaving) { leaving(); leaving = null; }
  return new Promise((resolve) => {
    const prevFocus = swap ? restoreTo : document.activeElement;
    const btns = buttons.map((b) => h('button', { class: 'btn' + (b.primary ? ' primary' : '') + (b.cls ? ' ' + b.cls : ''), disabled: b.disabled, onclick: () => close(typeof b.value === 'function' ? b.value() : b.value) }, b.label));
    const dlg = h('div', { class: 'dlg ' + cls, role: 'dialog' },
      title ? h('h2', {}, title, sub ? h('small', {}, sub) : null) : null,
      body,
      h('div', { class: 'foot' }, h('span', { class: 'grow' }, foot || ''), ...btns));
    ov.replaceChildren(dlg);
    started(); // (a question while starting, such as unsaved changes found, needs the window)
    ov.hidden = false;
    if (!swap) arrive(dlg, { dist: 4, scale: 0.97 });
    const onKey = (e) => {
      if (e.isComposing) return; // (Enter and Escape are the input method's while it composes)
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(null); }
      else if (e.key === 'Enter' && !e.shiftKey && e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'BUTTON' && !e.target.closest('[data-own-enter]')) { // (a field with a job of its own for Enter keeps it)
        const i = buttons.findIndex((b) => b.primary);
        if (i >= 0 && !btns[i].disabled) { e.preventDefault(); btns[i].click(); }
      }
    };
    ov.addEventListener('keydown', onKey, true);
    const onDown = (e) => { if (e.target === ov) close(null); };
    ov.addEventListener('mousedown', onDown);
    // The keyboard stays in the window: a click on something that takes no focus (a button that just
    // turned itself off) would leave it with the page, and Escape and Enter with it.
    const onOut = () => setTimeout(() => {
      if (closed || (document.activeElement && document.activeElement !== document.body)) return;
      dlg.tabIndex = -1;
      dlg.focus({ preventScroll: true });
    }, 0);
    ov.addEventListener('focusout', onOut);
    let closed = false;
    function close(v) {
      if (closed) return; // a click on a dialog already on its way out must not close the next one
      closed = true;
      ov.removeEventListener('keydown', onKey, true);
      ov.removeEventListener('mousedown', onDown);
      ov.removeEventListener('focusout', onOut);
      active = null;
      dlg.inert = true;
      if (!reducedMotion()) dlg.animate([{ translate: '0 0' }, { translate: '0 -4px' }], { duration: DUR_FAST, easing: EASE_IN_OUT, fill: 'forwards' });
      let gone = false; // (with reduced motion it is gone before leave() returns: nothing left to cancel)
      const cancel = leave(ov, () => { gone = true; leaving = null; ov.hidden = true; ov.replaceChildren(); }, { dist: 0 });
      if (!gone) leaving = cancel;
      restoreTo = prevFocus;
      if (prevFocus && prevFocus.focus) prevFocus.focus({ preventScroll: true });
      resolve(v);
    }
    active = { close, dlg, buttons: btns };
    if (init) init(dlg, close, btns);
    // The focus moves into the dialog (a disabled button can't take it, and the script behind must
    // never keep it: Escape and typing would go there).
    const live = btns.filter((b) => !b.disabled);
    const first = dlg.querySelector('input, select, textarea') || live.find((b) => b.classList.contains('primary')) || live[0];
    if (first) first.focus();
    else { dlg.tabIndex = -1; dlg.focus(); }
  });
}

export function isOpen() { return !!active; }

export async function confirm(title, message, okLabel = 'OK', cancelLabel = 'Cancel') {
  const v = await open({ title, body: h('div', { class: 'body' }, h('p', {}, macKeys(message))), buttons: [{ label: cancelLabel, value: false }, { label: okLabel, value: true, primary: true }] });
  return v === true;
}

export function alertBox(title, message, detail) {
  return open({ title, body: h('div', { class: 'body' }, h('p', {}, macKeys(message)), detail ? h('div', { class: 'err-text' }, detail) : null), buttons: [{ label: 'OK', value: true, primary: true }] });
}

/** Three-way choice. Returns the chosen value or null. */
export function choose(title, message, choices) {
  return open({ title, body: h('div', { class: 'body' }, h('p', {}, message)), buttons: choices });
}

export function prompt(title, label, value = '', hint = '') {
  const input = h('input', { type: 'text', value });
  return open({
    title,
    body: h('div', { class: 'body' }, h('div', { class: 'field' }, h('label', {}, label), input), hint ? h('div', { class: 'hint' }, hint) : null),
    buttons: [{ label: 'Cancel', value: null }, { label: 'OK', value: () => input.value, primary: true }],
    init: () => setTimeout(() => input.select(), 0),
  });
}
