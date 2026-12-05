/* The phone's clock, as Settings > General > Date & Time sets it.
 *
 * A page cannot set the iPhone's clock, so the simulator keeps its own:
 * the real time, moved by however far the owner set it, shown in whichever
 * time zone they chose. `now()` returns it as a Date whose *local* fields
 * -- getHours(), getDate() -- read the phone's wall-clock time, so anything
 * that showed `new Date()` shows the phone's time by asking `now()`
 * instead. Never read an instant off it (`getTime()` is shifted); it is for
 * showing.
 *
 * Set Automatically, the default, is the real time in the real zone. Off,
 * the time stays as the owner set it -- running on from there -- and the
 * zone is theirs to choose; turned back on, both go back to the real ones.
 * 24-Hour Time follows the locale until it is switched.
 *
 * Stored under `ios6.clock`: `{ h24, auto, zone, offset }` -- h24 null for
 * the locale's, zone an IANA name or null for the real one, offset the
 * milliseconds the time was moved. As a new phone has it -- automatic, the
 * locale's clock -- nothing is stored.
 */

const KEY = 'ios6.clock';

const state = { h24: null, auto: true, zone: null, offset: 0 };
const listeners = new Set();

/* The real time zone, and whether the locale keeps a 24-hour clock. */
export function deviceZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function localeKeeps24() {
  try {
    const cycle = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hourCycle;
    return cycle === 'h23' || cycle === 'h24';
  } catch {
    return false;   // an old engine
  }
}

function validZone(zone) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

function load() {
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    stored = null;
  }
  if (!stored || typeof stored !== 'object') return;
  if (typeof stored.h24 === 'boolean') state.h24 = stored.h24;
  if (typeof stored.auto === 'boolean') state.auto = stored.auto;
  if (typeof stored.zone === 'string' && validZone(stored.zone)) state.zone = stored.zone;
  if (Number.isFinite(stored.offset)) state.offset = stored.offset;
}

function save() {
  try {
    if (state.auto && state.h24 === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* Lasts until the page reloads. */
  }
}

function changed() {
  save();
  listeners.forEach((fn) => fn());
}

load();

/* Milliseconds east of UTC that `zone` keeps at the instant `t`. */
const formatters = new Map();
function zoneOffset(zone, t) {
  let format = formatters.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
    });
    formatters.set(zone, format);
  }
  const part = {};
  format.formatToParts(new Date(t)).forEach(({ type, value }) => { part[type] = Number(value); });
  const wall = Date.UTC(part.year, part.month - 1, part.day, part.hour % 24, part.minute, part.second);
  return wall - (t - (((t % 1000) + 1000) % 1000));
}

/* The instant the phone thinks it is, and how far its zone's wall clock is
   from this browser's at that instant. */
const instant = () => Date.now() + (state.auto ? 0 : state.offset);

function shift(t) {
  if (state.auto || !state.zone) return 0;
  try {
    return zoneOffset(state.zone, t) + new Date(t).getTimezoneOffset() * 60000;
  } catch {
    return 0;
  }
}

/* The phone's wall-clock time, in a Date's local fields. */
export function now() {
  const t = instant();
  return new Date(t + shift(t));
}

/* The wall-clock time `zone` keeps at the phone's instant, in a Date's local
   fields like now()'s: what World Clock shows for a city. A zone this
   browser does not know reads as the phone's own. */
export function nowIn(zone) {
  const t = instant();
  try {
    return new Date(t + zoneOffset(zone, t) + new Date(t).getTimezoneOffset() * 60000);
  } catch {
    return now();
  }
}

/* Whether this browser knows the zone: Apple's list of cities is from 2012. */
export const isValidZone = (zone) => validZone(zone);

/* Milliseconds that only ever run forward, at the real rate, whatever the
   clock is set to: for measuring how long something took -- a stopwatch, a
   timer -- which setting the clock must not disturb. It is the real epoch,
   so a value kept through a reload still means what it did. */
export const steadyNow = () => Date.now();

export const uses24Hour = () => (state.h24 === null ? localeKeeps24() : state.h24);
export const isAutomatic = () => state.auto;
export const timeZone = () => (state.auto || !state.zone ? deviceZone() : state.zone);

/* "Chicago" for America/Chicago: what Date & Time's row says. */
export const cityOf = (zone) => zone.split('/').pop().replace(/_/g, ' ');

export function set24Hour(on) {
  state.h24 = Boolean(on);
  changed();
}

/* Back on, the real time and zone come back; off, the clock carries on from
   the real time until it is set. */
export function setAutomatic(on) {
  state.auto = Boolean(on);
  state.offset = 0;
  state.zone = null;
  changed();
}

/* A zone moves the wall clock, not the instant, as on the phone. */
export function setTimeZone(zone) {
  if (!validZone(zone)) return;
  state.zone = zone === deviceZone() ? null : zone;
  changed();
}

/* Set the wall clock to `wall`'s local fields. */
export function setWallTime(wall) {
  const real = Date.now();
  const wanted = wall.getTime();
  /* The zone difference may change between today and the date being set.
     Solve against the new instant, so crossing a DST boundary does not
     leave the displayed wall clock an hour away from the chosen time. */
  let t = wanted - shift(instant());
  for (let i = 0; i < 3; i += 1) t = wanted - shift(t);
  state.offset = t - real;
  changed();
}

/* Called whenever any of it changes. Returns the way to stop. */
export function onClockChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/* "6:03 AM", or "18:03": Settings' rows. The lock screen draws its own,
   without the AM. */
export function formatTimeOfDay(date, h24 = uses24Hour()) {
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  if (h24) return `${hours}:${minutes}`;
  return `${hours % 12 || 12}:${minutes} ${hours < 12 ? 'AM' : 'PM'}`;
}

/* "Thursday, September 24, 2026". */
export const formatLongDate = (date) =>
  date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
