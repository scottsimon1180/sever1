/* What is on Notification Center's linen: the widgets, and under them an
 * app's notifications to a section.
 *
 * Drawn from the bulletin board (js/notifications.js) each time the sheet
 * comes down and whenever the board changes while it is down. A section is
 * its header -- the app's icon and name, and the X that becomes Clear -- and
 * its rows. A row tapped sends the sheet up and its app forward; the X,
 * tapped, offers Clear, and Clear clears the section. A touch anywhere else
 * takes the offer back, as on the phone.
 *
 * The widgets are not this module's. Each was a bundle beside its app on the
 * phone, a "wee app", and is a module in its app's folder here:
 *
 *   apps/<id>/widget.js    default-exports { mount(root, ctx), show(),
 *                          hide(), unmount() }; ctx.launch(id) opens an app,
 *                          ctx.pt() is a point in pixels
 *   apps/<id>/widget.css   its stylesheet, every rule under .wee--<id>
 *
 * so that SpringBoard imports no app and no app imports another. They are
 * fetched the first time the sheet is to be seen.
 */

import { appName } from '../apps.js';
import { now as clockNow, onClockChange, uses24Hour } from '../clock.js';
import { escapeHtml, tileHtml } from '../icon-view.js';
import { clearApp, find, onNotificationsChange, sections, stamp } from '../notifications.js';

/* The widgets, in the order they stand: Weather, then Stocks, as on the
   owner's capture. (Share -- "Tap to Tweet" -- stood between them only on a
   phone signed in to Twitter or Facebook, and is not built.) */
const WIDGETS = ['weather', 'stocks'];

const SLOP = 8;      /* px before a touch on a row is a scroll */
const HOLD = 150;    /* ms a row waits to light, as UIKit held a table's touches */
const FLASH = 90;    /* ms the quickest tap stays lit */

const sheets = new Map();
function stylesheet(href) {
  if (!sheets.has(href)) {
    sheets.set(href, new Promise((resolve) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.addEventListener('load', resolve, { once: true });
      link.addEventListener('error', resolve, { once: true });
      document.head.appendChild(link);
    }));
  }
  return sheets.get(href);
}

export class List {
  /* refs: { root, list, widgets, sections, empty }
     hooks: { scale(), pick(item), launch(id) } */
  constructor(refs, hooks) {
    this.refs = refs;
    this.hooks = hooks;
    this.shown = false;
    this.widgets = [];     // { id, module, root }
    this.minute = 0;
    this.measured = false;

    this.bindRows();
    onNotificationsChange((what) => {
      if (this.shown && what !== 'dnd') this.draw();
    });
    onClockChange(() => { if (this.shown) this.draw(); });
    this.loadWidgets();
  }

  /* The sheet is about to be seen. */
  show() {
    this.shown = true;
    this.measure();
    this.draw();
    this.refs.list.scrollTop = 0;
    this.widgets.forEach(({ module }) => module.show && module.show());
    this.tick();
  }

  /* It has gone. */
  hide() {
    this.shown = false;
    window.clearTimeout(this.minute);
    this.offer(null);
    this.widgets.forEach(({ module }) => module.hide && module.hide());
  }

  /* "11m ago" is a minute older each minute. */
  tick() {
    window.clearTimeout(this.minute);
    if (!this.shown) return;
    const wall = clockNow();
    const wait = 60000 - (wall.getSeconds() * 1000 + wall.getMilliseconds()) + 30;
    this.minute = window.setTimeout(() => {
      this.draw();
      this.tick();
    }, wait);
  }

  /* Where each weight's baseline falls in its line, in this browser: read
     off two probes set at 200px (css/notification-center.css, .t). Once,
     the first time the sheet is laid out. */
  measure() {
    if (this.measured) return;
    const { root } = this.refs;
    const probes = ['regular', 'bold'].map((weight) => {
      const probe = document.createElement('span');
      probe.className = `nc-probe nc-probe--${weight}`;
      probe.dataset.k = weight;
      probe.setAttribute('aria-hidden', 'true');
      probe.innerHTML = 'Hg<i></i>';
      root.appendChild(probe);
      return probe;
    });
    probes.forEach((probe) => {
      const top = probe.lastElementChild.offsetTop;
      if (top > 0) {
        root.style.setProperty(`--k-${probe.dataset.k}`, String((top - 100) / 200));
        this.measured = true;
      }
      probe.remove();
    });
  }

  /* ------------------------------------------------------------- widgets */

  async loadWidgets() {
    const ctx = {
      launch: (id) => this.hooks.launch(id),
      pt: () => this.hooks.scale(),
    };
    for (const id of WIDGETS) {
      const root = document.createElement('div');
      root.className = `wee wee--${id}`;
      this.refs.widgets.appendChild(root);
      try {
        const [module] = await Promise.all([
          import(`../../apps/${id}/widget.js`),
          stylesheet(`apps/${id}/widget.css`),
        ]);
        await module.default.mount(root, ctx);
        this.widgets.push({ id, module: module.default, root });
        if (this.shown && module.default.show) module.default.show();
      } catch (error) {
        console.error(`The ${id} widget could not load:`, error);
        root.remove();
      }
    }
  }

