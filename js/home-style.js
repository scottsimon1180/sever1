/* Which Home button the simulator has, as Settings sets it.
 *
 * iOS 6 ran on phones with a Home button under the screen; the phone this
 * runs on has none. There are two stand-ins, and the owner picks:
 *
 *   button     a Home button in black glass under the screen
 *              (js/home-button.js), there all the time. The screen above it
 *              is an iPhone 5's 4" one at the phone's width -- four icons
 *              across and five down -- and the glass takes whatever height
 *              that leaves. The default.
 *   assistive  AssistiveTouch's floating button (js/assistive-touch.js),
 *              only while an app is open; the screen fills the phone.
 *
 * The button needs a phone tall enough for the 4" screen and the glass
 * both. One that is not -- an iPhone 5 itself, or anything else that has a
 * Home button of its own -- keeps AssistiveTouch whatever is chosen, and
 * `hasHomeButton()` is what everything asks.
 *
 * Three more switches go with the button: its click, its tick on the Taptic
 * Engine, and the shine that follows the phone as it tilts.
 *
 * Stored under `ios6.homebutton`: { style, sound, haptic, shine }. Absent
 * is the default.
 */

const KEY = 'ios6.homebutton';

export const HOME_STYLES = ['button', 'assistive'];
const OPTIONS = ['sound', 'haptic', 'shine'];
const DEFAULTS = { style: 'button', sound: true, haptic: true, shine: true };

/* iOS 6's screen, in its own points: 320 wide, and on a 4" iPhone 548 tall
   under the 20pt status bar -- exactly a five-row Home screen
   (js/layout.js). */
const BASE_W = 320;
const SCREEN_H = 548;
/* The button: 10.9mm across, under a screen 49.9mm wide. */
export const HOME_BUTTON_SIZE = 70;
/* The least glass it can sit in: 9pt above and below it. A real iPhone 5
   had 113pt; a 13 Pro leaves 106. */
const MIN_CHIN = 88;

function load() {
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    stored = null;
  }
  const state = { ...DEFAULTS };
  if (stored && typeof stored === 'object') {
    if (HOME_STYLES.includes(stored.style)) state.style = stored.style;
    OPTIONS.forEach((name) => {
      if (typeof stored[name] === 'boolean') state[name] = stored[name];
    });
  }
  return state;
}

const state = load();

/* The phone as it was last measured: its box below iOS's status bar, the
   screen's scale, and the glass a button would leave under the screen --
   0 where there is not room for one. */
let fit = { width: 0, height: 0, scale: 1, chin: 0 };

const listeners = new Set();

function save() {
  try {
    const stock = Object.keys(DEFAULTS).every((name) => state[name] === DEFAULTS[name]);
    if (stock) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* It comes back at the default next launch. */
  }
}

export const getHomeStyle = () => state.style;

/* `what` is 'style' or an option's name. A style change is told to main.js
   first, which lays the phone out again before anyone else hears. */
export function onHomeStyleChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setHomeStyle(style) {
  if (!HOME_STYLES.includes(style) || style === state.style) return;
  state.style = style;
  save();
  listeners.forEach((fn) => fn('style'));
}

export const getHomeOption = (name) => state[name] === true;

export function setHomeOption(name, on) {
  if (!OPTIONS.includes(name) || state[name] === Boolean(on)) return;
  state[name] = Boolean(on);
  save();
  listeners.forEach((fn) => fn(name));
}

/* The glass a `width` x `height` phone leaves under an iPhone 5's screen
   drawn across it, or 0 if that is too little to hold the button. Rounded
   down, so the screen is never a fraction short of its five rows. */
export function chinFor(width, height) {
  if (!(width > 0) || !(height > 0)) return 0;
  const scale = width / BASE_W;
  const chin = Math.floor(height - SCREEN_H * scale);
  return chin >= MIN_CHIN * scale ? chin : 0;
}

/* main.js measures the phone and says so here; the answer is the glass's
   height. */
export function fitHomeButton(width, height) {
  fit = { width, height, scale: width / BASE_W, chin: chinFor(width, height) };
  return fit.chin;
}

export const homeFit = () => fit;

export const homeButtonFits = () => fit.chin > 0;

/* What everything asks: is there a Home button under the screen just now? */
export const hasHomeButton = () => state.style === 'button' && fit.chin > 0;
