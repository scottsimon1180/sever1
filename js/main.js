/* Bootstrap and view coordination. */

import { $, formatCount, debounce, setText } from "./lib/dom.js";
import {
  loadSheet, getName, indexOfName, renderSvg, buildSvgFile,
} from "./data/sheet-loader.js";
import { copyText } from "./lib/clipboard.js";
import { buildModel } from "./data/icon-model.js";
import { buildKeywords } from "./data/keywords.js";
import {
  ALL, FAVORITES, HISTORY, buildCategories, membersOf, isRealCategory,
  compareSymbolOrder, currentCategoryName,
} from "./data/categories.js";
import { buildIndex } from "./search/search-index.js";
import { search } from "./search/search.js";
import { initFavorites, favoriteNames, onFavoritesChanged } from "./store/favorites.js";
import {
  initHistory, historyNames, onHistoryChanged, visitIcon,
  goBackInHistory, goForwardInHistory, onHistoryNavigationChanged,
} from "./store/history.js";
import { startRouter, goHome, goCategory, usesBrowserNavigation } from "./ui/router.js";
import { initNavigator, pushGrid, popHome } from "./ui/navigator.js";
import { renderCategoryList, setActiveCategory } from "./ui/category-list.js";
import {
  initGrid, setItems, refreshLayout,
  setSelectedIcon, selectedIcon, neighborOf, revealIcon,
  setGridColumns, columnsShown, columnCapacity, onGridColumnsChange,
  flashCopied,
} from "./ui/grid.js";
import {
  writeGridColumns, DEFAULT_COLUMNS, MIN_COLUMNS, MAX_COLUMNS,
} from "./store/view-prefs.js";
import { initModal, openIcon, closeModal, isModalOpen } from "./ui/detail-modal.js";
import { initInfoDialog, isInfoOpen } from "./ui/info-dialog.js";
import { initWordsDialog, isWordsOpen } from "./ui/words-dialog.js";
import { initSettingsMenu, isSettingsOpen } from "./ui/settings-menu.js";
import { isDesktop, onLayoutChange } from "./ui/layout.js";
import { autohideScrollbar } from "./ui/overlay-scrollbar.js";
import { initPress } from "./ui/press.js";
import {
  initMobileSearchHeader, syncMobileSearch, endMobileSearch,
} from "./ui/mobile-search-header.js";
import { initTheme } from "./theme/theme-manager.js";
import { initSystemBars } from "./ui/system-bars.js";
import { registerPwa } from "./pwa.js";

const SEARCH_DEBOUNCE_MS = 90;

let activeCategory = ALL;
let pool = [];              // the active category's icons, unfiltered
let searchedGlobally = false;
let gridFilled = false;     // has a category ever been loaded into the grid
let pendingDesktopSelection = null;

/* Re-runs the filter once typing settles. Declared here rather than in
   wireEvents so the paths that filter immediately can cancel it; see
   debounce() in lib/dom.js. */
const runSearch = debounce(() => applyFilter(), SEARCH_DEBOUNCE_MS);

/* ------------------------------------------------------------------ pools */

function favoritePool() {
  // Favorites are stored by name; resolve to Apple's display order so the
  // grid matches every other category. Names that no longer exist are skipped.
  const indices = [];
  for (const name of favoriteNames()) {
    const index = indexOfName(name);
    if (index !== -1) indices.push(index);
  }
  indices.sort(compareSymbolOrder);
  return indices;
}

function historyPool() {
  // History owns its order: most recently viewed first. As with Favorites,
  // stale names are ignored rather than allowed to point at a new sheet row.
  const indices = [];
  for (const name of historyNames()) {
    const index = indexOfName(name);
    if (index !== -1) indices.push(index);
  }
  return indices;
}

function poolFor(category) {
  if (category === FAVORITES) return favoritePool();
  if (category === HISTORY) return historyPool();
  return Array.from(membersOf(category));
}

/* The whole library, for the "search everything" escape hatch. Held rather
   than rebuilt, since it is asked for on every keystroke while that mode is on
   and the membership never changes. */
let everything = null;
function allIcons() {
  if (!everything) everything = poolFor(ALL);
  return everything;
}

/* ------------------------------------------------------------------ grid view */

