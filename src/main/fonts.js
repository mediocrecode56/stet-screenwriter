// The computer's own Times New Roman, for embedding in prose PDFs (core/pdf.js).
//
// Prose is set to Times's widths (core/metrics.js). A PDF for a printer must carry its fonts, so the
// system's Times New Roman (Windows, macOS) or Liberation Serif (Linux, the same widths) is embedded
// when it is installed and its licence flags allow embedding (OS/2 fsType: not "restricted").
// Nothing is shipped with STET; without one the PDF names the Times every reader has.

import fs from 'node:fs/promises';
import path from 'node:path';

const CANDIDATES = {
  win32: () => {
    const dir = path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts');
    return [['times.ttf', 'timesbd.ttf', 'timesi.ttf', 'timesbi.ttf'].map((f) => path.join(dir, f))];
  },
  darwin: () => ['/System/Library/Fonts/Supplemental', '/Library/Fonts'].map((dir) =>
    ['Times New Roman.ttf', 'Times New Roman Bold.ttf', 'Times New Roman Italic.ttf', 'Times New Roman Bold Italic.ttf'].map((f) => path.join(dir, f))),
  linux: () => ['/usr/share/fonts/truetype/liberation', '/usr/share/fonts/liberation', '/usr/share/fonts/truetype/liberation2'].map((dir) =>
    ['Regular', 'Bold', 'Italic', 'BoldItalic'].map((f) => path.join(dir, `LiberationSerif-${f}.ttf`))),
};

/** Whether a TrueType font's licence allows embedding it (OS/2 fsType has no "restricted" bit). */
export function embeddable(buf) {
  try {
    if (buf.length < 12) return false;
    const n = buf.readUInt16BE(4);
    for (let i = 0; i < n; i++) {
      const r = 12 + i * 16;
      if (buf.toString('latin1', r, r + 4) !== 'OS/2') continue;
      const fsType = buf.readUInt16BE(buf.readUInt32BE(r + 8) + 8);
      return (fsType & 0x0002) === 0 || (fsType & 0x000c) !== 0;
    }
    return false;
  } catch { return false; }
}

let cached; // the four faces, or null (looked for once)
export async function serifFonts() {
  if (cached !== undefined) return cached;
  cached = null;
  for (const set of (CANDIDATES[process.platform] || CANDIDATES.linux)()) {
    try {
      const faces = await Promise.all(set.map((f) => fs.readFile(f)));
      if (faces.every(embeddable)) { cached = faces.map((b) => new Uint8Array(b)); break; }
    } catch { /* not here */ }
  }
  return cached;
}
