/* Fingers on the keyboard.
 *
 * The keyboard has its own pointer pipeline, as the switcher's tray has: it
 * lies outside #springboard, so js/input.js never sees these touches.
 *
 * How iOS 6's keys answered a finger, and how these do:
 *
 *   - A key shows it is pressed the moment it is touched, and types when the
 *     finger lifts -- whichever key is under it by then: the pop-up follows
 *     a finger that slides.
 *   - A second finger landing types the first one's key at once, so two
 *     thumbs can overlap without dropping a letter.
 *   - A key held opens its tray of alternates, if it has one; the finger
 *     slides along the tray and lifts on its choice.
 *   - Delete rubs out as it is touched and goes on while it is held, a
 *     character at a time and then a word at a time.
 *   - Shift is on while a finger holds it; and a finger that goes down on
 *     shift, or on `.?123`, and slides to a key types that key and puts the
 *     keyboard back as it was.
 *
 * Which key a touch meant is js/keyboard/predict.js's to say.
 */

import { trayFor } from './layouts.js';
import { keyAt } from './predict.js';

/* Judgements, all of them: the device records no timing. */
export const TIMING = {
  hold: 400,          // ms a key is held before its tray opens
  shown: 70,          // ms a pop-up stays at least, so a quick tap is seen
  repeatAfter: 500,   // ms delete is held before it repeats
  repeatEvery: 100,   // ms between characters after that
  wordsAfter: 2200,   // ms held before it takes whole words
  wordEvery: 280,     // ms between words
};

/* How far a finger may wander on a held key before the tray takes it for a
   choice, and how far below the key it may go before it has left. */
const TRAY_SLOP = 5;
const TRAY_LEFT = 46;

const isUpper = (char) => char !== char.toLowerCase();

export class Touches {
  /* hooks: {
       keys()          the page's keys
       view, engine
       click()         the key click
       likely()        how likely each key is next: a function of a key, or null
       canEnter()      whether the return key is alive
       now()           ms
     } */
  constructor(root, hooks) {
    this.root = root;
    this.hooks = hooks;
    this.touches = new Map();   // pointerId -> touch

    root.addEventListener('pointerdown', (event) => this.onDown(event));
    root.addEventListener('pointermove', (event) => this.onMove(event));
    root.addEventListener('pointerup', (event) => this.onUp(event));
    root.addEventListener('pointercancel', (event) => this.onCancel(event));
    /* A key never takes the focus from the field it is typing in, and a
       touch on the keyboard is never a scroll, a selection or a menu. */
    for (const type of ['mousedown', 'touchstart', 'touchend', 'contextmenu', 'dblclick']) {
      root.addEventListener(type, (event) => event.preventDefault(), { passive: false });
    }
  }

  get view() {
    return this.hooks.view;
  }

  get engine() {
    return this.hooks.engine;
  }

  find(event, holding = null) {
    const { x, y } = this.view.locate(event.clientX, event.clientY);
    return keyAt(this.hooks.keys(), x, y, {
      likely: this.hooks.likely(),
      holding,
      finger: event.pointerType !== 'mouse',
    });
  }

  /* ---------------------------------------------------------------- down */

  onDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    if (this.touches.has(event.pointerId)) return;
    try {
      this.root.setPointerCapture(event.pointerId);
    } catch {
      /* A synthetic pointer cannot be captured; its events still arrive. */
    }

    /* Another finger still down on a character: that one is typed now. */
    for (const other of this.touches.values()) this.settle(other);

    const key = this.find(event);
    if (!key) return;
    const touch = {
      id: event.pointerId,
      key: null,
      began: key.kind,        // what it came down on: shift and page keys are held
      shift: false,           // it came down on shift, which is owed its lifting
      origin: null,           // the page it left, for a page key
      used: false,            // something was typed while it held shift or a page key
      at: this.view.locate(event.clientX, event.clientY),
      holdTimer: 0,
      repeatTimer: 0,
      shownAt: 0,
      tray: null,             // { cells, chosen, anchor, armed }
      done: false,
    };
    this.touches.set(event.pointerId, touch);
    /* A return key with nothing to return is dead, and makes no sound. */
    if (key.kind !== 'return' || this.hooks.canEnter()) this.hooks.click();

