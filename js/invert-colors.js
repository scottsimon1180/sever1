/* Invert Colors, as Settings' switch sets it.
 *
 * iOS 6 kept this under General > Accessibility; the owner put it under the
 * brightness slider, where Auto-Brightness was. A layer over the whole
 * screen inverts everything beneath it with a backdrop filter -- photos
 * included, as iOS 6 did -- and takes no touches. It lies under the
 * brightness layer, so a dimmed screen stays dark. iOS's own status bar is
 * not the page's and stays as it is.
 *
 * Stored under `ios6.invert`, '1' while it is on. Off by default, and then
 * nothing is stored.
 */

const KEY = 'ios6.invert';

let layer = null;
let on = false;

function load() {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/* At launch: the layer, and whether it was left on. */
export function bindInvert(el) {
  layer = el;
  on = load();
  layer.hidden = !on;
}

export const getInvert = () => on;

export function setInvert(value) {
  on = Boolean(value);
  if (layer) layer.hidden = !on;
  try {
    if (on) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    /* It comes back off next launch. */
  }
}
