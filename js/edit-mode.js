/* Edit mode: the wobble, the rearranging, folders, the delete badge.
 *
 * A dragged icon is pinned -- SpringBoard stops positioning it and the finger
 * does instead -- and lifted into a layer above everything, so it can travel
 * between the pages, the dock and an open folder without changing parents
 * under the finger.
 *
 * Where the icon rests decides what happens. Beside another icon, the others
 * make room once it has settled for a moment. On top of one, after a longer
 * pause, the other icon offers to become a folder; on top of a folder, the
 * folder offers to take it, and springs open if the icon stays.
 */

import { showAlert } from './alert.js';
import { appName, canFolder } from './apps.js';
import { slotPosition, slotAtPoint } from './layout.js';

const EDGE = 30;           /* px from a screen edge that starts a page flip */
const EDGE_DWELL = 620;    /* ms the finger must linger there */
const SETTLE = 150;        /* ms an icon must rest over a slot before the others make room */
/* How far off another icon, as a share of an icon's width, still counts as
   on top of it: 26pt of 57 to get on, and 39pt before it is off again. One
   distance for both made the offer flicker under a finger resting near the
   line, and the old 20pt was a target a thumb had to hunt for. */
const ON_TOP = 0.46;
const STILL_ON = 0.68;
const REST = 8;            /* px an icon can drift and still be resting; see setIntent() */
const FOLDER_DWELL = 250;  /* ms on top of an icon before it offers to become a folder */
const QUICK_DROP = 100;    /* ms on top of one that a drop needs, offered yet or not */
const SPRING_DWELL = 700;  /* further ms on top of a folder before it springs open */
const FLY = 260;           /* ms an icon takes to drop into a folder; see .is-flying */
const OPEN_NEW = 420;      /* ms after a new folder forms before it opens */
const LAND = 300;          /* ms a put-down icon takes to shrink back; see .is-landing */
const PLATE_FADE = 220;    /* ms the drop plate takes to go; see .icon__drop */

const sameIntent = (a, b) =>
  Boolean(a && b) && a.kind === b.kind && a.slot === b.slot && a.target === b.target;

export class EditMode {
  constructor(refs, springboard, paging, folders) {
    this.refs = refs;
    this.springboard = springboard;
    this.paging = paging;
    this.folders = folders;
    this.active = false;
    this.drag = null;
    this.edgeTimer = 0;
  }

  enter() {
    if (this.active) return;
    this.active = true;
    this.refs.device.classList.add('is-editing');
  }

  exit() {
    if (!this.active) return;
    this.active = false;
    this.refs.device.classList.remove('is-editing');
    this.folders.blurName();
    this.springboard.save();
  }

  /* Dragging ----------------------------------------------------------- */

  /* Where the SpringBoard is on screen. It cannot move during a drag, so a
     drag reads it once: every read in a move would force a layout. */
  origin() {
    return this.drag ? this.drag.origin : this.refs.springboard.getBoundingClientRect();
  }

  overDock(clientY) {
    const d = this.drag;
    return clientY > d.origin.bottom - d.dockH;
  }

  place(el, x, y) {
    el.style.setProperty('--x', `${x}px`);
    el.style.setProperty('--y', `${y}px`);
  }

  startDrag(id, clientX, clientY) {
    const sb = this.springboard;
    const el = sb.elements.get(id);
    if (!el || !el.parentNode) return;

    const box = el.getBoundingClientRect();
    const origin = this.refs.springboard.getBoundingClientRect();
    const at = sb.locate(id);

    this.drag = {
      id,
      el,
      origin,
      dockH: this.refs.dock.offsetHeight,
      grabX: clientX - box.left,
      grabY: clientY - box.top,
      x: box.left - origin.left,
      y: box.top - origin.top,
      inFolder: this.folders.isOpen && Boolean(at) && at.folder === this.folders.folderId,
      /* Whether leaving the linen now closes the folder. See springOpen(). */
      armed: true,
      intent: null,
      target: null,
      timer: 0,
      springTimer: 0,
    };

    sb.pinned = id;
    window.clearTimeout(el.landTimer);
    el.classList.remove('is-pressed', 'is-dimmed', 'is-drop-target', 'is-drop-armed', 'is-landing');
    el.classList.add('is-dragging');
    el.style.removeProperty('--shift');
    this.place(el, this.drag.x, this.drag.y);
    this.refs.dragLayer.appendChild(el);
    /* Redraw: the dock is left its gap, and the pages gain the spare one an
       icon in hand can be dragged onto. */
    sb.render();
  }

