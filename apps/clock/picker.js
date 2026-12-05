/* Clock's own copy of Settings' picker.js (an app imports no other app),
 * with three things added. A fixed word beside a wheel's number, for the
 * timer's drums. The opaque band UIKit draws across a drum under its
 * numbers (UIPickerViewSelectionBar), which is what the glass bar lies
 * over: without it the bar comes out pale, and with it the bar is the
 * captures' to a level. And the shading and the glass are each drum's own,
 * with the divider's glass between them, as UIKit's pieces are cut.
 *
 * UIPickerView, as UIDatePicker draws it, in UIKit's own pieces
 * (images/uikit/picker-*.png): a 216pt strip along the bottom of the screen,
 * its drums side by side in a box in the middle, 2pt apart, the dark ground
 * showing between them. On each drum, the band across its middle row, its
 * numbers, the shading that turns it into a cylinder and the glass bar;
 * over everything, the frame, whose outer edge is stretched out to the
 * sides of the screen. The timer's drums are the same thing in
 * UITimerPicker's pieces (`className`).
 *
 * A column is { items, width, align, pad, small, loop, value, disabled,
 * unit, unitAt }: its labels; its width and the label's inset from the
 * aligned edge, in points; `small` for 20pt labels (AM/PM) instead of 24pt;
 * `loop` for a wheel that goes round (hours, minutes, months, days) rather
 * than stopping at its ends (AM/PM, years); the row it rests on;
 * `disabled(i)` for rows drawn grey that it will not rest on (the 31st of a
 * short month); and `unit(i)`, the word that stands still in the bar beside
 * whichever number is under it -- "hours", "mins" -- `unitAt` points in
 * from the wheel's left.
 *
 * A wheel follows the finger, carries on after a flick, and settles on the
 * nearest row; a tap on a row above or below the bar turns it there. Rows
 * are drawn only near the bar, reused as it turns, so a looping wheel is
 * endless. Settled on a new row, it calls onChange(column, row).
 */

const ROW = 44;          /* pt: the bar's height, and the rows' pitch */
const MIDDLE = 108;      /* pt: the bar's centre, half of 216 */
const GAP = 2;           /* pt between drums, measured */
const DRAWN = 3;         /* rows drawn on either side of the middle */
const SLOP = 8;          /* px before a touch is a turn, as everywhere else */
const STRETCH = 0.35;    /* how far a stopped wheel follows past its end */

/* Judgements: UIKit's own numbers are not in the capture. */
const TAP_TIME = 250;          /* ms to turn one row after a tap or a slow let-go */
const PER_ROW = 60;            /* ms more for every row after the first */
const FLICK_TIME = 300;        /* ms of finger speed a flick carries on for */
const LONGEST = 1400;          /* ms: no settle takes longer */

const mod = (i, n) => ((i % n) + n) % n;
const easeOut = (p) => 1 - (1 - p) ** 3;

/* The next frame, or a timer where frames are not being drawn: an
   animation must still end in a background tab or a throttled pane. */
function nextFrame(fn) {
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    window.clearTimeout(timer);
    fn();
  };
  const raf = requestAnimationFrame(go);
  const timer = window.setTimeout(go, 34);
  return () => {
    done = true;
    cancelAnimationFrame(raf);
    window.clearTimeout(timer);
  };
}

class Wheel {
  constructor(picker, column, index) {
    this.picker = picker;
    this.index = index;
    this.col = column;
    this.offset = column.value;
    this.value = column.value;
    this.drag = null;
    this.stop = null;

    this.el = document.createElement('div');
    this.el.className = `clock-picker__wheel clock-picker__wheel--${column.align || 'left'}` +
      (column.small ? ' clock-picker__wheel--small' : '');
    this.el.style.setProperty('--w', String(column.width));
    this.el.style.setProperty('--pad', String(column.pad || 0));
    this.rows = Array.from({ length: DRAWN * 2 + 1 }, () => {
      const row = document.createElement('span');
      row.className = 'clock-picker__row';
      this.el.appendChild(row);
      return row;
    });

    /* Over the numbers: the cylinder's shading, then the glass. */
    ['shade', 'glass'].forEach((name) => {
      const layer = document.createElement('span');
      layer.className = `clock-picker__${name}`;
      this.el.appendChild(layer);
    });

    if (column.unit) {
      this.unit = document.createElement('span');
      this.unit.className = 'clock-picker__unit';
      this.unit.style.setProperty('--at', String(column.unitAt || 0));
      this.el.appendChild(this.unit);
    }

    this.el.addEventListener('pointerdown', (event) => this.down(event));
    this.el.addEventListener('pointermove', (event) => this.move(event));
    this.el.addEventListener('pointerup', (event) => this.up(event));
    this.el.addEventListener('pointercancel', (event) => this.up(event, true));
    this.draw();
  }

