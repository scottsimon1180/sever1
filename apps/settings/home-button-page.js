/* General > Home Button.
 *
 * The owner's own page, not iOS 6's -- iOS 6 had a Home button and nothing
 * to choose -- laid out like Brightness & Wallpaper's card: two phones side
 * by side, one for each stand-in the simulator has (js/home-style.js). The
 * first is this phone with an iPhone 5's screen and a Home button in the
 * glass under it; the second is this phone with its whole face the screen
 * and AssistiveTouch's button on it. A tap chooses, and UIKit's blue check
 * says which is chosen. The Home screen in each is the owner's own first
 * page, drawn through SpringBoard's own tiles and shrunk.
 *
 * Under the card, while the Home button is the one chosen: its click, its
 * tick and its shine, each with a switch.
 *
 * Where the phone is too short for a 4" screen and the glass both, the
 * first phone is greyed and cannot be chosen; the page says why.
 */

import {
  HOME_BUTTON_SIZE, getHomeOption, getHomeStyle, hasHomeButton, homeButtonFits, homeFit,
  setHomeOption, setHomeStyle,
} from '../../js/home-style.js';
import { now } from '../../js/clock.js';
import { getIconSize } from '../../js/icon-size.js';
import { wallpaperOf } from '../../js/wallpaper.js';
import { isFolderId, loadLayout } from '../../js/storage.js';
import { appName } from '../../js/apps.js';
import { folderTileHtml, tileHtml } from '../../js/icon-view.js';
import { createSwitch } from './switch.js';
import { escapeHtml, onTap, tablePage } from './table.js';

/* Under each phone, and after "Home Button" on General's row. */
export const HOME_STYLE_NAMES = { button: 'Realistic', assistive: 'AssistiveTouch' };

/* What General's row says: the one in use, which on a phone too short for
   the button is AssistiveTouch whatever was chosen. */
export const homeStyleName = () => HOME_STYLE_NAMES[hasHomeButton() ? 'button' : 'assistive'];

/* A phone to draw when the real one has not been measured: a 13 Pro, below
   its status bar. */
const FALLBACK = { width: 390, height: 797 };
/* iOS's status bar, which the simulator never draws and cannot measure
   from below it: about an eighth of the phone's width on every iPhone
   without a Home button. Only so the picture reads as a phone. */
const STATUS_SHARE = 0.12;

/* js/layout.js's arithmetic, restated for a picture: the Home screen a box
   this size holds. 196pt is one row's worth of grid top, icon, label,
   clearance, dots and dock; a row more is 88pt. */
function gridFor(width, height, { lift = 0, maxRows = 6, cap = Infinity } = {}) {
  const heightFor = (rows) => 196 + (rows - 1) * 88;
  const room = height - lift;
  const rows = Math.min(maxRows, Math.max(3, Math.floor((room - 196) / 88 + 0.001) + 1));
  const scale = Math.min(width / 320, room / heightFor(rows), cap);
  const share = Math.max(0, room - heightFor(rows) * scale) / (rows + 1);
  const icon = 57 * scale;
  const spare = width - 4 * icon;
  const edge = (spare * 17) / 92;
  const gap = (spare * 58) / 3 / 92;
  return {
    width, height, lift, rows, scale, icon,
    top: 13.5 * scale + share,
    pitch: 88 * scale + share,
    left: (col) => edge + col * (icon + gap),
  };
}

const px = (n) => `${Math.round(n * 100) / 100}px`;

function iconHtml(id, layout, ctx, x, y) {
  const folder = isFolderId(id) ? layout.folders[id] : null;
  if (!folder && isFolderId(id)) return '';
  const tile = folder ? folderTileHtml(folder.apps, ctx) : tileHtml(id, ctx);
  const name = folder ? folder.name : appName(id);
  return `<div class="hb-icon" style="left:${px(x)};top:${px(y)}">` +
    `${tile}<span class="hb-icon__label">${escapeHtml(name)}</span></div>`;
}

