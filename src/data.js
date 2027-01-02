// What the pages share: settings (from the address or saved on this device), timetable and Masjidal times.
const version = new URL(import.meta.url).search;
const [
  { DAILY_PRAYERS, DEFAULT_OFFSETS, MASJID, MASJIDAL_KEY, ROUND_TO, SEASONAL_RULES, TIMEZONE, WIDGET_ID },
  { calculatedRows, withoutSun },
  { dateInZone },
  { addMonths, fetchLive, rowsFromDays },
  { PRAYERS, ROUNDINGS, readLink, writeLink },
  { buildSchedule },
  { parseCSV, parseDate, parseTime },
] = await Promise.all([
  import(`./masjid-config.js${version}`),
  import(`./calculate.js${version}`),
  import(`./dst.js${version}`),
  import(`./live.js${version}`),
  import(`./settings.js${version}`),
  import(`./timetable-calc.js${version}`),
  import(`./timetable-utils.js${version}`),
]);

// Storage can be blocked, for example inside another site's page; the page must still work.
export const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); return true; } catch { return false; } },
  remove(key) { try { localStorage.removeItem(key); } catch { /* nothing saved */ } },
};
const readJSON = (key, fallback) => {
  try { return JSON.parse(store.get(key)) ?? fallback; } catch { return fallback; }
};

// --- Settings ---
const link = readLink(location.search, location.hash);
export const { view, theme, problems } = link;
export const fromLink = Boolean(link.settings);
const guest = Boolean(link.settings?.guest);

/** The masjid on show: ours, or the one in the address, with its Athan times from Masjidal, a place or a file. */
export const masjid = guest ? {
  guest,
  name: link.settings.name,
  address: link.settings.address ?? '',
  website: link.settings.site ?? '',
  phone: link.settings.phone ?? '',
  jumuah: link.settings.jumuah ?? '',
  words: link.settings.words,
  place: link.settings.place,
  csv: link.settings.csv,
  key: link.settings.key,
  widget: link.settings.widget,
  timeZone: link.settings.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
} : { guest, words: {}, ...MASJID, key: MASJIDAL_KEY, widget: WIDGET_ID, timeZone: TIMEZONE };

const SAVED = { weekStart: 'iqamahWeekStart', offsets: 'iqamahPrayerOffsets', thresholds: 'iqamahPrayerThresholds', overrides: 'staticIqamahOverrides', seasons: 'seasonalRules', daily: 'dailyPrayers', round: 'iqamahRounding' };

function savedSettings() {
  const seasons = readJSON(SAVED.seasons, null);
  const daily = readJSON(SAVED.daily, null);
  const round = readJSON(SAVED.round, null);
  return {
    guest: false,
    weekStart: store.get(SAVED.weekStart) || 'Sunday',
    offsets: { ...DEFAULT_OFFSETS, ...readJSON(SAVED.offsets, {}) },
    thresholds: readJSON(SAVED.thresholds, {}),
    overrides: readJSON(SAVED.overrides, {}),
    seasons: Array.isArray(seasons) ? seasons : null,
    daily: Array.isArray(daily) ? PRAYERS.filter(p => daily.includes(p)) : DAILY_PRAYERS,
    round: ROUNDINGS.includes(round) ? round : ROUND_TO,
  };
}
let settings = link.settings ?? savedSettings();
export const getSettings = () => settings;
export const seasonalRules = () => settings.seasons ?? SEASONAL_RULES;
export const settingsLink = (options = {}) => writeLink(settings, options);

const save = values => {
  for (const [name, value] of Object.entries(values)) {
    if (value === null) store.remove(SAVED[name]);
    else store.set(SAVED[name], typeof value === 'string' ? value : JSON.stringify(value));
  }
};

/** Change settings: kept in the address when they came from it, otherwise saved on this device. */
export function updateSettings(values) {
  settings = { ...settings, ...values };
  if (fromLink) history.replaceState(null, '', `${location.pathname}#${settingsLink({ view, theme: /[#&?]theme=/.test(location.href) ? theme : null })}`);
  else save(values);
}

/** Whether this device has settings of its own, and forgetting them. */
export const isCustomized = () => !fromLink && Object.values(SAVED).some(key => store.get(key) !== null);
export function forgetSettings() {
  Object.values(SAVED).forEach(key => store.remove(key));
  location.reload();
}

