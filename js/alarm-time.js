/* When an alarm goes off, and how it says which days: no DOM, no storage.
 *
 * An alarm is { hour, minute, days }: `days` seven booleans, Sunday first, all
 * false for one that goes off once. Every Date here is the phone's wall
 * clock in a Date's local fields, as js/clock.js's now() gives it, so an
 * alarm for 7:00 is 7:00 on the phone whatever zone the browser is in.
 *
 * The words are MobileTimer.framework's own English strings.
 */

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/* iOS 6 snoozed for nine minutes, as every Apple clock has. */
export const SNOOZE_MINUTES = 9;

export const repeats = (days) => Array.isArray(days) && days.some(Boolean);

/* The first time strictly after `from` that the alarm is due. One that does
   not repeat is due the next time the clock reads its time. */
export function nextFire(alarm, from) {
  const at = new Date(from.getFullYear(), from.getMonth(), from.getDate(), alarm.hour, alarm.minute, 0, 0);
  for (let i = 0; i < 8; i += 1) {
    const day = new Date(at.getFullYear(), at.getMonth(), at.getDate() + i, alarm.hour, alarm.minute, 0, 0);
    if (day.getTime() <= from.getTime()) continue;
    if (!repeats(alarm.days) || alarm.days[day.getDay()]) return day;
  }
  return null;
}

/* The last time in (after, upTo] that the alarm was due, or null: what went
   off while nobody was looking. `after` and `upTo` are wall-clock
   milliseconds. A phone that was away a week owes one ring, not seven. */
export function lastDue(alarm, after, upTo) {
  if (!(upTo > after)) return null;
  const end = new Date(upTo);
  for (let i = 0; i < 8; i += 1) {
    const day = new Date(end.getFullYear(), end.getMonth(), end.getDate() - i, alarm.hour, alarm.minute, 0, 0);
    const t = day.getTime();
    if (t > upTo) continue;
    if (t <= after) return null;
    if (!repeats(alarm.days) || alarm.days[day.getDay()]) return t;
  }
  return null;
}

/* "Never", "Every day", "Weekdays", "Weekends", "Every Monday", or the short
   names of the days, Monday first, as the alarm's row and its Repeat row
   say them ("Mon Tue Wed Thu Fri Sat" on the capture). */
export function repeatSummary(days) {
  if (!repeats(days)) return 'Never';
  const on = days.map(Boolean);
  const count = on.filter(Boolean).length;
  if (count === 7) return 'Every day';
  if (count === 5 && !on[0] && !on[6]) return 'Weekdays';
  if (count === 2 && on[0] && on[6]) return 'Weekends';
  if (count === 1) return `Every ${DAY_NAMES[on.indexOf(true)]}`;
  return [1, 2, 3, 4, 5, 6, 0].filter((d) => on[d]).map((d) => SHORT[d]).join(' ');
}

/* A row of Repeat's page: "Every Monday". */
export const everyDay = (day) => `Every ${DAY_NAMES[day]}`;
