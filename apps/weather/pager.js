/* From one city to the next: a paging scroll view, sideways.
 *
 * The cards lie side by side on a strip a screen apart, and a finger slides
 * the strip. Let go, it settles on a page: the one it is nearest, or with a
 * flick the next one over, never more than one. Past either end it gives,
 * on UIScrollView's rubber band, and goes back. A finger that lands while
 * the strip is still gliding catches it where it is.
 *
 * The hourly band on a 4" card is pushed sideways too, and is not this: a
 * touch that lands in it is the band's own (it scrolls natively), and never
 * turns the page.
 *
 * A touch that goes nowhere is a tap, and is handed back to whoever made
 * the pager -- on a 3.5" card it opens the hourly list.
 */

import { reducedMotion } from '../../js/motion.js';

const SLOP = 8;          /* px before a touch is a drag, as everywhere */
const FLICK = 0.3;       /* px/ms that turns the page on its own; a judgement */
const SETTLE = 350;      /* ms a page takes to settle; UIScrollView's, near enough */
const EASE = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)';
/* UIScrollView's rubber band, UIKit's own constant (CLAUDE.md, Newsstand). */
const band = (travel, dim) => (1 - 1 / ((travel * 0.55) / dim + 1)) * dim;

export class Pager {
  /* el: the window the strip moves in.  strip: what moves.  hooks: {
       onPage(index)     the page nearest the middle changed
       onSettle(index)   it came to rest on a page
       onTap(event)      a touch that went nowhere
     } */
  constructor(el, strip, hooks) {
    this.el = el;
    this.strip = strip;
    this.hooks = hooks;
    this.count = 0;
    this.index = 0;       // the page it rests on, or is settling to
    this.near = 0;        // the page nearest the middle right now
    this.drag = null;
    this.timer = 0;
    this.gliding = false; // on its way to a page

    el.addEventListener('pointerdown', (event) => this.down(event));
    this.onMove = (event) => this.move(event);
    this.onUp = (event) => this.up(event, false);
    this.onCancel = (event) => this.up(event, true);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onCancel);
  }

  destroy() {
    window.clearTimeout(this.timer);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onCancel);
  }

  get width() {
    return this.el.clientWidth || 1;
  }

  /* How many pages there are, and which is showing; no animation. */
  setPages(count, index) {
    this.count = count;
    this.index = Math.max(0, Math.min(count - 1, index));
    this.near = this.index;
    this.put(-this.index * this.width, 0);
  }

  /* After a resize: the same page at the new width. */
  relayout() {
    this.put(-this.index * this.width, 0);
  }

  put(x, ms) {
    this.x = x;
    this.strip.style.transition = ms ? `transform ${ms}ms ${EASE}` : 'none';
    this.strip.style.transform = `translate3d(${x}px, 0, 0)`;
  }

  /* Where the strip is drawn at this instant, mid-glide or not. */
  drawn() {
    const matrix = getComputedStyle(this.strip).transform;
    const match = /matrix(3d)?\(([^)]+)\)/.exec(matrix || '');
    if (!match) return this.x;
    const values = match[2].split(',').map(Number);
    return match[1] ? values[12] : values[4];
  }

  /* Go to a page, as the page dots do when one side of them is tapped. */
  go(index, animate = true) {
    const to = Math.max(0, Math.min(this.count - 1, index));
    this.settle(to, animate && !reducedMotion() ? SETTLE : 0);
  }

  settle(index, ms) {
    window.clearTimeout(this.timer);
    this.index = index;
    this.put(-index * this.width, ms);
    this.gliding = ms > 0;
    this.notice();
    /* A timer, not transitionend: the strip may be out of sight, where
       nothing animates and nothing ends. Once it has run the strip is where
       it was sent, whatever has or has not been drawn. */
    this.timer = window.setTimeout(() => {
      this.gliding = false;
      this.put(this.x, 0);
      this.hooks.onSettle(this.index);
    }, ms);
  }

  notice() {
    const near = Math.max(0, Math.min(this.count - 1, Math.round(-this.x / this.width)));
    if (near === this.near) return;
    this.near = near;
    this.hooks.onPage(near);
  }

  down(event) {
    if (this.drag || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target && target.closest('.wx-band')) return;
    /* Catch a glide where it is. */
    const at = this.gliding ? this.drawn() : this.x;
    window.clearTimeout(this.timer);
    const gliding = Math.abs(at - (-this.index * this.width)) > 1;
    this.gliding = false;
    this.put(at, 0);
    this.drag = {
      id: event.pointerId, x0: event.clientX, y0: event.clientY, from: at,
      moved: gliding, sideways: gliding, target,
      trail: [{ t: performance.now(), x: event.clientX }],
    };
  }

  move(event) {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x0;
    const dy = event.clientY - drag.y0;
    if (!drag.sideways) {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      drag.moved = true;
      /* Up and down is not a page turn: the 3.5" card's list scrolls. */
      if (Math.abs(dy) > Math.abs(dx)) { this.drag = null; this.settle(this.index, 0); return; }
      drag.sideways = true;
    }
    const width = this.width;
    const min = -(this.count - 1) * width;
    let x = drag.from + (event.clientX - drag.x0);
    if (x > 0) x = band(x, width);
    else if (x < min) x = min - band(min - x, width);
    this.put(x, 0);
    this.notice();
    const now = performance.now();
    drag.trail.push({ t: now, x: event.clientX });
    while (drag.trail.length > 2 && now - drag.trail[0].t > 100) drag.trail.shift();
  }

  up(event, cancelled) {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.id) return;
    this.drag = null;
    if (!drag.moved) {
      this.settle(this.index, 0);
      if (!cancelled) this.hooks.onTap(event, drag.target);
      return;
    }
    const width = this.width;
    const first = drag.trail[0];
    const last = drag.trail[drag.trail.length - 1];
    const speed = last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0;
    const from = Math.round(-drag.from / width);
    let to = Math.round(-this.x / width);
    if (!cancelled && Math.abs(speed) > FLICK) to = from + (speed < 0 ? 1 : -1);
    to = Math.max(from - 1, Math.min(from + 1, to));
    to = Math.max(0, Math.min(this.count - 1, to));
    this.settle(to, reducedMotion() ? 0 : SETTLE);
  }
}

/* A desktop's mouse cannot push a scrolling thing sideways: let it drag the
   hourly band the way a finger does. A finger's own scrolling is the
   browser's, and this leaves it alone. */
export function dragToScroll(el) {
  let drag = null;
  el.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    drag = { id: event.pointerId, x0: event.clientX, left: el.scrollLeft };
    try { el.setPointerCapture(event.pointerId); } catch { /* ignore */ }
  });
  el.addEventListener('pointermove', (event) => {
    if (drag && event.pointerId === drag.id) el.scrollLeft = drag.left - (event.clientX - drag.x0);
  });
  const end = (event) => { if (drag && event.pointerId === drag.id) drag = null; };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
