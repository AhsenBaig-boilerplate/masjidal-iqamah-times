# Athan & Iqamah Timetable

A static, browser-based timetable for adjusting Iqamah times. The site has no packages and its source runs as it is.

## Features
- Responsive, accessible timetable UI
- Light/dark mode support
- Seasonal Iqamah times for part of the year
- Download of the dates on which Iqamah changes, for entering on Masjidal
- Browse the timetable month by month, including past months
- Two months at a time by default, with one month and all months as options
- Daylight saving card showing the next clock change and how Athan times shift
- Comparison with the Iqamah times published on Masjidal
- Printable month and Ramadan schedule
- Message announcing the next Iqamah change, ready to share
- Settings in a link, so any masjid, on Masjidal or not, can use the site or embed it
- TV screen with a countdown, for a screen in the masjid
- Opens without a connection, with the last times read
- Updates itself while left open, with a version picker and release notes
- CSV upload and dynamic table rendering
- Modern, maintainable code structure

## Quick Start
1. Serve the folder and open it in your browser
2. All logic is in `/src/app.js` and related modules
3. Run the tests with `npm test` (Node 22 or later, nothing to install)
4. Run the browser tests with `npm ci`, `npx playwright install chromium`, then `npm run test:browser`. Masjidal and other services are stand-ins there

`npm start` builds the site as it is deployed, with its versions, and serves it on http://localhost:8080.

ES modules do not load from `file://`, so use a local server such as `python3 -m http.server`.

## Updating the timetable
`salah_timings.csv` is the published timetable. **Add new dates to it rather than replacing the file**: past months can only be browsed while their rows are still there. The tests fail if any day is missing.

Columns: `Date, Fajr, Sunrise, Zuhr, Asr, Maghrib, Isha`. Dates can be `MM/DD/YYYY` or `YYYY-MM-DD`; times can be `4:08 PM`, `4:08PM` or `16:08`.

A file uploaded in the browser is stored on that device only. It is used until a newer `salah_timings.csv` is published.

## Links, and use by other masjids
A link can carry every setting, so there are no accounts or files to look after. `setup.html` builds one and checks it.

Athan times come from one of three places:

- **Masjidal**, with the masjid's website key
- **A location**, calculated in the browser for this year and the next
- **A CSV file** the masjid keeps online, in the format below. Its host must let other sites read it (CORS), as GitHub does

Options follow the `#`, which keeps them out of server logs; a `?` query string works too.

| Option | Meaning | Example |
|---|---|---|
| `key` | The masjid's Masjidal website key, `msj_pk_...` | |
| `at` | Latitude and longitude, to calculate Athan | `at=51.5074,-0.1278` |
| `csv` | Link to a timetable file, `https://` only. Without `key`, `at` or `csv`, the link is for our masjid | |
| `method` | With `at`: calculation method, or Fajr and Isha angles | `method=Karachi`, `method=12,12` |
| `asr-rule` | With `at`: `shafi` or `hanafi` | `asr-rule=hanafi` |
| `high-latitude` | With `at`: `middle`, `seventh` or `angle`. Left out, it is seventh of the night above 48° and middle of the night elsewhere | |
| `adjust` | With `at`: minutes to add to Athan times | `adjust=Fajr:2,Isha:-1` |
| `widget` | Masjidal widget ID, to show its widgets | |
| `name`, `tz` | Masjid name and time zone | `tz=America/Chicago` |
| `fajr`, `dhuhr`, `asr`, `maghrib`, `isha` | Minutes after Athan, Early, Late and, if wanted, a fixed time | `isha=10,-2,3,20:00` |
| `daily` | Prayers whose Iqamah follows Athan every day, or `none` | `daily=Maghrib,Fajr` |
| `round` | Round weekly Iqamah to 5, 10, 15 or 30 minutes | `round=15` |
| `address`, `site`, `phone` | Shown on printed sheets | |
| `jumuah` | Jumuah, one time or several, for the TV screen and printed sheets. Without it, the times on Masjidal are used | `jumuah=12:30 PM,1:10 PM` |
| `words` | Own spelling of prayers and headings | `words=Dhuhr:Zuhr,Suhoor:Sahur` |
| `week` | Day new times start: `Sunday`, `Monday` or `Saturday` | `week=Saturday` |
| `season` | Seasonal time, can be repeated | `season=Isha,12-19,01-16,18:30` |
| `view=embed` | Timetable only, for an iframe | |
| `theme` | `light` or `dark` | |

