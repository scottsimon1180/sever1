/* The keyboard's keys: where each stands and what it is. No DOM.
 *
 * Every number is iOS 6's, in points on its 320pt-wide, 216pt-tall keyboard,
 * read off UIKit's own cached keyplanes (ImportIOS6Assets.py, KEYBOARD) and
 * the owner's captures: a letter's cap is 26pt wide and 39pt tall; the rows'
 * caps begin 12, 66, 120 and 174pt down; the top row's begin 3pt in and come
 * every 32pt; the second row's begin 19pt in, the third's 51pt in between a
 * 36pt shift and delete; and the bottom row is 74, 154 and 74pt. A wider
 * phone draws the same keyboard larger (js/keyboard/view.js), never a
 * different one.
 *
 * Two keyboards are here: the usual one, and the URL keyboard, whose bottom
 * row is `.` `/` `.com` and whose number pages are its own. Both of those
 * are in the cache; iOS 6's e-mail keyboard and its number pads are not, and
 * are not built.
 *
 * A key:
 *   id     its name on its page: for a character key, the character
 *   kind   'char', 'shift', 'delete', 'page', 'space' or 'return'
 *   row    1 to 4: UIKit shaded a cap by its row, lighter at the top
 *   x, y, w, h  its cap
 *   char   what it types          label  what is written on it
 *   to     for a 'page' key, the page it turns to
 */

import { LABELS, NAMED, VARIANTS } from './variants.js';

export const WIDTH = 320;
export const HEIGHT = 216;
export const KEY_HEIGHT = 39;

const ROW_Y = [0, 12, 66, 120, 174];
const LETTER = 26;      // a letter's cap
const PITCH = 32;       // from one letter to the next

/* What is written on a key is not always what it types: the keys for the
   straight quotes show the curly ones, as the cached number page has them,
   and a letter's key shows its capital whichever it will type. */
const WRITTEN = { '"': '”', "'": '’' };

const charKey = (row, x, w, char) => ({
  id: char,
  kind: 'char',
  row,
  x,
  y: ROW_Y[row],
  w,
  h: KEY_HEIGHT,
  char,
  label: WRITTEN[char] || (char.length === 1 ? char.toUpperCase() : char),
});

/* A run of letter-sized keys, a pitch apart. */
const run = (row, x, chars) => [...chars].map((char, i) => charKey(row, x + i * PITCH, LETTER, char));

/* Keys of other sizes, each where it was measured. */
const placed = (row, chars, xs, ws) => [...chars].map((char, i) => charKey(row, xs[i], ws[i], char));

const control = (kind, row, x, w, more = {}) =>
  ({ id: kind, kind, row, x, y: ROW_Y[row], w, h: KEY_HEIGHT, ...more });

const shift = () => control('shift', 3, 3, 36);
const erase = () => control('delete', 3, 281, 36);
const pageKey = (row, x, w, to, label) => control('page', row, x, w, { id: `page-${to}`, to, label });
const space = () => control('space', 4, 83, 154, { char: ' ', label: LABELS.space });
const enter = () => control('return', 4, 243, 74);

/* The number page's third row: five keys between `#+=` and delete, measured
   off the cached page -- 39, 40, 40, 40 and 39pt, a touch wider than their
   pitch would make them. */
const PUNCTUATION = { chars: '.,?!\'', xs: [51, 95, 140, 185, 230], ws: [39, 40, 40, 40, 39] };

/* The URL keyboard's bottom row, and its number pages' rows of eight and of
   four, measured the same way. */
const URL_BOTTOM = [charKey(4, 83, 48, '.'), charKey(4, 136, 48, '/'), charKey(4, 189, 49, '.com')];
const EIGHT = { xs: [9, 47, 86, 124, 163, 201, 239, 278], ws: [33, 34, 33, 33, 33, 33, 34, 33] };
const FOUR = { xs: [54, 108, 163, 217], ws: [49, 50, 49, 49] };

const LETTERS = [
  ...run(1, 3, 'qwertyuiop'),
  ...run(2, 19, 'asdfghjkl'),
  shift(), ...run(3, 51, 'zxcvbnm'), erase(),
];

