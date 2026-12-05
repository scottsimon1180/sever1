/* The Home screen's icon size, as Settings sets it.
 *
 * The owner's tool for choosing a size, not an iOS 6 setting. By default
 * `measure()` in js/layout.js stops the icons at 63pt, the owner's choice,
 * a little over a modern iPhone's 60pt; a size set here moves that cap. It is still only a cap: the Home screen
 * never grows past what the screen's width and height hold, so a size too
 * big for the phone comes out as big as fits.
 *
 * Settings sets it with a slider from 60pt to 70pt in steps of 1pt.
 * Stored under `ios6.iconsize`, in points. Absent is the default.
 */

export const DEFAULT_ICON_SIZE = 63;
export const MIN_ICON_SIZE = 60;
export const MAX_ICON_SIZE = 70;
export const ICON_SIZE_STEP = 1;

const KEY = 'ios6.iconsize';

const listeners = new Set();

const clamp = (value) => Math.min(MAX_ICON_SIZE, Math.max(MIN_ICON_SIZE,
  Math.round(value / ICON_SIZE_STEP) * ICON_SIZE_STEP));

function load() {
  try {
    const stored = parseFloat(localStorage.getItem(KEY));
    return Number.isFinite(stored) ? clamp(stored) : DEFAULT_ICON_SIZE;
  } catch {
    return DEFAULT_ICON_SIZE;
  }
}

let size = load();

export const getIconSize = () => size;

/* A number of points, or the default for anything else. Tells main.js to
   lay the Home screen out again. */
export function setIconSize(value) {
  const next = Number.isFinite(value) ? clamp(value) : DEFAULT_ICON_SIZE;
  if (next === size) return size;
  size = next;
  try {
    if (size === DEFAULT_ICON_SIZE) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(size));
  } catch {
    /* It comes back at the default next launch. */
  }
  listeners.forEach((fn) => fn(size));
  return size;
}

export function onIconSizeChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
