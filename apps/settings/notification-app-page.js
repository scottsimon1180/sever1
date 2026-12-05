/* Notifications > an app.
 *
 * iOS 6's page for one app: Notification Center, and how many of its
 * notifications to show there; Alert Style, in Apple's three pictures of a
 * phone -- None, Banners, Alerts -- with Apple's note under them; Badge App
 * Icon; Sounds; and View in Lock Screen. The words are Preferences' own
 * (WYWAAppDetail~iphone.strings), the pictures its own (none, banner and
 * alert, 52x86pt), and the layout a capture of the page on an iPhone 5
 * (Vodafone's guide to iOS 6; see refrence/web screenshots/notification
 * center/SOURCES.md). The chosen style's name stands in a blue lozenge, as
 * on the capture; its exact blue and size are judgements.
 *
 * Clock's page stops after Show: the simulator lists an alarm that has gone
 * off, but its alert and its tone are the ringer's (js/alarms.js), not
 * Settings' to change.
 */

import { appName } from '../../js/apps.js';
import { ALERT_STYLES, SHOW_COUNTS, isOwn, setSetting, settingsFor, toneFor } from '../../js/notifications.js';
import { createSwitch } from './switch.js';
import { cellHtml, deselect, escapeHtml, onTap, tablePage } from './table.js';

/* Apple's own words. */
const STYLE_NAMES = { none: 'None', banner: 'Banners', alert: 'Alerts' };
const STYLE_NOTE = 'Alerts require an action before proceeding.\nBanners appear at the top of the screen and go away automatically.';
const LOCK_NOTE = 'Show alerts in the lock screen.';
const showLabel = (count) => (count === 1 ? '1 Recent Item' : `${count} Recent Items`);

const switchRowHtml = (id, label) =>
  `<li class="settings-cell settings-cell--text settings-cell--switch" data-switch="${id}">` +
    `<span class="settings-cell__label">${escapeHtml(label)}</span></li>`;

/* Show: how many of the app's notifications Notification Center lists. */
function showPage(nav, app) {
  const el = tablePage(
    '<ul class="settings-group" role="radiogroup" aria-label="Show">' +
      SHOW_COUNTS.map((count) =>
        `<li class="settings-cell settings-cell--text settings-cell--check" data-row="${count}" role="radio" tabindex="0">` +
          `<span class="settings-cell__label">${showLabel(count)}</span>` +
          '<img class="settings-cell__check" src="images/uikit/check.png" alt="" draggable="false">' +
        '</li>').join('') +
    '</ul>');
  const update = () => {
    const { show } = settingsFor(app);
    el.querySelectorAll('.settings-cell--check').forEach((row) => {
      const on = Number(row.dataset.row) === show;
      row.classList.toggle('is-checked', on);
      row.setAttribute('aria-checked', String(on));
    });
  };
  onTap(el, (row) => {
    setSetting(app, 'show', Number(row.dataset.row));
    update();
  }, { selector: '.settings-cell--check' });
  update();
  return { el, title: 'Show' };
}

export function notificationAppPage(nav, app) {
  const own = isOwn(app);
  const hasTone = Boolean(toneFor(app)) || !settingsFor(app).sound;
  const el = tablePage(
    '<ul class="settings-group">' +
      switchRowHtml('inCenter', 'Notification Center') +
      cellHtml({ id: 'show', label: 'Show', value: '' }) +
    '</ul>' +
    (own ? '' :
      '<h2 class="settings-header">Alert Style</h2>' +
      '<div class="settings-group settings-styles" role="radiogroup" aria-label="Alert Style">' +
        ALERT_STYLES.map((style) =>
          `<button class="settings-style" type="button" data-style="${style}" role="radio">` +
            `<img class="settings-style__phone" src="images/settings/alert-style-${style}.png" alt="" draggable="false">` +
            `<span class="settings-style__name">${STYLE_NAMES[style]}</span>` +
          '</button>').join('') +
      '</div>' +
      `<p class="settings-footer settings-footer--lines">${escapeHtml(STYLE_NOTE)}</p>` +
      '<ul class="settings-group">' +
        switchRowHtml('badge', 'Badge App Icon') +
        (hasTone ? switchRowHtml('sound', 'Sounds') : '') +
      '</ul>' +
      `<ul class="settings-group">${switchRowHtml('lock', 'View in Lock Screen')}</ul>` +
      `<p class="settings-footer">${escapeHtml(LOCK_NOTE)}</p>`),
    'settings-page--notification-app');

  const settings = settingsFor(app);
  el.querySelectorAll('[data-switch]').forEach((row) => {
    const key = row.dataset.switch;
    const control = createSwitch({
      on: settings[key],
      label: row.textContent,
      onChange: (on) => setSetting(app, key, on),
    });
    row.appendChild(control.el);
  });

  const update = () => {
    const now = settingsFor(app);
    el.querySelector('[data-row="show"] .settings-cell__value').textContent = showLabel(now.show);
    el.querySelectorAll('.settings-style').forEach((button) => {
      const on = button.dataset.style === now.style;
      button.classList.toggle('is-chosen', on);
      button.setAttribute('aria-checked', String(on));
    });
  };

  onTap(el, () => {
    nav.push(showPage(nav, app));
    return true;
  }, { selector: '[data-row="show"]' });

  onTap(el, (button) => {
    setSetting(app, 'style', button.dataset.style);
    update();
  }, { selector: '.settings-style', hold: 0 });

  update();
  return {
    el,
    title: appName(app),
    backTitle: appName(app),
    willAppear: () => {
      deselect(el);
      update();
    },
  };
}
