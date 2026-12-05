/* Notifications to send, since nothing here sends any.
 *
 * iOS 6's notifications came from Messages, Mail, Calendar, Reminders, Game
 * Center and the rest, and those apps are one screen or none in the
 * simulator. So that a banner, the list, a badge and the lock screen can be
 * seen working, each of those apps has a few here, sent on demand: by
 * Settings > Notifications > Samples (the simulator's own page), or
 * `iOS6.notify('mail')` in the console. The people are Apple's own stand-
 * ins, the ones its screenshots and its Simulator's address book used.
 *
 * Loaded only when one is asked for.
 */

const SAMPLES = {
  messages: [
    { title: 'John Appleseed', message: 'Are we still on for lunch today?' },
    { title: 'Kate Bell', message: 'Running a few minutes late. Save me a seat!' },
    { title: 'Anna Haro', message: 'Did you see the photos from Saturday? They came out great.' },
  ],
  mail: [
    { title: 'Kate Bell', subtitle: 'Quarterly Report', message: 'Here are the numbers we talked about on Friday. Let me know what you think.' },
    { title: 'John Appleseed', subtitle: 'Weekend Plans', message: 'We are heading up to the lake on Saturday morning if you would like to join us.' },
    { title: 'Daniel Higgins', subtitle: 'Re: Dinner', message: 'Seven works for me. See you there.' },
  ],
  calendar: [
    { title: 'Team Lunch', message: 'Caffè Macs' },
    { title: 'Dentist Appointment', message: 'Today at 3:00 PM' },
    { title: 'Flight to San Francisco', message: 'Tomorrow at 8:15 AM' },
  ],
  reminders: [
    { title: 'Pick up the dry cleaning' },
    { title: 'Call Mom' },
    { title: 'Buy milk and eggs on the way home' },
  ],
  gamecenter: [
    { title: 'Game Center', message: 'John Appleseed wants to be your friend.' },
    { title: 'Game Center', message: 'Kate Bell challenged you to beat a score.' },
  ],
  photos: [
    { title: 'Photo Stream', message: 'Kate Bell posted 3 photos to Family.' },
    { title: 'Photo Stream', message: 'John Appleseed commented on your photo.' },
  ],
  facetime: [
    { title: 'Kate Bell', message: 'Missed FaceTime Call' },
    { title: 'John Appleseed', message: 'Missed FaceTime Call' },
  ],
  passbook: [
    { title: 'Boarding Pass', message: 'Flight 421 to San Francisco is now boarding at Gate 12.' },
    { title: 'Coffee Card', message: 'You are near Caffè Macs. Your balance is $25.00.' },
  ],
};

const turn = new Map();

/* The apps that have samples. */
export const sampled = () => Object.keys(SAMPLES);

/* An app's next sample, each in turn: { title, subtitle?, message? }. */
export function sample(app) {
  const pool = SAMPLES[app] || SAMPLES.messages;
  const i = turn.get(app) || 0;
  turn.set(app, (i + 1) % pool.length);
  return { ...pool[i] };
}

/* Notifications that never change, for a capture (js/notifications.js,
   useFixture): `wall` is the phone's clock as it stands.
 *
 *   guide   Apple's own figure of Notification Center, in the iPhone User
 *           Guide for iOS 6.1: Calendar, Reminders, Messages and Mail, word
 *           for word, at the times it has them (it was taken at 9:41)
 */
export function fixture(name, wall) {
  if (name !== 'guide') return [];
  const today = (h, m) => new Date(wall.getFullYear(), wall.getMonth(), wall.getDate(), h, m).getTime();
  const ago = (minutes) => wall.getTime() - minutes * 60000;
  return [
    { app: 'calendar', title: 'What Can’t Be Deepfried Festival', message: 'The Fairgrounds', at: today(9, 40) },
    { app: 'reminders', title: 'Book a magician and pony for…', at: ago(0) },
    { app: 'reminders', title: 'Call Luci and Erin about dinner…', at: ago(11) },
    { app: 'messages', title: 'Jenn Bonneau', message: 'At the shuttle stop and just saw the craziest thing!', at: today(9, 40) },
    { app: 'messages', title: 'Chris Martin', message: 'Got a sec to go over the presentation with the group?', at: today(9, 38) },
    { app: 'mail', title: 'Andrew Penick', subtitle: 'TV Memorabilia', message: 'Couldn’t pass up the opportunity to share this find with you.', at: today(9, 30) },
  ];
}
