/* General > Reset.
 *
 * Reset.plist's rows, keeping the two the simulator can do: Reset All
 * Settings, on the first card, and Reset Home Screen Layout, on the last
 * (image (9).jpg). Each is a button row -- its label bold and centred --
 * that asks first in an action sheet of UIKit's default blue-grey, its
 * message and red button Apple's own strings (Reset~iphone.strings), the
 * row staying selected under the dim until it is answered (image (10).jpg).
 *
 * Reset All Settings clears everything the simulator keeps -- the Home
 * screen included, and every app deleted from it -- and restarts it: the
 * screen goes black and the phone comes back up on the lock screen, as
 * after a reset on the device. Reset Home Screen Layout puts the stock
 * arrangement back, folders undone, while Settings stays open; an app that
 * was deleted stays deleted, as on iOS. Both live in js/storage.js.
 */

import { resetAllSettings, resetHomeScreen } from '../../js/storage.js';
import { reducedMotion, settled } from '../../js/motion.js';
import { showActionSheet } from './action-sheet.js';
import { deselect, groupHtml, onTap, tablePage } from './table.js';

const ASK = {
  all: {
    message: 'This will reset all settings. No data or media will be deleted.',
    destructive: 'Reset All Settings',
  },
  home: {
    message: 'This will reset your home screen layout to factory defaults.',
    destructive: 'Reset Home Screen',
  },
};

/* The status bar under the sheet's dim: Settings' #3f5b80 at the 53% the
   dim leaves. iOS draws the bar itself, so the page can only recolour it. */
const DIMMED = '#213044';

const RESTART_FADE = 400;   /* ms to black; a judgement */
const RESTART_DARK = 500;   /* ms of black before the phone comes back */

/* The phone restarts: black, then the page loads afresh -- which is a
   phone starting up, on its lock screen. No `?open` or `?unlocked`. */
async function restart(nav) {
  nav.ctx.setStatusBar('#000');
  const black = document.createElement('div');
  black.className = 'settings-restart';
  nav.root.appendChild(black);
  const fade = reducedMotion() ? [] : [black.animate([{ opacity: 0 }, { opacity: 1 }],
    { duration: RESTART_FADE, easing: 'ease-in', fill: 'forwards' })];
  await settled(fade, RESTART_FADE);
  window.setTimeout(() => window.location.replace(window.location.pathname), RESTART_DARK);
}

export function resetPage(nav) {
  const el = tablePage(
    groupHtml([{ id: 'all', label: 'Reset All Settings', button: true }]) +
    groupHtml([{ id: 'home', label: 'Reset Home Screen Layout', button: true }]));

  let asking = false;
  onTap(el, (row) => {
    if (asking || nav.busy) return false;
    asking = true;
    const which = row.dataset.row;
    nav.ctx.setStatusBar(DIMMED);
    showActionSheet(nav.root, { style: 'default', ...ASK[which] }).then((index) => {
      nav.ctx.setStatusBar(null);
      deselect(el);
      asking = false;
      if (index !== 0) return;
      if (which === 'all') {
        resetAllSettings();
        restart(nav);
      } else {
        resetHomeScreen();
      }
    });
    return true;
  }, { selector: '.settings-cell[data-row]' });

  return { el, title: 'Reset', willAppear: () => deselect(el) };
}
