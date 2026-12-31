// Check that the live times can be read from the site's own address, the way a browser does it.
//   node scripts/check-live.js
import { readFileSync } from 'node:fs';
import { TIMEZONE } from '../src/masjid-config.js';
import { dateInZone } from '../src/dst.js';
import { fetchLive, timingsRequest } from '../src/live.js';
import { parseDate, parseTime } from '../src/timetable-utils.js';

const ORIGIN = 'https://masjidal-iqamah-times.ahsenbaig.dev';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const apiKey = /api-key="([^"]+)"/.exec(html)[1];
const today = dateInZone(new Date(), TIMEZONE);
const [year, number] = today.split('-').map(Number);
const months = [0, 1].map(n => new Date(Date.UTC(year, number - 1 + n, 1)).toISOString().slice(0, 7));

try {
  const preflight = await fetch(timingsRequest(months[0], apiKey).url, {
    method: 'OPTIONS',
    headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'x-api-key' },
  });
  const allowed = name => preflight.headers.get(`access-control-allow-${name}`);
  console.log(`Preflight ${preflight.status}: origin ${allowed('origin')}, headers ${allowed('headers')}`);
  const { days, responses } = await fetchLive(months, apiKey, { parseDate, parseTime }, { headers: { Origin: ORIGIN } });
  console.log(`Live: ${Object.keys(days).length} days for ${months.join(' and ')}; origin ${responses[0].headers.get('access-control-allow-origin')}`);
  console.log(today, JSON.stringify(days[today]));
} catch (e) {
  console.log(`::warning title=Live Masjidal times not readable::${e.message}`);
}
