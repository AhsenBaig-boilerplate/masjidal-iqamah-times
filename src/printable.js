// What goes on the printed month and the Ramadan schedule. No DOM access.
const DAY_MS = 24 * 60 * 60 * 1000;
const hijri = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' });

export const addDays = (date, n) => new Date(Date.parse(date) + n * DAY_MS).toISOString().slice(0, 10);

export function hijriDate(date) {
  const parts = Object.fromEntries(hijri.formatToParts(new Date(`${date}T00:00:00Z`)).map(p => [p.type, Number(p.value)]));
  return { year: parts.year, month: parts.month, day: parts.day };
}

/** Expected first day of the Ramadan under way on a date, or of the next one. Sighting may move it. */
export function expectedRamadan(today) {
  for (let i = 0, date = addDays(today, -29); i < 400; i++, date = addDays(date, 1)) {
    const { month, day } = hijriDate(date);
    if (month === 9 && day === 1) return date;
  }
  return null;
}

/** The Hijri year of a Ramadan, which holds even if it starts a day either side of the calendar. */
export const ramadanYear = start => hijriDate(addDays(start, 10)).year;

/**
 * One line per date: { date, number, row, iqamah: { [prayer]: minutes|null }, changed: [prayer], follows: [prayer] }.
 * source is 'masjidal' for the Iqamah published there, or 'timetable' for ours. The two are never
 * mixed: a time the chosen source lacks is null. Changes that only follow Athan from one day to the
 * next are not marked, and nor are prayers in daily.
 */
export function printLines(dates, { schedule, published, source, prayers, daily = [] }) {
  const entries = new Map(schedule.map(e => [e.row.date, e]));
  const iqamahOn = date => Object.fromEntries(prayers.map(prayer => {
    const value = source === 'masjidal' ? published?.[date]?.[prayer]?.iqamah : entries.get(date)?.prayers[prayer].iqamah;
    return [prayer, Number.isFinite(value) ? value : null];
  }));
  const athanMove = (date, prayer) => entries.get(date)?.row[prayer] - entries.get(addDays(date, -1))?.row[prayer];
  return dates.map((date, i) => {
    const iqamah = iqamahOn(date);
    const before = iqamahOn(addDays(date, -1));
    const moved = prayers.filter(p => iqamah[p] !== null && before[p] !== null && iqamah[p] !== before[p]);
    const follows = moved.filter(p => iqamah[p] - before[p] === athanMove(date, p) && Math.abs(iqamah[p] - before[p]) < 5);
    return {
      date,
      number: i + 1,
      row: entries.get(date)?.row ?? null,
      iqamah,
      changed: moved.filter(p => !daily.includes(p) && !follows.includes(p)),
      follows,
    };
  });
}

/** Dates to look at before printing: no Athan, no Iqamah, or Iqamah before Athan. */
export function printProblems(lines, prayers) {
  const noAthan = lines.filter(l => !l.row).map(l => l.date);
  const noIqamah = lines.filter(l => l.row && prayers.some(p => l.iqamah[p] === null)).map(l => l.date);
  const early = lines.filter(l => l.row && prayers.some(p => l.iqamah[p] !== null && l.iqamah[p] < l.row[p])).map(l => l.date);
  return { noAthan, noIqamah, early };
}

/** Prayers whose Iqamah moves with Athan from day to day, instead of being set for a while. */
export const followingAthan = (lines, prayers) => prayers.filter(p => lines.filter(l => l.follows.includes(p)).length >= 3);

/**
 * Jumuah on each Friday shown: { times: { [date]: [minutes] }, repeated: [date], missing: [date] }.
 * Masjidal only gives it for this month and the next. A later Friday repeats the last one known, unless
 * clocks change in between, because Jumuah usually moves with them.
 */
export function jumuahOnFridays(dates, published, clockChange = null) {
  const result = { times: {}, repeated: [], missing: [] };
  let last = null;
  for (const date of dates) {
    if (new Date(`${date}T00:00:00Z`).getUTCDay() !== 5) continue;
    const times = published?.[date]?.Jumuah;
    if (times?.length) last = { date, times };
    else if (last && !(clockChange && last.date < clockChange && clockChange <= date)) result.repeated.push(date);
    else { result.missing.push(date); continue; }
    result.times[date] = last.times;
  }
  return result;
}

/** Any number of times typed on a page, "12:30 PM, 1:10 PM", as minutes in order; null if any part is not a time. */
export function readTimes(text, prayer, parseTime) {
  const times = text.split(/,|&|\band\b/).map(s => s.trim()).filter(Boolean).map(s => parseTime(s, prayer));
  return times.length && times.every(Number.isFinite) ? [...new Set(times)].sort((a, b) => a - b) : null;
}

/** "A", "A and B" or "A, B and C" */
export const listOf = items => [items.slice(0, -1).join(', '), ...items.slice(-1)].filter(Boolean).join(' and ');

/** The same as periods: [{ from: date, times }], with an entry for each change. */
export function jumuahPeriods(times) {
  const periods = [];
  for (const date of Object.keys(times).sort()) {
    if (periods.at(-1)?.times.join() !== times[date].join()) periods.push({ from: date, times: times[date] });
  }
  return periods;
}

/** How many rows each value covers when equal ones in a row are merged; 0 for a row already covered.
 *  Runs shorter than least stay as they are, and none crosses the row at split. */
export function mergedRows(values, least, split = -1) {
  const spans = values.map(() => 1);
  for (let i = 0; i < values.length;) {
    let end = i + 1;
    while (end < values.length && end !== split && values[end] === values[i]) end++;
    if (values[i] !== null && end - i >= least) spans.fill(0, i, end).splice(i, 1, end - i);
    i = end;
  }
  return spans;
}

/** The stretches before and after a clock change: [{ from: date, rows, summer }], or [] without one. */
export function clockPeriods(dates, change) {
  const split = change ? dates.indexOf(change.date) : -1;
  if (split < 0) return [];
  const starts = change.minutes > 0;
  return [{ from: dates[0], rows: split, summer: !starts }, { from: change.date, rows: dates.length - split, summer: starts }].filter(p => p.rows);
}
