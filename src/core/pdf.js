// Minimal PDF 1.4 writer for screenplay pages.
//
// Text is set in STET Courier (src/fonts: Bitstream's Courier 10 Pitch, the Courier Final
// Draft prints with), embedded as TrueType in regular, bold, italic and bold italic. Without
// the font files (`fonts` not given) it falls back to the standard Type 1 Courier family that
// every PDF reader provides. Either way every glyph is 600/1000 em wide (7.2pt at 12pt) and
// set 0.2pt tighter, 7pt a character, as Final Draft sets it. Text is encoded as WinAnsi
// (cp1252); characters outside it become "?", and the one cp1252 character STET Courier lacks
// (the euro sign) prints in Courier.

//
// Prose pages (core/printprose.js, `pt: true`) are placed in points and set in Times: the computer's
// own Times New Roman embedded when it is there and its licence allows embedding (`serif`, read by
// the main process), else the Times every PDF reader provides; or in STET Courier for a manuscript
// set in Courier. A print-ready book's pages carry a TrimBox, as printers ask.

import { HIGHLIGHT_PAPER, HIGHLIGHT_REACH } from './model.js';
import { charEm, textWidth } from './sheet.js';
import { baselineIn } from './printprose.js';

const PT_COL = 7.2;   // 0.1in
const PT_CHAR = 7;    // a character's advance
const PT_ROW = 12;    // 1/6in
export const PAPER = { w: 595.32, h: 841.92 }; // A4, as Final Draft prints it (8.27 x 11.69in)
const PAGE_W = PAPER.w, PAGE_H = PAPER.h;
const BASELINE = 8.52; // baseline offset inside a 12pt row: 0.71em, where Final Draft prints it

// A highlight's fill as PDF RGB (0..1 each), from its colour on paper.
const rgb = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
const HL_RGB = Object.fromEntries(Object.entries(HIGHLIGHT_PAPER).map(([c, hex]) => [c, rgb(hex)]));

const CP1252 = new Map([
  [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84], [0x2026, 0x85], [0x2020, 0x86], [0x2021, 0x87],
  [0x02c6, 0x88], [0x2030, 0x89], [0x0160, 0x8a], [0x2039, 0x8b], [0x0152, 0x8c], [0x017d, 0x8e], [0x2018, 0x91],
  [0x2019, 0x92], [0x201c, 0x93], [0x201d, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97], [0x02dc, 0x98],
  [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b], [0x0153, 0x9c], [0x017e, 0x9e], [0x0178, 0x9f],
]);

/** Encode text as a PDF literal string body (latin1 "bytes"). */
export function pdfString(text) {
  let out = '';
  for (const ch of text) {
    const c = ch.codePointAt(0);
    let b;
    if (c < 0x80) b = c;
    else if (c >= 0xa0 && c <= 0xff) b = c;
    else b = CP1252.get(c) ?? 0x3f;
    if (b === 0x28 || b === 0x29 || b === 0x5c) out += '\\' + String.fromCharCode(b);
    else if (b < 0x20) out += ' ';
    else out += String.fromCharCode(b);
  }
  return out;
}

const n = (v) => (Math.round(v * 100) / 100).toString();

const FONTS = ['Courier', 'Courier-Bold', 'Courier-Oblique', 'Courier-BoldOblique'];
const EMBEDDED = ['STETCourier-Regular', 'STETCourier-Bold', 'STETCourier-Italic', 'STETCourier-BoldItalic'];
const TIMES = ['Times-Roman', 'Times-Bold', 'Times-Italic', 'Times-BoldItalic'];
const SERIF = ['TimesNewRomanPSMT', 'TimesNewRomanPS-BoldMT', 'TimesNewRomanPS-ItalicMT', 'TimesNewRomanPS-BoldItalicMT'];
const CP_OF = new Map([...CP1252].map(([u, b]) => [b, u])); // cp1252 byte -> character
const fontOf = (st = '') => (st.includes('b') ? 1 : 0) + (st.includes('i') ? 2 : 0);
const MISSING = /\u20ac/; // in cp1252 but not in STET Courier
const UNDER = -1.6, STRIKE = 3.2; // rule heights from the baseline, in pt

