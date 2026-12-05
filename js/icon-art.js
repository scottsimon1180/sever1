/* Icon artwork.
 *
 * Every tile is drawn here as SVG on a 64x64 canvas. SpringBoard adds the
 * corner radius, the shine and the drop shadow on top (see css/icon.css), so
 * each drawing paints only its own surface, edge to edge.
 *
 * Artwork that reads the calendar takes a context object.
 */

const stop = ([offset, color, opacity]) =>
  `<stop offset="${offset}" stop-color="${color}"${opacity === undefined ? '' : ` stop-opacity="${opacity}"`}/>`;

const lg = (id, stops, x1 = 0, y1 = 0, x2 = 0, y2 = 1) =>
  `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map(stop).join('')}</linearGradient>`;

const rg = (id, stops, cx = 0.5, cy = 0.5, r = 0.62) =>
  `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stops.map(stop).join('')}</radialGradient>`;

const plate = (id) => `<rect width="64" height="64" fill="url(#${id})"/>`;

const repeat = (count, fn) => Array.from({ length: count }, (_, i) => fn(i)).join('');

const text = (x, y, body, size, color, weight = 700, extra = '') =>
  `<text x="${x}" y="${y}" text-anchor="middle" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}" ${extra}>${body}</text>`;

/* Brushed metal grain, used by Settings and FaceTime. */
const grain = (opacity) =>
  repeat(32, (i) => `<rect y="${i * 2}" width="64" height="1" fill="#fff" opacity="${opacity}"/>`);

/* Rays fanning out from the middle, used by the two store icons. */
const rays = (count, opacity) =>
  repeat(count, (i) => `<path d="M32 32 44 -34 20 -34z" fill="#fff" opacity="${opacity}" transform="rotate(${(360 / count) * i} 32 32)"/>`);

const gear = (cx, cy, r, teeth) =>
  `<g fill="#4e4e4e"><circle cx="${cx}" cy="${cy}" r="${r}"/>${repeat(
    teeth,
    (i) =>
      `<rect x="${cx - r * 0.17}" y="${cy - r - r * 0.3}" width="${r * 0.34}" height="${r * 0.42}" rx="${r * 0.08}" transform="rotate(${(360 / teeth) * i} ${cx} ${cy})"/>`
  )}</g>
<circle cx="${cx}" cy="${cy}" r="${r * 0.34}" fill="#c2c2c2"/>
<circle cx="${cx}" cy="${cy}" r="${r * 0.34}" fill="none" stroke="#2f2f2f" stroke-width="1"/>`;

const WEEKDAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

