/* General.
 *
 * General.plist's own groups, keeping only the rows that open something:
 * About heads the first group, Date & Time and Keyboard are the two kept
 * of the group they share with International, and Reset stands alone at
 * the bottom -- each on its own card, 21pt apart, as they fall on the
 * device (refrence3.jpg, f.jpg).
 *
 * Home Button is the owner's own, on the card where General.plist has
 * Accessibility -- under which iOS 6 kept AssistiveTouch and the Home
 * button's click speed. Its row says which Home button the simulator has.
 * Scroll Wheel, also the owner's, shares that card, and is there only where
 * there is a mouse to have one.
 */

import { deselect, groupHtml, onTap, tablePage } from './table.js';
import { aboutPage } from './about-page.js';
import { dateTimePage } from './date-time-page.js';
import { homeButtonPage, homeStyleName } from './home-button-page.js';
import { keyboardPage } from './keyboard-page.js';
import { resetPage } from './reset-page.js';
import { hasWheel, wheelPage, wheelSummary } from './wheel-page.js';

const PAGES = {
  wheel: wheelPage,
  about: aboutPage,
  datetime: dateTimePage,
  keyboard: keyboardPage,
  homebutton: homeButtonPage,
  reset: resetPage,
};

export function generalPage(nav) {
  const el = tablePage(
    groupHtml([{ id: 'about', label: 'About' }]) +
    groupHtml([{ id: 'datetime', label: 'Date & Time' }, { id: 'keyboard', label: 'Keyboard' }]) +
    groupHtml([
      { id: 'homebutton', label: 'Home Button', value: homeStyleName() },
      ...(hasWheel() ? [{ id: 'wheel', label: 'Scroll Wheel', value: wheelSummary() }] : []),
    ]) +
    groupHtml([{ id: 'reset', label: 'Reset' }]));

  const homeValue = el.querySelector('[data-row="homebutton"] .settings-cell__value');
  const wheelValue = el.querySelector('[data-row="wheel"] .settings-cell__value');

  onTap(el, (row) => {
    const open = PAGES[row.dataset.row];
    if (!open) return false;
    nav.push(open(nav));
    return true;
  }, { selector: '.settings-cell[data-row]' });

  return {
    el,
    title: 'General',
    willAppear: () => {
      deselect(el);
      homeValue.textContent = homeStyleName();
      if (wheelValue) wheelValue.textContent = wheelSummary();
    },
  };
}
