/* Virtualized icon grid.
 *
 * Putting 7151 inline SVGs in the DOM would stall a phone, so only the rows
 * near the viewport exist as elements. Cells are drawn from a reusable pool and
 * repositioned as the list scrolls, which keeps DOM size and memory flat no
 * matter how long the list is.
 *
 * Pinch selects two to six columns on phones; the desktop toolbar slider says
 * how many. Either way the column count is the input and the cell is derived
 * from it, so a cell is never a size the layout has to fit around. */

import { $, onFrame } from "../lib/dom.js";
import { getName, renderSvg } from "../data/sheet-loader.js";
import { isDesktop } from "./layout.js";
import {
  readGridColumns, MIN_COLUMNS, MAX_COLUMNS,
  readMobileColumns, writeMobileColumns, MIN_MOBILE_COLUMNS, MAX_MOBILE_COLUMNS,
} from "../store/view-prefs.js";
import { wireGridPinch } from "./grid-pinch.js";

/* The gap is a fraction of the cell rather than a fixed number of
   pixels, so the grid keeps the same rhythm at every density: 8px between
   40px cells is a canyon, and between 200px cells it is a hairline.

   Its ceiling is the pane's own gutter, read from the element that carries it
   rather than restated here. Cells are white tiles on a gray well, so the gray
   shows in the gaps and in the margins alike: once the strips between tiles are
   wider than the strip at the pane edge, the eye reads the outer one as cropped
   and the grid looks like it is bursting out of its pane. */
const GAP_RATIO = 0.12;
const GAP_MIN = 6;
/* Only if the gutter cannot be read -- the grid is never laid out unstyled. */
const GAP_MAX_FALLBACK = 16;
/* The smallest tile the desktop will draw. The slider's count is a preference,
   not a demand: at 768px, or an iPad in portrait, the canvas is under 300px and
   sixteen -- even twelve -- columns there meant 16px tiles that could not be
   hit. Past this size the grid shows as many columns as fit instead, and the
   preference comes back untouched once the window widens. */
const MIN_DESKTOP_CELL = 32;
const BUFFER_ROWS = 3;     // rendered above and below the viewport
/* How long the grid takes to rearrange itself, whoever asked: a Ctrl-wheel
   zoom step on the desktop, a density crossed under a pinch, and the settle
   when the fingers lift. Every visible tile travels from where it was to where
   the new column count puts it rather than cutting there. Short enough that a
   fast spin of the wheel stays responsive -- each move starts from wherever
   the last one has got to -- and on the sheet's curve. */
const GLIDE_MS = 240;
/* Kept as its four control points rather than a string: a pinch rearranges the
   grid while the fingers are still moving, and has to evaluate this curve from
   script as well as hand it to CSS. */
const GLIDE_CURVE = [0.32, 0.72, 0, 1];
const GLIDE_EASE = "cubic-bezier(" + GLIDE_CURVE.join(", ") + ")";

/* GLIDE_CURVE solved for y at a given x. Four Newton steps from a linear guess
   land well inside a thousandth over this curve, which is finer than a pixel
   at any tile size. */
function glideEase(x) {
  const [x1, y1, x2, y2] = GLIDE_CURVE;
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  let t = x;
  for (let i = 0; i < 4; i++) {
    const slope = (3 * ax * t + 2 * bx) * t + cx;
    if (slope === 0) break;
    t -= (((ax * t + bx) * t + cx) * t - x) / slope;
  }
  return ((ay * t + by) * t + cy) * t;
}

/* How far past the smallest or largest density a pinch can still stretch the
   grid, as a fraction of that density's cell. Approached rather than reached
   (see give()), so the gesture never goes dead against a wall and never asks
   for a density that does not exist. */
const PINCH_GIVE = 0.16;
/* How much the density already on screen is favoured over the one the size is
   nearest, in log size, so a finger resting on a boundary cannot flicker the
   grid between two layouts. It moves a crossing by half of itself. The
   narrowest gap between two densities is 5 to 6 columns at 0.186 -- a property
   of the counts, not of the screen -- so this stays well inside a half gap and
   every density remains reachable. */
const PINCH_HYSTERESIS = 0.05;

const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let scrollEl = null;
let gridEl = null;         // carries the gutter as its own padding
let cellsEl = null;
let onSelect = null;
let onCopy = null;
let glideTimer = 0;

