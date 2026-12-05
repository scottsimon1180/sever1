/* A table in Edit, as UITableView had it, for World Clock and Alarm.
 *
 * Edit puts a red disc at the head of every row. A tap on a disc turns it
 * on its side and offers Delete at the row's other end; a tap anywhere
 * else takes the offer back, and that is all that touch does. Delete closes
 * the row up. A swipe across a row offers Delete without Edit, as any
 * table that could delete a row did.
 *
 * Where rows can be put in order (World Clock), each wears a grip at its
 * end while in Edit; a row picked up by its grip rides the finger and the
 * others make way.
 *
 * The owner hands over the list element and says what a row is; this only
 * handles the gestures and calls back.
 */

import { SLOP } from './taps.js';

/* Judgements: UIKit's own are not on any capture. How Delete comes in and
   goes is clock.css's. */
const CLOSE = 250;       // ms: a deleted row closing up
const SETTLE = 200;      // ms: a dropped row sliding into its slot

export class EditableList {
  /* list: the <ul>. options: {
       row: selector for a row
       onDelete(row)        the row has closed up: take it out of the store
       onMove(from, to)     a row was dropped in a new place (optional)
       busy(on)             while something is moving
     } */
  constructor(list, options) {
    this.list = list;
    this.options = options;
    this.editing = false;
    this.offered = null;
    this.spent = false;
    this.drag = null;

    list.addEventListener('pointerdown', (event) => this.down(event), true);
    list.addEventListener('click', (event) => {
      /* A touch that took an offer back is used up. */
      if (this.spent) { event.stopPropagation(); event.preventDefault(); }
    }, true);
    this.onMove = (event) => this.move(event);
    this.onUp = (event) => this.up(event);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
  }

  destroy() {
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);
  }

  rows() {
    return [...this.list.querySelectorAll(this.options.row)];
  }

  setEditing(on) {
    this.withdraw();
    this.editing = on;
    this.list.classList.toggle('is-editing', on);
  }

  /* Offer Delete on `row`, or take the offer back. */
  offer(row) {
    this.withdraw();
    this.offered = row;
    row.classList.add('is-offering');
  }

  withdraw() {
    if (!this.offered) return false;
    this.offered.classList.remove('is-offering');
    this.offered = null;
    return true;
  }

  down(event) {
    this.spent = false;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const row = target.closest(this.options.row);

    if (this.offered) {
      /* Delete itself is the one thing that touch may reach. */
      if (target.closest('.clock-delete') && row === this.offered) return;
      this.withdraw();
      this.spent = true;
      event.stopPropagation();
      event.preventDefault();
      return;
    }
    if (!row) return;

    if (this.editing && target.closest('.clock-grabber') && this.options.onMove) {
      event.preventDefault();
      event.stopPropagation();
      this.pickUp(row, event);
      return;
    }
    /* A swipe may be starting -- but not on a switch, whose thumb is dragged
       the same way. */
    if (!this.editing && !target.closest('.clock-switch')) {
      this.swipe = { id: event.pointerId, row, x0: event.clientX, y0: event.clientY };
    }
  }

  move(event) {
    const swipe = this.swipe;
    if (swipe && event.pointerId === swipe.id) {
      const dx = event.clientX - swipe.x0;
      const dy = event.clientY - swipe.y0;
      if (Math.abs(dy) > SLOP && Math.abs(dy) > Math.abs(dx)) this.swipe = null;
      else if (Math.abs(dx) > SLOP * 3) {
        this.swipe = null;
        this.offer(swipe.row);
        this.spent = true;
      }
    }
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.id) return;
    const dy = Math.max(drag.min, Math.min(drag.max, event.clientY - drag.y0));
    drag.row.style.transform = `translate3d(0, ${dy}px, 0)`;
    const to = Math.max(0, Math.min(drag.rows.length - 1, Math.round(drag.from + dy / drag.height)));
    if (to === drag.to) return;
    drag.to = to;
    drag.rows.forEach((row, i) => {
      if (row === drag.row) return;
      let shift = 0;
      if (drag.from < to && i > drag.from && i <= to) shift = -drag.height;
      if (drag.from > to && i >= to && i < drag.from) shift = drag.height;
      row.style.transform = shift ? `translate3d(0, ${shift}px, 0)` : '';
    });
  }

  up(event) {
    if (this.swipe && event.pointerId === this.swipe.id) this.swipe = null;
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.id) return;
    this.drag = null;
    const { row, from, to, height, rows } = drag;
    row.style.transition = `transform ${SETTLE}ms ease-out`;
    row.style.transform = `translate3d(0, ${(to - from) * height}px, 0)`;
    window.setTimeout(() => {
      rows.forEach((r) => {
        r.style.transition = 'none';
        r.style.transform = '';
      });
      row.classList.remove('is-lifted');
      this.list.classList.remove('is-reordering');
      /* Let the rows land without easing back from where they were. */
      void this.list.offsetHeight;
      rows.forEach((r) => { r.style.transition = ''; });
      this.options.busy(false);
      if (to !== from) this.options.onMove(from, to);
    }, SETTLE);
  }

  pickUp(row, event) {
    const rows = this.rows();
    const from = rows.indexOf(row);
    const height = row.offsetHeight;
    this.options.busy(true);
    this.list.classList.add('is-reordering');
    row.classList.add('is-lifted');
    this.drag = {
      id: event.pointerId, row, rows, from, to: from, height, y0: event.clientY,
      min: -from * height, max: (rows.length - 1 - from) * height,
    };
  }

  /* Delete was tapped on `row`: it closes up, then the owner is told. */
  remove(row) {
    if (row.classList.contains('is-leaving')) return;
    this.offered = null;
    this.options.busy(true);
    row.classList.add('is-leaving');
    row.style.height = `${row.offsetHeight}px`;
    void row.offsetHeight;
    row.style.transition = `height ${CLOSE}ms ease-in-out, opacity ${CLOSE}ms linear`;
    row.style.height = '0px';
    row.style.opacity = '0';
    window.setTimeout(() => {
      this.options.busy(false);
      this.options.onDelete(row);
    }, CLOSE);
  }
}
