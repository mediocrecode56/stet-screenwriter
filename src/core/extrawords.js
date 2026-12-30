// Words STET adds to a dictionary that lacks them, by language: everyday ones the published
// dictionaries leave out, mostly because they are spoken more than written, which is just what a
// script's dialogue is. Whole words, in lower case; a dictionary that has one already is not changed.

const EXTRA = {
  es: ['alante', 'atrás', 'palante', 'patrás', 'pacá', 'pallá', 'vámonos', 'cojones', 'zulo'],
};
const ALL = new Set(Object.values(EXTRA).flat());

/** The words for a dictionary, by its code or file name ("es_ES", "es-MX", "es"). */
export const extraWords = (code) => EXTRA[String(code).toLowerCase().split(/[_-]/)[0]] || [];

/** One of them, in any language (a Mac's own checker finds the language by itself). */
export const isExtraWord = (word) => ALL.has(word.normalize('NFC').toLowerCase());
