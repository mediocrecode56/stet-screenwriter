// Revise: everything about a Claude review except the network call. Any language: Claude finds
// the language of each passage itself and judges it by that language's own standards.
//
//  1. buildChunks()      split the script into review requests (scene-aligned,
//                        with read-only context from the preceding elements)
//  2. SYSTEM_PROMPT /
//     FINDINGS_SCHEMA    instructions + structured-output schema for Claude
//  3. validateFindings() check every answer against the snapshot it was made
//                        from: element exists, `original` is really there (as whole words),
//                        minimal span, no overlaps
//  4. revalidate()       after edits: keep, relocate or mark findings outdated
//  5. planApply()        turn accepted findings into conflict-free replacements
//
// Findings anchor to block ids (stable across edits) plus the exact original
// text, never to positions alone, so a suggestion is only ever applied to the
// text it was made for.

import { cueName, ALL_TYPES } from './model.js';

// The models, chosen by measuring (docs/DEVELOPING.md, "Which model reviews"): Sonnet 5.5 found every
// planted mistake, obvious and subtle, and left the characters' voices alone; Haiku 5.5 missed one
// subtle mistake in five; low effort found exactly what medium did for fewer tokens. The one
// sentence about the guidelines (core/guidelines.js) is a small job: the smallest model.
export const MODEL = 'claude-sonnet-5-5';
export const EFFORT = 'low';
export const SUMMARY_MODEL = 'claude-haiku-5-5';
// The factual claims a review lists are each checked by the smallest model with a web search of its
// own (low-cost agents, a few at a time): only a claim found wrong or out of date becomes a suggestion.
export const FACT_MODEL = SUMMARY_MODEL;
/** What Claude may report itself; 'fact' comes only from a checked claim (factFinding()). */
export const REVIEW_CATEGORIES = ['grammar', 'non_native', 'awkward'];
export const CATEGORIES = [...REVIEW_CATEGORIES, 'fact'];
export const CATEGORY_LABEL = { grammar: 'Grammar Error', non_native: 'Non-Native Construction', awkward: 'Awkward Phrasing', fact: 'Factual Error', spelling: 'Spelling' }; // (spelling: words ignored by Spelling)
export const CONFIDENCE = ['high', 'medium', 'low'];

// A review works the same way for both forms ('script' and 'prose', core/model.js), each with its own
// elements, its own defaults, its own guidelines and its own words. Elements Claude may flag unless the
// writer chooses others (Revise > SCOPE): in a screenplay, scene headings, cues, transitions and shots
// are context only (their own all-caps conventions); in prose, chapter and section titles, quotes and
// epigraphs are (titles, and other writers' words quoted as they were written). A scene break has no words.
const REVIEWABLE_OF = { script: new Set(['action', 'dialogue', 'paren']), prose: new Set(['prose', 'speech']) };
const ORDER_OF = {
  script: ['scene', 'action', 'character', 'dialogue', 'paren', 'transition', 'shot'],
  prose: ['scene', 'prose', 'speech', 'quote', 'section', 'epigraph'],
};
export const REVIEWABLE = REVIEWABLE_OF.script;
export const modeOf = (mode) => (mode === 'prose' ? 'prose' : 'script');
/** The elements a review can cover in a form, in the toolbar's order. */
export const elementOrder = (mode) => ORDER_OF[modeOf(mode)];
/** The elements a review covers in a form when the writer has chosen none. */
export const reviewableOf = (mode) => REVIEWABLE_OF[modeOf(mode)];
/** The element types a review checks: the writer's choice (settings.reviewTypes, or reviewTypesProse), or the form's usual ones. */
export function reviewTypes(chosen, mode = 'script') {
  if (!Array.isArray(chosen)) return new Set(reviewableOf(mode));
  return new Set(elementOrder(mode).filter((t) => chosen.includes(t)));
}
/** The words a review uses for its form: the document, its text in short, "every" (the guidelines'), and its scenes. */
export const WORDS = {
  script: { doc: 'screenplay', text: 'script', every: 'every screenplay', scene: 'scene', scenes: 'scenes' },
  prose: { doc: 'manuscript', text: 'text', every: 'all your prose', scene: 'chapter', scenes: 'chapters' },
};
export const wordsOf = (mode) => WORDS[modeOf(mode)];
/** Settings kept apart for each form: the guidelines, their direction and the scope's elements. A
 *  screenplay keeps the names they always had; prose adds "Prose" to them. */
export const settingKey = (name, mode) => (modeOf(mode) === 'prose' ? name + 'Prose' : name);
/** For each block, whether it lies in a scene the writer left out of reviews (`skip`: the scene headings' block ids). */
export function skippedBlocks(blocks, skip) {
  const out = new Array(blocks.length).fill(false);
  if (!skip || !skip.size) return out;
  let off = false;
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i].type === 'scene') off = skip.has(blocks[i].id);
    out[i] = off;
  }
  return out;
}
/** A page range kept for reviews, `[from, to]` (1-based, inclusive), clamped to `n` pages; null when it is
 *  missing, unreadable or covers every page (the whole screenplay). */