const ART = {
  phone: () => `<defs>${lg('ph-bg', [[0, '#9ae86f'], [0.06, '#6fd74a'], [0.5, '#37b62a'], [1, '#128a10']])}</defs>
${plate('ph-bg')}
<path fill="#fff" d="M20.6 12.8c-3.1 0-5.9 2.1-6.8 5.1-1 3.5.1 8.2 3.2 13.7 3.1 5.5 8.2 11.2 13.7 14.9 5.5 3.7 10.8 5.3 14.5 4.7 3.3-.5 5.7-2.7 6.5-5.7.5-1.9 0-3.3-1.5-4.3l-6.3-4.5c-1.5-1.1-3.1-.8-4.3.6l-2.7 3.1c-.6.7-1.4.8-2.2.3-2.1-1.3-4.5-3.3-6.6-5.6-2-2.3-3.7-4.7-4.5-6.8-.3-.8-.1-1.6.6-2.2l3.3-2.5c1.4-1.1 1.7-2.8.6-4.3l-4.5-6.1c-.7-1-1.6-1.4-3-1.4z"/>`,

  mail: () => `<defs>${lg('ml-bg', [[0, '#f2fbff'], [0.4, '#cfeafb'], [1, '#6cb7e6']])}</defs>
${plate('ml-bg')}
<rect x="6" y="18" width="52" height="29" rx="2.5" fill="#fff"/>
<path d="M6.6 19.2 32 37.4 57.4 19.2" fill="#f4f9fd" stroke="#c4d6e2" stroke-width="1.1" stroke-linejoin="round"/>
<path d="M7 45.8 24 31.6M57 45.8 40 31.6" stroke="#d9e6ee" stroke-width="1.1"/>
<rect x="6" y="18" width="52" height="29" rx="2.5" fill="none" stroke="#b9cdda" stroke-width="1"/>`,

  safari: () => `<defs>
${lg('sa-bg', [[0, '#6cc0f2'], [0.45, '#2380d6'], [1, '#0b46a0']])}
${rg('sa-face', [[0, '#fbfdff'], [0.7, '#dcebf7'], [1, '#b9d3e8']], 0.42, 0.36, 0.72)}
</defs>
${plate('sa-bg')}
<circle cx="32" cy="32" r="26" fill="#0b3d78" opacity="0.5"/>
<circle cx="32" cy="32" r="24.6" fill="url(#sa-face)"/>
<circle cx="32" cy="32" r="24.6" fill="none" stroke="#7ea9c9" stroke-width="1"/>
<g stroke="#5b7d99" stroke-linecap="round">
${repeat(12, (i) => `<line x1="32" y1="10.5" x2="32" y2="${i % 3 === 0 ? 15 : 13.5}" stroke-width="${i % 3 === 0 ? 1.8 : 1.2}" transform="rotate(${i * 30} 32 32)"/>`)}
</g>
<path d="M45.4 18.6 35.6 33.8 30.2 28.4z" fill="#e8483a"/>
<path d="M18.6 45.4 28.4 30.2 33.8 35.6z" fill="#fdfdfd" stroke="#c3d3de" stroke-width="0.6"/>
<circle cx="32" cy="32" r="1.8" fill="#6d8ba3"/>`,

  music: () => `<defs>${lg('mu-bg', [[0, '#ffd27a'], [0.35, '#ff9c34'], [1, '#ee3f1d']])}</defs>
${plate('mu-bg')}
<g fill="#fff">
<path d="M29.6 42.4V20.9l21.8-5v21.5h-3.8V21l-14.2 3.3v18.1z"/>
<ellipse cx="25.6" cy="43.6" rx="7.4" ry="5.8" transform="rotate(-16 25.6 43.6)"/>
<ellipse cx="43.6" cy="38.6" rx="7.4" ry="5.8" transform="rotate(-16 43.6 38.6)"/>
</g>`,

  messages: () => `<defs>${lg('me-bg', [[0, '#9ae86f'], [0.06, '#6fd74a'], [0.5, '#37b62a'], [1, '#128a10']])}</defs>
${plate('me-bg')}
<path fill="#fff" d="M32 12.5c-11.9 0-21.6 6.9-21.6 15.4 0 4.9 3.2 9.3 8.3 12.2-.7 3.6-2.6 7-5.3 9.4 5.3-.7 10-2.8 13.4-5.5 1.7.3 3.4.5 5.2.5 11.9 0 21.6-6.9 21.6-15.4S43.9 12.5 32 12.5z"/>`,

  calendar: (ctx = {}) => {
    const date = ctx.date || new Date();
    return `<defs>
${lg('ca-body', [[0, '#ffffff'], [0.55, '#fbfbfb'], [1, '#e6e6e6']])}
${lg('ca-head', [[0, '#f4786a'], [0.08, '#e8412f'], [0.5, '#d72415'], [1, '#a8130a']])}
</defs>
${plate('ca-body')}
<rect width="64" height="17.5" fill="url(#ca-head)"/>
<rect y="17.5" width="64" height="1" fill="#8e8e8e"/>
${text(32, 13, WEEKDAYS[date.getDay()], 9, '#fff', 700, 'textLength="52" lengthAdjust="spacingAndGlyphs"')}
${text(32, 50, String(date.getDate()), 33, '#2f2f2f', 400)}`;
  },

  photos: () => `<defs>
${lg('pt-sky', [[0, '#d7efff'], [0.45, '#9ad7f2'], [0.78, '#7fc4a0'], [1, '#4f8f52']])}
${rg('pt-petal', [[0, '#fff3b0'], [0.55, '#ffd23f'], [1, '#f2941b']], 0.5, 0.2, 0.9)}
${rg('pt-eye', [[0, '#6b451f'], [1, '#2f1c0a']], 0.42, 0.38, 0.7)}
</defs>
${plate('pt-sky')}
<path d="M30 34h4l2 30h-8z" fill="#3f7a34"/>
<g fill="url(#pt-petal)">
${repeat(16, (i) => `<ellipse cx="32" cy="16.5" rx="4" ry="10.5" transform="rotate(${i * 22.5} 32 30)"/>`)}
</g>
<circle cx="32" cy="30" r="8.6" fill="url(#pt-eye)"/>`,

  camera: () => `<defs>
${lg('cm-bg', [[0, '#a2a8ae'], [0.18, '#767c83'], [0.55, '#3f454b'], [1, '#1d2024']])}
${rg('cm-glass', [[0, '#8fe2ff'], [0.35, '#1f74ad'], [0.75, '#0a2438'], [1, '#050d16']], 0.36, 0.3, 0.85)}
</defs>
${plate('cm-bg')}
<circle cx="32" cy="33" r="22" fill="#101215"/>
<circle cx="32" cy="33" r="19.4" fill="#33383d"/>
<circle cx="32" cy="33" r="17" fill="#15181b"/>
<circle cx="32" cy="33" r="14.2" fill="url(#cm-glass)"/>
<ellipse cx="25.8" cy="26.4" rx="5.2" ry="3.4" fill="#fff" opacity="0.4" transform="rotate(-35 25.8 26.4)"/>
<circle cx="32" cy="33" r="14.2" fill="none" stroke="#000" stroke-width="1" opacity="0.5"/>`,

  videos: () => `<defs>${lg('vi-bg', [[0, '#eef8fd'], [0.4, '#bfe4f6'], [1, '#4fa6dc']])}</defs>
${plate('vi-bg')}
<g transform="rotate(-7 32 36)">
<rect x="9" y="26" width="46" height="25" rx="2.5" fill="#1b1b1d"/>
<rect x="9" y="15.5" width="46" height="10" rx="1.6" fill="#232326"/>
<g fill="#f2f2f2">
<path d="M12 15.5h7l-5.4 10H9v-6.4z"/>
<path d="M24 15.5h7l-5.4 10h-7z"/>
<path d="M36 15.5h7l-5.4 10h-7z"/>
<path d="M48 15.5h7v3.6l-3.8 6.4h-7z"/>
</g>
<rect x="9" y="25.2" width="46" height="1.4" fill="#000" opacity="0.5"/>
</g>`,

  maps: () => `<defs>
${lg('mp-bg', [[0, '#f7f1e2'], [1, '#e4d9c2']])}
${lg('mp-shield', [[0, '#f0f3f6'], [1, '#cdd6de']])}
</defs>
${plate('mp-bg')}
<path d="M0 0h64v11c-9 4-17-2-27 1s-17 6-27 2z" fill="#b7dcf2"/>
<path d="M0 46c11-5 18 4 30 1s20 5 34 0v17H0z" fill="#cde3b6"/>
<path d="M-3 41C12 36 15 22 31 19c15-3 24 6 37 2" fill="none" stroke="#ffffff" stroke-width="7" stroke-linecap="round"/>
<path d="M-3 41C12 36 15 22 31 19c15-3 24 6 37 2" fill="none" stroke="#f4c94b" stroke-width="2.6" stroke-linecap="round"/>
<g transform="translate(36 22)">
<path d="M0 3a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v9c0 4-7 7-10 8-3-1-10-4-10-8z" fill="url(#mp-shield)" stroke="#5d6b78" stroke-width="1"/>
<path d="M0 3a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v3H0z" fill="#d0342c"/>
<path d="M0 6h20v5H0z" fill="#2f5aa8"/>
${text(10, 10.6, '280', 5.6, '#fff', 700)}
</g>
<circle cx="17" cy="47" r="5.6" fill="#2f74d0" stroke="#fff" stroke-width="2"/>`,

  weather: () => `<defs>
${lg('wt-bg', [[0, '#9fdcf8'], [0.42, '#3f9fe0'], [1, '#0f5fae']])}
${rg('wt-sun', [[0, '#fffdf0'], [0.45, '#ffdc4a'], [0.85, '#ff9e21'], [1, '#ff8c10']], 0.42, 0.38, 0.62)}
</defs>
${plate('wt-bg')}
<circle cx="32" cy="26" r="17" fill="#fff" opacity="0.18"/>
<circle cx="32" cy="26" r="13" fill="url(#wt-sun)"/>
${text(32, 55, '73&#176;', 16, '#fff', 400)}`,

  passbook: () => `<defs>
${lg('pb-bg', [[0, '#4a4a4a'], [0.5, '#242424'], [1, '#0d0d0d']])}
${lg('pb-pocket', [[0, '#323232'], [0.5, '#1a1a1a'], [1, '#050505']])}
</defs>
${plate('pb-bg')}
<rect x="9" y="12" width="19" height="30" rx="2.5" fill="#f0c53c" transform="rotate(-9 18.5 27)"/>
<rect x="22" y="9" width="19" height="32" rx="2.5" fill="#7cbf46" transform="rotate(-2 31.5 25)"/>
<rect x="35" y="12" width="19" height="30" rx="2.5" fill="#3fa2e0" transform="rotate(8 44.5 27)"/>
<path d="M0 34h64v30H0z" fill="url(#pb-pocket)"/>
<path d="M0 34h64v1.4H0z" fill="#6a6a6a" opacity="0.7"/>
<path d="M0 36.5h64v0.8H0z" fill="#000" opacity="0.6"/>`,

  notes: () => `<defs>
${lg('nt-paper', [[0, '#fdf7bd'], [0.5, '#f8ec9c'], [1, '#eedc7c']])}
${lg('nt-hide', [[0, '#9a6a3c'], [0.5, '#7b4f28'], [1, '#553318']])}
</defs>
${plate('nt-paper')}
<g stroke="#c8bb72" stroke-width="1">
${repeat(8, (i) => `<line x1="0" y1="${25.5 + i * 5}" x2="64" y2="${25.5 + i * 5}"/>`)}
</g>
<rect width="64" height="17" fill="url(#nt-hide)"/>
<rect y="17" width="64" height="1.6" fill="#3c220e" opacity="0.5"/>
<g stroke="#e4c79a" stroke-width="1" stroke-dasharray="2.5 2.5" opacity="0.65">
<line x1="3" y1="4" x2="61" y2="4"/>
<line x1="3" y1="13" x2="61" y2="13"/>
</g>`,

  reminders: () => `<defs>
${lg('rm-bg', [[0, '#5a4433'], [0.5, '#39291c'], [1, '#1c130b']])}
${lg('rm-card', [[0, '#ffffff'], [1, '#e2e2de']])}
</defs>
${plate('rm-bg')}
<rect x="8" y="9" width="48" height="46" rx="2" fill="url(#rm-card)"/>
<line x1="20" y1="9" x2="20" y2="55" stroke="#e05a52" stroke-width="1.4"/>
<g fill="#b9b9b4">
<rect x="24" y="17" width="26" height="3.4" rx="1.7"/>
<rect x="24" y="30" width="26" height="3.4" rx="1.7"/>
<rect x="24" y="43" width="26" height="3.4" rx="1.7"/>
</g>
<g fill="none" stroke="#3b3b3b" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
<path d="m11.5 18.4 2.3 2.6 4-6"/>
<path d="m11.5 31.4 2.3 2.6 4-6"/>
<path d="m11.5 44.4 2.3 2.6 4-6"/>
</g>`,

  clock: () => `<defs>${lg('cl-bg', [[0, '#3a3a3a'], [0.5, '#141414'], [1, '#000000']])}</defs>
${plate('cl-bg')}
<circle cx="32" cy="32" r="26" fill="#fff"/>
<g stroke="#1a1a1a" stroke-linecap="round">
${repeat(12, (i) => `<line x1="32" y1="9.5" x2="32" y2="${i % 3 === 0 ? 14 : 12.5}" stroke-width="${i % 3 === 0 ? 2 : 1.2}" transform="rotate(${i * 30} 32 32)"/>`)}
</g>
<line x1="32" y1="32" x2="32" y2="19" stroke="#111" stroke-width="2.6" stroke-linecap="round" transform="rotate(305 32 32)"/>
<line x1="32" y1="32" x2="32" y2="14" stroke="#111" stroke-width="2.2" stroke-linecap="round" transform="rotate(55 32 32)"/>
<line x1="32" y1="36" x2="32" y2="13" stroke="#e03a2f" stroke-width="1.1" stroke-linecap="round" transform="rotate(200 32 32)"/>
<circle cx="32" cy="32" r="1.9" fill="#111"/>`,

  gamecenter: () => `<defs>
${lg('gc-a', [[0, '#f7a53c'], [1, '#e2701c']])}
${lg('gc-b', [[0, '#8fcf52'], [1, '#4f9b2c']])}
${lg('gc-c', [[0, '#62a8ec'], [1, '#2665bd']])}
${lg('gc-d', [[0, '#d8b271'], [1, '#a37c41']])}
</defs>
<rect width="64" height="64" fill="#1a1a1a"/>
<rect x="1" y="1" width="30" height="30" rx="3" fill="url(#gc-a)"/>
<rect x="33" y="1" width="30" height="30" rx="3" fill="url(#gc-b)"/>
<rect x="1" y="33" width="30" height="30" rx="3" fill="url(#gc-c)"/>
<rect x="33" y="33" width="30" height="30" rx="3" fill="url(#gc-d)"/>
<path d="M11.5 26.5c0-4.6 1.8-7.6 5.2-10.2l-.9-4.3 3.4 2.3 1.8-2.6 1 4.6c2.8 2.2 4.4 5.6 4.4 10.2z" fill="#fff"/>
<rect x="10" y="26" width="10.5" height="2.6" rx="1.3" fill="#fff"/>
<g fill="#fff" transform="rotate(-32 46 13)"><ellipse cx="46" cy="13" rx="6.6" ry="7.2"/><rect x="44.4" y="19.4" width="3.2" height="7" rx="1.6"/></g>
<g fill="#fff"><path d="M16 36.5c3.8 3.8 5.7 8.4 5.7 13.5H10.3c0-5.1 1.9-9.7 5.7-13.5z"/><path d="m9.6 47.6-3 7.4 4.3-2.4zm12.8 0 3 7.4-4.3-2.4z"/></g>
<circle cx="16" cy="45.5" r="2.1" fill="#2665bd"/>
<g fill="none" stroke="#fff" stroke-width="2.2"><circle cx="48" cy="48" r="9"/><circle cx="48" cy="48" r="4.4"/></g>
<circle cx="48" cy="48" r="1.6" fill="#fff"/>`,

  newsstand: () => `<defs>
${lg('ns-wood', [[0, '#b07f46'], [0.45, '#8a5c2e'], [1, '#5b3a1b']])}
${lg('ns-shelf', [[0, '#c69457'], [1, '#8a5c2e']])}
</defs>
${plate('ns-wood')}
<rect x="6" y="5" width="52" height="54" rx="1.5" fill="#241508"/>
<rect x="6" y="5" width="52" height="54" rx="1.5" fill="none" stroke="#4a2d14" stroke-width="1"/>
<g>
<rect x="4" y="25" width="56" height="5" rx="1" fill="url(#ns-shelf)"/>
<rect x="4" y="25" width="56" height="1.2" fill="#e0b478" opacity="0.7"/>
<rect x="4" y="45" width="56" height="5" rx="1" fill="url(#ns-shelf)"/>
<rect x="4" y="45" width="56" height="1.2" fill="#e0b478" opacity="0.7"/>
</g>
<rect x="6" y="5" width="52" height="8" fill="#000" opacity="0.28"/>`,

  itunes: () => `<defs>
${rg('it-bg', [[0, '#f5a9ff'], [0.35, '#d356e8'], [0.75, '#a028c8'], [1, '#6a139a']], 0.5, 0.42, 0.75)}
</defs>
${plate('it-bg')}
<g opacity="0.9">${rays(22, 0.09)}</g>
<circle cx="32" cy="32" r="17.5" fill="none" stroke="#fff" stroke-width="3.4"/>
<g fill="#fff">
<path d="M28 39.5V25.8l12-2.8v13.7h-2.4V26.2l-7.2 1.7v11.6z"/>
<ellipse cx="25.8" cy="40.2" rx="4.4" ry="3.5" transform="rotate(-16 25.8 40.2)"/>
<ellipse cx="37.8" cy="36.8" rx="4.4" ry="3.5" transform="rotate(-16 37.8 36.8)"/>
</g>`,

  appstore: () => `<defs>
${lg('as-bg', [[0, '#7fcdf7'], [0.4, '#2e93e4'], [1, '#0a56b8']])}
</defs>
${plate('as-bg')}
<g opacity="0.9">${rays(22, 0.1)}</g>
<circle cx="32" cy="32" r="17.5" fill="none" stroke="#fff" stroke-width="3.4"/>
<g stroke="#fff" stroke-width="3.2" stroke-linecap="round" fill="none">
<path d="M32 22.5 25 40"/>
<path d="M32 22.5 39 40"/>
<path d="M26.6 34.5h10.8"/>
</g>`,

  settings: () => `<defs>
${lg('st-bg', [[0, '#e8e8e8'], [0.42, '#c2c2c2'], [0.5, '#b2b2b2'], [1, '#8d8d8d']])}
</defs>
${plate('st-bg')}
<g opacity="0.16">${grain(0.35)}</g>
${gear(27, 37, 16, 9)}
${gear(46, 20, 9.5, 8)}`,

  contacts: () => `<defs>
${lg('ct-bg', [[0, '#fbf7ec'], [0.6, '#f1ead8'], [1, '#ddd2b8']])}
${lg('ct-tab', [[0, '#e8dcc0'], [1, '#c9b892']])}
</defs>
${plate('ct-bg')}
<rect x="50" width="14" height="64" fill="url(#ct-tab)"/>
<g fill="#9a8b6a">
${repeat(9, (i) => `<rect x="54" y="${6 + i * 6.4}" width="6" height="1.4" rx="0.7"/>`)}
</g>
<rect width="64" height="7" fill="#8d7c5c"/>
<g fill="#5f5240">${repeat(4, (i) => `<rect x="${8 + i * 12}" y="1" width="3" height="9" rx="1.5"/>`)}</g>
<g fill="#b3a68c">
<circle cx="27" cy="27" r="9"/>
<path d="M11 55c0-9.5 7.2-15 16-15s16 5.5 16 15z"/>
</g>`,

  calculator: () => `<defs>
${lg('cc-bg', [[0, '#3a3a3a'], [0.5, '#1c1c1c'], [1, '#080808']])}
${lg('cc-key', [[0, '#8a8a8a'], [0.5, '#6a6a6a'], [1, '#4c4c4c']])}
${lg('cc-op', [[0, '#ffbe5c'], [0.5, '#f79a22'], [1, '#d97708']])}
</defs>
${plate('cc-bg')}
<rect x="6" y="6" width="52" height="12" rx="2" fill="#2a2f27"/>
<rect x="6" y="6" width="52" height="12" rx="2" fill="none" stroke="#000" stroke-width="1"/>
${text(48, 16, '0', 9, '#b9d39a', 400)}
<g>
${repeat(12, (i) => {
  const col = i % 4;
  const row = Math.floor(i / 4);
  const fill = col === 3 ? 'url(#cc-op)' : 'url(#cc-key)';
  return `<rect x="${6 + col * 13.2}" y="${23 + row * 13.8}" width="11.4" height="11.8" rx="2" fill="${fill}"/>`;
})}
</g>`,

  compass: () => `<defs>
${rg('cp-bg', [[0, '#4a4a4a'], [0.55, '#1e1e1e'], [1, '#000000']], 0.5, 0.42, 0.7)}
${rg('cp-face', [[0, '#3c3c3c'], [1, '#101010']], 0.4, 0.35, 0.75)}
</defs>
${plate('cp-bg')}
<circle cx="32" cy="32" r="25" fill="#2a2a2a"/>
<circle cx="32" cy="32" r="23" fill="url(#cp-face)"/>
<g stroke="#cfcfcf" stroke-linecap="round" opacity="0.85">
${repeat(24, (i) => `<line x1="32" y1="11" x2="32" y2="${i % 6 === 0 ? 16 : 14}" stroke-width="${i % 6 === 0 ? 1.6 : 0.9}" transform="rotate(${i * 15} 32 32)"/>`)}
</g>
<path d="M32 15 38 36 32 32z" fill="#e0453a"/>
<path d="M32 15 26 36 32 32z" fill="#b8352c"/>
<path d="M32 49 26 28 32 32z" fill="#f0f0f0"/>
<path d="M32 49 38 28 32 32z" fill="#c9c9c9"/>
<circle cx="32" cy="32" r="2.2" fill="#e8e8e8"/>`,

  stocks: () => `<defs>
${lg('sk-bg', [[0, '#2e2e2e'], [0.5, '#121212'], [1, '#000000']])}
${lg('sk-fill', [[0, '#7fe05a', 0.55], [1, '#7fe05a', 0]])}
</defs>
${plate('sk-bg')}
<g stroke="#ffffff" stroke-width="0.6" opacity="0.13">
${repeat(5, (i) => `<line x1="0" y1="${12 + i * 10}" x2="64" y2="${12 + i * 10}"/>`)}
${repeat(5, (i) => `<line x1="${8 + i * 12}" y1="4" x2="${8 + i * 12}" y2="60"/>`)}
</g>
<path d="M6 48 18 40 26 44 38 26 48 32 58 14V60H6z" fill="url(#sk-fill)"/>
<path d="M6 48 18 40 26 44 38 26 48 32 58 14" fill="none" stroke="#6fdc46" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`,

  voicememos: () => `<defs>
${lg('vm-bg', [[0, '#8a9098'], [0.35, '#4e545b'], [1, '#1b1e22']])}
${lg('vm-metal', [[0, '#ffffff'], [0.35, '#d0d4d8'], [0.6, '#9aa0a6'], [1, '#e4e8ec']], 0, 0, 1, 0)}
</defs>
${plate('vm-bg')}
<rect x="25" y="10" width="14" height="27" rx="7" fill="url(#vm-metal)"/>
<g stroke="#8d9299" stroke-width="0.9" opacity="0.8">
${repeat(6, (i) => `<line x1="26" y1="${15 + i * 3.4}" x2="38" y2="${15 + i * 3.4}"/>`)}
</g>
<path d="M18 30v3a14 14 0 0 0 28 0v-3" fill="none" stroke="url(#vm-metal)" stroke-width="3.4" stroke-linecap="round"/>
<rect x="30" y="46" width="4" height="8" fill="url(#vm-metal)"/>
<rect x="21" y="53" width="22" height="4" rx="2" fill="url(#vm-metal)"/>`,

  facetime: () => `<defs>
${lg('ft-bg', [[0, '#f6f6f6'], [0.4, '#d4d4d4'], [0.55, '#c2c2c2'], [1, '#9c9c9c']])}
${rg('ft-lens', [[0, '#9fe8ff'], [0.45, '#2a7fb8'], [1, '#08202f']], 0.35, 0.3, 0.8)}
</defs>
${plate('ft-bg')}
<g opacity="0.2">${grain(0.4)}</g>
<rect x="10" y="21" width="30" height="22" rx="4.5" fill="#1c1e21"/>
<path d="M42 30.5 54 22.5v19l-12-8z" fill="#1c1e21"/>
<circle cx="21" cy="32" r="6.4" fill="#0d0f11"/>
<circle cx="21" cy="32" r="5" fill="url(#ft-lens)"/>
<circle cx="19" cy="30" r="1.6" fill="#fff" opacity="0.6"/>`,

  ibooks: () => `<defs>
${lg('ib-bg', [[0, '#ffc46b'], [0.4, '#f09227'], [1, '#c4560e']])}
</defs>
${plate('ib-bg')}
<path d="M32 20c-4-3-10-4.6-16-4.6v26C22 41.4 28 43 32 46z" fill="#fdfdfd"/>
<path d="M32 20c4-3 10-4.6 16-4.6v26c-6 0-12 1.6-16 4.6z" fill="#efefef"/>
<path d="M30.4 19.6h3.2V47h-3.2z" fill="#8a4a12"/>
<g stroke="#d8d8d8" stroke-width="0.8">
${repeat(4, (i) => `<line x1="20" y1="${24 + i * 4}" x2="29" y2="${25 + i * 4}"/>`)}
${repeat(4, (i) => `<line x1="35" y1="${25 + i * 4}" x2="44" y2="${24 + i * 4}"/>`)}
</g>`,

  podcasts: () => `<defs>
${rg('pc-bg', [[0, '#c98ff0'], [0.45, '#8a3fd0'], [1, '#42127a']], 0.5, 0.38, 0.78)}
</defs>
${plate('pc-bg')}
<rect x="27" y="13" width="10" height="22" rx="5" fill="#fff"/>
<path d="M21 30v2a11 11 0 0 0 22 0v-2" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
<rect x="30.4" y="43" width="3.2" height="7" fill="#fff"/>
<rect x="24" y="49" width="16" height="3.2" rx="1.6" fill="#fff"/>
<g fill="none" stroke="#fff" stroke-width="2" opacity="0.55" stroke-linecap="round">
<path d="M13 22a22 22 0 0 1 4-6"/>
<path d="M51 22a22 22 0 0 0-4-6"/>
</g>`,

  findfriends: () => `<defs>
${lg('ff-bg', [[0, '#a0723f'], [0.45, '#754c25'], [1, '#402511']])}
${rg('ff-face', [[0, '#fdf8ec'], [1, '#ddd0b4']], 0.4, 0.35, 0.8)}
</defs>
${plate('ff-bg')}
<rect x="3" y="3" width="58" height="58" rx="4" fill="none" stroke="#e8d3ac" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.65"/>
<circle cx="32" cy="32" r="21" fill="url(#ff-face)"/>
<g fill="none" stroke="#9aa89a" stroke-width="1">
<circle cx="32" cy="32" r="15"/>
<circle cx="32" cy="32" r="9"/>
</g>
<circle cx="32" cy="32" r="2.4" fill="#4a7f3c"/>
<circle cx="40" cy="24" r="3.4" fill="#5fae3f"/>
<circle cx="23" cy="38" r="3.4" fill="#5fae3f" opacity="0.8"/>`,

  findiphone: () => `<defs>
${rg('fi-bg', [[0, '#2f6b3f'], [0.5, '#123a20'], [1, '#04120a']], 0.5, 0.45, 0.75)}
</defs>
${plate('fi-bg')}
<g fill="none" stroke="#66dd7a" stroke-width="1.1" opacity="0.65">
<circle cx="32" cy="32" r="26"/>
<circle cx="32" cy="32" r="18"/>
<circle cx="32" cy="32" r="10"/>
</g>
<path d="M32 32 56 20a26 26 0 0 1 0 24z" fill="#66dd7a" opacity="0.22"/>
<rect x="24" y="19" width="16" height="26" rx="3" fill="#e9f5ea" stroke="#9fbfa4" stroke-width="1"/>
<rect x="26" y="23" width="12" height="16" fill="#4a6f52"/>
<circle cx="32" cy="42" r="1.6" fill="#8fae95"/>`,

  /* The simulator's own Power Off: the red of TelephonyUI's power-off knob,
     sampled, with the power symbol in white. A stand-in until it has
     artwork of its own. */
  poweroff: () => `<defs>
${lg('po-bg', [[0, '#f98383'], [0.47, '#c41e18'], [0.5, '#b40901'], [1, '#e8402f']])}
</defs>
${plate('po-bg')}
<g fill="none" stroke-linecap="round" stroke-width="5.5">
<g stroke="#6e0703" opacity="0.45" transform="translate(0 1.5)">
<path d="M20.5 25.4A15 15 0 1 0 43.5 25.4"/>
<path d="M32 15V33"/>
</g>
<g stroke="#fff">
<path d="M20.5 25.4A15 15 0 1 0 43.5 25.4"/>
<path d="M32 15V33"/>
</g>
</g>`,

  /* The simulator's own Lock, Power Off's twin: the same glass plate turned
     blue, and a padlock in the same white line -- the shackle Power Off's
     5.5 stroke, the glyph the same height on the tile. */
  lock: () => {
    const padlock = (ink) => `<path d="M23 31V23.5A9 9 0 0 1 41 23.5V31" fill="none" stroke="${ink}" stroke-width="5.5" stroke-linecap="round"/>
<rect x="16.5" y="29.5" width="31" height="23" rx="4.5" fill="${ink}"/>`;
    return `<defs>
${lg('lk-bg', [[0, '#8fbdfb'], [0.47, '#1c5fcf'], [0.5, '#0747b8'], [1, '#3586ee']])}
</defs>
${plate('lk-bg')}
<g opacity="0.45" transform="translate(0 1.5)">${padlock('#032a6e')}</g>
${padlock('#fff')}
<path d="M32 36.2a3.3 3.3 0 0 1 1.9 6l1 4.6h-5.8l1-4.6a3.3 3.3 0 0 1 1.9-6z" fill="#0d4bb5"/>`;
  },

  /* The simulator's own Refresh, the third of the set: the plate in green,
     and Safari's reload arrow in the same white line -- once round the
     circle Power Off's symbol is drawn on, to an arrowhead at the top. */
  refresh: () => {
    const arrow = (ink) => `<path d="M45.45 32.82A13.5 13.5 0 1 1 35.49 20.96" fill="none" stroke="${ink}" stroke-width="5.5" stroke-linecap="round"/>
<path d="M42.25 22.77 36.44 13.46 32.56 27.95z" fill="${ink}" stroke="${ink}" stroke-width="1.5" stroke-linejoin="round"/>`;
    return `<defs>
${lg('rf-bg', [[0, '#9be695'], [0.47, '#21a42f'], [0.5, '#0b8d1c'], [1, '#3cc74a']])}
</defs>
${plate('rf-bg')}
<g opacity="0.45" transform="translate(0 1.5)">${arrow('#064d10')}</g>
${arrow('#fff')}`;
  },
};

const FALLBACK = () => `<defs>${lg('fb-bg', [[0, '#c8c8c8'], [1, '#7a7a7a']])}</defs>${plate('fb-bg')}`;

export function iconArt(id, ctx = {}) {
  const draw = ART[id] || FALLBACK;
  return `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">${draw(ctx)}</svg>`;
}

export { ART };
