/* One pointer pipeline for the whole Home screen.
 *
 * A finger that lands on an icon can turn into four different things: a tap,
 * a page swipe, a long press that starts edit mode, or a drag that rearranges
 * the screen. Deciding that in one place is what keeps them from fighting.
 *
 * While a folder is open only the folder is live. A touch anywhere else --
 * the dimmed icons, the dock, the folder's own icon -- closes it when the
 * finger lifts, and nothing pages.
 *
 * An upward swipe on a Home screen page lifts the screen off the app
 * switcher's tray (js/switcher.js), following the finger. While the tray is
 * up the Home screen above it is not live: a drag moves it back down, and
 * any other touch drops it when the finger lifts.
 */

import { alertIsOpen } from './alert.js';
import { wheelPager } from './wheel.js';

const SLOP = 8;       /* px before a touch stops being a tap */
const HOLD = 760;     /* ms before a press becomes edit mode */
const TAP_FLASH = 90; /* ms a tap keeps its highlight after release */
const VELOCITY_WINDOW = 100; /* ms of movement a flick's speed is read over */
const STALE = 90;     /* ms a finger can rest before lifting and still flick */
/* A delete badge is 30pt of artwork. A tap this many points from its middle
   is a tap on it, where it would otherwise fall on the wallpaper and stop
   the wobble: a 44pt target. Judged. */
const BADGE_REACH = 22;
/* The finger's speed over its last few moves, in px per ms. Two events alone
   are too noisy: one late event reads as a stop, one early one as a lunge. */
function velocityOf(samples, axis = 'x') {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  const first = samples.find((s) => last.t - s.t <= VELOCITY_WINDOW) || samples[0];
  const dt = last.t - first.t;
  return dt > 0 ? (last[axis] - first[axis]) / dt : 0;
}

/* `launch(id, el)` opens an app out of the icon or result `el`, and says
   whether there was anything to open; an app with nothing to open just
   flashes. `blocked()` is true while something covers the Home screen --
   the lock screen, the power-down screen, an open app -- and then every key
   is theirs. */
/* Without a switcher, an upward swipe does nothing. */
const NO_SWITCHER = {
  isOpen: false, beginDrag() {}, dragBy() {}, endDrag() {}, close() {}, takes: () => false,
};

