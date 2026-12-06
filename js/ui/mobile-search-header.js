/* Search chrome for the phone's pushed category screen.
 *
 * In a theme whose search shelf is a row of its own (iOS 6), the shelf has two
 * lives, the two a 2012 UISearchBar had:
 *
 * - At rest it is the grid's table header. Scrolling carries it up one pixel
 *   for one until the opaque bar row has covered it.
 * - Editing, it is UISearchDisplayController's bar. The bar row lifts away,
 *   the shelf and the grid rise with it, Cancel slides in beside the field,
 *   and the grid is dimmed until something is typed. Cancel, or a tap on the
 *   dimming, clears the search and brings the bar back. Dismissing the
 *   keyboard does not: the search stays up, results and all, until Cancel.
 *
 * Desktop and flat mobile themes dissolve the shelf with display: contents,
 * and none of this runs for them. */

import { $ } from "../lib/dom.js";
import { isDesktop, onLayoutChange } from "./layout.js";
import { onThemeChange } from "../theme/theme-manager.js";

/* UIKit's standard animation, which the search display controller used for
   the bar, the Cancel button and the dimming alike. Every part of the change
   is driven from here, so the one pair of numbers covers all of them. */
const DURATION = 300;
const EASING = "ease-in-out";

let view = null;
let nav = null;
let toprow = null;
let row = null;
let bar = null;
let input = null;
let cancel = null;
let dim = null;
let scroll = null;
let onCancel = null;

let shelved = false;
let distance = 0;
let lastOffset = -1;
let measureFrame = 0;
let searching = false;
let settleTimer = 0;
let dimTimer = 0;

const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* Desktop and flat mobile themes dissolve the wrapper with display: contents,
   so they retain their existing toolbar geometry.

   Asking costs a style flush, and one on every frame of a flick is the same
   hitch the cached height below exists to avoid -- so the handlers that fire
   once per gesture ask outright, and the scroll path reads the answer they
   leave behind. Only a theme, layout or window change can alter it, and each
   of those asks again at once rather than waiting for its measuring frame,
   because a scroll event can arrive before that frame does. */
function hasShelf() {
  shelved = !isDesktop() && getComputedStyle(row).display !== "contents";
  return shelved;
}

/** How far scrolling has carried the shelf up behind the bar. */
function shelfOffset() {
  if (searching) return 0;
  /* The grid is hidden during boot, so the first useful measurement may be
     the first scroll. Cache it from then on: forcing a layout read on every
     frame was the source of visible hitching during a fast flick. */
  if (!distance) distance = row.offsetHeight;
  return Math.min(Math.max(scroll.scrollTop, 0), distance);
}

function place(offset) {
  if (offset === lastOffset) return;
  lastOffset = offset;
  row.style.transform = "translate3d(0, " + -offset + "px, 0)";
}

function sync() {
  if (!shelved) {
    row.style.removeProperty("transform");
    distance = 0;
    lastOffset = -1;
    return;
  }
  const offset = shelfOffset();
  if (offset === lastOffset) return;
  /* A finger on the grid outranks the tail of a lift: while one is still
     running the band has to track the finger, not ease toward a target the
     reader has already scrolled away from. */
  if (settleTimer) row.style.removeProperty("transition");
  place(offset);
}

/* ----------------------------------------------------------- editing state */

const moving = () => [nav, scroll, row, toprow, bar, cancel];

/* The three properties this file animates, and so the only three it may end
   early. A theme is free to animate anything else on the same elements. */
const OWNED = new Set(["transform", "margin-right", "box-shadow"]);

/** Drop everything an animation set inline, landing each element in place.
 *  The shelf's own transform is the scroll offset rather than an animation's,
 *  so it is the one thing left where it is. */
function settle() {
  clearTimeout(settleTimer);
  settleTimer = 0;
  for (const el of moving()) {
    el.style.removeProperty("transition");
    /* Withdrawing the declaration does not end a transition already running:
       it keeps its hold on the property, and the layout the next animation
       measures itself against would be read through it. */
    if (!el.getAnimations) continue;
    for (const running of el.getAnimations()) {
      if (OWNED.has(running.transitionProperty)) running.cancel();
    }
  }
  nav.style.removeProperty("transform");
  scroll.style.removeProperty("transform");
  cancel.style.removeProperty("transform");
  bar.style.removeProperty("margin-right");
  toprow.style.removeProperty("box-shadow");
}

