/* Forecasts that never change, for a test or a capture.
 *
 * `?weather=<name>` in the address has Weather draw one of these instead of
 * asking for the weather: the same cities, the same forecast and the same
 * moment every time, with nothing fetched and nothing kept. Loaded only when
 * asked for.
 *
 *   ny          New York on the afternoon of 21 September 2012: the two
 *               iDownloadBlog captures (refrence/web screenshots/weather/),
 *               figure for figure -- the iPhone 4S's on a 3.5" screen, the
 *               iPhone 5's, taken a minute before, on a 4"
 *   cupertino   Cupertino at 8:58 on the evening of 14 September 2013: Ars
 *               Technica's capture, the moon behind its clouds, with Local
 *               Weather's arrow among the dots
 *   montreal    below zero, in Celsius, on a 24-hour clock
 *   offline     the owner's own captures: Cupertino and New York with
 *               nothing ever fetched, New York showing
 *   sky         a card for every picture a condition can wear, by day
 *   night       the same by night
 *   guide       Local Weather in Cupertino at 9:41 on the morning of 15
 *               June 2012: the widget in Apple's own figure of Notification
 *               Center (iPhone User Guide for iOS 6.1), 66 under a sun
 *               behind cloud, high 84 and low 57. For the widget
 *               (widget.js); the card is whatever it makes of that
 *
 * A forecast here is written the way a capture reads -- Fahrenheit, the
 * city's own clock -- and turned into what service.js would have kept.
 */

const HOUR = 3600;
const toC = (f) => ((f - 32) * 5) / 9;

/* The real instant of a wall-clock time in a zone `offset` hours from UTC. */
const instant = (offset, y, mo, d, h = 0, mi = 0) => Date.UTC(y, mo - 1, d, h - offset, mi) / 1000;

/* now: [wmo, temp°F, wind km/h]; days: [wmo, high, low] from today;
   hours: [wmo, temp, isDay] from the next hour; stamp: when it was
   "Updated", as [h, mi] that day on the city's clock. */
function make({ offset, date: [y, mo, d], time: [h, mi], sun = [6, 30, 19, 0], now, days, hours, stamp }) {
  const midnight = instant(offset, y, mo, d);
  return {
    at: instant(offset, y, mo, d, h, mi) * 1000,
    stamp: new Date(y, mo - 1, d, stamp[0], stamp[1]).getTime(),
    zone: null,
    offset: offset * HOUR,
    now: { t: instant(offset, y, mo, d, h, mi), temp: toC(now[1]), code: now[0], day: true, wind: now[2] || 0 },
    days: days.map(([code, high, low], i) => ({
      t: midnight + i * 24 * HOUR,
      code, high: toC(high), low: toC(low),
      rise: midnight + i * 24 * HOUR + sun[0] * HOUR + sun[1] * 60,
      set: midnight + i * 24 * HOUR + sun[2] * HOUR + sun[3] * 60,
      wind: 0,
    })),
    hours: hours.map(([code, temp, day], i) => ({
      t: midnight + (h + 1 + i) * HOUR, temp: toC(temp), code, day: day !== false, wind: 0,
    })),
  };
}

const SUN = 0;         // WMO: clear sky
const FAIR = 1;        // mainly clear: "fair", the sun behind a cloud
const CLOUDY = 3;      // overcast

/* 21 September 2012, New York, 3:54 PM. Sunset was at 6:56. */
const NY = {
  offset: -4, date: [2012, 9, 21], time: [15, 54], sun: [6, 43, 18, 56],
  now: [CLOUDY, 73],
};
const ny = (tall) => make({
  ...NY,
  stamp: tall ? [15, 50] : [15, 51],
  days: tall
    ? [[FAIR, 73, 63], [FAIR, 81, 59], [SUN, 70, 52], [FAIR, 66, 52], [SUN, 72, 57], [FAIR, 73, 61]]
    : [[FAIR, 73, 61], [FAIR, 81, 57], [FAIR, 70, 52], [FAIR, 66, 52], [SUN, 72, 57], [FAIR, 73, 61]],
  hours: [[SUN, 72], [SUN, 72], [SUN, 70], [SUN, 66, false], [SUN, 64, false], [SUN, 64, false],
    [SUN, 63, false], [SUN, 63, false], [SUN, 63, false], [SUN, 63, false], [SUN, 63, false], [SUN, 63, false]],
});

/* 14 September 2013, Cupertino, 8:58 PM; "Updated 9/14/13 11:58 PM" is the
   iPod's own clock, three hours east. */
const cupertino = () => make({
  offset: -7, date: [2013, 9, 14], time: [20, 58], sun: [6, 49, 19, 16],
  now: [2, 63], stamp: [23, 58],
  days: [[FAIR, 73, 55], [CLOUDY, 79, 57], [FAIR, 79, 55], [FAIR, 75, 55], [FAIR, 84, 55], [FAIR, 82, 55], [FAIR, 80, 55]],
  hours: [[CLOUDY, 61, false], [CLOUDY, 61, false], [CLOUDY, 61, false], [CLOUDY, 59, false], [CLOUDY, 57, false],
    [CLOUDY, 57, false], [CLOUDY, 56, false], [CLOUDY, 56, false], [CLOUDY, 55, false], [CLOUDY, 55, false],
    [SUN, 55], [SUN, 57]],
});

