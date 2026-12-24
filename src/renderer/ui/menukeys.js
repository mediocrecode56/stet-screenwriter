// The keyboard in an open menu, the same in every one (the menu bar's, a button's, the right-click
// menus): the arrows move a mark from row to row, Enter picks the marked one. One row is lit at a
// time, the last one the keys or the pointer chose: moving the pointer takes over from the keys.

const rowsOf = (menu) => [...menu.children].filter((r) => r.matches('.mi:not(.disabled, .off)'));
/** The row the keys have marked in `menu` (never one of a flyout's inside it), or null. */
export const marked = (menu) => rowsOf(menu).find((r) => r.classList.contains('active')) || null;

/** Mark `row` in `menu`, or none. */
export function mark(menu, row) {
  marked(menu)?.classList.remove('active');
  menu.classList.toggle('by-keys', !!row);
  if (!row) return;
  row.classList.add('active');
  if (menu._keys) return;
  menu._keys = true;
  // (a page laid out again under a resting pointer sends moves of no distance: not the writer's)
  menu.addEventListener('mousemove', (e) => { if (e.movementX || e.movementY) mark(menu, null); });
}
export const markFirst = (menu) => mark(menu, rowsOf(menu)[0]);

/** Give a key to `menu`. True when it was for it. `across`: its rows stand side by side (a row of icons). */
export function menuKey(menu, e, across = false) {
  const rows = rowsOf(menu), at = marked(menu), i = rows.indexOf(at);
  const [back, on] = across ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
  if (e.key === on) mark(menu, rows[(i + 1) % rows.length]);
  else if (e.key === back) mark(menu, rows[i < 0 ? rows.length - 1 : (i - 1 + rows.length) % rows.length]);
  else if (e.key === 'Home') mark(menu, rows[0]);
  else if (e.key === 'End') mark(menu, rows.at(-1));
  else if (e.key === 'Enter' && at) at.dispatchEvent(new MouseEvent('mouseup', { button: 0, cancelable: true })); // (as a click on it)
  else return false;
  return true;
}

/** A key that is nothing on its own: held for the next one. */
export const isModifier = (e) => ['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock'].includes(e.key);
/** This key is taken: nothing behind the menu sees it. */
export const take = (e) => { e.preventDefault(); e.stopPropagation(); };
