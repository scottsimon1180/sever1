/* The app switcher's tray.
 *
 * iOS 6 double-clicked Home to slide the whole screen up off a strip of
 * linen that paged sideways: the apps last used, four to a page, most recent
 * first; to their left the music controls; left again, a volume slider. A
 * long press set the apps wobbling under red badges, and a badge quit its
 * app. This is that tray.
 *
 * It comes up on the apps -- every app that has been opened, less the one in
 * front -- and a tap on one brings it forward as it was left (js/app-host.js
 * keeps them alive in the background). A long press sets them wobbling; a
 * badge quits its app, which then starts fresh the next time; a tap on the
 * linen, or the Home button, stops the wobble.
 *
 * There is one page to the apps' left, where iOS 6 kept the music controls:
 * the volume's own slider, set to the Home screen's icon size
 * (js/icon-size.js), with the value where AirPlay's button was. The owner's
 * own; iOS 6 had no such thing. It is there with either Home button.
 *
 * And one page left of that, where iOS 6 kept the volume: the simulator's
 * own three buttons -- Lock, Refresh, Power Off -- as icons, to be had from
 * anywhere without a trip to the page they live on. A tap does what a tap
 * on the Home screen's does; they do not wobble and cannot be quit.
 *
 * An upward swipe on the Home screen brings the tray up, the screen
 * following the finger (js/input.js owns the swipe and hands it here); so
 * does a double-click of the Home button, where there is one, under an open
 * app as well as under the Home screen.
 *
 * The Home screen and its wallpaper move together; the tray lies beneath
 * them and is uncovered, not slid in. Measured off the owner's 2x capture
 * of the real switcher, at scale 1: the Home screen rises 94pt, the linen
 * (FolderSwitcherBG, which folders share) starts under the dock's glass
 * with SwitcherShadowTop over it, and the track runs from 36pt to 89pt
 * short of the right edge, its centre 46.75pt below the tray's top, the
 * 24pt thumb centred on it. The tray grows at --tray-s, the Home screen's
 * scale at the default icon size, so it holds still while its own slider
 * resizes everything above it. The tray takes its own touches: it lies
 * outside the SpringBoard.
 */

import { clamp, pause } from './motion.js';
import { wheelPager } from './wheel.js';
import { appName } from './apps.js';
import { now as clockNow } from './clock.js';
import { escapeHtml, tileHtml } from './icon-view.js';
import {
  ICON_SIZE_STEP, MAX_ICON_SIZE, MIN_ICON_SIZE, getIconSize, setIconSize,
} from './icon-size.js';

/* Judgements: how long the screen takes to rise or fall, how hard it
   resists being pulled past the tray, how quick a flick must be. The
   slide's length and curve are in css/switcher.css; `slide` here is the
   timer that tidies up after it, which a backgrounded tab still runs. So
   are the tray's own page turn and how long a quit app takes to go. */
const TIMING = { slide: 300, page: 300, quit: 220 };
const PAGE_CURVE = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)';
const RESISTANCE = 0.34;
const FLICK = 0.32;   /* px per ms */
/* The lean at an end the mouse wheel cannot go past, as js/paging.js has it:
   how far, in pages, and how long on the way out. */
const LEAN = 0.07;
const LEAN_OUT = 130;
/* How far the icons fade while the tray is up. Measured: on the owner's
   capture of the real one (ss.jpg), eight icons set against the same ones
   on the Home screen come out between 17% and 22% of their strength. */
const FADE = 0.8;

const SLOP = 8;       /* px before a touch is a drag, as in js/input.js */
const HOLD = 760;     /* ms a press lasts before the apps wobble, as on the Home screen */
const THUMB = 24;     /* pt, the disc inside SwitcherSliderThumb's shadow */
const PER_PAGE = 4;   /* apps to a page of the tray */
const FIRST_APP_PAGE = 2;   /* the buttons' page and the icon size's stand to their left */
const VELOCITY_WINDOW = 100;   /* ms of movement a flick's speed is read over */
/* A quit badge is 30pt of artwork, and a thumb aimed at one misses by a few
   points as often as not -- onto the linen, which stops the wobble, or onto
   the Home screen above, which drops the tray. So a touch this many points
   from a badge's middle is a touch on it: a 48pt target. Its middle stands
   4pt right of the icon's corner and 5.5pt below it (css/switcher.css).
   Judged. */
