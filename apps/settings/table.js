/* Taps, the way UIKit takes them, and the small helpers every page shares.
 *
 * A finger that lands on a table row does not light it at once: it may be
 * the start of a scroll, and UIKit held a table's touches back 150ms to find
 * out. A button lights the moment it is touched. Either lets go on any move
 * past the slop, a cancel, or a scroll, and fires when the finger lifts on
 * it. Press feedback is `.is-pressed`, never :active.
 *
 * A handler that returns true keeps its row lit -- it pushed a page, and the
 * row stays selected until that page is popped (see `deselect`). Otherwise a
 * quick tap stays lit just long enough to be seen.
 */

export const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const SLOP = 8;       /* px before a touch is a scroll, as everywhere else */
const FLASH = 120;    /* ms a quick tap stays lit; a judgement */

/* Taps on `el`, or with `selector` on whichever match inside it. */
export function onTap(el, handler, { selector = null, hold = 150 } = {}) {
  let press = null;

  const release = () => {
    if (!press) return;
    window.clearTimeout(press.timer);
    press.wiring.abort();
    press.target.classList.remove('is-pressed');
    press = null;
  };

  el.addEventListener('pointerdown', (event) => {
    if (press || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const target = selector ? event.target.closest(selector) : el;
    if (!target || !el.contains(target) || target.closest('.is-disabled')) return;
    const wiring = new AbortController();
    press = { target, id: event.pointerId, x0: event.clientX, y0: event.clientY, timer: 0, wiring };
    if (hold) press.timer = window.setTimeout(() => target.classList.add('is-pressed'), hold);
    else target.classList.add('is-pressed');

    window.addEventListener('pointermove', (move) => {
      if (!press || move.pointerId !== press.id) return;
      if (Math.abs(move.clientX - press.x0) >= SLOP || Math.abs(move.clientY - press.y0) >= SLOP) release();
    }, { signal: wiring.signal });

    window.addEventListener('pointerup', (up) => {
      if (!press || up.pointerId !== press.id) return;
      const tapped = selector ? up.target.closest?.(selector) === press.target : el.contains(up.target);
      const { target: pressed } = press;
      release();
      if (!tapped) return;
      pressed.classList.add('is-pressed');
      const keep = handler(pressed, up) === true;
      if (!keep) {
        if (hold) window.setTimeout(() => pressed.classList.remove('is-pressed'), FLASH);
        else pressed.classList.remove('is-pressed');
      }
    }, { signal: wiring.signal });

    window.addEventListener('pointercancel', (cancel) => {
      if (press && cancel.pointerId === press.id) release();
    }, { signal: wiring.signal });
  });

  el.addEventListener('keydown', (event) => {
    if ((event.key !== 'Enter' && event.key !== ' ') || event.repeat) return;
    const target = selector ? event.target.closest(selector) : el;
    if (!target || !el.contains(target) || target.closest('.is-disabled')) return;
    event.preventDefault();
    handler(target, event);
  });

  /* Scroll events do not bubble, but they are seen on the way down. */
  el.addEventListener('scroll', release, { capture: true, passive: true });
}

/* A page coming back into view lets go of the row that pushed the page
   over it, fading as UIKit deselected it. */
export function deselect(el) {
  el.querySelectorAll('.is-pressed').forEach((row) => row.classList.remove('is-pressed'));
}

/* A table page: the pinstriped ground and the scrolling content on it. */
export function tablePage(html, className = '') {
  const el = document.createElement('section');
  el.className = `settings-page ${className}`.trim();
  el.innerHTML = `<div class="settings-page__content">${html}</div>`;
  return el;
}

/* A row: an icon or a photo if it has one, a label, a value in UIKit's
   blue-grey if it has one, and a disclosure chevron unless `chevron` is
   false. A `button` row is only its label, centred -- Reset's. A row with
   an `id` is one a tap acts on. */
export const cellHtml = ({ id, label, icon, thumb, value, chevron = true, button = false }) => {
  const kind = [
    thumb && 'settings-cell--thumb',
    !icon && !thumb && 'settings-cell--text',
    value !== undefined && 'settings-cell--value',
    button && 'settings-cell--button',
  ].filter(Boolean).map((name) => ` ${name}`).join('');
  return `<li class="settings-cell${kind}"${id ? ` data-row="${id}" role="button" tabindex="0"` : ''}>` +
    (icon ? `<img class="settings-cell__icon" src="${icon}" alt="" draggable="false">` : '') +
    (thumb ? `<span class="settings-cell__thumb">${thumb}</span>` : '') +
    `<span class="settings-cell__label">${escapeHtml(label)}</span>` +
    (value !== undefined ? `<span class="settings-cell__value">${escapeHtml(value)}</span>` : '') +
    (chevron && !button ? '<span class="settings-cell__chevron" aria-hidden="true"></span>' : '') +
  '</li>';
};

/* A group of rows on one card. */
export const groupHtml = (rows) => `<ul class="settings-group">${rows.map(cellHtml).join('')}</ul>`;
