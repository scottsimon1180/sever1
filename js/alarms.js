/* The ringer: an alarm or the timer going off.
 *
 * SpringBoard's, not Clock's. On the phone an alarm was a notification the
 * system delivered whether or not Clock was running, and so it is here:
 * main.js starts this at launch, and it watches what Clock keeps
 * (js/clock-store.js) against the phone's clock.
 *
 * What is due rings its tone, over and over, until it is answered:
 *
 *   unlocked   a UIAlertView over whatever is showing -- the alarm's label
 *              with Snooze and OK, or "Timer Done" with OK
 *   locked     the lock screen takes it (js/lock-screen.js): the alert
 *              with Snooze alone, and "slide to stop alarm" in the well
 *
 * Snooze brings an alarm back nine minutes on. Stopped, one that does not
 * repeat turns itself off.
 *
 * A web page runs only while it is on screen: iOS suspends it in the
 * background and when the phone locks, and Safari has no way to schedule a
 * notification. So nothing can ring while the simulator is away. Instead
 * (the owner's choice) whatever came due meanwhile rings when it is back --
 * at the next launch, or the moment the page is seen again -- however late.
 * And while a timer is counting down the screen is asked to stay awake, so
 * that a timer left on the table does go off; an alarm does not ask that.
 *
 * The timer set to "Stop Playing" ends in silence: there is nothing here
 * for it to stop.
 */

import { alertIsOpen, showAlert } from './alert.js';
import { SNOOZE_MINUTES, lastDue } from './alarm-time.js';
import { now, onClockChange, steadyNow } from './clock.js';
import {
  STOP_PLAYING, alarmAnswered, alarms, checkedUpTo, clearTimer, onClockDataChange, setCheckedUpTo, timer,
} from './clock-store.js';
import { post as postNotification } from './notifications.js';
import { playTone, warmTone } from './tones.js';

const LOOK = 500;   // ms between looks at the clock

/* hooks: {
     alertLayer   where a UIAlertView goes
     isLocked()   the lock screen is up
     lockRing(o)  ring on the lock screen; resolves 'stop' or 'snooze'
     canRing()    false while the phone is off or on its way to sleep
   } */
export function startRinger(hooks) {
  const queue = [];
  let ringing = null;   // what is going off now, until it is answered

  /* Put on the queue whatever has come due since the last look. */
  function collect() {
    const t = timer();
    if (t.endsAt !== null && steadyNow() >= t.endsAt) {
      clearTimer();
      if (t.sound !== STOP_PLAYING) {
        queue.push({ kind: 'timer', title: 'Timer Done', sound: t.sound, snooze: false, label: 'slide to stop timer' });
      }
    }

    const wall = now().getTime();
    let from = checkedUpTo();
    /* A first look, or a clock that has gone backwards: nothing is owed. */
    if (from === null || from > wall) from = wall;
    const owed = [];
    for (const alarm of alarms()) {
      /* One that is ringing, or waiting its turn, is not due a second time:
         a snoozed alarm stays past its time until it is answered. */
      if (!alarm.on || (ringing && ringing.id === alarm.id) || queue.some((item) => item.id === alarm.id)) continue;
      let at = lastDue(alarm, from, wall);
      if (alarm.snoozedUntil !== null && alarm.snoozedUntil <= wall) at = Math.max(at || 0, alarm.snoozedUntil);
      if (at) owed.push({ alarm, at });
    }
    setCheckedUpTo(wall);
    owed.sort((a, b) => a.at - b.at).forEach(({ alarm }) => queue.push({
      kind: 'alarm', id: alarm.id, title: alarm.label, sound: alarm.sound, snooze: alarm.snooze,
      label: 'slide to stop alarm',
    }));
  }

  async function ring() {
    if (ringing || !queue.length || !hooks.canRing() || alertIsOpen()) return;
    const item = queue.shift();
    ringing = item;
    /* Listed under Clock in Notification Center until it is cleared or
       Clock is opened -- the owner's choice; iOS 6's Clock kept nothing
       there. `quiet`: the ringing below is all the saying it needs. */
    postNotification({
      app: 'clock', title: item.kind === 'timer' ? 'Timer Done' : item.title || 'Alarm',
      at: now().getTime(), quiet: true,
    });
    const quiet = playTone(item.sound, { loop: true });
    let answer = 'stop';
    try {
      if (hooks.isLocked()) {
        answer = await hooks.lockRing({ title: item.title, snooze: item.snooze, label: item.label });
      } else {
        const buttons = item.snooze ? ['Snooze', 'OK'] : ['OK'];
        const chosen = await showAlert(hooks.alertLayer, { title: item.title, buttons });
        answer = item.snooze && chosen === 0 ? 'snooze' : 'stop';
      }
    } finally {
      quiet();
      if (item.kind === 'alarm') {
        alarmAnswered(item.id, answer === 'snooze' ? now().getTime() + SNOOZE_MINUTES * 60000 : null);
      }
      ringing = null;
    }
    look();
  }

  function look() {
    collect();
    ring();
  }

  /* The timer is looked at on the moment it ends, not at the next look
     after: its figures read 00:01 through the last second, and would stand
     on 00:00 for the rest of a half-second otherwise. */
  let due = 0;
  function aim() {
    window.clearTimeout(due);
    const { endsAt } = timer();
    if (endsAt !== null) due = window.setTimeout(look, Math.max(0, endsAt - steadyNow()) + 2);
  }

  /* While a timer counts down, ask the screen to stay on: a page stops
     running when the phone locks itself, and the timer with it. */
  let sentinel = null;
  let asking = false;
  async function keepAwake() {
    const want = timer().endsAt !== null && !document.hidden;
    if (!want) {
      if (sentinel) sentinel.release().catch(() => {});
      sentinel = null;
      return;
    }
    if (sentinel || asking || !navigator.wakeLock) return;
    asking = true;
    try {
      const lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { if (sentinel === lock) sentinel = null; });
      sentinel = lock;
    } catch {
      /* Refused -- Low Power Mode, or no such thing here. */
    }
    asking = false;
    keepAwake();
  }

  /* The tone a thing will want, decoded before it is wanted. */
  function warm() {
    const t = timer();
    if (t.total !== null && t.sound !== STOP_PLAYING) warmTone(t.sound);
    alarms().forEach((alarm) => { if (alarm.on) warmTone(alarm.sound); });
  }

  onClockDataChange((what) => {
    if (what === 'timer') {
      keepAwake();
      aim();
    }
    if (what === 'timer' || what === 'alarms') warm();
  });
  /* The clock was set: what the new time has skipped is not owed, as on
     the phone, where an alarm waited for its next turn. */
  onClockChange(() => setCheckedUpTo(now().getTime()));
  document.addEventListener('visibilitychange', () => {
    keepAwake();
    if (!document.hidden) look();
  });
  window.setInterval(look, LOOK);
  warm();
  keepAwake();
  look();
  aim();

  return { look };
}
