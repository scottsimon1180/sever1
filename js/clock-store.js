/* What Clock keeps: World Clock's cities, the alarms, the timer and the
 * stopwatch.
 *
 * A shared service, like the notes, because two things read it and neither
 * may import the other: the app (apps/clock/), which shows and changes it,
 * and SpringBoard's own ringer (js/alarms.js), which sets an alarm off
 * whether or not Clock is open -- on the phone an alarm was a notification
 * SpringBoard delivered, and Clock did not have to be running.
 *
 * It is data, not a setting: on an iPhone Reset All Settings left the
 * alarms and the world clocks alone. So it is kept under `ios6data.clock`,
 * which that reset (js/storage.js, every `ios6.` key) does not touch.
 * Storage can be missing or full; every access is guarded.
 *
 * Two kinds of time are kept here and they must not be mixed. An alarm is
 * wall-clock time on the phone -- an hour and a minute, and `checked`, the
 * last moment the ringer looked, in the wall-clock milliseconds of
 * js/clock.js's now(). The timer and the stopwatch measure how long, so
 * theirs are steadyNow()'s: setting the phone's clock must not move them.
 */

import { repeats } from './alarm-time.js';
import { isValidZone } from './clock.js';
import { DEFAULT_TONE, isTone } from './tones.js';

const KEY = 'ios6data.clock';

/* What a new phone showed, as on the captures of one. */
const DEFAULT_CITIES = [
  { name: 'Cupertino', zone: 'America/Los_Angeles' },
  { name: 'New York', zone: 'America/New_York' },
];

/* TOO_MANY_WORLD_CLOCKS: "Please delete a world clock before adding a new
   one." How many is too many is not in the strings; a judgement. */
export const MAX_CITIES = 24;

/* The timer's other ending: "Stop Playing", which stops the music. */
export const STOP_PLAYING = 'stop-playing';

const state = {
  cities: DEFAULT_CITIES.map((city) => ({ ...city })),
  alarms: [],
  nextAlarmId: 1,
  checked: null,          // wall-clock ms: the ringer has looked up to here
  timer: {
    seconds: 60,          // what the drums were last left on
    sound: DEFAULT_TONE,  // a tone's id, or STOP_PLAYING
    endsAt: null,         // steady ms: running until then
    remaining: null,      // ms: paused with this much to go
    total: null,          // ms: how long this countdown was set for
  },
  stopwatch: {
    startedAt: null,      // steady ms: running since then
    elapsed: 0,           // ms run before that
    lapElapsed: 0,        // ms of the current lap run before that
    laps: [],             // ms each, the first lap first
  },
};

let loaded = false;
const listeners = new Set();

const isTime = (value) => Number.isFinite(value) && value >= 0;

function cleanAlarm(raw) {
  if (!raw || !Number.isInteger(raw.id) || raw.id < 1) return null;
  if (!Number.isInteger(raw.hour) || raw.hour < 0 || raw.hour > 23) return null;
  if (!Number.isInteger(raw.minute) || raw.minute < 0 || raw.minute > 59) return null;
  const days = Array.from({ length: 7 }, (_, i) => Boolean(Array.isArray(raw.days) && raw.days[i]));
  return {
    id: raw.id,
    hour: raw.hour,
    minute: raw.minute,
    days,
    sound: isTone(raw.sound) ? raw.sound : DEFAULT_TONE,
    snooze: raw.snooze !== false,
    label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.slice(0, 120) : 'Alarm',
    on: Boolean(raw.on),
    snoozedUntil: isTime(raw.snoozedUntil) ? raw.snoozedUntil : null,
  };
}

