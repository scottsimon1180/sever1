/* Where the weather comes from.
 *
 * iOS 6's Weather asked Yahoo, at apple-mobile.query.yahooapis.com, in YQL:
 * a city's conditions now, six days of highs and lows, twelve hours of
 * hourly forecast, sunrise, sunset and the moon. Yahoo retired that service
 * in January 2019, and the iPod's own Weather has been blank since. This
 * asks Open-Meteo (open-meteo.com) for the same things instead: no account,
 * no key, and it answers a page directly. Its data is CC BY 4.0, which asks
 * for a credit -- CREDIT_URL, which the card's Yahoo! button and the two
 * logos on its back open, as the phone's opened Yahoo's page.
 *
 * Three questions:
 *
 *   fetchForecasts(cities)   every city's forecast in one request, as the
 *                            phone updated all its cities at once
 *   searchCities(text)       Add's search: a city, a "City, State", or a
 *                            ZIP or postal code
 *   whereIs(lat, lon)        Local Weather: the name of the place the phone
 *                            is in. Open-Meteo has no such question, so this
 *                            one goes to BigDataCloud's free reverse
 *                            geocoder, which is meant for exactly this --
 *                            a page asking about its own device
 *
 * Everything is asked for in Celsius and km/h and kept that way, as the
 * phone asked Yahoo for unit='c' whatever the card was showing. What comes
 * back is cut down by normalize() to what the card draws; that shape is the
 * forecast js/weather-store.js keeps.
 */

export const CREDIT_URL = 'https://open-meteo.com/';

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const SEARCH = 'https://geocoding-api.open-meteo.com/v1/search';
const REVERSE = 'https://api.bigdatacloud.net/data/reverse-geocode-client';

/* How long a question may take. The phone's own gave up, and said "Update
   failed"; how long it waited is not recorded. */
const TIMEOUT = 15000;

/* Hours of hourly forecast to keep: the card shows the next twelve, and a
   card left unrefreshed for a day still has some to show. */
const HOURS = 36;

