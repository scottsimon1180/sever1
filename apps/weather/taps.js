/* Taps, the way UIKit takes them.
 *
 * A finger that lands on a table row does not light it at once: it may be
 * the start of a scroll, and UIKit held a table's touches back 150ms to find
 * out. A button lights the moment it is touched. Either lets go on any move
 * past the slop, a cancel, or a scroll, and fires when the finger lifts on
 * it. Press feedback is `.is-pressed`, never :active.
 *
 * A handler that returns true keeps its target lit: it pushed a page, and
 * the row stays selected until the list comes back. Otherwise a quick tap
 * stays lit just long enough to be seen.
 *
 * Notes and Clock have the same thing, and Settings in its own table.js. An
 * app imports no other app, so this is Weather's own.
 */

export const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export const SLOP = 8;   /* px before a touch is a scroll, as everywhere else */
const FLASH = 120;       /* ms a quick tap stays lit; a judgement */

/* Taps on `el`, or with `selector` on whichever match inside it. `accept`
   may turn a touch away before it lights anything. */
export function onTap(el, handler, { selector = null, hold = 150, accept = null } = {}) {
  let press = null;

  const release = () => {
    if (!press) return;
    window.clearTimeout(press.timer);
    press.wiring.abort();
    press.target.classList.remove('is-pressed');
    press = null;
  };

  el.addEventListener('pointerdown', (event) => {
    if (press || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const target = selector ? event.target.closest(selector) : el;
    if (!target || !el.contains(target) || target.closest('.is-disabled')) return;
    if (accept && !accept(target, event)) return;
    const wiring = new AbortController();
    press = { target, id: event.pointerId, x0: event.clientX, y0: event.clientY, timer: 0, wiring };
    if (hold) press.timer = window.setTimeout(() => target.classList.add('is-pressed'), hold);
    else target.classList.add('is-pressed');

    window.addEventListener('pointermove', (move) => {
      if (!press || move.pointerId !== press.id) return;
      if (Math.abs(move.clientX - press.x0) >= SLOP || Math.abs(move.clientY - press.y0) >= SLOP) release();
    }, { signal: wiring.signal });

    window.addEventListener('pointerup', (up) => {
      if (!press || up.pointerId !== press.id) return;
      const tapped = selector ? up.target.closest?.(selector) === press.target : el.contains(up.target);
      const { target: pressed } = press;
      release();
      if (!tapped) return;
      pressed.classList.add('is-pressed');
      const keep = handler(pressed, up) === true;
      if (!keep) {
        if (hold) window.setTimeout(() => pressed.classList.remove('is-pressed'), FLASH);
        else pressed.classList.remove('is-pressed');
      }
    }, { signal: wiring.signal });

    window.addEventListener('pointercancel', (cancel) => {
      if (press && cancel.pointerId === press.id) release();
    }, { signal: wiring.signal });
  });

  el.addEventListener('keydown', (event) => {
    if ((event.key !== 'Enter' && event.key !== ' ') || event.repeat) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    const target = selector ? event.target.closest(selector) : el;
    if (!target || !el.contains(target) || target.closest('.is-disabled')) return;
    event.preventDefault();
    handler(target, event);
  });

  /* Scroll events do not bubble, but they are seen on the way down. */
  el.addEventListener('scroll', release, { capture: true, passive: true });
}
