/* Calculator: iOS 6's, portrait -- the only way the simulator is ever held,
 * so there is no scientific keypad.
 *
 * Drawn the way the app drew itself: the whole keypad is one picture, Apple's
 * basicKeypad, and a pressed key is its pressed face laid over it; the clear
 * key's AC and the white rings are laid over it too. The display is Apple's
 * slice under the number in the system face. Everything is placed in the
 * picture's own points (it is 320x371pt), scaled to the screen's width; a
 * taller screen than the 3.5" iPhone's gives its height to the display, as
 * the 4" iPhone did.
 *
 *   engine.js   the arithmetic and the display's text
 *   menu.js     Copy and Paste, UIMenuController's bar
 *
 * Touches: the keypad works like the keyboard -- the key under the finger
 * shows pressed, sliding carries the press to the next key, and the key it
 * lifts from is the one typed. A second finger landing types the first's
 * key at once, so two thumbs can go fast. The display takes a long press
 * (Copy and Paste) and a sideways swipe, which takes back the last digit --
 * the binary's displaySwiped.
 */

import { Calculator, copyText, displayText, parsePasted } from './engine.js';
import { Menu } from './menu.js';

const IMG = 'images/calculator';

/* The keypad picture is 640x742px at 2x. Each key's face, measured off it:
   128x78px, 156px apart across and 122px down, the first 22px in and 26px
   down; 0 is two keys wide and = two keys tall. In points. */
const face = (col, row, w = 64, h = 39) => ({ x: 11 + 78 * col, y: 13 + 61 * row, w, h });

const KEYS = [
  ['mc', 'memory clear', face(0, 0)],
  ['mplus', 'memory plus', face(1, 0)],
  ['mminus', 'memory minus', face(2, 0)],
  ['mr', 'memory recall', face(3, 0)],
  ['clear', 'clear', face(0, 1)],
  ['negate', 'plus minus', face(1, 1)],
  ['divide', 'divide', face(2, 1)],
  ['multiply', 'multiply', face(3, 1)],
  ['7', '7', face(0, 2)], ['8', '8', face(1, 2)], ['9', '9', face(2, 2)],
  ['subtract', 'minus', face(3, 2)],
  ['4', '4', face(0, 3)], ['5', '5', face(1, 3)], ['6', '6', face(2, 3)],
  ['add', 'plus', face(3, 3)],
  ['1', '1', face(0, 4)], ['2', '2', face(1, 4)], ['3', '3', face(2, 4)],
  ['equals', 'equals', face(3, 4, 64, 100)],
  ['0', '0', face(0, 5, 142, 39)],
  ['decimal', 'point', face(2, 5)],
];
const KEY = new Map(KEYS.map(([id, label, rect]) => [id, { id, label, rect }]));

const KEYPAD = { w: 320, h: 371 };
const BASE_H = 460;         // the 3.5" iPhone's screen under its status bar

/* The number, measured off the owner's iPod: 76pt of the system face, its
   baseline 70pt into the 89pt display -- 19pt above the display's bottom
   edge, where it stays on a taller one -- and its last advance ending 10.4pt
   from the right edge. Too long for the width, it shrinks on that baseline
   (sizeWithFont:minFontSize:actualFontSize:forWidth:). */
const TEXT = { size: 76, fromBottom: 19, inset: 10.4 };
const FONT = '"iOS6 Helvetica NeueUI", "Helvetica Neue", Helvetica, Arial, sans-serif';

/* Judgements: nothing on the device records them. */
const TIMING = {
  flash: 70,          // ms: the least a pressed face shows, so a quick tap is seen
  longPress: 500,     // ms: UILongPressGestureRecognizer's default
};
const SWIPE = { min: 24, ratio: 1.5 };   // pt sideways, and how much more than down

/* The pasteboard: what Copy last put there. It outlives the app, as the
   system's did; the page's own clipboard is written as well, but a web page
   cannot read it back without asking. */
let pasteboard = null;

let app = null;

