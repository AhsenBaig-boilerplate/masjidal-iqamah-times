// Iqamah times published on Masjidal: reading the monthly page, and checking what it says.
// No DOM access, so the deploy script and the page can share it.

const PRAYERS = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
// Maghrib normally has one column; 11 times means its Iqamah is published as well
const LAYOUTS = {
  10: ['Fajr.athan', 'Fajr.iqamah', 'Sunrise', 'Dhuhr.athan', 'Dhuhr.iqamah', 'Asr.athan', 'Asr.iqamah', 'Maghrib.athan', 'Isha.athan', 'Isha.iqamah'],
  11: ['Fajr.athan', 'Fajr.iqamah', 'Sunrise', 'Dhuhr.athan', 'Dhuhr.iqamah', 'Asr.athan', 'Asr.iqamah', 'Maghrib.athan', 'Maghrib.iqamah', 'Isha.athan', 'Isha.iqamah'],
};

/**
 * Read one month ("YYYY-MM") from Masjidal's monthly page.
 * Returns { "YYYY-MM-DD": { Fajr: { athan, iqamah }, ... } } in minutes since midnight.
 * Throws unless every day of the month is there, on the right weekday and readable: publishing
 * nothing new is safer than publishing times from a page that has changed shape.
 */
export function parseMonthlyPage(html, month, parseTime) {
  const text = cell => cell.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').trim();
  const source = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>/gi, '');
  const days = {};
  // Innermost rows only: the page nests tables
  for (const [, row] of source.matchAll(/<tr\b[^>]*>((?:(?!<\/?tr\b)[\s\S])*)<\/tr>/gi)) {
    const cells = [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(m => text(m[1]));
    if (!/^\d{1,2}$/.test(cells[0] ?? '') || !WEEKDAYS.includes(cells[2]?.toUpperCase())) continue;
    const date = `${month}-${cells[0].padStart(2, '0')}`;
    if (WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()] !== cells[2].toUpperCase()) {
      throw new Error(`${date} is listed as ${cells[2]}, so this is not the page for ${month}.`);
    }
    const times = cells.slice(3);
    const layout = LAYOUTS[times.length];
    if (!layout) throw new Error(`${date} has ${times.length} times; expected 10 or 11.`);
    const day = Object.fromEntries(PRAYERS.map(p => [p, {}]));
    layout.forEach((field, i) => {
      const [prayer, kind] = field.split('.');
      const minutes = parseTime(times[i], prayer);
      if (kind && Number.isFinite(minutes)) day[prayer][kind] = minutes;
      else if (kind === 'athan') throw new Error(`${date} ${prayer} Athan "${times[i]}" is not readable.`);
    });
    if (days[date] && JSON.stringify(days[date]) !== JSON.stringify(day)) throw new Error(`${date} is listed twice with different times.`);
    days[date] = day;
  }
  const [year, number] = month.split('-').map(Number);
  const expected = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const found = Object.keys(days).length;
  if (found !== expected) throw new Error(`${month}: found ${found} of ${expected} days.`);
  return days;
}

/** Join consecutive dates: [{ prayer, from, to }], in date order. */
function toRanges(items) {
  const ranges = [];
  for (const { prayer, date } of items) {
    const open = ranges.findLast(r => r.prayer === prayer);
    if (open && Date.parse(date) - Date.parse(open.to) === 86400000) open.to = date;
    else ranges.push({ prayer, from: date, to: date });
  }
  return ranges;
}

/**
 * Check published times from fromDate on.
 *   early: Iqamah before Athan.   mismatch: Athan differs from our timetable.
 */
export function checkPublished(days, rows, fromDate) {
  const ours = new Map(rows.map(r => [r.date, r]));
  const early = [];
  const mismatch = [];
  for (const date of Object.keys(days).filter(d => d >= fromDate).sort()) {
    for (const prayer of PRAYERS) {
      const { athan, iqamah } = days[date][prayer] ?? {};
      if (Number.isFinite(iqamah) && iqamah < athan) early.push({ prayer, date });
      const own = ours.get(date)?.[prayer];
      if (Number.isFinite(own) && Number.isFinite(athan) && own !== athan) mismatch.push({ prayer, date });
    }
  }
  return { early: toRanges(early), mismatch: toRanges(mismatch) };
}