function emptyMessage() {
  const query = $("search-input").value.trim();

  if (query) {
    if (activeCategory === ALL || searchedGlobally) {
      return { title: 'No icons match "' + query + '"', action: null };
    }
    return {
      title: 'No matches in ' + activeCategory,
      action: "Search all " + formatCount(membersOf(ALL).length) + " icons",
    };
  }

  if (activeCategory === FAVORITES) {
    return {
      title: "No favorites yet. Choose an icon and add it to Favorites.",
      action: null,
    };
  }
  if (activeCategory === HISTORY) {
    return {
      title: "No recently viewed icons.",
      action: null,
    };
  }
  return { title: "Nothing here.", action: null };
}

function applyFilter({ preserveScroll = false } = {}) {
  const raw = $("search-input").value;
  const query = raw.trim();

  // Whitespace still counts as typing, so judge the clear button on the raw
  // value rather than the trimmed one.
  $("search-clear").hidden = raw.length === 0;
  syncMobileSearch();

  // Emptying the box drops back out of "search everything" mode; otherwise it
  // would silently stay on for the next thing typed.
  if (!query) searchedGlobally = false;

  const searchingAll = searchedGlobally && query;
  const source = searchingAll ? allIcons() : pool;
  const { results, usedFallback } = search(query, source);

  /* The escape hatch temporarily changes the search scope, so the toolbar and
     sidebar must say All while its results are on screen. Clearing the query
     restores the category that the user originally opened. */
  setGridTitle(searchingAll ? ALL : activeCategory);
  setActiveCategory(searchingAll ? ALL : activeCategory);

  setItems(results, { preserveScroll });

  /* The count now shares a line with the category name, so it has to stay
   * short. While searching, "23 of 599" says more than "23 icons" would and is
   * no longer. */
  const count = results.length;
  let label;
  if (!query) {
    label = formatCount(count) + (count === 1 ? " icon" : " icons");
  } else {
    label = formatCount(count) + " of " + formatCount(source.length);
  }
  if (usedFallback) label += " · partial";
  setText($("grid-count"), label);

  const empty = $("grid-empty");
  if (count === 0) {
    const message = emptyMessage();
    setText($("empty-title"), message.title);
    const action = $("empty-action");
    if (message.action) {
      action.hidden = false;
      action.textContent = message.action;
    } else {
      action.hidden = true;
    }
    empty.hidden = false;
  } else {
    empty.hidden = true;
  }
}

/* "All" is three letters beside a four-digit count, and at the toolbar's
   usual gap the pair reads as cramped; .nav__titlerow--all opens it a little. */
function setGridTitle(name) {
  const title = $("grid-title");
  setText(title, name);
  title.parentElement.classList.toggle("nav__titlerow--all", name === ALL);
}

/* Put every piece of grid chrome on one category and clear its search. Both a
   sidebar pick and a Related pick use this so the panes cannot disagree about
   which collection is on screen. The caller fills the grid once it is visible. */
function prepareCategory(category) {
  // The grid is about to be filled from scratch; a search still waiting to run
  // would repeat that a moment later and throw away the reader's scroll.
  runSearch.cancel();
  endMobileSearch();
  activeCategory = category;
  searchedGlobally = false;
  pool = poolFor(category);
  gridFilled = true;

  setActiveCategory(category);
  setGridTitle(category);
  $("search-input").value = "";
  $("search-clear").hidden = true;
}

function openCategory(category, navigation) {
  prepareCategory(category);

  /* Changing category clears the inspector: the symbol it was showing is
     usually not in the new list, and a stale panel beside a fresh grid reads
     as a bug. */
  if (isDesktop()) {
    setSelectedIcon(-1);
    closeModal();
  }

  // The grid cannot measure itself while hidden, so the layout and first fill
  // happen inside the push, once it is on screen but before it slides in.
  pushGrid(() => {
    refreshLayout();
    applyFilter();
  }, navigation);
}

/** Grid, variant and arrow-key selections all land here. */
function selectIcon(index, { recordHistory = true } = {}) {
  if (recordHistory) visitIcon(getName(index));
  if (isDesktop()) setSelectedIcon(index);
  openIcon(index);
}

/* Put an inspector-driven selection back into the app-wide grid. Related
   picks are new visits; Back/Forward picks have already moved the history
   cursor, so callers can suppress a second navigation entry. */
