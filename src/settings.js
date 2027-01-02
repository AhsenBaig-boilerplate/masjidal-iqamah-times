// Settings carried in a page's address, so they can be shared, bookmarked or embedded without an
// account or a server. They follow the "#", which browsers do not send to the server; a query string
// is read too. No DOM access.
//   #key=msj_pk_...&widget=...&name=...&tz=America/Chicago&fajr=20,-2,3&isha=10,-2,3,20:00&week=Sunday
//   #at=51.5074,-0.1278&method=MuslimWorldLeague&asr-rule=hanafi&name=...&tz=Europe/London&...
//   #csv=https://example.org/times.csv&name=...&tz=Asia/Karachi&...
const version = new URL(import.meta.url).search;
const [{ formatTime, parseTime }, { DAILY_PRAYERS, DEFAULT_OFFSETS, ROUND_TO }, { DEFAULT_THRESHOLD }, { ATHANS, HIGH_LATITUDE, METHODS }] = await Promise.all([
  import(`./timetable-utils.js${version}`),
  import(`./masjid-config.js${version}`),
  import(`./timetable-calc.js${version}`),
  import(`./calculate.js${version}`),
]);

export const PRAYERS = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
export const WEEK_STARTS = ['Sunday', 'Monday', 'Saturday'];
export const ROUNDINGS = [5, 10, 15, 30];
// Words a masjid may spell its own way, such as Zuhr or Sahur
export const WORDS = ['Ramadan', 'Suhoor', 'Fajr', 'Sunrise', 'Dhuhr', 'Jumuah', 'Asr', 'Maghrib', 'Iftar', 'Isha', 'Taraweeh', 'Eid prayer', 'Athan', 'Iqamah'];
// Details shown on printed sheets, with the most characters each may have
// Another masjid's details, and the most characters for each. jumuah is one time or several: "12:30 PM, 1:10 PM"
export const CONTACT = { address: 120, site: 80, phone: 40, jumuah: 150 };
const KEY = /^msj_pk_[\w-]{16,120}$/;
const WIDGET = /^[\w-]{6,64}$/;
// Where another masjid's Athan times come from, by the option that names it. The first one given is used.
export const SOURCES = { key: 'masjidal', at: 'location', csv: 'file' };
export const DEFAULT_METHOD = 'MuslimWorldLeague';
const MAX_ADJUST = 30;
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

/** "51.5074, -0.1278" as { latitude, longitude }, or null. */
export function readCoordinates(text) {
  const match = /^\(?\s*([+-]?\d{1,2}(?:\.\d+)?)\s*,\s*([+-]?\d{1,3}(?:\.\d+)?)\s*\)?$/.exec(String(text).trim());
  if (!match) return null;
  // Four decimals is about 10 metres, far finer than a minute of Athan time
  const [latitude, longitude] = match.slice(1).map(n => Number(Number(n).toFixed(4)));
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null;
}

/** One of METHODS, or "18,17" as the Fajr and Isha angles; null if it is neither. */
export function readMethod(text) {
  if (Object.hasOwn(METHODS, text)) return text;
  const angles = text.split(',').map(s => (/^\s*\d{1,2}(\.\d+)?\s*$/.test(s) ? Number(s) : NaN));
  return angles.length === 2 && angles.every(a => a >= 5 && a <= 25) ? angles : null;
}

/** A link to a timetable file, or null. Only https, since the page itself is. */
export function readFileLink(text) {
  try {
    const url = new URL(text);
    return url.protocol === 'https:' && !url.username && !url.password && text.length <= 1000 ? url.href : null;
  } catch { return null; }
}

function readPlace(text, problems) {
  const coordinates = readCoordinates(text('at'));
  if (!coordinates) {
    problems.push('The location should be a latitude and longitude, such as 51.5074,-0.1278.');
    return null;
  }
  const method = text('method') ? readMethod(text('method')) : DEFAULT_METHOD;
  if (!method) problems.push(`"${text('method').slice(0, 40)}" is not a calculation method.`);
  if (text('asr-rule') && !['shafi', 'hanafi'].includes(text('asr-rule'))) problems.push('The Asr rule can be shafi or hanafi.');
  if (text('high-latitude') && !Object.hasOwn(HIGH_LATITUDE, text('high-latitude'))) problems.push('The high latitude rule is not valid.');
  const adjust = {};
  for (const pair of text('adjust') ? text('adjust').split(',') : []) {
    const [name, minutes] = pair.split(':').map(s => s.trim());
    if (ATHANS.includes(name) && /^[+-]?\d{1,2}$/.test(minutes) && Math.abs(Number(minutes)) <= MAX_ADJUST) adjust[name] = Number(minutes);
    else problems.push(`The Athan adjustment "${pair.slice(0, 40)}" is not valid.`);
  }
  return {
    ...coordinates,
    method: method ?? DEFAULT_METHOD,
    madhab: text('asr-rule') === 'hanafi' ? 'hanafi' : 'shafi',
    highLatitude: Object.hasOwn(HIGH_LATITUDE, text('high-latitude')) ? text('high-latitude') : 'auto',
    adjust,
  };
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
  const names = [...Object.keys(SOURCES), 'week', 'season', 'daily', 'round', ...PRAYERS.map(p => p.toLowerCase())];
  if (!names.some(name => params.has(name))) return { settings: null, view, theme, problems };

  const settings = { guest: false, weekStart: 'Sunday', offsets: { ...DEFAULT_OFFSETS }, thresholds: {}, overrides: {}, seasons: null, daily: DAILY_PRAYERS, round: ROUND_TO };
  const given = Object.keys(SOURCES).filter(name => params.has(name));
  if (given.length) {
    settings.guest = true;
    settings.source = SOURCES[given[0]];
    if (given.length > 1) problems.push(`It names more than one source of Athan times, so only "${given[0]}" is used.`);
    settings.name = text('name').slice(0, 80) || 'Masjid';
    settings.seasons = [];
    settings.words = readWords(text('words'));
    for (const [name, max] of Object.entries(CONTACT)) if (text(name)) settings[name] = text(name).slice(0, max);
    if (settings.source === 'masjidal') {
      const problem = keyProblem(text('key'));
      if (problem) problems.push(problem);
      settings.key = problem ? '' : text('key');
      if (WIDGET.test(text('widget'))) settings.widget = text('widget');
      else if (text('widget')) problems.push('The widget ID is not valid.');
    } else if (settings.source === 'location') settings.place = readPlace(text, problems);
    else {
      settings.csv = readFileLink(text('csv'));
      if (!settings.csv) problems.push('The link to the timetable file should start with https://.');
    }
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
    if (settings.source === 'location' && settings.place) {
      const { latitude, longitude, method, madhab, highLatitude, adjust } = settings.place;
      params.set('at', `${latitude},${longitude}`);
      params.set('method', String(method));
      params.set('asr-rule', madhab);
      if (highLatitude !== 'auto') params.set('high-latitude', highLatitude);
      const adjusted = Object.entries(adjust).filter(([, minutes]) => minutes);
      if (adjusted.length) params.set('adjust', adjusted.map(([name, minutes]) => `${name}:${minutes}`).join(','));
    } else if (settings.source === 'file') params.set('csv', settings.csv ?? '');
    else if (settings.source === 'location') params.set('at', '');
    else {
      params.set('key', settings.key);
      if (settings.widget) params.set('widget', settings.widget);
    }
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
