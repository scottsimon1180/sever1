/* Related means useful alternatives, nearby concepts, and recognizable variants.
 *
 * Keep evidence, eligibility and presentation separate. Family TF-IDF cosine
 * remains the main signal. Whole subject words, contextual keywords, supported
 * inflections and sparse compound relationships provide distinct evidence;
 * drawing modifiers alone cannot admit a match. Very sparse metadata can also
 * use a tiny curated neighborhood within a narrow category.
 *
 * Fill pairs remain atomic. Two nearby variants preview the selected family;
 * eligible families then compete with diminishing priority for repeated units.
 * The adaptive score cutoff controls inclusion, never a requested result count.
 * See docs/related-symbols.md for the model, experiments and known limitations.
 * Built lazily on the first desktop selection. No network or precomputed links. */

import { count, allNames, categories, categoryBits } from "../data/sheet-loader.js";
import { tokensFor, partnerOf, isFilled } from "../data/icon-model.js";
import { isCollectionCategory } from "../data/categories.js";
import { appleKeywordsFor, extraKeywordsFor, appleBaseOf } from "../data/keywords.js";
import { appleSymbolOrder } from "../data/apple-order.js";

/* Words that say how a subject is drawn rather than what it is. A name's first
   word is always kept, so "circle.fill" is still the subject "circle". Pure
   numbers ("person.2") are treated the same way. Apple's keywords use some of
   them too ("left", "right"), and are never matched on them either. */
const MODIFIERS = new Set([
  "fill", "filled", "circle", "square", "rectangle", "slash", "badge",
  "plus", "minus", "checkmark", "xmark", "exclamationmark", "questionmark",
  "left", "right", "up", "down", "rtl", "dashed", "dotted", "trianglehead",
]);

// Fill never matters, so these carry no weight even as modifiers.
const FILL_WORDS = new Set(["fill", "filled"]);
const DIRECTIONS = new Set(["left", "right", "up", "down", "forward", "backward"]);

/* Joining words carry no meaning of their own. They still separate families
   ("square.and.pencil" is not "square.pencil"), but are never matched on. */
const STOPWORDS = new Set(["and", "on", "with", "of", "in", "to", "the", "for", "by"]);

const HEAD_WEIGHT = 1;        // a name's first word: usually what the symbol is
const SUBJECT_WEIGHT = 0.6;   // its other subject words
const DRESS_WEIGHT = 0.3;     // its modifiers
const PART_WEIGHT = 0.7;      // a compound's halves, as a share of the word's weight
const COMPOUND_WEIGHT = 0.6;  // ...and the whole compound's, once split
const KEYWORD_WEIGHT = 0.5;   // one of Apple's keywords
const EXTRA_WEIGHT = 0.35;    // a supplementary keyword, not Apple's
const MIN_PART = 3;           // shortest half a compound may split into
const KEYWORD_PART = 4;       // ...when neither half is a name component

const CATEGORY_BOOST = 0.5;   // sharing the most specific category adds half a score
const ORDER_BOOST = 0.5;      // an Apple-order neighbor's score, up by half
const ORDER_REACH = 3;        // ...fading over this many families either side

const FLOOR = 0.25;           // nominal floor; the gap rule can move it down by 15%
const CROWD_RANK = 25;        // how deep a symbol's crowd of close relations is measured
const CROWD_SHARE = 0.7;      // ...and the share of that family's score required
const SNAP_ABOVE = 0.3;       // the line moves to the steepest drop this far above it
const SNAP_BELOW = 0.15;      // ...or this far below

const SPECIFIC_CATEGORY = 1.8; // category covers less than about 17% of icons
const NARROW_CATEGORY = 2.6;   // curated fallback needs less than about 7.5%
const CONTEXT_SHARE = 0.7;     // below this, check unsupported keyword-only links
const CONTEXT_SUPPORT = 0.15;  // leave-one-family-out support, with smoothing
const CONTEXT_SMOOTHING = 0.1;
const CONTEXT_SCORE = 0.65;
const INFLECTION_SCORE = 0.42;
const COMPOUND_SCORE = 0.36;
const NEIGHBOR_SCORE = 0.34;
const NEIGHBOR_REACH = 2;
const SPECIFICITY_COST = 0.05; // ranking cost per unmatched subject word's IDF
const OWN_PREVIEW = 2;        // units, not tiles; never an inclusion limit
const OWN_PRIORITY = 0.65;

