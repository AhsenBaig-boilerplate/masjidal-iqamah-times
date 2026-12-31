// Weekly Iqamah calculation. No DOM access, so everything here is unit-testable.

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_START_INDEX = { Sunday: 0, Monday: 1, Saturday: 6 };
const SLOT = 5; // Iqamah times land on 5-minute marks
const CLOCK_CHANGE_MINUTES = 30; // Dhuhr drifts under a minute a day; a jump this big is DST

export const DEFAULT_THRESHOLD = { neg: -2, pos: 3 };

const ceilSlot = minutes => Math.ceil(minutes / SLOT) * SLOT;
const floorSlot = minutes => Math.floor(minutes / SLOT) * SLOT;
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
 * One Iqamah time for a prayer for a whole week.
 * Returns { iqamah, moved }; moved is true when it had to be pushed later to clear an Athan.
 */
export function weeklyIqamah(athanTimes, { offset, threshold, fixed }) {
  const valid = athanTimes.filter(Number.isFinite);
  const latest = Math.max(...valid);
  let iqamah;
  if (Number.isFinite(fixed)) {
    iqamah = fixed;
  } else if (valid.length) {
    // The slot must sit within [offset + neg, offset + pos] of every Athan in the week.
    const minSlot = ceilSlot(latest + offset + threshold.neg);
    const maxSlot = floorSlot(Math.min(...valid) + offset + threshold.pos);
    const preferred = Math.round((valid[0] + offset) / SLOT) * SLOT;
    // If nothing satisfies every day, keep the minimum gap after the latest Athan.
    iqamah = minSlot > maxSlot ? minSlot : Math.min(Math.max(preferred, minSlot), maxSlot);
  } else {
    return { iqamah: null, moved: false };
  }
  // Never before the Athan on any day. Settled for the week as a whole, so the time shown in the
  // merged cell is the same one each day's offset is measured from.
  if (valid.length && iqamah < latest) return { iqamah: ceilSlot(latest + SLOT), moved: true };
  return { iqamah, moved: false };
}

/**
 * Prayers in daily get the exact offset after each day's Athan, unless they have a fixed time.
 * Returns one entry per row, in order:
 *   { row, week, prayers: { [prayer]: { athan, raw, iqamah, offset, min, max, fixed, moved } } }
 */
export function buildSchedule(rows, { prayers, weekStart, offsets, thresholds = {}, fixedTimes = {}, daily = [] }) {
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
        ...weeklyIqamah(weekRows.map(r => r[prayer]), { offset, threshold, fixed }),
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
        const iqamah = daily.includes(prayer) && !shared.fixed ? raw : shared.iqamah;
        return [prayer, {
          ...shared,
          athan,
          raw,
          iqamah,
          offset: known && iqamah !== null ? iqamah - athan : null,
        }];
      })),
    }));
  });
}
