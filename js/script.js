"use strict";

/*
 * Gradient Generator
 *
 * index.html holds the UI, this file drives it, and pages/IOS-colorPicker.html is a
 * full-screen iframe colour picker that talks to this page through postMessage.
 *
 * The preview and the exported PNG share one source of truth: every colour is
 * resolved to the opaque sRGB value the exporter draws (see parseColor), and the
 * exporter reproduces the CSS gradient geometry the preview uses (see paintGradient).
 */
(() => {

// ===========================================================================
// Resolution presets
// ===========================================================================

const RES_PRESETS = [
  {
    w: 1920, h: 1080, label: "1920×1080", sub: "1080p / 16:9",
    icon: '1080p-monitor'
  },
  {
    w: 3840, h: 2160, label: "3840×2160", sub: "4K / 16:9",
    icon: '4k-monitor'
  },
  {
    w: 1170, h: 2532, label: "1170×2532", sub: "iPhone 13 Pro",
    icon: 'iphone'
  },
  {
    w: 1620, h: 2160, label: "1620×2160", sub: "iPad 9th Gen",
    icon: 'ipad'
  },
  {
    w: 1024, h: 1024, label: "1024×1024", sub: "Icon (L) / 1:1",
    icon: '1024-icon'
  },
  {
    w: 2048, h: 2048, label: "2048×2048", sub: "Icon (XL) / 1:1",
    icon: '2048-icon'
  }
];

// ===========================================================================
// Constants
// ===========================================================================

// Storage keys are part of saved user data: keep them stable.
const SETTINGS_STORAGE_KEY = 'gradient_generator_settings_v1';
const FILE_COUNTER_STORAGE_KEY = 'gradient_counter_v9';

const DEFAULT_APP_SETTINGS = { theme: 'light', defaultWidth: 3840, defaultHeight: 2160 };
const THEME_OPTIONS = ['light', 'dark', 'system'];
const THEME_BACKGROUNDS = { light: '#f2f2f7', dark: '#000000' }; // keep in sync with --app-bg (css), index.html and manifest.webmanifest

const MIN_COLORS = 2;
const MAX_COLORS = 24;
const DEFAULT_COLORS = ['ff2462', '0a1bff'];
const PICKER_FALLBACK_HEX = 'FF3B30';
const PICKER_CLOSE_MS = 600;       // the picker's 0.5s slide-away, plus a margin, before it is parked
const INVALID_PREVIEW_BG = '#808080';
const PREVIEW_SCALE = 1;           // the preview fills its stage (.preview-row): full width, or full height
const PREVIEW_RADIUS = 12;

// Colours list
const LIST_MIN_VISIBLE_ROWS = 1;   // a list that would show fewer rows (each with its gap) makes the page scroll instead
const DRAG_EDGE_PX = 44;           // a dragged row this close to the list's edge scrolls the list
const DRAG_SCROLL_MAX_PX = 12;     // per frame, at the very edge
const ROW_LIFT_SCALE = 1.02;       // a dragged row, lifted
const ROW_ANIM_MS = 320;           // a row growing in or collapsing away
const ROW_EASING = 'cubic-bezier(.32,.72,0,1)';
const SWIPE_REVEAL_PX = 88;        // width of the Delete button a left swipe reveals (also --reveal in css)
const SWIPE_LOCK_PX = 8;           // movement before a touch counts as a sideways swipe (or a scroll)
const SWIPE_FLICK_PX_MS = 0.35;    // a release faster than this opens or closes regardless of distance

// Sheets (Presets, Angle, Settings)
const SHEET_DISMISS_FRACTION = 0.25;  // dragging the sheet down this share of its height closes it…
const SHEET_DISMISS_VELOCITY = 0.5;   // …and so does a flick faster than this (CSS px per ms)
const SHEET_TOP_GAP = 12;             // room kept above a sheet (below the preview or the status bar)
const SHEET_SLIDE_MS = 500;           // a sheet (the picker's too) slides in or away this long (css: .sheet)

// System bars (css/style.css, "System bars" and "Theme switch")
const BAR_DIM_FADE_MS = 400;          // the popups' dims fade this long (css: --bar-dim's transition)
const BAR_TRACK_MARGIN_MS = 50;       // iOS goes on reading the bars this much longer than a fade lasts
const THEME_FADE_MS = 250;            // a theme switch fades this long (css: html.theme-fade)

// Angle sheet
const ANGLE_STEP = 45;             // the rotate buttons turn to the next multiple of this; the dial clicks into them
const DIAL_SIZE_MIN = 150;         // the dial's size range (css: --dial-size), chosen to fit the sheet under the preview
const DIAL_SIZE_MAX = 210;
const DIAL_DETENT_PX = 4;          // a drag this close to a 45° mark, along the arc under the finger, holds at the mark
const DIAL_GRAB_PX = 20;           // a press this close to the needle (along the arc) picks it up where it is…
const DIAL_JUMP_MS = 240;          // …any other press sweeps it there this quickly (css: .is-jumping)
const DIAL_KNOB_PX = 13;           // the knob's radius (css: --knob / 2): a tap on it leaves the angle alone
const DIAL_TAP_PX = 6;             // a press that moves less than this is a tap
const DIAL_HUB_PX = 14;            // too near the centre to read a direction from

// Export
const MAX_EXPORT_SIDE = 16384;
const STRIP_PIXELS = 1 << 18;   // pixels rendered per putImageData strip (bounds peak memory)
const FRAME_BUDGET_MS = 24;     // work per frame before yielding so progress can paint
const DITHER_AMPLITUDE = 0.5;
const NOISE_SIZE = 4096;
const NOISE_MASK = NOISE_SIZE - 1;

const MSG_INVALID_SIZE = 'Enter a valid width and height.';
const MSG_INVALID_COLORS = 'One or more colors are invalid.';
const MSG_TAP_TO_SAVE = 'Tap “Save Gradient” to open the share sheet.';
const MSG_TOO_LARGE = 'That resolution is too large for this device.';

// ===========================================================================
// DOM
// ===========================================================================

const $ = (id) => document.getElementById(id);
const iconMarkup = (name) => `<svg class="icon-svg" aria-hidden="true" focusable="false"><use href="#icon-${name}"></use></svg>`;
const root = document.documentElement;

const resW = $('resW');
const resH = $('resH');

const tbPresets = $('tbPresets');
const tbAngle = $('tbAngle');
const tbSwap = $('tbSwap');
const tbType = $('tbType');
const gradientTypeIcon = tbType.querySelector('use');
const tbSettings = $('tbSettings');
const tbAngleRotator = $('tbAngleRotator');

const svgContainer = $('svg-container');
const vectorRect = $('vector-rect');

const colorsList = $('colorsList');
const colorsHeader = document.querySelector('.colors-header');
const previewRowEl = document.querySelector('.preview-row');
const minusBtn = $('minusBtn');
const plusBtn = $('plusBtn');
const generateBtn = $('generateBtn');
const statusEl = $('status');
const footerEl = document.querySelector('.footer');

const angleLayer = $('angleSheet');
const angleSheet = angleLayer.querySelector('.sheet');
const angleHeader = angleLayer.querySelector('.sheet-header');
const angleBody = angleLayer.querySelector('.sheet-body');
const angleDim = $('angleDim');
const angleCancel = $('angleCancel');
const angleDone = $('angleDone');
const angleDial = $('angleDial');
const dialTicks = $('dialTicks');
const dialHand = $('dialHand');
const degAngleInput = $('degAngleInput');
const anglePresets = $('anglePresets');
const anglePresetButtons = Array.from(anglePresets.querySelectorAll('.angle-preset'));
const btnHInvert = $('btnHInvert');
const btnVInvert = $('btnVInvert');
const btnRotateCCW = $('btnRotateCCW');
const btnRotateCW = $('btnRotateCW');

const presetsLayer = $('presetsSheet');
const presetsSheet = presetsLayer.querySelector('.sheet');
const presetsHeader = presetsLayer.querySelector('.sheet-header');
const presetsBody = presetsLayer.querySelector('.sheet-body');
const presetCloseBtn = $('presetCloseBtn');
const presetGrid = $('presetGrid');

const settingsLayer = $('settings');
const settingsSheet = settingsLayer.querySelector('.sheet');
const settingsHeader = settingsLayer.querySelector('.sheet-header');
const settingsDone = $('settingsDone');
const settingsBody = settingsLayer.querySelector('.sheet-body');
const themeInputs = Array.from(settingsLayer.querySelectorAll('input[name="theme"]'));
const settingsDefaultW = $('settingsDefaultW');
const settingsDefaultH = $('settingsDefaultH');
const appVersion = $('appVersion');
// The app behind a sheet, made inert while the sheet is open.
const appRegions = Array.from(document.querySelectorAll('.preview-row, .size-section, .section.panel, .footer'));

const cpIframe = $('cpIframe');
const themeColorMetas = Array.from(document.querySelectorAll('meta[name="theme-color"]'));
const statusBand = document.querySelector('.status-band');
const bottomBand = document.querySelector('.bottom-band');

const systemThemeQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

// ===========================================================================
// State
// ===========================================================================

let gradientType = 'linear';      // 'linear' | 'angular'
let angleDeg = 0;                 // normalised by normalizeAngleDeg
let dialTurn = 0;                 // the angle dials' rotation: angleDeg plus whole turns, so they always turn the short way

let appSettings = loadAppSettings();
let currentEffectiveTheme = getEffectiveTheme(appSettings.theme);
let themeFadeTimer = 0;           // ends a theme switch's fade (css: html.theme-fade)

let barTrackUntil = 0;            // iOS reads the system bars' colours every frame until then (see "System bars")
let barFrame = 0;
let bottomBandTimer = 0;          // gives the bottom bar back to the page once a closing sheet has slid away
let popupMovedAt = -Infinity;     // when a popup last opened, closed or was dragged

let isExporting = false;
let gradientRevision = 0;
let pendingShare = null;          // { blob, filename } waiting for a fresh tap to share

let pickerReady = false;
let pickerCallback = null;
let pickerInitialHex = null;
let pickerCancelCallback = null;
let pickerParkTimer = 0;

let pageFlow = false;            // true on screens too short for the list to scroll (see updateLayoutMode)
let rowDrag = null;               // the reorder in progress (see "Reordering"), if any
let swipe = null;                 // the sideways swipe in progress (see "Swipe to delete"), if any
let openRow = null;               // the .color-row whose Delete button is showing, if any
let suppressClickUntil = 0;       // a mouse swipe must not end in a click on what it started on

let presetsOpen = false;
let releasePresetsDrag = () => {};  // ends a title-bar drag of the presets sheet (bindSheetDrag)

let angleOpen = false;
let angleAtOpen = null;          // angle and color order to restore on Cancel
let dialDrag = null;              // the dial turn in progress (see "Dial"), if any
let releaseAngleDrag = () => {};  // ends a title-bar drag of the angle sheet (bindSheetDrag)

let settingsOpen = false;
let releaseSettingsDrag = () => {};

// ===========================================================================
// Small helpers
// ===========================================================================

function readResolution(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return 0;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function errorMessage(err) {
  return String((err && err.message) || err || 'Something went wrong.');
}

function setStatus(message) {
  statusEl.textContent = message || '';
  updateLayoutMode();
}

function prefersReducedMotion() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

// ===========================================================================
// Settings and theme
// ===========================================================================

function normalizeTheme(theme) {
  return THEME_OPTIONS.includes(theme) ? theme : DEFAULT_APP_SETTINGS.theme;
}

function normalizeSettingsResolution(value, fallback = 0) {
  const n = readResolution(value);
  return n > 0 && n <= MAX_EXPORT_SIDE ? n : fallback;
}

function loadAppSettings() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) || '{}') || {}; } catch (_) {}
  return {
    theme: normalizeTheme(saved.theme),
    defaultWidth: normalizeSettingsResolution(saved.defaultWidth, DEFAULT_APP_SETTINGS.defaultWidth),
    defaultHeight: normalizeSettingsResolution(saved.defaultHeight, DEFAULT_APP_SETTINGS.defaultHeight)
  };
}

