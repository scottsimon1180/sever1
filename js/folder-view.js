/* An open folder.
 *
 * iOS 6 opens a folder by parting the Home screen just below the folder's
 * row. Everything under the split -- wallpaper, icons, page dots, dock --
 * slides down, and when that leaves too little room everything above slides
 * up as well, uncovering linen with a notch pointing back at the folder. A
 * folder in the dock opens upward instead, its notch pointing down.
 *
 * The icons are shifted where they stand; nothing is copied except the
 * wallpaper, which cannot be in two places at once and so is cloned into two
 * clipped halves that travel with them. The linen does not move at all: it is
 * clipped to the gap between the halves, so opening is a reveal, and the gap
 * is one polygon whose points are the two edges and the notch.
 *
 * Newsstand opens the same way, because in iOS 6 it is a folder: the same
 * parting, the same notch, onto a bookcase instead of linen. It is not in
 * the store's folders -- it holds no apps -- so everything here that reads a
 * folder's name or apps asks `this.isShelf` first. js/newsstand.js builds
 * what shows in the gap.
 */

import { NEWSSTAND, SHELF_EDGES, SHELF_FOOT, SHELF_HEIGHT, createShelf } from './newsstand.js';

/* iOS 6's own sizes; each is multiplied by the Home screen's scale. */
const NOTCH_W = 24;     /* Apple's notch: 24pt wide, 12pt deep */
const NOTCH_H = 12;
const TITLE_TOP = 10;   /* the name sits this far below the linen's top edge */
const ICONS_TOP = 50;   /* the first row of apps, this far */
/* The edge shadows' strips: FolderShadowTop is 26pt, FolderShadowBottom
   27pt. A dock folder's lower edge hangs its notch piece 25.5pt above the
   linen's foot and its strips a point and a half above that. */
const LINEN_EDGES = { top: 26, bottom: 27, dockLift: 25.5, dockStrip: -1.5 };
const DURATION = 320;   /* keep in step with --folder-dur */

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const polygon = (points) => `polygon(${points.map(([x, y]) => `${x}px ${y}px`).join(', ')})`;

const strip = (edge, left, width, top, height) =>
  `<i class="folder__strip folder__strip--${edge}" style="left:${left}px;width:${Math.max(0, width)}px;top:${top}px;height:${height}px"></i>`;

export class FolderView {
  constructor(refs, springboard, paging) {
    this.refs = refs;
    this.springboard = springboard;
    this.paging = paging;
    /* The folder on screen, open or still closing. */
    this.folderId = null;
    this.isOpen = false;
    this.geom = null;
    this.halves = null;
    this.pending = null;
    this.closeTimer = 0;
    this.moveTimer = 0;
    /* Newsstand's bookcase, and whether it is what is open. */
    this.shelf = null;
    this.isShelf = false;
    this.shelfWait = false;
    /* How far the Home screen has been slid up to keep the name field
       clear of the keyboard. */
    this.risen = 0;
    this.wire();
    /* The case is built, and every picture on it decoded, once the Home
       screen has settled -- so the first opening has nothing to wait for
       and nothing to draw but what it shows. */
    window.setTimeout(() => this.ensureShelf(), 1200);
  }

  ensureShelf() {
    if (this.shelf) return this.shelf;
    const sb = this.springboard;
    this.shelf = createShelf(() => sb.metrics);
    this.refs.folder.querySelector('.folder__linen').after(this.shelf.el);
    return this.shelf;
  }

  /* Geometry ----------------------------------------------------------- */