    if (key.kind === 'shift') {
      touch.key = key;
      touch.shift = true;
      this.engine.shiftDown();
    } else if (key.kind === 'page') {
      /* The page turns under the finger, which is now on that page's own
         key for turning back. */
      touch.origin = this.engine.page;
      this.engine.turn(key.to);
      touch.key = this.find(event) || null;
      if (touch.key) this.view.press(touch.key);
    } else if (key.kind === 'delete') {
      touch.key = key;
      this.view.press(key);
      this.engine.erase();
      this.repeat(touch, this.hooks.now());
    } else {
      this.take(touch, key);
    }
  }

  /* The finger is on a character key, the space bar or return. */
  take(touch, key) {
    this.leave(touch);
    touch.key = key;
    if (!key) return;
    if (key.kind === 'return' && !this.hooks.canEnter()) {
      touch.key = null;
      return;
    }
    touch.shownAt = this.hooks.now();
    /* A letter's pop-up reads what its key reads, a capital, whichever case
       it will type -- as on Apple's own picture of one, with shift off. */
    this.view.press(key);
    if (key.kind === 'char' && trayFor(key, this.engine.upper)) {
      touch.holdTimer = window.setTimeout(() => this.openTray(touch), TIMING.hold);
    }
  }

  /* The finger is no longer on the key it was on. */
  leave(touch) {
    window.clearTimeout(touch.holdTimer);
    touch.holdTimer = 0;
    touch.tray = null;
    if (touch.key) this.view.release(touch.key);
  }

  openTray(touch) {
    touch.holdTimer = 0;
    const { key } = touch;
    if (!key || this.touches.get(touch.id) !== touch) return;
    const tray = trayFor(key, this.engine.upper);
    if (!tray) return;
    const cells = this.view.showTray(key, tray);
    touch.tray = {
      cells,
      chosen: tray.chosen ? tray.at : -1,
      anchor: { ...touch.at },
      /* A tray that opens on the key's own character has it chosen already;
         one of a letter's accents is chosen only by going to it. */
      armed: tray.chosen,
    };
  }

  /* Delete goes on while it is held. */
  repeat(touch, since) {
    const tick = () => {
      if (this.touches.get(touch.id) !== touch) return;
      const held = this.hooks.now() - since;
      const words = held >= TIMING.wordsAfter;
      if (words) this.engine.eraseWord();
      else this.engine.erase();
      this.hooks.click();
      touch.repeatTimer = window.setTimeout(tick, words ? TIMING.wordEvery : TIMING.repeatEvery);
    };
    touch.repeatTimer = window.setTimeout(tick, TIMING.repeatAfter);
  }

  /* ---------------------------------------------------------------- move */

  onMove(event) {
    const touch = this.touches.get(event.pointerId);
    if (!touch || touch.done) return;
    touch.at = this.view.locate(event.clientX, event.clientY);

    if (touch.tray) {
      this.chooseCell(touch);
      return;
    }
    /* Delete stays delete until it is let go. */
    if (touch.began === 'delete') return;

    const key = this.find(event, touch.key);
    if (key === touch.key) return;
    /* Sliding onto shift, delete or a page key is not pressing it: those
       are pressed by landing on them. */
    const next = key && (key.kind === 'char' || key.kind === 'space' || key.kind === 'return') ? key : null;
    if (touch.began === 'shift' || touch.began === 'page') {
      /* Off its own key and onto a character: a slide, which types it. */
      if (!next) return;
      if (touch.began === 'page' && touch.key) this.view.release(touch.key);
      touch.slid = true;
      touch.began = 'slide';
    }
    if (next !== touch.key) this.take(touch, next);
  }

  /* A finger on an open tray chooses by where it is across it. */
  chooseCell(touch) {
    const { tray, key, at } = touch;
    if (!tray.armed) {
      if (Math.hypot(at.x - tray.anchor.x, at.y - tray.anchor.y) < TRAY_SLOP) return;
      tray.armed = true;
    }
    let chosen = -1;
    if (at.y <= key.y + key.h + TRAY_LEFT) {
      let best = Infinity;
      tray.cells.forEach((cell, i) => {
        const far = Math.abs(at.x - (cell.x + cell.w / 2));
        if (far < best) {
          best = far;
          chosen = i;
        }
      });
    }
    tray.chosen = chosen;
    this.view.choose(chosen);
  }

  /* ------------------------------------------------------------------ up */

  onUp(event) {
    const touch = this.touches.get(event.pointerId);
    if (!touch) return;
    event.preventDefault();
    this.touches.delete(event.pointerId);
    /* A lifting finger is a touch iOS lets a sound start from, where one
       landing may not be: the click is ready for the next key. */
    if (this.hooks.wake) this.hooks.wake();
    this.finish(touch);
  }

  onCancel(event) {
    const touch = this.touches.get(event.pointerId);
    if (!touch) return;
    this.touches.delete(event.pointerId);
    window.clearTimeout(touch.holdTimer);
    window.clearTimeout(touch.repeatTimer);
    if (touch.key) this.view.release(touch.key);
    /* Wherever it had slid to since: shift left held would be capitals
       until the next tap on it. */
    if (touch.shift) this.engine.shiftCancel();
    if (touch.origin && !touch.done) this.engine.turn(touch.origin);
  }

  /* Type a finger's key because another has come down: it stays on the
     glass, but it has said what it had to say. Shift and the page keys are
     held, not typed: they only note that they were used. */
  settle(touch) {
    if (touch.done) return;
    if (touch.began === 'shift' || touch.began === 'page') {
      touch.used = true;
      return;
    }
    if (touch.began === 'delete') return;
    this.type(touch);
    touch.done = true;
  }

  finish(touch) {
    window.clearTimeout(touch.repeatTimer);

    if (touch.began === 'shift') {
      window.clearTimeout(touch.holdTimer);
      this.engine.shiftUp(this.hooks.now());
      return;
    }
    if (touch.began === 'page') {
      /* Held while another finger typed from the page it turned to: back. */
      if (touch.key) this.view.release(touch.key);
      if (touch.used && touch.origin) this.engine.turn(touch.origin);
      return;
    }
    if (touch.began === 'delete') {
      if (touch.key) this.view.release(touch.key);
      return;
    }
    /* Another finger coming down has typed it already. */
    if (!touch.done) this.type(touch);
    if (touch.slid) {
      /* It came down on shift or a page key and slid here: typed by this
         lift or by that other finger, the keyboard is put back as it was. */
      if (touch.origin) this.engine.turn(touch.origin);
      else this.engine.shiftUp(this.hooks.now());
    }
  }

  /* A finger's key is typed, and its pop-up taken down -- not before it
     has been seen. */
  type(touch) {
    window.clearTimeout(touch.holdTimer);
    touch.holdTimer = 0;
    const { key, tray } = touch;
    if (!key) return;
    const now = this.hooks.now();

    if (tray) {
      const cell = tray.chosen >= 0 ? tray.cells[tray.chosen] : null;
      /* A tray never touched types the key itself; one left behind types
         nothing. */
      if (cell) this.engine.char(cell.char, { as: isUpper(cell.char) ? 'upper' : 'lower' });
      else if (!tray.armed) this.engine.char(key.char);
    } else if (key.kind === 'char') {
      this.engine.char(key.char);
    } else if (key.kind === 'space') {
      this.engine.space(now);
    } else if (key.kind === 'return') {
      this.engine.enter();
    }

    const wait = tray ? 0 : Math.max(0, TIMING.shown - (now - touch.shownAt));
    touch.key = null;
    touch.tray = null;
    /* Unless a finger is on that key again by then: the pop-up is its. */
    const release = () => {
      for (const other of this.touches.values()) if (other.key === key) return;
      this.view.release(key);
    };
    if (wait > 0) window.setTimeout(release, wait);
    else release();
  }

  /* The keyboard is going away, or its page is changing under it. */
  reset() {
    for (const touch of this.touches.values()) {
      window.clearTimeout(touch.holdTimer);
      window.clearTimeout(touch.repeatTimer);
      touch.done = true;
      if (touch.shift) this.engine.shiftCancel();
    }
    this.touches.clear();
    this.view.releaseAll();
  }
}
