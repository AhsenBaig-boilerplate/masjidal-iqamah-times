import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_OFFSETS } from '../src/masjid-config.js';
import { changeMessage, nextChange } from '../src/message.js';
import { addDays, clockPeriods, expectedRamadan, followingAthan, jumuahOnFridays, jumuahPeriods, mergedRows, printLines, printProblems, ramadanYear, readTimes } from '../src/printable.js';
import { PRAYERS, keyProblem, readLink, readWords, writeLink, writeWords } from '../src/settings.js';
import { buildSchedule } from '../src/timetable-calc.js';
import { parseCSV, parseTime } from '../src/timetable-utils.js';

const KEY = 'msj_pk_abcdefghijklmnopqrstuvwxyz0123456789';
const { rows } = parseCSV(readFileSync(new URL('../salah_timings.csv', import.meta.url), 'utf8'));
const schedule = buildSchedule(rows, { prayers: PRAYERS, weekStart: 'Sunday', offsets: DEFAULT_OFFSETS, daily: ['Maghrib'] });

test('settings survive a round trip through a link', () => {
  const settings = {
    guest: true, source: 'masjidal', key: KEY, widget: 'RfxLX5HXTn9Ql6cbvrV-p', name: 'Masjid An-Nur & Center #1', timeZone: 'America/Chicago', weekStart: 'Saturday',
    offsets: { Fajr: 25, Dhuhr: 15, Asr: 10, Maghrib: 7, Isha: 0 },
    thresholds: Object.fromEntries(PRAYERS.map(p => [p, { neg: -4, pos: 1 }])),
    overrides: { Dhuhr: { useFixed: true, all: '1:30 PM' } },
    daily: ['Fajr', 'Maghrib'], round: 15, words: { Dhuhr: 'Zuhr', Suhoor: 'Sahur' }, address: '12 Main St, Suite #4', site: 'an-nur.org', phone: '555-0100',
    seasons: [{ prayer: 'Isha', from: '12-19', to: '01-16', time: '6:30 PM' }, { prayer: 'Fajr', from: '2027-02-08', to: '2027-03-09', time: '5:45 AM' }],
  };
  const link = writeLink(settings);
  assert.deepEqual(readLink('', `#${link}`), { settings, view: null, theme: null, problems: [] });
  assert.deepEqual(readLink(`?${link}`, '').settings, settings, 'a query string works too');
  assert.ok(link.includes('dhuhr=15,-4,1,13:30') && link.includes('tz=America/Chicago'), link);
  const ours = { guest: false, weekStart: 'Sunday', offsets: DEFAULT_OFFSETS, thresholds: {}, overrides: {}, seasons: null };
  assert.equal(readLink('', `#${writeLink(ours)}`).settings.seasons, null, 'our own seasonal times still apply');
  assert.deepEqual(readLink('', `#${writeLink({ ...ours, seasons: [] })}`).settings.seasons, []);
});

test('links without settings change nothing, and bad parts fall back to the default', () => {
  assert.equal(readLink('', '').settings, null);
  assert.deepEqual(readLink('', '#view=embed&theme=dark'), { settings: null, view: 'embed', theme: 'dark', problems: [] });
  const { settings, problems } = readLink('', `#key=${KEY}&tz=Mars/Base&widget=<b>&fajr=900&asr=10,5,3&isha=8:15 PM&week=Blursday&season=Isha,13-40,01-01,20:00`);
  assert.equal(problems.length, 6);
  assert.equal(settings.timeZone, undefined);
  assert.deepEqual(settings.offsets, DEFAULT_OFFSETS);
  assert.deepEqual(settings.overrides, { Isha: { useFixed: true, all: '8:15 PM' } });
  assert.deepEqual(settings.seasons, [], "another masjid never gets our seasonal times");
});

test('a private server key is refused and never kept', () => {
  const secret = 'msj_sk_abcdefghijklmnopqrstuvwxyz';
  assert.match(keyProblem(secret), /server key/);
  assert.equal(readLink('', `#key=${secret}`).settings.key, '');
  assert.equal(keyProblem(KEY), null);
});

