/* iOS 6 Simulator — lock screen, power-off, Home screen, and the apps it
 * opens.
 *
 * Boot order: build the icons, measure the screen, lay them out, put the
 * lock screen over them, then hand the pointer over to the input pipeline.
 */

/* First: while the phone is turned, it turns the screen box back upright
   and rewrites the coordinates everything below reads. */
import { turnedInsets } from './portrait.js';
import { SpringBoard } from './springboard.js';
import { Paging } from './paging.js';
import { EditMode } from './edit-mode.js';
import { FolderView } from './folder-view.js';
import { NEWSSTAND } from './newsstand.js';
import { Spotlight } from './spotlight.js';
import { LockScreen } from './lock-screen.js';
import { PowerOff } from './power-off.js';
import { AppHost } from './app-host.js';
import { AssistiveTouch } from './assistive-touch.js';
import { HomeButton } from './home-button.js';
import {
  HOME_STYLES, fitHomeButton, getHomeStyle, hasHomeButton, onHomeStyleChange, setHomeStyle,
} from './home-style.js';
import { bindInput } from './input.js';
import { bindKeyboard, keyboardDebug, onKeyboardCover, watchKeyboard } from './keyboard.js';
import { Switcher } from './switcher.js';
import { NotificationCenter } from './notification-center.js';
import {
  badgeCount, clearApp, isNotifier, onNotificationsChange, post as postNotification, useFixture,
} from './notifications.js';
import { alertIsOpen } from './alert.js';
import { CONTROLS } from './apps.js';
import { clearLayout, forgetRecents, onLayoutReset } from './storage.js';
import { requestNote } from './notes-store.js';
import { now as clockNow, onClockChange } from './clock.js';
import { refreshWeatherIcons, setBadge } from './icon-view.js';
import { onWeatherChange } from './weather-store.js';
import { startRinger } from './alarms.js';
import { bindBrightness } from './brightness.js';
import { onIconSizeChange } from './icon-size.js';
import { bindInvert } from './invert-colors.js';
import { bindWallpapers } from './wallpaper.js';
import { checkForRefresh, registerServiceWorker } from './pwa.js';

const byId = (id) => document.getElementById(id);

const refs = {
  phone: byId('phone'),
  chin: byId('chin'),
  homeButton: byId('home-button'),
  device: byId('device'),
  backdrop: byId('backdrop'),
  springboard: byId('springboard'),
  track: byId('track'),
  icons: byId('icons'),
  dots: byId('page-dots'),
  dock: byId('dock'),
  dockIcons: byId('dock-icons'),
  dragLayer: byId('drag-layer'),
  folder: byId('folder'),
  folderTitle: byId('folder-title'),
  folderName: byId('folder-name'),
  folderInput: byId('folder-input'),
  folderClear: byId('folder-clear'),
  folderIcons: byId('folder-icons'),
  folderEdgeTop: byId('folder-edge-top'),
  folderEdgeBottom: byId('folder-edge-bottom'),
  spotlight: byId('spotlight'),
  searchInput: byId('search-input'),
  searchClear: byId('search-clear'),
  results: byId('results'),
  alertLayer: byId('alert-layer'),
  appLayer: byId('app-layer'),
  keyboard: byId('keyboard'),
  assistiveTouch: byId('assistive-touch'),
  lock: byId('lock'),
  lockSheet: byId('lock-sheet'),
  lockBackdrop: byId('lock-backdrop'),
  lockLcd: byId('lock-lcd'),
  lockBar: byId('lock-bar'),
  lockWell: byId('lock-well'),
  lockKnob: byId('lock-knob'),
  lockGrabber: byId('lock-grabber'),
  backlight: byId('backlight'),
  power: byId('power'),
  powerDim: byId('power-dim'),
  powerTop: byId('power-top'),
  powerBottom: byId('power-bottom'),
  powerWell: byId('power-well'),
  powerKnob: byId('power-knob'),
  powerCancel: byId('power-cancel'),
  powerOff: byId('power-off'),
  powerSpinner: byId('power-spinner'),
  powerWake: byId('power-wake'),
};