`METHODS` in `src/calculate.js` lists the methods. `vendor/adhan.js` is an unchanged copy of [Adhan](https://github.com/batoulapps/adhan-js) (MIT), loaded only for links with `at`. To update it, replace the code under its licence and run the tests, which compare it with our own timetable. The setup page finds cities with [Open-Meteo](https://open-meteo.com/en/docs/geocoding-api), which is free for non-commercial use; links keep the coordinates, so nothing else depends on it.

On Masjidal, the masjid must first add this site to the key's allowed domains on Masjidal. Keys starting with `msj_sk_` are private and are refused. Masjidal shares last month, this month and the next, so another masjid sees three months at a time.

## Printing
`print.html` prints a month or the Ramadan schedule on one Letter or A4 page, in color or in a separate black-and-white version.

The Ramadan schedule has five designs: Banner, Star border, Night sky, Arch and Simple. It shows Athan with the Isha Iqamah, as on the masjid's own flyers, or the Iqamah of every prayer. Jumuah takes the place of Dhuhr on Fridays, and an Isha set for several days is written once.

Iqamah on it comes from Masjidal, so enter the times there; nothing is filled in where Masjidal has none. Every text on a sheet can be changed on the page: name, contact details, title, Arabic greeting, bottom line, headings, and the Jumuah and Isha times, with a second time for after a clock change.

`RAMADAN` in `src/masjid-config.js` holds the start date once announced, suhoor, Taraweeh, Eid, a note and the design for everyone. The same can be changed on the page, which keeps it in its link.

## TV screen
`tv.html` is for a screen left on in the masjid. Move the pointer, touch the screen or press a key on the remote for its options: full screen, Hijri date, Jumuah, a message, seconds and theme. They are kept in the address, so "Copy link for the TV" opens it the same way there. It works with another masjid's settings link too.

| Option | Meaning | Example |
|---|---|---|
| `hijri` | Days to move the Hijri date, -2 to 2 | `hijri=-1` |
| `jumuah` | Jumuah, instead of the times on Masjidal | `jumuah=12:30 PM,1:10 PM` |
| `note` | Message at the bottom | |
| `from=timetable` | Our Iqamah, instead of the one on Masjidal | |
| `seconds=1` | Clock with seconds | |
| `contrast=high` | White and yellow on black, for a bright room or low vision | |
| `night` | `dim` (standard), `black` or `off` | `night=black` |
| `night-after` | Minutes after Isha Iqamah that night starts, 60 if left out | `night-after=90` |
| `night-before` | Minutes before Fajr Athan that it ends, 30 if left out | `night-before=45` |
| `night-ramadan=1` | Night also in Ramadan; otherwise the screen stays bright for Taraweeh | |

**Iqamah is the one published on Masjidal**, so the screen matches the Masjidal app. Our own is shown where Masjidal has none, or has one before Athan. New times are announced up to 7 days ahead, except for prayers that move with Athan every day.

The screen reads the times every 10 minutes, updates itself, asks the browser to keep the display on and moves the picture a little every minute, within its margins, to avoid burn-in. At night it wakes for a minute when someone uses it, and it stays bright while the device's clock is wrong, so that the warning shows. A black screen does not turn the TV off. It warns when the device's clock is more than 2 minutes off, or when times could not be read for 45 minutes.

Nothing on the site is told by color alone, and `tests/contrast.test.js` checks the colors as people with each kind of color blindness see them. Keep both when changing colors.

## Without a connection
`sw.js` keeps a copy of the pages and code of the version in use. Pages always come from the network when there is one. `src/data.js` keeps the last timetable and Masjidal times that were read on the device, and each page says when it is using them.

## Clock changes and dark mode
When clocks change, the timetable has a heading at that date, and printed sheets group the days under "Standard time" and "Daylight saving time". Dates come from the time zone, so none are hard-coded.

Every page has a light, dark and system theme, remembered on the device (`src/theme.js`). The Masjidal cards follow it through the `dark` class in their own markup; if Masjidal changes that, they go back to the setting in Masjidal. Printed sheets are always light.

## Versions and releases
To release, change the number in `VERSION` and add a `## 1.2.0 (May 1, 2027)` section to `CHANGELOG.md` in a pull request. When it is merged, Deploy tags that commit as `v1.2.0`. Changes merged without a new number are live at once too; list them under `## Unreleased`.

The site is always the latest `main`. `scripts/build-site.js` also publishes every release, up to the last 20, under `/v/<version>/` for the version picker. **Releases keep their own code but never their own times**: each deploy gives them today's `salah_timings.csv`, Masjidal copy and `src/masjid-config.js`. A release that needs a setting `masjid-config.js` no longer has is left out, with a warning in the Deploy log, so add settings there rather than renaming them.

An open page checks for a new version every 5 minutes. It moves to it by itself when nobody has used it for 2 minutes and nothing typed would be lost, and otherwise offers a button. It reads the times again every 15 minutes and moves to the next day at midnight. Earlier versions never update themselves.

To undo a release for everyone, run the Rollback workflow.

## Masjidal times
When the page opens, this month and the next are read live from the data service behind Masjidal's own widget (`src/live.js`), and again every 15 minutes, so an open page stays current. The service is not fully documented, so if it cannot be read, the daily copy below is shown instead.

The Deploy workflow publishes a copy as `masjidal_iqamah.json`, on every deploy and once a day. It reads this month and the next with the website key, and later months from Masjidal's older public page, which goes by masjid ID. If neither can be read, the last good copy stays live and the site shows how old it is. The masjid ID and time zone are in `src/masjid-config.js`.

GitHub pauses scheduled workflows in public repositories after 60 days without activity. If the times stop updating, re-enable Deploy in the Actions tab.

### Alerts
After each deploy and daily check, problems are reported in one GitHub issue labelled `masjidal-alert`: an Iqamah published before Athan, an Athan that differs from our timetable, times that have not updated for more than 2 days, or a timetable that ends within 120 days. The issue is updated when the problems change and closed when they are fixed.

## Defaults for every visitor
Changes made in the page are saved on that device only. To change them for everyone, edit `SEASONAL_RULES`, `DAILY_PRAYERS` or `DEFAULT_OFFSETS` in `src/masjid-config.js`.
