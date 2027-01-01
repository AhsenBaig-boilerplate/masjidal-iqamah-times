import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ATHANS, METHODS, calculatedRows, withoutSun } from '../src/calculate.js';
import { COUNTRY_METHODS, parsePlaces } from '../src/places.js';
import { readCoordinates, readFileLink, readLink, readMethod, writeLink } from '../src/settings.js';
import { parseCSV } from '../src/timetable-utils.js';

const place = (latitude, longitude, more = {}) => ({ latitude, longitude, method: 'MuslimWorldLeague', madhab: 'shafi', highLatitude: 'auto', adjust: {}, ...more });
const inOrder = row => ATHANS.every((name, i) => i === 0 || row[name] > row[ATHANS[i - 1]]);

test('calculated Athan agrees with our own timetable on every day', async () => {
  const { rows } = parseCSV(readFileSync(new URL('../salah_timings.csv', import.meta.url), 'utf8'));
  const calculated = await calculatedRows(place(36.3302, -119.2921, { method: 'NorthAmerica' }), 'America/Los_Angeles', rows[0].date, rows.at(-1).date);
  assert.deepEqual(calculated.map(r => r.date), rows.map(r => r.date));
  rows.forEach((row, i) => ATHANS.forEach(name => {
    const apart = Math.abs(calculated[i][name] - row[name]);
    assert.ok(apart <= (name === 'Asr' ? 2 : 1), `${row.date} ${name} is ${apart} minutes out`);
  }));
});

test('times are complete and in order around the world, with clock changes and across the date line', async () => {
  for (const [zone, ...at] of [['Europe/London', 51.5, -0.13], ['Asia/Karachi', 24.86, 67], ['Australia/Sydney', -33.87, 151.2], ['Pacific/Auckland', -36.85, 174.76],
    ['Pacific/Apia', -13.83, -171.77], ['Pacific/Kiritimati', 1.87, -157.4], ['Pacific/Honolulu', 21.3, -157.85], ['Europe/Oslo', 59.91, 10.75]]) {
    const rows = await calculatedRows(place(...at), zone, '2027-01-01', '2027-12-31');
    assert.equal(rows.length, 365);
    assert.ok(rows.every(inOrder), zone);
    assert.ok(rows.every(r => r.Dhuhr > 690 && r.Dhuhr < 840), `${zone}: Dhuhr is near midday on the right date`);
  }
});

test('an Isha after midnight still comes after Maghrib, and days without sunrise are reported', async () => {
  const urumqi = await calculatedRows(place(43.8, 87.6), 'Asia/Shanghai', '2027-06-21', '2027-06-21');
  assert.ok(urumqi[0].Isha > 1440 && inOrder(urumqi[0]));
  const tromso = await calculatedRows(place(69.65, 18.96), 'Europe/Oslo', '2027-06-20', '2027-06-21');
  assert.deepEqual(withoutSun(tromso), ['2027-06-20', '2027-06-21']);
});

test('the method, Asr rule, angles, adjustments and Ramadan Isha are applied', async () => {
  const on = async (more, date = '2027-05-01') => (await calculatedRows(place(21.4225, 39.8262, more), 'Asia/Riyadh', date, date))[0];
  const usual = await on({});
  for (const method of Object.keys(METHODS)) assert.ok(inOrder(await on({ method })), method);
  assert.ok((await on({ madhab: 'hanafi' })).Asr > usual.Asr + 30);
  assert.ok((await on({ method: [12, 12] })).Fajr > usual.Fajr + 15);
  assert.equal((await on({ adjust: { Fajr: 3, Isha: -2 } })).Fajr, usual.Fajr + 3);
  const gap = ({ Isha, Maghrib }) => Isha - Maghrib;
  assert.equal(gap(await on({ method: 'UmmAlQura' })), 90);
  assert.equal(gap(await on({ method: 'UmmAlQura' }, '2027-02-20')), 120, 'in Ramadan');
});

test('location and file links survive a round trip, and bad parts are reported', () => {
  const trip = link => {
    const { settings, problems } = readLink('', `#${link}`);
    assert.deepEqual(problems, []);
    const { place: samePlace, csv, source } = readLink('', `#${writeLink(settings)}`).settings;
    assert.deepEqual({ place: samePlace, csv, source }, { place: settings.place, csv: settings.csv, source: settings.source });
    return settings;
  };
  assert.deepEqual(trip('at=51.50741,-0.1278&method=12,12.5&asr-rule=hanafi&high-latitude=angle&adjust=Fajr:2,Isha:-1&name=X&tz=Europe/London').place,
    { latitude: 51.5074, longitude: -0.1278, method: [12, 12.5], madhab: 'hanafi', highLatitude: 'angle', adjust: { Fajr: 2, Isha: -1 } });
  const url = 'https://example.org/t.csv?a=1&b=2#x';
  assert.equal(trip(`csv=${encodeURIComponent(url)}&name=X`).csv, url);

  const bad = readLink('', '#at=51.5,-0.1&method=Nope&asr-rule=x&high-latitude=constructor&adjust=Fajr:99,Lunch:1');
  assert.equal(bad.problems.length, 5);
  assert.equal(bad.settings.place.method, 'MuslimWorldLeague');
  for (const link of ['at=', 'at=91,0', 'at=London', 'csv=', 'csv=javascript:alert(1)', 'csv=http://example.org/t.csv']) {
    const { settings, problems } = readLink('', `#${link}`);
    assert.ok(settings.guest && !settings.place && !settings.csv && problems.length === 1, `${link} never falls back to our masjid`);
    assert.ok(readLink('', `#${writeLink(settings)}`).settings.guest, `${link} stays another masjid's`);
  }
  assert.equal(readLink('', '#at=1,1&csv=https://example.org/t.csv').problems.length, 1, 'two sources');
  assert.deepEqual(readCoordinates('(−1, 2)'), null);
  assert.deepEqual(readCoordinates('-33.8688, 151.2093'), { latitude: -33.8688, longitude: 151.2093 });
  assert.equal(readMethod('constructor'), null);
  assert.equal(readFileLink('https://user:pass@example.org/t.csv'), null);
});

test('place search answers are read safely, and every suggested method exists', () => {
  assert.deepEqual(parsePlaces({ results: [
    { name: 'Singapore', country: 'Singapore', latitude: 1.28, longitude: 103.85, timezone: 'Asia/Singapore', country_code: 'SG' },
    { name: 'Broken', latitude: null, longitude: 1 },
  ] }), [{ label: 'Singapore', latitude: 1.28, longitude: 103.85, timeZone: 'Asia/Singapore', country: 'SG' }]);
  assert.deepEqual(parsePlaces({}), []);
  for (const method of Object.values(COUNTRY_METHODS)) assert.ok(Object.hasOwn(METHODS, method), method);
});
