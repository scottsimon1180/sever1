/* Notifications > Do Not Disturb.
 *
 * iOS 6's page, keeping what does something here: Scheduled, and the hours
 * it runs From and To, which open UIDatePicker's time wheels as Set Date &
 * Time does. Allow Calls From and Repeated Calls are not listed: there is
 * no phone to call. The switch itself is on Settings' main page, as on the
 * phone. The words are Preferences' own (WYWAAppDetail~iphone.strings); no
 * capture of this page was found, and its layout follows Date & Time's.
 *
 * iOS 6's Do Not Disturb silenced only a phone that was locked, and so does
 * this (js/notifications.js, silenced()): what arrives then makes no sound
 * and is not put on the lock screen, and waits in Notification Center. Its
 * moon is not drawn: it stood in the status bar, which is iOS's own.
 */

import { uses24Hour } from '../../js/clock.js';
import { dnd, setDnd, timeOfDay } from '../../js/notifications.js';
import { createPicker } from './picker.js';
import { createSwitch } from './switch.js';
import { deselect, escapeHtml, onTap, tablePage } from './table.js';

/* Apple's own words, less the calls. */
const NOTE = 'When Do Not Disturb is enabled alerts that arrive while locked will be silenced.';
const SCHEDULED_NOTE = 'Notifications will be silenced during the specified time while locked.';

const at = (minutes) => new Date(2012, 0, 1, Math.floor(minutes / 60), minutes % 60);
const range = (from, to, label = String) => Array.from({ length: to - from + 1 }, (_, i) => label(from + i));

/* The time wheels, as Set Date & Time has them (date-time-page.js, where
   their widths are accounted for). */
function columnsFor(h24, values) {
  const minutes = { items: range(0, 59, (m) => String(m).padStart(2, '0')), width: 48, align: 'left', pad: 8.5, loop: true, value: values[1] };
  if (h24) {
    return [{ items: range(0, 23), width: 64, align: 'right', pad: 13.5, loop: true, value: values[0] }, { ...minutes, width: 64 }];
  }
  return [
    { items: range(1, 12), width: 58, align: 'right', pad: 13.5, loop: true, value: values[0] },
    minutes,
    { items: ['AM', 'PM'], width: 64, align: 'left', pad: 13, small: true, value: values[2] },
  ];
}

function valuesFor(h24, minutes) {
  const hours = Math.floor(minutes / 60);
  if (h24) return [hours, minutes % 60];
  return [(hours % 12 || 12) - 1, minutes % 60, hours < 12 ? 0 : 1];
}

/* From and To, and the wheels for whichever is chosen. */
function hoursPage() {
  const el = document.createElement('section');
  el.className = 'settings-page settings-page--set-time';
  el.innerHTML =
    '<div class="settings-set-time">' +
      '<ul class="settings-group">' +
        '<li class="settings-cell settings-cell--pick is-selected" data-mode="from" role="button" tabindex="0"><span class="settings-cell__label"></span></li>' +
        '<li class="settings-cell settings-cell--pick" data-mode="to" role="button" tabindex="0"><span class="settings-cell__label"></span></li>' +
      '</ul>' +
    '</div>';
  const h24 = uses24Hour();
  let mode = 'from';
  let values = valuesFor(h24, dnd()[mode]);

  const label = () => {
    const now = dnd();
    el.querySelector('[data-mode="from"] .settings-cell__label').textContent = `From  ${timeOfDay(at(now.from), h24)}`;
    el.querySelector('[data-mode="to"] .settings-cell__label').textContent = `To  ${timeOfDay(at(now.to), h24)}`;
  };

  const picker = createPicker({
    columns: columnsFor(h24, values),
    onChange: (column, value) => {
      values[column] = value;
      const hours = h24 ? values[0] : ((values[0] + 1) % 12) + (values[2] === 1 ? 12 : 0);
      setDnd({ [mode]: hours * 60 + values[1] });
      label();
    },
  });
  el.appendChild(picker.el);

  onTap(el.querySelector('.settings-group'), (row) => {
    if (row.dataset.mode === mode) return false;
    el.querySelectorAll('.is-selected').forEach((other) => other.classList.remove('is-selected'));
    row.classList.add('is-selected');
    mode = row.dataset.mode;
    values = valuesFor(h24, dnd()[mode]);
    picker.setColumns(columnsFor(h24, values));
    return false;
  }, { selector: '.settings-cell--pick', hold: 0 });

  label();
  return { el, title: 'Quiet Hours' };
}

export function dndPage(nav) {
  const el = tablePage(
    `<p class="settings-footer settings-footer--head">${escapeHtml(NOTE)}</p>` +
    '<ul class="settings-group">' +
      '<li class="settings-cell settings-cell--text settings-cell--switch" data-switch="scheduled">' +
        '<span class="settings-cell__label">Scheduled</span></li>' +
      '<li class="settings-cell settings-cell--text settings-cell--value settings-cell--hours" data-row="hours" role="button" tabindex="0">' +
        '<span class="settings-cell__label">From<br>To</span>' +
        '<span class="settings-cell__value"></span>' +
        '<span class="settings-cell__chevron" aria-hidden="true"></span>' +
      '</li>' +
    '</ul>' +
    `<p class="settings-footer">${escapeHtml(SCHEDULED_NOTE)}</p>`,
    'settings-page--dnd');

  const hours = el.querySelector('[data-row="hours"]');
  const update = () => {
    const now = dnd();
    const h24 = uses24Hour();
    hours.hidden = !now.scheduled;
    hours.querySelector('.settings-cell__value').innerHTML =
      `${escapeHtml(timeOfDay(at(now.from), h24))}<br>${escapeHtml(timeOfDay(at(now.to), h24))}`;
  };

  const scheduled = createSwitch({
    on: dnd().scheduled,
    label: 'Scheduled',
    onChange: (on) => {
      setDnd({ scheduled: on });
      update();
    },
  });
  el.querySelector('[data-switch="scheduled"]').appendChild(scheduled.el);

  onTap(el, () => {
    nav.push(hoursPage());
    return true;
  }, { selector: '[data-row="hours"]' });

  update();
  return {
    el,
    title: 'Do Not Disturb',
    willAppear: () => {
      deselect(el);
      update();
    },
  };
}