const BADGE_REACH = 24;
const BADGE_X = 4;
const BADGE_Y = 5.5;

const RANGE = MAX_ICON_SIZE - MIN_ICON_SIZE;
const STEP = ICON_SIZE_STEP / RANGE;
const toValue = (size) => (size - MIN_ICON_SIZE) / RANGE;
const toSize = (value) => MIN_ICON_SIZE + value * RANGE;

export class Switcher {
  /* refs: { device, lifted, fader, tray, strip, slider, thumb, value, apps,
             controls, catcher }
     `lifted` is what rises off the tray -- the wallpaper, the SpringBoard,
     the app layer -- and `fader` what the icons' fade is set on: the
     SpringBoard.
     hooks: {
       front()         the app in front, if any: it is left out of the tray,
                       and the tray is up under it
       onPick(id, el)  a tap on an app in the tray
       onQuit(id)      an app's badge was tapped and it has shrunk away
       controls        the ids on the buttons' page, in order
       onControl(id)   a tap on one of them
     } */
  constructor({
    device, lifted = [], fader = device, tray, strip, slider, thumb, value, apps,
    controls = null, catcher = null,
  }, hooks = {}) {
    this.device = device;
    this.lifted = lifted;
    this.fader = fader;
    this.tray = tray;
    this.strip = strip;
    this.slider = slider;
    this.thumb = thumb;
    this.valueEl = value;
    this.appsEl = apps;
    this.controlsEl = controls;
    this.catcher = catcher;
    this.hooks = hooks;

    this.recents = [];       // every app the tray knows, most recent first
    this.appPages = 1;
    this.page = FIRST_APP_PAGE;   // the page showing, counted from the leftmost
    this.editing = false;    // the apps are wobbling

    this.isOpen = false;
    this.shift = 0;
    this.base = 0;
    this.token = 0;
    this.value = toValue(getIconSize());
    this.drawControls();
    this.bindSlider();
    this.bindTray();
    this.showValue(this.value);
    this.setPage(FIRST_APP_PAGE, false);
  }

  /* How far the Home screen rises: the tray's height, which includes the
     home indicator's lift, so the dock's glass comes to rest on the linen. */
  height() {
    return this.tray.offsetHeight;
  }

  get moving() {
    return this.device.classList.contains('is-switching');
  }

  /* The Home screen `px` up, the icons faded in proportion. Written
     straight onto the few elements that move: under a finger this runs at
     every move, and a custom property on the whole screen would restyle
     everything in it each time, the apps in the background included. */
  place(px, animate) {
    const h = this.height() || 1;
    this.shift = px;
    this.device.classList.add('is-switching');
    this.device.classList.toggle('is-switch-dragging', !animate);
    const lift = `translate3d(0, ${-px}px, 0)`;
    for (const el of this.lifted) el.style.transform = lift;
    if (this.catcher) this.catcher.style.bottom = `${px}px`;
    this.fader.style.setProperty('--switcher-fade', `${clamp(px / h, 0, 1) * FADE}`);
  }

  /* The tray is about to be seen: its apps as they now stand, on their
     first page, still. */
  prepare() {
    if (!this.tray.hidden) return;
    this.setEditing(false);
    this.tray.hidden = false;
    this.drawApps();
    this.setPage(FIRST_APP_PAGE, false);
    this.setValue(toValue(getIconSize()));
    this.showValue(this.value);
  }

  beginDrag() {
    this.token += 1;
    this.prepare();
    this.base = this.isOpen ? this.height() : 0;
    this.place(this.base, false);
  }

