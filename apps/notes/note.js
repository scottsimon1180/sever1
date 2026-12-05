/* A note: NotesDisplayController's page of the pad.
 *
 * A page -- a leaf -- is when the note was last changed, across its top,
 * and its text on the rules below, in one scrolling piece. Under it, fixed
 * to the pad, are the four glyphs: the note before, share, delete, the note
 * after. "Before" is the one above it in the list, the more lately changed.
 *
 * A tap on the page starts writing, on the simulator's own keyboard
 * (js/keyboard.js; never the phone's -- the page is marked inputmode="none");
 * the bar's + is Done until the keyboard goes. What is written is kept as it is typed
 * and again when the writing stops (MobileNotes kept an autosave timer). A
 * page with nothing on it is not a note: a new one joins the list with its
 * first letter, and one whose text is all rubbed out leaves it when the
 * writing stops (the binary's "deleting empty note in ...setEditing:").
 *
 * Turning to another note curls this page up off the pad, or brings the
 * other down over it; deleting one, once the sheet has been answered, lifts
 * the trash's lid and throws the page in (effects.js).
 */

import { formatTimeOfDay, now } from '../../js/clock.js';
import { pause } from '../../js/motion.js';
import {
  allNotes, createNote, deleteNote, getNote, titleOf, updateNote,
} from '../../js/notes-store.js';
import { relativeDay, shortDate } from './dates.js';
import { curlPage, openLid, suckPage } from './effects.js';
import { confirmDelete, showShareSheet } from './sheets.js';
import { onTap } from './taps.js';

/* A judgement: how long after the last letter the note is kept. */
const SAVE = 1200;
/* How long the lid stands open before the page goes in. */
const LID = 180;

const TOOLS = [
  ['previous', 'Previous note', 0],
  ['share', 'Share', 1],
  ['trash', 'Delete', 2],
  ['next', 'Next note', 3],
];