/** Keep a link's settings for our own masjid on this device, then drop them from the address. */
export function saveLinkOnDevice() {
  const { weekStart, offsets, thresholds, overrides, seasons, daily, round } = settings;
  save({ weekStart, offsets, thresholds, overrides, seasons, daily, round });
  location.replace(location.pathname);
}

/** Prayers that follow each day's Athan, as { prayer: minutes }. */
export const dailyOffsets = () => Object.fromEntries(settings.daily
  .filter(prayer => !settings.overrides[prayer]?.useFixed)
  .map(prayer => [prayer, settings.offsets[prayer]]));

export function scheduleFor(rows) {
  const { weekStart, offsets, thresholds, overrides, daily, round } = settings;
  const fixedTimes = Object.fromEntries(PRAYERS
    .filter(prayer => overrides[prayer]?.useFixed)
    .map(prayer => [prayer, parseTime(overrides[prayer].all)]));
  const seasons = seasonalRules().map(rule => ({ ...rule, minutes: parseTime(rule.time) }));
  return buildSchedule(rows, { prayers: PRAYERS, weekStart, offsets, thresholds, fixedTimes, daily, seasons, round });
}

export const today = () => dateInZone(new Date(), masjid.timeZone); // the masjid's date, wherever the page is opened

// --- Timetable ---
function fingerprint(text) {
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, 31) + text.charCodeAt(i)) | 0;
  return `${text.length}-${hash >>> 0}`;
}

// The last copy of each file that was read, for when there is no connection
const KEPT = 'times';
async function keep(url, text) {
  try {
    const cache = await caches.open(KEPT);
    await cache.put(url, new Response(text, { headers: { 'x-read-at': new Date().toISOString() } }));
  } catch { /* not available here: the page then needs a connection */ }
}
/** { text, readAt }, or null. */
async function kept(url) {
  try {
    const copy = await caches.match(url, { cacheName: KEPT });
    return copy ? { text: await copy.text(), readAt: copy.headers.get('x-read-at') } : null;
  } catch { return null; }
}
/** read(), which returns { text, ...result }. If it fails, the same from the copy kept earlier, with keptFrom. */
async function readOrKept(url, read, parse) {
  try {
    const text = await read();
    const result = parse(text);
    await keep(url, text);
    return result;
  } catch (e) {
    const copy = await kept(url);
    if (!copy) throw e;
    console.warn('Using the copy kept earlier.', e);
    return { ...parse(copy.text), keptFrom: copy.readAt };
  }
}

const MAX_FILE = 5_000_000;
/** Read a timetable from another site, or throw with the reason. */
export async function loadFile(url) {
  return parseFile(await fetchFile(url));
}
async function fetchFile(url) {
  let text;
  try {
    const res = await fetch(url, { cache: 'no-cache', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`the server answered ${res.status}.`);
    text = await res.text();
  } catch (e) {
    if (e.name === 'TimeoutError') throw new Error('its server took too long to answer.');
    // Blocked by the other site, or not reachable: browsers do not say which
    if (e instanceof TypeError) throw new Error('its server cannot be reached or does not let other sites read it. Link straight to the file, on a host that allows this, such as GitHub.');
    throw e;
  }
  return text;
}
function parseFile(text) {
  if (text.length > MAX_FILE) throw new Error('the file is too large.');
  if (/^\s*</.test(text)) throw new Error('the link opens a web page, not a CSV file.');
  return parseCSV(text);
}

/** Every day of this year and the next, and of the year last month was in. */
export function calculateTimes(place, timeZone) {
  const now = dateInZone(new Date(), timeZone);
  return calculatedRows(place, timeZone, `${addMonths(now.slice(0, 7), -1).slice(0, 4)}-01-01`, `${Number(now.slice(0, 4)) + 1}-12-31`);
}
/** What to tell people about a place near the poles, or null. */
export function polarProblem(rows) {
  const dates = withoutSun(rows);
  return dates.length ? `The sun does not rise or set every day here, so some Athan times cannot be calculated on ${dates.length} days. Use your own timetable file instead.` : null;
}

async function loadGuest() {
  const none = { rows: [], warnings: [], key: null };
  try {
    if (masjid.csv) return { ...await readOrKept(masjid.csv, () => fetchFile(masjid.csv), parseFile), key: null };
    if (masjid.key) return { ...none, rows: rowsFromDays(savedMasjidal()?.days ?? {}) };
    if (!masjid.place) return none;
    const rows = await calculateTimes(masjid.place, masjid.timeZone);
    return { ...none, rows, error: polarProblem(rows) ?? undefined };
  } catch (e) {
    console.error(e);
    return { ...none, error: `The timetable could not be loaded: ${e.message}` };
  }
}

export async function loadPublished() {
  if (guest) return loadGuest();
  try {
    // no-cache still uses the cached copy, but only after checking that it is current
    const url = new URL('./salah_timings.csv', location.href).href;
    return await readOrKept(url, async () => {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`the server answered ${res.status}.`);
      return res.text();
    }, text => ({ ...parseCSV(text), key: fingerprint(text) }));
  } catch (e) {
    console.error(e);
    return { rows: [], warnings: [], key: null, error: `The published timetable could not be loaded: ${e.message}` };
  }
}