  /* `dy` is the finger's travel since it landed, negative upward. */
  dragBy(dy) {
    const h = this.height();
    let y = this.base - dy;
    if (y > h) y = h + (y - h) * RESISTANCE;
    this.place(Math.max(0, y), false);
  }

  /* `vy` is the finger's speed as it lifted, px per ms, negative upward. */
  endDrag(vy) {
    const open = Math.abs(vy) >= FLICK ? vy < 0 : this.shift > this.height() / 2;
    if (open) this.open();
    else this.close();
  }

  /* `immediate` puts it up at once, with no rise: a test's way in. */
  open({ immediate = false } = {}) {
    this.isOpen = true;
    this.token += 1;
    this.prepare();
    this.guard();
    const height = this.height();
    if (immediate) {
      this.place(height, false);
      return;
    }
    /* From where it is, which for a double-click is down: the screen is
       put there first and the style settled, so the rise is a transition
       and not a jump. */
    if (!this.moving) {
      this.place(0, false);
      void this.device.offsetHeight;
    }
    this.place(height, true);
  }

  close({ immediate = false } = {}) {
    if (!this.isOpen && !this.moving) return;
    this.isOpen = false;
    this.guard();
    const token = ++this.token;
    const done = () => {
      if (token !== this.token) return;
      this.device.classList.remove('is-switching', 'is-switch-dragging');
      for (const el of this.lifted) el.style.removeProperty('transform');
      if (this.catcher) this.catcher.style.removeProperty('bottom');
      this.fader.style.removeProperty('--switcher-fade');
      this.tray.hidden = true;
      this.setEditing(false);
      this.shift = 0;
    };
    if (immediate) {
      done();
      return;
    }
    this.place(0, true);
    pause(TIMING.slide + 50).then(done);
  }

  /* The screen changed shape: an open tray is re-measured, not animated. */
  relayout() {
    if (this.isOpen) this.place(this.height(), false);
  }

  /* Up under an open app, the app is only something to tap to put the tray
     away: the catcher lies over it and takes that tap. Under the Home
     screen, js/input.js does the same and more. */
  guard() {
    if (!this.catcher) return;
    this.catcher.hidden = !(this.isOpen && this.hooks.front && this.hooks.front());
  }

  /* ---------------------------------------------------------------- pages */

  /* The buttons' page, the icon size's, then the apps'. */
  pageCount() {
    return FIRST_APP_PAGE + this.appPages;
  }

  /* --page is how many tray-widths the strip is slid, fractions and all. */
  slideTo(x, animate) {
    this.strip.style.transition = animate ? `transform ${TIMING.page}ms ${PAGE_CURVE}` : 'none';
    this.strip.style.setProperty('--page', String(x));
  }

  setPage(page, animate = true) {
    this.page = clamp(Math.round(page), 0, this.pageCount() - 1);
    this.slideTo(this.page, animate);
  }

  /* ----------------------------------------------------------------- apps */

  /* The apps the tray holds, most recent first. Drawn when the tray next
     comes up; `refresh()` redraws one that is up. */
  setApps(ids) {
    this.recents = [...ids];
  }

  refresh() {
    if (this.tray.hidden) return;
    this.drawApps();
    if (this.page > this.pageCount() - 1) this.setPage(this.pageCount() - 1);
  }

