import { GUEST, expect, openAt, test } from './fixtures.js';

/** Make the server say that another build is live. */
const publish = (page, build) => page.route('**/version.json*', route => route.fulfill({ json: { build, version: '9.9.9' } }));

test('the footer names the version, and says when it is up to date', async ({ page }) => {
  await openAt(page, '/');
  await expect(page.locator('.version-bar')).toContainText(/Version \d+\.\d+\.\d+/);
  await page.clock.runFor('00:04');
  await expect(page.locator('.version-status')).toContainText('Up to date, checked at');
  await page.getByRole('button', { name: "What's new" }).click();
  await expect(page.locator('.version-notes')).toContainText('Version 1.0.0');
  await expect(page.locator('.version-notes')).not.toContainText('**');
});

test('a page nobody is using moves to a new version, once, and keeps its settings', async ({ page }) => {
  await publish(page, 'newbuild');
  await openAt(page, `/#at=51.5074,-0.1278&${GUEST}&view=embed`);
  await page.clock.runFor('00:04');
  await page.waitForURL(/\?v=newbuild#at=51\.5074/);
  // The server here still sends the old page, as a slow one might
  await page.clock.runFor('11:00');
  await expect(page.locator('.today-row').first()).toBeVisible();
  expect(page.url()).toContain('?v=newbuild#at=51.5074');
});

test('a page in use offers the update and loses nothing', async ({ page }) => {
  await publish(page, 'newbuild');
  await openAt(page, '/setup.html');
  await page.getByLabel('Masjid name').fill('Masjid Noor');
  await page.clock.runFor('20:00');
  await expect(page.getByText('A new version of this page is ready')).toBeVisible();
  await expect(page.getByLabel('Masjid name')).toHaveValue('Masjid Noor');
  await page.getByRole('button', { name: 'Update now' }).click();
  await page.waitForURL(/\?v=newbuild/);
});

test('an earlier version keeps the settings, shows current times and leads back', async ({ page, request }) => {
  await openAt(page, '/#round=15');
  await page.getByLabel('Use version').selectOption('v/0.9.0/');
  await page.waitForURL(/\/v\/0\.9\.0\/#round=15$/);
  await expect(page.getByText('This is version 0.9.0')).toBeVisible();
  await expect(page.locator('.today-row').first()).toContainText('Wed');
  for (const file of ['salah_timings.csv', 'src/masjid-config.js']) {
    expect(await (await request.get(`/v/0.9.0/${file}`)).text()).toBe(await (await request.get(`/${file}`)).text());
  }
  await publish(page, 'newbuild');
  await page.clock.runFor('20:00');
  expect(page.url()).toContain('/v/0.9.0/'); // never moves by itself
  await page.getByRole('button', { name: 'Go to the latest' }).click();
  await page.waitForURL(url => !url.pathname.includes('/v/') && url.hash === '#round=15');
});
