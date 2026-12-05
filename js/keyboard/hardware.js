/* A real keyboard: a desktop's, or one paired with the phone.
 *
 * It types by pressing the keys on the screen. A key that is on the page
 * showing is pressed there, its pop-up up for as long as the real key is
 * down. One that is on another page -- a digit while the letters are up --
 * turns the keyboard to that page first, as a finger would have to, and
 * iOS 6's own rules turn it back: after a space, or straight after an
 * apostrophe (the owner's choice, of the two ways it could go). Shift held
 * lights shift; Caps Lock locks it; Backspace is delete and Enter is return.
 *
 * So what a real key types is what the key on the screen types -- a letter
 * at the start of a sentence comes out a capital, as it would under a
 * finger. Everything that is not typing is left to the browser: the arrows,
 * Home and End, Ctrl and Cmd with anything, and a character still being
 * composed.
 */

import { pageKeys, pageWith } from './layouts.js';
import { TIMING } from './touch.js';

const isLetter = (char) => char.toLowerCase() !== char.toUpperCase();

export class Hardware {
  /* hooks: {
       field()       the field with the keyboard, or null
       view, engine
       click()
       canEnter()
       now()
     } */
  constructor(hooks) {
    this.hooks = hooks;
    this.down = new Map();   // event.code -> { id, since }
    this.shifted = false;
    this.chorded = false;    // Shift is down, and so has another key been
    this.caps = false;
    window.addEventListener('keydown', (event) => this.onDown(event), true);
    window.addEventListener('keyup', (event) => this.onUp(event), true);
    window.addEventListener('blur', () => this.reset());
  }

  /* Ours to answer: a real key, pressed in the field the keyboard is up
     for. The keyboard's own return key sends an Enter of its own making,
     which is not. */
  mine(event) {
    const field = this.hooks.field();
    return Boolean(field) && event.isTrusted && event.target === field;
  }

  /* Show a key pressed, for as long as the real one is. */
  press(event, key) {
    this.hooks.click();
    if (!key) return;
    const held = this.down.get(event.code);
    /* A key held down repeats: the same key, still pressed, and its pop-up
       still up -- unless something has taken it down since, as turning to
       another page does. */
    if (held && held.id === key.id && this.hooks.view.isPressed(key)) return;
    this.release(event.code);
    this.hooks.view.press(key);
    this.down.set(event.code, { id: key.id, since: this.hooks.now() });
  }

  release(code) {
    const held = this.down.get(code);
    if (!held) return;
    this.down.delete(code);
    const { view, engine } = this.hooks;
    const wait = Math.max(0, TIMING.shown - (this.hooks.now() - held.since));
    window.setTimeout(() => {
      /* Pressed again meanwhile -- the same key struck twice, quickly: it
         is that press's to let go. */
      for (const other of this.down.values()) if (other.id === held.id) return;
      const key = pageKeys(engine.type, engine.page).find((other) => other.id === held.id);
      if (key) view.release(key);
    }, wait);
  }

  /* The key on the screen for a character, the keyboard turned to its page
     if it is on another. Null if no page has one. */
  keyFor(char) {
    const { engine } = this.hooks;
    const page = pageWith(engine.type, char, engine.page);
    if (!page) return null;
    if (page !== engine.page) engine.turn(page);
    return pageKeys(engine.type, page).find((key) => key.kind === 'char' && key.char === char) || null;
  }

  onDown(event) {
    if (!this.mine(event)) return;
    if (event.isComposing || event.key === 'Process' || event.key === 'Dead') return;
    const { engine } = this.hooks;

    /* Caps Lock locks shift when it is turned on and frees it when it is
       turned off -- and otherwise leaves alone a lock made on the screen. */
    if (event.getModifierState) {
      const caps = event.getModifierState('CapsLock');
      if (caps !== this.caps) {
        this.caps = caps;
        engine.lock(caps);
      }
    }

    if (event.key === 'Shift') {
      /* Not with Ctrl, Alt or Cmd: that is a shortcut being reached for,
         or Windows changing its keyboard layout. */
      if (!this.shifted && !event.ctrlKey && !event.altKey && !event.metaKey) {
        this.shifted = true;
        this.chorded = false;
        engine.shiftDown();
      }
      return;
    }
    /* Shift held for anything else was not a tap on shift, whether or not
       the other key types: Shift and an arrow is a selection. */
    if (this.shifted) this.chorded = true;
    /* Shortcuts are the browser's. AltGr is how half of Europe types its
       punctuation, and is not one. */
    const altGr = event.getModifierState && event.getModifierState('AltGraph');
    if (event.ctrlKey || event.metaKey || (event.altKey && !altGr)) return;

    if (event.key === 'Backspace') {
      event.preventDefault();
      this.press(event, pageKeys(engine.type, engine.page).find((key) => key.kind === 'delete'));
      engine.erase();
      return;
    }
    if (event.key === 'Enter') {
      /* The field hears of it from the return key, once. */
      event.preventDefault();
      event.stopPropagation();
      if (!this.hooks.canEnter()) return;
      this.press(event, pageKeys(engine.type, engine.page).find((key) => key.kind === 'return'));
      engine.enter();
      return;
    }
    if ([...event.key].length !== 1) return;

    event.preventDefault();
    const char = event.key;
    if (char === ' ') {
      this.press(event, pageKeys(engine.type, engine.page).find((key) => key.kind === 'space'));
      engine.space(this.hooks.now());
      return;
    }
    if (isLetter(char)) {
      const lower = char.toLowerCase();
      const key = this.keyFor(lower);
      /* An unaccented letter takes its case from the keys: a capital if the
         real keyboard made it one, and otherwise whatever shift says -- so a
         sentence still starts with a capital. Caps Lock with Shift is the
         one way to ask for a small letter outright. */
      const capital = char !== lower;
      const small = !capital && event.shiftKey;
      this.press(event, key);
      if (key) engine.char(lower, { as: capital ? 'upper' : small ? 'lower' : null });
      else engine.char(char, { as: capital ? 'upper' : 'lower' });
      return;
    }
    this.press(event, this.keyFor(char));
    engine.char(char);
  }

  onUp(event) {
    if (event.key === 'Shift' && this.shifted) {
      this.shifted = false;
      /* Alone, it was a tap on shift; with another key it was held for
         that, and is done -- or, the key typing nothing, as it was. */
      if (this.chorded) this.hooks.engine.shiftCancel();
      else this.hooks.engine.shiftUp(this.hooks.now());
    }
    this.release(event.code);
  }

  /* The window lost the keyboard, or the keyboard its field: nothing is
     held any more, and Caps Lock is looked at afresh by the next key --
     the next field's keyboard comes up with shift its own way. */
  reset() {
    for (const code of [...this.down.keys()]) this.release(code);
    this.caps = false;
    if (this.shifted) {
      this.shifted = false;
      this.hooks.engine.shiftCancel();
    }
  }
}