function pageStream(page, embedded, used) {
  let s = '';
  for (const r of page.rects) {
    const x = r.col * PT_COL, y = PAGE_H - (r.row + 1 + HIGHLIGHT_REACH.below) * PT_ROW;
    s += `${HL_RGB[r.color] || '0.9 0.9 0.9'} rg ${n(x)} ${n(y)} ${n(r.w * PT_COL)} ${n((1 + HIGHLIGHT_REACH.above + HIGHLIGHT_REACH.below) * PT_ROW)} re f\n`;
  }
  if (page.notes.length) {
    s += '0 0 0 RG 0.6 w [2 1.5] 0 d\n';
    for (const u of page.notes) {
      const x = u.col * PT_COL, y = PAGE_H - (u.row + 1) * PT_ROW + 0.5;
      s += `${n(x)} ${n(y)} m ${n(x + u.w * PT_COL)} ${n(y)} l S\n`;
    }
    s += '[] 0 d\n';
  }
  s += `0 0 0 rg BT\n${n(PT_CHAR - PT_COL)} Tc\n`;
  let lx = 0, ly = 0, font = -1;
  const rules = [];
  for (const l of page.lines) {
    const x = l.col * PT_COL, y = PAGE_H - l.row * PT_ROW - BASELINE;
    const f = fontOf(l.st);
    // Runs of characters STET Courier lacks print in the standard Courier of the same style.
    const parts = embedded && MISSING.test(l.text) ? l.text.split(/(\u20ac+)/).filter(Boolean) : [l.text];
    let px = x;
    for (const t of parts) {
      const id = embedded && MISSING.test(t) ? f + 4 : f;
      if (id !== font) { s += `/F${id + 1} 12 Tf\n`; font = id; used.add(id); }
      s += `${n(px - lx)} ${n(y - ly)} Td (${pdfString(t)}) Tj\n`;
      lx = px; ly = y; px += [...t].length * PT_CHAR;
    }
    if (l.st && l.st.includes('u')) rules.push([x, y + UNDER, l.text.length]);
    if (l.st && l.st.includes('s')) rules.push([x, y + STRIKE, l.text.length]);
  }
  s += 'ET\n';
  if (rules.length) {
    s += '0 0 0 RG 0.6 w\n';
    for (const [x, y, w] of rules) s += `${n(x)} ${n(y)} m ${n(x + w * PT_CHAR)} ${n(y)} l S\n`;
  }
  return s;
}

// A prose page: everything in points from the top left corner (core/printprose.js).
function proseStream(page, used) {
  const H = page.h, mono = page.font === 'mono';
  let s = '';
  for (const r of page.rects) s += `${HL_RGB[r.color] || '0.9 0.9 0.9'} rg ${n(r.x)} ${n(H - r.y - r.h)} ${n(r.w)} ${n(r.h)} re f\n`;
  if (page.notes.length) {
    s += '0 0 0 RG 0.5 w [2 1.5] 0 d\n';
    for (const u of page.notes) s += `${n(u.x)} ${n(H - u.y)} m ${n(u.x + u.w)} ${n(H - u.y)} l S\n`;
    s += '[] 0 d\n';
  }
  s += '0 0 0 rg BT\n';
  let font = -1, size = -1, ws = 0;
  const rules = [];
  for (const l of page.lines) {
    const sz = l.size || page.size, h = l.h || page.lead;
    const id = fontOf(l.st) + (mono ? 0 : 8);
    if (id !== font || sz !== size) { s += `/F${id + 1} ${n(sz)} Tf\n`; font = id; size = sz; used.add(id); }
    const w = l.ws || 0;
    if (w !== ws) { s += `${n(w)} Tw\n`; ws = w; }
    const y = H - l.y - baselineIn(h, sz);
    s += `1 0 0 1 ${n(l.x)} ${n(y)} Tm (${pdfString(l.text)}) Tj\n`;
    if (l.st && (l.st.includes('u') || l.st.includes('s'))) {
      let width = textWidth(l.text, sz, l.st, mono);
      if (w) for (const ch of l.text) if (ch === ' ') width += w;
      if (l.st.includes('u')) rules.push([l.x, y - sz * 0.12, width]);
      if (l.st.includes('s')) rules.push([l.x, y + sz * 0.27, width]);
    }
  }
  s += 'ET\n';
  if (rules.length) {
    s += '0 0 0 RG 0.5 w\n';
    for (const [x, y, w] of rules) s += `${n(x)} ${n(y)} m ${n(x + w)} ${n(y)} l S\n`;
  }
  return s;
}

/**
 * Build a PDF. `deflate` (optional) compresses content streams: (Uint8Array) => Uint8Array.
 * Returns a Uint8Array.
 */
