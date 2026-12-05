/* Grid metrics.
 *
 * The Home screen is iOS 6's own, drawn at the size of the phone it is on.
 * Every number below is iOS 6's, in points on its 320pt-wide screen; a wider
 * phone gets the same Home screen scaled up, never a different one. Everything
 * else in the app reads its geometry from the object this module returns, so
 * there is one source of truth for where an icon belongs.
 */

import { DEFAULT_ICON_SIZE, getIconSize } from './icon-size.js';
import { hasHomeButton } from './home-style.js';
import { turnedInsets } from './portrait.js';

const COLUMNS = 4;
const BASE_W = 320;     /* iOS 6's screen width: here the scale is exactly 1 */
const ICON = 57;        /* iOS 6's icon, measured off the device artwork */
const ROW_PITCH = 88;   /* measured off the reference screenshot */
const GRID_TOP = 13.5;  /* first row's artwork sits this far below the status bar */
const LABEL = 18;       /* a label's box below its icon: 3pt gap, 15pt line */
const CLEAR = 9;        /* the last label to the page dots, on both iOS 6 screens */
const DOTS = 6.5;       /* the page dots' strip */
const DOCK = 92;        /* the dock: an icon list, its glass the bottom 45pt */
const MIN_ROWS = 3;
const MAX_ROWS = 6;
/* With a Home button under it (js/home-style.js) the screen is an iPhone
   5's: five rows and no more, however much taller its scaled-up box could
   count as. */
const HOME_BUTTON_ROWS = 5;

/* Not much larger than a modern iPhone draws its icons: 60pt, on every
   iPhone from the 6 on. Scaled any further with the width, a 13 Pro's icons
   came out at 69.5pt and looked oversized beside every other phone's.
   Settings can move the cap (js/icon-size.js), whose default is 63pt, the
   owner's choice. */
const DEFAULT_MAX_SCALE = DEFAULT_ICON_SIZE / ICON;
const maxScale = () => getIconSize() / ICON;

/* An app's UIKit screens -- bars, tables, type -- grow with the width too,
   but only as far as the SF Symbols browser's iOS 6 theme draws them on a
   13 Pro, which the owner tuned by eye on that phone: a 44pt row at 52px. */
const MAX_APP_SCALE = 52 / 44;

/* The home indicator on an iPhone without a Home button is a 5pt bar 8pt up
   from the bottom edge, so its top is 13pt up. The dock stands on it: raised
   that far and no further, its labels clear the bar, and its glass reaches
   down behind the bar to the edge of the screen as it did in iOS 6. The rest
   of the 34pt safe area is the Home screen's. */
const HOME_INDICATOR = 13;

/* At 320pt the outer columns' artwork sits 17pt in from the edges and the
   gaps between icons are 19.33pt: the 92pt four icons leave, shared 17 to
   each edge and 58 to the three gaps. A wider screen shares its spare width
   in the same proportion. */
const EDGE_SHARE = 17 / 92;
const GAP_SHARE = (58 / 3) / 92;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/* Top of the grid to the bottom of the dock, for a page `rows` tall, at
   iOS 6's own size: the last row's label clears the page dots by 9pt, as it
   does on iOS 6's own 3.5" and 4" screens -- both fit their rows exactly. */
const heightFor = (rows) =>
  GRID_TOP + (rows - 1) * ROW_PITCH + ICON + LABEL + CLEAR + DOTS + DOCK;

/* The bottom safe-area inset, read the only reliable way script can read
   env(): off a probe. */
function bottomInset(host) {
  /* Turned on its side, the box's bottom is one of the page's sides. */
  const turned = turnedInsets();
  if (turned) return turned.bottom;
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
    'padding-bottom:constant(safe-area-inset-bottom);padding-bottom:env(safe-area-inset-bottom,0px)';
  host.appendChild(probe);
  const inset = parseFloat(getComputedStyle(probe).paddingBottom) || 0;
  probe.remove();
  return inset;
}

