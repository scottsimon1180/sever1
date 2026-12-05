/* The two sheets that rise over a note.
 *
 * Delete Note is a UIActionSheet -- a red button and Cancel on black glass,
 * as on the capture of one (ios5-delete-note-sheet.jpg). The share button
 * raises iOS 6's UIActivityViewController, and MobileNotes says which
 * activities it offers a note: Mail, Message, Print and Copy, the social
 * ones turned away (NotesActivityViewController, _shouldShowSystemActivity:).
 *
 * Copy copies. The other three have nowhere to go yet -- the simulator has
 * no Mail, no Messages and no printer -- so, like a Home screen app that
 * does not open, each lights under the finger and does nothing more. When
 * one of them has somewhere to go, give it an `act` below.
 *
 * Neither sheet can be dismissed by a tap outside it: iOS 6's phone sheets
 * had to be answered.
 */

import { UIKIT_EASE, reducedMotion, settled } from '../../js/motion.js';
import { escapeHtml, onTap } from './taps.js';

/* Judgements, as in Settings' sheet. */
const IN = 300;
const OUT = 250;

/* Raise a sheet built from `html` (its `.notes-sheet` root's contents) and
   hand back how to answer it. `choose(target)` says what a tap on a button
   means: undefined leaves the sheet up, anything else dismisses it and
   resolves with that. */
function raise(parent, className, html, choose) {
  const layer = document.createElement('div');
  layer.className = 'notes-sheet-layer';
  layer.innerHTML =
    '<div class="notes-sheet-layer__dim"></div>' +
    `<div class="notes-sheet ${className}" role="dialog" aria-modal="true">${html}</div>`;
  parent.appendChild(layer);
  const dim = layer.querySelector('.notes-sheet-layer__dim');
  const sheet = layer.querySelector('.notes-sheet');

  if (!reducedMotion()) {
    dim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: IN, easing: 'linear' });
    sheet.animate([{ transform: 'translate3d(0, 100%, 0)' }, { transform: 'translate3d(0, 0, 0)' }],
      { duration: IN, easing: UIKIT_EASE });
  }

  return new Promise((resolve) => {
    let chosen = false;
    onTap(sheet, (target) => {
      if (chosen) return;
      const answer = choose(target);
      if (answer === undefined) return;
      chosen = true;
      const anims = reducedMotion() ? [] : [
        dim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: OUT, easing: 'linear', fill: 'forwards' }),
        sheet.animate([{ transform: 'translate3d(0, 0, 0)' }, { transform: 'translate3d(0, 100%, 0)' }],
          { duration: OUT, easing: UIKIT_EASE, fill: 'forwards' }),
      ];
      settled(anims, OUT).then(() => {
        layer.remove();
        resolve(answer);
      });
    }, { selector: '[data-answer]', hold: 0 });
  });
}

const button = (label, answer, kind = '') =>
  `<button class="notes-sheet__button${kind ? ` notes-sheet__button--${kind}` : ''}" type="button" ` +
    `data-answer="${answer}">${escapeHtml(label)}</button>`;

/* Delete Note, or Cancel. Resolves true to delete. */
export function confirmDelete(parent) {
  return raise(parent, 'notes-sheet--delete',
    button('Delete Note', 'delete', 'destructive') + button('Cancel', 'cancel'),
    (target) => target.dataset.answer === 'delete');
}

/* The share sheet's activities, in UIKit's order. A finished icon is a Home
   screen canvas; a glyph is cut out of light on UIKit's blank tile, at the
   size its artwork is (a pixel for two). */
const ACTIVITIES = [
  { id: 'mail', name: 'Mail', art: 'images/uikit/activity-mail.png' },
  { id: 'message', name: 'Message', art: 'images/apps/messages.png' },
  { id: 'print', name: 'Print', art: 'images/uikit/activity-print.png', glyph: [37, 30] },
  { id: 'copy', name: 'Copy', art: 'images/uikit/activity-copy.png', glyph: [27, 34] },
];

/* The artwork is named in the markup, never through a custom property: a
   url() in one is resolved against whichever stylesheet uses it, not the
   page. */
const activityHtml = ({ id, name, art, glyph }) =>
  `<li class="notes-share__item" role="button" tabindex="0" data-answer="${id}">` +
    (glyph
      ? '<span class="notes-share__icon notes-share__icon--glyph"><span class="notes-share__etch">' +
          `<span class="notes-share__glyph" style="width:calc(${glyph[0]} * var(--pt));` +
            `height:calc(${glyph[1]} * var(--pt));-webkit-mask-image:url('${art}');mask-image:url('${art}')">` +
          '</span></span></span>'
      : '<span class="notes-share__icon">' +
          `<img class="notes-share__canvas" src="${art}" alt="" draggable="false"></span>`) +
    `<span class="notes-share__name">${escapeHtml(name)}</span>` +
  '</li>';

/* The share sheet. `acts` maps an activity's id to what it does, called
   inside the tap; an activity with nothing there does nothing and leaves
   the sheet up. Resolves with the id acted on, or 'cancel'. */
export function showShareSheet(parent, acts) {
  return raise(parent, 'notes-sheet--share',
    `<ul class="notes-share__grid">${ACTIVITIES.map(activityHtml).join('')}</ul>` + button('Cancel', 'cancel'),
    (target) => {
      const id = target.dataset.answer;
      if (id === 'cancel') return id;
      if (typeof acts[id] !== 'function') return undefined;
      acts[id]();
      return id;
    });
}