export function pageRange(range, n) {
  if (!Array.isArray(range) || range.length !== 2 || !(n > 0)) return null;
  let [a, b] = range.map((x) => Math.trunc(Number(x)));
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (a > b) [a, b] = [b, a];
  a = Math.max(1, Math.min(n, a)); b = Math.max(1, Math.min(n, b));
  return a <= 1 && b >= n ? null : [a, b];
}
/** For each block, whether no line of it is printed on pages `range` (see pageRange; `pages` from layout.paginate). */
export function outsidePages(blocks, pages, range) {
  const r = pageRange(range, pages ? pages.length : 0);
  const out = new Array(blocks.length).fill(!!r);
  if (!r) return out;
  for (let p = r[0] - 1; p < r[1]; p++) for (const it of pages[p].items) if (it.bi < out.length) out[it.bi] = false;
  return out;
}
const LABEL = {
  scene: 'SCENE HEADING', action: 'ACTION', character: 'CHARACTER', paren: 'PARENTHETICAL', dialogue: 'DIALOGUE', transition: 'TRANSITION', shot: 'SHOT',
  prose: 'PROSE', speech: 'DIALOGUE', quote: 'QUOTE', section: 'SECTION', epigraph: 'EPIGRAPH', break: 'SCENE BREAK',
};
const labelOf = (type, mode) => (type === 'scene' && modeOf(mode) === 'prose' ? 'CHAPTER' : LABEL[type] || type.toUpperCase());

const PROMPT_WORDS = {
  script: {
    intro: 'You are a line editor reviewing a screenplay for language problems. The screenplay may be written in any language, and the writer may not be a native speaker of it.',
    main: "the script's action lines",
    conventions: `- Dialogue is how characters speak. Slang, dialect, contractions, fragments, run-ons, profanity, verbal tics, deliberate errors and informal grammar are usually intentional characterization. Never make dialogue more formal. Flag dialogue only when the wording reads as the writer's English mistake rather than the character's voice, and then usually with low or medium confidence.
- Action lines follow screenplay convention: present tense, terse, sentence fragments are normal ("Rain. Silence."), character names in capitals when introduced, sound cues in capitals. Do not flag these conventions.
- Scene headings, character cues, transitions and shots are written in capitals with their own abbreviations (INT., EXT., V.O., O.S., CONT'D, CUT TO:). When one is inside <review>, flag only a misspelt or wrong word in it, never its capitals, abbreviations or layout.
`,
    unsaid: 'A screenplay leaves things unsaid on purpose',
  },
  prose: {
    intro: 'You are a line editor reviewing prose (a novel, a story, an essay or a paper) for language problems. It may be written in any language, and the writer may not be a native speaker of it.',
    main: 'the narration',
    conventions: `- Dialogue is how characters speak, whether it is a DIALOGUE element or speech in quotation marks within PROSE. Slang, dialect, contractions, fragments, run-ons, profanity, verbal tics, deliberate errors and informal grammar are usually intentional characterization. Never make dialogue more formal. Flag dialogue only when the wording reads as the writer's mistake rather than the character's voice, and then usually with low or medium confidence.
- Narration is the author's voice: deliberate fragments, long or breathless sentences, unusual rhythm, a first-person narrator's own way of speaking, and a consistent house style of punctuation (dashes, the serial comma or not, the language's own quotation marks) are choices. Do not flag them.
- Chapter titles and section headings may be fragments or wordplay: when one is inside <review>, flag only a misspelt or wrong word in it. A QUOTE or an EPIGRAPH may cite another writer word for word: flag only an obvious typo in it, never its wording.
`,
    unsaid: 'Good prose leaves things unsaid on purpose',
  },
};

