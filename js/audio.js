/* The one audio context every UI sound plays through: SpringBoard's lock
 * and unlock sounds (js/lock-screen.js) and the Home button's click
 * (js/home-button.js).
 *
 * Created at launch while it is still suspended; iOS lets a page make a sound
 * only from inside a touch, so whoever plays one resumes it there. `ambient`
 * obeys the silent switch and leaves other audio playing, as iOS 6's own UI
 * sounds did.
 */

let sharedContext;

export function audioContext() {
  if (sharedContext !== undefined) return sharedContext;
  sharedContext = null;
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    const Context = window.AudioContext || window.webkitAudioContext;
    if (Context) sharedContext = new Context();
  } catch (error) {
    sharedContext = null;
  }
  return sharedContext;
}
