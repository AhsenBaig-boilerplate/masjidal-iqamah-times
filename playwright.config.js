import { defineConfig, devices } from '@playwright/test';

const PORT = 8126;
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    timezoneId: 'America/New_York', // not the masjid's, which must not matter
    serviceWorkers: 'block', // its requests would get past the stand-ins; offline.spec.js allows it
    channel: process.env.BROWSER_CHANNEL, // "chrome" uses the one installed here
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `node scripts/build-site.js dist --test-release=0.9.0 && node scripts/serve.js dist ${PORT}`,
    url: `http://localhost:${PORT}/version.json`,
  },
});
