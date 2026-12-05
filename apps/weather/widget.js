/* Weather's widget in Notification Center.
 *
 * On the phone this was WeatherNotifications.bundle, beside the Weather app
 * and drawing on the same framework: one city -- where the phone is, if
 * Local Weather is on and it has been found, else the first on Weather's
 * list -- with its condition in pictures of the widget's own (71pt tall,
 * images/nc/weather/), the temperature, and the day's high and low. Drawn
 * sideways, it turned to the days ahead; tapped, it opened Weather.
 *
 * It reads what Weather keeps (js/weather-store.js) and asks for the
 * weather itself when the sheet comes down on a forecast ten minutes old or
 * on none (service.js), as the phone's did: Weather need never have been
 * opened. With no forecast it is the owner's capture of one that never had
 * any (refrence/iPod Touch 4 screenshots/homescreen/image (6).jpg): the
 * city, two dashes and a degree.
 *
 * `?weather=<name>` in the address draws a fixture instead (fixtures.js),
 * its first card with a forecast: nothing fetched, nothing kept.
 *
 * Loaded by Notification Center (js/nc/list.js), which hands it a panel to
 * fill; see there for what a widget is.
 */

import { now as clockNow, onClockChange, uses24Hour } from '../../js/clock.js';
import {
  cities, forecast, isCelsius, localCity, localWeather, onWeatherChange, setForecasts,
} from '../../js/weather-store.js';
import { present } from './model.js';
import { fetchForecasts } from './service.js';

const STALE = 10 * 60 * 1000;   // ms: a forecast older than this is asked for again
const SLOP = 8;       /* px before a touch is a drag */
const FLICK = 0.32;   /* px per ms */
const FLASH = 90;     /* ms the quickest tap stays lit */
const TURN = 300;     /* ms from one side to the other; a judgement */
const WIND_FRAMES = 60;
const WIND_FPS = 30;

/* Each picture's size, in points: the files are these at 2px a point. The
   names are Weather.framework's own, the ones its tables give a condition
   (conditions.js); the moon is one of twenty-four, by its phase. */
const ART = {
  sun: [100, 69], sunhaze: [103.5, 68.5], partlycloudy: [148.5, 71], clouds: [124, 69.5],
  partlycomboclouds: [113, 42], moon: [47, 50.5], rain: [83, 69.5], 'rain-clouds': [113, 69.5],
  'rain-snow': [113.5, 69], 'rain-sun': [100, 69], lightning: [113, 69.5], snow: [103, 70],
  flurries: [114, 69], hail: [114, 59.5], ice: [108, 10], fog: [114, 26], wind: [320, 71],
};

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

/* What the framework's big pictures are called here. The haze over the sun
   is one picture in this set, not two. */
function pictures(big, moon) {
  if (big[0] === 'sun' && big[1] === 'haze') return [{ name: 'sunhaze', file: 'sunhaze' }];
  return big.filter((name) => name !== 'haze' && ART[name]).map((name) => ({
    name, file: name === 'moon' ? `moon-${moon}` : name,
  }));
}

const SHORT_DAYS = { Sunday: 'SUN', Monday: 'MON', Tuesday: 'TUE', Wednesday: 'WED', Thursday: 'THU', Friday: 'FRI', Saturday: 'SAT' };

class WeatherWidget {
  constructor(root, ctx, fixture) {
    this.root = root;
    this.ctx = ctx;
    this.fixture = fixture;
    this.shown = false;
    this.side = 0;          // 0 now, 1 the days ahead
    this.asked = 0;
    this.asking = false;
    this.wind = 0;
    this.wiring = new AbortController();

    root.innerHTML =
      '<div class="wee__body weew" role="button" aria-label="Weather">' +
        '<div class="weew__sides">' +
          '<div class="weew__side weew__now"></div>' +
          '<div class="weew__side weew__days"></div>' +
        '</div>' +
        '<span class="wee__yahoo"></span>' +
      '</div>';
    this.sides = root.querySelector('.weew__sides');
    this.nowEl = root.querySelector('.weew__now');
    this.daysEl = root.querySelector('.weew__days');

    this.stops = [
      onWeatherChange(() => this.draw()),
      onClockChange(() => this.draw()),
    ];
    this.bind();
    this.draw();
  }

