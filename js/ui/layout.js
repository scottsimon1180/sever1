/* Which of the two UIs is active.
 *
 * bootstrap.js fixes this from stable device signals before the body is
 * parsed. Viewport rotation and resizing are deliberately not layout signals:
 * a phone remains the phone navigation stack in both orientations. */

export const currentLayout = () =>
  document.documentElement.dataset.layout === "desktop" ? "desktop" : "mobile";

export const isDesktop = () => currentLayout() === "desktop";

/* Kept as the one subscription point for modules that must resynchronize if a
 * future explicit layout preference changes without a reload. */
export function onLayoutChange(fn) {
  window.addEventListener("sf-symbols-layoutchange", (event) => {
    fn(event.detail?.layout === "desktop");
  });
}
