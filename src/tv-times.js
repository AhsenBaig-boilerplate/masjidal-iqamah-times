// What the TV screen shows: a day's times, what comes next, and changes to announce. No DOM access.
const version = new URL(import.meta.url).search;
const { addDays, hijriDate } = await import(`./printable.js${version}`);

const PRAYERS = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
const MINUTE = 60 * 1000;

/** The date and time in a time zone: { date: "YYYY-MM-DD", hour, minute, second }. */
const clocks = new Map(); // making one is slow, and the screen asks several times a second
export function timeInZone(now, timeZone) {
  if (!clocks.has(timeZone)) {
    clocks.set(timeZone, new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: 'numeric', second: 'numeric',
    }));
  }
  const p = Object.fromEntries(clocks.get(timeZone).formatToParts(now).map(({ type, value }) => [type, value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute), second: Number(p.second) };
}

/** The moment a clock in the time zone shows a date and minutes since midnight, right across clock changes too. */
export function instantOf(date, minutes, timeZone) {
  const wanted = Date.parse(date) + minutes * MINUTE;
  let guess = wanted;
  for (let i = 0; i < 2; i++) {
    const t = timeInZone(guess, timeZone);
    guess += wanted - (Date.parse(t.date) + (t.hour * 60 + t.minute) * MINUTE);
  }
  return guess;
}

/**
 * One day: { date, athan: { Fajr, Sunrise, ... }, iqamah: { Fajr, ... }, jumuah: [minutes] }.
 * Iqamah is the one published on Masjidal when there is a usable one, unless source is 'timetable'.
 * Jumuah is only filled in on Fridays.
 */
export function dayTimes(date, { entry, published, source, jumuah }) {
  if (!entry) return null;
  const iqamah = Object.fromEntries(PRAYERS.map(prayer => {
    const theirs = published?.[prayer];
    const usable = source !== 'timetable' && Number.isFinite(theirs?.iqamah) && theirs.iqamah >= theirs.athan && theirs.iqamah >= entry.row[prayer];
    return [prayer, usable ? theirs.iqamah : entry.prayers[prayer]?.iqamah ?? null];
  }));
  const friday = new Date(`${date}T00:00:00Z`).getUTCDay() === 5;
  return { date, athan: entry.row, iqamah, jumuah: friday ? jumuah ?? published?.Jumuah ?? [] : [] };
}

/** A day's Athan and Iqamah in order: [{ kind, name, minutes }]. On Fridays, Jumuah is in place of Dhuhr Iqamah. */
export function eventsOf({ athan, iqamah, jumuah }) {
  const events = [{ kind: 'sunrise', name: 'Sunrise', minutes: athan.Sunrise }];
  for (const prayer of PRAYERS) {
    events.push({ kind: 'athan', name: prayer, minutes: athan[prayer] });
    if (prayer === 'Dhuhr' && jumuah.length) events.push(...jumuah.map((minutes, i) => ({ kind: 'jumuah', name: 'Dhuhr', minutes, number: i + 1, of: jumuah.length })));
    else events.push({ kind: 'iqamah', name: prayer, minutes: iqamah[prayer] });
  }
  return events.filter(e => Number.isFinite(e.minutes)).sort((a, b) => a.minutes - b.minutes);
}

/** What comes next, or has just begun: { kind, name, minutes, date, at, now }. It stays for a minute once it begins. */
export function nextEvent(days, now, timeZone) {
  for (const day of days) {
    for (const event of eventsOf(day)) {
      const at = instantOf(day.date, event.minutes, timeZone);
      if (at + MINUTE > now) return { ...event, date: day.date, at, now: at <= now };
    }
  }
  return null;
}

/**
 * The next date on which Iqamah changes and then stays, within a number of days: { date, times: { prayer: minutes } }.
 * A prayer that moves with Athan every day is not news, so it is left out.
 */
