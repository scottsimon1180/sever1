/* The three things a page of the pad does besides lie there.
 *
 * MobileNotes names them all: a CATransition of type `pageCurl` or
 * `pageUnCurl` with the subtype kCATransitionFromBottom turns to the next
 * note or back to the one before, and `suckEffect` throws a deleted note
 * into the trash, whose lid `openTrashAnimation` lifts first and
 * `closeTrashAnimation` puts back (`wiggleTrash` is there too). Core
 * Animation drew the first three itself, with the page bent round a
 * cylinder and funnelled through a point; a browser has neither, so each is
 * drawn here to read the same way, and how each looks and how long it takes
 * is a judgement. Tune them against the real thing.
 *
 * Everything is a Web Animation with a timer behind it (js/motion.js's
 * settled): a throttled or backgrounded page runs timers but draws no
 * frames.
 */

import { reducedMotion, settled } from '../../js/motion.js';

const TIMING = {
  curl: 560,      // ms: a page going over the top of the pad
  suck: 500,      // ms: a page going into the trash
  lid: 170,       // ms: the lid coming off, and going back
  wiggle: 260,    // ms: the trash settling after it shuts
};

/* Where the strip's fold line lies, as a share of its height: the roll is
   the 8pt to 40pt of its 64 (notes.css, .notes-curl). */
const FOLD = 40 / 64;

/* A page curling up off the pad, from the bottom, to show the one beneath:
   the fold climbs the page, everything below it gone, the roll riding on
   it. `reverse` is the same thing backwards -- a page coming down over the
   pad from the top. `leaf` is the page that curls and must lie above the
   other; `host` holds both. */
export async function curlPage(host, leaf, { reverse = false } = {}) {
  if (reducedMotion()) return;
  const height = host.clientHeight;
  const curl = document.createElement('div');
  curl.className = 'notes-curl';
  host.appendChild(curl);
  const strip = curl.offsetHeight;
  const fold = strip * FOLD;
  /* The fold line's travel: from where the whole strip is under the foot
     of the page to where it has gone over the top. */
  const from = height + fold;
  const to = fold - strip;
  const cut = (y) => `polygon(0px 0px, 100% 0px, 100% ${y}px, 0px ${y}px)`;
  const options = {
    duration: TIMING.curl,
    easing: 'cubic-bezier(0.42, 0, 0.58, 1)',
    fill: 'both',
    direction: reverse ? 'reverse' : 'normal',
  };
  const anims = [
    leaf.animate([{ clipPath: cut(from) }, { clipPath: cut(to) }], options),
    curl.animate(
      [{ transform: `translate3d(0, ${from - fold}px, 0)` }, { transform: `translate3d(0, ${to - fold}px, 0)` }],
      options),
  ];
  await settled(anims, TIMING.curl);
  anims.forEach((a) => a.cancel());
  curl.remove();
}

/* A page sucked into the trash: its foot pinches to the can's mouth, then
   the rest follows it down the funnel. `point` is the mouth, in the page's
   own pixels. The page is left invisible at the end; the caller removes it. */
export async function suckPage(leaf, point) {
  if (reducedMotion()) return;
  const x = (point.x / leaf.clientWidth) * 100;
  const funnel = (top, foot) =>
    `polygon(${x - top}% 0%, ${x + top}% 0%, ${x + foot}% 100%, ${x - foot}% 100%)`;
  leaf.style.transformOrigin = `${point.x}px ${point.y}px`;
  const wide = Math.max(x, 100 - x);
  const suck = leaf.animate(
    [
      { clipPath: funnel(wide, wide), transform: 'scale(1, 1)', opacity: 1, easing: 'ease-in' },
      { clipPath: funnel(wide, 7), transform: 'scale(1, 0.94)', opacity: 1, offset: 0.34, easing: 'ease-in' },
      { clipPath: funnel(26, 3), transform: 'scale(0.86, 0.5)', opacity: 1, offset: 0.7, easing: 'ease-in' },
      { clipPath: funnel(2, 1), transform: 'scale(0.2, 0.03)', opacity: 0.5 },
    ],
    { duration: TIMING.suck, fill: 'forwards' });
  await settled([suck], TIMING.suck);
  leaf.style.visibility = 'hidden';
  suck.cancel();
  leaf.style.transformOrigin = '';
}

/* The lid, hinged at its left end, coming off the can. Returns the thing
   that puts it back. */
export function openLid(lid) {
  if (reducedMotion()) return async () => {};
  const shut = 'translate3d(0, 0, 0) rotate(0deg)';
  const off = 'translate3d(-6%, -55%, 0) rotate(-38deg)';
  const options = { duration: TIMING.lid, easing: 'ease-out', fill: 'forwards' };
  const up = lid.animate([{ transform: shut }, { transform: off }], options);
  return async () => {
    const down = lid.animate([{ transform: off }, { transform: shut }], { ...options, easing: 'ease-in' });
    await settled([down], TIMING.lid);
    up.cancel();
    down.cancel();
    /* The can rocks once as the lid lands: wiggleTrash. */
    const glyph = lid.parentElement;
    if (!glyph) return;
    glyph.animate(
      [{ transform: 'rotate(0deg)' }, { transform: 'rotate(-7deg)', offset: 0.25 },
       { transform: 'rotate(5deg)', offset: 0.6 }, { transform: 'rotate(0deg)' }],
      { duration: TIMING.wiggle, easing: 'ease-out' });
  };
}
