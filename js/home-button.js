/* The Home button.
 *
 * When Settings gives the simulator a Home button of its own
 * (js/home-style.js), it sits in black glass under the screen
 * (css/home-button.css) and is there all the time: on the lock screen, the
 * Home screen, in an app, and with the screen powered off. It handles its
 * own touches -- it lies outside the screen box, where nothing else looks.
 *
 * A press is a click and a second one soon after it is a double-click, as
 * on the phone, and what each does is main.js's to say (`onPress`,
 * `onDouble`). Like the phone, a single press waits to see whether a second
 * is coming before it acts -- unless nothing would come of a second one
 * (`canDouble`), and then it acts as the finger lifts. A second press hard
 * on the heels of one that has already acted is the same gesture's: it
 * clicks, and does nothing more.
 *
 * The button answers the finger three ways, each with its own switch in
 * Settings: it clicks, twice, down and up, as a dome switch does; it ticks
 * the Taptic Engine; and its shine follows the phone as it tilts.
 */

import { audioContext } from './audio.js';
import { clamp, reducedMotion } from './motion.js';
import { getHomeOption, hasHomeButton, onHomeStyleChange } from './home-style.js';

/* Judgements, all of them: nothing on the device records a button. */
const DOUBLE = 300;      /* ms from one press to the next for the pair to be a double-click */
const MIN_PRESS = 70;    /* ms the cap stays down, so a quick tap is still seen */
const MOTION_TRIES = 3;  /* touches it will ask iOS for the phone's motion from */

/* Sound ---------------------------------------------------------------- */

/* A dome switch's click, made rather than recorded: a burst of noise a
   millisecond long for the snap, a short ring for the cap, a lower thump
   for the phone's body. The release is higher, thinner and quieter than the
   press. */
const CLICKS = {
  down: { ring: 1250, thump: 190, snap: 0.55, body: 0.5, gain: 0.5 },
  up: { ring: 1750, thump: 260, snap: 0.5, body: 0.28, gain: 0.3 },
};

function clickBuffer(ctx, { ring, thump, snap, body, gain }) {
  const rate = ctx.sampleRate;
  const length = Math.round(rate * 0.06);
  const buffer = ctx.createBuffer(1, length, rate);
  const data = buffer.getChannelData(0);
  /* The same noise every time: a button does not vary. */
  let seed = 22222;
  const noise = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 1073741823.5 - 1;
  };
  for (let i = 0; i < length; i += 1) {
    const t = i / rate;
    data[i] = gain * (
      snap * noise() * Math.exp(-t / 0.0011) +
      0.4 * Math.sin(2 * Math.PI * ring * t) * Math.exp(-t / 0.0045) +
      body * Math.sin(2 * Math.PI * thump * t) * Math.exp(-t / 0.011));
  }
  return buffer;
}

class Click {
  constructor() {
    this.ctx = undefined;
    this.buffers = {};
  }

  context() {
    if (this.ctx === undefined) this.ctx = audioContext();
    return this.ctx;
  }

  start(kind) {
    const ctx = this.ctx;
    if (!this.buffers[kind]) this.buffers[kind] = clickBuffer(ctx, CLICKS[kind]);
    const source = ctx.createBufferSource();
    source.buffer = this.buffers[kind];
    source.connect(ctx.destination);
    source.start(0);
  }

  /* From inside a touch. iOS lets the context start only from one it
     counts -- a finger lifting does, one landing may not -- so a click the
     context was not awake for is dropped unless it wakes at once: late, it
     would be a click nobody pressed. */
  play(kind) {
    const ctx = this.context();
    if (!ctx) return;
    try {
      if (ctx.state === 'running') {
        this.start(kind);
        return;
      }
      const asked = performance.now();
      ctx.resume().then(() => {
        if (performance.now() - asked < 120) this.start(kind);
      }).catch(() => {});
    } catch {
      /* No sound, then. */
    }
  }
}

/* Haptic -------------------------------------------------------------- */