let units = null;          // unit -> its icons: [outline, fill] or [icon]
let unitOf = null;         // icon -> unit
let familyOf = null;       // unit -> family
let dressOf = null;        // unit -> name components after the head, fill aside
let concepts = null;       // unit -> Map(word -> weight)
let solid = null;          // unit -> words it has whole, not as a compound half
let norms = null;          // unit -> length of its weighted word vector
let postings = null;       // word -> units having it
let idf = null;            // word -> rarity weight
let rankOf = null;         // icon -> position in Apple's order
let runOf = null;          // unit -> which family run in Apple's order it sits in
let categoryWeight = null; // category bit -> rarity weight, 0 for collections
let unitBits = null;       // unit -> category bits of both its icons
let lexical = null;        // unit -> whole subject stems
let semantic = null;       // unit -> keywords weighted by category support
let semanticNorms = null;  // squared lengths of those contextual keyword vectors
let fragments = null;     // unit -> stems derived from compound halves
let inflections = null;   // unit -> keyword-confirmed inflections of its head
let topicOf = null;       // unit -> its most specific non-collection category
let unitsByRun = null;    // curated run -> units, for bounded candidate lookup
let dots = null;           // unit -> running dot product, reused across queries

const isNumber = (word) => /^\d+$/.test(word);

/* A light suffix-stripper, not a real stemmer: it only has to fold a word's
   inflections together consistently. "delete", "deleted" and "deleting" all
   become "delet"; "batteries" becomes "battery", "cutting" "cut". */
function stem(word) {
  if (word.length <= 3 || isNumber(word)) return word;
  let s = word;
  if (s.endsWith("ies") && s.length > 4) s = s.slice(0, -3) + "y";
  else if (s.endsWith("sses")) s = s.slice(0, -2);
  else if (s.endsWith("s") && !/(ss|us|is)$/.test(s)) s = s.slice(0, -1);
  for (const suffix of ["ing", "ed"]) {
    const rest = s.slice(0, -suffix.length);
    if (s.endsWith(suffix) && rest.length >= 3 && /[aeiouy]/.test(rest)) {
      s = /([^aeiouylsz])\1$/.test(rest) ? rest.slice(0, -1) : rest;
      break;
    }
  }
  if (s.endsWith("e") && s.length > 3) s = s.slice(0, -1);
  return s;
}

function subjectOf(tokens) {
  const subject = [tokens[0]];
  for (let k = 1; k < tokens.length; k++) {
    const word = tokens[k];
    if (!MODIFIERS.has(word) && !isNumber(word)) subject.push(word);
  }
  return subject;
}

/** Fewer components first, then shorter names -- the order search uses. */
function plainer(a, b) {
  const partsA = tokensFor(a).length;
  const partsB = tokensFor(b).length;
  if (partsA !== partsB) return partsA - partsB;
  const nameA = allNames()[a];
  const nameB = allNames()[b];
  if (nameA.length !== nameB.length) return nameA.length - nameB.length;
  return nameA < nameB ? -1 : nameA > nameB ? 1 : 0;
}

/* A symbol and its fill twin, outline first, are one unit. */
function buildUnits(total) {
  units = [];
  unitOf = new Int32Array(total).fill(-1);
  for (let i = 0; i < total; i++) {
    if (unitOf[i] !== -1) continue;
    const twin = partnerOf(i);
    const pair = twin === -1 ? [i] : isFilled(i) ? [twin, i] : [i, twin];
    for (const icon of pair) unitOf[icon] = units.length;
    units.push(pair);
  }
  dressOf = units.map((pair) =>
    tokensFor(pair[0]).filter((word, k) =>
      k > 0 && !STOPWORDS.has(word) && !FILL_WORDS.has(word)));
}