/** Claude's instructions for a review of one form ('script' or 'prose'). */
export function systemPrompt(mode = 'script') {
  const w = PROMPT_WORDS[modeOf(mode)];
  return `${w.intro} Your job is to find real problems and propose the smallest possible fix — never to restyle the writing.

Languages:
- Work out the language of each passage yourself and judge it by the grammar, spelling conventions, punctuation and idiom of that language (and of its regional variety, when the text consistently uses one: Brazilian or European Portuguese, Latin American or Peninsular Spanish, British or American English, and so on). Never apply the rules of one language to another.
- A character may speak another language, or mix languages, on purpose. Review such a passage in its own language; never translate it and never flag it only for not being in the text's main language.
- Write every explanation in the main language of ${w.main}, so the writer reads it in the language they are writing in.

Report three kinds of issues:
- grammar: errors in grammar, verb tense, agreement (subject–verb, gender, number, case), articles, prepositions, pronouns, particles or word forms, and punctuation that affects grammatical correctness.
- non_native: grammatically possible but unnatural wording that a fluent native writer of that language would not produce — non-idiomatic collocations, literal translations from another language, unnatural prepositions, word order or register.
- awkward: clumsy or tangled wording, unidiomatic expressions, or word choices that misfire in that language (a word that does not mean what the writer evidently intends, or that no fluent writer would pick for it).

Protect the writer's voice:
${w.conventions}- Do not change meaning, tone, emotional intention or a character's personality. Do not flatten distinctive prose into generic English. Unusual is not the same as wrong.
- When a phrase could be a deliberate stylistic choice, either leave it alone or flag it with low confidence and say in the explanation that it may be intentional.
- You are checking the language, not editing the story. Do not flag a passage because it could be clearer, simpler, shorter or easier to follow, because it lacks context or explanation, or because you would phrase it differently. ${w.unsaid}, and the reader is not expected to understand every line out of context. Flag clarity only when the English itself makes the meaning come out wrong (a misplaced modifier, an ambiguous pronoun that a grammatical fix resolves).
- If a passage is correct and natural, report nothing for it. An empty list is the right answer for clean text.

For each issue give:
- element: the id of the element where it occurs (for example "e7"). Only elements inside <review> may be flagged; <context> is for understanding only.
- original: text copied character for character from that element, in its own script and spelling — the shortest span that contains the problem (usually a few words, not the whole sentence).
- replacement: what should replace original. Change only what is needed and keep the writer's own words everywhere else.
- explanation: one short plain sentence, at most 12 words, saying what is wrong. For grammar, name the rule in a few words ("Subject and verb must agree.", "Past tense needed here."), with no lesson and no example. Never restate the original or the replacement.
- confidence: "high" = clearly an error a careful editor would fix; "medium" = very likely unnatural but could be deliberate; "low" = possibly intentional or a matter of taste.
- guideline: the number of the writer's guideline that covers this passage (for example "G3"), when the writer's guidelines are listed below and one clearly does; otherwise an empty string.

Never report the same span twice or two overlapping spans — combine them into one finding.

Factual claims (listed apart, in "claims", never as findings): every statement in a <review> element that presents something about the real world as true and could be checked — a date, a historical event, a real place, person, organisation or product, science, medicine, law, technology, a statistic or a record. The story's own invented facts (its characters, their lives, a made-up town) are not claims, nor are a character's opinions, jokes, lies or mistakes the scene makes plain. For each give:
- element: the id of the element that states it.
- original: the shortest span copied character for character from that element that states it (the words a correction would change).
- claim: the claim as one self-contained sentence, with what the scene makes clear (who, when, where), so it can be checked on its own.
List at most eight, the most checkable first. Do not judge them: each is checked separately.`;
}
export const SYSTEM_PROMPT = systemPrompt('script');

/** A checker's instructions: one claim from the writing, checked with web search. */
export const FACT_SYSTEM = `You check one factual claim made in a screenplay, a novel or another piece of writing. Search the web for reliable, current sources (official sites, encyclopedias, major news, scientific or government bodies) and decide whether the claim is accurate today. Treat the work's own story as fiction: judge only what it says about the real world. If the scene is set in the past, judge the claim as of that time.

Answer with one JSON object and nothing else:
{"verdict": "correct" | "wrong" | "outdated" | "unsure", "replacement": "...", "explanation": "...", "source": "..."}
- verdict: "correct" when reliable sources confirm it; "wrong" when they show it is false; "outdated" when it was true but no longer is; "unsure" when the sources disagree or you found none.
- replacement: for "wrong" or "outdated", the corrected wording of the quoted text, changing as little as possible and keeping the writer's words and language; otherwise "".
- explanation: one short plain sentence, at most 15 words, in the language of the quoted text, saying what the sources say.
- source: the address of the most reliable page you used, or "".`;

/** The checker's message for one claim ({ original, claim, element text }). */
export function factPrompt({ original, claim, text }) {
  return `<claim>${claim}</claim>\n<quoted>${original}</quoted>\n<line>${text}</line>\n\nCheck the claim.`;
}

/** The checker's answer: its JSON object (the last one in the text, so a sentence before it does no harm), or null. */
export function parseVerdict(text) {
  const s = String(text || '');
  // (lastIndexOf clamps a negative start to 0, so each loop stops itself at the first character)
  for (let end = s.lastIndexOf('}'); end > 0; end = s.lastIndexOf('}', end - 1)) {
    for (let start = s.lastIndexOf('{', end); start >= 0; start = start ? s.lastIndexOf('{', start - 1) : -1) {
      try {
        const v = JSON.parse(s.slice(start, end + 1));
        if (v && ['correct', 'wrong', 'outdated', 'unsure'].includes(v.verdict)) return v;
      } catch { /* not this span */ }
    }
  }
  return null;
}

/** A checked claim as a raw finding (as Claude reports one, for validateFindings()), or null when there is nothing to fix. */
export function factFinding(c, v) {
  if (!v || !['wrong', 'outdated'].includes(v.verdict)) return null;
  const replacement = typeof v.replacement === 'string' ? v.replacement.trim() : '';
  if (!replacement || replacement === c.original) return null;
  const source = typeof v.source === 'string' && /^https?:\/\/\S+$/.test(v.source.trim()) ? v.source.trim() : '';
  const why = (typeof v.explanation === 'string' && v.explanation.trim()) || (v.verdict === 'outdated' ? 'This is no longer true.' : 'Reliable sources say otherwise.');
  return {
    element: c.element, category: 'fact', original: c.original, replacement,
    explanation: (why + (source ? ` Source: ${source}` : '')).slice(0, 600),
    confidence: source ? 'high' : 'medium', guideline: '',
  };
}

