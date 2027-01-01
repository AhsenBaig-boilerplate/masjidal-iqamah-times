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

/** daily: { prayer: minutes after Athan }, for prayers that follow Athan every day. */
export function changeMessage({ name, change, prayers, daily }) {
  const day = new Date(`${change.date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const lines = prayers.flatMap(prayer => {
    if (prayer in daily) return [`${prayer}: ${daily[prayer]} minutes after Athan`];
    const [time, before] = [change.times[prayer], change.before[prayer]].map(formatTime);
    if (!time) return [];
    return [`${prayer}: ${time}${before && before !== time ? ` (was ${before})` : ''}`];
  });
  return [`*${name}*`, `Iqamah times from ${day}`, '', ...lines].join('\n');
}
