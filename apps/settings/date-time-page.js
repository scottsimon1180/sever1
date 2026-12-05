/* General > Date & Time, and the two pages it opens.
 *
 * Date & Time.plist: 24-Hour Time on a card of its own, then Set
 * Automatically, Time Zone and Set Date & Time (image (7).jpg). With Set
 * Automatically on -- the default -- the phone keeps the real time and
 * zone and the two rows under it go, as in iOS 6; off, they come back.
 *
 * Time Zone is a search bar over a plain list of cities, every zone the
 * browser knows, narrowed as you type from the start of a word, as
 * Spotlight matches. Set Date & Time is a card of two rows -- the date, and
 * the time, selected -- centred over UIDatePicker (image (8).jpg). The
 * selected row says what the picker turns: hours, minutes and AM/PM, or
 * month, day and year. A wheel coming to rest sets the clock.
 *
 * The clock is js/clock.js, which the lock screen and Calendar read too.
 */

import * as clock from '../../js/clock.js';
import { createSwitch } from './switch.js';
import { createPicker } from './picker.js';
import { cellHtml, deselect, escapeHtml, onTap, tablePage } from './table.js';

const switchRowHtml = (id, label) =>
  `<li class="settings-cell settings-cell--text settings-cell--switch" data-switch="${id}">` +
    `<span class="settings-cell__label">${escapeHtml(label)}</span></li>`;

export function dateTimePage(nav) {
  const el = tablePage(
    `<ul class="settings-group">${switchRowHtml('h24', '24-Hour Time')}</ul>` +
    '<ul class="settings-group">' +
      switchRowHtml('auto', 'Set Automatically') +
      cellHtml({ id: 'zone', label: 'Time Zone', value: '' }) +
      cellHtml({ id: 'set', label: 'Set Date & Time' }) +
    '</ul>');

  const h24 = createSwitch({ on: clock.uses24Hour(), label: '24-Hour Time', onChange: clock.set24Hour });
  el.querySelector('[data-switch="h24"]').appendChild(h24.el);
  const auto = createSwitch({ on: clock.isAutomatic(), label: 'Set Automatically', onChange: clock.setAutomatic });
  el.querySelector('[data-switch="auto"]').appendChild(auto.el);

  const zoneRow = el.querySelector('[data-row="zone"]');
  const setRow = el.querySelector('[data-row="set"]');
  const update = () => {
    zoneRow.querySelector('.settings-cell__value').textContent = clock.cityOf(clock.timeZone());
    zoneRow.hidden = clock.isAutomatic();
    setRow.hidden = clock.isAutomatic();
  };
  update();
  const unsubscribe = clock.onClockChange(update);

  onTap(el, (row) => {
    nav.push(row.dataset.row === 'zone' ? timeZonePage(nav) : setDateTimePage(nav));
    return true;
  }, { selector: '.settings-cell[data-row]' });

  return {
    el,
    title: 'Date & Time',
    willAppear: () => {
      deselect(el);
      update();
    },
    destroy: unsubscribe,
  };
}

/* Time Zone ------------------------------------------------------------- */

/* A few cities for a browser that cannot list its zones. */
const FALLBACK_ZONES = [
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
  'America/Anchorage', 'Pacific/Honolulu', 'America/Toronto', 'America/Mexico_City',
  'America/Sao_Paulo', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Europe/Madrid',
  'Europe/Rome', 'Europe/Moscow', 'Africa/Cairo', 'Africa/Johannesburg', 'Asia/Dubai',
  'Asia/Kolkata', 'Asia/Shanghai', 'Asia/Hong_Kong', 'Asia/Singapore', 'Asia/Tokyo',
  'Asia/Seoul', 'Australia/Sydney', 'Pacific/Auckland',
];

const CONTINENTS = /^(Africa|America|Antarctica|Asia|Atlantic|Australia|Europe|Indian|Pacific)\//;

function cities() {
  let zones = [];
  try {
    zones = Intl.supportedValuesOf('timeZone');
  } catch {
    zones = [];
  }
  if (!zones.length) zones = FALLBACK_ZONES;
  const current = clock.timeZone();
  if (!zones.includes(current)) zones = [...zones, current];
  return zones
    .filter((zone) => CONTINENTS.test(zone) || zone === current)
    .map((zone) => ({ zone, city: clock.cityOf(zone) }))
    .sort((a, b) => a.city.localeCompare(b.city));
}

