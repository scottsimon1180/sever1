/* Notifications.
 *
 * iOS 6's page (Preferences' BulletinBoardController; its words are in
 * WYWAAppDetail~iphone.strings): Apple's line about swiping down, Do Not
 * Disturb, Sort Apps -- Manually or By Time -- and the apps, those In
 * Notification Center and those Not, each with what it does under its name
 * ("Badges, Sounds, Banners"). Edit, in the bar, puts a grip on every app:
 * dragged, it changes the order they stand in Notification Center when
 * sorted by hand, and carried across the heading it moves an app into
 * Notification Center or out of it. Laid out to captures of the page on an
 * iPhone 5 (Vodafone's guide to iOS 6: refrence/web screenshots/
 * notification center/SOURCES.md), which are small: good to a point or two.
 *
 * Not here: the widgets. iOS 6 listed "Weather Widget" and "Stock Widget"
 * among the apps, to be reordered or taken out; here they stand first,
 * always.
 *
 * Last, the simulator's own: Samples, which sends a notification as an app
 * would, the apps that sent them on the phone being one screen or none
 * here.
 *
 * Everything is the bulletin board's (js/notifications.js), which
 * SpringBoard reads at once.
 */

import { appName } from '../../js/apps.js';
import {
  appOrder, onNotificationsChange, setAppOrder, setSetting, setSortMode, settingsFor, sortMode, summary,
} from '../../js/notifications.js';
import { dndPage } from './dnd-page.js';
import { notificationAppPage } from './notification-app-page.js';
import { samplesPage } from './samples-page.js';
import { cellHtml, deselect, escapeHtml, onTap, tablePage } from './table.js';
import { appIconHtml } from './app-icon.js';

/* Apple's own words. */
const NOTE = 'Swipe down from the top of the screen to view Notification Center.';
const SORTS = [['manual', 'Manually'], ['time', 'By Time']];

const appRowHtml = (id) => {
  const name = escapeHtml(appName(id));
  const what = escapeHtml(summary(id));
  return `<li class="settings-cell settings-cell--app" data-row="${id}" role="button" tabindex="0">` +
    appIconHtml(id) +
    '<span class="settings-cell__label">' +
      `<span class="settings-cell__name">${name}</span>` +
      (what ? `<span class="settings-cell__sub">${what}</span>` : '') +
    '</span>' +
    '<span class="settings-cell__chevron" aria-hidden="true"></span>' +
    `<span class="settings-cell__grip" role="button" aria-label="Move ${name}"></span>` +
  '</li>';
};