  /* One element per app, kept from one drawing to the next, so an app that
     moves up a place slides there. --p is its page among the apps' own and
     --c its column. */
  drawApps() {
    const front = this.hooks.front ? this.hooks.front() : null;
    const ids = this.recents.filter((id) => id !== front);
    /* One shrinking away (`quit()`) keeps its place and takes itself off. */
    const have = new Map([...this.appsEl.children]
      .filter((el) => !el.classList.contains('is-quitting'))
      .map((el) => [el.dataset.app, el]));
    const ctx = { date: clockNow() };
    ids.forEach((id, i) => {
      let el = have.get(id);
      if (el) {
        have.delete(id);
      } else {
        const name = escapeHtml(appName(id));
        el = document.createElement('div');
        el.className = `switcher__app${i % 2 ? ' switcher__app--odd' : ''}`;
        el.dataset.app = id;
        el.setAttribute('role', 'button');
        el.setAttribute('aria-label', appName(id));
        el.innerHTML =
          '<span class="switcher__wobble">' +
            '<span class="switcher__shadow"></span>' +
            tileHtml(id, ctx) +
            `<span class="switcher__label">${name}</span>` +
            `<button class="switcher__quit" type="button" tabindex="-1" aria-label="Quit ${name}"></button>` +
          '</span>';
        this.appsEl.appendChild(el);
      }
      el.style.setProperty('--p', String(Math.floor(i / PER_PAGE)));
      el.style.setProperty('--c', String(i % PER_PAGE));
    });
    have.forEach((el) => el.remove());
    this.appPages = Math.max(1, Math.ceil(ids.length / PER_PAGE));
    this.appsEl.style.setProperty('--pages', String(this.appPages));
  }

