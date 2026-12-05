/* Game Center, signed out: the one screen it has.
 *
 * Nobody is signed in on the simulator, so Game Center opens on its
 * welcome: the wooden bar, the green felt, a burgundy card that says what
 * Game Center is beside its tilted icon, the Apple ID and Password fields,
 * a link for whoever forgot either, and two ribbons -- Sign In and Create
 * New Apple ID. It is a little taller than a 3.5" screen, so it scrolls.
 *
 * There is no Apple ID to sign in with. The link and the ribbons answer
 * the finger and do nothing more -- the owner's rule for what the simulator
 * cannot do (js/press.js). The two fields are drawn and take nothing: a
 * page that asks for an Apple ID and its password, working or not, is a
 * thing no web page should be, so nothing can be typed into them.
 *
 * The reference is the owner's capture, refrence/iPod Touch 4 screenshots/
 * misc/game center.jpg. The wood, felt, burgundy, fields and ribbons are
 * GameKit.framework's (images/gamecenter/); the icon is the Home screen's
 * own (images/apps/gamecenter.png), enlarged and turned as the welcome
 * turned it; the two faces are the device's (fonts/gamecenter-*.ttf).
 * Every number is in iOS 6 points, read off the capture; gamecenter.css
 * says which were judged.
 *
 * Type is SVG text in a viewBox of points, as on the lock screen: a baseline
 * lands where it is told, whatever the platform's font metrics.
 */

import { bindPress, loadImage, ready, stretchedFace } from '../../js/press.js';

const ART = 'images/gamecenter/';

const TITLE = { text: 'Welcome', x: 159.5, y: 28.5 };

/* Everything under the bar, in a column 320pt wide; y from the bar's foot. */
const PAGE = { w: 320, h: 424 };
const CARD = { x: 9, y: 11, w: 302, h: 154 };
const NAME = { text: 'GAME CENTER', x: 18.75, y: 69.25 };
const PITCH = 15;
const BLURB = {
  x: 18, y: 98,
  lines: ['Start using Game Center with', 'your Apple ID and play games', 'online with your friends, wherever they', 'are.'],
};
/* The Home screen icon's 59x60pt canvas, 1.4 times over and turned 12
   degrees; this is its middle. */
const ICON = { cx: 269, cy: 69, w: 59, h: 60, scale: 1.4, turn: 12 };
const FIELDS = { x: 9, y: 177, w: 302, h: 90 };
const FIELD = [
  { label: 'Apple ID', y: 181.5, baseline: 205.75, art: 'field-top' },
  { label: 'Password', y: 225.5, baseline: 249.75, art: 'field-bottom' },
];
const FORGOT = { text: 'Forgot your Apple ID or password?', x: 160.25, y: 285, w: 217, box: { x: 46, y: 270, w: 228, h: 24 } };
const RIBBONS = [
  { id: 'sign-in', label: 'Sign In', y: 303, cx: 158.75 },
  { id: 'create', label: 'Create New Apple ID', y: 366, cx: 159.75 },
];
const RIBBON = { x: 8, w: 302, h: 46, baseline: 31.75, cap: 60 };

const text = (cls, string, x, y) => `<text class="gc-type ${cls}" x="${x}" y="${y}">${string}</text>`;
const pair = (cls, string, x, y, drop = 1) =>
  text(`${cls} gc-type--under`, string, x, y + drop) + text(cls, string, x, y);

const box = ({ x, y, w, h }) =>
  `left:calc(${x} * var(--pt));top:calc(${y} * var(--pt));width:calc(${w} * var(--pt));height:calc(${h} * var(--pt))`;

