/* A scrollbar that gets out of the way when the pane is idle.
 *
 * A macOS overlay scroller is only on screen while it is in use: it appears the
 * moment scrolling starts, stays while the list moves or the pointer is on it,
 * and fades once both have stopped. The desktop sidebar, the inspector's
 * Related list and the search-words list do the same. The canvas does not --
 * its bar stays up -- and the phone keeps the platform's own.
 *
 * This file decides *when*: it only toggles `scroll--bar-shown` on a scroller
 * marked `scroll--autohide`. How the bar looks, and the fade itself, are CSS;
 * see the desktop scrollbar rules in style.css. Everything visible is scoped to
 * the desktop breakpoint there, so the class toggling here is inert on a phone.
 *
 * The timing is the model Chromium's Mac overlay scrollbars use to match AppKit:
 * shown at full strength at once, held for half a second after the last
 * activity, then a quarter-second fade (the CSS transition).
 */

const HOLD_MS = 500;
const SHOWN = "scroll--bar-shown";

export function autohideScrollbar(scroller) {
  let timer = 0;
  let overBar = false;   // the pointer is over the bar's strip
  let pressed = false;   // a thumb drag or track click is under way

  const show = () => {
    clearTimeout(timer);
    scroller.classList.add(SHOWN);
  };

  const hideLater = () => {
    clearTimeout(timer);
    if (overBar || pressed) return;
    timer = setTimeout(() => scroller.classList.remove(SHOWN), HOLD_MS);
  };

  const flash = () => {
    show();
    hideLater();
  };

  /* The strip the bar occupies is whatever width the scroller loses to it.
     Measured rather than read from --scrollbar-size, so it is right in a
     browser that ignores the webkit styling and draws its own width. */
  const inBar = (event) => {
    const width = scroller.offsetWidth - scroller.clientWidth;
    return width > 0 &&
      event.clientX >= scroller.getBoundingClientRect().right - width;
  };

  scroller.addEventListener("scroll", flash, { passive: true });
  // A wheel turned against either end moves nothing, but macOS still shows the bar.
  scroller.addEventListener("wheel", flash, { passive: true });

  scroller.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    const over = inBar(event);
    if (over === overBar) return;
    overBar = over;
    if (over) show();
    else hideLater();
  });

  scroller.addEventListener("pointerleave", () => {
    if (!overBar) return;
    overBar = false;
    hideLater();
  });

  scroller.addEventListener("pointerdown", (event) => {
    if (!inBar(event)) return;
    pressed = true;
    show();
  });

  // A drag can end anywhere, well outside the pane. Losing the pointer or the
  // window must release it too, or the bar remains permanently visible.
  const release = () => {
    if (!pressed) return;
    pressed = false;
    hideLater();
  };
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
  window.addEventListener("blur", release);
}
