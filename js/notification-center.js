/* Notification Center: iOS 6's sheet of linen, pulled down from the top of
 * the screen.
 *
 * On the phone the finger went down on the status bar and drew the sheet
 * out from under it, over the Home screen or whatever app was open. The
 * simulator draws no status bar -- iOS's own is above the page -- so the
 * pull starts where iOS 6's bar was: the top 20pt of the screen. (A finger
 * that starts on iOS's bar itself pulls the real iPhone's Notification
 * Center, and no page can stop that.)
 *
 * That strip is not this module's alone. It is the top of the Home screen's
 * first row of icons, of an app's navigation bar, of the tray's Home screen.
 * So nothing is laid over it, and no tap is ever taken from it: a touch
 * that lands there is only watched, from the window, before anything else
 * hears of it. If it then travels down -- past the slop, and more down than
 * across -- it is the sheet's, whole: whoever had it is sent a
 * `pointercancel`, which each of them already answers by letting go (the
 * Home screen's pipeline, an app's taps, the tray, a key), and hears no
 * more of it. Any other touch is left exactly as it was. It is the one
 * listener outside js/input.js that reads touches meant for the Home
 * screen, and it never has to decide between a tap, a page, a hold and a
 * drag: it takes a touch entirely or not at all.
 *
 * The sheet is as tall as the screen and its bottom edge follows the
 * finger; let go, a flick decides, else the half-way point. It goes back up
 * by the strip along its foot, where the grabber is, by the Home button,
 * and by Escape. There is none on the lock screen: iOS 6 had its own list
 * there (js/lock-screen.js).
 *
 * This file is small and loaded with the page, so the strip answers from
 * the first moment. What the sheet shows -- the widgets, the sections
 * (js/nc/list.js) -- and what a notification does as it arrives
 * (js/nc/deliver.js: a banner, an alert, the lock screen's list, a sound)
 * are loaded behind the launch, as the keyboard is.
 */

import { EASE_IN, EASE_OUT, clamp, reducedMotion, settled, translation } from './motion.js';

/* Judgements, like every timing here: the device records none of them. How
   long the sheet takes to come all the way down or go all the way up from
   rest, the least a short trip takes, and the one bounce it makes when it
   is thrown down -- how high for each px/ms it landed at, and no higher
   than `most` points. */
const TIMING = { fall: 340, rise: 300, least: 140 };
const BOUNCE = { perSpeed: 9, most: 18, least: 3, gravity: 0.0045 };

const EDGE = 20;      /* pt: iOS 6's status bar, which is where the pull began */
const SLOP = 8;       /* px before a touch is a drag, as in js/input.js */
const FLICK = 0.32;   /* px per ms, as everywhere */
const VELOCITY_WINDOW = 100;   /* ms of movement a flick's speed is read over */
const STALE = 90;     /* ms a finger can rest before lifting and still flick */

function velocityOf(samples) {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  const first = samples.find((s) => last.t - s.t <= VELOCITY_WINDOW) || samples[0];
  const dt = last.t - first.t;
  return dt > 0 ? (last.y - first.y) / dt : 0;
}

export class NotificationCenter {
  /* refs: { device, root, sheet, shadow, list, widgets, sections, empty,
             handle, banner }
     hooks: {
       canOpen()      false while the lock screen, the dark or an alert has
                      the screen
       launch(id)     bring an app to the front: a notification was tapped
       front()        the app in front, if any
       isLocked()     the lock screen is up
       lock           the lock screen's own list (js/lock-screen.js)
       alertLayer     where a UIAlertView goes
       onToggle(on)   the sheet has come down, or begun to go
     } */
  constructor(refs, hooks = {}) {
    this.refs = refs;
    this.hooks = hooks;
    this.isOpen = false;     // down, or on its way down with nobody holding it
    this.pulled = 0;         // px its bottom edge is down the screen
    this.touch = null;       // the touch being watched, or dragging the sheet
    this.anims = [];
    this.token = 0;
    this.parts = null;       // { list, deliver }, once loaded
    this.loading = null;
    this.themeColor = document.querySelector('meta[name="theme-color"]');
    this.slate = this.themeColor ? this.themeColor.content : '';

    this.bindEdge();
    this.bindHandle();
    this.bindKeys();

    /* Fetched once the launch is over, so the first pull does not wait. */
    const warm = () => window.setTimeout(() => this.ensure(), 900);
    if (document.readyState === 'complete') warm();
    else window.addEventListener('load', warm, { once: true });
  }