export function measure(springboard) {
  const pageW = springboard.clientWidth;
  const pageH = springboard.clientHeight;

  /* With a Home button the screen ends above the glass it sits in, clear of
     the home indicator, and is an iPhone 5's shape: no dock lift, and five
     rows. Its size is the Icon Size setting's to say, as everywhere. */
  const real = hasHomeButton();

  /* How far the dock stands above the bottom edge: on the home indicator,
     where there is one. It is the phone's, not iOS 6's, so it is never
     scaled. */
  const lift = real ? 0 : Math.min(bottomInset(springboard), HOME_INDICATOR);
  const room = pageH - lift;

  /* As many rows as fit at iOS 6's own size, and never more than six: four
     on a 3.5" screen, five on a 4", exactly as iOS 6 had them, and six on
     every iPhone since. */
  const fits = Math.floor((room - heightFor(1)) / ROW_PITCH + 0.001) + 1;
  const rows = clamp(fits, MIN_ROWS, real ? HOME_BUTTON_ROWS : MAX_ROWS);

  /* Then the whole Home screen grows until it fills the width or the height,
     whichever runs out first, and no further than the icon size's cap, 63pt
     by default. A 320pt iPhone stays at 1. A 13 Pro stops at the cap, 63 / 57,
     and its spare width goes to the gaps between the columns. Over a Home
     button the box is a 4" screen's shape, so at the setting's largest the
     width's scale fills it exactly and nothing is left to share out -- iOS
     6 to the point, 1.22 times over on a 13 Pro, which the owner found a
     little too large there too. */
  const fit = Math.min(pageW / BASE_W, room / heightFor(rows));
  const scale = Math.min(fit, maxScale());

  /* Height left over is shared evenly between the gaps between the rows and
     the margins above the first and below the last, the way a modern Home
     screen centres its grid, rather than pooled above the dock or all spent
     between the rows -- which on a 13 Pro spread them 115pt apart. iOS 6's
     own screens have none. */
  const extra = Math.max(0, room - heightFor(rows) * scale);
  const share = extra / (rows + 1);

  const iconSize = ICON * scale;
  /* An icon list's artwork this far below its top edge: the dock's always,
     and the page's plus its share of the spare height. */
  const iconTop = GRID_TOP * scale;
  const gridTop = iconTop + share;
  const cellH = ROW_PITCH * scale + share;
  const dockH = DOCK * scale + lift;
  const dotsH = DOTS * scale;
  const gridH = pageH - dockH - dotsH;

  /* The columns spread across the width. A cell is one column pitch wide,
     centred on its icon; the first starts `gridLeft` in from the page edge.
     On the reference screen the artwork lands at 17, 93, 170 and 246. */
  const spare = pageW - COLUMNS * iconSize;
  const edge = spare * EDGE_SHARE;
  const gap = spare * GAP_SHARE;
  const cellW = iconSize + gap;
  const gridLeft = edge - gap / 2;

  return {
    pageW,
    pageH,
    scale,
    /* The app switcher's tray, at the Home screen's scale as it would be at
       the default icon size: the tray holds the icon size's own slider, so
       it must not change size under the finger that is setting it. */
    trayScale: Math.min(fit, DEFAULT_MAX_SCALE),
    appScale: Math.min(pageW / BASE_W, MAX_APP_SCALE),
    cols: COLUMNS,
    rows,
    cellW,
    cellH,
    gridLeft,
    gridTop,
    iconTop,
    gridH,
    dockH,
    dotsH,
    lift,
    iconSize,
    capacity: COLUMNS * rows,
  };
}

/* Where icon `index` sits on the icon canvas, which spans every page. */
export function slotPosition(metrics, index) {
  const page = Math.floor(index / metrics.capacity);
  const within = index % metrics.capacity;
  const col = within % metrics.cols;
  const row = Math.floor(within / metrics.cols);
  return {
    page,
    x: page * metrics.pageW + metrics.gridLeft + col * metrics.cellW,
    y: metrics.gridTop + row * metrics.cellH,
  };
}

/* The slot under a point given in icon-canvas coordinates. */
export function slotAtPoint(metrics, x, y, page) {
  const localX = x - page * metrics.pageW - metrics.gridLeft;
  const col = Math.floor(localX / metrics.cellW);
  const row = Math.floor((y - metrics.gridTop) / metrics.cellH);
  return (
    page * metrics.capacity +
    clamp(row, 0, metrics.rows - 1) * metrics.cols +
    clamp(col, 0, metrics.cols - 1)
  );
}

/* --s is the scale; the stylesheets multiply iOS 6's fixed sizes by it --
   label type, the dock, the page dots, the badge, an open folder. --app-s is
   an app's, which its stylesheet multiplies UIKit's points by. --tray-s is
   the app switcher's tray's. */
export function applyMetrics(root, metrics) {
  root.style.setProperty('--s', `${metrics.scale}`);
  root.style.setProperty('--app-s', `${metrics.appScale}`);
  root.style.setProperty('--tray-s', `${metrics.trayScale}`);
  root.style.setProperty('--dock-lift', `${metrics.lift}px`);
  root.style.setProperty('--cell-w', `${metrics.cellW}px`);
  root.style.setProperty('--cell-h', `${metrics.cellH}px`);
  root.style.setProperty('--grid-left', `${metrics.gridLeft}px`);
  /* The dock's icon inset; the pages place their icons from gridTop. */
  root.style.setProperty('--grid-top', `${metrics.iconTop}px`);
  root.style.setProperty('--icon-size', `${metrics.iconSize}px`);
}
