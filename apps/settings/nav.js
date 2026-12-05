/* Settings' UINavigationController: one bar, a stack of pages, and iOS 6's
 * push and pop.
 *
 * A page is { el, title, backTitle, full, statusBar, willAppear(),
 * destroy() }. `title` is the bar's; `backTitle` is what the Back button on
 * the page pushed after it says, if not the title -- and a page with neither
 * gives "Back", as UIKit did. A `full` page covers the bar and the whole
 * screen (the wallpaper preview), and may colour the status bar its own way.
 *
 * Pushing, the new page slides in from the right as the old one slides out
 * to the left, and in the bar the new title slides in from the right while
 * the old one slides left and fades. A full page slides in over everything,
 * the bar and the page under it sliding out to the left together. Pop is the
 * same in reverse. While a push or pop runs, touches are ignored.
 */

import { UIKIT_EASE, reducedMotion, settled } from '../../js/motion.js';
import { escapeHtml, onTap } from './table.js';

const DURATION = 350;   /* ms: UINavigationController's push; a judgement */

export class Nav {
  constructor(root, ctx) {
    this.root = root;
    this.ctx = ctx;
    this.bar = root.querySelector('.settings-bar');
    this.pages = root.querySelector('.settings-pages');
    this.stack = [];
    this.busy = false;
  }

  get top() {
    return this.stack[this.stack.length - 1];
  }

  /* The pixel size of `n` iOS 6 points, at the app's scale. */
  pt(n) {
    return n * (parseFloat(getComputedStyle(this.root).getPropertyValue('--app-s')) || 1);
  }

  /* The bar's items for a page: its Back button, saying what the page under
     it is called, and its title. */
  makeItem(page) {
    const under = this.stack[this.stack.length - 1];
    const item = document.createElement('div');
    item.className = 'settings-bar__item';
    let back = '';
    if (under) {
      const label = (under.backTitle ?? under.title) || 'Back';
      back = '<button class="settings-back" type="button">' +
        `<span class="settings-back__label">${escapeHtml(label)}</span></button>`;
    }
    /* A page may bring a button for the bar's right end -- Edit, on
       Notifications -- as `right: { label, done, onTap }`. */
    const right = page.right
      ? `<button class="settings-navbtn${page.right.done ? ' settings-navbtn--done' : ''}" type="button">` +
        `<span class="settings-navbtn__label">${escapeHtml(page.right.label)}</span></button>`
      : '';
    item.innerHTML = back + `<h1 class="settings-bar__title">${escapeHtml(page.title || '')}</h1>` + right;
    const button = item.querySelector('.settings-back');
    if (button) onTap(button, () => this.pop(), { hold: 0 });
    const action = item.querySelector('.settings-navbtn');
    if (action) onTap(action, () => page.right.onTap(), { hold: 0 });
    return item;
  }

  /* The right-hand button says something else: Edit becomes Done, in
     UIKit's blue. */
  setRight(page, { label, done = false }) {
    const action = page.item && page.item.querySelector('.settings-navbtn');
    if (!action) return;
    page.right = { ...page.right, label, done };
    action.classList.toggle('settings-navbtn--done', done);
    action.querySelector('.settings-navbtn__label').textContent = label;
  }

  /* A title is centred on the bar unless that would put it under the Back
     button; then it starts 10pt clear of it, and is cut short with an
     ellipsis if it still does not fit. Measured off "Brightness &
     Wallpaper", which starts 10pt after Back and ends 20pt from the edge. */
  layoutTitle(item) {
    const title = item.querySelector('.settings-bar__title');
    const back = item.querySelector('.settings-back');
    const width = this.bar.clientWidth;
    title.style.left = '0px';
    title.style.width = 'auto';
    /* Rounded up: scrollWidth rounds a 263.4px title down to 263, and the
       box it is given then ends in an ellipsis. */
    const natural = Math.ceil(title.getBoundingClientRect().width + 0.5);
    const edge = this.pt(10);
    const start = back ? back.offsetLeft + back.offsetWidth + edge : edge;
    const left = Math.max((width - natural) / 2, start);
    title.style.left = `${left}px`;
    title.style.width = `${Math.min(natural, width - left - edge)}px`;
  }

  /* The first page, with no animation. */
  setRoot(page) {
    this.stack = [];
    this.add(page);
  }

  add(page) {
    if (!page.full) {
      page.item = this.makeItem(page);
      this.bar.appendChild(page.item);
      this.layoutTitle(page.item);
    }
    (page.full ? this.root : this.pages).appendChild(page.el);
    this.stack.push(page);
    this.ctx.setStatusBar(page.statusBar || null);
  }

  /* Everything about the page under a full page that slides with it. */
  under(page) {
    return page.full ? [page.el, this.bar] : [page.el];
  }

