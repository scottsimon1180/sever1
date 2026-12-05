/* The keyboard as it is drawn: the ground, the keys, the pop-up over a
 * pressed key and the tray a held one opens.
 *
 * What is Apple's and what is not. UIKit drew the keyboard in code and
 * cached what it drew; ImportIOS6Assets.py takes the ground and every cap
 * out of that cache (images/keyboard/), in the two looks it had -- the
 * blue-grey keyboard every app and Spotlight got, and the translucent black
 * one raised over an alert that asked for a password. The letters on the
 * caps are set here as type, in the device's
 * own Helvetica Bold, fitted to the cache's pixels (tests/keyboard-pixel.py),
 * so they stay sharp on a screen denser than the iPod's. The pop-up and the
 * tray were never cached: they are drawn, to the owner's two captures of a
 * held key and Apple's pictures in the iPhone User Guide.
 *
 * Everything is in the keyboard's own points, 320 across and 216 down, and
 * drawn at `--kb-s`, the screen's width over 320: the caps by `--u`, a point
 * in pixels, and the type and pop-ups in SVG whose viewBox is those points.
 */

import { HEIGHT, WIDTH } from './layouts.js';

const NS = 'http://www.w3.org/2000/svg';
const ART = new URL('../../images/keyboard/', import.meta.url).href;

/* How far above the keyboard a pop-up reaches: a top-row key's stands 63pt
   over its key, which is 12pt down. The pop-ups' SVG starts this far up. */
const HEADROOM = 60;

/* ------------------------------------------------------------------ type
 *
 * A key's letter is 22.5pt, its baseline 27pt below the cap's top, black
 * with a line of white a point under it. A word on a dark key is white
 * under a point of shade; on the space bar, slate over white. UIKit drew
 * the words on the page keys squeezed sideways, to 0.89 of their width,
 * and the return key's to 0.955; why is its own business. By the kind of
 * key, in points from the cap's top:
 */
const TYPE = {
  letter: { size: 22.5, baseline: 27 },
  word: { size: 18, baseline: 25.5, squeeze: 0.89 },      // .?123  ABC  @123
  small: { size: 16.5, baseline: 25.5 },                  // #+=  123, in shift's place
  action: { size: 16.5, baseline: 25.5, squeeze: 0.955 }, // return  Search  Go ...
  space: { size: 16, baseline: 25 },
  domain: { size: 18, baseline: 25.5, squeeze: 0.89 },    // .com
  pop: { size: 45, baseline: -17.5 },        // the letter in a pop-up, from the key's top
};

/* And then each one as UIKit set it.
 *
 * UIKit did not set every key alike. It centred a letter and put it down on
 * a whole pixel of the iPod's screen by its own arithmetic, so the letters
 * in the cache stand anywhere from 0.7pt left of centre (K) to 0.45pt right
 * (E, W). It raised the brackets and the colon a point and a half. It drew a
 * full stop a third larger than the letters. It squeezed the words on some
 * keys sideways -- `.?123` and `ABC` to 0.89 of their width -- and not
 * others. No rule tried gives all of it, so each label is set down as it was
 * found: tests/keyboard-pixel.py lays this keyboard on UIKit's own cached
 * pixels and measures what is between them.
 *
 *   s  its size, where it is not its kind's      q  its squeeze, sideways
 *   x  how far right of centre it stands         y  how far below its baseline
 *
 * A character the cache has no key for -- most of the `#+=` page -- is set
 * like its nearest relation, or left centred.
 */