/* Families: units sharing a subject, merged wherever Apple's variant map says
   one symbol is a variant of another. Returns each family's plainest unit. */
function buildFamilies(total) {
  const groupOf = new Int32Array(units.length);
  const groupByKey = new Map();
  units.forEach((pair, unit) => {
    const key = subjectOf(tokensFor(pair[0])).join(".");
    let group = groupByKey.get(key);
    if (group === undefined) groupByKey.set(key, (group = groupByKey.size));
    groupOf[unit] = group;
  });

  const parent = Array.from({ length: groupByKey.size }, (_, group) => group);
  const root = (group) => {
    while (parent[group] !== group) group = parent[group] = parent[parent[group]];
    return group;
  };
  for (let i = 0; i < total; i++) {
    const base = appleBaseOf(i);
    if (base !== -1) parent[root(groupOf[unitOf[i]])] = root(groupOf[unitOf[base]]);
  }

  familyOf = new Int32Array(units.length);
  const familyOfRoot = new Map();
  const heads = [];
  units.forEach((pair, unit) => {
    const top = root(groupOf[unit]);
    let family = familyOfRoot.get(top);
    if (family === undefined) {
      familyOfRoot.set(top, (family = heads.length));
      heads.push(unit);
    } else if (plainer(pair[0], units[heads[family]][0]) < 0) {
      heads[family] = unit;
    }
    familyOf[unit] = family;
  });
  return heads;
}

/* A compound's halves: the split of it into two real words -- name components
   or keywords -- with the most even halves. "gamecontroller" is "game" and
   "controller", never "gamecont" and "roller". Halves known only as keywords
   must both be four letters or more, which keeps "person" whole. Modifier
   words are never split. */
function compoundFinder(nameWords, vocabulary) {
  const isWord = (word) =>
    vocabulary.has(word) && !STOPWORDS.has(word) && !isNumber(word);
  const cache = new Map();
  return (word) => {
    if (MODIFIERS.has(word) || isNumber(word)) return [];
    let parts = cache.get(word);
    if (parts) return parts;
    parts = [];
    let evenness = 0;
    for (let k = MIN_PART; k <= word.length - MIN_PART; k++) {
      const front = word.slice(0, k);
      const back = word.slice(k);
      if (!isWord(front) || !isWord(back)) continue;
      const shorter = Math.min(front.length, back.length);
      if (!nameWords.has(front) && !nameWords.has(back) && shorter < KEYWORD_PART) continue;
      if (shorter > evenness) {
        evenness = shorter;
        parts = [front, back];
      }
    }
    cache.set(word, parts);
    return parts;
  };
}

