/* Notes.
 *
 * Settings > Notes as iOS 6 had it on a phone with one account: Font, and
 * the three a note could be set in, the chosen one in UIKit's checked blue
 * behind its check (refrence/web screenshots/notes/settings-notes-font.jpg).
 * Default Account, which the page gained once there was a second account to
 * choose between, is not here: the simulator has the phone's own and no
 * other.
 *
 * The choice is kept by the notes' own service (js/notes-store.js), which
 * tells the Notes app at once: a note open behind Settings is in the new
 * font when it comes back.
 */

import { NOTE_FONTS, noteFont, setNoteFont } from '../../js/notes-store.js';
import { escapeHtml, onTap, tablePage } from './table.js';

export function notesPage() {
  const el = tablePage(
    '<h2 class="settings-header settings-header--first">Font</h2>' +
    '<ul class="settings-group" role="radiogroup" aria-label="Font">' +
      NOTE_FONTS.map(({ id, name }) =>
        `<li class="settings-cell settings-cell--text settings-cell--check" data-row="${id}" ` +
          'role="radio" tabindex="0" aria-checked="false">' +
          `<span class="settings-cell__label">${escapeHtml(name)}</span>` +
          '<img class="settings-cell__check" src="images/uikit/check.png" alt="" draggable="false">' +
        '</li>').join('') +
    '</ul>');

  const rows = [...el.querySelectorAll('.settings-cell--check')];
  const update = () => {
    const chosen = noteFont();
    rows.forEach((row) => {
      const on = row.dataset.row === chosen;
      row.classList.toggle('is-checked', on);
      row.setAttribute('aria-checked', String(on));
    });
  };

  onTap(el, (row) => {
    setNoteFont(row.dataset.row);
    update();
  }, { selector: '.settings-cell--check' });

  update();
  return { el, title: 'Notes', willAppear: update };
}
