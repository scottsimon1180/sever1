/* Spotlight.
 *
 * It searches what is actually on the Home screen, so deleting an app takes
 * it out of the results too. The input pipeline launches a result when tapped.
 *
 * It searches the notes as well (js/notes-store.js), as iOS 6's did: after
 * the apps, each note that holds the words typed, under its title, with the
 * rest of it run on beneath -- the guide's own picture of Spotlight has two
 * (refrence/web screenshots/notes/apple-guide-ios6.1-spotlight.png). A
 * group's icon stands on its first row only. A note's row carries its id,
 * and opens Notes on that note (main.js's launch).
 */

import { appName } from './apps.js';
import { resultTile, escapeHtml } from './icon-view.js';
import { searchNotes, summaryOf, titleOf } from './notes-store.js';

export class Spotlight {
  constructor(refs, springboard, ctx = {}) {
    this.refs = refs;
    this.springboard = springboard;
    this.ctx = ctx;
    this.refs.spotlight.inert = true;
    this.wire();
  }

  wire() {
    this.refs.input.addEventListener('input', () => this.search());
    /* Search puts the keyboard away and leaves what was found. */
    this.refs.input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') this.refs.input.blur();
    });
    /* So does a finger that starts down the list. */
    this.refs.results.addEventListener('scroll', () => {
      if (this.refs.results.scrollTop > 0) this.refs.input.blur();
    }, { passive: true });
    /* The clear button must not take the focus from the field: on a desktop
       a click on it would, and the keyboard would go down and come straight
       back up. */
    this.refs.clear.addEventListener('pointerdown', (event) => event.preventDefault());
    this.refs.clear.addEventListener('pointerup', () => {
      this.refs.input.value = '';
      this.search();
      this.refs.input.focus();
    });
  }

  search() {
    const query = this.refs.input.value.trim().toLowerCase();
    this.refs.clear.hidden = query.length === 0;

    if (!query) {
      this.refs.results.innerHTML = '';
      return;
    }

    /* Spotlight matches the start of a word, not any run of letters, so
       "ca" finds Calendar and Camera but not Podcasts. Each word typed must
       start one of the name's, as it must for a note: "game c" and "game
       center" find Game Center, which one word set against another never
       did. */
    const terms = query.split(/[^a-z0-9]+/).filter(Boolean);
    const matches = this.springboard
      .installed()
      .map((id) => ({ id, name: appName(id) }))
      .filter(({ name }) => {
        const words = name.toLowerCase().split(/[^a-z0-9]+/);
        return terms.length > 0 && terms.every((term) => words.some((word) => word.startsWith(term)));
      })
      .sort((a, b) => {
        const aStarts = a.name.toLowerCase().startsWith(query);
        const bStarts = b.name.toLowerCase().startsWith(query);
        if (aStarts !== bStarts) return aStarts ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

    const apps = matches.map(({ id, name }) =>
      `<li class="result" data-app="${id}">${resultTile(id, this.ctx)}<span>${escapeHtml(name)}</span></li>`);

    /* Notes, by the same rule: the start of a word, anywhere in a note. */
    const notes = searchNotes(query, { words: true }).map((note, index) => {
      const summary = summaryOf(note.text);
      return `<li class="result result--note" data-app="notes" data-note="${note.id}">` +
        (index === 0 ? resultTile('notes', this.ctx) : '<span class="result__tile"></span>') +
        '<span class="result__text">' +
          `<span class="result__title">${escapeHtml(titleOf(note.text))}</span>` +
          (summary ? `<span class="result__summary">${escapeHtml(summary)}</span>` : '') +
        '</span>' +
      '</li>';
    });

    this.refs.results.innerHTML = apps.length || notes.length
      ? apps.concat(notes).join('')
      : '<li class="results__empty">No Results</li>';
  }

  open() {
    this.refs.spotlight.inert = false;
    this.refs.spotlight.setAttribute('aria-hidden', 'false');
    this.refs.input.focus({ preventScroll: true });
  }

  close() {
    this.refs.spotlight.inert = true;
    this.refs.spotlight.setAttribute('aria-hidden', 'true');
    this.refs.input.blur();
    this.refs.input.value = '';
    this.search();
  }
}