  /* ------------------------------------------------------------ sections */

  draw() {
    const { root, sections: el, empty } = this.refs;
    const wall = clockNow();
    const h24 = uses24Hour();
    const ctx = { date: wall };
    const offered = this.offered;
    const list = sections();

    el.innerHTML = list.map(({ app, items, relative, mark }) => {
      const name = escapeHtml(appName(app));
      return `<section class="nc-section${app === offered ? ' is-clearing' : ''}" data-app="${app}">` +
        '<header class="nc-section__header">' +
          `<span class="nc-section__icon">${tileHtml(app, ctx)}</span>` +
          `<h3 class="t t--bold nc-section__name">${name}</h3>` +
          `<button class="nc-section__clear" type="button" aria-label="Clear ${name}">` +
            '<span class="nc-section__x"><span class="t t--bold">Clear</span></span>' +
          '</button>' +
        '</header>' +
        '<ul class="nc-rows">' +
          items.map((item) => {
            const single = !item.subtitle && !item.message;
            return `<li class="nc-row${single ? ' nc-row--single' : ''}" data-id="${item.id}" role="button" tabindex="-1">` +
              (mark ? `<span class="nc-row__mark nc-row__mark--${mark}"></span>` : '') +
              '<div class="nc-row__head">' +
                `<p class="t t--bold nc-row__title">${escapeHtml(item.title)}</p>` +
                `<p class="t t--bold nc-row__when">${escapeHtml(stamp(item.at, wall.getTime(), { relative, h24 }))}</p>` +
              '</div>' +
              (item.subtitle ? `<p class="t t--bold nc-row__subtitle">${escapeHtml(item.subtitle)}</p>` : '') +
              (item.message ? `<p class="nc-row__message">${escapeHtml(item.message)}</p>` : '') +
            '</li>';
          }).join('') +
        '</ul>' +
      '</section>';
    }).join('');

    const none = list.length === 0;
    root.classList.toggle('is-empty', none);
    /* An SVG element has no .hidden property: the attribute. */
    if (none) empty.removeAttribute('hidden');
    else empty.setAttribute('hidden', '');
    if (offered && !list.some((section) => section.app === offered)) this.offered = null;
  }

  /* Which section's X has become Clear, if any. */
  offer(app) {
    if (this.offered === app) return;
    this.offered = app;
    this.refs.sections.querySelectorAll('.nc-section').forEach((section) => {
      section.classList.toggle('is-clearing', section.dataset.app === app);
    });
  }

  /* One listener for every row and every X: they are drawn again whenever
     the board changes. Press feedback is a class, as everywhere. */
  bindRows() {
    const { list } = this.refs;
    let press = null;

    const drop = () => {
      if (!press) return;
      window.clearTimeout(press.wait);
      press.el.classList.remove('is-pressed');
      press = null;
    };

    list.addEventListener('pointerdown', (event) => {
      if (press || (event.pointerType === 'mouse' && event.button !== 0)) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const clear = target.closest('.nc-section__clear');
      const row = clear ? null : target.closest('.nc-row');
      /* A touch anywhere but on the Clear on offer takes the offer back. */
      const section = (clear || row || target).closest('.nc-section');
      if (this.offered && !(clear && section && section.dataset.app === this.offered)) {
        this.offer(null);
        if (!clear) return;
      }
      const el = clear || row;
      if (!el) return;
      press = { id: event.pointerId, el, clear: Boolean(clear), x: event.clientX, y: event.clientY, at: performance.now(), wait: 0 };
      if (clear) el.classList.add('is-pressed');
      else press.wait = window.setTimeout(() => el.classList.add('is-pressed'), HOLD);
    });

    list.addEventListener('pointermove', (event) => {
      if (!press || event.pointerId !== press.id) return;
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > SLOP * (press.clear ? 2 : 1)) drop();
    });

    list.addEventListener('pointerup', (event) => {
      if (!press || event.pointerId !== press.id) return;
      const { el, clear } = press;
      window.clearTimeout(press.wait);
      press = null;
      el.classList.add('is-pressed');
      window.setTimeout(() => el.classList.remove('is-pressed'), FLASH);
      const section = el.closest('.nc-section');
      if (!section) return;
      if (clear) {
        if (this.offered === section.dataset.app) {
          this.offered = null;
          clearApp(section.dataset.app);
        } else {
          this.offer(section.dataset.app);
        }
        return;
      }
      const item = find(Number(el.dataset.id));
      if (item) this.hooks.pick(item);
    });

    list.addEventListener('pointercancel', (event) => {
      if (press && event.pointerId === press.id) drop();
    });
    list.addEventListener('scroll', drop, { passive: true });
  }
}