const params = new URLSearchParams(window.location.search);
if (params.has('reset')) clearLayout();

/* What the Refresh button left behind for the load it asked for (`refresh()`
   below): the page it was pressed on, so the simulator comes back there,
   unlocked, rather than on the lock screen. Not the app that was open: a
   load ends every app, as a restart of the phone did. Read once and thrown
   away -- any other load starts on the lock screen. */
const RESUME_KEY = 'ios6.refresh';
let resumed = null;
try {
  resumed = JSON.parse(window.sessionStorage.getItem(RESUME_KEY));
  window.sessionStorage.removeItem(RESUME_KEY);
} catch {
  /* No session storage: it comes back locked. */
}
if (!resumed || typeof resumed !== 'object') resumed = null;

/* What Settings last set: the brightness, and each screen's wallpaper. */
bindBrightness(byId('brightness'));
bindInvert(byId('invert-colors'));
bindWallpapers({ home: '.wallpaper--photo', lock: '.lock__wallpaper' });

/* The drawn wallpaper stands in only for a photo that will not load. One
   still coming out of IndexedDB has no src yet, and is not missing. */
const photo = refs.backdrop.querySelector('.wallpaper--photo');
const photoMissing = () => refs.backdrop.classList.add('is-photo-missing');
if (!photo || (photo.hasAttribute('src') && photo.complete && !photo.naturalWidth)) photoMissing();
else photo.addEventListener('error', photoMissing, { once: true });

/* How much of the top of the page iOS's own status bar covers.
 *
 * The app draws no status bar: a Home screen web app always has iOS's, and a
 * Safari tab has Safari's. The page asks for the `default` style, so iOS lays
 * it out below its bar and this is 0. Where iOS lets the page run up behind
 * the bar anyway, the bar is the
 * top safe-area inset -- 20pt, 47pt, more around a Dynamic Island -- and a
 * probe is the only reliable way to read env() from script.
 *
 * iOS 10 has no env(). There a Home screen page as tall as the screen is
 * behind the 20pt bar. That is settled once, at launch, before a keyboard
 * can shrink innerHeight.
 */
const hasEnv = Boolean(window.CSS && CSS.supports && CSS.supports('padding-top: env(safe-area-inset-top)'));
const behindBarWithoutEnv =
  !hasEnv && navigator.standalone === true && window.innerHeight >= window.screen.height;

function statusBarInset() {
  /* Turned on its side, iOS draws no status bar and the page runs to the
     glass: the box, turned back upright, starts at the notch, and the
     band covers it as it would the bar. */
  const turned = turnedInsets();
  if (turned) return turned.top;
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;top:0;left:0;width:0;visibility:hidden;pointer-events:none;' +
    'height:constant(safe-area-inset-top);height:env(safe-area-inset-top,0px)';
  document.body.appendChild(probe);
  const inset = probe.getBoundingClientRect().height;
  probe.remove();
  return inset || (behindBarWithoutEnv ? 20 : 0);
}

const applyStatusBand = () =>
  refs.device.style.setProperty('--status-band', `${statusBarInset()}px`);

applyStatusBand();

/* The Home button's glass (js/home-style.js). With the button chosen, and a
   phone tall enough for it, the screen box is an iPhone 5's 4" screen across
   the phone's width, below iOS's status bar, and the glass is the rest of
   the phone. Otherwise the screen is the whole phone, as it always was.
   Before anything measures the screen. */
