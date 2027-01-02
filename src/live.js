// Live times from the data service behind Masjidal's own widget, read when the page opens.
// It covers the previous, current and next month; anything else comes from the daily copy.
// No DOM access and no imports, so the check in scripts/ can use it too.

const API = 'https://api.masjidal.com/timings';
const KEYS = { Fajr: 'fajr', Dhuhr: 'zuhr', Asr: 'asr', Maghrib: 'maghrib', Isha: 'isha' };

/** First and last day of a "YYYY-MM" month. One month per request: the service allows 35 days. */
export function monthRange(month) {
  const [year, number] = month.split('-').map(Number);
  return { start: `${month}-01`, end: new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10) };
}

export function timingsRequest(month, apiKey) {
  const { start, end } = monthRange(month);
  return {
    url: `${API}?${new URLSearchParams({ start_date: start, end_date: end })}`,
    headers: { 'x-api-key': apiKey, Accept: 'application/vnd.masjidal.com.v1+json' },
  };
}

/** Turn a response into { "YYYY-MM-DD": { Fajr: { athan, iqamah }, ... } }, or throw if it is not usable. */
export function parseTimings(payload, month, { parseDate, parseTime }) {
  const timings = payload?.data?.timings ?? payload?.timings;
  if (!Array.isArray(timings)) throw new Error('Masjidal sent an answer without times.');
  const days = {};
  for (const { date: rawDate, salah = {}, iqamah = {} } of timings) {
    // "Thu, Dec 31, 2026": the weekday is not needed, and stops some browsers reading it
    const date = parseDate(String(rawDate ?? '').replace(/^[a-z]+,\s*/i, ''));
    if (!date?.startsWith(month)) throw new Error(`Masjidal sent an unexpected date: ${rawDate}.`);
    days[date] = Object.fromEntries(Object.entries(KEYS).map(([prayer, key]) => {
      const athan = parseTime(salah[key], prayer);
      if (!Number.isFinite(athan)) throw new Error(`Masjidal sent an unreadable ${prayer} Athan for ${date}.`);
      const minutes = parseTime(iqamah[key], prayer);
      return [prayer, Number.isFinite(minutes) ? { athan, iqamah: minutes } : { athan }];
    }));
    const sunrise = parseTime(salah.sunrise, 'Sunrise');
    if (Number.isFinite(sunrise)) days[date].Sunrise = { athan: sunrise };
    // jummah1, jummah2 and so on, as many as the masjid has
    const jumuah = Object.keys(iqamah).filter(key => /^jumm?u?ah\d+$/i.test(key)).map(key => parseTime(iqamah[key], 'Dhuhr')).filter(Number.isFinite);
    if (jumuah.length) days[date].Jumuah = [...new Set(jumuah)].sort((a, b) => a - b);
  }
  if (Object.keys(days).length !== Number(monthRange(month).end.slice(8))) throw new Error(`Masjidal sent an incomplete ${month}.`);
  return days;
}

/** Fetch the given months together. Fails as a whole, so live and saved times never mix within them. */
export async function fetchLive(months, apiKey, parsers, options = {}) {
  const results = await Promise.all(months.map(async month => {
    const { url, headers } = timingsRequest(month, apiKey);
    const res = await fetch(url, { ...options, headers: { ...headers, ...options.headers }, cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw Object.assign(new Error(`Masjidal answered ${res.status}.`), { status: res.status });
    return { days: parseTimings(await res.json(), month, parsers), res };
  }));
  return { days: Object.assign({}, ...results.map(r => r.days)), responses: results.map(r => r.res) };
}

/** A "YYYY-MM" month moved by n months. */
export function addMonths(month, n) {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + n, 1)).toISOString().slice(0, 7);
}

/** Timetable rows from live days, for a masjid that has no timetable file of its own. */
export function rowsFromDays(days) {
  return Object.keys(days).sort().map(date => ({
    date,
    ...Object.fromEntries(['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].map(name => [name, days[date][name]?.athan ?? NaN])),
  }));
}
