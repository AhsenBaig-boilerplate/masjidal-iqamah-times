import { KEY, expect, openAt, rows, test } from './fixtures.js';

/** A Masjidal answer for the month asked for, with Iqamah n minutes after Athan. */
async function masjidal(page, after) {
  await page.route('https://api.masjidal.com/**', route => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const month = new URL(route.request().url()).searchParams.get('start_date').slice(0, 7);
    const clock = m => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m < 720 ? 'AM' : 'PM'}`;
    return route.fulfill({ headers, json: { data: { timings: rows.filter(r => r.date.startsWith(month)).map(r => ({
      date: `Day, ${new Date(r.date).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' })}`,
      salah: { fajr: clock(r.Fajr), sunrise: clock(r.Sunrise), zuhr: clock(r.Dhuhr), asr: clock(r.Asr), maghrib: clock(r.Maghrib), isha: clock(r.Isha) },
      iqamah: { ...Object.fromEntries([['fajr', 'Fajr'], ['zuhr', 'Dhuhr'], ['asr', 'Asr'], ['maghrib', 'Maghrib'], ['isha', 'Isha']].map(([k, p]) => [k, clock(r[p] + after)])), jummah1: '12:30 PM', jummah2: '1:10 PM' },
    })) } } });
  });
}
/** A server whose clock agrees with the page's; the real one is at another date. */
const rightClock = page => page.route('**/version.json*', async route => route.fulfill({ headers: { date: new Date(await page.evaluate(() => Date.now())).toUTCString() }, json: { build: 'x' } }));
const row = (page, name) => page.locator('.row', { hasText: name });
/** No part of the screen is cut off or runs into another. */
const overflows = page => page.evaluate(() => [...document.querySelectorAll('#screen, .side, .times, .next, .news, .row, .row > span, .item, h1, .clock, .count')]
  .filter(n => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== 'inline' || n.getBoundingClientRect().bottom > innerHeight + 3 || n.getBoundingClientRect().right > innerWidth + 3)
  .map(n => `${n.className || n.tagName}: ${n.textContent.slice(0, 40)}`));

test('the TV screen counts down, goes through Athan and Iqamah, and on to tomorrow', async ({ page }) => {
  await openAt(page, '/tv.html', '2027-01-06T17:50:00-08:00');
  await expect(page.locator('.clock')).toHaveText('5:50PM');
  await expect(page.locator('.dates')).toContainText('Wednesday, January 6');
  await expect(page.locator('.dates')).toContainText('Rajab 28, 1448 AH');
  await expect(page.locator('.dates .arabic')).toHaveText('الأربعاء ٢٨ رجب ١٤٤٨ هـ');
  await expect(page.locator('.next')).toContainText('Isha Athan in');
  await expect(page.locator('.next')).toContainText('أذان العشاء بعد');
  await expect(row(page, 'Maghrib')).toContainText('المغرب');
  await expect(row(page, 'Isha')).toHaveClass(/current/);
  await expect(page.locator('.count')).toHaveText('23:00');
  await page.clock.runFor('23:10');
  await expect(page.locator('.next')).toContainText('It is time for');
  await page.clock.runFor('01:00');
  await expect(page.locator('.next')).toContainText('Isha Iqamah in');
  await page.clock.runFor('20:00');
  await expect(page.locator('.row.head')).toContainText('Tomorrow');
  await expect(row(page, 'Fajr')).toHaveClass(/current/);
});

