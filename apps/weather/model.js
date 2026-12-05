/* What a card says, worked out from a forecast. No DOM.
 *
 * A forecast (service.js's normalize()) is kept as it was fetched, in
 * Celsius, with every time a real instant. What the card shows of it depends
 * on when it is looked at -- which day is today, which hours are still to
 * come, whether the sun is up -- and on the unit, so it is worked out each
 * time the card is drawn, here.
 *
 * Two clocks are in play and they are not mixed. Which hours are ahead and
 * whether it is day are matters of fact: they are reckoned from the real
 * time, as Yahoo's server reckoned them for the phone. The time written
 * under a city's name, and "Updated", are the phone's own clock
 * (js/clock.js), which the owner may have set to anything.
 */

import { bigIcons, moonPicture, smallIcon, yahooCode } from './conditions.js';

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/* How many hours the phone asked Yahoo for, and showed. */
export const HOURS_SHOWN = 12;

/* A temperature kept in Celsius, as the card writes it: a whole number,
   with a plain hyphen below zero, as on the captures. */
export function degrees(celsius, inCelsius) {
  const value = Math.round(inCelsius ? celsius : (celsius * 9) / 5 + 32);
  return String(value === 0 ? 0 : value);
}

/* "4PM", "12AM": the hourly band's labels, as the captures have them. On a
   24-hour clock, "16:00" -- a judgement; no capture of one was found. */
export function hourLabel(hour, h24) {
  if (h24) return `${hour}:00`;
  return `${hour % 12 || 12}${hour < 12 ? 'AM' : 'PM'}`;
}

/* "3:54 pm": the time under a city's name on the 4" card, which the phone
   wrote in small letters. `wall` is a Date whose local fields are the
   city's wall clock (js/clock.js's nowIn()). */
export function clockLabel(wall, h24) {
  const minutes = String(wall.getMinutes()).padStart(2, '0');
  const hours = wall.getHours();
  if (h24) return `${hours}:${minutes}`;
  return `${hours % 12 || 12}:${minutes} ${hours < 12 ? 'am' : 'pm'}`;
}

/* "9/21/12" and "3:51 PM": the two halves of "Updated", the first in the
   regular weight and the second in bold. `wall` as above, the phone's own
   time when the forecast came. */
export function updatedParts(wall, h24) {
  const minutes = String(wall.getMinutes()).padStart(2, '0');
  const hours = wall.getHours();
  return {
    date: `${wall.getMonth() + 1}/${wall.getDate()}/${String(wall.getFullYear() % 100).padStart(2, '0')}`,
    time: h24 ? `${hours}:${minutes}` : `${hours % 12 || 12}:${minutes} ${hours < 12 ? 'AM' : 'PM'}`,
  };
}

/* The city's own calendar and clock at the real instant `t` (seconds), as a
   Date to be read by its UTC fields. */
const cityTime = (t, offset) => new Date((t + offset) * 1000);

/* What a card shows of `forecast` at the real time `at` (ms).
 *
 *   tall     the 4" card: today's high and low stand in its head and its
 *            five rows begin tomorrow. The 3.5" card has six rows, and
 *            today is the first of them.
 *   celsius  the unit
 *   h24      the phone's clock keeps 24 hours
 *
 * Returns null if the forecast has run out: no day in it is today any more.
 * And if it is not a forecast at all: it was kept in storage, perhaps by
 * another version of this, and a card with nothing on it is better than an
 * app that will not open.
 */
export function present(forecast, { at, tall, celsius, h24 }) {
  if (!forecast || !Array.isArray(forecast.days) || !forecast.days.length) return null;
  if (!forecast.now || typeof forecast.now !== 'object') return null;
  if (forecast.days.some((day) => !day || typeof day !== 'object')) return null;
  const now = at / 1000;
  const { offset, days, hours } = forecast;

  /* Today is the last day that has begun. */
  let today = -1;
  days.forEach((day, i) => { if (day.t <= now) today = i; });
  if (today < 0) today = 0;
  const first = days[today];
  /* A day is a day long: past the end of the last one, it is all in the past. */
  if (today === days.length - 1 && now > first.t + 36 * 3600) return null;

  const sunUp = first.rise !== null && first.set !== null
    ? now >= first.rise && now < first.set
    : forecast.now.day;
  const code = yahooCode(forecast.now.code, sunUp, forecast.now.wind);

  const ahead = (Array.isArray(hours) ? hours : []).filter((hour) => hour && hour.t > now).slice(0, HOURS_SHOWN);

  const from = today + (tall ? 1 : 0);
  const rows = days.slice(from, from + (tall ? 5 : 6)).map((day) => ({
    /* Noon, so a day the clocks change on is still named for itself. */
    name: WEEKDAYS[cityTime(day.t + 12 * 3600, offset).getUTCDay()],
    /* A day's row wears the day's picture, whatever the hour is now. */
    icon: smallIcon(yahooCode(day.code, true)),
    high: degrees(day.high, celsius),
    low: degrees(day.low, celsius),
  }));

  return {
    day: sunUp,
    code,
    big: bigIcons(code),
    moon: moonPicture(new Date(at)),
    temp: degrees(forecast.now.temp, celsius),
    high: degrees(first.high, celsius),
    low: degrees(first.low, celsius),
    hours: ahead.map((hour) => ({
      label: hourLabel(cityTime(hour.t, offset).getUTCHours(), h24),
      icon: smallIcon(yahooCode(hour.code, hour.day, hour.wind)),
      temp: degrees(hour.temp, celsius),
    })),
    rows,
  };
}