  /* The list and the deliverer. An import that fails is asked for again at
     the next pull, or the next notification. */
  ensure() {
    if (!this.loading) {
      this.loading = Promise.all([import('./nc/list.js'), import('./nc/deliver.js')])
        .then(([{ List }, { Deliverer }]) => {
          this.parts = {
            list: new List(this.refs, {
              scale: () => this.scale(),
              pick: (item) => this.pick(item),
              launch: (id) => this.leaveFor(id),
            }),
            deliver: new Deliverer(this.refs, {
              ...this.hooks,
              scale: () => this.scale(),
              sheetIsOpen: () => this.isOpen || this.moving,
              pull: (event) => this.adopt(event),
            }),
          };
          if (!this.refs.root.hidden) this.parts.list.show();
          return this.parts;
        })
        .catch((error) => {
          console.error('Notification Center could not load:', error);
          this.loading = null;
          return null;
        });
    }
    return this.loading;
  }

  /* --app-s, UIKit's scale, as js/layout.js last set it on the screen. */
  scale() {
    const { device } = this.refs;
    return parseFloat(device.style.getPropertyValue('--app-s')) ||
      parseFloat(getComputedStyle(device).getPropertyValue('--app-s')) || 1;
  }

  height() {
    return this.refs.root.clientHeight || this.refs.device.clientHeight;
  }

  get moving() {
    return !this.refs.root.hidden && !this.isOpen;
  }

  /* --------------------------------------------------------------- motion */

  /* The sheet's bottom edge `y` px down the screen. Written straight onto
     the two things that move. */
  place(y) {
    const h = this.height();
    this.pulled = y;
    this.refs.sheet.style.transform = `translate3d(0, ${y - h}px, 0)`;
    this.refs.shadow.style.transform = `translate3d(0, ${y}px, 0)`;
  }

  /* About to be seen: on the screen, drawn as things now stand. */
  reveal() {
    const { root } = this.refs;
    if (!root.hidden) return;
    root.hidden = false;
    this.place(0);
    if (this.parts) this.parts.list.show();
    else this.ensure();
  }

  /* Stop whatever was carrying it, where it is. */
  halt() {
    this.token += 1;
    if (!this.anims.length) return this.pulled;
    const y = translation(this.refs.shadow).y;
    this.anims.forEach((a) => a.cancel());
    this.anims = [];
    this.place(y);
    return y;
  }

  /* Carry the sheet through `stops` -- [{ y, at (ms), easing }], from where
     it is -- and say when it has arrived. Web Animations on both pieces,
     with a timer behind them: a throttled pane runs no frames. */
  run(stops, total) {
    const token = ++this.token;
    const h = this.height();
    const frames = (shift) => stops.map(({ y, at, easing }) => ({
      transform: `translate3d(0, ${y + shift}px, 0)`,
      offset: total ? at / total : 1,
      easing: easing || 'linear',
    }));
    const last = stops[stops.length - 1].y;
    if (!total || reducedMotion()) {
      this.place(last);
      return Promise.resolve(true);
    }
    const options = { duration: total, fill: 'forwards' };
    this.anims = [
      this.refs.sheet.animate(frames(-h), options),
      this.refs.shadow.animate(frames(0), options),
    ];
    return settled(this.anims, total).then(() => {
      if (token !== this.token) return false;
      this.place(last);
      this.anims.forEach((a) => a.cancel());
      this.anims = [];
      return true;
    });
  }

