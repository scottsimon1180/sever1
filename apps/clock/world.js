/* World Clock: a row a city, each with Apple's analog face -- white by day,
 * black by night -- the time in figures and whether that is today,
 * yesterday or tomorrow here. Under the rows, the map on its striped slate.
 *
 * Edit deletes a city or drags it to another place; + raises "Choose a
 * City", AppSupport's list of them (cities.js) under a search field.
 */

import { showAlert } from '../../js/alert.js';
import { isValidZone, now, nowIn, uses24Hour } from '../../js/clock.js';
import {
  addCity, cities, cityListIsFull, moveCity, removeCity,
} from '../../js/clock-store.js';
import { NavStack, present } from './chrome.js';
import { CITIES } from './cities.js';
import { createFace } from './face.js';
import { cityLine, cityMatches, dayWord, timeParts } from './format.js';
import { EditableList } from './table.js';
import { escapeHtml, onTap } from './taps.js';

export class WorldClock {
  /* app: { root, modals, busy(on), alertLayer } */
  constructor(el, app) {
    this.el = el;
    this.app = app;
    this.editing = false;
    this.rows = [];
    this.timer = 0;
    this.running = false;

    this.nav = new NavStack(el, { busy: app.busy });
    this.page = document.createElement('div');
    this.page.className = 'clock-world';
    this.page.innerHTML =
      '<div class="clock-world__map"></div>' +
      '<p class="clock-empty t t--bold" hidden>No World Clocks</p>' +
      '<div class="clock-scroll"><ul class="clock-list"></ul><div class="clock-list__shadow"></div></div>';
    this.list = this.page.querySelector('.clock-list');
    this.empty = this.page.querySelector('.clock-empty');
    this.nav.setRoot(this.barFor());

    this.table = new EditableList(this.list, {
      row: '.clock-wrow',
      busy: app.busy,
      onDelete: (row) => removeCity(Number(row.dataset.index)),
      onMove: (from, to) => moveCity(from, to),
    });
    onTap(this.list, (button) => {
      this.table.offer(button.closest('.clock-wrow'));
    }, { selector: '.clock-remove', hold: 0 });
    onTap(this.list, (button) => {
      this.table.remove(button.closest('.clock-wrow'));
    }, { selector: '.clock-delete', hold: 0 });

    this.render();
  }

  barFor() {
    const any = cities().length > 0;
    return {
      title: 'World Clock',
      el: this.page,
      left: !any && !this.editing ? null : this.editing
        ? { label: 'Done', kind: 'done', onTap: () => this.setEditing(false) }
        : { label: 'Edit', kind: 'plain', onTap: () => this.setEditing(true) },
      right: { label: 'Add', kind: 'add', onTap: () => this.add() },
    };
  }

  setEditing(on) {
    this.editing = on && cities().length > 0;
    this.table.setEditing(this.editing);
    this.nav.update(this.barFor());
  }

  /* The rows, from what is kept. */
  render() {
    const list = cities();
    if (!list.length) this.editing = false;
    this.list.replaceChildren();
    this.rows = list.map((city, index) => {
      const row = document.createElement('li');
      row.className = 'clock-wrow';
      row.dataset.index = String(index);
      row.innerHTML =
        `<button class="clock-remove" type="button" aria-label="Delete ${escapeHtml(city.name)}"></button>` +
        `<span class="clock-wrow__city t t--helv">${escapeHtml(city.name)}</span>` +
        '<span class="clock-wrow__when">' +
          '<span class="clock-wrow__time"><span class="clock-wrow__digits t t--helv"></span>' +
            '<span class="clock-wrow__suffix t"></span></span>' +
          '<span class="clock-wrow__day t t--bold"></span>' +
        '</span>' +
        '<span class="clock-grabber" aria-hidden="true"></span>' +
        '<button class="clock-delete" type="button"><span class="t t--bold">Delete</span></button>';
      const face = createFace();
      row.insertBefore(face.el, row.querySelector('.clock-wrow__when'));
      this.list.appendChild(row);
      return {
        city, face,
        digits: row.querySelector('.clock-wrow__digits'),
        suffix: row.querySelector('.clock-wrow__suffix'),
        day: row.querySelector('.clock-wrow__day'),
      };
    });
    this.empty.hidden = list.length > 0;
    this.page.classList.toggle('is-empty', !list.length);
    this.table.setEditing(this.editing);
    this.nav.update(this.barFor());
    this.update();
  }

  /* Every face and every figure, to the second. */
  update() {
    const here = now();
    const h24 = uses24Hour();
    this.rows.forEach(({ city, face, digits, suffix, day }) => {
      const there = nowIn(city.zone);
      face.set(there);
      const parts = timeParts(there, h24);
      if (digits.textContent !== parts.time) digits.textContent = parts.time;
      if (suffix.textContent !== parts.suffix) suffix.textContent = parts.suffix;
      const word = dayWord(there, here);
      if (day.textContent !== word) day.textContent = word;
    });
  }

  /* On the second, as the phone's own second hand ticks. */
  schedule() {
    window.clearTimeout(this.timer);
    if (!this.running) return;
    this.timer = window.setTimeout(() => {
      this.update();
      this.schedule();
    }, 1000 - now().getMilliseconds() + 15);
  }

  show() {
    this.running = true;
    this.nav.layout();
    this.update();
    this.schedule();
  }