export function buildPdf(pages, { title = '', author = '', creator = 'STET', deflate = null, date = new Date(), fonts: files = null, serif = null } = {}) {
  const objs = []; // index = object number - 1; each entry is a string (latin1)
  const add = (body) => { objs.push(body); return objs.length; };
  const catalogId = add(null);
  const pagesId = add(null);
  const embedded = !!(files && files.length === 4);
  // /F1-/F4: the script's faces; /F5-/F8: standard Courier (the fallback); /F9-/F12: Times, for prose.
  // Only faces used are written.
  const fontIds = [...EMBEDDED, ...FONTS, ...TIMES].map(() => add(null));
  const serifOk = !!(serif && serif.length === 4);
  const fonts = fontIds.map((id, i) => `/F${i + 1} ${id} 0 R`).join(' ');
  const used = new Set();
  const kids = [];
  for (const p of pages) {
    let data = p.pt ? proseStream(p, used) : pageStream(p, embedded, used);
    let filter = '';
    if (deflate) {
      const bytes = deflate(latin1Bytes(data));
      data = bytesToLatin1(bytes);
      filter = ' /Filter /FlateDecode';
    }
    const contentId = add(`<< /Length ${data.length}${filter} >>\nstream\n${data}\nendstream`);
    const W = p.pt ? n(p.w) : PAGE_W, H = p.pt ? n(p.h) : PAGE_H;
    const boxes = p.box === 'trim' ? ` /TrimBox [0 0 ${W} ${H}] /BleedBox [0 0 ${W} ${H}]` : '';
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${W} ${H}]${boxes} /Resources << /Font << ${fonts} >> >> /Contents ${contentId} 0 R >>`));
  }
  fontIds.forEach((id, i) => {
    if (i >= 8) {
      // Times: the computer's Times New Roman, embedded, or the reader's own Times.
      const f = i - 8;
      if (!serifOk || !used.has(i)) { objs[id - 1] = `<< /Type /Font /Subtype /Type1 /BaseFont /${TIMES[f]} /Encoding /WinAnsiEncoding >>`; return; }
      let data = bytesToLatin1(serif[f]);
      let filter = '';
      if (deflate) { data = bytesToLatin1(deflate(serif[f])); filter = ' /Filter /FlateDecode'; }
      const file = add(`<< /Length ${data.length} /Length1 ${serif[f].length}${filter} >>
stream
${data}
endstream`);
      const bold = f & 1, italic = f & 2;
      const desc = add(`<< /Type /FontDescriptor /FontName /${SERIF[f]} /Flags ${2 + 32 + (italic ? 64 : 0)} /FontBBox [-568 -307 2046 1007] ` +
        `/ItalicAngle ${italic ? -16 : 0} /Ascent 891 /Descent -216 /CapHeight 662 /StemV ${bold ? 136 : 82} /FontFile2 ${file} 0 R >>`);
      const widths = [];
      for (let c = 32; c <= 255; c++) widths.push(Math.round(charEm(CP_OF.get(c) ?? c, f) * 1000));
      objs[id - 1] = `<< /Type /Font /Subtype /TrueType /BaseFont /${SERIF[f]} /FirstChar 32 /LastChar 255 ` +
        `/Widths [${widths.join(' ')}] /Encoding /WinAnsiEncoding /FontDescriptor ${desc} 0 R >>`;
      return;
    }
    const base = i < 4 ? EMBEDDED[i] : FONTS[i - 4];
    if (i >= 4 || !embedded) {
      objs[id - 1] = `<< /Type /Font /Subtype /Type1 /BaseFont /${FONTS[i % 4]} /Encoding /WinAnsiEncoding >>`;
      return;
    }
    if (!used.has(i)) { objs[id - 1] = `<< /Type /Font /Subtype /Type1 /BaseFont /${FONTS[i]} /Encoding /WinAnsiEncoding >>`; return; }
    let data = bytesToLatin1(files[i]);
    let filter = '';
    if (deflate) { data = bytesToLatin1(deflate(files[i])); filter = ' /Filter /FlateDecode'; }
    const file = add(`<< /Length ${data.length} /Length1 ${files[i].length}${filter} >>\nstream\n${data}\nendstream`);
    const bold = i & 1, italic = i & 2;
    const desc = add(`<< /Type /FontDescriptor /FontName /${base} /Flags ${1 + 32 + (italic ? 64 : 0)} /FontBBox [-100 -310 700 880] ` +
      `/ItalicAngle ${italic ? -12 : 0} /Ascent 710 /Descent -290 /CapHeight 579 /StemV ${bold ? 140 : 80} /FontFile2 ${file} 0 R >>`);
    objs[id - 1] = `<< /Type /Font /Subtype /TrueType /BaseFont /${base} /FirstChar 32 /LastChar 255 ` +
      `/Widths [${Array(224).fill(600).join(' ')}] /Encoding /WinAnsiEncoding /FontDescriptor ${desc} 0 R >>`;
  });
  objs[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
  const d = date;
  const p2 = (v) => String(v).padStart(2, '0');
  const pdfDate = `D:${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
  const infoId = add(`<< /Title (${pdfString(title)}) /Author (${pdfString(author)}) /Creator (${pdfString(creator)}) /Producer (${pdfString(creator)}) /CreationDate (${pdfDate}) >>`);

  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets = [];
  objs.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += String(o).padStart(10, '0') + ' 00000 n \n';
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return latin1Bytes(out);
}

function latin1Bytes(s) {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff;
  return b;
}

function bytesToLatin1(b) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < b.length; i += CH) s += String.fromCharCode.apply(null, b.subarray(i, i + CH));
  return s;
}
