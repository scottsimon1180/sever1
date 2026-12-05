/* What a condition looks like. No DOM.
 *
 * iOS 6's Weather was told the weather in Yahoo's condition codes, 0 to 47,
 * and Weather.framework kept four tables against them: the small picture a
 * code wears in a day's row or an hour's (`smallWeatherIcons`), the big
 * picture or two hung over the head of the card (`bigWeatherIcons`), and
 * where each big one goes (`bigWeatherXOffsets`, `bigWeatherYOffsets`).
 * They are below as they stand in the framework, read out of the iPod's dyld
 * cache. Nothing in them is a judgement.
 *
 * The forecast now comes from Open-Meteo, which speaks the World
 * Meteorological Organization's codes instead, so `yahooCode()` turns one
 * into the other. That translation is a judgement, every line of it.
 */

/* Each big picture: its size in points, and Apple's offset for it -- the
   same wherever the picture appears in the table. The offset is not where it
   is drawn; see place(). */
export const BIG = {
  sun:               { w: 135,   h: 135,   x: 97,  y: 52 },
  partlycloudy:      { w: 201,   h: 135,   x: 67,  y: 52 },
  clouds:            { w: 138,   h: 82,    x: 90,  y: 24 },
  partlycomboclouds: { w: 201,   h: 57,    x: 71,  y: 12 },
  moon:              { w: 65,    h: 68,    x: 132, y: 12 },
  rain:              { w: 115,   h: 151,   x: 107, y: 24 },
  'rain-clouds':     { w: 201,   h: 131,   x: 66,  y: 27 },
  'rain-snow':       { w: 303,   h: 171,   x: 13,  y: 43 },
  lightning:         { w: 151,   h: 110,   x: 90,  y: 28 },
  snow:              { w: 295,   h: 104,   x: 15,  y: 43 },
  flurries:          { w: 302,   h: 101,   x: 13,  y: 43 },
  hail:              { w: 294,   h: 135,   x: 17,  y: 43 },
  ice:               { w: 126,   h: 72,    x: 98,  y: 5 },
  fog:               { w: 324,   h: 87,    x: 0,   y: 1 },
  haze:              { w: 312,   h: 96,    x: 7,   y: 47 },
  wind:              { w: 320,   h: 80,    x: 0,   y: 49 },
};

/* Yahoo's code -> [small picture, big picture, the big picture laid over
   it]. Yahoo's own name for each code is beside it. */
const TABLE = [
  ['lightning', 'lightning'],                    //  0 tornado
  ['lightning', 'lightning'],                    //  1 tropical storm
  ['lightning', 'lightning'],                    //  2 hurricane
  ['lightning', 'lightning'],                    //  3 severe thunderstorms
  ['lightning', 'lightning'],                    //  4 thunderstorms
  ['snowrain', 'rain-snow'],                     //  5 mixed rain and snow
  ['snowrain', 'rain-snow'],                     //  6 mixed rain and sleet
  ['snowrain', 'rain-snow'],                     //  7 mixed snow and sleet
  ['cloudrain', 'rain-clouds'],                  //  8 freezing drizzle
  ['cloudrain', 'rain-clouds'],                  //  9 drizzle
  ['hail', 'hail'],                              // 10 freezing rain
  ['rain', 'rain'],                              // 11 showers
  ['rain', 'rain'],                              // 12 showers
  ['flurries', 'flurries'],                      // 13 snow flurries
  ['flurries', 'flurries'],                      // 14 light snow showers
  ['snow', 'snow'],                              // 15 blowing snow
  ['snow', 'snow'],                              // 16 snow
  ['hail', 'hail'],                              // 17 hail
  ['hail', 'hail'],                              // 18 sleet
  ['sun', 'sun', 'haze'],                        // 19 dust
  ['fog', 'fog'],                                // 20 foggy
  ['sun', 'sun', 'haze'],                        // 21 haze
  ['sun', 'sun', 'haze'],                        // 22 smoky
  ['wind', 'wind'],                              // 23 blustery
  ['wind', 'wind'],                              // 24 windy
  ['ice', 'ice'],                                // 25 cold
  ['clouds', 'clouds'],                          // 26 cloudy
  ['clouds', 'moon', 'partlycomboclouds'],       // 27 mostly cloudy (night)
  ['clouds', 'clouds'],                          // 28 mostly cloudy (day)
  ['clouds', 'moon', 'partlycomboclouds'],       // 29 partly cloudy (night)
  ['suncloud', 'partlycloudy'],                  // 30 partly cloudy (day)
  ['clearnight', 'moon'],                        // 31 clear (night)
  ['sun', 'sun'],                                // 32 sunny
  ['clouds', 'moon', 'partlycomboclouds'],       // 33 fair (night)
  ['suncloud', 'partlycloudy'],                  // 34 fair (day)
  ['snowrain', 'rain-snow'],                     // 35 mixed rain and hail
  ['sun', 'sun'],                                // 36 hot
  ['lightning', 'sun', 'lightning'],             // 37 isolated thunderstorms
  ['lightning', 'sun', 'lightning'],             // 38 scattered thunderstorms
  ['sunrain', 'sun', 'lightning'],               // 39 scattered thunderstorms
  ['rain', 'rain'],                              // 40 scattered showers
  ['snow', 'snow'],                              // 41 heavy snow
  ['snow', 'snow'],                              // 42 scattered snow showers
  ['snow', 'snow'],                              // 43 heavy snow
  ['suncloud', 'partlycloudy'],                  // 44 partly cloudy
  ['sunrain', 'sun', 'lightning'],               // 45 thundershowers
  ['snow', 'snow'],                              // 46 snow showers
  ['lightning', 'sun', 'lightning'],             // 47 isolated thundershowers
];

