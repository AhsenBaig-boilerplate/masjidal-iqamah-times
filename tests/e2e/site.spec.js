import { CSV, GUEST, KEY, expect, openAt, openTimetable, test } from './fixtures.js';

const today = page => page.locator('.today-row').first();
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('our timetable opens on today and fits the screen', async ({ page }) => {
  await openAt(page, '/');
  await expect(page.locator('#next-change')).toBeVisible();
  await openTimetable(page);
  await expect(today(page)).toBeInViewport();
  await expect(today(page)).toContainText('6');
  await expect(today(page)).toContainText('Wed');
  await expect(page.locator('#next-change')).toContainText('January 10, 2027');
  await expect(page.locator('#clock-change')).toContainText('March 14, 2027');
  expect(await fits(page)).toBe(true);
});

test('the key counts days, and steps through them in the table', async ({ page }) => {
  const day = iqamah => ({ Asr: { athan: 870, iqamah } });
  await page.route('**/masjidal_iqamah.json', route => route.fulfill({ json: { fetchedAt: '2027-01-06T12:00:00Z', days: {
    '2027-01-04': day(1000), '2027-01-20': day(1000), '2027-01-21': day(1000), '2027-02-10': day(800) } } }));
  await openAt(page, '/');
  await expect(page.locator('#tab-timetable')).toHaveClass(/attention/);
  await openTimetable(page);
  const differs = page.getByRole('button', { name: /^Differs from our Iqamah 3 days/ });
  await expect(page.getByRole('button', { name: 'Before Athan 1 day' })).toBeEnabled();
  await differs.click();
  await expect(differs).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.finder-day')).toContainText('Wed, January 20, 2027 (2 of 3)'); // the next one from today
  await expect(page.locator('.finder-day')).toContainText('Masjidal has 4:40 PM, ours is');
  await expect(page.locator('.found-row')).toHaveCount(3);
  await expect(page.locator('.found-now .date-cell')).toBeInViewport();
  await expect(page.locator('td.found').nth(1)).toBeInViewport();
  await page.getByRole('button', { name: 'Next day found' }).click();
  await expect(page.locator('.finder-day')).toContainText('January 21, 2027 (3 of 3)'); // inside a merged cell
  await expect(page.getByRole('button', { name: 'Previous day found' })).toBeFocused();
  expect(await fits(page)).toBe(true);
  await expect(page.getByRole('button', { name: 'Clear' })).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.locator('.found-row, .finder')).toHaveCount(0);
  await expect(differs).toBeFocused();
});

test('settings are kept, and go into the shared link', async ({ page }) => {
  await openAt(page, '/');
  const settings = () => page.locator('#open-settings').click();
  await settings();
  await page.getByLabel('Round weekly Iqamah to').selectOption('10');
  await page.reload();
  await settings();
  await expect(page.getByLabel('Round weekly Iqamah to')).toHaveValue('10');
  await openAt(page, '/#round=15');
  await expect(page.getByText('Showing settings from a link')).toBeVisible();
  await settings();
  await expect(page.getByLabel('Round weekly Iqamah to')).toHaveValue('15');
});

test('tabs work by keyboard, and the last one is opened again', async ({ page }) => {
  await openAt(page, '/');
  await expect(page.locator('#panel-timetable')).toBeHidden();
  await expect(page.getByRole('tab', { name: 'Today' })).toBeEnabled();
  await page.getByRole('tab', { name: 'Today' }).focus();
  await page.keyboard.press('ArrowLeft'); // round to the last
  await expect(page.getByRole('tab', { name: 'Print & share' })).toBeFocused();
  await expect(page.getByRole('link', { name: 'Print January 2027' })).toBeVisible();
  await expect(page.locator('#panel-today')).toBeHidden();
  expect(await fits(page)).toBe(true);
  await page.keyboard.press('ArrowLeft');
  await expect(today(page)).toBeInViewport();
  await page.reload();
  await expect(today(page)).toBeInViewport();
});

