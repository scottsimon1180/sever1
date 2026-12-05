/* General > About, and the Name page it opens.
 *
 * The rows are the iPod's, in its order (e.jpg), with Applications where
 * iOS puts it once App Store apps are installed -- the reference iPod had
 * none, the simulator has six. What the simulator can know it counts:
 * Applications is the App Store apps still on the Home screen. The rest is
 * the reference device's, from its capture, except the serial number and
 * the two hardware addresses, which are made up rather than the owner's
 * own. Labels are Preferences.app's English strings.
 *
 * Name is the one row that opens: a text field with UIKit's clear button,
 * the keyboard up. Stored as `ios6.settings.name`; an empty name is not
 * kept, and the phone goes back to being "iPhone".
 */

import { isRemovable } from '../../js/apps.js';
import { isFolderId, loadLayout } from '../../js/storage.js';
import { deselect, escapeHtml, groupHtml, onTap, tablePage } from './table.js';

const NAME_KEY = 'ios6.settings.name';
const DEFAULT_NAME = 'iPhone';

const DEVICE = {
  songs: '0',
  videos: '0',
  photos: '0',
  capacity: '13.7 GB',
  available: '12.3 GB',
  version: '6.1.6 (10B500)',
  model: 'ME178LL/A',
  serial: 'DNPJ4R9KF4K1',
  wifi: 'a8:88:08:3c:5e:12',
  bluetooth: 'a8:88:08:3c:5e:13',
};

export function deviceName() {
  try {
    const stored = localStorage.getItem(NAME_KEY);
    return stored && stored.trim() ? stored : DEFAULT_NAME;
  } catch {
    return DEFAULT_NAME;
  }
}

function saveName(name) {
  try {
    if (name === DEFAULT_NAME) localStorage.removeItem(NAME_KEY);
    else localStorage.setItem(NAME_KEY, name);
  } catch {
    /* Lasts until the page reloads -- or not at all. */
  }
}

/* The App Store apps still installed, wherever they are. */
function applications() {
  const layout = loadLayout();
  const ids = [...layout.order, ...layout.dock].filter((id) => id && !isFolderId(id));
  Object.values(layout.folders).forEach((folder) => ids.push(...folder.apps));
  return ids.filter(isRemovable).length;
}

export function aboutPage(nav) {
  const el = tablePage(
    groupHtml([{ id: 'name', label: 'Name', value: deviceName() }]) +
    groupHtml([
      { label: 'Songs', value: DEVICE.songs, chevron: false },
      { label: 'Videos', value: DEVICE.videos, chevron: false },
      { label: 'Photos', value: DEVICE.photos, chevron: false },
      { label: 'Applications', value: String(applications()), chevron: false },
      { label: 'Capacity', value: DEVICE.capacity, chevron: false },
      { label: 'Available', value: DEVICE.available, chevron: false },
      { label: 'Version', value: DEVICE.version, chevron: false },
      { label: 'Model', value: DEVICE.model, chevron: false },
      { label: 'Serial Number', value: DEVICE.serial, chevron: false },
      { label: 'Wi-Fi Address', value: DEVICE.wifi, chevron: false },
      { label: 'Bluetooth', value: DEVICE.bluetooth, chevron: false },
    ]));

  onTap(el, () => {
    const page = namePage(nav);
    nav.push(page);
    /* The focus raises the keyboard as the page comes in. */
    page.focus();
    return true;
  }, { selector: '.settings-cell[data-row="name"]' });

  return {
    el,
    title: 'About',
    willAppear: () => {
      deselect(el);
      el.querySelector('[data-row="name"] .settings-cell__value').textContent = deviceName();
    },
  };
}

function namePage(nav) {
  const el = tablePage(
    '<ul class="settings-group">' +
      '<li class="settings-cell settings-cell--text settings-cell--field">' +
        `<input class="settings-field" type="text" inputmode="none" value="${escapeHtml(deviceName())}" aria-label="Name" ` +
          'autocomplete="off" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="done">' +
        '<button class="settings-field__clear" type="button" aria-label="Clear text"></button>' +
      '</li>' +
    '</ul>');
  const input = el.querySelector('.settings-field');
  const clear = el.querySelector('.settings-field__clear');

  const update = () => {
    clear.hidden = !input.value;
    saveName(input.value.trim() || DEFAULT_NAME);
  };
  input.addEventListener('input', update);
  update();

  /* The clear button must not take the focus from the field, or the
     keyboard goes down and comes straight back up. */
  clear.addEventListener('pointerdown', (event) => event.preventDefault());
  onTap(clear, () => {
    input.value = '';
    update();
    input.focus();
  }, { hold: 0 });

  /* Done: the keyboard goes and the page with it. */
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    input.blur();
    nav.pop();
  });

  return {
    el,
    title: 'Name',
    focus: () => {
      try {
        input.focus({ preventScroll: true });
        input.setSelectionRange(input.value.length, input.value.length);
      } catch {
        /* ignore */
      }
    },
    destroy: () => input.blur(),
  };
}
