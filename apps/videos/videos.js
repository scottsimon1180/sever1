/* Videos, with no videos on the phone: the one screen it has.
 *
 * Music's twin, out of the same framework: UIKit's blue bar, a white
 * ground, a grey television, "No Videos", where to get some, and a Store
 * button. There is no iTunes Store for the button to open, so it lights
 * under the finger and does nothing more -- the owner's rule for what the
 * simulator cannot do (js/press.js).
 *
 * The reference is the owner's capture, refrence/iPod Touch 4 screenshots/
 * misc/videos.jpg. The set and the button are iPodUI.framework's
 * (images/videos/), the bar UIKit's (images/uikit/), the wording the
 * framework's English strings. Every number is in iOS 6 points, read off
 * the capture; videos.css says which few were judged.
 *
 * Type is SVG text in a viewBox of points, as on the lock screen: a baseline
 * lands where it is told, whatever the platform's font metrics.
 */

import { bindPress, loadImage, ready, stretchedFace } from '../../js/press.js';

const ART = 'images/videos/';

const TITLE = { x: 159, y: 28.5 };

/* The block in the middle, from the set's top edge to the button's bottom,
   320pt wide. */
const EMPTY = { w: 320, h: 287 };
const SET = { x: 68, y: 0, w: 184, h: 162 };
const HEADLINE = { text: 'No Videos', x: 159.25, y: 209 };
const HINT = { text: 'You can download videos from the iTunes Store', x: 159.5, y: 237.5 };
const STORE = { x: 125, y: 259, w: 69, h: 28, label: 'Store', baseline: 17.5 };

const text = (cls, string, x, y) => `<text class="videos-type ${cls}" x="${x}" y="${y}">${string}</text>`;

const box = ({ x, y, w, h }) =>
  `left:calc(${x} * var(--pt));top:calc(${y} * var(--pt));width:calc(${w} * var(--pt));height:calc(${h} * var(--pt))`;

const markup = () => `
  <header class="videos-bar">
    <svg class="videos-bar__title" viewBox="0 0 320 44" role="heading" aria-level="1" aria-label="Videos">
      ${text('videos-type--title videos-type--shade', 'Videos', TITLE.x, TITLE.y - 1)}
      ${text('videos-type--title', 'Videos', TITLE.x, TITLE.y)}
    </svg>
  </header>
  <div class="videos-empty">
    <img class="videos-empty__set" src="${ART}no-content.png" alt="" draggable="false" style="${box(SET)}">
    <svg class="videos-empty__type" viewBox="0 0 ${EMPTY.w} ${EMPTY.h}" role="img"
      aria-label="${HEADLINE.text}. ${HINT.text}.">
      ${text('videos-type--headline', HEADLINE.text, HEADLINE.x, HEADLINE.y)}
      ${text('videos-type--hint', HINT.text, HINT.x, HINT.y)}
    </svg>
    <button class="videos-store" type="button" aria-label="${STORE.label}" style="${box(STORE)}">
      <span class="videos-store__face" aria-hidden="true"></span>
      <span class="videos-store__held" aria-hidden="true"></span>
      <svg class="videos-store__label" viewBox="0 0 ${STORE.w} ${STORE.h}" aria-hidden="true">
        ${text('videos-type--store videos-type--light', STORE.label, STORE.w / 2, STORE.baseline + 1)}
        ${text('videos-type--store', STORE.label, STORE.w / 2, STORE.baseline)}
      </svg>
    </button>
  </div>`;

let release = null;

export default {
  /* UIKit's blue bar, and the status bar iOS 6 tinted from it: the flat of
     the ramp, as over Settings. */
  statusBar: '#3f5b80',

  mount(root) {
    root.innerHTML = markup();
    const scale = () => parseFloat(getComputedStyle(root).getPropertyValue('--app-s')) || 1;
    release = bindPress(root.querySelector('.videos-store'), { scale });

    /* The held face is translucent: laid up whole, so its slices show no
       seam (js/press.js). */
    const held = root.querySelector('.videos-store__held');
    return ready([
      loadImage(`${ART}no-content.png`),
      loadImage(`${ART}button.png`),
      loadImage(`${ART}button-pressed.png`).then((image) => {
        const face = image && stretchedFace(image, STORE.w * 2, 24);
        if (!face) return;
        held.style.backgroundImage = `url(${face})`;
        held.classList.add('is-whole');
      }),
    ]);
  },

  /* Home with a finger still on the button: it is let go. */
  suspend() {
    if (release) release();
  },

  unmount() {
    if (release) release();
    release = null;
  },
};