/* Put text on the clipboard, inside a tap. */
function copyText(text) {
  const old = () => {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
    document.body.appendChild(field);
    field.select();
    try {
      document.execCommand('copy');
    } catch {
      /* Nothing more to try. */
    }
    field.remove();
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(old);
  else old();
}

export class NoteView {
  /* hooks: {
       root           the app's root, which a sheet covers whole
       title(text)    the note's title changed
       editing(on)    writing began, or stopped
       busy(on)       a page is turning: nothing takes a touch
       emptied()      the last note was deleted
     } */
  constructor(page, hooks) {
    this.page = page;
    this.hooks = hooks;
    this.leaf = null;
    this.busy = false;
    this.saveTimer = 0;

    page.classList.add('notes-note');
    page.innerHTML =
      '<div class="notes-leaves"></div>' +
      '<div class="notes-edge notes-edge--top"></div>' +
      '<div class="notes-foot"></div>' +
      '<div class="notes-tools">' +
        TOOLS.map(([id, label, at]) =>
          `<button class="notes-tool notes-tool--${id}" type="button" data-tool="${id}" ` +
            `aria-label="${label}" style="--at:${at - 1.5}">` +
            `<span class="notes-tool__glyph">${id === 'trash' ? '<span class="notes-tool__lid"></span>' : ''}</span>` +
          '</button>').join('') +
      '</div>';
    this.leaves = page.querySelector('.notes-leaves');
    this.tools = page.querySelector('.notes-tools');
    this.tool = Object.fromEntries(TOOLS.map(([id]) => [id, page.querySelector(`.notes-tool--${id}`)]));

    onTap(this.tools, (button) => {
      const what = button.dataset.tool;
      if (what === 'previous') this.go(-1);
      else if (what === 'next') this.go(1);
      else if (what === 'share') this.share();
      else this.trash();
    }, { selector: '.notes-tool', hold: 0 });

    this.open(null);
  }

  /* ------------------------------------------------------------- leaves */

  makeLeaf(note) {
    const el = document.createElement('div');
    el.className = 'notes-leaf';
    el.innerHTML =
      '<div class="notes-leaf__scroll"><div class="notes-leaf__content">' +
        '<div class="notes-leaf__head">' +
          '<span class="notes-leaf__day"></span>' +
          '<span class="notes-leaf__date"></span>' +
          '<span class="notes-leaf__time"></span>' +
        '</div>' +
        '<div class="notes-leaf__body">' +
          '<textarea class="notes-leaf__text" inputmode="none" aria-label="Note" autocapitalize="sentences" ' +
            'autocorrect="on" spellcheck="true"></textarea>' +
        '</div>' +
      '</div></div>';
    const leaf = {
      el,
      id: note ? note.id : null,
      scroll: el.querySelector('.notes-leaf__scroll'),
      body: el.querySelector('.notes-leaf__body'),
      text: el.querySelector('.notes-leaf__text'),
      day: el.querySelector('.notes-leaf__day'),
      date: el.querySelector('.notes-leaf__date'),
      time: el.querySelector('.notes-leaf__time'),
    };
    leaf.text.value = note ? note.text : '';

    leaf.text.addEventListener('input', () => {
      if (leaf !== this.leaf) return;
      this.autosize();
      this.revealCaret();
      this.hooks.title(this.title());
      this.updateTools();
      window.clearTimeout(this.saveTimer);
      this.saveTimer = window.setTimeout(() => this.keep(), SAVE);
    });
    leaf.text.addEventListener('focus', () => {
      if (leaf === this.leaf) this.hooks.editing(true);
    });
    leaf.text.addEventListener('blur', () => {
      if (leaf !== this.leaf) return;
      this.commit();
      this.hooks.editing(false);
    });
    /* Escape is Home on a desktop (js/app-host.js); in the middle of a note
       it is Done. */
    leaf.text.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      leaf.text.blur();
    });
    return leaf;
  }

  /* The page in front is now this leaf, already on the pad. */
  adopt(leaf) {
    this.leaf = leaf;
    this.mirror = null;
    this.stamp();
    this.autosize();
    this.updateTools();
    this.hooks.title(this.title());
  }

  /* Show a note, or with null a clean page, at once. */
  open(id) {
    window.clearTimeout(this.saveTimer);
    const leaf = this.makeLeaf(id === null ? null : getNote(id));
    this.leaves.replaceChildren(leaf.el);
    this.adopt(leaf);
  }

  get noteId() {
    return this.leaf.id;
  }

  title() {
    return titleOf(this.leaf.text.value) || 'New Note';
  }

  isBlank() {
    return !this.leaf.text.value.trim();
  }

  /* ------------------------------------------------------------ writing */

  focus() {
    this.leaf.text.focus({ preventScroll: true });
  }

  /* Done. The blur commits. */
  blur() {
    if (document.activeElement === this.leaf.text) this.leaf.text.blur();
  }

  /* Keep what has been typed so far. A page gone blank is left alone until
     the writing stops: its note may yet get its words back. */
  keep() {
    window.clearTimeout(this.saveTimer);
    const { leaf } = this;
    const text = leaf.text.value;
    if (!text.trim()) return;
    if (leaf.id) updateNote(leaf.id, text);
    else leaf.id = createNote(text).id;
    this.stamp();
    this.updateTools();
  }

  /* The writing has stopped, or the page is being left: keep it, and if
     there is nothing on it, it is no longer a note. */
  commit() {
    this.keep();
    const { leaf } = this;
    if (leaf.text.value.trim() || !leaf.id) return;
    const { id } = leaf;
    leaf.id = null;
    deleteNote(id);
    this.stamp();
    this.updateTools();
  }

  /* The field is as tall as its text, so the page scrolls rather than the
     field. Left to itself it fills the page. */
  autosize() {
    const { text, scroll } = this.leaf;
    const top = scroll.scrollTop;
    text.style.height = 'auto';
    const need = text.scrollHeight;
    if (need > text.clientHeight) text.style.height = `${need}px`;
    scroll.scrollTop = top;
  }

  /* Keep the line being written in view: above the keyboard, and below the
     bar. A textarea will not say where its caret is, so the text up to it
     is set again in a copy of the field and the end of that is measured. */
  revealCaret() {
    const { text, scroll, body } = this.leaf;
    if (document.activeElement !== text) return;
    if (!this.mirror) {
      this.mirror = document.createElement('div');
      this.mirror.className = 'notes-leaf__text notes-leaf__mirror';
      body.appendChild(this.mirror);
    }
    this.mirror.textContent = text.value.slice(0, text.selectionStart);
    const mark = document.createElement('span');
    mark.textContent = '​';
    this.mirror.appendChild(mark);
    const line = parseFloat(getComputedStyle(text).lineHeight) || 24;
    const top = body.offsetTop + mark.offsetTop;
    const foot = top + line;
    /* With the keyboard up the page ends at it, the glyphs somewhere
       beneath. With none -- a desktop -- the glyphs are still there, and
       the line is kept clear of them instead. */
    const covered = parseFloat(this.hooks.root.style.getPropertyValue('--kb')) > 0;
    const room = scroll.clientHeight - (covered ? 0 : this.tools.offsetHeight);
    if (foot + line / 2 > scroll.scrollTop + room) {
      scroll.scrollTop = foot + line / 2 - room;
    } else if (top - line < scroll.scrollTop) {
      scroll.scrollTop = Math.max(0, top - line);
    }
    this.mirror.textContent = '';
  }

  /* -------------------------------------------------- the head and tools */

  /* When it was last changed; for a page not yet a note, now. */
  stamp(leaf = this.leaf) {
    const today = now();
    const note = leaf.id ? getNote(leaf.id) : null;
    const when = note ? note.modified : today.getTime();
    leaf.day.textContent = relativeDay(when, today);
    leaf.date.textContent = shortDate(when, today);
    leaf.time.textContent = formatTimeOfDay(new Date(when));
  }

  /* Where this note stands in the list, and so which way there is to go.
     A page not yet a note stands before the first. */
  updateTools() {
    const { leaf } = this;
    const notes = allNotes();
    const at = leaf.id ? notes.findIndex((note) => note.id === leaf.id) : -1;
    const written = !this.isBlank();
    const able = {
      previous: at > 0,
      next: leaf.id ? at < notes.length - 1 : notes.length > 0,
      share: written,
      trash: written,
    };
    TOOLS.forEach(([id]) => this.tool[id].classList.toggle('is-disabled', !able[id]));
  }

  /* ------------------------------------------------------ turning pages */

  setBusy(on) {
    this.busy = on;
    this.hooks.busy(on);
  }

  /* The note before (-1) or after (+1) this one. */
  async go(delta) {
    if (this.busy) return;
    this.blur();
    this.commit();
    const notes = allNotes();
    const { leaf } = this;
    const at = leaf.id ? notes.findIndex((note) => note.id === leaf.id) : -1;
    const target = leaf.id ? notes[at + delta] : (delta > 0 ? notes[0] : null);
    if (!target) return;
    await this.turn(this.makeLeaf(target), delta < 0);
  }

  /* A clean page, for a new note. It comes down over this one like the
     page before -- it will be the first in the list -- and is written on at
     once. That it turns that way is a judgement. */
  async newPage() {
    if (this.busy) return;
    if (this.isBlank()) {
      this.focus();
      return;
    }
    this.blur();
    this.commit();
    const turning = this.turn(this.makeLeaf(null), true);
    /* The focus is what raises the keyboard. */
    this.focus();
    await turning;
  }

  /* Forward, this page curls up off the one coming; back, the one coming
     is laid down over this. */
  async turn(incoming, back) {
    this.setBusy(true);
    const outgoing = this.leaf;
    if (back) this.leaves.appendChild(incoming.el);
    else this.leaves.insertBefore(incoming.el, outgoing.el);
    this.adopt(incoming);
    await curlPage(this.leaves, back ? incoming.el : outgoing.el, { reverse: back });
    outgoing.el.remove();
    this.setBusy(false);
  }

  /* ----------------------------------------------------------- the trash */

  async trash() {
    if (this.busy || this.isBlank()) return;
    this.blur();
    this.commit();
    const { leaf } = this;
    this.setBusy(true);
    const sure = await confirmDelete(this.hooks.root);
    /* Another note may have been put on the pad while the sheet was up --
       Spotlight asked for one. The sheet was not about that note. */
    if (!sure || !leaf.id || leaf !== this.leaf) {
      this.setBusy(false);
      return;
    }

    /* What shows once it is gone: the note after it, or failing that the
       one before, or a clean page on the way back to an empty list. */
    const notes = allNotes();
    const at = notes.findIndex((note) => note.id === leaf.id);
    const target = notes[at + 1] || notes[at - 1] || null;
    const incoming = this.makeLeaf(target);
    this.leaves.insertBefore(incoming.el, leaf.el);
    /* It shows as the page goes: it wears its date already. */
    this.stamp(incoming);

    const trash = this.tool.trash;
    const shut = openLid(trash.querySelector('.notes-tool__lid'));
    await pause(LID);
    await suckPage(leaf.el, {
      x: trash.offsetLeft + trash.offsetWidth / 2,
      y: this.tools.offsetTop + trash.offsetTop + trash.offsetHeight * 0.4,
    });
    deleteNote(leaf.id);
    leaf.el.remove();
    this.adopt(incoming);
    await shut();
    this.setBusy(false);
    if (!target) this.hooks.emptied();
  }

  /* --------------------------------------------------------------- share */

  async share() {
    if (this.busy || this.isBlank()) return;
    this.blur();
    this.commit();
    const text = this.leaf.text.value;
    this.setBusy(true);
    const done = showShareSheet(this.hooks.root, { copy: () => copyText(text) });
    /* The sheet itself still takes touches: it lies outside the pages. */
    await done;
    this.setBusy(false);
  }
}
