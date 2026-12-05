/* The lock screen.
 *
 * Shown at every launch, over a Home screen already laid out beneath it.
 * Three things answer a finger: the knob, which unlocks when it is let go at
 * the end of its well; the camera grabber, which lifts the whole lock screen
 * off the camera and lets it fall back; and nothing else -- the rest of the
 * lock screen ignores touches, as iOS 6's did.
 *
 * An alarm or the timer going off while the phone is locked is the lock
 * screen's too (`ring()`, for js/alarms.js): the alert stands between the
 * bars, with Snooze if the alarm allows it, and the well says what sliding
 * will do -- "slide to stop alarm".
 *
 * A notification that arrives while the phone is locked is listed here too
 * (`addBulletin()`, for js/nc/deliver.js): iOS 6 had no Notification Center
 * on the lock screen, but a list of its own under the clock, newest first.
 * The well then reads "slide to view", and sliding unlocks into the newest
 * one's app; a row's own icon slides along its row to unlock into that
 * one's. Unlocking empties the list -- the sheet keeps what was in it.
 *
 * The lock screen owns its own pointer listeners. They live on #lock, which
 * covers the SpringBoard, so js/input.js never sees these touches; while the
 * lock is up the SpringBoard is also `inert`.
 */

import { EASE_IN, EASE_OUT, clamp, pause, reducedMotion, scaleOf, settled, translation } from './motion.js';
import { Slider } from './slider.js';
import { audioContext } from './audio.js';
import { now as clockNow, uses24Hour } from './clock.js';
import { escapeHtml, tileHtml } from './icon-view.js';
import { stamp } from './notifications.js';

/* Everything here is a judgement unless it says otherwise: the device ships
   none of these numbers. Change them against the real thing. The knob's own
   timings are in js/slider.js. */
const TIMING = {
  barsOut: 300,         // ms: the panel slides up and the bar down on unlock
  wallpaperOut: 300,    // ms: the lock wallpaper fades from over the Home screen
  iconsIn: 450,         // ms: the Home screen's icons fly in to their slots
  iconSpread: 1,        // icons start this many times further from the centre than their slots
  dockIn: 450,          // ms: the dock rises back in from below the screen
  backlightOff: 180,    // ms: Sleep fades the screen to black
  dark: 450,            // ms: it stays dark ...
  backlightOn: 300,     // ms: ... and comes back up on the lock screen
  hop: 40,              // pt: how high a tap on the camera grabber throws the lock screen
  gravity: 0.0033,      // pt/ms^2: how the lifted lock screen falls back
  bounce: 0.35,         // speed kept at each bounce as it lands
  settle: 2,            // pt: a bounce lower than this is not drawn
};

const SLOP = 8;                 // px before a touch is a drag, as in js/input.js
/* SpringBoard's own words for the well while a notification waits
   (SpringBoard.strings, REMOTE_NOTIFICATIONS_LOCK_LABEL). */
const VIEW_LABEL = 'slide to view';
/* How far along its row an icon must be let go to count: a judgement. */
const ROW_ENOUGH = 0.8;
/* The clock Settings keeps (js/clock.js): 'h23' when 24-Hour Time is on,
   which it is by default where the locale keeps a 24-hour clock. */
const hourCycle = () => (uses24Hour() ? 'h23' : 'h12');

