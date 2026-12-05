/* Add Alarm and Edit Alarm: the screen that rises over Clock to set one.
 *
 * As on the captures (alarm-add-24h, alarm-edit-24h, alarm-add-ampm): Cancel
 * and Save on the bar; a card of four rows -- Repeat, Sound, Snooze with
 * its switch, Label -- on UIKit's pinstriped ground; and the time on a
 * UIDatePicker's drums along the bottom. Repeat, Sound and Label each push
 * a page of their own, with Back on the bar.
 *
 * Nothing is kept until Save. An alarm saved is an alarm switched on.
 */

import { everyDay, repeatSummary } from '../../js/alarm-time.js';
import { now, uses24Hour } from '../../js/clock.js';
import { getAlarm, saveAlarm } from '../../js/clock-store.js';
import { DEFAULT_TONE, toneName } from '../../js/tones.js';
import { NavStack, present } from './chrome.js';
import { createPicker } from './picker.js';
import { soundList } from './sounds.js';
import { createSwitch } from './switch.js';
import { escapeHtml, onTap } from './taps.js';

const range = (from, to, text = String) => Array.from({ length: to - from + 1 }, (_, i) => text(from + i));
const MINUTES = range(0, 59, (m) => String(m).padStart(2, '0'));

/* The drums, as the captures have them: hours 58pt and minutes 48pt, and
   AM/PM 64pt beside them on a twelve-hour clock. */
function columnsFor(h24, hour, minute) {
  const minutes = { items: MINUTES, width: 48, align: 'left', pad: 8.5, loop: true, value: minute };
  if (h24) {
    return [{ items: range(0, 23), width: 58, align: 'right', pad: 13.5, loop: true, value: hour }, minutes];
  }
  return [
    { items: range(1, 12), width: 58, align: 'right', pad: 13.5, loop: true, value: (hour + 11) % 12 },
    minutes,
    { items: ['AM', 'PM'], width: 64, align: 'left', pad: 13, small: true, value: hour < 12 ? 0 : 1 },
  ];
}

/* The first day a week shows, Sunday as on a phone set for the United
   States; then the other six in order. */
const WEEK = [0, 1, 2, 3, 4, 5, 6];

/* Raise the editor for the alarm `id`, or for a new one. `app` is Clock's:
   { modals, busy(on) }. */
export async function editAlarm(app, id = null) {
  const old = id === null ? null : getAlarm(id);
  const at = now();
  const draft = old || {
    hour: at.getHours(), minute: at.getMinutes(), days: Array(7).fill(false),
    sound: DEFAULT_TONE, snooze: true, label: 'Alarm',
  };
  const h24 = uses24Hour();

  const el = document.createElement('div');
  el.className = 'clock-editor';
  const nav = new NavStack(el, { busy: app.busy });

  const root = document.createElement('div');
  root.className = 'clock-editor__root';
  root.innerHTML =
    '<div class="clock-grouped clock-grouped--fixed"><div class="clock-grouped__content">' +
      '<ul class="clock-group">' +
        '<li class="clock-cell" role="button" tabindex="0" data-row="repeat">' +
          '<span class="clock-cell__label t t--bold">Repeat</span>' +
          '<span class="clock-cell__value t"></span><span class="clock-cell__chevron"></span></li>' +
        '<li class="clock-cell" role="button" tabindex="0" data-row="sound">' +
          '<span class="clock-cell__label t t--bold">Sound</span>' +
          '<span class="clock-cell__value t"></span><span class="clock-cell__chevron"></span></li>' +
        '<li class="clock-cell clock-cell--switch" data-row="snooze">' +
          '<span class="clock-cell__label t t--bold">Snooze</span></li>' +
        '<li class="clock-cell" role="button" tabindex="0" data-row="label">' +
          '<span class="clock-cell__label t t--bold">Label</span>' +
          '<span class="clock-cell__value t"></span><span class="clock-cell__chevron"></span></li>' +
      '</ul>' +
    '</div></div>';
  const value = (name) => root.querySelector(`[data-row="${name}"] .clock-cell__value`);
  const refresh = () => {
    value('repeat').textContent = repeatSummary(draft.days);
    value('sound').textContent = toneName(draft.sound);
    value('label').textContent = draft.label;
    root.querySelectorAll('.clock-cell.is-pressed').forEach((cell) => cell.classList.remove('is-pressed'));
  };

  const toggle = createSwitch({ on: draft.snooze, label: 'Snooze', onChange: (on) => { draft.snooze = on; } });
  root.querySelector('[data-row="snooze"]').appendChild(toggle.el);

  const picker = createPicker({
    columns: columnsFor(h24, draft.hour, draft.minute),
    onChange() {
      const [h, m, half] = picker.values;
      draft.minute = m;
      draft.hour = h24 ? h : ((h + 1) % 12) + (half ? 12 : 0);
    },
  });
  root.appendChild(picker.el);

  /* Once it is up, and once only: a second Save on its way down would be a
     second alarm. */
  let dismiss = null;
  let closing = false;
  const close = () => {
    if (!dismiss || closing) return false;
    closing = true;
    dismiss().then(() => picker.destroy());
    return true;
  };

  nav.setRoot({
    title: old ? 'Edit Alarm' : 'Add Alarm',
    el: root,
    left: { label: 'Cancel', kind: 'plain', onTap: close },
    right: {
      label: 'Save',
      kind: 'done',
      onTap() {
        if (close()) saveAlarm({ ...draft, id: old ? old.id : undefined });
      },
    },
    shown: refresh,
  });
  refresh();

  /* A row that pushes stays blue until its page comes back. */
  onTap(root, (cell) => {
    const which = cell.dataset.row;
    if (which === 'repeat') nav.push(repeatPage(draft));
    else if (which === 'sound') nav.push(soundPage(draft));
    else if (which === 'label') nav.push(labelPage(draft));
    else return false;
    return true;
  }, { selector: '.clock-cell[role="button"]' });

  dismiss = await present(app.modals, el, { busy: app.busy });
  nav.layout();
  picker.refresh();
}

