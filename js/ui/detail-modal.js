/* The icon detail popup: large preview, copy, favorite, and the phone's
 * fill/outline toggle. The desktop inspector shows a Related list instead of
 * the toggle; related-list.js draws it. */

import { $, escapeHtml } from "../lib/dom.js";
import {
  getName, indexOfName, renderSvg, buildSvgFile,
} from "../data/sheet-loader.js";
import { partnerOf, isFilled } from "../data/icon-model.js";
import { categoriesOf } from "../data/categories.js";
import { isFavorite, toggleFavorite } from "../store/favorites.js";
import { copyText } from "../lib/clipboard.js";
import { saveSvgFile } from "../lib/save-file.js";
import { isDesktop, onLayoutChange } from "./layout.js";
import { initRelated, renderRelated } from "./related-list.js";
import { openWords } from "./words-dialog.js";
import { setPopupBars, dragPopupBars } from "./system-bars.js";

const CLOSE_MS = 260;           // must match the `sink` animation
const DISMISS_DISTANCE = 96;    // px dragged before release dismisses
const DISMISS_VELOCITY = 0.5;   // px/ms -- a quick flick dismisses sooner
const UPWARD_RESISTANCE = 4;    // dragging above the resting point is damped

let modal = null;
let panel = null;
let scrim = null;
let current = -1;
let hintTimer = 0;
let closeTimer = 0;
let copyTimer = 0;
let nameCopyTimer = 0;
let lastFocused = null;
let closing = false;
let desktopLayout = null;
let onSelectIcon = null;
let onSelectRelatedIcon = null;

let dragging = false;
let dragPointer = null;
let dragStartY = 0;
let dragStartedAt = 0;
let dragOffset = 0;

/* Two personalities behind one set of controls: a dismissible sheet on the
 * phone, a permanent inspector pane in the desktop window. Everything below
 * that differs between them branches on this. */
const isSheet = () => !isDesktop();
const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Swap a placeholder <svg> for a real glyph, leaving it alone if unavailable. */
function setGlyph(el, name, className) {
  if (!el) return;
  const index = indexOfName(name);
  if (index === -1) return;
  el.outerHTML = renderSvg(index, className);
}

/* The hint keeps its space at all times and only fades, so a message appearing
 * cannot resize the sheet. It is used for failures only. */
function setHint(message) {
  const hint = $("copy-hint");
  clearTimeout(hintTimer);

  if (!message) {
    hint.classList.remove("modal__hint--shown");
    hint.textContent = "";
    return;
  }

  hint.textContent = message;
  hint.classList.add("modal__hint--shown");
  hintTimer = setTimeout(() => {
    hint.classList.remove("modal__hint--shown");
  }, 3200);
}

/** Copy confirmation belongs only to the icon/action that produced it. */
function resetCopyFeedback() {
  clearTimeout(copyTimer);
  copyTimer = 0;
  $("btn-copy-label").textContent = "Copy SVG";
  $("btn-copy").classList.remove("btn--copied");
  resetNameCopyFeedback();
}

function resetNameCopyFeedback() {
  clearTimeout(nameCopyTimer);
  nameCopyTimer = 0;
  const button = $("btn-copy-name");
  if (!button.classList.contains("name-copy--copied")) return;
  button.classList.remove("name-copy--copied");
  button.setAttribute("aria-label", "Copy name");
  setGlyph(button.querySelector("svg"), "document.on.document");
}

function renderFavoriteButton() {
  const button = $("btn-favorite");
  const favorite = isFavorite(getName(current));
  button.setAttribute("aria-pressed", favorite ? "true" : "false");
  $("btn-favorite-label").textContent = favorite ? "Favorited" : "Favorite";
  setGlyph(
    button.querySelector(".btn__icon"),
    favorite ? "star.fill" : "star",
    "btn__icon"
  );
}

function renderVariants() {
  const group = $("modal-variants");
  const partner = current === -1 ? -1 : partnerOf(current);

  /* Phone only. The desktop inspector lists the twin first among its
     Variants instead, so it needs no switch. */
  if (partner === -1 || isDesktop()) {
    group.hidden = true;
    return;
  }

  group.hidden = false;
  const filled = isFilled(current);
  const outlineButton = $("variant-outline");
  const fillButton = $("variant-fill");

  // aria-pressed, not aria-selected: these are toggle buttons, and
  // aria-selected is only meaningful on roles like tab or option.
  outlineButton.setAttribute("aria-pressed", filled ? "false" : "true");
  fillButton.setAttribute("aria-pressed", filled ? "true" : "false");

  // Whichever option is not the current icon navigates to its twin.
  outlineButton._target = filled ? partner : current;
  fillButton._target = filled ? current : partner;
}

