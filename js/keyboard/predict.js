/* Which key a touch meant. No DOM.
 *
 * iOS 6's keys are 26pt wide with 6pt between them, and a thumb is not that
 * exact. The iPhone's answer, from the first one, was to leave the keys as
 * they are drawn and move the invisible edges between them: the letters the
 * word so far is likely to go on with are easier to hit. This is that idea
 * rebuilt -- not Apple's code, which nobody outside has seen, and tuned for
 * a thumb on a modern phone rather than copied from a 3.5" one.
 *
 *   1. Every point of the keyboard belongs to some key. There is no dead
 *      space between two keys or beside the last one in a row.
 *   2. A touch on the middle of a key is that key, whatever is likely: its
 *      core, the cap less a rim, cannot be taken by a neighbour.
 *   3. Anywhere else -- a rim, a gap -- each key near is scored by how far
 *      the touch is from its core, less a bias for how likely its letter is
 *      to come next. The bias can carry a key's edge across the gap and into
 *      the next key's rim, and no further.
 *   4. A finger already on a key keeps it a little longer as it slides, so
 *      the pop-up does not flicker between two keys at their edge.
 *
 * Every number here is a judgement to be tuned on the phone.
 */

export const TUNING = {
  rim: 3,        // pt: a cap's outer band, which a likelier neighbour may take
  gain: 1.1,     // pt of edge moved for each doubling of a letter's likelihood
  reach: 4.5,    // pt: the most an edge moves either way
  stick: 2.5,    // pt: how much longer the key under a sliding finger holds
  aim: 2,        // pt: a thumb lands lower than it aims; a touch is read this much higher
};

/* How far a point is from a key's core: 0 inside it. */
function distance(key, x, y, rim) {
  const left = key.x + Math.min(rim, key.w / 4);
  const right = key.x + key.w - Math.min(rim, key.w / 4);
  const top = key.y + rim;
  const bottom = key.y + key.h - rim;
  const dx = x < left ? left - x : x > right ? x - right : 0;
  const dy = y < top ? top - y : y > bottom ? y - bottom : 0;
  return Math.hypot(dx, dy);
}

/* How far a key's edge moves for how likely it is: nothing at an even
   chance among the letters, `gain` points a doubling, capped. */
const EVEN = 1 / 27;
function bias(likelihood) {
  if (!(likelihood > 0)) return -TUNING.reach;
  return Math.max(-TUNING.reach, Math.min(TUNING.reach, TUNING.gain * Math.log2(likelihood / EVEN)));
}

/* The key at (x, y), in the keyboard's points.
 *
 *   keys     the page's keys (js/keyboard/layouts.js)
 *   likely   a function from a key to how likely it is next, 0 to 1, or
 *            null where nothing is known -- the numbers, a word list not yet
 *            loaded -- and the keys are taken as drawn
 *   holding  the key the finger is already on, if it is sliding
 *   finger   false for a mouse, which lands where it points
 */
export function keyAt(keys, x, y, { likely = null, holding = null, finger = true } = {}) {
  const aimed = finger ? y - TUNING.aim : y;
  let best = null;
  let bestScore = Infinity;
  for (const key of keys) {
    const far = distance(key, x, aimed, TUNING.rim);
    /* Rule 2: the core is the key's own. */
    if (far === 0) return key;
    let score = far;
    if (likely) score -= bias(likely(key));
    if (key === holding) score -= TUNING.stick;
    if (score < bestScore) {
      bestScore = score;
      best = key;
    }
  }
  return best;
}