/* iOS 6's lock screen clock: no AM/PM, no leading zero. */
export function formatTime(date, cycle = hourCycle()) {
  const hours = date.getHours();
  const shown = cycle === 'h23' || cycle === 'h24' ? hours : hours % 12 || 12;
  return `${shown}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/* "Thursday, September 24", as the panel prints it. */
export const formatDate = (date) =>
  date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

/* A UI sound, through the one audio context they all share (js/audio.js). Web Audio, because iOS lets a page make a sound only from
   inside a touch: the file is decoded at launch and the context resumed by
   the touch that plays it, so the sound starts on that very frame. */
class Sound {
  constructor(url) {
    this.url = url;
    this.buffer = null;
    this.ctx = audioContext();
    this.ready = fetch(url)
      .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(response.status)))
      .then((data) => this.ctx && new Promise((resolve, reject) =>
        this.ctx.decodeAudioData(data, resolve, reject)))
      .then((buffer) => { this.buffer = buffer || null; })
      .catch(() => { this.buffer = null; });
  }

  /* Call from inside a touch or a key press. */
  wake() {
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  play() {
    this.wake();
    if (this.ctx && this.buffer) {
      const source = this.ctx.createBufferSource();
      source.buffer = this.buffer;
      source.connect(this.ctx.destination);
      source.start(0);
      return;
    }
    try {
      new Audio(this.url).play().catch(() => {});
    } catch (error) { /* no sound, then */ }
  }
}

export class LockScreen {
  /* refs: the #lock pieces and the Home screen parts the unlock animates.
     options.now: a function returning the Date to show -- the phone's clock
     (js/clock.js) unless a test freezes it.
     options.blocked: true while something covers the lock screen -- the
     screen powered off -- so its keys and touches are not the lock's. */
  constructor(refs, paging, options = {}) {
    this.refs = refs;
    this.paging = paging;
    this.now = options.now || clockNow;
    this.onUnlock = options.onUnlock || (() => {});
    /* Called once the screen is dark after Sleep, to put the Home screen
       straight -- close a folder, leave edit mode -- where nobody sees it. */
    this.onSleep = options.onSleep || (() => {});
    /* Called, once unlocked, with the notification the phone was unlocked
       for: its app comes to the front. */
    this.onView = options.onView || (() => {});
    this.bulletins = [];      // what arrived while locked, newest first
    this.viewing = null;      // the one the unlock is for
    this.list = null;
    this.blocked = options.blocked || (() => false);
    this.behind = options.behind || (() => false);
    this.slider = new Slider({ well: refs.well, knob: refs.knob, label: refs.label });
    this.sound = new Sound('sounds/unlock.wav');
    this.lockSound = new Sound('sounds/lock.wav');

    this.active = false;
    this.unlocking = false;
    this.sleeping = false;
    this.gesture = null;
    this.sheetAnim = null;
    this.tick = 0;
    this.ringing = null;
    this.labelTexts = [...refs.well.querySelectorAll('.slider__text')];
    this.restingLabel = this.labelTexts.length ? this.labelTexts[0].textContent : '';

    this.onDown = this.onDown.bind(this);
    this.onMove = this.onMove.bind(this);
    this.onUp = this.onUp.bind(this);
    this.onCancel = this.onCancel.bind(this);

    refs.lock.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onCancel);
    window.addEventListener('keydown', (event) => this.onKey(event));
    refs.lock.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.active) this.updateClock();
    });
  }

  /* Clock ------------------------------------------------------------ */

  updateClock() {
    const now = this.now();
    const time = formatTime(now);
    const date = formatDate(now);
    for (const el of this.refs.times) el.textContent = time;
    for (const el of this.refs.dates) el.textContent = date;

    window.clearTimeout(this.tick);
    if (!this.active) return;
    /* On the minute, as the device turns it over -- not a minute from now. */
    const wait = 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 20;
    this.tick = window.setTimeout(() => this.updateClock(), wait);
  }

  /* Showing and hiding ------------------------------------------------ */

  show() {
    const { lock, device, springboard, appLayer, assistiveTouch } = this.refs;
    this.endRing();
    this.cancelAll();
    this.clearBulletins();
    this.active = true;
    this.unlocking = false;
    lock.classList.remove('is-unlocking');
    lock.style.opacity = '';
    lock.hidden = false;
    device.classList.add('is-locked');
    springboard.inert = true;
    appLayer.inert = true;
    assistiveTouch.inert = true;
    this.slider.reset();
    this.setSheet(0);
    this.updateClock();
    if (this.arrivedDark) {
      this.bulletins = this.arrivedDark;
      this.arrivedDark = null;
      this.drawBulletins();
    }
  }

  /* The Sleep button, pressed on the Home screen: the lock sound, the
     screen goes dark, and it comes back up locked. A real iPhone would stay
     dark until the Home button; the simulator has no screen-off state (the
     owner's choice), so it wakes itself, as if Home were pressed at once.
     Call from inside a touch or a key press, or the sound cannot play. */
  sleep() {
    if (this.active || this.sleeping) return;
    this.sleeping = true;
    this.lockSound.play();
    const { backlight } = this.refs;
    backlight.hidden = false;
    const off = backlight.animate([{ opacity: 0 }, { opacity: 1 }],
      { duration: TIMING.backlightOff, easing: 'ease-in', fill: 'forwards' });
    settled([off], TIMING.backlightOff)
      .then(() => {
        this.onSleep();
        this.show();
        return pause(TIMING.dark);
      })
      .then(() => {
        const on = backlight.animate([{ opacity: 1 }, { opacity: 0 }],
          { duration: TIMING.backlightOn, easing: 'ease-out', fill: 'forwards' });
        return settled([on], TIMING.backlightOn);
      })
      .then(() => {
        for (const a of backlight.getAnimations()) a.cancel();
        backlight.hidden = true;
        this.sleeping = false;
      });
  }

  finish() {
    const { lock, device, springboard, appLayer, assistiveTouch } = this.refs;
    this.endRing();
    this.cancelAll();
    this.active = false;
    this.unlocking = false;
    window.clearTimeout(this.tick);
    lock.hidden = true;
    lock.classList.remove('is-unlocking');
    lock.style.opacity = '';
    device.classList.remove('is-locked');
    springboard.inert = this.behind();
    appLayer.inert = this.blocked();
    assistiveTouch.inert = this.blocked();
    this.slider.reset();
    this.setSheet(0);
    const viewing = this.viewing;
    this.clearBulletins();
    this.onUnlock();
    if (viewing) this.onView(viewing);
  }

  /* Notifications ------------------------------------------------------ */

  /* One arrived while locked. Newest first; the well says what sliding
     will do. Drawn from Apple's pieces: the first alone in
     BulletinListLockScreenFirstAlertBG, more as rows ruled with
     AwayBulletinListCellSeparator. Sizes are from a capture of the same list
     on iOS 5 (GSMArena's review; see the SOURCES.md of refrence/web
     screenshots/notification center/) and good to a point or two. */
  addBulletin(item) {
    /* The screen is dark on its way here (`sleep()`): it is kept, and is on
       the list when the lock screen comes up. */
    if (!this.active) {
      if (this.sleeping) this.arrivedDark = [item, ...(this.arrivedDark || [])];
      return;
    }
    this.bulletins = [item, ...this.bulletins.filter((other) => other.id !== item.id)];
    this.drawBulletins();
  }

  /* Those `keep` no longer answers for have been cleared elsewhere. */
  pruneBulletins(keep) {
    const left = this.bulletins.filter((item) => keep(item.id));
    if (left.length === this.bulletins.length) return;
    this.bulletins = left;
    this.drawBulletins();
  }

  clearBulletins() {
    this.bulletins = [];
    this.viewing = null;
    this.rowDrag = null;
    if (this.list) this.list.remove();
    this.list = null;
    if (!this.ringing) this.setLabel(null);
  }

  drawBulletins() {
    const { sheet } = this.refs;
    if (!this.bulletins.length) {
      if (this.list) this.list.remove();
      this.list = null;
      if (!this.ringing) this.setLabel(null);
      return;
    }
    if (!this.list) {
      this.list = document.createElement('div');
      this.list.className = 'lock__bulletins';
      sheet.appendChild(this.list);
    }
    const wall = this.now();
    const h24 = uses24Hour();
    const ctx = { date: wall };
    this.list.classList.toggle('lock__bulletins--one', this.bulletins.length === 1);
    this.list.innerHTML = this.bulletins.map((item) =>
      `<div class="lock-bulletin" data-id="${item.id}">` +
        '<span class="lock-bulletin__well"><span class="lock-bulletin__hint">slide to view</span></span>' +
        `<span class="lock-bulletin__icon" role="button" aria-label="Slide to view">${tileHtml(item.app, ctx)}</span>` +
        '<span class="lock-bulletin__words">' +
          `<span class="lock-bulletin__title">${escapeHtml(item.title)}</span>` +
          `<span class="lock-bulletin__when">${escapeHtml(stamp(item.at, wall.getTime(), { h24 }))}</span>` +
          (item.subtitle ? `<span class="lock-bulletin__subtitle">${escapeHtml(item.subtitle)}</span>` : '') +
          (item.message ? `<span class="lock-bulletin__text">${escapeHtml(item.message)}</span>` : '') +
        '</span>' +
      '</div>').join('');
    if (!this.ringing) this.setLabel(VIEW_LABEL);
  }

  /* A row's icon, slid along its row: let go far enough, the phone unlocks
     for that notification. */
  rowDown(event, icon) {
    const row = icon.closest('.lock-bulletin');
    const item = this.bulletins.find((other) => String(other.id) === row.dataset.id);
    if (!item) return;
    event.preventDefault();
    const travel = Math.max(1, row.clientWidth - icon.offsetLeft * 2 - icon.offsetWidth);
    this.rowDrag = { id: event.pointerId, x0: event.clientX, row, icon, item, travel, x: 0 };
    row.classList.add('is-sliding');
  }

  rowMove(event) {
    const drag = this.rowDrag;
    if (!drag || event.pointerId !== drag.id) return false;
    drag.x = clamp(event.clientX - drag.x0, 0, drag.travel);
    drag.icon.style.transform = `translate3d(${drag.x}px, 0, 0)`;
    drag.row.style.setProperty('--slid', String(drag.x / drag.travel));
    return true;
  }

  rowUp(event, cancelled) {
    const drag = this.rowDrag;
    if (!drag || event.pointerId !== drag.id) return false;
    this.rowDrag = null;
    if (!cancelled && drag.x >= drag.travel * ROW_ENOUGH) {
      this.sound.wake();
      this.viewing = drag.item;
      this.unlock();
      return true;
    }
    const back = drag.icon.animate(
      [{ transform: `translate3d(${drag.x}px, 0, 0)` }, { transform: 'translate3d(0, 0, 0)' }],
      { duration: 250, easing: EASE_OUT });
    drag.icon.style.transform = '';
    drag.row.style.removeProperty('--slid');
    settled([back], 250).then(() => drag.row.classList.remove('is-sliding'));
    return true;
  }

  /* Ringing ------------------------------------------------------------ */

  /* An alarm or the timer is going off and the phone is locked. The alert
     comes up between the bars -- its title, and Snooze if `snooze` -- and
     the well reads `label`. Resolves 'snooze' for the button, 'stop' when
     the knob is slid, which also unlocks, as it did. What the alert looked
     like here is from memory of the phone and from MobileTimer's strings
     (ALARM_LOCK_LABEL, TIMER_LOCK_LABEL): no capture of it was found. */
  ring({ title, snooze, label }) {
    this.endRing();
    return new Promise((resolve) => {
      const panel = document.createElement('div');
      panel.className = 'lock__alert';
      panel.innerHTML =
        '<div class="alert" role="alertdialog"><h2 class="alert__title"></h2>' +
          (snooze ? '<div class="alert__buttons"><button class="alert__button" type="button">Snooze</button></div>' : '') +
        '</div>';
      panel.querySelector('.alert__title').textContent = title;
      const button = panel.querySelector('.alert__button');
      if (button) {
        button.addEventListener('pointerdown', () => button.classList.add('is-pressed'));
        button.addEventListener('pointercancel', () => button.classList.remove('is-pressed'));
        button.addEventListener('pointerleave', () => button.classList.remove('is-pressed'));
        button.addEventListener('pointerup', () => {
          if (button.classList.contains('is-pressed')) this.endRing('snooze');
        });
      }
      this.refs.sheet.appendChild(panel);
      this.refs.sheet.classList.add('is-ringing');
      this.ringing = { panel, resolve };
      this.setLabel(label);
    });
  }

  endRing(answer = 'stop') {
    const ringing = this.ringing;
    if (!ringing) return;
    this.ringing = null;
    ringing.panel.remove();
    this.refs.sheet.classList.remove('is-ringing');
    this.setLabel(this.bulletins.length ? VIEW_LABEL : null);
    ringing.resolve(answer);
  }

  /* What the well says: `text`, or "slide to unlock" again. A longer line
     is set smaller to fit the well, as UIKit shrank a label to its width. */
  setLabel(text) {
    const ROOM = 156;    // of the label's 166 units
    const SIZE = 20.85;  // css/lock-bars.css
    for (const el of this.labelTexts) {
      el.textContent = text || this.restingLabel;
      el.style.fontSize = '';
      const width = text && el.getComputedTextLength ? el.getComputedTextLength() : 0;
      if (width > ROOM) el.style.fontSize = `${(SIZE * ROOM) / width}px`;
    }
  }

  cancelAll() {
    this.slider.cancel();
    if (this.sheetAnim) this.sheetAnim.cancel();
    this.sheetAnim = null;
    for (const a of this.unlockAnims || []) a.cancel();
    this.unlockAnims = [];
  }

  /* The sheet ---------------------------------------------------------- */

  setSheet(y) {
    this.sheetY = y;
    this.refs.sheet.style.transform = y ? `translate3d(0, ${y}px, 0)` : '';
  }

  catchSheet() {
    if (!this.sheetAnim) return this.sheetY || 0;
    const y = translation(this.refs.sheet).y;
    this.sheetAnim.cancel();
    this.sheetAnim = null;
    this.setSheet(y);
    return y;
  }

  /* The lock screen falls back onto the camera from `lift` px up -- or is
     first thrown up by `throwTo` px, for a tap -- and bounces as it lands.
     Gravity, so a higher lift falls for longer and lands harder. */
  drop(lift, throwTo = 0) {
    const s = this.scale();
    const g = TIMING.gravity * s;
    const frames = [];
    const times = [];
    let t = 0;
    let y = -lift;
    frames.push({ y, easing: EASE_OUT });
    times.push(0);
    if (throwTo) {
      const up = throwTo - lift;
      t += Math.sqrt((2 * up) / g);
      y = -throwTo;
      frames.push({ y, easing: EASE_IN });
      times.push(t);
    } else {
      frames[0].easing = EASE_IN;
    }
    const height = -y;
    t += Math.sqrt((2 * height) / g);
    frames.push({ y: 0, easing: EASE_OUT });
    times.push(t);
    /* Each landing keeps some of its speed, and so a quarter as much height,
       give or take, as the fall before it. */
    let bounce = height * TIMING.bounce * TIMING.bounce;
    while (bounce >= TIMING.settle * s) {
      const half = Math.sqrt((2 * bounce) / g);
      frames.push({ y: -bounce, easing: EASE_IN });
      times.push(t += half);
      frames.push({ y: 0, easing: EASE_OUT });
      times.push(t += half);
      bounce *= TIMING.bounce * TIMING.bounce;
    }

    this.setSheet(0);
    if (!t) return;
    this.sheetAnim = this.refs.sheet.animate(
      frames.map((f, i) => ({
        transform: `translate3d(0, ${f.y}px, 0)`,
        offset: times[i] / t,
        easing: f.easing,
      })),
      { duration: t });
    const anim = this.sheetAnim;
    anim.finished.then(() => { if (this.sheetAnim === anim) this.sheetAnim = null; }).catch(() => {});
  }

  scale() {
    return scaleOf(this.refs.device);
  }

  /* Touches ------------------------------------------------------------ */

  onDown(event) {
    if (!this.active || this.unlocking || this.sleeping || this.blocked()) return;
    if (this.gesture || this.slider.drag) return;
    const { knob, grabber } = this.refs;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (event.pointerType === 'mouse') this.sound.wake();

    const rowIcon = this.rowDrag ? null : target.closest('.lock-bulletin__icon');
    if (rowIcon) {
      this.rowDown(event, rowIcon);
    } else if (knob.contains(target)) {
      event.preventDefault();
      this.slider.grab(event);
    } else if (grabber.contains(target)) {
      event.preventDefault();
      this.gesture = {
        kind: 'grabber',
        id: event.pointerId,
        startY: event.clientY,
        from: this.catchSheet(),
        moved: false,
      };
    }
  }

  onMove(event) {
    if (this.rowMove(event)) return;
    if (this.slider.move(event)) return;
    const g = this.gesture;
    if (!g || event.pointerId !== g.id) return;
    const dy = event.clientY - g.startY;
    if (Math.abs(dy) > SLOP) g.moved = true;
    if (!g.moved) return;
    /* Only up: the lock screen cannot be pulled below the bottom edge. */
    this.setSheet(clamp(g.from + dy, -this.refs.lock.clientHeight, 0));
  }

  onUp(event) {
    if (this.rowUp(event, false)) return;
    const atEnd = this.slider.release(event);
    if (atEnd !== null) {
      /* A lifting finger is what lets iOS make a sound: wake it here. */
      this.sound.wake();
      if (atEnd) {
        /* "slide to view": the newest of what is waiting. */
        if (!this.ringing && this.bulletins.length) [this.viewing] = this.bulletins;
        this.unlock();
      }
      return;
    }
    const g = this.gesture;
    if (!g || event.pointerId !== g.id) return;
    this.gesture = null;
    if (!g.moved && !g.from) {
      this.drop(0, TIMING.hop * this.scale());
    } else {
      this.drop(-this.sheetY);
    }
  }

  onCancel(event) {
    if (this.rowUp(event, true)) return;
    if (this.slider.release(event, true) !== null) return;
    const g = this.gesture;
    if (!g || event.pointerId !== g.id) return;
    this.gesture = null;
    this.drop(-this.sheetY);
  }

  /* Keyboard: on a desktop, the arrow, Return or the space bar slides the
     knob the rest of the way. */
  onKey(event) {
    if (!this.active || this.unlocking || this.sleeping || this.blocked()) return;
    if (this.gesture || this.slider.drag) return;
    if (event.key !== 'ArrowRight' && event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    this.sound.wake();
    this.unlocking = true;
    this.slider.runToEnd().then(() => {
      this.unlocking = false;
      this.unlock();
    });
  }

  /* The mouse wheel, on a desktop, over the well (js/slider.js): arriving
     at the end unlocks. */
  onWheel(event) {
    if (!this.active || this.unlocking || this.sleeping || this.blocked()) return;
    if (this.gesture) return;
    if (!this.slider.wheel(event)) return;
    this.sound.wake();
    this.unlocking = true;
    this.slider.arrived().then(() => {
      this.unlocking = false;
      this.unlock();
    });
  }

  /* Unlocking ---------------------------------------------------------- */

  unlock() {
    if (!this.active || this.unlocking) return;
    this.unlocking = true;
    /* Slid while something rang: that is what stops it. */
    this.endRing('stop');
    this.sound.play();
    const { lock } = this.refs;
    lock.classList.add('is-unlocking');

    if (reducedMotion()) {
      this.unlockAnims = [lock.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' })];
      settled(this.unlockAnims, 200).then(() => this.finish());
      return;
    }

    const { lcd, bar, backdrop } = this.refs;
    const shadow = 3 * this.scale();
    const anims = [
      lcd.animate(
        [{ transform: 'translate3d(0, 0, 0)' },
         { transform: `translate3d(0, ${-(lcd.offsetTop + lcd.offsetHeight + shadow)}px, 0)` }],
        { duration: TIMING.barsOut, easing: 'ease-in', fill: 'forwards' }),
      bar.animate(
        [{ transform: 'translate3d(0, 0, 0)' },
         { transform: `translate3d(0, ${bar.offsetHeight + shadow}px, 0)` }],
        { duration: TIMING.barsOut, easing: 'ease-in', fill: 'forwards' }),
      backdrop.animate(
        [{ opacity: 1 }, { opacity: 0 }],
        { duration: TIMING.wallpaperOut, easing: 'ease-in-out', fill: 'forwards' }),
      ...this.flyIn(),
    ];
    this.unlockAnims = anims;
    const longest = Math.max(TIMING.barsOut, TIMING.wallpaperOut, TIMING.iconsIn, TIMING.dockIn);
    settled(anims, longest).then(() => this.finish());
  }

  /* The Home screen comes in as the lock screen goes: each icon on the page
     showing flies in to its slot from twice as far out from the centre, the
     dock rises from below the screen, the page dots fade up. Each icon is
     animated on its own .icon, the layer its position already lives on. */
  flyIn() {
    const { springboard, icons, dock, dots } = this.refs;
    const w = springboard.clientWidth;
    const h = springboard.clientHeight;
    const page = Math.max(0, this.paging.index - 1);
    const left = page * w;
    const anims = [];

    for (const icon of icons.children) {
      if (!icon.classList.contains('icon')) continue;
      const x = parseFloat(icon.style.getPropertyValue('--x'));
      const y = parseFloat(icon.style.getPropertyValue('--y'));
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (x + icon.offsetWidth <= left || x >= left + w) continue;
      const dx = (x - left + icon.offsetWidth / 2 - w / 2) * TIMING.iconSpread;
      const dy = (y + icon.offsetHeight / 2 - h / 2) * TIMING.iconSpread;
      anims.push(icon.animate(
        [{ transform: `translate3d(${x + dx}px, ${y + dy}px, 0)` },
         { transform: `translate3d(${x}px, ${y}px, 0)` }],
        { duration: TIMING.iconsIn, easing: EASE_OUT }));
    }

    anims.push(dock.animate(
      [{ transform: `translate3d(0, ${dock.offsetHeight}px, 0)` }, { transform: 'translate3d(0, 0, 0)' }],
      { duration: TIMING.dockIn, easing: EASE_OUT }));
    anims.push(dots.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: TIMING.iconsIn, easing: 'ease-in' }));
    return anims;
  }
}
