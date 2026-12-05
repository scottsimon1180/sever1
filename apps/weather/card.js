/* One city's card: the glass, what hangs over its head, and everything
 * written on it.
 *
 * There are two cards, as there were two phones. A 3.5" screen's is
 * 288x375pt: the city, the temperature, six days from today, and under the
 * city the word "hourly" -- a tap on the card slides the next twelve hours
 * out over the days, and another puts them away. A 4" screen's is 288x461pt:
 * the hours have a band of their own between the head and the days, always
 * there and pushed sideways under a finger, so the head has room for the
 * city's time and the day's high and low, and the days are five, from
 * tomorrow. Which one is drawn is weather.js's to say.
 *
 * Every number here is in iOS 6 points from the card's top left corner, and
 * was read off the two native captures (refrence/web screenshots/weather/,
 * an iPhone 4S and an iPhone 5 minutes apart) by laying Apple's own artwork
 * and the device's own faces over them; weather.css says of each size
 * whether it was measured or judged.
 *
 * Type is SVG text in a viewBox of points, as on the lock screen: a
 * baseline lands where it is told, whatever the platform's font metrics.
 */

import { place } from './conditions.js';
import { escapeHtml } from './taps.js';

const ART = 'images/weather/';

export const CARD_W = 288;
const ROW = 37;

/* The two cards. `rowsAt` is the rule over the first day's row; `buttons`
   the top of the two at the card's foot, and `updated` the baseline of the
   line between them -- 8 and 20.5pt under the 3.5" card's last rule, 10 and
   22.4pt under the 4" card's, whose foot is 4pt deeper. `band` is the 4"
   card's hours. */
const SHORT = {
  tall: false, h: 375, rowsAt: 118,
  city: { x: 15.75, y: 91.75 }, sub: { x: 16.5, y: 107.5 },
  buttons: 348, updated: 360.5,
};
const TALL = {
  tall: true, h: 461, rowsAt: 236,
  city: { x: 15, y: 100.25 }, sub: { x: 15, y: 125.4 },
  buttons: 431, updated: 443.4,
  band: { top: 135, h: 101 },
};

/* The temperature: its figures end 270.6pt across, on a baseline 98pt down,
   and its degree sign -- a mark of its own, half the size -- stands off the
   last figure's shoulder. The same on both cards. */
const TEMP = { x: 270.6, y: 98, degree: { x: 268.1, y: 74.9 } };
/* The 4" card's "H: 73  L: 63", ending 271.3pt across: two labels, the
   low's baseline a quarter of a point above the high's. */
const HIGH_LOW = { x: 271.3, y: 125.75, gap: 10, lift: -0.25 };
/* A day's row, from its rule: the name, the picture, the high and the low,
   each figure with a small degree sign at its shoulder. The low ends
   269.75pt across; the high ends 10.45pt short of where the low begins --
   231.5pt across beside a low of two figures, as on both captures, and
   further left beside "-11", as on iMore's of Montreal. */
const DAY = {
  name: { x: 16, y: 23.25 },
  icon: { x: 126, y: 1, w: 40, h: 36 },
  low: 269.75, gap: 10.45, y: 27.6, degree: 16.85,
};
/* The hourly band: an hour is 50pt wide, the first beginning 6pt in. */
const HOUR = { w: 50, inset: 6, label: 24.5, icon: { y: 30, w: 40, h: 36 }, temp: 85.5, degree: 77.85 };
/* The foot: "Updated" is centred 2pt left of the card's middle, its three
   parts half a point further apart than a space sets them. */
const FOOT = { x: 142, gap: 0.5, yahoo: { x: 12, w: 29, h: 17 }, info: { x: 260, w: 18, h: 18 } };

/* A figure's width in ems, for hanging a degree sign off a centred number:
   Helvetica Neue Light's figures are all one width, and its hyphen. */
const FIGURE = 0.556;
const HYPHEN = 0.37;
const advance = (text, size) =>
  [...text].reduce((sum, ch) => sum + (ch === '-' ? HYPHEN : FIGURE), 0) * size;

const px = (value) => `calc(${value} * var(--pt))`;
const box = (x, y, w, h) => `left:${px(x)};top:${px(y)};width:${px(w)};height:${px(h)}`;
const mini = (name) => `${ART}mini/${name}.png`;