function render() {
  $("modal-preview").innerHTML = renderSvg(current);
  $("modal-name").textContent = getName(current);

  renderVariants();
  renderFavoriteButton();

  const categories = categoriesOf(current);
  $("modal-categories").innerHTML = categories
    .map((category) => '<span class="chip">' + escapeHtml(category) + "</span>")
    .join("");
  $("categories-count").textContent = categories.length.toLocaleString();
  renderRelated(current);

  resetCopyFeedback();
  setHint("");
}

/** Clear anything the drag or a previous close left on the elements. */
function resetPanel() {
  modal.classList.remove("modal--closing");
  panel.style.transition = "";
  panel.style.transform = "";
  scrim.style.transition = "";
  scrim.style.opacity = "";
}

/** Swap between the inspector's placeholder and its content. */
function setEmptyState(empty) {
  $("inspector-empty").hidden = !empty;
  $("modal-body").hidden = empty;
}

/* A pick from the Related list. Desktop only -- the list never shows on the
   phone -- and main.js promotes it to the app's global selection. */
function showRelated(index) {
  if (!isDesktop()) return;
  if (onSelectRelatedIcon) onSelectRelatedIcon(index);
  else if (onSelectIcon) onSelectIcon(index);
  else openIcon(index);
}

export function openIcon(index) {
  clearTimeout(closeTimer);
  closing = false;
  releaseDrag();
  current = index;

  if (isDesktop()) {
    render();
    setEmptyState(false);
    modal.hidden = false;
    /* Deliberately no focus call: the inspector is not a dialog, and stealing
       focus here would take the arrow keys away from the grid mid-browse. */
    return;
  }

  const reopening = !modal.hidden;
  if (!reopening) lastFocused = document.activeElement;

  render();
  resetPanel();
  modal.hidden = false;
  // The iOS bars dim with the scrim, and the foot takes the sheet's fill.
  setPopupBars("detail", true, { scrim, sheet: panel });
  $("btn-copy").focus({ preventScroll: true });
}

/** Runs once the exit animation has finished (or immediately without one). */
function finishClose() {
  modal.hidden = true;
  resetPanel();
  current = -1;
  closing = false;
  resetCopyFeedback();
  setHint("");

  if (lastFocused && lastFocused.isConnected) {
    lastFocused.focus({ preventScroll: true });
  }
  lastFocused = null;
}

export function closeModal() {
  // The desktop pane never leaves; it goes back to its placeholder instead.
  if (isDesktop()) {
    current = -1;
    resetCopyFeedback();
    setHint("");
    setEmptyState(true);
    return;
  }

  if (modal.hidden || closing) return;
  closing = true;
  /* A route change can close the sheet while a pointer is still captured.
     Stop accepting drag moves, but keep the current transform so the close
     animation continues from the finger instead of snapping to rest. */
  releaseDrag();
  clearTimeout(closeTimer);

  if (prefersReducedMotion()) {
    finishClose();
    setPopupBars("detail", false);
    return;
  }

  /* The exit is a CSS animation with no `from` keyframe, so it picks up the
   * panel's current transform -- a sheet let go mid-drag carries on down from
   * the finger rather than snapping back first. The inline transition from the
   * drag has to go, or it would fight the animation. */
  panel.style.transition = "";
  scrim.style.transition = "";
  modal.classList.add("modal--closing");
  // The bars clear with the scrim's fade; the foot keeps the sheet's fill
  // until it has sunk out of sight.
  setPopupBars("detail", false, { sheetMs: CLOSE_MS });

  closeTimer = setTimeout(finishClose, CLOSE_MS);
}

/* ------------------------------------------------------------ drag to dismiss */

function dragProgress() {
  const height = panel.offsetHeight || 1;
  return Math.min(1, Math.max(0, dragOffset / height));
}

function onPointerDown(event) {
  if (!isSheet() || closing || event.button > 0) return;
  // Let taps on controls be taps; the rest of the sheet is the drag surface.
  if (event.target.closest("button, input, a")) return;

  dragging = true;
  dragPointer = event.pointerId;
  dragStartY = event.clientY;
  dragStartedAt = performance.now();
  dragOffset = 0;

  panel.style.transition = "none";
  scrim.style.transition = "none";
  try {
    panel.setPointerCapture(event.pointerId);
  } catch (error) {
    /* Capture is a nicety; the document-level listeners still finish the drag. */
  }
}

