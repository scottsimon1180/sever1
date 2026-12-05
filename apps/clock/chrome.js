/* UIKit's furniture, as much of it as Clock stands on.
 *
 *   NavStack   a UINavigationController: one bar over a stack of pages. A
 *              push slides the pages a screen and crossfades the bar's
 *              items, as Settings' and Notes' do.
 *   present    a modal view controller: a whole screen that rises from the
 *              bottom edge over everything, the tab bar included, and goes
 *              back down when it is dismissed.
 *
 * Settings and Notes each have their own; an app imports no other app.
 */

import { UIKIT_EASE, reducedMotion, settled } from '../../js/motion.js';
import { escapeHtml, onTap } from './taps.js';

/* Judgements, and the other apps' own: UIKit's push, and its modal. */
const PUSH = 350;
const RISE = 400;

/* A bar button: { label, kind, onTap }. `kind` is 'plain' (the slate
   button: Edit, Cancel), 'done' (the blue one: Save, Set, Done), 'add' (the
   slate button with UIKit's + on it) or 'back'. */
function buttonHtml(spec, side) {
  if (!spec) return '';
  const kind = spec.kind || 'plain';
  const label = kind === 'add' ? '' : `<span class="clock-navbtn__label">${escapeHtml(spec.label || '')}</span>`;
  return `<button class="clock-navbtn clock-navbtn--${kind} clock-navbtn--${side}" type="button" ` +
    `data-label="${escapeHtml(spec.label || '')}"` +
    `${kind === 'add' ? ` aria-label="${escapeHtml(spec.label || 'Add')}"` : ''}>${label}</button>`;
}

export class NavStack {
  /* `host` gets the bar and the pages. `busy(on)` is told while a push or
     a pop is under way, so nothing under it takes a touch. */
  constructor(host, { busy = () => {} } = {}) {
    this.host = host;
    this.busy = busy;
    this.stack = [];
    host.classList.add('clock-stack');
    host.innerHTML = '<header class="clock-nav"></header><div class="clock-pages"></div>';
    this.bar = host.querySelector('.clock-nav');
    this.pages = host.querySelector('.clock-pages');
    /* On a desktop a click on a bar button would take the focus from a
       field under it before the tap could say what it meant. */
    this.bar.addEventListener('mousedown', (event) => event.preventDefault());
  }

  get top() {
    return this.stack[this.stack.length - 1] || null;
  }

  /* A page is { title, left, right, back, el, shown(), hidden() }: `el` its
     content; `left` and `right` its bar buttons; `back` true to wear a Back
     button that pops it ("Back", as on the capture of Sound). */
  makeEntry(page) {
    const item = document.createElement('div');
    item.className = 'clock-nav__item';
    const holder = document.createElement('section');
    holder.className = 'clock-page';
    holder.appendChild(page.el);
    const entry = { page, item, holder };
    this.fill(entry);
    return entry;
  }

  fill(entry) {
    const { page, item } = entry;
    const left = page.back ? { label: 'Back', kind: 'back', onTap: () => this.pop() } : page.left;
    item.innerHTML =
      buttonHtml(left, 'left') +
      `<h1 class="clock-nav__title t t--bold">${escapeHtml(page.title || '')}</h1>` +
      buttonHtml(page.right, 'right');
    entry.title = item.querySelector('.clock-nav__title');
    entry.leftEl = item.querySelector('.clock-navbtn--left');
    entry.rightEl = item.querySelector('.clock-navbtn--right');
    if (entry.leftEl && left && left.onTap) onTap(entry.leftEl, () => left.onTap(), { hold: 0 });
    if (entry.rightEl && page.right && page.right.onTap) onTap(entry.rightEl, () => page.right.onTap(), { hold: 0 });
  }

  /* Change the top page's bar: its title or its buttons. */
  update(changes) {
    const entry = this.top;
    if (!entry) return;
    Object.assign(entry.page, changes);
    this.fill(entry);
    this.layout();
  }

  setRoot(page) {
    this.stack.forEach((entry) => { entry.item.remove(); entry.holder.remove(); });
    const entry = this.makeEntry(page);
    this.stack = [entry];
    this.bar.appendChild(entry.item);
    this.pages.appendChild(entry.holder);
    this.layout();
  }