  hide() {
    this.running = false;
    window.clearTimeout(this.timer);
    if (this.editing) this.setEditing(false);
    this.table.withdraw();
  }

  storeChanged(what) {
    if (what === 'cities') this.render();
  }

  relayout() {
    this.nav.layout();
  }

  /* + : "Choose a City". Full, the phone said so instead. */
  async add() {
    if (cityListIsFull()) {
      await showAlert(this.app.alertLayer, {
        title: 'Too many world clocks',
        message: 'Please delete a world clock before adding a new one.',
        buttons: ['OK'],
      });
      return;
    }
    if (this.editing) this.setEditing(false);
    chooseCity(this.app);
  }

  destroy() {
    this.hide();
    this.table.destroy();
  }
}

/* The cities this browser can tell the time in, once. */
let known = null;
function knownCities() {
  if (!known) known = CITIES.filter(([, , zone]) => isValidZone(zone));
  return known;
}

/* "Choose a City.": the prompt, the search field with Cancel beside it, and
   the list -- every city under its letter, with the letters down the right
   edge, until something is typed; then only the cities that answer it. A
   tap on one adds its clock. */
async function chooseCity(app) {
  const all = knownCities();
  const el = document.createElement('div');
  el.className = 'clock-choose';
  let letter = '';
  const sections = [];
  all.forEach(([name, country], index) => {
    const initial = name[0].toUpperCase();
    if (initial !== letter) {
      letter = initial;
      sections.push(`<h2 class="clock-cities__head t t--bold" data-letter="${letter}">${letter}</h2>`);
    }
    sections.push(
      `<div class="clock-cities__row t t--bold" role="button" tabindex="-1" data-city="${index}">` +
        `${escapeHtml(cityLine(name, country))}</div>`);
  });
  const letters = [...new Set(all.map(([name]) => name[0].toUpperCase()))];
  el.innerHTML =
    '<header class="clock-search">' +
      '<p class="clock-search__prompt t">Choose a City.</p>' +
      '<label class="clock-search__field"><span class="clock-search__icon"></span>' +
        '<input class="clock-search__input" type="text" inputmode="none" autocomplete="off" autocorrect="off" autocapitalize="words" ' +
          'spellcheck="false" enterkeyhint="search" aria-label="Search">' +
        '<button class="clock-search__clear" type="button" aria-label="Clear" hidden></button></label>' +
      '<button class="clock-navbtn clock-navbtn--plain clock-search__cancel" type="button">' +
        '<span class="clock-navbtn__label">Cancel</span></button>' +
    '</header>' +
    `<div class="clock-cities">${sections.join('')}</div>` +
    '<p class="clock-cities__none t t--bold" hidden>No Results Found</p>' +
    `<ol class="clock-index" aria-hidden="true">${letters.map((l) => `<li>${l}</li>`).join('')}</ol>`;

  const input = el.querySelector('.clock-search__input');
  const clear = el.querySelector('.clock-search__clear');
  const list = el.querySelector('.clock-cities');
  const none = el.querySelector('.clock-cities__none');
  const index = el.querySelector('.clock-index');
  const rows = [...list.querySelectorAll('.clock-cities__row')];
  const heads = [...list.querySelectorAll('.clock-cities__head')];

  const filter = () => {
    const typed = input.value;
    const searching = Boolean(typed.trim());
    let shown = 0;
    rows.forEach((row) => {
      const [name, country] = all[Number(row.dataset.city)];
      const match = !searching || cityMatches(name, country, typed);
      row.hidden = !match;
      if (match) shown += 1;
    });
    heads.forEach((head) => { head.hidden = searching; });
    el.classList.toggle('is-searching', searching);
    clear.hidden = !typed;
    none.hidden = shown > 0;
    list.scrollTop = 0;
  };
  input.addEventListener('input', filter);
  /* Search: the cities are found as they are typed, so the key has only
     the keyboard to put away, off the list it lies over -- as it does in
     Spotlight, in Notes and under Settings' Time Zone. */
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') input.blur();
  });

  /* The focus raises the keyboard with the screen. */
  const rising = present(app.modals, el, { busy: app.busy });
  input.focus({ preventScroll: true });
  const dismiss = await rising;

  onTap(el.querySelector('.clock-search__cancel'), () => dismiss(), { hold: 0 });
  onTap(clear, () => {
    input.value = '';
    filter();
    input.focus({ preventScroll: true });
  }, { hold: 0 });
  clear.addEventListener('mousedown', (event) => event.preventDefault());
  onTap(list, (row) => {
    const [name, , zone] = all[Number(row.dataset.city)];
    addCity(name, zone);
    dismiss();
    return true;
  }, { selector: '.clock-cities__row' });

  /* The letters down the edge: a finger on one, or run along them, brings
     that letter's cities to the top. */
  const jump = (event) => {
    const box = index.getBoundingClientRect();
    const at = Math.floor(((event.clientY - box.top) / box.height) * letters.length);
    const head = heads[Math.max(0, Math.min(letters.length - 1, at))];
    if (head) list.scrollTop = head.offsetTop;
  };
  index.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    try { index.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    index.classList.add('is-pressed');
    jump(event);
  });
  index.addEventListener('pointermove', (event) => {
    if (index.classList.contains('is-pressed')) jump(event);
  });
  const lift = () => index.classList.remove('is-pressed');
  index.addEventListener('pointerup', lift);
  index.addEventListener('pointercancel', lift);
}
