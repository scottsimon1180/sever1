/* Portrait, always.
 *
 * The iOS 6 iPhone never turned its Home screen, its lock screen or Settings
 * on their side, and neither does this. A web page cannot lock the phone's
 * orientation -- iOS ignores the manifest's `orientation` and refuses
 * screen.orientation.lock() -- so when the phone is turned, iOS turns the
 * page and this turns the phone straight back: `.phone` -- the screen box
 * and, when there is one, the Home button's glass under it -- is laid out at
 * the phone's portrait size and rotated against the turn, so it stays
 * upright on the phone's glass, the notch at its top.
 *
 * Only the box turns; the page's coordinates do not. Pointer and touch
 * positions, and the rects getBoundingClientRect() gives for anything in the
 * box, are still the turned page's. So while turned both are rewritten here,
 * once, into the box's own upright coordinates, and every other module goes
 * on reading clientX and rects as if nothing had moved.
 *
 * Only a touch screen turns. A desktop window, however wide, never does, and
 * keeps its handset frame (css/base.css).
 *
 * Imported first by main.js, so it is in place before anything measures.
 */

const phone = document.getElementById('phone');
const root = document.documentElement;

/* How far the box is rotated, in CSS degrees: -90, 0 or 90. */
let turn = 0;
/* The page's size, turned. */
let vw = 0;
let vh = 0;

/* How far the phone is turned from upright, counterclockwise: 0, 90, 180 or
   270. iOS's own window.orientation says 90 for a phone turned to the left
   and -90 for one turned right; screen.orientation is the standard's. */
function phoneAngle() {
  let angle = 0;
  if (typeof window.orientation === 'number') angle = window.orientation;
  else if (window.screen && window.screen.orientation) angle = window.screen.orientation.angle || 0;
  return ((angle % 360) + 360) % 360;
}

const touchScreen = () =>
  Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

/* A point on the turned page, in the upright box's coordinates. */
function toDevice(x, y) {
  if (turn < 0) return { x: vh - y, y: x };
  return { x: y, y: vw - x };
}

function update() {
  const angle = phoneAngle();
  /* Turned left, the phone's top is at the page's left: the box turns a
     quarter anticlockwise to put its top there. Upside down is left alone,
     as iPhones leave it. */
  turn = touchScreen() && (angle === 90 || angle === 270) ? (angle === 90 ? -90 : 90) : 0;
  vw = window.innerWidth;
  vh = window.innerHeight;

  root.classList.toggle('is-turned', turn !== 0);
  if (!turn) {
    phone.style.removeProperty('width');
    phone.style.removeProperty('height');
    phone.style.removeProperty('transform');
    return;
  }
  phone.style.width = `${vh}px`;
  phone.style.height = `${vw}px`;
  phone.style.transform = turn < 0
    ? `translate(0, ${vh}px) rotate(-90deg)`
    : `translate(${vw}px, 0) rotate(90deg)`;
}

export const isTurned = () => turn !== 0;

/* The safe-area insets on the box's own edges, while turned: the page's,
   read off a probe, handed round a quarter. Null while upright, when the
   usual env() readings are already right. */
export function turnedInsets() {
  if (!turn) return null;
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) ' +
    'env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
  document.body.appendChild(probe);
  const style = getComputedStyle(probe);
  const page = {
    top: parseFloat(style.paddingTop) || 0,
    right: parseFloat(style.paddingRight) || 0,
    bottom: parseFloat(style.paddingBottom) || 0,
    left: parseFloat(style.paddingLeft) || 0,
  };
  probe.remove();
  return turn < 0
    ? { top: page.left, right: page.top, bottom: page.right, left: page.bottom }
    : { top: page.right, right: page.bottom, bottom: page.left, left: page.top };
}

/* Coordinates -------------------------------------------------------- */

/* Rewrite a pair of point getters on an interface -- clientX and clientY,
   say -- to answer in the box's coordinates while turned. */
function patchPoint(proto, xName, yName) {
  const gx = Object.getOwnPropertyDescriptor(proto, xName);
  const gy = Object.getOwnPropertyDescriptor(proto, yName);
  if (!gx || !gy || !gx.get || !gy.get) return;
  Object.defineProperty(proto, xName, {
    configurable: true,
    enumerable: gx.enumerable,
    get() {
      const x = gx.get.call(this);
      return turn ? toDevice(x, gy.get.call(this)).x : x;
    },
  });
  Object.defineProperty(proto, yName, {
    configurable: true,
    enumerable: gy.enumerable,
    get() {
      const y = gy.get.call(this);
      return turn ? toDevice(gx.get.call(this), y).y : y;
    },
  });
}

[['clientX', 'clientY'], ['pageX', 'pageY'], ['x', 'y']].forEach(([x, y]) => {
  if (window.MouseEvent) patchPoint(MouseEvent.prototype, x, y);
  if (window.Touch && x !== 'x') patchPoint(Touch.prototype, x, y);
});

/* An element in the box measures in the box's coordinates. Everything in it
   is square to the box, so the page's rect, turned back, is exact. */
const pageRect = Element.prototype.getBoundingClientRect;
Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
  const rect = pageRect.call(this);
  if (!turn || !phone.contains(this)) return rect;
  const a = toDevice(rect.left, rect.top);
  const b = toDevice(rect.right, rect.bottom);
  return new DOMRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x), Math.abs(a.y - b.y));
};

/* Before main.js's own resize handler, which re-measures the box: this one
   was registered first. */
update();
window.addEventListener('resize', update);
window.addEventListener('orientationchange', update);
if (window.screen && window.screen.orientation && window.screen.orientation.addEventListener) {
  window.screen.orientation.addEventListener('change', update);
}