/* A Home screen: the wallpaper under SpringBoard's two shades, the first
   page's apps in their rows, the page dots, the dock. */
function screenHtml(grid, layout, wall) {
  /* The phone's own date, as Calendar wears it on the Home screen. */
  const ctx = { date: now() };
  const per = layout.capacity || 24;
  const page = layout.order.slice(0, per).filter(Boolean).slice(0, grid.rows * 4);
  const icons = page
    .map((id, i) => iconHtml(id, layout, ctx, grid.left(i % 4), grid.top + Math.floor(i / 4) * grid.pitch))
    .join('');
  const dockTop = grid.height - grid.lift - 92 * grid.scale;
  const pitch = grid.left(1) - grid.left(0);
  const dock = layout.dock
    .map((id, i, all) => iconHtml(id, layout, ctx,
      grid.width / 2 - (all.length * pitch) / 2 + i * pitch + (pitch - grid.icon) / 2,
      dockTop + 13.5 * grid.scale))
    .join('');
  const pages = Math.min(9, Math.max(1, Math.ceil(layout.order.length / per)));
  const dots = Array.from({ length: pages }, (_, i) =>
    `<span class="hb-dot${i === 0 ? ' is-current' : ''}"></span>`).join('');
  return `<div class="hb-screen" style="height:${px(grid.height)};` +
      `--s:${grid.scale};--icon-size:${px(grid.icon)};--lift:${px(grid.lift)}">` +
    `<img class="hb-screen__wall" src="${wall.src}" alt="" draggable="false">` +
    '<span class="hb-screen__shade hb-screen__shade--top"></span>' +
    '<span class="hb-screen__shade hb-screen__shade--bottom"></span>' +
    icons +
    `<div class="hb-dots" style="top:${px(dockTop - 6.5 * grid.scale)}">${dots}</div>` +
    '<span class="hb-dock"></span>' +
    dock +
  '</div>';
}

/* A phone: iOS's status bar, the screen, and whatever is under or over it,
   drawn at the phone's own size and shrunk to the card as a whole. */
function phoneHtml(width, bar, body, extra) {
  const height = bar + body.height;
  return `<div class="hb-phone" style="--w:${width};--ratio:${height / width}">` +
    `<div class="hb-phone__face" style="width:${px(width)};height:${px(height)}">` +
      `<span class="hb-phone__bar" style="height:${px(bar)}"></span>` +
      body.html + extra +
    '</div>' +
  '</div>';
}

function previewsHtml() {
  const fit = homeFit();
  const { width, height } = fit.width > 0 && fit.height > 0 ? fit : FALLBACK;
  const layout = loadLayout();
  const wall = wallpaperOf('home');
  const bar = Math.round(width * STATUS_SHARE);
  const k = width / 320;

  /* The button: an iPhone 5's screen, and the glass the phone leaves under
     it -- or, where it leaves too little, the least the button could do
     with, to show what is being refused. */
  const chin = fit.chin > 0 ? fit.chin : Math.ceil(88 * k);
  const real = gridFor(width, height - chin, { maxRows: 5, cap: getIconSize() / 57 });
  const size = HOME_BUTTON_SIZE * real.scale;
  const button = `<span class="hb-chin" style="height:${px(chin)}">` +
    `<span class="hb-button" style="--d:${px(size)}"><span class="hb-button__glyph"></span></span></span>`;

  /* AssistiveTouch: the whole phone, the dock stood on the home indicator
     where the phone is tall enough to have one, and the button on the right
     edge, halfway down, where it starts. */
  const lift = height / width > 1.9 ? 13 : 0;
  const full = gridFor(width, height, { lift, cap: getIconSize() / 57 });
  const nub = 61 * full.scale;
  const nubbit = `<span class="hb-nubbit" style="width:${px(nub)};height:${px(nub)};` +
    `top:${px(bar + (height - nub) / 2)}"></span>`;

  const choice = (style, phone) =>
    `<div class="hb-choice" data-style="${style}" role="radio" tabindex="0" aria-checked="false">` +
      phone +
      '<span class="hb-choice__name">' +
        '<img class="hb-choice__check" src="images/uikit/check.png" alt="" draggable="false">' +
        escapeHtml(HOME_STYLE_NAMES[style]) +
      '</span>' +
    '</div>';

  return choice('button', phoneHtml(width, bar,
      { height: height, html: screenHtml(real, layout, wall) }, button)) +
    choice('assistive', phoneHtml(width, bar,
      { height, html: screenHtml(full, layout, wall) }, nubbit));
}

