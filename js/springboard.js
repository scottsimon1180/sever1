/* SpringBoard: what is installed, where it sits, and how it is drawn.
 *
 * Icons on the pages are one flat, ordered list of slots laid out on a single
 * canvas that spans every page. An index in that list is a slot, and
 * `slotPosition()` turns it into a place on the canvas.
 *
 * A page keeps its own apps, as iOS does: the slots a page leaves empty are
 * holes (`null`), so a nearly empty page can stand in front of a full one and
 * an app can be dragged onto a page that does not exist yet. Within a page
 * the apps fill from the top left; insert one into a full page and its last
 * icon spills onto the next. The pages are re-cut only when the screen turns
 * out to hold a different number of icons.
 *
 * Lock and Power Off are free (`isFree()`): each keeps the exact cell it was
 * put in, and the page's other apps fill the cells around it.
 *
 * A folder takes a slot in that list (or in the dock) like any app. The apps
 * inside it are on no page: their elements exist, but are only in the
 * document while their folder is open.
 */

import { measure, slotPosition, slotAtPoint, applyMetrics } from './layout.js';
import { createIcon, createFolderIcon, refreshFolderIcon, tileHtml, FOLDER_MINIS } from './icon-view.js';
import { DOCK_CAPACITY, suggestFolderName, isFree } from './apps.js';
import { loadLayout, saveLayout, isFolderId } from './storage.js';

const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

/* A page, as pagesOf() reads it: its apps in order, holes dropped (`flow`),
   and its free icons by the cell each keeps (`free`). */
const emptyPage = () => ({ flow: [], free: new Map() });
const pageSize = (page) => page.flow.length + page.free.size;

/* How many flowing apps come before `cell`: the cells before it, less the
   ones free icons keep. */
const flowIndex = (free, cell) =>
  cell - [...free.keys()].filter((at) => at < cell).length;

/* The cell the `index`th flowing app lands in. */
function flowCell(free, index) {
  let cell = 0;
  for (let n = 0; ; cell += 1) {
    if (free.has(cell)) continue;
    if (n === index) return cell;
    n += 1;
  }
}

/* Free icons fitted to a page of `capacity` cells: one whose cell is past
   the end takes the last cell left, working back from the highest, so two
   in the bottom corner keep their order. */
function fitFree(free, capacity) {
  const out = new Map();
  [...free].sort((a, b) => b[0] - a[0]).forEach(([cell, id]) => {
    let at = Math.min(cell, capacity - 1);
    while (at >= 0 && out.has(at)) at -= 1;
    if (at < 0) for (at = 0; out.has(at); at += 1);
    out.set(at, id);
  });
  return out;
}

/* The cell nearest `cell` that no free icon keeps. */
function openCell(free, cell, capacity) {
  for (let d = 0; d < capacity; d += 1) {
    if (cell + d < capacity && !free.has(cell + d)) return cell + d;
    if (cell - d >= 0 && !free.has(cell - d)) return cell - d;
  }
  return cell;
}

export class SpringBoard {
  constructor(refs, ctx = {}) {
    this.refs = refs;
    this.ctx = ctx;
    this.state = loadLayout();
    /* `state.order` is the arrangement as it was last left, cut into pages of
       `state.capacity` slots; `this.order` is that arrangement cut for the
       screen in front of us. Everything reads and moves `this.order`, and
       save() writes it back. */
    this.order = null;
    this.elements = new Map();
    this.metrics = null;
    this.onPagesChange = null;
    /* While an icon is being dragged the finger positions it, not render(). */
    this.pinned = null;
    /* Icons on their way into a folder, likewise left alone until they land. */
    this.flying = new Set();
    /* Set by main.js. While a folder is open the Home screen holds still. */
    this.folderView = null;
    this.nextFolder = 1 + Object.keys(this.state.folders)
      .reduce((max, id) => Math.max(max, Number(id.slice('folder-'.length)) || 0), 0);
  }

  mount() {
    this.buildIcons();
    this.remeasure();
    this.render(true);
  }

  /* Start again from whatever the store now holds -- after Settings resets
     the Home screen. Every icon is rebuilt, so nothing is left where the
     old arrangement had it. Close any open folder first. */
  reload() {
    this.elements.forEach((el) => el.remove());
    this.elements.clear();
    if (this.gap) this.gap.remove();
    this.pinned = null;
    this.flying.clear();
    this.state = loadLayout();
    this.nextFolder = 1 + Object.keys(this.state.folders)
      .reduce((max, id) => Math.max(max, Number(id.slice('folder-'.length)) || 0), 0);
    this.order = null;
    this.metrics = null;
    this.mount();
  }

