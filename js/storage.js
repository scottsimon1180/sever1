/* Where the home screen arrangement lives between launches.
 *
 * Storage can be unavailable (private browsing, cleared site data), so every
 * read and write is guarded and the app runs fine without it.
 *
 * A folder is an id of the form `folder-<n>` standing in the order or the dock
 * exactly where an app would, plus an entry in `folders` holding its name and
 * its apps. An app lives in exactly one place: the pages, the dock, or one
 * folder.
 *
 * `order` is slots, not apps: a `null` is a slot a page leaves empty so the
 * apps after it stay on their own page. `capacity` records how many slots a
 * page held when the arrangement was made, so a screen that holds a different
 * number can re-cut the pages rather than misread the holes.
 */

import {
  APPS, DEFAULT_ORDER, DEFAULT_DOCK, DEFAULT_FOLDERS, DEFAULT_CAPACITY, DOCK_CAPACITY,
  DEFAULT_FOLDER_NAME, canFolder,
} from './apps.js';

const KEY = 'ios6.springboard';

const FOLDER_ID = /^folder-\d+$/;

export const isFolderId = (id) => typeof id === 'string' && FOLDER_ID.test(id);

const isApp = (id) => Object.prototype.hasOwnProperty.call(APPS, id);

const unique = (ids) => Array.from(new Set(ids));

const list = (value) => (Array.isArray(value) ? value : []);

/* Every app the stock arrangement places, pages, dock and folders, in that
   order. */
const DEFAULT_APPS = DEFAULT_ORDER.concat(DEFAULT_DOCK)
  .concat(...Object.values(DEFAULT_FOLDERS).map((folder) => folder.apps))
  .filter((id) => id && Object.prototype.hasOwnProperty.call(APPS, id));

export function defaultLayout() {
  const folders = {};
  Object.keys(DEFAULT_FOLDERS).forEach((fid) => {
    folders[fid] = { name: DEFAULT_FOLDERS[fid].name, apps: [...DEFAULT_FOLDERS[fid].apps] };
  });
  return {
    order: [...DEFAULT_ORDER],
    dock: [...DEFAULT_DOCK],
    deleted: [],
    folders,
    capacity: DEFAULT_CAPACITY,
  };
}

export function loadLayout() {
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    stored = null;
  }
  if (!stored || typeof stored !== 'object') return defaultLayout();

  const deleted = unique(list(stored.deleted).filter(isApp)).filter((id) => APPS[id].removable);
  const placed = new Set(deleted);

  /* Folders first, so an app claimed by one is not also left on a page. */
  const folders = {};
  const rawFolders = stored.folders && typeof stored.folders === 'object' ? stored.folders : {};
  Object.keys(rawFolders).forEach((fid) => {
    const raw = rawFolders[fid];
    if (!isFolderId(fid) || !raw || typeof raw !== 'object') return;
    const apps = unique(list(raw.apps).filter((id) => canFolder(id) && !placed.has(id)));
    if (!apps.length) return;
    apps.forEach((id) => placed.add(id));
    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : DEFAULT_FOLDER_NAME;
    folders[fid] = { name, apps };
  });

  const keep = (id) => {
    if (placed.has(id)) return false;
    if (!isApp(id) && !folders[id]) return false;
    placed.add(id);
    return true;
  };

  /* An empty slot is kept as it was stored: it is what holds a page's apps
     on their own page. So is a slot whose app is no longer known -- one
     since taken out of the catalog -- which becomes a hole rather than
     pulling every later icon back a slot. Anything the dock could not hold
     goes back on the pages, after them. */
  const slot = (id) => (id !== null && keep(id) ? id : null);
  const docked = list(stored.dock).filter(keep);
  const dock = docked.slice(0, DOCK_CAPACITY);
  const order = list(stored.order).map(slot).concat(docked.slice(DOCK_CAPACITY));

  /* A folder the pages never mention, or an app the stored layout never
     heard of -- a newly added one -- lands at the end rather than vanishing. */
  Object.keys(folders).forEach((fid) => {
    if (!placed.has(fid)) {
      placed.add(fid);
      order.push(fid);
    }
  });
  DEFAULT_APPS.forEach((id) => {
    if (!placed.has(id)) {
      placed.add(id);
      order.push(id);
    }
  });

  /* How many slots a page held when this was arranged. Absent -- an older
     store, or one written by hand -- the pages are read at whatever size the
     screen holds now, which is what the app did before pages kept their own
     apps. */
  const capacity = Number.isInteger(stored.capacity) && stored.capacity > 0 ? stored.capacity : 0;

  return { order, dock, deleted, folders, capacity };
}

