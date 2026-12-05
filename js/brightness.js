/* The screen's brightness, as Settings' slider sets it.
 *
 * No web page can reach the iPhone's backlight -- Safari has no API for it,
 * even in a Home Screen web app -- so the simulator dims itself instead: a
 * layer of black over the whole screen, clear at full brightness. It lies
 * over everything the page draws, the status band included, but not over the
 * status bar iOS draws above the page.
 *
 * Stored under `ios6.brightness`, 0 to 1. Full brightness is the default,
 * and the simulator as it has always looked; at the default nothing is
 * stored.
 */

export const DEFAULT_BRIGHTNESS = 1;

/* How dark the black is at the bottom of the slider. A judgement: iOS 6's
   lowest brightness was dim but never unreadable. */
const DARKEST = 0.75;

const KEY = 'ios6.brightness';

let layer = null;
let level = DEFAULT_BRIGHTNESS;

const clamp01 = (value) => Math.min(1, Math.max(0, value));

function load() {
  try {
    const stored = parseFloat(localStorage.getItem(KEY));
    return Number.isFinite(stored) ? clamp01(stored) : DEFAULT_BRIGHTNESS;
  } catch {
    return DEFAULT_BRIGHTNESS;
  }
}

function apply() {
  if (!layer) return;
  layer.style.opacity = String((1 - level) * DARKEST);
}

/* At launch: the layer, and the brightness it was left at. */
export function bindBrightness(el) {
  layer = el;
  level = load();
  apply();
}

export const getBrightness = () => level;

/* While a finger drags the slider, `save: false`; the value is stored once
   when it lets go. */
export function setBrightness(value, { save = true } = {}) {
  level = clamp01(value);
  apply();
  if (!save) return;
  try {
    if (level === DEFAULT_BRIGHTNESS) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(level));
  } catch {
    /* It comes back at full brightness next launch. */
  }
}