function saveAppSettings() {
  try { localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(appSettings)); } catch (_) {}
}

function getEffectiveTheme(theme) {
  if (theme === 'system') return systemThemeQuery && systemThemeQuery.matches ? 'dark' : 'light';
  return normalizeTheme(theme);
}

function applyThemeValue(theme) {
  const effective = getEffectiveTheme(theme);
  currentEffectiveTheme = effective;
  root.dataset.theme = effective;
  root.dataset.themeSetting = normalizeTheme(theme);
  // Keep the browser chrome tint in step with the app theme, not just the OS theme.
  themeColorMetas.forEach((meta) => meta.setAttribute('content', THEME_BACKGROUNDS[effective]));
  syncPickerTheme();
  // The bands' colours come from the theme (css: --app-bg): iOS reads them in this frame, and
  // through the fade when there is one.
  trackSystemBars(root.classList.contains('theme-fade') ? THEME_FADE_MS : 0);
}

function applyThemeSetting() {
  applyThemeValue(appSettings.theme);
  updateThemeControls();
}

/**
 * Switches to the theme setting's colours, fading every one of them at once (css: html.theme-fade).
 * Not while a popup slides or follows a finger, as the fade would replace that motion, and not
 * for a user who prefers reduced motion: then the colours switch at once.
 */
function switchTheme() {
  if (!prefersReducedMotion() && performance.now() - popupMovedAt > SHEET_SLIDE_MS) {
    if (themeFadeTimer) clearTimeout(themeFadeTimer);
    root.classList.add('theme-fade');
    themeFadeTimer = setTimeout(endThemeFade, THEME_FADE_MS + BAR_TRACK_MARGIN_MS);
  }
  applyThemeValue(appSettings.theme);
}

/** Ends a theme switch's fade: its colours jump to the end, and every transition is its own again. */
function endThemeFade() {
  if (themeFadeTimer) { clearTimeout(themeFadeTimer); themeFadeTimer = 0; }
  root.classList.remove('theme-fade');
}

// ===========================================================================
// System bars
// ===========================================================================
//
// iOS paints its status bar, and Safari the area round its bottom toolbar, in the colour of the
// fixed element at that edge of the page: .status-band at the top and .bottom-band at the foot
// (css/style.css, "System bars"), which sit over every popup. This code keeps their colours on
// what each edge shows: the page, dimmed while a popup is open, and the sheet at the foot.
//
// WebKit reads those colours again only when a fixed element appears or disappears, never when a
// colour changes, so a change could wait seconds for an unrelated trigger. barProbe, a hidden
// empty box, switches between fixed and absolute instead: each switch is a fixed element
// appearing or disappearing, and WebKit reads both bands as it draws that frame. While a colour
// fades (a dim, a theme switch) it switches every frame, and the bars fade along.

const barProbe = document.createElement('div');

function initSystemBars() {
  barProbe.setAttribute('aria-hidden', 'true');
  barProbe.style.cssText = 'position:absolute;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;';
  document.body.appendChild(barProbe);
  // Back from the background or the back-forward cache: read the colours again.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) trackSystemBars(); });
  window.addEventListener('pageshow', () => trackSystemBars());
}

/**
 * Has iOS read the bars' colours as the next frame is drawn and, while a colour fades for `ms`,
 * every frame until it has finished.
 */
function trackSystemBars(ms = 0) {
  barTrackUntil = Math.max(barTrackUntil, performance.now() + (ms ? ms + BAR_TRACK_MARGIN_MS : 0));
  if (!barFrame) barFrame = requestAnimationFrame(onBarFrame);
}

// Runs just before the frame's style update, so the switch is drawn with the colours set this frame.
function onBarFrame(now) {
  barFrame = 0;
  barProbe.style.position = barProbe.style.position === 'fixed' ? 'absolute' : 'fixed';
  if (now < barTrackUntil) barFrame = requestAnimationFrame(onBarFrame);
}

/**
 * A popup (sheet or picker) opened or closed. The status bar dims or clears with its dim, in step
 * with it; the bottom bar takes the sheet's colour while the sheet covers the foot of the screen.
 */
function setPopupBars(open) {
  popupMovedAt = performance.now();
  endThemeFade();
  statusBand.classList.remove('is-tracking');
  statusBand.style.setProperty('--bar-dim', open ? '100%' : '0%');
  if (bottomBandTimer) { clearTimeout(bottomBandTimer); bottomBandTimer = 0; }
  if (open) {
    bottomBand.classList.add('is-sheet');
  } else {
    // The sheet covers the foot of the screen until it has slid away.
    bottomBandTimer = setTimeout(() => {
      bottomBandTimer = 0;
      bottomBand.classList.remove('is-sheet');
      trackSystemBars();
    }, SHEET_SLIDE_MS);
  }
  trackSystemBars(BAR_DIM_FADE_MS);
}

/**
 * A popup's title bar is dragged: its dim follows the finger, and the status bar with it. `dim` is
 * the dim's opacity, 0 to 1, or null once the drag ends and the dim fades back open (or, when a
 * close follows, shut).
 */
function dragPopupBars(dim) {
  popupMovedAt = performance.now();
  if (dim === null) {
    statusBand.classList.remove('is-tracking');
    statusBand.style.setProperty('--bar-dim', '100%');
    trackSystemBars(BAR_DIM_FADE_MS);
    return;
  }
  endThemeFade();
  statusBand.classList.add('is-tracking');
  statusBand.style.setProperty('--bar-dim', `${clamp(dim, 0, 1) * 100}%`);
  trackSystemBars();
}

function applyStartupResolution() {
  resW.value = String(appSettings.defaultWidth);
  resH.value = String(appSettings.defaultHeight);
}

// ===========================================================================
// Colours
// ===========================================================================

const colorParseCtx = (() => {
  const c = document.createElement('canvas');
  c.width = 1; c.height = 1;
  return c.getContext('2d', { willReadFrequently: true });
})();
const colorCache = new Map();

/** Accepts "r g b" / "r,g,b" triplets and bare hex; everything else is passed to the CSS parser. */
function normalizeColorInput(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})$/);
  if (m) {
    const [r, g, b] = [m[1], m[2], m[3]].map((v) => Math.max(0, Math.min(255, parseInt(v, 10))));
    return `rgb(${r}, ${g}, ${b})`;
  }
  if (/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(s)) return '#' + s;
  return s;
}

function toHex6(rgb) {
  return rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
}

/**
 * Resolves user text to the opaque sRGB colour the exporter will draw, or null.
 *
 * Validation goes through the canvas colour parser rather than element.style, which
 * also accepts values such as "inherit" or "var(--x)" that no gradient can use. The
 * preview is then built from the resolved rgb() values, so alpha, wide-gamut colours
 * and non-sRGB interpolation can never make the preview differ from the PNG.
 */
function parseColor(raw) {
  const norm = normalizeColorInput(raw);
  if (!norm) return null;
  if (colorCache.has(norm)) return colorCache.get(norm);

  const ctx = colorParseCtx;
  ctx.fillStyle = '#000'; ctx.fillStyle = norm; const onBlack = ctx.fillStyle;
  ctx.fillStyle = '#fff'; ctx.fillStyle = norm; const onWhite = ctx.fillStyle;

  let result = null;
  if (onBlack === onWhite) { // an invalid value leaves the sentinel in place
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = norm;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    const rgb = [d[0], d[1], d[2]];
    result = { rgb, hex: toHex6(rgb), css: `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})` };
  }
  if (colorCache.size >= 512) colorCache.clear();
  colorCache.set(norm, result);
  return result;
}

/** The colour rows that count: in list order, leaving out rows that are animating away. */
function liveRows() {
  return Array.from(colorsList.querySelectorAll('.color-row:not(.is-removing)'));
}

function colorCount() {
  return liveRows().length;
}

/** All colour stops in list order (or in the order of `rows`), or null if any is empty or invalid. */
function readStops(rows = liveRows()) {
  const stops = [];
  for (const row of rows) {
    const color = parseColor(row.querySelector('input.color-text').value);
    if (!color) return null;
    stops.push(color);
  }
  return stops.length >= MIN_COLORS ? stops : null;
}

/** "Top" / "Middle" / "Bottom" for up to three linear stops, else "Color N" (plus its angle when angular). */
/** The picker's title for a stop: "Top Color", "Color 3", "Color 2 (120°)". */
function pickerTitle(label) {
  return /^(Top|Middle|Bottom)$/.test(label) ? `${label} Color` : label;
}

function stopLabel(i, n) {
  if (gradientType === 'angular') {
    const deg = Math.round((i / n) * 360);
    return `Color ${i + 1} (${deg}°)`;
  }
  if (n === 2) return i === 0 ? 'Top' : 'Bottom';
  if (n === 3) return ['Top', 'Middle', 'Bottom'][i];
  return `Color ${i + 1}`;
}

// ===========================================================================
// Preview
// ===========================================================================

let lastPreviewBackground = '';
let previewColorsRaf = 0;

function buildPreviewCss(stops) {
  const css = stops.map((s) => s.css);
  if (gradientType === 'linear') {
    // App angle 0 = first colour at the top, i.e. CSS "to bottom" (180deg).
    return `linear-gradient(${(angleDeg + 180) % 360}deg, ${css.join(', ')})`;
  }
  const n = css.length;
  const positioned = css.map((c, i) => `${c} ${(i / n) * 100}%`).join(', ');
  return `conic-gradient(from ${angleDeg}deg, ${positioned}, ${css[0]} 100%)`;
}

/** `rows` previews another order (a drag in progress); by default the list as it is. */
function updatePreviewColors(rows) {
  const stops = readStops(rows);
  const background = stops ? buildPreviewCss(stops) : INVALID_PREVIEW_BG;
  if (background === lastPreviewBackground) return;
  lastPreviewBackground = background;
  vectorRect.style.background = background;
}

/** rAF-coalesced colour update for high-frequency sources such as the picker. */
function schedulePreviewColors() {
  if (previewColorsRaf) return;
  previewColorsRaf = requestAnimationFrame(() => {
    previewColorsRaf = 0;
    if (!rowDrag) updatePreviewColors();
  });
}

function updatePreviewSize() {
  const w = normalizeSettingsResolution(resW.value, appSettings.defaultWidth);
  const h = normalizeSettingsResolution(resH.value, appSettings.defaultHeight);
  const maxW = svgContainer.clientWidth * PREVIEW_SCALE;
  const maxH = svgContainer.clientHeight * PREVIEW_SCALE;
  let rw = maxW;
  let rh = (maxW / w) * h;
  if (rh > maxH) { rh = maxH; rw = (maxH / h) * w; }
  vectorRect.style.width = rw + 'px';
  vectorRect.style.height = rh + 'px';
}

/** Every edit that changes the output goes through here. */
function onGradientChanged(options) {
  invalidateExport();
  if (options && options.size) updatePreviewSize();
  updatePreviewColors();
}

// ===========================================================================
// Layout: the app is locked to the screen and only the colours list scrolls
// ===========================================================================
//
// The Colors panel grows with its rows until the footer (Generate button) reaches the
// bottom of the screen; from then on the footer stays there and the list scrolls inside
// the panel (CSS: body, .section.panel, .colors-list). The page itself is one screen high
// with overflow hidden and overscroll-behavior none, so it has nothing to scroll and never
// bounces. Nothing here blocks touches: on iOS the list must stay a plain Safari scroll view.
//
// On a screen too short to show even LIST_MIN_VISIBLE_ROWS rows that way (a phone in
// landscape), <html> gets .page-flow and the body scrolls instead, so the Generate button
// can always be reached.

function listCanScroll() {
  return !pageFlow && colorsList.scrollHeight > colorsList.clientHeight + 1;
}

