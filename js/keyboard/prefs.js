/* The keyboard's settings: Settings > General > Keyboard.
 *
 * Four are iOS 6's own, on that page: Auto-Capitalization, Auto-Correction,
 * Enable Caps Lock and the "." Shortcut. Keyboard Clicks was in Settings >
 * Sounds, which the simulator has not built, and stands with them here by
 * the owner's choice. All on, as iOS 6 shipped.
 *
 * Kept under `ios6.keyboard`, so Reset All Settings clears it: only the
 * switches that differ from how it shipped, and nothing when none does.
 */

const KEY = 'ios6.keyboard';

export const DEFAULTS = Object.freeze({
  capitals: true,     // Auto-Capitalization
  correction: true,   // Auto-Correction
  capsLock: true,     // Enable Caps Lock
  period: true,       // "." Shortcut
  clicks: true,       // Keyboard Clicks
});

let cached = null;
const listeners = new Set();

function read() {
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    stored = null;
  }
  const prefs = { ...DEFAULTS };
  if (stored && typeof stored === 'object') {
    for (const name of Object.keys(DEFAULTS)) {
      if (typeof stored[name] === 'boolean') prefs[name] = stored[name];
    }
  }
  return prefs;
}

export function keyboardPrefs() {
  if (!cached) cached = read();
  return cached;
}

export function setKeyboardPref(name, on) {
  if (!(name in DEFAULTS)) return;
  cached = { ...keyboardPrefs(), [name]: Boolean(on) };
  try {
    const changed = {};
    for (const key of Object.keys(DEFAULTS)) {
      if (cached[key] !== DEFAULTS[key]) changed[key] = cached[key];
    }
    if (Object.keys(changed).length) localStorage.setItem(KEY, JSON.stringify(changed));
    else localStorage.removeItem(KEY);
  } catch {
    /* It lasts until the page is closed. */
  }
  listeners.forEach((listener) => listener(name, cached[name]));
}

export function onKeyboardPrefChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