export class Card {
  /* city: { id, name, local }.  tall: which card. Its two buttons are
     `info` and `yahoo`; whoever makes the card says what they do. */
  constructor(city, tall) {
    this.city = city;
    this.shape = tall ? TALL : SHORT;
    this.open = false;        // the 3.5" card's hourly list is out
    this.view = null;
    this.windTimer = 0;

    const { shape } = this;
    const el = document.createElement('article');
    el.className = `wx-card${tall ? ' wx-card--tall' : ''}`;
    el.style.height = px(shape.h);
    el.innerHTML =
      '<img class="wx-card__glass" alt="" draggable="false">' +
      `<img class="wx-card__glow" src="${ART}glow.png" alt="" draggable="false" hidden>` +
      (tall
        ? `<div class="wx-band" style="top:${px(shape.band.top)};height:${px(shape.band.h)}">` +
            '<div class="wx-band__strip"></div></div>'
        : `<div class="wx-drawer" style="top:${px(shape.rowsAt + ROW)};height:${px(ROW * 5)}">` +
            '<div class="wx-drawer__panel"><div class="wx-drawer__list"></div>' +
            '<div class="wx-drawer__foot"></div></div>' +
            '<div class="wx-drawer__overlap"></div></div>') +
      '<div class="wx-card__sky" aria-hidden="true"></div>' +
      `<svg class="wx-card__type" viewBox="0 0 ${CARD_W} ${shape.h}"></svg>` +
      `<button class="wx-card__yahoo" type="button" aria-label="Weather data source" ` +
        `style="${box(FOOT.yahoo.x, shape.buttons, FOOT.yahoo.w, FOOT.yahoo.h)}"></button>` +
      `<button class="wx-card__info" type="button" aria-label="Cities and units" ` +
        `style="${box(FOOT.info.x, shape.buttons, FOOT.info.w, FOOT.info.h)}"></button>`;
    this.el = el;
    this.glass = el.querySelector('.wx-card__glass');
    this.glow = el.querySelector('.wx-card__glow');
    this.sky = el.querySelector('.wx-card__sky');
    this.type = el.querySelector('.wx-card__type');
    this.band = el.querySelector('.wx-band');
    this.strip = el.querySelector('.wx-band__strip');
    this.drawer = el.querySelector('.wx-drawer');
    this.list = el.querySelector('.wx-drawer__list');
    this.yahoo = el.querySelector('.wx-card__yahoo');
    this.info = el.querySelector('.wx-card__info');
    this.dress(true);
  }

  /* Day or night: the glass, and with it the colour the lows are written
     in. A card with nothing to show is the day's, as the iPod's own empty
     cards were at nine in the evening. */
  dress(day) {
    const name = `glass-${day ? 'day' : 'night'}${this.shape.tall ? '-tall' : ''}.png`;
    if (this.glassName !== name) {
      this.glassName = name;
      this.glass.src = ART + name;
    }
    this.el.classList.toggle('is-night', !day);
  }

  /* Draw the card.
       view    model.js's present(), or null with no forecast to show
       name    the city's, as written at the head
       sub     the line under it: the city's time, "hourly", "local weather"
       status  the foot: { bold, date, time } -- "Updated", a date, a time --
               or { bold } alone, or null for nothing */
  draw({ view, name, sub, status }) {
    const { shape } = this;
    this.view = view;
    this.dress(view ? view.day : true);
    this.el.classList.toggle('is-empty', !view);
    /* The glow lies over the day card's head once it has a forecast. */
    this.glow.hidden = !(view && view.day);
    if (!view && this.open) this.setOpen(false, false);

    const parts = [
      `<text class="wx-t wx-t--city" x="${shape.city.x}" y="${shape.city.y}">${escapeHtml(name)}</text>`,
    ];
    if (view) {
      if (sub) {
        parts.push(`<text class="wx-t wx-t--sub" x="${shape.sub.x}" y="${shape.sub.y}">${escapeHtml(sub)}</text>`);
      }
      parts.push(
        `<text class="wx-t wx-t--temp" x="${TEMP.x}" y="${TEMP.y}">${view.temp}</text>`,
        `<text class="wx-t wx-t--temp-degree" x="${TEMP.degree.x}" y="${TEMP.degree.y}">°</text>`);
      if (shape.tall) {
        parts.push(
          `<text class="wx-t wx-t--highlow" x="${HIGH_LOW.x}" y="${HIGH_LOW.y}">` +
            `<tspan class="wx-t--high">H: ${view.high}</tspan>` +
            `<tspan class="wx-t--low" dx="${HIGH_LOW.gap}" dy="${HIGH_LOW.lift}">L: ${view.low}</tspan></text>`);
      }
      view.rows.forEach((row, i) => parts.push(this.dayRow(row, shape.rowsAt + i * ROW)));
    }
    if (status) {
      const y = shape.updated;
      parts.push(
        `<text class="wx-t wx-t--updated" x="${FOOT.x}" y="${y}" xml:space="preserve">` +
          `<tspan class="wx-t--bold">${escapeHtml(status.bold)}</tspan>` +
          (status.date ? `<tspan dx="${FOOT.gap}"> ${escapeHtml(status.date)} </tspan>` : '') +
          (status.time ? `<tspan class="wx-t--bold" dx="${FOOT.gap}">${escapeHtml(status.time)}</tspan>` : '') +
        '</text>');
    }
    this.type.innerHTML = parts.join('');
    this.fitCity();

    this.hang(view);
    if (shape.tall) this.drawBand(view);
    else this.drawList(view);
  }

