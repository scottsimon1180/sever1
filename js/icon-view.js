/* One icon's DOM.
 *
 * .icon       carries the position on the canvas (--x / --y)
 * .icon__wobble carries the edit-mode animation and the drag lift
 *
 * Keeping those on separate elements means a wobbling icon can still be
 * moved, and a moving icon can still wobble.
 */

import { appName, isRemovable, iconFile, isLiveIcon } from './apps.js';
import { iconArt } from './icon-art.js';
import { isCelsius } from './weather-store.js';

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));

/* Calendar ships as a blank template. SpringBoard paints the weekday and the
   date onto it, so that is what we do too. The face is SVG, in the artwork's
   own 114px units, because SVG puts a baseline exactly where it is told: the
   bundled face's ascent differs between platforms (hhea on iOS, win on
   Windows), which moves CSS-positioned text by up to 4pt at the date's
   size. Baselines, sizes and colours are measured off the reference. */
function calendarFace(ctx) {
  const date = ctx.date || new Date();
  const weekday = escapeHtml(date.toLocaleDateString([], { weekday: 'long' }));
  return '<svg class="icon__date" viewBox="0 0 114 114" aria-hidden="true">' +
    `<text class="icon__weekday icon__weekday--shadow" x="57" y="24">${weekday}</text>` +
    `<text class="icon__weekday" x="57" y="23">${weekday}</text>` +
    `<text class="icon__day" x="57" y="99">${date.getDate()}</text>` +
    '</svg>';
}

/* What fills an icon box, at any size. Apple's files are finished 118x120
   canvases -- corners, shine and drop shadow included -- and are shown as they
   are. A drawing is dressed the way SpringBoard dresses an App Store icon:
   Apple's shadow under it, clipped to Apple's shape, Apple's shine over it. */
/* Weather's icon never showed the weather: a sun over 73, always. But the
   bundle has a second, Icon-Celsius, the same sun over 23, which SpringBoard
   wore instead while the app read Celsius (its Info.plist names a class of
   SpringBoard's own for the icon, SBWeatherApplicationIcon). */
export const WEATHER_CELSIUS_ICON = 'images/apps/weather-celsius.png';

const fileFor = (id) => (id === 'weather' && isCelsius() ? WEATHER_CELSIUS_ICON : iconFile(id));

function artHtml(id, ctx) {
  const file = fileFor(id);
  if (!file) {
    return '<span class="icon__shadow"></span>' +
      `<span class="icon__art">${iconArt(id, ctx)}<span class="icon__gloss"></span></span>`;
  }
  return `<img class="icon__canvas" src="${file}" alt="" draggable="false">` +
    (isLiveIcon(id) ? calendarFace(ctx) : '');
}

export function tileHtml(id, ctx = {}) {
  return `<div class="icon__tile">${artHtml(id, ctx)}</div>`;
}

export function createIcon(id, ctx = {}) {
  const name = appName(id);
  const removable = isRemovable(id);

  const el = document.createElement('div');
  el.className = `icon is-placing${removable ? ' icon--removable' : ''}`;
  el.dataset.app = id;

  /* A shared phase would make the whole screen wobble in lockstep. */
  const delay = -Math.round(Math.random() * 300);

  el.innerHTML =
    `<div class="icon__wobble" style="animation-delay:${delay}ms">` +
      '<span class="icon__drop" aria-hidden="true"></span>' +
      tileHtml(id, ctx) +
      `<div class="icon__label">${escapeHtml(name)}</div>` +
      (removable
        ? `<button class="icon__badge" type="button" tabindex="-1" aria-label="Delete ${escapeHtml(name)}">&#10005;</button>`
        : '') +
    '</div>';

  return el;
}

/* A folder: Apple's linen plate in its steel rim, the first nine apps drawn
   small on it in a 3x3 grid, and the folder's name as the label. */
export const FOLDER_MINIS = 9;

const miniHtml = (id, ctx) => `<span class="mini">${artHtml(id, ctx)}</span>`;

export function folderTileHtml(apps, ctx = {}) {
  return '<div class="icon__tile icon__tile--folder">' +
    '<img class="folder-icon__plate" src="images/springboard/folder-icon.png" alt="" draggable="false">' +
    '<span class="folder-icon__grid">' +
      apps.slice(0, FOLDER_MINIS).map((id) => miniHtml(id, ctx)).join('') +
    '</span>' +
    '</div>';
}

export function createFolderIcon(id, folder, ctx = {}) {
  const el = document.createElement('div');
  el.className = 'icon icon--folder is-placing';
  el.dataset.app = id;
  const delay = -Math.round(Math.random() * 300);
  el.innerHTML =
    `<div class="icon__wobble" style="animation-delay:${delay}ms">` +
      folderTileHtml(folder.apps, ctx) +
      `<div class="icon__label">${escapeHtml(folder.name)}</div>` +
    '</div>';
  el.dataset.sig = folderSignature(folder);
  return el;
}

/* What the closed folder shows: its name and its first nine apps. */
export const folderSignature = (folder) =>
  `${folder.name}|${folder.apps.slice(0, FOLDER_MINIS).join(',')}`;

/* Redraw a folder icon only when what it shows has changed. */
export function refreshFolderIcon(el, folder, ctx = {}, force = false) {
  const sig = folderSignature(folder);
  if (!force && el.dataset.sig === sig) return;
  el.dataset.sig = sig;
  el.querySelector('.icon__label').textContent = folder.name;
  el.querySelector('.folder-icon__grid').innerHTML =
    folder.apps.slice(0, FOLDER_MINIS).map((id) => miniHtml(id, ctx)).join('');
}

export const resultTile = (id, ctx = {}) => `<span class="result__tile">${artHtml(id, ctx)}</span>`;

/* The unit changed: every Weather icon on the screen -- on a page, in a
   folder, in the switcher's tray, in Spotlight -- changes its picture. */
export function refreshWeatherIcons(root = document) {
  const file = fileFor('weather');
  root.querySelectorAll('.icon__canvas').forEach((image) => {
    const src = image.getAttribute('src');
    if (src !== file && (src === iconFile('weather') || src === WEATHER_CELSIUS_ICON)) image.setAttribute('src', file);
  });
}

/* The red badge an icon wears for what it has not been opened to see: `count`
   on SBBadgeBG, or none for nothing. On an icon's wobbling part, so it rides
   with the icon and wobbles with it. Says nothing when nothing changed. */
export function setBadge(el, count) {
  const shown = count > 0 ? String(count) : '';
  if ((el.dataset.badge || '') === shown) return;
  if (shown) el.dataset.badge = shown;
  else delete el.dataset.badge;
  const host = el.querySelector('.icon__wobble') || el;
  let badge = host.querySelector(':scope > .icon__count');
  if (!shown) {
    if (badge) badge.remove();
    return;
  }
  if (!badge) {
    badge = document.createElement('span');
    badge.className = 'icon__count';
    badge.setAttribute('aria-hidden', 'true');
    host.appendChild(badge);
  }
  badge.textContent = shown;
}

export { escapeHtml };