const applyHomeStyle = () => {
  const root = document.documentElement;
  const band = parseFloat(refs.device.style.getPropertyValue('--status-band')) || 0;
  /* On a desktop the handset's frame is shorter with a button under its
     screen (css/base.css): measure it as it would then be. */
  root.classList.toggle('has-home-button', getHomeStyle() === 'button');
  const chin = fitHomeButton(refs.phone.clientWidth, refs.phone.clientHeight - band);
  const on = hasHomeButton();
  root.classList.toggle('has-home-button', on);
  refs.phone.style.setProperty('--chin-h', `${on ? chin : 0}px`);
  refs.chin.hidden = !on;
};

applyHomeStyle();

const ctx = { date: clockNow() };

const springboard = new SpringBoard(refs, ctx);
const paging = new Paging(refs);

const folders = new FolderView(refs, springboard, paging);

springboard.onPagesChange = (pages, animate) => paging.setPages(pages, animate);
springboard.folderView = folders;
springboard.mount();

/* The Home button is drawn at the Home screen's own scale (js/layout.js),
   so the Icon Size setting that sizes the icons and the lock screen sizes it
   with them. Its glass is not theirs to size: that is what the screen
   leaves. */
const applyButtonScale = () =>
  refs.phone.style.setProperty('--chin-s', String(springboard.metrics.scale));

applyButtonScale();

const editMode = new EditMode(refs, springboard, paging, folders);

/* The app switcher's tray (js/switcher.js): the apps that are open, the
   one last used first. Every app in it is alive (js/app-host.js), so the
   list is kept nowhere but here: a load of the page starts with none, as
   it starts with no app running, and powering off empties it. A tap on one
   brings it forward, in place of the app in front if there is one; its
   badge, while they wobble, quits it and takes it off the list. A page to
   the apps' left holds the icon size, and one left again the simulator's
   own three buttons. */
let recents = [];
forgetRecents();
const setRecents = (ids) => {
  recents = ids;
  switcher.setApps(recents);
};
const switcher = new Switcher(
  {
    device: refs.device,
    lifted: [refs.backdrop, refs.springboard, refs.appLayer],
    fader: refs.springboard,
    tray: byId('switcher'),
    strip: byId('switcher-strip'),
    slider: byId('switcher-slider'),
    thumb: byId('switcher-thumb'),
    value: byId('switcher-value'),
    apps: byId('switcher-apps'),
    controls: byId('switcher-controls'),
    catcher: byId('switcher-catch'),
  },
  {
    controls: CONTROLS,
    /* Lock, Refresh or Power Off, on the tray's own page of them: what a
       tap on its icon does, the tray on its way down. */
    onControl(id) {
      switcher.close();
      launch(id);
    },
    front: () => (apps && apps.current ? apps.current.id : null),
    onPick(id, el) {
      const front = apps.current ? apps.current.id : null;
      switcher.close();
      if (front === id) return;
      if (front) apps.switchTo(id, el);
      else launch(id, el);
    },
    onQuit(id) {
      apps.quit(id);
      setRecents(recents.filter((other) => other !== id));
    },
  }
);
const spotlight = new Spotlight(
  { spotlight: refs.spotlight, input: refs.searchInput, clear: refs.searchClear, results: refs.results },
  springboard,
  ctx
);

let spotlightOpen = false;
paging.hooks.onSettle = (index) => {
  const shouldOpen = index === 0;
  if (shouldOpen === spotlightOpen) return;
  spotlightOpen = shouldOpen;
  if (shouldOpen) spotlight.open();
  else spotlight.close();
  if (shouldOpen) editMode.exit();
};

paging.goTo(resumed && Number.isInteger(resumed.page) ? resumed.page : 1, false);

/* The lock screen goes up at every launch, over the Home screen already laid
   out beneath it. `?unlocked` skips it while working on the Home screen;
   `?now=2026-09-24T14:58` freezes its clock, for tests. */
const frozen = params.has('now') ? new Date(params.get('now')) : null;
let power = null;
let apps = null;
let center = null;

/* Put the Home screen straight where nobody sees it, while the screen is
   dark: a folder closes, edit mode ends, the keyboard goes down with the
   focus it was up for. */