/** The claims of one chunk's answer worth checking: each in a reviewable element, quoted from it, at most `max`. */
export function claimsOf(chunk, raw, max = 8) {
  const byId = new Map(chunk.ids.map((x) => [x.id, x]));
  const out = [], seen = new Set();
  for (const c of Array.isArray(raw) ? raw : []) {
    const el = c && byId.get(String(c.element).trim());
    if (!el || typeof c.original !== 'string' || !c.original.trim() || typeof c.claim !== 'string' || !c.claim.trim()) continue;
    // (quoted as whole words, in either Unicode form, as validateFindings() will want it)
    const original = [c.original, c.original.normalize('NFC'), c.original.normalize('NFD')].find((o) => findWhole(el.text, o) !== -1);
    if (original == null || seen.has(el.id + '\n' + original)) continue;
    seen.add(el.id + '\n' + original);
    out.push({ element: el.id, original, claim: c.claim.trim().slice(0, 400), text: el.text });
    if (out.length >= max) break;
  }
  return out;
}

export const FINDINGS_SCHEMA = {
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          element: { type: 'string' },
          category: { type: 'string', enum: REVIEW_CATEGORIES },
          original: { type: 'string' },
          replacement: { type: 'string' },
          explanation: { type: 'string' },
          confidence: { type: 'string', enum: CONFIDENCE },
          guideline: { type: 'string' },
        },
        required: ['element', 'category', 'original', 'replacement', 'explanation', 'confidence', 'guideline'],
        additionalProperties: false,
      },
    },
    claims: {
      type: 'array',
      items: {
        type: 'object',
        properties: { element: { type: 'string' }, original: { type: 'string' }, claim: { type: 'string' } },
        required: ['element', 'original', 'claim'],
        additionalProperties: false,
      },
    },
  },
  required: ['findings', 'claims'],
  additionalProperties: false,
};

function speakerOf(blocks, i) {
  for (let k = i - 1; k >= 0 && k >= i - 8; k--) {
    const t = blocks[k].type;
    if (t === 'character') return cueName(blocks[k].text);
    if (t !== 'paren' && t !== 'dialogue') return '';
  }
  return '';
}

function describe(blocks, i, id, mode) {
  const b = blocks[i];
  let label = labelOf(b.type, mode);
  if (b.type === 'dialogue' || b.type === 'paren') {
    const who = speakerOf(blocks, i);
    if (who) label += ` — ${who}`;
  }
  return `${id} [${label}] ${JSON.stringify(b.text)}`;
}

/**
 * Split blocks into review chunks of roughly `target` characters of reviewable
 * text, breaking at scene headings where possible. Each chunk lists its
 * elements with short ids and carries up to `contextChars` of the preceding
 * text as read-only context.
 */
export function buildChunks(blocks, { target = 6000, contextChars = 1200, mode = 'script', types = reviewableOf(mode), skip = null, outside = null } = {}) {
  const chunks = [];
  // A scene left out, or a block on no page of the chosen range, is not sent at all, not even as context.
  const out = skippedBlocks(blocks, skip);
  if (outside) for (let i = 0; i < out.length; i++) out[i] = out[i] || !!outside[i];
  let start = 0;
  while (start < blocks.length) {
    let end = start, size = 0, lastScene = -1;
    while (end < blocks.length) {
      const b = blocks[end];
      if (b.type === 'scene' && end > start) lastScene = end;
      if (types.has(b.type) && !out[end]) size += b.text.length;
      end++;
      if (size >= target) {
        // Prefer ending just before a scene heading in the back half of the chunk.
        if (lastScene > start && lastScene - start > (end - start) / 2) end = lastScene;
        break;
      }
    }
    chunks.push(makeChunk(blocks, start, end, contextChars, types, out, modeOf(mode)));
    start = end;
  }
  const withText = chunks.filter((c) => c.ids.length);
  withText.forEach((c, i) => { c.index = i; c.total = withText.length; });
  return withText;
}

function makeChunk(blocks, start, end, contextChars, types, out, mode) {
  const ids = []; // element id -> block id, only reviewable elements with text
  const lines = [];
  let chars = 0;
  for (let i = start; i < end; i++) {
    const b = blocks[i];
    if (!b.text.trim() || out[i]) continue;
    if (types.has(b.type)) {
      const id = 'e' + (ids.length + 1);
      ids.push({ id, blockId: b.id, text: b.text, type: b.type, speaker: b.type === 'action' ? '' : speakerOf(blocks, i) });
      lines.push(describe(blocks, i, id, mode));
      chars += b.text.length;
    } else {
      lines.push(describe(blocks, i, '--', mode));
    }
  }
  const ctx = [];
  let used = 0;
  for (let i = start - 1; i >= 0 && used < contextChars; i--) {
    if (!blocks[i].text.trim() || out[i]) continue;
    ctx.unshift(describe(blocks, i, '--', mode));
    used += blocks[i].text.length;
  }
  return { start, end, ids, chars, contextLines: ctx, lines, mode };
}

