/* Weather: iOS 6's, a glass card a city on black, with the weather in it.
 *
 *   card.js        one city's card: the glass, the picture over its head,
 *                  everything written on it; the hourly band or list
 *   pager.js       from one card to the next under a finger
 *   backside.js    the other side: the cities in Edit, °F and °C, Local
 *                  Weather's switch, the two logos
 *   add.js         "Type the City, State or ZIP code:"
 *   model.js       what a card says, worked out from a forecast; no DOM
 *   conditions.js  what a condition looks like: Apple's own tables; no DOM
 *   service.js     where the weather comes from, now that Yahoo is gone
 *   table.js       a table in Edit        (Weather's own copies of Clock's:
 *   switch.js      UISwitch                an app imports no other app)
 *   taps.js        taps, as UIKit took them
 *   fixtures.js    forecasts that never change, for a test or a capture
 *
 * What it keeps -- the cities, the unit, Local Weather, each city's last
 * forecast -- is a shared service, js/weather-store.js, because the Home
 * screen's icon reads the unit.
 *
 * This file is the screen itself: which of the two cards the phone has room
 * for, the cards on their strip and the page dots under them, the turning
 * over to the other side and back, and when the weather is asked for --
 * on opening, on coming back to the front, and every so often while it is
 * looked at.
 */

import { showAlert } from '../../js/alert.js';
import { now, nowIn, onClockChange, uses24Hour } from '../../js/clock.js';
import { pause, reducedMotion, settled } from '../../js/motion.js';
import {
  activePage, addCity, cityListIsFull, forecast, isCelsius, localCity, localWeather,
  onWeatherChange, pages, setActivePage, setForecasts, setLocalCity,
} from '../../js/weather-store.js';
import { addCity as raiseAdd } from './add.js';
import { Backside } from './backside.js';
import { Card } from './card.js';
import { watchKeyboard } from '../../js/keyboard.js';
import { clockLabel, present, updatedParts } from './model.js';
import { Pager, dragToScroll } from './pager.js';
import { CREDIT_URL, fetchForecasts, whereIs } from './service.js';
import { onTap } from './taps.js';

/* A 4" screen under its status bar is 548pt, and the taller card is drawn
   with that much or more; a 3.5" screen's 460pt has the shorter. The card
   and its dots stand in a block that tall, in the middle of whatever the
   phone has. */
const TALL_ROOM = 548;
const SHORT_ROOM = 460;

/* Judgements, every one: the device records none of them. */
const FLIP = 750;                 // ms: the screen turning over
const STALE = 10 * 60 * 1000;     // ms: a forecast older than this is asked for again
const READY = 400;                // ms: how long the zoom waits for the glass
const FIX_AGE = 10 * 60 * 1000;   // ms: where the phone was this long ago is still where it is
const FIX_WAIT = 20 * 1000;       // ms: how long it may take to find itself

/* What a card says of a place the geocoder has no name for: Apple's words. */
const NOWHERE = 'Unknown Location';

