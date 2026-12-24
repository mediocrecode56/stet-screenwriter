// A name edited where it stands (the document's title, a scene heading in its panel, a project or folder
// in the Project Manager): it becomes a field with all of it selected; Enter or going elsewhere keeps what
// was typed, Escape leaves it as it was.

/**
 * onEnd(name): the new name in one line, or null when there is nothing to change (the old one shows again).
 * onOutside(e): a press outside the field, before the edit ends with it.
 */
export function editName(el, was, { onEnd, onOutside = null }) {
  if (!el || el.isContentEditable) return;
  el.textContent = was;
  el.contentEditable = 'plaintext-only';
  el.classList.add('editing');
  el.focus();
  getSelection().selectAllChildren(el);
  const off = new AbortController(), { signal } = off;
  const finish = (keep) => {
    if (signal.aborted) return;
    off.abort();
    el.contentEditable = 'false';
    el.classList.remove('editing');
    getSelection().removeAllRanges();
    const name = keep ? el.textContent.replace(/\s+/g, ' ').trim() : '';
    el.textContent = name || was; // (shown at once: what it names follows)
    onEnd(name && name !== was ? name : null);
  };
  el.addEventListener('keydown', (e) => {
    e.stopPropagation(); // (the script's shortcuts, a list's own keys)
    if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return; // (an input method's own Enter picks a word)
    e.preventDefault();
    finish(e.key === 'Enter');
  }, { signal });
  el.addEventListener('blur', () => finish(true), { signal });
  // Any press outside ends it, one on the menus and toolbar too: they keep the focus where it is, so it would never blur.
  addEventListener('mousedown', (e) => { if (el.contains(e.target)) return; onOutside?.(e); finish(true); }, { capture: true, signal });
}
