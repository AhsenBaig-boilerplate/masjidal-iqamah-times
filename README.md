# Athan & Iqamah Timetable (Tailwind)

This is a static browser-based timetable app styled with Tailwind CSS. All table and UI styling uses Tailwind utility classes. Ready for easy migration to Next.js or other frameworks.

## Features
- Responsive, accessible timetable UI
- Light/dark mode support (via Tailwind)
- Browse the timetable month by month, including past months
- Two months at a time by default, with one month and all months as options
- Daylight saving card showing the next clock change and how Athan times shift
- Comparison with the Iqamah times published on Masjidal
- CSV upload and dynamic table rendering
- Modern, maintainable code structure

## Quick Start
1. Serve the folder and open it in your browser (Tailwind loaded via CDN)
2. All logic is in `/src/app.js` and related modules
3. Run the tests with `npm test` (Node 22 or later, nothing to install)

ES modules do not load from `file://`, so use a local server such as `python3 -m http.server`.

## Updating the timetable
`salah_timings.csv` is the published timetable. **Add new dates to it rather than replacing the file**: past months can only be browsed while their rows are still there. The tests fail if any day is missing.

Columns: `Date, Fajr, Sunrise, Zuhr, Asr, Maghrib, Isha`. Dates can be `MM/DD/YYYY` or `YYYY-MM-DD`; times can be `4:08 PM`, `4:08PM` or `16:08`.

A file uploaded in the browser is stored on that device only. It is used until a newer `salah_timings.csv` is published.

## Masjidal times
The Deploy workflow reads the masjid's monthly page on Masjidal and publishes it as `masjidal_iqamah.json`. It runs on every deploy and once a day. If the page cannot be read, the last good copy stays live and the site shows how old it is. The masjid ID and time zone are in `src/masjid-config.js`.

GitHub pauses scheduled workflows in public repositories after 60 days without activity. If the times stop updating, re-enable Deploy in the Actions tab.

## Migrating to Next.js
- Move `/src` contents to your Next.js `pages` or `app` directory
- Install Tailwind via npm and configure `tailwind.config.js`
- Replace CDN with `@tailwind` imports in your CSS

---

**For development, use the CDN. For production, use Tailwind CLI or PostCSS for optimal performance.**