class WeatherApp {
  constructor(root, ctx, fixture) {
    this.root = root;
    this.ctx = ctx;
    this.fixture = fixture;
    this.front = true;
    this.flipped = false;
    this.holds = 0;
    this.cards = [];
    this.tall = null;
    this.updating = false;
    this.again = false;     // asked for while an answer was on its way
    this.failed = false;
    this.locating = false;
    this.asked = 0;         // when the weather was last asked for
    this.sought = 0;        // when the phone last tried to find itself
    this.located = 0;       // when it last did
    this.ticker = 0;

    root.innerHTML =
      '<span class="wx-probe" data-k="regular" aria-hidden="true">Hg<i></i></span>' +
      '<span class="wx-probe wx-probe--bold" data-k="bold" aria-hidden="true">Hg<i></i></span>' +
      '<div class="wx-flip">' +
        '<section class="wx-front">' +
          '<div class="wx-pager"><div class="wx-strip"></div></div>' +
          '<div class="wx-dots" role="presentation"></div>' +
        '</section>' +
      '</div>' +
      '<div class="wx-modals"></div>';
    this.flipEl = root.querySelector('.wx-flip');
    this.frontEl = root.querySelector('.wx-front');
    this.strip = root.querySelector('.wx-strip');
    this.dots = root.querySelector('.wx-dots');
    this.modals = root.querySelector('.wx-modals');

    this.back = new Backside({
      busy: (on) => this.hold(on),
      onDone: () => this.flip(false),
      onAdd: () => this.add(),
      onCredit: () => this.credit(),
      onLocal: (on) => { if (on) this.locate(true); },
    });
    this.flipEl.appendChild(this.back.el);

    this.pager = new Pager(root.querySelector('.wx-pager'), this.strip, {
      onPage: (index) => this.mark(index),
      onSettle: (index) => this.settled(index),
      onTap: (event, target) => this.tapped(target),
    });
    /* A tap either side of the dots turns one page that way. */
    onTap(this.dots, (el, event) => {
      const box = this.dots.getBoundingClientRect();
      const on = this.dots.querySelector('.is-current');
      const middle = on ? on.getBoundingClientRect().left + on.offsetWidth / 2 : box.left + box.width / 2;
      this.pager.go(this.pager.index + (event.clientX < middle ? -1 : 1));
    }, { hold: 0 });

    this.measure();
    this.layout();

    this.stops = [
      onWeatherChange((what) => this.storeChanged(what)),
      /* The clock was set: the minute turns somewhere else now. */
      onClockChange(() => { this.drawAll(); this.schedule(); }),
      watchKeyboard(root, () => {}),
    ];
    this.onResize = () => this.relayout();
    window.addEventListener('resize', this.onResize);
    /* Back in sight -- the iPhone unlocked, the simulator's tab chosen
       again -- after however long: the time is looked at now, not when the
       minute next turns. */
    this.onSeen = () => { if (!document.hidden) this.tick(); };
    document.addEventListener('visibilitychange', this.onSeen);
    /* The network is back: an update that failed for want of it is tried
       again now, not when the forecast is next old -- and so is the name
       of a place that could not be asked for. */
    this.onOnline = () => {
      if (!this.front) return;
      this.locate(false);
      if (this.failed) this.refresh(true);
    };
    window.addEventListener('online', this.onOnline);
    this.schedule();

    /* The zoom waits for what the card that is showing wears: its glass,
       by day or by night, and whatever hangs over it. */
    const showing = this.cards[this.pager.index];
    const art = (showing ? [...showing.card.el.querySelectorAll('img')] : [])
      .filter((image) => !image.hidden && image.decode)
      .map((image) => image.decode().catch(() => {}));
    /* The card's figures are another face, and are measured to be placed. */
    const faces = document.fonts && document.fonts.load
      ? Promise.all([
        document.fonts.load('300 20px "iOS6 Weather Neue"'),
        document.fonts.load('500 20px "iOS6 Weather Neue"'),
      ]).catch(() => {}).then(() => this.relayout())
      : null;
    this.ready = Promise.race([Promise.all([faces, ...art]), pause(READY)]);

    this.locate(false);
    this.refresh();
  }

  /* ----------------------------------------------------------- what is kept */

  /* A fixture stands in for the store and the clock: the same forecast
     every time, for a test or a capture (fixtures.js). */
  pageList() { return this.fixture ? this.fixture.pages(this.tall) : pages(); }
  forecastOf(id) { return this.fixture ? this.fixture.forecasts(this.tall)[id] || null : forecast(id); }
  celsius() { return this.fixture ? this.fixture.celsius : isCelsius(); }
  h24() { return this.fixture ? this.fixture.h24 : uses24Hour(); }
  /* The real time: which hours are ahead, whether the sun is up. */
  at() { return this.fixture ? this.fixture.at : Date.now(); }
  /* A city's own wall clock, as the phone's clock has it. */
  wall(page, kept) {
    if (this.fixture) {
      const local = new Date(this.fixture.at + (kept ? kept.offset : 0) * 1000);
      return new Date(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(),
        local.getUTCHours(), local.getUTCMinutes());
    }
    const zone = (kept && kept.zone) || page.zone;
    return zone ? nowIn(zone) : now();
  }

  /* -------------------------------------------------------------- layout */

  /* Where each weight's baseline falls: see clock.js, which this is. */
  measure() {
    this.root.querySelectorAll('.wx-probe').forEach((probe) => {
      const top = probe.lastElementChild.offsetTop;
      if (top > 0) this.root.style.setProperty(`--k-${probe.dataset.k}`, String((top - 100) / 200));
    });
  }

  /* Which card the phone has room for. A new answer is a new set of cards. */
  layout() {
    const pt = parseFloat(getComputedStyle(this.root).getPropertyValue('--app-s')) || 1;
    const room = this.root.clientHeight / pt;
    const tall = room >= TALL_ROOM - 0.5;
    if (tall === this.tall) return false;
    this.tall = tall;
    this.root.classList.toggle('is-tall', tall);
    this.root.style.setProperty('--block', String(tall ? TALL_ROOM : SHORT_ROOM));
    this.build();
    return true;
  }

