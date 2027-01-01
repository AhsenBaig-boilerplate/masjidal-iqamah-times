// Fetch the Iqamah times published on Masjidal and write them as JSON for the page to read.
//   node scripts/fetch-masjidal.js <output.json> [previous.json]
// Runs during deploy. This month and the next are read with the website key, as the page itself does.
// The older public page, which goes by masjid ID, fills in the months after that while it lasts, and
// stands in if the key cannot be used. A failure keeps the previous times and never blocks a deploy;
// the page shows how old they are.
import { readFileSync, writeFileSync } from 'node:fs';
import { MASJIDAL_ID, MASJIDAL_KEY, TIMEZONE } from '../src/masjid-config.js';
import { dateInZone } from '../src/dst.js';
import { addMonths, fetchLive } from '../src/live.js';
import { parseMonthlyPage } from '../src/published.js';
import { parseDate, parseTime } from '../src/timetable-utils.js';

const MONTHS_AHEAD = 3;
const ORIGIN = 'https://masjidal-iqamah-times.ahsenbaig.dev'; // the key only works for the site's own address
const [output, previousPath] = process.argv.slice(2);
if (!output) throw new Error('Usage: node scripts/fetch-masjidal.js <output.json> [previous.json]');

async function fetchPage(month) {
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

const warn = (title, message) => console.log(`::warning title=${title}::${message}`);
const days = { ...previous?.days };
const thisMonth = dateInZone(new Date(), TIMEZONE).slice(0, 7);
const months = Array.from({ length: MONTHS_AHEAD + 1 }, (_, i) => addMonths(thisMonth, i));
const [current, later] = [months.slice(0, 2), months.slice(2)];

try {
  try {
    Object.assign(days, (await fetchLive(current, MASJIDAL_KEY, { parseDate, parseTime }, { headers: { Origin: ORIGIN } })).days);
  } catch (e) {
    warn('Masjidal key could not be used', `${e.message} Trying the public page instead.`);
    const pages = await Promise.all(current.map(fetchPage));
    Object.assign(days, ...pages);
  }
  for (const month of later) {
    try {
      Object.assign(days, await fetchPage(month));
    } catch (e) {
      warn(`Masjidal times for ${month} not updated`, `${e.message} The site still has this month and the next.`);
    }
  }
  writeFileSync(output, JSON.stringify({ fetchedAt: new Date().toISOString(), days }));
  console.log(`Masjidal: ${Object.keys(days).length} days in the file, ${months[0]} to ${months.at(-1)} checked.`);
} catch (e) {
  warn('Masjidal times not updated', `${e.message} ${previous ? `Keeping the times from ${previous.fetchedAt}.` : 'No earlier times to keep.'}`);
  if (previous) writeFileSync(output, JSON.stringify(previous));
}
