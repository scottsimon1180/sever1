/*
 * Gradient Generator: the colour picker (pages/IOS-colorPicker.html, styles in css/color-picker.css).
 *
 * A bottom sheet in a full-screen iframe over the app (index.html, #cpIframe). The app opens it on
 * a colour stop and gets every change back while the user picks, so its preview stays live.
 *
 * Messages (postMessage, same origin):
 *   app → picker   { action: 'ping' }                      answered with 'ready'
 *                  { action: 'theme', theme }              'light' | 'dark'
 *                  { action: 'open', data: 'FF2462', title, theme, previewRect, safeArea }
 *                  { action: 'previewRect', previewRect, safeArea }   the app's layout changed
 *   picker → app   { action: 'ready' }
 *                  { action: 'update', hex, isScrubbing: true }       at most once a frame
 *                  { action: 'confirm', hex }   Done, a tap outside the sheet, or a drag down
 *                  { action: 'cancel' }         Cancel or Escape: the app puts the stop back
 *                  { action: 'dim', value }     while the title bar is dragged: the dim's opacity
 *                                               (0 to 1), then null as the drag ends. The app's
 *                                               status bar follows it (js/script.js, "System bars").
 *
 * The sheet follows the sister app's Settings sheet (iOS Color Picker, js/settings/settings-sheet.js):
 * the same slide and dim, and a title bar that follows the finger down, gives a little upward,
 * and closes past a quarter of the sheet's height or on a downward flick.
 *
 * The colour is held as hue, saturation and brightness (H, S, V), so a hue survives greys and a
 * hue and saturation survive black; every control is drawn from that one state by render().
 */