class CalculatorApp {
  constructor(root, ctx) {
    this.root = root;
    this.ctx = ctx;
    this.calc = new Calculator();
    this.scale = 1;
    this.pointer = null;     // { id, key } -- the finger on the keypad
    this.flashTimer = 0;
    this.displayTouch = null;

    root.innerHTML = `
      <div class="calc-display">
        <svg class="calc-display__text" aria-hidden="true"><text text-anchor="end"></text></svg>
        <span class="calc-hidden" aria-live="polite"></span>
      </div>
      <div class="calc-keypad">
        ${KEYS.map(([id, label, r]) => `
          <button class="calc-key" type="button" data-key="${id}" aria-label="${label}"
            style="--x:${r.x};--y:${r.y};--w:${r.w};--h:${r.h}">${id === 'clear' ? '<span class="calc-key__ac"></span>' : ''}<span class="calc-key__down" style="background-image:url('${IMG}/pressed/${id}.png')"></span></button>`).join('')}
        <span class="calc-ring calc-ring--memory" hidden></span>
        <span class="calc-ring calc-ring--operator" hidden></span>
      </div>`;
    this.display = root.querySelector('.calc-display');
    this.svg = root.querySelector('.calc-display__text');
    this.text = this.svg.querySelector('text');
    this.spoken = root.querySelector('.calc-hidden');
    this.keypad = root.querySelector('.calc-keypad');
    this.buttons = new Map([...root.querySelectorAll('.calc-key')].map((b) => [b.dataset.key, b]));
    this.ac = root.querySelector('.calc-key__ac');
    this.opRing = root.querySelector('.calc-ring--operator');
    this.memRing = root.querySelector('.calc-ring--memory');
    this.menu = new Menu(root, {
      onCopy: () => this.copy(),
      onPaste: () => this.paste(),
      onClose: () => this.display.classList.remove('is-selected'),
    });
    this.measure = document.createElement('canvas').getContext('2d');

    this.bind();
    this.relayout();
    this.render();
  }

  /* Input ------------------------------------------------------------------ */

  bind() {
    const { root } = this;
    this.onDown = (event) => this.pointerDown(event);
    this.onMove = (event) => this.pointerMove(event);
    this.onUp = (event) => this.pointerUp(event, true);
    this.onCancel = (event) => this.pointerUp(event, false);
    root.addEventListener('pointerdown', this.onDown);
    root.addEventListener('pointermove', this.onMove);
    root.addEventListener('pointerup', this.onUp);
    root.addEventListener('pointercancel', this.onCancel);
    root.addEventListener('lostpointercapture', this.onCancel);
    root.addEventListener('contextmenu', (event) => event.preventDefault());

    /* A button activated without a pointer -- a screen reader, or Space on
       a focused key -- arrives as a click with no detail. */
    this.keypad.addEventListener('click', (event) => {
      const button = event.target.closest('.calc-key');
      if (button && event.detail === 0) this.type(this.resolve(button.dataset.key));
    });

    this.onKey = (event) => this.keyDown(event);
    this.onResize = () => {
      this.relayout();
      this.render();
    };
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('resize', this.onResize);
  }

  pointerDown(event) {
    if (event.button > 0) return;
    if (this.menu.contains(event.target)) return;   // the menu handles its own
    if (this.menu.isOpen) this.menu.close();

    if (this.display.contains(event.target)) {
      this.displayDown(event);
      return;
    }
    const key = this.keyAt(event);
    if (!key) return;
    event.preventDefault();
    /* Another finger comes down: the one already down has typed its key. */
    if (this.pointer) this.release(true);
    this.pointer = { id: event.pointerId, key };
    try {
      this.root.setPointerCapture(event.pointerId);
    } catch {
      /* A synthetic event has no pointer to capture. */
    }
    this.showPressed(key);
  }

  pointerMove(event) {
    if (this.displayTouch && event.pointerId === this.displayTouch.id) {
      this.displayMove(event);
      return;
    }
    if (!this.pointer || event.pointerId !== this.pointer.id) return;
    const key = this.keyAt(event);
    if (key !== this.pointer.key) {
      this.pointer.key = key;
      this.showPressed(key);
    }
  }

  pointerUp(event, typed) {
    if (this.displayTouch && event.pointerId === this.displayTouch.id) {
      this.displayUp();
      return;
    }
    if (!this.pointer || event.pointerId !== this.pointer.id) return;
    this.release(typed);
  }

  release(typed) {
    const { key } = this.pointer;
    this.pointer = null;
    this.flashOff();
    if (typed && key) this.type(this.resolve(key));
  }

