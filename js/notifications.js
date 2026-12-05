/* The bulletin board: every notification, and what Settings says is to be
 * done with one.
 *
 * SpringBoard's, on the phone -- BulletinBoard was the framework's name --
 * and a shared service here, like the notes and the clock's data, because
 * three things read it and none may import another: SpringBoard, which
 * shows a notification (js/notification-center.js: the sheet, a banner, the
 * lock screen's list, an icon's badge); Settings, which says how
 * (apps/settings/notifications-page.js); and whatever posts one
 * (js/alarms.js, for Clock; js/nc/samples.js; any app, later).
 *
 * No DOM, so `node --test tests/notifications-store.mjs` runs it as it is.
 *
 * Two keys, because they are two kinds of thing. What Settings chose is a
 * setting: `ios6.notifications`, which Reset All Settings (js/storage.js,
 * every `ios6.` key) clears, and which holds only what is not the default.
 * The notifications themselves are data: `ios6data.notifications`, which
 * that reset leaves alone. They outlive a reload -- a judgement: iOS ends a
 * Home screen app in the background without a word, and a list emptied each
 * time would always be empty. Storage can be missing or full; every access
 * is guarded.
 *
 * A notification's `at` is the phone's own clock (js/clock.js), wall-clock
 * time in a Date's local fields, as a note's stamp is.
 */

const SETTINGS_KEY = 'ios6.notifications';
const DATA_KEY = 'ios6data.notifications';

/* How many of an app's notifications are kept at all. The sheet shows the
   newest 1, 5 or 10 of them (Settings > Notifications > Show); the rest are
   there for a larger choice made later. */
const KEEP = 20;

export const SHOW_COUNTS = [1, 5, 10];
export const ALERT_STYLES = ['none', 'banner', 'alert'];
export const SORT_MODES = ['manual', 'time'];

/* What an app starts with: in Notification Center, its five most recent,
   banners, a badge, a sound, and on the lock screen. */
const DEFAULTS = { inCenter: true, show: 5, style: 'banner', badge: true, sound: true, lock: true };

/* The apps Settings > Notifications lists, in the order iOS 6 listed them,
   with what each differs from the defaults in and the sound it arrives
   with (sounds/<tone>.wav).
 *
 * Reminders and Calendar were alerts, as shipped -- from memory of the
 * phone; the rest banners, Mail among them (iOS 5's own list of them, and
 * its lock screen with a mail on it, in GSMArena's captures).
 * `relative` is how a row says when: "11m ago", where the rest say "9:40
 * AM", and `mark` what stands at the head of its rows: the blue dot of
 * something unread, the bell of something that was due (Apple's figure of
 * the sheet in the iPhone User Guide has all four).
 *
 * Clock is the simulator's own. iOS 6's Clock was not in Settings >
 * Notifications and kept nothing in Notification Center: an alarm was an
 * alert and then gone. Here one that has gone off is listed (the owner's
 * choice), and `own` says the rest is not Settings' to change: the alert
 * and the tone are the ringer's (js/alarms.js). */
const CATALOG = [
  { id: 'messages', tone: 'tri-tone', mark: 'unread' },
  { id: 'reminders', tone: 'calendar-alert', relative: true, mark: 'alert', defaults: { style: 'alert' } },
  { id: 'calendar', tone: 'calendar-alert', mark: 'unread', defaults: { style: 'alert' } },
  { id: 'photos', tone: 'tri-tone' },
  { id: 'gamecenter', tone: 'tri-tone' },
  { id: 'facetime', tone: 'tri-tone' },
  { id: 'mail', tone: 'new-mail' },
  { id: 'passbook', tone: 'tri-tone', defaults: { badge: false } },
  { id: 'clock', tone: null, relative: true, mark: 'alert', own: true, defaults: { style: 'none', badge: false, sound: false, lock: false } },
];
const BY_ID = new Map(CATALOG.map((entry) => [entry.id, entry]));

/* Do Not Disturb as iOS 6 shipped it: off, and its schedule, once switched
   on, from ten at night to seven in the morning. Minutes after midnight. */
const DND_DEFAULTS = { on: false, scheduled: false, from: 22 * 60, to: 7 * 60 };

const state = {
  apps: {},                       // id -> what differs from its defaults
  sort: 'manual',
  order: CATALOG.map((entry) => entry.id),
  dnd: { ...DND_DEFAULTS },
  items: [],                      // every notification, newest first
};
const listeners = new Set();
let loaded = false;
let fixed = false;    // a fixture is standing in: nothing is read or kept