  relayout() {
    if (!this.root.isConnected) return;
    this.measure();
    if (!this.layout()) {
      this.pager.relayout();
      this.drawAll();
    }
  }

  /* The cards, from the list of pages. */
  build() {
    const list = this.pageList();
    const wanted = this.fixture ? this.fixture.active(this.tall) : activePage();
    const showing = this.cards[this.pager.index];
    const keep = showing ? list.findIndex((page) => page.id === showing.page.id) : -1;

    this.cards.forEach(({ card }) => card.destroy());
    this.strip.replaceChildren();
    /* With no city at all there is still a card, as the launch picture has:
       the glass, with nothing on it but its two buttons -- the info button
       is the way to a city. */
    const shown = list.length ? list : [{ id: 'none', name: '', blank: true }];
    this.cards = shown.map((page, i) => {
      const holder = document.createElement('div');
      holder.className = 'wx-page';
      holder.style.left = `${i * 100}%`;
      const card = new Card(page, this.tall);
      onTap(card.info, () => this.flip(true), { hold: 0 });
      onTap(card.yahoo, () => this.credit(), { hold: 0 });
      if (card.band) dragToScroll(card.band);
      holder.appendChild(card.el);
      this.strip.appendChild(holder);
      return { page, card };
    });
    this.pager.setPages(this.cards.length, keep >= 0 ? keep : Math.min(wanted, this.cards.length - 1));
    /* A city deleted, moved, or Local Weather's card put in front of it:
       the card that is showing has another place in the row, and that is
       the page to come back to. */
    if (!this.fixture) setActivePage(this.pager.index);
    this.drawDots();
    this.drawAll();
  }

  /* ---------------------------------------------------------------- cards */

  drawAll() {
    this.cards.forEach((entry) => this.draw(entry));
  }

  draw({ page, card }) {
    const kept = page.blank ? null : this.forecastOf(page.id);
    const view = kept
      ? present(kept, { at: this.at(), tall: this.tall, celsius: this.celsius(), h24: this.h24() })
      : null;
    let name = page.name;
    if (page.local && !name) name = this.locating ? 'Locating...' : 'Local Weather';
    let sub = 'hourly';
    if (page.local) sub = 'local weather';
    else if (this.tall) sub = clockLabel(this.wall(page, kept), this.h24());
    card.draw({ view, name, sub, status: this.status(page, kept, Boolean(view)) });
  }

  /* The foot of a card. With nothing ever fetched it says nothing, as the
     iPod's own cards say nothing offline. */
  status(page, kept, shown) {
    if (page.blank) return null;
    /* Only a card whose weather is being asked for: Local Weather's, before
       the phone knows where it is, is not. */
    const waiting = this.updating && Number.isFinite(page.lat) && Number.isFinite(page.lon);
    if (waiting) return { bold: 'Updating...' };
    if (!kept || !shown) return null;
    const parts = updatedParts(new Date(kept.stamp), this.h24());
    return { bold: this.failed ? 'Update failed, last' : 'Updated', ...parts };
  }

  /* The dots: one a card, the first Local Weather's arrow when that is on.
     None for a single card, as a page control hid. */
  drawDots() {
    const many = this.cards.length > 1;
    this.dots.hidden = !many;
    this.dots.classList.toggle('has-here', this.cards.some(({ page }) => page.local));
    this.dots.innerHTML = many
      ? this.cards.map(({ page }) => `<span class="wx-dot${page.local ? ' wx-dot--here' : ''}"></span>`).join('')
      : '';
    this.mark(this.pager.near);
  }

  /* The dot of the card that is showing is lit, and only that card's wind
     blows -- and not that one's either with the app in the background or
     the screen turned over. */
  mark(index) {
    [...this.dots.children].forEach((dot, i) => dot.classList.toggle('is-current', i === index));
    this.cards.forEach(({ card }, i) => card.rest(!this.front || this.flipped || i !== index));
  }

  settled(index) {
    if (!this.fixture) setActivePage(index);
    /* A card left behind puts its hourly list away. */
    this.cards.forEach(({ card }, i) => { if (i !== index) card.setOpen(false, false); });
  }

  /* A touch on the card that went nowhere: the 3.5" card's hourly list. */
  tapped(target) {
    if (this.tall || !target) return;
    if (target.closest('button') || !target.closest('.wx-card')) return;
    const entry = this.cards[this.pager.index];
    if (entry && entry.card.canOpen) entry.card.setOpen(!entry.card.open);
  }