let items = [];            // icon indices currently displayed
let pool = [];
let mobileColumns = readMobileColumns();
let columns = mobileColumns;
let step = 0;              // horizontal distance between cell origins
let cellSize = 0;
let rowHeight = 0;
let offsetTop = 0;         // cells container's offset within the scroller
let gap = GAP_MIN;
let originX = 0;           // left inset when a row cannot fill the pane
let selected = -1;         // icon index highlighted in the desktop inspector
let pinch = null;          // live two-finger sizing, or null
let reflow = null;         // tiles travelling to a density crossed mid-pinch
let targetColumns = readGridColumns();   // desktop density, from the slider
let capacity = MAX_COLUMNS;              // most desktop columns the pane can hold
const columnListeners = new Set();

function createCell() {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "cell";
  el._iconIndex = -1;
  el._selected = false;
  el._selectionMode = null;
  el._cellSize = -1;
  cellsEl.appendChild(el);
  pool.push(el);
  return el;
}

/* Floored to 2dp so rounding can only shrink a row, never overflow it. The
   floor of 1px is for a pane too narrow to hold the columns asked of it -- the
   row overflows rather than collapsing to nothing. */
function cellFor(width, n, gap) {
  const exact = (width - gap * (n - 1)) / n;
  return Math.max(1, Math.floor(exact * 100) / 100);
}

/* Cell and gap have to be solved together in both layouts, since the gap is a
 * fraction of the cell it has not computed yet:
 *
 *     width = n*cell + (n-1)*cell*RATIO   =>   cell = width / (n + RATIO*(n-1))
 *
 * Clamping the gap breaks that identity, so the cell is derived a second time
 * from the gap that actually applies. */
function geometryFor(width, n, gutter) {
  const ideal = width / (n + GAP_RATIO * (n - 1));
  const gap = Math.min(gutter, Math.max(GAP_MIN, ideal * GAP_RATIO));
  return { gap, cell: cellFor(width, n, gap) };
}

/** Recompute geometry. Returns true if anything changed. */
function measure() {
  const width = cellsEl.clientWidth;
  if (width === 0) return false;
  const previousColumns = columns;
  const previousCapacity = capacity;

  /* Gaps sit *between* columns, not after every one, so a row spans the content
   * box exactly and the outer margins are whatever padding .grid carries --
   * equal on both sides. Reserving a trailing gap instead used to pin column 0
   * against the frame edge while leaving a sliver on the right.
   *
   * Both layouts work the same way: the column count is given, and the cell is
   * whatever is left over once the gaps are taken out. Only the source of the
   * count differs -- pinch on the phone, the slider's position
   * on the desktop. That is what makes the slider snap: every position is a
   * whole number of columns, so there is no size for it to pass through
   * between one row length and the next. */
  let nextColumns;
  let nextCell;
  let nextGap;

  if (isDesktop()) {
    /* The left padding *is* the gutter -- the right one is that less the
       scrollbar's track, so it is the wrong side to read. Taking it from the
       element keeps one number governing both the margin and the rhythm, with
       nothing to keep in sync if the stylesheet's gutter ever moves. */
    const gutter = parseFloat(getComputedStyle(gridEl).paddingLeft)
      || GAP_MAX_FALLBACK;

    // The slider never offers fewer than MIN_COLUMNS, so neither does this.
    capacity = MAX_COLUMNS;
    while (capacity > MIN_COLUMNS &&
           geometryFor(width, capacity, gutter).cell < MIN_DESKTOP_CELL) {
      capacity--;
    }

    nextColumns = Math.max(1, Math.min(targetColumns, capacity));
    ({ gap: nextGap, cell: nextCell } =
      geometryFor(width, nextColumns, gutter));
  } else {
    nextColumns = mobileColumns;
    const gutter = parseFloat(getComputedStyle(gridEl).paddingLeft) || GAP_MAX_FALLBACK;
    ({ gap: nextGap, cell: nextCell } = geometryFor(width, nextColumns, gutter));
  }

  const rowWidth = nextColumns * nextCell + (nextColumns - 1) * nextGap;
  const nextOrigin = Math.max(0, (width - rowWidth) / 2);
  const nextStep = nextCell + nextGap;
  const nextRowHeight = nextCell + nextGap;

  const scrollBox = scrollEl.getBoundingClientRect();
  const cellsBox = cellsEl.getBoundingClientRect();
  const nextOffset = cellsBox.top - scrollBox.top + scrollEl.scrollTop;

  const changed =
    nextColumns !== columns ||
    nextCell !== cellSize ||
    nextGap !== gap ||
    nextOrigin !== originX ||
    nextOffset !== offsetTop;

  columns = nextColumns;
  step = nextStep;
  cellSize = nextCell;
  gap = nextGap;
  originX = nextOrigin;
  rowHeight = nextRowHeight;
  offsetTop = nextOffset;

  if (columns !== previousColumns || capacity !== previousCapacity) {
    for (const listener of columnListeners) listener();
  }

  return changed;
}