const markup = () => `
  <header class="gc-bar">
    <svg class="gc-bar__title" viewBox="0 0 320 44" role="heading" aria-level="1" aria-label="${TITLE.text}">
      ${text('gc-type--title gc-type--shade', TITLE.text, TITLE.x, TITLE.y - 1)}
      ${text('gc-type--title', TITLE.text, TITLE.x, TITLE.y)}
    </svg>
  </header>
  <div class="gc-page">
    <div class="gc-page__content" style="height:calc(${PAGE.h} * var(--pt) + var(--safe-bottom, 0px))">
      <div class="gc-card" style="${box(CARD)}">
        <img class="gc-card__icon" src="images/apps/gamecenter.png" alt="" draggable="false" style="${box({
          x: ICON.cx - CARD.x - ICON.w / 2, y: ICON.cy - CARD.y - ICON.h / 2, w: ICON.w, h: ICON.h,
        })};transform:rotate(${ICON.turn}deg) scale(${ICON.scale})">
      </div>
      <div class="gc-fields" style="${box(FIELDS)}"></div>
      ${FIELD.map((field) => `
        <div class="gc-field gc-field--${field.art}" style="${box({ x: 14, y: field.y, w: 292, h: 37 })}"></div>`).join('')}
      <svg class="gc-copy" viewBox="0 0 ${PAGE.w} ${PAGE.h}" role="img"
        aria-label="Game Center. ${BLURB.lines.join(' ')} ${FIELD.map((field) => field.label).join(', ')}.">
        ${pair('gc-type--name', NAME.text, NAME.x, NAME.y, 1.5)}
        ${BLURB.lines.map((row, i) => pair('gc-type--blurb', row, BLURB.x, BLURB.y + i * PITCH)).join('')}
        ${FIELD.map((field) => pair('gc-type--field', field.label, 22, field.baseline)).join('')}
      </svg>
      <button class="gc-forgot" type="button" aria-label="${FORGOT.text}" style="${box(FORGOT.box)}">
        <svg viewBox="${FORGOT.box.x} ${FORGOT.box.y} ${FORGOT.box.w} ${FORGOT.box.h}" aria-hidden="true">
          ${text('gc-type--forgot', FORGOT.text, FORGOT.x, FORGOT.y)}
          <rect class="gc-forgot__rule" x="${FORGOT.x - FORGOT.w / 2}" y="${FORGOT.y + 1}" width="${FORGOT.w}" height="1"/>
        </svg>
      </button>
      ${RIBBONS.map((ribbon) => `
        <button class="gc-ribbon" type="button" data-ribbon="${ribbon.id}" aria-label="${ribbon.label}"
          style="${box({ x: RIBBON.x, y: ribbon.y, w: RIBBON.w, h: RIBBON.h })}">
          <span class="gc-ribbon__face" aria-hidden="true"></span>
          <span class="gc-ribbon__held" aria-hidden="true"></span>
          <svg class="gc-ribbon__label" viewBox="${RIBBON.x} 0 ${RIBBON.w} ${RIBBON.h}" aria-hidden="true">
            ${pair('gc-type--ribbon', ribbon.label, ribbon.cx, RIBBON.baseline)}
          </svg>
        </button>`).join('')}
    </div>
  </div>`;

/* A ribbon is translucent and three slices of it show their seams, so each
   face is laid up whole (js/press.js). */
function wear(root, selector, image) {
  const face = image && stretchedFace(image, RIBBON.w * 2, RIBBON.cap);
  if (!face) return;
  root.querySelectorAll(selector).forEach((el) => {
    el.style.backgroundImage = `url(${face})`;
    el.classList.add('is-whole');
  });
}

let releases = [];

export default {
  /* Black over the wood, as on the capture. */
  statusBar: '#000000',

  mount(root) {
    root.innerHTML = markup();
    const scale = () => parseFloat(getComputedStyle(root).getPropertyValue('--app-s')) || 1;
    /* The ribbons and the link are in a page that scrolls: they wait a
       moment to light, and a scroll lets them go. */
    releases = [...root.querySelectorAll('.gc-ribbon, .gc-forgot')]
      .map((el) => bindPress(el, { scale, hold: 80, flash: 120 }));
    root.querySelector('.gc-page')
      .addEventListener('scroll', () => releases.forEach((release) => release()), { passive: true });

    const faces = document.fonts && document.fonts.load
      ? ['44px "iOS6 Game Center Hackensack"', '700 17px "iOS6 Game Center Georgia"']
        .map((face) => document.fonts.load(face).catch(() => {}))
      : [];
    return ready([
      ...faces,
      loadImage('images/apps/gamecenter.png'),
      ...['bar', 'felt', 'card', 'field-top', 'field-bottom'].map((name) => loadImage(`${ART}${name}.png`)),
      loadImage(`${ART}ribbon.png`).then((image) => wear(root, '.gc-ribbon__face', image)),
      loadImage(`${ART}ribbon-selected.png`).then((image) => wear(root, '.gc-ribbon__held', image)),
    ]);
  },

  /* Home with a finger still on a ribbon: it is let go. */
  suspend() {
    releases.forEach((release) => release());
  },

  unmount() {
    releases.forEach((release) => release());
    releases = [];
  },
};
