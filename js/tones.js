/* The tones an alarm or the timer rings, and the playing of them.
 *
 * A shared service: Clock's sound pickers list these and try them, and
 * SpringBoard's ringer (js/alarms.js) plays the one that is due.
 *
 * ONE TONE FOR NOW, the owner's choice: the iPod's own "Alarm" ringtone
 * stands in for all of them until the real set is supplied. To add one, put
 * its file in sounds/tones/ (ImportIOS6Assets.py's TONES copies a ringtone
 * out of the extraction; an .m4r is an .m4a by another name) and give it a
 * line below. The pickers and the store follow this list; nothing else
 * needs to change. iOS 6's own default was Marimba, which the iPod does
 * not have.
 *
 * Played through the one audio context the UI sounds share (js/audio.js),
 * so iOS's rule applies: a page makes no sound until a touch has let it. A
 * tone that is due before then starts the moment the screen is next
 * touched. That context is `ambient`: it obeys the silent switch, as the
 * simulator's other sounds do -- unlike a real alarm, which rang anyway.
 */

import { audioContext } from './audio.js';

export const TONES = [
  { id: 'alarm', name: 'Alarm', file: 'sounds/tones/alarm.m4a' },
];

export const DEFAULT_TONE = TONES[0].id;

export const isTone = (id) => TONES.some((tone) => tone.id === id);

export const toneName = (id) => (TONES.find((tone) => tone.id === id) || TONES[0]).name;

const buffers = new Map();   // id -> a promise of its decoded audio, or of null
let playing = null;          // { stop() }: one tone at a time
let wake = null;             // the listeners waiting for a touch to let it sound

function decoded(tone) {
  if (!buffers.has(tone.id)) {
    const ctx = audioContext();
    buffers.set(tone.id, !ctx ? Promise.resolve(null) : fetch(tone.file)
      .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(response.status)))
      .then((data) => new Promise((resolve, reject) => ctx.decodeAudioData(data, resolve, reject)))
      .catch(() => null));
  }
  return buffers.get(tone.id);
}

/* Fetch and decode ahead of need, so a tone that is due starts on time. */
export function warmTone(id) {
  const tone = TONES.find((t) => t.id === id);
  if (tone) decoded(tone);
}

/* iOS suspends the context until a touch resumes it. Ask now, and again at
   the next touch or key if it would not. */
function letItSound(ctx) {
  if (!ctx || ctx.state === 'running') return;
  ctx.resume().catch(() => {});
  if (wake) return;
  const again = () => {
    ctx.resume().catch(() => {});
    if (ctx.state === 'running' || !playing) stopWaiting();
  };
  const stopWaiting = () => {
    if (!wake) return;
    ['pointerdown', 'pointerup', 'keydown'].forEach((type) => window.removeEventListener(type, again, true));
    wake = null;
  };
  ['pointerdown', 'pointerup', 'keydown'].forEach((type) => window.addEventListener(type, again, true));
  wake = stopWaiting;
}

export function stopTone() {
  const was = playing;
  playing = null;
  if (was) was.stop();
  if (wake) wake();
}

/* Play a tone, over and over if `loop`. Whatever was playing stops. Returns
   the way to stop this one, which does nothing once another has started. */
export function playTone(id, { loop = false } = {}) {
  stopTone();
  const tone = TONES.find((t) => t.id === id);
  if (!tone) return () => {};
  const ctx = audioContext();
  const mine = { stop() {} };
  playing = mine;
  /* Asked here, while the tap that chose a tone is still the reason: by
     the time the file has been fetched and decoded it no longer is, and
     iOS would refuse. */
  letItSound(ctx);

  decoded(tone).then((buffer) => {
    if (playing !== mine) return;
    if (ctx && buffer) {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = loop;
      source.connect(ctx.destination);
      source.onended = () => { if (playing === mine) playing = null; };
      mine.stop = () => {
        source.onended = null;
        try { source.stop(); } catch { /* never started */ }
      };
      letItSound(ctx);
      source.start(0);
      return;
    }
    /* No Web Audio, or a file it will not decode: an element will try. */
    try {
      const element = new Audio(tone.file);
      element.loop = loop;
      mine.stop = () => { element.pause(); };
      element.addEventListener('ended', () => { if (playing === mine) playing = null; });
      element.play().catch(() => {});
    } catch {
      /* No sound, then. */
    }
  });

  return () => { if (playing === mine) stopTone(); };
}

export const toneIsPlaying = () => Boolean(playing);