function totalRows() {
  return Math.ceil(items.length / columns);
}

/* A row's height carries the gap below it, but the last row has nothing below
   it: gaps sit between rows exactly as they sit between columns, so the space
   under the last row is the .grid padding alone, and whatever follows the grid
   stands as far from its tiles as it would from any other edge. */
function applyHeight() {
  cellsEl.style.height = Math.max(0, totalRows() * rowHeight - gap) + "px";
}

function paint() {
  if (cellSize <= 0) return;

  const viewHeight = scrollEl.clientHeight;
  const top = scrollEl.scrollTop - offsetTop;
  const rows = totalRows();

  /* The band of rows the pane can see. Under a pinch the tiles are drawn at
     another size about a fixed point, so the pane sees further through the
     layout than its own height -- map its edges back through the scale, or
     pinching out would show bare ground where rows had risen into view
     unpainted. */
  let bandTop = top;
  let bandBottom = top + viewHeight;
  if (pinch) {
    bandTop = pinch.originY + (bandTop - pinch.originY) / pinch.scale;
    bandBottom = pinch.originY + (bandBottom - pinch.originY) / pinch.scale;
  }

  const firstRow = Math.max(0, Math.floor(bandTop / rowHeight) - BUFFER_ROWS);
  const lastRow = Math.min(
    rows - 1,
    Math.floor(bandBottom / rowHeight) + BUFFER_ROWS
  );

  const firstIndex = firstRow * columns;
  const lastIndex = Math.min(items.length - 1, (lastRow + 1) * columns - 1);
  const desktop = isDesktop();
  const travel = reflow ? reflowProgress() : 0;

  let slot = 0;
  for (let i = firstIndex; i <= lastIndex; i++) {
    const el = pool[slot] || createCell();
    const iconIndex = items[i];
    const row = Math.floor(i / columns);
    const column = i % columns;

    /* A reused cell is about to become a different tile. Anything in flight on
       the old one -- a zoom glide, a copy flash -- must not follow it there. */
    if (el._iconIndex !== iconIndex) {
      if (el.style.transition) el.style.transition = "";
      el.classList.remove("cell--copied");
    }

    if (el.style.display) el.style.display = "";
    /* Only the transform changes as the list scrolls; the size changes only
       when the geometry does. Writing all three every frame meant hundreds of
       needless style writes per scrolled frame. */
    if (el._cellSize !== cellSize) {
      el._cellSize = cellSize;
      el.style.width = cellSize + "px";
      el.style.height = cellSize + "px";
    }
    // Sub-pixel positions, deliberately: rounding each column to whole pixels
    // makes the gaps visibly uneven across a row.
    let x = originX + column * step;
    let y = row * rowHeight;

    if (reflow) {
      /* Crossing into another density does not drop the tiles into it: each
         one travels from where it was to where the new arrangement wants it,
         and this is how far along that journey it is. Interpolated here rather
         than left to a transition on the transform, because the same property
         is carrying the live scale below -- a transition would make the zoom
         lag the fingers, which is the one thing it must never do. */
      const was = reflow.from.get(iconIndex);
      if (was) {
        x = was.x + (x - was.x) * travel;
        y = was.y + (y - was.y) * travel;
        if (el.style.opacity) el.style.opacity = "";
      } else {
        // Arriving from off screen: it has nowhere to travel from, so it fades.
        el.style.opacity = travel.toFixed(3);
      }
    }

    /* Where the tile sits in the container, the zoom aside. A crossing that
       lands while this one is still travelling starts it again from here. */
    el._x = x;
    el._y = y;

    let transform;
    if (pinch) {
      /* The same layout drawn at another size, about the point between the
         fingers, so whatever is under them stays under them. Tile by tile
         rather than by scaling the container: the container is as tall as the
         whole list, and promoting that to a layer to scale it would cost far
         more than the thirty-odd tiles actually on screen. The tiles keep
         their real width and height throughout, so nothing re-lays out and
         the release has a size to glide back to. */
      x = pinch.originX + (x - pinch.originX) * pinch.scale;
      y = pinch.originY + (y - pinch.originY) * pinch.scale;
      transform = "translate(" + x.toFixed(2) + "px," + y.toFixed(2) + "px) scale("
        + pinch.scale.toFixed(4) + ")";
    } else {
      transform = "translate(" + x.toFixed(2) + "px," + y.toFixed(2) + "px)";
    }
    el.style.transform = transform;

    if (el._iconIndex !== iconIndex) {
      el._iconIndex = iconIndex;
      el.dataset.index = String(iconIndex);
      el.setAttribute("aria-label", getName(iconIndex));
      el.innerHTML = renderSvg(iconIndex);
    }

    const isSelected = desktop && iconIndex === selected;
    if (el._selected !== isSelected || el._selectionMode !== desktop) {
      el._selected = isSelected;
      el._selectionMode = desktop;
      el.classList.toggle("cell--selected", isSelected);
      if (desktop) {
        // These are buttons, so aria-pressed is the supported selected-state
        // signal. aria-selected only applies to roles such as option and tab.
        el.setAttribute("aria-pressed", isSelected ? "true" : "false");
      } else {
        /* A phone cell opens a detail sheet; it does not toggle selection.
           Leaving aria-pressed on it makes assistive technology announce a
           checkbox-like control whose state never changes. */
        el.removeAttribute("aria-pressed");
      }
    }

    slot++;
  }

  for (; slot < pool.length; slot++) {
    if (pool[slot].style.display !== "none") pool[slot].style.display = "none";
  }
}

