/* UIActionSheet, drawn with UIKit's own pieces (images/uikit/sheet-*.png):
 * a sheet of glass that rises from the bottom of the screen over a dimmed
 * page, its buttons, and Cancel set apart below them. There is no tapping
 * outside it to dismiss: iOS 6's phone sheets had to be answered.
 *
 *   style        'black' (the wallpaper preview's: black glass, silver
 *                buttons, a black Cancel) or 'default' (Reset's: blue-grey
 *                glass and a dark Cancel)
 *   message      the white text above the buttons, if any
 *   destructive  a red button first, if any -- index 0
 *   buttons      the rest, numbered after it
 *
 * Resolves with the index of the button chosen, or -1 for Cancel.
 */

import { UIKIT_EASE, reducedMotion, settled } from '../../js/motion.js';
import { escapeHtml, onTap } from './table.js';

/* Judgements, like every timing in the simulator. */
const IN = 300;
const OUT = 250;

export function showActionSheet(parent, {
  buttons = [], cancel = 'Cancel', message = '', destructive = '', style = 'black',
}) {
  const layer = document.createElement('div');
  layer.className = 'sheet-layer';
  const first = destructive ? 1 : 0;
  layer.innerHTML =
    '<div class="sheet-layer__dim"></div>' +
    `<div class="sheet sheet--${style}" role="dialog" aria-modal="true">` +
      (message ? `<p class="sheet__message">${escapeHtml(message)}</p>` : '') +
      (destructive ? '<button class="sheet__button sheet__button--destructive" type="button" data-index="0">' +
        `${escapeHtml(destructive)}</button>` : '') +
      buttons.map((label, i) =>
        `<button class="sheet__button" type="button" data-index="${i + first}">${escapeHtml(label)}</button>`).join('') +
      `<button class="sheet__button sheet__button--cancel" type="button" data-index="-1">${escapeHtml(cancel)}</button>` +
    '</div>';
  parent.appendChild(layer);
  const dim = layer.querySelector('.sheet-layer__dim');
  const sheet = layer.querySelector('.sheet');

  if (!reducedMotion()) {
    dim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: IN, easing: 'linear' });
    sheet.animate([{ transform: 'translate3d(0, 100%, 0)' }, { transform: 'translate3d(0, 0, 0)' }],
      { duration: IN, easing: UIKIT_EASE });
  }

  return new Promise((resolve) => {
    let chosen = false;
    onTap(sheet, (button) => {
      if (chosen) return;
      chosen = true;
      const index = Number(button.dataset.index);
      const anims = reducedMotion() ? [] : [
        dim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: OUT, easing: 'linear', fill: 'forwards' }),
        sheet.animate([{ transform: 'translate3d(0, 0, 0)' }, { transform: 'translate3d(0, 100%, 0)' }],
          { duration: OUT, easing: UIKIT_EASE, fill: 'forwards' }),
      ];
      settled(anims, OUT).then(() => {
        layer.remove();
        resolve(index);
      });
    }, { selector: '.sheet__button', hold: 0 });
  });
}
