/* Passbook, with no passes in it: the one screen it has.
 *
 * Until a pass was added Passbook showed its welcome card on black: six
 * paper passes in a row, what Passbook is for in two sizes of thin grey
 * type, a button to the App Store's passes and an info button in the
 * corner. There is no App Store here and the card has no back to turn to,
 * so both buttons answer the finger and do nothing more -- the owner's rule
 * for what the simulator cannot do (js/press.js).
 *
 * The reference is the owner's capture, refrence/iPod Touch 4 screenshots/
 * misc/passbook.jpg. The card -- passes, rule, shadow and all -- the button
 * and the info glyph are PassKit.framework's (images/passbook/); the type
 * is Helvetica Neue Light, lifted off the device (fonts/). Every number is
 * in iOS 6 points, read off the capture; passbook.css says which few were
 * judged.
 *
 * Type is SVG text in a viewBox of points, as on the lock screen: a baseline
 * lands where it is told, whatever the platform's font metrics. The lines
 * turn where the capture's turn: they are set one by one, not flowed.
 */

import { bindPress, loadImage, ready } from '../../js/press.js';

const ART = 'images/passbook/';

/* The card's picture, shadow included: everything is placed in it. */
const CARD = { w: 328, h: 414 };
const WELCOME = { text: 'Welcome', x: 27.75, y: 43.5 };
const LEAD = {
  x: 30, y: 173.5, pitch: 26,
  lines: ['Passbook is the simplest', 'way to get all your passes', 'in one place.'],
};
const BODY = {
  x: 30, y: 248.75, pitch: 15,
  lines: [
    'Passbook puts your boarding passes, movie',
    'tickets, retail coupons, loyalty cards, and more all',
    'in one place. They’ll also be ready on your lock',
    'screen just at the right time and place. You can',
    'add passes to Passbook through apps, emails,',
    'and websites from participating airlines, theaters,',
    'stores, and more.',
  ],
};
const APPS = { x: 77, y: 357, w: 175, h: 37, label: 'Apps for Passbook', baseline: 22 };
const INFO = { x: 295, y: 376, w: 20, h: 20 };

const text = (cls, string, x, y) => `<text class="passbook-type ${cls}" x="${x}" y="${y}">${string}</text>`;
const lines = (cls, { x, y, pitch, lines: rows }) =>
  rows.map((row, i) => text(cls, row, x, y + i * pitch)).join('');

const box = ({ x, y, w, h }) =>
  `left:calc(${x} * var(--pt));top:calc(${y} * var(--pt));width:calc(${w} * var(--pt));height:calc(${h} * var(--pt))`;

const markup = () => `
  <div class="passbook-card">
    <img class="passbook-card__face" src="${ART}welcome.png" alt="" draggable="false">
    <svg class="passbook-copy" viewBox="0 0 ${CARD.w} ${CARD.h}" role="img"
      aria-label="${WELCOME.text}. ${LEAD.lines.join(' ')} ${BODY.lines.join(' ')}">
      ${text('passbook-type--welcome', WELCOME.text, WELCOME.x, WELCOME.y)}
      ${lines('passbook-type--lead', LEAD)}
      ${lines('passbook-type--body', BODY)}
    </svg>
    <button class="passbook-apps" type="button" aria-label="${APPS.label}" style="${box(APPS)}">
      <svg class="passbook-apps__label" viewBox="0 0 ${APPS.w} ${APPS.h}" aria-hidden="true">
        ${text('passbook-type--apps', APPS.label, APPS.w / 2 - 0.5, APPS.baseline)}
      </svg>
    </button>
    <button class="passbook-info" type="button" aria-label="Info" style="${box(INFO)}"></button>
  </div>`;

let releases = [];

export default {
  /* Black, round the card and over it. */
  statusBar: '#000000',

  mount(root) {
    root.innerHTML = markup();
    const scale = () => parseFloat(getComputedStyle(root).getPropertyValue('--app-s')) || 1;
    releases = [
      bindPress(root.querySelector('.passbook-apps'), { scale }),
      bindPress(root.querySelector('.passbook-info'), { scale }),
    ];
    /* The card is nothing without its face, and the type nothing like
       itself in another: both are waited for, briefly. */
    const face = document.fonts && document.fonts.load
      ? document.fonts.load('300 24px "iOS6 Passbook Light"').catch(() => {})
      : null;
    return ready([
      face,
      ...['welcome', 'button', 'button-pressed', 'info'].map((name) => loadImage(`${ART}${name}.png`)),
    ]);
  },

  /* Home with a finger still on a button: it is let go. */
  suspend() {
    releases.forEach((release) => release());
  },

  unmount() {
    releases.forEach((release) => release());
    releases = [];
  },
};
