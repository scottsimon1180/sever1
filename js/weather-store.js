/* What Weather keeps: its cities, the unit, Local Weather, and the forecast
 * each city last had.
 *
 * A shared service, like the notes and the clock's data, because two things
 * read it and neither may import the other: the app (apps/weather/), which
 * shows and changes it, and SpringBoard, whose Weather icon reads 73 in
 * Fahrenheit and 23 in Celsius (js/icon-view.js) -- iOS 6's did the same,
 * and nothing more: it never showed the weather.
 *
 * It is data, not a setting: on an iPhone Reset All Settings left Weather's
 * cities alone. So it is kept under `ios6data.weather`, which that reset
 * (js/storage.js, every `ios6.` key) does not touch. Storage can be missing
 * or full; every access is guarded.
 *
 * A forecast is kept as it was fetched, in Celsius, the way the phone kept
 * Yahoo's (it asked for unit='c' whatever the card showed): the card is
 * drawn from the last one at once, and stands as it was when the network
 * does not answer. What a forecast holds is apps/weather/service.js's to
 * say; here it is an object with a number `at`, when it was fetched.
 *
 * The forecasts are much the largest part and change least often, so they
 * have a key of their own, `ios6data.weather.forecasts`: turning to another
 * card, which is kept each time, writes a few hundred bytes and not every
 * city's weather with them.
 */

const KEY = 'ios6data.weather';
const FORECASTS_KEY = 'ios6data.weather.forecasts';

/* What a new phone in the United States showed: DefaultCities.plist's two,
   under Yahoo's own location IDs. */
const DEFAULT_CITIES = [
  { id: 'USCA0273', name: 'Cupertino', lat: 37.323, lon: -122.0322, zone: 'America/Los_Angeles' },
  { id: 'USNY0996', name: 'New York', lat: 40.7143, lon: -74.006, zone: 'America/New_York' },
];

/* "Cannot add city, WeatherApp already contains the maximum allowed number
   of cities" -- the framework's own words; and the app's, to the owner: "To
   add a new city, remove one first." The number is not in the strings.
   Twenty is what the phone held. */
export const MAX_CITIES = 20;

/* Local Weather's page is not one of the cities: it is kept apart, under
   this id, and stands first when it is on. */
export const LOCAL_ID = 'local';

const state = {
  cities: DEFAULT_CITIES.map((city) => ({ ...city })),
  celsius: false,
  local: false,        // Local Weather is switched on
  localCity: null,     // where the phone last found itself: { name, lat, lon, zone }
  active: 0,           // the page that was showing
  forecasts: {},       // a city's id -> its last forecast
};
const listeners = new Set();
let loaded = false;

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

