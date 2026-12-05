/* The keyboard itself: iOS 6's, raised for whatever field has the focus.
 *
 * js/keyboard.js, which is loaded with the page, keeps the phone's own
 * keyboard down and notices a field taking the focus; this is everything
 * else, loaded behind the launch: the keys (view.js), the fingers on them
 * (touch.js), what a key does (engine.js), the field typed in (target.js),
 * its caret (caret.js), a real keyboard's keys (hardware.js), the click.
 *
 * A field says what keyboard it wants in its own attributes:
 *
 *   enterkeyhint          the return key: search, go, done, join, send,
 *                         next, route -- else "return"
 *   autocapitalize        none, words, characters -- else sentences
 *   autocorrect           "off" for a field whose words are not to be put
 *                         right: a search, a name
 *   data-keyboard         "url" for the URL keyboard
 *   data-keyboard-look    "alert" for SpringBoard's translucent black one
 *
 * It rises in 250ms, eased in and out: UIKit's own figures for the keyboard
 * before iOS 7.
 */

import { audioContext } from '../audio.js';
import { reducedMotion } from '../motion.js';
import { correction } from './autocorrect.js';
import { Bubble } from './bubble.js';
import { Caret } from './caret.js';
import { Engine } from './engine.js';
import { Hardware } from './hardware.js';
import { WIDTH, pageKeys, returnKey } from './layouts.js';
import { LETTER_INDEX, WORD_END, currentLexicon, loadLexicon } from './lexicon.js';
import { keyboardPrefs } from './prefs.js';
import { Target } from './target.js';
import { Touches } from './touch.js';
import { KeyboardView, loadArt } from './view.js';

const RISE = 250;                 // ms, UIKit's
const CLICK = new URL('../../sounds/tock.wav', import.meta.url);
const CLICK_GAIN = 0.7;           // a judgement: quieter than the lock's sounds
const EVEN = 1 / 27;

const CAPITALS = { none: 'none', off: 'none', words: 'words', characters: 'characters' };

/* What a word is made of, to the corrector: letters of any alphabet, their
   accents, digits and apostrophes. A word is doubted whole or not at all --
   "naïve" is not "ive" misspelt, nor "3rd" "rd" -- and the corrector
   (autocorrect.js) leaves alone anything with more in it than English
   letters. Looked for in the last of the text only: a note may be long. */
