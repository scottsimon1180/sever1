/* Recently viewed icons and the desktop inspector's Back/Forward trail.
 *
 * The persistent list is a deduplicated MRU: revisiting a symbol moves it to
 * the front and refreshes its expiry time. The navigation trail is deliberately
 * separate and session-only, so Back and Forward can revisit the same symbol
 * more than once without creating duplicate rows in the History category. */

const HISTORY_KEY = "sf8.iconHistory.v1";
const RETENTION_KEY = "sf8.iconHistoryRetention.v1";
const DEFAULT_RETENTION = "30-days";
const MAX_TIMEOUT = 2_147_000_000;

export const HISTORY_RETENTION_OPTIONS = Object.freeze([
  { id: "1-day", label: "1 day", milliseconds: 24 * 60 * 60 * 1000 },
  { id: "1-week", label: "1 week", milliseconds: 7 * 24 * 60 * 60 * 1000 },
  { id: "30-days", label: "30 days", milliseconds: 30 * 24 * 60 * 60 * 1000 },
  { id: "90-days", label: "90 days", milliseconds: 90 * 24 * 60 * 60 * 1000 },
  { id: "never", label: "Never", milliseconds: null },
]);

const retentionById = new Map(
  HISTORY_RETENTION_OPTIONS.map((option) => [option.id, option])
);

let entries = [];
let retention = DEFAULT_RETENTION;
let writable = true;
let validateName = () => true;
let expiryTimer = 0;

let navigation = [];
let navigationIndex = -1;

const historyListeners = new Set();
const navigationListeners = new Set();

function read(key) {
  try {
    return window.localStorage.getItem(key);
  } catch (error) {
    writable = false;
    return null;
  }
}

function parseEntries(raw) {
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    // Keep only the newest valid timestamp for each name. Sorting also repairs
    // an externally edited payload whose rows are no longer in MRU order.
    const newest = new Map();
    for (const item of parsed) {
      if (!Array.isArray(item) || item.length < 2) continue;
      const [name, viewedAt] = item;
      if (typeof name !== "string" || !name || !validateName(name)) continue;
      if (!Number.isFinite(viewedAt) || viewedAt <= 0) continue;
      newest.set(name, Math.max(newest.get(name) || 0, viewedAt));
    }

    return Array.from(newest, ([name, viewedAt]) => ({ name, viewedAt }))
      .sort((a, b) => b.viewedAt - a.viewedAt);
  } catch (error) {
    return [];
  }
}

function readRetention(raw) {
  return retentionById.has(raw) ? raw : DEFAULT_RETENTION;
}

function write(key, value) {
  if (!writable) return false;
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
    return true;
  } catch (error) {
    writable = false;
    return false;
  }
}

function persistEntries() {
  if (entries.length === 0) return write(HISTORY_KEY, null);
  return write(
    HISTORY_KEY,
    JSON.stringify(entries.map(({ name, viewedAt }) => [name, viewedAt]))
  );
}

function notifyHistory(detail) {
  for (const listener of historyListeners) listener(detail);
}

function navigationState() {
  return {
    canGoBack: navigationIndex > 0,
    canGoForward: navigationIndex >= 0 && navigationIndex < navigation.length - 1,
  };
}

function notifyNavigation() {
  const state = navigationState();
  for (const listener of navigationListeners) listener(state);
}

function pruneExpired(now = Date.now()) {
  const duration = retentionById.get(retention).milliseconds;
  if (duration === null || entries.length === 0) return false;

  const cutoff = now - duration;
  const kept = entries.filter((entry) => entry.viewedAt >= cutoff);
  if (kept.length === entries.length) return false;
  entries = kept;
  return true;
}

function scheduleExpiry() {
  clearTimeout(expiryTimer);
  expiryTimer = 0;

  const duration = retentionById.get(retention).milliseconds;
  if (duration === null || entries.length === 0) return;

  const oldest = entries[entries.length - 1];
  const delay = Math.max(1, oldest.viewedAt + duration - Date.now() + 25);
  expiryTimer = setTimeout(() => {
    if (pruneExpired()) {
      persistEntries();
      notifyHistory({ type: "expire" });
    }
    scheduleExpiry();
  }, Math.min(delay, MAX_TIMEOUT));
}