function revealInspectorIcon(index, { recordHistory = true } = {}) {
  const category = pool.includes(index) ? activeCategory : ALL;
  if (category !== activeCategory) {
    /* Category navigation owns its URL/history as well as the panes. The route
       fills the new grid first; handleRoute applies this selection afterward. */
    pendingDesktopSelection = { index, recordHistory };
    goCategory(category);
    return;
  }

  if (searchedGlobally || $("search-input").value !== "") {
    prepareCategory(category);
    applyFilter();
  }

  selectIcon(index, { recordHistory });
  revealIcon(index);
}

/* A Related tile is another entrance to the same desktop selection, not a
   private inspector-only trail. */
function selectRelatedIcon(index) {
  if (!isDesktop()) {
    selectIcon(index);
    return;
  }
  revealInspectorIcon(index);
}

function navigateIconHistory(direction) {
  if (!isDesktop()) return;
  const name = direction === "back"
    ? goBackInHistory()
    : goForwardInHistory();
  if (!name) return;

  const index = indexOfName(name);
  if (index !== -1) revealInspectorIcon(index, { recordHistory: false });
}

/* Ctrl-click on a tile, desktop only: the Copy SVG button's exact bytes, with
 * no selection and no change to the inspector. The tile flashes green where
 * the button would have. A refused copy flashes nothing. */
async function quickCopy(index) {
  if (await copyText(buildSvgFile(index))) flashCopied(index);
}

function showHome(navigation) {
  closeModal();
  endMobileSearch();
  popHome(navigation);
}

/* ------------------------------------------------------------------ routing */

function handleRoute(route, navigation) {
  if (isModalOpen()) closeModal();

  /* A link saved before a category was renamed still opens it. */
  const category = route.view === "grid" ? currentCategoryName(route.category) : null;
  if (category !== null && isRealCategory(category)) {
    openCategory(category, navigation);
  } else if (isDesktop()) {
    /* The desktop window has no separate home screen -- the sidebar is always
       on show -- so "home" just means the default category. */
    openCategory(ALL, navigation);
  } else {
    showHome(navigation);
  }

  if (isDesktop() && pendingDesktopSelection !== null) {
    const { index, recordHistory } = pendingDesktopSelection;
    pendingDesktopSelection = null;
    if (pool.includes(index)) {
      selectIcon(index, { recordHistory });
      revealIcon(index);
    }
  }
}

/* ------------------------------------------------------------------ boot */

/** Swap a placeholder <svg> for a real glyph, leaving it alone if unavailable. */
function setGlyph(el, name, className) {
  if (!el) return;
  const index = indexOfName(name);
  if (index === -1) return;
  el.outerHTML = renderSvg(index, className);
}

function paintStaticGlyphs() {
  setGlyph(
    $("grid-back").querySelector(".nav__chevron"), "chevron.left", "nav__chevron"
  );
  setGlyph(
    document.querySelector(".searchbar__icon"), "magnifyingglass", "searchbar__icon"
  );

  const clear =
    indexOfName("xmark.circle.fill") !== -1 ? "xmark.circle.fill" : "xmark";
  setGlyph($("search-clear").querySelector("svg"), clear);

  setGlyph($("zoom-smaller").querySelector("svg"), "minus");
  setGlyph($("zoom-larger").querySelector("svg"), "plus");

  const info = indexOfName("info.circle") !== -1 ? "info.circle" : "info";
  setGlyph($("info-open").querySelector("svg"), info);

  setGlyph($("history-back").querySelector("svg"), "chevron.backward");
  setGlyph($("history-forward").querySelector("svg"), "chevron.forward");
}

/* Make the page behave like an app rather than a document: no pinch-zoom, no
 * double-tap-to-zoom, and no rubber-banding outside the scroll regions. CSS
 * covers most of it; these are the parts only Safari's own gesture events and
 * a touchmove guard can reach. */
function suppressPageGestures() {
  // Never cancel a Safari edge swipe, even after the finger moves away
  // from the edge or crosses non-scrolling navigation chrome.
  let browserEdgeTouch = false;
  if (usesBrowserNavigation()) {
    document.addEventListener("touchstart", (event) => {
      const touch = event.touches[0];
      browserEdgeTouch = event.touches.length === 1 &&
        (touch.clientX <= 24 || touch.clientX >= window.innerWidth - 24);
    }, { passive: true });
  }
  // Safari's pinch gesture is not covered by touch-action.
  for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
    document.addEventListener(type, (event) => event.preventDefault(), {
      passive: false,
    });
  }

  /* A one-finger drag outside a scroller would drag the whole page. The sheet
   * is exempt: it runs its own drag-to-dismiss off pointer events, and
   * canceling its touches here would abort that gesture mid-swipe.
   *
   * Double-tap zoom is handled by `touch-action: pan-x pan-y` in CSS, not by
   * swallowing touchend -- doing that also cancels the click that follows, so
   * two quick taps on Copy would lose the second one. */
  document.addEventListener("touchmove", (event) => {
    if (browserEdgeTouch) return;
    if (event.touches.length > 1) {
      event.preventDefault();
      return;
    }
    const target = event.target;
    if (target.closest && (target.closest(".scroll") || target.closest(".modal__panel"))) {
      return;
    }
    event.preventDefault();
  }, { passive: false });
}

