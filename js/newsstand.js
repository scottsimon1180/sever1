/* Newsstand, open.
 *
 * In iOS 6 Newsstand is not an app: it is a folder SpringBoard keeps, and it
 * opens the way a folder does -- the Home screen parts under its row, a
 * notch pointing back at its icon -- onto a bookcase instead of linen. This
 * is what is in the gap. js/folder-view.js does the parting, as for any
 * folder, and asks here for the shelf.
 *
 * With nothing downloaded the case is one shelf: the bar with its name and a
 * Store button, and on the shelf a card that says where magazines come
 * from. There is no App Store, so Store lights under the finger and does
 * nothing more (js/press.js). Issues -- PDFs, one day -- will stand where
 * the card stands.
 *
 * The shelves are in a scroll view, as they were on the phone, and an empty
 * one still gives under a finger: pulled down, the case's back wall comes
 * into sight above the first shelf with an apple cut into it; pulled up,
 * the shelves below. Let go, it goes back. The owner's two photographs of
 * the iPod held that way are what this is drawn to.
 *
 * The reference at rest is the owner's capture, refrence/iPod Touch 4
 * screenshots/homescreen/image (3).jpg. Every piece of wood is SpringBoard's
 * own (images/newsstand/), the apple included; its Left and Right shelf
 * pieces land on the capture to two levels in 255, which is how the layout
 * was fixed. The card is not a file anywhere on the device -- SpringBoard
 * drew it -- so it is drawn here to the capture. Sizes are iOS 6 points,
 * multiplied by the Home screen's scale in css/newsstand.css.
 */

import { bindPress, loadImage, stretchedFace } from './press.js';

export const NEWSSTAND = 'newsstand';

/* The case from the split to its foot: 44pt of bar, a 123pt shelf, and the
   top 41pt of the shelf under it, where the Home screen closes over the
   rest. */
export const SHELF_HEIGHT = 208;

/* How much of the screen's foot stays in sight under the case when the
   rows above have to rise to make room for it (js/folder-view.js). */
export const SHELF_FOOT = 52;

/* The shadows the parted Home screen casts on the wood, in the terms
   folder-view.js builds its edges in: 8pt from above, 2pt from below. */
export const SHELF_EDGES = { top: 8, bottom: 2, dockLift: 2, dockStrip: 0 };

const ART = 'images/newsstand/';

const TITLE = { text: 'Newsstand', x: 11, y: 29.5 };
const STORE = { w: 55, h: 30, label: 'Store', x: 27.25, y: 18.5, cap: 10 };

/* What scrolls: the wall above the first shelf, 260pt of it, and four
   shelves 123pt apart -- more of either than a finger can drag into sight.
   css/newsstand.css has the same numbers. */
const WALL_ABOVE = 260;
const SHELF_PITCH = 123;
const SHELVES = 4;

/* The card: 115.5x77pt, a hair wider at its foot than its head -- it leans
   back against the wall -- with four lines of 11pt type 13.5pt apart and a
   rule with a flourish in it. All read off the capture. */
const CARD = {
  w: 116, h: 77,
  shape: '2,0 113,0 115.5,77 0,77',
  cx: 57.25,
  lines: [
    ['You can download', 15.5],
    ['magazines and', 29],
    ['newspapers in the', 42.5],
    ['App Store', 56],
  ],
  rule: 67.25,
};

const pair = (cls, string, x, y, drop) =>
  `<text class="${cls} ${cls}--under" x="${x}" y="${y + drop}">${string}</text>` +
  `<text class="${cls}" x="${x}" y="${y}">${string}</text>`;

/* Three shallow waves, one under another, between two rules. */
const flourish = (y, dy = 0) => {
  const wave = (top) => `M46.5 ${top} c4 -3 7 -3 10.5 0 s6.5 3 10.5 0`;
  return `<path d="M22 ${y + dy} H44 M70 ${y + dy} H92 ` +
    `${wave(y - 2.2 + dy)} ${wave(y + dy)} ${wave(y + 2.2 + dy)}"/>`;
};

/* The card's shadow on the wall is three sheets of dark, each a little
   larger and fainter than the last. A blur would be truer and is a filter:
   the case is clipped open a frame at a time, and nothing in it may cost
   more than a picture to draw. */