/** The iOS scroll-edge hairline under the Colors header, once rows have scrolled under it. */
function updateScrollEdge() {
  colorsHeader.classList.toggle('is-scrolled', listCanScroll() && colorsList.scrollTop > 0);
}

/**
 * Chooses between the locked layout and .page-flow. Both are measured as if every row
 * were shown, so the answer is the same from either mode and never flips back and forth.
 * The room comes from body's own height (100dvh), which the iOS keyboard does not change.
 */
function updateLayoutMode() {
  if (!footerEl || rowDrag) return;
  const bodyStyle = getComputedStyle(document.body);
  const room = document.body.clientHeight
    - (parseFloat(bodyStyle.paddingTop) || 0)
    - (parseFloat(bodyStyle.paddingBottom) || 0);
  const allRows = colorsList.scrollHeight;
  const hiddenRows = pageFlow ? 0 : allRows - colorsList.clientHeight;
  const content = footerEl.getBoundingClientRect().bottom - previewRowEl.getBoundingClientRect().top + hiddenRows;
  const overflow = content - room;

  const row = colorsList.querySelector('.color-row');
  const gap = parseFloat(getComputedStyle(colorsList).rowGap) || 0;
  const minList = row ? (row.offsetHeight + gap) * LIST_MIN_VISIBLE_ROWS : 0;

  const nextPageFlow = overflow > 0.5 && allRows - overflow < minList;
  if (nextPageFlow !== pageFlow) {
    pageFlow = nextPageFlow;
    root.classList.toggle('page-flow', pageFlow);
  }
  updateScrollEdge();
}

/** Brings a newly added row into view when the list has started to scroll. */
function revealLastRow() {
  if (!listCanScroll()) return;
  colorsList.scrollTo({ top: colorsList.scrollHeight, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

// ===========================================================================
// Colour picker bridge (pages/IOS-colorPicker.html)
// ===========================================================================

const POST_ORIGIN = (location.origin && location.origin !== 'null') ? location.origin : '*';

function getPickerWindow() {
  try { return cpIframe ? cpIframe.contentWindow : null; } catch (_) { return null; }
}

function postToPicker(message) {
  const win = getPickerWindow();
  if (!win) return false;
  try { win.postMessage(message, POST_ORIGIN); return true; } catch (_) { return false; }
}

function syncPickerTheme() {
  if (pickerReady) postToPicker({ action: 'theme', theme: currentEffectiveTheme });
}

function getPreviewRectPayload() {
  const box = vectorRect.getBoundingClientRect();
  return { top: box.top, left: box.left, width: box.width, height: box.height, borderRadius: PREVIEW_RADIUS };
}

/** The screen's safe-area insets, which the picker's iframe cannot read for itself on iOS. */
function getSafeAreaPayload() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;'
    + 'padding:env(safe-area-inset-top, 0px) 0 env(safe-area-inset-bottom, 0px);';
  document.body.appendChild(probe);
  const style = getComputedStyle(probe);
  const insets = { top: parseFloat(style.paddingTop) || 0, bottom: parseFloat(style.paddingBottom) || 0 };
  probe.remove();
  return insets;
}

function isPickerOpen() { return !!pickerCallback; }

/**
 * Moves the picker's iframe off screen (parked) or back over the app. While it covers the
 * app, iOS hands every swipe to it and the colours list cannot scroll (CSS: #cpIframe.is-parked),
 * so it is only there while the picker is open or sliding away.
 */
function parkPicker(parked) {
  if (pickerParkTimer) { clearTimeout(pickerParkTimer); pickerParkTimer = 0; }
  cpIframe.classList.toggle('is-parked', parked);
}

/**
 * Opens the picker on `initialHex` (6 digits, no '#'). `callback` gets every hex while the user
 * picks and the final one on Done. On Cancel `onCancel` runs, or without one `callback` gets
 * `initialHex` back. `title` heads the sheet.
 */
function openCustomPicker(initialHex, callback, title, onCancel) {
  if (!pickerReady || !cpIframe) return false;
  // Dismiss the on-screen keyboard so it cannot cover the sheet.
  try { document.activeElement && document.activeElement.blur(); } catch (_) {}
  pickerCallback = callback;
  pickerInitialHex = initialHex;
  pickerCancelCallback = onCancel || null;
  // Back on screen in this task, before the picker starts its slide-in.
  parkPicker(false);
  cpIframe.style.pointerEvents = 'auto';
  const sent = postToPicker({
    action: 'open',
    data: initialHex,
    title: title || 'Color',
    theme: currentEffectiveTheme,
    previewRect: getPreviewRectPayload(),
    safeArea: getSafeAreaPayload()
  });
  if (sent) setPopupBars(true);
  else closePickerOverlay();
  return sent;
}

function closePickerOverlay() {
  cpIframe.style.pointerEvents = 'none';
  pickerCallback = null;
  pickerInitialHex = null;
  pickerCancelCallback = null;
  setPopupBars(false);
  // The picker reports its result first and then slides away; park it once that is done.
  if (pickerParkTimer) clearTimeout(pickerParkTimer);
  pickerParkTimer = setTimeout(() => parkPicker(true), PICKER_CLOSE_MS);
}

function onPickerMessage(e) {
  const win = getPickerWindow();
  if (!win || e.source !== win || e.origin !== location.origin) return;
  const data = e.data;
  if (!data || typeof data.action !== 'string') return;

  switch (data.action) {
    case 'ready':
      pickerReady = true;
      syncPickerTheme();
      break;
    case 'update':
      if (pickerCallback) pickerCallback(data.hex);
      break;
    case 'confirm':
      if (pickerCallback) pickerCallback(data.hex);
      closePickerOverlay();
      break;
    case 'cancel':
      if (pickerCancelCallback) pickerCancelCallback();
      else if (pickerCallback) pickerCallback(pickerInitialHex);
      closePickerOverlay();
      break;
    case 'dim':
      // The picker's title bar is dragged: the status bar follows its dim (see "System bars").
      if (isPickerOpen()) dragPopupBars(data.value === null ? null : clamp(Number(data.value) || 0, 0, 1));
      break;
  }
}

function initPickerBridge() {
  if (!cpIframe) return;
  window.addEventListener('message', onPickerMessage);
  // Wait for the picker script to respond. An iframe load can also be an error page.
  const ping = () => postToPicker({ action: 'ping' });
  cpIframe.addEventListener('load', ping);
  ping();
}

function sendPreviewRectToPicker() {
  if (isPickerOpen()) {
    postToPicker({ action: 'previewRect', previewRect: getPreviewRectPayload(), safeArea: getSafeAreaPayload() });
  }
}

// ===========================================================================
// "Ghost" inputs: on focus the current value turns grey and the first key replaces it
// ===========================================================================

function endGhost(input) {
  if (input.dataset.ghosting !== '1') return;
  delete input.dataset.ghosting;
  delete input.dataset.ghostValue;
  input.style.color = '';
}

/**
 * Must be attached before the input's own 'input' listeners so they see the final value.
 * `onFocus` runs before the ghost value is captured.
 */
function attachGhostClearBehavior(input, onFocus) {
  if (!input || input.dataset.ghostInit === '1') return;
  input.dataset.ghostInit = '1';

  const replaceValue = (value) => {
    input.value = value;
    endGhost(input);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };

  input.addEventListener('focus', () => {
    if (onFocus) onFocus();
    if (!input.value) return;
    input.dataset.ghosting = '1';
    input.dataset.ghostValue = input.value;
    input.style.color = 'var(--placeholder)';
    try { input.setSelectionRange(input.value.length, input.value.length); } catch (_) {}
  });

  input.addEventListener('blur', () => endGhost(input));

  input.addEventListener('keydown', (e) => {
    if (input.dataset.ghosting !== '1') return;
    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      replaceValue('');
      return;
    }
    const isPrintable = e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;
    if (isPrintable) {
      e.preventDefault();
      replaceValue(e.key);
    }
  });

  input.addEventListener('paste', (e) => {
    if (input.dataset.ghosting !== '1') return;
    e.preventDefault();
    const clipboard = e.clipboardData || window.clipboardData;
    replaceValue((clipboard && clipboard.getData('text')) || '');
  });

  // Fallback for edits that arrive without a usable keydown (predictive text,
  // dictation, some third-party keyboards): keep only what was typed.
  input.addEventListener('input', () => {
    if (input.dataset.ghosting !== '1') return;
    const previous = input.dataset.ghostValue || '';
    const current = input.value;
    endGhost(input);
    if (current.length > previous.length && current.startsWith(previous)) input.value = current.slice(previous.length);
    else if (current.length < previous.length) input.value = '';
  });
}

// ===========================================================================
// Sheets
// ===========================================================================
//
// Bottom sheets over the dimmed app, as in the sister app (iOS Color Picker): Presets, Angle and Settings.
// One is open at a time, and while it is, the app behind it is inert. Dragging a sheet's title
// bar down closes it; a pointercancel (iOS taking the touch) settles it back open. The motion is
// all CSS (css/style.css, "Sheets").

function isSheetOpen() { return presetsOpen || angleOpen || settingsOpen; }

function setAppInert(inert) {
  appRegions.forEach((el) => { el.inert = inert; });
}

/** A hairline under the title bar once the sheet's content has scrolled beneath it. */
function bindSheetHairline(sheet, body) {
  body.addEventListener('scroll', () => sheet.classList.toggle('is-scrolled', body.scrollTop > 0), { passive: true });
}

function resetSheetScroll(sheet, body) {
  body.scrollTop = 0;
  sheet.classList.remove('is-scrolled');
}

/**
 * Lets `header` drag its sheet down: the sheet follows the finger down (and gives a little up),
 * the dim lightens as it goes, and past a quarter of its height or on a downward flick
 * `onDismiss` runs. Returns a function that ends a drag in progress and hands the sheet and the
 * dim back to their CSS transitions, which carry them from where the finger left them to open
 * (or, when the sheet is closing, to closed).
 */
function bindSheetDrag(layer, sheet, header, isOpen, onDismiss) {
  let drag = null;   // { id, startY, lastY, lastT, velocity, offset, height }

  const release = () => {
    const d = drag;
    drag = null;
    layer.classList.remove('dragging');
    sheet.style.transform = '';
    layer.style.removeProperty('--sheet-dim');
    if (d) dragPopupBars(null);
    return d;
  };

  header.addEventListener('pointerdown', (e) => {
    if (!isOpen() || drag || e.button !== 0 || e.target.closest('button')) return;
    drag = {
      id: e.pointerId, startY: e.clientY, lastY: e.clientY, lastT: e.timeStamp, velocity: 0, offset: 0,
      height: Math.max(1, sheet.offsetHeight)
    };
    try { header.setPointerCapture(e.pointerId); } catch (_) { /* synthetic pointer: nothing to capture */ }
    layer.classList.add('dragging');
    dragPopupBars(1);
  });

  header.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dt = e.timeStamp - drag.lastT;
    if (dt > 0) drag.velocity = (e.clientY - drag.lastY) / dt;
    drag.lastY = e.clientY;
    drag.lastT = e.timeStamp;
    // Down follows the finger; up only gives a little, as the sheet is already fully open.
    const dy = e.clientY - drag.startY;
    drag.offset = dy > 0 ? dy : dy / 6;
    sheet.style.transform = `translateY(${drag.offset}px)`;
    const dim = 1 - clamp(drag.offset / drag.height, 0, 1);
    layer.style.setProperty('--sheet-dim', String(dim));
    dragPopupBars(dim);
  });

  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = release();
    if (e.type !== 'pointerup') return;  // cancelled (e.g. iOS took the touch): settle back open
    const flick = e.timeStamp - d.lastT < 100 ? d.velocity : 0;
    const farEnough = d.offset > d.height * SHEET_DISMISS_FRACTION;
    if (flick > SHEET_DISMISS_VELOCITY || (farEnough && flick > -SHEET_DISMISS_VELOCITY)) onDismiss();
  };
  header.addEventListener('pointerup', end);
  header.addEventListener('pointercancel', end);

  return release;
}