/* Repeat: the seven days, each checked or not. */
function repeatPage(draft) {
  const el = document.createElement('div');
  el.className = 'clock-grouped';
  el.innerHTML =
    '<div class="clock-grouped__content"><ul class="clock-group">' +
      WEEK.map((day) =>
        `<li class="clock-cell" role="button" tabindex="0" data-day="${day}">` +
          `<span class="clock-cell__label t t--bold">${escapeHtml(everyDay(day))}</span>` +
          '<span class="clock-cell__check" aria-hidden="true"></span></li>').join('') +
    '</ul></div>';
  const mark = () => el.querySelectorAll('[data-day]').forEach((cell) => {
    cell.classList.toggle('is-checked', Boolean(draft.days[Number(cell.dataset.day)]));
  });
  mark();
  onTap(el, (cell) => {
    const day = Number(cell.dataset.day);
    draft.days[day] = !draft.days[day];
    mark();
  }, { selector: '.clock-cell' });
  return { title: 'Repeat', back: true, el };
}

/* Sound: the tones, the chosen one checked; a tap plays it. */
function soundPage(draft) {
  const list = soundList({
    selected: draft.sound,
    songs: true,
    onChoose: (sound) => { draft.sound = sound; },
  });
  return { title: 'Sound', back: true, el: list.el, hidden: () => list.quiet() };
}

/* Label: one field, on the simulator's keyboard, its return key Done.
   Empty, the alarm is called Alarm again. */
function labelPage(draft) {
  const el = document.createElement('div');
  el.className = 'clock-grouped clock-grouped--fixed';
  el.innerHTML =
    '<div class="clock-grouped__content"><div class="clock-group clock-field">' +
      '<input class="clock-field__input" type="text" inputmode="none" autocomplete="off" autocapitalize="sentences" ' +
        'enterkeyhint="done" maxlength="120" aria-label="Label">' +
      '<button class="clock-field__clear" type="button" aria-label="Clear"></button>' +
    '</div></div>';
  const input = el.querySelector('.clock-field__input');
  const clear = el.querySelector('.clock-field__clear');
  input.value = draft.label;
  const show = () => { clear.hidden = !input.value; };
  input.addEventListener('input', show);
  show();
  clear.addEventListener('mousedown', (event) => event.preventDefault());
  onTap(clear, () => {
    input.value = '';
    show();
    input.focus({ preventScroll: true });
  }, { hold: 0 });
  const keep = () => { draft.label = input.value.trim() || 'Alarm'; };
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') input.blur();
  });
  return {
    title: 'Label',
    back: true,
    el,
    /* The focus raises the keyboard as the page comes in. */
    shown: () => input.focus({ preventScroll: true }),
    hidden() {
      keep();
      input.blur();
    },
  };
}
