// The STET icon: the writing companion, the little pixel dinosaur, standing in a black tile with
// a light hairline frame. `node scripts/make-icon.js` draws every copy of it: build/icon.ico
// (Windows), build/icon.icns (the Mac), build/icon.png (other systems, and the README)
// and src/renderer/mark.svg (the top bar, and the browser version's tab).
//
// One design at every size. Windows picks any of the sizes in the file and scales it, so one with
// a smaller dinosaur than the rest shows up as a tiny dinosaur on somebody's taskbar (the 64 px
// one did, until 0.60.20): the dinosaur always fills the same share of the tile (FILL), which
// test/unit/make-icon.test.js holds it to. Every edge sits on a whole pixel, so it is crisp.

import fs from 'node:fs';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { FRAMES } from '../src/renderer/dino-art.js';
import { crc32 } from '../src/main/container.js';

const INK = [0xf2, 0xf2, 0xee], TILE = [0x0b, 0x0b, 0x0b], FRAME = [0xe8, 0xe8, 0xe4], DIM = [0x5c, 0x5c, 0x58];
/** The dinosaur's width as a share of the tile's: 11 px for each of its 18 pixels at 256. */
export const FILL = 198 / 256;

const FULL = FRAMES.stand;
// 16 and 20 px are too small for all its pixels: the same dinosaur, simplified.
const AT_20 = [
  '........######',
  '.......##o####',
  '.......#######',
  '.......####...',
  '.......#####..',
  '#.....#####...',
  '#....######...',
  '##..#########.',
  '###.#######.#.',
  '.#########....',
  '..#######.....',
  '...##..##.....',
  '...###.###....',
];
const AT_16 = [
  '.......####.',
  '......#o####',
  '......######',
  '......###...',
  '#....#####..',
  '##..####....',
  '#########...',
  '.#######....',
  '..#####.....',
  '..##.##.....',
];

/** The drawing for a size, and how wide each of its pixels is (whole where that is within 5%). */
function sprite(size) {
  if (size <= 20) return { art: size <= 16 ? AT_16 : AT_20, cell: 1 };
  const cell = FILL * size / FULL[0].length, whole = Math.round(cell);
  return { art: FULL, cell: Math.abs(cell / whole - 1) < 0.05 ? whole : cell };
}

const square = (size, d, colour) => [d, d, size - 2 * d, size - 2 * d, colour];
/** The drawing's runs of ink, from (x0, y0), each of its pixels `cell` wide. */
function ink(art, cell, x0, y0) {
  const at = (n) => Math.round(n * cell);
  return art.flatMap((row, r) => [...row.matchAll(/#+/g)].map((m) => [x0 + at(m.index), y0 + at(r), at(m.index + m[0].length) - at(m.index), at(r + 1) - at(r), INK]));
}

/** The icon at `size` pixels, as rectangles painted in order: [x, y, width, height, colour]. */
export function iconRects(size) {
  const { art, cell } = sprite(size);
  const at = (n) => Math.round(n * cell);
  const x0 = Math.round((size - at(art[0].length)) / 2), y0 = Math.round((size - at(art.length)) / 2);
  // The frame: 3 px at 256, a little stronger on small tiles so it survives being scaled down.
  const inset = Math.floor(size * 7.5 / 256), line = Math.min(3, Math.ceil(size / 32));
  return [square(size, 0, TILE), square(size, inset, FRAME), square(size, inset + line, TILE), ...ink(art, cell, x0, y0)];
}

/** The mark in the top bar and on the browser's tab, 11 to 16 px: the dinosaur as large as the tile, in a dim frame. */
export function markSvg() {
  const hex = (c) => '#' + Buffer.from(c).toString('hex');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" shape-rendering="crispEdges">' +
    [square(16, 0, DIM), square(16, 1, TILE), ...ink(AT_20, 1, 1, 1)].map(([x, y, w, h, c]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${hex(c)}"/>`).join('') + '</svg>\n';
}

/** The icon as a PNG of `size` pixels; with `tile`, that much of it, centred, the rest transparent. */
export function iconPng(size, tile = size) {
  const stride = size * 4 + 1, raw = Buffer.alloc(stride * size); // (each row starts with its filter: none)
  const d = (size - tile) >> 1;
  for (const [x, y, w, h, c] of iconRects(tile)) {
    for (let j = y + d; j < y + d + h; j++) for (let i = x + d; i < x + d + w; i++) raw.set([...c, 255], j * stride + 1 + i * 4);
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head.set([8, 6], 8); // 8 bits, RGBA
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/** Every size Windows asks for, from 100% to 400% scaling. */
export const ICO_SIZES = [16, 20, 24, 28, 32, 36, 40, 48, 56, 60, 64, 72, 80, 96, 128, 256];
/** ICO container with PNG entries (Windows Vista+). */
function ico(sizes) {
  const pngs = sizes.map((s) => iconPng(s));
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let off = head.length;
  sizes.forEach((size, i) => {
    const e = 6 + i * 16;
    head[e] = head[e + 1] = size % 256; // (0 is 256)
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(pngs[i].length, e + 8); head.writeUInt32LE(off, e + 12);
    off += pngs[i].length;
  });
  return Buffer.concat([head, ...pngs]);
}

// ICNS container of PNGs: [type, pixels] for each size a Mac asks for (1x and 2x), the tile inside
// the margin every Mac app icon has (824 of 1024 pixels).
const ICNS = [['icp4', 16], ['icp5', 32], ['icp6', 64], ['ic07', 128], ['ic08', 256], ['ic09', 512], ['ic10', 1024], ['ic11', 32], ['ic12', 64], ['ic13', 256], ['ic14', 512]];
function icns() {
  const block = (type, data) => {
    const head = Buffer.alloc(8);
    head.write(type, 0, 'ascii'); head.writeUInt32BE(8 + data.length, 4);
    return Buffer.concat([head, data]);
  };
  return block('icns', Buffer.concat(ICNS.map(([type, size]) => block(type, iconPng(size, 2 * Math.round(size * 412 / 1024))))));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const files = {
    'build/icon.ico': ico(ICO_SIZES), 'build/icon.icns': icns(),
    'build/icon.png': iconPng(256),
    'src/renderer/mark.svg': markSvg(),
  };
  for (const [file, data] of Object.entries(files)) fs.writeFileSync(path.join(root, file), data);
  console.log('wrote', Object.keys(files).join(', '));
}
