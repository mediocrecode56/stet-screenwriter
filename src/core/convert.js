// Turning a screenplay into prose and back (Format > Script / Prose).
//
// Each element becomes its nearest counterpart, keeping its text, styles, highlights and notes:
//
//   screenplay                         prose
//   Scene Heading                 <->  Chapter (the same 'scene' element: scene logic carries over)
//   Action, Shot                  -->  Prose
//   Character + Dialogue          -->  Dialogue: “You said eight,” Mary said.
//   Parenthetical                 -->  in the attribution: “…,” Mary said quietly. / Mary said (into the phone).
//   Transition                    -->  Scene Break
//   Prose, Quote, Epigraph        -->  Action
//   Section                       -->  Shot
//   Scene Break                   -->  Transition (CUT TO: when it has no text of its own)
//   Dialogue (“…,” Name said.)    -->  Character + Dialogue (other dialogue: Action)
//
// The writer is offered a copy in the original form first (app.js), so nothing depends on the way
// back being exact; it is exact for what this conversion wrote.

import { makeBlock, writtenText, cueName, sliceMarks, withAlign, newId } from './model.js';

const SAID = 'said';
const ADVERB = /^[a-z]+ly$/;

/** "DETECTIVE RUIZ" -> "Detective Ruiz" (Mc, O' and hyphens kept). */
export function nameCase(name) {
  return name.toLowerCase().replace(/(?<=^|[\s\-'’]|\bmc)\p{L}/gu, (c) => c.toUpperCase());
}

const shift = (marks, by) => (by ? marks.map((m) => ({ s: m.s + by, e: m.e + by, k: m.k, v: m.v })) : marks);

function block(type, text, marks = [], id = newId(), from = null) {
  let b = makeBlock(type, text, marks, id);
  if (from && from.align) b = withAlign(b, from.align);
  return b;
}

/** A screenplay's blocks as prose. */
export function scriptToProse(blocks) {
  const out = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const w = writtenText(b);
    const marks = w.length === b.text.length ? b.marks : [];
    switch (b.type) {
      case 'scene': out.push(block('scene', w, marks, b.id, b)); break;
      case 'action': out.push(block('prose', b.text, b.marks, b.id, b)); break;
      case 'shot': out.push(block('prose', w, marks, b.id, b)); break;
      case 'transition': out.push(block('break', '', [], b.id)); break;
      case 'character': case 'paren': case 'dialogue': {
        // A speech: its cue, then parentheticals and dialogue, one Dialogue paragraph each.
        let name = '';
        if (b.type === 'character') { name = nameCase(cueName(b.text).replace(/\(.*$/, '').trim()); i++; }
        let paren = null, first = true;
        for (; i < blocks.length && (blocks[i].type === 'paren' || blocks[i].type === 'dialogue'); i++) {
          const d = blocks[i];
          if (d.type === 'paren') { paren = d.text.replace(/^\(\s*|\s*\)$/g, '').trim(); continue; }
          out.push(speech(d, first ? name : '', paren));
          first = false; paren = null;
        }
        if (first && name) out.push(block('prose', name, [], newId())); // (a cue with no dialogue)
        if (paren && !first) out.push(block('prose', `(${paren})`, [], newId()));
        i--;
        break;
      }
      default: out.push(block('prose', b.text, b.marks, b.id, b));
    }
  }
  return out.length ? out : [makeBlock('prose', '')];
}

function speech(d, name, paren) {
  let text = d.text;
  if (!name) return block('speech', '“' + text + '”', shift(d.marks, 1), d.id, d);
  // “You said eight,” Mary said. A full stop becomes a comma inside the quotes; ? ! … and dashes stay.
  let cut = text.length;
  while (cut > 0 && text[cut - 1] === ' ') cut--;
  const last = text[cut - 1];
  let body = text.slice(0, cut), marks = sliceMarks(d.marks, 0, cut);
  if (last === '.' && !body.endsWith('...')) body = body.slice(0, -1) + ',';
  else if (!/[,?!…—–-]$/.test(body)) body += ',';
  let tag = ` ${name} ${SAID}`;
  if (paren) tag += ADVERB.test(paren) ? ` ${paren}` : ` (${paren})`;
  return block('speech', '“' + body + '”' + tag + '.', shift(marks, 1), d.id, d);
}

// “You said eight,” Mary said. / “Why?” Mary said quietly. / “Go,” Mary said (into the phone).
const ATTRIBUTED = /^“([\s\S]*?)” (\p{Lu}[\p{L}'’.-]*(?: \p{Lu}[\p{L}'’.-]*){0,3}) said(?: ([a-z]+ly)| \((.+)\))?\.$/u;

/** Prose's blocks as a screenplay. */
export function proseToScript(blocks) {
  const out = [];
  for (const b of blocks) {
    switch (b.type) {
      case 'scene': out.push(cap(block('scene', b.text, b.marks, b.id, b))); break;
      case 'section': out.push(cap(block('shot', b.text, b.marks, b.id, b))); break;
      case 'break': out.push(cap(block('transition', b.text || 'CUT TO:', b.text ? b.marks : [], b.id))); break;
      case 'speech': {
        const m = ATTRIBUTED.exec(b.text);
        if (!m) { out.push(block('action', b.text, b.marks, b.id, b)); break; }
        let body = m[1];
        if (body.endsWith(',')) body = body.slice(0, -1) + '.';
        out.push(cap(block('character', m[2], [], newId())));
        const paren = m[3] || m[4];
        if (paren) out.push(block('paren', `(${paren})`, [], newId()));
        out.push(block('dialogue', body, sliceMarks(b.marks, 1, 1 + m[1].length), b.id));
        break;
      }
      default: out.push(block('action', b.text, b.marks, b.id, b));
    }
  }
  return out.length ? out : [makeBlock('scene', '')];
}

// A heading, cue, transition or shot shows its text in capitals and keeps it as written (model.js).
function cap(b) {
  const up = b.text.toUpperCase();
  if (up === b.text) return b;
  const nb = { ...b, text: up, marks: up.length === b.text.length ? b.marks : [] };
  if (up.length === b.text.length) nb.cased = b.text;
  return nb;
}

/**
 * The document converted to `mode` ('prose' or 'script'): a new document object with the same identity,
 * title page and notes. A review's suggestions and page range are dropped (they point at elements that
 * changed); timecodes and scenes left out of reviews stay with the elements that kept their identity.
 */
export function convertDocument(doc, mode) {
  if ((doc.settings.mode === 'prose') === (mode === 'prose')) return doc;
  const blocks = mode === 'prose' ? scriptToProse(doc.blocks) : proseToScript(doc.blocks);
  const ids = new Set(blocks.map((b) => b.id));
  const settings = { ...doc.settings, backup: { ...doc.settings.backup } };
  if (mode === 'prose') { settings.mode = 'prose'; settings.prose = settings.prose || { preset: 'novel' }; } else delete settings.mode;
  const tp = { ...doc.titlePage };
  if (mode === 'prose' && tp.credit === 'Written by') tp.credit = 'by';
  if (mode !== 'prose' && tp.credit === 'by') tp.credit = 'Written by';
  const rv = doc.revision || {};
  const revision = { ignored: (rv.ignored || []).slice() };
  if (rv.skip) { const skip = rv.skip.filter((id) => ids.has(id)); if (skip.length) revision.skip = skip; }
  return {
    ...doc,
    settings, titlePage: tp, blocks,
    comments: { ...doc.comments },
    revision,
    timecodes: (doc.timecodes || []).filter((t) => ids.has(t.id)),
  };
}

/** Whether a document has nothing written in it yet (its title page converts as it is, so it does not count). */
export function isBlank(doc, blocks = doc.blocks) {
  return blocks.every((b) => !b.text.trim());
}