  /* The buttons' page, drawn once: an app's icon and name as the tray draws
     any, with no badge, the three centred across a page's four columns. */
  drawControls() {
    if (!this.controlsEl) return;
    const ids = this.hooks.controls || [];
    const first = (PER_PAGE - ids.length) / 2;
    /* Their icons are drawings, and a drawing's gradients go by id. These
       copies come before the Home screen's in the document and are not
       rendered while the tray is down, and a gradient found there paints
       nothing: the Home screen's own icons went grey. So these get ids of
       their own. */
    const own = (html) => html.replace(/(\bid="|url\(#)([\w-]+)/g, '$1$2-tray');
    this.controlsEl.innerHTML = ids.map((id, i) => {
      const name = escapeHtml(appName(id));
      return `<div class="switcher__app switcher__app--control" data-app="${id}" role="button" ` +
        `aria-label="${name}" style="--c: ${first + i}">` +
        '<span class="switcher__wobble">' +
          '<span class="switcher__shadow"></span>' +
          own(tileHtml(id, {})) +
          `<span class="switcher__label">${name}</span>` +
        '</span></div>';
    }).join('');
  }

  /* Wobbling, and out of it. Says whether it was. */
  setEditing(on) {
    const was = this.editing;
    this.editing = Boolean(on);
    this.tray.classList.toggle('is-editing', this.editing);
    return was;
  }

  /* The Home button, pressed while they wobble: it stops them, and only
     the next press puts the tray away. */
  stopEditing() {
    return this.editing && this.setEditing(false);
  }

  /* A badge was tapped: its app is quit and shrinks away where it stands,
     and the apps after it close up over its place as it goes -- one
     movement, as SpringBoard made it, not a shrink and then a shuffle. */
  quit(el) {
    if (!el || el.classList.contains('is-quitting')) return;
    el.classList.add('is-quitting');
    if (this.hooks.onQuit) this.hooks.onQuit(el.dataset.app);
    this.refresh();
    pause(TIMING.quit).then(() => {
      el.remove();
      /* The last one quit, there is nothing left to wobble. */
      if (!this.tray.hidden && !this.appsEl.children.length) this.setEditing(false);
    });
  }

  /* The app whose badge a touch at (x, y) is on or near enough to, while
     they wobble. Measured from where the app stands, not from its badge as
     drawn, which the wobble is turning. */
  badgeNear(x, y) {
    if (!this.editing) return null;
    const scale = parseFloat(getComputedStyle(this.device).getPropertyValue('--tray-s')) || 1;
    let nearest = null;
    let reach = BADGE_REACH * scale;
    for (const app of this.appsEl.children) {
      if (app.classList.contains('is-quitting')) continue;
      const box = app.getBoundingClientRect();
      /* A third further upward: the badge stands 21pt under the tray's top
         edge, and past that edge a miss costs the whole tray. */
      const dy = y - (box.top + BADGE_Y * scale);
      const d = Math.hypot(x - (box.left + BADGE_X * scale), dy < 0 ? dy * 0.75 : dy);
      if (d < reach) {
        reach = d;
        nearest = app;
      }
    }
    return nearest;
  }

  /* A touch that landed outside the tray -- on the Home screen or the app
     above it -- but near enough to a badge to have been meant for it. Says
     whether the tray took it; js/input.js asks before it drops the tray. */
  takes(event) {
    if (!this.isOpen || !this.down) return false;
    const app = this.badgeNear(event.clientX, event.clientY);
    return Boolean(app) && this.down(event, app, true);
  }

  /* The tray's own touches: a tap on an app, a long press that sets them
     all wobbling, a badge, and a sideways swipe that turns the page. Press
     feedback is a class, as everywhere. The slider's thumb keeps its own
     touches to itself. */
  bindTray() {
    let touch = null;
    const { tray, catcher } = this;

    const unpress = () => {
      if (!touch) return;
      window.clearTimeout(touch.hold);
      touch.hold = 0;
      if (touch.app) touch.app.classList.remove('is-pressed');
    };

    /* A touch begins, on `app` if any, and on its badge or not. Says
       whether it was taken. */
    this.down = (event, app, badge) => {
      if (touch || !this.isOpen || (event.pointerType === 'mouse' && event.button !== 0)) return false;
      touch = {
        id: event.pointerId,
        x0: event.clientX,
        y0: event.clientY,
        app,
        control: Boolean(app && app.classList.contains('switcher__app--control')),
        badge,
        mode: 'idle',
        from: this.page,
        samples: [],
        hold: 0,
      };
      if (touch.control) {
        app.classList.add('is-pressed');
      } else if (app && !this.editing) {
        app.classList.add('is-pressed');
        touch.hold = window.setTimeout(() => {
          if (!touch) return;
          unpress();
          touch.mode = 'held';
          this.setEditing(true);
        }, HOLD);
      }
      return true;
    };

    tray.addEventListener('pointerdown', (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      /* Near a badge is on it, whatever else is under the finger. */
      const near = this.badgeNear(event.clientX, event.clientY);
      this.down(event, near || target.closest('.switcher__app'),
        Boolean(near || target.closest('.switcher__quit')));
    });

    window.addEventListener('pointermove', (event) => {
      if (!touch || event.pointerId !== touch.id) return;
      const dx = event.clientX - touch.x0;
      const dy = event.clientY - touch.y0;
      if (touch.mode === 'idle') {
        /* A thumb on a badge rolls as it presses: it gets twice the room. */
        const slop = touch.badge ? SLOP * 2 : SLOP;
        if (Math.abs(dx) < slop && Math.abs(dy) < slop) return;
        unpress();
        touch.mode = Math.abs(dx) > Math.abs(dy) ? 'page' : 'none';
      }
      if (touch.mode !== 'page') return;
      const { samples } = touch;
      samples.push({ x: event.clientX, t: event.timeStamp });
      while (samples.length > 2 && event.timeStamp - samples[1].t > VELOCITY_WINDOW) samples.shift();
      /* Past the first page or the last, it gives a third as much. */
      const width = tray.clientWidth || 1;
      const max = this.pageCount() - 1;
      let x = touch.from - dx / width;
      if (x < 0) x *= RESISTANCE;
      else if (x > max) x = max + (x - max) * RESISTANCE;
      this.slideTo(x, false);
      touch.at = x;
    });

    const end = (event, cancelled) => {
      if (!touch || event.pointerId !== touch.id) return;
      unpress();
      const { mode, app, control, badge, from, samples, at } = touch;
      touch = null;
      if (mode === 'page') {
        /* A flick turns one page; a slow drag, the page it was let go
           nearest. */
        const first = samples[0];
        const last = samples[samples.length - 1];
        const dt = last && first ? last.t - first.t : 0;
        const stale = !last || event.timeStamp - last.t > 90;
        const v = !cancelled && !stale && dt > 0 ? (last.x - first.x) / dt : 0;
        const target = Math.abs(v) >= FLICK ? from + (v < 0 ? 1 : -1) : Math.round(at ?? from);
        this.setPage(clamp(target, from - 1, from + 1));
        return;
      }
      if (cancelled || mode !== 'idle') return;
      if (control) {
        if (this.hooks.onControl) this.hooks.onControl(app.dataset.app, app);
      } else if (badge) this.quit(app);
      else if (app && !this.editing) {
        if (this.hooks.onPick) this.hooks.onPick(app.dataset.app, app);
      } else if (!app && this.editing) {
        this.setEditing(false);
      }
    };
    window.addEventListener('pointerup', (event) => end(event, false));
    window.addEventListener('pointercancel', (event) => end(event, true));

    /* The mouse wheel, on a desktop, turns the tray's pages as it turns the
       Home screen's (js/wheel.js): a notch a page. Asked for one past
       either end, the strip leans that way and comes back. */
    const wheelPage = wheelPager();
    let leaning = 0;
    tray.addEventListener('wheel', (event) => {
      if (event.ctrlKey || touch || !this.isOpen) return;
      event.preventDefault();
      const direction = wheelPage(event, tray.clientWidth);
      if (!direction) return;
      const target = this.page + direction;
      if (target >= 0 && target < this.pageCount()) {
        this.setPage(target);
        return;
      }
      this.strip.style.transition = `transform ${LEAN_OUT}ms ease-out`;
      this.strip.style.setProperty('--page', String(this.page + direction * LEAN));
      window.clearTimeout(leaning);
      leaning = window.setTimeout(() => {
        if (!touch) this.setPage(this.page);
      }, LEAN_OUT);
    }, { passive: false });

    if (catcher) {
      /* Unless it landed by a badge: then it is the badge's. */
      let taken = false;
      catcher.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        taken = this.takes(event);
      });
      catcher.addEventListener('pointerup', () => {
        if (!taken) this.close();
        taken = false;
      });
      catcher.addEventListener('pointercancel', () => { taken = false; });
    }
  }