function buildConcepts(total, heads) {
  const nameWords = new Set();
  const vocabulary = new Set();
  for (let i = 0; i < total; i++) {
    for (const word of tokensFor(i)) nameWords.add(word);
    for (const word of appleKeywordsFor(i)) vocabulary.add(word);
    for (const word of extraKeywordsFor(i)) vocabulary.add(word);
  }
  for (const word of nameWords) vocabulary.add(word);
  const partsOf = compoundFinder(nameWords, vocabulary);

  lexical = [];
  semantic = [];
  fragments = [];
  inflections = [];
  solid = [];
  concepts = units.map((pair, unit) => {
    const weights = new Map();
    const lex = new Set();
    const sem = new Map();
    const parts = new Set();
    lexical.push(lex);
    semantic.push(sem);
    fragments.push(parts);
    const whole = new Set();
    const add = (word, weight, isWhole) => {
      const key = stem(word);
      if (!(weights.get(key) >= weight)) weights.set(key, weight);
      if (isWhole) whole.add(key);
    };

    tokensFor(pair[0]).forEach((word, k) => {
      if (FILL_WORDS.has(word) || (k > 0 && STOPWORDS.has(word))) return;
      const dress = k > 0 && (MODIFIERS.has(word) || isNumber(word));
      if (!dress && !STOPWORDS.has(word)) lex.add(stem(word));
      const weight = k === 0 ? HEAD_WEIGHT : dress ? DRESS_WEIGHT : SUBJECT_WEIGHT;
      const parts = dress ? [] : partsOf(word);
      add(word, parts.length ? weight * COMPOUND_WEIGHT : weight, !dress);
      for (const part of parts) {
        add(part, weight * PART_WEIGHT, false);
        fragments[unit].add(stem(part));
      }
    });

    // Name families may join semantically different bases (upload/download).
    // Use this unit's Apple base, not the entire family's plainest symbol.
    // The base's fill twin contributes keywords too, just as in the baseline.
    const base = appleBaseOf(pair[0]);
    const keywordUnit = base !== -1 ? unitOf[base] : unit;
    for (const icon of units[keywordUnit]) {
      for (const word of appleKeywordsFor(icon)) {
        if (MODIFIERS.has(word) || STOPWORDS.has(word)) continue;
        add(word, KEYWORD_WEIGHT, !parts.has(stem(word)));
        sem.set(stem(word), 1);
      }
      for (const word of extraKeywordsFor(icon)) {
        if (MODIFIERS.has(word) || STOPWORDS.has(word)) continue;
        add(word, EXTRA_WEIGHT, !parts.has(stem(word)));
        sem.set(stem(word), EXTRA_WEIGHT / KEYWORD_WEIGHT);
      }
    }
    for (const word of fragments[unit]) whole.delete(word);
    const head = tokensFor(pair[0])[0];
    inflections.push(new Set(lex.size === 1
      ? appleKeywordsFor(pair[0]).filter(word => word !== head && stem(word) === stem(head))
      : []));
    solid.push(whole);
    return weights;
  });

  // Rarity is counted in families, so a big family does not cheapen its own word.
  const familiesWith = new Map();
  concepts.forEach((weights, unit) => {
    for (const word of weights.keys()) {
      let families = familiesWith.get(word);
      if (!families) familiesWith.set(word, (families = new Set()));
      families.add(familyOf[unit]);
    }
  });
  idf = new Map();
  for (const [word, families] of familiesWith) {
    idf.set(word, Math.log(heads.length / families.size));
  }

  postings = new Map();
  concepts.forEach((weights, unit) => {
    for (const word of weights.keys()) {
      let list = postings.get(word);
      if (!list) postings.set(word, (list = []));
      list.push(unit);
    }
  });

  norms = new Float64Array(units.length);
  concepts.forEach((weights, unit) => {
    let sum = 0;
    for (const [word, weight] of weights) {
      const w = weight * idf.get(word);
      sum += w * w;
    }
    norms[unit] = Math.sqrt(sum);
  });
}

/* Apple lays the library out by topic: rugby ball, tennis racket, hockey
   puck, cricket ball. A run is one family's stretch of that order, so
   distance is counted in families passed, however many variants each has. */
function buildOrder(total) {
  const order = appleSymbolOrder(allNames());
  rankOf = new Int32Array(total);
  runOf = new Int32Array(units.length).fill(-1);
  let run = -1;
  let lastFamily = -1;
  order.forEach((icon, position) => {
    rankOf[icon] = position;
    const unit = unitOf[icon];
    if (familyOf[unit] !== lastFamily) {
      run++;
      lastFamily = familyOf[unit];
    }
    if (runOf[unit] === -1) runOf[unit] = run;
  });
  unitsByRun = new Map();
  runOf.forEach((at, unit) => {
    if (!unitsByRun.has(at)) unitsByRun.set(at, []);
    unitsByRun.get(at).push(unit);
  });
}

function buildCategories(total) {
  const bits = categoryBits();
  categoryWeight = categories().map((name, bit) => {
    if (isCollectionCategory(name)) return 0;
    const mask = 1 << bit;
    let size = 0;
    for (let i = 0; i < total; i++) if (bits[i] & mask) size++;
    return size ? Math.log(total / size) : 0;
  });
  unitBits = units.map((pair) => pair.reduce((all, icon) => all | bits[icon], 0));
}

