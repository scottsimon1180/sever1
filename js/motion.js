/* Small pieces of motion shared by the lock screen and power-off. */

export const EASE_OUT = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)';   // a thrown thing slowing
export const EASE_IN = 'cubic-bezier(0.55, 0.085, 0.68, 0.53)';   // a dropped thing speeding up
export const UIKIT_EASE = 'cubic-bezier(0.25, 0.1, 0.25, 1)';     // UIView's default curve

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export const reducedMotion = () =>
  Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

export const pause = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

/* Wait for animations to end -- or for a timer, since a backgrounded tab, or
   a throttled preview pane, can leave `finished` pending indefinitely. */
export function settled(animations, ms) {
  const done = animations.filter(Boolean).map((a) => a.finished.catch(() => {}));
  return Promise.race([Promise.all(done), pause(ms + 80)]);
}

/* The current translation of an element, read mid-animation. */
export function translation(el) {
  const value = getComputedStyle(el).transform;
  if (!value || value === 'none') return { x: 0, y: 0 };
  const m = new DOMMatrixReadOnly(value);
  return { x: m.m41, y: m.m42 };
}

/* The Home screen's scale, --s, as js/layout.js last set it: on the element
   itself, so it is read from there and the page's styles are not worked out
   again to learn it -- AssistiveTouch's button asks at every move of the
   finger dragging it. */
export const scaleOf = (device) =>
  parseFloat(device.style.getPropertyValue('--s')) ||
  parseFloat(getComputedStyle(device).getPropertyValue('--s')) || 1;