  /* Everything about how this folder opens, in SpringBoard coordinates.
     A folder on the pages is read from where it is drawn, not from its index,
     because the Home screen may have changed underneath a folder that is
     held open (an icon dragged in has left a gap that has not closed yet). */
  measure(fid) {
    const sb = this.springboard;
    const m = sb.metrics;
    const refs = this.refs;
    const el = sb.elements.get(fid);
    const k = m.scale;
    const notchW = NOTCH_W * k;
    const notchH = NOTCH_H * k;
    const shelf = fid === NEWSSTAND;
    const rows = shelf ? 0 : Math.max(1, Math.ceil(sb.folder(fid).apps.length / m.cols));
    const H = shelf ? SHELF_HEIGHT * k : ICONS_TOP * k + rows * m.cellH;
    const W = m.pageW;
    const inDock = el.parentNode === refs.dockIcons;

    let nx;
    let split;
    let up;
    if (inDock) {
      const box = el.getBoundingClientRect();
      const origin = refs.springboard.getBoundingClientRect();
      nx = box.left - origin.left + box.width / 2;
      split = m.pageH - m.dockH - m.dotsH;
      up = H;
    } else {
      const x = parseFloat(el.style.getPropertyValue('--x')) || 0;
      const y = parseFloat(el.style.getPropertyValue('--y')) || 0;
      nx = x - (this.paging.index - 1) * W + m.cellW / 2;
      split = y + m.cellH;
      /* A folder takes all the room under its row before the rows above
         give any. Newsstand leaves the foot of the screen in sight -- on
         the capture, opened from the bottom row of a 3.5" screen, the
         case stops 52pt short of the bottom edge with the dock's icons
         showing under it, and the rows above have risen the rest. */
      const room = Math.max(0, m.pageH - split - (shelf ? SHELF_FOOT * k : 0));
      up = Math.max(0, H - room);
    }
    const down = H - up;

    /* The panel runs from the notch's tip to the far edge; the linen proper
       is lt..lb inside it, and `at` is the split line. */
    const top = inDock ? split - H : split - up - notchH;
    const lt = inDock ? 0 : notchH;
    const lb = lt + H;
    const at = split - top;
    /* The notch stands on whole pixels. Its shadow is three pieces -- a
       strip, Apple's notch, a strip -- and translucent pieces that meet on
       a fraction of a pixel leave a line between them: faint on linen, a
       bright scratch on Newsstand's wood. */
    const L = Math.round(nx - notchW / 2);
    const R = L + Math.round(notchW);
    nx = (L + R) / 2;

    const open = inDock
      ? [[0, lt], [W, lt], [W, lb], [R, lb], [nx, lb + notchH], [L, lb], [0, lb]]
      : [[0, lt], [L, lt], [nx, 0], [R, lt], [W, lt], [W, lb], [0, lb]];
    const closed = open.map(([x]) => [x, at]);

    const edges = shelf ? SHELF_EDGES : LINEN_EDGES;
    return { fid, shelf, edges, inDock, k, notchH, rows, W, H, nx, L, R, split, up, down, top, lt, lb, at, open, closed };
  }

  build(g) {
    const refs = this.refs;
    refs.folder.style.top = `${g.top}px`;
    const k = g.k;
    const edgeTop = g.edges.top * k;
    const edgeBottom = g.edges.bottom * k;
    refs.folder.style.height = `${g.H + g.notchH}px`;
    /* Where the linen, or the wood, starts in the panel. */
    refs.folder.style.setProperty('--lt', `${g.lt}px`);
    refs.folderTitle.style.top = `${g.lt + TITLE_TOP * k}px`;
    refs.folderIcons.style.top = `${g.lt + ICONS_TOP * k}px`;

    /* Each half casts a shadow onto the linen; the half with the notch casts
       it around the notch too. The notch pieces are Apple's, and their flat
       part lines up with the plain strips either side. */
    if (g.inDock) {
      refs.folderEdgeTop.style.top = `${g.lt}px`;
      refs.folderEdgeTop.innerHTML = strip('top', 0, g.W, 0, edgeTop);
      refs.folderEdgeBottom.style.top = `${g.lb - g.edges.dockLift * k}px`;
      refs.folderEdgeBottom.innerHTML =
        strip('bottom', 0, g.L, g.edges.dockStrip * k, edgeBottom) +
        `<i class="folder__notch folder__notch--bottom" style="left:${g.L}px;width:${g.R - g.L}px"></i>` +
        strip('bottom', g.R, g.W - g.R, g.edges.dockStrip * k, edgeBottom);
    } else {
      refs.folderEdgeTop.style.top = '0px';
      refs.folderEdgeTop.innerHTML =
        strip('top', 0, g.L, g.notchH, edgeTop) +
        `<i class="folder__notch folder__notch--top" style="left:${g.L}px;width:${g.R - g.L}px"></i>` +
        strip('top', g.R, g.W - g.R, g.notchH, edgeTop);
      refs.folderEdgeBottom.style.top = `${g.lb - edgeBottom}px`;
      refs.folderEdgeBottom.innerHTML = strip('bottom', 0, g.W, 0, edgeBottom);
    }
  }

