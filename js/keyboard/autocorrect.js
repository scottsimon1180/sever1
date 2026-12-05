/* A slip put right. No DOM.
 *
 * iOS 6 offered a correction for the word being typed in a bubble under it;
 * a space or a full stop took it, a tap on the bubble refused it. This is
 * that, rebuilt on what the keyboard has: a list of how often words are
 * written (js/keyboard/lexicon.js) and where the keys stand
 * (js/keyboard/layouts.js). Apple's own dictionary and its rules are not to
 * be had (see CLAUDE.md), so every judgement here is this file's own.
 *
 *   1. What is always meant: "dont" is don't, "im" is I'm, "i" is I, a day
 *      or a month has its capital. A short table.
 *   2. A word the list has never seen, one slip away from a word it has: the
 *      slip undone. A slip is a key next to the right one, two letters
 *      swapped, a letter missed or a letter too many. The likeliest slip to
 *      the commonest word wins.
 *   3. A word the list has seen, but rarely, that is two letters swapped or
 *      one key off from a word written a great deal more: "teh". The list
 *      is the web's English, and has the web's spelling in it.
 *
 * It cannot tell a rare real word from a slip, having no dictionary of
 * what is right: "untied" one day becomes "united". The bubble's x is the
 * remedy, as it was Apple's, and a word refused is not offered again.
 */

import { pageKeys } from './layouts.js';

/* What is always meant. Keys in lower case; a capital typed is kept. */
const ALWAYS = {
  i: 'I', im: "I'm", ive: "I've", dont: "don't", cant: "can't", wont: "won't", isnt: "isn't",
  arent: "aren't", wasnt: "wasn't", werent: "weren't", hasnt: "hasn't", havent: "haven't",
  hadnt: "hadn't", doesnt: "doesn't", didnt: "didn't", couldnt: "couldn't", shouldnt: "shouldn't",
  wouldnt: "wouldn't", mustnt: "mustn't", youre: "you're", youve: "you've", youll: "you'll",
  youd: "you'd", theyre: "they're", theyve: "they've", theyll: "they'll", theyd: "they'd",
  weve: "we've", thats: "that's", whats: "what's", heres: "here's", theres: "there's",
  wheres: "where's", whos: "who's", hes: "he's", shes: "she's", aint: "ain't",
  couldve: "could've", shouldve: "should've", wouldve: "would've",
  monday: 'Monday', tuesday: 'Tuesday', wednesday: 'Wednesday', thursday: 'Thursday',
  friday: 'Friday', saturday: 'Saturday', sunday: 'Sunday',
  january: 'January', february: 'February', april: 'April', june: 'June', july: 'July',
  august: 'August', september: 'September', october: 'October', november: 'November',
  december: 'December',
  iphone: 'iPhone', ipod: 'iPod', ipad: 'iPad',
  /* And the misspellings everyone makes, which are more than one slip from
     right or are in the list for being made so often. */
  recieve: 'receive', beleive: 'believe', acheive: 'achieve', wierd: 'weird', peice: 'piece',
  definately: 'definitely', seperate: 'separate', occured: 'occurred', refered: 'referred',
  tommorow: 'tomorrow', tomorow: 'tomorrow', goverment: 'government', enviroment: 'environment',
  untill: 'until', truely: 'truly', realy: 'really', wich: 'which', begining: 'beginning',
  buisness: 'business', calender: 'calendar', adress: 'address', accomodate: 'accommodate',
  embarass: 'embarrass', existance: 'existence', foward: 'forward', happend: 'happened',
  immediatly: 'immediately', independant: 'independent', neccessary: 'necessary',
  neccesary: 'necessary', noticable: 'noticeable', occassion: 'occasion', posession: 'possession',
  publically: 'publicly', reccomend: 'recommend', succesful: 'successful', suprise: 'surprise',
};

/* The table's own entry for a word, or null. Asked for by name, a plain
   object answers for its prototype too: "constructor" is a word in the
   list, and its entry there is a function, not a spelling. */
const alwaysMeant = (word) => (Object.prototype.hasOwnProperty.call(ALWAYS, word) ? ALWAYS[word] : null);

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

