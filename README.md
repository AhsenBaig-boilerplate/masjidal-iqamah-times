# Athan & Iqamah Timetable

A static, browser-based timetable for adjusting Iqamah times. No build step and no dependencies.

## Features
- Responsive, accessible timetable UI
- Light/dark mode support
- Seasonal Iqamah times for part of the year
- Download of the dates on which Iqamah changes, for entering on Masjidal
- Browse the timetable month by month, including past months
- Two months at a time by default, with one month and all months as options
- Daylight saving card showing the next clock change and how Athan times shift
- Comparison with the Iqamah times published on Masjidal
- CSV upload and dynamic table rendering
- Modern, maintainable code structure

## Quick Start
1. Serve the folder and open it in your browser
2. All logic is in `/src/app.js` and related modules
3. Run the tests with `npm test` (Node 22 or later, nothing to install)

ES modules do not load from `file://`, so use a local server such as `python3 -m http.server`.

## Updating the timetable
`salah_timings.csv` is the published timetable. **Add new dates to it rather than replacing the file**: past months can only be browsed while their rows are still there. The tests fail if any day is missing.

Columns: `Date, Fajr, Sunrise, Zuhr, Asr, Maghrib, Isha`. Dates can be `MM/DD/YYYY` or `YYYY-MM-DD`; times can be `4:08 PM`, `4:08PM` or `16:08`.

A file uploaded in the browser is stored on that device only. It is used until a newer `salah_timings.csv` is published.

## Masjidal times
When the page opens, this month and the next are read live from the data service behind Masjidal's own widget (`src/live.js`), so a refresh always shows the latest. The service is not documented, so if it cannot be read, the daily copy below is shown instead.

The Deploy workflow reads the masjid's monthly page on Masjidal and publishes it as `masjidal_iqamah.json`. It runs on every deploy and once a day. If the page cannot be read, the last good copy stays live and the site shows how old it is. The masjid ID and time zone are in `src/masjid-config.js`.

GitHub pauses scheduled workflows in public repositories after 60 days without activity. If the times stop updating, re-enable Deploy in the Actions tab.

### Alerts
After each deploy and daily check, problems are reported in one GitHub issue labelled `masjidal-alert`: an Iqamah published before Athan, or times that have not updated for more than 2 days. The issue is updated when the problems change and closed when they are fixed.

## Defaults for every visitor
Changes made in the page are saved on that device only. To change them for everyone, edit `SEASONAL_RULES` and `DAILY_PRAYERS` in `src/masjid-config.js`, or `defaultOffsets` in `src/app.js`.