  /* The city the widget is of: where the phone is, when Local Weather is on
     and has found it, else the first on the list. */
  city() {
    if (this.fixture) {
      const pages = this.fixture.pages(true);
      const kept = this.fixture.forecasts(true);
      return pages.find((page) => kept[page.id]) || pages.find((page) => page.name) || null;
    }
    const here = localWeather() ? localCity() : null;
    if (here) return { ...here, local: true };
    return cities()[0] || null;
  }

  forecastOf(city) {
    if (!city) return null;
    return this.fixture ? this.fixture.forecasts(true)[city.id] || null : forecast(city.id);
  }

  draw() {
    const city = this.city();
    const celsius = this.fixture ? this.fixture.celsius : isCelsius();
    const h24 = this.fixture ? this.fixture.h24 : uses24Hour();
    const at = this.fixture ? this.fixture.at : Date.now();
    const shown = present(this.forecastOf(city), { at, tall: false, celsius, h24 });
    const label = city && city.local ? 'Local Weather' : 'Weather';
    const name = city ? city.name : '';

    this.stopWind();
    const art = shown ? pictures(shown.big, shown.moon) : [];
    this.nowEl.innerHTML =
      `<p class="t t--bold weew__label">${label}</p>` +
      `<p class="t t--bold weew__city">${escapeHtml(name)}</p>` +
      '<div class="weew__art">' +
        art.map(({ name: picture, file }) => {
          const [w, h] = ART[picture];
          const src = picture === 'wind' ? 'images/nc/weather/wind/000.png' : `images/nc/weather/${file}.png`;
          return `<img class="weew__picture weew__picture--${picture}" src="${src}" alt="" draggable="false" ` +
            `style="--w: ${w}; --h: ${h}">`;
        }).join('') +
      '</div>' +
      (shown
        ? `<p class="t t--bold weew__high">H:${shown.high}&deg;</p>` +
          `<p class="t t--bold weew__low">L:${shown.low}&deg;</p>` +
          '<svg class="weew__temp" viewBox="0 0 90 71" aria-hidden="true">' +
            `<text class="weew__figure" x="72" y="49">${shown.temp}</text>` +
            '<text class="weew__degree" x="72" y="49">&deg;</text>' +
          '</svg>'
        /* Nothing ever fetched: two dashes and the degree, as on the
           owner's capture. Drawn, because that is all they are. */
        : '<svg class="weew__temp weew__temp--none" viewBox="0 0 90 71" aria-hidden="true">' +
            '<rect x="49.5" y="38.5" width="9" height="2"/><rect x="61" y="38.5" width="9" height="2"/>' +
            '<circle cx="78.75" cy="29" r="4.5"/>' +
          '</svg>');

    this.daysEl.innerHTML = shown
      ? shown.rows.map((day) =>
        '<div class="weew__day">' +
          `<p class="t t--bold weew__day-name">${SHORT_DAYS[day.name] || ''}</p>` +
          (day.icon ? `<img class="weew__day-icon" src="images/weather/mini/${day.icon}.png" alt="" draggable="false">` : '') +
          `<p class="t t--bold weew__day-high">${day.high}&deg;</p>` +
          `<p class="t t--bold weew__day-low">${day.low}&deg;</p>` +
        '</div>').join('')
      : '';
    this.hasDays = Boolean(shown && shown.rows.length);
    if (!this.hasDays && this.side) this.turn(0, false);
    if (this.shown) this.startWind();
  }

  /* Wind is the one condition that moves: sixty frames, as wide as the
     screen, thirty a second while the sheet is down. */
  startWind() {
    const image = this.nowEl.querySelector('.weew__picture--wind');
    if (!image || this.wind) return;
    let frame = 0;
    this.wind = window.setInterval(() => {
      frame = (frame + 1) % WIND_FRAMES;
      image.src = `images/nc/weather/wind/${String(frame).padStart(3, '0')}.png`;
    }, 1000 / WIND_FPS);
  }

  stopWind() {
    window.clearInterval(this.wind);
    this.wind = 0;
  }

  /* One side or the other: now, or the days ahead. */
  turn(side, animate = true) {
    this.side = side;
    this.sides.style.transition = animate ? `transform ${TURN}ms cubic-bezier(0.25, 0.46, 0.45, 0.94)` : 'none';
    this.sides.style.transform = `translate3d(${-side * 100}%, 0, 0)`;
  }

