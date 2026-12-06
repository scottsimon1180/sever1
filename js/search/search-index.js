/* Inverted index over name components, hand-authored tags and Apple's
 * keywords -- every word searchWords() gives for an icon.
 *
 * Prefix matching needs more than a plain word lookup, so the distinct words
 * are also kept in a sorted array. Binary searching that array gives the whole
 * run of words starting with a prefix in two lookups, whatever the library
 * size. */

import { count } from "../data/sheet-loader.js";
import { searchWords } from "../data/icon-model.js";

let postings = null;   // word -> array of icon indices
let sortedWords = null; // every distinct word, sorted

export function buildIndex() {
  postings = new Map();

  const total = count();
  for (let i = 0; i < total; i++) {
    const words = searchWords(i);
    for (let w = 0; w < words.length; w++) {
      const word = words[w];
      let list = postings.get(word);
      if (list === undefined) {
        list = [];
        postings.set(word, list);
      }
      // Name components repeat ("square.on.square"); store each icon once.
      if (list[list.length - 1] !== i) list.push(i);
    }
  }

  sortedWords = Array.from(postings.keys()).sort();
  return { words: sortedWords.length };
}

/** First position in sortedWords at or after `target`. */
function lowerBound(target) {
  let lo = 0;
  let hi = sortedWords.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sortedWords[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Every icon having at least one word that starts with `prefix`. */
export function iconsWithPrefix(prefix) {
  const hits = new Set();
  if (!prefix) return hits;

  for (let i = lowerBound(prefix); i < sortedWords.length; i++) {
    const word = sortedWords[i];
    if (!word.startsWith(prefix)) break;
    const list = postings.get(word);
    for (let k = 0; k < list.length; k++) hits.add(list[k]);
  }
  return hits;
}