const tidy = () => {
  if (center) center.tidy();
  switcher.close({ immediate: true });
  folders.close({ immediate: true });
  editMode.exit();
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
};

const lock = new LockScreen(
  {
    device: refs.device,
    lock: refs.lock,
    sheet: refs.lockSheet,
    backdrop: refs.lockBackdrop,
    lcd: refs.lockLcd,
    bar: refs.lockBar,
    well: refs.lockWell,
    knob: refs.lockKnob,
    label: refs.lockWell.querySelector('.slider__label'),
    grabber: refs.lockGrabber,
    times: [...refs.lock.querySelectorAll('.lock__time')],
    dates: [...refs.lock.querySelectorAll('.lock__date')],
    springboard: refs.springboard,
    icons: refs.icons,
    dock: refs.dock,
    dots: refs.dots,
    backlight: refs.backlight,
    appLayer: refs.appLayer,
    assistiveTouch: refs.assistiveTouch,
  },
  paging,
  {
    now: frozen && !Number.isNaN(frozen.getTime()) ? () => frozen : undefined,
    onSleep: tidy,
    /* Unlocked for a notification on the lock screen's list: its app. */
    onView: (item) => center.view(item),
    /* Powered off, the lock screen is up under the black: its keys and
       touches wait for the screen to wake. */
    blocked: () => Boolean(power && power.active),
    behind: () => Boolean(apps && apps.isOpen),
  }
);
if (params.has('unlocked') || resumed) lock.finish();
else lock.show();

/* "slide to power off". Slid, the phone goes off; while the screen is black
   it is put into the state a phone starts in -- tidied, on its first page,
   the lock screen up -- so "tap to wake" wakes it there. */
power = new PowerOff(
  {
    device: refs.device,
    springboard: refs.springboard,
    appLayer: refs.appLayer,
    assistiveTouch: refs.assistiveTouch,
    power: refs.power,
    dim: refs.powerDim,
    top: refs.powerTop,
    bottom: refs.powerBottom,
    well: refs.powerWell,
    knob: refs.powerKnob,
    label: refs.powerWell.querySelector('.slider__label'),
    cancel: refs.powerCancel,
    off: refs.powerOff,
    spinner: refs.powerSpinner,
    wake: refs.powerWake,
  },
  {
    behind: () => lock.active || Boolean(apps && apps.isOpen),
    lockActive: () => lock.active,
    onOff() {
      apps.close();
      setRecents([]);
      tidy();
      paging.goTo(1, false);
      lock.show();
    },
  }
);

/* Apps. Home is the Home button under the screen where the simulator has
   one, and AssistiveTouch's button, while an app is open, where it has not
   (js/home-style.js). Coming back, the Home screen flies in as it does on
   unlock -- unless a folder is still open over it, or the app was opened
   from Spotlight, where there is nothing to fly. */
const blocked = () => lock.active || lock.sleeping || power.active;
const assistive = new AssistiveTouch(refs.assistiveTouch, refs.device, {
  /* The Home button: with Notification Center down over the app, it sends
     that back up first. */
  onTap: () => (center.isOpen ? center.close() : apps.home()),
});
apps = new AppHost(
  { device: refs.device, layer: refs.appLayer, springboard: refs.springboard },
  {
    /* AssistiveTouch stands in for a Home button only where there is none. */
    assistive: {
      show: (id) => { if (!hasHomeButton()) assistive.show(id); },
      hide: () => assistive.hide(),
    },
    blocked,
    /* Escape, on a desktop, is a click of the Home button: with the tray
       up under the app it puts the tray away, and only the next leaves. */
    onEscape: () => pressHome(),
    onOpen(id) {
      setRecents([id, ...recents.filter((other) => other !== id)]);
      /* An app opened has been seen: what it had in Notification Center
         goes, and its badge with it. */
      if (isNotifier(id)) clearApp(id);
    },
    onHome() {
      switcher.close({ immediate: true });
      return folders.isOpen || paging.index === 0 ? [] : lock.flyIn();
    },
  }
);

