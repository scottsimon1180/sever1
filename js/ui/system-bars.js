/* System bars: what iOS 26+ paints behind the status bar of the home-screen
 * app, and round Safari's bottom toolbar.
 *
 * iOS takes those colors from .status-band and .bottom-band, the two fixed
 * strips at the top of <body> (see css/components/system-bars.css). It reads
 * them only when the page loads and when a fixed element appears or
 * disappears -- never when a color changes. A theme switch, or a scrim
 * coming up, would otherwise leave the bars on the old color until some
 * unrelated change, seconds later. So every change to the bands' colors
 * comes through this module: the theme listener below, and setPopupBars() /
 * dragPopupBars() from each popup that dims the screen. Each one ends in
 * refreshSystemBars(), which flips a hidden probe between `fixed` and
 * `absolute` in a requestAnimationFrame callback -- once a frame for as long
 * as a fade runs, so iOS reads every frame of it.
 *
 * At rest the bands wear the theme's --browser-chrome and --browser-foot from
 * CSS. While a popup is open, this writes the color the edge then shows --
 * the theme's color under each open scrim, or a sheet's own fill at the foot
 * -- as one solid rgb(). A transition between two rgb() colors runs in sRGB,
 * exactly as the scrim's opacity fades the page; never transition a
 * color-mix() here, which fades in Oklab and runs darker mid-fade. Theme
 * switches stay instant, and must never use a View Transition: while one runs
 * iOS sees only its full-screen layer and keeps the old colors. */

import { onThemeChange } from "../theme/theme-manager.js";

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

let statusBand = null;
let bottomBand = null;
let probe = null;
let frame = 0;
let readUntil = 0;

/* The popups that dim the screen, in the order they opened: each one's scrim,
   how much of it is showing (0 to 1), and the sheet that covers the foot of
   the screen while it is up, if it has one. */
const popups = new Map();

/** Make iOS read both bars now; pass a fade's length to have it read every
    frame of the fade. */
export function refreshSystemBars(ms = 0) {
  if (!probe) return;
  // 50ms of margin past the fade's end.
  if (ms) readUntil = Math.max(readUntil, performance.now() + ms + 50);
  if (!frame) frame = requestAnimationFrame(tick);
}

function tick(now) {
  frame = 0;
  probe.style.position = probe.style.position === "fixed" ? "absolute" : "fixed";
  if (now < readUntil) frame = requestAnimationFrame(tick);
}

/* ------------------------------------------------------------- colors */

const parser = document.createElement("canvas").getContext("2d");

/** [r, g, b, a] of any CSS color. */
function rgba(value) {
  parser.fillStyle = "#000";
  parser.fillStyle = (value || "").trim() || "#000";
  const text = parser.fillStyle;
  if (text[0] === "#") {
    return [1, 3, 5].map((at) => parseInt(text.slice(at, at + 2), 16)).concat(1);
  }
  const [r, g, b, a = 1] = text.match(/[\d.]+/g).map(Number);
  return [r, g, b, a];
}

/** `base` seen through `wash` at `amount` (0 to 1) of the wash's own alpha. */
function under(base, wash, amount) {
  const k = wash[3] * amount;
  return base.map((channel, i) => (i < 3 ? channel * (1 - k) + wash[i] * k : 1));
}

const css = (color) =>
  "rgb(" + color.slice(0, 3).map((channel) => Math.round(channel)).join(", ") + ")";

/* A scrim's color at the screen's edges. A flat scrim is its own
   background-color; a vignette (iOS 6's alert) has none, and its outer ring
   is the theme's --scrim. */
function scrimColor(scrim) {
  const own = rgba(getComputedStyle(scrim).backgroundColor);
  if (own[3] > 0) return own;
  return rgba(getComputedStyle(document.documentElement).getPropertyValue("--scrim"));
}