/* Icon-size slider.
 *
 * The knob is a native range thumb, so there is no way to tell a double-click
 * on it from one on the track. Resetting on either is the forgiving reading of
 * "double-click the handle": clicking the track moves the knob first, and the
 * reset lands on top of that anyway.
 */
/* One wheel notch reports ~100px in most browsers, so this threshold makes a
 * notch exactly one column while still letting a trackpad's much smaller
 * deltas accumulate into one. */
const ZOOM_WHEEL_NOTCH = 50;
/* Ctrl-wheel's is lower. A notch is still exactly one column -- the carry
 * resets after every step -- but a trackpad pinch arrives as Ctrl-wheel events
 * of a few pixels each, and at 50 it took a long pinch to move one column. */
const PINCH_WHEEL_NOTCH = 20;

/* Turns a stream of wheel events into whole steps: 1 for bigger icons, -1 for
 * smaller, 0 for not yet. Carry is reset rather than decremented on each step,
 * so one notch is always exactly one step instead of occasionally two. */
function wheelSteps(threshold) {
  let carry = 0;
  return (event) => {
    // deltaMode: 0 pixels, 1 lines, 2 pages.
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1;
    // Away from the reader, or to the right, means bigger.
    const raw = Math.abs(event.deltaX) > Math.abs(event.deltaY)
      ? event.deltaX
      : -event.deltaY;

    // Reversing direction starts over, so the first notch back the other way
    // responds at once instead of first canceling what had built up.
    if (carry !== 0 && Math.sign(raw) !== Math.sign(carry)) carry = 0;

    carry += raw * unit;
    if (Math.abs(carry) < threshold) return 0;
    const direction = Math.sign(carry);
    carry = 0;
    return direction;
  };
}

function paintZoomFill(slider) {
  const min = Number(slider.min);
  const max = Number(slider.max);
  const ratio = (Number(slider.value) - min) / (max - min);
  // The knob travels between its own half-widths, so a plain percentage would
  // leave the fill running ahead of it at one end and behind at the other.
  const knob = 13;
  const width = slider.clientWidth || 78;
  const center = ratio * (width - knob) + knob / 2;
  slider.style.setProperty("--zoom-fill", ((center / width) * 100).toFixed(2) + "%");
}

