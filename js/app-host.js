/* Opening an app, sending it to the background, and bringing it back.
 *
 * An app is a module at apps/<id>/<id>.js with a stylesheet beside it,
 * apps/<id>/<id>.css. Both are loaded the first time the app opens, so the
 * Home screen never pays for them. The module's default export is
 *
 *   {
 *     statusBar: '#3f5b80',  the colour iOS paints its status bar while open
 *     mount(root, ctx),      build the app inside `root`; may return a
 *                            promise, which the zoom waits on (images).
 *                            ctx.setStatusBar(fill) recolours the bar for
 *                            one of its screens; null gives back its own.
 *                            ctx.blocked() is true while the app is not the
 *                            one in front, or the lock screen or power-off
 *                            covers it: keys are not its own then
 *     suspend(),             optional. It has gone to the background: put
 *                            away what a real app's resigning would -- a
 *                            menu, a held key -- and nothing else
 *     resume(),              optional. It is in front again
 *     unmount(),             it has been quit: take down anything that would
 *                            outlive `root` -- listeners on window, timers
 *   }
 *
 * `root` is a full-screen element the host owns and removes. An app touches
 * nothing outside it, and never imports another app or SpringBoard's own
 * modules beyond the shared services (motion, storage, alert).
 *
 * An app is mounted once and then lives, as on iOS 6. Home sends it to the
 * background -- hidden, not unmounted -- so it comes back exactly as it was
 * left: the page it was on, how far it was scrolled, the number in its
 * display. It ends only when it is quit: by its badge in the app switcher's
 * tray (js/switcher.js), or by the phone powering off, which quits
 * everything. Then its next launch starts fresh. One app is in front at a
 * time. A background app stays laid out (it is hidden with `visibility`, and
 * so is the layer when nothing is in front), so its scrolling and its
 * measurements survive a resize it never saw.
 *
 * Home is the Home button under the screen where the simulator has one
 * (js/home-style.js), and otherwise AssistiveTouch's button, which the host
 * shows only while an app is in front; Escape either way.
 */

import { alertIsOpen } from './alert.js';
import { openable, opens } from './apps.js';
import { UIKIT_EASE, pause, reducedMotion, settled } from './motion.js';

/* Judgements, like every timing on the lock screen: the device records none
   of them. Tune against slow-motion video of the real thing. */
const TIMING = {
  open: 380,       // ms: the app zooms out of its icon to fill the screen
  fadeIn: 0.35,    // share of that it takes to become opaque
  close: 330,      // ms: going Home, the app shrinks into the middle and fades
  swap: 520,       // ms: one app making way for another, from the tray
};
/* A tap to the zoom. iOS 6 did not wait for an app: it zoomed the app's
   launch picture out of the icon at once and the app took its place when it
   was ready. So an app's mount is given this long from the tap to have its
   pictures in, and then the zoom goes regardless -- what is still on its way
   arrives under the zoom, whose first third is a fade from nothing. Never
   less than `built`, in which the app has at least laid itself out. And only
   an app still not there after `busy` shows it is loading: a first visit on
   a slow line, not every launch. */
const LAUNCH = { wait: 120, built: 30, busy: 600 };
/* How long the page is left alone between two apps warmed behind a launch. */
const WARM_GAP = 150;
const CLOSED_SCALE = 0.2;   // how small it gets before it is gone
/* From the tray, the app in front draws back, slides out to the left as the
   other slides in from the right, and that one comes up to fill the screen:
   how far back they stand, and the gap between them as they pass. */
const SWAP_SCALE = 0.84;
const SWAP_GAP = 0.06;

/* One <link> per stylesheet, however many times its app opens. Resolves on
   error too: an app without its styles is still better than one that never
   opens. */
const sheets = new Map();
function stylesheet(href) {
  if (!sheets.has(href)) {
    sheets.set(href, new Promise((resolve) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.addEventListener('load', resolve, { once: true });
      link.addEventListener('error', resolve, { once: true });
      document.head.appendChild(link);
    }));
  }
  return sheets.get(href);
}