  /* A tap opens Weather; a drag sideways turns to the other side, the panel
     following the finger. Press feedback is a class, as everywhere. */
  bind() {
    const { root } = this;
    const { signal } = this.wiring;
    let touch = null;

    root.addEventListener('pointerdown', (event) => {
      if (touch || (event.pointerType === 'mouse' && event.button !== 0)) return;
      touch = { id: event.pointerId, x: event.clientX, y: event.clientY, mode: 'idle', samples: [], from: this.side };
      root.classList.add('is-pressed');
    }, { signal });

    window.addEventListener('pointermove', (event) => {
      if (!touch || event.pointerId !== touch.id) return;
      const dx = event.clientX - touch.x;
      const dy = event.clientY - touch.y;
      if (touch.mode === 'idle') {
        if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
        root.classList.remove('is-pressed');
        touch.mode = Math.abs(dx) > Math.abs(dy) && this.hasDays ? 'turn' : 'none';
      }
      if (touch.mode !== 'turn') return;
      touch.samples.push({ x: event.clientX, t: event.timeStamp });
      if (touch.samples.length > 6) touch.samples.shift();
      const width = root.clientWidth || 1;
      /* Past either side it gives a third as much. */
      let at = touch.from - dx / width;
      if (at < 0) at *= 0.34;
      else if (at > 1) at = 1 + (at - 1) * 0.34;
      touch.at = at;
      this.sides.style.transition = 'none';
      this.sides.style.transform = `translate3d(${-at * 100}%, 0, 0)`;
    }, { signal });

    const end = (event, cancelled) => {
      if (!touch || event.pointerId !== touch.id) return;
      const { mode, samples, from, at } = touch;
      touch = null;
      if (mode === 'turn') {
        const first = samples[0];
        const last = samples[samples.length - 1];
        const dt = first && last ? last.t - first.t : 0;
        const v = !cancelled && dt > 0 ? (last.x - first.x) / dt : 0;
        const target = Math.abs(v) >= FLICK ? (v < 0 ? 1 : 0) : Math.round(at ?? from);
        this.turn(Math.min(1, Math.max(0, target)));
        return;
      }
      window.setTimeout(() => root.classList.remove('is-pressed'), cancelled ? 0 : FLASH);
      if (!cancelled && mode === 'idle') this.ctx.launch('weather');
    };
    window.addEventListener('pointerup', (event) => end(event, false), { signal });
    window.addEventListener('pointercancel', (event) => end(event, true), { signal });
  }

  /* The sheet has come down: on its first side, and with the weather asked
     for if what it has is old. */
  show() {
    this.shown = true;
    this.turn(0, false);
    this.draw();
    this.refresh();
  }

  hide() {
    this.shown = false;
    this.stopWind();
  }

  async refresh() {
    if (this.fixture || this.asking) return;
    const city = this.city();
    if (!city || !Number.isFinite(city.lat) || !Number.isFinite(city.lon)) return;
    const kept = forecast(city.id);
    if (kept && Date.now() - kept.at < STALE) return;
    /* Not again for a moment, whatever comes of this one. */
    if (Date.now() - this.asked < 5000) return;
    this.asked = Date.now();
    this.asking = true;
    try {
      setForecasts(await fetchForecasts([city], clockNow().getTime()));
    } catch {
      /* No network: it stands as it was, as the phone's did. */
    }
    this.asking = false;
  }

  destroy() {
    this.stopWind();
    this.wiring.abort();
    this.stops.forEach((stop) => stop());
  }
}

let widget = null;

async function wantedFixture() {
  let name = null;
  try {
    name = new URLSearchParams(window.location.search).get('weather');
  } catch {
    name = null;
  }
  if (!name) return null;
  try {
    const { fixture } = await import('./fixtures.js');
    return fixture(name);
  } catch {
    return null;
  }
}

export default {
  async mount(root, ctx) {
    widget = new WeatherWidget(root, ctx, await wantedFixture());
  },
  show() {
    if (widget) widget.show();
  },
  hide() {
    if (widget) widget.hide();
  },
  unmount() {
    if (widget) widget.destroy();
    widget = null;
  },
};