/* Notification Center (js/notification-center.js): the sheet pulled down
   from the top edge of the screen, over the Home screen or an app, and what
   a notification does as it arrives -- a banner, an alert, the lock
   screen's list. Not while the phone is locked, off, on its way to sleep,
   or under an alert. */
center = new NotificationCenter(
  {
    device: refs.device,
    root: byId('notification-center'),
    sheet: byId('nc-sheet'),
    shadow: byId('nc-shadow'),
    list: byId('nc-list'),
    widgets: byId('nc-widgets'),
    sections: byId('nc-sections'),
    empty: byId('nc-empty'),
    handle: byId('nc-handle'),
    banner: byId('banner'),
  },
  {
    canOpen: () => !blocked() && !alertIsOpen() && !apps.busy,
    front: () => (apps.current ? apps.current.id : null),
    isLocked: () => lock.active || lock.sleeping,
    lock,
    alertLayer: refs.alertLayer,
    launch: (id) => bringForward(id),
  }
);

/* A notification was tapped: its app comes to the front, from wherever the
   phone is -- in place of the app in front, if there is one. An app with
   nothing to open stays where it is, as its icon does. */
function bringForward(id) {
  const front = apps.current ? apps.current.id : null;
  if (front === id || blocked()) return;
  switcher.close({ immediate: true });
  if (front) apps.switchTo(id);
  else launch(id);
}

/* The red badges: an app's icon wears the number of notifications it has
   that have not been cleared, and a folder's the sum of its apps'. Looked at
   again whenever the board changes and whenever the Home screen is drawn,
   since a drawing may have made an icon anew. */
function refreshBadges() {
  springboard.elements.forEach((el, id) => {
    const folder = springboard.folder(id);
    setBadge(el, folder ? folder.apps.reduce((sum, app) => sum + badgeCount(app), 0) : badgeCount(id));
  });
}
const drawHome = springboard.render.bind(springboard);
springboard.render = (...args) => {
  drawHome(...args);
  refreshBadges();
};
onNotificationsChange((what) => { if (what !== 'dnd') refreshBadges(); });
refreshBadges();

/* Refresh: the page loaded again, which a Home screen web app has no button
   for. Where a service worker answers for the page it is first asked what
   the server now has (js/pwa.js) -- the screen black around the power-off
   spinner meanwhile -- or the load would only bring the phone's own copy
   back. The page it was pressed on is left for the next load to return to;
   the apps that were open are not, and start fresh. */
let refreshing = false;
function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    window.sessionStorage.setItem(RESUME_KEY, JSON.stringify({ page: paging.index }));
  } catch {
    /* It comes back locked. */
  }
  const reload = () => window.location.reload();
  if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) {
    reload();
    return;
  }
  const off = byId('power-off');
  byId('power-wake').hidden = true;
  byId('power-spinner').removeAttribute('hidden');   // an SVG element has no .hidden property
  off.hidden = false;
  off.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-in' });
  checkForRefresh().then(reload, reload);
}

/* Opening an app: Lock is a press of the Sleep button, Power Off is holding
   it down, Refresh loads the page again, and an app with a module of its own opens (js/app-host.js). `from`
   is the icon or Spotlight result tapped, which the app zooms out of.
   Hoisted: the switcher's tray, made above, opens apps too. */
function launch(id, from) {
  if (id === 'lock') lock.sleep();
  else if (id === 'poweroff') power.show();
  else if (id === 'refresh') refresh();
  /* Newsstand is not an app but a folder SpringBoard keeps: it opens where
     it stands, onto its shelf (js/newsstand.js) -- from Spotlight, on its
     own page first. */
  else if (id === NEWSSTAND) folders.reveal(id);
  else {
    /* A Spotlight result that is a note says which (js/spotlight.js);
       Notes takes it as it comes to the front. Opened any other way it is
       asked for none. */
    if (id === 'notes') {
      const note = from && from.dataset ? Number(from.dataset.note) : NaN;
      requestNote(Number.isInteger(note) ? note : null);
    }
    return apps.open(id, from);
  }
  return true;
}

