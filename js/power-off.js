/* "slide to power off".
 *
 * The Power Off app stands in for holding the Sleep button. It brings in
 * iOS 6's power-down screen over the Home screen: the top bar slides down
 * with the red slider in it, the bottom bar rises with Cancel, the Home
 * screen dims. Cancel puts it all away. Slid to the end, the screen fades to
 * black around the spinner, the spinner turns for a moment, and the phone is
 * off: black, then "tap to wake". A tap brings it back up on the lock screen,
 * as a phone that has just started.
 *
 * Like the lock screen, it owns its own pointer listeners, on #power and
 * #power-off, which cover everything beneath them.
 */

import { EASE_OUT, pause, reducedMotion, scaleOf, settled } from './motion.js';
import { Slider } from './slider.js';

/* Judgements: iOS 6's power-down screen was not captured. */
const TIMING = {
  barsIn: 300,        // ms: the bars slide in and the Home screen dims
  barsOut: 250,       // ms: Cancel puts them away
  toBlack: 350,       // ms: slid, the screen fades to black around the spinner
  spin: 1200,         // ms: the spinner turns before the screen goes off
  spinnerOff: 150,    // ms: the spinner fading as the screen goes off
  dark: 700,          // ms: black, before "tap to wake"
  wakeTextIn: 500,    // ms: "tap to wake" fading up
  wakeOn: 300,        // ms: the screen comes back up, on the lock screen
};

/* The power-down screen's own pictures (css/power-off.css, css/lock-bars.css):
   in hand before Power Off is first tapped, Cancel's held face included --
   but fetched behind the launch, not on its path. As preloads in index.html
   they were three requests at every launch for a screen that launch never
   shows, and the browser said so. */
const ARTWORK = ['knob', 'cancel', 'cancel-pressed', 'bar-single'].map((name) => `images/power/${name}.png`);
const WARM_AFTER = 1500;   // ms after load

const SPOKES = 12;

/* The spinner's spokes: the lead one white, the rest trailing off to 28%.
   Drawn once; CSS turns the whole thing a spoke at a time. */
function drawSpinner(svg) {
  const ns = 'http://www.w3.org/2000/svg';
  for (let i = 0; i < SPOKES; i += 1) {
    const rect = document.createElementNS(ns, 'rect');
    const behind = (SPOKES - i) % SPOKES;
    rect.setAttribute('x', '16.8');
    rect.setAttribute('y', '1');
    rect.setAttribute('width', '3.4');
    rect.setAttribute('height', '9.5');
    rect.setAttribute('rx', '1.7');
    rect.setAttribute('opacity', String(1 - behind * (0.72 / (SPOKES - 1))));
    rect.setAttribute('transform', `rotate(${i * (360 / SPOKES)} 18.5 18.5)`);
    svg.appendChild(rect);
  }
}