const schedulePaint = onFrame(paint);

function handleResize() {
  if (measure()) applyHeight();
  paint();
}

export function initGrid({ onSelectIcon, onCopyIcon = null }) {
  scrollEl = $("grid-scroll");
  gridEl = $("grid-sizer");
  cellsEl = $("grid-cells");
  onSelect = onSelectIcon;
  onCopy = onCopyIcon;
  wireGridPinch(scrollEl, {
    enabled: () => !isDesktop() && items.length > 0,
    begin: beginPinch,
    update: updatePinch,
    end: endPinch,
  });

  scrollEl.addEventListener("scroll", schedulePaint, { passive: true });
  window.addEventListener("resize", onFrame(handleResize));
  window.addEventListener("orientationchange", onFrame(handleResize));

  /* The first layout runs before the content is tall enough to need a
     scrollbar. On a platform that reserves space for one -- any desktop
     browser outside macOS overlay scrollbars -- it then appears and takes
     ~10px off the pane, leaving the row measured against a width it no longer
     has and the right gutter short by that much. Watching the container
     catches that, and every later pane resize with it.

     Only width matters: applyHeight() changes the height, so reacting to that
     would loop. */
  if (typeof ResizeObserver === "function") {
    let observedWidth = -1;
    new ResizeObserver(() => {
      const width = cellsEl.clientWidth;
      if (width === observedWidth) return;
      observedWidth = width;
      if (measure()) applyHeight();
      paint();
    }).observe(cellsEl);
  }

  cellsEl.addEventListener("click", (event) => {
    const cell = event.target.closest(".cell");
    if (!cell || cell._iconIndex < 0) return;
    /* Ctrl-click copies without selecting, so the inspector keeps whatever it
       was showing. Cmd-click too: on a Mac, Ctrl-click is the context menu and
       never reaches here as a click. */
    if ((event.ctrlKey || event.metaKey) && onCopy && isDesktop()) {
      onCopy(cell._iconIndex);
      return;
    }
    onSelect(cell._iconIndex);
  });

  cellsEl.addEventListener("animationend", (event) => {
    if (event.animationName === "cell-copied") {
      event.target.classList.remove("cell--copied");
    }
  });
}

