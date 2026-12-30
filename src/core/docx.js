// Word (.docx) import: a document as prose, shaped to STET's elements and the open preset.
//
// A .docx is a zip of XML parts. The main process unzips the parts this reads (main.js,
// doc:import-docx) and the window turns them into a document here, so the same code runs in the
// unit tests: word/document.xml (the text), styles.xml (what a paragraph's style means),
// numbering.xml (list and heading numbers), footnotes.xml, endnotes.xml and comments.xml.
//
// Nothing written is lost. Every paragraph comes in with its words, italics, bold, underlining,
// strikethrough and highlights; Word's comments, footnotes and endnotes become notes on the passage
// they belong to; tables and text boxes come in as paragraphs; tracked insertions are kept and
// tracked deletions left out (as Word shows the document with changes accepted). What is formatting
// rather than writing gives way to the preset: fonts, sizes, spacing, indents, empty paragraphs used
// as spacing, the symbol between scenes, the bold of a heading.
//
// Then the structure is read, the way a reader would:
//
//   Chapters    in this order of trust: lines that say so ("Chapter 12", "CAPÍTULO DOS", "Prologue")
//               when there are two or more; else Word's heading styles (the top level used: deeper
//               levels become Sections); else bare chapter numbers ("7", "IV", "Seven") set apart;
//               else short lines that share one heading look (centred, bold, capitals, larger type,
//               on a new page) and recur. A title under a bare number ("Chapter 1" / "The Arrival")
//               comes in as the chapter's Section, centred beneath it.
//   Title page  the document's title (Word's Title style, or a large / centred first line ahead of
//               everything) and its "by" line, when they stand apart before the text.
//   Scene Break a line of nothing but symbols ("* * *", "#", "~"), or an unusual gap of empty
//               paragraphs inside a chapter: the preset sets its own mark.
//   Dialogue    paragraphs that open with a quotation mark (or a dash, where the book writes dialogue so).
//   Quote       block quotations: Word's Quote styles, or paragraphs indented on both sides.
//   Epigraph    the italic, indented or right-aligned lines opening a chapter, ending with their source.

import { parseXml } from './fdx.js';
import { makeBlock, withAlign, normalizeMarks, emptyTitlePage, uuid } from './model.js';

export class DocxError extends Error {}

// ---- XML helpers ------------------------------------------------------------------------------

const isEl = (c) => c && typeof c !== 'string';
const kids = (el, name) => (el ? el.children.filter((c) => isEl(c) && (!name || c.name === name)) : []);
const child = (el, name) => el && el.children.find((c) => isEl(c) && c.name === name);
const val = (el, attr = 'w:val') => (el ? el.attrs[attr] : undefined);
const num = (v) => (v == null || v === '' || isNaN(+v) ? null : +v);
/** A Word on/off property: present means on, unless its value says off. */
const onOff = (el) => (el ? !/^(0|false|off|none)$/i.test(val(el) ?? 'true') : undefined);

function textOf(el) {
  let s = '';
  for (const c of el.children) s += typeof c === 'string' ? c : textOf(c);
  return s;
}

// ---- styles -----------------------------------------------------------------------------------

function readRpr(rPr) {
  if (!rPr) return {};
  const o = {};
  const b = onOff(child(rPr, 'w:b')); if (b !== undefined) o.b = b;
  const i = onOff(child(rPr, 'w:i')); if (i !== undefined) o.i = i;
  const u = child(rPr, 'w:u'); if (u) o.u = !/^none$/i.test(val(u) || 'single');
  const strike = onOff(child(rPr, 'w:strike')), s = strike || (onOff(child(rPr, 'w:dstrike')) ?? strike); if (s !== undefined) o.s = s;
  const caps = onOff(child(rPr, 'w:caps')); if (caps !== undefined) o.caps = caps;
  const sz = num(val(child(rPr, 'w:sz'))); if (sz) o.sz = sz;
  const hl = val(child(rPr, 'w:highlight')); if (hl) o.hl = hl;
  return o;
}

function readPpr(pPr) {
  if (!pPr) return {};
  const o = {};
  const jc = val(child(pPr, 'w:jc')); if (jc) o.jc = jc;
  const ind = child(pPr, 'w:ind');
  if (ind) {
    const left = num(ind.attrs['w:left'] ?? ind.attrs['w:start']); if (left != null) o.left = left;
    const right = num(ind.attrs['w:right'] ?? ind.attrs['w:end']); if (right != null) o.right = right;
    const hang = num(ind.attrs['w:hanging']); if (hang != null) o.hanging = hang;
  }
  const ol = num(val(child(pPr, 'w:outlineLvl'))); if (ol != null && ol < 9) o.outline = ol;
  const pb = onOff(child(pPr, 'w:pageBreakBefore')); if (pb !== undefined) o.pageBreak = pb;
  const numPr = child(pPr, 'w:numPr');
  if (numPr) o.num = { id: val(child(numPr, 'w:numId')), lvl: num(val(child(numPr, 'w:ilvl'))) || 0 };
  return o;
}