const montreal = () => make({
  offset: -5, date: [2013, 2, 18], time: [15, 10], sun: [6, 50, 17, 25],
  now: [SUN, 15.8], stamp: [15, 10],
  days: [[SUN, 17.6, 10.4], [77, 39.2, 12.2], [71, 26.6, 8.6], [FAIR, 23, 14], [CLOUDY, 30.2, 21.2], [CLOUDY, 33.8, 26.6]],
  hours: [[SUN, 17.6], [SUN, 17.6], [SUN, 15.8], [CLOUDY, 15.8, false], [CLOUDY, 12.2, false], [CLOUDY, 12.2, false],
    [CLOUDY, 10.4, false], [CLOUDY, 10.4, false], [71, 10.4, false], [71, 10.4, false], [71, 12.2, false], [71, 12.2, false]],
});

/* A card a picture: the WMO codes that between them wear every one. */
const SKIES = [
  ['Sunny', 0], ['Fair', 1], ['Partly Cloudy', 2], ['Cloudy', 3], ['Foggy', 45], ['Drizzle', 53],
  ['Showers', 63], ['Freezing Rain', 66], ['Flurries', 77], ['Snow', 73], ['Thunderstorms', 95],
  ['Windy', 0, 55],
];
const sky = (code, wind, night) => make({
  offset: 0, date: [2026, 10, 7], time: night ? [22, 10] : [13, 10], sun: [6, 40, 18, 20],
  now: [code, night ? 48 : 64, wind || 0], stamp: night ? [22, 6] : [13, 6],
  days: [[code, 66, 45], [0, 70, 48], [2, 68, 50], [63, 59, 47], [73, 34, 27], [95, 61, 50], [45, 57, 44]],
  hours: Array.from({ length: 12 }, (_, i) => [[code, 0, 2, 3, 63, 73, 95, 45, 77, 53, 66, 1][i], 64 - i, !night]),
});

const city = (id, name) => ({ id, name, lat: 0, lon: 0 });
const here = (name) => ({ ...city('local', name), local: true });

const FIXTURES = {
  /* The 4S had Local Weather and four cities, New York the third; the
     iPhone 5 Local Weather and two, New York the second. */
  ny: () => ({
    at: instant(-4, 2012, 9, 21, 15, 54) * 1000,
    celsius: false, h24: false,
    active: (tall) => (tall ? 2 : 3),
    pages: (tall) => (tall
      ? [here(''), city('a', 'Cupertino'), city('ny', 'New York')]
      : [here(''), city('a', 'Cupertino'), city('b', 'London'), city('ny', 'New York'), city('c', 'Tokyo')]),
    forecasts: (tall) => ({ ny: ny(tall) }),
  }),
  cupertino: () => ({
    at: instant(-7, 2013, 9, 14, 20, 58) * 1000,
    celsius: false, h24: false, active: 1,
    pages: [here(''), city('cu', 'Cupertino'), city('b', 'New York'), city('c', 'London'), city('d', 'Tokyo')],
    forecasts: () => ({ cu: cupertino() }),
  }),
  montreal: () => ({
    at: instant(-5, 2013, 2, 18, 15, 10) * 1000,
    celsius: true, h24: true, active: 0,
    pages: [here('Montreal'), city('b', 'Cupertino'), city('c', 'New York')],
    forecasts: () => ({ local: montreal() }),
  }),
  offline: () => ({
    at: instant(-7, 2026, 10, 7, 20, 48) * 1000,
    celsius: false, h24: false, active: 1,
    pages: [city('cu', 'Cupertino'), city('ny', 'New York')],
    forecasts: () => ({}),
  }),
  sky: () => skies(false),
  night: () => skies(true),
  guide: () => ({
    at: instant(-7, 2012, 6, 15, 9, 41) * 1000,
    celsius: false, h24: false, active: 0,
    pages: [here('Cupertino'), city('b', 'New York')],
    forecasts: () => ({
      local: make({
        offset: -7, date: [2012, 6, 15], time: [9, 41], sun: [5, 47, 20, 30], now: [FAIR, 66], stamp: [9, 41],
        days: [[FAIR, 84, 57], [SUN, 86, 58], [SUN, 88, 59], [FAIR, 82, 57], [FAIR, 79, 56], [SUN, 81, 57]],
        hours: [[FAIR, 68], [FAIR, 72], [SUN, 76], [SUN, 79], [SUN, 82], [SUN, 84],
          [SUN, 84], [SUN, 82], [FAIR, 79], [FAIR, 75], [FAIR, 70], [FAIR, 66, false]],
      }),
    }),
  }),
};

function skies(night) {
  const at = instant(0, 2026, 10, 7, night ? 22 : 13, 10) * 1000;
  return {
    at, celsius: false, h24: false, active: 0,
    pages: SKIES.map(([name], i) => city(`s${i}`, name)),
    forecasts: () => Object.fromEntries(SKIES.map(([, code, wind], i) => [`s${i}`, sky(code, wind, night)])),
  };
}

/* The fixture of that name, or null. `&page=3` in the address opens it on
   another of its cards. */
export function fixture(name) {
  const make_ = FIXTURES[name];
  if (!make_) return null;
  const made = make_();
  /* Every part may differ between the two cards; a part that does not is
     written plainly above. */
  const per = (part) => (typeof part === 'function' ? part : () => part);
  const pagesFor = per(made.pages);
  let activeFor = per(made.active);
  try {
    const query = new URLSearchParams(window.location.search);
    const page = Number(query.get('page'));
    if (query.has('page') && Number.isInteger(page) && page >= 0) activeFor = () => page;
  } catch {
    /* It opens on its own. */
  }
  const cache = new Map();
  const { forecasts } = made;
  return {
    ...made,
    pages: pagesFor,
    active: activeFor,
    forecasts: (tall) => {
      if (!cache.has(tall)) cache.set(tall, forecasts(tall));
      return cache.get(tall);
    },
  };
}