  buildIcons() {
    [...this.state.order, ...this.state.dock].forEach((id) => { if (id) this.element(id); });
    Object.values(this.state.folders).forEach((folder) => folder.apps.forEach((id) => this.element(id)));
  }

  /* The element for an app or a folder, made on first use. */
  element(id) {
    let el = this.elements.get(id);
    if (!el) {
      el = this.isFolder(id)
        ? createFolderIcon(id, this.state.folders[id], this.ctx)
        : createIcon(id, this.ctx);
      this.elements.set(id, el);
    }
    return el;
  }

  remeasure() {
    const before = this.metrics ? this.metrics.capacity : 0;
    this.metrics = measure(this.refs.springboard);
    applyMetrics(this.refs.device, this.metrics);
    if (!this.order || this.metrics.capacity !== before) this.recut();
    this.setPageCount(this.pageCount());
  }

  /* The canvas's width in pages. Set on the canvas, and only when it
     changes: a custom property restyles everything beneath it, and render()
     runs on every rearrangement. */
  setPageCount(pages) {
    if (pages === this.pagesShown) return;
    this.pagesShown = pages;
    this.refs.icons.style.setProperty('--page-count', String(pages));
  }

  /* Cut the arrangement into pages of the size this screen holds. Each page
     keeps its own apps, and one that no longer fits spills its last icons
     onto the next.

     It is always cut from the arrangement as it was last left, never from
     the last cut, so a screen that changes shape and changes back -- a
     rotation, a keyboard, a desktop window dragged about -- hands the pages
     back exactly as they were. */
  recut() {
    const capacity = this.metrics.capacity;
    const was = this.state.capacity || capacity;
    this.order = this.flatten(this.pagesOf(this.state.order, was), capacity);
  }

  pageCount() {
    if (!this.metrics) return 1;
    const pages = this.pagesOf();
    /* An icon in hand brings a spare page with it, so it can be dragged onto
       one that does not exist yet. Dropped there, the page becomes real; let
       go anywhere else, the spare is gone again. */
    const spare = this.pinned && pageSize(pages[pages.length - 1]) ? 1 : 0;
    return pages.length + spare;
  }

  /* iOS 6 fits a folder one row short of a page: 12 apps on a 3.5" iPhone,
     16 on a 4". A taller screen keeps the rule. */
  folderCapacity() {
    return this.metrics.cols * Math.max(1, this.metrics.rows - 1);
  }

  held(id) {
    return id === this.pinned || this.flying.has(id);
  }

  /* Draw the current arrangement. `immediate` skips the move animation, which
     is what you want on first paint and after a resize. */
  render(immediate = false) {
    const view = this.folderView;
    const showing = view ? view.folderId : null;

    /* A closed folder shows its first nine apps; the apps themselves are not
       on screen. The folder being opened or closed keeps its apps until the
       linen has shut over them. */
    Object.keys(this.state.folders).forEach((fid) => {
      const folder = this.state.folders[fid];
      const el = this.elements.get(fid);
      if (el) refreshFolderIcon(el, folder, this.ctx);
      if (fid === showing) return;
      folder.apps.forEach((id) => {
        const app = this.elements.get(id);
        if (app && app.parentNode && !this.held(id)) app.remove();
      });
    });

    /* While a folder is open the Home screen has been parted around it, and
       anything that moved now would slide out from under the notch. It
       catches up when the folder closes. */
    if (view && view.isOpen) {
      view.layout(immediate);
      return;
    }

    const pages = this.pageCount();
    this.setPageCount(pages);

    this.order.forEach((id, index) => {
      if (!id) return;
      const el = this.element(id);
      if (this.held(id)) {
        el.classList.toggle('icon--odd', index % 2 === 1);
        return;
      }
      if (el.parentNode !== this.refs.icons) {
        el.classList.add('is-placing');
        this.refs.icons.appendChild(el);
      }
      if (immediate) el.classList.add('is-placing');

      const { x, y } = slotPosition(this.metrics, index);
      el.style.setProperty('--x', `${x}px`);
      el.style.setProperty('--y', `${y}px`);
      el.classList.toggle('icon--odd', index % 2 === 1);
    });

    /* The dock is a flex row, so its DOM order is its visual order. An icon
       lifted out of it leaves its gap behind until it is dragged somewhere
       else, so the others do not slide out from under the finger. */
    let gapped = false;
    this.state.dock.forEach((id, index) => {
      let el = this.element(id);
      if (this.held(id)) {
        el = this.dockGap();
        gapped = true;
      } else {
        el.style.removeProperty('--x');
        el.style.removeProperty('--y');
        el.classList.toggle('icon--odd', index % 2 === 1);
      }
      const current = this.refs.dockIcons.children[index];
      if (current !== el) this.refs.dockIcons.insertBefore(el, current || null);
    });
    if (!gapped && this.gap) this.gap.remove();

    if (immediate) {
      /* Let the placement paint before transitions are allowed back on. */
      requestAnimationFrame(() => {
        this.elements.forEach((el) => el.classList.remove('is-placing'));
      });
      window.setTimeout(() => {
        this.elements.forEach((el) => el.classList.remove('is-placing'));
      }, 120);
    }

    /* A page that has gone away takes the screen back with it, unless this
       is a first paint or a resize, where nothing should animate. */
    if (this.onPagesChange) this.onPagesChange(pages, !immediate);
  }

