/* The keyboard is the simulator's own: iOS 6's, on every device, always.
 *
 * The phone this runs on has a keyboard of its own, which it raises for
 * any text field that takes the focus. That one is never to come up: it is
 * iOS 27's, over an iOS 6 screen. So --
 *
 *   1. Every text field is marked `inputmode="none"`, which tells the phone
 *      the page has a keyboard of its own and to keep its own down. The
 *      markup carries it (tests/check-keyboard-fields.mjs fails a field
 *      without it); this module puts it on anything it finds without, the
 *      moment it is touched or focused, as a second line.
 *   2. Whatever field has the focus gets iOS 6's keyboard instead, drawn by
 *      the simulator (js/keyboard/board.js) at the foot of the screen -- on
 *      a desktop too, where the real keys press the ones on the screen.
 *
 * The fields stay real fields: an <input> or a <textarea>, with the focus,
 * a selection and the app's own listeners. An app needs to know nothing of
 * the keyboard but how much of the screen it covers: watchKeyboard().
 *
 * This file is loaded with the page, so the guard is up before anything
 * can be focused. The keyboard proper is loaded behind the launch, as the
 * apps are.
 */

const TEXT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email', 'password', '']);

/* A field the keyboard types in: not a file picker, a checkbox or a range. */
export function isTextField(el) {
  if (el instanceof HTMLTextAreaElement) return !el.disabled && !el.readOnly;
  return el instanceof HTMLInputElement && !el.disabled && !el.readOnly &&
    TEXT_TYPES.has((el.getAttribute('type') || '').toLowerCase());
}

/* Keep the phone's keyboard down for this field. `inputmode="none"` is
   what Safari and Chrome on a phone obey; `virtualkeyboardpolicy` is
   Chromium's own word for the same thing on a touch screen. */
function keepDown(el) {
  if (el.getAttribute('inputmode') !== 'none') el.setAttribute('inputmode', 'none');
  if (el.getAttribute('virtualkeyboardpolicy') !== 'manual') el.setAttribute('virtualkeyboardpolicy', 'manual');
}

const guard = (event) => {
  if (isTextField(event.target)) keepDown(event.target);
};
for (const type of ['pointerdown', 'touchstart', 'mousedown', 'focusin']) {
  document.addEventListener(type, guard, { capture: true, passive: true });
}

/* ------------------------------------------------------------ the keyboard */

let refs = null;          // { device, root }
let board = null;
let loading = null;
let cover = 0;            // px of the screen the keyboard covers
const watchers = new Set();   // { root, onChange, last }
const coverListeners = new Set();

function tell() {
  const field = board ? board.field : null;
  coverListeners.forEach((listener) => listener(cover));
  for (const watcher of watchers) {
    /* A watcher hears only of a keyboard that is up for a field of its own. */
    const mine = cover && field && watcher.root.contains(field) ? cover : 0;
    if (mine === watcher.last) continue;
    watcher.last = mine;
    watcher.root.style.setProperty('--kb', `${mine}px`);
    watcher.onChange(mine);
  }
}

function ensure() {
  if (!loading) {
    loading = import('./keyboard/board.js').then(({ Board }) => {
      board = new Board(refs, {
        onCover(px) {
          cover = px;
          tell();
        },
        /* Its field went without a blur (js/keyboard/board.js). */
        onLost: follow,
      });
      return board.ready.then(() => board, () => board);
    }).catch(() => {
      /* It could not be fetched -- the network, on a first launch. The next
         field to take the focus asks again: with the phone's own keyboard
         kept down, a keyboard that gave up once would leave nothing to
         type on. */
      loading = null;
      return null;
    });
  }
  return loading;
}

const focused = () => {
  const el = document.activeElement;
  return refs && isTextField(el) && refs.device.contains(el) ? el : null;
};

/* The focus moved: the keyboard goes to the field that has it, or down. */
function follow() {
  const field = focused();
  if (field) {
    ensure().then((ready) => {
      /* It may have moved again while the keyboard was being fetched. */
      const still = focused();
      if (ready && still) ready.adopt(still);
    });
  } else if (board) {
    board.drop();
  }
}

/* Called once, by js/main.js, with the screen and the element the keyboard
   is drawn in. */
export function bindKeyboard(elements) {
  refs = elements;
  document.addEventListener('focusin', follow);
  /* Focus leaves one field before it reaches the next: look once it has
     settled, so the keyboard does not dip between two fields. */
  document.addEventListener('focusout', () => window.setTimeout(follow, 0));

  /* Fetched once the launch is over, so the first field tapped does not
     wait for it. */
  const warm = () => window.setTimeout(ensure, 700);
  if (document.readyState === 'complete') warm();
  else window.addEventListener('load', warm, { once: true });
  follow();
}

/* How much of an app the keyboard covers.
 *
 * `root` is the app's own root (or SpringBoard's). While the keyboard is up
 * for a field inside it, `--kb` on that root is the keyboard's height in
 * pixels, for the stylesheet to end a scrolling pane above; otherwise 0.
 * `onChange(px)` is called whenever it changes. Returns the unwatching.
 */
export function watchKeyboard(root, onChange = () => {}) {
  const watcher = { root, onChange, last: 0 };
  watchers.add(watcher);
  root.style.setProperty('--kb', '0px');
  tell();
  return () => {
    watchers.delete(watcher);
    root.style.removeProperty('--kb');
  };
}

/* How much of the screen the keyboard covers, whoever it is up for: for
   what floats over every app and must keep out of its way (AssistiveTouch).
   Sets nothing in any stylesheet. */
export function onKeyboardCover(listener) {
  coverListeners.add(listener);
  return () => coverListeners.delete(listener);
}

/* Done, Search, a tap elsewhere: the keyboard goes down with the focus. */
export function dismissKeyboard() {
  const field = focused();
  if (field) field.blur();
}

/* What a test or the console may ask of it (window.iOS6.keyboard). */
export const keyboardDebug = {
  get up() {
    return Boolean(board && board.up);
  },
  get cover() {
    return cover;
  },
  get page() {
    return board ? board.engine.page : null;
  },
  get shift() {
    return board ? board.engine.shift : null;
  },
  get board() {
    return board;
  },
  ready: () => ensure(),
  /* Put it up for a field at once, in a given state, with no focus event
     to wait for and no rise: for a capture (`?kb=`, js/main.js). */
  raise(field, { page, type, look, shift, press, hold, text, enter } = {}) {
    return ensure().then(async (ready) => {
      if (!ready) return null;
      const { pageKeys, trayFor } = await import('./keyboard/layouts.js');
      if (type) field.dataset.keyboard = type;
      if (look) field.dataset.keyboardLook = look;
      if (enter) field.setAttribute('enterkeyhint', enter);
      if (typeof text === 'string') field.value = text;
      /* At once, this time only: the next rise is the keyboard's own. */
      refs.root.style.transition = 'none';
      field.focus({ preventScroll: true });
      ready.adopt(field, true);
      void refs.root.offsetHeight;
      refs.root.style.transition = '';
      const { engine, view } = ready;
      if (page) engine.turn(page);
      if (shift) {
        engine.shift = shift;
        engine.auto = false;
        engine.changed();
      }
      const named = (id) => pageKeys(engine.type, engine.page).find((key) => key.id === id);
      if (press && named(press)) view.press(named(press));
      if (hold && named(hold)) view.showTray(named(hold), trayFor(named(hold), engine.upper));
      return ready;
    });
  },
};
