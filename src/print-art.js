// Line art for the printed sheets, as SVG markup. All of it is fixed text from this file. Colors come
// from CSS (currentColor and the --art-* variables), so each design also works in black and white.
const points = (count, outer, inner, cx = 0, cy = 0, turn = -90) => Array.from({ length: count * 2 }, (_, i) => {
  const angle = (turn + (i * 180) / count) * Math.PI / 180;
  const r = i % 2 ? inner : outer;
  return `${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`;
}).join(' ');
const star = (cx, cy, r, attrs = '') => `<polygon points="${points(5, r, r * 0.42, cx, cy)}" ${attrs}/>`;
const eightStar = (cx, cy, r, attrs = '') => `<polygon points="${points(8, r, r * 0.765, cx, cy)}" ${attrs}/>`;
const svg = (name, box, body, attrs = '') => `<svg class="art ${name}" viewBox="${box}" aria-hidden="true" ${attrs}>${body}</svg>`;
// Opens to the right, around (0, 0) with radius r
const crescent = (cx, cy, r, attrs = '') => `<path transform="translate(${cx} ${cy}) scale(${r / 50})" d="M14-48A50 50 0 1 0 48 14 40 40 0 1 1 14-48Z" ${attrs}/>`;

export const moon = svg('moon', '-56 -56 112 112', crescent(0, 0, 50) + star(21, -19, 15));

export const rosette = svg('rosette', '-50 -50 100 100',
  eightStar(0, 0, 47, 'fill="none" stroke="currentColor" stroke-width="2.5"')
  + eightStar(0, 0, 38, 'fill="currentColor"')
  + `<g fill="none" stroke="var(--paper)" stroke-width="2.5">${[0, 45, 90, 135].map(a => `<ellipse rx="26" ry="9" transform="rotate(${a})"/>`).join('')}</g>`
  + '<circle r="5" fill="var(--paper)"/>');

/** Interlaced eight-pointed stars, one under the other. */
export const starColumn = id => svg('star-column', '0 0 40 1000',
  `<defs><pattern id="${id}" width="40" height="50" patternUnits="userSpaceOnUse"><g fill="none" stroke="currentColor" stroke-width="2">`
  + '<rect x="6" y="11" width="28" height="28"/><rect x="6" y="11" width="28" height="28" transform="rotate(45 20 25)"/>'
  + '<path d="M20 0v5.2M20 44.8V50"/></g></pattern></defs>'
  + `<rect width="40" height="1000" fill="url(#${id})"/>`, 'preserveAspectRatio="xMidYMin slice"');

const minaret = (x, h) => `M${x - 7} 200V${200 - h}h-3v-6h3v-${26}q0-12 7-20 7 8 7 20v26h3v6h-3V200Z M${x - 1} ${200 - h - 52}v-16h2v16Z`;
const dome = (x, w, base, h) => `M${x - w / 2} 200V${200 - base}h${w}V200Z M${x - w / 2 + 3} ${200 - base}C${x - w * 0.62} ${200 - base - h * 0.55} ${x - w * 0.12} ${200 - base - h * 0.7} ${x} ${200 - base - h} ${x + w * 0.12} ${200 - base - h * 0.7} ${x + w * 0.62} ${200 - base - h * 0.55} ${x + w / 2 - 3} ${200 - base}Z M${x - 1} ${200 - base - h + 2}v-14h2v14Z`;
// Tall at the sides, low in the middle where the title is
const SKYLINE = [
  'M0 200V186H800V200Z', minaret(22, 66), dome(72, 66, 26, 34), minaret(122, 50), dome(168, 46, 20, 26), dome(226, 46, 18, 20), dome(282, 50, 20, 22),
  dome(340, 44, 16, 18), dome(400, 72, 20, 30), dome(460, 44, 16, 18), dome(518, 50, 20, 22), dome(574, 46, 18, 20), dome(632, 46, 20, 26), minaret(678, 40), dome(728, 66, 24, 30), minaret(780, 62),
].join('');
const lantern = (x, drop, size) => `<g transform="translate(${x} 0)"><path d="M0 0V${drop}" stroke="var(--art-line)" stroke-width="1.5"/><g transform="translate(0 ${drop}) scale(${size})">`
  + '<path d="M-9 12Q0-6 9 12Z M-12 12h24v5h-24Z M-8 46h16l4 7h-24Z" fill="var(--art-strong)"/>'
  + '<path d="M-11 17h22l-4 29h-14Z" fill="var(--art-glow)" stroke="var(--art-strong)" stroke-width="2"/>'
  + '<path d="M0 17v29M-9.5 28h19" stroke="var(--art-strong)" stroke-width="1.5" fill="none"/></g></g>';

