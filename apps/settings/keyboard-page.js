/* General > Keyboard.
 *
 * iOS 6's own page (KeyboardSettings.bundle's Keyboard.plist), keeping the
 * rows that do something here: Auto-Capitalization, Auto-Correction, Enable
 * Caps Lock and the "." Shortcut, each a switch, on by default as they
 * shipped, with Apple's note under them. Check Spelling, Keyboards and
 * Shortcuts are not built and are not listed.
 *
 * Keyboard Clicks is the owner's own: iOS 6 kept it in Settings > Sounds,
 * which the simulator has not got, so it stands here in a group of its own
 * -- as Invert Colors stands where Auto-Brightness was.
 *
 * The switches are the keyboard's settings themselves (js/keyboard/prefs.js),
 * kept under `ios6.keyboard`: the keyboard reads them at every key.
 */

import { keyboardPrefs, setKeyboardPref } from '../../js/keyboard/prefs.js';
import { createSwitch } from './switch.js';
import { escapeHtml, tablePage } from './table.js';

/* Apple's own labels and note (Keyboard~iphone.strings). */
const SWITCHES = [
  ['capitals', 'Auto-Capitalization'],
  ['correction', 'Auto-Correction'],
  ['capsLock', 'Enable Caps Lock'],
  ['period', '“.” Shortcut'],
];
const NOTE = 'Double tapping the space bar will insert a period followed by a space.';
const CLICKS = ['clicks', 'Keyboard Clicks'];

const switchRowHtml = ([id, label]) =>
  `<li class="settings-cell settings-cell--text settings-cell--switch" data-switch="${id}">` +
    `<span class="settings-cell__label">${escapeHtml(label)}</span></li>`;

export function keyboardPage() {
  const el = tablePage(
    `<ul class="settings-group">${SWITCHES.map(switchRowHtml).join('')}</ul>` +
    `<p class="settings-footer">${escapeHtml(NOTE)}</p>` +
    `<ul class="settings-group">${switchRowHtml(CLICKS)}</ul>`);

  const prefs = keyboardPrefs();
  for (const [id, label] of [...SWITCHES, CLICKS]) {
    const control = createSwitch({
      on: prefs[id],
      label,
      onChange: (on) => setKeyboardPref(id, on),
    });
    el.querySelector(`[data-switch="${id}"]`).appendChild(control.el);
  }

  return { el, title: 'Keyboard' };
}
