// Notes travel with the text they are on: copied text carries the notes anchored in it, so pasted
// into another screenplay (or back after the note was deleted) the note comes with it, instead of an
// anchor with no note behind it.

/** The notes the fragment's text is anchored to, from `comments`: { id: { text, created, modified } }. */
export function notesOf(frag, comments) {
  const out = {};
  for (const f of frag || []) {
    for (const m of f.marks || []) {
      const c = m.k === 'cm' && comments && Object.hasOwn(comments, m.v) ? comments[m.v] : null;
      if (c) out[m.v] = { text: c.text || '', created: c.created || '', modified: c.modified || '' };
    }
  }
  return out;
}

/**
 * Give `comments` the notes the fragment is anchored to that it doesn't have yet (a note it has is
 * never replaced). `notes` may come from the clipboard, so only well-formed ones are taken. Returns
 * how many were added.
 */
export function adoptNotes(comments, frag, notes) {
  let n = 0;
  if (!comments || !notes || typeof notes !== 'object') return 0;
  for (const f of frag || []) {
    for (const m of f.marks || []) {
      if (m.k !== 'cm' || typeof m.v !== 'string' || m.v === '__proto__' || Object.hasOwn(comments, m.v)) continue;
      const c = Object.hasOwn(notes, m.v) ? notes[m.v] : null;
      if (!c || typeof c !== 'object' || typeof c.text !== 'string') continue;
      const str = (v) => (typeof v === 'string' ? v : '');
      comments[m.v] = { text: c.text, created: str(c.created), modified: str(c.modified) };
      n++;
    }
  }
  return n;
}