/* Safari has no vibration API. But from iOS 18 a switch control ticks the
   Taptic Engine as it flips, even one nobody can see, flipped through its
   label -- so each tick is a hidden switch made, flipped and thrown away.
   Where iOS does not allow it, nothing happens. Android has the real API. */
function tick() {
  try {
    if (navigator.vibrate) {
      /* Chrome refuses, loudly, before the page has been touched at all. */
      const touched = !navigator.userActivation || navigator.userActivation.hasBeenActive;
      if (touched) navigator.vibrate(8);
      return;
    }
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.display = 'none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    label.appendChild(input);
    document.head.appendChild(label);
    label.click();
    label.remove();
  } catch {
    /* No tick, then. */
  }
}

/* The button ----------------------------------------------------------- */

export class HomeButton {
  /* refs: { chin, button }
     hooks: {
       onPress()     a click
       onDouble()    a double-click, on its second press
       canDouble()   whether a second press would do anything just now
     } */
  constructor(refs, hooks) {
    this.refs = refs;
    this.hooks = hooks;
    this.click = new Click();
    this.pointer = null;     // the finger on the button
    this.downAt = 0;
    this.second = false;     // this press is the second of a double-click
    this.spent = false;      // the last press acted the moment it lifted
    this.pending = 0;        // a single press, waiting to see if it is one
    this.release = 0;

    /* Tilt. */
    this.tilting = false;
    this.listening = false;
    this.armed = false;
    this.tries = 0;
    this.at = { x: 0, y: 0 };       // where the light is, eased
    this.target = { x: 0, y: 0 };   // where the phone says it should be
    this.shown = { x: 0, y: 0 };    // what the stylesheet last heard
    this.frame = 0;
    this.onTilt = this.onTilt.bind(this);
    this.step = this.step.bind(this);

    const { button } = refs;
    button.addEventListener('pointerdown', (event) => this.down(event));
    button.addEventListener('pointerup', (event) => this.up(event));
    button.addEventListener('pointercancel', (event) => this.cancel(event));
    button.addEventListener('click', (event) => {
      /* Keyboard activation; a pointer's press is handled above. */
      if (event.detail === 0 && event.isTrusted) this.hooks.onPress();
    });

    /* Settings turned the shine on or off. */
    onHomeStyleChange((what) => {
      if (what === 'shine') this.sync();
    });
    this.sync();
  }

  /* After the button comes or goes, or its shine is switched: follow the
     phone's tilt only while there is a button to shine -- and never for an
     owner who has asked iOS for less motion. */
  sync() {
    const wanted = hasHomeButton() && getHomeOption('shine') && !reducedMotion();
    if (wanted === this.tilting) return;
    this.tilting = wanted;
    if (wanted) this.askMotion();
    else this.stopTilt();
  }

  feedback(kind) {
    if (getHomeOption('sound')) this.click.play(kind);
    if (getHomeOption('haptic')) tick();
  }

  /* Presses ----------------------------------------------------------- */

