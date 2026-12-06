/* Category metadata: the two built-in views, plus Apple's own categories
 * read from the sheet. Grouping is presentational only -- the sheet stays the
 * single source of truth for which icons belong where. */

import { allNames, categories as sheetCategories, categoryBits } from "./sheet-loader.js";
import { appleSymbolOrder } from "./apple-order.js";

export const ALL = "All";
export const FAVORITES = "Favorites";
export const HISTORY = "History";

/* The frozen sheet types "What's New" with a straight apostrophe. The app
 * names it with a typographic one everywhere, and uses the sheet's spelling
 * only to find the category's bit. */
const SHEET_NAMES = new Map([["What's New", "What’s New"]]);
const fromSheet = (name) => SHEET_NAMES.get(name) || name;

/* Names an older link or home-screen bookmark may still carry in its hash:
 * the sheet's own spellings, and the British "Favourites". */
const RENAMED = new Map([...SHEET_NAMES, ["Favourites", FAVORITES]]);

/** The current name for a category, given one from an older URL. */
export const currentCategoryName = (name) => RENAMED.get(name) || name;

/* These overlap the content categories -- they are appearance filters rather
 * than subject areas. The distinction remains useful to Related scoring even
 * though the sidebar presents the visible categories in Apple order. */
const COLLECTION_CATEGORIES = new Set([
  "What’s New",
  "Variable",
  "Multicolor",
  "Uncategorized",
]);

/* The frozen sheet still records this historical Apple filter, but every one
 * of its symbols is available through at least one other visible category.
 * Keep its bit meaningful to data consumers while omitting it from navigation,
 * deep links and inspector chips. */
const HIDDEN_CATEGORIES = new Set(["Multicolor"]);
const isVisibleCategory = (name) => !HIDDEN_CATEGORIES.has(name);

/* The SF Symbols app does not alphabetize its sidebar. The native categories
 * follow the supplied Apple reference from What’s New through Math. This app's
 * additional Variable and Uncategorized filters follow the native sequence so
 * they do not interrupt it. */
const CATEGORY_ORDER = [
  "What’s New",
  "Communication",
  "Weather",
  "Maps",
  "Objects & Tools",
  "Devices",
  "Camera & Photos",
  "Gaming",
  "Connectivity",
  "Transportation",
  "Automotive",
  "Accessibility",
  "Privacy & Security",
  "Human",
  "Home",
  "Fitness",
  "Nature",
  "Editing",
  "Text Formatting",
  "Media",
  "Keyboard",
  "Commerce",
  "Time",
  "Health",
  "Shapes",
  "Arrows",
  "Indices",
  "Math",
  "Variable",
  "Uncategorized",
];

/* Row glyphs, drawn from the library itself. */
const GLYPHS = {
  [ALL]: "square.grid.2x2",
  [FAVORITES]: "star.fill",
  [HISTORY]: "clock.arrow.trianglehead.2.counterclockwise.rotate.90",
  "Accessibility": "accessibility",
  "Arrows": "arrow.right",
  "Automotive": "car",
  "Camera & Photos": "camera",
  "Commerce": "cart",
  "Communication": "bubble.left",
  "Connectivity": "antenna.radiowaves.left.and.right",
  "Devices": "desktopcomputer",
  "Editing": "slider.horizontal.3",
  "Fitness": "figure.run",
  "Gaming": "gamecontroller",
  "Health": "heart",
  "Home": "house",
  "Human": "person",
  "Indices": "a.circle",
  "Keyboard": "keyboard",
  "Maps": "map",
  "Math": "plusminus",
  "Media": "play",
  "Nature": "leaf",
  "Objects & Tools": "folder",
  "Privacy & Security": "lock",
  "Shapes": "square.on.circle",
  "Text Formatting": "textformat",
  "Time": "clock",
  "Transportation": "airplane",
  "Uncategorized": "questionmark.circle",
  "Variable": "slider.horizontal.3",
  "Weather": "cloud.sun",
  "What’s New": "sparkles",
};

const FALLBACK_GLYPH = "square.on.circle";

let bitOf = null;
let membersCache = null;
let orderedCategories = null;
let symbolOrder = null;
let rankByIndex = null;

function inSidebarOrder(names) {
  const remaining = new Set(names);
  const result = [];
  for (const name of CATEGORY_ORDER) {
    if (!remaining.delete(name)) continue;
    result.push(name);
  }
  // Never hide a future or app-specific category just because Apple has not
  // assigned it a known position yet. Sheet order is the stable fallback.
  for (const name of names) {
    if (remaining.delete(name)) result.push(name);
  }
  return result;
}

export function buildCategories() {
  bitOf = new Map();
  sheetCategories().forEach((name, index) => bitOf.set(fromSheet(name), index));
  orderedCategories = inSidebarOrder(
    sheetCategories().map(fromSheet).filter(isVisibleCategory)
  );

  symbolOrder = appleSymbolOrder(allNames());
  rankByIndex = new Uint16Array(symbolOrder.length);
  for (let position = 0; position < symbolOrder.length; position++) {
    rankByIndex[symbolOrder[position]] = position;
  }

  membersCache = new Map([[ALL, symbolOrder]]);
}

export const glyphFor = (name) => GLYPHS[name] || FALLBACK_GLYPH;

/** An appearance filter from Apple's sidebar rather than a subject area.
 * Accepts the sheet's own spelling too, which Related scoring reads directly. */
export const isCollectionCategory = (name) => COLLECTION_CATEGORIES.has(fromSheet(name));

/** Every icon index in a category, in Apple's display order. Cached on first use. */
export function membersOf(name) {
  if (name === ALL) {
    return membersCache.get(ALL);
  }

  if (!isVisibleCategory(name)) return new Int32Array(0);

  const cached = membersCache.get(name);
  if (cached) return cached;

  const bit = bitOf.get(name);
  if (bit === undefined) return new Int32Array(0);

  const mask = 1 << bit;
  const bits = categoryBits();
  const hits = [];
  for (let position = 0; position < symbolOrder.length; position++) {
    const index = symbolOrder[position];
    if (bits[index] & mask) hits.push(index);
  }

  const result = Int32Array.from(hits);
  membersCache.set(name, result);
  return result;
}

/** Category names an icon belongs to, for the detail popup's chips. */
export function categoriesOf(index) {
  const bits = categoryBits()[index];
  return orderedCategories.filter((name) => bits & (1 << bitOf.get(name)));
}

/** Comparator for app-owned lists, such as Favorites, that contain indices. */
export function compareSymbolOrder(a, b) {
  return rankByIndex[a] - rankByIndex[b];
}

export function isRealCategory(name) {
  return name === ALL || name === FAVORITES || name === HISTORY ||
    (isVisibleCategory(name) && bitOf.has(name));
}

/** The home screen's sections, in display order. */
export function sections() {
  return [
    { header: "", items: [ALL, FAVORITES, HISTORY] },
    { header: "Categories", items: orderedCategories },
  ];
}