function wireZoom() {
  const zoom = $("zoom");
  const slider = $("zoom-slider");
  const smaller = $("zoom-smaller");
  const larger = $("zoom-larger");

  /* The slider runs in *size* steps, not columns, because a range input always
     grows to the right and more columns means smaller icons. Step 0 is the
     densest grid, the last step the roomiest; the two are mirror images of
     each other, which is the whole of the conversion below. Its native step of
     1 is what makes the control snap: there is nothing between two positions
     to land on.

     The range is stated once, in view-prefs.js, and applied here -- markup
     carrying its own copy of the bounds would be a second source of truth. */
  slider.min = "0";
  slider.max = String(MAX_COLUMNS - MIN_COLUMNS);

  const clampColumns = (n) =>
    Math.min(MAX_COLUMNS, Math.max(MIN_COLUMNS, Math.round(n)));

  const columnsAt = (position) => clampColumns(MAX_COLUMNS - position);
  const positionOf = (columns) => MAX_COLUMNS - columns;

  /* The control shows what is on screen: the stored preference, capped by how
     many columns the pane can hold. In a narrow window the knob therefore
     stops where the grid does, rather than pointing at a density that is not
     being drawn. The grid reports every change to either number. */
  const sync = () => {
    const shown = columnsShown();
    slider.value = String(positionOf(shown));
    paintZoomFill(slider);
    // Minus means smaller icons, which is *more* columns -- the steppers read
    // in icon size, the state they disable on is the column count.
    smaller.disabled = shown >= columnCapacity();
    larger.disabled = shown <= MIN_COLUMNS;
  };

  /* A move is capped before it is stored, so the saved preference is always a
     layout the reader actually saw. */
  const apply = (columns, options) => {
    const next = Math.min(clampColumns(columns), columnCapacity());
    setGridColumns(next, options);
    writeGridColumns(next);
    sync();
  };

  const nudge = (steps, options) =>
    apply(columnsAt(Number(slider.value) + steps), options);

  onGridColumnsChange(sync);
  sync();

  slider.addEventListener("input", () => apply(columnsAt(Number(slider.value))));
  slider.addEventListener("dblclick", () => apply(DEFAULT_COLUMNS));
  smaller.addEventListener("click", () => nudge(-1));
  larger.addEventListener("click", () => nudge(1));

  /* Scrolling anywhere over the control resizes, which is what the pointer is
   * already there for. */
  const controlWheel = wheelSteps(ZOOM_WHEEL_NOTCH);
  zoom.addEventListener("wheel", (event) => {
    // Ctrl-wheel is the pane's zoom, handled below; Cmd-wheel is the browser's.
    if (event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const direction = controlWheel(event);
    if (direction) nudge(direction);
  }, { passive: false });

  /* Ctrl-wheel anywhere over the grid pane zooms as well, and a trackpad pinch,
   * which browsers deliver as Ctrl-wheel, comes with it. Two things make it
   * feel like a zoom rather than a relayout: the icon under the pointer stays
   * under it, and each step glides instead of cutting. The browser's own page
   * zoom is held off this pane only -- Ctrl-wheel anywhere else still has it. */
  const paneWheel = wheelSteps(PINCH_WHEEL_NOTCH);
  $("view-grid").addEventListener("wheel", (event) => {
    if (!event.ctrlKey || !isDesktop()) return;
    event.preventDefault();
    const direction = paneWheel(event);
    if (direction) {
      nudge(direction, {
        anchor: { clientX: event.clientX, clientY: event.clientY },
        animate: true,
      });
    }
  }, { passive: false });

  // The track's pixel length decides where the fill sits, so it has to be
  // repainted whenever the toolbar changes width.
  window.addEventListener("resize", () => paintZoomFill(slider));
  onLayoutChange(() => {
    if (isDesktop()) {
      refreshLayout();
      paintZoomFill(slider);
    }
  });
}

/* Keyboard browsing, desktop only. A Mac app lets you walk a grid with the
 * arrow keys and act on the selection without reaching for the mouse; the
 * phone has no keyboard to speak of and its detail view is a modal sheet. */
const ARROWS = {
  ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down",
};

/* Enter copies the selection, but a focused control keeps its own Enter: on
 * the Favorite button, a sidebar row or the search field it means that
 * control. Grid cells are buttons too, which is why they are the exception --
 * a cell's Enter is the one that copies. */
function ownsEnter(target) {
  if (!target.closest || target.closest(".cell")) return false;
  return !!target.closest("button, a[href], input, select, textarea, [contenteditable]");
}

function isEditable(target) {
  return !!(target.closest &&
    target.closest("input, select, textarea, [contenteditable]"));
}

function wireDesktopKeys() {
  document.addEventListener("keydown", (event) => {
    if (!isDesktop()) return;
    /* Anything that has already acted on this press -- the size slider's own
       arrow keys, a control that closes on Escape -- calls preventDefault for
       it, and that one press must not also drive the grid. */
    if (event.defaultPrevented) return;
    /* The Info and search-words alerts are modal, and the settings menu holds
       the keys while it is up. Each handles its own Escape; nothing else may
       reach the search field or move the selection behind them. */
    if (isInfoOpen() || isWordsOpen() || isSettingsOpen()) return;

    const search = $("search-input");
    const typing = event.target === search;

    const shortcutKey = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey &&
        (shortcutKey === "z" || shortcutKey === "y") &&
        !isEditable(event.target)) {
      event.preventDefault();
      const forward = shortcutKey === "y" || event.shiftKey;
      navigateIconHistory(forward ? "forward" : "back");
      return;
    }

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "f") {
      event.preventDefault();
      search.focus();
      search.select();
      return;
    }

    /* The size slider handles its own arrow keys, and Enter there means
       nothing -- neither should reach the grid. Focus is checked as well as the
       event target, so the guard holds however the key was routed. */
    const zoom = $("zoom");
    if ((event.target.closest && event.target.closest("#zoom")) ||
        zoom.contains(document.activeElement)) {
      return;
    }

    // Leave every other shortcut to the browser.
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    const direction = ARROWS[event.key];
    if (direction) {
      // Left and right are caret movement while the search field has focus.
      if (typing && (direction === "left" || direction === "right")) return;
      event.preventDefault();
      const next = neighborOf(selectedIcon(), direction);
      if (next !== -1) {
        selectIcon(next);
        revealIcon(next);
      }
      return;
    }

    if (event.key === "Enter" && !ownsEnter(event.target) && selectedIcon() !== -1) {
      event.preventDefault();
      $("btn-copy").click();
      return;
    }

    if (event.key === "Escape" && !typing && selectedIcon() !== -1) {
      setSelectedIcon(-1);
      closeModal();
    }
  });
}