// ===========================================================================
// Angle sheet
// ===========================================================================
//
// Opened by the dial button (#tbAngle). The angle is set by the dial (drag or tap), the field, the
// preset angles, the flips and the 45° turns, and every change shows on the preview at once: the
// dim leaves the preview uncovered, and the dial is sized so the sheet fits below it where it can
// (layoutAngleSheet). Done, a tap outside or a drag down keeps the angle; Cancel and Escape put
// back the one the sheet opened with. Angles are whole degrees, 0 to 359, clockwise from 12
// o'clock: where the gradient's first colour starts.

// --- The angle ---
function normalizeAngleDeg(raw) {
  const a = Math.trunc(Number(raw));
  return Number.isFinite(a) ? ((a % 360) + 360) % 360 : 0;
}

function setPopupAngleText(deg, withDegree) { degAngleInput.value = `${normalizeAngleDeg(deg)}${withDegree ? '°' : ''}`; }
function readPopupAngleNumeric() {
  const value = degAngleInput.value.trim().replace(/°$/, '').trim();
  const degrees = Number(value);
  return /^[+-]?\d+$/.test(value) && Number.isSafeInteger(degrees) ? normalizeAngleDeg(degrees) : null;
}

/** `a - b` the short way round, in [-180, 180). */
function angleDelta(a, b) {
  return ((((a - b) % 360) + 540) % 360) - 180;
}

/** Turns both dials (the sheet's and the toolbar's) to `deg` the short way round, and marks the matching preset. */
function updateAngleIndicators(deg) {
  dialTurn += angleDelta(deg, dialTurn);
  const turn = `rotate(${dialTurn}deg)`;
  dialHand.style.transform = turn;
  tbAngleRotator.style.transform = turn;
  angleDial.setAttribute('aria-valuenow', String(deg));
  angleDial.setAttribute('aria-valuetext', `${deg} degrees`);
  updatePresetSelection(deg);
}

/** Puts the segmented control's thumb under the preset that matches `deg`, or fades it away. */
function updatePresetSelection(deg) {
  const index = anglePresetButtons.findIndex((btn) => Number(btn.dataset.deg) === deg);
  if (index >= 0) {
    // Coming back from no match, the thumb appears in place rather than sliding from the last one.
    const appearing = !anglePresets.classList.contains('has-selection');
    if (appearing) anglePresets.classList.add('instant');
    anglePresets.style.setProperty('--seg-index', String(index));
    if (appearing) { void anglePresets.offsetWidth; anglePresets.classList.remove('instant'); }
  }
  anglePresets.classList.toggle('has-selection', index >= 0);
  anglePresetButtons.forEach((btn, i) => {
    btn.classList.toggle('is-selected', i === index);
    btn.setAttribute('aria-pressed', String(i === index));
  });
}

/** Sets the angle; `syncInput` rewrites the field (off while the user is typing in it). */
function setAngleDeg(deg, syncInput = true) {
  const a = normalizeAngleDeg(deg);
  const changed = a !== angleDeg;
  angleDeg = a;
  if (syncInput) setPopupAngleText(a, true);
  updateAngleIndicators(a);
  if (changed) onGradientChanged();
}

/** Turns to the next multiple of 45° clockwise (dir 1) or counterclockwise (-1): 325° → 0° or 315°, 90° → 135° or 45°. */
function rotateAngleStep(dir) {
  const steps = angleDeg / ANGLE_STEP;
  setAngleDeg((dir > 0 ? Math.floor(steps) + 1 : Math.ceil(steps) - 1) * ANGLE_STEP);
}

function mirrorGradient(deg) {
  if (gradientType === 'angular') {
    const [first, ...rest] = liveRows();
    // A reflection reverses the sweep while keeping the first stop on the reflected ray.
    if (placeRows([first, ...rest.reverse()])) onRowsChanged();
  }
  setAngleDeg(deg);
}

/** Leaving the field applies what was typed in it (its blur listener), before a button acts. */
function commitAngleField() {
  if (document.activeElement === degAngleInput) degAngleInput.blur();
}

// --- Dial ---
// A press on the dial points the needle at the finger, sweeping it over (.is-jumping); a press on
// or near the needle picks it up where it is, so a drag from there does not start with a jump (a
// tap beside the knob still points it there, on release). Either way it then follows the finger
// exactly (.is-tracking), with pointer capture, so the finger can circle outside the dial, where
// the same movement turns it more finely. Near each 45° mark it holds at the mark until the
// finger is DIAL_DETENT_PX past it, which makes the marks easy to hit without hiding the angles
// between them. Arrow keys turn it by 1° (Shift: 15°), Page Up / Down by 45°, Home to 0°.

function buildDialTicks() {
  // In the 200-unit viewBox: the face's edge is at 80 (css: .dial-face, inset 10%).
  const OUTER = 97, MINOR = 90, MAJOR = 85, ZERO = 83;
  const tick = (deg, inner) => {
    const rad = deg * Math.PI / 180;
    const sin = Math.sin(rad), cos = Math.cos(rad);
    const p = (r) => `${(100 + r * sin).toFixed(2)} ${(100 - r * cos).toFixed(2)}`;
    return `M${p(inner)}L${p(OUTER)}`;
  };
  let minor = '', major = '';
  for (let deg = 5; deg < 360; deg += 5) {
    if (deg % ANGLE_STEP) minor += tick(deg, MINOR);
    else major += tick(deg, MAJOR);
  }
  const ns = 'http://www.w3.org/2000/svg';
  [['dial-tick-minor', minor], ['dial-tick-major', major], ['dial-tick-zero', tick(0, ZERO)]].forEach(([cls, d]) => {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('class', cls);
    path.setAttribute('d', d);
    dialTicks.appendChild(path);
  });
}

/**
 * Where (x, y) lies from the dial's centre: its angle (clockwise from 12 o'clock) and distance.
 * Measured afresh each time, as the sheet may still be sliding into place.
 */