  dockGap() {
    if (!this.gap) {
      this.gap = document.createElement('div');
      this.gap.className = 'dock__gap';
    }
    return this.gap;
  }

  /* What is saved is the arrangement in front of the user, and the page size
     it was arranged at, so it can be cut for any screen later. */
  save() {
    this.state.order = [...this.order];
    this.state.capacity = this.metrics.capacity;
    saveLayout(this.state);
  }

  /* Placement ---------------------------------------------------------- */

  isFolder(id) {
    return isFolderId(id) && has(this.state.folders, id);
  }

  folder(id) {
    return this.isFolder(id) ? this.state.folders[id] : null;
  }

  locate(id) {
    const grid = this.order.indexOf(id);
    if (grid !== -1) return { where: 'grid', index: grid };
    const dock = this.state.dock.indexOf(id);
    if (dock !== -1) return { where: 'dock', index: dock };
    for (const fid of Object.keys(this.state.folders)) {
      const index = this.state.folders[fid].apps.indexOf(id);
      if (index !== -1) return { where: 'folder', folder: fid, index };
    }
    return null;
  }

  /* Lift an app or a folder out of wherever it is. Returns where that was. */
  take(id) {
    const at = this.locate(id);
    if (!at) return null;
    if (at.where === 'grid') this.clearSlot(at.index);
    else if (at.where === 'dock') this.state.dock.splice(at.index, 1);
    else this.state.folders[at.folder].apps.splice(at.index, 1);
    return at;
  }

  /* Pages -------------------------------------------------------------- */

  /* The order read as pages: each page's apps in order, the holes dropped,
     and its free icons by cell. */
  pagesOf(order = this.order, capacity = this.metrics.capacity) {
    const pages = [];
    for (let i = 0; i < order.length; i += capacity) {
      const page = emptyPage();
      order.slice(i, i + capacity).forEach((id, cell) => {
        if (!id) return;
        if (isFree(id)) page.free.set(cell, id);
        else page.flow.push(id);
      });
      pages.push(page);
    }
    return pages.length ? pages : [emptyPage()];
  }

  /* Pages back into one list of slots: each page's free icons in their
     cells, its apps filling the cells around them from the top left, then
     holes to the page's end, so the next page starts where it should. A
     page handed more than it holds spills its last app onto the next, which
     is how iOS cascades an insertion forward. Free icons never spill.

     An empty page is dropped -- iOS keeps no blank page either -- except
     while an icon is in hand, when the page it was lifted from is held open
     so the ground does not shift under the finger. */
  flatten(pages, capacity, keepEmpty = false) {
    const out = pages.map((page) => ({ flow: [...page.flow], free: fitFree(page.free, capacity) }));
    for (let i = 0; i < out.length; i += 1) {
      while (out[i].flow.length > capacity - out[i].free.size) {
        if (!out[i + 1]) out.push(emptyPage());
        out[i + 1].flow.unshift(out[i].flow.pop());
      }
    }
    const kept = keepEmpty ? out : out.filter(pageSize);
    const order = [];
    kept.forEach((page, index) => {
      const cells = new Array(capacity).fill(null);
      page.free.forEach((id, cell) => { cells[cell] = id; });
      let next = 0;
      page.flow.forEach((id) => {
        while (cells[next]) next += 1;
        cells[next] = id;
      });
      /* The last page is left short; an empty one is all holes, or it would
         not be a page at all. */
      let end = capacity;
      if (index === kept.length - 1 && pageSize(page)) {
        while (!cells[end - 1]) end -= 1;
      }
      order.push(...cells.slice(0, end));
    });
    return order;
  }

