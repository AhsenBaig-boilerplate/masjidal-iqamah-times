// Weekly Iqamah calculation. No DOM access, so everything here is unit-testable.

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_START_INDEX = { Sunday: 0, Monday: 1, Saturday: 6 };
const DEFAULT_ROUND = 5; // Iqamah times land on multiples of this many minutes
const MIN_GAP = 5; // least minutes between Athan and Iqamah however wide the Early limit is set
const CLOCK_CHANGE_MINUTES = 30; // Dhuhr drifts under a minute a day; a jump this big is DST

export const DEFAULT_THRESHOLD = { neg: -2, pos: 3 };

const ceilTo = (minutes, step) => Math.ceil(minutes / step) * step;
const toUTC = dateKey => Date.parse(`${dateKey}T00:00:00Z`);

export const dayOfWeek = dateKey => new Date(toUTC(dateKey)).getUTCDay();

/** First day of the week containing dateKey, as "YYYY-MM-DD". */
export function weekStartOf(dateKey, weekStart) {
  const back = (dayOfWeek(dateKey) - (WEEK_START_INDEX[weekStart] ?? 0) + 7) % 7;
  return new Date(toUTC(dateKey) - back * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Group date-sorted rows into weeks. A week containing a clock change is split there: otherwise
 * one Iqamah would have to serve Athan times an hour apart.
 */
export function groupWeeks(rows, weekStart) {
  const weeks = [];
  let currentKey = null;
  rows.forEach((row, i) => {
    const key = weekStartOf(row.date, weekStart);
    const clockChanged = i > 0 && Math.abs(row.Dhuhr - rows[i - 1].Dhuhr) >= CLOCK_CHANGE_MINUTES;
    if (key !== currentKey || clockChanged) weeks.push([]);
    currentKey = key;
    weeks[weeks.length - 1].push(row);
  });
  return weeks;
}

/**
 * The multiple of step minutes that suits a week best. first and last are the earliest and latest target times
 * (Athan + offset) in the week. No mark before earliest is considered, so the Early limit holds on
 * every day; Late gives way in weeks where Athan moves too far for both, by as little as possible.
 * Ties go to the mark closest to the middle of the week's targets, then to the later one.
 */
function closestSlot(first, last, late, earliest, step) {
  let best = null;
  for (let slot = ceilTo(earliest, step); slot <= Math.max(ceilTo(earliest, step), ceilTo(last, step)); slot += step) {
    const overstep = Math.max(0, slot - first - late);
    const distance = Math.abs(slot - (first + last) / 2);
    if (!best || overstep < best.overstep || (overstep === best.overstep && distance <= best.distance)) best = { slot, overstep, distance };
  }
  return best.slot;
}

/**
 * One Iqamah time for a prayer for a whole week.
 * Returns { iqamah, moved }; moved is true when it had to be pushed later to clear an Athan.
 */
export function weeklyIqamah(athanTimes, { offset, threshold, fixed, round = DEFAULT_ROUND }) {
  const valid = athanTimes.filter(Number.isFinite);
  const latest = Math.max(...valid);
  let iqamah;
  if (Number.isFinite(fixed)) {
    iqamah = fixed;
  } else if (valid.length) {
    const leastGap = Math.max(offset + threshold.neg, Math.min(offset, MIN_GAP));
    iqamah = closestSlot(Math.min(...valid) + offset, latest + offset, threshold.pos, latest + leastGap, round);
  } else {
    return { iqamah: null, moved: false };
  }
  // Never before the Athan on any day. Settled for the week as a whole, so the time shown in the
  // merged cell is the same one each day's offset is measured from.
  if (valid.length && iqamah < latest) return { iqamah: ceilTo(latest + MIN_GAP, round), moved: true };
  return { iqamah, moved: false };
}

/** Whether a date falls in a range of YYYY-MM-DD dates, or of MM-DD dates that may cross new year. */
export function inSeason(date, { from, to }) {
  const day = from.length === 5 ? date.slice(5) : date;
  return from <= to ? day >= from && day <= to : day >= from || day <= to;
}

/**
 * The dates on which any of the given prayers' Iqamah changes, from fromDate on:
 *   [{ date, times: { [prayer]: minutes } }]. The first entry holds the times in force at the start.
 */
export function iqamahChanges(entries, prayers, fromDate) {
  const changes = [];
  for (const { row, prayers: p } of entries) {
    if (row.date < fromDate) continue;
    const times = Object.fromEntries(prayers.map(prayer => [prayer, p[prayer].iqamah]));
    const last = changes[changes.length - 1]?.times;
    if (!last || prayers.some(prayer => last[prayer] !== times[prayer])) changes.push({ date: row.date, times });
  }
  return changes;
}

/**
 * seasons: [{ prayer, from, to, minutes }] set the Iqamah on the days they cover, ahead of any other
 * method. On a day when that would fall before Athan, the normal time is used instead.
 * Prayers in daily get the exact offset after each day's Athan, unless they have a fixed time.
 * Returns one entry per row, in order:
 *   { row, week, prayers: { [prayer]: { athan, raw, iqamah, offset, min, max, fixed, moved, season } } }
 * season is 'used', 'skipped' (it would have been before Athan) or null.
 */
export function buildSchedule(rows, { prayers, weekStart, offsets, thresholds = {}, fixedTimes = {}, daily = [], seasons = [], round = DEFAULT_ROUND }) {
  const seasonFor = (row, prayer) => {
    const rule = seasons.findLast(s => s.prayer === prayer && Number.isFinite(s.minutes) && inSeason(row.date, s));
    if (!rule) return { season: null };
    return rule.minutes < row[prayer] ? { season: 'skipped' } : { season: 'used', minutes: rule.minutes };
  };
  return groupWeeks(rows, weekStart).flatMap((weekRows, week) => {
    const settings = {};
    for (const prayer of prayers) {
      const threshold = { ...DEFAULT_THRESHOLD, ...thresholds[prayer] };
      const fixed = fixedTimes[prayer]; // minutes, when the prayer has a fixed Iqamah
      const offset = offsets[prayer];
      settings[prayer] = {
        offset,
        min: offset + threshold.neg,
        max: offset + threshold.pos,
        fixed: Number.isFinite(fixed),
        ...weeklyIqamah(weekRows.filter(r => seasonFor(r, prayer).season !== 'used').map(r => r[prayer]), { offset, threshold, fixed, round }),
      };
    }
    return weekRows.map(row => ({
      row,
      week,
      prayers: Object.fromEntries(prayers.map(prayer => {
        const { offset, ...shared } = settings[prayer];
        const athan = row[prayer];
        const known = Number.isFinite(athan);
        const raw = known ? athan + offset : null;
        const { season, minutes } = seasonFor(row, prayer);
        const usual = daily.includes(prayer) && !shared.fixed ? raw : shared.iqamah;
        const iqamah = season === 'used' ? minutes : usual;
        return [prayer, {
          ...shared,
          athan,
          raw,
          iqamah,
          season,
          offset: known && iqamah !== null ? iqamah - athan : null,
        }];
      })),
    }));
  });
}
