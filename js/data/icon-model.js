/* Derived facts about icons: name tokens and fill/outline pairing. */

import { allNames, indexOfName, getTags } from "./sheet-loader.js";
import {
  keywordsFor, appleKeywordsFor, extraKeywordsFor,
} from "./keywords.js";

let tokensByIcon = null;
let partnerByIcon = null;

/* Names are dot-separated words: "arrow.square.down". Note that ".filled" is
 * its own word and must not be mistaken for ".fill" -- comparing whole
 * components rather than substrings keeps those 266 names safe. */
function tokenize(name) {
  return name.split(".").filter(Boolean);
}

function fillCount(i) {
  const parts = tokensByIcon[i];
  let n = 0;
  for (let k = 0; k < parts.length; k++) {
    if (parts[k] === "fill") n++;
  }
  return n;
}

/* Pairs are always discovered from the filled side, by deleting one "fill"
 * component and checking whether the result is a real icon. Both directions are
 * recorded at once, because the outline name gives no hint about where the
 * "fill" belongs: "bag.badge.plus" pairs with "bag.fill.badge.plus", which no
 * amount of appending ".fill" would ever find. Trailing "fill" is tried first,
 * since that is the shape almost every pair takes. */
function linkPairs(names) {
  for (let i = 0; i < names.length; i++) {
    if (partnerByIcon[i] !== -1) continue;

    const parts = tokensByIcon[i];
    for (let at = parts.length - 1; at >= 0; at--) {
      if (parts[at] !== "fill") continue;

      const stripped = parts.slice(0, at).concat(parts.slice(at + 1)).join(".");
      const partner = indexOfName(stripped);
      if (partner !== -1 && partnerByIcon[partner] === -1) {
        partnerByIcon[i] = partner;
        partnerByIcon[partner] = i;
        break;
      }
    }
  }
}

export function buildModel() {
  const names = allNames();
  tokensByIcon = new Array(names.length);
  partnerByIcon = new Int32Array(names.length).fill(-1);

  for (let i = 0; i < names.length; i++) {
    tokensByIcon[i] = tokenize(names[i]);
  }

  linkPairs(names);
}

export const tokensFor = (i) => tokensByIcon[i];
export const partnerOf = (i) => partnerByIcon[i];

/**
 * Is this the filled half of its pair?
 *
 * Decided by comparing "fill" components against the partner rather than by
 * looking for a trailing ".fill", so mid-name fills land the right way round:
 * "bag.fill.badge.plus" is the filled twin of "bag.badge.plus" even though its
 * name ends in "plus".
 */
export function isFilled(i) {
  const partner = partnerByIcon[i];
  if (partner === -1) return fillCount(i) > 0;
  return fillCount(i) > fillCount(partner);
}

const tagWords = (i) => getTags(i).toLowerCase().split(/\s+/).filter(Boolean);

/** Every searchable word for an icon: name components, hand tags, keywords. */
export function searchWords(i) {
  let words = tokensByIcon[i];
  const tags = tagWords(i);
  if (tags.length) words = words.concat(tags);
  const keywords = keywordsFor(i);
  return keywords.length ? words.concat(keywords) : words;
}

/**
 * The same words as searchWords(), grouped by where each comes from and each
 * listed once: the first group to give a word keeps it, so a name component
 * that is also a keyword shows only as a keyword. For the inspector's hidden
 * search-words view.
 */
export function searchWordSources(i) {
  const seen = new Set();
  const unseen = (words) => words.filter((word) => {
    if (seen.has(word)) return false;
    seen.add(word);
    return true;
  });

  return {
    keywords: unseen(appleKeywordsFor(i)),
    supplementary: unseen(extraKeywordsFor(i)),
    tags: unseen(tagWords(i)),
    name: unseen(tokensByIcon[i]),
  };
}
