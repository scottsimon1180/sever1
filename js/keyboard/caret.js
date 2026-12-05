/* iOS 6's caret.
 *
 * The fields are real fields, so the browser draws a caret in them: its
 * own, which on a modern iPhone is a modern iPhone's. That one is hidden
 * (`caret-color: transparent`, css/keyboard.css) and iOS 6's drawn here: a
 * blue bar 3pt wide and as tall as the line of type it stands in, blinking.
 * Measured off the owner's captures of Spotlight (keyboard/image (1).jpg,
 * (5).jpg): 6px wide at 2px a point, rgb(66, 107, 242), and for 14pt type
 * 18pt tall, from 14pt above the baseline to 4pt below it.
 *
 * A field will not say where its caret is, only how far along its text. So
 * the text is set again in a hidden copy of the field, with the field's own
 * type and box and a mark where the caret falls, and the mark is measured --
 * what apps/notes/note.js does to keep its line in view. The mark is an
 * empty box that sits on the baseline, so the caret hangs from the baseline
 * itself and not from a line box, whose height differs between platforms
 * for the same face (CLAUDE.md, Calendar).
 *
 * The bar is the field's own sibling, so it rides with the field through
 * whatever slides or zooms its app does.
 *
 * Only a caret: with a stretch of text selected the browser's own selection
 * shows, and the bar is put away.
 */

/* What of a field's style decides where its text falls. */
const COPIED = [
  'boxSizing', 'width',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderStyle',
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'fontStyle', 'fontVariant', 'fontWeight', 'fontStretch', 'fontSize', 'fontFamily', 'fontKerning',
  'fontFeatureSettings', 'lineHeight', 'letterSpacing', 'wordSpacing', 'textAlign', 'textIndent',
  'textTransform', 'tabSize', 'direction',
];

/* The bar against its type: 18pt tall at 14pt, 4pt of that under the
   baseline. */
const TALL = 18 / 14;
const UNDER = 4 / 14;

const px = (value) => parseFloat(value) || 0;

export class Caret {
  constructor() {
    this.field = null;
    this.bar = document.createElement('span');
    this.bar.className = 'kb-caret';
    this.bar.setAttribute('aria-hidden', 'true');
    this.bar.hidden = true;
    this.copy = document.createElement('span');
    this.copy.className = 'kb-caret-copy';
    this.copy.setAttribute('aria-hidden', 'true');
    this.mark = document.createElement('span');
    this.mark.className = 'kb-caret-mark';
    this.update = this.update.bind(this);
    /* Every key typed moves the caret, so the browser says the selection
       changed just after the field said its text did: by then the bar is
       where it belongs, and setting the whole of a long note out again to
       learn so is the half of typing's cost that can be spared. */
    this.onSelection = () => {
      if (this.field && !this.bar.hidden && this.state() === this.placed) return;
      this.update();
    };
    this.placed = '';       // what the field held when the bar was last placed
    this.timer = 0;
  }

  /* Stand in this field. */
  attach(field) {
    if (this.field === field) {
      this.update();
      return;
    }
    this.detach();
    this.field = field;
    field.classList.add('kb-field');
    field.after(this.copy, this.bar);
    field.addEventListener('input', this.update);
    field.addEventListener('scroll', this.update);
    document.addEventListener('selectionchange', this.onSelection);
    this.update();
  }

  detach() {
    const { field } = this;
    if (!field) return;
    window.clearTimeout(this.timer);
    field.classList.remove('kb-field');
    field.removeEventListener('input', this.update);
    field.removeEventListener('scroll', this.update);
    document.removeEventListener('selectionchange', this.onSelection);
    this.bar.remove();
    this.copy.remove();
    this.bar.hidden = true;
    this.placed = '';
    this.field = null;
  }

  /* Everything that decides where the bar stands in its field: the text,
     the caret's place in it, how far the field has scrolled, its size. */
  state() {
    const { field } = this;
    let at = '';
    try {
      at = `${field.selectionStart},${field.selectionEnd}`;
    } catch {
      at = '';
    }
    return `${at}/${field.scrollLeft},${field.scrollTop}/${field.offsetWidth}x${field.offsetHeight}/${field.value}`;
  }

  /* Where the caret is, in the field's own box. Null with text selected. */
  measure() {
    const { field } = this;
    let start;
    let end;
    try {
      start = field.selectionStart;
      end = field.selectionEnd;
    } catch {
      return null;
    }
    if (typeof start !== 'number' || start !== end) return null;
    return this.locate(start);
  }

  /* Where a place in the field's text is, in the field's own box: how far
     in from its border box's corner that place's left edge and its baseline
     are, and the size of the type. The correction's bubble asks this too
     (js/keyboard/bubble.js), for where a word begins. */
  locate(start) {
    const { field, copy, mark } = this;
    const style = getComputedStyle(field);
    for (const name of COPIED) copy.style[name] = style[name];
    const lines = field instanceof HTMLTextAreaElement;
    copy.style.whiteSpace = lines ? 'pre-wrap' : 'pre';
    copy.style.overflowWrap = lines ? 'break-word' : 'normal';
    copy.textContent = field.value.slice(0, start);
    copy.appendChild(mark);
    /* What follows the caret decides where a word wraps, and how centred
       text is centred. */
    const rest = field.value.slice(start);
    if (rest) copy.appendChild(document.createTextNode(rest));

    /* The copy's own corner, against its mark. */
    const box = copy.getBoundingClientRect();
    const at = mark.getBoundingClientRect();
    const scale = box.width / copy.offsetWidth || 1;
    let x = (at.left - box.left) / scale;
    let y = (at.top - box.top) / scale;

    if (lines) {
      y -= field.scrollTop;
    } else {
      /* A one-line field centres its line in its height; the copy, a
         block, starts it at the top. */
      const pad = px(style.paddingTop) + px(style.paddingBottom) + px(style.borderTopWidth) + px(style.borderBottomWidth);
      y += ((field.offsetHeight - pad) - (copy.offsetHeight - pad)) / 2;
    }
    x -= field.scrollLeft;
    copy.textContent = '';
    return { x, y, size: px(style.fontSize) || 16 };
  }

  /* Where a box placed by `left: 0; top: 0` beside the field must be moved
     to stand at a place in the field's own box. Found by asking, with the
     box at rest there, so nothing has to be known about which ancestor it
     is placed against; and in the field's own scale, so an app caught
     mid-zoom is measured right. */
  offsetFor(box) {
    const { field } = this;
    const was = box.style.transform;
    box.style.transform = 'none';
    const origin = box.getBoundingClientRect();
    box.style.transform = was;
    const frame = field.getBoundingClientRect();
    const scale = frame.width / field.offsetWidth || 1;
    return { x: (frame.left - origin.left) / scale, y: (frame.top - origin.top) / scale };
  }

  update() {
    const { field, bar } = this;
    if (!field) return;
    this.placed = '';
    if (!field.isConnected || document.activeElement !== field) {
      bar.hidden = true;
      return;
    }
    const at = this.measure();
    if (!at) {
      bar.hidden = true;
      return;
    }
    const tall = at.size * TALL;
    bar.style.height = `${tall}px`;
    bar.hidden = false;

    const from = this.offsetFor(bar);
    bar.style.transform = `translate3d(${from.x + at.x}px, ${from.y + at.y + at.size * UNDER - tall}px, 0)`;
    this.placed = this.state();

    /* Typing holds it lit; left alone, it blinks. A timer, not a frame:
       frames do not come in a throttled pane. */
    bar.classList.remove('is-blinking');
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => bar.classList.add('is-blinking'), 40);
  }
}
