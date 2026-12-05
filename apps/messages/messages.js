/* Messages, before iMessage is set up: the one screen it has.
 *
 * An iPod touch has no texts to show, so until iMessage is turned on
 * Messages opens on its invitation: UIKit's blue bar titled "iMessage", a
 * grey speech bubble, two lines about what iMessage is, a link to learn
 * more and a Get Started button. There is no Apple ID to sign in with and
 * nowhere for the link to go, so both answer the finger and do nothing more
 * -- the owner's rule for what the simulator cannot do (js/press.js).
 *
 * The reference is the owner's capture, refrence/iPod Touch 4 screenshots/
 * misc/messages.jpg. The bubble, the arrow and the button are
 * CommunicationsSetupUI.framework's (images/messages/), the bar UIKit's
 * (images/uikit/). Every number is in iOS 6 points, read off the capture;
 * messages.css says which few were judged.
 *
 * Type is SVG text in a viewBox of points, as on the lock screen: a baseline
 * lands where it is told, whatever the platform's font metrics. Each line on
 * the grey has a white copy a point lower.
 */

import { bindPress, loadImage, ready } from '../../js/press.js';

const ART = 'images/messages/';

const TITLE = { x: 158.5, y: 28.5 };

/* The block in the middle, from the bubble's top edge to the button's
   bottom, 320pt wide. */
const BLOCK = { w: 320, h: 345 };
const BUBBLE = { x: 72, y: 0, w: 175, h: 150 };
const HEADING = { text: 'iMessage', x: 160, y: 182.5 };
const BODY = [
  { text: 'iMessages can be sent between iPhone,', x: 159.5, y: 207.75 },
  { text: 'iPad, iPod touch, and Mac.', x: 159.5, y: 226.75 },
];
/* The link and its arrow are one row, centred as one. */
const LEARN = { text: 'Learn more about iMessage', x: 51, y: 260.75, box: { x: 46, y: 243, w: 229, h: 24 } };
const ARROW = { x: 257, y: 249, w: 12, h: 12 };
const START = { x: 10, y: 300, w: 300, h: 45, label: 'Get Started', baseline: 28.5 };

const text = (cls, string, x, y) => `<text class="messages-type ${cls}" x="${x}" y="${y}">${string}</text>`;
const pair = (cls, string, x, y) =>
  text(`${cls} messages-type--light`, string, x, y + 1) + text(cls, string, x, y);

const box = ({ x, y, w, h }) =>
  `left:calc(${x} * var(--pt));top:calc(${y} * var(--pt));width:calc(${w} * var(--pt));height:calc(${h} * var(--pt))`;

const markup = () => `
  <header class="messages-bar">
    <svg class="messages-bar__title" viewBox="0 0 320 44" role="heading" aria-level="1" aria-label="iMessage">
      ${text('messages-type--title messages-type--shade', 'iMessage', TITLE.x, TITLE.y - 1)}
      ${text('messages-type--title', 'iMessage', TITLE.x, TITLE.y)}
    </svg>
  </header>
  <div class="messages-block">
    <img class="messages-bubble" src="${ART}splash.png" alt="" draggable="false" style="${box(BUBBLE)}">
    <svg class="messages-copy" viewBox="0 0 ${BLOCK.w} ${BLOCK.h}" role="img"
      aria-label="${HEADING.text}. ${BODY.map((line) => line.text).join(' ')}">
      ${pair('messages-type--heading', HEADING.text, HEADING.x, HEADING.y)}
      ${BODY.map((line) => pair('messages-type--body', line.text, line.x, line.y)).join('')}
    </svg>
    <button class="messages-learn" type="button" aria-label="${LEARN.text}" style="${box(LEARN.box)}">
      <svg class="messages-learn__label" viewBox="${LEARN.box.x} ${LEARN.box.y} ${LEARN.box.w} ${LEARN.box.h}" aria-hidden="true">
        ${pair('messages-type--learn', LEARN.text, LEARN.x, LEARN.y)}
      </svg>
      <img class="messages-learn__arrow" src="${ART}arrow.png" alt="" draggable="false"
        style="${box({ ...ARROW, x: ARROW.x - LEARN.box.x, y: ARROW.y - LEARN.box.y })}">
    </button>
    <button class="messages-start" type="button" aria-label="${START.label}" style="${box(START)}">
      <svg class="messages-start__label" viewBox="0 0 ${START.w} ${START.h}" aria-hidden="true">
        ${text('messages-type--start', START.label, START.w / 2 - 1, START.baseline)}
      </svg>
    </button>
  </div>`;

let releases = [];

export default {
  /* UIKit's blue bar, and the status bar iOS 6 tinted from it. */
  statusBar: '#3f5b80',

  mount(root) {
    root.innerHTML = markup();
    const scale = () => parseFloat(getComputedStyle(root).getPropertyValue('--app-s')) || 1;
    releases = [
      bindPress(root.querySelector('.messages-learn'), { scale }),
      bindPress(root.querySelector('.messages-start'), { scale }),
    ];
    return ready(['splash', 'arrow', 'button', 'button-pressed'].map((name) => loadImage(`${ART}${name}.png`)));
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