  /* The wallpaper, parted. Each half is a clone clipped at the split. */
  makeHalves(g) {
    this.removeHalves();
    const refs = this.refs;
    const y = refs.springboard.offsetTop + g.split;
    const below = refs.device.clientHeight - y;
    this.halves = [`inset(0 0 ${below}px 0)`, `inset(${y}px 0 0 0)`].map((clip) => {
      const half = refs.backdrop.cloneNode(true);
      half.removeAttribute('id');
      half.classList.add('backdrop--half');
      half.style.clipPath = clip;
      half.style.webkitClipPath = clip;
      refs.backdrop.after(half);
      return half;
    });
  }

  removeHalves() {
    if (this.halves) this.halves.forEach((half) => half.remove());
    this.halves = null;
  }

  /* Put everything in its open or its closed position. Transitions carry
     each piece between the two, all on the same curve. */
  apply(open) {
    const g = this.geom;
    const refs = this.refs;
    const clip = polygon(open ? g.open : g.closed);
    refs.folder.style.clipPath = clip;
    refs.folder.style.webkitClipPath = clip;
    refs.folderEdgeTop.style.transform = open ? '' : `translateY(${g.at - g.lt}px)`;
    refs.folderEdgeBottom.style.transform = open ? '' : `translateY(${g.at - g.lb}px)`;

    const lift = open ? -g.up : 0;
    const drop = open ? g.down : 0;
    if (this.halves) {
      this.halves[0].style.transform = `translate3d(0, ${lift}px, 0)`;
      this.halves[1].style.transform = `translate3d(0, ${drop}px, 0)`;
    }

    const folderEl = this.springboard.elements.get(g.fid);
    Array.from(refs.icons.children).forEach((el) => {
      const y = parseFloat(el.style.getPropertyValue('--y')) || 0;
      const shift = g.inDock || y < g.split ? lift : drop;
      if (shift) el.style.setProperty('--shift', `${shift}px`);
      else el.style.removeProperty('--shift');
      el.classList.toggle('is-dimmed', open && el !== folderEl);
    });
    Array.from(refs.dockIcons.children).forEach((el) => {
      el.classList.toggle('is-dimmed', open && el !== folderEl);
    });
    const slide = drop ? `translate3d(0, ${drop}px, 0)` : '';
    refs.dock.style.transform = slide;
    refs.dots.style.transform = slide;
  }

  moving() {
    this.refs.device.classList.add('is-folder-moving');
    window.clearTimeout(this.moveTimer);
    this.moveTimer = window.setTimeout(() => {
      this.refs.device.classList.remove('is-folder-moving');
    }, DURATION + 60);
  }

  /* Opening and closing ------------------------------------------------ */