  /* Down to the bottom of the screen. `speed` is how fast a finger threw it,
     px per ms: thrown, it lands and bounces once, as the real one did; let
     go slowly, or sent down by something else, it eases onto the edge. */
  open({ immediate = false, speed = 0 } = {}) {
    const from = this.halt();
    this.reveal();
    this.isOpen = true;
    const h = this.height();
    if (immediate) {
      this.place(h);
      this.arrived();
      return;
    }
    const left = Math.max(0, h - from);
    const time = clamp(TIMING.fall * (left / h), TIMING.least, TIMING.fall);
    const stops = [{ y: from, at: 0, easing: speed >= FLICK ? 'linear' : EASE_OUT }];
    let at = speed >= FLICK ? clamp(left / speed, 60, time) : time;
    stops.push({ y: h, at });
    if (speed >= FLICK) {
      const s = this.scale();
      const up = clamp(speed * BOUNCE.perSpeed, BOUNCE.least, BOUNCE.most) * s;
      const half = Math.sqrt((2 * up) / (BOUNCE.gravity * s));
      stops[stops.length - 1].easing = EASE_OUT;
      stops.push({ y: h - up, at: at += half, easing: EASE_IN });
      stops.push({ y: h, at: at += half });
    }
    this.run(stops, at).then((there) => { if (there) this.arrived(); });
  }

  /* It is down: the status bar is the linen's, and whoever asked is told. */
  arrived() {
    this.setStatusBar(true);
    if (this.hooks.onToggle) this.hooks.onToggle(true);
  }

  /* Back up, and away. */
  close({ immediate = false, speed = 0 } = {}) {
    const { root } = this.refs;
    if (root.hidden) return Promise.resolve();
    const from = this.halt();
    const was = this.isOpen;
    this.isOpen = false;
    this.setStatusBar(false);
    if (was && this.hooks.onToggle) this.hooks.onToggle(false);
    const gone = () => {
      root.hidden = true;
      this.place(0);
      if (this.parts) this.parts.list.hide();
    };
    if (immediate || from <= 0) {
      gone();
      return Promise.resolve();
    }
    const h = this.height();
    let time = clamp(TIMING.rise * (from / h), TIMING.least, TIMING.rise);
    if (speed >= FLICK) time = clamp(from / speed, 80, time);
    return this.run([{ y: from, at: 0, easing: EASE_OUT }, { y: 0, at: time }], time)
      .then((there) => { if (there) gone(); });
  }

  /* The phone locked, or went dark: the sheet is gone at once, and a banner
     with it. */
  tidy() {
    this.touch = null;
    this.close({ immediate: true });
    if (this.parts) this.parts.deliver.tidy();
  }

  /* The screen changed shape: a sheet that is down is put down again. */
  relayout() {
    if (this.isOpen && !this.anims.length) this.place(this.height());
  }

  /* While the sheet is down the band iOS colours its status bar from is the
     linen's own top: on the phone the bar lay over the linen, clear. An
     average of the linen's first 20pt, which the page never shows. */
  setStatusBar(on) {
    const { device } = this.refs;
    device.classList.toggle('has-nc', on);
    if (!this.themeColor) return;
    if (on) this.themeColor.content = '#9196a4';
    else {
      this.themeColor.content = device.classList.contains('has-app')
        ? device.style.getPropertyValue('--app-status').trim() || this.slate
        : this.slate;
    }
  }

  /* ---------------------------------------------------------------- touch */

  /* A drag of the sheet begins, the finger at `y` (client px). `grip` is how
     far above the finger the bottom edge rides. */
  beginDrag(y, grip) {
    this.halt();
    this.reveal();
    /* Held, it is neither open nor closed until it is let go. */
    if (this.isOpen) {
      this.isOpen = false;
      this.setStatusBar(false);
    }
    this.grip = grip;
    this.dragTo(y);
  }

  dragTo(y) {
    const top = this.refs.root.getBoundingClientRect().top;
    this.place(clamp(y - top + this.grip, 0, this.height()));
  }