async function ask(url) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT);
  try {
    const response = await fetch(url, { signal: stop.signal, credentials: 'omit', cache: 'no-store' });
    if (!response.ok) throw new Error(`${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

const number = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/* One city's answer, cut down to what the card draws. Times are seconds
   since 1970, as asked for; `offset` is how many seconds east of UTC the
   city keeps, which turns one into the city's own hour and day. Null if the
   answer is not a forecast. */
export function normalize(raw, at, stamp) {
  if (!raw || typeof raw !== 'object') return null;
  const { current, daily, hourly } = raw;
  const offset = number(raw.utc_offset_seconds);
  if (!current || !daily || !hourly || offset === null) return null;
  const temp = number(current.temperature_2m);
  const code = number(current.weather_code);
  if (temp === null || code === null) return null;

  const days = [];
  const dayCount = Array.isArray(daily.time) ? daily.time.length : 0;
  for (let i = 0; i < dayCount; i += 1) {
    const day = {
      t: number(daily.time[i]),
      code: number(daily.weather_code?.[i]),
      high: number(daily.temperature_2m_max?.[i]),
      low: number(daily.temperature_2m_min?.[i]),
      rise: number(daily.sunrise?.[i]),
      set: number(daily.sunset?.[i]),
      wind: number(daily.wind_speed_10m_max?.[i]) ?? 0,
    };
    if (day.t === null || day.high === null || day.low === null) continue;
    days.push(day);
  }

  const hours = [];
  const hourCount = Array.isArray(hourly.time) ? hourly.time.length : 0;
  for (let i = 0; i < hourCount; i += 1) {
    const hour = {
      t: number(hourly.time[i]),
      temp: number(hourly.temperature_2m?.[i]),
      code: number(hourly.weather_code?.[i]),
      day: hourly.is_day?.[i] !== 0,
      wind: number(hourly.wind_speed_10m?.[i]) ?? 0,
    };
    if (hour.t === null || hour.temp === null) continue;
    hours.push(hour);
  }
  if (!days.length) return null;

  return {
    at,
    stamp,
    zone: typeof raw.timezone === 'string' ? raw.timezone : null,
    offset,
    now: {
      t: number(current.time) ?? Math.round(at / 1000),
      temp,
      code,
      day: current.is_day !== 0,
      wind: number(current.wind_speed_10m) ?? 0,
    },
    days,
    hours,
  };
}

/* Every city's forecast, in one request: { id: forecast }. `stamp` is the
   phone's own clock as the answer came, which "Updated" is written from.
   Rejects if the network does not answer; a city the answer has nothing
   usable for is left out. */
export async function fetchForecasts(cities, stamp) {
  const asked = cities.filter((city) => Number.isFinite(city.lat) && Number.isFinite(city.lon));
  if (!asked.length) return {};
  const query = new URLSearchParams({
    latitude: asked.map((city) => city.lat.toFixed(4)).join(','),
    longitude: asked.map((city) => city.lon.toFixed(4)).join(','),
    current: 'temperature_2m,weather_code,is_day,wind_speed_10m',
    hourly: 'temperature_2m,weather_code,is_day,wind_speed_10m',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,wind_speed_10m_max',
    timezone: 'auto',
    timeformat: 'unixtime',
    forecast_days: '7',
    forecast_hours: String(HOURS),
  });
  const answer = await ask(`${FORECAST}?${query}`);
  /* One city comes back as itself, several as a list in the order asked. */
  const list = Array.isArray(answer) ? answer : [answer];
  const at = Date.now();
  const out = {};
  asked.forEach((city, i) => {
    const forecast = normalize(list[i], at, stamp);
    if (forecast) out[city.id] = forecast;
  });
  return out;
}

/* ------------------------------------------------------------------ search */

/* The states, as the phone's users typed them: "Portland, OR". */
const STATES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado',
  CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia',
  HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas',
  KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts',
  MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico',
  NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma',
  OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina',
  SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont',
  VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};
const ABBREVIATIONS = Object.fromEntries(Object.entries(STATES).map(([code, name]) => [name, code]));

/* A place Open-Meteo knows, as a city the list can keep. Its label is what
   the phone wrote in the list of matches: "Cupertino, CA" in the United
   States, "London, United Kingdom" anywhere else. */
export function placeToCity(place) {
  if (!place || typeof place.name !== 'string') return null;
  const lat = number(place.latitude);
  const lon = number(place.longitude);
  if (lat === null || lon === null) return null;
  const american = place.country_code === 'US';
  const state = american && place.admin1 ? ABBREVIATIONS[place.admin1] || place.admin1 : null;
  const region = american ? state : place.country || place.admin1 || null;
  const city = { id: `om${place.id}`, name: place.name, lat, lon };
  if (typeof place.timezone === 'string') city.zone = place.timezone;
  if (region) city.region = region;
  return { ...city, label: region ? `${place.name}, ${region}` : place.name };
}

/* What follows the comma in "Portland, OR", as the names a match's state or
   country might go by. */
function qualifiers(rest) {
  const typed = rest.trim().toLowerCase();
  if (!typed) return [];
  const state = STATES[typed.toUpperCase()];
  return state ? [typed, state.toLowerCase()] : [typed];
}

/* Open-Meteo's gazetteer has parks, airports and racecourses in it beside
   the towns. The phone's list was of places people live -- GeoNames marks
   those PPL -- so where a search finds any, only those are kept. */
const isTown = (place) => typeof place.feature_code === 'string' && place.feature_code.startsWith('PPL');

async function find(name) {
  const query = new URLSearchParams({ name, count: '20', language: 'en', format: 'json' });
  const answer = await ask(`${SEARCH}?${query}`);
  const places = Array.isArray(answer?.results) ? answer.results : [];
  const towns = places.filter(isTown);
  return towns.length ? towns : places;
}

/* Add's search. Resolves with the matches, best first; none is an empty
   list, and only a network that does not answer rejects. */
export async function searchCities(text) {
  const typed = String(text || '').trim();
  if (typed.length < 2) return [];
  let places = await find(typed);
  const comma = typed.indexOf(',');
  if (comma > 0) {
    const wanted = qualifiers(typed.slice(comma + 1));
    /* The whole line may find nothing where the city alone does. */
    if (!places.length) places = await find(typed.slice(0, comma).trim());
    const fits = (place) => wanted.some((word) =>
      [place.admin1, place.country, place.country_code].some((part) =>
        typeof part === 'string' && part.toLowerCase().startsWith(word)));
    const matching = places.filter(fits);
    if (matching.length) places = matching;
  }
  const seen = new Set();
  return places.map(placeToCity).filter((city) => {
    if (!city || seen.has(city.label)) return false;
    seen.add(city.label);
    return true;
  });
}

/* ----------------------------------------------------------- Local Weather */

/* What a place is called, out of what the geocoder says of it. It names a
   `city` and, within or beside it, a `locality`. In Paris those are Paris
   and Les Halles, and the card should say Paris; in Cupertino they are San
   Jose and Cupertino, and it should say Cupertino. What tells the two
   apart is the geocoder's own list of what the place is inside: Cupertino
   is there at the same level as San Jose, a town in its own right, where
   Les Halles is four levels below Paris. A judgement, tried on six places.
   Null if it has no name for it. */
export function placeName(answer) {
  const text = (part) => (typeof part === 'string' && part.trim() ? part.trim() : null);
  const city = text(answer?.city);
  const locality = text(answer?.locality);
  const levels = new Map();
  const inside = answer?.localityInfo?.administrative;
  (Array.isArray(inside) ? inside : []).forEach((part) => {
    if (typeof part?.name === 'string' && !levels.has(part.name)) levels.set(part.name, part.adminLevel);
  });
  const peers = city && locality && levels.has(city) && levels.get(city) === levels.get(locality);
  return (peers ? locality : city) || locality || text(answer?.principalSubdivision);
}

/* The name of the place at these coordinates: { name, region }. Rejects if
   it cannot be had; the card then says "Unknown Location", Apple's own
   words for it, over a forecast that is still the right one. */
export async function whereIs(lat, lon) {
  const query = new URLSearchParams({
    latitude: lat.toFixed(4), longitude: lon.toFixed(4), localityLanguage: 'en',
  });
  const answer = await ask(`${REVERSE}?${query}`);
  const name = placeName(answer);
  if (!name) throw new Error('nowhere');
  return { name, region: typeof answer.countryName === 'string' ? answer.countryName : null };
}
