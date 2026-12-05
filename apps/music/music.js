/* Music, with no music on the phone: the one screen it has.
 *
 * iOS 6's Music with an empty library showed no tab bar at all, only the
 * silver navigation bar and, in the middle of the ground, a grey note,
 * "No Content", where to get some, and a Store button. That is this, and all
 * of it: there is no library to fill, and no iTunes Store for the button to
 * open, so it lights under the finger and does nothing more -- the owner's
 * rule for what the simulator cannot do (js/press.js).
 *
 * The reference is the owner's capture, refrence/iPod Touch 4 screenshots/
 * misc/music.jpg, and every piece is Apple's, out of iPodUI.framework
 * (images/music/). The wording is that framework's English strings. Every
 * number below is in iOS 6 points and was read off the capture; music.css
 * says which few were judged.
 *
 * Type is SVG text in a viewBox of points, as on the lock screen: a baseline
 * lands where it is told, whatever the platform's font metrics. Each line is
 * drawn twice, a white copy a point lower under it -- the light every label
 * on this grey has along its foot.
 */

import { bindPress, loadImage, ready, stretchedFace } from '../../js/press.js';

const ART = 'images/music/';

/* The title, in the bar's 320x44pt. It and the two lines under the note sit
   a point or so left of centre on the capture -- UIKit put a label's frame
   on a whole point -- and are put where they were found. */
const TITLE = { x: 158.75, y: 28.5 };

/* The block in the middle, from the note's top edge to the button's bottom,
   320pt wide. */
const EMPTY = { w: 320, h: 198.5 };
const NOTE = { x: 133, y: 0, w: 54, h: 79.5 };
const HEADLINE = { text: 'No Content', x: 158.75, y: 119 };
const HINT = { text: 'You can download music from the iTunes Store', x: 159.5, y: 148.5 };
const STORE = { x: 125, y: 170.5, w: 69, h: 28, label: 'Store', baseline: 17 };

const line = (cls, text, x, y) =>
  `<text class="${cls} music-type--light" x="${x}" y="${y + 1}" aria-hidden="true">${text}</text>` +
  `<text class="${cls}" x="${x}" y="${y}">${text}</text>`;

const markup = () => `
  <header class="music-bar">
    <svg class="music-bar__title" viewBox="0 0 320 44" role="heading" aria-level="1" aria-label="Music">
      ${line('music-type music-type--title', 'Music', TITLE.x, TITLE.y)}
    </svg>
  </header>
  <div class="music-bar__shadow" aria-hidden="true"></div>
  <div class="music-empty">
    <img class="music-empty__note" src="${ART}no-content.png" alt="" draggable="false"
      style="left:calc(${NOTE.x} * var(--pt));top:calc(${NOTE.y} * var(--pt));width:calc(${NOTE.w} * var(--pt));height:calc(${NOTE.h} * var(--pt))">
    <svg class="music-empty__type" viewBox="0 0 ${EMPTY.w} ${EMPTY.h}" role="img"
      aria-label="${HEADLINE.text}. ${HINT.text}.">
      ${line('music-type music-type--headline', HEADLINE.text, HEADLINE.x, HEADLINE.y)}
      ${line('music-type music-type--hint', HINT.text, HINT.x, HINT.y)}
    </svg>
    <button class="music-store" type="button" aria-label="${STORE.label}"
      style="left:calc(${STORE.x} * var(--pt));top:calc(${STORE.y} * var(--pt));width:calc(${STORE.w} * var(--pt));height:calc(${STORE.h} * var(--pt))">
      <span class="music-store__face" aria-hidden="true"></span>
      <span class="music-store__held" aria-hidden="true"></span>
      <svg class="music-store__label" viewBox="0 0 ${STORE.w} ${STORE.h}" aria-hidden="true">
        ${line('music-type music-type--store', STORE.label, STORE.w / 2, STORE.baseline)}
      </svg>
    </button>
  </div>`;

let release = null;

export default {
  /* The status bar over Music's silver bar is black, as on the capture. */
  statusBar: '#000000',

  mount(root) {
    root.innerHTML = markup();
    const scale = () => parseFloat(getComputedStyle(root).getPropertyValue('--app-s')) || 1;
    release = bindPress(root.querySelector('.music-store'), { scale });

    /* Hold the zoom until the pieces can be drawn, but not for long. The
       held face is translucent, and three translucent slices that meet on a
       fraction of a pixel show their seams: it is laid up whole
       (js/press.js), and asked for now so the first press does not blink. */
    const held = root.querySelector('.music-store__held');
    return ready([
      loadImage(`${ART}bar.png`),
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