  down(event) {
    if (this.pointer !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
    /* Whatever has the keyboard keeps it; the press is ours alone. */
    event.preventDefault();
    const { button } = this.refs;
    try {
      button.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    this.pointer = event.pointerId;
    window.clearTimeout(this.release);
    button.classList.add('is-pressed');
    this.feedback('down');

    if (this.pending) {
      window.clearTimeout(this.pending);
      this.pending = 0;
      this.second = true;
      this.hooks.onDouble();
    } else if (this.spent && event.timeStamp - this.downAt < DOUBLE) {
      /* The first of the pair did not wait for this one. */
      this.second = true;
    } else {
      this.second = false;
      this.downAt = event.timeStamp;
    }
    this.spent = false;
  }

  up(event) {
    if (event.pointerId !== this.pointer) return;
    this.letGo(event);
    this.feedback('up');
    if (this.second) return;

    /* The click is in: act on it now if a second press could add nothing,
       or once the time for one has run out. */
    const wait = this.hooks.canDouble() ? DOUBLE - (event.timeStamp - this.downAt) : 0;
    if (wait <= 0) {
      this.spent = true;
      this.hooks.onPress();
      return;
    }
    this.pending = window.setTimeout(() => {
      this.pending = 0;
      this.hooks.onPress();
    }, wait);
  }

  cancel(event) {
    if (event.pointerId !== this.pointer) return;
    this.letGo(event);
  }

  letGo(event) {
    const { button } = this.refs;
    this.pointer = null;
    const held = event.timeStamp - this.downAt;
    if (this.second || held >= MIN_PRESS) button.classList.remove('is-pressed');
    else this.release = window.setTimeout(() => button.classList.remove('is-pressed'), MIN_PRESS - held);
  }

  /* Tilt --------------------------------------------------------------- */

  /* iOS hands a page the phone's motion only if the owner agrees, and takes
     the question only from inside a touch. Asked anywhere else it refuses
     outright; then the next touch asks again. */
  async askMotion() {
    const Orientation = window.DeviceOrientationEvent;
    if (!Orientation) return;
    if (typeof Orientation.requestPermission === 'function') {
      let answer = null;
      try {
        answer = await Orientation.requestPermission();
      } catch {
        this.armGesture();
        return;
      }
      if (answer !== 'granted') return;
    }
    if (!this.tilting || this.listening) return;
    this.listening = true;
    window.addEventListener('deviceorientation', this.onTilt);
  }

  armGesture() {
    if (this.armed || this.tries >= MOTION_TRIES) return;
    this.armed = true;
    const ask = (event) => {
      /* The haptic's own made-up click is not a touch. */
      if (!event.isTrusted) return;
      window.removeEventListener('touchend', ask, true);
      window.removeEventListener('click', ask, true);
      this.armed = false;
      this.tries += 1;
      if (this.tilting) this.askMotion();
    };
    window.addEventListener('touchend', ask, true);
    window.addEventListener('click', ask, true);
  }

  stopTilt() {
    if (this.listening) window.removeEventListener('deviceorientation', this.onTilt);
    this.listening = false;
    window.cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.at = { x: 0, y: 0 };
    this.target = { x: 0, y: 0 };
    this.shown = { x: 0, y: 0 };
    const { chin } = this.refs;
    chin.classList.remove('has-tilt');
    chin.style.removeProperty('--tx');
    chin.style.removeProperty('--ty');
  }

  /* gamma is the roll, left and right; beta the pitch, 0 lying flat and 90
     upright. A phone in the hand sits at about 45, and that is the light's
     rest. A desktop with no sensor sends one event of nulls, and a sensor
     never quite holds still: a third of a degree is not a move. */
  onTilt(event) {
    if (typeof event.beta !== 'number' || typeof event.gamma !== 'number') return;
    const x = clamp(event.gamma / 30, -1, 1);
    const y = clamp((event.beta - 45) / 35, -1, 1);
    const first = !this.refs.chin.classList.contains('has-tilt');
    if (!first && Math.abs(x - this.target.x) < 0.01 && Math.abs(y - this.target.y) < 0.01) return;
    this.target = { x, y };
    this.refs.chin.classList.add('has-tilt');
    if (!this.frame) this.frame = window.requestAnimationFrame(this.step);
  }

  /* Eased toward where the phone is, a frame at a time, and written only
     when it has moved enough to see. */
  step() {
    this.frame = 0;
    const { at, target, shown } = this;
    at.x += (target.x - at.x) * 0.2;
    at.y += (target.y - at.y) * 0.2;
    const far = Math.abs(target.x - at.x) > 0.003 || Math.abs(target.y - at.y) > 0.003;
    if (!far) {
      at.x = target.x;
      at.y = target.y;
    }
    if (!far || Math.abs(at.x - shown.x) > 0.004 || Math.abs(at.y - shown.y) > 0.004) {
      shown.x = at.x;
      shown.y = at.y;
      const { chin } = this.refs;
      chin.style.setProperty('--tx', at.x.toFixed(3));
      chin.style.setProperty('--ty', at.y.toFixed(3));
    }
    if (far) this.frame = window.requestAnimationFrame(this.step);
  }
}
