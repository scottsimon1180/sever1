/* Stopwatch: the time run in tall white figures, this lap's in small ones
 * over it, two glass buttons, and the laps in rows beneath.
 *
 * At rest the buttons are Start and Reset -- Reset greyed until there is
 * something to reset, as on the capture. Running, they are Stop and Lap.
 * Lap writes this lap's time on a new row at the head of the list and
 * starts the lap's clock again.
 *
 * It runs whether or not Clock is in front, or open at all: what is kept is
 * the moment it was started (js/clock-store.js), on the steady clock that
 * setting the phone's time does not move.
 */

import { steadyNow } from '../../js/clock.js';
import {
  lapStopwatch, resetStopwatch, startStopwatch, stopStopwatch, stopwatch,
} from '../../js/clock-store.js';
import { stopwatchText } from './format.js';
import { onTap } from './taps.js';

const FRAME = 33;     // ms between redraws while it runs: tenths are all it shows
const MIN_ROWS = 12;  // empty rows under the laps, enough for any screen

export class Stopwatch {
  constructor(el) {
    this.el = el;
    this.ticker = 0;
    this.visible = false;
    el.classList.add('clock-sw');
    el.innerHTML =
      '<div class="clock-sw__top">' +
        '<span class="clock-sw__lap t t--bold"></span>' +
        '<span class="clock-sw__total t t--bold"></span>' +
        '<button class="clock-glass clock-sw__left" type="button"><span class="clock-glass__label t t--bold"></span></button>' +
        '<button class="clock-glass clock-sw__right" type="button"><span class="clock-glass__label t t--bold"></span></button>' +
      '</div>' +
      '<div class="clock-sw__laps"><ul class="clock-sw__rows"></ul></div>';
    this.lapEl = el.querySelector('.clock-sw__lap');
    this.totalEl = el.querySelector('.clock-sw__total');
    this.left = el.querySelector('.clock-sw__left');
    this.right = el.querySelector('.clock-sw__right');
    this.rows = el.querySelector('.clock-sw__rows');

    onTap(this.left, () => {
      if (stopwatch().startedAt === null) startStopwatch(steadyNow());
      else stopStopwatch(steadyNow());
    }, { hold: 0 });
    onTap(this.right, () => {
      const watch = stopwatch();
      if (watch.startedAt !== null) lapStopwatch(steadyNow());
      else if (watch.elapsed > 0 || watch.laps.length) resetStopwatch();
    }, { hold: 0 });

    this.render();
  }

  /* The buttons and the laps, from what is kept. */
  render() {
    const watch = stopwatch();
    const running = watch.startedAt !== null;
    const used = watch.elapsed > 0 || watch.laps.length > 0;
    this.setButton(this.left, running ? 'Stop' : 'Start', running ? 'red' : 'green', true);
    this.setButton(this.right, running ? 'Lap' : 'Reset', 'silver', running || used);

    const laps = watch.laps.map((ms, i) =>
      '<li class="clock-lap">' +
        `<span class="clock-lap__name t t--bold">lap ${i + 1}</span>` +
        `<span class="clock-lap__time t t--bold">${stopwatchText(ms)}</span></li>`).reverse();
    const blanks = Math.max(0, MIN_ROWS - laps.length);
    this.rows.innerHTML = laps.join('') + '<li class="clock-lap"></li>'.repeat(blanks);
    this.draw();
    this.run();
  }

  setButton(button, label, colour, enabled) {
    button.querySelector('.clock-glass__label').textContent = label;
    button.dataset.colour = colour;
    button.classList.toggle('is-disabled', !enabled);
  }

  /* The two clocks, as they stand this instant. */
  draw() {
    const watch = stopwatch();
    const run = watch.startedAt === null ? 0 : Math.max(0, steadyNow() - watch.startedAt);
    const total = stopwatchText(watch.elapsed + run);
    const lap = stopwatchText(watch.lapElapsed + run);
    if (this.totalEl.textContent !== total) {
      this.totalEl.textContent = total;
      /* Past the hour it is longer: set smaller, to stay in the panel. */
      this.totalEl.classList.toggle('is-long', total.length > 7);
    }
    if (this.lapEl.textContent !== lap) this.lapEl.textContent = lap;
  }

  run() {
    window.clearInterval(this.ticker);
    this.ticker = 0;
    if (!this.visible || stopwatch().startedAt === null) return;
    this.ticker = window.setInterval(() => this.draw(), FRAME);
  }

  show() {
    this.visible = true;
    this.draw();
    this.run();
  }

  hide() {
    this.visible = false;
    this.run();
  }

  storeChanged(what) {
    if (what === 'stopwatch') this.render();
  }

  relayout() {}

  destroy() {
    window.clearInterval(this.ticker);
  }
}
