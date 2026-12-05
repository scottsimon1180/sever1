/* A banner: a notification as it arrives, at the top of the screen.
 *
 * iOS 6's rolled into the place of the status bar like the next face of a
 * prism -- the bar turning up and away as the banner turned in from below --
 * stayed about five seconds, and rolled back. The simulator has no status
 * bar of its own to turn away, so the banner turns in alone, about its top
 * edge, over the top of the screen; BannerRollGradient shades it as it
 * turns, as it did.
 *
 * A tap opens its app. A drag down pulls Notification Center, the sheet
 * coming with the finger (js/notification-center.js). One at a time: a
 * second arriving while the first is up takes its place, the first rolling
 * away as it comes.
 *
 * Every timing is a judgement; the five seconds are from reviews of the
 * day, which timed it at "about five".
 */

import { appName } from '../apps.js';
import { now as clockNow } from '../clock.js';
import { escapeHtml, tileHtml } from '../icon-view.js';
import { reducedMotion, settled } from '../motion.js';

const TIMING = { roll: 420, stay: 5000 };
const ROLL_CURVE = 'cubic-bezier(0.3, 0.1, 0.3, 1)';
const SLOP = 8;       /* px before a touch on it is a pull */
const FLASH = 90;     /* ms a tap keeps it lit */

export class Banner {
  /* hooks: { scale(), onTap(item), onPull(pointerEvent) -> taken } */
  constructor(el, hooks) {
    this.el = el;
    this.hooks = hooks;
    this.item = null;
    this.face = null;
    this.timer = 0;
    this.token = 0;
    this.bind();
  }

  /* `item` rolls in, in place of whatever is up. */
  show(item) {
    const { el } = this;
    const leaving = this.face;
    this.token += 1;
    window.clearTimeout(this.timer);
    this.item = item;

    const face = document.createElement('div');
    face.className = 'banner__face';
    face.innerHTML =
      '<span class="banner__glass"></span>' +
      `<span class="banner__icon">${tileHtml(item.app, { date: clockNow() })}</span>` +
      `<p class="banner__title">${escapeHtml(item.title)}</p>` +
      `<p class="banner__text">${escapeHtml(item.message || item.subtitle || appName(item.app))}</p>` +
      '<span class="banner__shade"></span>';
    el.hidden = false;
    el.appendChild(face);
    this.face = face;
    this.measure();

    if (leaving) this.roll(leaving, false).then(() => leaving.remove());
    this.roll(face, true);
    const token = this.token;
    this.timer = window.setTimeout(() => { if (token === this.token) this.dismiss(); }, TIMING.roll + TIMING.stay);
  }

  /* Where each weight's baseline falls in its line, in this browser: read
     off two probes set at 200px, once, the first time a banner is up. */
  measure() {
    if (this.measured) return;
    for (const weight of ['regular', 'bold']) {
      const probe = document.createElement('span');
      probe.style.cssText = 'position:absolute;top:0;left:0;font-size:200px;line-height:200px;' +
        `white-space:nowrap;opacity:0;pointer-events:none;font-weight:${weight === 'bold' ? 700 : 400}`;
      probe.innerHTML = 'Hg<i style="display:inline-block;width:1px;height:0"></i>';
      this.el.appendChild(probe);
      const top = probe.lastElementChild.offsetTop;
      if (top > 0) {
        this.el.style.setProperty(`--k-${weight}`, String((top - 100) / 200));
        this.measured = true;
      }
      probe.remove();
    }
  }

  /* A face turns in from lying back flat, or out to it, about its top edge;
     the shade over it comes and goes with the turn. Says when it is done. */
  roll(face, arriving) {
    if (reducedMotion()) return Promise.resolve();
    const flat = 'perspective(600px) rotateX(-90deg)';
    const up = 'perspective(600px) rotateX(0deg)';
    const options = { duration: TIMING.roll, easing: ROLL_CURVE, fill: 'both' };
    const shade = face.querySelector('.banner__shade');
    const anims = [
      face.animate(arriving
        ? [{ transform: flat, opacity: 0 }, { opacity: 1, offset: 0.15 }, { transform: up, opacity: 1 }]
        : [{ transform: up, opacity: 1 }, { opacity: 1, offset: 0.85 }, { transform: flat, opacity: 0 }], options),
      shade.animate(arriving ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }], options),
    ];
    return settled(anims, TIMING.roll);
  }

  /* It rolls away; `immediate` takes it down at once. */
  dismiss({ immediate = false } = {}) {
    const face = this.face;
    this.token += 1;
    window.clearTimeout(this.timer);
    this.item = null;
    this.face = null;
    if (!face) return;
    const gone = () => {
      face.remove();
      if (!this.face) this.el.hidden = true;
    };
    if (immediate) {
      [...this.el.children].forEach((child) => child.remove());
      this.el.hidden = true;
      return;
    }
    this.roll(face, false).then(gone);
  }

  /* A tap, or a pull. Press feedback is a class, as everywhere. */
  bind() {
    const { el } = this;
    let touch = null;

    el.addEventListener('pointerdown', (event) => {
      if (touch || !this.item || (event.pointerType === 'mouse' && event.button !== 0)) return;
      event.preventDefault();
      touch = { id: event.pointerId, x: event.clientX, y: event.clientY, item: this.item };
      el.classList.add('is-pressed');
    });

    window.addEventListener('pointermove', (event) => {
      if (!touch || event.pointerId !== touch.id) return;
      const dx = event.clientX - touch.x;
      const dy = event.clientY - touch.y;
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      const down = dy > 0 && dy >= Math.abs(dx);
      touch = null;
      el.classList.remove('is-pressed');
      /* Downward, the sheet takes the finger and the banner goes. */
      if (down && this.hooks.onPull(event)) this.dismiss({ immediate: true });
    });

    const end = (event, cancelled) => {
      if (!touch || event.pointerId !== touch.id) return;
      const { item } = touch;
      touch = null;
      window.setTimeout(() => el.classList.remove('is-pressed'), cancelled ? 0 : FLASH);
      if (cancelled || this.item !== item) return;
      this.dismiss();
      this.hooks.onTap(item);
    };
    window.addEventListener('pointerup', (event) => end(event, false));
    window.addEventListener('pointercancel', (event) => end(event, true));
  }
}
