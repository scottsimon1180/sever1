/* The notes: what the Notes app keeps, what Spotlight searches, and the font
 * Settings > Notes chooses.
 *
 * A shared service, like the clock and the wallpapers, because three things
 * read it and none of them may import another: the app (apps/notes/), which
 * writes it; Spotlight (js/spotlight.js), which finds notes from the Home
 * screen; and Settings (apps/settings/notes-page.js), which sets the font.
 *
 * The notes are data, not a setting, so they are kept under a key of their
 * own that Reset All Settings (js/storage.js, every `ios6.` key) leaves
 * alone, as it left a phone's notes. The font is a setting and goes with the
 * rest. Storage can be missing or full; every access is guarded and the app
 * runs without it, its notes then lasting as long as the page.
 *
 * A note is its text and two times. Its title is its first line that has
 * anything on it, as MobileNotes' schema keeps one beside each body. The
 * times are the phone's own clock (js/clock.js), whose Date is wall-clock
 * time in local fields: read a stamp's fields through `new Date(stamp)`,
 * and never compare one with the real Date.now().
 */

import { now } from './clock.js';

const KEY = 'ios6data.notes';
const FONT_KEY = 'ios6.notes.font';

/* Settings > Notes > Font, in the order the device lists them. Noteworthy
   is what a new phone had. */
export const NOTE_FONTS = [
  { id: 'noteworthy', name: 'Noteworthy' },
  { id: 'helvetica', name: 'Helvetica' },
  { id: 'markerfelt', name: 'Marker Felt' },
];
const DEFAULT_FONT = 'noteworthy';

let notes = null;      // newest first, once loaded
let nextId = 1;
const listeners = new Set();
const fontListeners = new Set();

const byNewest = (a, b) => b.modified - a.modified || b.id - a.id;

function load() {
  if (notes) return;
  notes = [];
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    stored = null;
  }
  const list = stored && Array.isArray(stored.notes) ? stored.notes : [];
  const seen = new Set();
  list.forEach((raw) => {
    if (!raw || typeof raw.text !== 'string' || !raw.text.trim()) return;
    if (!Number.isInteger(raw.id) || raw.id < 1 || seen.has(raw.id)) return;
    seen.add(raw.id);
    const modified = Number.isFinite(raw.modified) ? raw.modified : now().getTime();
    const created = Number.isFinite(raw.created) ? raw.created : modified;
    notes.push({ id: raw.id, text: raw.text, created, modified });
  });
  notes.sort(byNewest);
  nextId = Math.max(0, ...notes.map((note) => note.id)) + 1;
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ notes }));
  } catch {
    /* Full, or not there: the notes last as long as the page does. */
  }
}

function changed() {
  save();
  listeners.forEach((fn) => fn());
}

/* A note's title: its first line with anything on it. */
export function titleOf(text) {
  const line = String(text).split('\n').find((part) => part.trim());
  return line ? line.trim() : '';
}

/* What follows the title, run together: Spotlight's second line. */
export function summaryOf(text) {
  const lines = String(text).split('\n');
  const first = lines.findIndex((part) => part.trim());
  return first < 0 ? '' : lines.slice(first + 1).join(' ').replace(/\s+/g, ' ').trim();
}

/* Every note, the one last changed first. A copy: the order is the store's
   to keep. */
export function allNotes() {
  load();
  return notes.slice();
}

export function getNote(id) {
  load();
  return notes.find((note) => note.id === id) || null;
}

/* A new note. Only ever one with something in it: an empty page is not a
   note until it is written on. */
export function createNote(text) {
  load();
  const stamp = now().getTime();
  const note = { id: nextId, text, created: stamp, modified: stamp };
  nextId += 1;
  notes.unshift(note);
  notes.sort(byNewest);
  changed();
  return note;
}

/* New text for a note, which makes it the one last changed. The same text
   changes nothing, its place in the list included. */
export function updateNote(id, text) {
  const note = getNote(id);
  if (!note || note.text === text) return note;
  note.text = text;
  note.modified = now().getTime();
  notes.sort(byNewest);
  changed();
  return note;
}

export function deleteNote(id) {
  load();
  const at = notes.findIndex((note) => note.id === id);
  if (at < 0) return false;
  notes.splice(at, 1);
  changed();
  return true;
}

export function onNotesChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const fold = (value) =>
  String(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/* The notes holding `query`, newest first.

   Inside Notes the search field finds any run of letters, anywhere in a
   note. From the Home screen, `words`, Spotlight finds the start of a word,
   as it does for an app's name: "park" finds "Central Park" and "parking",
   never "spark". */
export function searchNotes(query, { words = false } = {}) {
  load();
  const wanted = fold(query).trim();
  if (!wanted) return [];
  if (!words) return notes.filter((note) => fold(note.text).includes(wanted));
  const terms = wanted.split(/\s+/);
  return notes.filter((note) => {
    const found = fold(note.text).split(/[^\p{L}\p{N}]+/u);
    return terms.every((term) => found.some((word) => word.startsWith(term)));
  });
}

/* The note a Spotlight result asked for. SpringBoard leaves it here on its
   way to opening the app, which takes it when it comes to the front. */
let requested = null;

export function requestNote(id) {
  requested = Number.isInteger(id) ? id : null;
}

export function takeRequestedNote() {
  const id = requested;
  requested = null;
  return id;
}

/* The font: `ios6.notes.font`. */
let font = null;

export function noteFont() {
  if (font) return font;
  let stored = null;
  try {
    stored = localStorage.getItem(FONT_KEY);
  } catch {
    stored = null;
  }
  font = NOTE_FONTS.some((choice) => choice.id === stored) ? stored : DEFAULT_FONT;
  return font;
}

export function setNoteFont(id) {
  if (!NOTE_FONTS.some((choice) => choice.id === id) || id === noteFont()) return;
  font = id;
  try {
    if (id === DEFAULT_FONT) localStorage.removeItem(FONT_KEY);
    else localStorage.setItem(FONT_KEY, id);
  } catch {
    /* It lasts as long as the page. */
  }
  fontListeners.forEach((fn) => fn(id));
}

export function onNoteFontChange(fn) {
  fontListeners.add(fn);
  return () => fontListeners.delete(fn);
}