/** The duration and easing of a scrim's current fade, if it is on screen. */
function fadeOf(scrim) {
  if (!scrim || reducedMotion.matches || scrim.getClientRects().length === 0) {
    return { ms: 0, easing: "linear" };
  }
  const style = getComputedStyle(scrim);
  if (style.animationName === "none") return { ms: 0, easing: "linear" };
  const seconds = parseFloat(style.animationDuration);
  return {
    ms: Number.isFinite(seconds) ? Math.round(seconds * 1000) : 0,
    easing: style.animationTimingFunction.split(",")[0].trim() || "ease",
  };
}

/** Write the colors the edges show now, fading to them over `ms`. */
function paint(ms = 0, easing = "linear") {
  if (!statusBand) return;
  if (reducedMotion.matches) ms = 0;
  const transition = ms ? "background-color " + ms + "ms " + easing : "none";
  statusBand.style.transition = transition;
  bottomBand.style.transition = transition;

  if (popups.size === 0) {
    statusBand.style.removeProperty("background-color");
    bottomBand.style.removeProperty("background-color");
  } else {
    const root = getComputedStyle(document.documentElement);
    let top = rgba(root.getPropertyValue("--browser-chrome"));
    let foot = rgba(root.getPropertyValue("--browser-foot"));
    for (const popup of popups.values()) {
      const wash = scrimColor(popup.scrim);
      top = under(top, wash, popup.dim);
      foot = popup.sheetUp
        ? rgba(getComputedStyle(popup.sheet).backgroundColor)
        : under(foot, wash, popup.dim);
    }
    statusBand.style.backgroundColor = css(top);
    bottomBand.style.backgroundColor = css(foot);
  }
  refreshSystemBars(ms);
}

/* -------------------------------------------------------------- popups */

/**
 * A popup that dims the screen has opened, or has begun to close. Call it
 * once the popup's open state or closing class is on the page: the bars fade
 * with the scrim's own animation, read from `scrim`, and change at once if it
 * has none (or is already hidden). `sheet`, if given, covers the foot of the
 * screen while the popup is up; on close the foot keeps its fill for
 * `sheetMs`, until it has slid away.
 */
export function setPopupBars(id, open, { scrim, sheet = null, sheetMs = 0 } = {}) {
  const popup = popups.get(id);
  clearTimeout(popup?.timer);

  if (open) {
    popups.delete(id);
    popups.set(id, { scrim, sheet, sheetUp: Boolean(sheet), dim: 1, timer: 0 });
    const fade = fadeOf(scrim);
    paint(fade.ms, fade.easing);
    return;
  }

  if (!popup) return;
  popup.dim = 0;
  const fade = fadeOf(popup.scrim);
  const hold = popup.sheet && !reducedMotion.matches ? sheetMs : 0;
  const gone = Math.max(fade.ms, hold);
  if (gone === 0) {
    popups.delete(id);
    paint();
    return;
  }
  paint(fade.ms, fade.easing);
  popup.timer = setTimeout(() => {
    popups.delete(id);
    paint();
  }, gone);
}

/**
 * A drag moves a popup's scrim. `dim` is how much of it shows, 0 to 1. Pass
 * the scrim's own `ms` and `easing` when it eases back on release.
 */
export function dragPopupBars(id, dim, { ms = 0, easing = "linear" } = {}) {
  const popup = popups.get(id);
  if (!popup) return;
  popup.dim = Math.min(1, Math.max(0, dim));
  paint(ms, easing);
}

/* ---------------------------------------------------------------- setup */

export function initSystemBars() {
  statusBand = document.querySelector(".status-band");
  bottomBand = document.querySelector(".bottom-band");
  if (!statusBand || !bottomBand || probe) return;

  probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText =
    "position:absolute;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;";
  document.body.appendChild(probe);

  // Theme, appearance, and Auto following the system all come through here.
  onThemeChange(() => paint());
  // Back from the background or the back-forward cache.
  window.addEventListener("pageshow", () => refreshSystemBars());
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshSystemBars();
  });
  window.matchMedia("(prefers-color-scheme: dark)")
    .addEventListener("change", () => refreshSystemBars());
  refreshSystemBars();
}
