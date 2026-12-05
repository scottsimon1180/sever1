/* Timer: two drums for hours and minutes, the lozenge that says what
 * happens When Timer Ends, and the green Start. Started, the drums give way
 * to the time left counting down, and Start to Cancel and Pause.
 *
 * Apple's two launch pictures of it are the layout (Default-clock-timer and
 * -timer-running); the words on them are from iOS 4's capture and iOS 6's
 * strings. The figures of the countdown are on no capture: how they are set
 * is a judgement, and clock.css says so.
 *
 * It counts down whether or not Clock is in front: what is kept is when it
 * ends (js/clock-store.js), on the steady clock, and SpringBoard's ringer
 * (js/alarms.js) is what goes off.
 */

import { steadyNow } from '../../js/clock.js';
import {
  STOP_PLAYING, clearTimer, pauseTimer, resumeTimer, setTimerSeconds, setTimerSound, startTimer, timer,
} from '../../js/clock-store.js';
import { toneName } from '../../js/tones.js';
import { NavStack, present } from './chrome.js';
import { hoursWord, minsWord, timerText } from './format.js';
import { createPicker } from './picker.js';
import { hushTrial, soundList } from './sounds.js';
import { onTap } from './taps.js';

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
const FRAME = 200;   // ms between looks while it counts: seconds are all it shows

export class Timer {
  /* app: { modals, busy(on) } */
  constructor(el, app) {
    this.el = el;
    this.app = app;
    this.ticker = 0;
    this.visible = false;
    el.classList.add('clock-timer');
    el.innerHTML =
      '<div class="clock-timer__top"></div>' +
      '<div class="clock-timer__drums"></div>' +
      '<span class="clock-timer__count t t--bold" hidden></span>' +
      '<button class="clock-lozenge" type="button">' +
        '<span class="clock-lozenge__name t t--bold">When Timer Ends</span>' +
        '<span class="clock-lozenge__value t"></span>' +
        '<span class="clock-lozenge__chevron" aria-hidden="true"></span>' +
      '</button>' +
      '<div class="clock-timer__inset">' +
        '<button class="clock-glass clock-timer__start" type="button" data-colour="green">' +
          '<span class="clock-glass__label t t--bold">Start</span></button>' +
        '<button class="clock-glass clock-timer__cancel" type="button" data-colour="red">' +
          '<span class="clock-glass__label t t--bold">Cancel</span></button>' +
        '<button class="clock-glass clock-timer__pause" type="button" data-colour="silver">' +
          '<span class="clock-glass__label t t--bold"></span></button>' +
      '</div>';
    this.drums = el.querySelector('.clock-timer__drums');
    this.count = el.querySelector('.clock-timer__count');
    this.inset = el.querySelector('.clock-timer__inset');
    this.value = el.querySelector('.clock-lozenge__value');
    this.pause = el.querySelector('.clock-timer__pause');

    const seconds = timer().seconds;
    this.picker = createPicker({
      className: 'clock-picker--timer',
      columns: [
        { items: range(0, 23), width: 120, align: 'right', pad: 76, loop: true, value: Math.floor(seconds / 3600) % 24,
          unit: hoursWord, unitAt: 49 },
        { items: range(0, 59), width: 120, align: 'right', pad: 73, loop: true, value: Math.floor(seconds / 60) % 60,
          unit: minsWord, unitAt: 53 },
      ],
      onChange: () => this.picked(),
    });
    this.drums.appendChild(this.picker.el);

    onTap(el.querySelector('.clock-timer__start'), () => {
      const [h, m] = this.picker.values;
      const ms = Math.max(60, h * 3600 + m * 60) * 1000;
      startTimer(ms, steadyNow());
    }, { hold: 0 });
    onTap(el.querySelector('.clock-timer__cancel'), () => clearTimer(), { hold: 0 });
    onTap(this.pause, () => {
      if (timer().endsAt !== null) pauseTimer(steadyNow());
      else resumeTimer(steadyNow());
    }, { hold: 0 });
    onTap(el.querySelector('.clock-lozenge'), () => this.chooseSound(), { hold: 0 });

    this.render();
  }

  /* A drum came to rest. Nothing at all is not a time to count down: the
     minutes go back to one, as UIDatePicker's countdown did. */
  picked() {
    const [h, m] = this.picker.values;
    if (h === 0 && m === 0) {
      this.picker.setValues([0, 1], { animate: true });
      setTimerSeconds(60);
      return;
    }
    setTimerSeconds(h * 3600 + m * 60);
  }

  render() {
    const t = timer();
    const counting = t.total !== null;
    this.el.classList.toggle('is-counting', counting);
    this.drums.hidden = counting;
    this.count.hidden = !counting;
    this.value.textContent = t.sound === STOP_PLAYING ? 'Stop Playing' : toneName(t.sound);
    if (counting) {
      const paused = t.endsAt === null;
      this.pause.querySelector('.clock-glass__label').textContent = paused ? 'Resume' : 'Pause';
      this.pause.dataset.colour = paused ? 'green' : 'silver';
    }
    this.draw();
    this.run();
  }

  draw() {
    const t = timer();
    if (t.total === null) return;
    /* Running, it has a moment yet until the ringer says it is done. */
    const left = t.endsAt !== null ? Math.max(1, t.endsAt - steadyNow()) : t.remaining;
    const text = timerText(left);
    if (this.count.textContent !== text) {
      this.count.textContent = text;
      this.count.classList.toggle('is-long', text.length > 5);
    }
  }

  run() {
    window.clearInterval(this.ticker);
    this.ticker = 0;
    if (!this.visible || timer().endsAt === null) return;
    this.ticker = window.setInterval(() => this.draw(), FRAME);
  }

  show() {
    this.visible = true;
    this.picker.refresh();
    this.draw();
    this.run();
  }

  hide() {
    this.visible = false;
    this.run();
  }

  storeChanged(what) {
    if (what === 'timer') this.render();
  }

  relayout() {
    this.picker.refresh();
  }

  /* When Timer Ends: the tones, and Stop Playing. Cancel leaves it as it
     was; Set keeps what is checked. */
  async chooseSound() {
    let chosen = timer().sound;
    const el = document.createElement('div');
    el.className = 'clock-editor';
    const nav = new NavStack(el, { busy: this.app.busy });
    const list = soundList({
      selected: chosen,
      stopPlaying: true,
      onChoose: (sound) => { chosen = sound; },
    });
    let dismiss = null;
    const close = () => {
      list.quiet();
      if (dismiss) dismiss();
    };
    nav.setRoot({
      title: 'When Timer Ends',
      el: list.el,
      left: { label: 'Cancel', kind: 'plain', onTap: close },
      right: {
        label: 'Set',
        kind: 'done',
        onTap() {
          setTimerSound(chosen);
          close();
        },
      },
    });
    dismiss = await present(this.app.modals, el, { busy: this.app.busy });
    nav.layout();
  }

  destroy() {
    window.clearInterval(this.ticker);
    this.picker.destroy();
    hushTrial();
  }
}
