/* Choosing a wallpaper, iOS 6's way.
 *
 *   albums    "Wallpaper" (the presets) and "Camera Roll". Its bar has no
 *             title, so the page after it says "Back".
 *   grid      the presets, four across, 75pt thumbnails on white
 *   preview   "Wallpaper Preview": the preset full screen between the lock
 *             screen's own bars, with Cancel and Set
 *   move      "Move and Scale": a photo, dragged and pinched into place
 *
 * Set asks where, in an action sheet: the lock screen, the Home screen, or
 * both. Then the preview goes, back to the page it came from.
 *
 * Camera Roll is the iPhone's own photo picker. Safari cannot browse the
 * library itself, only hand over the photo chosen in iOS's picker, so there
 * is no album grid of the simulator's own: the tap opens the picker, and the
 * photo chosen goes straight to Move and Scale.
 */

import { PRESETS, presetThumb, recentPhoto, rememberPhoto, setWallpaper } from '../../js/wallpaper.js';
import { showActionSheet } from './action-sheet.js';
import { cellHtml, deselect, onTap, tablePage } from './table.js';

const WHERE = ['lock', 'home', 'both'];
const SHEET = { buttons: ['Set Lock Screen', 'Set Home Screen', 'Set Both'] };

/* The status bar over a full-screen photo: black. */
const BLACK = '#000000';

const thumbHtml = (src) => (src ? `<img src="${src}" alt="" draggable="false">` : '');

/* albums --------------------------------------------------------------- */

export function albumsPage(nav) {
  const el = tablePage(
    '<ul class="settings-group">' +
      cellHtml({ id: 'presets', label: 'Wallpaper', thumb: thumbHtml(presetThumb(PRESETS[0])) }) +
    '</ul>' +
    '<ul class="settings-group">' +
      cellHtml({ id: 'camera-roll', label: 'Camera Roll', thumb: ' ' }) +
    '</ul>' +
    '<input class="settings-picker" type="file" accept="image/*" hidden>');

  /* Camera Roll wears the last photo chosen, as it wore the newest. */
  let thumbUrl = null;
  const loadThumb = () => recentPhoto().then((blob) => {
    if (!blob) return;
    if (thumbUrl) URL.revokeObjectURL(thumbUrl);
    thumbUrl = URL.createObjectURL(blob);
    el.querySelector('[data-row="camera-roll"] .settings-cell__thumb').innerHTML = thumbHtml(thumbUrl);
  });
  loadThumb();

  const picker = el.querySelector('.settings-picker');
  /* The row stays lit while iOS's picker is up, and lets go if it is put
     away with nothing chosen. A browser that says so fires `cancel`; one
     that does not -- Safari before 16.4, so the owner's iOS 15 phone -- says
     nothing at all, and the row stayed blue. There the next touch on the
     page is the sign that the picker has gone. */
  let waiting = null;
  const stopWaiting = () => {
    if (waiting) waiting.abort();
    waiting = null;
  };
  picker.addEventListener('change', () => {
    stopWaiting();
    const file = picker.files && picker.files[0];
    picker.value = '';
    if (file) nav.push(movePage(nav, file));
    else deselect(el);
  });
  picker.addEventListener('cancel', () => {
    stopWaiting();
    deselect(el);
  });

  onTap(el, (row) => {
    if (row.dataset.row === 'presets') {
      nav.push(gridPage(nav));
      return true;
    }
    stopWaiting();
    waiting = new AbortController();
    el.addEventListener('pointerdown', () => {
      stopWaiting();
      deselect(el);
    }, { capture: true, signal: waiting.signal });
    /* Inside the tap, which is what lets a page open the picker. */
    picker.click();
    return true;
  }, { selector: '.settings-cell' });

  return {
    el,
    title: '',
    willAppear: () => {
      deselect(el);
      loadThumb();
    },
    destroy: () => {
      stopWaiting();
      if (thumbUrl) URL.revokeObjectURL(thumbUrl);
    },
  };
}

/* grid ----------------------------------------------------------------- */