  moveDrag(clientX, clientY) {
    const d = this.drag;
    if (!d) return;

    const origin = this.origin();
    d.x = clientX - origin.left - d.grabX;
    d.y = clientY - origin.top - d.grabY;
    this.place(d.el, d.x, d.y);

    if (d.inFolder) {
      this.moveInFolder(clientX, clientY);
      return;
    }
    this.considerEdge(clientX);
    this.consider(clientX, clientY);
  }

  /* Inside an open folder there is nothing to make a folder of, so the apps
     simply make room at once. Leave the linen and the folder closes. */
  moveInFolder(clientX, clientY) {
    const d = this.drag;
    const sb = this.springboard;
    const over = this.folders.contains(clientX, clientY);
    if (!over && d.armed) {
      this.leaveFolder(clientX, clientY);
      return;
    }
    d.armed = d.armed || over;
    if (!over) return;
    const m = sb.metrics;
    const slot = this.folders.slotAt(d.x + m.cellW / 2, d.y + m.cellH / 2);
    if (sb.moveInFolder(this.folders.folderId, d.id, slot)) sb.render();
  }

  leaveFolder(clientX, clientY) {
    const d = this.drag;
    const sb = this.springboard;
    const fid = this.folders.folderId;

    sb.take(d.id);
    d.inFolder = false;
    d.intent = null;
    const emptied = sb.folder(fid).apps.length === 0;
    this.folders.close();

    /* The last app out takes the folder's place; otherwise the app goes
       down wherever it is being held, and the usual rules move it on. */
    if (emptied) {
      sb.pruneFolder(fid, d.id);
    } else {
      const origin = this.origin();
      const m = sb.metrics;
      if (!this.overDock(clientY) || !sb.moveToDock(d.id, sb.dockSlotAt(clientX - origin.left))) {
        const page = Math.max(0, this.paging.index - 1);
        sb.moveToGrid(d.id, slotAtPoint(m, d.x + page * m.pageW + m.cellW / 2, d.y + m.cellH / 2, page));
      }
    }
    sb.render();
  }

  /* What the icon is resting on, on the pages or in the dock. */
  consider(clientX, clientY) {
    const d = this.drag;
    const sb = this.springboard;
    const m = sb.metrics;
    const origin = this.origin();
    let intent;

    /* Whether the icon is heading for one it could be dropped on: then the
       others wait for it to come to rest. See setIntent(). */
    let crowded = false;

    if (this.overDock(clientY)) {
      const target = this.targetAmong(sb.state.dock);
      intent = target
        ? { kind: 'folder', target }
        : { kind: 'dock', slot: sb.dockSlotAt(clientX - origin.left) };
    } else {
      const page = Math.max(0, this.paging.index - 1);
      const x = d.x + page * m.pageW;
      const slot = sb.slotAt(x + m.cellW / 2, d.y + m.cellH / 2, page);
      const under = sb.order[slot];
      const target = this.targetAmong([under]);
      intent = target ? { kind: 'folder', target } : { kind: 'grid', slot };
      crowded = !target && Boolean(under) && this.canDropOn(under);
    }
    this.setIntent(intent, crowded);
  }

  /* How far the dragged icon is from standing exactly on `id`, which is on
     a page or in the dock. A page's icon is taken where render() is sending
     it, not where it is this instant. */
  offsetFrom(id) {
    const d = this.drag;
    const sb = this.springboard;
    const at = sb.locate(id);
    if (!at) return null;
    if (at.where === 'grid') {
      const page = Math.max(0, this.paging.index - 1);
      const p = slotPosition(sb.metrics, at.index);
      return { dx: d.x + page * sb.metrics.pageW - p.x, dy: d.y - p.y };
    }
    const el = at.where === 'dock' ? sb.elements.get(id) : null;
    if (!el || !el.parentNode) return null;
    const box = el.getBoundingClientRect();
    return { dx: d.x - (box.left - d.origin.left), dy: d.y - (box.top - d.origin.top) };
  }

  isOver(id, share) {
    const off = this.offsetFrom(id);
    const reach = this.springboard.metrics.iconSize * share;
    return Boolean(off) && Math.abs(off.dx) < reach && Math.abs(off.dy) < reach;
  }

  /* The one of `ids` the dragged icon sits on top of. The one it is already
     on keeps it until the icon is well clear. */
  targetAmong(ids) {
    const d = this.drag;
    const held = d.intent && d.intent.kind === 'folder' ? d.intent.target : null;
    if (held && this.canDropOn(held) && this.isOver(held, STILL_ON)) return held;
    return ids.find((id) => id && this.canDropOn(id) && this.isOver(id, ON_TOP)) || null;
  }

