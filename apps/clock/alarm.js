/* Alarm: the alarms, earliest first, each with its switch.
 *
 * As on the capture of three (alarm-list-320x568.jpg): the time large with
 * AM or PM small beside it, the days it repeats on, if any, and its label
 * in grey under that; ON or OFF at the row's other end. With none, "No
 * Alarms" on the stripes and no Edit button.
 *
 * + raises Add Alarm. Edit puts a red disc on each row to delete it, and
 * makes a tap on a row open it in Edit Alarm (alarm-edit.js).
 */

import { repeatSummary, repeats } from '../../js/alarm-time.js';
import { uses24Hour } from '../../js/clock.js';
import { alarms, deleteAlarm, setAlarmOn } from '../../js/clock-store.js';
import { editAlarm } from './alarm-edit.js';
import { NavStack } from './chrome.js';
import { alarmParts } from './format.js';
import { createSwitch } from './switch.js';
import { EditableList } from './table.js';
import { escapeHtml, onTap } from './taps.js';

export class AlarmTab {
  /* app: { root, modals, busy(on) } */
  constructor(el, app) {
    this.el = el;
    this.app = app;
    this.editing = false;

    this.nav = new NavStack(el, { busy: app.busy });
    this.page = document.createElement('div');
    this.page.className = 'clock-alarms';
    this.page.innerHTML =
      '<p class="clock-empty t t--bold" hidden>No Alarms</p>' +
      '<div class="clock-scroll"><ul class="clock-list"></ul><div class="clock-list__shadow"></div></div>';
    this.list = this.page.querySelector('.clock-list');
    this.empty = this.page.querySelector('.clock-empty');
    this.nav.setRoot(this.barFor());

    this.table = new EditableList(this.list, {
      row: '.clock-arow',
      busy: app.busy,
      onDelete: (row) => deleteAlarm(Number(row.dataset.id)),
    });
    onTap(this.list, (button) => {
      this.table.offer(button.closest('.clock-arow'));
    }, { selector: '.clock-remove', hold: 0 });
    onTap(this.list, (button) => {
      this.table.remove(button.closest('.clock-arow'));
    }, { selector: '.clock-delete', hold: 0 });
    /* In Edit a row opens its alarm; out of it a row is not a button. */
    onTap(this.list, (row) => {
      editAlarm(this.app, Number(row.dataset.id));
    }, {
      selector: '.clock-arow',
      accept: (row, event) => this.editing && !event.target.closest('.clock-remove, .clock-delete'),
    });

    this.render();
  }

  barFor() {
    const any = alarms().length > 0;
    return {
      title: 'Alarm',
      el: this.page,
      left: !any ? null : this.editing
        ? { label: 'Done', kind: 'done', onTap: () => this.setEditing(false) }
        : { label: 'Edit', kind: 'plain', onTap: () => this.setEditing(true) },
      right: {
        label: 'Add',
        kind: 'add',
        onTap: () => {
          if (this.editing) this.setEditing(false);
          editAlarm(this.app);
        },
      },
    };
  }

  setEditing(on) {
    this.editing = on && alarms().length > 0;
    this.table.setEditing(this.editing);
    this.nav.update(this.barFor());
  }

  render() {
    const list = alarms();
    const h24 = uses24Hour();
    if (!list.length) this.editing = false;
    this.list.replaceChildren();
    list.forEach((alarm) => {
      const row = document.createElement('li');
      row.className = `clock-arow${repeats(alarm.days) ? ' clock-arow--repeats' : ''}${alarm.on ? '' : ' is-off'}`;
      row.dataset.id = String(alarm.id);
      const parts = alarmParts(alarm.hour, alarm.minute, h24);
      row.innerHTML =
        '<button class="clock-remove" type="button" aria-label="Delete alarm"></button>' +
        '<span class="clock-arow__what">' +
          `<span class="clock-arow__time"><span class="clock-arow__digits t t--helv">${parts.time}</span>` +
            `<span class="clock-arow__suffix t">${parts.suffix}</span></span>` +
          (repeats(alarm.days)
            ? `<span class="clock-arow__days t t--bold">${escapeHtml(repeatSummary(alarm.days))}</span>` : '') +
          `<span class="clock-arow__label t t--bold">${escapeHtml(alarm.label)}</span>` +
        '</span>' +
        '<span class="clock-arow__switch"></span>' +
        '<span class="clock-arow__chevron" aria-hidden="true"></span>' +
        '<button class="clock-delete" type="button"><span class="t t--bold">Delete</span></button>';
      const toggle = createSwitch({
        on: alarm.on,
        label: `${parts.time} ${parts.suffix} alarm`.replace(/\s+/g, ' '),
        onChange: (on) => setAlarmOn(alarm.id, on),
      });
      row.querySelector('.clock-arow__switch').appendChild(toggle.el);
      this.list.appendChild(row);
    });
    this.empty.hidden = list.length > 0;
    this.page.classList.toggle('is-empty', !list.length);
    this.table.setEditing(this.editing);
    this.nav.update(this.barFor());
  }

  /* An alarm's switch was thrown: the row is right already, and drawing the
     list again would cut the switch's slide short. */
  storeChanged(what) {
    if (what !== 'alarms') return;
    const list = alarms();
    const rows = [...this.list.querySelectorAll('.clock-arow')];
    const same = rows.length === list.length && list.every((alarm, i) => {
      const row = rows[i];
      const parts = alarmParts(alarm.hour, alarm.minute, uses24Hour());
      return Number(row.dataset.id) === alarm.id &&
        row.querySelector('.clock-arow__digits').textContent === parts.time &&
        row.querySelector('.clock-arow__suffix').textContent === parts.suffix &&
        row.querySelector('.clock-arow__label').textContent === alarm.label &&
        (row.querySelector('.clock-arow__days')?.textContent || 'Never') === repeatSummary(alarm.days) &&
        row.querySelector('.clock-switch').getAttribute('aria-checked') === String(alarm.on);
    });
    if (same) {
      rows.forEach((row, i) => row.classList.toggle('is-off', !list[i].on));
      return;
    }
    /* A switch thrown by the ringer -- an alarm that has gone off and does
       not repeat -- or anything else: draw them again. */
    this.render();
  }

  show() {
    this.nav.layout();
  }

  hide() {
    if (this.editing) this.setEditing(false);
    this.table.withdraw();
  }

  relayout() {
    this.nav.layout();
  }

  destroy() {
    this.table.destroy();
  }
}