// An upload is tied to the published timetable it replaced. Once a newer one is published, that
// takes over again; otherwise a single upload would hide every later update on this device. The
// upload is kept, and can be switched back on.
export const UPLOAD_KEY = 'uploadedCSV';
export const UPLOAD_META_KEY = 'uploadedCSVMeta';

export function loadUpload() {
  const text = guest ? null : store.get(UPLOAD_KEY);
  if (!text) return null;
  try {
    return { ...parseCSV(text), ...readJSON(UPLOAD_META_KEY, {}) };
  } catch (e) {
    return { rows: [], warnings: [], error: e.message };
  }
}
export const isUploadActive = (upload, published) => Boolean(upload?.rows.length) && (published.key === null || upload.replaces === published.key);

// --- Masjidal ---
// Daily copy of the times published on Masjidal (see deploy.yml), shown straight away and then brought
// up to date by fetchMasjidal. The file only exists on the deployed site.
// The last live answer is kept on this device as well, and the newer of the two is used; another masjid
// only has that one.
export async function loadDailyCopy() {
  const saved = savedMasjidal();
  if (guest) return saved;
  try {
    const res = await fetch('./masjidal_iqamah.json', { cache: 'no-cache' });
    if (!res.ok) return saved;
    const file = await res.json();
    return file?.fetchedAt && file.days && !(saved?.fetchedAt > file.fetchedAt) ? file : saved;
  } catch { return saved; }
}

const MASJIDAL_SAVED = 'masjidalTimes';
function savedMasjidal() {
  const saved = masjid.key ? readJSON(MASJIDAL_SAVED, null) : null;
  return saved?.key === masjid.key && saved?.fetchedAt && saved.days ? { fetchedAt: saved.fetchedAt, days: saved.days } : null;
}

/** This month and the next from Masjidal itself, so a page refresh always shows the latest. */
export async function fetchMasjidal(saved) {
  const month = today().slice(0, 7);
  const read = months => fetchLive(months, masjid.key, { parseDate, parseTime }).then(r => r.days);
  // A masjid without a timetable file also needs last month from here; ours has it already
  const [days, earlier] = await Promise.all([
    read([month, addMonths(month, 1)]),
    guest ? read([addMonths(month, -1)]).catch(() => ({})) : {},
  ]);
  const first = `${addMonths(month, -1)}-01`; // nothing older is needed, and it must not pile up
  const all = Object.fromEntries(Object.entries({ ...saved?.days, ...earlier, ...days }).filter(([date]) => date >= first));
  const fetchedAt = new Date().toISOString();
  store.set(MASJIDAL_SAVED, JSON.stringify({ key: masjid.key, fetchedAt, days: all }));
  return { fetchedAt, live: true, days: all };
}

/** Why Masjidal could not be read, for the person setting up a key. */
export function masjidalError(e) {
  if (e.status && ![401, 403].includes(e.status)) return `${e.message} Please try again later.`;
  if (e.name === 'TimeoutError') return 'Masjidal took too long to answer. Please try again later.';
  // A refused domain reaches the page as a network error (TypeError) with no status
  if (e.status || e instanceof TypeError) {
    return `Masjidal did not accept this key from this site. In your Masjidal account, open Integrations, then API Keys, and add ${location.hostname} to the key's allowed domains.`;
  }
  return e.message;
}

export { rowsFromDays };
