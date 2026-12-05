/* Notes: iOS 6's yellow legal pad under a strip of leather.
 *
 * Two screens share one bar, as NotesMainViewController's did: the list of
 * notes, and a note. A row pushes its note in from the right; Notes, the
 * bar's Back button, pops it. + starts a new note from either, and is Done
 * while a note is being written.
 *
 *   list.js      the list: rows, swipe to delete, the search field
 *   note.js      a note: the page, writing on it, the four glyphs under it
 *   effects.js   a page curling over, a page going in the trash, the lid
 *   sheets.js    Delete Note, and the share sheet
 *   dates.js     how a note says when it was last changed
 *   taps.js      taps, as UIKit took them
 *
 * The notes themselves, and the font Settings > Notes chooses, are a shared
 * service, js/notes-store.js: Spotlight searches the same notes from the
 * Home screen, and leaves there the one a tapped result asks for.
 *
 * Portrait only, like the simulator: the landscape pad (the LS* artwork,
 * NotesRotatingViewController) is not built. One account, the phone's own,
 * so no Accounts button: MobileNotes showed it only when there was a second.
 */

import { formatTimeOfDay, now, onClockChange } from '../../js/clock.js';
import { UIKIT_EASE, pause, reducedMotion, settled } from '../../js/motion.js';
import {
  allNotes, getNote, noteFont, onNoteFontChange, onNotesChange, takeRequestedNote,
} from '../../js/notes-store.js';
import { listDate } from './dates.js';
import { watchKeyboard } from '../../js/keyboard.js';
import { NotesList } from './list.js';
import { NoteView } from './note.js';
import { onTap } from './taps.js';

/* A judgement, and Settings' own: UINavigationController's push. */
const PUSH = 350;
/* How long the zoom waits for the pad's artwork and the note's font. */
const READY = 500;

const LOCALE = 'en-US';

/* Each face whose baseline the stylesheet needs (notes.css): its name
   there, its weight, its size and its line, in points. Read at ten times
   the size, off an element's offsetTop, which neither rounds finer than a
   pixel nor notices the app's zoom. */
const PROBES = [
  ['title', '700', 20, 24, false],
  ['button', '700', 12, 16, false],
  ['day', '700', 14, 16, false],
  ['date', '400', 14, 16, false],
  ['row', 'var(--row-weight)', 18, 24, true],
  ['body', 'var(--note-weight)', 18, 24, true],
];

/* What the browser must have loaded before a font's baseline is its own. */
const FACES = {
  noteworthy: ['700 18px "iOS6 Noteworthy"'],
  helvetica: ['400 18px "iOS6 Helvetica"', '700 18px "iOS6 Helvetica"'],
  markerfelt: ['400 18px "iOS6 Marker Felt"'],
};

const ARTWORK = ['bar', 'paper', 'edge-top', 'fade-bottom'].map((name) => `images/notes/${name}.png`);