test('the next change is found and described', () => {
  const change = nextChange(schedule, PRAYERS.filter(p => p !== 'Maghrib'), '2027-01-15');
  assert.equal(change.date, '2027-01-17');
  const entry = schedule.find(e => e.row.date === change.date);
  const text = changeMessage({ name: 'Masjid Visalia', change, entry, prayers: PRAYERS, daily: { Maghrib: 10 } });
  assert.match(text, /^\*Masjid Visalia\*\nIqamah times from Sunday, January 17\n\n/);
  assert.match(text, /Fajr: 6:10 AM \(was 6:15 AM\)/);
  assert.match(text, /Maghrib: 5:18 PM \(Athan 5:08 PM\), then 10 minutes after Athan each day/);
  const own = changeMessage({ name: 'X', change, entry, prayers: PRAYERS, daily: { Maghrib: 10 }, words: { Maghrib: 'Magrib', Athan: 'Adhan', Isha: 'Ishaa' } });
  assert.match(own, /Magrib: 5:18 PM \(Adhan 5:08 PM\), then 10 minutes after Adhan each day\nIshaa: /);
  assert.equal(nextChange(schedule, PRAYERS, '2031-01-01'), null);
  assert.equal(nextChange([], PRAYERS, '2027-01-01'), null);
});

test('Ramadan dates are expected from the calendar, and the year holds if sighting moves them', () => {
  assert.equal(expectedRamadan('2027-01-01'), '2027-02-08');
  assert.equal(expectedRamadan('2027-02-20'), '2027-02-08', 'during Ramadan');
  assert.equal(expectedRamadan('2027-03-20'), '2028-01-28');
  for (const start of ['2027-02-07', '2027-02-08', '2027-02-09']) assert.equal(ramadanYear(start), 1448);
});

test('printed Iqamah comes from one source only, with gaps and mistakes reported', () => {
  const dates = ['2027-02-08', '2027-02-09', '2027-02-10'];
  const day = (isha, asr = 1000) => ({ Fajr: { iqamah: 400 }, Dhuhr: { iqamah: 760 }, Asr: { iqamah: asr }, Maghrib: { iqamah: 1070 }, Isha: { iqamah: isha } });
  const published = { '2027-02-07': day(1140), '2027-02-08': day(1150), '2027-02-09': day(1150, 600) };
  const lines = printLines(dates, { schedule, published, source: 'masjidal', prayers: PRAYERS, daily: ['Maghrib'] });
  assert.deepEqual(lines.map(l => l.iqamah.Isha), [1150, 1150, null]);
  assert.deepEqual(lines[0].changed, ['Isha']);
  assert.deepEqual(printProblems(lines, PRAYERS), { noAthan: [], noIqamah: ['2027-02-10'], early: ['2027-02-09'] });
  const ours = printLines(dates, { schedule, published, source: 'timetable', prayers: PRAYERS, daily: ['Maghrib'] });
  assert.deepEqual(printProblems(ours, PRAYERS), { noAthan: [], noIqamah: [], early: [] });
  assert.deepEqual(printProblems(printLines(['2040-01-01'], { schedule, source: 'timetable', prayers: PRAYERS }), PRAYERS).noAthan, ['2040-01-01']);
  assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  const jumuah = { '2027-02-11': { Jumuah: [700] }, '2027-02-12': { Jumuah: [750, 790] }, '2027-02-19': { Jumuah: [750, 790] }, '2027-02-26': { Jumuah: [810] } };
  const weeks = ['2027-02-05', '2027-02-11', '2027-02-12', '2027-02-19', '2027-02-26', '2027-03-05', '2027-03-19'];
  const found = jumuahOnFridays(weeks, jumuah, '2027-03-14');
  assert.deepEqual(found.repeated, ['2027-03-05']);
  assert.deepEqual(found.missing, ['2027-02-05', '2027-03-19'], 'never guessed backwards or past a clock change');
  assert.deepEqual(found.times['2027-03-05'], [810]);
  assert.deepEqual(jumuahPeriods(found.times), [{ from: '2027-02-12', times: [750, 790] }, { from: '2027-02-26', times: [810] }]);
  assert.deepEqual(mergedRows([5, 5, 5, 7, 7, null, null, null], 3), [3, 0, 0, 1, 1, 1, 1, 1]);
  assert.deepEqual(mergedRows([], 3), []);
  assert.deepEqual(mergedRows([5, 5, 5, 5, 5, 5], 3, 3), [3, 0, 0, 3, 0, 0], 'a clock change always splits');
  const days = ['2027-03-12', '2027-03-13', '2027-03-14', '2027-03-15', '2027-03-16'];
  assert.deepEqual(clockPeriods(days, { date: '2027-03-14', minutes: 60 }), [{ from: '2027-03-12', rows: 2, summer: false }, { from: '2027-03-14', rows: 3, summer: true }]);
  assert.deepEqual(clockPeriods(days, { date: '2027-03-12', minutes: -60 }), [{ from: '2027-03-12', rows: 5, summer: false }]);
  assert.deepEqual(clockPeriods(days, undefined), []);
});

