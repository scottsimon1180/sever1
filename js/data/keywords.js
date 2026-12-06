/* Keywords for each symbol, and Apple's map of which symbols are variants of
 * which, from the generated linked-icon-sheets/sf-symbols-8-keywords.js (see
 * ImportSymbolKeywords.py). Most words are Apple's own. Symbols Apple gave none
 * have supplementary ones instead -- written for them, copied from a related
 * symbol, or a bare number's or letter's -- which Related weighs lower. The
 * file is optional: without it every lookup comes back empty and the app runs
 * on names alone. */

import { count, indexOfName, keywordData } from "./sheet-loader.js";

let own = null;      // icon -> Apple's words for it, space-separated, "" if none
let extra = null;    // icon -> supplementary words, "" if none
let baseOf = null;   // icon -> the symbol Apple lists it as a variant of, or -1

/** Resolve the file's names to icons. Returns how many icons have keywords. */
export function buildKeywords() {
  const total = count();
  own = new Array(total).fill("");
  extra = new Array(total).fill("");
  baseOf = new Int32Array(total).fill(-1);

  const data = keywordData();
  if (!data) return { withKeywords: 0, fromApple: 0 };

  // Variants are written relative to their base: ".circle" is base + ".circle".
  for (const [baseName, list] of Object.entries(data.v || {})) {
    const base = indexOfName(baseName);
    if (base === -1) continue;
    for (const item of list.split(" ")) {
      const variant = indexOfName(item.startsWith(".") ? baseName + item : item);
      if (variant !== -1 && variant !== base) baseOf[variant] = base;
    }
  }

  for (const [name, words] of Object.entries(data.k || {})) {
    const icon = indexOfName(name);
    if (icon !== -1) own[icon] = words;
  }
  for (const [name, words] of Object.entries(data.s || {})) {
    const icon = indexOfName(name);
    if (icon !== -1) extra[icon] = words;
  }

  let withKeywords = 0;
  let fromApple = 0;
  for (let i = 0; i < total; i++) {
    const apple = own[i] || (baseOf[i] !== -1 && own[baseOf[i]]);
    if (apple) fromApple++;
    if (apple || extra[i]) withKeywords++;
  }
  return { withKeywords, fromApple };
}

const split = (words) => (words ? words.split(" ") : []);

/** Apple's words for an icon: its own, plus its base symbol's if a variant. */
export function appleKeywordsFor(i) {
  const inherited = baseOf[i] === -1 ? "" : own[baseOf[i]];
  return inherited ? split(own[i]).concat(split(inherited)) : split(own[i]);
}

/** Supplementary words, for a symbol Apple gave none; see ImportSymbolKeywords.py. */
export const extraKeywordsFor = (i) => split(extra[i]);

/** Every keyword an icon has, Apple's and supplementary alike -- for search. */
export function keywordsFor(i) {
  const apple = appleKeywordsFor(i);
  return extra[i] ? apple.concat(split(extra[i])) : apple;
}

/** The symbol Apple lists this one as a variant of, or -1. */
export const appleBaseOf = (i) => baseOf[i];