class NotesApp {
  constructor(root, ctx) {
    this.root = root;
    this.ctx = ctx;
    this.view = 'list';
    this.editing = false;
    this.holds = 0;

    root.dataset.font = noteFont();
    root.innerHTML =
      PROBES.map(([name, weight, size, line, own]) =>
        `<span class="notes-probe" data-b="${name}" aria-hidden="true" style="font-weight:${weight};` +
          `font-size:calc(${size * 10} * var(--pt));line-height:calc(${line * 10} * var(--pt));` +
          `${own ? 'font-family:var(--note-family),sans-serif;' : ''}">Hg<i></i></span>`).join('') +
      '<header class="notes-bar">' +
        '<div class="notes-bar__item notes-bar__item--list"><h1 class="notes-bar__title"></h1></div>' +
        '<div class="notes-bar__item notes-bar__item--note" hidden>' +
          '<button class="notes-back" type="button">Notes</button>' +
          '<h1 class="notes-bar__title"></h1>' +
        '</div>' +
        '<button class="notes-action notes-action--add" type="button" aria-label="New Note">' +
          '<span class="notes-action__label">Done</span>' +
        '</button>' +
      '</header>' +
      '<div class="notes-pages">' +
        '<section class="notes-page"></section>' +
        '<section class="notes-page is-away"></section>' +
      '</div>';

    this.bar = root.querySelector('.notes-bar');
    this.listItem = root.querySelector('.notes-bar__item--list');
    this.noteItem = root.querySelector('.notes-bar__item--note');
    this.listTitle = this.listItem.querySelector('.notes-bar__title');
    this.noteTitle = this.noteItem.querySelector('.notes-bar__title');
    this.back = root.querySelector('.notes-back');
    this.action = root.querySelector('.notes-action');
    this.pages = root.querySelector('.notes-pages');
    [this.listPage, this.notePage] = root.querySelectorAll('.notes-page');

    this.measure();

    this.list = new NotesList(this.listPage, {
      open: (id) => this.openNote(id),
      searching: (on) => root.classList.toggle('is-searching', on),
      when: (stamp) => listDate(stamp, now(), formatTimeOfDay, LOCALE),
    });
    this.note = new NoteView(this.notePage, {
      root,
      title: (text) => this.setNoteTitle(text),
      editing: (on) => this.setEditing(on),
      busy: (on) => this.hold(on),
      emptied: () => this.pop(),
    });
    this.setListTitle();

    /* On a desktop a click on a button takes the focus, and the note's
       blur would turn Done back into + under the pointer. Left where it
       is, the focus goes when the tap says so. */
    const keepFocus = (event) => event.preventDefault();
    this.bar.addEventListener('mousedown', keepFocus);
    this.notePage.querySelector('.notes-tools').addEventListener('mousedown', keepFocus);

    onTap(this.action, () => {
      if (this.editing) this.note.blur();
      else if (this.view === 'list') this.newNote();
      else this.note.newPage();
    }, { hold: 0 });
    onTap(this.back, () => this.pop(), { hold: 0 });

    this.stops = [
      onNotesChange(() => {
        this.list.render();
        this.setListTitle();
        this.note.updateTools();
      }),
      onNoteFontChange((font) => this.setFont(font)),
      onClockChange(() => this.refreshDates()),
      watchKeyboard(root, () => this.note.revealCaret()),
    ];
    this.onResize = () => this.relayout();
    window.addEventListener('resize', this.onResize);

    /* The page going out of sight may be the last it hears: iOS ends a Home
       screen app in the background without a word. What is on the note is
       kept now rather than when its timer would have. */
    this.onHide = (event) => {
      const going = event.type === 'pagehide' || document.visibilityState === 'hidden';
      if (going && this.view === 'note') this.note.keep();
    };
    document.addEventListener('visibilitychange', this.onHide);
    window.addEventListener('pagehide', this.onHide);

    /* The zoom waits, a little, for the pad to be there to zoom. */
    const art = ARTWORK.map((src) => {
      const image = new Image();
      image.src = src;
      return image.decode ? image.decode().catch(() => {}) : null;
    });
    this.ready = Promise.race([
      Promise.all([this.loadFaces(), ...art]),
      pause(READY),
    ]).then(() => this.relayout());

    this.checkRequest();
  }

  /* ---------------------------------------------------------------- type */