/* Category context is corroboration, not a replacement for semantic similarity.
   Count each family once, discount its own vote, and leave rare words alone.
   Keep the original concept vectors untouched: a useful cross-category match
   must not disappear merely because its vocabulary is unusual in one topic. */
function buildContext() {
  topicOf = Int32Array.from(units, (_, unit) => {
    let best = -1;
    for (let bit = 0; bit < categoryWeight.length; bit++) {
      if (!(unitBits[unit] & (1 << bit)) || !categoryWeight[bit]) continue;
      if (best === -1 || categoryWeight[bit] > categoryWeight[best]) best = bit;
    }
    return best;
  });
  const wordFamilies = new Map();
  const topicFamilies = new Map();
  semantic.forEach((words, unit) => {
    for (const word of words.keys()) {
      if (!wordFamilies.has(word)) wordFamilies.set(word, new Set());
      wordFamilies.get(word).add(familyOf[unit]);
      const key = topicOf[unit] + ":" + word;
      if (!topicFamilies.has(key)) topicFamilies.set(key, new Set());
      topicFamilies.get(key).add(familyOf[unit]);
    }
  });

  semanticNorms = new Float64Array(units.length);
  semantic.forEach((words, unit) => {
    for (const [word, weight] of words) {
      if (topicOf[unit] !== -1) {
        const total = wordFamilies.get(word).size;
        const local = topicFamilies.get(topicOf[unit] + ":" + word).size;
        const support = total < 3 ? 1 : Math.sqrt(
          (local - 1 + CONTEXT_SMOOTHING) / (total - 1 + CONTEXT_SMOOTHING));
        words.set(word, weight * support);
      }
      const value = words.get(word);
      semanticNorms[unit] += value * value * idf.get(word) ** 2;
    }
  });
}

function build() {
  const total = count();
  buildUnits(total);
  const heads = buildFamilies(total);
  buildConcepts(total, heads);
  buildOrder(total);
  buildCategories(total);
  buildContext();
  dots = new Float64Array(units.length);
}

/* How much of the query's most specific category the other unit shares: 1
   for the rarest one the query has, less for a broader one, 0 for none. */
function categoryShare(query, other) {
  const mine = unitBits[query];
  const theirs = unitBits[other];
  let own = 0;
  let shared = 0;
  for (let bit = 0; bit < categoryWeight.length; bit++) {
    const w = categoryWeight[bit];
    if (!w || !(mine & (1 << bit))) continue;
    if (w > own) own = w;
    if (theirs & (1 << bit) && w > shared) shared = w;
  }
  return own ? shared / own : 0;
}

const categoryStrength = unit =>
  topicOf[unit] === -1 ? 0 : categoryWeight[topicOf[unit]];

/* Keep keyword support separate from the cosine numerator. A keyword-only
   automotive cluster on a shopping symbol is suspect even when internally
   coherent. Conversely, one isolated keyword is too little evidence to infer
   a mislabeled topic, so the veto requires multiple common terms. */
function keywordEvidence(query, other) {
  let dot = 0;
  let matches = 0;
  let common = 0;
  let support = 0;
  for (const [word, weight] of semantic[query]) {
    if (!semantic[other].has(word)) continue;
    common++;
    support += weight;
    if (fragments[query].has(word) || fragments[other].has(word)) continue;
    matches++;
    dot += weight * semantic[other].get(word) * idf.get(word) ** 2;
  }
  return { dot, matches, common, support: common ? support / common : 0 };
}

function sharesInflection(query, other) {
  return tokensFor(units[other][0]).some(word => inflections[query].has(word)) ||
    tokensFor(units[query][0]).some(word => inflections[other].has(word));
}

/* Short keyword profiles sometimes consist almost entirely of compound parts:
   external/internal drive, or paint brush/palette. Both names must supply the
   shared part, both keyword profiles must confirm it, and categories must
   overlap. This does not allow dumbbell -> bell or keyboard -> surfboard. */
