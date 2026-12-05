/* Stocks' widget in Notification Center: the ticker.
 *
 * On the phone this was StocksWeeApp.bundle, beside the Stocks app: the
 * app's own list of stocks run past in a line, each with its price and what
 * it had changed by, asked of Yahoo! Finance. The simulator has no Stocks
 * app yet and no quote service a page can ask without a key, so this is the
 * ticker as the owner's iPod shows it with no connection (refrence/iPod
 * Touch 4 screenshots/homescreen/image (6).jpg): every stock at -1.00,
 * changed by 0.00, which is what the phone wrote for a price it had never
 * been told. It runs past as it did; a tap lights it and nothing follows --
 * the owner's rule for what the simulator cannot do yet.
 *
 * The stocks are the six a new phone had, the first five of which are on
 * the owner's capture of Stocks itself (stocks/image (38).jpg). An index
 * said "Index" under its name, as on the capture; what a company said there
 * with nothing fetched is not on any capture, and its name is a judgement.
 *
 * Loaded by Notification Center (js/nc/list.js), which hands it a panel to
 * fill; see there for what a widget is.
 */

const STOCKS = [
  { symbol: 'DOW J', name: 'Index' },
  { symbol: 'NASDAQ', name: 'Index' },
  { symbol: 'S&P 500', name: 'Index' },
  { symbol: 'AAPL', name: 'Apple Inc.' },
  { symbol: 'GOOG', name: 'Google Inc.' },
  { symbol: 'YHOO', name: 'Yahoo! Inc.' },
];

/* What the phone wrote for a price it had never been told, and its change. */
const NO_PRICE = '-1.00';
const NO_CHANGE = '0.00';

/* How fast it runs, in points a second. A judgement: nothing records it. */
const SPEED = 28;
const FLASH = 90;    /* ms the quickest tap stays lit */
const SLOP = 8;

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

let root = null;
let point = () => 1;
let wiring = null;

export default {
  mount(el, ctx) {
    root = el;
    point = ctx.pt;
    /* The line twice over, so that as the first runs out of sight the
       second is already where it began: the run never shows its end. */
    const line = STOCKS.map(({ symbol, name }) =>
      '<span class="wees__stock">' +
        `<span class="wees__symbol">${escapeHtml(symbol)}</span>` +
        `<span class="wees__price">${NO_PRICE}</span>` +
        `<span class="wees__name">${escapeHtml(name)}</span>` +
        `<span class="wees__change">${NO_CHANGE}</span>` +
      '</span>').join('');
    root.innerHTML =
      '<div class="wee__body wees" role="button" aria-label="Stocks">' +
        `<div class="wees__run"><div class="wees__line">${line}</div><div class="wees__line" aria-hidden="true">${line}</div></div>` +
        '<span class="wee__yahoo"></span>' +
      '</div>';

    wiring = new AbortController();
    const { signal } = wiring;
    let press = null;
    root.addEventListener('pointerdown', (event) => {
      if (press || (event.pointerType === 'mouse' && event.button !== 0)) return;
      press = { id: event.pointerId, x: event.clientX, y: event.clientY };
      root.classList.add('is-pressed');
    }, { signal });
    root.addEventListener('pointermove', (event) => {
      if (!press || event.pointerId !== press.id) return;
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < SLOP) return;
      press = null;
      root.classList.remove('is-pressed');
    }, { signal });
    const end = (event) => {
      if (!press || event.pointerId !== press.id) return;
      press = null;
      window.setTimeout(() => root && root.classList.remove('is-pressed'), FLASH);
    };
    root.addEventListener('pointerup', end, { signal });
    root.addEventListener('pointercancel', end, { signal });
  },

  /* The sheet is on the screen: the line runs, from where the capture has
     it. How long one pass takes follows from how long the line is. */
  show() {
    if (!root) return;
    const run = root.querySelector('.wees__run');
    const line = root.querySelector('.wees__line');
    const width = line.getBoundingClientRect().width;
    if (width > 0) run.style.setProperty('--wees-pass', `${(width / point() / SPEED).toFixed(2)}s`);
    /* Held still for a capture (`?nc=`), where the capture has it. */
    if (!/[?&]nc=/.test(window.location.search)) run.classList.add('is-running');
  },

  /* It has gone: nothing runs where nobody sees it. */
  hide() {
    if (root) root.querySelector('.wees__run').classList.remove('is-running');
  },

  unmount() {
    if (wiring) wiring.abort();
    wiring = null;
    root = null;
  },
};