  /* A title is centred on the bar unless a button is in its way; then it is
     centred in what they leave, and cut short with an ellipsis if it must
     be. */
  layout() {
    const width = this.bar.clientWidth;
    if (!width) return;
    this.stack.forEach((entry) => {
      const { title, leftEl, rightEl } = entry;
      const pt = parseFloat(getComputedStyle(this.host).getPropertyValue('--app-s')) || 1;
      const gap = 6 * pt;
      const from = leftEl ? leftEl.offsetLeft + leftEl.offsetWidth + gap : gap;
      const to = rightEl ? rightEl.offsetLeft - gap : width - gap;
      title.style.maxWidth = '';
      title.style.left = '0px';
      const natural = title.offsetWidth;
      let left = (width - natural) / 2;
      if (left < from || left + natural > to) {
        const room = Math.max(0, to - from);
        title.style.maxWidth = `${room}px`;
        left = from + Math.max(0, (room - Math.min(natural, room)) / 2);
      }
      /* UIKit put a title on a whole point, and not quite in the middle:
         on five captures -- World Clock, Alarm, Add Alarm, Edit Alarm,
         Sound -- it stands between half a point and a point and a half
         left of the bar's true middle. This is that, to half a point. */
      title.style.left = `${Math.floor(left / pt - 0.5) * pt}px`;
    });
  }

  async slide(under, over, forward) {
    if (reducedMotion()) return;
    const width = this.pages.clientWidth;
    const here = 'translate3d(0, 0, 0)';
    const at = (x) => `translate3d(${x}px, 0, 0)`;
    const options = { duration: PUSH, easing: UIKIT_EASE, fill: 'both', direction: forward ? 'normal' : 'reverse' };
    /* Written for a push; a pop is the same thing backwards. */
    const anims = [
      under.holder.animate([{ transform: here }, { transform: at(-width) }], options),
      over.holder.animate([{ transform: at(width) }, { transform: here }], options),
      under.item.animate([{ transform: here, opacity: 1 }, { transform: at(-width * 0.35), opacity: 0 }], options),
      over.item.animate([{ transform: at(width * 0.5), opacity: 0 }, { transform: here, opacity: 1 }], options),
    ];
    await settled(anims, PUSH);
    anims.forEach((a) => a.cancel());
  }

  async push(page) {
    if (this.moving) return;
    this.moving = true;
    this.busy(true);
    const under = this.top;
    const over = this.makeEntry(page);
    this.stack.push(over);
    this.bar.appendChild(over.item);
    this.pages.appendChild(over.holder);
    this.layout();
    if (page.shown) page.shown();
    await this.slide(under, over, true);
    under.item.hidden = true;
    under.holder.classList.add('is-away');
    this.busy(false);
    this.moving = false;
  }

  async pop() {
    if (this.moving || this.stack.length < 2) return;
    this.moving = true;
    this.busy(true);
    const over = this.stack.pop();
    const under = this.top;
    if (over.page.hidden) over.page.hidden();
    under.item.hidden = false;
    under.holder.classList.remove('is-away');
    this.layout();
    if (under.page.shown) under.page.shown();
    await this.slide(under, over, false);
    over.item.remove();
    over.holder.remove();
    this.busy(false);
    this.moving = false;
  }
}

/* Raise `el`, a whole screen, from the bottom edge of `layer`. Resolves
   once it is up with the way to send it back down, which resolves in turn
   when it has gone and been taken away. `busy(on)` as above. */
export async function present(layer, el, { busy = () => {} } = {}) {
  el.classList.add('clock-modal');
  layer.appendChild(el);
  const down = 'translate3d(0, 100%, 0)';
  const up = 'translate3d(0, 0, 0)';
  busy(true);
  if (!reducedMotion()) {
    const rise = el.animate([{ transform: down }, { transform: up }], { duration: RISE, easing: UIKIT_EASE });
    await settled([rise], RISE);
  }
  busy(false);

  let gone = false;
  return async function dismiss() {
    if (gone) return;
    gone = true;
    busy(true);
    const focused = document.activeElement;
    if (focused && el.contains(focused) && focused.blur) focused.blur();
    if (!reducedMotion()) {
      const fall = el.animate([{ transform: up }, { transform: down }],
        { duration: RISE, easing: UIKIT_EASE, fill: 'forwards' });
      await settled([fall], RISE);
    }
    el.remove();
    busy(false);
  };
}