export class PowerOff {
  /* refs: #power and its pieces, #power-off and its pieces, the device and
     the SpringBoard. options.onOff: called when the screen is black, to put
     the phone into the state it wakes in -- the lock screen up. */
  constructor(refs, options = {}) {
    this.refs = refs;
    this.onOff = options.onOff || (() => {});
    this.behind = options.behind || (() => false);
    this.lockActive = options.lockActive || (() => false);
    this.state = 'hidden';   // hidden, shown, hiding, powering, off, waking
    this.anims = [];
    this.press = null;       // a finger on Cancel
    this.wakePress = null;   // a finger on the black screen
    this.slider = new Slider({ well: refs.well, knob: refs.knob, label: refs.label });
    drawSpinner(refs.spinner);

    refs.power.addEventListener('pointerdown', (event) => this.onDown(event));
    refs.off.addEventListener('pointerdown', (event) => this.onOffDown(event));
    window.addEventListener('pointermove', (event) => this.onMove(event));
    window.addEventListener('pointerup', (event) => this.onUp(event));
    window.addEventListener('pointercancel', (event) => this.onUp(event, true));
    window.addEventListener('keydown', (event) => this.onKey(event));
    refs.power.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });

    /* Kept, so they stay decoded until they are wanted. */
    const warm = () => window.setTimeout(() => {
      this.artwork = ARTWORK.map((src) => {
        const image = new Image();
        image.src = src;
        return image;
      });
    }, WARM_AFTER);
    if (document.readyState === 'complete') warm();
    else window.addEventListener('load', warm, { once: true });
  }

  /* Anything but idle covers the screen, and takes its keys. */
  get active() {
    return this.state !== 'hidden';
  }

  cancelAnims() {
    for (const a of this.anims) a.cancel();
    this.anims = [];
  }

  /* The bars' offsets off screen: the top one above the top edge, shadow
     and all, the bottom one below the bottom edge. */
  offsets() {
    const { top, bottom, device } = this.refs;
    const shadow = 3 * scaleOf(device);
    return {
      top: `translate3d(0, ${-(top.offsetTop + top.offsetHeight + shadow)}px, 0)`,
      bottom: `translate3d(0, ${bottom.offsetHeight + shadow}px, 0)`,
    };
  }

  show() {
    if (this.state !== 'hidden') return;
    this.state = 'shown';
    const { power, top, bottom, dim, springboard, appLayer, assistiveTouch, cancel } = this.refs;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    cancel.classList.remove('is-pressed');
    power.hidden = false;
    springboard.inert = true;
    appLayer.inert = true;
    assistiveTouch.inert = true;
    this.slider.reset();
    if (reducedMotion()) return;
    const off = this.offsets();
    const home = 'translate3d(0, 0, 0)';
    const dimmed = Number(getComputedStyle(dim).opacity);
    this.anims = [
      top.animate([{ transform: off.top }, { transform: home }], { duration: TIMING.barsIn, easing: EASE_OUT }),
      bottom.animate([{ transform: off.bottom }, { transform: home }], { duration: TIMING.barsIn, easing: EASE_OUT }),
      dim.animate([{ opacity: 0 }, { opacity: dimmed }], { duration: TIMING.barsIn, easing: 'linear' }),
    ];
  }

  /* Cancel: the bars go back the way they came and the Home screen is lit
     again, as it was. */
  cancel() {
    if (this.state !== 'shown') return;
    this.state = 'hiding';
    this.slider.reset();
    this.cancelAnims();
    const { top, bottom, dim } = this.refs;
    if (reducedMotion()) {
      this.hide();
      return;
    }
    const off = this.offsets();
    const home = 'translate3d(0, 0, 0)';
    const dimmed = Number(getComputedStyle(dim).opacity);
    const ease = { duration: TIMING.barsOut, easing: 'ease-in', fill: 'forwards' };
    this.anims = [
      top.animate([{ transform: home }, { transform: off.top }], ease),
      bottom.animate([{ transform: home }, { transform: off.bottom }], ease),
      dim.animate([{ opacity: dimmed }, { opacity: 0 }], ease),
    ];
    settled(this.anims, TIMING.barsOut).then(() => this.hide());
  }

  hide() {
    this.cancelAnims();
    this.refs.power.hidden = true;
    this.refs.springboard.inert = this.behind();
    this.refs.appLayer.inert = this.lockActive();
    this.refs.assistiveTouch.inert = this.lockActive();
    this.slider.reset();
    this.state = 'hidden';
  }

  /* Slid to the end. */
  powerDown() {
    if (this.state !== 'shown') return;
    this.state = 'powering';
    const { off, spinner, wake, power } = this.refs;
    wake.hidden = true;
    spinner.removeAttribute('hidden');   // an SVG element has no .hidden property
    off.hidden = false;
    const fade = off.animate([{ opacity: 0 }, { opacity: 1 }],
      { duration: TIMING.toBlack, easing: 'ease-in', fill: 'forwards' });
    settled([fade], TIMING.toBlack)
      .then(() => {
        /* Under the black: the power-down screen goes, and the phone is put
           into the state it will wake in. */
        this.cancelAnims();
        power.hidden = true;
        this.slider.reset();
        this.onOff();
        return pause(TIMING.spin);
      })
      .then(() => {
        this.spinnerFade = spinner.animate([{ opacity: 1 }, { opacity: 0 }],
          { duration: TIMING.spinnerOff, fill: 'forwards' });
        return settled([this.spinnerFade], TIMING.spinnerOff);
      })
      .then(() => {
        spinner.setAttribute('hidden', '');
        this.spinnerFade.cancel();
        return pause(TIMING.dark);
      })
      .then(() => {
        this.state = 'off';
        wake.hidden = false;
        wake.animate([{ opacity: 0 }, { opacity: 1 }], { duration: TIMING.wakeTextIn, easing: 'ease-out' });
      });
  }

  /* "tap to wake": the screen comes back up on the lock screen, which went
     up while it was dark. */
  wake() {
    if (this.state !== 'off') return;
    this.state = 'waking';
    const { off, wake } = this.refs;
    wake.hidden = true;
    const on = off.animate([{ opacity: 1 }, { opacity: 0 }],
      { duration: TIMING.wakeOn, easing: 'ease-out', fill: 'forwards' });
    settled([on], TIMING.wakeOn).then(() => {
      for (const a of off.getAnimations()) a.cancel();
      off.hidden = true;
      this.state = 'hidden';
    });
  }

  /* Touches ------------------------------------------------------------ */

  onDown(event) {
    if (this.state !== 'shown' || this.slider.drag || this.press) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const { knob, cancel } = this.refs;
    if (knob.contains(target)) {
      event.preventDefault();
      this.slider.grab(event);
    } else if (cancel.contains(target)) {
      event.preventDefault();
      this.press = event.pointerId;
      cancel.classList.add('is-pressed');
    }
  }

  onOffDown(event) {
    if (this.state !== 'off') return;
    event.preventDefault();
    this.wakePress = event.pointerId;
  }

  /* A finger that slides off Cancel lets go of it, and back on takes it
     again, as any UIKit button. */
  onMove(event) {
    if (this.slider.move(event)) return;
    if (this.press === null || event.pointerId !== this.press) return;
    this.refs.cancel.classList.toggle('is-pressed', this.over(this.refs.cancel, event));
  }

  onUp(event, cancelled = false) {
    const atEnd = this.slider.release(event, cancelled);
    if (atEnd !== null) {
      if (atEnd) this.powerDown();
      return;
    }
    if (this.press !== null && event.pointerId === this.press) {
      const { cancel } = this.refs;
      const hit = !cancelled && cancel.classList.contains('is-pressed');
      this.press = null;
      cancel.classList.remove('is-pressed');
      if (hit) this.cancel();
      return;
    }
    if (this.wakePress !== null && event.pointerId === this.wakePress) {
      this.wakePress = null;
      if (!cancelled) this.wake();
    }
  }

  over(el, event) {
    const r = el.getBoundingClientRect();
    return event.clientX >= r.left && event.clientX <= r.right &&
      event.clientY >= r.top && event.clientY <= r.bottom;
  }

  /* The mouse wheel, on a desktop, over the well (js/slider.js): arriving
     at the end powers down. */
  onWheel(event) {
    if (this.state !== 'shown' || this.press !== null) return;
    if (!this.slider.wheel(event)) return;
    this.state = 'sliding';
    this.slider.arrived().then(() => {
      this.state = 'shown';
      this.powerDown();
    });
  }

  /* Keyboard: Escape is Cancel; the arrow, Return or the space bar slides
     the knob the rest of the way. Off, Return or the space bar wakes it. */
  onKey(event) {
    if (event.repeat) return;
    const slide = event.key === 'ArrowRight' || event.key === 'Enter' || event.key === ' ';
    if (this.state === 'shown' && !this.slider.drag && this.press === null) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.cancel();
      } else if (slide) {
        event.preventDefault();
        this.state = 'sliding';
        this.slider.runToEnd().then(() => {
          this.state = 'shown';
          this.powerDown();
        });
      }
    } else if (this.state === 'off' && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      this.wake();
    }
  }
}