  /* Rewrite the slots around a change, keeping a page opened by the drag. */
  repack() {
    this.order = this.flatten(this.pagesOf(), this.metrics.capacity, Boolean(this.pinned));
  }

  /* The settled arrangement: no page left empty. This is what a drag lands
     into, and what is saved. */
  settle() {
    if (!this.metrics) return;
    this.order = this.flatten(this.pagesOf(), this.metrics.capacity);
  }

  /* Empty one slot. The apps after it on that page close up; the pages after
     it are not disturbed. */
  clearSlot(index) {
    this.order[index] = null;
    this.repack();
  }

  /* The slot under a point. For an app it is clamped to the end of that
     page's own apps: a page fills from the top left, so every empty cell
     past the last icon means the same slot. A free icon in hand goes down in
     the very cell under it; so does anything held over one, which may be
     about to become a folder. */
  slotAt(x, y, page) {
    const capacity = this.metrics.capacity;
    const slot = slotAtPoint(this.metrics, x, y, page);
    if (isFree(this.pinned)) return slot;
    const on = Math.floor(slot / capacity);
    const cell = slot - on * capacity;
    const here = this.pagesOf()[on] || emptyPage();
    if (here.free.has(cell)) return slot;
    const index = Math.min(flowIndex(here.free, cell), here.flow.length);
    return on * capacity + flowCell(here.free, index);
  }

  /* Both moves also take an id that is momentarily nowhere -- an app just
     dragged out of a folder -- and simply put it down. */
  moveToGrid(id, slot) {
    const capacity = this.metrics.capacity;
    const page = Math.max(0, Math.floor(slot / capacity));
    const cell = Math.max(0, slot - page * capacity);
    const pages = this.pagesOf();
    while (pages.length <= page) pages.push(emptyPage());
    const target = pages[page];

    const from = this.locate(id);
    const fromGrid = Boolean(from) && from.where === 'grid';
    const fromPage = fromGrid ? Math.floor(from.index / capacity) : -1;

    if (isFree(id)) {
      /* Into that exact cell. Another free icon's cell refuses it, unless it
         is coming from somewhere else and must go down: then the nearest
         cell that will take it. */
      let at = cell;
      const other = target.free.get(at);
      if (other && other !== id) {
        if (fromGrid) return false;
        at = openCell(target.free, at, capacity);
      }
      if (fromGrid) {
        if (from.index === page * capacity + at) return false;
        const source = pages[fromPage].free;
        source.forEach((held, c) => { if (held === id) source.delete(c); });
      } else if (from) {
        this.take(id);
      }
      target.free.set(at, id);
    } else {
      let within = flowIndex(target.free, cell);
      if (fromGrid) {
        const was = pages[fromPage].flow.indexOf(id);
        if (was !== -1) pages[fromPage].flow.splice(was, 1);
        if (fromPage === page) {
          within = Math.min(within, target.flow.length);
          if (within === was) return false;
        }
      } else if (from) {
        this.take(id);
      }
      target.flow.splice(Math.min(within, target.flow.length), 0, id);
    }

    this.order = this.flatten(pages, capacity, Boolean(this.pinned));
    return true;
  }

  moveToDock(id, index) {
    const from = this.locate(id);
    const docked = Boolean(from) && from.where === 'dock';
    if (!docked && this.state.dock.length >= DOCK_CAPACITY) return false;
    if (docked && from.index === index) return false;

    if (from) this.take(id);
    const insertAt = Math.max(0, Math.min(index, this.state.dock.length));
    this.state.dock.splice(insertAt, 0, id);
    return true;
  }

  dockSlotAt(x) {
    const width = this.refs.dockIcons.clientWidth || this.metrics.pageW;
    const slots = Math.max(1, this.state.dock.length);
    const cell = width / Math.max(slots, 1);
    const left = (this.metrics.pageW - width) / 2;
    return Math.max(0, Math.min(Math.floor((x - left) / cell), this.state.dock.length));
  }

  /* Folders ------------------------------------------------------------ */

