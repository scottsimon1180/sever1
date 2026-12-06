/* Theme metadata is a classic script because it is needed synchronously in
 * <head>, before CSS and the ES-module graph load. This is the single source
 * of truth for theme availability, defaults, labels, and supported modes. */
(function defineThemeCatalog() {
  "use strict";

  const catalog = {
    themes: [
      {
        id: "ios18",
        label: "iOS 18",
        icon: "iphone",
        layouts: ["mobile"],
        appearances: ["light", "dark"],
        stylesheet: "css/themes/mobile/ios18.css",
      },
      {
        id: "ios6",
        label: "iOS 6",
        icon: "iphone.gen1",
        /* The phone app of 2012 and the iPad split view of the same year are
           one design in two families, so one entry carries both and the
           stylesheet declares a block per layout. */
        layouts: ["mobile", "desktop"],
        /* iOS 6 had no dark mode. Light is the only implemented palette, so
           Dark and Auto stay disabled for this theme; see docs/themes.md. */
        appearances: ["light"],
        stylesheet: "css/themes/shared/ios6.css",
      },
      {
        id: "ipados",
        label: "iPadOS",
        icon: "ipad.landscape",
        layouts: ["desktop"],
        appearances: ["light", "dark"],
        stylesheet: "css/themes/desktop/ipados.css",
      },
      {
        id: "macos",
        label: "macOS",
        icon: "desktopcomputer",
        layouts: ["desktop"],
        appearances: ["light", "dark"],
        stylesheet: "css/themes/desktop/macos.css",
      },
    ],
    appearances: [
      { id: "light", label: "Light", icon: "sun.max" },
      { id: "dark", label: "Dark", icon: "moon" },
      { id: "auto", label: "Auto", icon: "circle.lefthalf.filled" },
    ],
    defaults: {
      mobile: "ios18",
      desktop: "ipados",
    },
  };

  const deepFreeze = (value) => {
    if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
    for (const child of Object.values(value)) deepFreeze(child);
    return Object.freeze(value);
  };

  window.SF_SYMBOLS_THEME_CATALOG = deepFreeze(catalog);
}());