function onPointerMove(event) {
  if (!dragging || event.pointerId !== dragPointer) return;

  const delta = event.clientY - dragStartY;
  // Pulling up past the resting position resists instead of lifting the sheet.
  dragOffset = delta < 0 ? delta / UPWARD_RESISTANCE : delta;

  panel.style.transform = "translateY(" + dragOffset.toFixed(2) + "px)";
  scrim.style.opacity = String((1 - dragProgress()).toFixed(3));
  dragPopupBars("detail", 1 - dragProgress());
}

function onPointerUp(event) {
  if (!dragging || event.pointerId !== dragPointer) return;
  releaseDrag();

  const elapsed = Math.max(performance.now() - dragStartedAt, 1);
  const velocity = dragOffset / elapsed;

  if (dragOffset > DISMISS_DISTANCE || velocity > DISMISS_VELOCITY) {
    closeModal();
    return;
  }

  springBack();
}

function springBack() {
  // Spring both layers back together after an interrupted or short drag.
  panel.style.transition = "transform 0.3s cubic-bezier(0.32, 0.72, 0, 1)";
  scrim.style.transition = "opacity 0.3s ease";
  panel.style.transform = "";
  scrim.style.opacity = "";
  dragPopupBars("detail", 1, { ms: 300, easing: "ease" });
}

function releaseDrag() {
  const pointer = dragPointer;
  dragging = false;
  dragPointer = null;
  if (pointer !== null && panel?.hasPointerCapture(pointer)) {
    panel.releasePointerCapture(pointer);
  }
}

function cancelDrag() {
  if (!dragging) return;
  releaseDrag();
  dragOffset = 0;
  springBack();
}

async function handleCopy() {
  const button = $("btn-copy");
  const label = $("btn-copy-label");
  const copiedIcon = current;
  const ok = await copyText(buildSvgFile(copiedIcon));

  // The async clipboard call may finish after the sheet closed or after a
  // different icon was selected. Never paint that stale result onto the new
  // inspector state.
  if (current !== copiedIcon || closing) return;

  if (!ok) {
    setHint("Could not copy. The browser blocked clipboard access.");
    return;
  }

  // Confirmation is the label plus the button turning green -- nothing is
  // added to or removed from the layout.
  label.textContent = "Copied";
  button.classList.add("btn--copied");
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    if (current !== copiedIcon) return;
    resetCopyFeedback();
  }, 1500);
}

/* The desktop inspector's copy-name button. Icon only, so the confirmation is
   a green checkmark in place of the glyph -- the button never changes size. */
async function handleCopyName() {
  const button = $("btn-copy-name");
  const copiedIcon = current;
  const ok = await copyText(getName(copiedIcon));

  if (current !== copiedIcon || closing) return;

  if (!ok) {
    setHint("Could not copy. The browser blocked clipboard access.");
    return;
  }

  button.classList.add("name-copy--copied");
  button.setAttribute("aria-label", "Copied");
  setGlyph(button.querySelector("svg"), "checkmark");
  clearTimeout(nameCopyTimer);
  nameCopyTimer = setTimeout(() => {
    if (current !== copiedIcon) return;
    resetNameCopyFeedback();
  }, 1500);
}

async function handleShare() {
  // The exact bytes the Copy button produces -- the saved file is the original.
  const savedIcon = current;
  const result = await saveSvgFile(getName(savedIcon), buildSvgFile(savedIcon));
  // A rejecting embedder can return after another symbol has been selected.
  // Keep that old save attempt from placing an error on the new inspector.
  if (current !== savedIcon || closing) return;
  if (result === "failed") {
    setHint("Could not save the file.");
  }
  // "canceled" is the user closing the dialog; say nothing.
}

function handleFavorite() {
  const name = getName(current);
  const before = isFavorite(name);
  const after = toggleFavorite(name);

  if (after === before) {
    setHint("Could not save favorites -- browser storage is unavailable.");
    return;
  }

  renderFavoriteButton();
  // The grid redraws itself: toggleFavorite notified the store's listeners,
  // and main.js repaints from there.
}