/* From the start of any word: "yor" finds New York, "ork" finds nothing. */
const matches = (city, query) =>
  !query || city.toLowerCase().split(/[\s-]+/).some((word) => word.startsWith(query)) ||
  city.toLowerCase().startsWith(query);

function timeZonePage(nav) {
  const all = cities();
  const el = document.createElement('section');
  el.className = 'settings-page settings-page--plain';
  el.innerHTML =
    '<div class="settings-search">' +
      '<div class="search-field">' +
        '<svg class="search-field__glass" viewBox="0 0 18.9 18.9" aria-hidden="true">' +
          '<path d="M 0 7.1 A 7.1 7.1 0 1 1 14.2 7.1 A 7.1 7.1 0 1 1 0 7.1 Z M 2.39 7.1 A 4.71 4.71 0 1 0 11.81 7.1 ' +
          'A 4.71 4.71 0 1 0 2.39 7.1 Z M 11.86 10.79 L 15.82 15.44 A 1.22 1.22 0 0 1 13.96 17.03 L 10 12.38 Z"/>' +
        '</svg>' +
        '<input class="search-field__input" type="search" inputmode="none" aria-label="Search time zones" ' +
          'autocomplete="off" autocorrect="off" autocapitalize="words" spellcheck="false" enterkeyhint="search">' +
        '<button class="search-field__clear" type="button" aria-label="Clear search" hidden>&#10005;</button>' +
      '</div>' +
    '</div>' +
    '<ul class="settings-list"></ul>';
  const input = el.querySelector('.search-field__input');
  const clearButton = el.querySelector('.search-field__clear');
  const list = el.querySelector('.settings-list');

  const show = () => {
    const query = input.value.trim().toLowerCase();
    clearButton.hidden = !input.value;
    list.innerHTML = all
      .filter(({ city }) => matches(city, query))
      .map(({ zone, city }) =>
        `<li class="settings-list__row" data-zone="${escapeHtml(zone)}" role="button" tabindex="0">${escapeHtml(city)}</li>`)
      .join('');
  };
  show();
  input.addEventListener('input', show);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') input.blur();
  });
  clearButton.addEventListener('pointerdown', (event) => event.preventDefault());
  onTap(clearButton, () => {
    input.value = '';
    show();
    input.focus();
  }, { hold: 0 });

  onTap(list, (row) => {
    clock.setTimeZone(row.dataset.zone);
    input.blur();
    nav.pop();
    return true;
  }, { selector: '.settings-list__row' });

  return { el, title: 'Time Zone', destroy: () => input.blur() };
}

/* Set Date & Time ------------------------------------------------------- */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
/* The years the wheel goes through. 1970 is as early as iOS would go. */
const FIRST_YEAR = 1970;
const LAST_YEAR = 2037;

const range = (from, to, label = String) => Array.from({ length: to - from + 1 }, (_, i) => label(from + i));
const daysIn = (year, month) => new Date(year, month + 1, 0).getDate();
const clampYear = (year) => Math.min(LAST_YEAR, Math.max(FIRST_YEAR, year));

/* Widths and insets in points. Time's were measured off image (8).jpg:
   drums of 58, 48 and 64pt, the hour set 13.5pt in from its drum's right
   edge, the minutes 8.5pt and AM/PM 13pt from their left. The 24-hour pair
   and the date's three drums have no capture; their widths are judgements,
   the date's box spanning all but 10pt either side of a 320pt screen and
   its month drum wide enough for "September", 125.8pt of 24pt bold. */
function columnsFor(mode, h24, values, disabledDay) {
  if (mode === 'date') {
    return [
      { items: MONTHS, width: 152, align: 'left', pad: 13, loop: true, value: values[0] },
      { items: range(1, 31), width: 52, align: 'right', pad: 13.5, loop: true, value: values[1], disabled: disabledDay },
      { items: range(FIRST_YEAR, LAST_YEAR), width: 92, align: 'left', pad: 13, value: values[2] },
    ];
  }
  const minutes = { items: range(0, 59, (m) => String(m).padStart(2, '0')), width: 48, align: 'left', pad: 8.5, loop: true, value: values[1] };
  if (h24) {
    return [
      { items: range(0, 23), width: 64, align: 'right', pad: 13.5, loop: true, value: values[0] },
      { ...minutes, width: 64 },
    ];
  }
  return [
    { items: range(1, 12), width: 58, align: 'right', pad: 13.5, loop: true, value: values[0] },
    minutes,
    { items: ['AM', 'PM'], width: 64, align: 'left', pad: 13, small: true, value: values[2] },
  ];
}

