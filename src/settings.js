// Settings carried in a page's address, so they can be shared, bookmarked or embedded without an
// account or a server. They follow the "#", which browsers do not send to the server; a query string
// is read too. No DOM access.
//   #key=msj_pk_...&widget=...&name=...&tz=America/Chicago&fajr=20,-2,3&isha=10,-2,3,20:00&week=Sunday
const version = new URL(import.meta.url).search;
const [{ formatTime, parseTime }, { DAILY_PRAYERS, DEFAULT_OFFSETS, ROUND_TO }, { DEFAULT_THRESHOLD }] = await Promise.all([
  import(`./timetable-utils.js${version}`),
  import(`./masjid-config.js${version}`),
  import(`./timetable-calc.js${version}`),
]);

export const PRAYERS = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
export const WEEK_STARTS = ['Sunday', 'Monday', 'Saturday'];
export const ROUNDINGS = [5, 10, 15, 30];
// Words a masjid may spell its own way, such as Zuhr or Sahur
export const WORDS = ['Ramadan', 'Suhoor', 'Fajr', 'Sunrise', 'Dhuhr', 'Jumuah', 'Asr', 'Maghrib', 'Iftar', 'Isha', 'Taraweeh', 'Eid prayer', 'Athan', 'Iqamah'];
// Details shown on printed sheets, with the most characters each may have
export const CONTACT = { address: 120, site: 80, phone: 40 };
const KEY = /^msj_pk_[\w-]{16,120}$/;
const WIDGET = /^[\w-]{6,64}$/;
const SEASON_DATE = /^(\d{4}-)?(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MAX_SEASONS = 20;

const clock = minutes => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export function isTimeZone(name) {
  try { return Boolean(name && new Intl.DateTimeFormat('en-US', { timeZone: name })); } catch { return false; }
}

/** What is wrong with a Masjidal website key, or null. */
export function keyProblem(key) {
  if (/^msj_sk_/.test(key)) return 'That is a server key, which must stay private. Use the website key, which starts with msj_pk_.';
  return KEY.test(key) ? null : 'The website key should start with msj_pk_.';
}

/** "20,-2,3" or "20,-2,3,18:30": offset, Early, Late and, for a fixed Iqamah, the time. */
function readPrayer(text, prayer) {
  const parts = text.split(',').map(s => s.trim());
  const last = parseTime(parts.at(-1));
  const fixed = Number.isFinite(last) ? last : null;
  if (fixed !== null) parts.pop();
  const [offset = DEFAULT_OFFSETS[prayer], neg = DEFAULT_THRESHOLD.neg, pos = DEFAULT_THRESHOLD.pos] = parts.map(s => (/^[+-]?\d+$/.test(s) ? Number(s) : NaN));
  const within = (n, low, high) => Number.isInteger(n) && n >= low && n <= high;
  if (parts.length > 3 || !within(offset, 0, 60) || !within(neg, -30, 0) || !within(pos, 0, 30)) return null;
  return { offset, threshold: { neg, pos }, override: fixed === null ? null : { useFixed: true, all: formatTime(fixed) } };
}

/** "Dhuhr:Zuhr,Suhoor:Sahur" as { Dhuhr: 'Zuhr', Suhoor: 'Sahur' }. */
export function readWords(text) {
  const pairs = text.split(',').map(pair => pair.split(':').map(s => s.trim()));
  return Object.fromEntries(pairs.filter(([word, own]) => WORDS.includes(word) && own && own !== word).map(([word, own]) => [word, own.slice(0, 20)]));
}
export const writeWords = words => Object.entries(words).map(([word, own]) => `${word}:${own.replace(/[,:]/g, ' ')}`).join(',');

function readSeason(text) {
  const [name = '', from = '', to = '', time = ''] = text.split(',').map(s => s.trim());
  const prayer = PRAYERS.find(p => p.toLowerCase() === name.toLowerCase());
  const minutes = parseTime(time, prayer);
  if (!prayer || !SEASON_DATE.test(from) || !SEASON_DATE.test(to) || from.length !== to.length || !Number.isFinite(minutes)) return null;
  return { prayer, from, to, time: formatTime(minutes) };
}

/**
 * Read an address's query and hash. Returns { settings, view, theme, problems }. settings is null when
 * the address sets none; parts that cannot be used are reported in problems and left at the default.
 */
export function readLink(search = '', hash = '') {
  const params = new URLSearchParams(search);
  const own = new URLSearchParams(hash.replace(/^#/, ''));
  for (const name of new Set(own.keys())) {
    params.delete(name);
    own.getAll(name).forEach(value => params.append(name, value));
  }
  const problems = [];
  const text = name => (params.get(name) ?? '').trim();
  const view = text('view') === 'embed' ? 'embed' : null;
  const theme = ['light', 'dark'].includes(text('theme')) ? text('theme') : null;
  const names = ['key', 'week', 'season', 'daily', 'round', ...PRAYERS.map(p => p.toLowerCase())];
  if (!names.some(name => params.has(name))) return { settings: null, view, theme, problems };

  const settings = { guest: false, weekStart: 'Sunday', offsets: { ...DEFAULT_OFFSETS }, thresholds: {}, overrides: {}, seasons: null, daily: DAILY_PRAYERS, round: ROUND_TO };
  if (params.has('key')) {
    settings.guest = true;
    settings.key = text('key');
    settings.name = text('name').slice(0, 80) || 'Masjid';
    settings.seasons = [];
    settings.words = readWords(text('words'));
    for (const [name, max] of Object.entries(CONTACT)) if (text(name)) settings[name] = text(name).slice(0, max);
    const problem = keyProblem(settings.key);
    if (problem) { problems.push(problem); settings.key = ''; }
    if (WIDGET.test(text('widget'))) settings.widget = text('widget');
    else if (text('widget')) problems.push('The widget ID is not valid.');
    if (isTimeZone(text('tz'))) settings.timeZone = text('tz');
    else if (text('tz')) problems.push(`"${text('tz').slice(0, 40)}" is not a time zone.`);
  }
  if (WEEK_STARTS.includes(text('week'))) settings.weekStart = text('week');
  else if (text('week')) problems.push('The week can start on Sunday, Monday or Saturday.');
  if (ROUNDINGS.includes(Number(text('round')))) settings.round = Number(text('round'));
  else if (text('round')) problems.push(`Iqamah can be rounded to ${ROUNDINGS.join(', ')} minutes.`);
  if (text('daily')) {
    const asked = text('daily').toLowerCase().split(',').map(s => s.trim());
    settings.daily = PRAYERS.filter(p => asked.includes(p.toLowerCase()));
  }
  for (const prayer of PRAYERS) {
    const value = text(prayer.toLowerCase());
    if (!value) continue;
    const read = readPrayer(value, prayer);
    if (!read) { problems.push(`The ${prayer} setting "${value.slice(0, 40)}" is not valid.`); continue; }
    settings.offsets[prayer] = read.offset;
    settings.thresholds[prayer] = read.threshold;
    if (read.override) settings.overrides[prayer] = read.override;
  }
  const seasons = params.getAll('season').slice(0, MAX_SEASONS);
  if (seasons.length) {
    const read = seasons.filter(s => s !== 'none').map(readSeason);
    if (read.includes(null)) problems.push('A seasonal time is not valid.');
    settings.seasons = read.filter(Boolean);
  }
  return { settings, view, theme, problems };
}

/** The reverse of readLink: everything after the "#". Every prayer is spelled out, so a link keeps its
 *  meaning if the site's defaults change later. */
export function writeLink(settings, { view, theme } = {}) {
  const params = new URLSearchParams();
  if (settings.guest) {
    params.set('key', settings.key);
    if (settings.widget) params.set('widget', settings.widget);
    if (settings.name) params.set('name', settings.name);
    if (settings.timeZone) params.set('tz', settings.timeZone);
    for (const name of Object.keys(CONTACT)) if (settings[name]) params.set(name, settings[name]);
    if (Object.keys(settings.words ?? {}).length) params.set('words', writeWords(settings.words));
  }
  for (const prayer of PRAYERS) {
    const { neg, pos } = { ...DEFAULT_THRESHOLD, ...settings.thresholds?.[prayer] };
    const fixed = settings.overrides?.[prayer]?.useFixed ? parseTime(settings.overrides[prayer].all) : NaN;
    params.set(prayer.toLowerCase(), [settings.offsets[prayer], neg, pos, ...(Number.isFinite(fixed) ? [clock(fixed)] : [])].join(','));
  }
  params.set('daily', (settings.daily ?? DAILY_PRAYERS).join(',') || 'none');
  params.set('round', settings.round ?? ROUND_TO);
  params.set('week', settings.weekStart);
  if (settings.seasons && !(settings.guest && !settings.seasons.length)) {
    if (!settings.seasons.length) params.set('season', 'none');
    settings.seasons.forEach(s => params.append('season', [s.prayer, s.from, s.to, clock(parseTime(s.time))].join(',')));
  }
  if (view) params.set('view', view);
  if (theme) params.set('theme', theme);
  return params.toString().replace(/%2C/g, ',').replace(/%3A/g, ':').replace(/%2F/g, '/');
}
