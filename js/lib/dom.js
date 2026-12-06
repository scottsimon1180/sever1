/* Small DOM helpers. */

export const $ = (id) => document.getElementById(id);

export function setText(el, text) {
  el.textContent = text;
}

/** 7151 -> "7,151" */
export function formatCount(n) {
  return n.toLocaleString("en-US");
}

/* Category names are built into markup strings, and three of them contain an
 * ampersand ("Camera & Photos", "Objects & Tools", "Privacy & Security"). */
export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Coalesce rapid calls into one, on the next animation frame. */
export function onFrame(fn) {
  let queued = false;
  return (...args) => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      fn(...args);
    });
  };
}

/* Delay a call until input settles.
 *
 * `cancel()` drops a call that is already waiting. Anywhere that does the same
 * work immediately -- clearing the search field, opening a category -- has to
 * call it, or the pending run lands a moment later and redoes the work on top
 * of whatever the reader has done since. */
export function debounce(fn, ms) {
  let timer = 0;
  const run = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
  run.cancel = () => clearTimeout(timer);
  return run;
}
