/* Theme choices are stored independently for mobile and desktop. A theme
 * available to only one layout can therefore never displace the other
 * layout's last valid selection. */

const KEY = "sf8.themePreferences.v1";

const isRecord = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export function readThemePreferences() {
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    /* JSON arrays are objects too, but assigning `preferences[layout]` to one
       creates a named property that JSON.stringify silently drops. Treat only
       a preference record as writable state so a corrupted `[]` value can
       repair itself on the next selection. */
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function writeThemePreference(layout, choice) {
  try {
    const preferences = readThemePreferences();
    preferences[layout] = {
      theme: choice.theme,
      appearance: choice.appearance,
    };
    window.localStorage.setItem(KEY, JSON.stringify(preferences));
  } catch {
    /* Visual state still applies for this session if storage is unavailable. */
  }
}
