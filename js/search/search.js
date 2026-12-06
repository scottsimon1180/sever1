/* Query matching and result ordering.
 *
 * Typing "file square" must match "file.square.down" regardless of the order
 * the words appear in the name, so every term is matched independently and the
 * results intersected. Terms match word prefixes: "square" finds "square",
 * "arrow.square.down" and "squareshape".
 *
 * The words are a symbol's name components, any hand tags, and its keywords --
 * Apple's own, or ones written for the symbols Apple left bare -- so "send"
 * finds "paperplane". A symbol whose name has every
 * word typed still ranks ahead of one found through keywords alone. */

import { getName } from "../data/sheet-loader.js";
import { tokensFor } from "../data/icon-model.js";
import { iconsWithPrefix } from "./search-index.js";

function parseQuery(raw) {
  return String(raw || "")
    .toLowerCase()
    .split(/[\s.]+/)
    .filter(Boolean);
}

/** Does every term start some component of the icon's name? */
function nameHasTerms(index, terms) {
  const parts = tokensFor(index);
  return terms.every((term) => parts.some((part) => part.startsWith(term)));
}

/* The first three tests -- exact name, name prefix, found by name rather than
 * by keyword alone -- are each yes or no, so one number holds all three: the
 * weights are powers of two in the order the tests run, 0 for the better
 * answer, which makes comparing the numbers the same as comparing the three in
 * sequence. Ranking a single-letter query sorts five thousand names, and
 * deriving each one's key inside the comparator meant re-deriving it on every
 * one of tens of thousands of comparisons. */
function rank(index, name, query, terms) {
  return (name === query ? 0 : 4) +
    (name.startsWith(query) ? 0 : 2) +
    (nameHasTerms(index, terms) ? 0 : 1);
}

/** Rank so the plainest, most obvious names come first. */
function compare(a, b) {
  if (a.rank !== b.rank) return a.rank - b.rank;
  // Then simpler names -- fewer components means less qualified.
  if (a.parts !== b.parts) return a.parts - b.parts;
  if (a.name.length !== b.name.length) return a.name.length - b.name.length;
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
}

/**
 * Filter `pool` (an ordered list of icon indices) by `raw`.
 * Returns { results, usedFallback }.
 */
export function search(raw, pool) {
  const terms = parseQuery(raw);
  if (terms.length === 0) return { results: pool, usedFallback: false };

  const allowed = pool instanceof Set ? pool : new Set(pool);

  // Intersect term by term, starting from the smallest candidate set.
  const perTerm = terms.map(iconsWithPrefix);
  perTerm.sort((a, b) => a.size - b.size);

  const matches = [];
  const smallest = perTerm[0];
  for (const index of smallest) {
    if (!allowed.has(index)) continue;
    let ok = true;
    for (let t = 1; t < perTerm.length; t++) {
      if (!perTerm[t].has(index)) {
        ok = false;
        break;
      }
    }
    if (ok) matches.push(index);
  }

  /* Prefix matching cannot find a word buried inside another ("shape" in
   * "squareshape"), so rather than dead-end, fall back to a substring scan of
   * the pool when nothing matched. */
  let usedFallback = false;
  if (matches.length === 0) {
    for (const index of allowed) {
      const name = getName(index);
      let ok = true;
      for (let t = 0; t < terms.length; t++) {
        if (!name.includes(terms[t])) {
          ok = false;
          break;
        }
      }
      if (ok) matches.push(index);
    }
    usedFallback = matches.length > 0;
  }

  const joined = terms.join(".");
  const ranked = matches.map((index) => {
    const name = getName(index);
    return { index, name, rank: rank(index, name, joined, terms),
      parts: tokensFor(index).length };
  });
  ranked.sort(compare);

  return { results: ranked.map((entry) => entry.index), usedFallback };
}