/* Which letters are next to which on the keyboard: within a key and a half,
   centre to centre, across or on the row above or below. */
const NEAR = (() => {
  const keys = pageKeys('default', 'letters').filter((key) => key.kind === 'char');
  const near = {};
  for (const a of keys) {
    near[a.char] = new Set();
    for (const b of keys) {
      if (a === b) continue;
      const far = Math.hypot((a.x + a.w / 2) - (b.x + b.w / 2), (a.y + a.h / 2) - (b.y + b.h / 2));
      if (far < 60) near[a.char].add(b.char);
    }
  }
  return near;
})();

/* How a slip of each kind counts against the word it leads to, in doublings
   of how often that word is written: a neighbouring key and a swap are the
   slips thumbs make; a wrong key from across the keyboard is hardly one. */
const SLIP = { near: 0, swap: 1, missed: -1.5, extra: -2.5, doubled: -0.5, far: -6 };

/* Every word one slip from `word`, with the kind of slip. */
function* slips(word) {
  const n = word.length;
  for (let i = 0; i < n; i += 1) {
    /* A letter too many. */
    yield [word.slice(0, i) + word.slice(i + 1), word[i] === word[i + 1] || word[i] === word[i - 1] ? 'doubled' : 'extra'];
    /* Two swapped. */
    if (i < n - 1 && word[i] !== word[i + 1]) {
      yield [word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2), 'swap'];
    }
    /* The wrong key. */
    for (const letter of LETTERS) {
      if (letter === word[i]) continue;
      yield [word.slice(0, i) + letter + word.slice(i + 1), NEAR[word[i]] && NEAR[word[i]].has(letter) ? 'near' : 'far'];
    }
  }
  /* A letter missed. */
  for (let i = 0; i <= n; i += 1) {
    for (const letter of LETTERS) yield [word.slice(0, i) + letter + word.slice(i), 'missed'];
  }
}

/* A capital typed is a capital kept; a word all in capitals is left alone. */
function cased(typed, fixed) {
  if (typed[0] !== typed[0].toLowerCase() && fixed[0] === fixed[0].toLowerCase()) {
    return fixed[0].toUpperCase() + fixed.slice(1);
  }
  return fixed;
}

/* How much more a word must be written than the one typed, in doublings,
   before a word the list knows is taken for a slip; and how rare the one
   typed must be to be doubted at all. */
const DOUBT = { margin: 6.5, rank: 4000 };
/* A correction must be a word of some standing, not a slip itself. */
const LEAST_RANK = 15000;

/* What `typed` should have been, or null if it is taken as meant.
 *   lexicon   js/keyboard/lexicon.js's
 *   refused   a Set of words, in lower case, the bubble's x was tapped on */
export function correction(typed, lexicon, refused = new Set()) {
  if (!typed || !/^[A-Za-z']+$/.test(typed)) return null;
  const lower = typed.toLowerCase();
  if (refused.has(lower)) return null;
  /* SHOUTED, or an acronym: as meant. */
  if (typed.length > 1 && typed === typed.toUpperCase()) return null;

  const always = alwaysMeant(lower);
  if (always) {
    const fixed = cased(typed, always);
    return fixed === typed ? null : fixed;
  }
  if (!lexicon || lower.length < 2 || lower.includes("'")) return null;

  const known = lexicon.find(lower);
  if (known && known.rank < DOUBT.rank) return null;

  let best = null;
  let bestScore = -Infinity;
  for (const [candidate, kind] of slips(lower)) {
    const found = lexicon.find(candidate);
    if (!found || found.rank > LEAST_RANK) continue;
    /* A word the list knows is doubted only for a thumb's own slips, and
       only for a word written a great deal more than it. */
    if (known && ((kind !== 'swap' && kind !== 'near') || found.power < known.power + DOUBT.margin)) continue;
    const score = found.power + SLIP[kind];
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  if (!best) return null;
  /* A two-letter word is too little to go on unless the list has never
     seen it at all. */
  if (lower.length === 2 && known) return null;
  return cased(typed, alwaysMeant(best) || best);
}
