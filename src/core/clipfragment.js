// Elements on the clipboard: a copied STET fragment ([{ type, text, marks, align?, cased? }]) checked
// and fitted to the open document before it is pasted (editor.js paste()).

import { typesOf, isProse, upper, HIGHLIGHT_COLORS, STYLES } from './model.js';
import { ALIGNS } from './format.js';

// An element of the other form of document takes its nearest counterpart, as Format > Script / Prose
// turns it (convert.js); any other becomes the plain paragraph.
const TO_PROSE = { dialogue: 'speech', transition: 'break' };
const TO_SCRIPT = { section: 'shot', break: 'transition' };

/** The element `type` is in the open document. */
function typeHere(type) {
  if (typesOf().includes(type)) return type;
  return isProse() ? TO_PROSE[type] || 'prose' : TO_SCRIPT[type] || 'action';
}

const markOk = (m, len) => m && Number.isInteger(m.s) && Number.isInteger(m.e) && m.s >= 0 && m.e > m.s && m.e <= len
  && ((m.k === 'hl' && HIGHLIGHT_COLORS.includes(m.v)) || (m.k === 'cm' && typeof m.v === 'string') || STYLES.includes(m.k));

/**
 * A fragment from the clipboard, checked and fitted: it may come from another program, another version
 * of STET or a document of the other form. Marks outside their text are dropped. null when there is
 * nothing usable in it.
 */
export function cleanFragment(frag) {
  if (!Array.isArray(frag)) return null;
  const out = [];
  for (const f of frag) {
    if (!f || typeof f.text !== 'string') continue;
    const type = typeHere(f.type);
    const text = f.text.replace(/\r\n?/g, '\n');
    const marks = (Array.isArray(f.marks) ? f.marks : []).filter((m) => markOk(m, text.length));
    const cased = typeof f.cased === 'string' ? f.cased.replace(/\r\n?/g, '\n') : null;
    const b = { type, text, marks };
    if (cased !== null && cased.length === text.length) { if (upper(type)) b.cased = cased; else b.text = cased; }
    if (type === 'transition' && f.type === 'break' && !text) b.text = 'CUT TO:';
    if (ALIGNS.includes(f.align)) b.align = f.align;
    out.push(b);
  }
  return out.length ? out : null;
}
