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
 * One line per date: { date, number, row, iqamah: { [prayer]: minutes|null }, changed: [prayer] }.
 * source is 'masjidal' for the Iqamah published there, or 'timetable' for ours. The two are never
 * mixed: a time the chosen source lacks is null. Prayers in daily are not marked as changed.
 */
export function printLines(dates, { schedule, published, source, prayers, daily = [] }) {
  const entries = new Map(schedule.map(e => [e.row.date, e]));
  const iqamahOn = date => Object.fromEntries(prayers.map(prayer => {
    const value = source === 'masjidal' ? published?.[date]?.[prayer]?.iqamah : entries.get(date)?.prayers[prayer].iqamah;
    return [prayer, Number.isFinite(value) ? value : null];
  }));
  return dates.map((date, i) => {
    const iqamah = iqamahOn(date);
    const before = iqamahOn(addDays(date, -1));
    return {
      date,
      number: i + 1,
      row: entries.get(date)?.row ?? null,
      iqamah,
      changed: prayers.filter(p => !daily.includes(p) && iqamah[p] !== null && before[p] !== null && iqamah[p] !== before[p]),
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

/** The Jumuah times published most often on the Fridays shown, in minutes. */
export function jumuahTimes(dates, published) {
  const counts = new Map();
  for (const date of dates) {
    const times = published?.[date]?.Jumuah;
    if (!times?.length || new Date(`${date}T00:00:00Z`).getUTCDay() !== 5) continue;
    counts.set(times.join(), (counts.get(times.join()) ?? 0) + 1);
  }
  const [best] = [...counts].sort((a, b) => b[1] - a[1]);
  return best ? best[0].split(',').map(Number) : [];
}
