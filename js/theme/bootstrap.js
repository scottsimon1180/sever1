/* Synchronous visual bootstrap.
 *
 * It fixes the layout family for this page load, restores that layout's theme
 * preference, and selects the one layout stylesheet before <body> is parsed.
 * Phone detection deliberately uses a stable device signal rather than the
 * viewport width, so rotating a phone never turns it into the desktop UI. */
(function bootstrapVisualState() {
  "use strict";

  const catalog = window.SF_SYMBOLS_THEME_CATALOG;
  if (!catalog) throw new Error("Theme catalog must load before theme bootstrap.");

  const root = document.documentElement;
  const PREFERENCES_KEY = "sf8.themePreferences.v1";
  const LAYOUT_KEY = "sf8.layoutPreference.v1";

  function readJson(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function readLayoutPreference() {
    try {
      const value = window.localStorage.getItem(LAYOUT_KEY);
      return value === "mobile" || value === "desktop" ? value : "auto";
    } catch {
      return "auto";
    }
  }

  function automaticLayout() {
    if (navigator.userAgentData?.mobile === true) return "mobile";

    const userAgent = navigator.userAgent || "";
    if (/iPhone|iPod|Windows Phone/i.test(userAgent)) return "mobile";
    if (/Android/i.test(userAgent) && /Mobile/i.test(userAgent)) return "mobile";

    /* The fallback covers browsers without User-Agent Client Hints. Using the
       shortest screen side makes the result invariant under rotation. A touch
       laptop has a fine pointer or a much larger short side, so remains desktop. */
    const coarsePhone =
      window.matchMedia("(hover: none) and (pointer: coarse)").matches &&
      Math.min(window.screen.width, window.screen.height) <= 600;
    return coarsePhone ? "mobile" : "desktop";
  }

  const layoutPreference = readLayoutPreference();
  const layout = layoutPreference === "auto" ? automaticLayout() : layoutPreference;
  const availableThemes = catalog.themes.filter((theme) =>
    theme.layouts.includes(layout)
  );
  const defaultTheme = availableThemes.find((theme) =>
    theme.id === catalog.defaults[layout]
  ) || availableThemes[0];

  if (!defaultTheme) throw new Error("No theme is registered for the " + layout + " layout.");

  const saved = readJson(PREFERENCES_KEY, {});
  /* `typeof null` is "object". A manually cleared or corrupted nested choice
     must fall back to the layout default rather than aborting this synchronous
     bootstrap and leaving a desktop browser on the HTML's mobile fallback. */
  const storedChoice = saved && saved[layout];
  const savedChoice = storedChoice && typeof storedChoice === "object" &&
    !Array.isArray(storedChoice) ? storedChoice : {};
  const theme = availableThemes.find((candidate) => candidate.id === savedChoice.theme)
    || defaultTheme;

  const supportsAppearance = (id) => id === "auto"
    ? theme.appearances.includes("light") && theme.appearances.includes("dark")
    : theme.appearances.includes(id);
  const appearance = supportsAppearance(savedChoice.appearance)
    ? savedChoice.appearance
    : "light";

  const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const colorMode = appearance === "auto"
    ? (systemDark ? "dark" : "light")
    : appearance;

  root.dataset.layout = layout;
  root.dataset.theme = theme.id;
  root.dataset.appearance = appearance;
  root.dataset.colorMode = colorMode;
  root.style.colorScheme = colorMode;

  const layoutStylesheet = document.getElementById("app-layout-stylesheet");
  if (!layoutStylesheet) throw new Error("Layout stylesheet link is missing.");
  layoutStylesheet.href = "css/layouts/" + layout + ".css";

  window.SF_SYMBOLS_VISUAL_BOOTSTRAP = Object.freeze({
    layout,
    layoutPreference,
    theme: theme.id,
    appearance,
    colorMode,
  });
}());