/* FIT:BEGIN */
const FIT = {
  Q: { x: -0.7, y: -0.2 }, W: { x: 0.55 }, E: { x: 0.4 }, R: { x: -0.1 }, T: { x: -0.25 },
  Y: { x: 0.15 }, U: { x: -0.1 }, O: { x: -0.6 }, P: { x: -0.2 }, A: { x: -0.1 }, S: { x: 0.4 },
  D: { x: -0.15 }, F: { x: -0.4 }, G: { x: -0.35, y: -0.1 }, H: { x: -0.05 }, J: { x: -0.05 },
  K: { x: -0.65 }, L: { x: -0.4 }, Z: { x: -0.3 }, X: { x: 0.25 }, C: { x: -0.05, y: 0.2 },
  V: { x: 0.1 }, N: { x: -0.4 }, M: { x: -0.1 }, '2': { x: 0.1, y: -0.5 }, '.?123': { x: -0.5 },
  space: { x: -0.45, y: -0.5 }, Search: { x: -0.6, y: -0.1 }, '1': { x: -0.1, y: -0.5 },
  '3': { x: 0.1, y: -0.3 }, '4': { x: 0.5 }, '5': { x: 0.1 }, '6': { y: 0.2 },
  '7': { x: 0.1, y: -0.5 }, '8': { x: 0.1 }, '9': { x: 0.05, y: 0.2 }, '0': { y: 0.2 },
  '-': { q: 1.58, y: -0.3 }, '/': { x: 0.15, y: 0.5 }, ':': { x: -0.7, y: -1.5 },
  ';': { x: -0.75, y: -1.7 }, '(': { x: -0.55, y: -1.8 }, ')': { x: 0.35, y: -1.8 },
  $: { x: 0.6, y: 0.2 }, '&': { x: -0.3 }, '@': { x: 0.25 }, '”': { x: 0.45, y: -0.2 },
  '.': { s: 29, x: -0.75, y: 0.05 }, '?': { x: -0.4 }, '!': { x: -0.35 }, '’': { x: -0.5, y: -0.2 },
  '#+=': { s: 15, x: -0.3, y: -1.5 }, ABC: { x: 0.4 }, Join: { x: 0.45 }, '%': { x: 0.3, y: 0.2 },
  '=': { x: -0.1, y: -2.1 }, '[': { x: -1.6, y: -2.2 }, ']': { y: -2.2 }, _: { x: -0.5, y: -0.8 },
  '+': { x: 0.1, y: -1.3 }, Go: { x: -0.2, y: -0.1 }, '*': { s: 30, x: 0.35, y: 4 },
  '#': { x: -0.4 }, '^': { x: -0.15, y: -1.7 }, '~': { x: -0.15, y: -1.4 },
  '123': { q: 0.9, x: -0.15, y: -0.4 }, '.com': { y: -0.4 }, '•': { s: 36, y: 4.8 },
};
/* FIT:END */

/* How a label is set: its kind's size and baseline, and what was fitted. */
function setting(label, role) {
  const kind = TYPE[role];
  const fit = FIT[label] || {};
  return {
    size: fit.s || kind.size,
    baseline: kind.baseline + (fit.y || 0),
    squeeze: fit.q || kind.squeeze || 1,
    shift: fit.x || 0,
  };
}

/* Shift's arrow, in points from its key's top left corner: traced off the
   lit key in the cache, for the one key the cache has not got -- caps lock. */
const ARROW = 'M18,11.2 L27.4,19.7 Q28,22.6 25.4,22.6 L22,22.6 L22,27 Q22,27.6 21.4,27.6 ' +
  'L14.6,27.6 Q14,27.6 14,27 L14,22.6 L10.6,22.6 Q8,22.6 8.6,19.7 Z';

/* ------------------------------------------------------------------ caps
 *
 * Each picture is a cap in a box with room for its shadow, at 2px a point.
 * A letter's (key-1..3, one a row: UIKit shaded a cap by where it stands) is
 * cut a whole pitch wide, the cap 3pt in and 1pt down; the rest are as the
 * cache held them, the cap 2pt in and 1pt down.
 */
const BOX = {
  letter: { inset: 3, top: 1, width: 6, height: 44 },
  other: { inset: 2, top: 1, width: 4, height: 42 },
};

const FILES = (look) => {
  const s = look === 'alert' ? '-alert' : '';
  return {
    ground: `ground${s}.png`,
    1: `key-1${s}.png`,
    2: `key-2${s}.png`,
    3: `key-3${s}.png`,
    space: `space${s}.png`,
    dark3: `dark-3${s}.png`,
    dark4: `dark-4${s}.png`,
    blue: `blue-4${s}.png`,
    shift: `shift${s}.png`,
    /* The cache has shift lit in the one look only. */
    shiftOn: 'shift-on.png',
    delete: `delete${s}.png`,
  };
};

