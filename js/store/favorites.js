/* Favorites, persisted in localStorage.
 *
 * Icons are stored by name, not by sheet position. Positions would be about
 * four times smaller, but they silently point at the wrong icon the moment the
 * sheet is regenerated in a different order -- and losing favorites is the one
 * thing this must never do. Names cost roughly 28 bytes each, so even a
 * thousand favorites is ~28 KB against a 5 MB budget.
 *
 * Storage is one newline-joined string. Names contain no newlines (the
 * generator asserts it), so no escaping or JSON overhead is needed. */

/* The key keeps the app's original British spelling. Renaming it would orphan
   every favorite already saved in a browser. */
const KEY = "sf8.favourites.v1";
const SEP = "\n";

let members = new Set();
let writable = true;
const listeners = new Set();

function readRaw() {
  try {
    return window.localStorage.getItem(KEY);
  } catch (error) {
    // Private browsing and blocked site-data both throw on access.
    writable = false;
    return null;
  }
}

function parse(raw) {
  const set = new Set();
  if (!raw) return set;
  for (const name of raw.split(SEP)) {
    if (name) set.add(name);
  }
  return set;
}

/** Write immediately -- a debounce would lose favorites if the tab closes. */
function persist() {
  if (!writable) return false;
  const payload = Array.from(members).join(SEP);
  try {
    window.localStorage.setItem(KEY, payload);
    return true;
  } catch (error) {
    // Quota exhausted, or site data revoked mid-session.
    writable = false;
    return false;
  }
}

function notify(detail) {
  for (const listener of listeners) listener(detail);
}

export function initFavorites() {
  members = parse(readRaw());

  // Keep multiple tabs of the app in step.
  window.addEventListener("storage", (event) => {
    // localStorage.clear() reports a null key and must clear this tab too.
    if (event.key !== KEY && event.key !== null) return;
    members = parse(event.newValue);
    notify({ type: "external" });
  });

  return { count: members.size, writable };
}

export const isFavorite = (name) => members.has(name);
export const favoriteCount = () => members.size;
export const favoriteNames = () => Array.from(members);

/** Add or remove a favorite. Returns the new state. */
export function toggleFavorite(name) {
  const nowFavorite = !members.has(name);
  if (nowFavorite) members.add(name);
  else members.delete(name);

  if (!persist()) {
    // Undo, so the star the user sees matches what survives a reload.
    if (nowFavorite) members.delete(name);
    else members.add(name);
    notify({ type: "error", name });
    return members.has(name);
  }

  notify({ type: "toggle", name, favorite: nowFavorite });
  return nowFavorite;
}

export function onFavoritesChanged(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
