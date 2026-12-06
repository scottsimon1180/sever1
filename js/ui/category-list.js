/* The home screen: iOS-style grouped rows, one per category. */

import { $, formatCount, escapeHtml } from "../lib/dom.js";
import { indexOfName, renderSvg } from "../data/sheet-loader.js";
import {
  ALL, FAVORITES, HISTORY, sections, glyphFor, membersOf,
} from "../data/categories.js";
import { favoriteCount, onFavoritesChanged } from "../store/favorites.js";
import { historyCount, onHistoryChanged } from "../store/history.js";
import { goCategory } from "./router.js";
import { currentChoice, onThemeChange } from "../theme/theme-manager.js";

let container = null;
let countCells = new Map();
let rowCells = new Map();
let paintedTheme = "";
/* The selection survives a repaint. The desktop sidebar marks the category the
   canvas is showing, and rebuilding the rows drops the attribute that carries
   it, so the list remembers which row it is and sets it again. */
let activeCategory = "";

/* iOS 6 drew a list icon as a solid white mark on a colored tile, and an
   outline at that size reads as a scratch on one. The cut is a theme's
   decision, so a row asks the library for the filled version of its glyph and
   takes it only if one exists: `desktopcomputer`, `sparkles` and `airplane`
   have no `.fill`, and keep the drawing they already had. */
const FILLED_GLYPH_THEMES = new Set(["ios6"]);

function glyphIndex(category) {
  const name = glyphFor(category);
  if (FILLED_GLYPH_THEMES.has(currentChoice().theme)) {
    const filled = indexOfName(name + ".fill");
    if (filled !== -1) return filled;
  }
  return indexOfName(name);
}

function glyphMarkup(category) {
  const index = glyphIndex(category);
  return index === -1 ? "" : renderSvg(index);
}

function chevronMarkup() {
  const index = indexOfName("chevron.right");
  return index === -1 ? "" : renderSvg(index, "row__chevron");
}

/* A stable styling key for a row, so a theme can address one category without
   reading its display name out of the markup. Only iOS 6 uses it today: it
   paints a colored tile per category off `.row__glyph[data-key]`. Apostrophes
   are dropped rather than becoming a separator, so What's New is `whats-new`,
   and the result is [a-z0-9-] only, which is why it goes into the attribute
   unescaped. A category with no rule of its own simply keeps the theme's
   default tile. */
const keyFor = (category) => category
  .toLowerCase()
  .replace(/['’]/g, "")
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "");

function countFor(category) {
  if (category === FAVORITES) return favoriteCount();
  if (category === HISTORY) return historyCount();
  return membersOf(category).length;
}

/* The rows themselves. Separate from the wiring below because a theme switch
   redraws them: the glyph cut is baked into the markup. */
function paintRows() {
  countCells = new Map();
  rowCells = new Map();
  paintedTheme = currentChoice().theme;

  const chevron = chevronMarkup();
  const parts = [];

  for (const section of sections()) {
    if (section.items.length === 0) continue;

    parts.push('<div class="group">');
    if (section.header) {
      parts.push(
        '<h2 class="group__header">' + escapeHtml(section.header) + "</h2>"
      );
    }
    parts.push('<div class="group__card">');

    for (const category of section.items) {
      const starClass = category === FAVORITES ? " row__glyph--star" : "";
      parts.push(
        '<button class="row" type="button" data-category="' +
          encodeURIComponent(category) + '">' +
          '<span class="row__glyph' + starClass + '" data-key="' +
            keyFor(category) + '">' +
            glyphMarkup(category) +
          "</span>" +
          '<span class="row__label">' + escapeHtml(category) + "</span>" +
          '<span class="row__count" data-count-for="' +
            encodeURIComponent(category) + '">' +
            formatCount(countFor(category)) +
          "</span>" +
          chevron +
        "</button>"
      );
    }

    parts.push("</div></div>");
  }

  container.innerHTML = parts.join("");

  for (const cell of container.querySelectorAll("[data-count-for]")) {
    countCells.set(decodeURIComponent(cell.dataset.countFor), cell);
  }

  for (const row of container.querySelectorAll("[data-category]")) {
    rowCells.set(decodeURIComponent(row.dataset.category), row);
  }

  if (activeCategory) setActiveCategory(activeCategory);
}

export function renderCategoryList() {
  container = $("category-groups");
  paintRows();

  container.addEventListener("click", (event) => {
    const row = event.target.closest("[data-category]");
    if (!row) return;
    goCategory(decodeURIComponent(row.dataset.category));
  });

  // The favorites count is the only one that moves while the app is open.
  onFavoritesChanged(() => {
    const cell = countCells.get(FAVORITES);
    if (cell) cell.textContent = formatCount(favoriteCount());
  });

  onHistoryChanged(() => {
    const cell = countCells.get(HISTORY);
    if (cell) cell.textContent = formatCount(historyCount());
  });

  /* The glyph cut is baked into the markup, so switching to or away from a
     theme that asks for a different one means a new list. Both layouts
     repaint: iOS 6 serves the phone and the desktop alike, and on the desktop
     the marker a repaint would otherwise drop is put back by paintRows. An
     appearance change is not a new cut, so it is not a new list. */
  onThemeChange(() => {
    if (currentChoice().theme === paintedTheme) return;
    paintRows();
  });

  const subtitle = $("home-subtitle");
  const total = membersOf(ALL).length;
  subtitle.textContent = formatCount(total) + " symbols";
}

/**
 * Mark which category the grid is showing. The desktop sidebar draws this as a
 * filled row; the phone list ignores it, since there the list is a screen you
 * have already left by the time a grid is on show.
 */
export function setActiveCategory(name) {
  activeCategory = name;
  for (const [category, row] of rowCells) {
    if (category === name) row.setAttribute("aria-current", "true");
    else row.removeAttribute("aria-current");
  }
}