function sharesSparseCompound(query, other, shared) {
  if (shared < 0.3 || semantic[query].size > 5 || semantic[other].size > 5) return false;
  return [...fragments[query]].some(word =>
    fragments[other].has(word) && semantic[query].has(word) && semantic[other].has(word));
}

/* Semantic candidates come from postings. Only the sparse-metadata fallback
   may introduce a candidate without a common word, within two curated runs.
   Sorting that tiny neighborhood by unit preserves deterministic tie order. */
function candidatesFor(query) {
  const family = familyOf[query];
  const touched = new Set();
  for (const [word, weight] of concepts[query]) {
    const rarity = idf.get(word);
    for (const unit of postings.get(word)) {
      if (familyOf[unit] === family) continue;
      touched.add(unit);
      dots[unit] += weight * concepts[unit].get(word) * rarity * rarity;
    }
  }
  const neighbors = [];
  for (let offset = -NEIGHBOR_REACH; offset <= NEIGHBOR_REACH; offset++) {
    neighbors.push(...(unitsByRun.get(runOf[query] + offset) || []));
  }
  neighbors.sort((a, b) => a - b);
  for (const unit of neighbors) {
    if (familyOf[unit] !== family && categoryShare(query, unit) === 1 &&
        Math.min(semantic[query].size, semantic[unit].size) <= 2) touched.add(unit);
  }
  return touched;
}

/* Eligibility scores stay independent of presentation priority. A specialized
   candidate can remain related while a simpler alternative ranks above it. */
function scoreOthers(query) {
  if (!norms[query]) return [];
  const scored = [];
  for (const unit of candidatesFor(query)) {
    const similarity = norms[unit] ? dots[unit] / (norms[query] * norms[unit]) : 0;
    dots[unit] = 0;
    const shared = categoryShare(query, unit);
    const passed = Math.abs(runOf[unit] - runOf[query]);
    const near = Math.exp(-Math.max(0, passed - 1) / ORDER_REACH);
    const whole = [...solid[query]].some(word =>
      solid[unit].has(word) && !MODIFIERS.has(word) && !isNumber(word));
    const name = [...lexical[query]].some(word => lexical[unit].has(word));
    const inflection = sharesInflection(query, unit);
    const compound = sharesSparseCompound(query, unit, shared);
    const neighbor = categoryStrength(query) * shared > NARROW_CATEGORY &&
      passed <= NEIGHBOR_REACH &&
      Math.min(semantic[query].size, semantic[unit].size) <= 2 &&
      lexical[query].size <= 2 && lexical[unit].size <= 2;
    if (!whole && !name && !compound && !neighbor) continue;

    const evidence = keywordEvidence(query, unit);
    const specific = categoryStrength(query) > SPECIFIC_CATEGORY;
    if (!name && specific && shared < CONTEXT_SHARE &&
        evidence.common >= 2 && evidence.support < CONTEXT_SUPPORT) continue;

    let score = similarity * (1 + ORDER_BOOST * near) * (1 + CATEGORY_BOOST * shared);
    const denominator = Math.sqrt(semanticNorms[query] * semanticNorms[unit]);
    const sufficientKeywords = evidence.matches >= 2 ||
      (evidence.matches && Math.min(semantic[query].size, semantic[unit].size) <= 4);
    if (denominator && shared >= 0.9 && specific && sufficientKeywords) {
      score = Math.max(score, CONTEXT_SCORE * evidence.dot / denominator);
    }
    if (inflection) score = Math.max(score, INFLECTION_SCORE);
    if (compound) score = Math.max(score, COMPOUND_SCORE);
    if (neighbor) score = Math.max(score, NEIGHBOR_SCORE);

    let extra = 0;
    for (const word of lexical[unit]) if (!lexical[query].has(word)) extra += idf.get(word);
    if (score > 0) scored.push({
      unit, score, priority: score / (1 + SPECIFICITY_COST * extra),
    });
  }
  return scored;
}

