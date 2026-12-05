/* The installed apps.
 *
 * `removable` follows iOS 6 exactly: built-in apps have no delete badge, and
 * only the ones that shipped through the App Store can be deleted.
 */

export const APPS = {
  phone:       { name: 'Phone',        removable: false },
  mail:        { name: 'Mail',         removable: false },
  safari:      { name: 'Safari',       removable: false },
  music:       { name: 'Music',        removable: false },
  messages:    { name: 'Messages',     removable: false },
  calendar:    { name: 'Calendar',     removable: false },
  photos:      { name: 'Photos',       removable: false },
  camera:      { name: 'Camera',       removable: false },
  videos:      { name: 'Videos',       removable: false },
  maps:        { name: 'Maps',         removable: false },
  weather:     { name: 'Weather',      removable: false },
  passbook:    { name: 'Passbook',     removable: false },
  notes:       { name: 'Notes',        removable: false },
  reminders:   { name: 'Reminders',    removable: false },
  clock:       { name: 'Clock',        removable: false },
  gamecenter:  { name: 'Game Center',  removable: false },
  newsstand:   { name: 'Newsstand',    removable: false },
  itunes:      { name: 'iTunes',       removable: false },
  appstore:    { name: 'App Store',    removable: false },
  settings:    { name: 'Settings',     removable: false },
  contacts:    { name: 'Contacts',     removable: false },
  calculator:  { name: 'Calculator',   removable: false },
  compass:     { name: 'Compass',      removable: false },
  stocks:      { name: 'Stocks',       removable: false },
  voicememos:  { name: 'Voice Memos',  removable: false },
  facetime:    { name: 'FaceTime',     removable: false },
  ibooks:      { name: 'iBooks',       removable: true },
  podcasts:    { name: 'Podcasts',     removable: true },
  findfriends: { name: 'Find Friends', removable: true },
  findiphone:  { name: 'Find iPhone',  removable: true },
  /* Not an iOS app: the simulator's Sleep button, which has no hardware to
     be. Tapping it locks the phone (js/lock-screen.js). Built in, so it can
     never be deleted and leave no way to lock. */
  lock:        { name: 'Lock',         removable: false },
  /* Not an iOS app either: holding the Sleep button, which brings up "slide
     to power off" (js/power-off.js). Built in, like Lock. */
  poweroff:    { name: 'Power Off',    removable: false },
  /* Nor this: a home-screen web app has no browser controls, so this is the
     reload button. Tapping it loads the page again, with whatever the server
     now has (js/main.js). Built in, like the other two. */
  refresh:     { name: 'Refresh',      removable: false },
};

/* Icons flow across pages in this order. It is laid out for an iPhone 13
   Pro's six-row page, DEFAULT_CAPACITY slots, the page size it is stored as;
   a screen that holds fewer spills each page's last icons onto the next.
   `null` is a hole that ends the first page early. */
export const DEFAULT_CAPACITY = 24;

export const DEFAULT_ORDER = [
  'messages', 'calendar', 'photos', 'camera',
  'videos', 'maps', 'weather', 'passbook',
  'notes', 'reminders', 'clock', 'stocks',
  'contacts', 'compass', 'folder-1', 'calculator',
  'newsstand', 'itunes', 'appstore', 'gamecenter',
  'settings', null, null, null,
  'facetime', 'podcasts', 'ibooks', 'lock', 'refresh', 'poweroff',
];

/* The folders the stock arrangement comes with, named where it names them. */
export const DEFAULT_FOLDERS = {
  'folder-1': { name: 'Utilities', apps: ['voicememos', 'findiphone', 'findfriends'] },
};

export const DEFAULT_DOCK = ['phone', 'mail', 'safari', 'music'];

export const DOCK_CAPACITY = 4;

export const appName = (id) => (APPS[id] ? APPS[id].name : id);

export const isRemovable = (id) => Boolean(APPS[id] && APPS[id].removable);

/* Lock, Refresh and Power Off are the simulator's own buttons, not apps, and
   are not laid out like them: each keeps the exact cell it is put in, anywhere on
   its page, holes before it and all, and the page's apps flow around it. */
const FREE = new Set(['lock', 'refresh', 'poweroff']);

/* The same three, in the order the app switcher's tray shows them on the
   page it keeps for them (js/switcher.js). */
export const CONTROLS = ['lock', 'refresh', 'poweroff'];

export const isFree = (id) => FREE.has(id);

/* The apps that open when tapped. Each is a module at apps/<id>/<id>.js with
   its stylesheet beside it, apps/<id>/<id>.css, which js/app-host.js loads
   the first time it opens. Every other app's tap only flashes. */