const isMinutes = (value) => Number.isInteger(value) && value >= 0 && value < 1440;

function defaultsFor(id) {
  const entry = BY_ID.get(id);
  return { ...DEFAULTS, ...(entry && entry.defaults) };
}

function read(key) {
  try {
    const stored = JSON.parse(localStorage.getItem(key) || 'null');
    return stored && typeof stored === 'object' ? stored : null;
  } catch {
    return null;
  }
}

function validSetting(key, value) {
  if (key === 'show') return SHOW_COUNTS.includes(value);
  if (key === 'style') return ALERT_STYLES.includes(value);
  return Object.prototype.hasOwnProperty.call(DEFAULTS, key) && typeof value === 'boolean';
}

/* Every app once, the ones a stored order does not name after the ones it
   does: an app added to the catalog since is not lost. */
function cleanOrder(order) {
  const seen = new Set();
  const out = [];
  for (const id of Array.isArray(order) ? order : []) {
    if (BY_ID.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  for (const { id } of CATALOG) if (!seen.has(id)) out.push(id);
  return out;
}

function cleanItem(item) {
  if (!item || typeof item !== 'object') return null;
  const { id, app, title, subtitle, message, at } = item;
  if (!Number.isInteger(id) || id < 1 || !BY_ID.has(app)) return null;
  if (typeof title !== 'string' || !title.trim()) return null;
  if (typeof at !== 'number' || !Number.isFinite(at)) return null;
  const clean = { id, app, title: title.trim().slice(0, 200), at };
  if (typeof subtitle === 'string' && subtitle.trim()) clean.subtitle = subtitle.trim().slice(0, 200);
  if (typeof message === 'string' && message.trim()) clean.message = message.trim().slice(0, 600);
  return clean;
}

function load() {
  if (loaded) return;
  loaded = true;

  const settings = read(SETTINGS_KEY) || {};
  if (settings.apps && typeof settings.apps === 'object') {
    for (const [id, chosen] of Object.entries(settings.apps)) {
      if (!BY_ID.has(id) || !chosen || typeof chosen !== 'object') continue;
      const base = defaultsFor(id);
      const kept = {};
      for (const [key, value] of Object.entries(chosen)) {
        if (validSetting(key, value) && value !== base[key]) kept[key] = value;
      }
      if (Object.keys(kept).length) state.apps[id] = kept;
    }
  }
  if (SORT_MODES.includes(settings.sort)) state.sort = settings.sort;
  state.order = cleanOrder(settings.order);
  if (settings.dnd && typeof settings.dnd === 'object') {
    const { on, scheduled, from, to } = settings.dnd;
    if (typeof on === 'boolean') state.dnd.on = on;
    if (typeof scheduled === 'boolean') state.dnd.scheduled = scheduled;
    if (isMinutes(from)) state.dnd.from = from;
    if (isMinutes(to)) state.dnd.to = to;
  }

  const data = read(DATA_KEY);
  if (data && Array.isArray(data.items)) {
    const seen = new Set();
    state.items = data.items.map(cleanItem).filter((item) => {
      if (!item || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    }).sort((a, b) => b.at - a.at || b.id - a.id);
    trim();
  }
}

/* A setting at its default is not stored, and with nothing chosen there is
   no key at all. */
function saveSettings() {
  const out = {};
  if (Object.keys(state.apps).length) out.apps = state.apps;
  if (state.sort !== 'manual') out.sort = state.sort;
  if (state.order.some((id, i) => id !== CATALOG[i].id)) out.order = state.order;
  const dnd = {};
  for (const [key, value] of Object.entries(state.dnd)) {
    if (value !== DND_DEFAULTS[key]) dnd[key] = value;
  }
  if (Object.keys(dnd).length) out.dnd = dnd;
  try {
    if (Object.keys(out).length) localStorage.setItem(SETTINGS_KEY, JSON.stringify(out));
    else localStorage.removeItem(SETTINGS_KEY);
  } catch {
    /* Full, or not there: it lasts as long as the page does. */
  }
}

function saveItems() {
  if (fixed) return;
  try {
    if (state.items.length) localStorage.setItem(DATA_KEY, JSON.stringify({ items: state.items }));
    else localStorage.removeItem(DATA_KEY);
  } catch {
    /* The list starts empty next time. */
  }
}

/* No more than KEEP an app: the oldest go. */
function trim() {
  const count = new Map();
  state.items = state.items.filter((item) => {
    const n = (count.get(item.app) || 0) + 1;
    count.set(item.app, n);
    return n <= KEEP;
  });
}

/* `what` is 'posted' (with the notification), 'removed', 'settings' or
   'dnd'. */
function changed(what, detail) {
  if (what === 'posted' || what === 'removed') saveItems();
  else saveSettings();
  listeners.forEach((fn) => fn(what, detail));
}

/* Called with what changed. Returns the way to stop. */
export function onNotificationsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/* ------------------------------------------------------------------- apps */

/* The apps Settings lists, as they shipped. */
export const notifiers = () => CATALOG.map((entry) => entry.id);

export const isNotifier = (id) => BY_ID.has(id);

/* Clock: listed in Notification Center, and nothing else Settings' to say. */
export const isOwn = (id) => Boolean(BY_ID.get(id) && BY_ID.get(id).own);

/* The sound an app's notification arrives with, or null for none: the file
   is sounds/<tone>.wav. */
export function toneFor(id) {
  load();
  const entry = BY_ID.get(id);
  return entry && entry.tone && settingsFor(id).sound ? entry.tone : null;
}

/* Everything Settings can say of an app, defaults filled in. */
export function settingsFor(id) {
  load();
  return { ...defaultsFor(id), ...state.apps[id] };
}

export function setSetting(id, key, value) {
  load();
  if (!BY_ID.has(id) || !validSetting(key, value)) return;
  if (settingsFor(id)[key] === value) return;
  const chosen = { ...state.apps[id] };
  if (value === defaultsFor(id)[key]) delete chosen[key];
  else chosen[key] = value;
  if (Object.keys(chosen).length) state.apps[id] = chosen;
  else delete state.apps[id];
  changed('settings', id);
}

/* What Settings writes under an app's name in its list: "Badges, Sounds,
   Banners". Preferences' own words and its own comma; the order is the
   order every picture of that list has them in. */
export function summary(id) {
  const s = settingsFor(id);
  const parts = [];
  if (s.badge) parts.push('Badges');
  if (s.sound && BY_ID.get(id).tone) parts.push('Sounds');
  if (s.style === 'banner') parts.push('Banners');
  if (s.style === 'alert') parts.push('Alerts');
  return parts.join(', ');
}

export function sortMode() {
  load();
  return state.sort;
}

export function setSortMode(mode) {
  load();
  if (!SORT_MODES.includes(mode) || mode === state.sort) return;
  state.sort = mode;
  changed('settings', null);
}

/* The order the apps were arranged in by hand: every one of them, in
   Notification Center or not. */
export function appOrder() {
  load();
  return [...state.order];
}

export function setAppOrder(order) {
  load();
  const next = cleanOrder(order);
  if (next.every((id, i) => id === state.order[i])) return;
  state.order = next;
  changed('settings', null);
}

/* ---------------------------------------------------------- notifications */

/* A notification arrives. `at` is the phone's clock, in milliseconds;
   `quiet` says it is only to be listed -- its app has already said so its
   own way, as the ringer does for an alarm. Returns it as kept, or null if
   it was not one. */
export function post({ app, title, subtitle, message, at, quiet = false }) {
  load();
  const next = state.items.reduce((most, item) => Math.max(most, item.id), 0) + 1;
  const item = cleanItem({ id: next, app, title, subtitle, message, at });
  if (!item) return null;
  state.items.unshift(item);
  state.items.sort((a, b) => b.at - a.at || b.id - a.id);
  trim();
  changed('posted', { item, quiet: Boolean(quiet) });
  return { ...item };
}

export function remove(id) {
  load();
  const before = state.items.length;
  state.items = state.items.filter((item) => item.id !== id);
  if (state.items.length !== before) changed('removed', null);
}

/* An app's, all of them: its X and then Clear in the sheet, or the app
   being opened. */
export function clearApp(app) {
  load();
  const before = state.items.length;
  state.items = state.items.filter((item) => item.app !== app);
  if (state.items.length !== before) changed('removed', app);
}

export function find(id) {
  load();
  const item = state.items.find((other) => other.id === id);
  return item ? { ...item } : null;
}

/* An app's notifications, newest first: all that are kept, whatever
   Settings shows of them. */
export function bulletins(app) {
  load();
  return state.items.filter((item) => item.app === app).map((item) => ({ ...item }));
}

/* What the sheet lists: an app a section, for the apps in Notification
   Center that have anything, each cut to the newest it is set to show; in
   the order arranged by hand, or the app heard from last first. */
export function sections() {
  load();
  const out = [];
  for (const app of state.order) {
    const s = settingsFor(app);
    if (!s.inCenter) continue;
    const items = bulletins(app).slice(0, s.show);
    const { relative, mark } = BY_ID.get(app);
    if (items.length) out.push({ app, items, relative: Boolean(relative), mark: mark || null });
  }
  if (state.sort === 'time') out.sort((a, b) => b.items[0].at - a.items[0].at);
  return out;
}

/* The number on an app's icon: what it has that has not been cleared, or
   nothing while Badge App Icon is off. A judgement -- on the phone an app
   set its own number. */
export function badgeCount(app) {
  load();
  if (!BY_ID.has(app) || !settingsFor(app).badge) return 0;
  return state.items.reduce((n, item) => n + (item.app === app ? 1 : 0), 0);
}

/* --------------------------------------------------------- Do Not Disturb */

export function dnd() {
  load();
  return { ...state.dnd };
}

export function setDnd(patch) {
  load();
  let any = false;
  for (const [key, value] of Object.entries(patch || {})) {
    const ok = key === 'on' || key === 'scheduled' ? typeof value === 'boolean'
      : (key === 'from' || key === 'to') && isMinutes(value);
    if (!ok || state.dnd[key] === value) continue;
    state.dnd[key] = value;
    any = true;
  }
  if (any) changed('dnd', null);
}

/* Whether Do Not Disturb is on at `wall`, a Date read by its local fields
   (js/clock.js): switched on by hand, or inside its schedule -- which runs
   from one time to the other, over midnight if the second is the earlier. */
export function dndActive(wall) {
  load();
  const { on, scheduled, from, to } = state.dnd;
  if (on) return true;
  if (!scheduled || from === to) return false;
  const minute = wall.getHours() * 60 + wall.getMinutes();
  return from < to ? minute >= from && minute < to : minute >= from || minute < to;
}

/* iOS 6's Do Not Disturb silenced only a phone that was locked: "calls and
   alerts that arrive while locked will be silenced" (Preferences' own
   words). Unlocked, everything arrived as ever. */
export const silenced = (wall, locked) => Boolean(locked) && dndActive(wall);

/* ------------------------------------------------------------------ words */

const pad = (n) => String(n).padStart(2, '0');

/* The time of day, as the status bar wrote it: "9:40 AM", or "21:40". */
export function timeOfDay(wall, h24) {
  const hours = wall.getHours();
  if (h24) return `${hours}:${pad(wall.getMinutes())}`;
  return `${hours % 12 || 12}:${pad(wall.getMinutes())} ${hours < 12 ? 'AM' : 'PM'}`;
}

/* When a row says it arrived. `relative` is Reminders' way, and Clock's:
   "now", "11m ago", "3h ago", "2d ago". The rest give the time today,
   "Yesterday" for yesterday, and the date before that. Both are in the
   phone's own clock, `at` and `now` alike. */
export function stamp(at, now, { relative = false, h24 = false } = {}) {
  if (relative) {
    const minutes = Math.max(0, Math.floor((now - at) / 60000));
    if (minutes < 1) return 'now';
    if (minutes < 60) return `${minutes}m ago`;
    if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
    return `${Math.floor(minutes / 1440)}d ago`;
  }
  const then = new Date(at);
  const today = new Date(now);
  const day = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((day(today) - day(then)) / 86400000);
  if (days <= 0) return timeOfDay(then, h24);
  if (days === 1) return 'Yesterday';
  return `${then.getMonth() + 1}/${then.getDate()}/${pad(then.getFullYear() % 100)}`;
}

/* Notifications that never change, for a test or a capture: `items` stand
   in for whatever is kept, and nothing done to them is kept either. Each is
   what post() takes. */
export function useFixture(items) {
  load();
  fixed = true;
  state.items = items.map((item, i) => cleanItem({ ...item, id: i + 1 })).filter(Boolean)
    .sort((a, b) => b.at - a.at || b.id - a.id);
  listeners.forEach((fn) => fn('removed', null));
}

/* For a test: forget everything read, so the next call reads storage
   again. */
export function forgetForTest() {
  loaded = false;
  fixed = false;
  state.apps = {};
  state.sort = 'manual';
  state.order = CATALOG.map((entry) => entry.id);
  state.dnd = { ...DND_DEFAULTS };
  state.items = [];
  listeners.clear();
}
