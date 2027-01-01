// Print a report of problems with the times published on Masjidal and with our timetable, or nothing.
//   node scripts/check-masjidal.js <masjidal_iqamah.json>
import { existsSync, readFileSync } from 'node:fs';
import { TIMEZONE } from '../src/masjid-config.js';
import { dateInZone, daysBetween } from '../src/dst.js';
import { checkPublished } from '../src/published.js';
import { dateLabel } from '../src/timetable-layout.js';
import { parseCSV } from '../src/timetable-utils.js';

const TIMETABLE_NOTICE_DAYS = 120; // time to add the next year
const MAX_AGE_DAYS = 2; // one missed day can be a passing fault
const path = process.argv[2];
const today = process.env.TODAY || dateInZone(new Date(), TIMEZONE);
const range = r => `- **${r.prayer}:** ${r.from === r.to ? dateLabel(r.from) : `${dateLabel(r.from)} to ${dateLabel(r.to)}`}`;
const report = [];
const { rows } = parseCSV(readFileSync(new URL('../salah_timings.csv', import.meta.url), 'utf8'));

if (!existsSync(path)) {
  report.push('### Masjidal times could not be read', 'There are no earlier times to fall back on. See the log of the latest Deploy run.');
} else {
  const { fetchedAt, days } = JSON.parse(readFileSync(path, 'utf8'));
  const { early, mismatch } = checkPublished(days, rows, today);
  if (early.length) report.push('### Iqamah is published before Athan', 'Correct these on Masjidal:', early.map(range).join('\n'));
  if (mismatch.length) report.push('### Athan differs from our timetable', mismatch.map(range).join('\n'));
  const fetched = dateInZone(new Date(fetchedAt), TIMEZONE);
  if (daysBetween(fetched, today) > MAX_AGE_DAYS) {
    report.push('### Masjidal times have stopped updating', `They were last read on ${dateLabel(fetched)}. See the log of the latest Deploy run.`);
  }
}

const lastDay = rows[rows.length - 1].date;
if (daysBetween(today, lastDay) < TIMETABLE_NOTICE_DAYS) {
  report.push('### The timetable is running out', `\`salah_timings.csv\` ends on ${dateLabel(lastDay)}. Add the next dates to it.`);
}
if (report.length) console.log(report.join('\n\n'));