export const nightSky = svg('night-sky', '0 0 800 200',
  `<rect width="800" height="200" fill="var(--art-sky)"/><path d="${SKYLINE}" fill="var(--art-skyline)"/>`
  + crescent(96, 62, 34, 'fill="var(--art-strong)"')
  + [[176, 34, 6], [214, 78, 4], [30, 118, 4], [586, 40, 4], [618, 104, 4], [252, 26, 3], [776, 112, 4], [160, 112, 3]].map(([x, y, r]) => star(x, y, r, 'fill="var(--art-strong)"')).join('')
  + lantern(660, 22, 1.05) + lantern(706, 48, 1.3) + lantern(752, 14, 0.95), 'preserveAspectRatio="xMidYMax slice"');

const ARCH = 'M150 200V112C150 66 290 62 400 10 510 62 650 66 650 112V200';
export const arch = svg('arch-shape', '0 0 800 200',
  '<defs><pattern id="arch-stars" width="44" height="44" patternUnits="userSpaceOnUse"><g fill="none" stroke="var(--art-line)" stroke-width="1.4">'
  + `${eightStar(22, 22, 17)}<path d="M22 0V5M22 39V44M0 22H5M39 22H44M0 0 10 10M44 0 34 10M0 44 10 34M44 44 34 34"/></g></pattern></defs>`
  + `<path fill-rule="evenodd" d="M0 0H800V200H650V112C650 66 510 62 400 10 290 62 150 66 150 112V200H0Z" fill="var(--art-sky)"/>`
  + '<path fill-rule="evenodd" d="M0 0H800V200H650V112C650 66 510 62 400 10 290 62 150 66 150 112V200H0Z" fill="url(#arch-stars)"/>'
  + `<path d="${ARCH}" fill="none" stroke="var(--art-strong)" stroke-width="5"/>`
  + '<path d="M162 200V115C162 76 296 72 400 24 504 72 638 76 638 115V200" fill="none" stroke="var(--art-strong)" stroke-width="1.5"/>', 'preserveAspectRatio="none"');

/** Lattice of crossed squares and diamonds, for the sides and top of the page. */
export const lattice = id => svg(`lattice ${id}`, '0 0 1000 1400',
  `<defs><pattern id="${id}" width="36" height="36" patternUnits="userSpaceOnUse"><g fill="none" stroke="currentColor" stroke-width="1.8">`
  + '<path d="M18 2 34 18 18 34 2 18ZM8 8H28V28H8ZM0 0 8 8M36 0 28 8M0 36 8 28M36 36 28 28M18 2V34M2 18H34"/></g></pattern></defs>'
  + `<path fill-rule="evenodd" d="M0 0H1000V1400H0ZM36 36V1400H964V36Z" fill="url(#${id})"/>`, 'preserveAspectRatio="xMidYMin slice"');

// Hanging banner with stepped, scalloped corners
const BANNER = 'M0 0H480V90Q452 92 446 112 420 112 414 134 394 136 390 160H90Q86 136 66 134 60 112 34 112 28 92 0 90Z';
export const banner = svg('banner-shape', '0 0 480 160',
  `<path d="${BANNER}" fill="var(--art-sky)"/><path d="${BANNER.replace('M0 0H480V90', 'M480 0V90').replace('Z', 'V0')}" transform="translate(12 0) scale(.95 .96)" fill="none" stroke="var(--art-strong)" stroke-width="1.5"/>`, 'preserveAspectRatio="none"');
