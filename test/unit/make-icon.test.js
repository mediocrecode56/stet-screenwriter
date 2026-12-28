// STET's icon (scripts/make-icon.js): the same dinosaur, as large in its tile, at every size Windows and
// the Mac may pick, and the files in build/ are what the script draws.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { inflateSync } from 'node:zlib';
import { iconRects, iconPng, markSvg, ICO_SIZES, FILL } from '../../scripts/make-icon.js';

const file = (name) => fs.readFileSync(new URL('../../' + name, import.meta.url));
/** The size and pixels of a PNG iconPng made (one IDAT, no filters). */
const pixels = (png) => [png.readUInt32BE(16), inflateSync(png.subarray(41, 41 + png.readUInt32BE(33))).toString('base64')];

test('the dinosaur fills the same share of the tile at every size, whole pixels, inside the frame', () => {
  for (const size of [...ICO_SIZES, 512, 1024]) {
    const [, frame, inside, ...ink] = iconRects(size);
    assert.ok(ink.concat([frame, inside]).every((r) => r.slice(0, 4).every(Number.isInteger)), `${size}: whole pixels`);
    const left = Math.min(...ink.map((r) => r[0])), right = Math.max(...ink.map((r) => r[0] + r[2]));
    const top = Math.min(...ink.map((r) => r[1])), bottom = Math.max(...ink.map((r) => r[1] + r[3]));
    assert.ok(Math.abs((right - left) / size - FILL) < 0.08, `${size}: ${((right - left) / size).toFixed(2)} of the tile`);
    assert.ok(left > inside[0] && top > inside[1] && right < inside[0] + inside[2] && bottom < inside[1] + inside[3], `${size}: clear of the frame`);
    assert.ok(Math.abs(left + right - size) <= 1 && Math.abs(top + bottom - size) <= 3, `${size}: centred`);
  }
});

test('the icon files are the ones the script draws (node scripts/make-icon.js)', () => {
  const ico = file('build/icon.ico');
  const entries = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico.subarray(ico.readUInt32LE(18 + i * 16)).subarray(0, ico.readUInt32LE(14 + i * 16)));
  assert.deepEqual(entries.map((png) => png.readUInt32BE(16)), ICO_SIZES);
  for (const png of [...entries, file('build/icon.png')]) assert.deepEqual(pixels(png), pixels(iconPng(png.readUInt32BE(16))));
  assert.equal(file('src/renderer/mark.svg').toString().replace(/\r/g, ''), markSvg());
  const icns = file('build/icon.icns');
  assert.equal(icns.readUInt32BE(4), icns.length);
});