  /* --------------------------------------------------------- the other side */

  hold(on) {
    this.holds = Math.max(0, this.holds + (on ? 1 : -1));
    this.root.classList.toggle('is-busy', this.holds > 0);
  }

  /* The whole screen turns over, about its middle, onto its other side. */
  async flip(toBack) {
    if (this.flipping || this.flipped === toBack) return;
    this.flipping = true;
    this.hold(true);
    if (toBack) this.back.render();
    else this.back.rest();
    /* Coming back round, the wind is blowing by the time it is seen. */
    if (!toBack) {
      this.flipped = false;
      this.mark(this.pager.near);
    }
    this.flipEl.classList.add('is-turning');
    if (!reducedMotion()) {
      const turn = (from, to) => [{ transform: `rotateY(${from}deg)` }, { transform: `rotateY(${to}deg)` }];
      const options = { duration: FLIP, easing: 'ease-in-out', fill: 'both' };
      const anims = toBack
        ? [this.frontEl.animate(turn(0, -180), options), this.back.el.animate(turn(180, 0), options)]
        : [this.frontEl.animate(turn(-180, 0), options), this.back.el.animate(turn(0, 180), options)];
      await settled(anims, FLIP);
      anims.forEach((a) => a.cancel());
    }
    this.flipped = toBack;
    this.flipEl.classList.toggle('is-flipped', toBack);
    this.flipEl.classList.remove('is-turning');
    this.mark(this.pager.near);
    this.hold(false);
    this.flipping = false;
  }

  /* For a capture: the 3.5" card with its hourly list out; or the other
     side at once, with no turning, and Add over it if that is what is
     wanted. */
  show(side) {
    if (side === 'hourly') {
      const entry = this.cards[this.pager.index];
      if (entry && entry.card.canOpen) entry.card.setOpen(true, false);
      return;
    }
    if (side !== 'back' && side !== 'add') return;
    this.back.render();
    this.flipped = true;
    this.flipEl.classList.add('is-flipped');
    this.mark(this.pager.near);
    if (side === 'add') this.add();
  }

  /* The +. Full, the phone said so instead. */
  async add() {
    if (cityListIsFull()) {
      await showAlert(document.getElementById('alert-layer'), {
        title: 'To add a new city, remove one first.',
        message: '',
        buttons: ['OK'],
      });
      return;
    }
    this.back.rest();
    raiseAdd(this.modals, {
      busy: (on) => this.hold(on),
      onPick: (city) => {
        /* One the list has already is not added twice, and Add goes away
           all the same: the city is there, which is what was wanted. */
        if (pages().some((page) => page.id === city.id)) return true;
        if (!addCity(city)) return false;
        this.refresh(true);
        return true;
      },
    });
  }

  /* Yahoo's button and the two logos opened Yahoo's page in Safari. The
     weather is Open-Meteo's now, and they open that: the credit its licence
     asks for. A link clicked inside the tap, so iOS lets it open. */
  credit() {
    const link = document.createElement('a');
    link.href = CREDIT_URL;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
  }

  /* ---------------------------------------------------------- the weather */

  storeChanged(what) {
    if (this.fixture) return;
    if (what === 'cities' || what === 'local') {
      this.build();
      this.back.render();
    } else if (what === 'unit') {
      this.drawAll();
      this.back.render();
    } else if (what === 'forecasts') {
      this.drawAll();
    }
  }

  /* Ask for every card's forecast at once, as the phone updated all its
     cities together. `force` skips the wait between askings. */
  async refresh(force = false) {
    if (this.fixture) return;
    if (this.updating) {
      /* An answer is on its way, and it is to an older question: a city
         added since, or the phone found somewhere else, is not in it. Ask
         again when it is in. */
      if (force) this.again = true;
      return;
    }
    if (!force && Date.now() - this.asked < 5000) return;
    const list = pages().filter((page) => Number.isFinite(page.lat) && Number.isFinite(page.lon));
    if (!list.length) return;
    this.asked = Date.now();
    this.updating = true;
    this.drawAll();
    try {
      const found = await fetchForecasts(list, now().getTime());
      this.failed = !Object.keys(found).length;
      this.updating = false;
      setForecasts(found);
    } catch {
      this.failed = true;
      this.updating = false;
    }
    if (!this.root.isConnected) return;
    this.drawAll();
    if (this.again) {
      this.again = false;
      this.refresh(true);
    }
  }

