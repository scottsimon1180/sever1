/* The list of notes: NotesListController's table on the pad.
 *
 * A row is a note's title and when it was last changed, the one last
 * changed first. The table's header is the search field, which rests out
 * of sight above the first row and is pulled down into view, as the guide
 * says: "scroll to the top of the list to reveal the search field".
 *
 * A swipe across a row, either way, offers Delete in place of its date; a
 * touch anywhere else takes the offer back.
 *
 * Searching is UISearchDisplayController's: the list rides up over the bar
 * (notes.css), the notes lie under a dim until something is typed, and
 * then the rows are the notes that hold it. A row tapped there ends the
 * search on its way to the note -- on the phone the results were still
 * there to come back to, which this does not do.
 */

import { UIKIT_EASE, reducedMotion, settled } from '../../js/motion.js';
import { allNotes, deleteNote, searchNotes, titleOf } from '../../js/notes-store.js';
import { SLOP, escapeHtml, onTap } from './taps.js';

/* Judgements. */
const OFFER = 200;      // ms: Delete sliding in, and out
const COLLAPSE = 280;   // ms: a deleted row closing up

export class NotesList {
  /* hooks: {
       open(id, row)     a row was tapped
       searching(on)     the search field took, or gave up, the screen
       when(stamp)       a stamp as the list's date column says it
     } */
  constructor(page, hooks) {
    this.page = page;
    this.hooks = hooks;
    this.searching = false;
    this.offered = null;     // the row offering Delete, if any
    this.count = 0;

    page.classList.add('notes-list');
    page.innerHTML =
      '<div class="notes-edge notes-edge--top"></div>' +
      '<div class="notes-edge notes-edge--bottom"></div>' +
      '<div class="notes-list__scroll">' +
        '<div class="notes-list__content">' +
          '<div class="notes-search" role="search">' +
            '<label class="notes-search__field">' +
              '<span class="notes-search__glass" aria-hidden="true"></span>' +
              '<input class="notes-search__input" type="search" inputmode="none" placeholder="Search" aria-label="Search notes" ' +
                'autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="search">' +
              '<button class="notes-search__clear" type="button" aria-label="Clear search" hidden></button>' +
            '</label>' +
            '<button class="notes-search__cancel" type="button">Cancel</button>' +
          '</div>' +
          '<div class="notes-list__gap"></div>' +
          '<ul class="notes-list__ruled"></ul>' +
        '</div>' +
      '</div>' +
      '<div class="notes-list__dim"></div>';

    this.scroll = page.querySelector('.notes-list__scroll');
    this.search = page.querySelector('.notes-search');
    this.input = page.querySelector('.notes-search__input');
    this.clear = page.querySelector('.notes-search__clear');
    this.gap = page.querySelector('.notes-list__gap');
    this.rows = page.querySelector('.notes-list__ruled');
    this.dim = page.querySelector('.notes-list__dim');
    this.wire();
    this.render();
    this.rest();
  }

