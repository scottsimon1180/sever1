/* Mail, with no account: the one screen it has.
 *
 * With nothing set up Mail opens on "Welcome to Mail": a grouped table of
 * the services it knows -- iCloud, Exchange, Gmail, Yahoo!, Aol, Hotmail,
 * each by its own mark -- and Other. It is a table, so it scrolls and
 * rubber-bands, and a row turns UIKit's blue under a finger. There is no
 * account to add, so nothing follows -- the owner's rule for what the
 * simulator cannot do (js/press.js).
 *
 * The references are the owner's two captures, refrence/iPod Touch 4
 * screenshots/misc/mail 1.jpg (at rest) and mail 2.jpg (scrolled to the
 * end). The marks are the settings bundles' own (images/mail/), the bar and
 * the blue UIKit's (images/uikit/). Every number is in iOS 6 points, read
 * off the captures; mail.css says which few were judged.
 */

import { bindPress, loadImage, ready } from '../../js/press.js';

const ART = 'images/mail/';

const TITLE = { text: 'Welcome to Mail', x: 158.5, y: 28.5 };

/* Each service's mark, at its own size in points (half the artwork's 2px).
   UIKit centred an image in its row on whole points, rounding down: half a
   point left of centre for an odd width, half a point high for a height the
   row's 65pt does not split evenly. */
const ROW = 65;
const ACCOUNTS = [
  { id: 'icloud', name: 'iCloud', w: 175, h: 34 },
  { id: 'exchange', name: 'Microsoft Exchange', w: 152, h: 42 },
  { id: 'gmail', name: 'Gmail', w: 126, h: 41 },
  { id: 'yahoo', name: 'Yahoo!', w: 147, h: 28 },
  { id: 'aol', name: 'Aol.', w: 75, h: 30 },
  { id: 'hotmail', name: 'Microsoft Hotmail', w: 162, h: 38 },
];
const OTHER = { text: 'Other', x: 150, y: 40.5 };

const mark = ({ id, w, h }) =>
  `<img class="mail-account__mark" src="${ART}${id}.png" alt="" draggable="false" style="` +
  `width:calc(${w} * var(--pt));height:calc(${h} * var(--pt));` +
  `margin-left:calc(${-Math.ceil(w / 2)} * var(--pt));top:calc(${Math.floor((ROW - h) / 2)} * var(--pt))">`;

const markup = () => `
  <header class="mail-bar">
    <svg class="mail-bar__title" viewBox="0 0 320 44" role="heading" aria-level="1" aria-label="${TITLE.text}">
      <text class="mail-type mail-type--title mail-type--shade" x="${TITLE.x}" y="${TITLE.y - 1}">${TITLE.text}</text>
      <text class="mail-type mail-type--title" x="${TITLE.x}" y="${TITLE.y}">${TITLE.text}</text>
    </svg>
  </header>
  <div class="mail-page">
    <div class="mail-page__content">
      <ul class="mail-accounts">
        ${ACCOUNTS.map((account) => `
          <li class="mail-account" role="button" tabindex="0" aria-label="${account.name}">${mark(account)}</li>`).join('')}
        <li class="mail-account mail-account--other" role="button" tabindex="0" aria-label="${OTHER.text}">
          <svg class="mail-account__other" viewBox="0 0 300 ${ROW}" preserveAspectRatio="xMidYMin meet" aria-hidden="true">
            <text class="mail-type mail-type--other" x="${OTHER.x}" y="${OTHER.y}">${OTHER.text}</text>
          </svg>
        </li>
      </ul>
    </div>
  </div>`;

let releases = [];

export default {
  /* UIKit's blue bar, and the status bar iOS 6 tinted from it. */
  statusBar: '#3f5b80',

  mount(root) {
    root.innerHTML = markup();
    /* A row is in a table that scrolls: it waits UIKit's 150ms to light,
       and any move lets it go. */
    releases = [...root.querySelectorAll('.mail-account')].map((row) => bindPress(row, { hold: 150, flash: 120 }));
    const page = root.querySelector('.mail-page');
    page.addEventListener('scroll', () => releases.forEach((release) => release()), { passive: true });
    return ready(ACCOUNTS.map(({ id }) => loadImage(`${ART}${id}.png`)));
  },

  /* Home with a finger still on a row: it is let go. */
  suspend() {
    releases.forEach((release) => release());
  },

  unmount() {
    releases.forEach((release) => release());
    releases = [];
  },
};
