import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { formatTime, parseCSV, parseDate, parseTime } from '../src/timetable-utils.js';
import { SEASONAL_RULES } from '../src/masjid-config.js';
import { OFFSET_ICONS, findMarks, offsetFeedback } from '../src/timetable-layout.js';
import { publishedState } from '../src/published.js';
import { buildSchedule, dayOfWeek, groupWeeks, inSeason, iqamahChanges, weekStartOf, weeklyIqamah } from '../src/timetable-calc.js';

const HEADER = 'Date,Fajr,Sunrise,Zuhr,Asr,Maghrib,Isha';
const TIMES = '5:42 AM,6:53 AM,12:47 PM,4:08 PM,6:40 PM,7:51 PM';
const prayers = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
const offsets = { Fajr: 20, Dhuhr: 15, Asr: 10, Maghrib: 10, Isha: 10 };
const published = parseCSV(readFileSync(new URL('../salah_timings.csv', import.meta.url), 'utf8'));

test('parseTime reads the formats spreadsheets produce', () => {
  for (const s of ['4:08 PM', '4:08PM', '04:08 pm', '4:08 p.m.', '16:08', '16:08:00', '4:08:00 PM']) {
    assert.equal(parseTime(s), 16 * 60 + 8, s);
  }
  assert.equal(parseTime('12:05 AM'), 5);
  assert.equal(parseTime('12:05 PM'), 725);
  assert.equal(parseTime('1:05', 'Dhuhr'), 785);
  assert.equal(parseTime('4:08', 'Asr'), 968);
  assert.equal(parseTime('5:42', 'Fajr'), 342);
  for (const s of ['', undefined, 'abc', '25:00', '4:75 PM', '13:00 PM']) assert.ok(Number.isNaN(parseTime(s)), String(s));
});

test('formatTime wraps past midnight and hides unreadable values', () => {
  assert.equal(formatTime(0), '12:00 AM');
  assert.equal(formatTime(785), '1:05 PM');
  assert.equal(formatTime(24 * 60 + 5), '12:05 AM');
  assert.equal(formatTime(NaN), '');
  assert.equal(formatTime(null), '');
});

test('parseDate keeps the calendar date and rejects impossible ones', () => {
  for (const s of ['10/01/2026', '10/1/2026', '2026-10-01', '2026-10-01T00:00:00Z', '10/1/26', 'Oct 1, 2026', '1-Oct-26']) {
    assert.equal(parseDate(s), '2026-10-01', s);
  }
  assert.equal(parseDate('02/30/2027'), null);
  assert.equal(parseDate(''), null);
});

test('parseCSV accepts BOM, quotes, semicolons, CRLF, header case and blank rows', () => {
  const row = `10/01/2026,${TIMES}`;
  const quote = line => line.split(',').map(c => `"${c}"`).join(',');
  const variants = {
    bom: `\uFEFF${HEADER}\n${row}`,
    quotes: `${quote(HEADER)}\n${quote(row)}`,
    semicolons: `${HEADER}\n${row}`.replaceAll(',', ';'),
    crlf: `${HEADER}\r\n${row}\r\n,,,,,,\r\n`,
    upper: `${HEADER.toUpperCase()}\n${row}`,
  };
  for (const [name, text] of Object.entries(variants)) {
    const { rows, warnings } = parseCSV(text);
    assert.equal(rows.length, 1, name);
    assert.deepEqual(rows[0], { date: '2026-10-01', Fajr: 342, Sunrise: 413, Dhuhr: 767, Asr: 968, Maghrib: 1120, Isha: 1191 }, name);
    assert.deepEqual(warnings, [], name);
  }
});

test('parseCSV sorts, detects day-first dates and reports problems', () => {
  const { rows, warnings } = parseCSV(`${HEADER}\n13/01/2027,${TIMES}\n02/01/2027,${TIMES}\nnope,${TIMES}`);
  assert.deepEqual(rows.map(r => r.date), ['2027-01-02', '2027-01-13']);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /Line 4/);
  assert.throws(() => parseCSV('a,b\n1,2'), /Missing columns/);
  assert.throws(() => parseCSV(''), /empty/);
  assert.throws(() => parseCSV(HEADER), /No rows/);
});