  /* Folders do not nest, Newsstand is a folder of its own, and a full folder
     takes nothing more. */
  canDropOn(targetId) {
    const sb = this.springboard;
    const id = this.drag.id;
    if (targetId === id || sb.isFolder(id) || !canFolder(id)) return false;
    const folder = sb.folder(targetId);
    if (folder) return folder.apps.length < sb.folderCapacity();
    return canFolder(targetId);
  }

  /* `crowded`: the slot the icon is over holds one it could be dropped on.
     Then making room waits for the icon to rest, not merely to stay in the
     cell: an icon still on its way across to the middle is not asking the
     other to move, and the other moving was what made a folder hard to
     hit -- it stepped aside as the finger arrived. */
  setIntent(intent, crowded = false) {
    const d = this.drag;
    if (sameIntent(intent, d.intent)) {
      if (crowded && d.timer && Math.hypot(d.x - d.restX, d.y - d.restY) > REST) {
        window.clearTimeout(d.timer);
        d.restX = d.x;
        d.restY = d.y;
        d.timer = window.setTimeout(() => this.makeRoom(intent), SETTLE);
      }
      return;
    }
    this.clearIntent();
    d.intent = intent;
    d.since = performance.now();
    d.restX = d.x;
    d.restY = d.y;
    if (intent.kind === 'folder') {
      d.timer = window.setTimeout(() => this.offerFolder(intent.target), FOLDER_DWELL);
    } else {
      d.timer = window.setTimeout(() => this.makeRoom(intent), SETTLE);
    }
  }

  clearIntent() {
    const d = this.drag;
    if (!d) return;
    window.clearTimeout(d.timer);
    window.clearTimeout(d.springTimer);
    d.timer = 0;
    d.springTimer = 0;
    if (d.target) {
      const el = this.springboard.elements.get(d.target);
      if (el) this.withdrawPlate(el);
      d.target = null;
    }
    d.intent = null;
  }

  makeRoom(intent) {
    const d = this.drag;
    if (!d) return;
    d.timer = 0;
    const sb = this.springboard;
    const moved = intent.kind === 'dock'
      ? sb.moveToDock(d.id, intent.slot)
      : sb.moveToGrid(d.id, intent.slot);
    if (moved) sb.render();
  }

  offerFolder(target) {
    const d = this.drag;
    if (!d) return;
    d.timer = 0;
    const el = this.springboard.elements.get(target);
    if (!el) return;
    d.target = target;
    this.offerPlate(el);
    if (this.springboard.isFolder(target)) {
      d.springTimer = window.setTimeout(() => this.springOpen(target), SPRING_DWELL);
    }
  }

  /* The drop plate is three times an icon's size and spends nearly all its
     time invisible, so it is only drawn around an offer: drawn all the time,
     it tripled the area every icon's layer has to cover. It is put in place
     transparent, then shown, so it still fades and grows in. */
  offerPlate(el) {
    window.clearTimeout(el.plateTimer);
    el.classList.add('is-drop-armed');
    const plate = el.querySelector(':scope > .icon__wobble > .icon__drop');
    if (plate) void getComputedStyle(plate).opacity;
    el.classList.add('is-drop-target');
  }

  withdrawPlate(el) {
    el.classList.remove('is-drop-target');
    window.clearTimeout(el.plateTimer);
    el.plateTimer = window.setTimeout(() => {
      if (!el.classList.contains('is-drop-target')) el.classList.remove('is-drop-armed');
    }, PLATE_FADE);
  }

  /* Put down, an icon eases back to its size before it wobbles again, where
     it would otherwise snap from the lifted size in a frame. */
  land(el) {
    window.clearTimeout(el.landTimer);
    el.classList.add('is-landing');
    el.landTimer = window.setTimeout(() => el.classList.remove('is-landing'), LAND);
  }

  /* Held over a folder long enough, it opens with the icon still in hand,
     and the icon can be put down anywhere inside it. The finger is still on
     the folder's icon, outside the linen, so leaving only counts once it has
     been in. */
  springOpen(fid) {
    const d = this.drag;
    if (!d || !this.canDropOn(fid)) return;
    this.clearIntent();
    this.springboard.addToFolder(fid, d.id);
    d.inFolder = true;
    d.armed = false;
    this.folders.open(fid);
    this.springboard.render();
  }

  considerEdge(clientX) {
    const box = this.origin();
    const toPrev = clientX - box.left < EDGE && this.paging.index > 1;
    const toNext = box.right - clientX < EDGE && this.paging.index < this.paging.max;

    if (!toPrev && !toNext) {
      window.clearTimeout(this.edgeTimer);
      this.edgeTimer = 0;
      return;
    }
    if (this.edgeTimer) return;

    this.edgeTimer = window.setTimeout(() => {
      this.edgeTimer = 0;
      if (!this.drag || this.drag.inFolder) return;
      this.paging.goTo(this.paging.index + (toPrev ? -1 : 1), true);
      this.clearIntent();
    }, EDGE_DWELL);
  }