/**
 * Display a new list of icons, scrolled back to the top.
 *
 * `preserveScroll` keeps the reader's place when the list is being rebuilt
 * underneath them rather than genuinely replaced -- unstarring an icon while
 * browsing Favorites should not fling the grid back to the first row.
 */
export function setItems(list, { preserveScroll = false } = {}) {
  stopReflow();
  items = list;
  for (const el of pool) {
    el._iconIndex = -1;
    el._selected = null;
  }
  measure();
  applyHeight();

  if (preserveScroll) {
    // The list may now be shorter than the current offset.
    const furthest = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
    if (scrollEl.scrollTop > furthest) scrollEl.scrollTop = furthest;
  } else {
    scrollEl.scrollTop = 0;
  }

  paint();
}

/** Re-run geometry after the grid becomes visible (it cannot measure hidden). */
export function refreshLayout() {
  measure();
  applyHeight();
  paint();
}

/* ----------------------------------------------------------- selection */

/**
 * Mark an icon as the one the inspector is showing. Pass -1 to clear.
 * Only the desktop UI has a persistent selection; the phone opens a sheet.
 */
export function setSelectedIcon(index) {
  if (selected === index) return;
  selected = index;
  paint();
}

export const selectedIcon = () => selected;

/**
 * Flash an icon's tile green: the Copy SVG button's confirmation, for a copy
 * made by Ctrl-clicking the tile. Desktop only; see .cell--copied.
 */
export function flashCopied(iconIndex) {
  const el = pool.find((cell) =>
    cell._iconIndex === iconIndex && cell.style.display !== "none");
  if (!el) return;
  // Copying the same icon again restarts the flash rather than being ignored.
  el.classList.remove("cell--copied");
  void el.offsetWidth;
  el.classList.add("cell--copied");
}

/* --------------------------------------------------------- grid density */

/* Where every visible tile is on screen right now, by icon. Read from the page
   rather than worked out from the old geometry, so a step that lands while the
   last one is still gliding starts from where the tiles really are. */
function tilePositions() {
  const boxes = new Map();
  for (const el of pool) {
    if (el._iconIndex < 0 || el.style.display === "none") continue;
    boxes.set(el._iconIndex, el.getBoundingClientRect());
  }
  return boxes;
}

/* Glide every visible tile from `before` to where paint() has just put it.
   Each starts at its old place and size -- a transform over its new one, which
   is why .cell scales from its top-left corner -- and eases to nothing. A tile
   that was not on screen before fades in where it lands. Transform and opacity
   only, so the whole move can run on the compositor. */
function glideFrom(before) {
  const origin = cellsEl.getBoundingClientRect();
  const moving = [];
  for (const el of pool) {
    if (el._iconIndex < 0 || el.style.display === "none") continue;
    const box = before.get(el._iconIndex);
    const target = el.style.transform;
    el.style.transition = "none";
    if (box) {
      el.style.transform =
        "translate(" + (box.left - origin.left).toFixed(2) + "px," +
        (box.top - origin.top).toFixed(2) + "px) scale(" +
        (box.width / cellSize).toFixed(4) + ")";
    } else {
      el.style.opacity = "0";
    }
    moving.push([el, target]);
  }
  if (moving.length === 0) return;

  void cellsEl.offsetWidth;   // commit the start positions before easing away
  const timing = GLIDE_MS + "ms " + GLIDE_EASE;
  for (const [el, target] of moving) {
    el.style.transition = "transform " + timing + ", opacity " + timing;
    el.style.transform = target;
    el.style.opacity = "";
  }

  /* The inline transition has to come off again, or the next scroll's repaint
     would glide instead of place. A timer rather than transitionend: a tile
     that did not move fires no transitionend at all. */
  clearTimeout(glideTimer);
  glideTimer = setTimeout(() => {
    for (const el of pool) {
      if (el.style.transition) el.style.transition = "";
    }
  }, GLIDE_MS + 50);
}

/* An anchor resolved into the list itself: which icon was under the gesture,
   how far into its row it sat, and where in the pane. Resolved once, when the
   gesture starts, so a pinch half a second old still lands on the icon it
   began under rather than one read back off a grid that is mid-scale. */