test('the published timetable has every day, readable and in prayer order', () => {
  const { rows, warnings } = published;
  assert.deepEqual(warnings, []);
  const day = r => Date.parse(r.date) / 86400000;
  for (let i = 1; i < rows.length; i++) assert.equal(day(rows[i]) - day(rows[i - 1]), 1, `gap before ${rows[i].date}`);
  for (const r of rows) {
    const t = [r.Fajr, r.Sunrise, r.Dhuhr, r.Asr, r.Maghrib, r.Isha];
    assert.deepEqual(t, [...t].sort((a, b) => a - b), r.date);
  }
});

test('weeks follow the chosen start day', () => {
  assert.equal(weekStartOf('2026-12-31', 'Sunday'), '2026-12-27');
  assert.equal(weekStartOf('2026-12-31', 'Monday'), '2026-12-28');
  assert.equal(weekStartOf('2026-12-27', 'Monday'), '2026-12-21');
  assert.equal(weekStartOf('2027-01-01', 'Saturday'), '2026-12-26');
  assert.equal(dayOfWeek('2027-01-01'), 5);
});

test('a week with a clock change is split there', () => {
  const weeks = groupWeeks(published.rows, 'Monday');
  assert.ok(weeks.some(w => w[0].date === '2026-11-01'));
  assert.ok(weeks.some(w => w[0].date === '2027-03-14'));
});

for (const weekStart of ['Sunday', 'Monday', 'Saturday']) {
  test(`Iqamah is never before Athan, and is one time per week (${weekStart})`, () => {
    for (const fixedTimes of [{}, { Fajr: 330, Dhuhr: 750, Asr: 1020, Maghrib: 1020, Isha: 1140 }]) {
      const weekly = new Map();
      for (const { row, week, prayers: p } of buildSchedule(published.rows, { prayers, weekStart, offsets, fixedTimes })) {
        for (const prayer of prayers) {
          const { athan, iqamah, offset } = p[prayer];
          assert.ok(iqamah >= athan, `${row.date} ${prayer}`);
          assert.ok(offset < 60 || prayer in fixedTimes, `${row.date} ${prayer} offset ${offset}`);
          assert.equal(offset, iqamah - athan);
          const key = `${week}-${prayer}`;
          assert.equal(weekly.get(key) ?? iqamah, iqamah);
          weekly.set(key, iqamah);
        }
      }
    }
  });
}

test('a daily prayer keeps its exact offset, unless it has a fixed time', () => {
  const config = { prayers, weekStart: 'Sunday', offsets, daily: ['Maghrib'] };
  const schedule = buildSchedule(published.rows, config);
  for (const { row, prayers: p } of schedule) assert.equal(p.Maghrib.iqamah, row.Maghrib + 10, row.date);
  const today = schedule.find(e => e.row.date === '2026-12-31').prayers;
  assert.equal(formatTime(today.Maghrib.iqamah), '5:02 PM');
  assert.equal(formatTime(today.Dhuhr.iqamah), '12:15 PM');
  const fixed = buildSchedule(published.rows, { ...config, fixedTimes: { Maghrib: 21 * 60 } });
  assert.ok(fixed.every(e => e.prayers.Maghrib.iqamah === 21 * 60));
});

test('missing times stay blank instead of being invented', () => {
  const { rows } = parseCSV(`${HEADER}\n10/01/2026,,6:53 AM,12:47 PM,4:08 PM,6:40 PM,7:51 PM`);
  const [entry] = buildSchedule(rows, { prayers, weekStart: 'Sunday', offsets });
  assert.equal(entry.prayers.Fajr.iqamah, null);
  assert.equal(entry.prayers.Fajr.offset, null);
  assert.equal(entry.prayers.Fajr.raw, null);
});