const PAGES = {
  default: {
    letters: [...LETTERS, pageKey(4, 3, 74, 'numbers', LABELS.numbers), space(), enter()],
    numbers: [
      ...run(1, 3, '1234567890'),
      ...run(2, 3, '-/:;()$&@"'),
      pageKey(3, 3, 36, 'symbols', '#+='),
      ...placed(3, PUNCTUATION.chars, PUNCTUATION.xs, PUNCTUATION.ws),
      erase(),
      pageKey(4, 3, 74, 'letters', LABELS.letters), space(), enter(),
    ],
    symbols: [
      ...run(1, 3, '[]{}#%^*+='),
      ...run(2, 3, '_\\|~<>€£¥•'),
      pageKey(3, 3, 36, 'numbers', LABELS.digits),
      ...placed(3, PUNCTUATION.chars, PUNCTUATION.xs, PUNCTUATION.ws),
      erase(),
      pageKey(4, 3, 74, 'letters', LABELS.letters), space(), enter(),
    ],
  },
  url: {
    letters: [...LETTERS, pageKey(4, 3, 74, 'numbers', '@123'), ...URL_BOTTOM, enter()],
    numbers: [
      ...run(1, 3, '1234567890'),
      ...placed(2, '@&%?,=[]', EIGHT.xs, EIGHT.ws),
      pageKey(3, 3, 36, 'symbols', '#+='),
      ...placed(3, '_:-+', FOUR.xs, FOUR.ws),
      erase(),
      pageKey(4, 3, 74, 'letters', LABELS.letters), ...URL_BOTTOM, enter(),
    ],
    symbols: [
      ...run(1, 3, '1234567890'),
      ...placed(2, '*$#!\'^[]', EIGHT.xs, EIGHT.ws),
      pageKey(3, 3, 36, 'numbers', LABELS.digits),
      ...placed(3, '~;()', FOUR.xs, FOUR.ws),
      erase(),
      pageKey(4, 3, 74, 'letters', LABELS.letters), ...URL_BOTTOM, enter(),
    ],
  },
};

export const TYPES = Object.keys(PAGES);

/* The keys of one page of one keyboard. */
export function pageKeys(type, page) {
  const pages = PAGES[type] || PAGES.default;
  return pages[page] || pages.letters;
}

/* The page of this keyboard that has a key for a character: the one showing
   if it has one, as a finger would look there first. Null if none has. */
export function pageWith(type, char, showing = 'letters') {
  const pages = PAGES[type] || PAGES.default;
  const has = (page) => pages[page].some((key) => key.kind === 'char' && key.char === char);
  if (has(showing)) return showing;
  return Object.keys(pages).find(has) || null;
}

/* The return key, by what its field hopes it does (the field's
   `enterkeyhint`). UIKit's own words. A blue one is what a field asks for
   when Return does the thing the screen is for; `auto` is UIKit's
   enablesReturnKeyAutomatically, the key grey until there is something
   typed -- Spotlight's Search, on the owner's captures. */
const RETURNS = {
  search: { label: LABELS.search, blue: true, auto: true },
  go: { label: LABELS.go, blue: true, auto: true },
  join: { label: LABELS.join, blue: true, auto: true },
  route: { label: LABELS.route, blue: true, auto: true },
  send: { label: LABELS.send, blue: true, auto: true },
  done: { label: LABELS.done, blue: true, auto: false },
  next: { label: LABELS.next, blue: false, auto: false },
  enter: { label: LABELS.return, blue: false, auto: false },
};

export function returnKey(hint) {
  return RETURNS[hint] || RETURNS.enter;
}

/* What a held key offers, as its tray is drawn: the characters from left to
   right, which of them stands over the key (`at`), and whether that one is
   the key's own, chosen from the start (`chosen`), or nothing is.
   Null for a key that offers nothing.
 *
 * Apple's tables run outward from the key (js/keyboard/variants.js), so a
 * tray that opens to the left is that run turned round.
 *
 * The currency key is the one that fits no rule. UIKit has "$ € £ ¥ ₩"
 * opening left and the United States adds "$ ¢" opening right; what the
 * iPod drew is ¥ € $ ¢ £ ₩ with the dollar over its key (the owner's
 * capture, keyboard/image (9).jpg), and that is written down as it is. */
const CURRENCY = { chars: ['¥', '€', '$', '¢', '£', '₩'], at: 2, chosen: true };

export function trayFor(key, upper = false) {
  if (!key || key.kind !== 'char') return null;
  if (key.char === '$') return CURRENCY;

  if (key.char === '.com') {
    /* UIKit's domains and the country's, outward from the key. Not checked
       against a capture: no field here raises the URL keyboard yet. */
    const others = [...NAMED['UI-TopLevelDomain:uikit'].keys, ...NAMED['UI-TopLevelDomain:us'].keys]
      .filter((domain, i, all) => domain !== '.com' && all.indexOf(domain) === i);
    return { chars: [...others].reverse().concat('.com'), at: others.length, chosen: true };
  }

  const char = upper ? key.char.toUpperCase() : key.char;
  const entry = VARIANTS[char];
  if (!entry) return null;
  const outward = entry.own ? [char, ...entry.keys] : entry.keys;
  if (entry.side === 'left') {
    return { chars: [...outward].reverse(), at: outward.length - 1, chosen: entry.own };
  }
  return { chars: outward, at: 0, chosen: entry.own };
}