export function notificationsPage(nav) {
  const el = tablePage(
    `<p class="settings-footer settings-footer--head">${escapeHtml(NOTE)}</p>` +
    '<ul class="settings-group" data-part="dnd">' +
      cellHtml({ id: 'dnd', label: 'Do Not Disturb', icon: 'images/settings/dnd.png' }) +
    '</ul>' +
    '<h2 class="settings-header">Sort Apps:</h2>' +
    '<ul class="settings-group" data-part="sort" role="radiogroup" aria-label="Sort Apps">' +
      SORTS.map(([id, label]) =>
        `<li class="settings-cell settings-cell--text settings-cell--check" data-sort="${id}" role="radio" tabindex="0">` +
          `<span class="settings-cell__label">${label}</span>` +
          '<img class="settings-cell__check" src="images/uikit/check.png" alt="" draggable="false">' +
        '</li>').join('') +
    '</ul>' +
    '<h2 class="settings-header">In Notification Center</h2>' +
    '<ul class="settings-group settings-group--apps" data-part="in"></ul>' +
    '<h2 class="settings-header">Not In Notification Center</h2>' +
    '<ul class="settings-group settings-group--apps" data-part="out"></ul>' +
    '<ul class="settings-group" data-part="samples">' +
      cellHtml({ id: 'samples', label: 'Samples' }) +
    '</ul>',
    'settings-page--notifications');

  const groups = { in: el.querySelector('[data-part="in"]'), out: el.querySelector('[data-part="out"]') };
  let editing = false;
  let drag = null;

  const draw = () => {
    if (drag) return;
    const mode = sortMode();
    el.querySelectorAll('[data-sort]').forEach((row) => {
      const on = row.dataset.sort === mode;
      row.classList.toggle('is-checked', on);
      row.setAttribute('aria-checked', String(on));
    });
    const order = appOrder();
    const inside = order.filter((id) => settingsFor(id).inCenter);
    const outside = order.filter((id) => !settingsFor(id).inCenter);
    const empty = '<li class="settings-cell settings-cell--text settings-cell--empty"><span class="settings-cell__label">Empty</span></li>';
    groups.in.innerHTML = inside.map(appRowHtml).join('') || empty;
    groups.out.innerHTML = outside.map(appRowHtml).join('') || empty;
  };

  const setEditing = (on) => {
    editing = on;
    el.classList.toggle('is-editing', on);
    nav.setRight(page, { label: on ? 'Done' : 'Edit', done: on });
  };

  onTap(el, (row) => {
    if (row.dataset.sort) {
      setSortMode(row.dataset.sort);
      return false;
    }
    if (editing) return false;
    const id = row.dataset.row;
    if (id === 'dnd') nav.push(dndPage(nav));
    else if (id === 'samples') nav.push(samplesPage(nav));
    else if (id) nav.push(notificationAppPage(nav, id));
    else return false;
    return true;
  }, { selector: '.settings-cell[data-row], .settings-cell[data-sort]' });

  /* A grip, dragged: its row goes with the finger, the others making room
     as it passes them, in either group. Let go, the order is as it stands
     and the row is in whichever group it was left in. */
  el.addEventListener('pointerdown', (event) => {
    const grip = editing && !drag && event.target instanceof Element ? event.target.closest('.settings-cell__grip') : null;
    if (!grip) return;
    event.preventDefault();
    event.stopPropagation();
    const row = grip.closest('.settings-cell');
    try {
      grip.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    drag = { id: event.pointerId, row, y0: event.clientY, top: row.getBoundingClientRect().top };
    row.classList.add('is-lifted');
  }, true);

  el.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const { row } = drag;
    /* Where the row would stand: before the first row whose middle the
       finger is above, group by group. */
    const y = event.clientY;
    let placed = false;
    for (const group of [groups.in, groups.out]) {
      const rows = [...group.children].filter((other) => other !== row);
      const box = group.getBoundingClientRect();
      if (y > box.bottom + 20 && group === groups.in) continue;
      const before = rows.find((other) => {
        const b = other.getBoundingClientRect();
        return y < b.top + b.height / 2;
      });
      group.querySelectorAll('.settings-cell--empty').forEach((gone) => gone.remove());
      if (before) group.insertBefore(row, before);
      else group.appendChild(row);
      placed = true;
      break;
    }
    if (!placed) groups.out.appendChild(row);
    /* The row rides with the finger over where it now stands. */
    row.style.transform = '';
    const rest = row.getBoundingClientRect().top;
    row.style.transform = `translate3d(0, ${drag.top + (y - drag.y0) - rest}px, 0)`;
  });

  const drop = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const { row } = drag;
    drag = null;
    row.classList.remove('is-lifted');
    row.style.transform = '';
    const ids = (group) => [...group.children].map((other) => other.dataset.row).filter(Boolean);
    const inside = ids(groups.in);
    const outside = ids(groups.out);
    inside.forEach((id) => setSetting(id, 'inCenter', true));
    outside.forEach((id) => setSetting(id, 'inCenter', false));
    setAppOrder([...inside, ...outside]);
    draw();
  };
  el.addEventListener('pointerup', drop);
  el.addEventListener('pointercancel', drop);

  const stop = onNotificationsChange((what) => { if (what === 'settings') draw(); });

  const page = {
    el,
    title: 'Notifications',
    right: { label: 'Edit', onTap: () => setEditing(!editing) },
    willAppear: () => {
      deselect(el);
      draw();
    },
    destroy: stop,
  };
  draw();
  return page;
}