function resolveAnchor(point) {
  if (!point || rowHeight <= 0) return null;
  const view = scrollEl.getBoundingClientRect();
  const viewY = Math.min(Math.max(point.clientY - view.top, 0), scrollEl.clientHeight);
  const at = Math.max(0, (scrollEl.scrollTop + viewY - offsetTop) / rowHeight);
  const x = point.clientX - cellsEl.getBoundingClientRect().left - originX;
  const column = Math.min(columns - 1, Math.max(0, Math.floor(x / step)));
  return {
    item: Math.floor(at) * columns + column,
    within: at - Math.floor(at),
    viewY,
  };
}

/**
 * Desktop only. Re-lays the grid around a new column count, holding scroll.
 *
 * `anchor` is a viewport point -- the pointer, for a Ctrl-wheel zoom -- whose
 * icon should stay under it; without one, the top of the pane holds.
 * `animate` glides the tiles to their new places instead of cutting.
 */
export function setGridColumns(count, { anchor = null, animate = false } = {}) {
  if (count === targetColumns) return;
  targetColumns = count;
  if (!isDesktop()) return;
  relayoutColumns({ anchor: resolveAnchor(anchor), animate });
}

function relayoutColumns({ anchor = null, animate = false, keepPinch = false } = {}) {
  const before = animate && !prefersReducedMotion() ? tilePositions() : null;
  if (!keepPinch) { pinch = null; stopReflow(); }

  /* Anchor on an icon, not a row index: a row holds a different set of icons
     at every density, so holding the row number would walk the reader through
     the list every time they moved the slider.

     With no anchor point it is the icon at the top of the viewport, fractional
     on purpose -- it keeps a part-scrolled row part-scrolled. With one it is
     the icon the gesture started on, and its row goes back at the same height
     under it. The icon may change column; the glide shows it moving there. */
  const topItem = anchor || rowHeight <= 0
    ? 0
    : ((scrollEl.scrollTop - offsetTop) / rowHeight) * columns;

  measure();
  applyHeight();
  const anchorRow = anchor
    ? Math.floor(anchor.item / columns) + anchor.within
    : topItem / columns;
  scrollEl.scrollTop = Math.max(0,
    offsetTop + anchorRow * rowHeight - (anchor ? anchor.viewY : 0));
  paint();
  if (before) glideFrom(before);
}

/* ------------------------------------------------------------ pinch sizing */

/* A pinch draws the size being asked for while the fingers are still moving,
 * and settles onto the grid when they lift.
 *
 * Two things move, on different terms, and keeping them apart is the whole
 * trick.
 *
 * The *size* follows the fingers exactly, the whole way, as a scale on the
 * visible tiles. Their real width and height never change, so nothing re-lays
 * out per frame and the release always has a size to settle back to.
 *
 * The *arrangement* is whichever density is nearest that size, and the grid
 * really re-lays out to it under the fingers, mid-gesture. It has to: the same
 * tiles merely drawn smaller would strand two big columns in the middle of an
 * empty pane instead of giving the six small ones being asked for. The tiles
 * travel to their new places rather than appearing in them, over GLIDE_MS on
 * the sheet's curve, which is the part of a zoom worth watching -- and because
 * the scale rebases onto the new cell as each density is crossed, the size
 * does not change across a crossing. What the reader sees is the icons
 * rearranging at a steady zoom, never the zoom itself jumping.
 *
 * Nothing is committed until the fingers lift, so there is nothing to
 * overshoot. The shape this replaced stepped one column per 18% of finger
 * travel and animated each step, which put the reader past what they were
 * aiming for before the first step had finished arriving. */

/** The cell size each phone density would draw at the pane's current width. */
function mobileCellSizes() {
  const width = cellsEl.clientWidth;
  const gutter = parseFloat(getComputedStyle(gridEl).paddingLeft) || GAP_MAX_FALLBACK;
  const sizes = new Map();
  for (let n = MIN_MOBILE_COLUMNS; n <= MAX_MOBILE_COLUMNS; n++) {
    sizes.set(n, geometryFor(width, n, gutter).cell);
  }
  return sizes;
}

/* An overshoot that tends to a limit rather than running away: the first
   pixels past the smallest or largest density still answer the finger, the
   rest barely do, and it can never reach a density that does not exist. */