test('seasonal times cover their dates, cross new year, and never go before Athan', () => {
  assert.ok(inSeason('2027-01-05', { from: '12-19', to: '01-16' }));
  assert.ok(!inSeason('2027-01-17', { from: '12-19', to: '01-16' }));
  assert.ok(!inSeason('2028-02-10', { from: '2027-02-08', to: '2027-03-08' }));
  const config = { prayers, weekStart: 'Sunday', offsets };
  const base = buildSchedule(published.rows, config);
  const seasons = [{ prayer: 'Isha', from: '2026-12-19', to: '2027-01-31', minutes: 18 * 60 + 30 }];
  buildSchedule(published.rows, { ...config, seasons }).forEach(({ row, prayers: p }, i) => {
    const covered = inSeason(row.date, seasons[0]);
    if (!covered) assert.equal(p.Isha.season, null, row.date);
    else if (row.Isha > 18 * 60 + 30) assert.equal(p.Isha.season, 'skipped', row.date);
    else assert.equal(p.Isha.iqamah, 18 * 60 + 30, row.date);
    assert.ok(p.Isha.iqamah >= row.Isha, row.date);
    assert.equal(p.Fajr.iqamah, base[i].prayers.Fajr.iqamah);
  });
});

test('the default seasonal rules are valid and never skipped', () => {
  const seasons = SEASONAL_RULES.map(r => ({ ...r, minutes: parseTime(r.time) }));
  assert.ok(seasons.every(s => prayers.includes(s.prayer) && Number.isFinite(s.minutes) && s.from.length === s.to.length));
  for (const { row, prayers: p } of buildSchedule(published.rows, { prayers, weekStart: 'Sunday', offsets, seasons })) {
    for (const prayer of prayers) assert.notEqual(p[prayer].season, 'skipped', `${row.date} ${prayer}`);
  }
});

test('the export lists every change and nothing else', () => {
  const entries = buildSchedule(published.rows, { prayers, weekStart: 'Sunday', offsets });
  const names = ['Fajr', 'Dhuhr', 'Asr', 'Isha'];
  const changes = iqamahChanges(entries, names, '2026-12-31');
  assert.equal(changes[0].date, '2026-12-31');
  // Carrying each change forward, as Masjidal does, must give back every day
  let current = -1;
  for (const { row, prayers: p } of entries.filter(e => e.row.date >= '2026-12-31')) {
    if (changes[current + 1]?.date === row.date) current++;
    for (const n of names) assert.equal(changes[current].times[n], p[n].iqamah, `${row.date} ${n}`);
  }
  assert.equal(current, changes.length - 1);
});