test('the TV screen shows the Iqamah and Jumuah on Masjidal, and changes ahead', async ({ page }) => {
  await masjidal(page, 11);
  await openAt(page, '/tv.html', '2027-01-08T08:00:00-08:00');
  await expect(row(page, 'Asr')).toContainText('2:52'); // 2:41 + 11; ours is 2:50
  await expect(row(page, 'Jumuah')).toContainText('12:30');
  await expect(row(page, 'Jumuah')).toContainText('الجمعة');
  await expect(page.locator('.news')).toContainText('12:30 PM · 1:10 PM');
  await openAt(page, '/tv.html?ours#from=timetable&note=Silence+phones&hijri=-1', '2027-01-08T08:00:00-08:00');
  await expect(row(page, 'Asr')).toContainText('2:50');
  await expect(page.locator('.news')).toContainText('New Iqamah from Sunday, January 10');
  await expect(page.locator('.news')).toContainText('Silence phones');
});

test('the TV screen counts down to each Jumuah in turn', async ({ page }) => {
  await openAt(page, '/tv.html#jumuah=1:45+PM,12:30+PM,1:10+PM', '2027-01-08T12:10:00-08:00');
  for (const [name, clock, wait] of [['1st', '12:30', '21:05'], ['2nd', '1:10', '40:00'], ['3rd', '1:45', '35:00']]) {
    await expect(page.locator('.next')).toContainText(`${name} Jumuah in`);
    await expect(row(page, 'Jumuah')).toContainText(clock);
    await page.clock.runFor(wait);
  }
  await expect(page.locator('.next')).toContainText('Asr Athan in');
});

test('TV options are kept in the address, and stay out of the way', async ({ page }) => {
  await openAt(page, '/tv.html');
  await expect(page.locator('.count')).toBeVisible(); // ready for keys
  await expect(page.locator('.version-bar')).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(page.locator('#open-options')).toBeFocused();
  await expect(page.locator('#options')).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(page.locator('#options')).toBeVisible();
  await expect(page.locator('#full-screen')).toBeFocused();
  await expect(page.locator('#options .version-bar')).toContainText('Version');
  await page.getByLabel('Jumuah').fill('1:30 PM');
  await page.getByLabel('Message').fill('Welcome');
  await page.keyboard.press('Tab');
  await page.locator('#tv-arabic').selectOption('0');
  await expect(page.locator('#screen .arabic')).toHaveCount(0);
  await expect(page).toHaveURL(/arabic=0/);
  await page.locator('#tv-arabic').selectOption('1');
  await page.getByLabel('Hijri date').selectOption('1');
  await expect(page).toHaveURL(/hijri=1&jumuah=1%3A30\+PM&note=Welcome/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#options')).toBeHidden();
  await expect(page.locator('.news')).toContainText('1:30 PM');
});

test('high contrast is kept in the address, and shows at once', async ({ page }) => {
  await openAt(page, '/tv.html');
  await expect(page.locator('.count')).toBeVisible(); // ready for keys
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.getByLabel('Colors').selectOption('high');
  await expect(page).toHaveURL(/contrast=high/);
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await page.reload();
  await expect(page.locator('.row.current')).toHaveCSS('background-color', 'rgb(255, 230, 0)');
  await openAt(page, '/tv.html?again');
  await expect(page.locator('html')).not.toHaveAttribute('data-contrast');
});

test('the TV screen dims after Isha, wakes when used, and is bright before Fajr', async ({ page }) => {
  const cover = page.locator('#night');
  await rightClock(page);
  await openAt(page, '/tv.html', '2027-01-06T19:29:00-08:00'); // Isha Iqamah is 6:30
  await expect(page.locator('.count')).toBeVisible();
  await expect(cover).toHaveCSS('opacity', '0');
  await page.clock.runFor('01:10');
  await expect(cover).toHaveCSS('opacity', '0.7');
  await page.keyboard.press('ArrowDown');
  await page.clock.runFor('00:01');
  await expect(cover).toHaveCSS('opacity', '0');
  await page.clock.runFor('01:05');
  await expect(cover).toHaveCSS('opacity', '0.7');
  await page.clock.fastForward('09:48:00');
  await page.clock.runFor('00:02');
  await expect(page.locator('.clock')).toContainText('5:19'); // Fajr Athan is 5:53
  await expect(cover).toHaveCSS('opacity', '0.7');
  await page.clock.runFor('04:30');
  await expect(page.locator('.clock')).toContainText('5:23');
  await expect(cover).toHaveCSS('opacity', '0');
});

test('night options are kept in the address; a wrong clock keeps the screen on', async ({ page }) => {
  await rightClock(page);
  await openAt(page, '/tv.html', '2027-01-06T20:10:00-08:00');
  await expect(page.locator('.count')).toBeVisible();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.getByLabel('At night').selectOption('black');
  await page.getByLabel('Minutes after Isha Iqamah').fill('90');
  await page.keyboard.press('Tab');
  await expect(page).toHaveURL(/night=black&night-after=90/);
  await page.keyboard.press('Escape');
  await page.clock.runFor('01:30');
  await expect(page.locator('html')).toHaveAttribute('data-night', 'black');
  await expect(page.locator('#night')).toHaveCSS('opacity', '1');
  await page.route('**/version.json*', route => route.fulfill({ headers: { date: 'Thu, 07 Jan 2027 02:00:00 GMT' }, json: { build: 'x' } }));
  await page.reload();
  await expect(page.locator('.news')).toContainText('Check the time on this device');
  await expect(page.locator('#night')).toHaveCSS('opacity', '0');
});

for (const [name, width, height] of [['1080p', 1920, 1080], ['720p', 1280, 720], ['upright', 1080, 1920], ['4:3', 1024, 768]]) {
  test(`everything fits a ${name} screen, with long names`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openAt(page, '/tv.html#at=40.71,-74.01&method=NorthAmerica&name=Islamic+Society+of+Greater+Springfield+Community+Center&tz=America/New_York&words=Maghrib:Maghreb,Dhuhr:Zuhr,Iqamah:Jamaat'
      + '&jumuah=12:15+PM,12:45+PM,1:15+PM,1:45+PM,2:15+PM,2:45+PM&seconds=1&note=Please+silence+your+phone+and+keep+the+back+rows+clear+for+families', '2027-03-12T22:30:00-05:00');
    await expect(page.locator('.count')).toBeVisible();
    await expect(page.locator('.news')).toContainText('Clocks go forward 1 hour');
    expect(await overflows(page)).toEqual([]);
  });
}