/** The shelf's own vertical offset, a transition in flight included. */
function shelfShift() {
  const matrix = getComputedStyle(row).transform;
  return matrix === "none" ? 0 : new DOMMatrixReadOnly(matrix).m42;
}

/** What is on screen this instant, a transition still in flight included. */
function drawn() {
  return {
    nav: nav.getBoundingClientRect().top,
    scroll: scroll.getBoundingClientRect().top,
    /* The shelf hangs off the bar and rides whatever the bar does, so the
       only part of its position that is its own is the tuck. Measuring it
       against the screen instead would count the bar's travel twice. */
    row: shelfShift(),
    cancel: cancel.getBoundingClientRect().left,
    room: getComputedStyle(bar).marginRight,
    shadow: getComputedStyle(toprow).boxShadow,
  };
}

const shiftY = (px) => "translate3d(0, " + px + "px, 0)";

/**
 * Enter or leave the editing layout. The class change lands the new layout at
 * once. Every moving part is then drawn back where it was a moment ago and let
 * go -- so what animates is a compositor transform, never the margin that
 * moved the header, which would re-lay out the virtual grid on every frame.
 *
 * "Where it was a moment ago" is read off the screen rather than worked out
 * from the resting layout, so a search cancelled while it is still opening
 * carries on from the middle instead of jumping to the end and starting the
 * return trip from there. The same reading covers the Cancel button, the
 * field's room for it and the bar's shadow, which are pinned at what they are
 * showing and released into the new transition for the same reason.
 */
function setSearching(on, animate) {
  if (on === searching) return;

  const animated = animate && !reducedMotion();
  /* Hidden, Cancel has neither a width to make room for nor a position to
     start from. Leaving a search it is already showing. */
  if (on) cancel.hidden = false;
  const from = animated ? drawn() : null;

  settle();

  view.style.setProperty("--search-lift", toprow.offsetHeight + "px");
  if (on) {
    /* The gap before Cancel is the shelf's own gutter. offsetWidth would
       round the button's width to whole pixels and close that gutter by the
       fraction it dropped. */
    const gap = parseFloat(getComputedStyle(row).getPropertyValue("--nav-searchrow-pad-inline")) || 0;
    view.style.setProperty("--search-cancel-room",
      cancel.getBoundingClientRect().width + gap + "px");
  }

  searching = on;
  view.classList.toggle("view--searching", on);

  const after = shelfOffset();
  lastOffset = -1;
  place(after);

  if (!animated) {
    if (!on) cancel.hidden = true;
    return;
  }

  /* Read the new layout before writing anything back into it. */
  const navTop = nav.getBoundingClientRect().top;
  const scrollTop = scroll.getBoundingClientRect().top;

  for (const el of moving()) el.style.transition = "none";
  /* Cancel's resting transform is the theme's, so its own starting point has
     to be expressed from the untransformed position rather than added to it. */
  cancel.style.transform = "none";
  const cancelLeft = cancel.getBoundingClientRect().left;

  nav.style.transform = shiftY(from.nav - navTop);
  scroll.style.transform = shiftY(from.scroll - scrollTop);
  row.style.transform = shiftY(from.row);
  cancel.style.transform =
    "translate3d(" + (from.cancel - cancelLeft) + "px, -50%, 0)";
  bar.style.marginRight = from.room;
  toprow.style.boxShadow = from.shadow;
  void nav.offsetHeight;   // flush, so every start value is recorded

  const slide = DURATION + "ms " + EASING;
  nav.style.transition = "transform " + slide;
  scroll.style.transition = "transform " + slide;
  row.style.transition = "transform " + slide;
  cancel.style.transition = "transform " + slide;
  bar.style.transition = "margin-right " + slide;
  toprow.style.transition = "box-shadow " + slide;

  nav.style.removeProperty("transform");
  scroll.style.removeProperty("transform");
  cancel.style.removeProperty("transform");
  bar.style.removeProperty("margin-right");
  toprow.style.removeProperty("box-shadow");
  lastOffset = -1;
  place(after);

  settleTimer = setTimeout(() => {
    settle();
    if (!searching) cancel.hidden = true;
  }, DURATION + 20);
}