  /* --------------------------------------------------------------- slider */

  setValue(value) {
    this.value = Math.min(1, Math.max(0, Math.round(value / STEP) * STEP));
    this.slider.style.setProperty('--v', String(this.value));
    this.thumb.setAttribute('aria-valuenow', String(Math.round(toSize(this.value))));
  }

  showValue(value) {
    this.valueEl.textContent = `${Math.round(toSize(value))} pt`;
  }

  /* Only the thumb drags, as on iOS 6, and it moves with the finger rather
     than jumping to it; it locks to every point on the way. The Home screen is
     laid out again when the finger lets go. */
  bindSlider() {
    let drag = null;
    const thumb = this.thumb;

    thumb.addEventListener('pointerdown', (event) => {
      if (drag || (event.pointerType === 'mouse' && event.button !== 0)) return;
      event.stopPropagation();
      try {
        thumb.setPointerCapture(event.pointerId);
      } catch {
        /* ignore */
      }
      drag = { id: event.pointerId, x0: event.clientX, v0: this.value, moved: false };
      thumb.classList.add('is-pressed');
    });

    thumb.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x0;
      if (!drag.moved && Math.abs(dx) < SLOP) return;
      drag.moved = true;
      const scale = parseFloat(getComputedStyle(this.device).getPropertyValue('--tray-s')) || 1;
      const travel = this.slider.clientWidth - THUMB * scale;
      if (travel <= 0) return;
      this.setValue(drag.v0 + dx / travel);
      this.showValue(this.value);
    });

    const finish = (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const { moved } = drag;
      drag = null;
      thumb.classList.remove('is-pressed');
      if (moved) this.showValue(toValue(setIconSize(toSize(this.value))));
    };
    thumb.addEventListener('pointerup', finish);
    thumb.addEventListener('pointercancel', finish);

    thumb.addEventListener('keydown', (event) => {
      const delta = { ArrowLeft: -STEP, ArrowDown: -STEP, ArrowRight: STEP, ArrowUp: STEP }[event.key];
      if (!delta) return;
      event.preventDefault();
      this.setValue(this.value + delta);
      this.showValue(toValue(setIconSize(toSize(this.value))));
    });
  }
}
