/* An app's Home screen icon at a row icon's size: the icon box SpringBoard
 * draws (js/icon-view.js), so Calendar wears today's date as it does on the
 * Home screen -- its file alone is a blank template.
 */

import { now as clockNow } from '../../js/clock.js';
import { tileHtml } from '../../js/icon-view.js';

export const appIconHtml = (id) =>
  `<span class="settings-cell__icon settings-cell__icon--app">${tileHtml(id, { date: clockNow() })}</span>`;