function load() {
  if (loaded) return;
  loaded = true;
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    stored = null;
  }
  if (!stored || typeof stored !== 'object') return;

  if (Array.isArray(stored.cities)) {
    state.cities = stored.cities
      .filter((c) => c && typeof c.name === 'string' && c.name && typeof c.zone === 'string' && isValidZone(c.zone))
      .slice(0, MAX_CITIES)
      .map((c) => ({ name: c.name, zone: c.zone }));
  }
  if (Array.isArray(stored.alarms)) {
    const seen = new Set();
    state.alarms = stored.alarms.map(cleanAlarm).filter((alarm) => {
      if (!alarm || seen.has(alarm.id)) return false;
      seen.add(alarm.id);
      return true;
    });
  }
  state.nextAlarmId = Math.max(0, ...state.alarms.map((alarm) => alarm.id)) + 1;
  if (isTime(stored.checked)) state.checked = stored.checked;

  const timer = stored.timer;
  if (timer && typeof timer === 'object') {
    if (Number.isInteger(timer.seconds) && timer.seconds >= 60 && timer.seconds < 86400) state.timer.seconds = timer.seconds;
    if (timer.sound === STOP_PLAYING || isTone(timer.sound)) state.timer.sound = timer.sound;
    if (isTime(timer.total) && timer.total > 0) {
      state.timer.total = timer.total;
      if (isTime(timer.endsAt)) state.timer.endsAt = timer.endsAt;
      else if (isTime(timer.remaining) && timer.remaining > 0) state.timer.remaining = timer.remaining;
      else state.timer.total = null;
    }
  }

  const watch = stored.stopwatch;
  if (watch && typeof watch === 'object') {
    if (isTime(watch.elapsed)) state.stopwatch.elapsed = watch.elapsed;
    if (isTime(watch.lapElapsed)) state.stopwatch.lapElapsed = watch.lapElapsed;
    if (isTime(watch.startedAt)) state.stopwatch.startedAt = watch.startedAt;
    if (Array.isArray(watch.laps)) state.stopwatch.laps = watch.laps.filter(isTime).slice(0, 999);
  }
}

function save() {
  try {
    /* The next alarm's id is worked out from the alarms when they are read. */
    const { nextAlarmId, ...kept } = state;
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    /* Full, or not there: it lasts as long as the page does. */
  }
}

/* `what` is 'cities', 'alarms', 'timer' or 'stopwatch'. */
function changed(what) {
  save();
  listeners.forEach((fn) => fn(what));
}

/* Called with what changed. Returns the way to stop. */
export function onClockDataChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/* ------------------------------------------------------------ World Clock */

export function cities() {
  load();
  return state.cities.map((city) => ({ ...city }));
}

/* False when the list is full, or the city is on it already. */
export function addCity(name, zone) {
  load();
  if (state.cities.length >= MAX_CITIES || !isValidZone(zone)) return false;
  if (state.cities.some((city) => city.name === name && city.zone === zone)) return false;
  state.cities.push({ name, zone });
  changed('cities');
  return true;
}

export const cityListIsFull = () => {
  load();
  return state.cities.length >= MAX_CITIES;
};

export function removeCity(index) {
  load();
  if (index < 0 || index >= state.cities.length) return;
  state.cities.splice(index, 1);
  changed('cities');
}

export function moveCity(from, to) {
  load();
  const count = state.cities.length;
  if (from === to || from < 0 || from >= count || to < 0 || to >= count) return;
  const [city] = state.cities.splice(from, 1);
  state.cities.splice(to, 0, city);
  changed('cities');
}

/* ----------------------------------------------------------------- Alarms */

/* In the order the list shows them: by time of day, as the phone sorted. */
export function alarms() {
  load();
  return state.alarms
    .map((alarm) => ({ ...alarm, days: [...alarm.days] }))
    .sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute) || a.id - b.id);
}

export function getAlarm(id) {
  load();
  const alarm = state.alarms.find((a) => a.id === id);
  return alarm ? { ...alarm, days: [...alarm.days] } : null;
}

/* A new alarm, or an old one changed; either way it is on, and no longer
   snoozing. Returns its id. */
export function saveAlarm(draft) {
  load();
  const id = Number.isInteger(draft.id) ? draft.id : state.nextAlarmId;
  const alarm = cleanAlarm({ ...draft, id, on: true, snoozedUntil: null });
  if (!alarm) return null;
  const at = state.alarms.findIndex((a) => a.id === id);
  if (at >= 0) state.alarms[at] = alarm;
  else {
    state.alarms.push(alarm);
    state.nextAlarmId = id + 1;
  }
  changed('alarms');
  return id;
}

export function deleteAlarm(id) {
  load();
  const at = state.alarms.findIndex((a) => a.id === id);
  if (at < 0) return;
  state.alarms.splice(at, 1);
  changed('alarms');
}