  get count() {
    return this.col.items.length;
  }

  get busy() {
    return Boolean(this.drag || this.stop);
  }

  disabled(i) {
    return Boolean(this.col.disabled && this.col.disabled(i));
  }

  /* The rows around the middle, each moved to where the wheel has turned
     it. Labels change only when a row comes round again. */
  draw() {
    const h = ROW * this.picker.scale();
    const base = Math.round(this.offset);
    this.rows.forEach((row, k) => {
      const i = base + k - DRAWN;
      const valid = this.col.loop || (i >= 0 && i < this.count);
      const label = valid ? this.col.items[mod(i, this.count)] : '';
      if (row.textContent !== label) row.textContent = label;
      row.classList.toggle('is-disabled', valid && this.disabled(mod(i, this.count)));
      row.style.transform = `translate3d(0, ${(i - this.offset) * h}px, 0)`;
    });
    if (this.unit) {
      const at = this.col.loop ? base : Math.min(this.count - 1, Math.max(0, base));
      const word = this.col.unit(mod(at, this.count));
      if (this.unit.textContent !== word) this.unit.textContent = word;
    }
  }

  halt() {
    if (this.stop) this.stop();
    this.stop = null;
  }

  down(event) {
    if (this.drag || (event.pointerType === 'mouse' && event.button !== 0)) return;
    this.halt();
    try {
      this.el.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    this.drag = {
      id: event.pointerId,
      y0: event.clientY,
      from: this.offset,
      moved: false,
      samples: [{ t: event.timeStamp, y: event.clientY }],
    };
  }

  move(event) {
    const { drag } = this;
    if (!drag || event.pointerId !== drag.id) return;
    const dy = event.clientY - drag.y0;
    if (!drag.moved && Math.abs(dy) < SLOP) return;
    drag.moved = true;
    let offset = drag.from - dy / (ROW * this.picker.scale());
    if (!this.col.loop) {
      const last = this.count - 1;
      if (offset < 0) offset *= STRETCH;
      else if (offset > last) offset = last + (offset - last) * STRETCH;
    }
    this.offset = offset;
    this.draw();
    drag.samples.push({ t: event.timeStamp, y: event.clientY });
    while (drag.samples.length > 2 && event.timeStamp - drag.samples[0].t > 100) drag.samples.shift();
  }

  up(event, cancelled = false) {
    const { drag } = this;
    if (!drag || event.pointerId !== drag.id) return;
    this.drag = null;
    const h = ROW * this.picker.scale();
    let target = Math.round(this.offset);
    let speed = 0;   /* rows per ms, the way the wheel is turning */

    if (!drag.moved && !cancelled) {
      /* A tap turns the row tapped to the bar. */
      const top = this.el.getBoundingClientRect().top;
      target += Math.round((event.clientY - top - MIDDLE * this.picker.scale()) / h);
    } else if (!cancelled) {
      const first = drag.samples[0];
      const last = drag.samples[drag.samples.length - 1];
      const dt = last.t - first.t;
      if (dt > 0 && event.timeStamp - last.t < 80) speed = -(last.y - first.y) / dt / h;
      target = Math.round(this.offset + speed * FLICK_TIME);
    }
    this.turnTo(this.settleOn(target), speed);
  }

  /* Where a wheel may come to rest: within its ends, and not on a row it
     draws grey -- the day goes back to the last one the month has. */
  settleOn(target) {
    let i = this.col.loop ? target : Math.min(this.count - 1, Math.max(0, target));
    for (let n = 0; n < this.count && this.disabled(mod(i, this.count)); n += 1) i -= 1;
    return i;
  }

  /* Turn to row `target`, starting at `speed` if the finger left it moving:
     an ease-out whose opening pace matches the finger's. */
  turnTo(target, speed = 0) {
    this.halt();
    const from = this.offset;
    const distance = Math.abs(target - from);
    if (distance < 0.001) {
      this.rest(target);
      return;
    }
    let duration = TAP_TIME + PER_ROW * Math.max(0, distance - 1);
    if (Math.abs(speed) > 0.0005) duration = (3 * distance) / Math.abs(speed);
    duration = Math.min(LONGEST, Math.max(TAP_TIME, duration));
    const start = performance.now();
    const step = () => {
      const p = Math.min(1, (performance.now() - start) / duration);
      this.offset = from + (target - from) * easeOut(p);
      this.draw();
      if (p < 1) this.stop = nextFrame(step);
      else {
        this.stop = null;
        this.rest(target);
      }
    };
    this.stop = nextFrame(step);
  }

  rest(target) {
    const value = mod(target, this.count);
    /* A looping wheel is brought back round to its first lap. */
    this.offset = this.col.loop ? value : target;
    this.draw();
    if (value !== this.value) {
      this.value = value;
      this.picker.changed(this.index, value);
    }
  }

  /* From outside: the clock turned over, or the column changed. The short
     way round, animated or not. Left alone while a finger has it. */
  set(value, animate) {
    if (this.busy) return;
    this.value = value;
    if (!animate) {
      this.offset = value;
      this.draw();
      return;
    }
    let target = value;
    if (this.col.loop) {
      const base = Math.round(this.offset);
      target = base + mod(value - base + Math.floor(this.count / 2), this.count) - Math.floor(this.count / 2);
    }
    this.turnTo(target);
  }
}

export function createPicker({ columns, onChange, className = '' }) {
  const el = document.createElement('div');
  el.className = `clock-picker${className ? ` ${className}` : ''}`;
  el.innerHTML =
    '<div class="clock-picker__box"></div>' +
    '<div class="clock-picker__gaps"></div>' +
    '<div class="clock-picker__frame clock-picker__frame--left"></div>' +
    '<div class="clock-picker__frame clock-picker__frame--middle"></div>' +
    '<div class="clock-picker__frame clock-picker__frame--right"></div>';
  const box = el.querySelector('.clock-picker__box');
  const gaps = el.querySelector('.clock-picker__gaps');
  let wheels = [];

  const picker = {
    el,
    /* Pixels per point, read off the app's scale. */
    scale: () => parseFloat(getComputedStyle(el).getPropertyValue('--app-s')) || 1,
    changed: (column, value) => onChange(column, value),

    /* New drums: time and date want different ones. */
    setColumns(next) {
      wheels.forEach((wheel) => wheel.halt());
      box.replaceChildren();
      wheels = next.map((column, i) => new Wheel(picker, column, i));
      wheels.forEach((wheel) => box.appendChild(wheel.el));
      const width = next.reduce((sum, column) => sum + column.width, 0) + GAP * (next.length - 1);
      el.style.setProperty('--box', String(width));
      /* The glass where it crosses the dark between two drums. */
      gaps.replaceChildren();
      let at = 0;
      next.slice(0, -1).forEach((column) => {
        at += column.width;
        const gap = document.createElement('span');
        gap.style.setProperty('--at', String(at));
        gaps.appendChild(gap);
        at += GAP;
      });
    },

    /* Each wheel to its row, those a finger has left alone. */
    setValues(values, { animate = false } = {}) {
      values.forEach((value, i) => wheels[i] && wheels[i].set(value, animate));
    },

    /* Redraw: which rows are grey may have changed, or the scale. */
    refresh() {
      wheels.forEach((wheel) => wheel.draw());
    },

    get busy() {
      return wheels.some((wheel) => wheel.busy);
    },

    /* Where each wheel is, or is on its way to. */
    get values() {
      return wheels.map((wheel) => wheel.value);
    },

    destroy() {
      wheels.forEach((wheel) => wheel.halt());
      if (observer) observer.disconnect();
    },
  };

  picker.setColumns(columns);
  /* The scale can only be read once the picker is on screen, and changes
     with it: redraw whenever it is laid out afresh. */
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => picker.refresh()) : null;
  if (observer) observer.observe(el);
  return picker;
}