  dayRow(row, top) {
    const y = top + DAY.y;
    const high = DAY.low - advance(row.low, 25) - DAY.gap;
    return (
      `<g class="wx-day">` +
      `<text class="wx-t wx-t--day" x="${DAY.name.x}" y="${top + DAY.name.y}">${row.name}</text>` +
      (row.icon
        ? `<image href="${mini(row.icon)}" x="${DAY.icon.x}" y="${top + DAY.icon.y}" ` +
          `width="${DAY.icon.w}" height="${DAY.icon.h}"/>`
        : '') +
      `<text class="wx-t wx-t--figure" x="${high}" y="${y}">${row.high}</text>` +
      `<text class="wx-t wx-t--degree" x="${high + 0.25}" y="${top + DAY.degree}">°</text>` +
      `<text class="wx-t wx-t--figure wx-t--cool" x="${DAY.low}" y="${y}">${row.low}</text>` +
      `<text class="wx-t wx-t--degree wx-t--cool" x="${DAY.low}" y="${top + DAY.degree}">°</text>` +
      '</g>');
  }

  /* A name too long for the room the temperature leaves ends in an
     ellipsis, as a label did. How much room that is, is a judgement: 8pt
     short of the figures. */
  fitCity() {
    const label = this.type.querySelector('.wx-t--city');
    const temp = this.type.querySelector('.wx-t--temp');
    if (!label || !label.getComputedTextLength) return;
    let room = CARD_W - 2 * this.shape.city.x;
    if (temp) {
      const digits = temp.textContent;
      room = TEMP.x - advance(digits, 67) - 8 - this.shape.city.x;
    }
    const full = label.textContent;
    let text = full;
    let guard = full.length;
    while (label.getComputedTextLength() > room && text.length > 1 && guard > 0) {
      guard -= 1;
      text = text.slice(0, -1).trimEnd();
      label.textContent = `${text}…`;
    }
  }

  /* What hangs over the head of the card: the condition's big picture, or
     two, the second over the first. */
  hang(view) {
    const names = view ? view.big : [];
    const key = names.join('+') + (names.includes('moon') ? `@${view.moon}` : '');
    /* The same sky as last time is left hanging: the wind is not begun
       again every time the minute turns. */
    if (this.skyKey === key) return;
    this.skyKey = key;
    window.clearInterval(this.windTimer);
    this.windTimer = 0;
    this.sky.replaceChildren();
    names.forEach((name) => {
      const at = place(name, this.shape.tall);
      if (name === 'wind') {
        this.sky.appendChild(this.wind(at));
        return;
      }
      const image = document.createElement('img');
      image.className = 'wx-sky__art';
      image.alt = '';
      image.draggable = false;
      image.src = name === 'moon' ? `${ART}moon/${view.moon}.png` : `${ART}big/${name}.png`;
      image.style.cssText = box(at.left, at.top, at.width, at.height);
      this.sky.appendChild(image);
    });
  }