/** The user message for one chunk. */
export function chunkPrompt(chunk) {
  return `${chunk.mode === 'prose' ? 'Manuscript' : 'Screenplay'} section ${chunk.index + 1} of ${chunk.total}. Each line is: id [ELEMENT TYPE — speaker] "text as a JSON string". Lines with id "--" are not reviewable.

<context>
${chunk.contextLines.join('\n') || '(start of the text)'}
</context>

<review>
${chunk.lines.join('\n')}
</review>

Report the language problems in the <review> elements, and list their factual claims.`;
}

// ---- validation --------------------------------------------------------------------

// Scripts written without spaces between words (Chinese, Japanese, Thai, Lao, Khmer, Burmese,
// Tibetan): there every character is its own boundary, so a passage may start or end inside a run.
const SPACELESS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Tibetan}]/u;
export const spaceless = (t) => SPACELESS.test(t);
/** A letter, digit or mark of a spaced word (whose inside a passage must not start or end in). */
const inWord = (c, extra) => !!c && !SPACELESS.test(c) && (/[\p{L}\p{N}\p{M}]/u.test(c) || extra.includes(c));

let seq = 0;
const nextId = () => 'f' + (++seq).toString(36);

/** Shrink (original -> replacement) to the changed words, keeping whole words. */
export function minimalEdit(text, s, e, replacement) {
  const orig = text.slice(s, e);
  let p = 0;
  while (p < orig.length && p < replacement.length && orig[p] === replacement[p]) p++;
  let q = 0;
  while (q < orig.length - p && q < replacement.length - p && orig[orig.length - 1 - q] === replacement[replacement.length - 1 - q]) q++;
  // Widen back to word boundaries so the visible change is a readable phrase.
  const isW = (c) => inWord(c, "'’");
  while (p > 0 && (isW(orig[p - 1]) || isW(replacement[p - 1]))) p--;
  while (q > 0 && (isW(orig[orig.length - q]) || isW(replacement[replacement.length - q]))) q--;
  return { s: s + p, e: e - q, rep: replacement.slice(p, replacement.length - q) };
}

/**
 * Turn Claude's raw findings for a chunk into validated findings. Anything
 * that does not match the snapshot exactly is discarded (and counted).
 */
export function validateFindings(chunk, raw, blockRefs) {
  const byId = new Map(chunk.ids.map((x) => [x.id, x]));
  const out = [];
  let rejected = 0;
  for (const r of Array.isArray(raw) ? raw : []) {
    const el = r && byId.get(String(r.element).trim());
    const ok = el && CATEGORIES.includes(r.category) && CONFIDENCE.includes(r.confidence) &&
      typeof r.original === 'string' && r.original.length > 0 && typeof r.replacement === 'string' &&
      typeof r.explanation === 'string' && r.replacement !== r.original;
    if (!ok) { rejected++; continue; }
    // (Claude may answer in another Unicode form than the script is stored in: é as one character or two.)
    const orig = [r.original, r.original.normalize('NFC'), r.original.normalize('NFD')].find((o) => findWhole(el.text, o) !== -1);
    if (orig == null) { rejected++; continue; } // not in the element, or only inside longer words
    const rep = orig === r.original ? r.replacement : r.replacement.normalize(orig === r.original.normalize('NFC') ? 'NFC' : 'NFD');
    const at = findWhole(el.text, orig);
    const m = minimalEdit(el.text, at, at + orig.length, rep);
    if (m.e - m.s === 0 && m.rep === '') { rejected++; continue; }
    out.push({
      id: nextId(), chunk: chunk.index, blockId: el.blockId, ref: blockRefs ? blockRefs.get(el.blockId) : null,
      s: m.s, e: m.e, original: el.text.slice(m.s, m.e), replacement: m.rep,
      shownOriginal: orig, shownReplacement: rep,
      // How much of the passage shown to the writer lies around the minimal span (for hover).
      padL: m.s - at, padR: at + orig.length - m.e,
      contextBefore: el.text.slice(Math.max(0, m.s - 30), m.s), contextAfter: el.text.slice(m.e, m.e + 30),
      category: r.category, confidence: r.confidence, explanation: r.explanation.trim().slice(0, 600),
      type: el.type, ...(el.speaker ? { speaker: el.speaker } : {}), // (what the guidelines learn from)
      ...(typeof r.guideline === 'string' && r.guideline.trim() ? { tagged: r.guideline.trim().slice(0, 12) } : {}), // (the guideline Claude says covers it: core/guidelines.js)
      decision: null, appliedText: null,
    });
  }
  return { findings: resolveOverlaps(out), rejected };
}

/**
 * Where `needle` stands in `text` as whole words: not the inside of a longer word
 * ("creatur" is not in "creature"). The first such place, or -1.
 */