  /* Drop `appId` on `targetId` and the two become a folder, standing where
     the target stood and named for a genre they share. */
  createFolder(targetId, appId) {
    const found = this.locate(targetId);
    if (!found || found.where === 'folder') return null;
    this.take(appId);
    const at = this.locate(targetId);
    const fid = `folder-${this.nextFolder++}`;
    this.state.folders[fid] = { name: suggestFolderName(targetId, appId), apps: [targetId, appId] };
    (at.where === 'grid' ? this.order : this.state.dock)[at.index] = fid;

    /* The folder appears exactly where the target was, grown to the size of
       the drop plate it replaces, and settles to icon size. render() moves it
       on from there if the arrangement has shifted. */
    const el = this.element(fid);
    const targetEl = this.elements.get(targetId);
    el.classList.add('is-placing', 'is-forming');
    if (targetEl && targetEl.parentNode) {
      el.style.setProperty('--x', targetEl.style.getPropertyValue('--x'));
      el.style.setProperty('--y', targetEl.style.getPropertyValue('--y'));
      targetEl.parentNode.insertBefore(el, targetEl);
      targetEl.remove();
    }
    if (targetEl) targetEl.classList.remove('is-drop-target', 'is-drop-armed');
    void el.offsetWidth;
    el.classList.remove('is-placing');
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('is-forming')));
    window.setTimeout(() => el.classList.remove('is-forming'), 120);
    return fid;
  }

  addToFolder(fid, appId) {
    const folder = this.folder(fid);
    if (!folder || folder.apps.includes(appId)) return false;
    this.take(appId);
    folder.apps.push(appId);
    return true;
  }

  moveInFolder(fid, appId, index) {
    const apps = this.folder(fid).apps;
    const from = apps.indexOf(appId);
    const to = Math.max(0, Math.min(index, apps.length - 1));
    if (from === -1 || from === to) return false;
    apps.splice(from, 1);
    apps.splice(to, 0, appId);
    return true;
  }

  /* An empty folder is gone. If `heir` is given it takes the folder's place,
     which is what happens when the last app is dragged out. */
  pruneFolder(fid, heir = null) {
    const folder = this.folder(fid);
    if (!folder || folder.apps.length) return false;
    if (heir) this.take(heir);
    const at = this.locate(fid);
    if (at) {
      const grid = at.where === 'grid';
      if (heir) (grid ? this.order : this.state.dock).splice(at.index, 1, heir);
      else if (grid) this.clearSlot(at.index);
      else this.state.dock.splice(at.index, 1);
    }
    delete this.state.folders[fid];

    const el = this.elements.get(fid);
    this.elements.delete(fid);
    if (el) {
      el.classList.add('is-removing');
      window.setTimeout(() => el.remove(), 300);
    }
    return true;
  }

  renameFolder(fid, name) {
    const folder = this.folder(fid);
    if (!folder) return '';
    const clean = String(name).replace(/\s+/g, ' ').trim();
    if (clean && clean !== folder.name) {
      folder.name = clean;
      const el = this.elements.get(fid);
      if (el) refreshFolderIcon(el, folder, this.ctx);
      this.save();
    }
    return folder.name;
  }

  /* Deleting ----------------------------------------------------------- */

  remove(id) {
    const at = this.take(id);
    if (!at) return;

    if (!this.state.deleted.includes(id)) this.state.deleted.push(id);

    const el = this.elements.get(id);
    if (el) {
      el.classList.add('is-removing');
      window.setTimeout(() => el.remove(), 300);
    }
    this.elements.delete(id);

    const view = this.folderView;
    if (at.where === 'folder') {
      const emptied = this.folder(at.folder).apps.length === 0;
      const isShown = view && view.isOpen && view.folderId === at.folder;
      if (emptied) {
        if (isShown) view.close();
        this.pruneFolder(at.folder);
      } else if (isShown) {
        view.reflow();
      }
    }

    this.save();
    this.render();
  }

  /* Every installed app, wherever it is -- for Spotlight. */
  installed() {
    const apps = [...this.order, ...this.state.dock]
      .filter((id) => id && !this.isFolder(id));
    Object.values(this.state.folders).forEach((folder) => apps.push(...folder.apps));
    return apps;
  }

  /* Calendar wears the date, on the Home screen and in a folder's minis. */
  refreshDate() {
    const calendar = this.elements.get('calendar');
    const tile = calendar && calendar.querySelector('.icon__wobble > .icon__tile');
    if (tile) tile.outerHTML = tileHtml('calendar', this.ctx);
    Object.keys(this.state.folders).forEach((fid) => {
      const folder = this.state.folders[fid];
      if (!folder.apps.slice(0, FOLDER_MINIS).includes('calendar')) return;
      const el = this.elements.get(fid);
      if (el) refreshFolderIcon(el, folder, this.ctx, true);
    });
  }
}