export function bindInput({
  refs, springboard, paging, editMode, spotlight, folders, switcher = NO_SWITCHER,
  launch = () => false, blocked = () => false,
}) {
  let touch = null;

  const clearPress = (delay = 0) => {
    if (!touch || !touch.iconEl) return;
    const el = touch.iconEl;
    if (delay) window.setTimeout(() => el.classList.remove('is-pressed'), delay);
    else el.classList.remove('is-pressed');
  };

  const cancelHold = () => {
    if (touch && touch.holdTimer) {
      window.clearTimeout(touch.holdTimer);
      touch.holdTimer = 0;
    }
  };

  /* The icon whose delete badge a touch just missed, in edit mode. Only a
     tap there counts for the badge -- moved, the touch is whatever it would
     have been -- and never a touch on another icon's artwork. */
  function nearBadge(event) {
    if (!editMode.active) return null;
    const tile = event.target.closest('.icon__tile');
    const root = folders.isOpen ? refs.folderIcons : refs.springboard;
    let nearest = null;
    let reach = BADGE_REACH * (springboard.metrics.scale || 1);
    for (const badge of root.querySelectorAll('.icon--removable .icon__badge')) {
      const box = badge.getBoundingClientRect();
      if (!box.width) continue;
      const d = Math.hypot(
        event.clientX - (box.left + box.width / 2), event.clientY - (box.top + box.height / 2));
      if (d < reach) {
        reach = d;
        nearest = badge.closest('.icon');
      }
    }
    return nearest && (!tile || nearest.contains(tile)) ? nearest : null;
  }

  function onDown(event) {
    if (touch || alertIsOpen()) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    /* The search field and a folder's name field are left to themselves:
       a tap gives one the focus, and the focus raises the simulator's
       keyboard (js/keyboard.js) -- never the phone's. */
    if (event.target.closest('.spotlight__bar, .folder__field')) return;
    folders.blurName();

    /* With the switcher's tray up, the Home screen is only something to
       push back down. */
    if (switcher.isOpen) {
      /* Unless the finger came down just over the tray's edge, beside a
         quit badge it was aimed at: that touch is the tray's. */
      if (switcher.takes(event)) return;
      touch = {
        pointerId: event.pointerId, x0: event.clientX, y0: event.clientY, t0: event.timeStamp,
        samples: [], mode: 'idle', switcher: true, holdTimer: 0,
      };
      return;
    }

    /* A finger on a page still gliding stops it, and does nothing else:
       lifted without moving, the page settles on the nearest one. */
    const caught = !folders.isOpen && paging.catch();

    const near = caught ? null : nearBadge(event);
    const outside = folders.isOpen && !near && !event.target.closest('.folder');
    const badge = outside ? null : event.target.closest('.icon__badge');
    const result = event.target.closest('.result');
    /* With a folder open, only its own icons are live, however the touch
       came to be let in. */
    const live = !folders.isOpen || Boolean(event.target.closest('.folder'));
    const iconEl = live ? event.target.closest('.icon') : null;

    touch = {
      pointerId: event.pointerId,
      x0: event.clientX,
      y0: event.clientY,
      t0: event.timeStamp,
      samples: [],
      mode: 'idle',
      caught,
      outside,
      iconEl: badge || caught ? null : iconEl,
      id: iconEl && !caught ? iconEl.dataset.app : null,
      badge: Boolean(badge) && !caught,
      /* The icon a tap here deletes: the badge's own, or the one whose
         badge it only just missed. */
      doomed: caught ? null : (badge ? badge.closest('.icon') : near),
      result: caught ? null : result,
      holdTimer: 0,
    };

    if (touch.result) touch.result.classList.add('is-pressed');
    if (touch.iconEl) touch.iconEl.classList.add('is-pressed');

    if (touch.iconEl) {
      touch.holdTimer = window.setTimeout(() => {
        touch.holdTimer = 0;
        clearPress();
        editMode.enter();
        touch.mode = 'drag';
        editMode.startDrag(touch.id, touch.x0, touch.y0);
      }, HOLD);
    }
  }

  function onMove(event) {
    if (!touch || event.pointerId !== touch.pointerId) return;

    const dx = event.clientX - touch.x0;
    const dy = event.clientY - touch.y0;

    if (touch.mode === 'idle') {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      cancelHold();
      clearPress();
      if (touch.result) touch.result.classList.remove('is-pressed');

      if (touch.switcher) {
        touch.mode = Math.abs(dy) > Math.abs(dx) ? 'switcher' : 'none';
        if (touch.mode === 'switcher') switcher.beginDrag();
      } else if (touch.outside) {
        touch.mode = 'none';
      } else if (editMode.active && touch.id && !touch.badge) {
        touch.mode = 'drag';
        editMode.startDrag(touch.id, event.clientX, event.clientY);
      } else if (!folders.isOpen && Math.abs(dx) > Math.abs(dy)) {
        touch.mode = 'page';
        paging.beginDrag();
      } else if (!folders.isOpen && !editMode.active && !touch.caught && paging.index > 0 && dy < 0) {
        touch.mode = 'switcher';
        switcher.beginDrag();
      } else {
        touch.mode = 'none';
      }
    }

    if (touch.mode === 'page' || touch.mode === 'switcher') {
      const samples = touch.samples;
      samples.push({ x: event.clientX, y: event.clientY, t: event.timeStamp });
      while (samples.length > 2 && event.timeStamp - samples[1].t > VELOCITY_WINDOW) samples.shift();
      if (touch.mode === 'page') paging.dragBy(dx);
      else switcher.dragBy(dy);
    } else if (touch.mode === 'drag') {
      editMode.moveDrag(event.clientX, event.clientY);
    }
  }

  function onUp(event) {
    if (!touch || event.pointerId !== touch.pointerId) return;
    cancelHold();

    if (touch.mode === 'switcher') {
      const last = touch.samples[touch.samples.length - 1];
      const stale = !last || event.timeStamp - last.t > STALE;
      switcher.endDrag(stale ? 0 : velocityOf(touch.samples, 'y'));
    } else if (touch.switcher) {
      switcher.close();
    } else if (touch.outside) {
      folders.close();
    } else if (touch.mode === 'page') {
      /* A finger that stopped before lifting should not flick. */
      const last = touch.samples[touch.samples.length - 1];
      const stale = !last || event.timeStamp - last.t > STALE;
      paging.endDrag(stale ? 0 : velocityOf(touch.samples));
    } else if (touch.caught) {
      paging.goTo(paging.position);
    } else if (touch.mode === 'drag') {
      editMode.endDrag();
    } else if (touch.mode === 'idle') {
      if (touch.doomed && editMode.active) {
        editMode.confirmDelete(touch.doomed.dataset.app);
      } else if (touch.id && springboard.isFolder(touch.id)) {
        folders.open(touch.id);
      } else if (touch.id && !editMode.active) {
        launch(touch.id, touch.iconEl);
      } else if (!touch.id && editMode.active) {
        editMode.exit();
      } else if (!touch.id && paging.index === 0) {
        refs.searchInput.blur();
        if (touch.result) launch(touch.result.dataset.app, touch.result);
      }
      clearPress(TAP_FLASH);
    } else {
      clearPress();
    }

    if (touch.result) {
      const result = touch.result;
      window.setTimeout(() => result.classList.remove('is-pressed'), TAP_FLASH);
    }
    touch = null;
  }

  function onCancel(event) {
    if (!touch || event.pointerId !== touch.pointerId) return;
    cancelHold();
    clearPress();
    if (touch.result) touch.result.classList.remove('is-pressed');
    if (touch.mode === 'page') paging.endDrag(0);
    else if (touch.mode === 'switcher') switcher.endDrag(0);
    else if (touch.caught) paging.goTo(paging.position);
    if (touch.mode === 'drag') editMode.endDrag();
    touch = null;
  }

  /* The mouse wheel, on a desktop, turns the pages: down or right for the
     next, up or left for the one before, Spotlight included -- or the
     other way round, as Settings has it (js/wheel.js). A notch is a page. */
  const wheelPage = wheelPager();

  function onWheel(event) {
    if (event.ctrlKey) return;   /* the browser's zoom */
    if (touch || alertIsOpen() || blocked() || folders.isOpen || switcher.isOpen) return;

    const vertical = Math.abs(event.deltaY) >= Math.abs(event.deltaX);
    /* A long list of results scrolls, as it always has. */
    const results = refs.results;
    if (vertical && results.contains(event.target) && results.scrollHeight > results.clientHeight) return;
    event.preventDefault();

    const direction = wheelPage(event, refs.springboard.clientWidth);
    if (!direction) return;
    /* From the page the track is going to, so quick notches add up. */
    const target = paging.index + direction;
    if (target < 0 || target > paging.max) paging.bump(direction);
    else paging.goTo(target);
  }

  refs.springboard.addEventListener('wheel', onWheel, { passive: false });
  refs.springboard.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);

  /* A Spotlight result's highlight goes away after its tap. */
  refs.results.addEventListener('pointerup', (event) => {
    const row = event.target.closest('.result');
    if (row) window.setTimeout(() => row.classList.remove('is-pressed'), TAP_FLASH);
  });

  /* Escape is the Home button: it closes a folder first, then leaves edit
     mode. Keys typed into a field belong to the field, and while the Home
     screen is covered every key belongs to what covers it -- an alert
     included, which has to be answered before anything under it moves. */
  window.addEventListener('keydown', (event) => {
    if (blocked() || alertIsOpen()) return;
    if (event.target instanceof HTMLInputElement) return;
    if (event.key === 'Escape') {
      if (switcher.isOpen) switcher.close();
      else if (folders.isOpen) folders.close();
      else if (editMode.active) editMode.exit();
      return;
    }
    if (folders.isOpen || switcher.isOpen) return;
    if (event.key === 'ArrowRight') paging.goTo(Math.min(paging.index + 1, paging.max));
    if (event.key === 'ArrowLeft') paging.goTo(Math.max(paging.index - 1, 0));
  });
}