/* The Home button (js/home-button.js), where the simulator has one. A
   click does what iOS 6's did, the first of these that applies: it wakes a
   phone that is off, puts "slide to power off" away, stops the tray's apps
   wobbling, puts the tray away, leaves the app, stops the icons wobbling,
   closes the folder, and on the Home screen goes to the first page -- or,
   from the first page, to Spotlight, and from Spotlight back. On the lock screen, which is
   already awake, it does nothing, as it did. (That it cancels the power-off
   slider is from memory, not from the device.) */
const pressHome = () => {
  if (power.state === 'off') power.wake();
  else if (power.state === 'shown') power.cancel();
  else if (blocked() || alertIsOpen()) return;
  else if (center.isOpen || center.moving) center.close();
  else if (switcher.isOpen) {
    if (!switcher.stopEditing()) switcher.close();
  } else if (apps.isOpen) apps.home();
  else if (editMode.drag) return;
  else if (editMode.active) editMode.exit();
  else if (folders.isOpen) folders.close();
  else paging.goTo(paging.index === 1 ? 0 : 1);
};

/* A double-click raises the switcher's tray -- under the app, if one is
   open. Not from Spotlight, where the upward swipe does not raise it
   either: there it is a click. And not while the tray is up: then one
   click puts it away, and the button is not kept waiting for a second. */
const canRaiseTray = () =>
  !blocked() && !alertIsOpen() && !editMode.drag && (apps.isOpen ? !apps.busy : paging.index > 0);
const canDoublePress = () => !switcher.isOpen && !center.isOpen && canRaiseTray();

const doublePressHome = () => {
  if (center.isOpen || center.moving) {
    center.close();
    return;
  }
  if (switcher.isOpen) {
    switcher.close();
    return;
  }
  if (!canRaiseTray()) return;
  if (!apps.isOpen) {
    editMode.exit();
    folders.close({ immediate: true });
  }
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  switcher.open();
};

const home = new HomeButton(
  { chin: refs.chin, button: refs.homeButton },
  { onPress: pressHome, onDouble: doublePressHome, canDouble: canDoublePress }
);

bindInput({
  refs, springboard, paging, editMode, spotlight, folders, switcher, launch,
  blocked: () => blocked() || apps.isOpen,
});

/* The keyboard (js/keyboard.js): iOS 6's, raised for whatever field has
   the focus -- Spotlight's and a folder's name here, an app's in its own
   layer. The Home screen is told how much of itself it covers, so
   Spotlight's results end above the keys. */
bindKeyboard({ device: refs.device, root: refs.keyboard });
watchKeyboard(refs.springboard);
/* AssistiveTouch's button rides up out of the keyboard's way, and the Home
   screen slides up under a folder whose name would be beneath it. */
onKeyboardCover((px) => {
  assistive.clearOf(px);
  folders.rise(px);
});

/* `?kb=numbers` has the keyboard up at launch, over Spotlight, at once and
   on that page -- `letters`, `numbers` or `symbols` -- for a capture:
   tests/keyboard-pixel.py sets it beside UIKit's own picture of it.
   `&kbtype=url` is the URL keyboard, `&kblook=alert` the translucent one
   an alert raised, `&kbshift=off|on|locked` its shift, `&kbenter=go` its
   return key, `&kbtext=a` something typed, `&kbpress=q` a key held with
   its pop-up up, and `&kbhold=e` one held until its tray opened. */