const OPENS = new Set([
  'settings', 'calculator', 'notes', 'clock', 'weather',
  'music', 'videos', 'messages', 'passbook', 'mail', 'gamecenter',
]);

export const opens = (id) => OPENS.has(id);

/* Every app that opens, the working ones first: the order js/app-host.js
   fetches them in behind a launch. */
export const openable = () => [...OPENS];

/* Apple's own artwork, lifted off the device by ImportIOS6Assets.py: each a
   118x120 canvas with its drop shadow baked in. Add a PNG named <id>.png to
   images/apps/ and add the id here; anything not listed falls back to the
   drawing in js/icon-art.js. */
const REAL_ICONS = new Set([
  'messages', 'calendar', 'photos', 'camera', 'videos', 'maps', 'weather',
  'passbook', 'notes', 'reminders', 'clock', 'gamecenter', 'newsstand',
  'itunes', 'appstore', 'settings', 'contacts', 'calculator', 'stocks',
  'voicememos', 'music', 'mail', 'safari', 'phone', 'facetime', 'ibooks',
  'findiphone', 'compass',
]);

export const iconFile = (id) => (REAL_ICONS.has(id) ? `images/apps/${id}.png` : null);

/* SpringBoard composites the day and date onto a blank template. */
export const isLiveIcon = (id) => id === 'calendar';

/* Folders ------------------------------------------------------------------
 *
 * SpringBoard names a new folder after a genre both apps share. Every built-in
 * app lists its genres, best match first, under SBMatchingApplicationGenres in
 * its Info.plist; these are copied from the device. An App Store app has the
 * one genre it was filed under. Passbook lists none, so anything paired with
 * it gets the fallback. The four apps the iPod never had are marked: their
 * genres come from the App Store, not from a plist.
 */
const GENRES = {
  phone:       ['Productivity', 'Business', 'Social Networking'],
  facetime:    ['Productivity', 'Business', 'Social Networking'],
  mail:        ['Productivity', 'Utilities', 'Business'],
  safari:      ['Productivity', 'Utilities'],
  music:       ['Music', 'Entertainment'],
  messages:    ['Productivity', 'Utilities', 'Social Networking'],
  calendar:    ['Productivity', 'Utilities', 'Business'],
  photos:      ['Photography', 'Entertainment'],
  camera:      ['Photography', 'Entertainment'],
  videos:      ['Entertainment'],
  maps:        ['Navigation', 'Travel', 'Reference'],
  weather:     ['Weather', 'News', 'Reference', 'Travel'],
  passbook:    [],
  notes:       ['Productivity', 'Utilities', 'Business'],
  reminders:   ['Productivity', 'Utilities', 'Business'],
  clock:       ['Utilities', 'Travel', 'Reference'],
  gamecenter:  ['Games', 'Entertainment', 'Lifestyle'],
  itunes:      ['Lifestyle', 'Music'],
  appstore:    ['Lifestyle', 'Entertainment'],
  settings:    ['Utilities'],
  contacts:    ['Productivity', 'Utilities', 'Business'],
  calculator:  ['Utilities', 'Productivity', 'Education', 'Finance'],
  stocks:      ['Finance', 'News', 'Reference'],
  voicememos:  ['Business', 'Utilities'],
  ibooks:      ['Books'],
  compass:     ['Utilities', 'Navigation', 'Reference'],   /* not on the iPod */
  podcasts:    ['Entertainment'],                          /* not on the iPod */
  findfriends: ['Social Networking'],                      /* not on the iPod */
  findiphone:  ['Utilities'],                              /* not on the iPod */
  lock:        ['Utilities'],                              /* the simulator's own */
  refresh:     ['Utilities'],                              /* the simulator's own */
  poweroff:    ['Utilities'],                              /* the simulator's own */
};

/* SpringBoard's FolderNaming.strings: a genre's short name as a folder title.
   A genre missing here keeps its own name. */
const FOLDER_NAMES = {
  'Social Networking': 'Social',
  'Healthcare & Fitness': 'Health',
};

export const DEFAULT_FOLDER_NAME = 'Folder';

/* The first genre of the app being dropped on that the dropped app shares. */
export function suggestFolderName(targetId, droppedId) {
  const theirs = new Set(GENRES[droppedId] || []);
  const genre = (GENRES[targetId] || []).find((g) => theirs.has(g));
  return genre ? FOLDER_NAMES[genre] || genre : DEFAULT_FOLDER_NAME;
}

/* Newsstand is a folder of its own in iOS 6. It cannot go into one, and
   nothing can be dropped onto it. */
export const canFolder = (id) => Object.prototype.hasOwnProperty.call(APPS, id) && id !== 'newsstand';
