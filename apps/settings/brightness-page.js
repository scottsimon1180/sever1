/* Brightness & Wallpaper.
 *
 * The brightness slider between its two suns, then "Wallpaper" and a card
 * holding the lock screen and the Home screen as they are now, each drawn in
 * Apple's phone frame. The card opens the wallpaper picker. Where iOS 6 had
 * Auto-Brightness under the slider, the owner put Invert Colors, which iOS
 * 6 kept under Accessibility (js/invert-colors.js). Under the wallpapers,
 * Icon Size: the owner's own, not iOS 6's, for trying Home screen icon
 * sizes (js/icon-size.js).
 *
 * The slider dims the whole simulator (js/brightness.js): the page cannot
 * reach the iPhone's own backlight.
 */

import { DEFAULT_BRIGHTNESS, getBrightness, setBrightness } from '../../js/brightness.js';
import { now } from '../../js/clock.js';
import { getInvert, setInvert } from '../../js/invert-colors.js';
import {
  DEFAULT_ICON_SIZE, ICON_SIZE_STEP, MAX_ICON_SIZE, MIN_ICON_SIZE, getIconSize, onIconSizeChange,
  setIconSize,
} from '../../js/icon-size.js';
import { onWallpaperChange, wallpaperOf } from '../../js/wallpaper.js';
import { isFolderId, loadLayout } from '../../js/storage.js';
import { appName } from '../../js/apps.js';
import { folderTileHtml, tileHtml } from '../../js/icon-view.js';
import { createSlider } from './slider.js';
import { createSwitch } from './switch.js';
import { deselect, escapeHtml, onTap, tablePage } from './table.js';
import { albumsPage } from './wallpaper-pages.js';

/* iOS 6's Home screen at 320pt, as css/icon.css and js/layout.js have it:
   the artwork's left edges, the first row 13.5pt under the 20pt status bar,
   88pt between rows, the dock 92pt tall. Laid out in points and scaled down
   into the frame as a whole. */
const COLUMNS = [17, 93.33, 169.67, 246];
const FIRST_ROW = 20 + 13.5;
const ROW_PITCH = 88;
const DOCK_TOP = 480 - 92;
const PER_PAGE = 16;   /* four rows: the frame is a 3.5" iPhone */

function iconHtml(id, layout, ctx, x, y) {
  const folder = isFolderId(id) ? layout.folders[id] : null;
  if (!folder && isFolderId(id)) return '';
  const tile = folder ? folderTileHtml(folder.apps, ctx) : tileHtml(id, ctx);
  const name = folder ? folder.name : appName(id);
  return `<div class="mini-home__icon" style="left:${x}px;top:${y}px">` +
    `${tile}<span class="mini-home__label">${escapeHtml(name)}</span></div>`;
}

/* The owner's own first page and dock, as SpringBoard would draw them on a
   3.5" screen: the first sixteen slots of the arrangement. */
function miniHomeHtml() {
  const layout = loadLayout();
  /* The phone's own date, as Calendar wears it on the Home screen. */
  const ctx = { date: now() };
  const icons = layout.order.slice(0, PER_PAGE)
    .map((id, i) => (id ? iconHtml(id, layout, ctx, COLUMNS[i % 4], FIRST_ROW + Math.floor(i / 4) * ROW_PITCH) : ''))
    .join('');
  const dock = layout.dock
    .map((id, i, all) => {
      /* The dock centres what it holds, a column pitch apart. */
      const x = 160 - (all.length * 76.33) / 2 + i * 76.33 + (76.33 - 57) / 2;
      return iconHtml(id, layout, ctx, x, DOCK_TOP + 13.5);
    })
    .join('');
  const pages = Math.min(9, Math.max(1, Math.ceil(layout.order.length / PER_PAGE)));
  const dots = Array.from({ length: pages }, (_, i) =>
    `<span class="mini-home__dot${i === 0 ? ' is-current' : ''}"></span>`).join('');
  return '<div class="mini-home" aria-hidden="true">' +
    '<span class="mini-home__shade mini-home__shade--top"></span>' +
    '<span class="mini-home__shade mini-home__shade--bottom"></span>' +
    '<span class="mini-home__status">9:41</span>' +
    `<div class="mini-home__dots">${dots}</div>` +
    '<span class="mini-home__dock"></span>' +
    icons + dock +
    '</div>';
}

/* The two previews: each wallpaper in its window, under Apple's frame. */
function previewsHtml() {
  const lock = wallpaperOf('lock');
  const home = wallpaperOf('home');
  return '<div class="wp-previews">' +
    '<div class="wp-frame">' +
      '<div class="wp-frame__window">' +
        `<img class="wp-frame__wall${lock.custom ? '' : ' wp-frame__wall--top'}" src="${lock.src}" alt="" draggable="false">` +
      '</div>' +
      '<img class="wp-frame__overlay" src="images/settings/preview-lock.png" alt="" draggable="false">' +
    '</div>' +
    '<div class="wp-frame">' +
      '<div class="wp-frame__window">' +
        `<img class="wp-frame__wall" src="${home.src}" alt="" draggable="false">` +
        miniHomeHtml() +
      '</div>' +
      '<img class="wp-frame__overlay" src="images/settings/preview-home.png" alt="" draggable="false">' +
    '</div>' +
  '</div>';
}