  /* Local Weather: find the phone, name the place, and ask for its weather.
     Where it was a few minutes ago will do, unless it has just been
     switched on. A phone that will not say where it is keeps the place it
     last knew; one that never knew has a card that says "Local Weather". */
  locate(fresh) {
    if (this.fixture || this.locating || !localWeather()) return;
    if (!fresh && Date.now() - this.located < FIX_AGE) return;
    if (!navigator.geolocation) return;
    this.locating = true;
    this.sought = Date.now();
    this.drawAll();
    const done = () => {
      this.locating = false;
      if (this.root.isConnected) this.drawAll();
    };
    navigator.geolocation.getCurrentPosition(async (position) => {
      /* To the hundredth of a degree, a kilometre or so: all a forecast
         needs, and all that is kept or sent. */
      const lat = Math.round(position.coords.latitude * 100) / 100;
      const lon = Math.round(position.coords.longitude * 100) / 100;
      const known = localCity();
      const here = Boolean(known) && known.lat === lat && known.lon === lon;
      /* A place it could not be told the name of is asked about again,
         the next time it looks: it has not found itself until then. */
      let name = here && known.name !== NOWHERE ? known.name : '';
      this.located = Date.now();
      if (!name) {
        try {
          name = (await whereIs(lat, lon)).name;
        } catch {
          name = NOWHERE;
          this.located = 0;
        }
      }
      if (!localWeather()) { done(); return; }
      /* Where it was, and called what it was called: the cards stand as
         they are, and unless Local Weather has just been switched on the
         weather is asked for only if it has not just been. Anywhere else
         is a new card and a new question. */
      if (here && known.name === name) {
        done();
        this.refresh(fresh);
        return;
      }
      this.locating = false;
      setLocalCity({ name, lat, lon });
      this.refresh(true);
    }, done, { enableHighAccuracy: false, maximumAge: FIX_AGE, timeout: FIX_WAIT });
  }

  /* On the minute, as the phone's clock turns it over -- the lock screen's
     does the same -- so the time under a city is never behind it. */
  schedule() {
    window.clearTimeout(this.ticker);
    const wall = now();
    const wait = 60000 - (wall.getSeconds() * 1000 + wall.getMilliseconds()) + 20;
    this.ticker = window.setTimeout(() => {
      this.tick();
      this.schedule();
    }, wait);
  }

  /* The minute turns: the time under each city moves on, an hour drops off
     the front of the band, the sun sets. And a forecast gets old. */
  tick() {
    if (!this.front || !this.root.isConnected) return;
    this.drawAll();
    /* Old, by when it was last asked for, or by when the phone last looked
       for itself where that is all there is to ask. */
    if (Date.now() - Math.max(this.asked, this.sought) > STALE) {
      this.locate(false);
      this.refresh();
    }
  }

  /* ------------------------------------------------------------- its life */

  suspend() {
    this.front = false;
    this.back.rest();
    this.cards.forEach(({ card }) => card.rest(true));
  }

  resume() {
    this.front = true;
    this.relayout();
    this.mark(this.pager.near);
    this.locate(false);
    this.refresh();
  }

  destroy() {
    window.clearTimeout(this.ticker);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('online', this.onOnline);
    document.removeEventListener('visibilitychange', this.onSeen);
    this.stops.forEach((stop) => stop());
    this.pager.destroy();
    this.back.destroy();
    this.cards.forEach(({ card }) => card.destroy());
  }
}

/* `?weather=<name>` in the address draws a fixture instead of asking: the
   same cities and the same forecast every time (fixtures.js). With it,
   `&side=back` opens on the card's other side, `&side=add` on Add, and
   `&side=hourly` with the 3.5" card's hourly list out. */
const asked = (key) => {
  try {
    return new URLSearchParams(window.location.search).get(key);
  } catch {
    return null;
  }
};

async function wantedFixture() {
  const name = asked('weather');
  if (!name) return null;
  try {
    const { fixture } = await import('./fixtures.js');
    return fixture(name);
  } catch {
    return null;
  }
}

let app = null;

export default {
  /* UIStatusBarStyleOpaqueBlack, the bundle's own Info.plist: black over
     both sides of the card. */
  statusBar: '#000000',

  async mount(root, ctx) {
    const fixture = await wantedFixture();
    /* Quit, or the phone powered off, while that was looked for. */
    if (!root.isConnected) return null;
    app = new WeatherApp(root, ctx, fixture);
    if (fixture) app.show(asked('side'));
    return app.ready;
  },

  suspend() {
    if (app) app.suspend();
  },

  resume() {
    if (app) app.resume();
  },

  unmount() {
    if (app) app.destroy();
    app = null;
  },
};
