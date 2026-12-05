/* What the keyboard does with a key. No DOM.
 *
 * The page showing, shift and caps lock, auto-capitalization, the "." that
 * two spaces make, and when the number page gives way to the letters again:
 * iOS 6's rules, as its User Guide gives them and as the keyboard is
 * remembered. It types through a host it is handed --
 *
 *   host.before()        the text before the caret
 *   host.insert(text)    type it there
 *   host.erase(count)    take that many characters from before the caret,
 *                        or what is selected
 *   host.enter()         the return key
 *   host.settle()        optional: a word has ended -- a space, a full stop,
 *                        return is about to be typed -- and any correction
 *                        on offer for it is to be made first
 *
 * -- so tests/keyboard-engine.mjs runs it on a string.
 *
 * Shift is 'off', 'on' for one letter, or 'locked'. `on` comes three ways:
 * a tap, a finger held on the key while another types, and the keyboard
 * itself at the start of a sentence -- which gives way if the caret moves
 * somewhere a sentence does not start, where a tap's does not.
 */

/* Judgements: the device records neither. */
export const TIMING = {
  doubleShift: 350,   // ms: a second tap on shift this soon locks it
  doubleSpace: 1200,  // ms: a second space this soon makes ". "
};

/* Where a capital belongs, for each of a field's `autocapitalize` settings. */
function startsCapital(before, mode) {
  if (mode === 'characters') return true;
  if (mode === 'words') return before === '' || /\s$/.test(before);
  if (mode !== 'sentences') return false;
  /* The start, a new line, or a full stop (or ! or ?, and any quotes or
     brackets that close after it) with a space since. */
  return /(?:^|\n|[.!?]["'”’)\]]*[ \t]+)[ \t]*$/.test(before);
}

const isLetter = (char) => char.toLowerCase() !== char.toUpperCase();

/* What two spaces may follow to make a full stop: a word's end, not more
   punctuation and not another space. */
const ENDS_WORD = /[^\s.,:;!?…(\[{<-] $/;

export class Engine {
  /* prefs(): { capitals, capsLock, period } -- Settings' switches. */
  constructor(host, prefs = () => ({ capitals: true, capsLock: true, period: true })) {
    this.host = host;
    this.prefs = prefs;
    this.type = 'default';
    this.capitalize = 'sentences';
    this.page = 'letters';
    this.shift = 'off';
    this.auto = false;        // shift is on because a sentence starts here
    this.declined = false;    // and the user tapped it off again
    this.held = null;         // a finger is on shift: { before, auto, used }
    this.lastShiftTap = -Infinity;
    this.lastSpace = -Infinity;
    this.onChange = () => {};
  }

  /* A field has the keyboard: which keyboard it wants and how it
     capitalizes. It comes up on the letters. */
  configure({ type = 'default', capitalize = 'sentences' } = {}) {
    this.type = type;
    this.capitalize = capitalize;
    this.page = 'letters';
    this.shift = 'off';
    this.auto = false;
    this.declined = false;
    this.held = null;
    this.lastSpace = -Infinity;
    this.refresh();
  }

  get upper() {
    return this.shift !== 'off';
  }

  changed() {
    this.onChange(this);
  }

  /* The caret is somewhere new, or the text changed under the keyboard:
     does a sentence start here? And a space typed where the caret was is
     not the first of two typed where it is now. */
  refresh() {
    this.declined = false;
    this.lastSpace = -Infinity;
    this.capital();
    this.changed();
  }

  capital() {
    const want = this.prefs().capitals && startsCapital(this.host.before(), this.capitalize);
    if (want && this.shift === 'off' && !this.declined && !this.held) {
      this.shift = 'on';
      this.auto = true;
    } else if (!want && this.shift === 'on' && this.auto && !this.held) {
      this.shift = 'off';
      this.auto = false;
    }
  }

  /* A word has ended: whoever offers corrections makes the one on offer. */
  settle() {
    if (this.host.settle) this.host.settle();
  }

  /* A key is being typed or rubbed out. A finger on shift meanwhile is
     holding it, not tapping it -- whatever the key, or `(` on a desktop's
     keyboard would leave shift on behind it -- and a tap on shift before
     this one is no longer the first of two. */
  use() {
    if (this.held) this.held.used = true;
    this.lastShiftTap = -Infinity;
  }

  /* After anything typed or rubbed out. */
  typed() {
    this.declined = false;
    this.capital();
    this.changed();
  }

  /* ------------------------------------------------------------ the keys */

  /* A character key, or one of a held key's alternates. A letter takes its
     case from shift, which one letter uses up; `as` is for a letter that
     comes with its case already -- an alternate picked off a tray drawn in
     capitals, a key on a desktop's keyboard with Shift down. */
  char(char, { as = null } = {}) {
    let text = char;
    if (char.length === 1 && isLetter(char)) {
      const upper = as === null ? this.upper : as === 'upper';
      text = upper ? char.toUpperCase() : char.toLowerCase();
      if (!this.held && this.shift === 'on') {
        this.shift = 'off';
        this.auto = false;
      }
    } else if (char !== "'") {
      /* Anything but a letter or an apostrophe ends the word before it. */
      this.settle();
    }
    this.use();
    this.host.insert(text);
    this.lastSpace = -Infinity;
    /* An apostrophe is for the middle of a word: back to the letters. */
    if (char === "'" && this.page !== 'letters') this.page = 'letters';
    this.typed();
  }

  /* The space bar. Twice in a row after a word, it is a full stop and a
     space; and from the numbers it goes back to the letters. */
  space(now = 0) {
    this.settle();
    this.use();
    const before = this.host.before();
    if (this.prefs().period && now - this.lastSpace < TIMING.doubleSpace && ENDS_WORD.test(before)) {
      this.host.erase(1);
      this.host.insert('. ');
      this.lastSpace = -Infinity;
    } else {
      this.host.insert(' ');
      this.lastSpace = now;
    }
    this.page = 'letters';
    this.typed();
  }

  enter() {
    this.settle();
    this.use();
    this.host.enter();
    this.lastSpace = -Infinity;
    this.page = 'letters';
    this.typed();
  }

  erase() {
    this.use();
    this.host.erase(1);
    this.lastSpace = -Infinity;
    this.typed();
  }

  /* Delete held long enough takes a word at a time: back over any space,
     then over the word before it. */
  eraseWord() {
    const run = /\S*\s*$/.exec(this.host.before());
    this.use();
    this.host.erase(Math.max(1, run ? run[0].length : 1));
    this.lastSpace = -Infinity;
    this.typed();
  }

  /* Another page: the numbers, the symbols, the letters again. */
  turn(page) {
    this.page = page;
    this.changed();
  }

  /* A finger lands on shift. It is on at once, for whatever is typed while
     it is held. */
  shiftDown() {
    if (this.held) return;
    this.held = { before: this.shift, auto: this.auto, used: false };
    if (this.shift === 'off') this.shift = 'on';
    this.auto = false;
    this.changed();
  }

  /* And lifts. If it was held for a key, it is done -- and a sentence that
     began while it was held gets its capital now; otherwise it was a tap,
     which turns shift on or off -- or, hard on the heels of another, locks
     it. */
  shiftUp(now = 0) {
    const held = this.held;
    if (!held) return;
    this.held = null;
    if (held.used) {
      this.shift = held.before === 'locked' ? 'locked' : 'off';
      this.auto = false;
      this.capital();
    } else {
      const double = now - this.lastShiftTap < TIMING.doubleShift;
      this.lastShiftTap = now;
      if (double && this.prefs().capsLock && held.before !== 'locked') {
        this.shift = 'locked';
        this.lastShiftTap = -Infinity;
      } else {
        this.shift = held.before === 'off' ? 'on' : 'off';
      }
      /* Tapped off where a sentence starts: it stays off until something
         is typed. */
      this.declined = this.shift === 'off';
    }
    this.changed();
  }

  /* The touch on shift was taken away -- the phone locked, a call came --
     or a desktop's Shift was held for something that is not typing, an
     arrow: it was never a tap. Shift is as it was, on for a sentence's
     first letter if that is how it stood; unless something was typed under
     it meanwhile, and then it is done as it would have been on lifting. */
  shiftCancel() {
    const held = this.held;
    if (!held) return;
    this.held = null;
    if (held.used) {
      this.shift = held.before === 'locked' ? 'locked' : 'off';
      this.auto = false;
    } else {
      this.shift = held.before;
      this.auto = held.auto;
    }
    this.capital();
    this.changed();
  }

  /* A desktop's Caps Lock. */
  lock(on) {
    if (on === (this.shift === 'locked')) return;
    this.shift = on ? 'locked' : 'off';
    this.auto = false;
    this.capital();
    this.changed();
  }
}
