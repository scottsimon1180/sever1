/* Home Screen navigation stays in memory. Safari owns browser edge swipes.
 * Other platforms retain their existing hash routing. */
const listeners = new Set();
const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = ios && (navigator.standalone === true ||
  window.matchMedia("(display-mode: standalone)").matches);
const browserNavigation = ios && !standalone;
const HISTORY_KEY = "sfSymbolsNavigation";
let currentHash = window.location.hash || "#/";
let pendingBack = false;

export const usesBrowserNavigation = () => browserNavigation;

function parseHash(hash) {
  const match = /^#\/c\/(.+)$/.exec(hash);
  if (!match) return { view: "home", category: null };
  try {
    return { view: "grid", category: decodeURIComponent(match[1]) };
  } catch (error) {
    return { view: "home", category: null };
  }
}

function notify(animate = true) {
  const route = parseHash(currentHash);
  for (const listener of listeners) listener(route, { animate });
}

function writeHistory(hash, push, parentHome = false) {
  const state = { ...window.history.state,
    [HISTORY_KEY]: { hash, parentHome } };
  window.history[push ? "pushState" : "replaceState"](state, "", hash);
  currentHash = hash;
  notify();
}

export function goHome() {
  if (pendingBack) return;
  if (standalone) {
    currentHash = "#/";
    notify();
  } else if (browserNavigation) {
    const entry = window.history.state?.[HISTORY_KEY];
    // Only traverse an entry created above this app's home. Direct links
    // must return home without leaving for an unrelated website.
    if (entry?.hash === currentHash && entry.parentHome) {
      pendingBack = true;
      window.history.back();
    } else {
      writeHistory("#/", false);
    }
  } else if (window.location.hash === "#/" || window.location.hash === "") {
    notify();
  } else {
    window.location.hash = "#/";
  }
}

export function goCategory(name) {
  if (pendingBack) return;
  const hash = "#/c/" + encodeURIComponent(name);
  if (hash === currentHash) return;
  if (standalone) {
    currentHash = hash;
    notify();
  } else if (browserNavigation) {
    const fromHome = parseHash(currentHash).view === "home";
    const entry = window.history.state?.[HISTORY_KEY];
    writeHistory(hash, fromHome, fromHome ||
      (entry?.hash === currentHash && entry.parentHome === true));
  } else {
    window.location.hash = hash;
  }
}

function onHistoryChange() {
  const hash = window.location.hash || "#/";
  const animate = !browserNavigation || pendingBack;
  pendingBack = false;
  // A traversal can emit both popstate and hashchange. Render only once.
  if (hash === currentHash) return;
  currentHash = hash;
  notify(animate);
}

export function startRouter(listener) {
  listeners.add(listener);
  if (!standalone) {
    window.addEventListener("hashchange", onHistoryChange);
    if (browserNavigation) window.addEventListener("popstate", onHistoryChange);
  }
  notify(false);
}