function wireEvents() {
  $("grid-back").addEventListener("click", goHome);
  $("history-back").addEventListener("click", () => navigateIconHistory("back"));
  $("history-forward").addEventListener("click", () => navigateIconHistory("forward"));

  onHistoryNavigationChanged(({ canGoBack, canGoForward }) => {
    $("history-back").disabled = !canGoBack;
    $("history-forward").disabled = !canGoForward;
  });

  $("search-input").addEventListener("input", runSearch);

  $("search-input").addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      $("search-input").value = "";
      runSearch.cancel();
      applyFilter();
    } else if (event.key === "Enter") {
      // Dismiss the phone keyboard rather than submitting anything.
      $("search-input").blur();
    }
  });

  $("search-clear").addEventListener("click", () => {
    $("search-input").value = "";
    $("search-input").focus();
    runSearch.cancel();
    applyFilter();
  });

  $("empty-action").addEventListener("click", () => {
    searchedGlobally = true;
    runSearch.cancel();
    applyFilter();
  });

  onFavoritesChanged(() => {
    // Favorites is a live list. No other category shows favorite state.
    if (activeCategory === FAVORITES && !$("view-grid").hidden) {
      pool = poolFor(FAVORITES);
      applyFilter({ preserveScroll: true });
    }
  });

  onHistoryChanged(() => {
    // History is a live MRU list: every visit can move one tile to the front.
    if (activeCategory === HISTORY && !$("view-grid").hidden) {
      pool = poolFor(HISTORY);
      applyFilter({ preserveScroll: true });
    }
  });
}

function failBoot(message) {
  $("boot-label").textContent = "Could not start";
  const error = $("boot-error");
  error.textContent = message;
  error.hidden = false;
  document.querySelector(".boot__spinner").hidden = true;
}

async function boot() {
  try {
    // Before the theme, so the iOS bars follow its first application.
    initSystemBars();
    initTheme();
    const info = await loadSheet();

    buildModel();
    // Before the search index, which takes the keywords as search words.
    const { withKeywords, fromApple } = buildKeywords();
    buildCategories();
    buildIndex();
    initFavorites();
    initHistory({ validateName: (name) => indexOfName(name) !== -1 });

    paintStaticGlyphs();
    renderCategoryList();
    autohideScrollbar($("home-scroll"));

    initGrid({ onSelectIcon: selectIcon, onCopyIcon: quickCopy });
    initMobileSearchHeader({
      onCancel: () => {
        runSearch.cancel();
        applyFilter();
      },
    });
    initModal({
      onSelectIcon: selectIcon,
      onSelectRelatedIcon: selectRelatedIcon,
    });
    initInfoDialog();
    initWordsDialog();
    initSettingsMenu();
    // A committed swipe has started its pop; synchronizing the route sees
    // the home state and lets that animation finish.
    initNavigator({ onPopped: goHome });
    wireEvents();
    wireZoom();
    wireDesktopKeys();
    suppressPageGestures();
    initPress();

    /* A future explicit runtime layout switch can expose a desktop grid that
       the phone navigation stack has never filled. */
    onLayoutChange((desktop) => {
      if (desktop && !gridFilled) openCategory(ALL, { animate: false });
    });

    $("boot").hidden = true;
    startRouter(handleRoute);

    console.log(
      "SF Symbols " + info.count + " icons, " + info.categories.length +
      " categories, " + withKeywords + " with keywords (" + fromApple + " from Apple)"
    );
  } catch (error) {
    console.error(error);
    failBoot(
      error && error.message
        ? error.message
        : "The icon sheet could not be loaded."
    );
  }
}

registerPwa();
boot();