const cardShadow = () => [[0.4, 0.5, 0.2], [0.9, 1.1, 0.12], [1.5, 1.8, 0.07]]
  .map(([grow, drop, alpha]) =>
    `<polygon points="${2 - grow},${drop - grow / 2} ${113 + grow},${drop - grow / 2} ` +
    `${115.5 + grow},${77 + drop} ${-grow},${77 + drop}" fill="rgba(40,15,0,${alpha})"/>`)
  .join('');

/* The pieces are <img>, not backgrounds, so that the very elements on the
   shelf can be decoded before it is first shown (warmShelf): a background
   is decoded when it is painted, which is the first frame of the opening. */
const img = (cls, name) =>
  `<img class="${cls}" src="${ART}${name}.png" alt="" draggable="false" decoding="sync">`;

const shelf = (index) => `
  <div class="ns-shelf" style="--i:${index}">
    ${img('ns-shelf__left', 'shelf-left')}${img('ns-shelf__middle', 'shelf-middle')}${img('ns-shelf__right', 'shelf-right')}
  </div>
  <div class="ns-cast" style="--i:${index + 1}">
    ${img('ns-cast__left', 'shelf-shadow-left')}${img('ns-cast__middle', 'shelf-shadow-middle')}${img('ns-cast__right', 'shelf-shadow-right')}
  </div>`;

const markup = () => `
  <div class="ns-well">
    <div class="ns-case">
      <div class="ns-wall"></div>
      ${img('ns-side ns-side--left', 'side-left')}
      ${img('ns-side ns-side--right', 'side-right')}
      ${img('ns-apple', 'logo')}
      ${Array.from({ length: SHELVES }, (_, index) => shelf(index)).join('')}
      <svg class="ns-card" viewBox="0 0 ${CARD.w} ${CARD.h}" role="img"
        aria-label="${CARD.lines.map(([line]) => line).join(' ')}">
        <defs>
          <linearGradient id="ns-card-paper" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#efefef"/><stop offset="1" stop-color="#e5e5e4"/>
          </linearGradient>
        </defs>
        ${cardShadow()}
        <polygon points="${CARD.shape}" fill="url(#ns-card-paper)"/>
        ${CARD.lines.map(([line, y]) => pair('ns-card__type', line, CARD.cx, y, 0.75)).join('')}
        <g class="ns-card__rule ns-card__rule--under">${flourish(CARD.rule, 0.75)}</g>
        <g class="ns-card__rule">${flourish(CARD.rule)}</g>
      </svg>
    </div>
  </div>
  <i class="ns-wall-light"></i>
  <i class="ns-bar-shadow"></i>
  ${img('ns-bar', 'bar')}
  <svg class="ns-title" viewBox="0 0 200 44" role="heading" aria-level="1" aria-label="${TITLE.text}">
    ${pair('ns-title__type', TITLE.text, TITLE.x, TITLE.y, 1)}
  </svg>
  <button class="ns-store" type="button" aria-label="${STORE.label}">
    <span class="ns-store__face" aria-hidden="true"></span>
    <span class="ns-store__held" aria-hidden="true"></span>
    <svg class="ns-store__label" viewBox="0 0 ${STORE.w} ${STORE.h}" aria-hidden="true">
      ${pair('ns-store__type', STORE.label, STORE.x, STORE.y, -1)}
    </svg>
  </button>`;

/* Pieces drawn as backgrounds: small, or tiled. */
const BACKGROUNDS = [
  'wall', 'wall-light', 'bar-shadow', 'shadow-top', 'shadow-top-notch', 'shadow-bottom', 'shadow-bottom-notch',
];

/* The give -------------------------------------------------------------- */

/* UIScrollView's rubber band: dragged a distance past its end, the content
   follows by less and less, never further than `dim`. The 0.55 is UIKit's
   own constant; `dim` here is the screen's height, which puts the wall's
   apple in full sight for about the pull the owner's photograph shows. */
const BAND = 0.55;
const band = (travel, dim) => (1 - 1 / ((travel * BAND) / dim + 1)) * dim;
const unband = (offset, dim) => (1 / (1 - Math.min(offset, dim * 0.98) / dim) - 1) * (dim / BAND);

const SLOP = 6;       /* px before a touch on the shelf is a pull */
const RETURN = 520;   /* ms for the case to go back; a judgement */

/* Pulls on `well` move `box`, and letting go sends it home. `metrics`
   gives the Home screen's scale and the screen's height. Returns `settle`,
   which puts the case back at once -- for when it shuts. */
