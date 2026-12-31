import test from 'node:test';
import assert from 'node:assert/strict';
import { clockChanges, dateInZone, daysBetween } from '../src/dst.js';
import { checkPublished, parseMonthlyPage, publishedState } from '../src/published.js';
import { parseTime } from '../src/timetable-utils.js';

const LA = 'America/Los_Angeles';
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const TIMES = ['5:52 | 6:15', '7:04', '11:58 | 12:25', '2:57 | <b>2:55</b>', '5:17 | 5:27', '6:31 | 6:30'];

function page(month, { skip, times = TIMES } = {}) {
  const [y, m] = month.split('-').map(Number);
  let rows = '';
  for (let d = 1; d <= new Date(Date.UTC(y, m, 0)).getUTCDate(); d++) {
    if (d === skip) continue;
    const cells = [`${d}, ${DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}`, d === 9 ? 'SHABAN' : 20, ...times];
    rows += `<tr class="x">${cells.map(c => `<td style="a"><b>${c}</b>&nbsp;</td>`).join('\n')}</tr>`;
  }
  return `<table><tr><td><table><tr><td>JANUARY</td></tr></table></td></tr><tr><td>JANUARY</td><td>FAJR</td></tr>${rows}</table><script>"<tr><td>1</td></tr>"</script>`;
}

test('clock changes come from the time zone database', () => {
  assert.deepEqual(clockChanges('2026-12-31', LA), [{ date: '2027-03-14', minutes: 60 }, { date: '2027-11-07', minutes: -60 }]);
  assert.equal(clockChanges('2027-03-14', LA)[0].date, '2027-03-14');
  assert.equal(clockChanges('2027-03-15', LA)[0].date, '2027-11-07');
  assert.deepEqual(clockChanges('2026-12-31', 'America/Phoenix'), []);
  assert.equal(daysBetween('2026-12-31', '2027-03-14'), 73);
  assert.equal(dateInZone(new Date('2027-01-01T05:00:00Z'), LA), '2026-12-31');
});

test('a Masjidal month is read in full, with AM and PM worked out', () => {
  const days = parseMonthlyPage(page('2027-01'), '2027-01', parseTime);
  assert.equal(Object.keys(days).length, 31);
  assert.deepEqual(days['2027-01-26'], {
    Fajr: { athan: 352, iqamah: 375 }, Dhuhr: { athan: 718, iqamah: 745 }, Asr: { athan: 897, iqamah: 895 },
    Maghrib: { athan: 1037, iqamah: 1047 }, Isha: { athan: 1111, iqamah: 1110 },
  });
  const noMaghrib = TIMES.with(4, '5:17');
  assert.deepEqual(parseMonthlyPage(page('2027-01', { times: noMaghrib }), '2027-01', parseTime)['2027-01-01'].Maghrib, { athan: 1037 });
});

test('a page that is incomplete, wrong or changed is rejected', () => {
  const parse = (html, month = '2027-01') => () => parseMonthlyPage(html, month, parseTime);
  assert.throws(parse(page('2027-01', { skip: 12 })), /found 30 of 31/);
  assert.throws(parse(page('2027-02')), /not the page for 2027-01/);
  assert.throws(parse(page('2027-01', { times: TIMES.slice(1) })), /has 5 time columns/);
  assert.throws(parse(page('2027-01', { times: ['soon', ...TIMES.slice(1)] })), /not readable/);
  assert.throws(parse('<html>Maintenance</html>'), /found 0 of 31/);
});

test('Iqamah before Athan and differing Athan times are reported as date ranges', () => {
  const day = (asr, iqamah) => ({ Asr: { athan: asr, iqamah } });
  const days = { '2027-01-24': day(895, 895), '2027-01-25': day(896, 895), '2027-01-26': day(897, 895), '2027-01-28': day(898, 895) };
  const result = checkPublished(days, [{ date: '2027-01-24', Asr: 890 }], '2027-01-01');
  assert.deepEqual(result.early, [
    { prayer: 'Asr', from: '2027-01-25', to: '2027-01-26' }, { prayer: 'Asr', from: '2027-01-28', to: '2027-01-28' }]);
  assert.deepEqual(result.mismatch, [{ prayer: 'Asr', from: '2027-01-24', to: '2027-01-24' }]);
  assert.deepEqual(checkPublished(days, [], '2027-01-29').early, []);
});

test('a published Iqamah is compared with ours, and before Athan matters most', () => {
  assert.equal(publishedState({ athan: 890, iqamah: 900 }, 900), 'ok');
  assert.equal(publishedState({ athan: 890, iqamah: 900 }, 905), 'different');
  assert.equal(publishedState({ athan: 891, iqamah: 890 }, 905), 'early');
  assert.equal(publishedState({ athan: 890 }, 905), 'ok');
  assert.equal(publishedState({}, 905), 'ok');
  assert.equal(publishedState({ athan: 890, iqamah: 900 }, null), 'ok');
});
