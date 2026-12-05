/* How Notes says when a note was last changed. No DOM: tests/notes-dates.mjs
 * runs these under Node.
 *
 * Over a note, on the left, how long ago in days -- Main.strings' TODAY,
 * YESTERDAY and DAYS_AGO_FORMAT -- and on the right the date and the time.
 * In the list, one thing: the time for a note changed today, "Yesterday",
 * the weekday for the rest of the last week, and the date before that. A
 * date in another year carries its year (UINotesDisplayFormatWithYear).
 *
 * A stamp is the phone's own clock (js/clock.js): wall-clock time in a
 * Date's local fields. Read its fields; never compare it with Date.now().
 */

const DAY = 86400000;

const midnight = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/* Whole days between the stamp's day and today's; 0 today, 1 yesterday.
   Rounded, so a day with a clock change in it is still one day. */
export function daysAgo(stamp, today) {
  return Math.round((midnight(today) - midnight(new Date(stamp))) / DAY);
}

/* A note stamped after "now" -- the clock was set back -- is today's. */
export function relativeDay(stamp, today) {
  const days = daysAgo(stamp, today);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return `${days} days ago`;
}

/* "Sep 10", or "Sep 10, 2011" out of this year: the locale's own order, so
   a British phone says "10 Sep". */
export function shortDate(stamp, today, locale) {
  const date = new Date(stamp);
  const options = { month: 'short', day: 'numeric' };
  if (date.getFullYear() !== today.getFullYear()) options.year = 'numeric';
  return date.toLocaleDateString(locale, options);
}

/* The list's one column. `timeOf` turns a Date into "9:41 AM" the way the
   phone's clock is set (js/clock.js's formatTimeOfDay). */
export function listDate(stamp, today, timeOf, locale) {
  const days = daysAgo(stamp, today);
  const date = new Date(stamp);
  if (days === 0) return timeOf(date);
  if (days === 1) return 'Yesterday';
  if (days > 1 && days < 7) return date.toLocaleDateString(locale, { weekday: 'long' });
  return shortDate(stamp, today, locale);
}