test('Iqamah that only follows Athan is not marked as new, but a real change is', () => {
  const weekly = PRAYERS.filter(p => p !== 'Maghrib');
  const dates = Array.from({ length: 25 }, (_, i) => addDays('2027-02-04', i));
  const byDate = new Map(rows.map(r => [r.date, r]));
  const gap = { Fajr: 20, Dhuhr: 20, Asr: 10, Maghrib: 10, Isha: 10 };
  const set = { Fajr: 370, Dhuhr: 745, Asr: 910, Isha: 1125 };
  // Set times until February 5, then Athan plus a fixed gap
  const published = Object.fromEntries(dates.map(d => [d, Object.fromEntries(PRAYERS.map(p => [p, { iqamah: d < '2027-02-06' && set[p] ? set[p] : byDate.get(d)[p] + gap[p] }]))]));
  const lines = printLines(dates, { schedule, published, source: 'masjidal', prayers: PRAYERS, daily: ['Maghrib'] });
  assert.deepEqual(lines.filter(l => l.changed.length).map(l => [l.date, l.changed]), [['2027-02-06', weekly]]);
  assert.deepEqual(followingAthan(lines, weekly), ['Fajr', 'Asr', 'Isha']);
  const ours = printLines(dates, { schedule, source: 'timetable', prayers: PRAYERS, daily: ['Maghrib'] });
  assert.deepEqual(followingAthan(ours, weekly), []);
  assert.deepEqual(ours.filter(l => l.changed.length).map(l => l.date), ['2027-02-07', '2027-02-14', '2027-02-21', '2027-02-28']);
  const spring = printLines(['2027-03-14'], { schedule, source: 'timetable', prayers: PRAYERS, daily: ['Maghrib'] });
  assert.deepEqual(spring[0].changed, weekly, 'a clock change is marked');
});

test('daily prayers, rounding, words and typed times are read safely', () => {
  const read = hash => readLink('', hash);
  assert.deepEqual(read('#daily=none').settings.daily, []);
  assert.deepEqual(read('#daily=isha,FAJR,lunch').settings.daily, ['Fajr', 'Isha']);
  assert.deepEqual([read('#fajr=20').settings.daily, read('#fajr=20').settings.round], [['Maghrib'], 5], 'older links keep their meaning');
  assert.equal(read('#round=7').settings.round, 5);
  assert.equal(read('#round=7').problems.length, 1);
  assert.deepEqual(readWords('Dhuhr:Zuhr,Nope:x,Asr:,Isha:Isha,Fajr'), { Dhuhr: 'Zuhr' });
  assert.deepEqual(readWords(writeWords({ Dhuhr: 'Zu,h:r' })), { Dhuhr: 'Zu h r' });
  assert.deepEqual(readTimes('12:30 PM, 1:10 PM', 'Dhuhr', parseTime), [750, 790]);
  assert.deepEqual(readTimes('12:30 PM and 1:10 PM', 'Dhuhr', parseTime), [750, 790]);
  assert.equal(readTimes('12:30 PM, soon', 'Dhuhr', parseTime), null);
  assert.equal(readTimes('', 'Isha', parseTime), null);
});

test('weekly Iqamah can be rounded to other steps, and stays within its rules', () => {
  for (const round of [5, 10, 15, 30]) {
    const weekly = PRAYERS.filter(p => p !== 'Maghrib');
    for (const entry of buildSchedule(rows, { prayers: PRAYERS, weekStart: 'Sunday', offsets: DEFAULT_OFFSETS, daily: ['Maghrib'], round })) {
      for (const p of weekly) {
        assert.equal(entry.prayers[p].iqamah % round, 0, `${p} ${entry.row.date} ${round}`);
        assert.ok(entry.prayers[p].offset >= DEFAULT_OFFSETS[p] - 2, `${p} ${entry.row.date} ${round}`);
      }
    }
  }
});