const images = new Map();   // file -> HTMLImageElement, once decoded
const faces = new Map();    // file@width -> data URL

function load(file) {
  if (images.has(file)) return Promise.resolve(images.get(file));
  return new Promise((resolve) => {
    const image = new Image();
    const done = () => {
      images.set(file, image);
      resolve(image);
    };
    image.onload = done;
    image.onerror = done;
    image.src = ART + file;
    /* Asked to decode now rather than at its first paint -- but not waited
       on: a tab nobody is looking at decodes nothing. */
    if (image.decode) image.decode().catch(() => {});
  });
}

/* Every picture both looks use, and the keys' face, in hand before the
   keyboard first shows -- or after a second, whichever comes first: a
   keyboard a cap short is better than none. */
export function loadArt() {
  const files = new Set([...Object.values(FILES('default')), ...Object.values(FILES('alert'))]);
  const type = document.fonts && document.fonts.load
    ? document.fonts.load(`700 20px ${FACE}`).catch(() => {})
    : Promise.resolve();
  return Promise.race([
    Promise.all([type, ...[...files].map(load)]),
    new Promise((resolve) => window.setTimeout(resolve, 1000)),
  ]);
}

/* How wide a word is, by its advances, at a size: measured with the face
 * itself. Null if the face has not arrived, and the caller then centres the
 * word and lets the browser measure it.
 */
const FACE = '"iOS6 Keyboard"';
let ruler = null;
const advances = new Map();

function widthOf(label, size) {
  const id = `${size}/${label}`;
  if (!advances.has(id)) {
    if (!document.fonts || !document.fonts.check(`700 20px ${FACE}`)) return null;
    if (!ruler) ruler = document.createElement('canvas').getContext('2d');
    /* Measured large: a canvas rounds what it measures. */
    ruler.font = `700 ${size * 8}px ${FACE}`;
    advances.set(id, ruler.measureText(label).width / 8);
  }
  return advances.get(id);
}

/* A cap at another width than its picture's: the two ends as they are and
   the middle, which is one colour a row, drawn out or closed up between
   them. Laid up whole on a canvas, as js/press.js does a stretched face --
   slices that meet on a fraction of a pixel show a seam. `px` is the width
   wanted, in the picture's own pixels. */
function face(file, px) {
  const image = images.get(file);
  const url = ART + file;
  if (!image || !image.naturalWidth || image.naturalWidth === px) return url;
  const id = `${file}@${px}`;
  if (faces.has(id)) return faces.get(id);
  let out = url;
  try {
    const { naturalWidth: w, naturalHeight: h } = image;
    const end = Math.floor(Math.min(w, px) / 2);
    const canvas = document.createElement('canvas');
    canvas.width = px;
    canvas.height = h;
    const pen = canvas.getContext('2d');
    pen.drawImage(image, 0, 0, end, h, 0, 0, end, h);
    pen.drawImage(image, w - end, 0, end, h, px - end, 0, end, h);
    if (px > 2 * end) pen.drawImage(image, Math.floor(w / 2), 0, 1, h, end, 0, px - 2 * end, h);
    out = canvas.toDataURL('image/png');
  } catch {
    out = url;
  }
  faces.set(id, out);
  return out;
}

/* A pop-up's shadow.
 *
 * Read off the owner's capture of the dollar's tray, the dark under its
 * foot falls off as a blurred edge does: black at 92%, 3.5pt down, blurred
 * by 3.2pt -- 79% right under the foot, half at 3pt, gone by 9, and under
 * half as strong at the sides. A filter would draw that, and would draw it
 * again at every key; so it is drawn once for each shape of outline, on a
 * canvas, and laid under the pop-up as a picture. `box` is the outline's
 * bounds.
 *
 * A shape, not a place: the picture is of the outline in its own box, and
 * most keys' pop-ups are one outline moved along -- three shapes for the
 * twenty-six letters, the first and last of the top row having theirs
 * stopped at the screen's edge. `shape` names it; drawn for each key
 * instead, the first touch of every key waited on a canvas of its own.
 */