function dialPolar(x, y) {
  const box = angleDial.getBoundingClientRect();
  const dx = x - (box.left + box.width / 2);
  const dy = y - (box.top + box.height / 2);
  return { deg: (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360, r: Math.hypot(dx, dy) };
}

/** The angle for the finger at `p`: whole degrees, held at a 45° mark while within DIAL_DETENT_PX of it. */
function dialAngleFor(p, offset) {
  const raw = p.deg + offset;
  const mark = Math.round(raw / ANGLE_STEP) * ANGLE_STEP;
  const fromMark = Math.abs(raw - mark) * Math.PI / 180 * p.r;   // along the arc, in CSS px
  return normalizeAngleDeg(fromMark < DIAL_DETENT_PX ? mark : Math.round(raw));
}

/** The press proper, once the finger is far enough from the hub to point somewhere. */
function dialPickUp(d, p) {
  d.started = true;
  const fromNeedle = angleDelta(angleDeg, p.deg);
  const along = Math.abs(fromNeedle) * Math.PI / 180 * p.r;   // from the needle, along the arc, in CSS px
  if (along <= DIAL_GRAB_PX) {
    d.offset = fromNeedle;   // picked up where it is: it keeps its place under the finger
    d.tapTo = along > DIAL_KNOB_PX ? p : null;   // beside the knob, a tap still points it here
    angleDial.classList.add('is-tracking');
    return;
  }
  d.offset = 0;
  angleDial.classList.add('is-jumping');
  d.jumpTimer = setTimeout(() => {
    if (dialDrag !== d) return;
    angleDial.classList.remove('is-jumping');
    angleDial.classList.add('is-tracking');
  }, DIAL_JUMP_MS);
  setAngleDeg(dialAngleFor(p, 0));
}

function dialFollow(d) {
  d.raf = 0;
  const p = dialPolar(d.x, d.y);
  if (p.r < DIAL_HUB_PX) return;   // no reliable direction this close to the centre
  if (!d.started) dialPickUp(d, p);
  else setAngleDeg(dialAngleFor(p, d.offset));
}

function onDialPointerDown(e) {
  if (dialDrag || !angleOpen || (e.pointerType === 'mouse' && e.button !== 0)) return;
  e.preventDefault();   // no text selection or native drag from a mouse
  commitAngleField();   // and the keyboard goes away
  dialDrag = {
    id: e.pointerId, x: e.clientX, y: e.clientY, downX: e.clientX, downY: e.clientY,
    offset: 0, started: false, tapTo: null, raf: 0, jumpTimer: 0
  };
  try { angleDial.setPointerCapture(e.pointerId); } catch (_) {}
  angleDial.classList.add('is-active');
  dialFollow(dialDrag);
}

/** Moves are drawn at most once a frame. */
function onDialPointerMove(e) {
  const d = dialDrag;
  if (!d || e.pointerId !== d.id) return;
  d.x = e.clientX;
  d.y = e.clientY;
  if (d.tapTo && Math.hypot(d.x - d.downX, d.y - d.downY) >= DIAL_TAP_PX) d.tapTo = null;   // a drag, not a tap
  if (!d.raf) d.raf = requestAnimationFrame(() => dialFollow(d));
}

/** Ends a turn where it is. A pointercancel keeps it there too: keep what was done. */
function endDialDrag(e) {
  const d = dialDrag;
  if (!d || (e && e.pointerId !== d.id)) return;
  dialDrag = null;
  const released = !!e && e.type === 'pointerup';
  if (d.raf) {
    cancelAnimationFrame(d.raf);
    if (released) dialFollow(d);   // the last move, not yet drawn
  }
  clearTimeout(d.jumpTimer);
  angleDial.classList.remove('is-active', 'is-jumping', 'is-tracking');
  // A tap beside the knob: the needle sweeps over to it now (its transition is back on).
  if (released && d.tapTo) setAngleDeg(dialAngleFor(d.tapTo, 0));
}

function onDialKeyDown(e) {
  const fine = e.shiftKey ? 15 : 1;
  switch (e.key) {
    case 'ArrowRight': case 'ArrowUp': setAngleDeg(angleDeg + fine); break;
    case 'ArrowLeft': case 'ArrowDown': setAngleDeg(angleDeg - fine); break;
    case 'PageUp': rotateAngleStep(1); break;
    case 'PageDown': rotateAngleStep(-1); break;
    case 'Home': setAngleDeg(0); break;
    default: return;
  }
  e.preventDefault();
}

// --- The sheet ---
/**
 * Cuts the dim's hole over the gradient preview, and sizes the dial so the sheet fits below the
 * preview: from DIAL_SIZE_MAX down to DIAL_SIZE_MIN, after which the sheet rises over the preview
 * only as far as it must (as the colour picker's sheet does).
 */
function layoutAngleSheet() {
  const box = vectorRect.getBoundingClientRect();
  angleDim.style.top = `${box.top}px`;
  angleDim.style.left = `${box.left}px`;
  angleDim.style.width = `${box.width}px`;
  angleDim.style.height = `${box.height}px`;
  angleDim.style.borderRadius = `${PREVIEW_RADIUS}px`;

  const viewport = window.innerHeight;
  const chrome = angleHeader.offsetHeight + angleBody.scrollHeight - angleDial.offsetHeight;
  const below = viewport - box.bottom - SHEET_TOP_GAP;
  const room = Math.min(viewport - getSafeAreaPayload().top - SHEET_TOP_GAP, Math.max(below, chrome + DIAL_SIZE_MIN));
  const size = clamp(Math.min(room - chrome, anglePresets.offsetWidth), DIAL_SIZE_MIN, DIAL_SIZE_MAX);
  angleDial.style.setProperty('--dial-size', `${Math.floor(size)}px`);
}

function openAngleSheet() {
  if (isSheetOpen() || isPickerOpen()) return;
  angleOpen = true;
  closeSwipe();
  // Dismiss the keyboard first, so it cannot cover the sheet.
  try { document.activeElement && document.activeElement.blur(); } catch (_) {}
  angleAtOpen = { degrees: angleDeg, rows: liveRows() };
  // The knob wears the first colour, which starts where the needle points.
  const stops = readStops();
  angleDial.style.setProperty('--dial-color', stops ? stops[0].css : INVALID_PREVIEW_BG);
  setPopupAngleText(angleDeg, true);
  updateAngleIndicators(angleDeg);
  resetSheetScroll(angleSheet, angleBody);
  layoutAngleSheet();
  setAppInert(true);
  angleLayer.classList.add('open');
  setPopupBars(true);
  tbAngle.setAttribute('aria-expanded', 'true');
  angleSheet.focus({ preventScroll: true });
}

/** Cancel restores both the starting angle and the order before any angular reflections. */
function closeAngleSheet(result) {
  if (!angleOpen) return;
  commitAngleField();   // a typed angle counts (and Cancel then undoes it with the rest)
  endDialDrag();
  angleOpen = false;
  releaseAngleDrag();
  if (result === 'cancel') {
    if (placeRows(angleAtOpen.rows)) onRowsChanged();
    setAngleDeg(angleAtOpen.degrees);
  }
  angleAtOpen = null;
  setAppInert(false);
  angleLayer.classList.remove('open');
  setPopupBars(false);
  tbAngle.setAttribute('aria-expanded', 'false');
  tbAngle.focus({ preventScroll: true });
}

function bindAngleSheet() {
  buildDialTicks();
  bindSheetHairline(angleSheet, angleBody);
  releaseAngleDrag = bindSheetDrag(angleLayer, angleSheet, angleHeader, () => angleOpen, () => closeAngleSheet('confirm'));

  // The field: ghost behaviour first so the input handlers see the final value. It drops the
  // degree sign while it is edited.
  attachGhostClearBehavior(degAngleInput, () => setPopupAngleText(angleDeg, false));
  degAngleInput.addEventListener('input', () => {
    const degrees = readPopupAngleNumeric();
    if (degrees !== null) setAngleDeg(degrees, false);
  });
  degAngleInput.addEventListener('blur', () => setAngleDeg(readPopupAngleNumeric() ?? angleDeg));
  degAngleInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') degAngleInput.blur(); });

  angleDial.addEventListener('pointerdown', onDialPointerDown);
  angleDial.addEventListener('pointermove', onDialPointerMove);
  angleDial.addEventListener('pointerup', endDialDrag);
  angleDial.addEventListener('pointercancel', endDialDrag);
  angleDial.addEventListener('lostpointercapture', endDialDrag);
  angleDial.addEventListener('keydown', onDialKeyDown);

  // Each button first applies anything typed in the field, then acts on the angle.
  const onTap = (btn, action) => btn.addEventListener('click', () => { commitAngleField(); action(); });
  anglePresetButtons.forEach((btn) => onTap(btn, () => setAngleDeg(Number(btn.dataset.deg))));
  onTap(btnHInvert, () => mirrorGradient(-angleDeg));         // mirrored left to right
  onTap(btnVInvert, () => mirrorGradient(180 - angleDeg));    // mirrored top to bottom
  onTap(btnRotateCCW, () => rotateAngleStep(-1));
  onTap(btnRotateCW, () => rotateAngleStep(1));

  tbAngle.addEventListener('click', openAngleSheet);
  angleDone.addEventListener('click', () => closeAngleSheet('confirm'));
  angleCancel.addEventListener('click', () => closeAngleSheet('cancel'));
  // The dim (.angle-dim) takes no taps; they land on the layer.
  angleLayer.addEventListener('click', (e) => { if (e.target === angleLayer) closeAngleSheet('confirm'); });
}

// ===========================================================================
// Settings sheet
// ===========================================================================
//
// Opened by the gear (#tbSettings), as in the sister app (iOS Color Picker). Done, a tap on the
// dim, Escape, or dragging the title bar down closes it. Every change applies and saves at once:
// there is nothing to confirm or cancel.

// --- Appearance ---
function updateThemeControls() {
  themeInputs.forEach((input) => { input.checked = input.value === appSettings.theme; });
}

function onThemeChange(input) {
  if (!input.checked) return;
  appSettings.theme = normalizeTheme(input.value);
  saveAppSettings();
  // No View Transition: while one runs, its full-screen layer is all iOS can see at the screen's
  // edges, so the status bar would keep the old colour until the transition had ended.
  switchTheme();
}

function onSystemThemeChange() {
  if (appSettings.theme === 'system') switchTheme();
}

/** Paints the Appearance previews with the gradient being edited (css: --thumb-art, --thumb-c1, --thumb-c2). */
function updateThemePreviews() {
  const stops = readStops();
  settingsSheet.style.setProperty('--thumb-art', lastPreviewBackground || INVALID_PREVIEW_BG);
  settingsSheet.style.setProperty('--thumb-c1', stops ? stops[0].css : INVALID_PREVIEW_BG);
  settingsSheet.style.setProperty('--thumb-c2', stops ? stops[stops.length - 1].css : INVALID_PREVIEW_BG);
}

// --- Default resolution ---
function syncSizeFields() {
  settingsDefaultW.value = String(appSettings.defaultWidth);
  settingsDefaultH.value = String(appSettings.defaultHeight);
}

/** Saves each valid value as it is typed, keeping the last valid value during edits. */
function onDefaultSizeInput(input, key) {
  const n = normalizeSettingsResolution(input.value);
  if (!n) return;
  appSettings[key] = n;
  saveAppSettings();
}

// --- The sheet ---
function openSettings() {
  if (isSheetOpen() || isPickerOpen()) return;
  settingsOpen = true;
  closeSwipe();
  // Dismiss the keyboard first, so it cannot cover the sheet.
  try { document.activeElement && document.activeElement.blur(); } catch (_) {}
  updateThemeControls();
  updateThemePreviews();
  syncSizeFields();
  resetSheetScroll(settingsSheet, settingsBody);
  setAppInert(true);
  settingsLayer.classList.add('open');
  setPopupBars(true);
  tbSettings.setAttribute('aria-expanded', 'true');
  settingsSheet.focus({ preventScroll: true });
}

function closeSettings() {
  if (!settingsOpen) return;
  settingsOpen = false;
  // A size field left empty goes back to the saved value as it loses focus.
  if (settingsLayer.contains(document.activeElement)) {
    try { document.activeElement.blur(); } catch (_) {}
  }
  releaseSettingsDrag();
  setAppInert(false);
  settingsLayer.classList.remove('open');
  setPopupBars(false);
  tbSettings.setAttribute('aria-expanded', 'false');
  tbSettings.focus({ preventScroll: true });
}

function bindSettingsSheet() {
  themeInputs.forEach((input) => input.addEventListener('change', () => onThemeChange(input)));

  // Default resolution: ghost behaviour first so the input handlers see the final value. A
  // field left empty or at 0 shows the saved value again once it loses focus.
  [[settingsDefaultW, 'defaultWidth'], [settingsDefaultH, 'defaultHeight']].forEach(([input, key]) => {
    attachGhostClearBehavior(input);
    input.addEventListener('input', () => onDefaultSizeInput(input, key));
    input.addEventListener('blur', () => { input.value = String(appSettings[key]); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
  });

  bindSheetHairline(settingsSheet, settingsBody);
  releaseSettingsDrag = bindSheetDrag(settingsLayer, settingsSheet, settingsHeader, () => settingsOpen, closeSettings);

  tbSettings.addEventListener('click', openSettings);
  settingsDone.addEventListener('click', closeSettings);
  // The dim is the layer itself (css: .sheet-layer::before).
  settingsLayer.addEventListener('click', (e) => { if (e.target === settingsLayer) closeSettings(); });
}

// ===========================================================================
// Presets sheet
// ===========================================================================
//
// Opened by the presets button (#tbPresets). A tap on a preset sets the width and height and
// closes the sheet; Cancel, a tap on the dim, Escape or dragging the title bar down closes it
// with the size unchanged.

function buildPresetGrid() {
  presetGrid.innerHTML = '';
  for (const p of RES_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-item';
    btn.innerHTML = `
      <span class="preset-icon">${iconMarkup(p.icon)}</span>
      <span class="preset-info">
        <span class="preset-label">${p.label}</span>
        <span class="preset-sub">${p.sub}</span>
      </span>
    `;
    btn.addEventListener('click', () => {
      resW.value = String(p.w);
      resH.value = String(p.h);
      onGradientChanged({ size: true });
      closePresets();
    });
    presetGrid.appendChild(btn);
  }
}

function openPresets() {
  if (isSheetOpen() || isPickerOpen()) return;
  presetsOpen = true;
  closeSwipe();
  // Dismiss the keyboard first, so it cannot cover the sheet.
  try { document.activeElement && document.activeElement.blur(); } catch (_) {}
  resetSheetScroll(presetsSheet, presetsBody);
  setAppInert(true);
  presetsLayer.classList.add('open');
  setPopupBars(true);
  tbPresets.setAttribute('aria-expanded', 'true');
  presetsSheet.focus({ preventScroll: true });
}

function closePresets() {
  if (!presetsOpen) return;
  presetsOpen = false;
  releasePresetsDrag();
  setAppInert(false);
  presetsLayer.classList.remove('open');
  setPopupBars(false);
  tbPresets.setAttribute('aria-expanded', 'false');
  tbPresets.focus({ preventScroll: true });
}

function bindPresetsSheet() {
  buildPresetGrid();
  bindSheetHairline(presetsSheet, presetsBody);
  releasePresetsDrag = bindSheetDrag(presetsLayer, presetsSheet, presetsHeader, () => presetsOpen, closePresets);

  tbPresets.addEventListener('click', openPresets);
  presetCloseBtn.addEventListener('click', closePresets);
  // The dim is the layer itself (css: .sheet-layer::before).
  presetsLayer.addEventListener('click', (e) => { if (e.target === presetsLayer) closePresets(); });
}

// ===========================================================================
// Colour rows
// ===========================================================================
//
// Each stop is a .color-row: a red Delete layer (.row-delete) under a .row-content that holds
// the label, the hex field, the picker swatch and the reorder grip. A row being animated away
// carries .is-removing and no longer counts (liveRows), so the preview and labels change at once.

/** Labels each row by its place in `rows` (by default the list as it is). */
function updateColorLabels(rows = liveRows()) {
  rows.forEach((row, i) => {
    const text = stopLabel(i, rows.length);
    row.querySelector('.row-label').textContent = text;
    row.querySelector('input.color-text').setAttribute('aria-label', `${text} color`);
    row.querySelector('.drag-handle').setAttribute('aria-label', `Reorder ${text}`);
    row.querySelector('.row-delete').setAttribute('aria-label', `Delete ${text}`);
  });
}

/** The stepper's ends switch off at the limits. */
function updateStepper() {
  const n = colorCount();
  minusBtn.disabled = n <= MIN_COLORS;
  plusBtn.disabled = n >= MAX_COLORS;
}

/** Labels, stepper and preview, after rows were added, removed or reordered. */
function onRowsChanged() {
  updateColorLabels();
  updateStepper();
  onGradientChanged();
}

function canAnimate(el) {
  return !prefersReducedMotion() && typeof el.animate === 'function';
}

/**
 * Moves `els` from where they are on screen to where `change()` puts them, by animating a
 * transform from the old position back to none (FLIP, as the sister app's layout editor does).
 * Positions are measured at each element's middle, the new one with no transform, so a row
 * still settling from an earlier move carries on from where it is instead of jumping.
 * `lifted` also shrinks back from ROW_LIFT_SCALE as it settles.
 */
function flipRows(els, change, lifted = null) {
  if (!els.length || prefersReducedMotion()) { change(); return; }
  const middle = (el) => { const r = el.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
  const before = els.map(middle);
  change();
  for (const el of els) { el.style.transition = 'none'; el.style.transform = ''; }
  const after = els.map(middle);
  els.forEach((el, i) => {
    const dy = before[i] - after[i];
    const grow = el === lifted ? ` scale(${ROW_LIFT_SCALE})` : '';
    el.style.transform = dy || grow ? `translate3d(0, ${dy}px, 0)${grow}` : '';
  });
  void els[0].offsetWidth;   // commit the start positions before animating
  for (const el of els) { el.style.transition = ''; el.style.transform = ''; }
}

// ---------------------------------------------------------------------------
// Adding and removing rows
// ---------------------------------------------------------------------------

/** A new row grows in at the end (or fades in while the list scrolls to it, once it scrolls). */
function addRow(hex = '') {
  const row = createColorRowElement(hex);
  colorsList.appendChild(row);
  onRowsChanged();
  updateLayoutMode();
  if (!canAnimate(row)) { revealLastRow(); return; }
  if (listCanScroll()) {
    row.animate(
      [{ opacity: 0, transform: 'translate3d(0, 12px, 0)' }, { opacity: 1, transform: 'none' }],
      { duration: ROW_ANIM_MS, easing: ROW_EASING }
    );
    revealLastRow();
  } else {
    row.animate(
      [{ height: '0px', opacity: 0 }, { height: `${row.offsetHeight}px`, opacity: 1 }],
      { duration: ROW_ANIM_MS, easing: ROW_EASING }
    ).onfinish = updateLayoutMode;
  }
}

/**
 * Takes a row out: it stops counting at once (preview, labels, stepper), then collapses and
 * leaves the DOM. `slideOut` first slides its content away over the red layer, as iOS does when
 * Delete is tapped; the minus button just folds the last row away.
 */
function removeRow(row, slideOut) {
  if (openRow === row) openRow = null;
  row.classList.add('is-removing');
  if (row.contains(document.activeElement)) {
    try { document.activeElement.blur(); } catch (_) {}
  }
  onRowsChanged();

  const finish = () => { row.remove(); updateLayoutMode(); };
  if (!canAnimate(row)) { finish(); return; }
  if (slideOut) {
    const content = row.querySelector('.row-content');
    content.style.transition = 'transform .22s cubic-bezier(.4,0,1,1)';
    content.style.transform = 'translate3d(-100%, 0, 0)';
  }
  const anim = row.animate(
    [{ height: `${row.offsetHeight}px`, opacity: 1 }, { height: '0px', opacity: slideOut ? 1 : 0 }],
    { duration: ROW_ANIM_MS, delay: slideOut ? 150 : 0, easing: ROW_EASING, fill: 'forwards' }
  );
  anim.onfinish = finish;
  anim.oncancel = finish;
}

function deleteRow(row) {
  if (!row.isConnected || row.classList.contains('is-removing') || colorCount() <= MIN_COLORS) return;
  removeRow(row, true);
}

function changeColorCount(delta) {
  if (rowDrag) return;
  closeSwipe();
  const rows = liveRows();
  if (delta > 0 && rows.length < MAX_COLORS) addRow();
  else if (delta < 0 && rows.length > MIN_COLORS) removeRow(rows[rows.length - 1], false);
}

function buildInitialRows() {
  colorsList.textContent = '';
  DEFAULT_COLORS.forEach((hex) => colorsList.appendChild(createColorRowElement(hex)));
  updateColorLabels();
  updateStepper();
  updateLayoutMode();
}

// ---------------------------------------------------------------------------
// Swipe to delete
// ---------------------------------------------------------------------------
//
// A sideways swipe slides a row's content left over its red Delete button. Released past half
// way (or flicked left), the row stays open and a tap on Delete removes the stop; nothing is
// deleted by the swipe alone. One row is open at a time: any other touch, a scroll or a change
// to the list closes it, and a tap on the open row's content only closes it, as on iOS. With
// MIN_COLORS stops left there is nothing to delete, so rows do not swipe.
//
// Touch input comes from touch events, whose touchmove can be cancelled (the listener is
// registered non-passive up front): once a swipe has claimed a touch, iOS does not also scroll
// the list. A touch that moves vertically first is left alone, so the list stays a native
// scroll view. Mouse swipes use pointer events (not from the text field, where a drag selects).

function setRowOffset(row, x, animate) {
  const content = row.querySelector('.row-content');
  content.style.transition = animate ? '' : 'none';
  content.style.transform = x ? `translate3d(${x}px, 0, 0)` : '';
  row.classList.toggle('is-revealed', x < 0);
}

function openSwipe(row) {
  if (openRow && openRow !== row) closeSwipe();
  openRow = row;
  setRowOffset(row, -SWIPE_REVEAL_PX, true);
  row.querySelector('.row-delete').tabIndex = 0;
}

function closeSwipe() {
  const row = openRow;
  if (!row) return;
  openRow = null;
  if (row.classList.contains('is-removing')) return;
  setRowOffset(row, 0, true);
  row.querySelector('.row-delete').tabIndex = -1;
}

/** The row a swipe starting on `target` would move: its content, not the grip or Delete. */
function rowForSwipeTarget(target) {
  if (!(target instanceof Element) || target.closest('.drag-handle, .row-delete')) return null;
  const content = target.closest('.row-content');
  return content ? content.parentElement : null;
}

function swipeBegin(row, x, y, mouse) {
  swipe = null;
  if (rowDrag || row.classList.contains('is-removing')) return;
  if (openRow && openRow !== row) return;            // this touch only closes the open row
  if (row !== openRow && colorCount() <= MIN_COLORS) return;
  const base = row === openRow ? -SWIPE_REVEAL_PX : 0;
  swipe = {
    row, mouse, base, offset: base,
    startX: x, startY: y, lastX: x, lastT: performance.now(), vx: 0,
    locked: false, dead: false
  };
}

/** Follows the finger; true once the touch is a sideways swipe (the caller then stops the scroll). */
function swipeMove(x, y) {
  const s = swipe;
  if (!s || s.dead) return false;
  if (!s.locked) {
    const dx = x - s.startX;
    const dy = y - s.startY;
    if (Math.abs(dx) < SWIPE_LOCK_PX && Math.abs(dy) < SWIPE_LOCK_PX) return false;
    if (Math.abs(dy) >= Math.abs(dx)) { s.dead = true; return false; }   // a scroll: iOS has it
    s.locked = true;
    s.startX += Math.sign(dx) * SWIPE_LOCK_PX;                           // carry on without a jump
    s.row.classList.add('is-swiping');
    if (s.row.contains(document.activeElement)) {
      try { document.activeElement.blur(); } catch (_) {}
    }
  }
  let off = s.base + (x - s.startX);
  if (off > 0) off = 0;
  else if (off < -SWIPE_REVEAL_PX) off = -SWIPE_REVEAL_PX + (off + SWIPE_REVEAL_PX) * 0.3;   // resists past the button
  const now = performance.now();
  const dt = now - s.lastT;
  if (dt > 0) s.vx = 0.7 * ((x - s.lastX) / dt) + 0.3 * s.vx;
  s.lastX = x;
  s.lastT = now;
  s.offset = off;
  setRowOffset(s.row, off, false);
  return true;
}

/** Settles the swiped row open or shut. `cancelled`: the system took the touch; put it back. */
function swipeEnd(cancelled) {
  const s = swipe;
  swipe = null;
  if (!s || !s.locked) return;
  s.row.classList.remove('is-swiping');
  if (s.mouse) suppressClickUntil = performance.now() + 400;
  const vx = performance.now() - s.lastT > 100 ? 0 : s.vx;   // a finger that stopped is not a flick
  let open;
  if (cancelled) open = s.base < 0;
  else if (vx < -SWIPE_FLICK_PX_MS) open = true;
  else if (vx > SWIPE_FLICK_PX_MS) open = false;
  else open = s.offset < -SWIPE_REVEAL_PX / 2;
  if (open && colorCount() > MIN_COLORS) {
    openSwipe(s.row);
  } else if (openRow === s.row) {
    closeSwipe();
  } else {
    setRowOffset(s.row, 0, true);
  }
}

function bindSwipeToDelete() {
  colorsList.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { swipeEnd(true); return; }   // a second finger ends a swipe
    const row = rowForSwipeTarget(e.target);
    if (!row) return;
    const t = e.touches[0];
    swipeBegin(row, t.clientX, t.clientY, false);
  }, { passive: true });

  // Non-passive, so it can claim the touch from the scroll view. It also holds the list still
  // under a row being dragged by its grip.
  colorsList.addEventListener('touchmove', (e) => {
    if (rowDrag) {
      if (e.cancelable) e.preventDefault();
      return;
    }
    if (!swipe || swipe.mouse) return;
    // iOS makes touchmove uncancelable once it has started scrolling: the touch is a scroll then.
    if (!e.cancelable && !swipe.locked) { swipe.dead = true; return; }
    const t = e.touches[0];
    if (t && swipeMove(t.clientX, t.clientY) && e.cancelable) e.preventDefault();
  }, { passive: false });

  colorsList.addEventListener('touchend', () => { if (swipe && !swipe.mouse) swipeEnd(false); });
  colorsList.addEventListener('touchcancel', () => { if (swipe && !swipe.mouse) swipeEnd(true); });

  colorsList.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('input')) return;
    const row = rowForSwipeTarget(e.target);
    if (!row) return;
    swipeBegin(row, e.clientX, e.clientY, true);
    if (!swipe) return;
    const move = (ev) => { if (swipeMove(ev.clientX, ev.clientY)) ev.preventDefault(); };
    const up = (ev) => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      if (swipe && swipe.mouse) swipeEnd(ev.type === 'pointercancel');
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
  });

  // A tap on the open row's content only closes it (as on iOS); a mouse swipe ends without a click.
  colorsList.addEventListener('click', (e) => {
    const onOpenRow = !!openRow && openRow.contains(e.target) && !e.target.closest('.row-delete');
    if (!onOpenRow && performance.now() >= suppressClickUntil) return;
    e.preventDefault();
    e.stopPropagation();
    if (onOpenRow) closeSwipe();
  }, true);

  // Any touch elsewhere closes the open row.
  document.addEventListener('pointerdown', (e) => {
    if (openRow && !openRow.contains(e.target)) closeSwipe();
  }, true);
}