if (params.has('kb')) {
  paging.goTo(0, false);
  keyboardDebug.raise(refs.searchInput, {
    page: params.get('kb'),
    type: params.get('kbtype'),
    look: params.get('kblook'),
    shift: params.get('kbshift'),
    enter: params.get('kbenter'),
    text: params.get('kbtext'),
    press: params.get('kbpress'),
    hold: params.get('kbhold'),
  });
}

/* An alarm or the timer going off (js/alarms.js): SpringBoard's to ring,
   whether or not Clock is open -- over the lock screen if the phone is
   locked, in an alert if it is not. Not while the phone is off, or on its
   way to sleep or out of it. */
startRinger({
  alertLayer: refs.alertLayer,
  isLocked: () => lock.active,
  lockRing: (what) => lock.ring(what),
  canRing: () => !power.active && !lock.sleeping && !lock.unlocking,
});

/* `?open=settings` opens an app at launch, for working on it. */
/* `?open=newsstand` has it open at once, with no parting: for a capture. */
if (params.get('open') === NEWSSTAND) {
  const at = springboard.locate(NEWSSTAND);
  if (at && at.where === 'grid') paging.goTo(Math.floor(at.index / springboard.metrics.capacity) + 1, false);
  folders.open(NEWSSTAND, { immediate: true });
  /* `&pull=113` holds its shelves pulled that many points down (or, minus,
     up), as a finger would: a capture cannot hold one there. */
  const pull = Number(params.get('pull'));
  if (pull && folders.shelf) {
    folders.shelf.el.querySelector('.ns-case').style.transform =
      `translate3d(0, ${pull * springboard.metrics.scale}px, 0)`;
  }
} else if (params.has('open')) launch(params.get('open'));

/* `?tray=messages,weather` brings the app switcher's tray up at launch
   holding those apps, at once and with no rise: tests/switcher-pixel.py
   sets it beside the owner's capture of the real one. */
if (params.has('tray')) {
  switcher.setApps(params.get('tray').split(',').filter(Boolean));
  switcher.open({ immediate: true });
}

/* `?nc=open` has Notification Center down at launch, at once and with no
   fall, for a capture: tests/nc-pixel.py sets it beside the owner's capture
   of the real one. `&ncdemo=guide` fills it with the notifications in
   Apple's own figure of one (js/nc/samples.js), kept nowhere. */
if (params.has('nc')) {
  const show = () => center.open({ immediate: true });
  if (params.has('ncdemo')) {
    import('./nc/samples.js').then(({ fixture }) => {
      useFixture(fixture(params.get('ncdemo'), clockNow()));
      show();
    });
  } else show();
}

/* `?notify=messages,mail` sends those apps' samples once the phone is up,
   in that order, for a capture or a look: a banner over the Home screen,
   or the lock screen's list without `unlocked`. */
if (params.has('notify')) {
  center.ensure().then(async () => {
    const { sample } = await import('./nc/samples.js');
    params.get('notify').split(',').filter(isNotifier).forEach((app, i) => {
      postNotification({ app, ...sample(app), at: clockNow().getTime() + i });
    });
  });
}

/* The screen box changes on rotation and on a desktop resize -- not for the
   keyboard, which is the simulator's own and lies over the screen
   (js/keyboard.js). Re-measure, then put everything back where it belongs
   without animating. */
let resizeTimer = 0;
const relayout = () => {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    layout();
  }, 60);
};

/* Measure and place everything, now. */
function layout() {
  window.clearTimeout(resizeTimer);
  folders.close({ immediate: true });
  applyStatusBand();
  applyHomeStyle();
  springboard.remeasure();
  applyButtonScale();
  springboard.render(true);
  paging.setPages(springboard.pageCount());
  paging.goTo(paging.index, false);
  /* Which Home button there is may have changed with the phone's shape:
     whose button an open app shows, and whether there is a button to
     shine. */
  switcher.relayout();
  center.relayout();
  if (hasHomeButton()) assistive.hide();
  else if (apps.current && !apps.leaving) assistive.show(apps.current.id);
  assistive.relayout();
  home.sync();
}