test('the month and the prayer stay in view while the table is scrolled', async ({ page }) => {
  await openAt(page, '/');
  await openTimetable(page);
  const table = page.locator('.table-container');
  const scrollTo = (day, month) => table.evaluate((t, date) => { t.scrollTop = t.querySelector(`[data-date="${date}"]`).offsetTop - 150; }, `2027-${month}-${day}`);
  const shown = () => table.evaluate(t => { // what is really on top, just below the heading
    const box = t.querySelector('thead').getBoundingClientRect();
    return document.elementFromPoint(t.getBoundingClientRect().left + 30, box.bottom + 12).textContent;
  });
  await scrollTo('20', '01');
  expect(await shown()).toBe('January 2027');
  await scrollTo('15', '02');
  expect(await shown()).toBe('February 2027');
  await page.evaluate(() => scrollTo(0, 1e6));
  expect(await page.evaluate(() => document.querySelector('.prayer-table thead').getBoundingClientRect().top - document.querySelector('.top-bar').getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(0);
  const names = await table.evaluate(t => {
    const all = [...t.querySelectorAll('thead th[colspan]')];
    const left = t.getBoundingClientRect().left + all[0].parentElement.firstElementChild.offsetWidth;
    return all.map(th => {
      t.scrollLeft = th.offsetLeft + 20; // into the middle of this prayer's columns
      const span = th.firstElementChild.getBoundingClientRect();
      return span.left >= left && span.right <= t.getBoundingClientRect().right + 1;
    });
  });
  expect(names).not.toContain(false);
});

test('the settings panel changes the timetable at once, and can undo it all', async ({ page }) => {
  await openAt(page, '/');
  await openTimetable(page);
  const weekOf = prayer => page.locator('tr.week-start', { has: page.locator('.date-cell', { hasText: /^3$/ }) }).first().locator('.iqamah-cell').nth(['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].indexOf(prayer));
  await expect(weekOf('Fajr')).toHaveText('6:15 AM');
  await page.locator('#open-settings').click();
  await expect(page.locator('#settings')).toBeVisible();
  expect(await page.evaluate(() => { const b = document.querySelector('.settings-body'); return b.scrollWidth <= b.clientWidth; })).toBe(true);
  const fajr = page.getByRole('group', { name: 'Fajr' });
  await fajr.getByRole('button', { name: '5 minutes more' }).click();
  await expect(weekOf('Fajr')).toHaveText('6:20 AM');
  await expect(page.locator('#settings-prayers summary')).toContainText('Fajr +25 · Dhuhr +15');
  await expect(fajr.locator('.limits')).toBeVisible();
  await fajr.getByRole('combobox').selectOption('fixed');
  await expect(fajr.locator('.limits')).toBeHidden();
  await fajr.locator('input[type="time"]').fill('06:45');
  await fajr.locator('input[type="time"]').blur();
  await expect(weekOf('Fajr')).toHaveText('6:45 AM');
  await page.locator('#settings-seasons summary').click();
  await expect(page.locator('#settings-prayers')).not.toHaveAttribute('open');
  await page.getByRole('button', { name: 'Remove seasonal time 1, Isha' }).click();
  await expect(page.locator('#settings-seasons summary')).toContainText('None set');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Undo all my changes' }).click();
  await expect(page.locator('#settings')).toBeHidden();
  await expect(weekOf('Fajr')).toHaveText('6:15 AM');
});

test('a masjid can be set up by city, and its link works', async ({ page }) => {
  await openAt(page, '/setup.html');
  await page.getByLabel('Your location').check();
  await page.getByLabel('Find your city').fill('Lahore');
  await page.getByRole('button', { name: 'Search' }).click();
  await page.getByRole('button', { name: 'Lahore, Punjab, Pakistan' }).click();
  await expect(page.getByLabel('Calculation method')).toHaveValue('Karachi');
  await page.getByLabel('Masjid name').fill('Masjid Noor');
  await page.getByLabel('Jumuah (optional)').fill('1:15 PM, 2 o clock');
  await page.getByRole('button', { name: 'Create my link' }).click();
  await expect(page.locator('.setup-output')).toHaveCount(0); // not times
  await page.getByLabel('Jumuah (optional)').fill('1:15 PM, 2:00 PM');
  await page.getByRole('button', { name: 'Create my link' }).click();
  await expect(page.getByText('Athan today: Fajr 5:3')).toBeVisible();
  expect(await fits(page)).toBe(true);
  for (const link of ['TV screen', 'Print a month']) {
    await page.getByRole('link', { name: link }).click();
    await expect(page.locator('.news, .facts').first()).toContainText(/1:15 PM( and |  ·  )2:00 PM/);
    await page.goBack();
    await page.getByRole('button', { name: 'Create my link' }).click();
  }
  await page.getByRole('link', { name: 'Open the timetable' }).click();
  await expect(page.getByRole('heading', { name: 'Masjid Noor' })).toBeVisible();
  await expect(today(page)).toContainText('Thu'); // already tomorrow in Lahore
});

test('other sources: a file works, a refused key says what to do', async ({ page }) => {
  await openAt(page, `/#csv=https://files.example/times.csv&name=File&tz=America/Los_Angeles`);
  await expect(today(page)).toContainText('Wed');
  await openAt(page, `/?again#key=${KEY}&${GUEST}`);
  await expect(page.getByText('Masjidal did not accept this key')).toBeVisible();
});

test('an embedded timetable shows only the timetable', async ({ page }) => {
  await openAt(page, `/#at=51.5074,-0.1278&${GUEST}&view=embed`);
  await expect(today(page)).toBeVisible();
  await expect(page.locator('.version-bar, .top-bar:visible, #settings')).toHaveCount(0);
});

for (const [sheet, hash] of [['a month', 'print=month&month=2027-03'], ...['banner', 'stars', 'night', 'arch', 'simple'].map(d => [`Ramadan (${d}), with six Jumuah times,`, `print=ramadan&start=2027-02-08&design=${d}&jumuah=12:15 PM,12:45 PM,1:15 PM,1:45 PM,2:15 PM,2:45 PM&jumuah2=1:15 PM,1:45 PM,2:15 PM,2:45 PM,3:15 PM`])]) {
  test(`${sheet} prints on one page`, async ({ page }) => {
    await openAt(page, `/print.html#${hash}`);
    await expect(page.locator('.sheet tbody tr').nth(28)).toBeVisible();
    for (const format of ['Letter', 'A4']) {
      const pdf = (await page.pdf({ format, preferCSSPageSize: false })).toString('latin1');
      expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
    }
  });
}

test('the Ramadan schedule groups equal times, says Isha once, and keeps Fridays whole', async ({ page }) => {
  await openAt(page, '/print.html#print=ramadan&start=2027-02-08&isha-time=7:30+PM');
  const rows = page.locator('.sheet tbody tr');
  await expect(page.locator('.facts')).toContainText('7:30 PM every night');
  await expect(rows.first().locator('.merged')).toHaveAttribute('rowspan', '30');
  const dhuhr = rows.first().locator('.grouped');
  await expect(dhuhr).toHaveText('12:11 PM');
  await expect(dhuhr).toHaveAttribute('rowspan', '4'); // Monday to Thursday
  const columns = await page.locator('.sheet thead th').count();
  for (const friday of await page.locator('.sheet tr.friday').all()) await expect(friday.locator('> *')).toHaveCount(columns - 1); // all but the merged Isha
  await openAt(page, '/print.html?again#print=ramadan&start=2027-02-08&times=iqamah&from=timetable');
  await expect(page.locator('.sheet tbody .iqamah.grouped').first()).toBeVisible();
});

test('every page follows dark mode', async ({ page }) => {
  for (const path of ['/#theme=dark', '/setup.html#theme=dark', '/print.html#theme=dark']) {
    await openAt(page, path);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('.version-bar')).toBeVisible();
  }
});

test('a page left open moves to the next day at midnight, and on to the next month', async ({ page }) => {
  await openAt(page, '/', '2027-01-31T23:58:00-08:00');
  await openTimetable(page);
  await expect(today(page)).toContainText('Sun');
  await expect(page.locator('#month-select')).toHaveValue('2027-01');
  await page.clock.runFor('03:00');
  await expect(today(page)).toContainText('Mon');
  await expect(page.locator('#month-select')).toHaveValue('2027-02');
});

test('a page left open picks up a changed timetable, and keeps what someone is typing', async ({ page }) => {
  let csv = CSV;
  await page.route('**/salah_timings.csv', route => route.fulfill({ contentType: 'text/csv', body: csv }));
  await openAt(page, '/');
  await openTimetable(page);
  await expect(today(page)).toBeVisible();
  const before = await today(page).innerText();
  await page.getByRole('tab', { name: 'Today' }).click();
  await page.locator('.change-message').fill('My own words');
  csv = CSV.split('\n').map(line => (/^(2027-01-06|0?1\/0?6\/(20)?27)/.test(line) ? line.replace(/\d{1,2}:\d{2}/, '5:01') : line)).join('\n');
  expect(csv).not.toBe(CSV);
  expect(before).not.toContain('5:01');
  await page.locator('#open-settings').click();
  await page.locator('#offset-Fajr').fill('2');
  await page.clock.runFor('16:00');
  await expect(page.locator('#offset-Fajr')).toHaveValue('2');
  await expect(page.locator('#offset-Fajr')).toBeFocused();
  await expect(today(page)).toContainText('5:01');
  await expect(page.locator('.change-message')).toHaveValue('My own words');
});