function bindGive(well, box, metrics) {
  let pull = null;
  let offset = 0;

  const place = (y) => {
    offset = y;
    box.style.transform = y ? `translate3d(0, ${y}px, 0)` : '';
  };

  /* Where the case is this instant, mid-return included. */
  const current = () => {
    const matrix = new DOMMatrixReadOnly(getComputedStyle(box).transform);
    return matrix.m42 || 0;
  };

  const limits = () => {
    const { scale, pageH } = metrics();
    return { dim: pageH, down: (WALL_ABOVE - 10) * scale, up: (SHELVES * SHELF_PITCH - SHELF_HEIGHT) * scale };
  };

  const home = () => {
    if (pull) {
      pull.wiring.abort();
      pull = null;
    }
    box.classList.add('is-returning');
    place(0);
  };

  well.addEventListener('pointerdown', (event) => {
    if (pull || (event.pointerType === 'mouse' && event.button !== 0)) return;
    /* A finger landing on a case still on its way back catches it. */
    const caught = current();
    box.classList.remove('is-returning');
    place(caught);

    const { dim } = limits();
    const wiring = new AbortController();
    pull = {
      id: event.pointerId, y0: event.clientY, x0: event.clientX, moving: Boolean(caught), wiring,
      /* The pull that would have brought the case to where it was caught. */
      lead: Math.sign(caught) * unband(Math.abs(caught), dim),
    };

    window.addEventListener('pointermove', (move) => {
      if (!pull || move.pointerId !== pull.id) return;
      const dy = move.clientY - pull.y0;
      if (!pull.moving) {
        if (Math.abs(dy) < SLOP) return;
        pull.moving = true;
        pull.y0 = move.clientY - Math.sign(dy) * 0.01;   /* no jump as it starts */
        return;
      }
      const lim = limits();
      const travel = pull.lead + (move.clientY - pull.y0);
      const give = band(Math.abs(travel), lim.dim);
      place(travel >= 0 ? Math.min(give, lim.down) : -Math.min(give, lim.up));
    }, { signal: wiring.signal });

    const done = (up) => {
      if (pull && up.pointerId === pull.id) home();
    };
    window.addEventListener('pointerup', done, { signal: wiring.signal });
    window.addEventListener('pointercancel', done, { signal: wiring.signal });
  });

  return () => {
    if (pull) {
      pull.wiring.abort();
      pull = null;
    }
    box.classList.remove('is-returning');
    place(0);
  };
}

/* The shelf -------------------------------------------------------------- */

let warmed = null;

/* Ask for the tiled and stretched pieces before they are wanted. */
export function warmShelf() {
  if (!warmed) warmed = Promise.all(BACKGROUNDS.map((name) => loadImage(`${ART}${name}.png`)));
  return warmed;
}

/* The shelf, built once and kept. `el` goes into the folder's panel;
   `ready` resolves when every picture on it can be drawn, so the first
   opening never parts onto a case still filling in; `release` lets go of
   whatever a finger holds, and puts the case straight, as it shuts.
   `metrics` gives the Home screen's scale and the screen's height. */
export function createShelf(metrics) {
  const el = document.createElement('div');
  el.className = 'folder__shelf';
  el.innerHTML = markup();

  const store = el.querySelector('.ns-store');
  const letGo = bindPress(store, { scale: () => metrics().scale });
  const settle = bindGive(el.querySelector('.ns-well'), el.querySelector('.ns-case'), metrics);

  /* The button's faces are translucent: laid up whole, so their slices
     show no seam (js/press.js). */
  const faces = [['button', '.ns-store__face'], ['button-pressed', '.ns-store__held']].map(([name, selector]) =>
    loadImage(`${ART}${name}.png`).then((image) => {
      const face = image && stretchedFace(image, STORE.w * 2, STORE.cap);
      if (!face) return;
      const span = el.querySelector(selector);
      span.style.backgroundImage = `url(${face})`;
      span.classList.add('is-whole');
    }));

  const pictures = [...el.querySelectorAll('img')].map((picture) =>
    (picture.decode ? picture.decode().catch(() => {}) : null));

  const shelfReady = { done: false };
  const ready = Promise.race([
    Promise.all([warmShelf(), ...faces, ...pictures]),
    new Promise((resolve) => window.setTimeout(resolve, 1200)),
  ]).then(() => { shelfReady.done = true; });

  return {
    el,
    ready,
    isReady: () => shelfReady.done,
    release() {
      letGo();
      settle();
    },
  };
}
