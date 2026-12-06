/* Theme and appearance settings.
 *
 * The same dialog is a toolbar popover in the desktop layout and a bottom
 * sheet from the phone home screen. Theme options are filtered by layout;
 * unsupported appearances remain visible but disabled until their CSS exists
 * and catalog.js declares support. */

import { $, escapeHtml } from "../lib/dom.js";
import { indexOfName, renderSvg } from "../data/sheet-loader.js";
import {
  HISTORY_RETENTION_OPTIONS, clearHistory, historyRetention,
  onHistoryChanged, setHistoryRetention,
} from "../store/history.js";
import { isDesktop, onLayoutChange } from "./layout.js";
import { setPopupBars } from "./system-bars.js";
import {
  appearanceOptions,
  currentChoice,
  onThemeChange,
  selectAppearance,
  selectTheme,
  themesForLayout,
} from "../theme/theme-manager.js";

const GAP = 8;

let menu = null;
let scrim = null;
let buttons = [];
let activeButton = null;
let historyFeedbackTimer = 0;

const glyph = (name) => {
  const index = indexOfName(name);
  return index === -1 ? "" : renderSvg(index);
};

function themesHtml() {
  const chosen = currentChoice();
  return themesForLayout().map((theme) =>
    '<button class="settings__theme" type="button" data-group="theme"' +
      ' data-id="' + escapeHtml(theme.id) + '" aria-pressed="' +
      (chosen.theme === theme.id) + '">' +
      glyph(theme.icon) + "<span>" + escapeHtml(theme.label) + "</span>" +
    "</button>"
  ).join("");
}

function appearancesHtml() {
  const chosen = currentChoice();
  return appearanceOptions(chosen.theme).map((appearance) =>
    '<button class="settings__appearance" type="button" data-group="appearance"' +
      ' data-id="' + escapeHtml(appearance.id) + '" aria-pressed="' +
      (chosen.appearance === appearance.id) + '"' +
      (appearance.available ? "" : ' disabled title="Not available for this theme"') +
      ">" + glyph(appearance.icon) + "<span>" +
      escapeHtml(appearance.label) + "</span></button>"
  ).join("");
}

function renderOptions() {
  $("settings-themes").innerHTML = themesHtml();
  $("settings-appearances").innerHTML = appearancesHtml();
}

function historyOptionsHtml() {
  return HISTORY_RETENTION_OPTIONS.map((option) =>
    '<option value="' + escapeHtml(option.id) + '">' +
      escapeHtml(option.label) +
    "</option>"
  ).join("");
}

function syncHistorySettings() {
  const select = $("settings-history-retention");
  if (!select.options.length) select.innerHTML = historyOptionsHtml();
  select.value = historyRetention();
}

function setHistoryButtonGlyph(name) {
  const icon = $("settings-clear-history").querySelector("svg");
  if (icon) icon.outerHTML = glyph(name);
}

function resetHistoryFeedback() {
  clearTimeout(historyFeedbackTimer);
  historyFeedbackTimer = 0;
  const button = $("settings-clear-history");
  if (!button) return;
  button.classList.remove("settings__history-clear--cleared");
  $("settings-clear-history-label").textContent = "Clear History";
  setHistoryButtonGlyph("trash");
}

function showHistoryCleared() {
  resetHistoryFeedback();
  $("settings-clear-history").classList.add("settings__history-clear--cleared");
  $("settings-clear-history-label").textContent = "Cleared";
  setHistoryButtonGlyph("checkmark");
  historyFeedbackTimer = setTimeout(resetHistoryFeedback, 1500);
}

function setExpanded(expanded) {
  for (const opener of buttons) {
    opener.setAttribute("aria-expanded", String(expanded && opener === activeButton));
  }
}

function place() {
  if (!isDesktop() || !activeButton) {
    menu.style.top = "";
    menu.style.right = "";
    return;
  }
  const rect = activeButton.getBoundingClientRect();
  menu.style.top = Math.round(rect.bottom + GAP) + "px";
  menu.style.right =
    Math.max(8, Math.round(document.documentElement.clientWidth - rect.right)) + "px";
}