function give(excess) {
  return 1 + PINCH_GIVE * (1 - 1 / (1 + (excess - 1) / PINCH_GIVE));
}

/* Zoom is read in ratios, not pixels -- halving a tile reads as one step
   whatever the tile started at -- so the density a size belongs to is the one
   nearest in ratio. Between 2 and 6 columns the sizes are nothing like evenly
   spaced, and choosing by pixels would hand most of the gesture to the
   crowded end of the range.

   The density already on screen holds a little past halfway, so a finger
   resting on a boundary cannot flicker the grid between two layouts. */
function nearestDensity(sizes, wanted, current) {
  let best = MIN_MOBILE_COLUMNS;
  let closest = Infinity;
  for (const [count, size] of sizes) {
    const apart = Math.abs(Math.log(size / wanted))
      - (count === current ? PINCH_HYSTERESIS : 0);
    if (apart < closest) { closest = apart; best = count; }
  }
  return best;
}

/* The point the scale turns about, in the cell container's own space. Re-read
   after every crossing: re-anchoring the scroll moves the container under the
   fingers, and the point that has to stay still is the one on the screen. */
function syncPinchOrigin() {
  const box = cellsEl.getBoundingClientRect();
  pinch.originX = pinch.point.clientX - box.left;
  pinch.originY = pinch.point.clientY - box.top;
}

function beginPinch(point) {
  pinch = null;
  stopReflow();
  if (cellSize <= 0 || cellsEl.clientWidth === 0) return;
  /* A pinch that lands during the last one's settle takes over from where the
     tiles have got to; nothing may still be easing under it. */
  clearTimeout(glideTimer);
  for (const el of pool) {
    if (el.style.transition) el.style.transition = "";
  }
  pinch = {
    point,
    baseCell: cellSize,
    sizes: mobileCellSizes(),
    anchor: resolveAnchor(point),
    started: mobileColumns,
    density: mobileColumns,
    scale: 1,
    originX: 0,
    originY: 0,
  };
  syncPinchOrigin();
}

/**
 * Cross into another density, under the fingers. The arrangement changes at
 * once -- every tile is handed its new column -- but the tiles travel there
 * rather than appearing there, which is the part of a zoom worth watching.
 * Meanwhile the scale carries on answering the fingers, so the size does not
 * pause, stutter or lag while the rearranging happens.
 *
 * `rebase` is how much the zoom's scale is about to change by, inverted: the
 * factor that restates the old places in the new layout's units. See below.
 */
function crossInto(density, rebase) {
  const wasOrigin = { x: pinch.originX, y: pinch.originY };
  /* The zoom itself is the reader's own hand and stays whatever they ask of
     it, but the rearranging is this file's idea, so it is the part that goes.
     Reading the setting before the tiles are gathered keeps the gathering off
     the path entirely. */
  const travels = !prefersReducedMotion();
  const from = new Map();
  if (travels) {
    for (const el of pool) {
      if (el._iconIndex < 0 || el.style.display === "none") continue;
      from.set(el._iconIndex, { x: el._x, y: el._y });
    }
  }
  stopReflow();

  pinch.density = density;
  mobileColumns = density;
  relayoutColumns({ anchor: pinch.anchor, keepPinch: true });
  syncPinchOrigin();
  if (!travels) return;

  /* The tiles' old places, restated in the new layout's own units.
   *
   * The scale rebases across a crossing -- that is exactly what holds the zoom
   * steady through it -- so one unit means a different distance on either
   * side, and a journey measured in the old units would start every tile a
   * long step from where the eye last saw it, furthest at the edges of the
   * pane. Scaling each place about the fixed point, by however much the zoom
   * rebased by, inverted, is the whole of the correction. The scroll's own
   * shift needs no term of its own -- re-reading the origin above has already
   * absorbed it. */
  for (const place of from.values()) {
    place.x = pinch.originX + (place.x - wasOrigin.x) * rebase;
    place.y = pinch.originY + (place.y - wasOrigin.y) * rebase;
  }

  reflow = { from, started: performance.now(), frame: 0, timer: 0 };
  /* Driven from here rather than by a transition, and so it needs its own
     clock: the fingers may stop moving -- or lift -- halfway through, and the
     journey still has to finish. The timer is the backstop, because rAF does
     not fire in a backgrounded tab and a grid frozen mid-rearrangement would
     be worse than one that never animated. */
  reflow.frame = requestAnimationFrame(stepReflow);
  reflow.timer = setTimeout(finishReflow, GLIDE_MS + 100);
}