// ---------------------------------------------------------------------------
// Reordering
// ---------------------------------------------------------------------------
//
// Touching a row's grip lifts the row at once and it follows the finger; the rows it passes
// slide out of its way, and the labels and the preview show the order it would make. Near the
// top or bottom of a scrolling list, the list scrolls. Releasing settles every row into its new
// place (DOM reorder + flipRows). The grip has touch-action:none, so iOS never turns the touch
// into a scroll. Up/Down arrow keys move a focused grip's row.

function orderWithMove(list, from, to) {
  const next = list.slice();
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

/** Puts the rows in `order` and reports whether they moved. */
function placeRows(order) {
  const current = liveRows();
  if (order.every((row, i) => row === current[i])) return false;
  order.forEach((row) => colorsList.appendChild(row));
  return true;
}

function rowDragUpdate() {
  const d = rowDrag;
  // Finger travel relative to the list's content: also counts the list scrolling under the
  // finger and the page moving (iOS putting a scrolled window back after the keyboard closes).
  const listTop = colorsList.getBoundingClientRect().top;
  const raw = (d.lastY - d.startY) + (colorsList.scrollTop - d.startScroll) - (listTop - d.startTop);
  const last = d.rows.length - 1;
  const dy = clamp(raw, -d.index * d.pitch, (last - d.index) * d.pitch);
  d.row.style.transform = `translate3d(0, ${dy}px, 0) scale(${ROW_LIFT_SCALE})`;

  const target = clamp(Math.round(d.index + dy / d.pitch), 0, last);
  if (target === d.target) return;
  d.target = target;
  d.rows.forEach((r, i) => {
    if (r === d.row) return;
    let shift = 0;
    if (d.index < target && i > d.index && i <= target) shift = -d.pitch;
    else if (d.index > target && i >= target && i < d.index) shift = d.pitch;
    r.style.transform = shift ? `translate3d(0, ${shift}px, 0)` : '';
  });
  const order = orderWithMove(d.rows, d.index, target);
  updateColorLabels(order);
  updatePreviewColors(order);
}

/** While the row is held near the top or bottom of a scrolling list, scroll it that way. */
function rowDragAutoScroll() {
  const d = rowDrag;
  if (!d) return;
  d.raf = 0;
  if (!listCanScroll()) return;
  const box = colorsList.getBoundingClientRect();
  let push = 0;
  if (d.lastY < box.top + DRAG_EDGE_PX) push = (d.lastY - (box.top + DRAG_EDGE_PX)) / DRAG_EDGE_PX;
  else if (d.lastY > box.bottom - DRAG_EDGE_PX) push = (d.lastY - (box.bottom - DRAG_EDGE_PX)) / DRAG_EDGE_PX;
  if (!push) return;
  const step = Math.sign(push) * Math.max(1, Math.round(Math.min(1, Math.abs(push)) * DRAG_SCROLL_MAX_PX));
  const before = colorsList.scrollTop;
  colorsList.scrollTop = before + step;
  if (colorsList.scrollTop === before) return;   // reached the end
  rowDragUpdate();
  d.raf = requestAnimationFrame(rowDragAutoScroll);
}

function onGripPointerDown(e) {
  const handle = e.target.closest('.drag-handle');
  if (!handle || rowDrag) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const row = handle.closest('.color-row');
  if (!row || colorsList.querySelector('.is-removing')) return;   // let a collapsing row finish first
  e.preventDefault();   // no text selection or focus ring from a mouse
  closeSwipe();
  swipe = null;
  const active = document.activeElement;
  if (active && active.tagName === 'INPUT') {
    try { active.blur(); } catch (_) {}
  }

  const rows = liveRows();
  const index = rows.indexOf(row);
  rowDrag = {
    id: e.pointerId, row, rows, index, target: index,
    startY: e.clientY, lastY: e.clientY,
    startScroll: colorsList.scrollTop, startTop: colorsList.getBoundingClientRect().top,
    pitch: rows.length > 1 ? rows[1].offsetTop - rows[0].offsetTop : row.offsetHeight,
    raf: 0
  };
  try { handle.setPointerCapture(e.pointerId); } catch (_) {}
  colorsList.classList.add('is-dragging');
  row.classList.add('is-lifted');
  row.style.transform = `scale(${ROW_LIFT_SCALE})`;
  document.addEventListener('pointermove', onGripPointerMove, { passive: false });
  document.addEventListener('pointerup', onGripPointerUp);
  document.addEventListener('pointercancel', onGripPointerUp);
}

function onGripPointerMove(e) {
  const d = rowDrag;
  if (!d || e.pointerId !== d.id) return;
  e.preventDefault();
  d.lastY = e.clientY;
  rowDragUpdate();
  if (!d.raf) d.raf = requestAnimationFrame(rowDragAutoScroll);
}

function onGripPointerUp(e) {
  if (rowDrag && e.pointerId === rowDrag.id) finishRowDrag();
}

/** Drops the dragged row where it is. A pointercancel drops it there too: keep what was done. */
function finishRowDrag() {
  const d = rowDrag;
  if (!d) return;
  rowDrag = null;
  if (d.raf) cancelAnimationFrame(d.raf);
  document.removeEventListener('pointermove', onGripPointerMove);
  document.removeEventListener('pointerup', onGripPointerUp);
  document.removeEventListener('pointercancel', onGripPointerUp);

  const order = orderWithMove(d.rows, d.index, d.target);
  flipRows(d.rows, () => {
    d.rows.forEach((r) => { r.style.transform = ''; });
    colorsList.classList.remove('is-dragging');
    d.row.classList.remove('is-lifted');
    placeRows(order);
  }, d.row);

  if (d.target !== d.index) onRowsChanged();
  else { updateColorLabels(); updatePreviewColors(); }
  updateLayoutMode();
}

function moveRowBy(row, delta) {
  if (rowDrag) return;
  const rows = liveRows();
  const from = rows.indexOf(row);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= rows.length) return;
  const focused = document.activeElement;
  closeSwipe();
  flipRows(rows, () => placeRows(orderWithMove(rows, from, to)));
  if (focused && row.contains(focused)) focused.focus({ preventScroll: true });   // moving a node blurs it
  onRowsChanged();
}