  /* `immediate` opens it with no parting to watch: for a test's capture,
     and for a launch that asks for it open. */
  open(fid, { immediate = false } = {}) {
    const sb = this.springboard;
    const el = sb.elements.get(fid);
    const shelf = fid === NEWSSTAND;
    if (this.isOpen || !(shelf || sb.isFolder(fid)) || !el || !el.parentNode) return false;

    /* Tapped before its pictures are in -- the first second after launch,
       on a slow line -- Newsstand opens when they are, not onto bare wood
       that fills in as it parts. */
    if (shelf && !immediate && !this.ensureShelf().isReady()) {
      if (!this.shelfWait) {
        this.shelfWait = true;
        this.shelf.ready.then(() => {
          this.shelfWait = false;
          this.open(fid);
        });
      }
      return true;
    }
    this.finishClose();

    const g = this.measure(fid);
    const refs = this.refs;
    this.geom = g;
    this.folderId = fid;
    this.isOpen = true;
    this.isShelf = shelf;

    const name = shelf ? 'Newsstand' : sb.folder(fid).name;
    if (shelf) {
      this.ensureShelf();
    } else {
      refs.folderName.textContent = name;
      refs.folderInput.value = name;
      refs.folderClear.hidden = !name;
    }
    refs.folder.setAttribute('aria-label', name);
    refs.folder.classList.toggle('folder--newsstand', shelf);
    refs.folder.classList.toggle('folder--dock', g.inDock);
    this.build(g);
    this.makeHalves(g);
    refs.folder.hidden = false;

    if (immediate) refs.device.classList.add('is-folder-snap');
    else this.moving();
    this.apply(false);
    this.layout(true);
    void refs.folder.offsetWidth;
    refs.device.classList.add('has-folder-open');
    refs.device.classList.toggle('has-folder-open--dock', g.inDock);
    this.apply(true);
    if (immediate) this.unsnap();
    return true;
  }

  /* Let transitions run again, a frame or two after a snap has been drawn
     -- and on a timer, since a frame never comes to a tab in the
     background. */
  unsnap() {
    const release = () => this.refs.device.classList.remove('is-folder-snap');
    requestAnimationFrame(() => requestAnimationFrame(release));
    window.setTimeout(release, 120);
  }

  /* Open a folder, turning to its page first if it has flowed onto another
     one -- which a new folder can, when the app dropped on it came from an
     earlier slot. */
  reveal(fid) {
    const at = this.springboard.locate(fid);
    if (!at || this.isOpen) return;
    /* Only what stands on a page or in the dock can be parted round. */
    if (at.where === 'folder') return;
    if (at.where === 'grid') {
      const page = Math.floor(at.index / this.springboard.metrics.capacity) + 1;
      if (page !== this.paging.index) {
        this.paging.goTo(page, true);
        window.setTimeout(() => this.open(fid), 380);
        return;
      }
    }
    this.open(fid);
  }

  close({ immediate = false } = {}) {
    if (!this.isOpen) return;
    const refs = this.refs;
    this.blurName();
    this.commitName();
    if (this.shelf) this.shelf.release();
    this.isOpen = false;
    refs.device.classList.remove('has-folder-open', 'has-folder-open--dock');
    if (immediate) refs.device.classList.add('is-folder-snap');
    else this.moving();
    this.apply(false);

    /* The Home screen held still while the folder was open; let it catch up
       now, on the same curve as the halves closing. */
    this.springboard.render(immediate);

    this.pending = () => this.cleanup(immediate);
    if (immediate) this.finishClose();
    else this.closeTimer = window.setTimeout(() => this.finishClose(), DURATION + 40);
  }

  /* Complete a close that is still animating, so the next open starts clean. */
  finishClose() {
    if (!this.pending) return;
    window.clearTimeout(this.closeTimer);
    const done = this.pending;
    this.pending = null;
    done();
  }

  cleanup(immediate) {
    const refs = this.refs;
    const sb = this.springboard;
    refs.folder.hidden = true;
    this.removeHalves();
    Array.from(refs.folderIcons.children).forEach((el) => {
      if (!sb.held(el.dataset.app)) el.remove();
    });
    this.folderId = null;
    this.geom = null;
    this.isShelf = false;
    if (immediate) this.unsnap();
  }

  /* The folder's contents changed size while open -- an app deleted from it,
     say. The split stays put; the linen and the far half move. */
  reflow() {
    if (!this.isOpen || this.isShelf) return;
    const g = this.measure(this.folderId);
    this.geom = g;
    this.build(g);
    this.moving();
    this.apply(true);
    this.layout();
  }

  /* The apps inside ---------------------------------------------------- */