(function () {
  'use strict';

  // ===========================================================================
  // Settings
  // ===========================================================================

  const FALLBACK_HEX = 'FF3B30';
  const MODES = ['spectrum', 'wheel', 'rgb', 'hsb', 'hsl'];   // the tab order in pages/IOS-colorPicker.html
  const DEFAULT_MODE = 'spectrum';
  const MODE_KEY = 'gradient_generator_picker_mode_v1';   // the last way of picking, remembered

  const DISMISS_FRACTION = 0.25;        // drag the sheet down this share of its height to close it…
  const DISMISS_VELOCITY = 0.5;         // …or flick it down faster than this (CSS px per ms)
  const THUMB = 28;                     // slider thumb and track thickness: --thumb in the CSS
  const WHEEL_GAP = 20;                 // wheel to its brightness slider: --wheel-gap in the CSS
  const SURFACE_MIN = 150;              // the wheel's size range; every pane is as tall as the wheel
  const SURFACE_MAX = 340;
  const SHEET_TOP_GAP = 12;             // room kept above the sheet (below the preview or status bar)
  const REPEAT_DELAY = 400;            // stepper: hold this long before it repeats…
  const REPEAT_FIRST = 110;             // …at this interval, speeding up to
  const REPEAT_FASTEST = 28;

  // The preset colours under the RGB, HSB and HSL sliders, left to right.
  const PRESETS = [
    ['000000', 'Black'], ['FFFFFF', 'White'], ['FF0000', 'Red'], ['FFFF00', 'Yellow'],
    ['00FF00', 'Green'], ['00FFFF', 'Cyan'], ['0000FF', 'Blue'], ['FF00FF', 'Magenta'],
  ];

  const isEmbedded = window.parent !== window;
  const POST_ORIGIN = (location.origin && location.origin !== 'null') ? location.origin : '*';

  // ===========================================================================
  // DOM
  // ===========================================================================

  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const layer = $('pickerLayer');
  const backdrop = $('pickerBackdrop');
  const dim = $('pickerDim');
  const sheet = $('pickerSheet');
  const header = $('pickerHeader');
  const sheetBody = $('pickerBody');
  const titleEl = $('pickerTitle');
  const cancelBtn = $('cancelBtn');
  const doneBtn = $('doneBtn');
  const compare = document.querySelector('.compare');
  const compareOld = $('compareOld');
  const hexInput = $('hexInput');
  const modeSeg = $('modeSeg');
  const segOptions = Array.from(modeSeg.querySelectorAll('.segmented-option'));
  const panesEl = $('panes');
  const paneEls = Array.from(panesEl.querySelectorAll('.pane'));
  const wheel = $('wheel');
  const wheelShade = $('wheelShade');
  const wheelReticle = $('wheelReticle');
  const field = $('field');
  const fieldReticle = $('fieldReticle');

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function selectFocusedInput(event) {
    const input = event.currentTarget;
    setTimeout(() => { if (document.activeElement === input) input.select(); }, 0);
  }

  // ===========================================================================
  // Colour maths (h: 0–360, s / v / l: 0–1, r / g / b: 0–255)
  // ===========================================================================

  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  function hsvToRgb(h, s, v) {
    const i = Math.floor((h / 360) * 6);
    const f = (h / 360) * 6 - i;
    const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
    let r, g, b;
    switch (((i % 6) + 6) % 6) {
      case 0: r = v; g = t; b = p; break;
      case 1: r = q; g = v; b = p; break;
      case 2: r = p; g = v; b = t; break;
      case 3: r = p; g = q; b = v; break;
      case 4: r = t; g = p; b = v; break;
      default: r = v; g = p; b = q; break;
    }
    return { r: Math.round(r * 255), g: Math.round(g * 255), b: Math.round(b * 255) };
  }

  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return { h, s: max === 0 ? 0 : d / max, v: max };
  }

  function hsvToHsl(h, s, v) {
    const l = v * (1 - s / 2);
    return { h, s: (l === 0 || l === 1) ? 0 : (v - l) / Math.min(l, 1 - l), l };
  }

  function hslToHsv(h, s, l) {
    const v = l + s * Math.min(l, 1 - l);
    return { h, s: v === 0 ? 0 : 2 * (1 - l / v), v };
  }

  function hslToRgb(h, s, l) {
    const hsv = hslToHsv(h, s, l);
    return hsvToRgb(h, hsv.s, hsv.v);
  }

  const css = (c) => `rgb(${c.r}, ${c.g}, ${c.b})`;
  const toHex = (c) => ((1 << 24) + (c.r << 16) + (c.g << 8) + c.b).toString(16).slice(1).toUpperCase();

  /** 'ff2462', '#FF2462' (and with `allowShort`, 'f26') → 'FF2462'; anything else → null. */
  function parseHex(text, allowShort) {
    let v = String(text == null ? '' : text).replace(/[#\s]/g, '');
    if (allowShort && /^[0-9a-f]{3}$/i.test(v)) v = v.replace(/./g, (ch) => ch + ch);
    return /^[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : null;
  }

  function hexToRgb(hex) {
    const n = parseInt(hex, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  /** WCAG relative luminance, for choosing a legible mark over a colour. */
  function luminance(c) {
    const lin = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
    return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  }

  // ===========================================================================
  // State
  // ===========================================================================

  let H = 0, S = 0.77, V = 1;
  let hslSat = 1;                  // HSL saturation, kept while lightness is 0 or 100% (black and white have none)
  let originalHex = FALLBACK_HEX;
  let isOpen = false;
  let mode = readSavedMode();
  let previewRect = null;
  let safeTop = 0;

  function readSavedMode() {
    try {
      const saved = localStorage.getItem(MODE_KEY);
      if (MODES.includes(saved)) return saved;
    } catch (_) {}
    return DEFAULT_MODE;
  }

  /** Sets the colour from RGB. Greys keep the hue; black keeps the hue and saturation. */
  function setRgb(r, g, b) {
    const hsv = rgbToHsv(r, g, b);
    if (hsv.v === 0) { V = 0; return; }
    if (hsv.s !== 0) H = hsv.h;
    S = hsv.s;
    V = hsv.v;
  }

  function setHex(hex) {
    const c = hexToRgb(hex);
    setRgb(c.r, c.g, c.b);
  }

  /** Sets the colour from HSL, remembering its saturation for when lightness reaches 0 or 100%. */
  function setHsl(h, s, l) {
    hslSat = s;
    H = h;
    const hsv = hslToHsv(h, s, l);
    if (hsv.v === 0) { V = 0; return; }
    S = hsv.s;
    V = hsv.v;
  }

  /** The colour in the forms the controls need. */
  function current() {
    const rgb = hsvToRgb(H, S, V);
    const hsl = hsvToHsl(H, S, V);
    return { rgb, hex: toHex(rgb), l: hsl.l, hslS: hsl.s };
  }

  // ===========================================================================
  // Sliders: a capsule track with the thumb inside it. A touch anywhere on the track jumps the
  // thumb there and drags it (a native range input on iOS only moves from its thumb).
  // ===========================================================================

  const RAINBOW = ['#f00', '#ff0', '#0f0', '#0ff', '#00f', '#f0f', '#f00'];

  /**
   * A track gradient whose ends sit under the thumb's centre at each end of its travel: left to
   * right, or for an upright slider bottom to top.
   */
  function trackGradient(colors, vertical) {
    const last = colors.length - 1;
    const stops = colors.map((c, i) => `${c} calc(${THUMB / 2}px + (100% - ${THUMB}px) * ${(i / last).toFixed(4)})`);
    return `linear-gradient(${vertical ? '0deg' : '90deg'}, ${stops.join(', ')})`;
  }

  /**
   * Drag tracking with pointer capture, so a drag continues past the element's edges. Moves are
   * drawn at most once a frame; the first touch is drawn at once.
   */
  function trackDrag(target, onMove) {
    let id = -1, rect = null, raf = 0, lastX = 0, lastY = 0;
    const flush = () => { raf = 0; if (rect) onMove(lastX, lastY, rect); };
    target.addEventListener('pointerdown', (e) => {
      if (id !== -1 || (e.pointerType === 'mouse' && e.button !== 0)) return;
      id = e.pointerId;
      rect = target.getBoundingClientRect();
      try { target.setPointerCapture(id); } catch (_) {}
      e.preventDefault();
      // A value field being edited would otherwise keep showing its old number.
      const focused = document.activeElement;
      if (focused && focused.tagName === 'INPUT') focused.blur();
      target.classList.add('is-active');
      lastX = e.clientX; lastY = e.clientY;
      onMove(lastX, lastY, rect);
    });
    target.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      lastX = e.clientX; lastY = e.clientY;
      if (!raf) raf = requestAnimationFrame(flush);
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = -1;
      if (raf) { cancelAnimationFrame(raf); flush(); }
      rect = null;
      target.classList.remove('is-active');
    };
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
    target.addEventListener('lostpointercapture', end);
  }

  /**
   * Makes `el` a slider for one value, 0 to `spec.max`: `spec.get(c)` reads it from the colour,
   * `spec.set(value, c)` writes it, `spec.track(c)` gives the track's colours. A hue slider's
   * thumb shows the pure hue; the others show the colour itself. With `spec.vertical` the slider
   * stands upright (.slider-vertical), 0 at the bottom.
   */
  function makeSlider(el, spec) {
    el.setAttribute('role', 'slider');
    el.tabIndex = 0;
    el.setAttribute('aria-valuemin', '0');
    el.setAttribute('aria-valuemax', String(spec.max));
    if (spec.vertical) el.setAttribute('aria-orientation', 'vertical');
    if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', spec.label);
    if (spec.hue) el.style.setProperty('--thumb-fill', 'var(--hue)');
    el.appendChild(make('span', 'slider-thumb'));

    const apply = (value) => {
      value = clamp(value, 0, spec.max);
      if (spec.integer) value = Math.round(value);
      spec.set(value, current());
      render();
    };

    trackDrag(el, (x, y, rect) => apply(spec.max * (spec.vertical
      ? (rect.bottom - y - THUMB / 2) / (rect.height - THUMB)
      : (x - rect.left - THUMB / 2) / (rect.width - THUMB))));

    el.addEventListener('keydown', (e) => {
      const now = Math.round(spec.get(current()));
      const big = Math.max(1, Math.round(spec.max / 10));
      let next;
      switch (e.key) {
        case 'ArrowRight': case 'ArrowUp': next = now + (e.shiftKey ? big : 1); break;
        case 'ArrowLeft': case 'ArrowDown': next = now - (e.shiftKey ? big : 1); break;
        case 'PageUp': next = now + big; break;
        case 'PageDown': next = now - big; break;
        case 'Home': next = 0; break;
        case 'End': next = spec.max; break;
        default: return;
      }
      e.preventDefault();
      apply(next);
    });

    let lastTrack = '';
    return {
      update(c) {
        const value = spec.get(c);
        el.style.setProperty('--pos', clamp(value / spec.max, 0, 1).toFixed(4));
        const track = trackGradient(spec.track(c), spec.vertical);
        if (track !== lastTrack) { el.style.setProperty('--track', track); lastTrack = track; }
        el.setAttribute('aria-valuenow', String(Math.round(value)));
      },
    };
  }

  // ===========================================================================
  // Channel rows (RGB, HSB, HSL): label, value field, − | + stepper, slider
  // ===========================================================================

  const CHANNELS = {
    rgb: [
      { label: 'Red', max: 255, integer: true, get: (c) => c.rgb.r,
        set: (v, c) => setRgb(v, c.rgb.g, c.rgb.b),
        track: (c) => [css({ ...c.rgb, r: 0 }), css({ ...c.rgb, r: 255 })] },
      { label: 'Green', max: 255, integer: true, get: (c) => c.rgb.g,
        set: (v, c) => setRgb(c.rgb.r, v, c.rgb.b),
        track: (c) => [css({ ...c.rgb, g: 0 }), css({ ...c.rgb, g: 255 })] },
      { label: 'Blue', max: 255, integer: true, get: (c) => c.rgb.b,
        set: (v, c) => setRgb(c.rgb.r, c.rgb.g, v),
        track: (c) => [css({ ...c.rgb, b: 0 }), css({ ...c.rgb, b: 255 })] },
    ],
    hsb: [
      { label: 'Hue', max: 360, hue: true, get: () => H, set: (v) => { H = v; }, track: () => RAINBOW },
      { label: 'Saturation', max: 100, get: () => S * 100, set: (v) => { S = v / 100; },
        track: () => [css(hsvToRgb(H, 0, V)), css(hsvToRgb(H, 1, V))] },
      { label: 'Brightness', max: 100, get: () => V * 100, set: (v) => { V = v / 100; },
        track: () => ['#000', css(hsvToRgb(H, S, 1))] },
    ],
    hsl: [
      { label: 'Hue', max: 360, hue: true, get: () => H, set: (v) => { H = v; }, track: () => RAINBOW },
      { label: 'Saturation', max: 100, get: () => hslSat * 100, set: (v, c) => setHsl(H, v / 100, c.l),
        track: (c) => [css(hslToRgb(H, 0, c.l)), css(hslToRgb(H, 1, c.l))] },
      { label: 'Lightness', max: 100, get: (c) => c.l * 100, set: (v) => setHsl(H, hslSat, v / 100),
        track: () => ['#000', css(hslToRgb(H, hslSat, 0.5)), '#fff'] },
    ],
  };

  /** Repeats `step` while the button is held: once at once, then faster and faster. */
  function holdToRepeat(btn, step) {
    let timer = 0;
    const stop = () => { clearTimeout(timer); timer = 0; };
    btn.addEventListener('pointerdown', (e) => {
      if (btn.disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();                       // no focus ring, no text selection on a long press
      // Commit an edited channel or hex field before stepping away from that value.
      const focused = document.activeElement;
      if (focused && focused.tagName === 'INPUT') focused.blur();
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      stop();
      if (!step()) return;
      let interval = REPEAT_FIRST;
      const tick = () => {
        if (!step()) { stop(); return; }
        interval = Math.max(REPEAT_FASTEST, interval * 0.86);
        timer = setTimeout(tick, interval);
      };
      timer = setTimeout(tick, REPEAT_DELAY);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((type) => btn.addEventListener(type, stop));
    btn.addEventListener('click', (e) => { if (e.detail === 0) step(); });   // keyboard: Enter or Space
  }

  function makeChannel(spec, list, modeName, index) {
    const id = `${modeName}-${index}`;
    const row = make('div', 'channel');
    const label = make('label', 'channel-label', spec.label);
    label.htmlFor = `${id}-value`;

    const input = make('input', 'channel-value');
    input.id = `${id}-value`;
    input.type = 'text';
    input.inputMode = 'numeric';
    input.pattern = '[0-9]*';
    input.maxLength = 3;
    input.autocomplete = 'off';
    input.spellcheck = false;

    const stepper = make('div', 'stepper');
    stepper.setAttribute('role', 'group');
    stepper.setAttribute('aria-label', `Adjust ${spec.label.toLowerCase()}`);
    const minus = make('button', 'stepper-btn stepper-minus');
    minus.type = 'button';
    minus.setAttribute('aria-label', `Decrease ${spec.label.toLowerCase()}`);
    const plus = make('button', 'stepper-btn stepper-plus');
    plus.type = 'button';
    plus.setAttribute('aria-label', `Increase ${spec.label.toLowerCase()}`);
    stepper.append(minus, make('span', 'stepper-divider'), plus);

    const sliderEl = make('div', 'slider');
    sliderEl.setAttribute('aria-label', spec.label);

    row.append(label, input, stepper, sliderEl);
    list.appendChild(row);

    const slider = makeSlider(sliderEl, spec);

    const nudge = (delta) => {
      const c = current();
      const now = Math.round(spec.get(c));
      const next = clamp(now + delta, 0, spec.max);
      if (next === now) return false;
      spec.set(next, c);
      render();
      if (document.activeElement === input) input.value = String(Math.round(spec.get(current())));
      return true;
    };
    holdToRepeat(minus, () => nudge(-1));
    holdToRepeat(plus, () => nudge(1));

    input.addEventListener('focus', selectFocusedInput);
    input.addEventListener('input', () => {
      const digits = input.value.replace(/\D/g, '');
      if (digits !== input.value) input.value = digits;
      if (!digits) return;
      spec.set(clamp(parseInt(digits, 10), 0, spec.max), current());
      render();
    });
    input.addEventListener('blur', () => render());
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); nudge(e.shiftKey ? 10 : 1); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); nudge(e.shiftKey ? -10 : -1); }
    });

    return {
      update(c) {
        const value = Math.round(spec.get(c));
        if (document.activeElement !== input) input.value = String(value);
        minus.disabled = value <= 0;
        plus.disabled = value >= spec.max;
        slider.update(c);
      },
    };
  }

  // ===========================================================================
  // Build the controls
  // ===========================================================================

  const sliders = [
    makeSlider($('spectrumHue'), {
      label: 'Hue', max: 360, hue: true, get: () => H, set: (v) => { H = v; }, track: () => RAINBOW,
    }),
    // Upright beside the wheel: black at the bottom, the full colour at the top.
    makeSlider($('wheelBrightness'), {
      label: 'Brightness', max: 100, vertical: true, get: () => V * 100, set: (v) => { V = v / 100; },
      track: () => ['#000', css(hsvToRgb(H, S, 1))],
    }),
  ];

  /** The row of preset colours: a tap sets the colour (a value being typed is committed first). */
  function makePresets() {
    const group = make('div', 'swatches');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Preset colors');
    PRESETS.forEach(([hex, name]) => {
      const btn = make('button', 'swatch');
      btn.type = 'button';
      btn.setAttribute('aria-label', name);
      btn.style.setProperty('--swatch', `#${hex}`);
      btn.addEventListener('click', () => {
        const focused = document.activeElement;
        if (focused && focused.tagName === 'INPUT') focused.blur();
        setHex(hex);
        render();
      });
      group.appendChild(btn);
    });
    return group;
  }

  // RGB, HSB and HSL: three channel rows, a divider, then the preset colours.
  const channels = [];
  const channelPanes = ['rgb', 'hsb', 'hsl'].map((name) => {
    const pane = $(`pane-${name}`);
    const list = make('div', 'channel-list');
    CHANNELS[name].forEach((spec, i) => channels.push(makeChannel(spec, list, name, i)));
    const divider = make('div', 'picker-divider');
    divider.setAttribute('role', 'presentation');
    pane.append(list, divider, makePresets());
    return pane;
  });

  // The wheel: hue round the ring (0° at three o'clock, clockwise), saturation out from the centre.
  trackDrag(wheel, (x, y, rect) => {
    const r = rect.width / 2;
    const dx = x - rect.left - r, dy = y - rect.top - r;
    let angle = Math.atan2(dy, dx) * 180 / Math.PI;
    if (angle < 0) angle += 360;
    H = angle;
    S = Math.min(1, Math.hypot(dx, dy) / r);
    render();
  });

  // The spectrum: saturation across, brightness up.
  trackDrag(field, (x, y, rect) => {
    S = clamp((x - rect.left) / rect.width, 0, 1);
    V = 1 - clamp((y - rect.top) / rect.height, 0, 1);
    render();
  });

  /** Arrow keys on the wheel (hue, saturation) and the spectrum (saturation, brightness). */
  function surfaceKeys(el, horizontal, vertical) {
    el.tabIndex = 0;
    el.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 10 : 1;
      const moves = { ArrowRight: [step, 0], ArrowLeft: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
      const move = moves[e.key];
      if (!move) return;
      e.preventDefault();
      if (move[0]) horizontal(move[0]);
      if (move[1]) vertical(move[1]);
      render();
    });
  }
  surfaceKeys(wheel, (d) => { H = (H + d + 360) % 360; }, (d) => { S = clamp(S + d / 100, 0, 1); });
  surfaceKeys(field, (d) => { S = clamp(S + d / 100, 0, 1); }, (d) => { V = clamp(V + d / 100, 0, 1); });

  // ===========================================================================
  // Render: every control from the one colour
  // ===========================================================================

  function render(silent) {
    const c = current();
    if (c.l > 0 && c.l < 1 && V > 0) hslSat = c.hslS;

    root.style.setProperty('--color', css(c.rgb));
    root.style.setProperty('--hue', css(hsvToRgb(H, 1, 1)));

    const changed = c.hex !== originalHex;
    compare.classList.toggle('is-changed', changed);
    compareOld.disabled = !changed;
    if (document.activeElement !== hexInput) hexInput.value = c.hex;

    wheelShade.style.setProperty('--shade', (1 - V).toFixed(4));
    const angle = H * Math.PI / 180;
    wheelReticle.style.left = `${50 + 50 * S * Math.cos(angle)}%`;
    wheelReticle.style.top = `${50 + 50 * S * Math.sin(angle)}%`;
    fieldReticle.style.left = `${S * 100}%`;
    fieldReticle.style.top = `${(1 - V) * 100}%`;

    sliders.forEach((s) => s.update(c));
    channels.forEach((ch) => ch.update(c));

    if (!silent) scheduleUpdate(c.hex);
  }

  // ===========================================================================
  // Talking to the app
  // ===========================================================================

  function post(message) {
    if (!isEmbedded) return;
    try { window.parent.postMessage(message, POST_ORIGIN); } catch (_) {}
  }

  // At most one 'update' a frame, so a fast drag never queues stale colours.
  let updateRaf = 0;
  let pendingHex = null;
  function scheduleUpdate(hex) {
    if (!isOpen) return;
    pendingHex = hex;
    if (!updateRaf) updateRaf = requestAnimationFrame(flushUpdate);
  }
  function flushUpdate() {
    updateRaf = 0;
    if (pendingHex !== null && isOpen) post({ action: 'update', hex: pendingHex, isScrubbing: true });
    pendingHex = null;
  }
  function dropPendingUpdate() {
    if (updateRaf) cancelAnimationFrame(updateRaf);
    updateRaf = 0;
    pendingHex = null;
  }

  function applyTheme(theme) {
    if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  }

  /** Cuts the dim's hole over the app's gradient preview. */
  function applyPreviewRect(rect) {
    previewRect = rect && rect.width > 0 && rect.height > 0 ? rect : null;
    const r = previewRect || { top: 0, left: 0, width: 0, height: 0, borderRadius: 0 };
    dim.style.top = `${r.top}px`;
    dim.style.left = `${r.left}px`;
    dim.style.width = `${r.width}px`;
    dim.style.height = `${r.height}px`;
    dim.style.borderRadius = `${r.borderRadius != null ? r.borderRadius : 12}px`;
  }

  /** The app measures the safe area: on iOS an iframe's own env() insets are zero. */
  function applySafeArea(insets) {
    if (!insets) return;
    safeTop = Math.max(0, Number(insets.top) || 0);
    root.style.setProperty('--safe-bottom', `${Math.max(0, Number(insets.bottom) || 0)}px`);
  }

  // ===========================================================================
  // Layout: the sheet fits under the app's preview where it can, so the gradient stays in view.
  // The wheel (--surface) is as large as the width beside its brightness slider and the height
  // left over allow (SURFACE_MIN to SURFACE_MAX). The panes share one cell, as tall as the wheel
  // or the channel panes (rows, divider, presets), whichever is taller, so the sheet never
  // changes size between tabs.
  // ===========================================================================

  /** The height of a channel pane's contents, which do not stretch. */
  function channelPaneHeight() {
    const pane = channelPanes[0];
    return Math.ceil(pane.lastElementChild.getBoundingClientRect().bottom - pane.getBoundingClientRect().top);
  }

  function layout() {
    const viewport = window.innerHeight;
    // Everything but the panes, then the least the panes can be: the channel panes' height.
    const chrome = header.offsetHeight + sheetBody.scrollHeight - panesEl.offsetHeight;
    const needed = chrome + channelPaneHeight();

    let limit = viewport - safeTop - SHEET_TOP_GAP;
    if (previewRect) {
      // Under the preview when all of it fits there; otherwise up over it only as far as needed.
      const below = viewport - (previewRect.top + previewRect.height) - SHEET_TOP_GAP;
      limit = Math.min(limit, Math.max(below, needed));
    }
    limit = Math.max(240, Math.floor(limit));
    sheet.style.maxHeight = `${limit}px`;

    // The height and the width left for the wheel.
    const tall = limit - chrome;
    const wide = (panesEl.clientWidth || tall) - WHEEL_GAP - THUMB;
    const size = clamp(Math.min(tall, wide), SURFACE_MIN, SURFACE_MAX);
    root.style.setProperty('--surface', `${Math.floor(size)}px`);
  }

  // ===========================================================================
  // Modes (Spectrum, Wheel, RGB, HSB, HSL)
  // ===========================================================================

  function showMode(next, animate) {
    if (!MODES.includes(next)) next = DEFAULT_MODE;
    mode = next;
    if (!animate) { panesEl.classList.add('instant'); modeSeg.classList.add('instant'); }
    modeSeg.style.setProperty('--seg-index', String(MODES.indexOf(next)));
    segOptions.forEach((option) => {
      const on = option.dataset.mode === next;
      option.classList.toggle('is-selected', on);
      option.setAttribute('aria-selected', String(on));
      option.tabIndex = on ? 0 : -1;
    });
    paneEls.forEach((pane) => {
      const on = pane.dataset.mode === next;
      pane.classList.toggle('is-active', on);
      pane.inert = !on;
    });
    if (!animate) {
      void panesEl.offsetWidth;
      panesEl.classList.remove('instant');
      modeSeg.classList.remove('instant');
    }
    try { localStorage.setItem(MODE_KEY, next); } catch (_) {}
  }

  segOptions.forEach((option, i) => {
    option.addEventListener('click', () => showMode(option.dataset.mode, true));
    option.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const target = segOptions[(i + step + segOptions.length) % segOptions.length];
      showMode(target.dataset.mode, true);
      target.focus();
    });
  });

  // ===========================================================================
  // Hex field
  // ===========================================================================

  hexInput.addEventListener('focus', selectFocusedInput);
  hexInput.addEventListener('input', () => {
    const hex = parseHex(hexInput.value, false);
    if (!hex) return;
    setHex(hex);
    render();
  });
  hexInput.addEventListener('blur', () => {
    const hex = parseHex(hexInput.value, true);   // "F26" is taken as "FF2266" once the field is left
    if (hex) setHex(hex);
    render();
    hexInput.value = current().hex;
  });
  hexInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); hexInput.blur(); }
  });

  compareOld.addEventListener('click', () => {
    setHex(originalHex);
    render();
  });

  // ===========================================================================
  // The sheet: open, close, and the title-bar drag
  // ===========================================================================

  function open(message) {
    applyTheme(message.theme);
    titleEl.textContent = message.title ? String(message.title) : 'Color';

    originalHex = parseHex(message.data, true) || FALLBACK_HEX;
    const original = hexToRgb(originalHex);
    setRgb(original.r, original.g, original.b);
    root.style.setProperty('--original', css(original));
    root.style.setProperty('--revert-ink', luminance(original) > 0.45 ? 'rgba(0,0,0,.62)' : '#fff');

    applyPreviewRect(message.previewRect);
    applySafeArea(message.safeArea);
    showMode(mode, false);
    sheetBody.scrollTop = 0;
    header.classList.remove('is-scrolled');
    render(true);
    layout();

    if (isOpen) return;
    isOpen = true;
    layer.classList.add('open');
    sheet.focus({ preventScroll: true });
  }

  /** Closes the sheet: 'confirm' keeps the colour (Done, a tap outside, a drag), 'cancel' does not. */
  function close(result) {
    if (!isOpen) return;
    // Leaving a field commits what was typed into it, so it counts towards the result.
    const focused = document.activeElement;
    if (focused && focused !== document.body && focused.blur) focused.blur();
    isOpen = false;
    dropPendingUpdate();
    releaseSheetDrag();
    layer.classList.remove('open');
    if (result === 'cancel') post({ action: 'cancel' });
    else post({ action: 'confirm', hex: current().hex });
  }

  let sheetDrag = null;   // { id, startY, lastY, lastT, velocity, offset, height } while the title bar is dragged

  // Ends a drag and hands the sheet and dim back to their CSS transitions, which carry them from
  // where the finger left them to open (or, when close() follows, to closed).
  function releaseSheetDrag() {
    const drag = sheetDrag;
    sheetDrag = null;
    layer.classList.remove('dragging');
    sheet.style.transform = '';
    dim.style.opacity = '';
    if (drag) post({ action: 'dim', value: null });
    return drag;
  }

  header.addEventListener('pointerdown', (e) => {
    if (!isOpen || sheetDrag || e.button !== 0 || e.target.closest('button')) return;
    sheetDrag = {
      id: e.pointerId, startY: e.clientY, lastY: e.clientY, lastT: e.timeStamp, velocity: 0, offset: 0,
      height: Math.max(1, sheet.offsetHeight),
    };
    try { header.setPointerCapture(e.pointerId); } catch (_) {}
    layer.classList.add('dragging');
    post({ action: 'dim', value: 1 });
  });

  header.addEventListener('pointermove', (e) => {
    if (!sheetDrag || e.pointerId !== sheetDrag.id) return;
    const dt = e.timeStamp - sheetDrag.lastT;
    if (dt > 0) sheetDrag.velocity = (e.clientY - sheetDrag.lastY) / dt;
    sheetDrag.lastY = e.clientY;
    sheetDrag.lastT = e.timeStamp;
    // Down follows the finger; up only gives a little, as the sheet is already fully open.
    const dy = e.clientY - sheetDrag.startY;
    sheetDrag.offset = dy > 0 ? dy : dy / 6;
    sheet.style.transform = `translateY(${sheetDrag.offset}px)`;
    const opacity = 1 - clamp(sheetDrag.offset / sheetDrag.height, 0, 1);
    dim.style.opacity = String(opacity);
    post({ action: 'dim', value: opacity });
  });

  function endSheetDrag(e) {
    if (!sheetDrag || e.pointerId !== sheetDrag.id) return;
    const drag = releaseSheetDrag();
    if (e.type !== 'pointerup') return;     // cancelled (e.g. iOS took the touch): settle back open
    const flick = e.timeStamp - drag.lastT < 100 ? drag.velocity : 0;
    const farEnough = drag.offset > drag.height * DISMISS_FRACTION;
    if (flick > DISMISS_VELOCITY || (farEnough && flick > -DISMISS_VELOCITY)) close('confirm');
  }
  header.addEventListener('pointerup', endSheetDrag);
  header.addEventListener('pointercancel', endSheetDrag);

  doneBtn.addEventListener('click', () => close('confirm'));
  cancelBtn.addEventListener('click', () => close('cancel'));
  backdrop.addEventListener('click', () => close('confirm'));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen) close('cancel'); });

  sheetBody.addEventListener('scroll', () => {
    header.classList.toggle('is-scrolled', sheetBody.scrollTop > 0);
  }, { passive: true });

  window.addEventListener('resize', () => { if (isOpen) layout(); });

  // iOS Safari draws :active (the pressed look of buttons, steppers, tabs and presets) only on a
  // page that listens for touches, as the app does in js/script.js.
  document.addEventListener('touchstart', () => {}, { passive: true });

  // Safari ignores user-scalable=no: no pinch zoom inside the sheet either.
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((type) => {
    document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
  });

  window.addEventListener('message', (e) => {
    if (!isEmbedded || e.source !== window.parent || e.origin !== location.origin) return;
    const data = e.data;
    if (!data || typeof data.action !== 'string') return;
    switch (data.action) {
      case 'ping': post({ action: 'ready' }); break;
      case 'theme': applyTheme(data.theme); break;
      case 'open': open(data); break;
      case 'previewRect':
        applyPreviewRect(data.previewRect);
        applySafeArea(data.safeArea);
        if (isOpen) layout();
        break;
    }
  });

  // ===========================================================================
  // Start
  // ===========================================================================

  showMode(mode, false);
  render(true);
  post({ action: 'ready' });

  // Opened on its own (not in the app): show the sheet, and bring it back after it closes.
  if (!isEmbedded) {
    open({ data: FALLBACK_HEX, title: 'Color' });
    document.addEventListener('click', (e) => {
      if (!isOpen && !layer.contains(e.target)) open({ data: current().hex, title: 'Color' });
    });
  }
})();
