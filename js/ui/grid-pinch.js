/* Two-finger sizing for the phone grid.
 *
 * Touch events rather than pointer events: a second finger has to be able to
 * claim the gesture without taking native one-finger scrolling away from the
 * first.
 *
 * What this reports is only the distance between the fingers, as a ratio of
 * what it was when they landed, live. It does not decide anything: what a
 * ratio is worth belongs to the grid, which is the only thing that knows what
 * sizes it can actually draw. Stepping a column at a time from here -- the
 * shape this had -- meant a quick pinch crossed several densities before any
 * of them reached the screen, so the reader arrived somewhere they had not
 * aimed for and had to walk back. */

/* How long a tap is ignored after a pinch. Lifting two fingers from a tile
   sends a click, and opening a symbol the reader was only resizing is the one
   mistake this gesture can make. */
const SUPPRESS_MS = 450;

export function wireGridPinch(element, { enabled, begin, update, end }) {
  let gesture = null;
  let suppressUntil = 0;

  const distance = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

  /** Close the gesture where the fingers left it: interrupted is finished,
      not undone -- the reader has been looking at the answer the whole time. */
  const close = () => {
    if (gesture || suppressUntil === Infinity) suppressUntil = performance.now() + SUPPRESS_MS;
    if (!gesture) return;
    gesture = null;
    end();
  };

  element.addEventListener("touchstart", (event) => {
    if (!enabled() || event.touches.length !== 2) { close(); return; }
    event.preventDefault();
    const [a, b] = event.touches;
    gesture = { ids: [a.identifier, b.identifier], distance: Math.max(1, distance(a, b)) };
    suppressUntil = Infinity;
    begin({
      clientX: (a.clientX + b.clientX) / 2,
      clientY: (a.clientY + b.clientY) / 2,
    });
  }, { passive: false });

  element.addEventListener("touchmove", (event) => {
    if (!gesture) return;
    if (!enabled() || event.touches.length !== 2) { close(); return; }
    event.preventDefault();
    const touches = Array.from(event.touches);
    const [a, b] = gesture.ids.map((id) => touches.find((touch) => touch.identifier === id));
    if (!a || !b) { close(); return; }
    update(Math.max(1, distance(a, b)) / gesture.distance);
  }, { passive: false });

  element.addEventListener("touchend", (event) => {
    const was = gesture !== null || suppressUntil === Infinity;
    if (gesture) { gesture = null; end(); }
    /* A finger still down is a gesture still in progress as far as the tap
       that follows is concerned; the countdown starts when the last one goes. */
    if (was) {
      suppressUntil = event.touches.length === 0
        ? performance.now() + SUPPRESS_MS
        : Infinity;
    }
  }, { passive: true });

  element.addEventListener("touchcancel", close, { passive: true });
  window.addEventListener("blur", close);
  window.addEventListener("resize", close);
  document.addEventListener("visibilitychange", close);

  element.addEventListener("click", (event) => {
    if (performance.now() < suppressUntil && event.detail !== 0) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
}