const known = (code) => Number.isInteger(code) && code >= 0 && code < TABLE.length;

/* The small picture's name (images/weather/mini/<name>.png), or null for a
   code the table does not have: Yahoo's 3200, "not available". */
export const smallIcon = (code) => (known(code) ? TABLE[code][0] : null);

/* The big pictures, in the order they are laid: the second lies over the
   first -- the clouds over the moon, the haze over the sun. */
export const bigIcons = (code) => (known(code) ? TABLE[code].slice(1) : []);

/* Where a big picture's top left corner goes, in points from the card's.
 *
 * Apple's two offsets are not that. Three pictures were found on native
 * captures by laying Apple's own files over them -- the cloud on a 3.5"
 * screen and on a 4", the moon and its clouds on a 4" -- and each stands 19pt
 * left of its X, and as far above a line 3pt over the card's top edge as its
 * Y says (4pt on the 3.5" screen): the framework measured up, from a view
 * hung a little outside the card. `tall` is the 4" card.
 */
export function place(name, tall) {
  const art = BIG[name];
  return { left: art.x - 19, top: (tall ? -3 : -4) - art.y, width: art.w, height: art.h };
}

/* The moon as it stands on `date`: one of the framework's twenty-four
   pictures, 1 the new moon and 13 the full (images/weather/moon/<n>.png).
   Yahoo sent the phase; this works it out, from the mean length of a
   lunation and a new moon it is known to have begun at (6 January 2000,
   18:14 UTC). Good to a few hours, which is a quarter of a picture. */
const LUNATION = 29.530588853;
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);

export function moonPicture(date) {
  const days = (date.getTime() - NEW_MOON) / 86400000;
  const phase = ((days % LUNATION) + LUNATION) % LUNATION / LUNATION;
  return (Math.round(phase * 24) % 24) + 1;
}

/* ----------------------------------------------------- WMO code -> Yahoo's */

/* A wind this strong under a sky with nothing falling from it is the
   weather: Yahoo called it "windy". 40 km/h is the start of Beaufort's
   "strong breeze", when large branches move. */
export const WINDY_KMH = 40;

/* Open-Meteo's weather code (WMO 4677, the few it uses), whether the sun is
   up, and the wind in km/h -> the Yahoo code iOS 6 would have been sent for
   it. Null for a code that is not one. */
export function yahooCode(wmo, isDay, windKmh = 0) {
  /* A number, or an hour the answer had no code for would compare as 0. */
  const dry = Number.isInteger(wmo) && wmo >= 0 && wmo <= 3;
  if (dry && windKmh >= WINDY_KMH) return 24;                  // windy
  switch (wmo) {
    case 0: return isDay ? 32 : 31;                             // clear sky: sunny, clear
    case 1: return isDay ? 34 : 33;                             // mainly clear: fair
    case 2: return isDay ? 30 : 29;                             // partly cloudy
    case 3: return 26;                                          // overcast: cloudy
    case 45: case 48: return 20;                                // fog, rime fog: foggy
    case 51: case 53: case 55: return 9;                        // drizzle
    case 56: case 57: return 8;                                 // freezing drizzle
    case 61: return 11;                                         // slight rain: showers
    case 63: case 65: return 12;                                // rain, heavy rain: showers
    case 66: case 67: return 10;                                // freezing rain
    case 71: return 14;                                         // slight snow: light snow showers
    case 73: return 16;                                         // snow
    case 75: return 41;                                         // heavy snow
    case 77: return 13;                                         // snow grains: flurries
    case 80: return 40;                                         // slight showers: scattered showers
    case 81: case 82: return 11;                                // showers
    case 85: case 86: return 46;                                // snow showers
    case 95: return 4;                                          // thunderstorm
    case 96: case 99: return 3;                                 // thunderstorm with hail: severe
    default: return null;
  }
}
