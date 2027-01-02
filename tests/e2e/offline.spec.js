import { expect, test as base } from '@playwright/test';

// The real service worker and the real files, with the connection cut
const test = base;
test.use({ serviceWorkers: 'allow' });

const ready = page => page.evaluate(async () => {
  await navigator.serviceWorker.ready;
  for (let i = 0; i < 100 && !(navigator.serviceWorker.controller); i++) await new Promise(r => { setTimeout(r, 50); });
  return Boolean(navigator.serviceWorker.controller);
});

test('pages opened once open again without a connection', async ({ page, context }) => {
  await context.route(url => url.hostname !== 'localhost', route => route.abort());
  await page.goto('/tv.html#note=Hello');
  await expect(page.locator('.row').nth(3)).toBeVisible();
  expect(await ready(page)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.row').nth(3)).toBeVisible();
  await expect(page.locator('.news')).toContainText('Hello');
  await page.goto('/?later=1#round=10');
  await page.getByRole('tab', { name: 'Timetable' }).click();
  await expect(page.locator('.today-row').first()).toBeVisible();
  await expect(page.getByText('The timetable could not be read just now')).toBeVisible();
  await page.goto('/tv.html#at=51.5,-0.13&name=Location&tz=Europe/London'); // needs the calculation library
  await expect(page.locator('.row').nth(3)).toBeVisible();
});

test('a release keeps its own offline copy', async ({ page, context }) => {
  await context.route(url => url.hostname !== 'localhost', route => route.abort());
  await page.goto('/');
  expect(await ready(page)).toBe(true);
  await page.goto('/v/0.9.0/');
  await expect(page.getByText('This is version 0.9.0')).toBeVisible();
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).filter(r => r.active).length)).toBe(2);
  const names = await page.evaluate(() => caches.keys());
  expect(names.filter(n => n.startsWith('site|/|'))).toHaveLength(1);
  expect(names.filter(n => n.startsWith('site|/v/0.9.0/|'))).toHaveLength(1);
});