const SHADOW = { alpha: 0.92, drop: 3.5, blur: 3.2, room: 14, density: 2 };
const shadows = new Map();   // shape -> { w, h, href }

function shadowOf(d, box, shape) {
  const { alpha, drop, blur, room, density } = SHADOW;
  const place = (drawn) => ({ ...drawn, x: box.x - room, y: box.y - room });
  if (shadows.has(shape)) return place(shadows.get(shape));
  const out = { w: box.w + 2 * room, h: box.h + 2 * room, href: '' };
  try {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(out.w * density);
    canvas.height = Math.ceil(out.h * density);
    const pen = canvas.getContext('2d');
    /* Only the shadow is wanted: the shape is drawn far off the canvas and
       its shadow thrown back onto it. A canvas's blur is twice a
       Gaussian's deviation. */
    const far = 4000;
    pen.shadowColor = `rgba(0, 0, 0, ${alpha})`;
    pen.shadowBlur = blur * 2 * density;
    pen.shadowOffsetX = far * density;
    pen.shadowOffsetY = drop * density;
    pen.scale(density, density);
    pen.translate(room - box.x - far, room - box.y);
    pen.fill(new Path2D(d));
    out.href = canvas.toDataURL('image/png');
  } catch {
    out.href = '';
  }
  shadows.set(shape, out);
  return place(out);
}

const el = (name, attrs = {}, text = null) => {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text !== null) node.textContent = text;
  return node;
};

const round = (n) => Math.round(n * 100) / 100;

/* -------------------------------------------------------- the pop-up's shape
 *
 * A head over the key and a neck down onto it, one outline. The head is 14pt
 * wider than what it holds on each side and its top is 63pt above the key's;
 * its foot is 9.5pt above the key's top; the neck is the key and 3pt each
 * side, down to 2pt under it. A lone letter's head is narrow enough that
 * each side runs into the neck in one long easy bend, from just under the
 * foot's height to 23pt below it -- read off Apple's picture of one in the
 * iPhone User Guide. A tray's runs on past the neck, flat-footed, and turns
 * down into it through a wide hollow, 30pt across and those same 23 deep:
 * read off the owner's capture of the dollar's tray.
 * Against a screen edge the head stops at the edge and the neck drops
 * straight from it.
 */
const POP = {
  pad: 14,          // head beyond its contents, each side
  rise: 63,         // head's top above the key's top
  foot: 9.5,        // head's foot above the key's top
  neck: 3,          // neck beyond the key, each side
  drop: 2,          // neck's end below the key's foot
  corner: 9,        // the head's corners
  toe: 6,           // the neck's corners
  hollow: [30, 23], // the bend from a tray's foot into its neck
  bend: [2.5, 23],  // a lone pop-up's: how far below the foot it starts, and ends
};

/* The box a pop-up's outline fills. */
const popBox = (key, left, right) => {
  const x = Math.min(left, key.x - POP.neck);
  const far = Math.max(right, key.x + key.w + POP.neck);
  return { x, y: key.y - POP.rise, w: far - x, h: POP.rise + key.h + POP.drop };
};

/* An outline's shape, wherever it stands: its key's size, and how far its
   head reaches to each side of the key. */
const shapeOf = (key, left, right) => `${key.w}x${key.h}/${round(left - key.x)}/${round(right - key.x)}`;

