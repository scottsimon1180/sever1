/* Notifications > Samples.
 *
 * Not iOS 6's: the simulator's own. On the phone a notification came from
 * Messages, Mail, Calendar and the rest, and those are one screen or none
 * here, so nothing would ever arrive. A row here sends one as its app
 * would (js/nc/samples.js) -- five seconds on, time enough to go Home and
 * see the banner, or to lock the phone and see it on the lock screen. What
 * it does when it arrives is whatever Settings says of its app.
 *
 * It is a page with nothing on the phone to measure it by: UIKit's grouped
 * rows and footer, as everywhere in Settings.
 */

import { appName } from '../../js/apps.js';
import { now as clockNow } from '../../js/clock.js';
import { sample, sampled } from '../../js/nc/samples.js';
import { post } from '../../js/notifications.js';
import { appIconHtml } from './app-icon.js';
import { escapeHtml, onTap, tablePage } from './table.js';

const DELAY = 5000;   /* ms from the tap to the notification */
const NOTE = 'Sends a notification from the app in five seconds. Press the Home button to see it arrive, or lock the phone to see it on the lock screen.';

export function samplesPage() {
  const el = tablePage(
    '<ul class="settings-group">' +
      sampled().map((id) =>
        `<li class="settings-cell settings-cell--app" data-row="${id}" role="button" tabindex="0">` +
          appIconHtml(id) +
          `<span class="settings-cell__label"><span class="settings-cell__name">${escapeHtml(appName(id))}</span></span>` +
          '<span class="settings-cell__value"></span>' +
        '</li>').join('') +
    '</ul>' +
    `<p class="settings-footer">${escapeHtml(NOTE)}</p>`,
    'settings-page--samples');

  /* They outlive the page: the tap is often followed by leaving it. The row
     counts the seconds down meanwhile, so the tap is seen to have been
     heard; a row already counting takes no second tap. */
  const counting = new Set();
  onTap(el, (row) => {
    const app = row.dataset.row;
    if (counting.has(app)) return;
    counting.add(app);
    const value = row.querySelector('.settings-cell__value');
    const due = Date.now() + DELAY;
    const tick = () => {
      const left = Math.ceil((due - Date.now()) / 1000);
      if (left > 0) {
        value.textContent = String(left);
        window.setTimeout(tick, 200);
        return;
      }
      value.textContent = '';
      counting.delete(app);
      post({ app, ...sample(app), at: clockNow().getTime() });
    };
    tick();
  }, { selector: '.settings-cell[data-row]' });

  return { el, title: 'Samples' };
}