  /* The key whose face is nearest the point, if the point is on the keypad.
     Nearest rather than under, so the leather between keys belongs to one;
     the gaps are 14pt across and 22pt down. */
  keyAt(event) {
    const box = this.keypad.getBoundingClientRect();
    if (!box.width) return null;
    const x = ((event.clientX - box.left) / box.width) * KEYPAD.w;
    const y = ((event.clientY - box.top) / box.height) * KEYPAD.h;
    if (x < 0 || y < 0 || x > KEYPAD.w || y > KEYPAD.h) return null;
    let best = null;
    let bestDistance = Infinity;
    for (const { id, rect } of KEY.values()) {
      const dx = Math.max(rect.x - x, 0, x - rect.x - rect.w);
      const dy = Math.max(rect.y - y, 0, y - rect.y - rect.h);
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = id;
      }
    }
    return best;
  }

  /* The clear key is C or AC by what there is to clear. */
  resolve(key) {
    if (key !== 'clear') return key;
    return this.calc.clearLabel === 'C' ? 'clear' : 'allclear';
  }

  showPressed(key) {
    window.clearTimeout(this.flashTimer);
    this.flashTimer = 0;
    for (const [id, button] of this.buttons) {
      button.classList.toggle('is-pressed', id === key);
    }
    this.pressedAt = performance.now();
  }

  /* The pressed face goes when the finger lifts, but not before it has been
     seen: a tap quicker than a frame would otherwise show nothing. */
  flashOff() {
    const left = TIMING.flash - (performance.now() - (this.pressedAt || 0));
    const off = () => {
      this.flashTimer = 0;
      for (const button of this.buttons.values()) button.classList.remove('is-pressed');
    };
    window.clearTimeout(this.flashTimer);
    if (left > 0) this.flashTimer = window.setTimeout(off, left);
    else off();
  }

  type(key) {
    if (!key) return;
    if (this.menu.isOpen) this.menu.close();
    this.calc.press(key);
    this.render();
  }

  /* A keyboard, on a desktop. The keys the Calculator has, and Backspace for
     the display's swipe. Escape is the Home button's (js/app-host.js). */
  keyDown(event) {
    if (event.defaultPrevented || event.altKey) return;
    if (this.ctx.blocked && this.ctx.blocked()) return;
    if (event.target instanceof HTMLInputElement) return;
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.key.toLowerCase() === 'c') {
      this.copy();
      event.preventDefault();
      return;
    }
    if (mod && event.key.toLowerCase() === 'v') {
      this.paste();
      event.preventDefault();
      return;
    }
    if (mod) return;
    const map = {
      '+': 'add', '-': 'subtract', '*': 'multiply', x: 'multiply', X: 'multiply',
      '/': 'divide', '=': 'equals', Enter: 'equals', '.': 'decimal', ',': 'decimal',
      c: 'clear', C: 'clear', Delete: 'clear', Clear: 'clear',
    };
    if (event.key === 'Backspace') {
      if (this.calc.backspace()) this.render();
      event.preventDefault();
      return;
    }
    const key = /^[0-9]$/.test(event.key) ? event.key : map[event.key];
    if (!key) return;
    event.preventDefault();
    if (event.repeat) return;
    this.showPressed(key);
    this.flashOff();
    this.type(this.resolve(key));
  }

  /* The display: a long press brings up the menu, a swipe deletes. */
  displayDown(event) {
    event.preventDefault();
    this.displayTouch = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      swiped: false,
      timer: window.setTimeout(() => this.openMenu(), TIMING.longPress),
    };
    try {
      this.root.setPointerCapture(event.pointerId);
    } catch {
      /* A synthetic event has no pointer to capture. */
    }
  }

  displayMove(event) {
    const touch = this.displayTouch;
    const dx = event.clientX - touch.x;
    const dy = event.clientY - touch.y;
    if (Math.hypot(dx, dy) > 10 * this.scale) window.clearTimeout(touch.timer);
    if (!touch.swiped && Math.abs(dx) >= SWIPE.min * this.scale
      && Math.abs(dx) >= SWIPE.ratio * Math.abs(dy)) {
      touch.swiped = true;
      if (this.calc.backspace()) this.render();
    }
  }

  displayUp() {
    window.clearTimeout(this.displayTouch.timer);
    this.displayTouch = null;
  }

  openMenu() {
    if (!this.displayTouch) return;
    window.clearTimeout(this.displayTouch.timer);
    this.display.classList.add('is-selected');
    /* The arrow points at the number: the middle of its ink, the display's
       bottom edge. */
    const box = this.root.getBoundingClientRect();
    const textBox = this.svg.querySelector('text').getBoundingClientRect();
    const displayBox = this.display.getBoundingClientRect();
    const x = textBox.width ? textBox.left + textBox.width / 2 - box.left : box.width / 2;
    this.menu.open({
      x,
      y: displayBox.bottom - box.top,
      width: box.width,
      paste: pasteboard !== null,
    });
  }

  copy() {
    const text = copyText(this.calc);
    pasteboard = text;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
  }

  paste() {
    const x = parsePasted(pasteboard);
    if (x === null) return;
    this.calc.recall(x);
    this.render();
  }

  /* Drawing ---------------------------------------------------------------- */

  /* One point is the screen's width over 320, unless the screen is so short
     for its width that the keypad and the 3.5" iPhone's display would not
     fit; the keypad sits on the bottom edge, the display takes the rest. */
  relayout() {
    const w = this.root.clientWidth;
    const h = this.root.clientHeight;
    if (!w || !h) return;
    this.scale = Math.min(w / KEYPAD.w, h / BASE_H);
    this.root.style.setProperty('--calc-s', String(this.scale));
    const displayH = h - KEYPAD.h * this.scale;
    this.root.style.setProperty('--display-h', `${displayH}px`);
    this.widthPt = w / this.scale;
    this.heightPt = displayH / this.scale;
    this.svg.setAttribute('viewBox', `0 0 ${this.widthPt} ${this.heightPt}`);
    this.text.setAttribute('x', String(this.widthPt - TEXT.inset));
    this.text.setAttribute('y', String(this.heightPt - TEXT.fromBottom));
  }

  render() {
    const { calc } = this;
    const text = displayText(calc);
    this.text.textContent = text;
    this.spoken.textContent = text;
    this.measure.font = `${TEXT.size}px ${FONT}`;
    if ('fontKerning' in this.measure) this.measure.fontKerning = 'none';
    const width = this.measure.measureText(text).width;
    const room = (this.widthPt || KEYPAD.w) - 2 * TEXT.inset;
    const size = width > room ? (TEXT.size * room) / width : TEXT.size;
    this.text.setAttribute('font-size', size.toFixed(3));

    const label = calc.clearLabel;
    if (label !== this.label) {
      this.label = label;
      const clear = this.buttons.get('clear');
      this.ac.hidden = label !== 'AC';
      clear.setAttribute('aria-label', label === 'AC' ? 'all clear' : 'clear');
      clear.querySelector('.calc-key__down').style.backgroundImage =
        `url('${IMG}/pressed/${label === 'AC' ? 'allclear' : 'clear'}.png')`;
    }

    this.ring(this.opRing, calc.ringedOperator);
    this.ring(this.memRing, calc.hasMemory ? 'mr' : null);
  }

  /* The ring is 74x51pt; its hole takes the face 10pt in and 14pt down. */
  ring(el, key) {
    el.hidden = !key;
    if (!key) return;
    const { rect } = KEY.get(key);
    el.style.setProperty('--x', String(rect.x - 5));
    el.style.setProperty('--y', String(rect.y - 7));
  }

  /* Gone to the background (js/app-host.js keeps the app alive there, the
     number in its display and all): nothing is left held down, and the menu
     goes, as UIKit's did when its app resigned. */
  suspend() {
    if (this.pointer) this.release(false);
    if (this.displayTouch) this.displayUp();
    if (this.menu.isOpen) this.menu.close();
  }

  destroy() {
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('resize', this.onResize);
    window.clearTimeout(this.flashTimer);
    if (this.displayTouch) window.clearTimeout(this.displayTouch.timer);
    this.menu.close();
  }
}