const switchRowHtml = (id, label) =>
  `<li class="settings-cell settings-cell--text settings-cell--switch" data-switch="${id}">` +
    `<span class="settings-cell__label">${escapeHtml(label)}</span></li>`;

const OPTIONS = [
  ['sound', 'Click Sound'],
  ['haptic', 'Vibration'],
  ['shine', 'Reflections'],
];

/* The footers, in the manner of iOS 6's own. */
const NOTES = {
  button: 'A Home button under an iPhone 5’s screen: four icons across and five down. ' +
    'Press it twice for the apps you used last.',
  assistive: 'AssistiveTouch’s button floats over an open app, and the Home screen fills the phone.',
  short: 'This phone is too short for an iPhone 5’s screen with a Home button under it.',
};
const OPTIONS_NOTE = 'Reflections follow the phone as you tilt it. iOS asks before a page may read its motion.';

export function homeButtonPage(nav) {
  const el = tablePage(
    '<ul class="settings-group">' +
      `<li class="hb-card" role="radiogroup" aria-label="Home Button">${previewsHtml()}</li>` +
    '</ul>' +
    '<p class="settings-footer hb-note"></p>' +
    `<ul class="settings-group hb-options">${OPTIONS.map(([id, label]) => switchRowHtml(id, label)).join('')}</ul>` +
    `<p class="settings-footer hb-options-note">${escapeHtml(OPTIONS_NOTE)}</p>`,
    'settings-page--home-button');

  OPTIONS.forEach(([id, label]) => {
    const control = createSwitch({
      on: getHomeOption(id),
      label,
      onChange: (on) => setHomeOption(id, on),
    });
    el.querySelector(`[data-switch="${id}"]`).appendChild(control.el);
  });

  const note = el.querySelector('.hb-note');
  const options = el.querySelector('.hb-options');
  const optionsNote = el.querySelector('.hb-options-note');

  /* Which phone wears the check, what the footer says, and whether the
     button's switches have a button to belong to. */
  const update = () => {
    const fits = homeButtonFits();
    const active = hasHomeButton() ? 'button' : 'assistive';
    el.querySelectorAll('.hb-choice').forEach((choice) => {
      const on = choice.dataset.style === active;
      choice.classList.toggle('is-selected', on);
      choice.setAttribute('aria-checked', String(on));
      const off = choice.dataset.style === 'button' && !fits;
      choice.classList.toggle('is-disabled', off);
      choice.setAttribute('aria-disabled', String(off));
    });
    note.textContent = fits ? NOTES[getHomeStyle()] : NOTES.short;
    options.hidden = active !== 'button';
    optionsNote.hidden = active !== 'button';
  };
  update();

  onTap(el, (choice) => {
    setHomeStyle(choice.dataset.style);
    /* main.js has already laid the phone out again, at the new style's
       scale: the bar's titles are placed for it. */
    update();
    nav.relayout();
  }, { selector: '.hb-choice', hold: 0 });

  return {
    el,
    title: 'Home Button',
    willAppear: update,
    /* Back from the background: the Home screen in the two phones may have
       been rearranged meanwhile. */
    resume: () => {
      el.querySelector('.hb-card').innerHTML = previewsHtml();
      update();
    },
  };
}
