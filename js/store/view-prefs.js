/* View preferences, persisted in localStorage.
 *
 * A Mac app remembers how you left a window's view options, so the grid's
 * density survives a reload. Kept apart from favorites: this is a handful of
 * bytes of throwaway UI state, and losing it costs nothing, so unlike
 * favorites it fails silently rather than telling the user.
 *
 * The stored value is a *column count*, not a pixel size. The slider picks how
 * many icons sit in a row and the cell is derived from that, so the same
 * preference means the same layout at any window width -- which a pixel size
 * did not: 88px cells were seven columns in one window and four in another.
 */

/* v1 held a cell size in pixels. The key is versioned rather than migrated:
   a stale size cannot be read as a column count, and the default is a better
   answer than an arithmetic guess at what the reader meant. */
const KEY = "sf8.gridColumns.v2";
const MOBILE_KEY = "sf8.mobileGridColumns.v1";
export const MIN_MOBILE_COLUMNS = 2;
export const MAX_MOBILE_COLUMNS = 6;

export function readMobileColumns() {
  try {
    const value = Number(window.localStorage.getItem(MOBILE_KEY));
    return Number.isInteger(value) && value >= MIN_MOBILE_COLUMNS && value <= MAX_MOBILE_COLUMNS
      ? value : MAX_MOBILE_COLUMNS;
  } catch {
    return MAX_MOBILE_COLUMNS;
  }
}

export function writeMobileColumns(value) {
  try { window.localStorage.setItem(MOBILE_KEY, String(value)); } catch { /* Session still works. */ }
}

export const DEFAULT_COLUMNS = 12;
export const MIN_COLUMNS = 6;
export const MAX_COLUMNS = 16;

const clamp = (n) =>
  Math.min(MAX_COLUMNS, Math.max(MIN_COLUMNS, Math.round(n)));

export function readGridColumns() {
  try {
    const stored = window.localStorage.getItem(KEY);
    // Nothing stored, or nothing readable as a number: the default is a better
    // answer than a guess. `Number("")` is 0, which would otherwise clamp to the
    // densest grid and read as a preference nobody set.
    if (stored === null || stored.trim() === "") return DEFAULT_COLUMNS;
    const value = Number(stored);
    // A corrupted or out-of-range value should not wedge the grid.
    return Number.isFinite(value) ? clamp(value) : DEFAULT_COLUMNS;
  } catch (error) {
    // Private browsing and blocked site data both throw on access.
    return DEFAULT_COLUMNS;
  }
}

export function writeGridColumns(columns) {
  try {
    window.localStorage.setItem(KEY, String(clamp(columns)));
  } catch (error) {
    /* Not worth surfacing: the density still applies for this session. */
  }
}
