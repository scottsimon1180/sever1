/* General > Scroll Wheel.
 *
 * The owner's own page, not iOS 6's, which had no wheel: which way a
 * desktop's mouse wheel turns the pages -- the Home screen's and the app
 * switcher's -- and which way it rolls the knob of "slide to unlock" and
 * "slide to power off" (js/wheel.js). Two choices of two, each under a
 * header of its own, the chosen one in UIKit's checked blue behind its
 * check, as on Settings > Notes.
 */

import { WHEEL_KINDS, setWheelReversed, wheelReversed } from '../../js/wheel.js';
import { escapeHtml, onTap, tablePage } from './table.js';

const CHOICES = {
  pages: {
    header: 'Pages',
    rows: ['Scroll Down for Next Page', 'Scroll Up for Next Page'],
  },
  sliders: {
    header: 'Sliders',
    rows: ['Scroll Down to Slide', 'Scroll Up to Slide'],
  },
};

/* What General's row says: nothing unless something is turned round. */
export const wheelSummary = () => (WHEEL_KINDS.some(wheelReversed) ? 'Reversed' : '');

/* Whether there is a wheel to set: a phone has only fingers. */
export const hasWheel = () => {
  try {
    return window.matchMedia('(any-pointer: fine)').matches;
  } catch {
    return true;
  }
};

const groupHtml = (kind, first) => {
  const { header, rows } = CHOICES[kind];
  return `<h2 class="settings-header${first ? ' settings-header--first' : ''}">${escapeHtml(header)}</h2>` +
    `<ul class="settings-group" role="radiogroup" aria-label="${escapeHtml(header)}">` +
      rows.map((label, i) =>
        `<li class="settings-cell settings-cell--text settings-cell--check" data-kind="${kind}" ` +
          `data-reversed="${i}" role="radio" tabindex="0" aria-checked="false">` +
          `<span class="settings-cell__label">${escapeHtml(label)}</span>` +
          '<img class="settings-cell__check" src="images/uikit/check.png" alt="" draggable="false">' +
        '</li>').join('') +
    '</ul>';
};

export function wheelPage() {
  const el = tablePage(WHEEL_KINDS.map((kind, i) => groupHtml(kind, i === 0)).join(''));

  const rows = [...el.querySelectorAll('.settings-cell--check')];
  const update = () => {
    rows.forEach((row) => {
      const on = wheelReversed(row.dataset.kind) === (row.dataset.reversed === '1');
      row.classList.toggle('is-checked', on);
      row.setAttribute('aria-checked', String(on));
    });
  };

  onTap(el, (row) => {
    setWheelReversed(row.dataset.kind, row.dataset.reversed === '1');
    update();
  }, { selector: '.settings-cell--check' });

  update();
  return { el, title: 'Scroll Wheel', willAppear: update };
}
