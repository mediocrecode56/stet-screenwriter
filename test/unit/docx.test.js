import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDocx, DocxError } from '../../src/core/docx.js';
import { convertDocument } from '../../src/core/convert.js';
import { newDocument } from '../../src/core/model.js';
import { serialize, deserialize } from '../../src/core/serialize.js';

// Word XML, written the way Word writes it, small enough to read.
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** A run: text, with r = { b, i, u, s, hl, sz, caps }. */
const run = (t, r = {}) => {
  const pr = [r.b && '<w:b/>', r.i && '<w:i/>', r.u && '<w:u w:val="single"/>', r.s && '<w:strike/>', r.caps && '<w:caps/>', r.sz && `<w:sz w:val="${r.sz}"/>`, r.hl && `<w:highlight w:val="${r.hl}"/>`].filter(Boolean).join('');
  return `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
};
/** A paragraph: runs (or a string), with p = { style, jc, left, right, pageBreak, num }. */
const para = (runs, p = {}) => {
  const pr = [p.style && `<w:pStyle w:val="${p.style}"/>`, p.pageBreak && '<w:pageBreakBefore/>', p.num && `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${p.num}"/></w:numPr>`,
    (p.left || p.right) && `<w:ind w:left="${p.left || 0}" w:right="${p.right || 0}"/>`, p.jc && `<w:jc w:val="${p.jc}"/>`].filter(Boolean).join('');
  return `<w:p>${pr ? `<w:pPr>${pr}</w:pPr>` : ''}${typeof runs === 'string' ? run(runs) : runs.join('')}</w:p>`;
};
const doc = (...paras) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${paras.join('')}<w:sectPr/></w:body></w:document>`;
const STYLES = `<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:rPr><w:sz w:val="56"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Heading1"/><w:pPr><w:outlineLvl w:val="1"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:rPr><w:i/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="TOC1"><w:name w:val="toc 1"/><w:basedOn w:val="Normal"/></w:style>
</w:styles>`;
const LONG = 'She walked to the harbour before the light came up, counting the boats as she always did, and found one missing.';
const LONG2 = 'Nobody on the quay would say where it had gone, and the harbour master kept his door shut against the wind all morning.';
const parse = (document, more = {}) => parseDocx({ document, styles: STYLES, ...more });
const shape = (r) => r.blocks.map((b) => [b.type, b.text]);

test('something that is not a Word document is refused', () => {
  assert.throws(() => parseDocx({ document: '<html></html>' }), DocxError);
  assert.throws(() => parseDocx(null), DocxError);
});

test('chapters are found from lines that say so, and the title and author from the front', () => {
  const r = parse(doc(
    para([run('The Harbour', { sz: 56 })], { jc: 'center' }),
    para('by Ana Ruiz', { jc: 'center' }),
    para([run('Chapter One', { b: true })], { jc: 'center', pageBreak: true }),
    para(LONG), para(LONG2),
    para([run('CHAPTER 2', { b: true })], { jc: 'center', pageBreak: true }),
    para(LONG2),
    para([run('Epilogue', { b: true })], { jc: 'center', pageBreak: true }),
    para(LONG),
  ));
  assert.equal(r.how, 'keywords');
  assert.equal(r.titlePage.title, 'The Harbour');
  assert.equal(r.titlePage.author, 'Ana Ruiz');
  assert.deepEqual(shape(r), [
    ['scene', 'Chapter One'], ['prose', LONG], ['prose', LONG2],
    ['scene', 'CHAPTER 2'], ['prose', LONG2],
    ['scene', 'Epilogue'], ['prose', LONG],
  ]);
  assert.equal(r.chapters, 3);
  // A heading's bold is the preset's to set: it comes in without it.
  assert.deepEqual(r.blocks[0].marks, []);
});

test("Word's heading styles: the top level used is the chapters, the next the sections", () => {
  const r = parse(doc(
    para('A Book', { style: 'Title' }),
    para('Arrival', { style: 'Heading1' }), para(LONG),
    para('On the quay', { style: 'Heading2' }), para(LONG2),
    para('Departure', { style: 'Heading1' }), para(LONG),
  ));
  assert.equal(r.how, 'headings');
  assert.equal(r.titlePage.title, 'A Book');
  assert.deepEqual(shape(r).map((x) => x[0]), ['scene', 'prose', 'section', 'prose', 'scene', 'prose']);
});

test('a lone first heading above the chapters is the title, the level under it the chapters', () => {
  const r = parse(doc(
    para('The Whole Story', { style: 'Heading1' }),
    para('Part of it', { style: 'Heading2' }), para(LONG),
    para('More of it', { style: 'Heading2' }), para(LONG2),
  ));
  assert.equal(r.titlePage.title, 'The Whole Story');
  assert.deepEqual(shape(r).map((x) => x[0]), ['scene', 'prose', 'scene', 'prose']);
});

test('bare chapter numbers set apart are chapters, and a title under one is its centred section', () => {
  const r = parse(doc(
    para([run('1', { b: true })], { jc: 'center', pageBreak: true }),
    para([run('The Arrival', { i: true })], { jc: 'center' }),
    para(LONG), para(LONG2),
    para([run('2', { b: true })], { jc: 'center', pageBreak: true }),
    para(LONG),
  ));
  assert.equal(r.how, 'numbers');
  assert.deepEqual(shape(r), [['scene', '1'], ['section', 'The Arrival'], ['prose', LONG], ['prose', LONG2], ['scene', '2'], ['prose', LONG]]);
  assert.equal(r.blocks[1].align, 'center');
});

test('with nothing else to go on, recurring lines of one heading look are the chapters', () => {
  const r = parse(doc(
    para([run('The Boat', { b: true, sz: 32 })]), para(LONG), para(LONG2),
    para([run('The Storm', { b: true, sz: 32 })]), para(LONG2),
    para([run('The Return', { b: true, sz: 32 })]), para(LONG),
  ));
  assert.equal(r.how, 'formatting');
  assert.deepEqual(shape(r).filter((x) => x[0] === 'scene').map((x) => x[1]), ['The Boat', 'The Storm', 'The Return']);
});

test('an essay with no headings stays prose, every word kept', () => {
  const r = parse(doc(para(LONG), para(''), para(LONG2), para(''), para(LONG)));
  assert.equal(r.how, 'none');
  assert.deepEqual(shape(r), [['prose', LONG], ['prose', LONG2], ['prose', LONG]]); // empty paragraphs between every one are spacing
});

test('scene breaks: lines of symbols, and an unusual gap; the preset sets the mark', () => {
  const r = parse(doc(
    para('Chapter 1'), para(LONG), para('* * *', { jc: 'center' }), para(LONG2), para('#'), para(LONG),
    para('Chapter 2'), para(LONG), para(LONG2), para(''), para(''), para(LONG),
  ));
  assert.deepEqual(shape(r), [
    ['scene', 'Chapter 1'], ['prose', LONG], ['break', ''], ['prose', LONG2], ['break', ''], ['prose', LONG],
    ['scene', 'Chapter 2'], ['prose', LONG], ['prose', LONG2], ['break', ''], ['prose', LONG],
  ]);
  // A lone dash is no break.
  assert.deepEqual(shape(parse(doc(para(LONG), para('—'), para(LONG2)))).map((x) => x[0]), ['prose', 'prose', 'prose']);
});

test('dialogue, block quotes and epigraphs are told apart', () => {
  const r = parse(doc(
    para('Chapter 1'),
    para([run('Not all those who wander are lost.', { i: true })], { jc: 'right' }),
    para('— J. R. R. Tolkien', { jc: 'right' }),
    para(LONG),
    para('“Where did it go?” she asked.'),
    para('He said nothing, then read from the log:'),
    para('Departed 0400, bound north, crew of three.', { left: 720, right: 720 }),
    para('Chapter 2'), para('“Again?”'), para(LONG),
  ));
  assert.deepEqual(shape(r).map((x) => x[0]), ['scene', 'epigraph', 'epigraph', 'prose', 'speech', 'prose', 'quote', 'scene', 'speech', 'prose']);
  assert.equal(r.blocks[1].align, 'right');
  assert.deepEqual(r.blocks[1].marks, []); // the epigraph's own italics are the preset's
});

test('dash dialogue is dialogue where the book writes it so', () => {
  const r = parse(doc(para('—¿Dónde está?'), para('—No lo sé.'), para('—Pues búscalo.'), para(LONG)));
  assert.deepEqual(shape(r).map((x) => x[0]), ['speech', 'speech', 'speech', 'prose']);
});

test('styles and highlights keep their place; spacing is tidied', () => {
  const r = parse(doc(para([run('\tIt was '), run('very', { i: true }), run('  late, '), run('far', { b: true, u: true }), run(' too '), run('late', { hl: 'yellow', s: true }), run('.  ')])));
  const b = r.blocks[0];
  assert.equal(b.text, 'It was very late, far too late.');
  const at = (k) => b.marks.filter((m) => m.k === k).map((m) => b.text.slice(m.s, m.e));
  assert.deepEqual(at('i'), ['very']);
  assert.deepEqual(at('b'), ['far']);
  assert.deepEqual(at('u'), ['far']);
  assert.deepEqual(at('s'), ['late']);
  assert.deepEqual(at('hl'), ['late']);
  assert.equal(b.marks.find((m) => m.k === 'hl').v, 'yellow');
});

test('tracked deletions are left out, insertions kept; line breaks stay, an empty line splits the paragraph', () => {
  const r = parse(doc(`<w:p><w:r><w:t>Keep </w:t></w:r><w:del><w:r><w:delText>gone </w:delText></w:r></w:del><w:ins><w:r><w:t>new </w:t></w:r></w:ins><w:r><w:t>words</w:t><w:br/><w:t>next line</w:t><w:br/><w:br/><w:t>A new paragraph.</w:t></w:r></w:p>`));
  assert.deepEqual(shape(r), [['prose', 'Keep new words\nnext line'], ['prose', 'A new paragraph.']]);
});

test("Word's comments and footnotes come in as notes on their words", () => {
  const document = doc(`<w:p><w:r><w:t xml:space="preserve">The </w:t></w:r><w:commentRangeStart w:id="0"/><w:r><w:t>lighthouse</w:t></w:r><w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r><w:r><w:t xml:space="preserve"> was dark</w:t></w:r><w:r><w:footnoteReference w:id="2"/></w:r><w:r><w:t>.</w:t></w:r></w:p>`);
  const comments = `<w:comments ${W}><w:comment w:id="0" w:author="Ed" w:date="2026-01-02T00:00:00Z"><w:p><w:r><w:annotationRef/></w:r><w:r><w:t>Which one?</w:t></w:r></w:p></w:comment></w:comments>`;
  const footnotes = `<w:footnotes ${W}><w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:id="2"><w:p><w:r><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> Since 1990.</w:t></w:r></w:p></w:footnote></w:footnotes>`;
  const r = parse(document, { comments, footnotes });
  const b = r.blocks[0];
  assert.equal(b.text, 'The lighthouse was dark.');
  const notes = b.marks.filter((m) => m.k === 'cm').map((m) => [b.text.slice(m.s, m.e), r.comments[m.v].text]);
  assert.deepEqual(notes.sort(), [['dark', 'Footnote 1: Since 1990.'], ['lighthouse', 'Ed: Which one?']]);
  assert.equal(r.comments[b.marks.find((m) => m.k === 'cm' && b.text.slice(m.s, m.e) === 'lighthouse').v].created, '2026-01-02T00:00:00Z');
});

test('lists keep their numbers and bullets; the table of contents is left out', () => {
  const numbering = `<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum>