const WORD_CHAR = /[\p{L}\p{M}\p{N}']/u;
const WORD_RUN = /[\p{L}\p{M}\p{N}']+$/u;
const LONGEST_WORD = 48;

export class Board {
  /* refs: { root, device }; hooks: { onCover(px) } */
  constructor(refs, hooks) {
    this.refs = refs;
    this.hooks = hooks;
    this.field = null;
    this.target = null;
    this.up = false;
    this.look = 'default';
    this.enter = returnKey(null);
    this.drawn = '';          // what the view last drew: type, page and look
    this.hideTimer = 0;
    this.likelyFor = null;    // { prefix, next }

    this.view = new KeyboardView(refs.root);
    this.caret = new Caret();
    /* Auto-correction: what is on offer for the word being typed, the last
       correction made (to offer its typing back), and the words the
       bubble's x was tapped on, which are not offered again this launch. */
    this.bubble = new Bubble(this.caret, () => this.refuse());
    this.offer = null;      // { start, end, word, fix, back }
    this.fixed = null;      // { start, end, typed, fix }
    this.refused = new Set();
    this.engine = new Engine({
      before: () => (this.target ? this.target.before() : ''),
      insert: (text) => this.target && this.target.insert(text),
      erase: (count) => this.target && this.target.erase(count),
      enter: () => this.target && this.target.enter(),
      settle: () => this.accept(),
    }, keyboardPrefs);
    this.engine.onChange = () => this.draw();

    const shared = {
      view: this.view,
      engine: this.engine,
      click: () => this.click(),
      wake: () => this.wake(),
      canEnter: () => this.canEnter(),
      now: () => performance.now(),
    };
    this.touches = new Touches(refs.root, {
      ...shared,
      keys: () => pageKeys(this.engine.type, this.engine.page),
      likely: () => this.likely(),
    });
    this.hardware = new Hardware({ ...shared, field: () => (this.up ? this.field : null) });

    /* The field can change under the keyboard three ways: an `input`
       event, the caret moving, and an app setting its text outright -- a
       clear button -- which fires nothing at all. That last is only ever
       done on a tap, so a tap anywhere is followed by a look. */
    this.seen = '';
    this.onChange = () => this.sync();
    this.onTap = () => window.setTimeout(() => this.lookAgain(), 0);

    this.ready = loadArt();
    /* The letters' pop-ups have their shadows drawn before a finger asks
       for one (view.js). Behind the launch, like the rest of this. */
    this.ready.then(() => window.setTimeout(() => this.view.warm(pageKeys('default', 'letters')), 300));
    this.loadClick();
    if ('ResizeObserver' in window) new ResizeObserver(() => this.measure()).observe(refs.device);
    this.measure();
  }

  /* The keyboard is the screen's width: its scale is that over 320. */
  measure() {
    const width = this.refs.device.clientWidth;
    if (!width) return;
    this.refs.root.style.setProperty('--kb-s', String(width / WIDTH));
    if (this.up) this.hooks.onCover(this.cover());
  }

  /* How much of the screen it covers, in pixels: nothing while it is down. */
  cover() {
    return this.up ? this.refs.root.offsetHeight : 0;
  }

  /* ---------------------------------------------------------- the field */

  /* A field has the focus: the keyboard is its. `again` is for a field it
     already has whose wishes have changed. */
  adopt(field, again = false) {
    if (this.field === field && this.up && !again) return;
    this.release();
    this.field = field;
    this.target = new Target(field);
    this.look = field.dataset.keyboardLook === 'alert' ? 'alert' : 'default';
    this.enter = returnKey((field.getAttribute('enterkeyhint') || '').toLowerCase());
    const type = field.dataset.keyboard === 'url' || field.type === 'url' ? 'url' : 'default';
    const capitalize = CAPITALS[(field.getAttribute('autocapitalize') || '').toLowerCase()] || 'sentences';

    field.addEventListener('input', this.onChange);
    document.addEventListener('selectionchange', this.onChange);
    document.addEventListener('pointerup', this.onTap, true);
    this.seen = this.mark();
    this.engine.configure({ type, capitalize });
    this.caret.attach(field);
    this.show();
    loadLexicon();
    this.fixed = null;
    this.suggest();
  }

  /* No field has: it goes down. */
  drop() {
    if (!this.field) return;
    this.release();
    this.hide();
  }

  release() {
    const { field } = this;
    if (!field) return;
    field.removeEventListener('input', this.onChange);
    document.removeEventListener('selectionchange', this.onChange);
    document.removeEventListener('pointerup', this.onTap, true);
    this.touches.reset();
    this.hardware.reset();
    this.bubble.hide();
    this.offer = null;
    this.caret.detach();
    this.field = null;
    this.target = null;
  }

  /* After a tap anywhere. The field may have been taken off the screen
     with the focus still on it, which not every browser calls a blur --
     WebKit says nothing when a focused field leaves the document -- and the
     keyboard is not left up over nothing: whoever follows the focus
     (js/keyboard.js) is told to look again. Otherwise it is the field's
     text that is looked at. */
  lookAgain() {
    const { field } = this;
    if (!field) return;
    if (!field.isConnected || document.activeElement !== field) this.hooks.onLost();
    else this.sync();
  }

  /* What the field holds and where its caret is, to tell a change by. */
  mark() {
    const { target } = this;
    return target ? `${target.range().join(',')}:${target.value}` : '';
  }

  /* The field's text or its caret may have changed, by these keys or by
     its app: shift is thought about again -- does a sentence start here
     now? -- and so is whether return has anything to return. */
  sync() {
    if (!this.field || document.activeElement !== this.field) return;
    const now = this.mark();
    if (now === this.seen) return;
    this.seen = now;
    this.likelyFor = null;
    this.engine.refresh();
    this.suggest();
  }

  /* ------------------------------------------------------ auto-correction */

  /* Whether this field's words are put right: Settings' switch, and the
     field's own say. */
  corrects() {
    return Boolean(this.field) && keyboardPrefs().correction &&
      (this.field.getAttribute('autocorrect') || '').toLowerCase() !== 'off';
  }

  /* Look at the word the caret stands at the end of, and offer what it
     should have been -- or, straight after a correction and a step back
     into it, offer its own typing back. */
  suggest() {
    const { target } = this;
    this.offer = null;
    if (target && this.corrects()) {
      const [start, end] = target.range();
      const text = target.value;
      const fixed = this.fixed;
      if (fixed && (start < fixed.end || start > fixed.end + 1 || text.slice(fixed.start, fixed.end) !== fixed.fix)) {
        this.fixed = null;
      }
      if (start === end && !WORD_CHAR.test(text[start] || '')) {
        const run = WORD_RUN.exec(text.slice(Math.max(0, start - LONGEST_WORD), start));
        if (this.fixed && start === this.fixed.end) {
          this.offer = { ...this.fixed, word: this.fixed.fix, fix: this.fixed.typed, back: true };
        } else if (run && run[0].length < LONGEST_WORD) {
          const fix = correction(run[0], currentLexicon(), this.refused);
          if (fix) this.offer = { start: start - run[0].length, end: start, word: run[0], fix };
        }
      }
    }
    if (this.offer) {
      this.bubble.show(this.field, this.offer.start, this.offer.end, this.offer.fix, Boolean(this.offer.back));
    } else {
      this.bubble.hide();
    }
  }

  /* The word has ended: the correction on offer is made. */
  accept() {
    const { offer, target } = this;
    if (!offer || offer.back || !target) return;
    this.offer = null;
    this.bubble.hide();
    if (target.value.slice(offer.start, offer.end) !== offer.word) return;
    target.replace(offer.start, offer.end, offer.fix, 'insertReplacementText');
    this.fixed = { start: offer.start, end: offer.start + offer.fix.length, typed: offer.word, fix: offer.fix };
  }

  /* The bubble was tapped: what was typed is what was meant. Offered its
     typing back, that is put back. Either way the word is not doubted
     again. */
  refuse() {
    const { offer, target } = this;
    if (!offer || !target) return;
    this.offer = null;
    this.bubble.hide();
    if (offer.back) {
      this.fixed = null;
      this.refused.add(offer.fix.toLowerCase());
      if (target.value.slice(offer.start, offer.end) === offer.word) {
        target.replace(offer.start, offer.end, offer.fix, 'insertReplacementText');
      }
    } else {
      this.refused.add(offer.word.toLowerCase());
    }
  }

  /* Return is dead while a field that wants something typed has nothing. */
  canEnter() {
    return !this.enter.auto || Boolean(this.target && this.target.value.length);
  }

  /* -------------------------------------------------------------- drawing */

  state() {
    return {
      look: this.look,
      shift: this.engine.shift,
      enter: { label: this.enter.label, blue: this.enter.blue, enabled: this.canEnter() },
    };
  }

  draw() {
    if (!this.field) return;
    const { type, page } = this.engine;
    const drawn = `${type}/${page}/${this.look}`;
    if (drawn !== this.drawn) {
      this.drawn = drawn;
      this.view.render(pageKeys(type, page), this.state());
    } else {
      this.view.update(this.state());
    }
  }

  show() {
    const { root } = this.refs;
    window.clearTimeout(this.hideTimer);
    this.drawn = '';
    this.draw();
    if (this.up) return;
    this.up = true;
    root.hidden = false;
    this.measure();
    /* Drawn down before it is told to rise, or it is simply there. */
    void root.offsetHeight;
    root.classList.add('is-up');
    this.hooks.onCover(this.cover());
  }

  hide() {
    const { root } = this.refs;
    if (!this.up) return;
    this.up = false;
    root.classList.remove('is-up');
    this.hooks.onCover(0);
    window.clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => {
      if (!this.up) root.hidden = true;
    }, reducedMotion() ? 0 : RISE + 40);
  }

  /* -------------------------------------------------------- the word list */

  /* How likely each key is to be the next one wanted, from the letters of
     the word so far: for the touch model (predict.js). Null where nothing
     is known -- off the letters, or before the list has loaded. */
  likely() {
    const lexicon = currentLexicon();
    if (!lexicon || !this.target || this.engine.page !== 'letters') return null;
    const run = /[A-Za-z']*$/.exec(this.target.before());
    const prefix = (run ? run[0] : '').replace(/'/g, '').toLowerCase();
    if (!this.likelyFor || this.likelyFor.prefix !== prefix) {
      this.likelyFor = { prefix, next: lexicon.next(prefix) };
    }
    const { next } = this.likelyFor;
    return (key) => {
      if (key.kind === 'space') return prefix ? next[WORD_END] : EVEN;
      if (key.kind !== 'char' || key.char.length !== 1) return EVEN;
      const at = LETTER_INDEX(key.char);
      return at < 0 ? EVEN : next[at];
    };
  }

  /* ------------------------------------------------------------ the click */

  /* Apple's Tock, decoded once into the context the UI's sounds share. */
  loadClick() {
    const context = audioContext();
    if (!context) return;
    fetch(CLICK)
      .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(response.status))))
      .then((data) => new Promise((resolve, reject) => {
        /* Old Safari takes the callbacks; everything since also returns a
           promise, whose own failure would otherwise go unheard. */
        const decoding = context.decodeAudioData(data, resolve, reject);
        if (decoding && decoding.catch) decoding.catch(() => {});
      }))
      .then((buffer) => {
        this.clickBuffer = buffer;
      })
      .catch(() => {});
  }

  /* iOS lets a page sound only from inside a touch, and holds the context
     suspended until one asks. A finger landing on a key may not be a touch
     it counts; a finger lifting is, so each lift asks as well, and the click
     is there for the key after. */
  wake() {
    const context = audioContext();
    if (!context || context.state === 'running' || !keyboardPrefs().clicks) return;
    try {
      const resumed = context.resume();
      if (resumed && resumed.catch) resumed.catch(() => {});
    } catch {
      /* No click, then. */
    }
  }

  click() {
    const context = audioContext();
    if (!context || !this.clickBuffer || !keyboardPrefs().clicks) return;
    try {
      this.wake();
      const source = context.createBufferSource();
      const gain = context.createGain();
      gain.gain.value = CLICK_GAIN;
      source.buffer = this.clickBuffer;
      source.connect(gain).connect(context.destination);
      source.start();
    } catch {
      /* Silence is not worth a broken key. */
    }
  }
}