  layout(immediate = false) {
    if (!this.folderId) return;
    const sb = this.springboard;
    const folder = sb.folder(this.folderId);
    if (!folder) return;
    const m = sb.metrics;
    const box = this.refs.folderIcons;

    folder.apps.forEach((id, index) => {
      const el = sb.element(id);
      if (sb.held(id)) return;
      if (el.parentNode !== box) {
        el.classList.add('is-placing');
        el.classList.remove('is-dimmed', 'is-drop-target', 'is-drop-armed');
        el.style.removeProperty('--shift');
        box.appendChild(el);
      }
      if (immediate) el.classList.add('is-placing');
      el.style.setProperty('--x', `${m.gridLeft + (index % m.cols) * m.cellW}px`);
      el.style.setProperty('--y', `${Math.floor(index / m.cols) * m.cellH}px`);
      el.classList.toggle('icon--odd', index % 2 === 1);
    });

    const release = () => {
      box.querySelectorAll('.icon.is-placing').forEach((el) => el.classList.remove('is-placing'));
    };
    requestAnimationFrame(release);
    window.setTimeout(release, 120);
  }

  /* Is a finger over the linen? Anywhere across it counts. */
  contains(clientX, clientY) {
    const g = this.geom;
    if (!g) return false;
    const y = clientY - this.refs.springboard.getBoundingClientRect().top;
    return y >= g.top + g.lt && y <= g.top + g.lb;
  }

  /* The slot inside the open folder under a point in SpringBoard
     coordinates. */
  slotAt(x, y) {
    const g = this.geom;
    const m = this.springboard.metrics;
    const top = g.top + g.lt + ICONS_TOP * m.scale;
    const col = clamp(Math.floor((x - m.gridLeft) / m.cellW), 0, m.cols - 1);
    const row = clamp(Math.floor((y - top) / m.cellH), 0, g.rows - 1);
    return row * m.cols + col;
  }

  /* The name ----------------------------------------------------------- */

  wire() {
    const input = this.refs.folderInput;
    const clear = this.refs.folderClear;

    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== 'Escape') return;
      if (event.key === 'Escape') {
        const folder = this.springboard.folder(this.folderId);
        if (folder) input.value = folder.name;
      }
      event.stopPropagation();
      input.blur();
    });
    input.addEventListener('blur', () => this.commitName());
    input.addEventListener('input', () => {
      clear.hidden = input.value.length === 0;
    });

    clear.addEventListener('pointerdown', (event) => event.preventDefault());
    clear.addEventListener('pointerup', () => {
      input.value = '';
      clear.hidden = true;
      input.focus();
    });
  }

  /* An empty name puts the old one back, as iOS does. */
  commitName() {
    if (!this.folderId || this.isShelf) return;
    const refs = this.refs;
    const name = this.springboard.renameFolder(this.folderId, refs.folderInput.value);
    refs.folderInput.value = name;
    refs.folderName.textContent = name;
    refs.folderClear.hidden = !name;
    refs.folder.setAttribute('aria-label', name);
  }

  blurName() {
    if (document.activeElement === this.refs.folderInput) this.refs.folderInput.blur();
  }

  /* The keyboard has come up for the name, covering `cover` pixels of the
     screen's foot -- or gone, at 0. A folder low on its page has its name
     under the keys, so the Home screen slides up, wallpaper and all, far
     enough to show it, and back when the keyboard goes: as iOS 6 did. Each
     piece is moved by `translate`, which leaves alone the `transform` the
     parting has put on the wallpaper's halves. */
  rise(cover) {
    const refs = this.refs;
    let up = 0;
    if (cover && this.isOpen && document.activeElement === refs.folderInput) {
      const scale = this.springboard.metrics.scale;
      const field = refs.folderTitle.getBoundingClientRect();
      const foot = refs.device.getBoundingClientRect().bottom - cover - 8 * scale;
      up = Math.max(0, Math.round(field.bottom + this.risen - foot));
    }
    if (up === this.risen) return;
    this.risen = up;
    for (const el of [refs.backdrop, refs.springboard, ...(this.halves || [])]) {
      el.classList.add('is-keyboard-lifted');
      el.style.translate = up ? `0 ${-up}px` : '';
    }
  }
}