export function findWhole(text, needle) {
  if (!needle) return -1;
  const isW = (c) => inWord(c, '_');
  const wl = isW(needle[0]), wr = isW(needle[needle.length - 1]);
  for (let i = text.indexOf(needle); i !== -1; i = text.indexOf(needle, i + 1)) {
    if ((!wl || !isW(text[i - 1])) && (!wr || !isW(text[i + needle.length]))) return i;
  }
  return -1;
}

const RANK = { high: 3, medium: 2, low: 1 };

/** Within each element keep non-overlapping findings, higher confidence first. */
export function resolveOverlaps(findings) {
  const keep = [];
  const sorted = [...findings].sort((a, b) => RANK[b.confidence] - RANK[a.confidence] || (a.s - b.s));
  for (const f of sorted) {
    const clash = keep.some((k) => k.blockId === f.blockId && f.s < Math.max(k.e, k.s + 1) && Math.max(f.e, f.s + 1) > k.s);
    if (!clash) keep.push(f);
  }
  return keep.sort((a, b) => (a.chunk - b.chunk) || 0);
}

// ---- decisions and locating suggestions ------------------------------------------------
//
// A suggestion never changes by itself: its original text, replacement,
// explanation, category, confidence and decision stay exactly as reviewed until
// the writer decides. Only *where* it is gets recomputed after edits, and only
// when that is certain; otherwise it is reported as not locatable, never
// pointed at a different passage.

// ('held': never shown as open because the writer's guidelines cover it; kept with the review, so
// nothing a guideline does is out of sight, and REOPEN brings it back.)
export const DECISIONS = ['accepted', 'discarded', 'ignored', 'guideline', 'held'];
export const DECISION_LABEL = { accepted: 'Accepted', discarded: 'Discarded', ignored: 'Ignored', guideline: 'Added to guidelines', held: 'Held back by your guidelines' };

export function indexById(blocks) {
  const m = new Map();
  for (let i = 0; i < blocks.length; i++) m.set(blocks[i].id, i);
  return m;
}

/** The text a suggestion is anchored to: the original, or what accepting it put in. */
export const anchorText = (f) => (f.decision === 'accepted' && f.appliedText != null ? f.appliedText : f.original);

function occurrences(text, needle) {
  let n = 0, i = -1, at = -1;
  while ((i = text.indexOf(needle, i + 1)) !== -1) { n++; at = i; if (n > 1) break; }
  return { n, at };
}

/** Changed region between two versions of a text: [p, oldEnd) became [p, newEnd). */
function diffRegion(a, b) {
  let p = 0;
  const n = Math.min(a.length, b.length);
  while (p < n && a.charCodeAt(p) === b.charCodeAt(p)) p++;
  let q = 0;
  while (q < n - p && a.charCodeAt(a.length - 1 - q) === b.charCodeAt(b.length - 1 - q)) q++;
  return { p, oldEnd: a.length - q, newEnd: b.length - q };
}

/**
 * Find a suggestion's passage in the current blocks. Returns {b, s, e} (and
 * updates the suggestion's stored position) or null. In order:
 *  1. its element is unchanged;
 *  2. its element changed elsewhere (exact diff against the last version seen);
 *  3. reopened from disk and the stored position still holds;
 *  4. the same text with the same surrounding context, once in its element;
 *  5. the same text alone, once in its element, if distinctive (2+ words or 8+ characters);
 *  6. the same text with its surrounding context, once in the whole script.
 */
export function locate(f, blocks, idx = indexById(blocks)) {
  // Reopened after it was accepted: the script normally still holds the change; after an undo, the original.
  if (!f.decision && f.appliedText != null) return locateText(f, blocks, idx, f.appliedText) || locateText(f, blocks, idx, f.original);
  return locateText(f, blocks, idx, anchorText(f));
}

function locateText(f, blocks, idx, anchor) {
  if (!anchor) return null;
  const found = (i, s) => {
    f.blockId = blocks[i].id; f.s = s; f.e = s + anchor.length; f.ref = blocks[i];
    return { b: i, s, e: f.e };
  };
  const i = f.blockId == null ? undefined : idx.get(f.blockId);
  const b = i === undefined ? null : blocks[i];
  const cb = f.contextBefore.slice(-12), ca = f.contextAfter.slice(0, 12);
  if (b) {
    if (b === f.ref) return { b: i, s: f.s, e: f.e };
    if (f.ref && f.ref.id === b.id) {
      const d = diffRegion(f.ref.text, b.text);
      if (d.oldEnd <= f.s) {
        const s = f.s + (d.newEnd - d.oldEnd);
        if (b.text.substr(s, anchor.length) === anchor) return found(i, s);
      } else if (d.p >= f.e) {
        if (b.text.substr(f.s, anchor.length) === anchor) return found(i, f.s);
      }
    } else if (!f.ref && b.text.substr(f.s, anchor.length) === anchor && b.text.slice(Math.max(0, f.s - f.contextBefore.length), f.s) === f.contextBefore) {
      return found(i, f.s);
    }
    const withCtx = occurrences(b.text, cb + anchor + ca);
    if (withCtx.n === 1) return found(i, withCtx.at + cb.length);
    if (/\S\s+\S/.test(anchor.trim()) || anchor.trim().length >= (spaceless(anchor) ? 4 : 8)) {
      const alone = occurrences(b.text, anchor);
      if (alone.n === 1) return found(i, alone.at);
    }
  }
  if ((cb + ca).trim().length >= 6) {
    let hit = -1, at = -1;
    for (let k = 0; k < blocks.length; k++) {
      const o = occurrences(blocks[k].text, cb + anchor + ca);
      if (!o.n) continue;
      if (o.n > 1 || hit !== -1) { hit = -2; break; }
      hit = k; at = o.at + cb.length;
    }
    if (hit >= 0) return found(hit, at);
  }
  return null;
}