test('the Sunrise row is readable and inside its frame while it is next', async ({ page }) => {
  for (const [width, height] of [[1920, 1080], [600, 900], [1080, 1920]]) {
    await page.setViewportSize({ width, height });
    await openAt(page, `/tv.html?${width}#theme=dark`, '2027-01-06T06:40:00-08:00');
    const current = page.locator('.row.current');
    await expect(current).toContainText('Sunrise');
    await expect(current).toHaveCSS('color', 'rgb(255, 255, 255)');
    const room = await current.evaluate(row => {
      const text = document.createRange();
      text.selectNodeContents(row.querySelector('.arabic'));
      const [r, t] = [row.getBoundingClientRect(), text.getBoundingClientRect()];
      return Math.min(t.top - r.top, r.bottom - t.bottom);
    });
    expect(room).toBeGreaterThan(2);
  }
});

test('the TV screen warns about a wrong clock and about old times', async ({ page }) => {
  await masjidal(page, 11);
  await page.route('**/version.json*', route => route.fulfill({ headers: { date: 'Wed, 06 Jan 2027 22:00:00 GMT' }, json: { build: 'x' } }));
  await openAt(page, `/tv.html#key=${KEY}&name=Guest&tz=America/Los_Angeles`, '2027-01-06T14:07:00-08:00');
  await expect(page.locator('.news')).toContainText('7 minutes fast');
  await page.route('https://api.masjidal.com/**', route => route.abort());
  await page.clock.runFor('50:00');
  await expect(page.locator('.news')).toContainText('Times last read today at 2:0');
  await expect(row(page, 'Maghrib')).toContainText('4:57');
});