function cleanCity(city) {
  if (!city || typeof city !== 'object') return null;
  const { id, name, lat, lon, zone, region } = city;
  if (typeof id !== 'string' || !id || id === LOCAL_ID) return null;
  if (typeof name !== 'string' || !name.trim()) return null;
  if (!isNumber(lat) || !isNumber(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const clean = { id, name: name.trim().slice(0, 80), lat, lon };
  if (typeof zone === 'string' && zone) clean.zone = zone;
  if (typeof region === 'string' && region) clean.region = region.slice(0, 80);
  return clean;
}

function load() {
  if (loaded) return;
  loaded = true;
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    stored = null;
  }
  if (!stored || typeof stored !== 'object') stored = {};

  if (Array.isArray(stored.cities)) {
    const seen = new Set();
    state.cities = stored.cities.map(cleanCity).filter((city) => {
      if (!city || seen.has(city.id)) return false;
      seen.add(city.id);
      return true;
    }).slice(0, MAX_CITIES);
  }
  if (typeof stored.celsius === 'boolean') state.celsius = stored.celsius;
  if (typeof stored.local === 'boolean') state.local = stored.local;
  const here = cleanCity({ ...stored.localCity, id: 'here' });
  if (here) state.localCity = { ...here, id: LOCAL_ID };
  if (Number.isInteger(stored.active) && stored.active >= 0) state.active = stored.active;

  /* The forecasts, from their own key -- or from the one key everything was
     once kept under, which is then written again without them. */
  let forecasts = null;
  try {
    forecasts = JSON.parse(localStorage.getItem(FORECASTS_KEY) || 'null');
  } catch {
    forecasts = null;
  }
  const moved = !forecasts && Boolean(stored.forecasts);
  if (moved) forecasts = stored.forecasts;
  if (forecasts && typeof forecasts === 'object') {
    const known = new Set([LOCAL_ID, ...state.cities.map((city) => city.id)]);
    Object.entries(forecasts).forEach(([id, forecast]) => {
      if (known.has(id) && forecast && typeof forecast === 'object' && isNumber(forecast.at)) {
        state.forecasts[id] = forecast;
      }
    });
  }
  if (stored.forecasts) {
    if (moved) saveForecasts();
    save();
  }
}

function save() {
  try {
    const { forecasts, ...kept } = state;
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    /* Full, or not there: it lasts as long as the page does. */
  }
}

function saveForecasts() {
  try {
    if (Object.keys(state.forecasts).length) localStorage.setItem(FORECASTS_KEY, JSON.stringify(state.forecasts));
    else localStorage.removeItem(FORECASTS_KEY);
  } catch {
    /* The cards start empty next time, until the weather is in. */
  }
}

/* `what` is 'cities', 'unit', 'local', 'forecasts' or 'active'. A city
   taken off the list takes its forecast with it, so 'cities' and 'local'
   write both keys; 'unit' and 'active' touch no forecast, and 'forecasts'
   nothing else. */
function changed(what) {
  if (what !== 'forecasts') save();
  if (what !== 'unit' && what !== 'active') saveForecasts();
  listeners.forEach((fn) => fn(what));
}

/* Called with what changed. Returns the way to stop. */
export function onWeatherChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/* ------------------------------------------------------------------ cities */

export function cities() {
  load();
  return state.cities.map((city) => ({ ...city }));
}

export const cityListIsFull = () => {
  load();
  return state.cities.length >= MAX_CITIES;
};

/* False when the list is full, the city is on it already, or it is not one. */
export function addCity(city) {
  load();
  const clean = cleanCity(city);
  if (!clean || state.cities.length >= MAX_CITIES) return false;
  if (state.cities.some((known) => known.id === clean.id)) return false;
  state.cities.push(clean);
  changed('cities');
  return true;
}

export function removeCity(index) {
  load();
  if (index < 0 || index >= state.cities.length) return;
  const [gone] = state.cities.splice(index, 1);
  delete state.forecasts[gone.id];
  changed('cities');
}

export function moveCity(from, to) {
  load();
  const count = state.cities.length;
  if (from === to || from < 0 || to < 0 || from >= count || to >= count) return;
  const [city] = state.cities.splice(from, 1);
  state.cities.splice(to, 0, city);
  changed('cities');
}

/* -------------------------------------------------------------------- unit */

export function isCelsius() {
  load();
  return state.celsius;
}

export function setCelsius(on) {
  load();
  if (state.celsius === Boolean(on)) return;
  state.celsius = Boolean(on);
  changed('unit');
}

/* ----------------------------------------------------------- Local Weather */

export function localWeather() {
  load();
  return state.local;
}

export function setLocalWeather(on) {
  load();
  if (state.local === Boolean(on)) return;
  state.local = Boolean(on);
  changed('local');
}

/* Where the phone last found itself, or null before it ever has. */
export function localCity() {
  load();
  return state.localCity ? { ...state.localCity } : null;
}

export function setLocalCity(city) {
  load();
  const clean = city ? cleanCity({ ...city, id: 'here' }) : null;
  state.localCity = clean ? { ...clean, id: LOCAL_ID } : null;
  if (!clean) delete state.forecasts[LOCAL_ID];
  changed('local');
}

/* ------------------------------------------------------------------- pages */

/* The cards in the order they are paged through: Local Weather's first when
   it is on -- a card of its own even before the phone knows where it is --
   then the cities. */
export function pages() {
  load();
  const list = cities();
  if (!state.local) return list;
  const here = state.localCity ? { ...state.localCity } : { id: LOCAL_ID, name: '', lat: null, lon: null };
  return [{ ...here, local: true }, ...list];
}

export function activePage() {
  load();
  return state.active;
}

export function setActivePage(index) {
  load();
  if (!Number.isInteger(index) || index < 0 || index === state.active) return;
  state.active = index;
  changed('active');
}

/* --------------------------------------------------------------- forecasts */

export function forecast(id) {
  load();
  return state.forecasts[id] || null;
}

/* Several at once, as one update brings them: { id: forecast }. */
export function setForecasts(map) {
  load();
  const known = new Set([LOCAL_ID, ...state.cities.map((city) => city.id)]);
  let any = false;
  Object.entries(map || {}).forEach(([id, value]) => {
    if (!known.has(id) || !value || !isNumber(value.at)) return;
    state.forecasts[id] = value;
    any = true;
  });
  if (any) changed('forecasts');
}
