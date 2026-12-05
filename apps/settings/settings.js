/* Settings: iOS 6's grouped tables under a navigation bar.
 *
 * The main page has three rows so far. General and Brightness & Wallpaper
 * are in the one group they share on the device (Settings.plist puts Sounds
 * between them); Notes is in the group of the apps' own settings, below,
 * where the device has it between Mail, Contacts, Calendars and Reminders.
 * General opens its page (general-page.js): About, Date & Time and Reset.
 * Brightness & Wallpaper opens its page (brightness-page.js), which opens
 * the wallpaper picker (wallpaper-pages.js). Notes opens its page
 * (notes-page.js): the font a note is set in. The row icons are Settings'
 * own, unpacked from its iconCache by ImportIOS6Assets.py.
 *
 *   nav.js           the bar, the stack, push and pop
 *   table.js         taps, rows, table pages
 *   slider.js        UISlider
 *   switch.js        UISwitch
 *   picker.js        UIPickerView, as UIDatePicker draws it
 *   action-sheet.js  UIActionSheet
 */

import { watchKeyboard } from '../../js/keyboard.js';
import { Nav } from './nav.js';
import { cellHtml, deselect, onTap, tablePage } from './table.js';
import { brightnessPage } from './brightness-page.js';
import { generalPage } from './general-page.js';
import { notesPage } from './notes-page.js';
import { notificationsPage } from './notifications-page.js';
import { dnd, onNotificationsChange, setDnd } from '../../js/notifications.js';
import { createSwitch } from './switch.js';

const PAGES = {
  notifications: notificationsPage,
  general: generalPage,
  wallpaper: brightnessPage,
  notes: notesPage,
};

/* Each group is a card. */
const GROUPS = [
  /* Do Not Disturb, a switch, and Notifications: the group Settings.plist
     calls NOTIFICATIONS_GROUP_ID, as it stands on the owner's capture
     (refrence1.jpg) over General's. */
  [
    { switch: 'dnd', label: 'Do Not Disturb', icon: 'images/settings/dnd.png' },
    { id: 'notifications', label: 'Notifications', icon: 'images/settings/notifications.png' },
  ],
  [
    { id: 'general', label: 'General', icon: 'images/settings/general.png' },
    { id: 'wallpaper', label: 'Brightness & Wallpaper', icon: 'images/settings/wallpaper.png' },
  ],
  [
    { id: 'notes', label: 'Notes', icon: 'images/settings/notes.png' },
  ],
];

/* A row that is a switch wears its icon and no chevron. */
const rowHtml = (row) => (row.switch
  ? `<li class="settings-cell settings-cell--switch" data-switch="${row.switch}">` +
    `<img class="settings-cell__icon" src="${row.icon}" alt="" draggable="false">` +
    `<span class="settings-cell__label">${row.label}</span></li>`
  : cellHtml(row));

function mainPage(nav) {
  const el = tablePage(GROUPS.map((rows) =>
    `<ul class="settings-group">${rows.map(rowHtml).join('')}</ul>`).join(''));
  /* Do Not Disturb, by hand. Its schedule is under Notifications. */
  const quiet = createSwitch({ on: dnd().on, label: 'Do Not Disturb', onChange: (on) => setDnd({ on }) });
  el.querySelector('[data-switch="dnd"]').appendChild(quiet.el);
  stopDnd = onNotificationsChange((what) => {
    if (what === 'dnd' && quiet.set) quiet.set(dnd().on);
  });
  onTap(el, (row) => {
    const open = PAGES[row.dataset.row];
    if (!open) return false;
    nav.push(open(nav));
    return true;
  }, { selector: '.settings-cell' });
  return { el, title: 'Settings', willAppear: () => deselect(el) };
}

let nav = null;
let stopDnd = null;
let onResize = null;
let unwatch = null;

export default {
  /* iOS 6's status bar over Settings: a ramp from #506a8b to this, flat for
     most of its height, sampled off refrence1.jpg. iOS paints it flat. */
  statusBar: '#3f5b80',

  mount(root, ctx) {
    root.innerHTML = '<header class="settings-bar"></header><div class="settings-pages"></div>';
    nav = new Nav(root, ctx);
    nav.setRoot(mainPage(nav));
    onResize = () => nav && nav.relayout();
    window.addEventListener('resize', onResize);
    /* --kb: how much of a page the keyboard covers (css/general.css ends
       the time zones' list above it). */
    unwatch = watchKeyboard(root);

    /* Hold the zoom until the icons can be drawn, but not for long. */
    const icons = [...root.querySelectorAll('.settings-cell__icon')];
    return Promise.race([
      Promise.all(icons.map((img) => (img.decode ? img.decode().catch(() => {}) : null))),
      new Promise((resolve) => window.setTimeout(resolve, 300)),
    ]);
  },

  /* Back in front, on the page it was left on (js/app-host.js keeps the
     app alive in the background until it is quit). */
  resume() {
    if (nav) nav.resume();
  },

  unmount() {
    window.removeEventListener('resize', onResize);
    if (unwatch) unwatch();
    unwatch = null;
    if (stopDnd) stopDnd();
    stopDnd = null;
    if (nav) nav.destroy();
    nav = null;
  },
};
