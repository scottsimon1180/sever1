/* iOS-style push navigation between the category list and a category's grid.
 *
 * The two views behave as a navigation stack rather than two pages that swap:
 * pushing slides the grid in from the right while the list slides a third of
 * the way left and dims behind it; popping reverses that. Dragging from the
 * left edge drives the same pop interactively, so the list tracks the finger
 * and either completes or springs back on release.
 *
 * Progress is a single number:  0 = grid covering the screen, 1 = list showing.
 * Push, pop and the drag all move that one value, which is what keeps the
 * gesture and the animations consistent with each other.
 */

import { $ } from "../lib/dom.js";
import { usesBrowserNavigation } from "./router.js";
import { isDesktop } from "./layout.js";

const DURATION = 340;          // must match .view--animating in the stylesheet
const PARALLAX = 0.3;          // how far the covered view trails behind
const DIM = 0.12;              // how dark the covered view goes

const EDGE_SLOP = 8;           // movement before a touch counts as a drag
const POP_DISTANCE = 0.33;     // fraction of the width that commits the pop
const POP_VELOCITY = 0.4;      // px/ms; a flick commits sooner

let home = null;
let grid = null;
let edge = null;

let state = "home";
let booted = false;      // the first route lands without sliding
let settling = false;
let timer = 0;
let onPopped = null;

let dragging = false;
let activated = false;
let dragPointer = null;
let startX = 0;
let startY = 0;
let startedAt = 0;
let offset = 0;
let width = 1;

const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* The stack is the phone UI. On desktop the list and the grid are two panes of
   one window that are always both on screen, so there is nothing to slide. */
const animates = () => !isDesktop() && !reducedMotion();

function place(el, x) {
  el.style.transform = x ? "translate3d(" + x + "px,0,0)" : "";
}

function setTransition(on) {
  home.classList.toggle("view--animating", on);
  grid.classList.toggle("view--animating", on);
}

/** 0 = grid covers the screen, 1 = list fully revealed. */
function applyProgress(p) {
  place(grid, width * p);
  place(home, -width * PARALLAX * (1 - p));
  home.style.setProperty("--stack-dim", String(DIM * (1 - p)));
}

/** Land on a state and clear every temporary style the animation used. */
function finish(target) {
  clearTimeout(timer);
  settling = false;
  setTransition(false);
  place(grid, 0);
  place(home, 0);
  home.style.setProperty("--stack-dim", "0");

  /* Only the phone stack hides a view. On desktop the sidebar and the grid are
     side by side, so hiding either would collapse a column of the window. */
  const stacked = !isDesktop();
  home.hidden = stacked && target === "grid";
  grid.hidden = stacked && target === "home";
}

function animateTo(target) {
  settling = true;
  setTransition(true);
  applyProgress(target === "grid" ? 0 : 1);
  clearTimeout(timer);
  timer = setTimeout(() => finish(target), DURATION + 20);
}

/**
 * Show a category's grid. `prepare` runs with both views visible but before the
 * animation starts, so the grid can measure itself -- it cannot while hidden.
 */
export function pushGrid(prepare, { animate: allowAnimation = true } = {}) {
  resetDrag();
  const animate = allowAnimation && booted && animates() && state === "home" && !settling;
  booted = true;
  state = "grid";

  home.hidden = false;
  grid.hidden = false;
  if (prepare) prepare();

  if (!animate) {
    finish("grid");
    return;
  }

  width = window.innerWidth;
  clearTimeout(timer);
  setTransition(false);
  applyProgress(1);
  void grid.offsetWidth;   // flush, so the transition has a start value
  animateTo("grid");
}

/**
 * Return to the category list. `fromGesture` continues an interactive drag
 * that has already moved the views, instead of starting from rest.
 */
export function popHome({ fromGesture = false, animate: allowAnimation = true } = {}) {
  if (!fromGesture) resetDrag();
  if (state === "home") {
    // Already here. Only settle if no animation is still running, otherwise
    // this would cut a pop short -- which is what a hash change does right
    // after a gesture completes.
    booted = true;
    if (!settling || !allowAnimation) finish("home");
    return;
  }

  const animate = allowAnimation && booted && (animates() || fromGesture);
  booted = true;
  state = "home";
  home.hidden = false;
  grid.hidden = false;

  if (!animate) {
    finish("home");
    return;
  }

  width = window.innerWidth;
  if (!fromGesture) {
    clearTimeout(timer);
    setTransition(false);
    applyProgress(0);
    void grid.offsetWidth;
  }
  animateTo("home");
}

