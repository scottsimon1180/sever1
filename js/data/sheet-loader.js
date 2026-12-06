/* Loads the generated icon sheet and exposes fast per-icon accessors.
 *
 * The sheet keeps every path in one large string. Splitting it into 7151
 * separate strings up front would allocate all of them before the first
 * frame, so instead we scan once for the delimiters and slice a path out
 * only when an icon is actually drawn. */

const SHEET_URL = "linked-icon-sheets/sf-symbols-8.js";
const TAGS_URL = "linked-icon-sheets/sf-symbols-8-tags.js";
const KEYWORDS_URL = "linked-icon-sheets/sf-symbols-8-keywords.js";
const SEP = "\t";

// Must match build-sheet.py byte for byte -- this is what "Copy SVG" produces.
const SVG_HEAD =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"' +
  ' width="24" height="24">\n  <title>';
const SVG_MID_A = '</title>\n  <path transform="matrix(';
const SVG_MID_B = ')" d="';
const SVG_TAIL = '" fill="currentColor"/>\n</svg>';

let sheet = null;
let names = [];
let offsets = null;
let nameToIndex = null;
let tags = Object.create(null);
let keywords = null;

/** Load a classic script by injection so the shell can paint first. */
function loadScript(url, { optional = false } = {}) {
  return new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = url;
    el.async = false;
    el.onload = () => resolve(true);
    el.onerror = () =>
      optional ? resolve(false) : reject(new Error("Could not load " + url));
    document.head.appendChild(el);
  });
}

/** Record where each path begins inside the blob. One pass, no allocation. */
function buildOffsets(blob, count) {
  const table = new Int32Array(count + 1);
  let at = 0;
  for (let i = 0; i < count; i++) {
    table[i] = at;
    const next = blob.indexOf(SEP, at);
    at = next === -1 ? blob.length : next + 1;
  }
  // One past the end, so the last slice has the same arithmetic as the rest.
  table[count] = blob.length + 1;
  return table;
}

export async function loadSheet() {
  const sheetLoaded = loadScript(SHEET_URL);
  /* The optional extras -- hand-authored tags and the generated keywords --
     download alongside the sheet rather than after it. Injected scripts with
     `async = false` still run in the order they were added. */
  const tagsLoaded = loadScript(TAGS_URL, { optional: true });
  const keywordsLoaded = loadScript(KEYWORDS_URL, { optional: true });
  await sheetLoaded;

  const data = window.SF8;
  if (!data || typeof data.d !== "string" || !Array.isArray(data.m)) {
    throw new Error("The icon sheet loaded but looks malformed.");
  }

  sheet = data;
  names = data.n.split(SEP);

  if (names.length !== data.count) {
    throw new Error(
      "Sheet is inconsistent: " + names.length + " names for " +
      data.count + " icons."
    );
  }

  offsets = buildOffsets(data.d, data.count);

  nameToIndex = new Map();
  for (let i = 0; i < names.length; i++) nameToIndex.set(names[i], i);

  // Both extras are optional; a missing file is not an error.
  if ((await tagsLoaded) && window.SF8_TAGS) tags = window.SF8_TAGS;
  if ((await keywordsLoaded) && window.SF8_KEYWORDS) keywords = window.SF8_KEYWORDS;

  return { count: data.count, categories: data.cats.slice() };
}

export const count = () => (sheet ? sheet.count : 0);
export const allNames = () => names;
export const categories = () => sheet.cats;
export const categoryBits = () => sheet.cb;
/** The generated keywords file's data, or null without it. See keywords.js. */
export const keywordData = () => keywords;
export const getName = (i) => names[i];
export const indexOfName = (name) => {
  const i = nameToIndex.get(name);
  return i === undefined ? -1 : i;
};

/** The path's `d` attribute for icon `i`. */
function getPath(i) {
  return sheet.d.slice(offsets[i], offsets[i + 1] - 1);
}

/** The transform matrix for icon `i`, resolved through the lookup table. */
function getMatrix(i) {
  return sheet.m[sheet.mi[i]];
}

/** Space-separated hand-authored tags, or "" if the icon has none. */
export function getTags(i) {
  const value = tags[names[i]];
  return typeof value === "string" ? value : "";
}

/**
 * Lightweight markup for grid cells and previews -- no xmlns, no title.
 * Callers pass the class they need rather than rewriting the tag afterwards.
 */
export function renderSvg(i, className) {
  return (
    "<svg" + (className ? ' class="' + className + '"' : "") +
    ' viewBox="0 0 24 24" aria-hidden="true"><path transform="matrix(' +
    getMatrix(i) + ')" d="' + getPath(i) + '"/></svg>'
  );
}

/** The original file, byte for byte. This is what the user copies. */
export function buildSvgFile(i) {
  return (
    SVG_HEAD + names[i] +
    SVG_MID_A + getMatrix(i) +
    SVG_MID_B + getPath(i) +
    SVG_TAIL
  );
}