  loadFaces() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    const faces = FACES[this.root.dataset.font] || [];
    return Promise.all(faces.map((face) => document.fonts.load(face).catch(() => {})))
      .then(() => this.relayout());
  }

  /* Where each face's baseline falls in its line, in this browser. */
  measure() {
    this.root.querySelectorAll('.notes-probe').forEach((probe) => {
      const at = probe.lastElementChild.offsetTop / 10;
      if (at > 0) this.root.style.setProperty(`--b-${probe.dataset.b}`, `${at}px`);
    });
  }

  relayout() {
    if (!this.root.isConnected) return;
    this.measure();
    this.layoutBar();
    this.note.autosize();
  }

  setFont(font) {
    this.root.dataset.font = font;
    this.relayout();
    this.loadFaces();
  }

  /* -------------------------------------------------------------- the bar */

  setListTitle() {
    const count = allNotes().length;
    this.listTitle.dataset.full = count ? `Notes (${count})` : 'Notes';
    this.layoutBar();
  }

  /* A note's title is its first line, which may be the whole note: more
     than a bar could ever show is not kept. */
  setNoteTitle(text) {
    this.noteTitle.dataset.full = text.slice(0, 80);
    this.layoutBar();
  }

  setEditing(on) {
    this.editing = on;
    this.action.classList.toggle('notes-action--add', !on);
    this.action.setAttribute('aria-label', on ? 'Done' : 'New Note');
    this.layoutBar();
  }

  /* A title is centred on the bar unless a button is in its way; then it
     starts 6pt clear of the one on its left and is cut 8pt short of the one
     on its right -- as UIKit cut it, at a letter, with nothing between the
     last one and the ellipsis ("Under the surface,…" on the capture). */
  layoutBar() {
    const width = this.bar.clientWidth;
    if (!width) return;
    const pt = parseFloat(getComputedStyle(this.root).getPropertyValue('--app-s')) || 1;
    const gap = 6 * pt;
    /* It stops 8pt short of the button on its right: at 6 the capture's
       title would have kept two more letters than it did. */
    const right = width - this.action.offsetLeft + 8 * pt;
    [[this.listTitle, null], [this.noteTitle, this.back]].forEach(([title, back]) => {
      if (title.parentElement.hidden) return;
      const full = title.dataset.full || '';
      const left = back ? back.offsetLeft + back.offsetWidth + gap : gap;
      title.textContent = full;
      if (title.offsetWidth <= width - 2 * Math.max(left, right)) {
        title.style.left = `${(width - title.offsetWidth) / 2}px`;
        return;
      }
      title.style.left = `${left}px`;
      const room = width - left - right;
      if (title.offsetWidth <= room) return;
      let keep = 0;
      let over = full.length;
      while (keep < over) {
        const half = Math.ceil((keep + over) / 2);
        title.textContent = `${full.slice(0, half).trimEnd()}…`;
        if (title.offsetWidth <= room) keep = half;
        else over = half - 1;
      }
      title.textContent = `${full.slice(0, keep).trimEnd()}…`;
    });
  }

  /* -------------------------------------------------------- push and pop */

  /* Something is moving: nothing under it takes a touch until it lands. */
  hold(on) {
    this.holds = Math.max(0, this.holds + (on ? 1 : -1));
    this.root.classList.toggle('is-busy', this.holds > 0);
  }

  openNote(id) {
    if (this.view !== 'list' || this.holds) return;
    if (this.list.searching) this.list.endSearch();
    this.note.open(id);
    this.push();
  }

  /* + on the list: a clean page, written on at once. */
  newNote() {
    if (this.view !== 'list' || this.holds) return;
    if (this.list.searching) this.list.endSearch();
    this.note.open(null);
    this.push({ write: true });
  }

  async slide(forward, animated) {
    if (!animated || reducedMotion()) return;
    this.hold(true);
    const width = this.pages.clientWidth;
    const here = 'translate3d(0, 0, 0)';
    const at = (x) => `translate3d(${x}px, 0, 0)`;
    const options = {
      duration: PUSH, easing: UIKIT_EASE, fill: 'both', direction: forward ? 'normal' : 'reverse',
    };
    /* Written for a push; a pop is the same thing backwards. */
    const anims = [
      this.listPage.animate([{ transform: here }, { transform: at(-width) }], options),
      this.notePage.animate([{ transform: at(width) }, { transform: here }], options),
      this.listTitle.animate(
        [{ transform: here, opacity: 1 }, { transform: at(-width * 0.35), opacity: 0 }], options),
      this.noteTitle.animate(
        [{ transform: at(width * 0.5), opacity: 0 }, { transform: here, opacity: 1 }], options),
      this.back.animate(
        [{ transform: at(width * 0.35), opacity: 0 }, { transform: here, opacity: 1 }], options),
    ];
    await settled(anims, PUSH);
    anims.forEach((a) => a.cancel());
    this.hold(false);
  }

  /* The note comes in from the right. `write` puts the caret on it first,
     which raises the keyboard as the page comes in. */
  async push({ animated = true, write = false } = {}) {
    if (this.view === 'note') return;
    this.view = 'note';
    this.listItem.hidden = false;
    this.noteItem.hidden = false;
    this.notePage.classList.remove('is-away');
    this.layoutBar();
    if (write) this.note.focus();
    await this.slide(true, animated);
    this.listItem.hidden = true;
    this.listPage.classList.add('is-away');
    this.layoutBar();
  }

  /* Notes, the Back button: what was written is kept, and the list comes
     back from the left with the row that opened the note letting go. */
  async pop({ animated = true } = {}) {
    if (this.view !== 'note') return;
    this.note.blur();
    this.note.commit();
    this.view = 'list';
    this.listItem.hidden = false;
    this.listPage.classList.remove('is-away');
    this.layoutBar();
    await this.slide(false, animated);
    this.noteItem.hidden = true;
    this.notePage.classList.add('is-away');
    this.layoutBar();
    this.list.deselect();
  }

  /* ---------------------------------------------------------------- life */

  /* A Spotlight result asked for a note (js/notes-store.js): it is shown,
     with no push -- the app arrives already on it. */
  checkRequest() {
    const id = takeRequestedNote();
    if (id === null || !getNote(id)) return;
    if (this.list.searching) this.list.endSearch();
    if (this.view === 'note') {
      this.note.blur();
      this.note.commit();
    }
    this.note.open(id);
    if (this.view === 'list') this.push({ animated: false });
  }

  /* "Today" is yesterday's by morning. */
  refreshDates() {
    this.list.render();
    this.note.stamp();
  }

  /* Home: what is on the page is kept before the app goes under. */
  suspend() {
    if (this.view === 'note') this.note.commit();
  }

  resume() {
    this.relayout();
    this.refreshDates();
    this.checkRequest();
  }

  destroy() {
    if (this.view === 'note') this.note.commit();
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onHide);
    window.removeEventListener('pagehide', this.onHide);
    this.stops.forEach((stop) => stop());
    window.clearTimeout(this.note.saveTimer);
  }
}

let app = null;

export default {
  /* Info.plist: UIStatusBarStyleOpaqueBlack. */
  statusBar: '#000000',

  mount(root, ctx) {
    app = new NotesApp(root, ctx);
    return app.ready;
  },

  suspend() {
    if (app) app.suspend();
  },

  resume() {
    if (app) app.resume();
  },

  unmount() {
    if (app) app.destroy();
    app = null;
  },
};