<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/><w:lvlText w:val=""/></w:lvl></w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`;
  const r = parse(doc(para('Chapter 1 ........ 3', { style: 'TOC1' }), para('Eggs', { num: 1 }), para('Milk', { num: 1 }), para('Salt', { num: 2 })), { numbering });
  assert.deepEqual(shape(r), [['prose', '1. Eggs'], ['prose', '2. Milk'], ['prose', '• Salt']]);
  assert.ok(r.warnings.some((w) => /table of contents/.test(w)));
});

test('a text box is read once, and a table cell by cell', () => {
  const box = `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><w:txbxContent><w:p><w:r><w:t>In the box</w:t></w:r></w:p></w:txbxContent></w:drawing></mc:Choice><mc:Fallback><w:pict><w:txbxContent><w:p><w:r><w:t>In the box</w:t></w:r></w:p></w:txbxContent></w:pict></mc:Fallback></mc:AlternateContent></w:r>`;
  const table = '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>A</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>—</w:t></w:r></w:p></w:tc></w:tr></w:tbl>';
  const r = parse(doc(`<w:p><w:r><w:t>Before</w:t></w:r>${box}</w:p>`, table));
  assert.deepEqual(shape(r), [['prose', 'Before'], ['prose', 'In the box'], ['prose', 'A'], ['prose', '—']]);
  assert.ok(r.warnings.some((w) => /table/.test(w)));
});

test('an imported document saves, opens again, and turns into a screenplay', () => {
  const r = parse(doc(para('Chapter 1'), para(LONG), para('“Go,” Mary said.'), para('Chapter 2'), para(LONG2)));
  const d = newDocument('', 'prose', { preset: 'manuscript' });
  Object.assign(d, { blocks: r.blocks, comments: r.comments });
  const back = deserialize(serialize(d));
  assert.deepEqual(back.doc.blocks.map((b) => [b.type, b.text]), shape(r));
  const script = convertDocument(back.doc, 'script');
  assert.deepEqual(script.blocks.map((b) => b.type), ['scene', 'action', 'character', 'dialogue', 'scene', 'action']);
});

test('styles after an emoji, or after a letter capitals make longer, stay on their own words', () => {
  const at = (r) => { const b = r.blocks.find((x) => x.marks.length); return b.marks.map((m) => [m.k, b.text.slice(m.s, m.e)]); };
  assert.deepEqual(at(parse(doc(para([run('A 😀 smile and then the word '), run('bold', { b: true }), run(' and the rest of a line that runs on.')])))), [['b', 'bold']]);
  assert.deepEqual(at(parse(doc(para([run('The big straße sign ', { caps: true }), run('here', { i: true }), run(' was the last thing on the road out of town.')])))), [['i', 'here']]);
});

test('struck text switched off by its own run, and a comment mark whose comment is missing, bring nothing in', () => {
  const styles = STYLES.replace('<w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:rPr><w:i/></w:rPr>', '<w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:rPr><w:strike/></w:rPr>');
  const text = '<w:p><w:pPr><w:pStyle w:val="Quote"/></w:pPr><w:r><w:rPr><w:strike w:val="0"/></w:rPr><w:t>Nothing here is struck out at all, whatever its style says.</w:t></w:r><w:r><w:commentReference w:id="9"/></w:r></w:p>';
  const r = parseDocx({ document: doc(text), styles });
  assert.deepEqual(r.blocks.flatMap((b) => b.marks), []);
});

test('an empty list item brings in no lone bullet or number, which would read as a scene break', () => {
  const numbering = `<w:numbering ${W}><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num></w:numbering>`;
  const r = parseDocx({ document: doc(para(LONG), para('Milk', { num: '1' }), para('', { num: '1' }), para(LONG2)), styles: STYLES, numbering });
  assert.ok(!r.blocks.some((b) => b.type === 'break' || b.text.trim() === '•'), JSON.stringify(shape(r).map((x) => x[0])));
  assert.ok(r.blocks.some((b) => b.text === '• Milk'));
});