export function brightnessPage(nav) {
  const el = tablePage(
    '<ul class="settings-group">' +
      '<li class="settings-slider-row">' +
        '<img class="settings-slider-row__sun settings-slider-row__sun--less" src="images/settings/less-bright.png" alt="" draggable="false">' +
        '<img class="settings-slider-row__sun settings-slider-row__sun--more" src="images/settings/more-bright.png" alt="" draggable="false">' +
      '</li>' +
      '<li class="settings-cell settings-cell--switch">' +
        '<span class="settings-cell__label">Invert Colors</span>' +
      '</li>' +
    '</ul>' +
    '<h2 class="settings-header">Wallpaper</h2>' +
    '<ul class="settings-group">' +
      '<li class="settings-cell settings-cell--wallpapers" data-row="wallpapers" role="button" tabindex="0">' +
        `<div class="settings-cell__previews">${previewsHtml()}</div>` +
        '<span class="settings-cell__chevron" aria-hidden="true"></span>' +
      '</li>' +
    '</ul>' +
    '<h2 class="settings-header">Icon Size</h2>' +
    '<ul class="settings-group">' +
      '<li class="settings-slider-row settings-slider-row--icon-size">' +
        `<span class="settings-icon-size__value">${getIconSize()} pt</span>` +
      '</li>' +
      '<li class="settings-cell settings-cell--text settings-cell--button" data-row="icon-size-reset" role="button" tabindex="0">' +
        `<span class="settings-cell__label">Reset to Default (${DEFAULT_ICON_SIZE} pt)</span>` +
      '</li>' +
    '</ul>',
    'settings-page--brightness');

  const slider = createSlider({
    value: getBrightness(),
    onInput: (v) => setBrightness(v, { save: false }),
    onChange: (v) => setBrightness(v),
    onReset: () => {
      setBrightness(DEFAULT_BRIGHTNESS);
      return DEFAULT_BRIGHTNESS;
    },
  });
  el.querySelector('.settings-slider-row__sun--less').after(slider.el);

  const invert = createSwitch({ on: getInvert(), label: 'Invert Colors', onChange: setInvert });
  el.querySelector('.settings-cell--switch').appendChild(invert.el);

  const redraw = () => {
    el.querySelector('.settings-cell__previews').innerHTML = previewsHtml();
  };
  const unsubscribe = onWallpaperChange(redraw);

  onTap(el, () => {
    nav.push(albumsPage(nav));
    return true;
  }, { selector: '.settings-cell--wallpapers' });

  /* Icon size: a slider from 60pt to 70pt that locks to every point. The
     value beside it follows the handle; the Home screen is laid out again
     only when the finger lets go. */
  const sizeValue = el.querySelector('.settings-icon-size__value');
  const range = MAX_ICON_SIZE - MIN_ICON_SIZE;
  const toSize = (v) => MIN_ICON_SIZE + v * range;
  const toValue = (size) => (size - MIN_ICON_SIZE) / range;
  const showSize = (size) => {
    sizeValue.textContent = `${Math.round(size)} pt`;
  };
  const sizeSlider = createSlider({
    value: toValue(getIconSize()),
    step: ICON_SIZE_STEP / range,
    onInput: (v) => showSize(toSize(v)),
    onChange: (v) => showSize(setIconSize(toSize(v))),
    onReset: () => {
      showSize(setIconSize(DEFAULT_ICON_SIZE));
      return toValue(DEFAULT_ICON_SIZE);
    },
  });
  sizeValue.before(sizeSlider.el);

  onTap(el, () => {
    showSize(setIconSize(DEFAULT_ICON_SIZE));
    sizeSlider.set(toValue(DEFAULT_ICON_SIZE));
  }, { selector: '[data-row="icon-size-reset"]' });

  /* The app switcher's tray has the same slider: set there, while Settings
     waits in the background on this page, it shows here too. */
  const unfollow = onIconSizeChange((size) => {
    showSize(size);
    sizeSlider.set(toValue(size));
  });

  return {
    el,
    title: 'Brightness & Wallpaper',
    /* The page after this one says "Wallpaper" on its Back button. */
    backTitle: 'Wallpaper',
    willAppear: () => deselect(el),
    /* Back from the background: the Home screen in the preview may have
       been rearranged meanwhile. */
    resume: redraw,
    destroy: () => {
      unsubscribe();
      unfollow();
    },
  };
}
