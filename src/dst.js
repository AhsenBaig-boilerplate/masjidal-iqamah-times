// Clock changes, read from the time zone database so no dates are hard-coded. No DOM access.

const DAY_MS = 24 * 60 * 60 * 1000;

/** Calendar date in a time zone, as "YYYY-MM-DD". */
export function dateInZone(date, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function offsetMinutes(date, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
  }).formatToParts(date).map(p => [p.type, Number(p.value)]));
  return Math.round((Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) - date.getTime()) / 60000);
}

/** Clock changes on or after fromDate: [{ date, minutes }], where +60 means clocks go forward an hour. */
export function clockChanges(fromDate, timeZone, count = 2) {
  const changes = [];
  // 20:00 UTC is after any change on the date it falls on, in every zone that has them. East of
  // Europe that is already the next date, so start a day early and drop anything before fromDate.
  let time = Date.parse(`${fromDate}T20:00:00Z`) - DAY_MS;
  let previous = offsetMinutes(new Date(time - DAY_MS), timeZone);
  for (let i = 0; i < 800 && changes.length < count; i++, time += DAY_MS) {
    const offset = offsetMinutes(new Date(time), timeZone);
    const date = dateInZone(new Date(time), timeZone);
    if (offset !== previous && date >= fromDate) changes.push({ date, minutes: offset - previous });
    previous = offset;
  }
  return changes;
}

export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