export function popOutline(key, left, right) {
  const top = key.y - POP.rise;
  const foot = key.y - POP.foot;
  const end = key.y + key.h + POP.drop;
  const n0 = key.x - POP.neck;
  const n1 = key.x + key.w + POP.neck;
  const h0 = Math.min(left, n0);
  const h1 = Math.max(right, n1);
  const c = POP.corner;
  const t = POP.toe;
  const [hx, hy] = POP.hollow;
  const [from, to] = POP.bend;
  const p = [];

  p.push(`M${round(h0 + c)},${round(top)}`, `L${round(h1 - c)},${round(top)}`,
    `A${c},${c} 0 0 1 ${round(h1)},${round(top + c)}`);

  /* Down the right side and into the neck. */
  const over1 = h1 - n1;
  if (over1 < 0.5) {
    p.push(`L${round(n1)},${round(end - t)}`);
  } else if (over1 >= c + 8) {
    const rx = Math.min(hx, over1 - c);
    const ry = hy * (rx / hx);
    p.push(`L${round(h1)},${round(foot - c)}`, `A${c},${c} 0 0 1 ${round(h1 - c)},${round(foot)}`,
      `L${round(n1 + rx)},${round(foot)}`, `A${round(rx)},${round(ry)} 0 0 0 ${round(n1)},${round(foot + ry)}`,
      `L${round(n1)},${round(end - t)}`);
  } else {
    p.push(`L${round(h1)},${round(foot + from)}`,
      `C${round(h1)},${round(foot + from + 5)} ${round(n1)},${round(foot + to - 7.5)} ${round(n1)},${round(foot + to)}`,
      `L${round(n1)},${round(end - t)}`);
  }
  p.push(`A${t},${t} 0 0 1 ${round(n1 - t)},${round(end)}`, `L${round(n0 + t)},${round(end)}`,
    `A${t},${t} 0 0 1 ${round(n0)},${round(end - t)}`);

  /* Up the left side from the neck. */
  const over0 = n0 - h0;
  if (over0 < 0.5) {
    p.push(`L${round(h0)},${round(top + c)}`);
  } else if (over0 >= c + 8) {
    const rx = Math.min(hx, over0 - c);
    const ry = hy * (rx / hx);
    p.push(`L${round(n0)},${round(foot + ry)}`, `A${round(rx)},${round(ry)} 0 0 0 ${round(n0 - rx)},${round(foot)}`,
      `L${round(h0 + c)},${round(foot)}`, `A${c},${c} 0 0 1 ${round(h0)},${round(foot - c)}`,
      `L${round(h0)},${round(top + c)}`);
  } else {
    p.push(`L${round(n0)},${round(foot + to)}`,
      `C${round(n0)},${round(foot + to - 7.5)} ${round(h0)},${round(foot + from + 5)} ${round(h0)},${round(foot + from)}`,
      `L${round(h0)},${round(top + c)}`);
  }
  p.push(`A${c},${c} 0 0 1 ${round(h0 + c)},${round(top)}`, 'Z');
  return p.join(' ');
}

/* Where a held key's alternates stand: cells the key's own size, a letter's
   pitch apart, the one at `at` over the key -- and the whole row slid back
   on screen if it would run off, as the dollar's does. */
export function trayCells(key, tray) {
  const pitch = key.w + 6;
  let first = key.x - tray.at * pitch;
  const last = first + (tray.chars.length - 1) * pitch + key.w;
  if (first < 3) first = 3;
  else if (last > WIDTH - 3) first -= last - (WIDTH - 3);
  return tray.chars.map((char, i) => ({ char, x: first + i * pitch, y: key.y - 56, w: key.w, h: 38 }));
}

export class KeyboardView {
  constructor(root) {
    this.root = root;
    this.look = 'default';
    this.keys = [];
    this.caps = new Map();      // key id -> its cap
    this.legends = new Map();   // key id -> its type
    this.pressed = new Set();
    this.pop = null;            // { key, tray, cells, chosen, nodes }

    root.innerHTML =
      '<div class="kb__ground"></div>' +
      '<div class="kb__caps"></div>' +
      `<svg class="kb__type" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true"></svg>` +
      `<svg class="kb__pops" viewBox="0 ${-HEADROOM} ${WIDTH} ${HEIGHT + HEADROOM}" preserveAspectRatio="none" aria-hidden="true">` +
        '<defs>' +
          /* The pop-up's own light, top to toe: read off the dollar's tray
             a point at a time. In the keyboard's points, so one gradient
             serves a pop-up wherever it stands. */
          '<linearGradient id="kb-pop-fill" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="104">' +
            '<stop offset="0" stop-color="#f3f4f5"/><stop offset="0.05" stop-color="#f0f0f1"/>' +
            '<stop offset="0.16" stop-color="#e8e8e9"/><stop offset="0.26" stop-color="#dedede"/>' +
            '<stop offset="0.36" stop-color="#d2d2d3"/><stop offset="0.45" stop-color="#c6c6c7"/>' +
            '<stop offset="0.51" stop-color="#c0c0c1"/><stop offset="0.59" stop-color="#bcbcbd"/>' +
            '<stop offset="0.71" stop-color="#c5c5c7"/><stop offset="0.84" stop-color="#d0d1d3"/>' +
            '<stop offset="1" stop-color="#dadbdd"/>' +
          '</linearGradient>' +
        '</defs>' +
        '<g class="kb__pop-layer"></g>' +
      '</svg>';
    this.capsEl = root.querySelector('.kb__caps');
    this.typeEl = root.querySelector('.kb__type');
    this.popLayer = root.querySelector('.kb__pop-layer');
    this.gradient = root.querySelector('#kb-pop-fill');
  }