  async push(page) {
    if (this.busy) return;
    this.busy = true;
    this.root.classList.add('is-navigating');
    const from = this.top;
    page.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.add(page);
    const w = this.root.clientWidth;
    const anims = [];
    if (!reducedMotion()) {
      const slide = (el, a, b) => el.animate(
        [{ transform: `translate3d(${a}px, 0, 0)` }, { transform: `translate3d(${b}px, 0, 0)` }],
        { duration: DURATION, easing: UIKIT_EASE });
      anims.push(slide(page.el, w, 0));
      if (page.full) {
        anims.push(slide(from.el, 0, -w), slide(this.bar, 0, -w));
      } else {
        anims.push(slide(from.el, 0, -w));
        anims.push(...this.swapItems(from.item, page.item, w));
      }
    }
    await settled(anims, DURATION);
    from.el.hidden = true;
    if (page.full) this.bar.hidden = true;
    else from.item.hidden = true;
    if (!page.el.contains(document.activeElement)) {
      (page.item?.querySelector('.settings-back') || page.el.querySelector('button, [role="button"], input, [tabindex]'))
        ?.focus({ preventScroll: true });
    }
    this.root.classList.remove('is-navigating');
    this.busy = false;
  }

  async pop() {
    if (this.busy || this.stack.length < 2) return;
    this.busy = true;
    this.root.classList.add('is-navigating');
    const page = this.stack.pop();
    const to = this.top;
    to.el.hidden = false;
    this.bar.hidden = false;
    if (to.item) {
      to.item.hidden = false;
      this.layoutTitle(to.item);
    }
    if (to.willAppear) to.willAppear();
    this.ctx.setStatusBar(to.statusBar || null);
    const w = this.root.clientWidth;
    const anims = [];
    if (!reducedMotion()) {
      const slide = (el, a, b) => el.animate(
        [{ transform: `translate3d(${a}px, 0, 0)` }, { transform: `translate3d(${b}px, 0, 0)` }],
        { duration: DURATION, easing: UIKIT_EASE, fill: 'forwards' });
      anims.push(slide(page.el, 0, w));
      if (page.full) {
        anims.push(slide(to.el, -w, 0), slide(this.bar, -w, 0));
      } else {
        anims.push(slide(to.el, -w, 0));
        anims.push(...this.swapItems(page.item, to.item, -w));
      }
    }
    await settled(anims, DURATION);
    anims.forEach((a) => a.cancel());
    this.remove(page);
    if (page.returnFocus?.isConnected) page.returnFocus.focus({ preventScroll: true });
    else (to.item?.querySelector('.settings-back') || to.el.querySelector('button, [role="button"], input, [tabindex]'))
      ?.focus({ preventScroll: true });
    this.root.classList.remove('is-navigating');
    this.busy = false;
  }

  /* Back to the page `page` sits on, from any depth, sliding only once. */
  async popTo(page) {
    while (this.stack.length > 2 && this.stack[this.stack.length - 2] !== page) {
      const skipped = this.stack.splice(this.stack.length - 2, 1)[0];
      this.remove(skipped);
    }
    await this.pop();
  }

  remove(page) {
    page.el.remove();
    if (page.item) page.item.remove();
    if (page.destroy) page.destroy();
  }

  /* The bar's crossfade: the outgoing title slides half a screen the way the
     page goes and fades, the incoming one slides in from half a screen the
     other way; the Back buttons simply fade. `dir` is the page's travel. */
  swapItems(out, into, dir) {
    const opts = { duration: DURATION, easing: UIKIT_EASE };
    const anims = [
      out.animate([{ opacity: 1 }, { opacity: 0 }], opts),
      into.animate([{ opacity: 0 }, { opacity: 1 }], opts),
    ];
    const outTitle = out.querySelector('.settings-bar__title');
    const inTitle = into.querySelector('.settings-bar__title');
    anims.push(
      outTitle.animate([{ transform: 'translate3d(0, 0, 0)' }, { transform: `translate3d(${-dir / 2}px, 0, 0)` }], opts),
      inTitle.animate([{ transform: `translate3d(${dir / 2}px, 0, 0)` }, { transform: 'translate3d(0, 0, 0)' }], opts));
    return anims;
  }

  /* The screen changed size: every title is placed afresh. */
  relayout() {
    this.stack.forEach((page) => {
      if (page.item && !page.item.hidden) this.layoutTitle(page.item);
      if (page.relayout) page.relayout();
    });
  }

  /* Settings is in front again after a spell in the background
     (js/app-host.js), on the page it was left on. A page that pictures
     something outside the app -- the Home screen's own first page -- draws
     it again, as it may have changed meanwhile (`resume`). */
  resume() {
    this.relayout();
    this.stack.forEach((page) => {
      if (page.resume) page.resume();
    });
  }

  destroy() {
    this.stack.forEach((page) => page.destroy && page.destroy());
    this.stack = [];
  }
}