  endDrag(vy) {
    const down = Math.abs(vy) >= FLICK ? vy > 0 : this.pulled > this.height() / 2;
    if (down) this.open({ speed: Math.max(0, vy) });
    else this.close({ speed: Math.max(0, -vy) });
  }

  /* The top edge of the screen. See the head of this file. */
  bindEdge() {
    const { device, banner } = this.refs;

    /* Whoever had the touch is told it is over, as the system tells them
       when it takes one away. */
    const takeFrom = (touch, event) => {
      const target = touch.target;
      if (!(target instanceof Element)) return;
      try {
        if (target.hasPointerCapture && target.hasPointerCapture(touch.id)) target.releasePointerCapture(touch.id);
      } catch {
        /* Not capturing after all. */
      }
      this.cancelling = true;
      try {
        target.dispatchEvent(new PointerEvent('pointercancel', {
          pointerId: touch.id, pointerType: event.pointerType, isPrimary: event.isPrimary,
          clientX: event.clientX, clientY: event.clientY, bubbles: true, composed: true,
        }));
      } finally {
        this.cancelling = false;
      }
    };

    window.addEventListener('pointerdown', (event) => {
      if (this.touch || !this.refs.root.hidden) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (this.hooks.canOpen && !this.hooks.canOpen()) return;
      /* A banner lies in the strip while it is up, and has its own way of
         pulling the sheet (js/nc/banner.js). */
      if (banner && event.target instanceof Node && banner.contains(event.target)) return;
      const box = device.getBoundingClientRect();
      const y = event.clientY - box.top;
      if (y < 0 || y > EDGE * this.scale() || event.clientX < box.left || event.clientX > box.right) return;
      this.touch = {
        id: event.pointerId, x0: event.clientX, y0: event.clientY, target: event.target,
        taken: false, samples: [],
      };
    }, true);

    window.addEventListener('pointermove', (event) => {
      const touch = this.touch;
      if (!touch || event.pointerId !== touch.id) return;
      if (!touch.taken) {
        const dx = event.clientX - touch.x0;
        const dy = event.clientY - touch.y0;
        if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
        /* Sideways, or upward: it was never the sheet's. */
        if (dy <= 0 || dy < Math.abs(dx) || (this.hooks.canOpen && !this.hooks.canOpen())) {
          this.touch = null;
          return;
        }
        touch.taken = true;
        takeFrom(touch, event);
        /* The edge is at the finger, and a little under it: the grabber is
           what the finger has hold of. */
        this.beginDrag(event.clientY, 8 * this.scale());
      }
      event.stopImmediatePropagation();
      event.preventDefault();
      const { samples } = touch;
      samples.push({ y: event.clientY, t: event.timeStamp });
      while (samples.length > 2 && event.timeStamp - samples[1].t > VELOCITY_WINDOW) samples.shift();
      this.dragTo(event.clientY);
    }, true);

    const end = (event, cancelled) => {
      const touch = this.touch;
      if (!touch || event.pointerId !== touch.id || this.cancelling) return;
      this.touch = null;
      if (!touch.taken) return;
      event.stopImmediatePropagation();
      const last = touch.samples[touch.samples.length - 1];
      const stale = cancelled || !last || event.timeStamp - last.t > STALE;
      this.endDrag(stale ? 0 : velocityOf(touch.samples));
      if (!cancelled) this.swallowClick();
    };
    window.addEventListener('pointerup', (event) => end(event, false), true);
    window.addEventListener('pointercancel', (event) => end(event, true), true);

    /* A scrolling pane under the strip would have the browser take the
       touch for its own pan, and the page would hear no more of it. A touch
       from the strip that is going down is refused that, before the browser
       decides. */
    document.addEventListener('touchmove', (event) => {
      const touch = this.touch;
      if (!touch || !event.cancelable) return;
      const finger = event.changedTouches[0];
      if (!finger) return;
      const dx = finger.clientX - touch.x0;
      const dy = finger.clientY - touch.y0;
      if (touch.taken || (dy > 0 && dy >= Math.abs(dx))) event.preventDefault();
    }, { capture: true, passive: false });
  }