export function iqamahChange(dayOf, today, within) {
  for (let i = 1; i <= within; i++) {
    const [before, day, after] = [i - 1, i, i + 1].map(n => dayOf(addDays(today, n)));
    if (!before || !day || !after) return null;
    const changed = PRAYERS.filter(p => {
      const moved = day.iqamah[p] - before.iqamah[p];
      const withAthan = Math.abs(moved) < 5 && moved === day.athan[p] - before.athan[p]; // can also stand still for a day
      return moved && Number.isFinite(moved) && !withAthan && day.iqamah[p] === after.iqamah[p];
    });
    if (changed.length) return { date: day.date, times: Object.fromEntries(changed.map(p => [p, day.iqamah[p]])) };
  }
  return null;
}

/** "1:04:09" or "4:09" */
export function countdown(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  const two = n => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

// The names are kept here because some browsers work out the Hijri date but write it with other names, "July 24, 1448 BC"
const HIJRI_MONTHS = [
  ['Muharram', 'محرم'], ['Safar', 'صفر'], ['Rabiʻ I', 'ربيع الأول'], ['Rabiʻ II', 'ربيع الآخر'], ['Jumada I', 'جمادى الأولى'], ['Jumada II', 'جمادى الآخرة'],
  ['Rajab', 'رجب'], ['Shaʻban', 'شعبان'], ['Ramadan', 'رمضان'], ['Shawwal', 'شوال'], ['Dhuʻl-Qiʻdah', 'ذو القعدة'], ['Dhuʻl-Hijjah', 'ذو الحجة'],
];
const ARABIC_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const arabicDigits = number => String(number).replace(/\d/g, d => String.fromCharCode(0x660 + Number(d)));

/**
 * The Hijri date: { english: "Rajab 24, 1448 AH", arabic: "السبت ٢٤ رجب ١٤٤٨ هـ" }, moved by days where the month
 * began on another day than in the calendar. Null on a device that does not know the Hijri calendar.
 */
export function hijriLabels(date, days = 0) {
  const { year, month, day } = hijriDate(addDays(date, days));
  if (!HIJRI_MONTHS[month - 1] || !(year > 1300 && year < 1600)) return null;
  const [english, arabic] = HIJRI_MONTHS[month - 1];
  return {
    english: `${english} ${day}, ${year} AH`,
    arabic: `${ARABIC_DAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]} ${arabicDigits(day)} ${arabic} ${arabicDigits(year)} هـ`,
  };
}

/** What the screen says in Arabic. */
export const ARABIC = {
  Fajr: 'الفجر', Sunrise: 'الشروق', Dhuhr: 'الظهر', Jumuah: 'الجمعة', Asr: 'العصر', Maghrib: 'المغرب', Isha: 'العشاء', Athan: 'الأذان', Iqamah: 'الإقامة',
};
const ORDINALS = ['الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة'];

/** An event from nextEvent in Arabic: "Athan of Dhuhr", "the second Jumuah". */
export function arabicEvent({ kind, name, number, of }) {
  if (kind === 'athan') return `أذان ${ARABIC[name]}`;
  if (kind === 'iqamah') return `إقامة ${ARABIC[name]}`;
  if (kind === 'jumuah') return [ARABIC.Jumuah, of > 1 && ORDINALS[number - 1]].filter(Boolean).join(' ');
  return ARABIC.Sunrise;
}

const isRamadan = (date, days) => hijriDate(addDays(date, days)).month === 9;

/**
 * Whether it is night for the screen: from some minutes after Isha Iqamah to some minutes before the next
 * Fajr Athan. A night belongs to the Hijri date of the morning after it, so Ramadan's first is its first Taraweeh.
 */
export function isNight(days, now, timeZone, { after, before, ramadan, hijri = 0 }) {
  return days.some((day, i) => {
    const morning = days[i + 1];
    if (morning?.date !== addDays(day.date, 1) || (!ramadan && isRamadan(morning.date, hijri))) return false;
    const start = instantOf(day.date, (day.iqamah.Isha ?? day.athan.Isha) + after, timeZone);
    const end = instantOf(morning.date, morning.athan.Fajr - before, timeZone);
    return now >= start && now < end; // false when a time is missing
  });
}

/** How far to move the picture at a minute of the day, -1 to 1 each way: a step at a time, over 49 places. */
export function drift(minute) {
  const wave = n => Math.abs(((n + 3) % 12) - 6) / 3 - 1; // 0, a third, and so on, to 1 and back to -1
  return [wave(minute), wave(Math.floor(minute / 12))];
}