  endDrag() {
    window.clearTimeout(this.edgeTimer);
    this.edgeTimer = 0;
    const d = this.drag;
    if (!d) return;

    /* A move still waiting to settle happens now: letting go is settling. */
    const pending = d.timer && d.intent && d.intent.kind !== 'folder' ? d.intent : null;
    /* Let go on top of an icon before it had offered, the drop still counts
       -- the offer is a courtesy, not a gate -- unless the icon was only
       passing over. */
    const quick = !d.inFolder && d.intent && d.intent.kind === 'folder' &&
      performance.now() - d.since >= QUICK_DROP && this.canDropOn(d.intent.target);
    const target = d.target || (quick ? d.intent.target : null);
    this.clearIntent();
    this.drag = null;

    const sb = this.springboard;
    d.el.classList.remove('is-dragging');

    if (d.inFolder) {
      this.landInFolder(d);
    } else if (target && sb.isFolder(target)) {
      sb.addToFolder(target, d.id);
      this.flyInto(d, target);
    } else if (target) {
      const fid = sb.createFolder(target, d.id);
      if (fid) {
        this.flyInto(d, fid);
        window.setTimeout(() => {
          if (!this.drag && sb.isFolder(fid)) this.folders.reveal(fid);
        }, OPEN_NEW);
      } else {
        this.landHome(d);
      }
    } else {
      if (pending) {
        if (pending.kind === 'dock') sb.moveToDock(d.id, pending.slot);
        else sb.moveToGrid(d.id, pending.slot);
      }
      this.landHome(d);
    }
    sb.save();
  }

  /* Hand the icon back to the page canvas where it was let go, so it glides
     into its slot from there. The dock is a flex row and simply takes it. */
  landHome(d) {
    const sb = this.springboard;
    const at = sb.locate(d.id);
    this.land(d.el);
    sb.pinned = null;
    sb.settle();
    if (at && at.where === 'grid') {
      d.el.classList.add('is-placing');
      this.place(d.el, d.x + (this.paging.position - 1) * sb.metrics.pageW, d.y);
      this.refs.icons.appendChild(d.el);
      void d.el.offsetWidth;
      d.el.classList.remove('is-placing');
    }
    sb.render();
  }

  landInFolder(d) {
    const sb = this.springboard;
    this.land(d.el);
    sb.pinned = null;
    sb.settle();
    if (this.folders.isOpen) {
      const box = this.refs.folderIcons.getBoundingClientRect();
      const origin = d.origin;
      d.el.classList.add('is-placing');
      this.place(d.el, d.x + origin.left - box.left, d.y + origin.top - box.top);
      this.refs.folderIcons.appendChild(d.el);
      void d.el.offsetWidth;
      d.el.classList.remove('is-placing');
    }
    sb.render();
  }

  /* Dropped on a folder, an icon shrinks into it. */
  flyInto(d, fid) {
    const sb = this.springboard;
    sb.pinned = null;
    sb.settle();
    sb.flying.add(d.id);
    sb.render();

    const folderEl = sb.elements.get(fid);
    const origin = d.origin;
    let x = d.x;
    let y = d.y;
    if (folderEl && folderEl.parentNode === this.refs.icons) {
      /* Where render() is sending it, not where it is this instant. */
      x = (parseFloat(folderEl.style.getPropertyValue('--x')) || 0) -
        (this.paging.position - 1) * sb.metrics.pageW;
      y = parseFloat(folderEl.style.getPropertyValue('--y')) || 0;
    } else if (folderEl && folderEl.parentNode) {
      const box = folderEl.getBoundingClientRect();
      x = box.left - origin.left;
      y = box.top - origin.top;
    }

    d.el.classList.add('is-flying');
    this.place(d.el, x, y);
    window.setTimeout(() => {
      sb.flying.delete(d.id);
      d.el.classList.remove('is-flying');
      if (d.el.parentNode === this.refs.dragLayer) d.el.remove();
      sb.render();
    }, FLY + 40);
  }

  /* Deleting ----------------------------------------------------------- */

  async confirmDelete(id) {
    const name = appName(id);
    const choice = await showAlert(this.refs.alertLayer, {
      title: `Delete “${name}”?`,
      message: 'Deleting this app will also delete all of its data.',
      buttons: ['Cancel', 'Delete'],
    });
    if (choice === 1) this.springboard.remove(id);
  }
}
