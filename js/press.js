/* A press that comes to nothing, and a button's face laid up whole.
 *
 * The apps with one screen and nothing behind it -- Music, Videos, Messages,
 * Passbook, Mail, Game Center -- are made of buttons the simulator has
 * nowhere to take: the iTunes Store, an Apple ID, a mail account. The
 * owner's rule for those is that the button is there and answers the finger
 * and nothing follows. This is that answer, the way UIKit gave it, shared so
 * six apps do not each keep a copy. Press feedback is `.is-pressed`, never
 * :active.
 */

const SLOP = 8;   /* px before a held-back touch is taken for a scroll */

/* `el` lights while a finger is on it.
 *
 * A button (hold 0) lights the moment it is touched, goes out if the finger
 * strays `stray` points beyond it and lights again if it comes back, as
 * UIControl tracked a touch. A table row (hold 150) is in something that
 * scrolls: it waits that long to light, as UIKit held a table's touches
 * back, and is let go by any move past the slop. Either way the quickest tap
 * stays lit `flash` ms, long enough to be seen.
 *
 * `scale` gives the app's pixels a point. `onTap`, if given, is told of a
 * finished tap -- for the few of these that do answer. Returns a function
 * that lets go at once, for an app sent to the background mid-press.
 */
export function bindPress(el, { stray = 70, flash = 90, hold = 0, scale = () => 1, onTap = null } = {}) {
  let press = null;
  let timer = 0;

  const lit = (on) => el.classList.toggle('is-pressed', on);

  const inside = (event) => {
    const box = el.getBoundingClientRect();
    const reach = stray * scale();
    return event.clientX >= box.left - reach && event.clientX <= box.right + reach &&
      event.clientY >= box.top - reach && event.clientY <= box.bottom + reach;
  };

  const drop = () => {
    if (!press) return;
    window.clearTimeout(press.wait);
    press.wiring.abort();
    press = null;
  };

  const release = () => {
    drop();
    window.clearTimeout(timer);
    lit(false);
  };

  el.addEventListener('pointerdown', (event) => {
    if (press || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const wiring = new AbortController();
    press = { id: event.pointerId, at: performance.now(), x: event.clientX, y: event.clientY, wait: 0, on: true, wiring };
    window.clearTimeout(timer);
    if (hold) press.wait = window.setTimeout(() => lit(true), hold);
    else lit(true);

    window.addEventListener('pointermove', (move) => {
      if (!press || move.pointerId !== press.id) return;
      if (hold) {
        if (Math.abs(move.clientX - press.x) >= SLOP || Math.abs(move.clientY - press.y) >= SLOP) release();
        return;
      }
      press.on = inside(move);
      lit(press.on);
    }, { signal: wiring.signal });

    window.addEventListener('pointerup', (up) => {
      if (!press || up.pointerId !== press.id) return;
      const { at, on } = press;
      drop();
      if (!on) { lit(false); return; }
      lit(true);
      const shown = hold ? 0 : performance.now() - at;
      timer = window.setTimeout(() => lit(false), Math.max(0, flash - shown));
      if (onTap) onTap(up);
    }, { signal: wiring.signal });

    window.addEventListener('pointercancel', (cancel) => {
      if (press && cancel.pointerId === press.id) release();
    }, { signal: wiring.signal });
  });

  /* A desktop's keyboard presses it too, and as much comes of it. */
  el.addEventListener('keydown', (event) => {
    if ((event.key !== 'Enter' && event.key !== ' ') || event.repeat) return;
    event.preventDefault();
    window.clearTimeout(timer);
    lit(true);
    timer = window.setTimeout(() => lit(false), flash);
    if (onTap) onTap(event);
  });
  el.addEventListener('click', (event) => event.preventDefault());

  return release;
}

/* A stretched face, as one picture.
 *
 * A translucent image cut into caps and a middle shows a seam wherever two
 * slices meet on a fraction of a pixel, which at any scale but 1 is
 * everywhere. So such a face is laid up once on a canvas at the artwork's
 * own 2px a point -- `cap` px kept at each end, the middle drawn out to
 * `width` px -- and worn as a single background. Returns a data URL, or
 * null if the canvas will not give one; the caller's sliced copy then stays.
 */
export function stretchedFace(image, width, cap) {
  const { naturalWidth: w, naturalHeight: h } = image;
  if (!w || !h || width < 2 * cap) return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = h;
    const pen = canvas.getContext('2d');
    pen.drawImage(image, 0, 0, cap, h, 0, 0, cap, h);
    pen.drawImage(image, cap, 0, w - 2 * cap, h, cap, 0, width - 2 * cap, h);
    pen.drawImage(image, w - cap, 0, cap, h, width - cap, 0, cap, h);
    return canvas.toDataURL('image/png');
  } catch (error) {
    return null;
  }
}

/* Loads `src` and resolves with the image once it can be drawn, or with
   null. An app's mount waits on these, briefly, before its zoom. */
export function loadImage(src) {
  const image = new Image();
  image.src = src;
  if (!image.decode) return Promise.resolve(image);
  return image.decode().then(() => image, () => null);
}

/* What an app's mount hands the zoom: everything drawn, or 300ms, whichever
   comes first. */
export const ready = (promises) => Promise.race([
  Promise.all(promises),
  new Promise((resolve) => window.setTimeout(resolve, 300)),
]);