function bindReorder() {
  colorsList.addEventListener('pointerdown', onGripPointerDown);
  colorsList.addEventListener('keydown', (e) => {
    const handle = e.target.closest('.drag-handle');
    if (!handle || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    moveRowBy(handle.closest('.color-row'), e.key === 'ArrowUp' ? -1 : 1);
  });
  colorsList.addEventListener('contextmenu', (e) => {
    if (e.target.closest('.drag-handle')) e.preventDefault();
  });
}

// ---------------------------------------------------------------------------
// One row
// ---------------------------------------------------------------------------

function createColorRowElement(defaultHex = '') {
  const row = document.createElement('div');
  row.className = 'color-row';
  row.style.setProperty('--reveal', `${SWIPE_REVEAL_PX}px`);

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'row-delete';
  del.tabIndex = -1;
  del.innerHTML = '<span>Delete</span>';
  del.addEventListener('click', () => deleteRow(row));

  const content = document.createElement('div');
  content.className = 'row-content';

  const label = document.createElement('div');
  label.className = 'row-label';

  const txt = document.createElement('input');
  txt.className = 'color-text';
  txt.type = 'text';
  txt.autocapitalize = 'off';
  txt.autocomplete = 'off';
  txt.spellcheck = false;
  txt.placeholder = 'Hex';
  txt.value = defaultHex;

  const wrap = document.createElement('div');
  wrap.className = 'picker-wrap';
  wrap.innerHTML = iconMarkup('color-picker');
  const center = document.createElement('div');
  center.className = 'picker-center';
  center.style.background = '#ffffff';
  const native = document.createElement('input');
  native.className = 'color-native';
  native.type = 'color';
  native.value = '#ffffff';
  native.tabIndex = -1;

  const dragHandle = document.createElement('div');
  dragHandle.className = 'drag-handle';
  dragHandle.setAttribute('role', 'button');
  dragHandle.tabIndex = 0;
  dragHandle.innerHTML = iconMarkup('drag-handle');

  const setSwatch = (hashHex) => { center.style.background = hashHex; };

  const syncSwatchFromText = (alsoNative) => {
    const color = parseColor(txt.value);
    if (!color) return;
    setSwatch('#' + color.hex);
    if (alsoNative) native.value = '#' + color.hex;
  };

  /** Red text for a value that is not a color; checked on leaving the field, cleared once valid. */
  const markValidity = (onlyClear) => {
    const value = txt.value.trim();
    const invalid = !!value && !parseColor(value);
    if (!invalid || !onlyClear) txt.classList.toggle('is-invalid', invalid);
  };

  /** Writes a validated 6-digit hex (no '#') coming from a picker. */
  const applyPickedHex = (hex6) => {
    txt.value = hex6;
    endGhost(txt);
    txt.classList.remove('is-invalid');
    native.value = '#' + hex6;
    setSwatch('#' + hex6);
  };

  wrap.addEventListener('click', (e) => {
    if (e.target === native) return;  // let the fallback input run its native click action
    e.preventDefault();
    e.stopPropagation();
    if (isPickerOpen() || row.classList.contains('is-removing')) return;

    const current = parseColor(txt.value);
    const initialHex = current ? current.hex.toUpperCase() : PICKER_FALLBACK_HEX;
    const textBefore = txt.value;

    const opened = openCustomPicker(initialHex, (newHex) => {
      const clean = String(newHex || '').toLowerCase().replace('#', '');
      if (!/^[0-9a-f]{6}$/.test(clean)) return;
      if (clean === txt.value) return;
      applyPickedHex(clean);
      invalidateExport();
      schedulePreviewColors();
    }, pickerTitle(label.textContent), () => {
      // Cancel: the row goes back to exactly what it held (an empty field, "red", "255 36 98"…).
      if (txt.value === textBefore) return;
      txt.value = textBefore;
      endGhost(txt);
      const before = parseColor(textBefore);
      const swatchHex = before ? '#' + before.hex : '#ffffff';
      native.value = swatchHex;
      setSwatch(swatchHex);
      markValidity(false);
      invalidateExport();
      schedulePreviewColors();
    });

    if (!opened) {
      native.value = '#' + initialHex.toLowerCase();
      native.click();
    }
  });

  attachGhostClearBehavior(txt);
  txt.addEventListener('input', () => {
    onGradientChanged();
    syncSwatchFromText(false);
    markValidity(true);
  });
  txt.addEventListener('blur', () => {
    syncSwatchFromText(true);
    markValidity(false);
  });

  native.addEventListener('input', () => {
    applyPickedHex(native.value.toLowerCase().replace('#', ''));
    onGradientChanged();
  });

  syncSwatchFromText(true);

  wrap.appendChild(center);
  wrap.appendChild(native);
  content.appendChild(label);
  content.appendChild(txt);
  content.appendChild(wrap);
  content.appendChild(dragHandle);
  row.appendChild(del);
  row.appendChild(content);
  return row;
}

// ===========================================================================
// Export: rendering
// ===========================================================================

// Fixed dither noise, added equally to R, G and B to hide 8-bit banding.
const noiseTable = new Float32Array(NOISE_SIZE);
for (let i = 0; i < NOISE_SIZE; i++) noiseTable[i] = ((Math.random() * 2) - 1) * DITHER_AMPLITUDE;

/** Per-segment start colours and deltas, so each pixel is one multiply-add per channel. */
function buildSegments(stops, wrap) {
  const count = wrap ? stops.length : stops.length - 1;
  const base = new Float64Array(count * 3);
  const delta = new Float64Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = stops[i];
    const b = stops[(i + 1) % stops.length];
    for (let k = 0; k < 3; k++) {
      base[i * 3 + k] = a[k];
      delta[i * 3 + k] = b[k] - a[k];
    }
  }
  return { count, base, delta };
}

/**
 * Returns shadeRow(y, data, offset), which writes row y (RGBA) into data at offset.
 * Pixels are sampled at their centres, like the browser does for the CSS preview.
 *
 * Linear: CSS linear-gradient geometry. App angle a maps to CSS angle a + 180deg; the
 * gradient line passes through the centre and is long enough that the corners land
 * exactly on 0% and 100%.
 * Angular: CSS conic-gradient(from a), clockwise from 12 o'clock, last colour
 * blending back into the first.
 */
function makeRowShader(type, W, H, angle, stops) {
  const { count, base, delta } = buildSegments(stops, type !== 'linear');
  const rad = angle * Math.PI / 180;
  const noise = DITHER_AMPLITUDE > 0 ? noiseTable : new Float32Array(NOISE_SIZE);
  // Hot loops: per-pixel work is kept inline (no helper calls) and branch-light.

  if (type === 'linear') {
    const ax = -Math.sin(rad);
    const ay = Math.cos(rad);
    const lineLength = Math.abs(W * ax) + Math.abs(H * ay) || 1;
    const k = count / lineLength;              // gradient position in segment units per pixel
    const du = ax * k;
    const uCentre = count / 2;
    return (y, data, offset) => {
      let u = uCentre + ((0.5 - W / 2) * ax + (y + 0.5 - H / 2) * ay) * k;
      const noiseRow = y * 137;
      for (let x = 0, o = offset; x < W; x++, o += 4, u += du) {
        const uc = u < 0 ? 0 : (u > count ? count : u);
        let s = uc | 0;
        if (s >= count) s = count - 1;
        const f = uc - s;
        const j = s * 3;
        const n = noise[(x + noiseRow) & NOISE_MASK];
        data[o]     = base[j]     + delta[j] * f     + n;
        data[o + 1] = base[j + 1] + delta[j + 1] * f + n;
        data[o + 2] = base[j + 2] + delta[j + 2] * f + n;
        data[o + 3] = 255;
      }
    };
  }

  const TWO_PI = Math.PI * 2;
  // atan2 is measured from 3 o'clock; shift to 12 o'clock and the start angle.
  // Pre-wrapped into [0, 2π) so each pixel needs at most one wrap (no slow float %).
  let startOffset = (Math.PI / 2 - rad) % TWO_PI;
  if (startOffset < 0) startOffset += TWO_PI;
  const scale = count / TWO_PI;
  const cx = W / 2;
  const cy = H / 2;
  return (y, data, offset) => {
    const dy = y + 0.5 - cy;
    const noiseRow = y * 137;
    for (let x = 0, o = offset; x < W; x++, o += 4) {
      let a = Math.atan2(dy, x + 0.5 - cx) + startOffset;   // in [-π, 3π)
      if (a < 0) a += TWO_PI;
      else if (a >= TWO_PI) a -= TWO_PI;
      const u = a * scale;
      let s = u | 0;
      if (s >= count) s = count - 1;
      const f = u - s;
      const j = s * 3;
      const n = noise[(x + noiseRow) & NOISE_MASK];
      data[o]     = base[j]     + delta[j] * f     + n;
      data[o + 1] = base[j + 1] + delta[j + 1] * f + n;
      data[o + 2] = base[j + 2] + delta[j + 2] * f + n;
      data[o + 3] = 255;
    }
  };
}