/* How far through the rearrangement the clock says we are. Read at every
   repaint rather than only on the animation frame below, so a paint driven by
   the fingers is never a frame behind one driven by the clock. */
function reflowProgress() {
  const through = (performance.now() - reflow.started) / GLIDE_MS;
  return through >= 1 ? 1 : glideEase(through);
}

function stepReflow() {
  if (!reflow) return;
  reflow.frame = 0;
  if (reflowProgress() >= 1) { finishReflow(); return; }
  reflow.frame = requestAnimationFrame(stepReflow);
  paint();
}

/** Drop the journey wherever it has got to. The caller repaints. */
function stopReflow() {
  if (!reflow) return;
  cancelAnimationFrame(reflow.frame);
  clearTimeout(reflow.timer);
  reflow = null;
  for (const el of pool) {
    if (el.style.opacity) el.style.opacity = "";
  }
}

function finishReflow() {
  if (!reflow) return;
  stopReflow();
  paint();
}

function updatePinch(ratio) {
  if (!pinch) return;
  const smallest = pinch.sizes.get(MAX_MOBILE_COLUMNS);
  const largest = pinch.sizes.get(MIN_MOBILE_COLUMNS);

  let wanted = pinch.baseCell * ratio;
  if (wanted > largest) wanted = largest * give(wanted / largest);
  else if (wanted < smallest) wanted = smallest / give(smallest / wanted);

  const next = nearestDensity(pinch.sizes, wanted, pinch.density);
  const scale = wanted / pinch.sizes.get(next);
  /* The two scales either side of the crossing, not the two cell sizes: the
     fingers move within the frame that crosses, and the correction has to be
     against what is actually on the screen rather than what a density draws
     at rest. */
  if (next !== pinch.density) crossInto(next, pinch.scale / scale);

  pinch.scale = scale;
  paint();
}

/** Settle onto the grid the gesture ended on. */
function endPinch() {
  if (!pinch) return;
  const { density, started } = pinch;
  /* Read where the tiles are first -- part way through a crossing, very
     possibly -- so the settle picks up whatever the gesture left in flight and
     carries it to the end in one motion instead of two. */
  const before = prefersReducedMotion() ? null : tilePositions();
  pinch = null;
  stopReflow();
  paint();
  if (density !== started) writeMobileColumns(density);
  if (before) glideFrom(before);
}

/** The desktop column count actually on screen: the preference, capped by fit. */
export const columnsShown = () => Math.min(targetColumns, capacity);

/** The most columns the desktop pane can hold at the minimum tile size. */
export const columnCapacity = () => capacity;

/** Run `fn` whenever the columns shown or the pane's capacity change. */
export function onGridColumnsChange(fn) {
  columnListeners.add(fn);
}

/**
 * The icon `columns`/1 steps away from the selection, for arrow-key browsing.
 * Returns -1 when the move would leave the list.
 */
export function neighborOf(iconIndex, direction) {
  const at = items.indexOf(iconIndex);
  if (at === -1) return items.length ? items[0] : -1;

  const step = direction === "left" ? -1
    : direction === "right" ? 1
    : direction === "up" ? -columns
    : columns;

  const next = at + step;
  if (next < 0 || next >= items.length) return -1;
  return items[next];
}

/** Scroll an icon into view, keeping a row of context where possible. */
export function revealIcon(iconIndex) {
  const at = items.indexOf(iconIndex);
  if (at === -1 || rowHeight <= 0) return;

  const row = Math.floor(at / columns);
  const rowTop = offsetTop + row * rowHeight;
  const rowBottom = rowTop + rowHeight;
  const viewTop = scrollEl.scrollTop;
  const viewBottom = viewTop + scrollEl.clientHeight;

  if (rowTop < viewTop) {
    scrollEl.scrollTop = Math.max(0, rowTop - rowHeight);
  } else if (rowBottom > viewBottom) {
    scrollEl.scrollTop = rowBottom - scrollEl.clientHeight + rowHeight;
  }
}
