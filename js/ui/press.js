/* Press feedback for rows and tiles.
 *
 * Safari paints `:active` the instant a finger lands, so a swipe up the
 * category list or the grid lights whatever the thumb happened to start on and
 * drags that highlight along behind it. iOS itself never does this: a table
 * view waits to see whether the finger is a tap or the first frame of a
 * scroll, and takes the highlight back the moment the scroller moves. So every
 * press rule in the stylesheets is written against a modifier class, and this
 * module owns when that class is on.
 *
 * A touch therefore holds before it paints, and a scroll, a drift past the
 * slop, or a canceled pointer takes the paint back. A tap quicker than the
 * hold is still a tap and still has to be seen, so lifting early flashes the
 * press rather than skipping it. Nothing else can turn into a scroll, so a
 * mouse -- and Enter or Space on a focused control -- presses at once, exactly
 * as `:active` did.
 */

/* Every pressable surface that lives inside a scroller, with the modifier its
   stylesheets style. BEM, so each block names its own. */
const TARGETS = [
  { match: ".row", pressed: "row--pressed" },
  { match: ".cell", pressed: "cell--pressed" },
  { match: ".related__tile", pressed: "related__tile--pressed" },
];
const SELECTOR = TARGETS.map((target) => target.match).join(", ");

const HOLD_MS = 110;   // a finger has to stay this long to read as a press
const FLASH_MS = 100;  // and one that lifts sooner still shows this much
const SLOP = 10;       // px of drift a press survives before it is a scroll

let element = null;     // what the press belongs to, painted or still waiting
let pressedClass = "";
let pointerId = -1;
let keyed = false;      // the press came from Enter or Space, not a pointer
let startX = 0;
let startY = 0;
let holdTimer = 0;
let flashTimer = 0;

function pressableFrom(node) {
  return node && node.closest ? node.closest(SELECTOR) : null;
}

function classFor(el) {
  for (const target of TARGETS) {
    if (el.matches(target.match)) return target.pressed;
  }
  return "";
}

function paint() {
  holdTimer = 0;
  if (element) element.classList.add(pressedClass);
}

function clear() {
  clearTimeout(holdTimer);
  clearTimeout(flashTimer);
  holdTimer = 0;
  flashTimer = 0;
  if (element) element.classList.remove(pressedClass);
  element = null;
  pressedClass = "";
  pointerId = -1;
  keyed = false;
}

function onPointerDown(event) {
  // A second finger arriving -- the start of a pinch -- ends the first one's
  // press along with anything already painted.
  clear();
  if (!event.isPrimary || event.button > 0) return;

  const el = pressableFrom(event.target);
  if (!el) return;

  element = el;
  pressedClass = classFor(el);
  pointerId = event.pointerId;
  startX = event.clientX;
  startY = event.clientY;

  if (event.pointerType === "mouse") element.classList.add(pressedClass);
  else holdTimer = setTimeout(paint, HOLD_MS);
}

function onPointerMove(event) {
  if (!element || event.pointerId !== pointerId) return;
  if (event.pointerType === "mouse") {
    // A held mouse keeps its press until it leaves the control, which is what
    // :active did. A finger gets the slop instead: it is aiming, not pointing.
    if (!element.contains(event.target)) clear();
    return;
  }
  if (Math.hypot(event.clientX - startX, event.clientY - startY) > SLOP) clear();
}

function onPointerUp(event) {
  if (!element || event.pointerId !== pointerId) return;

  // Painted already, or pressed on the way down as a mouse is: done.
  if (holdTimer === 0) {
    clear();
    return;
  }

  /* Lifted inside the hold. The tap was real and has to register, so the press
     it never got is shown now, for long enough to be seen. The element stays
     claimed while it fades so that the next press can still take it back. */
  clearTimeout(holdTimer);
  holdTimer = 0;
  pointerId = -1;
  const flashed = element;
  const flashedClass = pressedClass;
  flashed.classList.add(flashedClass);
  flashTimer = setTimeout(() => {
    flashTimer = 0;
    flashed.classList.remove(flashedClass);
    if (element === flashed) {
      element = null;
      pressedClass = "";
    }
  }, FLASH_MS);
}

/* The signal that a touch was a scroll after all. A flash is a tap that has
   already happened, so the scrolling a tap itself causes -- revealing a
   selected tile, opening a view -- must not swallow its feedback. */
function onScroll() {
  if (flashTimer === 0) clear();
}

function onKeyDown(event) {
  if (event.repeat || (event.key !== "Enter" && event.key !== " ")) return;
  const el = pressableFrom(event.target);
  if (!el) return;
  clear();
  element = el;
  pressedClass = classFor(el);
  keyed = true;
  element.classList.add(pressedClass);
}

function onKeyUp() {
  if (keyed) clear();
}

export function initPress() {
  document.addEventListener("pointerdown", onPointerDown, { passive: true });
  document.addEventListener("pointermove", onPointerMove, { passive: true });
  document.addEventListener("pointerup", onPointerUp, { passive: true });
  document.addEventListener("pointercancel", clear, { passive: true });
  // Scroll does not bubble; capture is the only way to hear every scroller.
  document.addEventListener("scroll", onScroll, { capture: true, passive: true });
  document.addEventListener("keydown", onKeyDown, { passive: true });
  document.addEventListener("keyup", onKeyUp, { passive: true });
  // Whatever takes the app away -- a sheet, an alert, the app switcher --
  // leaves no press behind.
  window.addEventListener("blur", clear);
}
