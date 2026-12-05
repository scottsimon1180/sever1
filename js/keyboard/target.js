/* The field the keyboard is typing in.
 *
 * A field is a real <input> or <textarea>: it has the focus, its own
 * selection, and the app's own listeners on it. The keyboard types into it
 * here and nowhere else -- so everything typed fires the `input` event the
 * app already listens for, and the return key is the `keydown` of Enter it
 * already listens for.
 *
 * Typing goes through the browser's own editing (execCommand), which is
 * what a keystroke does: it replaces the selection, keeps the caret in
 * sight in a field too short for its text, and fires `input` itself. Where
 * a browser refuses, the text is set directly and the event sent by hand.
 */

const fire = (el, inputType, data = null) => {
  let event;
  try {
    event = new InputEvent('input', { bubbles: true, inputType, data });
  } catch {
    event = new Event('input', { bubbles: true });
  }
  el.dispatchEvent(event);
};

export class Target {
  constructor(el) {
    this.el = el;
  }

  get value() {
    return this.el.value;
  }

  get multiline() {
    return this.el instanceof HTMLTextAreaElement;
  }

  /* Where the selection is; a field that will not say is taken to have its
     caret at the end. */
  range() {
    const { el } = this;
    try {
      if (typeof el.selectionStart === 'number') return [el.selectionStart, el.selectionEnd];
    } catch {
      /* An input type with no selection. */
    }
    return [el.value.length, el.value.length];
  }

  before() {
    return this.el.value.slice(0, this.range()[0]);
  }

  /* Replace what is selected, or what lies between two places, with text. */
  replace(start, end, text, inputType) {
    const { el } = this;
    const was = el.value;
    const expected = was.slice(0, start) + text + was.slice(end);
    let done = false;
    try {
      el.setSelectionRange(start, end);
      if (document.activeElement === el) {
        done = text
          ? document.execCommand('insertText', false, text)
          : (start === end || document.execCommand('delete', false));
      }
    } catch {
      done = false;
    }
    if (done && el.value === expected) return;
    /* By hand. */
    if (el.value !== was) el.value = was;
    try {
      el.setRangeText(text, start, end, 'end');
    } catch {
      el.value = expected;
    }
    fire(el, inputType, text || null);
  }

  /* Type text at the caret, over anything selected. A field with a
     maxlength takes as much as fits. */
  insert(text) {
    const [start, end] = this.range();
    let fits = text;
    const max = this.el.maxLength;
    if (max >= 0) {
      const room = max - (this.el.value.length - (end - start));
      if (room <= 0) return;
      fits = [...text].slice(0, room).join('');
      if (fits.length > room) fits = fits.slice(0, room);
    }
    if (fits) this.replace(start, end, fits, 'insertText');
  }

  /* Rub out what is selected, or `count` characters before the caret --
     whole characters: an emoji is two code units and goes as one. */
  erase(count = 1) {
    const [start, end] = this.range();
    if (start !== end) {
      this.replace(start, end, '', 'deleteContentBackward');
      return;
    }
    const before = [...this.el.value.slice(0, start)];
    const taken = before.slice(Math.max(0, before.length - count)).join('').length;
    if (taken) this.replace(start - taken, start, '', 'deleteContentBackward');
  }

  /* The return key: the Enter a field listens for. In a note it is also a
     new line, unless whoever was listening said otherwise. */
  enter() {
    const { el } = this;
    const key = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
    const unclaimed = el.dispatchEvent(new KeyboardEvent('keydown', key));
    if (unclaimed && this.multiline && document.activeElement === el) this.insert('\n');
    el.dispatchEvent(new KeyboardEvent('keyup', key));
  }
}