window.addEventListener('resize', relayout);
window.addEventListener('orientationchange', relayout);

/* Settings chose the other Home button (js/home-style.js): the screen
   changes shape under it at once, before Settings draws another frame. */
onHomeStyleChange((what) => {
  if (what !== 'style') return;
  switcher.close({ immediate: true });
  layout();
});

/* Settings changed the icon size (js/icon-size.js): measure again. */
onIconSizeChange(relayout);

/* Calendar wears the real date, so it has to notice midnight -- in a folder's
   minis as well as on its own icon. The year too: the same day of another
   year, which Settings can set, is another day of the week. */
const checkDate = () => {
  const now = clockNow();
  if (now.getDate() === ctx.date.getDate() && now.getMonth() === ctx.date.getMonth() &&
      now.getFullYear() === ctx.date.getFullYear()) return;
  ctx.date = now;
  springboard.refreshDate();
};
window.setInterval(checkDate, 60000);

/* Settings set the clock (js/clock.js): Calendar and the lock screen show
   the new time at once rather than at the next minute. */
onClockChange(() => {
  checkDate();
  if (lock.active) lock.updateClock();
});

/* Weather went from Fahrenheit to Celsius, or back (js/weather-store.js):
   its icon is the other one. */
onWeatherChange((what) => {
  if (what === 'unit') refreshWeatherIcons();
});

/* Settings reset the Home screen (js/storage.js): redraw it from the store,
   on its first page, behind the app that asked. */
onLayoutReset(() => {
  folders.close({ immediate: true });
  editMode.exit();
  springboard.reload();
  paging.setPages(springboard.pageCount(), false);
  if (paging.index !== 0) paging.goTo(1, false);
});

/* Once loaded, keep the app's files on the phone for the next launch
   (js/pwa.js). */
registerServiceWorker();

/* Escape hatch for a home screen someone has rearranged into a corner. */
window.iOS6 = {
  reset() {
    clearLayout();
    window.location.reload();
  },
  /* Lock the phone, exactly as the Lock app does. */
  lock() {
    lock.sleep();
  },
  /* Bring up "slide to power off", exactly as the Power Off app does. */
  powerOff() {
    power.show();
  },
  /* Load the page again, exactly as the Refresh app does. */
  refresh() {
    refresh();
  },
  /* Open an app, as a tap on its icon does, and go Home from it. */
  open(id) {
    return launch(id);
  },
  home() {
    apps.home();
  },
  /* Click the Home button, or double-click it, as a finger would -- where
     the simulator has one. */
  press() {
    pressHome();
  },
  doublePress() {
    doublePressHome();
  },
  /* 'button' or 'assistive', as Settings > General > Home Button sets it;
     with no argument, which it is. */
  homeButton(style) {
    if (HOME_STYLES.includes(style)) setHomeStyle(style);
    return getHomeStyle();
  },
  /* The keyboard, for a test or the curious: whether it is up, its page,
     its shift, how much of the screen it covers. */
  keyboard: keyboardDebug,
  /* Send a notification, as an app would: iOS6.notify('messages', { title:
     'Kate Bell', message: 'On my way.' }). With no words it is one of the
     app's samples (js/nc/samples.js). `delay` is in seconds: time to go
     Home, or to lock the phone, first. */
  notify(app = 'messages', { title, subtitle, message, delay = 0 } = {}) {
    const send = async () => {
      const words = title ? { title, subtitle, message } : (await import('./nc/samples.js')).sample(app);
      return postNotification({ app, ...words, at: clockNow().getTime() });
    };
    return new Promise((resolve) => window.setTimeout(() => resolve(send()), Math.max(0, delay) * 1000));
  },
  /* Notification Center: bring it down, send it up, ask whether it is
     down. */
  notifications: {
    open: () => center.open(),
    close: () => center.close(),
    get isOpen() {
      return center.isOpen;
    },
  },
};
