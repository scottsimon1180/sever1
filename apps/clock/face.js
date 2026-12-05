/* The analog clock in a World Clock row: Apple's 77pt "traditional
 * numbered" face, white by day and black by night, under its three hands.
 *
 * The face is a picture; the hands are drawings (the framework keeps them
 * as PDFs, which the importer redraws as SVG), each turned about its own
 * pivot. Where each pivots was fitted against the captures, and is in
 * clock.css beside the hand's size.
 */

import { handAngles, isNight } from './format.js';

const ART = 'images/clock';

export function createFace() {
  const el = document.createElement('span');
  el.className = 'clock-face';
  el.innerHTML =
    '<img class="clock-face__base" alt="" draggable="false">' +
    '<img class="clock-face__hand clock-face__hand--hour" alt="" draggable="false">' +
    '<img class="clock-face__hand clock-face__hand--minute" alt="" draggable="false">' +
    `<img class="clock-face__hand clock-face__hand--second" alt="" draggable="false" src="${ART}/hand-second.svg">`;
  const [base, hour, minute, second] = el.children;
  let night = null;
  let shown = '';

  return {
    el,
    /* Show `date`, a wall-clock time in a Date's local fields. */
    set(date) {
      const dark = isNight(date);
      if (dark !== night) {
        night = dark;
        el.classList.toggle('clock-face--night', dark);
        base.src = `${ART}/face-${dark ? 'night' : 'day'}.png`;
        hour.src = `${ART}/hand-hour${dark ? '-night' : ''}.svg`;
        minute.src = `${ART}/hand-minute${dark ? '-night' : ''}.svg`;
      }
      const angles = handAngles(date);
      const key = `${angles.hour}|${angles.minute}|${angles.second}`;
      if (key === shown) return;
      shown = key;
      hour.style.setProperty('--a', `${angles.hour}deg`);
      minute.style.setProperty('--a', `${angles.minute}deg`);
      second.style.setProperty('--a', `${angles.second}deg`);
    },
  };
}