export function saveLayout(layout) {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      order: layout.order,
      dock: layout.dock,
      deleted: layout.deleted,
      folders: layout.folders,
      capacity: layout.capacity,
    }));
  } catch {
    /* Nothing to do: the arrangement simply will not survive a reload. */
  }
}

export function clearLayout() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/* Settings > General > Reset > Reset Home Screen Layout: the stock
   arrangement, its own folders and no others -- but an app that was deleted
   stays deleted, as on iOS, and a stock folder it leaves empty goes too. The Home screen redraws itself from the store at once (main.js
   listens), so Settings never has to reach into SpringBoard. */
const layoutResetListeners = new Set();

export function onLayoutReset(fn) {
  layoutResetListeners.add(fn);
  return () => layoutResetListeners.delete(fn);
}

export function resetHomeScreen() {
  const { deleted } = loadLayout();
  const layout = defaultLayout();
  layout.deleted = deleted;
  Object.keys(layout.folders).forEach((fid) => {
    const folder = layout.folders[fid];
    folder.apps = folder.apps.filter((id) => !deleted.includes(id));
    if (!folder.apps.length) delete layout.folders[fid];
  });
  const gone = (id) => deleted.includes(id) || (isFolderId(id) && !layout.folders[id]);
  layout.order = layout.order.map((id) => (id && gone(id) ? null : id));
  layout.dock = layout.dock.filter((id) => !gone(id));
  saveLayout(layout);
  layoutResetListeners.forEach((fn) => fn());
}

/* Settings > General > Reset > Reset All Settings: every `ios6.` key the
   simulator keeps -- brightness, Invert Colors, wallpapers, the clock, the
   Home screen and the apps deleted from it, AssistiveTouch's spot -- goes,
   so the next launch is the simulator as it first shipped. Only the
   simulator's own keys: another app on this origin keeps its storage.
   Photos in IndexedDB are media, and stay; nothing points at them now. */
export function resetAllSettings() {
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith('ios6.')) keys.push(key);
    }
    keys.forEach((key) => localStorage.removeItem(key));
  } catch {
    /* Nothing stored, or nothing that can be cleared. */
  }
}

/* Where the AssistiveTouch button rests: the screen edge it is stuck to and
   how far along that edge, 0 to 1. Key: `ios6.assistivetouch`. */
const NUBBIT_KEY = 'ios6.assistivetouch';
const EDGES = ['left', 'right', 'top', 'bottom'];

export function loadNubbit() {
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(NUBBIT_KEY) || 'null');
  } catch {
    stored = null;
  }
  if (!stored || !EDGES.includes(stored.edge) || !Number.isFinite(stored.along)) return null;
  return { edge: stored.edge, along: Math.min(1, Math.max(0, stored.along)) };
}

export function saveNubbit(spot) {
  try {
    localStorage.setItem(NUBBIT_KEY, JSON.stringify({ edge: spot.edge, along: spot.along }));
  } catch {
    /* It goes back to its default spot next launch. */
  }
}

/* The app switcher's tray was once kept here, as `ios6.recents`. It holds
   only apps that are running now, and none outlives the page, so the list
   is main.js's alone; what an older version left behind is thrown out. */
export function forgetRecents() {
  try {
    localStorage.removeItem('ios6.recents');
  } catch {
    /* Nothing there. */
  }
}
