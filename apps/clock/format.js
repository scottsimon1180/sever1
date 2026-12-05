/* How Clock writes a time: no DOM, so it can be tested without one
 * (tests/clock-format.mjs).
 */

const pad2 = (n) => String(n).padStart(2, '0');

/* The stopwatch: minutes, seconds and tenths, "00:00.0" -- and hours in
   front once there are any, which is a judgement: no capture ran that long. */
export function stopwatchText(ms) {
  const tenths = Math.floor(Math.max(0, ms) / 100);
  const seconds = Math.floor(tenths / 10);
  const minutes = Math.floor(seconds / 60);
  const tail = `${pad2(seconds % 60)}.${tenths % 10}`;
  if (minutes < 60) return `${pad2(minutes)}:${tail}`;
  return `${Math.floor(minutes / 60)}:${pad2(minutes % 60)}:${tail}`;
}

/* The timer counting down: whole seconds still to go, rounded up so that
   it reads 00:01 through its last second and never 00:00 while it runs.
   "04:59", or "1:04:59" with an hour to go. A judgement, like the above. */
export function timerText(ms) {
  const seconds = Math.ceil(Math.max(0, ms) / 1000);
  const minutes = Math.floor(seconds / 60);
  const tail = `${pad2(minutes % 60)}:${pad2(seconds % 60)}`;
  return minutes < 60 ? tail : `${Math.floor(minutes / 60)}:${tail}`;
}

/* A time of day in its two pieces, as a row sets them in two sizes:
   { time: "3:22", suffix: "PM" }, or { time: "15:22", suffix: "" }. */
export function timeParts(date, h24) {
  const hours = date.getHours();
  const minutes = pad2(date.getMinutes());
  if (h24) return { time: `${hours}:${minutes}`, suffix: '' };
  return { time: `${hours % 12 || 12}:${minutes}`, suffix: hours < 12 ? 'AM' : 'PM' };
}

/* An alarm's time, from its hour and minute. */
export const alarmParts = (hour, minute, h24) => timeParts(new Date(2012, 0, 1, hour, minute), h24);

/* A city's day against the phone's: Today, Yesterday or Tomorrow. */
export function dayWord(there, here) {
  const day = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
  const apart = day(there) - day(here);
  if (apart < 0) return 'Yesterday';
  return apart > 0 ? 'Tomorrow' : 'Today';
}

/* The night face is worn from six in the evening until six in the morning,
   as on the captures: 5:39 PM is day, 6:13 PM night, 5:39 AM night. */
export const isNight = (date) => date.getHours() < 6 || date.getHours() >= 18;

/* Where the three hands point, in degrees clockwise from twelve. Measured
   on the captures: the hour hand goes round with the minutes, and the
   minute hand steps from minute to minute -- it does not creep with the
   seconds (at 3:22:37 it stood on 22 exactly). The second hand's ticking
   rather than sweeping is a judgement. */
export function handAngles(date) {
  const minutes = date.getMinutes();
  return {
    hour: ((date.getHours() % 12) + minutes / 60) * 30,
    minute: minutes * 6,
    second: date.getSeconds() * 6,
  };
}

/* The words beside the timer's drums. */
export const hoursWord = (n) => (n === 1 ? 'hour' : 'hours');
export const minsWord = (n) => (n === 1 ? 'min' : 'mins');

/* A city as its row in "Choose a City" says it. */
export const cityLine = (name, country) => (country ? `${name}, ${country}` : name);

/* Does a city answer what was typed? The start of any word of its name or
   its country, as Spotlight matches. */
export function cityMatches(name, country, typed) {
  const want = typed.trim().toLowerCase();
  if (!want) return true;
  const hay = `${name} ${country}`.toLowerCase();
  if (hay.startsWith(want)) return true;
  return hay.split(/[\s,.-]+/).some((word) => word.startsWith(want)) || hay.includes(` ${want}`);
}
