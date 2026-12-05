/* AssistiveTouch's floating button, standing in for the Home button.
 *
 * The simulator has no hardware to press, so while an app is open iOS 6's
 * own accessibility button floats over it, as the Lock app stands in for the
 * Sleep button. A tap goes Home. A drag carries it anywhere; let go, it
 * sticks to the nearest screen edge, and stays there between launches.
 * Left alone it fades to half strength, and a touch brings it back.
 *
 * It handles its own touches: it lies outside the SpringBoard, where
 * js/input.js never sees them.
 */

import { clamp, scaleOf } from './motion.js';
import { loadNubbit, saveNubbit } from './storage.js';

const SIZE = 61;     /* pt: MenuSquareNubbit's canvas, the 54pt square and its shadow */
const SLOP = 8;      /* px before a touch is a drag, as in js/input.js */
/* Judgements: the device records neither. */
const IDLE = 4000;   /* ms untouched before it fades */
const SNAP = 250;    /* ms to slide onto the edge when let go */

const DEFAULT_SPOT = { edge: 'right', along: 0.5 };
/* Calculator uses the whole lower screen for keys; keep Home above them,
   on the side away from its right-aligned number. */
const CALCULATOR_SPOT = { edge: 'left', along: 0 };

export class AssistiveTouch {
  constructor(el, device, { onTap }) {
    this.el = el;
    this.device = device;
    this.onTap = onTap;
    this.userSpot = loadNubbit();
    this.spot = this.userSpot || DEFAULT_SPOT;
    this.touch = null;
    this.idleTimer = 0;
    this.snapAnim = null;
    this.floor = 0;   // px of the screen's foot the keyboard covers

    el.addEventListener('pointerdown', (event) => this.down(event));
    el.addEventListener('pointermove', (event) => this.move(event));
    el.addEventListener('pointerup', (event) => this.up(event));
    el.addEventListener('pointercancel', () => this.cancel());
    el.addEventListener('click', (event) => {
      /* Keyboard activation; a pointer's tap is handled on pointerup. */
      if (event.detail === 0) this.onTap();
    });
  }

  show(appId) {
    this.spot = this.userSpot || (appId === 'calculator' ? CALCULATOR_SPOT : DEFAULT_SPOT);
    this.place();
    this.el.hidden = false;
    this.wake();
  }

  hide() {
    this.cancel();
    window.clearTimeout(this.idleTimer);
    this.el.hidden = true;
  }

  /* Back onto its edge after the screen changes size. */
  relayout() {
    if (!this.el.hidden && !this.touch) this.place();
  }

  /* Full strength now, and fading again once it has been left alone. */
  wake() {
    window.clearTimeout(this.idleTimer);
    this.el.classList.remove('is-idle');
    this.idleTimer = window.setTimeout(() => this.el.classList.add('is-idle'), IDLE);
  }

  bounds() {
    const size = SIZE * scaleOf(this.device);
    const top = parseFloat(this.device.style.getPropertyValue('--status-band')) || 0;
    return {
      size,
      minY: top,
      maxX: Math.max(0, this.device.clientWidth - size),
      maxY: Math.max(top, this.device.clientHeight - size),
    };
  }

  pointFor(spot) {
    const { minY, maxX, maxY } = this.bounds();
    const y = (wanted) => Math.min(wanted, this.clear());
    switch (spot.edge) {
      case 'left': return { x: 0, y: y(minY + spot.along * (maxY - minY)) };
      case 'right': return { x: maxX, y: y(minY + spot.along * (maxY - minY)) };
      case 'top': return { x: spot.along * maxX, y: minY };
      default: return { x: spot.along * maxX, y: y(maxY) };
    }
  }

  /* The lowest it may stand: clear of the keyboard, while that is up. */
  clear() {
    const { minY, maxY } = this.bounds();
    return Math.max(minY, maxY - this.floor);
  }

  /* The keyboard has risen over the screen's foot, or gone (js/keyboard.js).
     iOS 6's button rode up out of its way and went back after; it moves in
     the keyboard's own quarter of a second. */
  clearOf(px) {
    if (px === this.floor) return;
    this.floor = px;
    if (this.el.hidden || this.touch) return;
    const from = this.el.style.transform;
    this.place();
    if (from === this.el.style.transform) return;
    if (this.snapAnim) this.snapAnim.cancel();
    this.snapAnim = this.el.animate(
      [{ transform: from }, { transform: this.el.style.transform }],
      { duration: 250, easing: 'ease-in-out' });
  }

  /* The edge nearest where it was let go, and how far along it. */
  spotFor(x, y) {
    const { minY, maxX, maxY } = this.bounds();
    const gaps = { left: x, right: maxX - x, top: y - minY, bottom: maxY - y };
    const edge = Object.keys(gaps).reduce((a, b) => (gaps[b] < gaps[a] ? b : a));
    const along = edge === 'left' || edge === 'right'
      ? (maxY > minY ? (y - minY) / (maxY - minY) : 0)
      : (maxX > 0 ? x / maxX : 0);
    return { edge, along: clamp(along, 0, 1) };
  }

  moveTo(x, y) {
    this.at = { x, y };
    this.el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }

  place() {
    const { x, y } = this.pointFor(this.spot);
    this.moveTo(x, y);
  }

  down(event) {
    if (this.touch || (event.pointerType === 'mouse' && event.button !== 0)) return;
    if (this.snapAnim) this.snapAnim.cancel();
    /* So a finger that outruns the button still drags it. Throws for a
       pointer the browser no longer counts as down. */
    try {
      this.el.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    this.touch = {
      id: event.pointerId,
      x0: event.clientX,
      y0: event.clientY,
      from: { ...this.at },
      dragging: false,
    };
    window.clearTimeout(this.idleTimer);
    this.el.classList.remove('is-idle');
    this.el.classList.add('is-pressed');
  }

  move(event) {
    const touch = this.touch;
    if (!touch || event.pointerId !== touch.id) return;
    const dx = event.clientX - touch.x0;
    const dy = event.clientY - touch.y0;
    if (!touch.dragging) {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      touch.dragging = true;
      this.el.classList.remove('is-pressed');
    }
    const { minY, maxX } = this.bounds();
    this.moveTo(clamp(touch.from.x + dx, 0, maxX), clamp(touch.from.y + dy, minY, this.clear()));
  }

  up(event) {
    const touch = this.touch;
    if (!touch || event.pointerId !== touch.id) return;
    this.touch = null;
    this.el.classList.remove('is-pressed');
    this.wake();
    if (!touch.dragging) {
      this.onTap();
      return;
    }
    this.spot = this.spotFor(this.at.x, this.at.y);
    this.userSpot = this.spot;
    saveNubbit(this.spot);
    const from = this.el.style.transform;
    this.place();
    this.snapAnim = this.el.animate(
      [{ transform: from }, { transform: this.el.style.transform }],
      { duration: SNAP, easing: 'ease-out' });
  }

  cancel() {
    if (!this.touch) return;
    this.touch = null;
    this.el.classList.remove('is-pressed');
    this.place();
  }
}