  wire() {
    /* A row opens its note -- unless a row is offering Delete, when the
       touch only takes the offer back. */
    onTap(this.rows, (row) => {
      this.hooks.open(Number(row.dataset.id), row);
      return true;
    }, {
      selector: '.notes-row',
      accept: (row, event) => !this.took(event) && !event.target.closest('.notes-row__delete'),
    });

    onTap(this.rows, (button) => this.remove(button.closest('.notes-row')),
      { selector: '.notes-row__delete', hold: 0 });

    this.rows.addEventListener('pointerdown', (event) => this.onDown(event));
    /* Before anything else sees it: a touch outside the offered row's
       Delete takes the offer back, and that is all that touch does. */
    this.page.addEventListener('pointerdown', (event) => {
      if (!this.offered || event.target.closest('.notes-row__delete')) return;
      this.spent = event.timeStamp;
      this.retract();
    }, { capture: true });
    this.scroll.addEventListener('scroll', () => this.retract(), { passive: true });

    this.input.addEventListener('focus', () => this.beginSearch());
    this.input.addEventListener('input', () => this.render());
    this.input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') this.input.blur();
      if (event.key === 'Escape') {
        event.stopPropagation();
        this.endSearch();
      }
    });
    /* The clear button must not take the focus from the field: on a desktop
       a click on it would, and the keyboard would go down and come straight
       back up. */
    this.clear.addEventListener('pointerdown', (event) => event.preventDefault());
    onTap(this.clear, () => {
      this.input.value = '';
      this.render();
      this.input.focus();
    }, { hold: 0 });
    onTap(this.search.querySelector('.notes-search__cancel'), () => this.endSearch(), { hold: 0 });
    onTap(this.dim, () => this.endSearch(), { hold: 0 });
  }

  /* The rows, from the store: every note, or while searching the ones that
     hold what has been typed. */
  render() {
    const query = this.searching ? this.input.value.trim() : '';
    const all = allNotes();
    const notes = this.searching ? (query ? searchNotes(query) : all) : all;
    this.count = all.length;
    this.offered = null;

    const empty = !this.searching && !all.length;
    const filled = this.page.classList.contains('is-empty') && !empty;
    this.page.classList.toggle('is-empty', empty);
    this.search.hidden = empty;
    this.gap.hidden = empty || this.searching;
    this.clear.hidden = !this.input.value;
    this.dim.classList.toggle('is-on', this.searching && !query);

    let html = notes.map((note) =>
      `<li class="notes-row" data-id="${note.id}" role="button" tabindex="0">` +
        `<span class="notes-row__title">${escapeHtml(titleOf(note.text))}</span>` +
        `<span class="notes-row__date">${escapeHtml(this.hooks.when(note.modified))}</span>` +
        '<span class="notes-row__arrow" aria-hidden="true"></span>' +
      '</li>').join('');
    if (empty) html += '<p class="notes-list__empty">No Notes</p>';
    else if (this.searching && query && !notes.length) html += '<p class="notes-list__empty">No Results</p>';
    this.rows.innerHTML = html;
    /* Its first note gives the list a search field, which starts hidden. */
    if (filled && !this.searching) this.rest();
  }

  /* Where the list rests: the search field just out of sight. */
  rest() {
    this.scroll.scrollTop = this.search.hidden ? 0 : this.search.offsetHeight;
  }

  /* The list is back in view: the row that opened a note lets go, fading
     as UIKit deselected one. */
  deselect() {
    this.rows.querySelectorAll('.is-pressed').forEach((row) => row.classList.remove('is-pressed'));
  }

  /* ------------------------------------------------------------- search */

  beginSearch() {
    if (this.searching) return;
    this.searching = true;
    this.hooks.searching(true);
    this.render();
    this.scroll.scrollTop = 0;
  }

  endSearch() {
    if (!this.searching) return;
    this.searching = false;
    this.input.value = '';
    this.input.blur();
    this.hooks.searching(false);
    this.render();
    this.rest();
  }

  /* ---------------------------------------------------- swipe to delete */

  /* This touch has already been used up, taking an offer of Delete back. */
  took(event) {
    return this.spent === event.timeStamp;
  }

  onDown(event) {
    const row = event.target.closest('.notes-row');
    if (!row || this.offered || this.took(event)) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const wiring = new AbortController();
    const { clientX: x0, clientY: y0, pointerId } = event;
    const done = () => wiring.abort();
    window.addEventListener('pointermove', (move) => {
      if (move.pointerId !== pointerId) return;
      const dx = Math.abs(move.clientX - x0);
      const dy = Math.abs(move.clientY - y0);
      if (dy >= SLOP && dy > dx) return done();     // a scroll
      if (dx < SLOP * 2 || dx < dy * 2) return undefined;
      done();
      this.offer(row);
      return undefined;
    }, { signal: wiring.signal });
    window.addEventListener('pointerup', done, { signal: wiring.signal });
    window.addEventListener('pointercancel', done, { signal: wiring.signal });
  }

  offer(row) {
    if (this.offered || !row.isConnected) return;
    this.offered = row;
    row.classList.add('is-deleting');
    row.classList.remove('is-pressed');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'notes-row__delete';
    button.textContent = 'Delete';
    row.appendChild(button);
    if (!reducedMotion()) {
      button.animate([{ transform: 'translate3d(120%, 0, 0)' }, { transform: 'translate3d(0, 0, 0)' }],
        { duration: OFFER, easing: UIKIT_EASE });
    }
  }

  retract() {
    const row = this.offered;
    if (!row) return;
    this.offered = null;
    row.classList.remove('is-deleting');
    const button = row.querySelector('.notes-row__delete');
    if (!button) return;
    if (reducedMotion()) {
      button.remove();
      return;
    }
    const out = button.animate([{ transform: 'translate3d(0, 0, 0)' }, { transform: 'translate3d(120%, 0, 0)' }],
      { duration: OFFER, easing: UIKIT_EASE, fill: 'forwards' });
    settled([out], OFFER).then(() => button.remove());
  }

  /* Delete was tapped: the row closes up, the rows below rising into its
     place, and then the note is gone from the store, which redraws the
     list. */
  async remove(row) {
    if (!row || this.removing) return;
    this.removing = true;
    this.offered = null;
    const id = Number(row.dataset.id);
    if (!reducedMotion()) {
      const height = row.offsetHeight;
      const shut = row.animate(
        [{ height: `${height}px`, opacity: 1 }, { height: '0px', opacity: 0 }],
        { duration: COLLAPSE, easing: UIKIT_EASE, fill: 'forwards' });
      await settled([shut], COLLAPSE);
    }
    this.removing = false;
    if (!deleteNote(id)) this.render();
  }
}
