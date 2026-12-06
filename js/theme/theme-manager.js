/* Runtime theme state. Theme availability comes from catalog.js; CSS files
 * own the actual visual tokens. */

import { readThemePreferences, writeThemePreference } from "../store/theme-prefs.js";
import { currentLayout, onLayoutChange } from "../ui/layout.js";

const catalog = window.SF_SYMBOLS_THEME_CATALOG;
if (!catalog) throw new Error("Theme catalog was not loaded.");

const listeners = new Set();
const systemScheme = window.matchMedia("(prefers-color-scheme: dark)");
let initialized = false;

const themeFor = (id) => catalog.themes.find((theme) => theme.id === id);

export function themesForLayout(layout = currentLayout()) {
  return catalog.themes.filter((theme) => theme.layouts.includes(layout));
}

function defaultThemeForLayout(layout = currentLayout()) {
  const themes = themesForLayout(layout);
  return themes.find((theme) => theme.id === catalog.defaults[layout]) || themes[0];
}

function supportsAppearance(theme, appearance) {
  if (!theme) return false;
  if (appearance === "auto") {
    return theme.appearances.includes("light") && theme.appearances.includes("dark");
  }
  return theme.appearances.includes(appearance);
}

export function appearanceOptions(themeId = currentChoice().theme) {
  const theme = themeFor(themeId);
  return catalog.appearances.map((appearance) => ({
    ...appearance,
    available: supportsAppearance(theme, appearance.id),
  }));
}

function validChoice(layout, requested = {}) {
  const themes = themesForLayout(layout);
  const fallback = defaultThemeForLayout(layout);
  const theme = themes.find((candidate) => candidate.id === requested.theme) || fallback;
  if (!theme) throw new Error("No theme is registered for the " + layout + " layout.");

  const appearance = supportsAppearance(theme, requested.appearance)
    ? requested.appearance
    : "light";
  return { theme: theme.id, appearance };
}

function resolvedMode(appearance) {
  if (appearance !== "auto") return appearance;
  return systemScheme.matches ? "dark" : "light";
}

function updateBrowserChrome() {
  const root = document.documentElement;
  const value = getComputedStyle(root).getPropertyValue("--browser-chrome").trim()
    || getComputedStyle(root).getPropertyValue("--bg").trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && value) meta.content = value;
}

function apply(choice, { persist = false } = {}) {
  const layout = currentLayout();
  const valid = validChoice(layout, choice);
  const mode = resolvedMode(valid.appearance);
  const root = document.documentElement;

  root.dataset.theme = valid.theme;
  root.dataset.appearance = valid.appearance;
  root.dataset.colorMode = mode;
  root.style.colorScheme = mode;

  if (persist) writeThemePreference(layout, valid);
  updateBrowserChrome();
  for (const listener of listeners) listener(currentChoice());
  return valid;
}

export function currentChoice() {
  const root = document.documentElement;
  return {
    layout: currentLayout(),
    theme: root.dataset.theme,
    appearance: root.dataset.appearance,
    colorMode: root.dataset.colorMode,
  };
}

export function selectTheme(id) {
  return apply({ ...currentChoice(), theme: id }, { persist: true });
}

export function selectAppearance(id) {
  return apply({ ...currentChoice(), appearance: id }, { persist: true });
}

export function onThemeChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function initTheme() {
  if (initialized) return;
  initialized = true;

  const layout = currentLayout();
  const preferences = readThemePreferences();
  apply(preferences[layout] || currentChoice());

  systemScheme.addEventListener("change", () => {
    if (currentChoice().appearance === "auto") apply(currentChoice());
  });

  onLayoutChange(() => {
    const nextLayout = currentLayout();
    const nextPreferences = readThemePreferences();
    apply(nextPreferences[nextLayout] || {});
  });
}