test('each page preloads exactly the modules it imports', () => {
  const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
  const used = new Set();
  for (const page of ['index', 'print', 'setup', 'tv']) {
    const html = read(`${page}.html`);
    const listed = /\[('[^\]]*)\]/.exec(html)[1].match(/[\w-]+/g).sort();
    const found = new Set();
    const visit = name => {
      if (found.has(name)) return;
      found.add(name);
      for (const [, next] of read(`src/${name}.js`).matchAll(/import\(`\.\/([\w-]+)\.js/g)) visit(next);
    };
    visit(/\.\/src\/([\w-]+)\.js\?v=' \+ window/.exec(html)[1]);
    assert.deepEqual(listed, [...found].sort(), page);
    assert.ok(html.includes("version = 'dev';") && html.includes('.css?v=dev"'), `build-site.js stamps these in ${page}`);
    found.forEach(name => used.add(name));
  }
  assert.deepEqual([...used].sort(), readdirSync(new URL('../src/', import.meta.url)).map(f => f.replace(/\.js$/, '')).sort());
});

test('weekly rounding never goes below the Early limit, then stays as close to the offset as it can', () => {
  const threshold = { neg: -2, pos: 3 };
  const cases = [
    // [first Athan, last Athan, offset, expected]
    ['5:48 AM', '5:50 AM', 20, '6:10 AM'],
    ['12:07 PM', '12:09 PM', 15, '12:25 PM'],
    ['2:48 PM', '2:54 PM', 10, '3:05 PM'], // 3:00 would be 6 minutes after Athan on the last day
    ['6:23 PM', '6:28 PM', 10, '6:40 PM'], // 6:35 would be 7 minutes
    ['5:01 AM', '5:09 AM', 20, '5:30 AM'], // 5:25 would be 16 minutes
    ['6:00 AM', '6:00 AM', 20, '6:20 AM'],
    ['6:02 AM', '6:02 AM', 20, '6:20 AM'],
    ['6:03 AM', '6:03 AM', 20, '6:25 AM'],
  ];
  for (const [first, last, offset, expected] of cases) {
    const a = parseTime(first);
    const z = parseTime(last);
    for (const week of [[a, z], [z, a]]) { // Athan getting later or earlier makes no difference
      assert.equal(formatTime(weeklyIqamah(week, { offset, threshold }).iqamah), expected, `${first} to ${last}`);
    }
  }
});

test('for every week, prayer and setting, Early holds and no allowed multiple of 5 oversteps Late less', () => {
  let checked = 0;
  for (const weekStart of ['Sunday', 'Monday', 'Saturday']) {
    for (const week of groupWeeks(published.rows, weekStart)) {
      for (const prayer of prayers) {
        const athan = week.map(r => r[prayer]);
        const [low, high] = [Math.min(...athan), Math.max(...athan)];
        for (const offset of [0, 5, 10, 15, 20, 30]) {
          for (const threshold of [{ neg: -2, pos: 3 }, { neg: -2, pos: 2 }, { neg: 0, pos: 5 }, { neg: -5, pos: 0 }]) {
            const { iqamah, moved } = weeklyIqamah(athan, { offset, threshold });
            const least = Math.max(offset + threshold.neg, Math.min(offset, 5));
            const overstep = slot => Math.max(0, slot - low - offset - threshold.pos);
            const label = `${week[0].date} ${prayer} +${offset}`;
            assert.equal(iqamah % 5, 0, label);
            assert.ok(iqamah - high >= least, `${label}: ${iqamah - high} min after the latest Athan`);
            assert.equal(moved, false, label);
            assert.ok(overstep(iqamah) <= overstep(iqamah + 5), label);
            if (iqamah - 5 - high >= least) assert.ok(overstep(iqamah) <= overstep(iqamah - 5), label);
            checked++;
          }
        }
      }
    }
  }
  assert.ok(checked > 30000);
});

test('every Offset icon is explained in the key', () => {
  const range = { min: 8, max: 13 };
  const icons = [
    { ...range, offset: 10 }, { ...range, offset: 7 }, { ...range, offset: 14 },
    { season: 'used' }, { season: 'skipped' }, { fixed: true, moved: true },
  ].map(p => offsetFeedback(p).icon);
  assert.deepEqual(new Set(icons), new Set(Object.keys(OFFSET_ICONS)));
  assert.equal(offsetFeedback({ season: 'used' }).icon, '📌');
});

test('each mark counts its days once, and names every prayer on them', () => {
  const at = (iqamah, offset) => ({ iqamah, offset, min: 5, max: 15 });
  const entries = [['2027-01-05', 10, 20], ['2027-01-06', 20, 20], ['2027-01-07', 10, null]]
    .map(([date, fajr, asr]) => ({ row: { date }, prayers: { Fajr: at(370, fajr), Asr: at(900, asr) } }));
  const published = { '2027-01-06': { Fajr: { athan: 352, iqamah: 350 }, Asr: { athan: 880, iqamah: 905 } }, '2027-01-07': { Fajr: { athan: 352, iqamah: 370 } } };
  const found = findMarks(entries, ['Fajr', 'Asr'], { published, publishedState, formatTime });
  const short = mark => found[mark].map(d => `${d.date.slice(8)} ${d.prayers.map(p => p.prayer)}`);
  assert.deepEqual(short('early'), ['06 Fajr']);
  assert.deepEqual(short('different'), ['06 Asr']);
  assert.deepEqual(short('➡️'), ['05 Asr', '06 Fajr,Asr']);
  assert.deepEqual(short('✅'), ['05 Fajr', '07 Fajr']);
  assert.deepEqual(short('📌'), []);
  assert.match(found.different[0].prayers[0].note, /3:05 PM, ours is 3:00 PM/);
});