/** styles.xml -> { para(id), char(id), defaults }: each style's properties with what it is based on. */
function readStyles(xml) {
  const raw = new Map();
  let defaults = {};
  if (xml) {
    const root = child(parseXml(xml), 'w:styles');
    const dd = child(root, 'w:docDefaults');
    defaults = readRpr(child(child(dd, 'w:rPrDefault'), 'w:rPr'));
    for (const s of kids(root, 'w:style')) {
      const id = s.attrs['w:styleId'];
      if (!id) continue;
      raw.set(id, {
        type: s.attrs['w:type'] || 'paragraph',
        name: (val(child(s, 'w:name')) || id).toLowerCase(),
        basedOn: val(child(s, 'w:basedOn')),
        p: readPpr(child(s, 'w:pPr')),
        r: readRpr(child(s, 'w:rPr')),
        isDefault: /^(1|true)$/.test(s.attrs['w:default'] || ''),
      });
    }
  }
  const resolved = new Map();
  const get = (id, depth = 0) => {
    if (!id || !raw.has(id) || depth > 20) return null;
    if (resolved.has(id)) return resolved.get(id);
    const s = raw.get(id), base = get(s.basedOn, depth + 1);
    const out = { name: s.name, p: { ...(base ? base.p : {}), ...s.p }, r: { ...(base ? base.r : {}), ...s.r } };
    // A heading style says what it is in its name, whatever its outline level.
    const hm = /^heading\s*(\d)$/.exec(out.name);
    if (hm && out.p.outline == null) out.p.outline = +hm[1] - 1;
    resolved.set(id, out);
    return out;
  };
  const defPara = [...raw.entries()].find(([, s]) => s.type === 'paragraph' && s.isDefault)?.[0];
  return { get: (id) => get(id || defPara) || { name: 'normal', p: {}, r: {} }, defaults };
}

// ---- numbering --------------------------------------------------------------------------------

const ROMAN = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
function roman(n) { let s = ''; for (const [v, r] of ROMAN) while (n >= v) { s += r; n -= v; } return s; }
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
function numWords(n) {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
  return String(n);
}
const ORD = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' };
function ordinalWords(n) {
  const w = numWords(n);
  const last = w.split('-').pop();
  const o = ORD[last] || (last.endsWith('y') ? last.slice(0, -1) + 'ieth' : last + 'th');
  return w.slice(0, w.length - last.length) + o;
}
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function formatNumber(n, fmt) {
  switch (fmt) {
    case 'upperRoman': return roman(n).toUpperCase();
    case 'lowerRoman': return roman(n);
    case 'upperLetter': return String.fromCharCode(65 + ((n - 1) % 26)).repeat(Math.floor((n - 1) / 26) + 1);
    case 'lowerLetter': return String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.floor((n - 1) / 26) + 1);
    case 'decimalZero': return n < 10 ? '0' + n : String(n);
    case 'ordinal': return n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
    case 'cardinalText': return cap1(numWords(n));
    case 'ordinalText': return cap1(ordinalWords(n));
    case 'none': return '';
    default: return String(n);
  }
}

/** numbering.xml -> label(numId, lvl): the next list or heading label ("3.", "•", "Chapter Two"). */
function readNumbering(xml) {
  const abstracts = new Map(), nums = new Map();
  if (xml) {
    const root = child(parseXml(xml), 'w:numbering');
    for (const a of kids(root, 'w:abstractNum')) {
      const lv = new Map();
      for (const l of kids(a, 'w:lvl')) {
        lv.set(num(l.attrs['w:ilvl']) || 0, { start: num(val(child(l, 'w:start'))) ?? 1, fmt: val(child(l, 'w:numFmt')) || 'decimal', text: val(child(l, 'w:lvlText')) ?? '' });
      }
      abstracts.set(a.attrs['w:abstractNumId'], lv);
    }
    for (const n of kids(root, 'w:num')) {
      const starts = new Map();
      for (const o of kids(n, 'w:lvlOverride')) {
        const s = num(val(child(o, 'w:startOverride')));
        if (s != null) starts.set(num(o.attrs['w:ilvl']) || 0, s);
      }
      nums.set(n.attrs['w:numId'], { abs: val(child(n, 'w:abstractNumId')), starts });
    }
  }
  const counters = new Map(); // per abstract list: the count at each level
  return (numId, lvl) => {
    const n = nums.get(numId);
    if (!n || numId === '0') return null;
    const levels = abstracts.get(n.abs);
    const L = levels && levels.get(lvl);
    if (!L) return null;
    let c = counters.get(n.abs);
    if (!c) counters.set(n.abs, (c = []));
    for (let k = 0; k <= lvl; k++) if (c[k] == null) { const lk = levels.get(k); c[k] = (n.starts.get(k) ?? (lk ? lk.start : 1)) - (k === lvl ? 1 : 0); }
    c[lvl]++;
    c.length = lvl + 1; // deeper levels start again
    if (L.fmt === 'bullet') return '•';
    return L.text.replace(/%(\d)/g, (_, d) => { const k = +d - 1, lk = levels.get(k); return formatNumber(c[k] ?? 1, k === lvl ? L.fmt : lk ? lk.fmt : 'decimal'); });
  };
}

// ---- notes: comments, footnotes, endnotes ----------------------------------------------------

function paragraphsText(el) {
  const out = [];
  const walk = (e) => {
    for (const c of kids(e)) {
      if (c.name === 'w:p') {
        let s = '';
        const run = (x) => {
          for (const k of kids(x)) {
            if (k.name === 'w:t') s += textOf(k);
            else if (k.name === 'w:tab') s += ' ';
            else if (k.name === 'w:br' || k.name === 'w:cr') s += '\n';
            else if (k.name === 'w:del' || k.name === 'w:delText' || k.name === 'w:instrText' || k.name === 'w:footnoteRef' || k.name === 'w:endnoteRef' || k.name === 'w:annotationRef') continue;
            else run(k);
          }
        };
        run(c);
        out.push(s.replace(/[ \t]+/g, ' ').trim());
      } else walk(c);
    }
  };
  walk(el);
  return out.filter(Boolean).join('\n');
}

