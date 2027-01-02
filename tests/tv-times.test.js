import test from 'node:test';
import assert from 'node:assert/strict';
import { arabicEvent, countdown, dayTimes, drift, eventsOf, hijriLabels, instantOf, iqamahChange, isNight, nextEvent, timeInZone } from '../src/tv-times.js';

const LA = 'America/Los_Angeles';
const athan = { Fajr: 352, Sunrise: 429, Dhuhr: 721, Asr: 876, Maghrib: 894, Isha: 970 };
const entry = (iqamah = {}) => ({ row: athan, prayers: Object.fromEntries(Object.entries({ Fajr: 370, Dhuhr: 735, Asr: 890, Maghrib: 904, Isha: 990, ...iqamah }).map(([p, m]) => [p, { iqamah: m }])) });
const day = (date, more = {}) => dayTimes(date, { entry: entry(), ...more });

test('a clock time becomes the right moment, across clock changes and time zones', () => {
  assert.equal(new Date(instantOf('2027-01-06', 352, LA)).toISOString(), '2027-01-06T13:52:00.000Z');
  assert.equal(instantOf('2027-03-14', 360, LA) - instantOf('2027-03-13', 360, LA), 23 * 3600000);
  assert.equal(instantOf('2027-11-07', 360, LA) - instantOf('2027-11-06', 360, LA), 25 * 3600000);
  for (const zone of [LA, 'Asia/Karachi', 'Pacific/Auckland', 'Asia/Kathmandu', 'Europe/London']) {
    const t = timeInZone(instantOf('2027-06-30', 1455, zone), zone); // 12:15 AM the next day
    assert.deepEqual([t.date, t.hour, t.minute], ['2027-07-01', 0, 15], zone);
  }
});

test('Iqamah comes from Masjidal when usable, otherwise from the timetable', () => {
  const published = { Fajr: { athan: 352, iqamah: 375 }, Dhuhr: { athan: 721 }, Asr: { athan: 876, iqamah: 870 } };
  assert.deepEqual(day('2027-01-06', { published }).iqamah, { Fajr: 375, Dhuhr: 735, Asr: 890, Maghrib: 904, Isha: 990 });
  assert.equal(day('2027-01-06', { published, source: 'timetable' }).iqamah.Fajr, 370);
  assert.equal(dayTimes('2027-01-06', { published }), null);
});

test('Jumuah takes the place of Dhuhr Iqamah, on Fridays only', () => {
  const published = { Jumuah: [750, 790] };
  assert.deepEqual(day('2027-01-07', { published }).jumuah, []);
  const friday = eventsOf(day('2027-01-08', { published })).filter(e => e.name === 'Dhuhr');
  assert.deepEqual(friday.map(e => [e.kind, e.minutes]), [['athan', 721], ['jumuah', 750], ['jumuah', 790]]);
  assert.deepEqual(friday.slice(1).map(e => [e.number, e.of]), [[1, 2], [2, 2]]);
  assert.deepEqual(day('2027-01-08', { published, jumuah: [780] }).jumuah, [780]);
});

test('the next event follows the day, stays for its minute, and goes on to tomorrow', () => {
  const days = ['2027-01-05', '2027-01-06', '2027-01-07'].map(d => day(d));
  const at = (date, minutes, seconds = 0) => {
    const e = nextEvent(days, instantOf(date, minutes, LA) + seconds * 1000, LA);
    return [e.kind, e.name, e.date, e.now];
  };
  assert.deepEqual(at('2027-01-06', 300), ['athan', 'Fajr', '2027-01-06', false]);
  assert.deepEqual(at('2027-01-06', 352, 59), ['athan', 'Fajr', '2027-01-06', true]);
  assert.deepEqual(at('2027-01-06', 353), ['iqamah', 'Fajr', '2027-01-06', false]);
  assert.deepEqual(at('2027-01-06', 371), ['sunrise', 'Sunrise', '2027-01-06', false]);
  assert.deepEqual(at('2027-01-06', 1000), ['athan', 'Fajr', '2027-01-07', false]);
  // Yesterday's Isha after midnight comes before today's Fajr
  const late = dayTimes('2027-01-05', { entry: entry({ Isha: 1460 }) });
  assert.equal(nextEvent([late, day('2027-01-06')], instantOf('2027-01-06', 10, LA), LA).date, '2027-01-05');
  assert.equal(nextEvent([], 0, LA), null);
});

test('only a change that stays is announced', () => {
  const plan = { '2027-01-03': { Fajr: 375, Maghrib: 905 }, '2027-01-04': { Fajr: 375, Maghrib: 906 } };
  const dayOf = date => dayTimes(date, { entry: entry(plan[date] ?? (date > '2027-01-04' ? { Fajr: 375, Maghrib: 900 + Number(date.slice(8)) } : {})) });
  assert.deepEqual(iqamahChange(dayOf, '2027-01-01', 7), { date: '2027-01-03', times: { Fajr: 375 } });
  assert.equal(iqamahChange(dayOf, '2027-01-03', 7), null);
  assert.equal(iqamahChange(() => null, '2027-01-03', 7), null);
});

