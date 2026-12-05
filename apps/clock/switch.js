/* Clock's own copy of Settings' switch.js: an app imports no other app.
 *
 * UISwitch, iOS 6's ON/OFF switch, in UIKit's own pieces
 * (images/uikit/switch-*.png): a 79x27pt pill, a blue track saying ON and a
 * white one saying OFF that slide through it together, its inset shadow,
 * and the 29pt thumb.
 *
 * A tap flips it. The thumb can also be dragged, and let go it runs to
 * whichever side it is nearer, as on iOS 6.
 */

const SLOP = 8;   /* px before a touch is a drag */

export function createSwitch({ on, label, onChange }) {
  const el = document.createElement('span');
  el.className = 'clock-switch';
  el.setAttribute('role', 'switch');
  el.setAttribute('tabindex', '0');
  el.setAttribute('aria-label', label);
  el.innerHTML =
    '<span class="clock-switch__track">' +
      '<span class="clock-switch__on"></span><span class="clock-switch__off"></span>' +
      '<span class="clock-switch__label clock-switch__label--on">ON</span>' +
      '<span class="clock-switch__label clock-switch__label--off">OFF</span>' +
    '</span>' +
    '<span class="clock-switch__shadow"></span>' +
    '<span class="clock-switch__thumb"></span>';

  let value = on;
  let drag = null;

  /* --p is where the thumb is: 0 off, 1 on. */
  const show = (p, animate) => {
    el.classList.toggle('is-moving', !animate);
    el.style.setProperty('--p', String(p));
  };
  const set = (v, notify) => {
    const changed = v !== value;
    value = v;
    el.setAttribute('aria-checked', String(value));
    show(value ? 1 : 0, true);
    if (changed && notify) onChange(value);
  };
  set(on, false);

  el.addEventListener('pointerdown', (event) => {
    if (drag || (event.pointerType === 'mouse' && event.button !== 0)) return;
    try {
      el.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    drag = { id: event.pointerId, x0: event.clientX, moved: false, p: value ? 1 : 0 };
    el.classList.add('is-pressed');
  });

  el.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x0;
    if (!drag.moved && Math.abs(dx) < SLOP) return;
    drag.moved = true;
    /* The thumb travels the switch's width less its own. */
    const travel = el.clientWidth * (50 / 79);
    drag.p = Math.min(1, Math.max(0, (value ? 1 : 0) + dx / travel));
    show(drag.p, false);
  });

  const finish = (event, cancelled) => {
    if (!drag || event.pointerId !== drag.id) return;
    const { moved, p } = drag;
    drag = null;
    el.classList.remove('is-pressed');
    if (cancelled) set(value, false);
    else if (moved) set(p >= 0.5, true);
    else set(!value, true);
  };
  el.addEventListener('pointerup', (event) => finish(event, false));
  el.addEventListener('pointercancel', (event) => finish(event, true));

  el.addEventListener('keydown', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    set(!value, true);
  });

  return { el, set: (v) => set(v, false) };
}