  /* A point of the page as a point of the keyboard. */
  locate(clientX, clientY) {
    const box = this.root.getBoundingClientRect();
    const scale = box.width / WIDTH || 1;
    return { x: (clientX - box.left) / scale, y: (clientY - box.top) / scale };
  }

  /* ----------------------------------------------------------- the keys */

  /* Draw a page: its keys, in a look, with shift and the return key as
     they stand.
       state: { look, shift: 'off'|'on'|'locked', enter: { label, blue, enabled } } */
  render(keys, state) {
    this.clearPop();
    this.keys = keys;
    this.state = state;
    this.look = state.look === 'alert' ? 'alert' : 'default';
    this.files = FILES(this.look);
    this.root.classList.toggle('kb--alert', this.look === 'alert');
    this.root.querySelector('.kb__ground').style.backgroundImage = `url("${ART + this.files.ground}")`;

    this.caps.clear();
    this.legends.clear();
    const caps = document.createDocumentFragment();
    const type = document.createDocumentFragment();
    for (const key of keys) {
      const cap = document.createElement('div');
      cap.className = 'kb-cap';
      cap.dataset.key = key.id;
      this.caps.set(key.id, cap);
      caps.appendChild(cap);
      const legend = el('g', { class: 'kb-type' });
      this.legends.set(key.id, legend);
      type.appendChild(legend);
      this.dress(key);
    }
    this.capsEl.replaceChildren(caps);
    this.typeEl.replaceChildren(type);
    for (const id of this.pressed) {
      if (!this.caps.has(id)) this.pressed.delete(id);
    }
  }

  /* Shift, or the return key, changed: only those are drawn again. */
  update(state) {
    this.state = state;
    for (const key of this.keys) {
      if (key.kind === 'shift' || key.kind === 'return') this.dress(key);
    }
  }

