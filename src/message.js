// The next Iqamah change, as a message to send. No DOM access.
const version = new URL(import.meta.url).search;
const [{ formatTime }, { iqamahChanges }] = await Promise.all([
  import(`./timetable-utils.js${version}`),
  import(`./timetable-calc.js${version}`),
]);

/** The first date after today on which a weekly Iqamah changes: { date, times, before }, or null. */
export function nextChange(schedule, prayers, today) {
  const [now, next] = iqamahChanges(schedule, prayers, today);
  return now?.date === today && next ? { ...next, before: now.times } : null;
}

/**
 * entry is the schedule's day of the change. daily is { prayer: minutes after Athan }, for prayers that
 * follow Athan every day; they are given with that day's Athan. words renames prayers.
 */
export function changeMessage({ name, change, entry, prayers, daily, words = {} }) {
  const day = new Date(`${change.date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const lines = prayers.flatMap(prayer => {
    const label = words[prayer] ?? prayer;
    if (prayer in daily) {
      const { athan, iqamah, season } = entry.prayers[prayer];
      const [called, stands] = [athan, iqamah].map(formatTime);
      if (!stands) return [];
      if (season === 'used') return [`${label}: ${stands}`];
      return [`${label}: ${stands} (${words.Athan ?? 'Athan'} ${called}), then ${daily[prayer]} minutes after ${words.Athan ?? 'Athan'} each day`];
    }
    const [time, before] = [change.times[prayer], change.before[prayer]].map(formatTime);
    if (!time) return [];
    return [`${label}: ${time}${before && before !== time ? ` (was ${before})` : ''}`];
  });
  return [`*${name}*`, `${words.Iqamah ?? 'Iqamah'} times from ${day}`, '', ...lines].join('\n');
}
