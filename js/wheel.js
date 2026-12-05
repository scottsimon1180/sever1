/* The mouse wheel, on a desktop, and which way it turns things.
 *
 * iOS 6 had no wheel; this is the simulator's own. It does two kinds of
 * thing, and Settings > General > Scroll Wheel turns each kind round by
 * itself:
 *
 *   pages    the Home screen's pages and the app switcher's tray. Down (or
 *            right) is the next page, unless reversed.
 *   sliders  "slide to unlock" and "slide to power off" (js/slider.js).
 *            Down (or right) rolls the knob toward the end, unless reversed.
 *
 * Stored under `ios6.wheel`: { pages, sliders }, each true when reversed.
 * Absent is the default.
 */

const KEY = 'ios6.wheel';
export const WHEEL_KINDS = ['pages', 'sliders'];

const NOTCH = 50;   /* px of wheel that turns a page; a mouse's notch is 100 */
const LOCK = 250;   /* ms after a page turns before the wheel can turn another */
const PAUSE = 160;  /* ms without a wheel event: the next begins a new push */

function load() {
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    stored = null;
  }
  const state = { pages: false, sliders: false };
  if (stored && typeof stored === 'object') {
    WHEEL_KINDS.forEach((kind) => {
      if (typeof stored[kind] === 'boolean') state[kind] = stored[kind];
    });
  }
  return state;
}

const state = load();

export const wheelReversed = (kind) => state[kind] === true;

export function setWheelReversed(kind, on) {
  if (!WHEEL_KINDS.includes(kind) || state[kind] === Boolean(on)) return;
  state[kind] = Boolean(on);
  try {
    if (WHEEL_KINDS.some((name) => state[name])) localStorage.setItem(KEY, JSON.stringify(state));
    else localStorage.removeItem(KEY);
  } catch {
    /* It comes back at the default next launch. */
  }
}

/* How far a wheel event turned, in px along whichever axis it turned most,
   the way round this kind of thing is set: positive is onward. A line is
   40px; a page, `page` px. */
export function wheelDelta(event, kind, page = 800) {
  const raw = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
  const unit = event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? page : 1;
  return raw * unit * (state[kind] ? -1 : 1);
}

/* Pages by wheel. A notch is a page. A trackpad sends a stream of small
   steps and then coasts, so the steps are added up to a notch's worth, and
   once a page has turned the rest of that stream is let go by: only a
   pause, or a push clearly harder than the coasting, turns another.
   Returns a function that takes each wheel event and answers 1 for the next
   page, -1 for the one before, 0 for neither. */
export function wheelPager() {
  const wheel = { sum: 0, last: 0, size: 0, turned: 0, spent: false };

  return (event, page) => {
    const delta = wheelDelta(event, 'pages', page);
    if (!delta) return 0;
    const size = Math.abs(delta);
    const at = event.timeStamp;

    if (at - wheel.last > PAUSE) {
      wheel.sum = 0;
      wheel.spent = false;
    } else if (wheel.spent && at - wheel.turned >= LOCK &&
        (size >= NOTCH || size > wheel.size * 1.3 + 1)) {
      wheel.sum = 0;
      wheel.spent = false;
    }
    wheel.last = at;
    wheel.size = size;
    if (wheel.spent) return 0;

    if (Math.sign(delta) !== Math.sign(wheel.sum)) wheel.sum = 0;
    wheel.sum += delta;
    if (Math.abs(wheel.sum) < NOTCH) return 0;

    const direction = Math.sign(wheel.sum);
    wheel.sum = 0;
    wheel.spent = true;
    wheel.turned = at;
    return direction;
  };
}