/** Put the dimming away once it has finished fading. */
function hideDim() {
  clearTimeout(dimTimer);
  dimTimer = 0;
  dim.hidden = true;
  dim.style.removeProperty("opacity");
  dim.style.removeProperty("transition");
}

/* Shown while editing an empty field. Typing takes it away at once, as the
   first result replaced the dimmed table; everything else fades it over the
   lift's own 300ms. The fade is a transition rather than a keyframe animation
   because a keyframe restarts from the underlying value: a search dismissed
   while the dimming was still coming in would flash to full black before
   going. A transition reverses from whatever is on screen. */
function syncDim(animate) {
  const show = searching && input.value === "";
  const animated = animate && !reducedMotion();
  clearTimeout(dimTimer);
  dimTimer = 0;

  if (show) {
    if (dim.hidden) {
      /* display: none holds no starting value, so the first frame has to be
         laid down and flushed before the fade can run from it. */
      dim.hidden = false;
      dim.style.transition = "none";
      dim.style.opacity = "0";
      void dim.offsetHeight;
    }
    dim.style.transition = animated ? "opacity " + DURATION + "ms " + EASING : "none";
    dim.style.opacity = "1";
    return;
  }

  if (dim.hidden) return;
  if (!animated) {
    hideDim();
    return;
  }
  dim.style.transition = "opacity " + DURATION + "ms " + EASING;
  dim.style.opacity = "0";
  dimTimer = setTimeout(hideDim, DURATION);
}

function cancelSearch() {
  if (!searching) return;
  input.value = "";
  input.blur();
  /* The grid refills before the header moves, so the shelf's resting offset
     is taken from the list it is returning to. */
  if (onCancel) onCancel();
  setSearching(false, true);
  syncDim(true);
}

/** Follow the field after the app changes its value itself. */
export function syncMobileSearch() {
  if (dim) syncDim(true);
}

/** Leave the editing state at once, as leaving the screen does. */
export function endMobileSearch() {
  if (!searching) return;
  if (document.activeElement === input) input.blur();
  setSearching(false, false);
  syncDim(false);
}

export function initMobileSearchHeader(options) {
  view = $("view-grid");
  nav = view?.querySelector(":scope > .nav");
  toprow = nav?.querySelector(".nav__toprow");
  row = nav?.querySelector(".nav__searchrow");
  bar = row?.querySelector(".searchbar");
  input = $("search-input");
  cancel = $("search-cancel");
  dim = $("search-dim");
  scroll = $("grid-scroll");
  if (!nav || !toprow || !row || !bar || !input || !cancel || !dim || !scroll) return;
  onCancel = options && options.onCancel;

  const remeasure = () => {
    /* Whether there is a shelf at all is the cheap half and the urgent half:
       a scroll event can arrive before the frame below, and a theme change is
       exactly what decides the answer. Geometry can wait for the frame. */
    const shelf = hasShelf();
    if (measureFrame) cancelAnimationFrame(measureFrame);
    measureFrame = requestAnimationFrame(() => {
      measureFrame = 0;
      distance = 0;
      lastOffset = -1;
      if (searching && !shelf) {
        endMobileSearch();
      } else if (searching) {
        view.style.setProperty("--search-lift", toprow.offsetHeight + "px");
      }
      sync();
    });
  };

  /* Scroll events are already aligned with the browser's scrolling pipeline.
     Writing the compositor-only transform here avoids adding a second rAF of
     latency between the finger and the search band. */
  scroll.addEventListener("scroll", sync, { passive: true });
  window.addEventListener("resize", remeasure);
  onThemeChange(remeasure);
  onLayoutChange(remeasure);

  input.addEventListener("focus", () => {
    if (searching || !hasShelf()) return;
    setSearching(true, true);
    syncDim(true);
  });
  input.addEventListener("input", () => syncDim(false));
  cancel.addEventListener("click", cancelSearch);
  dim.addEventListener("click", cancelSearch);

  /* The whole field takes the tap, not only the text box inside it: the
     magnifier and the padding around it are part of the control. */
  bar.addEventListener("click", (event) => {
    if (!hasShelf() || event.target === input || event.target.closest("button")) return;
    input.focus();
  });

  /* Dragging the results puts the keyboard away, as a search display
     controller's table did; the search itself stays up. */
  scroll.addEventListener("touchmove", () => {
    if (searching && document.activeElement === input) input.blur();
  }, { passive: true });

  hasShelf();
  sync();
}