/* The panel claims aria-modal, so focus has to actually stay inside it. */
function trapFocus(event) {
  const focusable = panel.querySelectorAll(
    'button:not([hidden]):not(:disabled), [href], input, [tabindex]:not([tabindex="-1"])'
  );
  const visible = Array.from(focusable).filter((el) => el.offsetParent !== null);
  if (visible.length === 0) return;

  const first = visible[0];
  const last = visible[visible.length - 1];

  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

export function initModal(options = {}) {
  modal = $("modal");
  panel = $("modal-panel");
  scrim = $("modal-scrim");
  onSelectIcon = options.onSelectIcon || null;
  onSelectRelatedIcon = options.onSelectRelatedIcon || null;

  panel.addEventListener("pointerdown", onPointerDown);
  panel.addEventListener("pointermove", onPointerMove);
  panel.addEventListener("pointerup", onPointerUp);
  panel.addEventListener("pointercancel", cancelDrag);
  panel.addEventListener("lostpointercapture", cancelDrag);
  // A drag that leaves the panel without capture would otherwise never finish.
  window.addEventListener("pointerup", onPointerUp);

  syncLayout();
  onLayoutChange(syncLayout);
  /* Belt and braces: a matchMedia change is the right signal, but it is the
     only one, and a panel stuck in the wrong role is invisible until someone
     tabs into it. syncLayout is idempotent, so running it on plain resizes too
     costs nothing. */
  window.addEventListener("resize", syncLayout);

  setGlyph($("modal-close").querySelector("svg"), "xmark");
  setGlyph(
    $("inspector-empty").querySelector(".inspector-empty__glyph"),
    "square.grid.3x3", "inspector-empty__glyph"
  );
  setGlyph($("btn-copy").querySelector(".btn__icon"), "square.on.square", "btn__icon");
  setGlyph($("btn-share").querySelector(".btn__icon"), "square.and.arrow.up", "btn__icon");
  setGlyph($("btn-copy-name").querySelector("svg"), "document.on.document");

  $("modal-close").addEventListener("click", closeModal);
  $("modal-scrim").addEventListener("click", closeModal);
  $("btn-copy").addEventListener("click", handleCopy);
  $("btn-copy-name").addEventListener("click", handleCopyName);
  $("btn-share").addEventListener("click", handleShare);
  $("btn-favorite").addEventListener("click", handleFavorite);

  for (const id of ["variant-outline", "variant-fill"]) {
    $(id).addEventListener("click", (event) => {
      const target = event.currentTarget._target;
      if (typeof target !== "number" || target === current) return;
      if (onSelectIcon) onSelectIcon(target);
      else openIcon(target);
    });
  }

  initRelated({ onPick: showRelated });

  /* A hidden developer view: the symbol's search words. Deliberately
     undiscoverable -- the caption gets no cursor, hover or pressed state. */
  $("categories-title").addEventListener("dblclick", () => {
    if (isDesktop() && current !== -1) openWords(current);
  });

  document.addEventListener("keydown", (event) => {
    // Only the sheet traps keys. On desktop Escape belongs to the search field
    // and the grid, which main.js owns.
    if (!isSheet() || modal.hidden) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeModal();
    } else if (event.key === "Tab") {
      trapFocus(event);
    }
  });
}

/* Match the panel's role and visibility to the layout. Called at boot, on
 * ordinary resizes, and after any future explicit runtime layout switch. */
function syncLayout() {
  const desktop = isDesktop();
  const wasDesktop = desktopLayout;
  desktopLayout = desktop;

  if (desktop) {
    /* A phone sheet may be halfway through closing when an explicit layout
       switch happens. Cancel that exit before it can hide the inspector. */
    clearTimeout(closeTimer);
    closing = false;
    releaseDrag();
    resetPanel();
    modal.hidden = false;
    // The inspector is a pane, not a popup: nothing is dimmed any more.
    setPopupBars("detail", false);
    panel.setAttribute("role", "region");
    /* aria-labelledby outranks aria-label, so the sheet's pointer at the
       symbol name has to come off or the pane would be announced as whichever
       symbol it happens to be showing rather than as the inspector. */
    panel.removeAttribute("aria-labelledby");
    panel.setAttribute("aria-label", "Symbol inspector");
    panel.removeAttribute("aria-modal");
    setEmptyState(current === -1);
    // A symbol opened on the phone had a switch and no lists; swap them.
    renderVariants();
    renderRelated(current);
    lastFocused = null;
    return;
  }

  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-labelledby", "modal-name");
  panel.removeAttribute("aria-label");
  setEmptyState(false);
  renderVariants();
  renderRelated(-1);
  modal.hidden = current === -1;

  /* If a populated desktop inspector turns into a modal sheet, it must take
     focus immediately; otherwise aria-modal would claim a focus trap while
     the active element remained in the now-covered grid. */
  if (wasDesktop === true && current !== -1) {
    lastFocused = document.activeElement;
    resetPanel();
    setPopupBars("detail", true, { scrim, sheet: panel });
    $("btn-copy").focus({ preventScroll: true });
  }
}

export const isModalOpen = () =>
  modal && !isDesktop() && !modal.hidden;