function readNotes(xml, rootName, itemName) {
  const map = new Map();
  if (!xml) return map;
  const root = child(parseXml(xml), rootName);
  for (const n of kids(root, itemName)) {
    const type = n.attrs['w:type'];
    if (type === 'separator' || type === 'continuationSeparator' || type === 'continuationNotice') continue;
    map.set(n.attrs['w:id'], { text: paragraphsText(n), author: n.attrs['w:author'] || '', date: n.attrs['w:date'] || '' });
  }
  return map;
}

// ---- paragraphs -------------------------------------------------------------------------------

const HL = {
  yellow: 'yellow', darkYellow: 'yellow', green: 'green', darkGreen: 'green', brightGreen: 'green',
  cyan: 'blue', blue: 'blue', darkBlue: 'blue', darkCyan: 'blue', magenta: 'pink', darkMagenta: 'pink',
  red: 'red', darkRed: 'red',
};

/**
 * The body's paragraphs, each { chars: [{ c, b, i, u, s, hl, cm }], style, p (properties), label,
 * size, pageBreak, breakAfter }; '\f' in chars is a page break inside a paragraph.
 */
function readBody(body, ctx) {
  const out = [];
  const boxes = []; // text boxes met inside a paragraph: their paragraphs follow it

  function paragraph(pEl) {
    const pPr = child(pEl, 'w:pPr');
    const own = readPpr(pPr);
    const sid = val(child(pPr, 'w:pStyle'));
    const style = ctx.styles.get(sid);
    const p = { ...style.p, ...own };
    const baseR = { ...ctx.styles.defaults, ...style.r, ...readRpr(child(pPr, 'w:rPr')) };
    // A paragraph's own mark properties (the pilcrow's) say nothing of its text, except its size.
    const para = { chars: [], style: style.name, p, table: ctx.inTable > 0, label: null, pageBreak: !!p.pageBreak, breakAfter: false, sizes: new Map() };
    const numPr = own.num || style.p.num;
    if (numPr && numPr.id && numPr.id !== '0') para.label = ctx.label(numPr.id, numPr.lvl || 0);
    if (child(pPr, 'w:sectPr')) {
      const t = val(child(child(pPr, 'w:sectPr'), 'w:type'));
      if (t !== 'continuous') para.breakAfter = true;
    }
    const open = ctx.open; // comments open at this point (a comment can run over several paragraphs)
    const push = (text, f) => {
      for (const c of text) {
        para.chars.push({ c: f.caps ? c.toUpperCase() : c, b: !!f.b, i: !!f.i, u: !!f.u, s: !!f.s, hl: HL[f.hl] || null, cm: open.size ? [...open] : null });
        if (c.trim()) para.sizes.set(f.sz || 24, (para.sizes.get(f.sz || 24) || 0) + 1);
      }
    };
    const note = (id, map, kind) => {
      const n = map.get(id);
      if (!n) return;
      // On the word it follows (or, at the start, the next one).
      const cid = ctx.addNote(`${kind}: ${n.text}`, n.date);
      const ch = para.chars;
      let z = ch.length;
      while (z > 0 && !ch[z - 1].c.trim()) z--;
      let a = z;
      while (a > 0 && ch[a - 1].c.trim() && ch[a - 1].c !== '\f') a--;
      if (z > a) for (let k = a; k < z; k++) ch[k].cm = (ch[k].cm || []).concat(cid);
      else ctx.pendingNote = cid;
    };
    const runs = (el, f) => {
      for (const c of kids(el)) {
        switch (c.name) {
          case 'w:r': {
            const rPr = child(c, 'w:rPr');
            const cs = val(child(rPr, 'w:rStyle'));
            const rf = { ...f, ...(cs ? ctx.styles.get(cs).r : {}), ...readRpr(rPr) };
            for (const k of kids(c)) {
              const before = para.chars.length;
              switch (k.name) {
                case 'w:t': push(textOf(k).normalize('NFC'), rf); break; // (accents on their letters: core/plaintext.js)
                case 'w:tab': case 'w:ptab': push('\t', rf); break;
                case 'w:br': push(val(k, 'w:type') === 'page' || val(k, 'w:type') === 'column' ? '\f' : '\n', rf); break;
                case 'w:cr': push('\n', rf); break;
                case 'w:noBreakHyphen': push('-', rf); break;
                case 'w:sym': {
                  const code = parseInt(k.attrs['w:char'] || '', 16);
                  if (code) push(String.fromCodePoint(code >= 0xf000 ? code - 0xf000 : code), rf);
                  break;
                }
                case 'w:footnoteReference': note(k.attrs['w:id'], ctx.footnotes, `Footnote ${++ctx.footN}`); break;
                case 'w:endnoteReference': note(k.attrs['w:id'], ctx.endnotes, `Endnote ${++ctx.endN}`); break;
                case 'w:drawing': case 'w:pict': case 'w:object': case 'mc:AlternateContent': drawing(k); break;
                default: break; // delText, instrText, fldChar, lastRenderedPageBreak, softHyphen...
              }
              if (ctx.pendingNote && para.chars.length > before && para.chars.slice(before).some((x) => x.c.trim())) {
                // A note that came before any word: on the first word after it.
                let k2 = before;
                while (k2 < para.chars.length && !para.chars[k2].c.trim()) k2++;
                for (; k2 < para.chars.length && para.chars[k2].c.trim(); k2++) para.chars[k2].cm = (para.chars[k2].cm || []).concat(ctx.pendingNote);
                ctx.pendingNote = null;
              }
            }
            break;
          }
          case 'w:del': case 'w:moveFrom': case 'w:pPr': case 'w:rPr': break;
          case 'w:commentRangeStart': if (ctx.comments.has(c.attrs['w:id'])) open.add(ctx.commentId(c.attrs['w:id'])); break;
          case 'w:commentRangeEnd': open.delete(ctx.commentId(c.attrs['w:id'])); break;
          case 'w:commentReference': {
            // A comment with no range (or one already closed) still belongs here: on the word before.
            const id = ctx.commentId(c.attrs['w:id']);
            if (id && !para.chars.some((x) => x.cm && x.cm.includes(id)) && !ctx.anchored.has(id)) {
              const ch = para.chars;
              let z = ch.length; while (z > 0 && !ch[z - 1].c.trim()) z--;
              let a = z; while (a > 0 && ch[a - 1].c.trim()) a--;
              for (let k = a; k < z; k++) ch[k].cm = (ch[k].cm || []).concat(id);
            }
            break;
          }
          case 'm:oMath': case 'm:oMathPara': push(kids(c).length ? mathText(c) : '', f); break;
          case 'mc:AlternateContent': {
            const choice = child(c, 'mc:Choice') || child(c, 'mc:Fallback');
            if (choice) runs(choice, f);
            break;
          }
          default: runs(c, f); // hyperlinks, insertions, smart tags, fields, content controls
        }
      }
    };
    const mathText = (m) => { let s = ''; const w = (e) => { for (const k of kids(e)) { if (k.name === 'm:t') s += textOf(k); else w(k); } }; w(m); return s; };
    const drawing = (d) => {
      // Word writes a text box twice (mc:Choice and mc:Fallback): only the first is read.
      const choice = d.name === 'mc:AlternateContent' ? child(d, 'mc:Choice') || child(d, 'mc:Fallback') : d;
      const found = [];
      const find = (e) => { for (const k of kids(e)) { if (k.name === 'w:txbxContent') found.push(k); else if (k.name !== 'mc:Fallback') find(k); } };
      find(choice || d);
      if (found.length) boxes.push(...found);
      else ctx.pictures++;
    };
    for (const c of kids(pEl)) {
      if (c.name === 'w:pPr') continue;
      runs({ children: [c] }, baseR);
    }
    for (const x of para.chars) if (x.cm) for (const id of x.cm) ctx.anchored.add(id);
    out.push(para);
    if (boxes.length) { const b = boxes.splice(0); for (const box of b) blockLevel(box); }
  }

  function blockLevel(el) {
    for (const c of kids(el)) {
      switch (c.name) {
        case 'w:p': paragraph(c); break;
        case 'w:tbl':
          ctx.tables++;
          ctx.inTable++;
          for (const tr of kids(c, 'w:tr')) for (const tc of kids(tr, 'w:tc')) blockLevel(tc);
          ctx.inTable--;
          break;
        case 'w:del': case 'w:moveFrom': case 'w:sectPr': case 'w:tblPr': case 'w:tblGrid': case 'w:trPr': case 'w:tcPr': break;
        case 'mc:AlternateContent': { const ch = child(c, 'mc:Choice') || child(c, 'mc:Fallback'); if (ch) blockLevel(ch); break; }
        default: blockLevel(c); // content controls, custom XML, insertions
      }
    }
  }
  blockLevel(body);
  return out;
}

