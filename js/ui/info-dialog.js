/* The Info popup: an iOS alert listing the app's versions.
 *
 * There is one of these, not two. The detail view has a phone personality and a
 * desktop one because it is a *pane* in the desktop window; an alert is a
 * message, and iOS and macOS both center the same card over whatever is behind
 * it. So nothing here branches on the breakpoint.
 *
 * Its contents come from `js/version.js`, which is the only file to edit when a
 * version changes.
 */

import { $, escapeHtml } from "../lib/dom.js";
import { INFO } from "../version.js";
import { setPopupBars } from "./system-bars.js";

/* Only if the stylesheet names no exit animation at all. */
const CLOSE_FALLBACK_MS = 180;

let dialog = null;
let closeTimer = 0;
let closing = false;
let lastFocused = null;

const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* One row per entry and one block per section, in the order version.js lists
 * them. Written once at boot: the values are constants of the build, not state.
 *
 * A bare object is accepted as a single section. version.js is hand-edited, and
 * dropping the brackets while adding a line should not fail the boot. */
function paintRows() {
  const sections = Array.isArray(INFO) ? INFO : [INFO];

  $("info-rows").innerHTML = sections.map((section) => {
    /* A bare sentence is a note -- one centered line rather than a label and a
       value, and outside `.alert__section` so it does not take a section's gap
       on top of its own. */
    if (typeof section === "string") {
      return '<p class="alert__note">' + escapeHtml(section) + "</p>";
    }

    return '<div class="alert__section">' +
      Object.entries(section).map(([label, value]) =>
        '<div class="alert__row">' +
          '<span class="alert__label">' + escapeHtml(label) + "</span>" +
          '<span class="alert__value">' + escapeHtml(value) + "</span>" +
        "</div>"
      ).join("") +
    "</div>";
  }).join("");
}

function openInfo() {
  if (closing) {
    /* Reopening mid-fade cancels the close rather than queuing behind it, or
       the pending timer would hide the dialog out from under the reader.
       `lastFocused` is left alone: focus never left the button that opened it. */
    closing = false;
    clearTimeout(closeTimer);
    dialog.classList.remove("alert--closing");
  } else if (!dialog.hidden) {
    return;
  } else {
    lastFocused = document.activeElement;
  }

  dialog.hidden = false;
  setPopupBars("info", true, { scrim: $("info-scrim") });
  $("info-ok").focus({ preventScroll: true });
}

function finishClose() {
  closing = false;
  clearTimeout(closeTimer);
  dialog.classList.remove("alert--closing");
  dialog.hidden = true;
  /* Focus is restored only once the dialog is actually gone. Returning it
     early would leave the reader tabbing into a card that is still on screen. */
  if (lastFocused && document.contains(lastFocused)) {
    lastFocused.focus({ preventScroll: true });
  }
  lastFocused = null;
}

/* How long the dialog takes to leave, read from the panel's exit animation
 * once `.alert--closing` is on it. A theme sets the duration -- the flat card
 * fades in 180ms, a 2012 alert in UIKit's 200ms -- so a constant here would
 * cut one of them short or leave the other hanging. */
function exitDuration() {
  const panel = dialog.querySelector(".alert__panel");
  const style = panel ? getComputedStyle(panel) : null;
  if (!style || style.animationName === "none") return CLOSE_FALLBACK_MS;
  const seconds = (value) => parseFloat(value) * (value.trim().endsWith("ms") ? 0.001 : 1);
  const duration = seconds(style.animationDuration.split(",")[0]) +
    seconds(style.animationDelay.split(",")[0]);
  return Number.isFinite(duration) ? Math.round(duration * 1000) : CLOSE_FALLBACK_MS;
}

/* Every way out -- the button, the scrim, Escape -- comes through here, so
 * there is exactly one exit path. Re-entrant safe via `closing`. */
function closeInfo() {
  if (dialog.hidden || closing) return;
  if (prefersReducedMotion()) {
    finishClose();
    setPopupBars("info", false);
    return;
  }
  closing = true;
  dialog.classList.add("alert--closing");
  setPopupBars("info", false);
  closeTimer = setTimeout(finishClose, exitDuration());
}

/** The alert is modal: while it is up, nothing behind it may act on a key. */
export const isInfoOpen = () => dialog !== null && !dialog.hidden;

export function initInfoDialog() {
  dialog = $("info");
  paintRows();

  $("info-open").addEventListener("click", openInfo);
  $("info-ok").addEventListener("click", closeInfo);
  $("info-scrim").addEventListener("click", closeInfo);

  document.addEventListener("keydown", (event) => {
    if (dialog.hidden) return;

    if (event.key === "Escape") {
      /* Claim the press: on desktop, Escape also clears the grid selection,
         and main.js only stands down for a key that is already handled. */
      event.preventDefault();
      closeInfo();
    } else if (event.key === "Tab") {
      // The alert holds one control, so Tab has nowhere to go but back to it.
      event.preventDefault();
      $("info-ok").focus({ preventScroll: true });
    }
  });
}