export function gridPage(nav) {
  const el = document.createElement('section');
  el.className = 'settings-page settings-page--grid';
  el.innerHTML = '<div class="wp-grid">' +
    PRESETS.map((src) => `<button class="wp-grid__tile" type="button" data-src="${src}">${thumbHtml(presetThumb(src))}</button>`).join('') +
    '</div>';

  onTap(el, (tile) => {
    nav.push(previewPage(nav, tile.dataset.src));
  }, { selector: '.wp-grid__tile', hold: 0 });

  return { el, title: 'Wallpaper' };
}

/* The lock screen's own bars, a title in the top one and Cancel and Set in
   the bottom one. The title is SVG text so its baseline lands where it was
   measured, 56pt into the bar, whatever the platform's font metrics. */
function barsHtml(title) {
  return '<div class="wp-bar wp-bar--top">' +
      '<svg class="wp-bar__title" viewBox="0 0 320 96" preserveAspectRatio="xMidYMid meet" aria-hidden="true">' +
        `<text class="wp-bar__title-shadow" x="160" y="55.5">${title}</text>` +
        `<text x="160" y="56">${title}</text>` +
      '</svg>' +
      `<h1 class="wp-bar__label">${title}</h1>` +
    '</div>' +
    '<div class="wp-bar wp-bar--bottom">' +
      '<button class="wp-glass wp-glass--black" type="button" data-action="cancel">Cancel</button>' +
      '<button class="wp-glass wp-glass--gray" type="button" data-action="set">Set</button>' +
    '</div>';
}

/* Cancel and Set. Set asks where, and `apply(which)` sets it. */
function bindBars(el, nav, apply) {
  let busy = false;
  onTap(el.querySelector('.wp-bar--bottom'), async (button) => {
    if (busy || nav.busy) return;
    if (button.dataset.action === 'cancel') {
      nav.pop();
      return;
    }
    busy = true;
    const index = await showActionSheet(el, SHEET);
    if (index >= 0) {
      await apply(WHERE[index]);
      nav.pop();
    }
    busy = false;
  }, { selector: '.wp-glass', hold: 0 });
}

/* preview -------------------------------------------------------------- */

export function previewPage(nav, src) {
  const el = document.createElement('section');
  el.className = 'wp-full';
  el.innerHTML = `<img class="wp-full__image" src="${src}" alt="" draggable="false">` + barsHtml('Wallpaper Preview');
  bindBars(el, nav, (which) => setWallpaper(which, { preset: src }));
  return { el, full: true, statusBar: BLACK };
}

/* move and scale ------------------------------------------------------- */

const MAX_ZOOM = 4;   /* how far past filling the screen it zooms; a judgement */