function openMenu(opener) {
  if (!menu.hidden) return;
  activeButton = opener;
  renderOptions();
  syncHistorySettings();
  place();
  menu.hidden = false;
  scrim.hidden = isDesktop();
  // The desktop popover dims nothing, so only the phone sheet touches the bars.
  if (!isDesktop()) setPopupBars("settings", true, { scrim });
  menu.setAttribute("aria-modal", String(!isDesktop()));
  setExpanded(true);

  const current = menu.querySelector('[data-group="theme"][aria-pressed="true"]') ||
    menu.querySelector("button:not(:disabled)");
  if (current) current.focus({ preventScroll: true });
}

function closeMenu(restoreFocus = false) {
  if (menu.hidden) return;
  menu.hidden = true;
  scrim.hidden = true;
  setPopupBars("settings", false);
  menu.removeAttribute("aria-modal");
  resetHistoryFeedback();
  setExpanded(false);
  if (restoreFocus && activeButton?.isConnected) {
    activeButton.focus({ preventScroll: true });
  }
  activeButton = null;
}

function trapFocus(event) {
  const focusable = Array.from(menu.querySelectorAll(
    "button:not(:disabled), select:not(:disabled)"
  ))
    .filter((element) => element.offsetParent !== null);
  if (focusable.length === 0) return;

  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

/** While the menu is up, the grid's keys stand down. */
export const isSettingsOpen = () => menu !== null && !menu.hidden;

export function initSettingsMenu() {
  menu = $("settings");
  scrim = $("settings-scrim");
  buttons = [$("settings-open"), $("mobile-settings-open")].filter(Boolean);

  for (const opener of buttons) {
    const icon = opener.querySelector("svg");
    if (icon && indexOfName("gearshape") !== -1) {
      icon.outerHTML = glyph("gearshape");
    }
    opener.addEventListener("click", () => {
      if (menu.hidden) openMenu(opener);
      else closeMenu();
    });
  }

  renderOptions();
  syncHistorySettings();
  resetHistoryFeedback();

  $("settings-history-retention").addEventListener("change", (event) => {
    setHistoryRetention(event.currentTarget.value);
  });

  $("settings-clear-history").addEventListener("click", () => {
    clearHistory();
    showHistoryCleared();
  });

  menu.addEventListener("click", (event) => {
    const option = event.target.closest("button[data-group]");
    if (!option || option.disabled) return;

    if (option.dataset.group === "theme") selectTheme(option.dataset.id);
    else selectAppearance(option.dataset.id);

    const selected = menu.querySelector(
      '[data-group="' + option.dataset.group + '"][aria-pressed="true"]'
    );
    if (selected) selected.focus({ preventScroll: true });
  });

  scrim.addEventListener("click", () => closeMenu(true));
  $("settings-close").addEventListener("click", () => closeMenu(true));

  document.addEventListener("pointerdown", (event) => {
    if (menu.hidden || !isDesktop()) return;
    if (menu.contains(event.target) || buttons.some((item) => item.contains(event.target))) {
      return;
    }
    closeMenu();
  }, true);

  document.addEventListener("keydown", (event) => {
    if (menu.hidden) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeMenu(true);
    } else if (event.key === "Tab" && !isDesktop()) {
      trapFocus(event);
    }
  }, true);

  menu.addEventListener("focusout", (event) => {
    if (!isDesktop()) return;
    const next = event.relatedTarget;
    if (next && !menu.contains(next) && !buttons.includes(next)) closeMenu();
  });

  window.addEventListener("resize", () => {
    if (!menu.hidden) place();
  });

  onThemeChange(() => {
    if (!menu.hidden) renderOptions();
  });

  onHistoryChanged(() => {
    if (!menu.hidden) syncHistorySettings();
  });

  onLayoutChange(() => closeMenu());
}
