/* The list a sound is chosen from: an alarm's Sound page, and the timer's
 * When Timer Ends.
 *
 * As on the captures (alarm-sound-list-640x1136.jpg, and iOS 5's of When
 * Timer Ends): a grouped table -- Buy More Tones; for an alarm, Songs with
 * "Pick a song"; the tones in a card of their own, the chosen one checked;
 * and for the timer, last and alone, Stop Playing.
 *
 * A tap on a tone chooses it and plays it once, as the phone let it be
 * heard. Buy More Tones and Pick a song light and do nothing: the simulator
 * has no store and no music (the owner's rule for what it cannot do yet).
 *
 * The tones are js/tones.js's -- one for now.
 */

import { STOP_PLAYING } from '../../js/clock-store.js';
import { TONES, playTone } from '../../js/tones.js';
import { escapeHtml, onTap } from './taps.js';

const row = (label, attrs = '', extra = '') =>
  `<li class="clock-cell" role="button" tabindex="0" ${attrs}>` +
    `<span class="clock-cell__label t t--bold">${escapeHtml(label)}</span>${extra}</li>`;

/* The tone being tried, and the way to stop it. Never js/tones.js's
   stopTone(): that stops whatever is playing, and an alarm going off is the
   ringer's to stop, not Clock's. */
let quietTrial = () => {};

export function hushTrial() {
  quietTrial();
  quietTrial = () => {};
}

const CHECK = '<span class="clock-cell__check" aria-hidden="true"></span>';
const CHEVRON = '<span class="clock-cell__chevron" aria-hidden="true"></span>';

/* options: { selected, songs, stopPlaying, onChoose(id) }. Returns
   { el, quiet() }: the scrolling page, and the way to hush it on leaving. */
export function soundList({ selected, songs = false, stopPlaying = false, onChoose }) {
  const el = document.createElement('div');
  el.className = 'clock-grouped';
  el.innerHTML =
    '<div class="clock-grouped__content">' +
      `<ul class="clock-group">${row('Buy More Tones', 'data-idle')}</ul>` +
      (songs
        ? '<h2 class="clock-group__header t t--bold">Songs</h2>' +
          `<ul class="clock-group">${row('Pick a song', 'data-idle', CHEVRON)}</ul>` +
          '<h2 class="clock-group__header t t--bold">Ringtones</h2>'
        : '') +
      `<ul class="clock-group">${TONES.map((tone) => row(tone.name, `data-sound="${tone.id}"`, CHECK)).join('')}</ul>` +
      (stopPlaying ? `<ul class="clock-group">${row('Stop Playing', `data-sound="${STOP_PLAYING}"`, CHECK)}</ul>` : '') +
    '</div>';

  let chosen = selected;
  const mark = () => {
    el.querySelectorAll('[data-sound]').forEach((cell) => {
      cell.classList.toggle('is-checked', cell.dataset.sound === chosen);
    });
  };
  mark();

  onTap(el, (cell) => {
    if (cell.hasAttribute('data-idle')) return;
    chosen = cell.dataset.sound;
    mark();
    hushTrial();
    if (chosen !== STOP_PLAYING) quietTrial = playTone(chosen);
    onChoose(chosen);
  }, { selector: '.clock-cell' });

  return { el, quiet: hushTrial };
}
