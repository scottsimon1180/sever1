/* UISlider, drawn with UIKit's own pieces (images/uikit/slider-*.png): the
 * blue track up to the handle, the white one after it, the silver handle.
 *
 * As on iOS 6, only the handle can be dragged -- a touch on the track does
 * nothing -- and it moves with the finger rather than jumping to it. A
 * double tap on the handle puts the slider back to its default, which is
 * the owner's own addition.
 *
 * With `step` (a fraction of the track) the handle locks to the notches it
 * makes, under the finger as well as on release; the arrow keys move a notch.
 */

const SLOP = 8;            /* px before a touch on the handle is a drag */
const DOUBLE_TAP = 350;    /* ms between two taps that make a double tap */

export function createSlider({ value, onInput, onChange, onReset, step = 0 }) {
  const el = document.createElement('div');
  el.className = 'ui-slider';
  el.innerHTML =
    '<span class="ui-slider__min"></span>' +
    '<span class="ui-slider__max"></span>' +
    '<span class="ui-slider__handle" role="slider" aria-valuemin="0" aria-valuemax="100" tabindex="0"></span>';
  const handle = el.querySelector('.ui-slider__handle');

  let current = value;
  let drag = null;
  let lastTap = 0;

  const set = (v) => {
    const snapped = step ? Math.round(v / step) * step : v;
    current = Math.min(1, Math.max(0, snapped));
    el.style.setProperty('--v', String(current));
    handle.setAttribute('aria-valuenow', String(Math.round(current * 100)));
  };
  set(value);

  handle.addEventListener('pointerdown', (event) => {
    if (drag || (event.pointerType === 'mouse' && event.button !== 0)) return;
    try {
      handle.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    drag = { id: event.pointerId, x0: event.clientX, v0: current, moved: false };
    handle.classList.add('is-pressed');
  });

  handle.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x0;
    if (!drag.moved && Math.abs(dx) < SLOP) return;
    drag.moved = true;
    const travel = el.clientWidth - handle.offsetWidth;
    if (travel <= 0) return;
    const before = current;
    set(drag.v0 + dx / travel);
    if (current !== before) onInput(current);
  });

  const finish = (event, cancelled) => {
    if (!drag || event.pointerId !== drag.id) return;
    const { moved, v0 } = drag;
    drag = null;
    handle.classList.remove('is-pressed');
    if (cancelled) {
      if (current !== v0) {
        set(v0);
        onInput(current);
        onChange(current);
      }
      return;
    }
    if (moved) {
      lastTap = 0;
      onChange(current);
      return;
    }
    const now = event.timeStamp;
    if (lastTap && now - lastTap < DOUBLE_TAP) {
      lastTap = 0;
      const v = onReset();
      if (typeof v === 'number') set(v);
    } else {
      lastTap = now;
    }
  };

  handle.addEventListener('pointerup', (event) => finish(event, false));
  handle.addEventListener('pointercancel', (event) => finish(event, true));

  /* The arrow keys, for a keyboard. */
  handle.addEventListener('keydown', (event) => {
    const key = step || 0.05;
    const delta = { ArrowLeft: -key, ArrowDown: -key, ArrowRight: key, ArrowUp: key }[event.key];
    if (!delta) return;
    event.preventDefault();
    set(current + delta);
    onChange(current);
  });

  return { el, set };
}
