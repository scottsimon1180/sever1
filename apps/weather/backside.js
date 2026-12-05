/* The card's other side: the cities, the unit, and where the weather is from.
 *
 * The info button turns the whole screen over onto this (weather.js does the
 * turning). A black bar -- +, "Weather", Done -- over dark linen; on it a
 * white table of the cities, which is never out of Edit: each row a red disc
 * that offers Delete, the city's name, and a grip to drag it to another
 * place by. Under the table the two-part control that chooses Fahrenheit or
 * Celsius, and the two logos.
 *
 * Measured off the owner's capture, refrence/iPod Touch 4 screenshots/
 * weather/image (19).jpg, a 3.5" screen; a taller one gives the table the
 * room. One thing here is not on that capture: Local Weather's switch, which
 * an iPhone had at the head of this side and the owner's iPod, with Location
 * Services off, did not show. It is a row of its own above the table, as
 * remembered; how it is set out is a judgement.
 *
 * The logos are Apple's, and say Yahoo! and The Weather Channel. The
 * forecast is neither's any more (service.js), so a tap on either opens
 * who it is from -- which is what a tap on them did on the phone.
 */

import {
  cities, isCelsius, localWeather, moveCity, removeCity, setCelsius, setLocalWeather,
} from '../../js/weather-store.js';
import { createSwitch } from './switch.js';
import { EditableList } from './table.js';
import { escapeHtml, onTap } from './taps.js';

export class Backside {
  /* hooks: {
       busy(on)        while something moves
       onDone()        Done: turn back over
       onAdd()         the +
       onCredit()      either logo
       onLocal(on)     Local Weather's switch was thrown
     } */
  constructor(hooks) {
    this.hooks = hooks;
    const el = document.createElement('section');
    el.className = 'wx-back';
    el.innerHTML =
      '<header class="wx-bar">' +
        '<button class="wx-navbtn wx-navbtn--add" type="button" aria-label="Add"></button>' +
        '<h1 class="wx-bar__title t t--bold">Weather</h1>' +
        '<button class="wx-navbtn wx-navbtn--done" type="button">' +
          '<span class="wx-navbtn__label">Done</span></button>' +
      '</header>' +
      '<div class="wx-local"><span class="wx-local__label t t--bold">Local Weather</span></div>' +
      '<div class="wx-table"><ul class="wx-list is-editing"></ul></div>' +
      '<div class="wx-units" role="radiogroup" aria-label="Temperature unit">' +
        '<button class="wx-unit wx-unit--f" type="button" role="radio" data-unit="f">' +
          '<span class="wx-unit__face"></span><span class="wx-unit__label t t--bold">°F</span></button>' +
        '<button class="wx-unit wx-unit--c" type="button" role="radio" data-unit="c">' +
          '<span class="wx-unit__face"></span><span class="wx-unit__label t t--bold">°C</span></button>' +
        '<span class="wx-units__seam"></span>' +
      '</div>' +
      '<div class="wx-logos">' +
        '<button class="wx-logo wx-logo--twc" type="button" aria-label="Weather data source"></button>' +
        '<button class="wx-logo wx-logo--yahoo" type="button" aria-label="Weather data source"></button>' +
      '</div>';
    this.el = el;
    this.list = el.querySelector('.wx-list');
    this.units = el.querySelector('.wx-units');

    onTap(el.querySelector('.wx-navbtn--done'), () => hooks.onDone(), { hold: 0 });
    onTap(el.querySelector('.wx-navbtn--add'), () => hooks.onAdd(), { hold: 0 });
    el.querySelectorAll('.wx-logo').forEach((logo) => onTap(logo, () => hooks.onCredit(), { hold: 0 }));
    onTap(this.units, (button) => setCelsius(button.dataset.unit === 'c'), { selector: '.wx-unit', hold: 0 });

    this.toggle = createSwitch({
      on: localWeather(),
      label: 'Local Weather',
      onChange: (on) => {
        setLocalWeather(on);
        hooks.onLocal(on);
      },
    });
    el.querySelector('.wx-local').appendChild(this.toggle.el);

    this.table = new EditableList(this.list, {
      row: '.wx-row',
      busy: hooks.busy,
      onDelete: (row) => removeCity(Number(row.dataset.index)),
      onMove: (from, to) => moveCity(from, to),
    });
    this.table.setEditing(true);
    onTap(this.list, (button) => this.table.offer(button.closest('.wx-row')), { selector: '.wx-remove', hold: 0 });
    onTap(this.list, (button) => this.table.remove(button.closest('.wx-row')), { selector: '.wx-delete', hold: 0 });

    this.render();
  }

  /* The rows, the unit and the switch, from what is kept. */
  render() {
    this.list.replaceChildren();
    cities().forEach((city, index) => {
      const row = document.createElement('li');
      row.className = 'wx-row';
      row.dataset.index = String(index);
      row.innerHTML =
        `<button class="wx-remove" type="button" aria-label="Delete ${escapeHtml(city.name)}"></button>` +
        `<span class="wx-row__name t t--bold">${escapeHtml(city.name)}</span>` +
        '<span class="wx-grabber" aria-hidden="true"></span>' +
        '<button class="wx-delete" type="button"><span class="t t--bold">Delete</span></button>';
      this.list.appendChild(row);
    });
    this.table.setEditing(true);
    const celsius = isCelsius();
    this.units.classList.toggle('is-celsius', celsius);
    this.units.querySelector('.wx-unit--f').setAttribute('aria-checked', String(!celsius));
    this.units.querySelector('.wx-unit--c').setAttribute('aria-checked', String(celsius));
    this.toggle.set(localWeather());
  }

  /* Turned away: an offer of Delete is taken back. */
  rest() {
    this.table.withdraw();
  }

  destroy() {
    this.table.destroy();
  }
}
