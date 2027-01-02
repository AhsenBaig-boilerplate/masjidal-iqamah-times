// Athan times worked out from a place, for masjids that are not on Masjidal. The astronomy is done by
// Adhan (vendor/adhan.js), which is only loaded when a place is used. No DOM access.
const version = new URL(import.meta.url).search;
const { dateInZone } = await import(`./dst.js${version}`);

/** Calculation methods by Adhan's own names. */
export const METHODS = {
  MuslimWorldLeague: 'Muslim World League',
  NorthAmerica: 'North America (ISNA)',
  MoonsightingCommittee: 'Moonsighting Committee',
  Egyptian: 'Egyptian General Authority',
  Karachi: 'University of Islamic Sciences, Karachi',
  UmmAlQura: 'Umm al-Qura, Makkah',
  Dubai: 'Dubai',
  Kuwait: 'Kuwait',
  Qatar: 'Qatar',
  Singapore: 'Singapore, Malaysia, Indonesia',
  Tehran: 'Institute of Geophysics, Tehran',
  Turkey: 'Turkey (Diyanet, approximate)',
};
export const HIGH_LATITUDE = {
  auto: 'Automatic',
  middle: 'Middle of the night',
  seventh: 'One seventh of the night',
  angle: 'By twilight angle',
};
export const ATHANS = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];

const DAY_MS = 24 * 60 * 60 * 1000;
const hijriMonth = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { timeZone: 'UTC', month: 'numeric' });
const isRamadan = date => Number(hijriMonth.formatToParts(date).find(p => p.type === 'month').value) === 9;

/** What a place's method is called: one of METHODS, or the angles typed for it. */
export const methodLabel = ({ method }) => (Array.isArray(method) ? `angles of ${method[0]}° for Fajr and ${method[1]}° for Isha` : `the ${METHODS[method]} method`);

function parametersFor({ CalculationMethod, HighLatitudeRule, Madhab }, { latitude, method, madhab, highLatitude, adjust }) {
  const params = Array.isArray(method) ? CalculationMethod.Other() : CalculationMethod[method]();
  if (Array.isArray(method)) [params.fajrAngle, params.ishaAngle] = method;
  params.madhab = madhab === 'hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  // Adhan's own recommendation, for both hemispheres
  const rule = highLatitude !== 'auto' ? highLatitude : Math.abs(latitude) > 48 ? 'seventh' : 'middle';
  params.highLatitudeRule = { middle: HighLatitudeRule.MiddleOfTheNight, seventh: HighLatitudeRule.SeventhOfTheNight, angle: HighLatitudeRule.TwilightAngle }[rule];
  for (const [name, minutes] of Object.entries(adjust)) params.adjustments[name.toLowerCase()] = minutes;
  return params;
}

/**
 * Timetable rows for every day from one "YYYY-MM-DD" to another, like those parseCSV returns. Minutes
 * count from midnight of the row's own date, so an Isha after midnight is above 1440. A time that does
 * not occur, where the sun does not rise or set that day, is NaN.
 */
export async function calculatedRows(place, timeZone, from, to) {
  const adhan = await import(`../vendor/adhan.js${version}`);
  const coordinates = new adhan.Coordinates(place.latitude, place.longitude);
  const usual = parametersFor(adhan, place);
  const ramadan = parametersFor(adhan, place);
  // Umm al-Qura sets Isha 30 minutes later in Ramadan, which Adhan leaves to its callers
  if (place.method === 'UmmAlQura') ramadan.adjustments.isha += 30;
  const clock = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
  const minutesFrom = (midnight, time) => {
    if (Number.isNaN(time.getTime())) return NaN;
    const p = Object.fromEntries(clock.formatToParts(time).map(({ type, value }) => [type, Number(value)]));
    return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - midnight) / 60000;
  };
  // Adhan reads the date from the device's own calendar fields
  const timesOn = (time, params) => {
    const day = new Date(time);
    return new adhan.PrayerTimes(coordinates, new Date(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()), params);
  };
  // Adhan's date follows the longitude. Across the date line, as in Samoa, the local date is another one.
  const first = Date.parse(from);
  const shift = Math.round((Date.parse(dateInZone(timesOn(first, usual).dhuhr, timeZone)) - first) / DAY_MS) * DAY_MS;

  const rows = [];
  for (let time = first; time <= Date.parse(to); time += DAY_MS) {
    const date = new Date(time);
    const times = timesOn(time - shift, isRamadan(date) ? ramadan : usual);
    rows.push({ date: date.toISOString().slice(0, 10), ...Object.fromEntries(ATHANS.map(name => [name, minutesFrom(time, times[name.toLowerCase()])])) });
  }
  return rows;
}

/** Dates on which some Athan does not occur, near the poles. */
export const withoutSun = rows => rows.filter(row => ATHANS.some(name => !Number.isFinite(row[name]))).map(row => row.date);
