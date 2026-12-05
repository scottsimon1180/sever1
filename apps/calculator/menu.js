/* UIMenuController's bar, as the Calculator raises it from a long press on
 * the display: Copy, and Paste when the pasteboard holds something.
 *
 * UIKit's own pieces (images/uikit/callout-*): a rounded cap at each end of
 * a stretched middle, 38pt tall, and the arrow on its top edge, each with a
 * held blue. The display is at the top of the screen, so the bar hangs
 * below it and points up at the number, its arrow's tip on the display's
 * bottom edge. The arrow's base covers the bar's top 2pt, outline and all.
 * Its 14pt bold type, the item padding and the divider are judgements, as
 * is the fade: no capture of this menu has been measured.
 */

import { reducedMotion } from '../../js/motion.js';

const ARROW = { w: 24, tip: 1, overlap: 2 };   // pt
const MARGIN = 5;                               // pt from the screen's edges
const FADE = 150;                               // ms

export class Menu {
  /* hooks: { onCopy(), onPaste(), onClose() } */
  constructor(root, hooks) {
    this.root = root;
    this.hooks = hooks;
    this.el = document.createElement('div');
    this.el.className = 'calc-menu';
    this.el.hidden = true;
    this.el.setAttribute('role', 'menu');
    this.el.innerHTML = `
      <span class="calc-menu__arrow"></span>
      <div class="calc-menu__bar">
        <button class="calc-menu__item" type="button" role="menuitem" data-action="copy">Copy</button>
        <button class="calc-menu__item" type="button" role="menuitem" data-action="paste">Paste</button>
      </div>`;
    root.appendChild(this.el);
    this.arrow = this.el.querySelector('.calc-menu__arrow');
    this.bar = this.el.querySelector('.calc-menu__bar');
    this.paste = this.el.querySelector('[data-action="paste"]');
    this.held = null;   // { id, item }

    this.el.addEventListener('pointerdown', (event) => {
      const item = event.target.closest('.calc-menu__item');
      if (!item) return;
      event.preventDefault();
      this.held = { id: event.pointerId, item };
      this.hold(item);
      try {
        item.setPointerCapture(event.pointerId);
      } catch {
        /* A synthetic event has no pointer to capture. */
      }
    });
    this.el.addEventListener('pointermove', (event) => {
      if (!this.held || event.pointerId !== this.held.id) return;
      this.hold(this.inside(this.held.item, event) ? this.held.item : null);
    });
    this.el.addEventListener('pointerup', (event) => {
      if (!this.held || event.pointerId !== this.held.id) return;
      const { item } = this.held;
      this.held = null;
      if (this.inside(item, event)) this.choose(item.dataset.action);
      else this.hold(null);
    });
    this.el.addEventListener('pointercancel', () => {
      this.held = null;
      this.hold(null);
    });
    /* A button chosen without a pointer: a screen reader, or the keyboard. */
    this.el.addEventListener('click', (event) => {
      const item = event.target.closest('.calc-menu__item');
      if (item && event.detail === 0) this.choose(item.dataset.action);
    });
  }

  get isOpen() {
    return !this.el.hidden;
  }

  contains(target) {
    return this.el.contains(target);
  }

  inside(el, event) {
    const box = el.getBoundingClientRect();
    return event.clientX >= box.left && event.clientX <= box.right
      && event.clientY >= box.top && event.clientY <= box.bottom;
  }

  hold(item) {
    for (const el of this.el.querySelectorAll('.calc-menu__item')) {
      el.classList.toggle('is-pressed', el === item);
    }
    this.arrow.classList.toggle('is-pressed', Boolean(item) && item === this.nearestToArrow);
  }

  choose(action) {
    this.close();
    if (action === 'copy') this.hooks.onCopy();
    if (action === 'paste') this.hooks.onPaste();
  }

  /* x, y: the point the arrow's tip touches, in the app's pixels; width: the
     app's. */
  open({ x, y, width, paste }) {
    const pt = parseFloat(getComputedStyle(this.root).getPropertyValue('--calc-s')) || 1;
    this.paste.hidden = !paste;
    const items = [...this.el.querySelectorAll('.calc-menu__item')].filter((el) => !el.hidden);
    items.forEach((item, i) => {
      item.classList.toggle('is-first', i === 0);
      item.classList.toggle('is-last', i === items.length - 1);
    });
    this.el.hidden = false;
    this.hold(null);

    const barW = this.bar.offsetWidth;
    const barTop = y - ARROW.tip * pt + (24 / 2 - ARROW.overlap) * pt;
    const left = Math.min(Math.max(x - barW / 2, MARGIN * pt), width - MARGIN * pt - barW);
    /* The arrow stays clear of the caps' rounding. */
    const inset = 12 * pt;
    const arrowLeft = Math.min(Math.max(x - (ARROW.w / 2) * pt, left + inset),
      left + barW - inset - ARROW.w * pt);
    this.bar.style.left = `${left}px`;
    this.bar.style.top = `${barTop}px`;
    this.arrow.style.left = `${arrowLeft}px`;
    this.arrow.style.top = `${barTop - (24 / 2 - ARROW.overlap) * pt}px`;

    /* The arrow lies on one item: it lights with that one. */
    const mid = arrowLeft + (ARROW.w / 2) * pt - left;
    let edge = 0;
    this.nearestToArrow = items.find((item) => {
      edge += item.offsetWidth;
      return mid < edge;
    }) || items[items.length - 1];

    if (!reducedMotion()) {
      this.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE, easing: 'ease-out' });
    }
  }

  close() {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.held = null;
    this.hooks.onClose();
  }
}
