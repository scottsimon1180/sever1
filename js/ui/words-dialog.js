/* The search-words popup: every word search matches a symbol by, grouped by
 * where it comes from. A hidden developer view -- double-click the inspector's
 * Categories caption, which gives no hint that it can be -- for checking
 * keywords without opening the generated files.
 *
 * It is the Info alert's card and scrim, widened for a list, and keeps that
 * alert's behavior: modal, one control, and one exit path. The words are a
 * snapshot of the symbol it was opened for; nothing behind the scrim can
 * change the inspector while it is up.
 */

import { $, escapeHtml } from "../lib/dom.js";
import { getName } from "../data/sheet-loader.js";
import { searchWordSources } from "../data/icon-model.js";
import { autohideScrollbar } from "./overlay-scrollbar.js";
import { isDesktop, onLayoutChange } from "./layout.js";
import { setPopupBars } from "./system-bars.js";

const CLOSE_MS = 180;   // must match the fade on `.alert--closing`

let dialog = null;
let closeTimer = 0;
let closing = false;
let lastFocused = null;

const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* Keywords is always shown, since "none" is itself worth knowing; the other
   groups only when they have something. Name words come last because they are
   only the components no keyword already covers. */
function section(title, words, always) {
  if (words.length === 0 && !always) return "";
  const list = words.length
    ? '<ul class="words__list">' +
        words.map((word) => '<li class="words__chip">' + escapeHtml(word) + "</li>").join("") +
      "</ul>"
    : '<p class="words__none">None</p>';

  return (
    '<section class="words__section">' +
      '<h3 class="words__caption">' +
        "<span>" + escapeHtml(title) + "</span>" +
        '<span class="words__count">' + words.length + "</span>" +
      "</h3>" +
      list +
    "</section>"
  );
}

function paint(index) {
  const sources = searchWordSources(index);
  $("words-name").textContent = getName(index);
  $("words-body").innerHTML =
    section("Keywords", sources.keywords, true) +
    section("Supplementary Keywords", sources.supplementary) +
    section("Tags", sources.tags) +
    section("From Name", sources.name);
  $("words-body").scrollTop = 0;
}

/** Show the words for `index`. */
export function openWords(index) {
  if (index < 0) return;

  if (closing) {
    // Reopening mid-fade cancels the close; focus never left the dialog.
    closing = false;
    clearTimeout(closeTimer);
    dialog.classList.remove("alert--closing");
  } else if (dialog.hidden) {
    lastFocused = document.activeElement;
  }

  paint(index);
  dialog.hidden = false;
  setPopupBars("words", true, { scrim: $("words-scrim") });
  $("words-done").focus({ preventScroll: true });
}

function finishClose() {
  closing = false;
  clearTimeout(closeTimer);
  dialog.classList.remove("alert--closing");
  dialog.hidden = true;
  if (lastFocused && document.contains(lastFocused)) {
    lastFocused.focus({ preventScroll: true });
  }
  lastFocused = null;
}

/* The button, the scrim and Escape all come through here. */
function closeWords() {
  if (dialog.hidden || closing) return;
  if (prefersReducedMotion()) {
    finishClose();
    setPopupBars("words", false);
    return;
  }
  closing = true;
  dialog.classList.add("alert--closing");
  setPopupBars("words", false);
  closeTimer = setTimeout(finishClose, CLOSE_MS);
}

/** Modal like the Info alert: while it is up, nothing behind it may act on a key. */
export const isWordsOpen = () => dialog !== null && !dialog.hidden;

export function initWordsDialog() {
  dialog = $("words");
  autohideScrollbar($("words-body"));

  $("words-done").addEventListener("click", closeWords);
  $("words-scrim").addEventListener("click", closeWords);
  /* Desktop only. Crossing to the phone turns the inspector into a sheet that
     takes focus, which would leave this alert modal over nothing it owns. */
  onLayoutChange(() => {
    if (!isDesktop()) closeWords();
  });

  document.addEventListener("keydown", (event) => {
    if (dialog.hidden) return;

    if (event.key === "Escape") {
      // Claimed, so main.js does not also clear the grid selection.
      event.preventDefault();
      closeWords();
    } else if (event.key === "Tab") {
      // One control, so Tab has nowhere to go but back to it.
      event.preventDefault();
      $("words-done").focus({ preventScroll: true });
    }
  });
}
