/* The correction, offered.
 *
 * iOS 6 put what it thought was meant in a bubble under the word being
 * typed, the word itself tinted behind it: blue type in the field's own
 * face on a white lozenge, square at the corner that touches the word, with
 * a small grey x. A space took it; a tap on it refused it. Deleted back
 * into, a word that had been corrected was offered its own typing back the
 * same way, over the word instead of under it.
 *
 * Drawn to Apple's own picture of one in the iPhone User Guide
 * (refrence/web screenshots/keyboard/apple-guide-ios6.1-correction.jpg), at
 * a pixel a point: the lozenge 24pt tall, its left edge the word's. Its
 * shadow, and where the offered-back one stands, are judgements; the owner
 * has no capture of either yet.
 *
 * Like the caret it is the field's own sibling, placed in the field's own
 * box by what js/keyboard/caret.js measures.
 */

/* The lozenge against its type: a little taller than the line, as on the
   picture, where 17pt type has a 24pt bubble 2pt under its baseline's
   descent. */
const TALL = 24 / 17;
const UNDER = 5.5 / 17;
/* Its type's baseline, in ems below its top edge: off the same picture. */
const BASELINE = 16.5 / 17;
/* How near the field's right edge it may come, in pixels. */
const EDGE = 3;

const FACE = ['fontFamily', 'fontSize', 'fontStyle', 'fontWeight', 'fontStretch', 'fontKerning', 'letterSpacing'];

export class Bubble {
  /* caret: the Caret, for where a place in the text is.
     onRefuse(): the bubble was tapped. */
  constructor(caret, onRefuse) {
    this.caret = caret;
    this.field = null;
    this.last = null;       // what show() was last asked, to place it again
    this.place = () => this.last && this.show(...this.last);
    this.tint = document.createElement('span');
    this.tint.className = 'kb-bubble-tint';
    this.tint.setAttribute('aria-hidden', 'true');
    this.el = document.createElement('span');
    this.el.className = 'kb-bubble';
    this.el.setAttribute('role', 'button');
    this.el.innerHTML = '<span class="kb-bubble__strut"></span><span class="kb-bubble__word"></span>' +
      '<span class="kb-bubble__x" aria-hidden="true">×</span>';
    this.strut = this.el.querySelector('.kb-bubble__strut');
    this.word = this.el.querySelector('.kb-bubble__word');
    /* A tap on it must not take the focus from the field. */
    for (const type of ['mousedown', 'touchstart']) {
      this.el.addEventListener(type, (event) => event.preventDefault(), { passive: false });
    }
    this.el.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      onRefuse();
    });
  }

  /* Offer `text` for the stretch of the field from `start` to `end`:
     under it, or with `above`, over it. */
  show(field, start, end, text, above = false) {
    if (this.field !== field) {
      this.hide();
      this.field = field;
      field.after(this.tint, this.el);
      /* A field that scrolls its own text carries the word off with it. */
      field.addEventListener('scroll', this.place);
    }
    this.last = [field, start, end, text, above];
    const { caret, el, tint } = this;
    const from = caret.locate(start);
    const to = caret.locate(end);
    /* A word broken across two lines is offered from the start of the line
       it ends on. */
    const sameLine = Math.abs(from.y - to.y) < 1;
    const style = getComputedStyle(field);
    const x = sameLine ? from.x : parseFloat(style.paddingLeft) || 0;
    const size = to.size;
    const tall = size * TALL;

    /* The field's own face, a property at a time: the `font` shorthand reads
       back empty off a field set unkerned, as a note is. */
    for (const name of FACE) el.style[name] = style[name];
    el.style.height = `${tall}px`;
    /* Its line is as tall as an empty box standing on the baseline and no
       taller (css/keyboard.css), so the baseline is that far down the
       lozenge whatever the platform makes of the face's own metrics. */
    this.strut.style.height = `${size * BASELINE}px`;
    el.style.setProperty('--r', `${tall / 2}px`);
    el.setAttribute('aria-label', `${text}. Tap to keep what you typed.`);
    el.classList.toggle('kb-bubble--above', above);
    this.word.textContent = text;
    el.hidden = false;
    tint.hidden = false;

    const origin = caret.offsetFor(el);
    const top = above ? to.y - size * 0.95 - tall : to.y + size * UNDER;
    /* A word at the end of its line: the bubble is kept on the field. */
    const left = Math.max(0, Math.min(x, field.offsetWidth - el.offsetWidth - EDGE));
    el.style.transform = `translate3d(${origin.x + left}px, ${origin.y + top}px, 0)`;
    /* The word, tinted: from its type's top to under its descent. */
    const tintOrigin = caret.offsetFor(tint);
    tint.style.width = `${Math.max(0, to.x - x)}px`;
    tint.style.height = `${size * 1.24}px`;
    tint.style.transform = `translate3d(${tintOrigin.x + x}px, ${tintOrigin.y + to.y - size * 0.95}px, 0)`;
  }

  hide() {
    if (!this.field) return;
    this.field.removeEventListener('scroll', this.place);
    this.el.remove();
    this.tint.remove();
    this.field = null;
    this.last = null;
  }

  get shown() {
    return Boolean(this.field);
  }
}