function nextFrame() {
  // rAF lets the progress label paint; the timeout keeps work going in background tabs.
  return new Promise((resolve) => {
    const frame = requestAnimationFrame(() => { clearTimeout(timer); resolve(); });
    const timer = setTimeout(() => { cancelAnimationFrame(frame); resolve(); }, 100);
  });
}

/** Paints the gradient in horizontal strips so peak memory stays small on iOS. */
async function paintGradient(ctx, W, H, type, angle, stops, onProgress, isCurrent) {
  const shadeRow = makeRowShader(type, W, H, angle, stops);
  const stripRows = Math.max(1, Math.min(H, Math.floor(STRIP_PIXELS / W)));
  const strip = ctx.createImageData(W, stripRows);
  const data = strip.data;
  const rowBytes = W * 4;

  let sliceStart = performance.now();
  for (let y0 = 0; y0 < H; y0 += stripRows) {
    if (!isCurrent()) return false;
    const rows = Math.min(stripRows, H - y0);
    for (let r = 0; r < rows; r++) shadeRow(y0 + r, data, r * rowBytes);
    ctx.putImageData(strip, 0, y0, 0, 0, W, rows);

    if (performance.now() - sliceStart > FRAME_BUDGET_MS) {
      if (onProgress) onProgress(((y0 + rows) / H) * 100);
      await nextFrame();
      sliceStart = performance.now();
    }
  }
  if (!isCurrent()) return false;
  if (onProgress) onProgress(100);
  return true;
}

/** iOS Safari silently refuses canvases above its size limit; probe before rendering. */
function canvasIsUsable(ctx, W, H) {
  try {
    ctx.fillStyle = '#fff';
    ctx.fillRect(W - 1, H - 1, 1, 1);
    return ctx.getImageData(W - 1, H - 1, 1, 1).data[3] === 255;
  } catch (_) {
    return false;
  }
}

function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Failed to export PNG.'))), 'image/png');
  });
}

async function renderGradientPng({ width, height, type, angle, stops }, onProgress, isCurrent) {
  const canvas = document.createElement('canvas');
  try {
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx || canvas.width !== width || canvas.height !== height || !canvasIsUsable(ctx, width, height)) {
      throw new Error(MSG_TOO_LARGE);
    }
    try {
      const painted = await paintGradient(ctx, width, height, type, angle, stops, onProgress, isCurrent);
      if (!painted || !isCurrent()) return null;
    } catch (err) {
      if (err instanceof RangeError) throw new Error(MSG_TOO_LARGE);
      throw err;
    }
    return await canvasToPngBlob(canvas);
  } finally {
    // Free the backing store now: iOS limits total canvas memory per page.
    canvas.width = 0;
    canvas.height = 0;
  }
}

// ===========================================================================
// Export: Generate / Save button and sharing
// ===========================================================================

const GENERATE_LABEL = 'Generate Gradient';

/** The button fills with blue as the PNG is drawn (css: .btn-generate.is-progress). */
function setGenerateButtonProgress(pct) {
  const p = clamp(Math.round(pct), 0, 100);
  generateBtn.disabled = true;
  generateBtn.classList.remove('is-save');
  generateBtn.classList.add('is-progress');
  generateBtn.style.setProperty('--progress', `${p}%`);
  generateBtn.textContent = `Generating… ${p}%`;
}

function restoreGenerateButtonDefault() {
  generateBtn.disabled = false;
  generateBtn.classList.remove('is-progress', 'is-save');
  generateBtn.style.removeProperty('--progress');
  generateBtn.textContent = GENERATE_LABEL;
}

function setGenerateButtonSaveMode() {
  generateBtn.disabled = false;
  generateBtn.classList.remove('is-progress');
  generateBtn.classList.add('is-save');
  generateBtn.style.removeProperty('--progress');
  generateBtn.innerHTML = `<span>Save Gradient</span>${iconMarkup('save-gradient')}`;
}

/** An edit makes any in-progress render or cached PNG stale. */
function invalidateExport() {
  gradientRevision++;
  if (pendingShare) restoreGenerateButtonDefault();
  pendingShare = null;
  if (statusEl.textContent) setStatus('');
}

function getNextFilename() {
  let n = 1;
  try {
    n = (parseInt(localStorage.getItem(FILE_COUNTER_STORAGE_KEY) || '0', 10) || 0) + 1;
    localStorage.setItem(FILE_COUNTER_STORAGE_KEY, String(n));
  } catch (_) {}
  return `Gradient (${n}).png`;
}

async function shareOrDownload(blob, filename, fromSaveButton) {
  if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function') {
    const files = [new File([blob], filename, { type: 'image/png' })];
    if (navigator.canShare({ files })) {
      if (!fromSaveButton && navigator.userActivation?.isActive === false) {
        return { message: MSG_TAP_TO_SAVE, keepPng: true };
      }
      try {
        await navigator.share({ files, title: filename });
        return { message: `Share sheet opened: ${filename}` };
      } catch (err) {
        if (err?.name === 'AbortError') return { message: 'Share canceled. Tap “Save Gradient” to try again.', keepPng: true };
        if (err?.name !== 'NotAllowedError' && err?.name !== 'SecurityError') throw err;
        if (!fromSaveButton) return { message: MSG_TAP_TO_SAVE, keepPng: true };
        // A fresh tap was already used. Fall back to a download if sharing is blocked.
      }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return { message: `Downloaded: ${filename}` };
}

async function generateGradient() {
  if (isExporting) return;

  const saved = pendingShare;
  let output;
  if (!saved) {
    const width = readResolution(resW.value);
    const height = readResolution(resH.value);
    if (!width || !height) { setStatus(MSG_INVALID_SIZE); return; }
    if (width > MAX_EXPORT_SIDE || height > MAX_EXPORT_SIDE) {
      setStatus(`The maximum size is ${MAX_EXPORT_SIDE} px per side.`);
      return;
    }
    const stops = readStops();
    if (!stops) { setStatus(MSG_INVALID_COLORS); return; }
    output = { width, height, type: gradientType, angle: angleDeg, stops: stops.map((s) => s.rgb) };
  }

  const revision = gradientRevision;
  const isCurrent = () => revision === gradientRevision;
  isExporting = true;
  pendingShare = null;
  generateBtn.disabled = true;
  setStatus('');
  try {
    let file = saved;
    if (!file) {
      setGenerateButtonProgress(0);
      const blob = await renderGradientPng(output, setGenerateButtonProgress, isCurrent);
      if (!isCurrent()) {
        setStatus('Gradient changed. Generate it again.');
        return;
      }
      file = { blob, filename: getNextFilename() };
    }
    const result = await shareOrDownload(file.blob, file.filename, !!saved);
    if (!isCurrent()) return;
    if (result.keepPng) pendingShare = file;
    setStatus(result.message);
  } catch (err) {
    if (isCurrent()) setStatus(errorMessage(err));
  } finally {
    isExporting = false;
    if (pendingShare) setGenerateButtonSaveMode();
    else restoreGenerateButtonDefault();
  }
}

// ===========================================================================
// Wiring
// ===========================================================================

function bindEvents() {
  // Gradient type
  tbType.addEventListener('click', () => {
    gradientType = gradientType === 'linear' ? 'angular' : 'linear';
    gradientTypeIcon.setAttribute('href', '#icon-gradient-' + gradientType);
    updateColorLabels();
    onGradientChanged();
  });

  // Resolution (ghost behaviour first so the input handlers see the final value)
  attachGhostClearBehavior(resW);
  attachGhostClearBehavior(resH);
  resW.addEventListener('input', () => onGradientChanged({ size: true }));
  resH.addEventListener('input', () => onGradientChanged({ size: true }));
  tbSwap.addEventListener('click', () => {
    const w = resW.value;
    resW.value = resH.value;
    resH.value = w;
    onGradientChanged({ size: true });
  });

  // Presets
  bindPresetsSheet();

  // Angle
  bindAngleSheet();

  // Settings
  bindSettingsSheet();
  if (systemThemeQuery) {
    if (systemThemeQuery.addEventListener) systemThemeQuery.addEventListener('change', onSystemThemeChange);
    else if (systemThemeQuery.addListener) systemThemeQuery.addListener(onSystemThemeChange);
  }

  // Colours and export
  minusBtn.addEventListener('click', () => changeColorCount(-1));
  plusBtn.addEventListener('click', () => changeColorCount(1));
  generateBtn.addEventListener('click', generateGradient);

  bindSwipeToDelete();
  bindReorder();

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    closeSwipe();
    closeAngleSheet('cancel');
    closePresets();
    closeSettings();
  });

  // iOS Safari only applies :active (the press styles) when a touch listener exists.
  document.addEventListener('touchstart', () => {}, { passive: true });

  // Safari ignores user-scalable=no: block pinch zoom (body's touch-action stops double-tap zoom).
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
  }

  // iOS pans the window to keep a focused field above the keyboard; put a one-screen
  // page back when the keyboard closes.
  document.addEventListener('focusout', () => {
    setTimeout(() => {
      const active = document.activeElement;
      const typing = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');
      if (!pageFlow && !typing && (window.scrollX || window.scrollY)) window.scrollTo(0, 0);
    }, 100);
  });

  window.addEventListener('resize', () => {
    updatePreviewSize();
    updateLayoutMode();
    sendPreviewRectToPicker();
    // Not while the angle is being typed: the iOS keyboard coming and going is not a new layout.
    if (angleOpen && document.activeElement !== degAngleInput) layoutAngleSheet();
  });
  colorsList.addEventListener('scroll', () => {
    updateScrollEdge();
    if (openRow && !swipe) closeSwipe();   // scrolling closes an open row, as on iOS
  }, { passive: true });
  // The preview animates to its new size; give the picker's and the angle sheet's spotlights the final rect.
  vectorRect.addEventListener('transitionend', (e) => {
    if (e.propertyName !== 'width' && e.propertyName !== 'height') return;
    sendPreviewRectToPicker();
    if (angleOpen && document.activeElement !== degAngleInput) layoutAngleSheet();
  });
}

function init() {
  // The app version comes from js/version.js, the one place to change it.
  if (typeof GRADIENT_VERSION === 'string' && GRADIENT_VERSION) appVersion.textContent = 'Version ' + GRADIENT_VERSION;

  initSystemBars();
  applyThemeSetting();
  applyStartupResolution();
  bindEvents();
  initPickerBridge();

  buildInitialRows();
  setPopupAngleText(angleDeg, true);
  updateAngleIndicators(angleDeg);
  updatePreviewSize();
  updatePreviewColors();
  updateLayoutMode();
}

init();

})();
