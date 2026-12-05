/* Add: "Type the City, State or ZIP code:".
 *
 * The + on the card's flip side raises this over everything: a black bar
 * with that line on it, a search field and Cancel, and under it a plain
 * white table for the matches. The owner's capture is refrence/iPod Touch 4
 * screenshots/weather/image (20).jpg -- the screen as it comes up, empty,
 * with the keyboard out -- and the bar, the field and the table's rules are
 * measured off it. What it does after that is from the app's own strings:
 * Search sends the line off and the bar says "Validating city..."; then the
 * matches are listed, or it says "No results found." or "Network
 * unavailable." A tap on a match adds the city. That the three messages are
 * written where the prompt was is a judgement: there is no capture of one.
 *
 * It types on the simulator's own keyboard, as everywhere
 * (js/keyboard.js): the field is an ordinary one, marked inputmode="none"
 * so the phone's stays down, and the focus it is given raises iOS 6's.
 */

import { UIKIT_EASE, reducedMotion, settled } from '../../js/motion.js';
import { searchCities } from './service.js';
import { escapeHtml, onTap } from './taps.js';

const PROMPT = 'Type the City, State or ZIP code:';
const RISE = 400;   /* ms: UIKit's modal, as the other apps have it; a judgement */

/* Raise it over `layer`. `busy(on)` while it moves; `onPick(city)` is told
   the match that was tapped, and returns false if it cannot be added. */
export async function addCity(layer, { busy, onPick }) {
  const el = document.createElement('div');
  el.className = 'wx-add';
  el.innerHTML =
    '<header class="wx-search">' +
      `<p class="wx-search__prompt t">${PROMPT}</p>` +
      '<label class="wx-search__field"><span class="wx-search__icon"></span>' +
        '<input class="wx-search__input" type="text" inputmode="none" autocomplete="off" autocorrect="off" ' +
          'autocapitalize="words" spellcheck="false" enterkeyhint="search" aria-label="City, State or ZIP code">' +
        '<button class="wx-search__clear" type="button" aria-label="Clear" hidden></button></label>' +
      '<button class="wx-navbtn wx-navbtn--black wx-search__cancel" type="button">' +
        '<span class="wx-navbtn__label">Cancel</span></button>' +
    '</header>' +
    '<div class="wx-matches"></div>';
  const prompt = el.querySelector('.wx-search__prompt');
  const input = el.querySelector('.wx-search__input');
  const clear = el.querySelector('.wx-search__clear');
  const list = el.querySelector('.wx-matches');
  let matches = [];
  let asking = 0;
  let gone = false;

  const down = 'translate3d(0, 100%, 0)';
  const up = 'translate3d(0, 0, 0)';

  const dismiss = async () => {
    if (gone) return;
    gone = true;
    asking += 1;
    busy(true);
    input.blur();
    if (!reducedMotion()) {
      await settled([el.animate([{ transform: up }, { transform: down }],
        { duration: RISE, easing: UIKIT_EASE, fill: 'forwards' })], RISE);
    }
    el.remove();
    busy(false);
  };

  const show = (found) => {
    matches = found;
    list.innerHTML = found.map((city, i) =>
      `<div class="wx-match t t--bold" role="button" tabindex="-1" data-match="${i}">${escapeHtml(city.label)}</div>`).join('');
    list.scrollTop = 0;
  };

  const search = async () => {
    const typed = input.value.trim();
    if (!typed) return;
    const mine = ++asking;
    prompt.textContent = 'Validating city...';
    show([]);
    try {
      const found = await searchCities(typed);
      if (mine !== asking) return;
      prompt.textContent = found.length ? PROMPT : 'No results found.';
      show(found);
    } catch {
      if (mine !== asking) return;
      prompt.textContent = 'Network unavailable.';
    }
  };

  input.addEventListener('input', () => {
    clear.hidden = !input.value;
    /* A new line is a new question: what was found for the last one goes. */
    if (matches.length || prompt.textContent !== PROMPT) {
      asking += 1;
      prompt.textContent = PROMPT;
      show([]);
    }
  });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    search();
  });

  onTap(el.querySelector('.wx-search__cancel'), () => dismiss(), { hold: 0 });
  onTap(clear, () => {
    input.value = '';
    input.dispatchEvent(new Event('input'));
    input.focus({ preventScroll: true });
  }, { hold: 0 });
  /* On a desktop a click on these would take the focus off the field
     before the tap could say what it meant. */
  el.querySelector('.wx-search').addEventListener('mousedown', (event) => {
    if (event.target !== input) event.preventDefault();
  });
  onTap(list, (row) => {
    const city = matches[Number(row.dataset.match)];
    if (!city) return false;
    const { label, ...kept } = city;
    if (onPick(kept) === false) return false;
    dismiss();
    return true;
  }, { selector: '.wx-match' });

  /* Up it comes, everything above already listening: the field has the
     focus from the first, and a desktop's keys may be at it before the
     screen has finished rising. */
  layer.appendChild(el);
  busy(true);
  /* Inside the tap, before anything is awaited. */
  input.focus({ preventScroll: true });
  if (!reducedMotion()) {
    await settled([el.animate([{ transform: down }, { transform: up }], { duration: RISE, easing: UIKIT_EASE })], RISE);
  }
  busy(false);

  return dismiss;
}