test('a daily Iqamah that stands still for a day is not announced, across a whole year', async () => {
  const { calculatedRows } = await import('../src/calculate.js');
  const { buildSchedule } = await import('../src/timetable-calc.js');
  const { addDays } = await import('../src/printable.js');
  const rows = await calculatedRows({ latitude: 51.5, longitude: -0.13, method: 'MuslimWorldLeague', madhab: 'shafi', highLatitude: 'auto', adjust: {} }, 'Europe/London', '2027-01-01', '2027-12-31');
  const prayers = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
  const schedule = new Map(buildSchedule(rows, { prayers, weekStart: 'Sunday', offsets: { Fajr: 20, Dhuhr: 15, Asr: 10, Maghrib: 10, Isha: 10 }, thresholds: {}, fixedTimes: {}, daily: ['Maghrib'], seasons: [], round: 5 }).map(e => [e.row.date, e]));
  const dayOf = date => dayTimes(date, { entry: schedule.get(date) });
  const seen = new Set();
  for (let date = '2027-01-02'; date < '2027-12-20'; date = addDays(date, 1)) {
    const change = iqamahChange(dayOf, date, 7);
    if (!change) continue;
    seen.add(change.date);
    assert.equal(new Date(change.date).getUTCDay(), 0, `${change.date} ${JSON.stringify(change.times)}`);
  }
  assert.ok(seen.size > 30);
  assert.ok(seen.has('2027-03-28'), 'the week clocks change');
});

test('night runs from after Isha Iqamah to before the next Fajr, also past midnight', () => {
  const on = (dates, date, minutes, more = {}, zone = LA, iqamah = {}) => isNight(dates.map(d => dayTimes(d, { entry: entry(iqamah) })), instantOf(date, minutes, zone), zone, { after: 60, before: 30, ...more });
  const dates = ['2027-01-05', '2027-01-06', '2027-01-07'];
  // Isha Iqamah is 4:30 PM (990) and Fajr 5:52 AM (352) here
  assert.deepEqual([1049, 1050, 1439].map(m => on(dates, '2027-01-06', m)), [false, true, true]);
  assert.deepEqual([0, 321, 322, 720].map(m => on(dates, '2027-01-06', m)), [true, true, false, false]);
  assert.equal(on(dates, '2027-01-06', 1049, { after: 30 }), true);
  assert.equal(on(dates, '2027-01-06', 330, { before: 10 }), true);
  // Isha after midnight: not yet night at midnight
  assert.deepEqual([30, 89, 90].map(m => on(dates, '2027-01-06', m, {}, LA, { Isha: 1470 })), [false, false, true]);
  // No times for tomorrow, or no gap between the two
  assert.equal(on(['2027-01-06'], '2027-01-06', 1200), false);
  assert.equal(on(dates, '2027-01-06', 1200, { after: 900, before: 200 }), false);
  // The night clocks change is an hour shorter, but ends at the same time
  assert.deepEqual([321, 322].map(m => on(['2027-03-13', '2027-03-14'], '2027-03-14', m)), [true, false]);
});

test('the screen stays bright on every night of Ramadan, from the first Taraweeh, unless asked', () => {
  const night = (date, more) => isNight([day(date), day(new Date(Date.parse(date) + 86400000).toISOString().slice(0, 10))], instantOf(date, 1300, LA), LA, { after: 60, before: 30, ...more });
  const first = Array.from({ length: 40 }, (_, i) => new Date(Date.UTC(2027, 0, 25 + i)).toISOString().slice(0, 10)).find(d => hijriLabels(d).english.startsWith('Ramadan 1,'));
  const before = n => new Date(Date.parse(first) - n * 86400000).toISOString().slice(0, 10);
  assert.deepEqual([night(before(2)), night(before(1)), night(first)], [true, false, false]);
  assert.equal(night(first, { ramadan: true }), true);
  assert.equal(night(before(1), { hijri: -1 }), true, 'Ramadan a day later');
});

test('the picture moves one step at a time, evenly, over the whole day', () => {
  const places = Array.from({ length: 1440 }, (_, m) => drift(m));
  for (const axis of [0, 1]) {
    assert.ok(places.every((p, i) => Math.abs(p[axis]) <= 1.0001 && Math.abs(p[axis] - places[(i + 1) % 1440][axis]) < 0.34));
    assert.ok(Math.abs(places.reduce((sum, p) => sum + p[axis], 0)) < 0.01);
  }
  assert.equal(new Set(places.map(p => p.map(n => n.toFixed(2).replace('-0.00', '0.00')).join())).size, 49);
});

test('events are named in Arabic', () => {
  assert.equal(arabicEvent({ kind: 'athan', name: 'Dhuhr' }), 'أذان الظهر');
  assert.equal(arabicEvent({ kind: 'iqamah', name: 'Isha' }), 'إقامة العشاء');
  assert.equal(arabicEvent({ kind: 'jumuah', name: 'Dhuhr', number: 2, of: 3 }), 'الجمعة الثانية');
  assert.equal(arabicEvent({ kind: 'jumuah', name: 'Dhuhr', number: 1, of: 1 }), 'الجمعة');
  assert.equal(arabicEvent({ kind: 'sunrise', name: 'Sunrise' }), 'الشروق');
});

test('countdown and Hijri date', () => {
  assert.deepEqual([3849000, 249000, 400, -5].map(countdown), ['1:04:09', '4:09', '0:01', '0:00']);
  assert.deepEqual(hijriLabels('2027-01-02'), { english: 'Rajab 24, 1448 AH', arabic: 'السبت ٢٤ رجب ١٤٤٨ هـ' });
  assert.deepEqual(hijriLabels('2027-01-02', -1), { english: 'Rajab 23, 1448 AH', arabic: 'السبت ٢٣ رجب ١٤٤٨ هـ' }, 'the weekday stays');
  const months = new Set(Array.from({ length: 360 }, (_, i) => hijriLabels('2026-07-01', i).english.replace(/ \d+, .*/, '')));
  assert.equal(months.size, 12);
});