  /* How a key looks just now: which cap, at what size, and its type. */
  dress(key) {
    const cap = this.caps.get(key.id);
    const legend = this.legends.get(key.id);
    if (!cap) return;
    const down = this.pressed.has(key.id);
    const { files, state } = this;
    let file;
    let box = BOX.other;
    let ink = 'white';
    let role = 'word';
    let label = key.label || '';
    let dimmed = false;
    let locked = false;

    if (key.kind === 'char') {
      ink = 'black';
      if (key.row === 4) {
        /* The URL keyboard's `.` `/` `.com`: caps like the space bar's,
           which raise no pop-up and so, held, go dark as it does -- or a
           finger on one would see nothing. A judgement, like its. */
        file = down ? files.dark4 : files.space;
        if (down) ink = 'white';
        role = key.char.length > 1 ? 'domain' : 'letter';
      } else {
        file = files[key.row];
        box = BOX.letter;
        role = 'letter';
      }
    } else if (key.kind === 'space') {
      /* Held, the space bar is a dark key. That, and every held look
         below, is a judgement: the cache has no key held down. */
      file = down ? files.dark4 : files.space;
      ink = down ? 'white' : 'slate';
      role = 'space';
    } else if (key.kind === 'shift') {
      label = '';
      /* Locked, it is a blue key with the arrow in white: not in the
         cache, so the cap is the blue return key's and the arrow drawn. */
      locked = state.shift === 'locked';
      const lit = down || state.shift !== 'off';
      file = locked ? files.blue : (lit ? files.shiftOn : files.shift);
    } else if (key.kind === 'delete') {
      label = '';
      file = files.delete;
      cap.classList.toggle('kb-cap--lit', down);
    } else if (key.kind === 'page') {
      if (key.row === 3) {
        file = down ? files[3] : files.dark3;
        role = 'small';
        if (down) box = BOX.letter;
      } else {
        file = down ? files.space : files.dark4;
      }
      if (down) ink = 'black';
    } else if (key.kind === 'return') {
      const enter = state.enter || {};
      label = enter.label || '';
      role = 'action';
      dimmed = enter.enabled === false;
      const blue = enter.blue && !dimmed;
      file = blue ? files.blue : (down && !dimmed ? files.space : files.dark4);
      if (down && !blue && !dimmed) ink = 'black';
      cap.classList.toggle('kb-cap--lit', down && blue);
      ink = dimmed ? 'dim' : (blue ? 'onblue' : ink);
    }

    cap.style.setProperty('--x', key.x - box.inset);
    cap.style.setProperty('--y', key.y - box.top);
    cap.style.setProperty('--w', key.w + box.width);
    cap.style.setProperty('--h', box.height);
    const picture = `url("${face(file, (key.w + box.width) * 2)}")`;
    cap.style.backgroundImage = picture;
    cap.style.setProperty('--face', picture);
    cap.classList.toggle('is-pressed', down);

    legend.setAttribute('class', `kb-type kb-type--${locked ? 'onblue' : ink}`);
    if (locked) {
      const at = `translate(${key.x} ${key.y})`;
      legend.replaceChildren(
        el('path', { class: 'kb-type__shade', d: ARROW, transform: `translate(${key.x} ${key.y - 1})` }),
        el('path', { class: 'kb-type__ink', d: ARROW, transform: at }),
      );
      return;
    }
    if (!label) {
      legend.replaceChildren();
      return;
    }
    /* A light key's letter stands over a point of white; a dark key's
       under a point of shade. */
    const shade = ink === 'black' || ink === 'slate' ? 1 : -1;
    legend.replaceChildren(...this.word(label, role, key.x + key.w / 2, key.y, shade, 'kb-type'));
  }

  /* A word and its shade: two lines of type, the shade `shade` points
     under (or, negative, over) the ink. `centre` is where its key's middle
     is and `top` its cap's top; the rest is how the label is set. Each is
     placed by a transform, the squeeze among its terms. */
  word(label, role, centre, top, shade, name) {
    const { size, baseline, squeeze, shift } = setting(label, role);
    const width = widthOf(label, size);
    const y = top + baseline;
    const line = (dy, part) => {
      const x = width === null ? centre + shift : centre + shift - (width * squeeze) / 2;
      return el('text', {
        class: `${name}__${part}`,
        'font-size': size,
        /* As an attribute: a stylesheet's `text-anchor` would outrank it. */
        'text-anchor': width === null ? 'middle' : 'start',
        transform: `translate(${round(x)} ${round(y + dy)})${squeeze === 1 ? '' : ` scale(${squeeze} 1)`}`,
      }, label);
    };
    return [line(shade, 'shade'), line(0, 'ink')];
  }

  /* ------------------------------------------------------------ presses */

  /* A finger is on a key. A character key raises its pop-up, with the
     letter as it would be typed; any other only changes face. */
  press(key, shown = null) {
    if (key.kind === 'char' && key.row !== 4) {
      this.showPop(key, shown === null ? key.label : shown);
      return;
    }
    this.pressed.add(key.id);
    this.dress(key);
  }

  release(key) {
    if (this.pop && this.pop.key.id === key.id) this.clearPop();
    if (this.pressed.delete(key.id)) this.dress(key);
  }

  /* Whether a key is showing a press: its pop-up, or its held face. */
  isPressed(key) {
    return this.pressed.has(key.id) || Boolean(this.pop && this.pop.key.id === key.id);
  }

  releaseAll() {
    this.clearPop();
    const down = [...this.pressed];
    this.pressed.clear();
    for (const id of down) {
      const key = this.keys.find((other) => other.id === id);
      if (key) this.dress(key);
    }
  }

  /* ------------------------------------------------------------ pop-ups */