/** Splits paragraphs at page breaks inside them (what follows starts a new page), and at an empty line
 *  made of line breaks: a writer who ends paragraphs with Shift+Enter twice still has paragraphs. */
function splitParagraphs(paras) {
  const out = [];
  let carry = false; // a page break that ended the paragraph before
  for (const p of paras) {
    // pieces: [{ chars, page }]: page says whether a page break came before it
    const pieces = [{ chars: [], page: false }];
    const ch = p.chars;
    for (let k = 0; k < ch.length; k++) {
      const c = ch[k].c;
      if (c === '\f') { pieces.push({ chars: [], page: true }); continue; }
      if (c === '\n') {
        let j = k + 1;
        while (j < ch.length && (ch[j].c === ' ' || ch[j].c === '\t')) j++;
        if (j < ch.length && ch[j].c === '\n') {
          while (j < ch.length && /^[\s]$/.test(ch[j].c) && ch[j].c !== '\f') j++;
          pieces.push({ chars: [], page: false });
          k = j - 1;
          continue;
        }
      }
      pieces[pieces.length - 1].chars.push(ch[k]);
    }
    let page = p.pageBreak || carry, labelled = false;
    carry = false;
    pieces.forEach((pc, k) => {
      if (pc.page) page = true;
      const last = k === pieces.length - 1;
      if (!pc.chars.some((x) => x.c.trim()) && pieces.length > 1) { if (last && page && pc.page) carry = true; return; }
      out.push({ ...p, chars: pc.chars, pageBreak: page, label: labelled ? null : p.label, breakAfter: last ? p.breakAfter : false });
      labelled = true;
      page = false;
    });
    if (page && !carry && pieces.length > 1) carry = true;
  }
  return out;
}

// ---- reading the structure --------------------------------------------------------------------

