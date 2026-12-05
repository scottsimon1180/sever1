/* How often words are written: the keyboard's word list.
 *
 * data/keyboard/en.txt is 40,000 English words, most frequent first
 * (MakeKeyboardLexicon.py cuts it from Peter Norvig's list). A line that
 * begins with `=` is not a word: `=27` says the words after it were each
 * counted at least 2 to the 27th times. It is fetched once the keyboard is
 * first wanted, and the service worker keeps it.
 *
 * It answers one question for the touch model (js/keyboard/predict.js): the
 * letters typed so far in this word, what is likely next? The words are kept
 * sorted, with a running total of their weights, so the words that begin
 * with a prefix are one stretch of the list and their weight a subtraction.
 *
 * The list is lower case with no apostrophes, and holds a good deal that is
 * not a word. It is used for how often, never for whether.
 *
 * buildLexicon() has no DOM and no network: tests hand it text.
 */

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const END = 26;          // "the word ends here", after the 26 letters

/* The least a letter is ever thought: a list this size has not seen
   everything. */
const FLOOR = 0.002;
/* How many words' worth of the letters' general habits is mixed in, so a
   prefix only a few rare words share does not speak too surely. */
const PRIOR = 24;

export function buildLexicon(text) {
  const entries = [];
  let power = 0;
  /* A checkout that turned the file's line ends into Windows' must not
     leave every word with a carriage return on its end, found by nothing. */
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue;
    if (line[0] === '=') {
      power = Number(line.slice(1));
      continue;
    }
    entries.push([line, power]);
  }
  const least = entries.reduce((low, entry) => Math.min(low, entry[1]), Infinity);
  const rank = new Map(entries.map(([word, weight], i) => [word, { rank: i, power: weight }]));
  entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  const words = entries.map((entry) => entry[0]);
  const total = new Float64Array(words.length + 1);
  entries.forEach(([, weight], i) => {
    total[i + 1] = total[i] + 2 ** (weight - least);
  });

  /* The first word not before `text`, between lo and hi. */
  const lowerBound = (target, lo, hi) => {
    let a = lo;
    let b = hi;
    while (a < b) {
      const mid = (a + b) >> 1;
      if (words[mid] < target) a = mid + 1;
      else b = mid;
    }
    return a;
  };

  /* The stretch of the list that begins with `prefix`. */
  const stretch = (prefix, lo = 0, hi = words.length) => {
    const from = lowerBound(prefix, lo, hi);
    /* '{' is the character after 'z': past every word with this prefix. */
    return [from, lowerBound(`${prefix}{`, from, hi)];
  };

  /* What follows a letter in general, whatever the word: the fallback for a
     prefix the list has not got, and what is mixed into every answer. */
  const pairs = Array.from({ length: 27 }, () => new Float64Array(27));
  entries.forEach(([word, weight]) => {
    const w = 2 ** (weight - least);
    let last = 26;   // "the word starts here"
    for (const letter of word) {
      const at = LETTERS.indexOf(letter);
      if (at < 0) return;
      pairs[last][at] += w;
      last = at;
    }
    pairs[last][END] += w;
  });
  for (const row of pairs) {
    const sum = row.reduce((a, b) => a + b, 0) || 1;
    for (let i = 0; i < row.length; i += 1) row[i] /= sum;
  }

  /* How likely each letter is to come next, and how likely the word is to
     end: 27 numbers that sum to 1. `prefix` is lower case letters only. */
  function next(prefix) {
    const out = new Float64Array(27);
    const last = prefix ? LETTERS.indexOf(prefix[prefix.length - 1]) : 26;
    const habit = pairs[last < 0 ? 26 : last];
    const [from, to] = stretch(prefix);
    const all = total[to] - total[from];
    const unit = total[words.length] / words.length;   // an average word's weight
    const mixed = PRIOR * unit;

    let cursor = from;
    /* The prefix itself, if it is a word, comes first in its stretch. */
    let ends = 0;
    if (cursor < to && words[cursor] === prefix) {
      ends = total[cursor + 1] - total[cursor];
      cursor += 1;
    }
    out[END] = ends;
    for (let i = 0; i < 26 && cursor < to; i += 1) {
      const [a, b] = stretch(prefix + LETTERS[i], cursor, to);
      out[i] = total[b] - total[a];
      cursor = b;
    }
    let sum = 0;
    for (let i = 0; i < 27; i += 1) {
      out[i] = (out[i] + mixed * habit[i]) / (all + mixed);
      if (out[i] < FLOOR) out[i] = FLOOR;
      sum += out[i];
    }
    for (let i = 0; i < 27; i += 1) out[i] /= sum;
    return out;
  }

  return {
    size: words.length,
    next,
    /* A word's place in the list, most frequent 0, and the power of two it
       was counted to; or null. */
    find: (word) => rank.get(word) || null,
    has: (word) => rank.has(word),
  };
}

export const LETTER_INDEX = (char) => LETTERS.indexOf(char);
export const WORD_END = END;

let loading = null;
let lexicon = null;

/* Fetch and build it, once. Resolves with the lexicon, or null if the file
   cannot be had -- the keyboard works without, its keys as drawn, and the
   next field to raise it asks again: a network that failed the once is not
   to cost the list for as long as the page lives. */
export function loadLexicon() {
  if (!loading) {
    loading = fetch(new URL('../../data/keyboard/en.txt', import.meta.url))
      .then((response) => (response.ok ? response.text() : Promise.reject(new Error(response.status))))
      .then((text) => {
        lexicon = buildLexicon(text);
        return lexicon;
      })
      .catch(() => {
        loading = null;
        return null;
      });
  }
  return loading;
}

/* The lexicon if it has arrived, or null. */
export const currentLexicon = () => lexicon;
