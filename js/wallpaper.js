/* The Home screen's and the lock screen's wallpapers, as Settings sets them.
 *
 * Each is either one of the presets in images/wallpapers/ or a photo the
 * owner chose and moved into place. Which it is lives in localStorage under
 * `ios6.wallpaper` -- `{ home, lock }`, each `{ preset: path }` or
 * `{ photo: true }`, a screen still on its stock wallpaper left out -- and a
 * photo itself, too big for localStorage, lives in
 * IndexedDB (database `ios6`, store `wallpapers`, keyed `home` and `lock`),
 * already cropped to the screen by Move and Scale. The last photo chosen is
 * kept there as well, under `recent`, for Camera Roll's thumbnail. A screen's
 * photo is deleted when the screen is given a preset, and at launch if
 * nothing points at it any more (after Reset All Settings).
 *
 * Either store can be missing or refuse (private browsing, cleared data);
 * then the wallpaper falls back to the stock one, and a change lasts until
 * the page reloads.
 *
 * A photo is marked `is-custom` where it is shown: it was cropped to the
 * screen, so it is laid over exactly the screen rather than pinned 20pt up
 * behind the status bar the way Apple's files are (css/base.css,
 * css/lock-screen.css).
 */

/* iOS 6's own, the iPhone 5's 23, each under Apple's file number and in the
   order Settings showed them -- the numbers' own, a four-digit one sorting
   by its first three (the grid on the iPod's capture, image (3).jpg). Each
   keeps Apple's framing -- the iPhone file's full height, the middle of its
   width, a 13 Pro's shape -- with the pixels of the iPad's 2048px master of
   the same picture wherever that covers it. 100 is the water, 104 the
   droplets. */
const IOS6 = (n) => `images/wallpapers/ios6-${n}.jpg`;
export const PRESETS = [100, 101, 102, 104, 115, 116, 117, 119, 121, 122,
  1231, 1232, 1233, 1234, 1235, 128, 1291, 1292, 1293, 1294, 1295, 132,
  134].map(IOS6);

/* What the water and the droplets were called before they took Apple's
   numbers; a choice stored under an old name is read as the new one.
   index.html's first-paint script knows the same two. */
const RENAMED = {
  'images/wallpapers/1.png': IOS6(100),
  'images/wallpapers/2.jpg': IOS6(104),
};

/* A preset's 240px square for the grid, which would otherwise decode every
   wallpaper whole. */
export const presetThumb = (src) =>
  src.replace(/^images\/wallpapers\/([^/.]+)\.\w+$/, 'images/wallpapers/thumbs/$1.jpg');

const STOCK = {
  home: IOS6(104),
  lock: 'images/wallpapers/lock.png',
};

const KEY = 'ios6.wallpaper';
const DB = 'ios6';
const STORE = 'wallpapers';

/* Where each wallpaper is drawn, as selectors: an open folder clones the
   Home screen's, so every copy is found afresh each time. */
let selectors = { home: null, lock: null };
const shown = {
  home: { src: STOCK.home, custom: false },
  lock: { src: STOCK.lock, custom: false },
};
const listeners = new Set();

/* IndexedDB --------------------------------------------------------------- */

let dbPromise = null;

function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch(() => null);
  }
  return dbPromise;
}

async function idb(mode, run) {
  const conn = await db();
  if (!conn) return null;
  return new Promise((resolve) => {
    try {
      const request = run(conn.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

const getBlob = (key) => idb('readonly', (store) => store.get(key));
const putBlob = (key, blob) => idb('readwrite', (store) => store.put(blob, key));
const dropBlob = (key) => idb('readwrite', (store) => store.delete(key));

/* localStorage ------------------------------------------------------------ */

function loadChoices() {
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    stored = null;
  }
  for (const choice of Object.values(stored || {})) {
    if (choice && RENAMED[choice.preset]) choice.preset = RENAMED[choice.preset];
  }
  const valid = (choice) =>
    choice && (choice.photo === true || PRESETS.includes(choice.preset) || Object.values(STOCK).includes(choice.preset));
  return {
    home: stored && valid(stored.home) ? stored.home : { preset: STOCK.home },
    lock: stored && valid(stored.lock) ? stored.lock : { preset: STOCK.lock },
  };
}

function saveChoices(choices) {
  try {
    const kept = {};
    for (const which of ['home', 'lock']) {
      const choice = choices[which];
      if (choice.photo || choice.preset !== STOCK[which]) kept[which] = choice;
    }
    if (Object.keys(kept).length) localStorage.setItem(KEY, JSON.stringify(kept));
    else localStorage.removeItem(KEY);
  } catch {
    /* Lasts until the page reloads. */
  }
}

/* A photo no screen wears is space kept for nothing. Looked for well behind
   the launch, and only where the database already exists: asking would
   otherwise make one. */
const PRUNE_AFTER = 5000;

function prunePhotos() {
  window.setTimeout(async () => {
    try {
      if (indexedDB.databases && !(await indexedDB.databases()).some((found) => found.name === DB)) return;
    } catch {
      return;
    }
    const choices = loadChoices();
    ['home', 'lock'].forEach((which) => {
      if (!choices[which].photo) dropBlob(which);
    });
  }, PRUNE_AFTER);
}

/* Showing ----------------------------------------------------------------- */

function show(which, src, custom) {
  const previous = shown[which].src;
  shown[which] = { src, custom };
  if (selectors[which]) {
    document.querySelectorAll(selectors[which]).forEach((img) => {
      img.classList.toggle('is-custom', custom);
      img.src = src;
    });
  }
  /* The drawn stand-in behind the Home screen is only for a photo that
     failed; a new one gets a fresh chance. */
  if (which === 'home') {
    const backdrop = document.getElementById('backdrop');
    if (backdrop) backdrop.classList.remove('is-photo-missing');
  }
  if (previous.startsWith('blob:') && previous !== src) URL.revokeObjectURL(previous);
  listeners.forEach((fn) => fn(which));
}

async function showChoice(which, choice) {
  if (choice.photo) {
    const blob = await getBlob(which);
    if (blob) {
      show(which, URL.createObjectURL(blob), true);
      return;
    }
    show(which, STOCK[which], false);
    return;
  }
  show(which, choice.preset, false);
}

/* At launch: where each wallpaper is drawn, and what it was left as. */
export function bindWallpapers(where) {
  selectors = { ...selectors, ...where };
  const choices = loadChoices();
  prunePhotos();
  return Promise.all(['home', 'lock'].map((which) => showChoice(which, choices[which])));
}

/* What is showing now: { src, custom }. */
export const wallpaperOf = (which) => ({ ...shown[which] });

/* Called with 'home' or 'lock' whenever one changes; returns the unsubscribe. */
export function onWallpaperChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/* Set `which` -- 'home', 'lock' or 'both' -- to a preset (`{ preset }`) or
   to a photo already cropped to the screen (`{ blob }`). */
export async function setWallpaper(which, choice) {
  const targets = which === 'both' ? ['home', 'lock'] : [which];
  const choices = loadChoices();
  for (const target of targets) {
    if (choice.blob) {
      await putBlob(target, choice.blob);
      choices[target] = { photo: true };
      show(target, URL.createObjectURL(choice.blob), true);
    } else {
      choices[target] = { preset: choice.preset };
      dropBlob(target);
      show(target, choice.preset, false);
    }
  }
  saveChoices(choices);
}

/* The last photo chosen from the camera roll, for its row's thumbnail. */
export const recentPhoto = () => getBlob('recent');
export const rememberPhoto = (blob) => putBlob('recent', blob);