const NUMWORD = '(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|final|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|veinte|un|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn)';
const NUMERAL = `(?:\\d{1,4}|[ivxlcdm]{1,8}|${NUMWORD}(?:[\\s-]+${NUMWORD})*)`;
const CHAPTER_WORD = '(?:chapter|chap\\.|ch\\.|cap[ií]tulo|cap\\.|chapitre|kapitel|capitolo|hoofdstuk|rozdzia[łl]|глава)';
const KEYWORD = new RegExp(`^${CHAPTER_WORD}\\s*${NUMERAL}?\\b`, 'iu');
const KEYWORD_BARE = new RegExp(`^${CHAPTER_WORD}\\s*${NUMERAL}?[\\s.:—–-]*$`, 'iu');
const SPECIAL = /^(prologue|prólogo|prologo|epilogue|epílogo|epilogo|interlude|interludio|preface|prefacio|préface|foreword|introduction|introducción|introduccion|afterword|epilogo|acknowledge?ments|agradecimientos|author['’]?s note|nota del autor|note from the author|coda|(?:part|parte|partie|teil|book|libro|livre)\s+\S+)\b/iu;
const BARE_NUM = new RegExp(`^${NUMERAL}[.:]?$`, 'iu');
const SYMBOLS = /^[\s*#~•·◆◇❖✦✧❦❧☙§=_\-—–.oO+⁂※◊○●♦❀✿]+$/u;
const SENTENCE_END = /[.,;:]["”’»)\]]?$/;
const QUOTE_OPEN = /^[“"«„‹»]/;
const DASH_OPEN = /^[—–―]\s?\S/;
const SINGLE_OPEN = /^‘/;

const plainText = (p) => p.chars.map((x) => x.c).join('');
const words = (s) => (s.trim() ? s.trim().split(/\s+/).length : 0);

function features(p, body) {
  const text = plainText(p).replace(/[\t\n]+/g, ' ').replace(/ {2,}/g, ' ').trim();
  const letters = p.chars.filter((x) => /\p{L}/u.test(x.c));
  const visible = p.chars.filter((x) => x.c.trim());
  let size = 0, most = -1;
  for (const [sz, n] of p.sizes) if (n > most) { most = n; size = sz; }
  const jc = p.p.jc;
  const align = jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : jc === 'both' || jc === 'distribute' ? 'justify' : 'left';
  const f = {
    text,
    words: words(text),
    empty: !text,
    align,
    boldAll: visible.length > 0 && visible.every((x) => x.b),
    italicAll: visible.length > 0 && visible.every((x) => x.i),
    capsAll: letters.length >= 3 && letters.every((x) => x.c === x.c.toUpperCase() && x.c !== x.c.toLowerCase()),
    size,
    bigger: body && size >= body + 4, // two points or more above the text
    outline: p.p.outline ?? null,
    title: /^title$/.test(p.style),
    subtitle: /^subtitle$/.test(p.style),
    quoteStyle: /quote|block\s*text|blockquote|cita/.test(p.style),
    epigraphStyle: /epigraph|epígrafe|epigrafe/.test(p.style),
    left: p.p.left || 0, right: p.p.right || 0,
    list: !!p.label && p.p.outline == null,
    toc: /^toc\s*\d|^table of contents|^contents/.test(p.style),
  };
  f.short = f.words > 0 && f.words <= 12 && text.length <= 100;
  f.noEnd = !SENTENCE_END.test(text);
  f.headLook = f.align === 'center' || f.boldAll || f.capsAll || f.bigger || f.outline != null;
  f.keyword = f.words <= 16 && KEYWORD.test(text) && (f.noEnd || f.headLook || KEYWORD_BARE.test(text));
  f.bareKeyword = KEYWORD_BARE.test(text);
  f.special = f.short && SPECIAL.test(text) && f.noEnd;
  f.bareNum = BARE_NUM.test(text) && f.words <= 4;
  // (a lone dash is a table's empty cell or a pause, not a break: a break has a star-like mark, or three marks)
  const marks = text.replace(/\s/g, '');
  f.symbols = !p.table && ((!f.empty && text.length <= 24 && SYMBOLS.test(text) && !/^[.oO]+$/.test(marks) && (/[*#~•·◆◇❖✦✧❦❧☙§⁂※◊○●♦❀✿+]/u.test(text) || marks.length >= 3))
    || (/^[.…](\s*[.…])*$/.test(text) && f.align === 'center'));
  return f;
}

/** The most common value of fn over items (ignoring null), or null. */
function mode(items, fn, weight = () => 1) {
  const m = new Map();
  for (const x of items) { const v = fn(x); if (v != null) m.set(v, (m.get(v) || 0) + weight(x)); }
  let best = null, n = -1;
  for (const [v, c] of m) if (c > n) { n = c; best = v; }
  return best;
}

/** Which paragraphs are chapters, which are sections: { chapters: Set, sections: Set, how }. */
function findChapters(P) {
  const nonEmpty = P.map((p, i) => i).filter((i) => !P[i].f.empty && !P[i].table); // (a table's cells are never headings)
  const chapters = new Set(), sections = new Set();
  const specials = () => nonEmpty.filter((i) => P[i].f.special && (P[i].f.headLook || P[i].newPage));

  // 1. Lines that say they are chapters.
  const kw = nonEmpty.filter((i) => P[i].f.keyword);
  if (kw.length >= 2) {
    for (const i of kw) chapters.add(i);
    for (const i of specials()) chapters.add(i);
    // Chapters set in a heading style: the others of that level are chapters too ("Prologue", unnumbered ones).
    const lvl = mode(kw.map((i) => P[i].f), (f) => f.outline);
    if (lvl != null && kw.filter((i) => P[i].f.outline === lvl).length >= kw.length / 2) {
      for (const i of nonEmpty) if (P[i].f.outline === lvl && P[i].f.short) chapters.add(i);
      for (const i of nonEmpty) if (P[i].f.outline != null && P[i].f.outline > lvl && !chapters.has(i)) sections.add(i);
    }
    return { chapters, sections, how: 'keywords' };
  }

  // 2. Word's heading styles: the top level used is the chapters (one lone heading before everything
  //    else at the top is the document's title, and the level under it is the chapters).
  const heads = nonEmpty.filter((i) => P[i].f.outline != null && !P[i].f.title && P[i].f.words <= 20);
  if (heads.length) {
    const levels = [...new Set(heads.map((i) => P[i].f.outline))].sort((a, b) => a - b);
    let L = levels[0], title = null;
    const top = heads.filter((i) => P[i].f.outline === L);
    if (top.length === 1 && levels.length > 1 && top[0] === heads[0] && top[0] === nonEmpty[0] && heads.filter((i) => P[i].f.outline === levels[1]).length >= 2) { L = levels[1]; title = top[0]; }
    for (const i of heads) {
      if (i === title) continue;
      if (P[i].f.outline === L) chapters.add(i);
      else if (P[i].f.outline > L) sections.add(i);
      else chapters.add(i); // a part above the chapters is a page of its own: a chapter heading
    }
    for (const i of specials()) if (!sections.has(i)) chapters.add(i);
    return { chapters, sections, how: 'headings', title };
  }

  // 3. Bare chapter numbers, set apart.
  const nums = nonEmpty.filter((i) => P[i].f.bareNum && (P[i].f.headLook || P[i].newPage) && !P[i].f.list);
  if (nums.length >= 2) {
    for (const i of nums) chapters.add(i);
    for (const i of specials()) chapters.add(i);
    return { chapters, sections, how: 'numbers' };
  }

  // 4. Short lines that share one heading look and recur, with text between them.
  const cand = nonEmpty.filter((i) => {
    const f = P[i].f;
    return f.short && f.noEnd && !f.list && !f.symbols && (f.headLook || P[i].newPage && f.words <= 8) && !QUOTE_OPEN.test(f.text);
  });
  const groups = new Map();
  for (const i of cand) {
    const f = P[i].f;
    const sig = [f.align === 'center', f.boldAll, f.capsAll, f.bigger].join();
    if (!groups.has(sig)) groups.set(sig, []);
    groups.get(sig).push(i);
  }
  let best = null, bestScore = 0;
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    // Real headings have text between them: count those followed by a paragraph that is not a candidate.
    const set = new Set(g);
    const spaced = g.filter((i) => { const n = nonEmpty.find((j) => j > i); return n != null && !set.has(n) && P[n].f.words > 12; }).length;
    if (spaced < Math.max(2, g.length * 0.6)) continue;
    const score = spaced + g.filter((i) => P[i].newPage).length;
    if (score > bestScore) { best = g; bestScore = score; }
  }
  if (best) {
    for (const i of best) chapters.add(i);
    for (const i of specials()) chapters.add(i);
    return { chapters, sections, how: 'formatting' };
  }
  for (const i of specials()) chapters.add(i);
  return { chapters, sections, how: chapters.size ? 'formatting' : 'none' };
}

// ---- building blocks --------------------------------------------------------------------------

/** chars -> { text, marks } with spacing tidied the way STET keeps it. `drop` leaves out styles a heading's look covers. */
function toTextMarks(chars, drop = {}) {
  // Tabs and runs of spaces become one space; spacing around hard line ends goes; nothing at either end.
  const out = [];
  for (const x of chars) {
    let c = x.c === '\t' ? ' ' : x.c === '\f' ? '\n' : x.c;
    if (c === '\r') c = '\n';
    if (c === ' ' && (!out.length || out[out.length - 1].c === ' ' || out[out.length - 1].c === '\n')) continue;
    if (c === '\n') { while (out.length && out[out.length - 1].c === ' ') out.pop(); if (!out.length || out[out.length - 1].c === '\n' && out.length > 1 && out[out.length - 2].c === '\n') continue; }
    out.push({ ...x, c });
  }
  while (out.length && /\s/.test(out[out.length - 1].c)) out.pop();
  while (out.length && /\s/.test(out[0].c)) out.shift();
  const text = out.map((x) => x.c).join('');
  const at = [0]; // where each character starts in the text (an emoji, or "ß" in capitals, is two long)
  for (const x of out) at.push(at.at(-1) + x.c.length);
  const marks = [];
  const span = (k, test, v = 1) => {
    let s = -1;
    for (let n = 0; n <= out.length; n++) {
      const on = n < out.length && test(out[n]);
      if (on && s < 0) s = n;
      else if (!on && s >= 0) { marks.push({ s: at[s], e: at[n], k, v }); s = -1; }
    }
  };
  for (const k of ['b', 'i', 'u', 's']) if (!drop[k]) span(k, (x) => x[k]);
  for (const color of new Set(out.map((x) => x.hl).filter(Boolean))) span('hl', (x) => x.hl === color, color);
  for (const id of new Set(out.flatMap((x) => x.cm || []))) span('cm', (x) => !!x.cm && x.cm.includes(id), id);
  return { text, marks: normalizeMarks(marks) };
}

/**
 * The parts of a .docx -> { blocks (prose elements), titlePage, comments, warnings, chapters, how }.
 * parts: { document, styles?, numbering?, footnotes?, endnotes?, comments? } as XML text.
 * Throws DocxError when it is not a Word document.
 */
export function parseDocx(parts) {
  const xml = parts && parts.document;
  if (typeof xml !== 'string' || !/<w:document[\s>]/.test(xml)) throw new DocxError('This is not a Word (.docx) document.');
  const body = child(child(parseXml(xml), 'w:document'), 'w:body');
  if (!body) throw new DocxError('This Word document has no text in it.');

  const comments = {};
  const commentIds = new Map();
  const wordComments = readNotes(parts.comments, 'w:comments', 'w:comment');
  const now = new Date().toISOString();
  const ctx = {
    styles: readStyles(parts.styles),
    label: readNumbering(parts.numbering),
    footnotes: readNotes(parts.footnotes, 'w:footnotes', 'w:footnote'),
    endnotes: readNotes(parts.endnotes, 'w:endnotes', 'w:endnote'),
    comments: wordComments,
    open: new Set(), inTable: 0, footN: 0, endN: 0, pictures: 0, tables: 0, pendingNote: null, anchored: new Set(),
    addNote(text, date) {
      const id = uuid().slice(0, 8);
      comments[id] = { text, created: date || now, modified: date || now };
      return id;
    },
    commentId(wid) {
      if (!commentIds.has(wid)) {
        const c = wordComments.get(wid);
        commentIds.set(wid, c ? this.addNote(c.author ? `${c.author}: ${c.text}` : c.text, c.date) : null);
      }
      return commentIds.get(wid);
    },
  };

  let paras = splitParagraphs(readBody(body, ctx));
  // A list's number or bullet is part of what was written there.
  // (an empty list item is nothing: its lone bullet or the gap it leaves would read as a scene break; a chapter
  // heading whose whole text is its number is one)
  const nothing = (p) => p.label && p.p.outline == null && !/\p{L}{2}/u.test(p.label) && !p.chars.some((x) => x.c.trim());
  paras = paras.filter((p) => !nothing(p) || p.pageBreak || p.breakAfter);
  for (const p of paras) if (p.label && !nothing(p)) p.chars = [...p.label].map((c) => ({ c, b: false, i: false, u: false, s: false, hl: null, cm: null })).concat([{ c: ' ' }], p.chars);

  // The text's own size: the one most of the longer paragraphs are set in.
  const bodySize = mode(paras, (p) => { let s = null, n = -1; for (const [k, v] of p.sizes) if (v > n) { n = v; s = k; } return s; }, (p) => (p.chars.length >= 40 ? p.chars.length : 0));
  let P = paras.map((p, i) => ({ ...p, f: features(p, bodySize), newPage: i === 0 || p.pageBreak || (i > 0 && paras[i - 1].breakAfter) }));
  // Word's table of contents: its page numbers mean nothing here, and the Chapters panel lists the chapters.
  const toc = P.filter((p) => p.f.toc && !p.f.empty).length;
  if (toc) P = P.filter((p) => !p.f.toc);
  // A page break on an empty paragraph moves to the next paragraph with words.
  for (let i = 0; i < P.length - 1; i++) if (P[i].f.empty && P[i].newPage && i > 0) P[i + 1].newPage = true;

  const { chapters, sections, how, title: headTitle = null } = findChapters(P);
  const nonEmpty = P.map((p, i) => i).filter((i) => !P[i].f.empty);
  const firstChapter = nonEmpty.find((i) => chapters.has(i));

  // ---- title page: the title and its "by" line, standing apart ahead of the text.
  const titlePage = emptyTitlePage('', 'prose');
  const front = nonEmpty.filter((i) => firstChapter == null || i < firstChapter).slice(0, 8);
  const used = new Set();
  {
    const cands = front.slice(0, 3).filter((i) => !chapters.has(i) && !sections.has(i));
    const t = headTitle ?? cands.find((i) => P[i].f.title) ?? cands.find((i) => P[i].f.short && P[i].f.noEnd && (P[i].f.bigger || P[i].f.align === 'center' && (P[i].f.boldAll || P[i].f.capsAll || P[i].f.outline != null)) && i === nonEmpty[0]);
    if (t != null) {
      const after = nonEmpty.find((j) => j > t);
      // A title is a title when something sets it apart: the chapters come after it, or a page, or the "by" line.
      const by = after != null && /^by\s+\S/i.test(P[after].f.text) && P[after].f.short ? after : null;
      const sub = after != null && P[after].f.subtitle ? after : null;
      if (P[t].f.title || t === headTitle || by != null || firstChapter != null || (after != null && P[after].newPage)) {
        titlePage.title = P[t].f.text;
        used.add(t);
        if (by != null) { titlePage.author = P[by].f.text.replace(/^by\s+/i, ''); used.add(by); }
        else if (sub != null) {
          const next = nonEmpty.find((j) => j > sub);
          if (next != null && /^by\s+\S/i.test(P[next].f.text) && P[next].f.short) { titlePage.author = P[next].f.text.replace(/^by\s+/i, ''); used.add(next); }
        }
      }
    }
  }

  // ---- empty paragraphs: spacing, or a scene break where the gap is unusual.
  const gaps = [];
  for (let k = 0; k < nonEmpty.length - 1; k++) gaps.push(nonEmpty[k + 1] - nonEmpty[k] - 1);
  const usual = mode(gaps, (g) => g) ?? 0;
  const breakGap = (g) => (usual === 0 ? g >= 1 : g > usual);
  // If most gaps are unusual it is just loose spacing, not breaks.
  const unusual = gaps.filter(breakGap).length;
  const gapBreaks = unusual > 0 && unusual <= Math.max(2, gaps.length * 0.25);

  // Dialogue opening with a dash, where the book writes it so.
  const dashDialogue = nonEmpty.filter((i) => DASH_OPEN.test(P[i].f.text)).length >= 3;
  const singleDialogue = nonEmpty.filter((i) => SINGLE_OPEN.test(P[i].f.text)).length >= 3;
  const bodyLeft = mode(nonEmpty.map((i) => P[i]), (p) => p.f.left, (p) => p.f.words) || 0;

  const blocks = [];
  const kinds = []; // the source paragraph of each block
  const add = (type, chars, src, align = null, drop = {}) => {
    const { text, marks } = toTextMarks(chars, drop);
    if (!text && type !== 'break') return;
    let b = makeBlock(type, text, marks);
    if (align) b = withAlign(b, align);
    blocks.push(b);
    kinds.push(src);
  };
  const lastType = () => (blocks.length ? blocks[blocks.length - 1].type : null);

  let prevNonEmpty = -1;
  let epigraphOpen = true; // at the start of the document or a chapter: an epigraph may follow
  for (const i of nonEmpty) {
    const p = P[i], f = p.f;
    const gap = prevNonEmpty >= 0 && !p.table && !P[prevNonEmpty].table ? i - prevNonEmpty - 1 : 0; // (rows of a table are no gap)
    prevNonEmpty = i;
    if (used.has(i)) continue;
    if (chapters.has(i)) {
      if (lastType() === 'break') { blocks.pop(); kinds.pop(); }
      add('scene', p.chars, i, null, { b: f.boldAll, u: f.boldAll && p.chars.every((x) => !x.c.trim() || x.u), i: f.italicAll });
      epigraphOpen = true;
      continue;
    }
    const prevType = lastType();
    // A title under a bare chapter number: the chapter's own subtitle, centred beneath it.
    if (prevType === 'scene' && kinds.length && (P[kinds[kinds.length - 1]].f.bareKeyword || P[kinds[kinds.length - 1]].f.bareNum || P[kinds[kinds.length - 1]].f.special)
      && f.short && f.noEnd && (f.headLook || sections.has(i)) && !QUOTE_OPEN.test(f.text)) {
      add('section', p.chars, i, 'center', { b: f.boldAll, i: f.italicAll });
      continue;
    }
    if (sections.has(i)) { add('section', p.chars, i, null, { b: f.boldAll }); epigraphOpen = false; continue; }
    if (f.symbols) {
      if (prevType && prevType !== 'scene' && prevType !== 'break') add('break', [], i);
      epigraphOpen = false;
      continue;
    }
    if (gapBreaks && breakGap(gap) && prevType && prevType !== 'scene' && prevType !== 'break' && prevType !== 'section') add('break', [], i);
    // An epigraph: italic, indented or right-aligned lines opening a chapter, ending with their source.
    if (epigraphOpen && (prevType === 'scene' || prevType === 'section' || prevType === 'epigraph' || prevType == null)) {
      const run = [];
      for (const j of nonEmpty) {
        if (j < i) continue;
        if (chapters.has(j) || sections.has(j) || run.length >= 5) break;
        const g = P[j].f;
        const looks = g.epigraphStyle || g.italicAll || g.align === 'right' || (g.left - bodyLeft >= 360);
        const source = /^[—–―-]\s*\S/.test(g.text) && g.words <= 15;
        if (!looks && !source) break;
        run.push(j);
        if (source) break;
      }
      const last = run.length ? P[run[run.length - 1]].f : null;
      const isEpi = run.length && (run.some((j) => P[j].f.epigraphStyle) || (last && /^[—–―-]\s*\S/.test(last.text) && run.length >= 2));
      if (isEpi && run[0] === i) {
        for (const j of run) {
          const g = P[j].f;
          add('epigraph', P[j].chars, j, g.align === 'right' ? 'right' : null, { i: g.italicAll });
          used.add(j);
        }
        epigraphOpen = false;
        continue;
      }
    }
    epigraphOpen = false;
    if (f.quoteStyle || (!f.list && f.left - bodyLeft >= 360 && f.right >= 360)) { add('quote', p.chars, i); continue; }
    const speech = QUOTE_OPEN.test(f.text) || (dashDialogue && DASH_OPEN.test(f.text)) || (singleDialogue && SINGLE_OPEN.test(f.text));
    const align = f.align === 'center' || f.align === 'right' ? f.align : null;
    add(speech ? 'speech' : 'prose', p.chars, i, align);
  }
  while (blocks.length && blocks[blocks.length - 1].type === 'break') blocks.pop();
  if (!blocks.length) blocks.push(makeBlock('prose', ''));

  // Notes on text that never came in (a deleted passage) still come in, on nothing: drop only those that are empty.
  const anchored = new Set(blocks.flatMap((b) => b.marks.filter((m) => m.k === 'cm').map((m) => m.v)));
  const orphans = Object.keys(comments).filter((id) => !anchored.has(id));
  if (orphans.length) {
    // Kept, on the last paragraph, so nothing written in them is lost.
    const lastIdx = blocks.length - 1, b = blocks[lastIdx];
    if (b.text) {
      const marks = b.marks.concat(orphans.map((id) => ({ s: 0, e: b.text.length, k: 'cm', v: id })));
      blocks[lastIdx] = { ...b, marks: normalizeMarks(marks) };
    } else for (const id of orphans) delete comments[id];
  }

  const warnings = [];
  if (ctx.pictures) warnings.push(`${ctx.pictures} picture${ctx.pictures > 1 ? 's were' : ' was'} left out: STET keeps words only.`);
  if (ctx.tables) warnings.push(`${ctx.tables > 1 ? `${ctx.tables} tables` : 'A table'} came in as plain paragraphs, one per cell.`);
  if (ctx.footN || ctx.endN) warnings.push(`Footnotes and endnotes came in as notes on the words they belong to.`);
  if (toc) warnings.push('The table of contents was left out: the chapter list beside the text shows the chapters.');
  if (wordComments.size) warnings.push(`Word's comments came in as notes.`);
  return { blocks, titlePage, comments, warnings, chapters: blocks.filter((b) => b.type === 'scene').length, how };
}

/** The XML parts parseDocx reads, by their path in the .docx. */
export const DOCX_PARTS = {
  document: 'word/document.xml', styles: 'word/styles.xml', numbering: 'word/numbering.xml',
  footnotes: 'word/footnotes.xml', endnotes: 'word/endnotes.xml', comments: 'word/comments.xml',
};