/* Each wheel's row for the time `date` shows. */
function valuesFor(mode, h24, date) {
  if (mode === 'date') {
    return [date.getMonth(), date.getDate() - 1, clampYear(date.getFullYear()) - FIRST_YEAR];
  }
  const hours = date.getHours();
  if (h24) return [hours, date.getMinutes()];
  return [(hours % 12 || 12) - 1, date.getMinutes(), hours < 12 ? 0 : 1];
}

function setDateTimePage(nav) {
  const el = document.createElement('section');
  el.className = 'settings-page settings-page--set-time';
  el.innerHTML =
    '<div class="settings-set-time">' +
      '<ul class="settings-group">' +
        '<li class="settings-cell settings-cell--pick" data-mode="date" role="button" tabindex="0"><span class="settings-cell__label"></span></li>' +
        '<li class="settings-cell settings-cell--pick is-selected" data-mode="time" role="button" tabindex="0"><span class="settings-cell__label"></span></li>' +
      '</ul>' +
    '</div>';
  const dateLabel = el.querySelector('[data-mode="date"] .settings-cell__label');
  const timeLabel = el.querySelector('[data-mode="time"] .settings-cell__label');

  let mode = 'time';
  const h24 = clock.uses24Hour();
  let values = valuesFor(mode, h24, clock.now());

  /* In the date picker, the days a month does not have are grey. */
  const disabledDay = (i) => i + 1 > daysIn(FIRST_YEAR + values[2], values[0]);

  const label = () => {
    const now = clock.now();
    dateLabel.textContent = clock.formatLongDate(now);
    timeLabel.textContent = clock.formatTimeOfDay(now, h24);
  };

  /* A wheel came to rest: the clock takes the new time. */
  const onChange = (column, value) => {
    values[column] = value;
    const now = clock.now();
    let wall;
    if (mode === 'date') {
      const year = FIRST_YEAR + values[2];
      const month = values[0];
      const last = daysIn(year, month);
      const day = Math.min(values[1] + 1, last);
      wall = new Date(year, month, day, now.getHours(), now.getMinutes(), now.getSeconds());
      picker.refresh();
      if (values[1] + 1 > last) {
        values[1] = last - 1;
        picker.setValues(values, { animate: true });
      }
    } else {
      const hours = h24 ? values[0] : ((values[0] + 1) % 12) + (values[2] === 1 ? 12 : 0);
      wall = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, values[1], 0);
    }
    clock.setWallTime(wall);
  };

  const picker = createPicker({ columns: columnsFor(mode, h24, values, disabledDay), onChange });
  el.appendChild(picker.el);

  /* A tap on the other row selects it, and the picker turns that instead. */
  onTap(el.querySelector('.settings-group'), (row) => {
    if (row.dataset.mode === mode) return false;
    el.querySelectorAll('.is-selected').forEach((other) => other.classList.remove('is-selected'));
    row.classList.add('is-selected');
    mode = row.dataset.mode;
    values = valuesFor(mode, h24, clock.now());
    picker.setColumns(columnsFor(mode, h24, values, disabledDay));
    return false;
  }, { selector: '.settings-cell--pick', hold: 0 });

  /* The clock runs on while the page is open: on each minute the rows, and
     any wheel no finger has hold of, follow it. */
  let tick = 0;
  const follow = () => {
    label();
    if (!picker.busy) {
      values = valuesFor(mode, h24, clock.now());
      picker.setValues(values);
    }
    const now = clock.now();
    window.clearTimeout(tick);
    tick = window.setTimeout(follow, 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 20);
  };
  label();
  follow();
  const unsubscribe = clock.onClockChange(label);

  return {
    el,
    title: 'Date & Time',
    destroy: () => {
      window.clearTimeout(tick);
      unsubscribe();
      picker.destroy();
    },
  };
}