export function movePage(nav, file) {
  const el = document.createElement('section');
  el.className = 'wp-full wp-move';
  el.innerHTML = '<div class="wp-move__stage"><img class="wp-move__image" alt="" draggable="false">' +
    '<p class="wp-move__error" hidden>Unable to open this photo.</p></div>' +
    barsHtml('Move and Scale');
  const stage = el.querySelector('.wp-move__stage');
  const img = el.querySelector('.wp-move__image');
  const setButton = el.querySelector('[data-action="set"]');
  const error = el.querySelector('.wp-move__error');
  setButton.hidden = true;
  const url = URL.createObjectURL(file);
  let alive = true;
  let failed = false;

  /* The photo at the size that just fills the screen, `base`; then zoomed
     by `zoom` (1 to MAX_ZOOM) and moved by x, y. It always covers the
     screen: that is what will be the wallpaper. */
  const view = { base: { w: 0, h: 0 }, zoom: 1, x: 0, y: 0 };

  const clampView = () => {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    view.zoom = Math.min(MAX_ZOOM, Math.max(1, view.zoom));
    const sw = view.base.w * view.zoom;
    const sh = view.base.h * view.zoom;
    view.x = Math.min(0, Math.max(w - sw, view.x));
    view.y = Math.min(0, Math.max(h - sh, view.y));
  };

  const draw = () => {
    clampView();
    img.style.width = `${view.base.w}px`;
    img.style.height = `${view.base.h}px`;
    img.style.transform = `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.zoom})`;
  };

  /* Filling the screen, centred. */
  const fit = () => {
    if (!alive || failed) return;
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    /* Loaded before the page was on the screen: measure once it is. */
    if (!w || !h || !img.naturalWidth) {
      if (img.complete && !img.naturalWidth) {
        failed = true;
        error.hidden = false;
      } else if (img.complete) {
        window.setTimeout(fit, 30);
      }
      return;
    }
    const cover = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    view.base = { w: img.naturalWidth * cover, h: img.naturalHeight * cover };
    view.zoom = 1;
    view.x = (w - view.base.w) / 2;
    view.y = (h - view.base.h) / 2;
    draw();
    setButton.hidden = false;
  };

  img.addEventListener('load', fit, { once: true });
  img.addEventListener('error', () => {
    failed = true;
    error.hidden = false;
  }, { once: true });
  img.src = url;

  /* Zoom by `factor` about a point on the stage, keeping that point still. */
  const zoomAbout = (factor, px, py) => {
    const next = Math.min(MAX_ZOOM, Math.max(1, view.zoom * factor));
    const applied = next / view.zoom;
    view.x = px - (px - view.x) * applied;
    view.y = py - (py - view.y) * applied;
    view.zoom = next;
    draw();
  };

  /* One finger moves it, two pinch it. */
  const pointers = new Map();
  let last = null;
  const pinchOf = () => {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  const local = (event) => {
    const rect = stage.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  stage.addEventListener('pointerdown', (event) => {
    try {
      stage.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    pointers.set(event.pointerId, local(event));
    last = pointers.size >= 2 ? pinchOf() : local(event);
  });

  stage.addEventListener('pointermove', (event) => {
    if (!pointers.has(event.pointerId) || !view.base.w) return;
    pointers.set(event.pointerId, local(event));
    if (pointers.size >= 2) {
      const now = pinchOf();
      if (last && last.d) zoomAbout(now.d / last.d, now.x, now.y);
      view.x += now.x - last.x;
      view.y += now.y - last.y;
      draw();
      last = now;
    } else {
      const now = local(event);
      view.x += now.x - last.x;
      view.y += now.y - last.y;
      draw();
      last = now;
    }
  });

  const lift = (event) => {
    pointers.delete(event.pointerId);
    if (pointers.size >= 2) last = pinchOf();
    else if (pointers.size === 1) last = [...pointers.values()][0];
    else last = null;
  };
  stage.addEventListener('pointerup', lift);
  stage.addEventListener('pointercancel', lift);

  /* A mouse wheel or a trackpad pinch, on a desktop. */
  stage.addEventListener('wheel', (event) => {
    event.preventDefault();
    const at = local(event);
    zoomAbout(Math.exp(-event.deltaY / 300), at.x, at.y);
  }, { passive: false });

  /* What is on the screen now, at the screen's own resolution. */
  const render = () => new Promise((resolve) => {
    const scale = Math.min(window.devicePixelRatio || 1, 3);
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const c = canvas.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(img, view.x * scale, view.y * scale,
      view.base.w * view.zoom * scale, view.base.h * view.zoom * scale);
    canvas.toBlob(resolve, 'image/jpeg', 0.92);
  });

  /* Camera Roll's thumbnail: the photo's middle square, small. */
  const thumbnail = () => new Promise((resolve) => {
    const size = 165;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    canvas.getContext('2d').drawImage(img,
      (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    canvas.toBlob(resolve, 'image/jpeg', 0.85);
  });

  bindBars(el, nav, async (which) => {
    const [blob, thumb] = await Promise.all([render(), thumbnail()]);
    if (thumb) rememberPhoto(thumb);
    if (blob) await setWallpaper(which, { blob });
  });

  return {
    el,
    full: true,
    statusBar: BLACK,
    relayout: fit,
    destroy: () => {
      alive = false;
      URL.revokeObjectURL(url);
    },
  };
}