/* Its switch. Off, it stops snoozing too. */
export function setAlarmOn(id, on) {
  load();
  const alarm = state.alarms.find((a) => a.id === id);
  if (!alarm || (alarm.on === Boolean(on) && !alarm.snoozedUntil)) return;
  alarm.on = Boolean(on);
  alarm.snoozedUntil = null;
  changed('alarms');
}

/* The ringer's: an alarm has gone off and been answered. Snoozed, it comes
   back at `until` (wall-clock ms); stopped, one that does not repeat turns
   itself off, as on the phone. */
export function alarmAnswered(id, until = null) {
  load();
  const alarm = state.alarms.find((a) => a.id === id);
  if (!alarm) return;
  alarm.snoozedUntil = until;
  if (!until && !repeats(alarm.days)) alarm.on = false;
  changed('alarms');
}

/* How far the ringer has looked. Not announced: nothing shows it. */
export function checkedUpTo() {
  load();
  return state.checked;
}

/* The ringer looks twice a second, and what it has looked up to is only
   ever wanted again after the page has been away. An alarm comes due on a
   minute, so it is written down as the minute turns -- or the clock is set
   somewhere else -- and not at every look: the rest would be the whole of
   what Clock keeps, written to the phone's storage twice a second for as
   long as the simulator is open. A snoozed alarm comes back mid-minute, but
   that is its own `snoozedUntil`, which stands until it is answered. */
let checkedMinute = null;

export function setCheckedUpTo(wall) {
  load();
  state.checked = wall;
  const minute = Math.floor(wall / 60000);
  if (minute === checkedMinute) return;
  checkedMinute = minute;
  save();
}

/* ------------------------------------------------------------------ Timer */

export function timer() {
  load();
  return { ...state.timer };
}

export function setTimerSeconds(seconds) {
  load();
  if (state.timer.seconds === seconds) return;
  state.timer.seconds = seconds;
  changed('timer');
}

export function setTimerSound(sound) {
  load();
  if (sound !== STOP_PLAYING && !isTone(sound)) return;
  state.timer.sound = sound;
  changed('timer');
}

/* Start counting `ms` down from the steady moment `at`. */
export function startTimer(ms, at) {
  load();
  Object.assign(state.timer, { endsAt: at + ms, remaining: null, total: ms });
  changed('timer');
}

export function pauseTimer(at) {
  load();
  if (state.timer.endsAt === null) return;
  Object.assign(state.timer, { remaining: Math.max(0, state.timer.endsAt - at), endsAt: null });
  changed('timer');
}

export function resumeTimer(at) {
  load();
  if (state.timer.remaining === null) return;
  Object.assign(state.timer, { endsAt: at + state.timer.remaining, remaining: null });
  changed('timer');
}

/* Cancel, or the countdown reaching nothing. */
export function clearTimer() {
  load();
  if (state.timer.total === null) return;
  Object.assign(state.timer, { endsAt: null, remaining: null, total: null });
  changed('timer');
}

/* -------------------------------------------------------------- Stopwatch */

export function stopwatch() {
  load();
  return { ...state.stopwatch, laps: [...state.stopwatch.laps] };
}

export function startStopwatch(at) {
  load();
  if (state.stopwatch.startedAt !== null) return;
  state.stopwatch.startedAt = at;
  changed('stopwatch');
}

export function stopStopwatch(at) {
  load();
  const watch = state.stopwatch;
  if (watch.startedAt === null) return;
  const run = Math.max(0, at - watch.startedAt);
  watch.elapsed += run;
  watch.lapElapsed += run;
  watch.startedAt = null;
  changed('stopwatch');
}

/* Lap: what the lap's clock reads is written down, and it starts again. */
export function lapStopwatch(at) {
  load();
  const watch = state.stopwatch;
  if (watch.startedAt === null) return;
  const run = Math.max(0, at - watch.startedAt);
  watch.laps.push(watch.lapElapsed + run);
  watch.elapsed += run;
  watch.lapElapsed = 0;
  watch.startedAt = at;
  changed('stopwatch');
}

export function resetStopwatch() {
  load();
  Object.assign(state.stopwatch, { startedAt: null, elapsed: 0, lapElapsed: 0, laps: [] });
  changed('stopwatch');
}