/* ------------------------------------------------------- interactive back */

/** A touch in the edge strip that never became a drag is still a tap. */
function passThroughTap(event) {
  edge.style.pointerEvents = "none";
  const under = document.elementFromPoint(event.clientX, event.clientY);
  edge.style.pointerEvents = "";
  /* The strip also lies over the leading end of a search shelf's field, and a
     field is focused, not clicked. */
  const target = under && under.closest ? under.closest("button, a, .searchbar") : null;
  if (!target) return;
  if (target.matches(".searchbar")) target.querySelector("input")?.focus();
  else target.click();
}

function onPointerDown(event) {
  if (usesBrowserNavigation() || dragging || event.isPrimary === false ||
      state !== "grid" || settling || !animates() || event.button > 0) return;
  dragging = true;
  activated = false;
  dragPointer = event.pointerId;
  startX = event.clientX;
  startY = event.clientY;
  startedAt = performance.now();
  offset = 0;
  width = window.innerWidth;
  try {
    edge.setPointerCapture(event.pointerId);
  } catch (error) {
    /* Capture is a nicety; the window listener still ends the drag. */
  }
}

function onPointerMove(event) {
  if (!dragging || event.pointerId !== dragPointer) return;

  const dx = event.clientX - startX;
  const dy = event.clientY - startY;

  if (!activated) {
    if (Math.abs(dx) < EDGE_SLOP && Math.abs(dy) < EDGE_SLOP) return;
    // A mostly-vertical drag is not a back gesture; let it go.
    if (Math.abs(dy) > Math.abs(dx)) {
      resetDrag();
      return;
    }
    activated = true;
    home.hidden = false;
    clearTimeout(timer);
    setTransition(false);
  }

  offset = Math.max(0, dx);
  applyProgress(Math.min(1, offset / width));
}

function onPointerUp(event) {
  if (!dragging || (dragPointer !== null && event.pointerId !== dragPointer)) {
    return;
  }
  const wasActivated = activated;
  resetDrag();

  if (!wasActivated) {
    passThroughTap(event);
    return;
  }

  const elapsed = Math.max(performance.now() - startedAt, 1);
  const velocity = offset / elapsed;

  if (offset / width > POP_DISTANCE || velocity > POP_VELOCITY) {
    popHome({ fromGesture: true });
    if (onPopped) onPopped();
  } else {
    animateTo("grid");   // springs back; the stack never left the grid
  }
  offset = 0;
}

/* Best-effort touch claiming for the app-owned gesture only. Safari tabs
 * never install these listeners or expose the intercepting edge strip. */
function claimEdgeTouch(event) {
  if (usesBrowserNavigation() || state !== "grid" || !animates() ||
      settling || !event.cancelable) return;
  event.preventDefault();
}

function resetDrag() {
  const pointer = dragPointer;
  dragging = false;
  activated = false;
  dragPointer = null;
  if (pointer !== null && edge.hasPointerCapture(pointer)) {
    edge.releasePointerCapture(pointer);
  }
}

function cancelDrag() {
  if (!dragging) return;
  resetDrag();
  offset = 0;
  if (state === "grid") animateTo("grid");
}

export function initNavigator(options) {
  home = $("view-home");
  grid = $("view-grid");
  edge = $("edge-back");
  onPopped = options && options.onPopped;

  const updateEdge = () => {
    edge.hidden = usesBrowserNavigation() || !animates();
    if (dragging || settling) resetDrag();
    // Always settle after resize or a future explicit layout change so the
    // current navigation state cannot leave a view half-transformed.
    finish(state);
  };
  updateEdge();
  window.addEventListener("resize", updateEdge);
  window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", updateEdge);
  if (usesBrowserNavigation()) return;

  // Non-passive listeners allow best-effort claiming in app-owned mode.
  edge.addEventListener("touchstart", claimEdgeTouch, { passive: false });
  edge.addEventListener("touchmove", claimEdgeTouch, { passive: false });

  edge.addEventListener("pointerdown", onPointerDown);
  edge.addEventListener("pointermove", onPointerMove);
  edge.addEventListener("pointerup", onPointerUp);
  edge.addEventListener("pointercancel", cancelDrag);
  edge.addEventListener("lostpointercapture", cancelDrag);
  window.addEventListener("pointerup", onPointerUp);
}