export class AppHost {
  /* refs: { device, layer, springboard }
     hooks: {
       assistive  the AssistiveTouch button, shown while an app is in front
       onOpen(id) an app has come to the front: the switcher's tray
                  remembers it
       onHome()   the Home screen coming back; returns its animations
       blocked()  true while the lock screen or power-off covers everything
       onEscape() optional: what Escape does with an app in front, in place
                  of going straight Home
     } */
  constructor(refs, hooks) {
    this.refs = refs;
    this.hooks = hooks;
    this.running = new Map();   // id -> { id, app, root, fill, resting }: every app alive
    this.current = null;        // the one in front, if any
    this.busy = false;
    this.request = 0;     // invalidates a load if the phone closes it meanwhile
    this.leaving = false;  // going Home: the app may no longer recolour the bar
    this.themeColor = document.querySelector('meta[name="theme-color"]');
    this.slate = this.themeColor ? this.themeColor.content : '';

    /* Escape is Home on a desktop: the Home button's own click where
       main.js hands one over (`onEscape`), so that it puts the switcher's
       tray away before it leaves the app, as the button does. Not under an
       alert, which is answered first. */
    window.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !this.current || this.hooks.blocked() || alertIsOpen()) return;
      if (event.target instanceof HTMLInputElement) return;
      if (this.hooks.onEscape) this.hooks.onEscape();
      else this.home();
    });

    /* Warm every app that opens once the Home screen has finished loading:
       a tap should not wait for a module tree and a stylesheet. One app at a
       time, each when the page has a moment to spare, so that a dozen module
       trees never arrive together under a finger. An app tapped before its
       turn is fetched then, as ever. */
    const spare = () => new Promise((resolve) => {
      if (window.requestIdleCallback) window.requestIdleCallback(resolve, { timeout: 1000 });
      else window.setTimeout(resolve, WARM_GAP);
    });
    const warm = async () => {
      await pause(500);
      for (const id of openable()) {
        await spare();
        await Promise.all([
          import(`../apps/${id}/${id}.js`).catch(() => {}),
          stylesheet(`apps/${id}/${id}.css`),
        ]);
      }
    };
    if (document.readyState === 'complete') warm();
    else window.addEventListener('load', warm, { once: true });
  }

  /* An app is in front, or on its way there. */
  get isOpen() {
    return Boolean(this.current) || this.busy;
  }

  /* Alive: in front or in the background. */
  isRunning(id) {
    return this.running.has(id);
  }

  /* From the Home screen. Says at once whether `id` opens; the loading and
     the zoom follow. `from` is the icon, Spotlight result or tray icon that
     was tapped, which it zooms out of. An app already running comes back as
     it was. */
  open(id, from) {
    if (!opens(id) || this.isOpen) return false;
    this.start(id, from, null);
    return true;
  }

  /* From the tray, under the app in front: that one goes to the background
     as this one comes forward. */
  switchTo(id, from) {
    const leaving = this.current;
    if (!opens(id) || this.busy || !leaving || leaving.id === id) return false;
    this.start(id, from, leaving);
    return true;
  }

  start(id, from, leaving) {
    this.busy = true;
    this.refs.springboard.inert = true;
    const request = ++this.request;
    const tile = from && from.querySelector('.icon__tile, .result__tile');
    const rect = tile ? tile.getBoundingClientRect() : null;
    /* A cold import can take several seconds on a slow line. Only then is
       the tapped icon shown busy, and only until its app starts to zoom. */
    const loading = window.setTimeout(() => from?.classList.add('is-launching'), LAUNCH.busy);
    const arrived = () => {
      window.clearTimeout(loading);
      from?.classList.remove('is-launching');
    };
    const tapped = performance.now();
    this.launch(id, rect, request, leaving, tapped, arrived).catch((error) => {
      if (request !== this.request) return;
      console.error(`Could not open ${id}:`, error);
      this.quit(id);
      /* Whatever it was making way for goes back where it belongs. */
      this.refs.layer.classList.remove('is-swapping');
      for (const other of this.running.values()) {
        if (other !== this.current) this.rest(other);
      }
      if (!this.current) this.idle();
    }).finally(() => {
      arrived();
      if (request === this.request) this.busy = false;
    });
  }

  async launch(id, rect, request, leaving, tapped, arrived) {
    let entry = this.running.get(id);
    if (!entry) {
      const [module] = await Promise.all([
        import(`../apps/${id}/${id}.js`),
        stylesheet(`apps/${id}/${id}.css`),
      ]);
      /* Powering off can close the phone while its first import is still in
         flight. A late import must not put the app back under the lock
         screen. */
      if (request !== this.request) return;
      entry = await this.mount(id, module.default, request, tapped);
      if (!entry) return;
    }

    arrived();
    this.front(entry);
    if (reducedMotion()) {
      if (leaving) this.rest(leaving);
      return;
    }
    if (leaving) await this.swap(leaving, entry);
    else await this.zoomIn(entry, rect);
  }

  /* A first launch: the app builds itself in a root of its own, out of
     sight until it is brought to the front. */
  async mount(id, app, request, tapped) {
    const root = document.createElement('div');
    root.className = `app app--${id} is-background`;
    root.inert = true;
    this.refs.layer.appendChild(root);
    const entry = { id, app, root, fill: app.statusBar, resting: false };
    this.running.set(id, entry);
    const ctx = {
      /* A screen of the app's that colours the status bar its own way --
         Settings' wallpaper preview, black -- or null for the app's own. It
         is remembered, and the bar wears it whenever the app is in front. */
      setStatusBar: (fill) => {
        entry.fill = fill || app.statusBar;
        if (this.current === entry && !this.leaving) this.setStatusBar(entry.fill);
      },
      /* True while the app is in the background, or the lock screen or
         power-off lies over it: keys typed then are not the app's. */
      blocked: () => this.current !== entry || this.hooks.blocked(),
    };
    /* What mount hands back is the app's wait for its pictures. The zoom
       gives it LAUNCH.wait from the tap and no longer; a wait that outlasts
       that carries on under the zoom. Should it fail then, the app is quit
       as it would have been had it failed before. */
    const mounted = Promise.resolve().then(() => app.mount(root, ctx));
    mounted.catch((error) => {
      if (this.running.get(id) !== entry) return;
      console.error(`Could not open ${id}:`, error);
      this.quit(id);
    });
    const left = LAUNCH.wait - (performance.now() - tapped);
    await Promise.race([mounted, pause(Math.max(left, LAUNCH.built))]);
    /* Powered off, or quit, while it mounted. */
    if (request !== this.request || this.running.get(id) !== entry) return null;
    return entry;
  }

  /* Into view and in charge: the layer takes the screen's touches, the
     status bar its colour, and the app is told if it had been away. */
  front(entry) {
    const { layer } = this.refs;
    this.current = entry;
    layer.classList.remove('is-idle');
    /* Shown where it stands in the layer, never moved within it: a root
       taken out and put back may come back scrolled to the top. */
    entry.root.classList.remove('is-background');
    entry.root.inert = false;
    this.setStatusBar(entry.fill);
    this.hooks.assistive.show(entry.id);
    if (this.hooks.onOpen) this.hooks.onOpen(entry.id);
    if (entry.resting) {
      entry.resting = false;
      this.tell(entry, 'resume');
    }
  }

  /* Out of sight and out of reach, as it stands: nothing is taken down. */
  rest(entry) {
    const { root } = entry;
    root.classList.add('is-background');
    root.inert = true;
    /* Whatever carried it off -- the shrink, the slide -- is over. */
    if (root.getAnimations) for (const a of root.getAnimations()) a.cancel();
    if (!entry.resting) {
      entry.resting = true;
      this.tell(entry, 'suspend');
    }
  }

  tell(entry, what) {
    if (typeof entry.app[what] !== 'function') return;
    try {
      entry.app[what]();
    } catch (error) {
      console.error(`${entry.id} could not ${what}:`, error);
    }
  }

  /* The screen, shrunk to the icon's width and centred on it, growing to
     fill: one scale for both axes, as iOS 6 zoomed an app's launch image out
     of its icon. With no icon it grows out of the middle. */
  async zoomIn(entry, rect) {
    const { root } = entry;
    const box = this.refs.layer.getBoundingClientRect();
    const w = box.width;
    const h = box.height;
    const k = rect ? rect.width / w : CLOSED_SCALE;
    const cx = rect ? rect.left + rect.width / 2 - box.left : w / 2;
    const cy = rect ? rect.top + rect.height / 2 - box.top : h / 2;
    const zoom = root.animate(
      [{ transform: `translate3d(${cx - (w * k) / 2}px, ${cy - (h * k) / 2}px, 0) scale(${k})`, opacity: 0 },
       { opacity: 1, offset: TIMING.fadeIn },
       { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 }],
      { duration: TIMING.open, easing: UIKIT_EASE });
    await settled([zoom], TIMING.open);
  }

  /* One app for another, from the tray: the one in front draws back and
     slides off to the left, the other slides in from the right and comes up
     to fill the screen, black between them. Then the first rests. */
  async swap(leaving, entry) {
    const { layer } = this.refs;
    const box = layer.getBoundingClientRect();
    const w = box.width;
    const h = box.height;
    const s = SWAP_SCALE;
    /* The app's box scales from its top-left corner. */
    const back = (x) => `translate3d(${x + (w * (1 - s)) / 2}px, ${(h * (1 - s)) / 2}px, 0) scale(${s})`;
    const home = 'translate3d(0, 0, 0) scale(1)';
    const travel = w * (1 + SWAP_GAP);
    const options = { duration: TIMING.swap, easing: 'linear', fill: 'both' };
    const ease = 'cubic-bezier(0.42, 0, 0.58, 1)';
    layer.classList.add('is-swapping');
    const anims = [
      leaving.root.animate(
        [{ transform: home, easing: ease },
         { transform: back(0), offset: 0.25, easing: ease },
         { transform: back(-travel), offset: 0.75 },
         { transform: back(-travel) }],
        options),
      entry.root.animate(
        [{ transform: back(travel) },
         { transform: back(travel), offset: 0.25, easing: ease },
         { transform: back(0), offset: 0.75, easing: ease },
         { transform: home }],
        options),
    ];
    await settled(anims, TIMING.swap);
    anims.forEach((a) => a.cancel());
    layer.classList.remove('is-swapping');
    /* Quit, or the phone powered off, while they passed. */
    if (this.running.get(leaving.id) === leaving && this.current !== leaving) this.rest(leaving);
  }

  /* The Home button: the app shrinks away and the Home screen flies back in,
     the way it does on unlock. The app goes to the background as it is. */
  async home() {
    if (!this.current || this.busy) return;
    this.busy = true;
    this.leaving = true;
    const entry = this.current;
    const { root } = entry;
    /* A keyboard does not follow its app away. */
    const focused = document.activeElement;
    if (focused && focused !== document.body && root.contains(focused) && focused.blur) focused.blur();
    this.hooks.assistive.hide();
    this.setStatusBar(null);

    const anims = [];
    if (!reducedMotion()) {
      const box = this.refs.layer.getBoundingClientRect();
      const x = (box.width * (1 - CLOSED_SCALE)) / 2;
      const y = (box.height * (1 - CLOSED_SCALE)) / 2;
      anims.push(root.animate(
        [{ transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
         { transform: `translate3d(${x}px, ${y}px, 0) scale(${CLOSED_SCALE})`, opacity: 0 }],
        { duration: TIMING.close, easing: UIKIT_EASE, fill: 'forwards' }));
      anims.push(...this.hooks.onHome());
    }
    await settled(anims, Math.max(0, ...anims.map((a) => a.effect.getTiming().duration)));
    if (this.current === entry) this.background();
    this.busy = false;
    this.leaving = false;
  }

  /* The app in front goes to the background at once, with no animation: the
     end of going Home. */
  background() {
    const entry = this.current;
    this.current = null;
    if (entry) this.rest(entry);
    this.idle();
  }

  /* Nothing in front: the layer shows nothing and takes no touches, the
     Home screen is live again, and the status bar is SpringBoard's. */
  idle() {
    this.refs.layer.classList.add('is-idle');
    this.refs.springboard.inert = this.hooks.blocked();
    this.hooks.assistive.hide();
    this.setStatusBar(null);
  }

  /* Quit an app: its badge in the switcher's tray. It is unmounted and
     gone, and starts fresh the next time it is opened. */
  quit(id) {
    const entry = this.running.get(id);
    if (!entry) return;
    this.running.delete(id);
    try {
      entry.app.unmount();
    } catch (error) {
      console.error(`Could not close ${id}:`, error);
    }
    entry.root.remove();
    if (this.current === entry) {
      this.current = null;
      this.idle();
    }
  }

  /* The phone going off: every app quits at once, with no animation, and a
     launch still loading is abandoned. */
  close() {
    this.request += 1;
    this.busy = false;
    this.leaving = false;
    [...this.running.keys()].forEach((id) => this.quit(id));
    this.current = null;
    this.refs.layer.classList.remove('is-swapping');
    this.idle();
  }

  /* iOS paints its status bar from the fixed band at the top of the page
     (css/status-bar.css), so an app recolours the band. A Safari tab old
     enough to tint from theme-color follows it too. */
  setStatusBar(fill) {
    const { device } = this.refs;
    if (fill) {
      device.style.setProperty('--app-status', fill);
      device.classList.add('has-app');
    } else {
      device.classList.remove('has-app');
      device.style.removeProperty('--app-status');
    }
    if (this.themeColor) this.themeColor.content = fill || this.slate;
  }
}