/* The score a family must reach, from the family scores, strongest first. */
function cutOff(bests) {
  const crowd = bests[CROWD_RANK - 1] || 0;
  const line = Math.max(FLOOR, CROWD_SHARE * crowd);
  let cut = line;
  let steepest = 0;
  for (let k = 0; k < bests.length; k++) {
    const above = bests[k];
    if (above < line * (1 - SNAP_BELOW)) break;
    if (above > line * (1 + SNAP_ABOVE)) continue;
    const below = k + 1 < bests.length ? bests[k + 1] : 0;
    const drop = (above - below) / above;
    if (drop > steepest) {
      steepest = drop;
      cut = above;
    }
  }
  return cut;
}

/* Direction/count alternatives are useful choices in their own right. Preserve
   the number of directional components (cardinal versus diagonal), then prefer
   those alternatives before wrappers, badges, or different depicted objects. */
function dressDistance(a, b) {
  const mine = dressOf[a];
  const theirs = dressOf[b];
  const directions = words => words.filter(word => DIRECTIONS.has(word)).length;
  const cost = word => DIRECTIONS.has(word) ? 0.25 :
    isNumber(word) ? 0.5 : MODIFIERS.has(word) ? 1 : 2;
  let distance = Math.abs(directions(mine) - directions(theirs));
  for (const word of mine) if (!theirs.includes(word)) distance += cost(word);
  for (const word of theirs) if (!mine.includes(word)) distance += cost(word);
  return distance;
}

/* Within a family: least different dress first. Then, in the query's own
   family, nearest in Apple's order; in another family, Apple's order itself. */
function inFamilyOrder(query, index, own) {
  const at = rankOf[index];
  return (a, b) =>
    dressDistance(query, a) - dressDistance(query, b) ||
    (own
      ? Math.abs(rankOf[units[a][0]] - at) - Math.abs(rankOf[units[b][0]] - at)
      : rankOf[units[a][0]] - rankOf[units[b][0]]);
}

/* The related families for unit `query`, strongest first, each as its
   listed units in order. */
function relatedFamilies(query, index) {
  const byFamily = new Map();
  for (const entry of scoreOthers(query)) {
    const family = familyOf[entry.unit];
    let group = byFamily.get(family);
    if (!group) byFamily.set(family, (group = { best: 0, priority: 0, entries: [] }));
    group.entries.push(entry);
    group.priority = Math.max(group.priority, entry.priority);
    if (entry.score > group.best) group.best = entry.score;
  }

  const families = [...byFamily.values()].sort((a, b) => b.best - a.best);
  const cut = cutOff(families.map((group) => group.best));
  families.sort((a, b) => b.priority - a.priority);
  const shown = [];
  for (const group of families) {
    if (group.best < cut) continue;
    const kept = group.entries
      .filter(({ score }) => score >= cut)
      .map(({ unit }) => unit)
      .sort(inFamilyOrder(query, index, false));
    shown.push({ units: kept, score: group.priority });
  }
  return shown;
}

/** Related alternatives and variants, with adjacent outline/fill pairs. */
export function relatedTo(index) {
  if (!units) build();
  const query = unitOf[index];
  const result = [];
  const add = (unit) => {
    for (const icon of units[unit]) if (icon !== index) result.push(icon);
  };

  add(query);
  const family = familyOf[query];
  const own = [];
  for (let unit = 0; unit < units.length; unit++) {
    if (unit !== query && familyOf[unit] === family) own.push(unit);
  }
  own.sort(inFamilyOrder(query, index, true));
  own.splice(0, OWN_PREVIEW).forEach(add);

  const groups = relatedFamilies(query, index);
  if (own.length) groups.push({ units: own, score: OWN_PRIORITY });
  for (const group of groups) group.shown = 0;
  while (groups.length) {
    let best = 0;
    let bestValue = -1;
    groups.forEach((group, at) => {
      const value = group.score / (1 + group.shown);
      if (value > bestValue) {
        best = at;
        bestValue = value;
      }
    });
    const group = groups[best];
    add(group.units[group.shown++]);
    if (group.shown === group.units.length) groups.splice(best, 1);
  }
  return result;
}
