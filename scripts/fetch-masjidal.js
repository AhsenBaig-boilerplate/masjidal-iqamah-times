// Fetch the Iqamah times published on Masjidal and write them as JSON for the page to read.
//   node scripts/fetch-masjidal.js <output.json> [previous.json]
// Runs during deploy. Masjidal's page has no documented API behind it, so any failure keeps the
// previous file and never blocks a deploy; the page shows how old the times are.
import { readFileSync, writeFileSync } from 'node:fs';
import { MASJIDAL_ID, TIMEZONE } from '../src/masjid-config.js';
import { dateInZone } from '../src/dst.js';
import { parseMonthlyPage } from '../src/published.js';
import { parseTime } from '../src/timetable-utils.js';

const MONTHS_AHEAD = 3;
const [output, previousPath] = process.argv.slice(2);
if (!output) throw new Error('Usage: node scripts/fetch-masjidal.js <output.json> [previous.json]');

const addMonths = (month, n) => {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + n, 1)).toISOString().slice(0, 7);
};

async function fetchMonth(month) {
  // Theme 3 is the layout that lists Iqamah for all five prayers, Maghrib included.
  // The page has no "show this month" option, so ask for the one after the month before
  const url = new URL('https://timing.athanplus.com/masjid/widgets/monthly');
  url.search = new URLSearchParams({ theme: '3', masjid_id: MASJIDAL_ID, action: 'next', date: `${addMonths(month, -1)}-01` });
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Masjidal answered ${res.status} for ${month}.`);
  return parseMonthlyPage(await res.text(), month, parseTime);
}

let previous = null;
try {
  const file = JSON.parse(readFileSync(previousPath, 'utf8'));
  if (file?.fetchedAt && file.days) previous = file;
} catch { /* first run, or nothing usable */ }

try {
  const days = { ...previous?.days };
  const thisMonth = dateInZone(new Date(), TIMEZONE).slice(0, 7);
  for (let i = 0; i <= MONTHS_AHEAD; i++) Object.assign(days, await fetchMonth(addMonths(thisMonth, i)));
  writeFileSync(output, JSON.stringify({ fetchedAt: new Date().toISOString(), days }));
  console.log(`Masjidal: ${Object.keys(days).length} days, ${thisMonth} to ${addMonths(thisMonth, MONTHS_AHEAD)} refreshed.`);
} catch (e) {
  console.log(`::warning title=Masjidal times not updated::${e.message} ${previous ? `Keeping the times from ${previous.fetchedAt}.` : 'No earlier times to keep.'}`);
  if (previous) writeFileSync(output, JSON.stringify(previous));
}
