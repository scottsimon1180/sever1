/* The slider in a well: iOS 6's "slide to unlock" and "slide to power off".
 *
 * Only the knob can be grabbed. It follows the finger 1:1, clamped to the
 * well; the label fades as it goes. Let go short of the end it slides home;
 * let go at the end, `release()` says so and the owner acts. The owner routes
 * the pointer events here: the lock screen and power-off each keep their own
 * listeners, so a slider never sees a touch that was not meant for it.
 */

import { UIKIT_EASE, clamp, settled, translation } from './motion.js';
import { wheelDelta } from './wheel.js';

/* Judgements, like the lock screen's: nothing on the device records them. */
const TIMING = {
  labelGone: 0.5,   // share of the travel by which the label has faded out
  snapBack: 300,    // ms: a knob let go short of the end slides home
  runToEnd: 220,    // ms: the knob's run to the end from the keyboard
  nudge: 140,       // ms: the knob's glide to where the mouse wheel put it
  wheelNotch: 0.28, // share of the travel one notch of a mouse wheel is worth
  wheelRest: 600,   // ms: a wheel left alone this long has let go of the knob
};

export class Slider {
  constructor({ well, knob, label }) {
    this.well = well;
    this.knob = knob;
    this.label = label;
    this.x = 0;
    this.anims = [];
    this.drag = null;
  }

  /* How far the knob can go: the well's inside, less the knob. */
  travel() {
    return Math.max(0, this.well.clientWidth - this.knob.offsetLeft * 2 - this.knob.offsetWidth);
  }

  set(x) {
    this.x = x;
    this.knob.style.setProperty('--knob-x', `${x}px`);
    const gone = this.travel() * TIMING.labelGone;
    this.label.style.opacity = gone ? String(clamp(1 - x / gone, 0, 1)) : '1';
  }

  reset() {
    window.clearTimeout(this.restTimer);
    this.cancel();
    this.drag = null;
    this.set(0);
  }

  cancel() {
    for (const a of this.anims) a.cancel();
    this.anims = [];
  }

  /* Catch a knob that is still sliding, where it is. */
  catch() {
    if (!this.anims.length) return this.x;
    const x = translation(this.knob).x;
    this.cancel();
    this.set(x);
    return x;
  }

  /* A knob let go short of the end slides home, and the label comes back
     with it. */
  snapBack() {
    const from = this.x;
    const fromOpacity = Number(this.label.style.opacity || 1);
    this.set(0);
    if (!from) return;
    this.anims = [
      this.knob.animate(
        [{ transform: `translate3d(${from}px, 0, 0)` }, { transform: 'translate3d(0px, 0, 0)' }],
        { duration: TIMING.snapBack, easing: UIKIT_EASE }),
      this.label.animate(
        [{ opacity: fromOpacity }, { opacity: 1 }],
        { duration: TIMING.snapBack, easing: UIKIT_EASE }),
    ];
  }

  /* The keyboard's way: the knob runs the rest of the way by itself. */
  runToEnd() {
    const from = this.catch();
    const travel = this.travel();
    this.set(travel);
    this.anims = [this.knob.animate(
      [{ transform: `translate3d(${from}px, 0, 0)` }, { transform: `translate3d(${travel}px, 0, 0)` }],
      { duration: TIMING.runToEnd, easing: UIKIT_EASE })];
    return settled(this.anims, TIMING.runToEnd);
  }

  /* The mouse wheel's way: the knob glides `dx` further along, or back, and
     the label fades with it. Says whether that brought it to the end. */
  nudge(dx) {
    /* Measured from where the knob was going, not from where a glide still
       in flight has got to, or quick notches would each count for less. */
    const aim = this.x;
    const from = this.catch();
    const fromOpacity = Number(this.label.style.opacity || 1);
    const travel = this.travel();
    const to = clamp(aim + dx, 0, travel);
    this.set(to);
    if (to !== from) {
      this.anims = [
        this.knob.animate(
          [{ transform: `translate3d(${from}px, 0, 0)` }, { transform: `translate3d(${to}px, 0, 0)` }],
          { duration: TIMING.nudge, easing: 'ease-out' }),
        this.label.animate(
          [{ opacity: fromOpacity }, { opacity: Number(this.label.style.opacity) }],
          { duration: TIMING.nudge, easing: 'ease-out' }),
      ];
    }
    return travel > 0 && to >= travel - 0.5;
  }

  /* A wheel event, handed on by the owner once it knows the slider is live.
     With the pointer over the well, down (or right) rolls the knob toward
     the end and up rolls it back -- or the other way round, as Settings has
     it (js/wheel.js) -- a notch a little over a quarter of the way; a trackpad's finer steps move it in proportion. A wheel has no
     letting go, so one left alone short of the end lets the knob slide
     home. null if the pointer was elsewhere; otherwise whether the knob is
     now on its way to the end, where `arrived()` says it has got there. */
  wheel(event) {
    if (event.ctrlKey || this.drag) return null;
    const well = this.well.getBoundingClientRect();
    if (event.clientX < well.left || event.clientX > well.right ||
        event.clientY < well.top || event.clientY > well.bottom) return null;
    event.preventDefault();

    /* A notch is 100px. */
    const notches = wheelDelta(event, 'sliders', 100) / 100;
    const travel = this.travel();
    if (!notches || !travel) return false;

    window.clearTimeout(this.restTimer);
    if (this.nudge(notches * TIMING.wheelNotch * travel)) return true;
    this.restTimer = window.setTimeout(() => {
      if (this.drag) return;
      this.catch();
      this.snapBack();
    }, TIMING.wheelRest);
    return false;
  }

  arrived() {
    return settled(this.anims, TIMING.nudge);
  }

  /* Pointer events, handed on by the owner. `grab` takes a pointerdown on
     the knob; `move` and `release` answer only that same pointer. */
  grab(event) {
    window.clearTimeout(this.restTimer);
    this.drag = { id: event.pointerId, startX: event.clientX, from: this.catch(), travel: this.travel() };
  }

  move(event) {
    const d = this.drag;
    if (!d || event.pointerId !== d.id) return false;
    this.set(clamp(d.from + event.clientX - d.startX, 0, d.travel));
    return true;
  }

  /* null if this was not the slider's pointer; otherwise whether the knob
     was let go at the end. Short of it, the knob is already on its way home. */
  release(event, cancelled = false) {
    const d = this.drag;
    if (!d || event.pointerId !== d.id) return null;
    this.drag = null;
    const atEnd = !cancelled && d.travel > 0 && this.x >= d.travel - 0.5;
    if (!atEnd) this.snapBack();
    return atEnd;
  }
}