  clearPop() {
    if (!this.pop) return;
    this.popLayer.replaceChildren();
    this.pop = null;
  }

  /* The gradient runs from the pop-up's top, wherever that is. */
  aim(key) {
    this.gradient.setAttribute('y1', round(key.y - POP.rise));
    this.gradient.setAttribute('y2', round(key.y - POP.rise + 104));
  }

  /* A pop-up's outline on its shadow. */
  body(group, key, left, right) {
    const d = popOutline(key, left, right);
    const shadow = shadowOf(d, popBox(key, left, right), shapeOf(key, left, right));
    if (shadow.href) {
      group.appendChild(el('image', {
        class: 'kb-pop__shadow', href: shadow.href, x: round(shadow.x), y: round(shadow.y),
        width: round(shadow.w), height: round(shadow.h), preserveAspectRatio: 'none',
      }));
    }
    group.appendChild(el('path', { class: 'kb-pop__body', d }));
  }

  /* Where a lone pop-up's head stands: 54pt across, centred on the key --
     or stopped at the screen's edge, where the key is the first or last of
     its row. */
  head(key) {
    const width = key.w + 2 * POP.pad;
    const left = Math.max(0, Math.min(WIDTH - width, key.x - POP.pad));
    return [left, left + width];
  }

  showPop(key, label) {
    this.clearPop();
    this.aim(key);
    const [left, right] = this.head(key);
    const group = el('g', { class: 'kb-pop' });
    this.body(group, key, left, right);
    group.append(...this.word(label, 'pop', (left + right) / 2, key.y, 1, 'kb-pop'));
    this.popLayer.replaceChildren(group);
    this.pop = { key, tray: null, cells: [], chosen: -1 };
  }

  /* Have the shadow of every pop-up these keys can raise drawn before a
     finger asks for one: a handful of shapes, each a canvas, which the
     first key touched would otherwise wait on. */
  warm(keys) {
    for (const key of keys) {
      if (key.kind !== 'char' || key.row === 4) continue;
      const [left, right] = this.head(key);
      const shape = shapeOf(key, left, right);
      if (!shadows.has(shape)) shadowOf(popOutline(key, left, right), popBox(key, left, right), shape);
    }
  }

  /* A held key opens its tray: the alternates in cells, the key's own
     chosen if it is among them. Returns the cells, for the touch to choose
     among. */
  showTray(key, tray) {
    this.clearPop();
    this.aim(key);
    const cells = trayCells(key, tray);
    const left = cells[0].x - POP.pad;
    const right = cells[cells.length - 1].x + key.w + POP.pad;
    const group = el('g', { class: 'kb-pop kb-pop--tray' });
    this.body(group, key, left, right);
    const nodes = cells.map((cell) => {
      const g = el('g', { class: 'kb-cell' });
      const box = BOX.letter;
      g.append(
        el('image', {
          class: 'kb-cell__cap',
          href: face(this.files[Math.min(3, key.row)], (cell.w + box.width) * 2),
          x: round(cell.x - box.inset), y: round(cell.y - box.top),
          width: cell.w + box.width, height: box.height, preserveAspectRatio: 'none',
        }),
        el('image', {
          class: 'kb-cell__cap kb-cell__cap--chosen',
          href: face(this.files.blue, (cell.w + BOX.other.width) * 2),
          x: round(cell.x - BOX.other.inset), y: round(cell.y - BOX.other.top),
          width: cell.w + BOX.other.width, height: BOX.other.height, preserveAspectRatio: 'none',
        }),
        ...this.word(cell.char, 'letter', cell.x + cell.w / 2, cell.y, 1, 'kb-cell'),
      );
      group.appendChild(g);
      return g;
    });
    this.popLayer.replaceChildren(group);
    this.pop = { key, tray, cells, chosen: -1, nodes };
    this.choose(tray.chosen ? tray.at : -1);
    return cells;
  }

  /* Light one of the tray's cells, or none. */
  choose(index) {
    const { pop } = this;
    if (!pop || !pop.nodes || pop.chosen === index) return;
    pop.nodes.forEach((node, i) => node.classList.toggle('is-chosen', i === index));
    pop.chosen = index;
  }
}