function touch(name) {
  const viewedAt = Date.now();
  entries = entries.filter((entry) => entry.name !== name);
  entries.unshift({ name, viewedAt });
  pruneExpired(viewedAt);
  persistEntries();
  scheduleExpiry();
  notifyHistory({ type: "visit", name });
}

function resetNavigation() {
  navigation = [];
  navigationIndex = -1;
  notifyNavigation();
}

export function initHistory(options = {}) {
  validateName = typeof options.validateName === "function"
    ? options.validateName
    : () => true;
  retention = readRetention(read(RETENTION_KEY));
  entries = parseEntries(read(HISTORY_KEY));
  pruneExpired();
  persistEntries();
  scheduleExpiry();
  resetNavigation();

  // Keep the recent list and retention choice aligned across open tabs. The
  // navigation cursor remains local unless another tab explicitly clears it.
  window.addEventListener("storage", (event) => {
    if (event.key === null) {
      entries = [];
      retention = DEFAULT_RETENTION;
      clearTimeout(expiryTimer);
      resetNavigation();
      notifyHistory({ type: "external-clear" });
      return;
    }

    if (event.key === HISTORY_KEY) {
      entries = parseEntries(event.newValue);
      pruneExpired();
      scheduleExpiry();
      if (entries.length === 0) resetNavigation();
      notifyHistory({ type: "external" });
    } else if (event.key === RETENTION_KEY) {
      retention = readRetention(event.newValue);
      if (pruneExpired()) persistEntries();
      scheduleExpiry();
      notifyHistory({ type: "external-retention", retention });
    }
  });

  return { count: entries.length, retention, writable };
}

export const historyNames = () => entries.map((entry) => entry.name);
export const historyCount = () => entries.length;
export const historyRetention = () => retention;
export const canGoBack = () => navigationState().canGoBack;
export const canGoForward = () => navigationState().canGoForward;

/** Record a user selection and drop any Forward branch it replaces. */
export function visitIcon(name) {
  if (typeof name !== "string" || !name || !validateName(name)) return;

  let navigationChanged = false;
  if (navigationIndex === -1) {
    navigation = [name];
    navigationIndex = 0;
    navigationChanged = true;
  } else if (navigation[navigationIndex] !== name) {
    navigation = navigation.slice(0, navigationIndex + 1);
    navigation.push(name);
    navigationIndex = navigation.length - 1;
    navigationChanged = true;
  }

  touch(name);
  if (navigationChanged) notifyNavigation();
}

function moveNavigation(step) {
  const next = navigationIndex + step;
  if (next < 0 || next >= navigation.length) return null;
  navigationIndex = next;
  const name = navigation[navigationIndex];
  touch(name);
  notifyNavigation();
  return name;
}

export const goBackInHistory = () => moveNavigation(-1);
export const goForwardInHistory = () => moveNavigation(1);

export function setHistoryRetention(id) {
  if (!retentionById.has(id) || id === retention) return;
  retention = id;
  write(RETENTION_KEY, retention);
  const removed = pruneExpired();
  if (removed) persistEntries();
  scheduleExpiry();
  notifyHistory({ type: "retention", retention, removed });
}

/** Clear both the persistent list and the desktop navigation trail. */
export function clearHistory() {
  entries = [];
  clearTimeout(expiryTimer);
  expiryTimer = 0;
  persistEntries();
  resetNavigation();
  notifyHistory({ type: "clear" });
}

export function onHistoryChanged(listener) {
  historyListeners.add(listener);
  return () => historyListeners.delete(listener);
}

export function onHistoryNavigationChanged(listener) {
  navigationListeners.add(listener);
  listener(navigationState());
  return () => navigationListeners.delete(listener);
}