/** The full passage shown in the panel, if it is still intact around the located span. */
export function shownRange(f, at, blocks) {
  if (!at || f.decision === 'accepted') return at;
  const t = blocks[at.b].text, s = at.s - (f.padL || 0), e = at.e + (f.padR || 0);
  return s >= 0 && t.slice(s, e) === f.shownOriginal ? { b: at.b, s, e } : at;
}

/** A reopened suggestion whose change is still in the script: accepting it again only records the decision. */
export function isApplied(f, at, blocks) {
  return !!at && !f.decision && f.appliedText != null && blocks[at.b].text.slice(at.s, at.e) === f.appliedText;
}

/** Sort suggestions in place as their passages appear in the script (last known place for lost ones). */
export function sortByText(findings, blocks) {
  const idx = indexById(blocks);
  return findings.sort((a, b) => ((idx.get(a.blockId) ?? 1e9) - (idx.get(b.blockId) ?? 1e9)) || (a.s - b.s));
}

/** Locate every suggestion; returns Map(id -> {b, s, e} | null). */
export function locateAll(findings, blocks) {
  const idx = indexById(blocks);
  const out = new Map();
  for (const f of findings) out.set(f.id, locate(f, blocks, idx));
  return out;
}

/**
 * Plan replacements for undecided suggestions whose original text is exactly
 * where they say. Returns { matches: [{b, s, e}], replacements, applied } with
 * non-overlapping ranges in document order, ready for Editor.replaceRanges().
 */
export function planApply(findings, blocks) {
  const idx = indexById(blocks);
  const items = [];
  for (const f of findings) {
    if (f.decision) continue;
    const at = locate(f, blocks, idx);
    if (!at || blocks[at.b].text.slice(at.s, at.e) !== f.original) continue;
    items.push({ ...at, f });
  }
  items.sort((x, y) => (x.b - y.b) || (x.s - y.s));
  const out = { matches: [], replacements: [], applied: [] };
  let last = null;
  for (const it of items) {
    if (last && last.b === it.b && it.s < last.e) continue; // never apply overlapping edits
    out.matches.push({ b: it.b, s: it.s, e: it.e });
    out.replacements.push(it.f.replacement);
    out.applied.push(it.f);
    last = it;
  }
  return out;
}

/**
 * After a plan was applied (one edit): record the accepted suggestions and move
 * every other suggestion in the touched elements exactly past the edits. One an
 * edit overlapped keeps its last position and is left to locate().
 */
export function afterApply(findings, plan, blocks) {
  const edits = new Map(); // block index -> [{s, e, d, f}]
  plan.matches.forEach((m, k) => {
    const list = edits.get(m.b) || [];
    list.push({ s: m.s, e: m.e, f: plan.applied[k], d: plan.replacements[k].length - (m.e - m.s) });
    edits.set(m.b, list);
  });
  for (const [bi, list] of edits) {
    const block = blocks[bi];
    for (const f of findings) {
      if (f.blockId !== block.id) continue;
      const own = list.find((ed) => ed.f === f);
      let shift = 0, broken = false;
      for (const ed of list) {
        if (ed === own) continue;
        if (ed.e <= f.s) shift += ed.d;
        else if (ed.s < f.e) broken = true;
      }
      if (own) {
        f.decision = 'accepted';
        f.s += shift;
        f.e = f.s + f.replacement.length;
        f.appliedText = block.text.slice(f.s, f.e);
        f.ref = block;
      } else if (!broken) {
        f.s += shift; f.e += shift;
        // A reopened one may hold its accepted change or, after an undo, the original.
        const texts = !f.decision && f.appliedText != null ? [f.appliedText, f.original] : [anchorText(f)];
        const t = texts.find((x) => block.text.substr(f.s, x.length) === x);
        if (t != null) { f.e = f.s + t.length; f.ref = block; }
      }
    }
  }
}

// ---- storing a review in the .stet file -------------------------------------------------

const KEEP = ['id', 's', 'e', 'padL', 'padR', 'original', 'replacement', 'shownOriginal', 'shownReplacement', 'contextBefore', 'contextAfter', 'category', 'confidence', 'explanation', 'decision', 'appliedText', 'guide', 'heldBy', 'type', 'speaker'];

