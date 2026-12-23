// HTML rendering of print-model pages for the OS print dialog. Positions are in
// inches on the same grid as the PDF (characters 7pt apart), independent of editor zoom.

import { HIGHLIGHT_PAPER, HIGHLIGHT_REACH } from './model.js';
import { escapeHtml as esc } from './text.js';

// The script font's faces, from `fonts` (a URL ending in /): file, weight, style.
const FACES = [['Regular', 400, 'normal'], ['Bold', 700, 'normal'], ['Italic', 400, 'italic'], ['BoldItalic', 700, 'italic']];

// A prose page (core/printprose.js) is in points: each line where it is set, in Times (or Courier).
function ptPage(p) {
  let s = `<div class="p${p.font === 'mono' ? ' mono' : ' serif'}" style="width:${p.w}pt;height:${p.h}pt">`;
  for (const r of p.rects) s += `<i style="left:${r.x}pt;top:${r.y}pt;width:${r.w}pt;height:${r.h}pt;background:${HIGHLIGHT_PAPER[r.color] || '#ddd'}"></i>`;
  for (const u of p.notes) s += `<u style="left:${u.x}pt;top:${u.y - 12}pt;width:${u.w}pt"></u>`;
  for (const l of p.lines) {
    const h = l.h || p.lead, size = l.size || p.size;
    s += `<b${l.st ? ` class="${[...l.st].map((k) => 's' + k).join(' ')}"` : ''} style="left:${l.x}pt;top:${l.y}pt;font-size:${size}pt;line-height:${h}pt;height:${h}pt${l.ws ? `;word-spacing:${l.ws}pt` : ''}">${esc(l.text)}</b>`;
  }
  return s + '</div>';
}

/** The paper a page is printed on, as Electron takes it: a prose sheet's own size ({ w, h } in points), else A4. */
export function printerPage(page) {
  const w = Math.round(page?.w * 25400 / 72), h = Math.round(page?.h * 25400 / 72); // (points to microns)
  const ok = (v) => v >= 50000 && v <= 1000000;
  if (!ok(w) || !ok(h) || (Math.abs(w - 210000) < 100 && Math.abs(h - 297000) < 100)) return 'A4';
  return w === 215900 && h === 279400 ? 'Letter' : { width: w, height: h };
}

export function printHTML(pages, title = 'Screenplay', fonts = '') {
  let body = '';
  const pt = pages.length && pages[0].pt;
  for (const p of pages) {
    if (p.pt) { body += ptPage(p); continue; }
    body += '<div class="p">';
    for (const r of p.rects) body += `<i style="left:${r.col / 10}in;top:${(r.row - HIGHLIGHT_REACH.above) / 6}in;width:${r.w / 10}in;height:${(1 + HIGHLIGHT_REACH.above + HIGHLIGHT_REACH.below) / 6}in;background:${HIGHLIGHT_PAPER[r.color] || '#ddd'}"></i>`;
    for (const u of p.notes) body += `<u style="left:${u.col / 10}in;top:${u.row / 6}in;width:${u.w / 10}in"></u>`;
    for (const l of p.lines) body += `<b${l.st ? ` class="${[...l.st].map((k) => 's' + k).join(' ')}"` : ''} style="left:${l.col / 10}in;top:${l.row / 6}in">${esc(l.text)}</b>`;
    body += '</div>';
  }
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
${FACES.map(([f, w, st]) => `@font-face { font-family: "STET Courier"; src: url("${fonts}STETCourier-${f}.ttf"); font-weight: ${w}; font-style: ${st}; }`).join('\n')}
@page { size: ${pt ? `${pages[0].w}pt ${pages[0].h}pt` : '210mm 297mm'}; margin: 0; }
html, body { margin: 0; padding: 0; background: #fff; }
.p { position: relative; width: 210mm; height: 297mm; overflow: hidden; page-break-after: always; break-after: page; }
.p:last-child { page-break-after: auto; break-after: auto; }
b { position: absolute; font: 400 12pt/1 "STET Courier", "Courier New", Courier, monospace; letter-spacing: -0.2pt; white-space: pre; color: #000; height: 12pt; }
i { position: absolute; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
u { position: absolute; height: 12pt; border-bottom: 0.6pt dashed #000; }
.serif b { font-family: "Times New Roman", Times, "Liberation Serif", serif; letter-spacing: 0; font-kerning: none; font-variant-ligatures: none; }
.mono b { letter-spacing: 0; }
.sb { font-weight: 700; } .si { font-style: italic; }
.su { text-decoration: underline; } .ss { text-decoration: line-through; } .su.ss { text-decoration: underline line-through; }
</style></head><body>${body}</body></html>`;
}
