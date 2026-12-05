/* Paging.
 *
 * Position 0 is Spotlight; 1..n are the Home screen pages. The whole track —
 * Spotlight and the icon canvas together — moves as one, so swiping right
 * from the first page pulls Spotlight in from the left the way iOS 6 does.
 *
 * A settle is a CSS transition, so it runs on the compositor however busy the
 * page is. Like UIScrollView it can be caught: a finger that lands while the
 * track is still gliding stops it where it is, instead of letting it jump to
 * where it was going.
 */

const RESISTANCE = 0.34;
const FLICK = 0.32;      /* px per ms */

/* A settle from rest: the old fixed curve, shortened for a short trip. */
const SETTLE = 360;      /* ms, a whole page */
const SETTLE_MIN = 200;
const SETTLE_CURVE = 'cubic-bezier(0.32, 0.72, 0.24, 1)';  /* = --spring */
/* A settle from a flick leaves at the finger's own speed and slows to a stop:
   about 2.5 times as long as the finger would have taken at that speed. */
const GLIDE = 2.5;
const GLIDE_MAX = 420;
const MOVING = 0.05;     /* px per ms: slower than this is at rest */
/* The lean at an end the mouse wheel cannot go past: how far, in pages, and
   how long on the way out. Judgements. */
const BUMP = 0.07;
const BUMP_OUT = 130;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round3 = (value) => Math.round(value * 1000) / 1000;

export class Paging {
  constructor(refs, hooks = {}) {
    this.refs = refs;
    this.hooks = hooks;
    this.pages = 1;
    this.position = 1;
    this.dragStart = 1;
    this.dragging = false;
    /* The page width, read once per drag rather than on every move. */
    this.width = 0;
    /* When the settle in flight ends; 0 when the track is at rest. */
    this.settleUntil = 0;
  }

  get max() {
    return this.pages;
  }

  get index() {
    return Math.round(this.position);
  }

  pageWidth() {
    return this.dragging && this.width ? this.width : this.refs.springboard.clientWidth;
  }

  /* A page can appear or go away under the screen -- a spare one while an
     icon is being dragged, an emptied one when it lands. Only a position
     that no longer exists moves, and it slides back rather than jumping, so
     a page flip already in flight is left to finish. */
  setPages(count, animate = false) {
    this.pages = Math.max(1, count);
    if (this.refs.dots.children.length !== this.pages + 1) this.buildDots();
    else this.paintDots();
    const target = clamp(this.position, 0, this.max);
    if (target !== this.position) this.goTo(target, animate);
  }

  /* The magnifier is SpringBoard's own image, drawn by css/springboard.css. */
  buildDots() {
    this.refs.dots.innerHTML =
      '<span class="dot dot--spotlight"></span>' +
      Array.from({ length: this.pages }, () => '<span class="dot"></span>').join('');
    this.painted = null;
    this.paintDots();
  }

  paintDots() {
    const current = this.index;
    if (current === this.painted && this.refs.dots.children.length === this.pages + 1) return;
    this.painted = current;
    Array.from(this.refs.dots.children).forEach((dot, i) => {
      dot.classList.toggle('is-current', i === current);
    });
  }

  /* `motion` is { duration, curve }; none means move at once. */
  apply(motion = null) {
    const track = this.refs.track;
    if (motion) {
      track.style.transition = `transform ${motion.duration}ms ${motion.curve}`;
      this.settleUntil = performance.now() + motion.duration;
    } else {
      track.style.transition = 'none';
      this.settleUntil = 0;
    }
    track.style.transform = `translate3d(${-this.position * this.pageWidth()}px, 0, 0)`;
    const spotlight = this.position < 0.5;
    if (spotlight !== this.spotlight) {
      this.spotlight = spotlight;
      this.refs.device.classList.toggle('is-spotlight', spotlight);
    }
    this.paintDots();
  }

  /* How to get from here to `target`. `velocity` is the finger's, in px per
     ms, positive to the right -- which moves the track toward page 0. */
  motion(target, velocity = 0) {
    const width = this.pageWidth();
    const distance = Math.abs(target - this.position) * width;
    if (distance < 0.5) return null;
    const toward = Math.sign(target - this.position) * -velocity;

    if (toward < MOVING) {
      const duration = clamp(SETTLE * Math.sqrt(distance / width), SETTLE_MIN, SETTLE);
      return { duration: Math.round(duration), curve: SETTLE_CURVE };
    }

    /* An ease-out whose opening slope is the finger's speed, so the glide
       takes over from the finger without a lurch either way. */
    const duration = clamp((GLIDE * distance) / toward, SETTLE_MIN, GLIDE_MAX);
    const x1 = 0.2;
    const y1 = clamp((x1 * toward * duration) / distance, x1, 1);
    return { duration: Math.round(duration), curve: `cubic-bezier(${x1}, ${round3(y1)}, 0.3, 1)` };
  }

  goTo(position, animate = true, velocity = 0) {
    const settled = clamp(Math.round(position), 0, this.max);
    const changed = settled !== this.index;
    const motion = animate ? this.motion(settled, velocity) : null;
    this.position = settled;
    this.apply(motion);
    if (this.hooks.onSettle) this.hooks.onSettle(settled, changed);
  }

  /* Asked for a page past either end -- by the mouse wheel, which has no
     finger to rubber-band under: the track leans that way and comes back. */
  bump(direction) {
    this.catch();
    const edge = direction > 0 ? this.max : 0;
    const leaning = edge + direction * BUMP;
    this.position = leaning;
    this.apply({ duration: BUMP_OUT, curve: 'ease-out' });
    window.clearTimeout(this.bumpTimer);
    this.bumpTimer = window.setTimeout(() => {
      /* Not if a finger has taken the track meanwhile. */
      if (!this.dragging && this.position === leaning) this.goTo(edge);
    }, BUMP_OUT);
  }

  /* Stop a settle where it is. Returns whether one was in flight. */
  catch() {
    if (!this.settleUntil || performance.now() >= this.settleUntil) return false;
    const width = this.refs.springboard.clientWidth;
    const transform = getComputedStyle(this.refs.track).transform;
    let x = -this.position * width;
    if (transform && transform !== 'none') {
      try {
        x = new DOMMatrixReadOnly(transform).m41;
      } catch (error) {
        /* An engine that cannot parse its own matrix keeps the target. */
      }
    }
    this.position = clamp(-x / width, -RESISTANCE, this.max + RESISTANCE);
    this.apply(null);
    return true;
  }

  beginDrag() {
    this.catch();
    this.dragging = true;
    this.width = this.refs.springboard.clientWidth;
    this.dragStart = this.position;
  }

  dragBy(dx) {
    let next = this.dragStart - dx / this.width;
    if (next < 0) next = next * RESISTANCE;
    else if (next > this.max) next = this.max + (next - this.max) * RESISTANCE;
    this.position = next;
    this.apply(null);
  }

  endDrag(velocity) {
    let target = Math.round(this.position);
    if (Math.abs(velocity) > FLICK) {
      target = velocity < 0 ? Math.ceil(this.position) : Math.floor(this.position);
    }
    /* One page per swipe, however fast the flick. */
    target = clamp(target, Math.floor(this.dragStart) - 1, Math.ceil(this.dragStart) + 1);
    this.goTo(target, true, velocity);
    this.dragging = false;
  }
}
