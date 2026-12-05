/* A notification arriving: what the phone does about it.
 *
 * The bulletin board (js/notifications.js) only keeps a notification. This
 * watches it, and for each one posted does what Settings says of its app --
 *
 *   unlocked   its sound, and a banner rolled in over the top of the screen
 *              (js/nc/banner.js) or a UIAlertView with Close and View, by
 *              the app's Alert Style; neither for the app in front, which
 *              on the phone was told itself, nor while the sheet is down,
 *              where the list already has it
 *   locked     its sound, and a place in the lock screen's list
 *              (js/lock-screen.js), if the app has View in Lock Screen --
 *              unless Do Not Disturb is silencing, which iOS 6's did only
 *              while the phone was locked
 *
 * A notification posted `quiet` is none of this module's business: its app
 * has already said so in its own way, as the ringer does for an alarm.
 *
 * Nothing arrives while the simulator is closed. A page cannot be pushed
 * to, and Safari gives a Home screen app no way to schedule anything.
 */

import { audioContext } from '../audio.js';
import { now as clockNow } from '../clock.js';
import { showAlert } from '../alert.js';
import { find, onNotificationsChange, remove, settingsFor, silenced, toneFor } from '../notifications.js';
import { Banner } from './banner.js';

/* SpringBoard's own words (SpringBoard.strings: CLOSE, VIEW). */
const CLOSE = 'Close';
const VIEW = 'View';

/* A notification's sound, decoded once and played through the context every
   UI sound shares (js/audio.js): `ambient`, so the silent switch quiets it,
   as it did. iOS lets a page sound only after a touch has woken the
   context; one that arrives before any touch arrives silently. */
const buffers = new Map();
function sound(tone) {
  const ctx = audioContext();
  if (!tone || !ctx) return;
  if (!buffers.has(tone)) {
    buffers.set(tone, fetch(`sounds/${tone}.wav`)
      .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(response.status)))
      .then((data) => new Promise((resolve, reject) => ctx.decodeAudioData(data, resolve, reject)))
      .catch(() => null));
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  buffers.get(tone).then((buffer) => {
    if (!buffer || ctx.state !== 'running') return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  });
}

export class Deliverer {
  /* refs: { banner }
     hooks: { front(), isLocked(), launch(id), lock, alertLayer, scale(),
              sheetIsOpen(), pull(event) } */
  constructor(refs, hooks) {
    this.hooks = hooks;
    this.banner = new Banner(refs.banner, {
      scale: hooks.scale,
      /* Tapped: its app comes forward, and it is gone from the list. */
      onTap: (item) => this.view(item),
      /* Dragged down: the sheet comes with the finger. */
      onPull: (event) => hooks.pull(event),
    });

    onNotificationsChange((what, detail) => {
      if (what === 'posted') {
        if (!detail.quiet) this.arrive(detail.item);
      } else if (what === 'removed') {
        /* A banner for something since cleared has nothing to open. */
        if (this.banner.item && !find(this.banner.item.id)) this.banner.dismiss();
        if (hooks.lock) hooks.lock.pruneBulletins((id) => Boolean(find(id)));
      }
    });
  }

  arrive(item) {
    const { hooks } = this;
    const settings = settingsFor(item.app);
    const locked = hooks.isLocked();

    if (locked) {
      if (silenced(clockNow(), true)) return;
      sound(toneFor(item.app));
      if (settings.lock && hooks.lock) hooks.lock.addBulletin(item);
      return;
    }

    sound(toneFor(item.app));
    /* The app in front was handed it on the phone, and showed it itself:
       nothing is left to list. */
    if (hooks.front && hooks.front() === item.app) {
      remove(item.id);
      return;
    }
    if (hooks.sheetIsOpen()) return;
    if (settings.style === 'banner') this.banner.show(item);
    else if (settings.style === 'alert') this.alert(item);
  }

  /* Alert Style: Alerts. The notification's own title over what it says,
     Close and View. An alert asked for while another is up waits its turn
     (js/alert.js). */
  async alert(item) {
    /* A reminder's alert was headed "Reminder", with the reminder under it:
       the owner's capture of one (popup alert/alert1.jpg). */
    const reminder = item.app === 'reminders';
    const chosen = await showAlert(this.hooks.alertLayer, {
      title: reminder ? 'Reminder' : item.title,
      message: reminder ? item.title : item.message || item.subtitle || '',
      buttons: [CLOSE, VIEW],
    });
    if (chosen === 1 && find(item.id)) this.view(item);
  }

  /* View, or a banner tapped, or the lock screen slid for it: gone from the
     list, and its app in front. */
  view(item) {
    remove(item.id);
    if (this.hooks.launch) this.hooks.launch(item.app);
  }

  /* A row of the sheet was tapped; the sheet has already seen to the app. */
  forget(id) {
    remove(id);
  }

  /* The phone locked, or went dark: a banner does not wait on the far
     side. */
  tidy() {
    this.banner.dismiss({ immediate: true });
  }
}