  /* Wind is sixty frames, 320x80pt, the one picture that moves. It is as
     wide as the screen, so it is centred on the card, not hung by the
     table's offset. Thirty frames a second is a judgement. */
  wind(at) {
    const canvas = document.createElement('canvas');
    canvas.className = 'wx-sky__art';
    canvas.width = 640;
    canvas.height = 160;
    canvas.style.cssText = box((CARD_W - at.width) / 2, at.top, at.width, at.height);
    const pen = canvas.getContext('2d');
    const frames = Array.from({ length: 60 }, (_, i) => {
      const image = new Image();
      image.src = `${ART}wind/${String(i).padStart(3, '0')}.png`;
      return image;
    });
    let frame = 0;
    const tick = () => {
      if (!canvas.isConnected) { window.clearInterval(this.windTimer); return; }
      if (this.still || document.hidden) return;
      const image = frames[frame];
      /* A frame still on its way is waited for, the one before it standing
         meanwhile, so the first gusts are not a few frames out of sixty;
         one that will never come is passed over. */
      if (!image.complete) return;
      if (image.naturalWidth) {
        pen.clearRect(0, 0, 640, 160);
        pen.drawImage(image, 0, 0);
      }
      frame = (frame + 1) % frames.length;
    };
    this.windTimer = window.setInterval(tick, 1000 / 30);
    return canvas;
  }

  /* The 4" card's band: twelve hours side by side, each its hour, its
     picture and its temperature. */
  drawBand(view) {
    const hours = view ? view.hours : [];
    const width = HOUR.inset * 2 + HOUR.w * hours.length;
    this.band.hidden = !hours.length;
    this.strip.style.width = px(width);
    this.strip.innerHTML =
      `<svg class="wx-band__type" viewBox="0 0 ${width} ${TALL.band.h}">` +
      hours.map((hour, i) => {
        const cx = HOUR.inset + HOUR.w * i + HOUR.w / 2;
        return (
          `<text class="wx-t wx-t--hour" x="${cx + 0.25}" y="${HOUR.label}">${hour.label}</text>` +
          (hour.icon
            ? `<image href="${mini(hour.icon)}" x="${cx - HOUR.icon.w / 2}" y="${HOUR.icon.y}" ` +
              `width="${HOUR.icon.w}" height="${HOUR.icon.h}"/>`
            : '') +
          `<text class="wx-t wx-t--hour-temp" x="${cx}" y="${HOUR.temp}">${hour.temp}</text>` +
          `<text class="wx-t wx-t--degree" x="${cx + advance(hour.temp, 22) / 2 + 0.4}" y="${HOUR.degree}">°</text>`);
      }).join('') +
      '</svg>';
  }

  /* The 3.5" card's list: the same twelve hours down the page, a row each,
     under the row today keeps. */
  drawList(view) {
    const hours = view ? view.hours : [];
    const height = ROW * hours.length;
    this.list.innerHTML =
      `<svg class="wx-drawer__type" viewBox="0 0 ${CARD_W} ${height}" ` +
        `style="height:${px(height)}">` +
      hours.map((hour, i) => {
        const top = i * ROW;
        return (
          /* line@2x, 2pt: the dark and the light of a rule, between two hours. */
          (i ? `<image href="${ART}rule.png" x="0" y="${top - 1}" width="${CARD_W}" height="2" preserveAspectRatio="none"/>` : '') +
          `<text class="wx-t wx-t--day wx-t--dim" x="${DAY.name.x}" y="${top + DAY.name.y}">${hour.label}</text>` +
          (hour.icon
            ? `<image href="${mini(hour.icon)}" x="${DAY.icon.x}" y="${top + DAY.icon.y}" ` +
              `width="${DAY.icon.w}" height="${DAY.icon.h}"/>`
            : '') +
          `<text class="wx-t wx-t--figure" x="${DAY.low}" y="${top + DAY.y}">${hour.temp}</text>` +
          `<text class="wx-t wx-t--degree" x="${DAY.low}" y="${top + DAY.degree}">°</text>`);
      }).join('') +
      '</svg>';
  }

  /* The 3.5" card: is there an hourly list to open? */
  get canOpen() {
    return !this.shape.tall && Boolean(this.view) && this.view.hours.length > 0;
  }

  /* Slide the hourly list out over the days, or back under today's row. */
  setOpen(open, animate = true) {
    if (this.shape.tall || this.open === open) return;
    this.open = open;
    this.el.classList.toggle('is-instant', !animate);
    this.el.classList.toggle('is-open', open);
    if (!open) this.list.scrollTop = 0;
    if (!animate) {
      void this.el.offsetWidth;
      this.el.classList.remove('is-instant');
    }
  }

  /* In the background, or on a page that is not showing: the wind stops. */
  rest(still) {
    this.still = still;
  }

  destroy() {
    window.clearInterval(this.windTimer);
    this.el.remove();
  }
}
