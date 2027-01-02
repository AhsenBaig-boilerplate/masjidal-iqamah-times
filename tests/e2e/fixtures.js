// A page with stand-ins for every outside service, so tests need no network and never touch Masjidal.
import { test as base, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { parseCSV } from '../../src/timetable-utils.js';

export { expect };
export const CSV = readFileSync(new URL('../../salah_timings.csv', import.meta.url), 'utf8');
export const KEY = 'msj_pk_abcdefghijklmnopqrstuvwxyz0123';
export const { rows } = parseCSV(CSV);
export const GUEST = 'name=Test+Masjid&tz=Europe/London';

export const test = base.extend({
  // Fails a test when the page logs an error of its own
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(url => url.hostname !== 'localhost', route => {
      const { hostname, searchParams } = new URL(route.request().url());
      const headers = { 'access-control-allow-origin': '*' };
      if (hostname === 'geocoding-api.open-meteo.com') {
        return route.fulfill({ headers, json: { results: searchParams.get('name') === 'Lahore'
          ? [{ name: 'Lahore', admin1: 'Punjab', country: 'Pakistan', country_code: 'PK', latitude: 31.558, longitude: 74.35071, timezone: 'Asia/Karachi' }] : [] } });
      }
      if (hostname === 'files.example') return route.fulfill({ headers, contentType: 'text/csv', body: CSV });
      return route.abort(); // Masjidal and fonts: the page must do without them
    });
    await use(page);
    expect(errors).toEqual([]);
  },
});

/** Open a page at a moment in the masjid's time, with a clock the test controls. */
export async function openAt(page, path, time = '2027-01-06T14:00:00-08:00') {
  await page.clock.install({ time: new Date(time) });
  await page.goto(path);
}

/** The timetable is behind its tab; the page opens on Today. */
export const openTimetable = page => page.getByRole('tab', { name: 'Timetable' }).click();