  /* A mouse let go after dragging the sheet is, to the browser, a click on
     whatever lies under both ends of the drag. Nobody is to hear it. */
  swallowClick() {
    const stop = (event) => {
      event.stopImmediatePropagation();
      event.preventDefault();
    };
    window.addEventListener('click', stop, true);
    window.setTimeout(() => window.removeEventListener('click', stop, true), 350);
  }

  /* A banner was dragged down: the sheet comes with the finger that has it
     (js/nc/banner.js), from here on as if it had come from the strip. */
  adopt(event) {
    if (this.touch || (this.hooks.canOpen && !this.hooks.canOpen())) return false;
    this.touch = {
      id: event.pointerId, x0: event.clientX, y0: event.clientY, target: event.target,
      taken: true, samples: [],
    };
    this.beginDrag(event.clientY, 8 * this.scale());
    return true;
  }

  /* The strip along the sheet's foot: a finger there takes the sheet back
     up, or lets it fall again. */
  bindHandle() {
    const { handle } = this.refs;
    let drag = null;

    handle.addEventListener('pointerdown', (event) => {
      if (drag || this.touch || (event.pointerType === 'mouse' && event.button !== 0)) return;
      event.preventDefault();
      try {
        handle.setPointerCapture(event.pointerId);
      } catch {
        /* ignore */
      }
      drag = { id: event.pointerId, y0: event.clientY, moved: false, samples: [] };
    });

    handle.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      if (!drag.moved) {
        if (Math.abs(event.clientY - drag.y0) < SLOP) return;
        drag.moved = true;
        /* The edge keeps its distance from the finger. */
        const top = this.refs.root.getBoundingClientRect().top;
        this.beginDrag(event.clientY, this.pulled - (event.clientY - top));
      }
      const { samples } = drag;
      samples.push({ y: event.clientY, t: event.timeStamp });
      while (samples.length > 2 && event.timeStamp - samples[1].t > VELOCITY_WINDOW) samples.shift();
      this.dragTo(event.clientY);
    });

    const end = (event, cancelled) => {
      if (!drag || event.pointerId !== drag.id) return;
      const { moved, samples } = drag;
      drag = null;
      if (!moved) return;
      const last = samples[samples.length - 1];
      const stale = cancelled || !last || event.timeStamp - last.t > STALE;
      this.endDrag(stale ? 0 : velocityOf(samples));
    };
    handle.addEventListener('pointerup', (event) => end(event, false));
    handle.addEventListener('pointercancel', (event) => end(event, true));
  }

  /* While the sheet is on the screen the keys are nobody's under it: a
     field there keeps its focus, and its keyboard is still up when the
     sheet goes, but nothing is typed into it meanwhile. Escape, on a
     desktop, is the Home button, and sends the sheet up. The browser's own
     keys -- with Ctrl or Cmd, the function keys -- are left to it. */
  bindKeys() {
    window.addEventListener('keydown', (event) => {
      if (this.refs.root.hidden) return;
      if (event.ctrlKey || event.metaKey || event.altKey || /^F\d+$/.test(event.key)) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      if (event.key === 'Escape') this.close();
    }, true);
  }

  /* --------------------------------------------------------------- taps */

  /* A notification was tapped: the sheet goes up, its app comes forward,
     and that notification is gone from the list. */
  pick(item) {
    this.leaveFor(item.app, () => {
      if (this.parts) this.parts.deliver.forget(item.id);
    });
  }

  /* The lock screen was unlocked for a notification, or a banner's was
     tapped before the deliverer had loaded: gone from the list, and its app
     in front. */
  view(item) {
    this.ensure().then((parts) => { if (parts) parts.deliver.view(item); });
  }

  /* The sheet goes, and then `id` is opened. */
  leaveFor(id, then) {
    this.close().then(() => {
      if (then) then();
      if (this.hooks.launch) this.hooks.launch(id);
    });
  }
}