/** Plain-JSON form of a review. Block ids aren't stored in files, so positions use element numbers. */
export function reviewToJSON(review, blocks) {
  if (!review) return null;
  const idx = indexById(blocks);
  return {
    id: review.id, at: review.at, model: review.model, state: review.state, ...(review.strict ? { strict: true } : {}),
    findings: review.findings.map((f) => {
      const o = {};
      for (const k of KEEP) if (f[k] !== undefined && f[k] !== null) o[k] = f[k];
      o.el = f.blockId != null && idx.has(f.blockId) ? idx.get(f.blockId) : -1;
      return o;
    }),
  };
}

const isStr = (v) => typeof v === 'string';
const SAFE_ID = /^[\w-]{1,64}$/; // (ids go into the page's markup: a file cannot smuggle any in)
/** Rebuild a stored review against freshly loaded blocks; invalid entries are dropped. */
export function reviewFromJSON(r, blocks) {
  if (!r || typeof r !== 'object' || !Array.isArray(r.findings)) return null;
  const findings = [];
  for (const x of r.findings) {
    if (!x || !isStr(x.id) || !SAFE_ID.test(x.id) || !isStr(x.original) || !isStr(x.replacement) || !CATEGORIES.includes(x.category)) continue;
    const el = Number.isInteger(x.el) && x.el >= 0 && x.el < blocks.length ? x.el : -1;
    findings.push({
      id: x.id, blockId: el === -1 ? null : blocks[el].id, ref: null,
      s: Number.isInteger(x.s) ? x.s : 0, e: Number.isInteger(x.e) ? x.e : 0,
      padL: Number.isInteger(x.padL) && x.padL >= 0 ? x.padL : 0, padR: Number.isInteger(x.padR) && x.padR >= 0 ? x.padR : 0,
      original: x.original, replacement: x.replacement,
      shownOriginal: isStr(x.shownOriginal) ? x.shownOriginal : x.original,
      shownReplacement: isStr(x.shownReplacement) ? x.shownReplacement : x.replacement,
      contextBefore: isStr(x.contextBefore) ? x.contextBefore : '', contextAfter: isStr(x.contextAfter) ? x.contextAfter : '',
      category: x.category, confidence: CONFIDENCE.includes(x.confidence) ? x.confidence : 'medium',
      explanation: isStr(x.explanation) ? x.explanation : '',
      decision: x.decision === 'dictionary' ? 'guideline' : DECISIONS.includes(x.decision) ? x.decision : null, // (before 0.37: "in dictionary")
      appliedText: isStr(x.appliedText) ? x.appliedText : null,
      ...(isStr(x.heldBy) && x.heldBy ? { heldBy: x.heldBy.slice(0, 200) } : {}),
      ...(ALL_TYPES.includes(x.type) ? { type: x.type } : {}), ...(isStr(x.speaker) && x.speaker ? { speaker: x.speaker.slice(0, 60) } : {}),
      ...(x.guide && typeof x.guide.score === 'number' ? { guide: { score: x.guide.score, notes: Array.isArray(x.guide.notes) ? x.guide.notes.filter(isStr) : [] } } : {}),
    });
  }
  return { id: isStr(r.id) && SAFE_ID.test(r.id) ? r.id : 'r0', at: isStr(r.at) ? r.at : null, model: isStr(r.model) ? r.model : MODEL, state: isStr(r.state) ? r.state : 'complete', ...(r.strict === true ? { strict: true } : {}), findings };
}

/** Rough size of a review for the consent dialog. */
export function estimate(chunks) {
  const chars = chunks.reduce((n, c) => n + c.lines.join('\n').length + c.contextLines.join('\n').length, 0);
  return { requests: chunks.length, inputTokens: Math.round(chars / 3.6 + chunks.length * (SYSTEM_PROMPT.length / 3.6 + 120)) };
}

// ---- the writer's ignores in this script -------------------------------------------------
// (What the writer never wants flagged is in core/guidelines.js; spelling keeps its own lists.)

export const normalize = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Entry stored in the .stet file when a finding is ignored. */
export function ignoreEntry(f) {
  return { text: f.shownOriginal, category: f.category };
}

/** The revision's own ignores: the spelling ones kept in the same list are not the revision's. */
export const revisionIgnores = (ignored = []) => ignored.filter((x) => x && x.category !== 'spelling');

/** Drop findings the writer has ignored in this script (same passage, same category). */
export function applyUserLists(findings, { ignored = [] } = {}) {
  const ign = new Set(revisionIgnores(ignored).map((x) => x.category + '\u0000' + normalize(x.text)));
  const kept = [];
  let suppressed = 0;
  for (const f of findings) {
    if (ign.has(f.category + '\u0000' + normalize(f.shownOriginal))) suppressed++; else kept.push(f);
  }
  return { findings: kept, suppressed };
}

/** Extra instructions so Claude doesn't spend effort on what the writer chose to keep in this script. */
export function listsPrompt({ ignored = [] } = {}) {
  const ign = [...new Set(revisionIgnores(ignored).map((x) => x.text.trim()).filter(Boolean))].slice(0, 200);
  return ign.length ? `Passages the writer has already reviewed and chosen to keep. Do not flag them again:\n${ign.map((d) => JSON.stringify(d)).join('\n')}` : '';
}