/* Loaded before the zoom so the keypad arrives whole, and every pressed face
   so the first press of each shows at once. */
const PICTURES = [
  `${IMG}/keypad.png`, `${IMG}/display.png`, `${IMG}/display-selected.png`,
  `${IMG}/ring.png`, `${IMG}/ac.png`,
  ...[...KEY.keys(), 'allclear'].map((id) => `${IMG}/pressed/${id}.png`),
  'images/uikit/callout-left.png', 'images/uikit/callout-middle.png',
  'images/uikit/callout-right.png', 'images/uikit/callout-arrow-up.png',
  'images/uikit/callout-left-hi.png', 'images/uikit/callout-middle-hi.png',
  'images/uikit/callout-right-hi.png', 'images/uikit/callout-arrow-up-hi.png',
];

function preload(src) {
  const img = new Image();
  img.src = src;
  return img.decode ? img.decode().catch(() => {}) : Promise.resolve();
}

export default {
  /* Info.plist: UIStatusBarStyleOpaqueBlack. */
  statusBar: '#000',

  mount(root, ctx) {
    app = new CalculatorApp(root, ctx);
    /* Hold the zoom until the keypad and the face can be drawn, but not for
       long; then measure again, now that the face has loaded. */
    const fonts = document.fonts && document.fonts.load
      ? document.fonts.load(`${TEXT.size}px "iOS6 Helvetica NeueUI"`).catch(() => {})
      : null;
    const ready = Promise.all([preload(PICTURES[0]), preload(PICTURES[1]), fonts]);
    PICTURES.slice(2).forEach(preload);
    return Promise.race([ready, new Promise((resolve) => window.setTimeout(resolve, 300))])
      .then(() => {
        if (app) app.render();
      });
  },

  suspend() {
    if (app) app.suspend();
  },

  unmount() {
    if (app) app.destroy();
    app = null;
  },
};
