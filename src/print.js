// The printable month and Ramadan schedule. What to print is kept in the address, next to any settings
// from a link, so a finished sheet can be bookmarked or sent.
//   #print=ramadan&start=2027-02-08&days=30&design=night&ink=bw&times=athan&suhoor=5&taraweeh=...&eid=...&note=...
//   #print=month&month=2027-02&from=timetable
const version = new URL(import.meta.url).search;
const [
  { RAMADAN },
  { clockChanges },
  { PRAYERS: prayers },
  { dailyOffsets, fetchMasjidal, fromLink, isUploadActive, loadDailyCopy, loadPublished, loadUpload, masjid, masjidalError, rowsFromDays, scheduleFor, settingsLink, theme, today: masjidToday },
  { arch, banner, lattice, moon, nightSky, rosette, starColumn },
  { addDays, clockPeriods, expectedRamadan, followingAthan, jumuahOnFridays, jumuahPeriods, mergedRows, printLines, printProblems, ramadanYear },
  { copyText, createNotice, dateLabel, el, monthKey, monthLabel },
  { formatTime, parseDate },
] = await Promise.all([
  import(`./masjid-config.js${version}`),
  import(`./dst.js${version}`),
  import(`./settings.js${version}`),
  import(`./data.js${version}`),
  import(`./print-art.js${version}`),
  import(`./printable.js${version}`),
  import(`./timetable-layout.js${version}`),
  import(`./timetable-utils.js${version}`),
  import(`./theme.js${version}`),
]);

const today = masjidToday();
const SOURCES = [['masjidal', 'Masjidal'], ['timetable', 'This timetable']];
const DESIGNS = [['banner', 'Banner'], ['stars', 'Star border'], ['night', 'Night sky'], ['arch', 'Arch'], ['simple', 'Simple']];
const INKS = [['color', 'Color'], ['bw', 'Black and white']];
const TIMES = [['athan', 'Athan, with Isha Iqamah'], ['iqamah', 'Iqamah for every prayer']];
const SUHOOR = [0, 5, 10, 15].map(n => [String(n), n ? `${n} minutes before Fajr` : 'At Fajr Athan']);
const ours = masjid.guest ? { ...RAMADAN, start: '', days: 30, suhoor: 0, taraweeh: '', eid: '', note: '' } : RAMADAN;
const fullTime = minutes => (Number.isFinite(minutes) ? formatTime(minutes) : '—');
const time = minutes => (Number.isFinite(minutes) ? formatTime(minutes).replace(/ [AP]M$/, '') : '—');
const weekday = date => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
const shortDate = date => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

// --- What to print ---
const params = new URLSearchParams(location.hash.slice(1));
const oneOf = (name, options) => (options.some(([id]) => id === params.get(name)) ? params.get(name) : String(ours[name]));
const words = (name, max) => (params.get(name) ?? ours[name]).slice(0, max);
const choice = {
  sheet: params.get('print') === 'ramadan' ? 'ramadan' : 'month',
  month: /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('month')) ? params.get('month') : today.slice(0, 7),
  from: SOURCES.some(([id]) => id === params.get('from')) ? params.get('from') : null,
  start: parseDate(params.get('start')) ?? (ours.start || expectedRamadan(today)),
  days: params.get('days') === '29' || (!params.has('days') && ours.days === 29) ? 29 : 30,
  design: oneOf('design', DESIGNS),
  ink: oneOf('ink', INKS),
  times: oneOf('times', TIMES),
  suhoor: Number(oneOf('suhoor', SUHOOR)),
  taraweeh: words('taraweeh', 60),
  eid: words('eid', 100),
  note: words('note', 300),
};
// Ramadan times are entered on Masjidal; a month otherwise shows this timetable
const sourceOf = () => choice.from ?? (choice.sheet === 'ramadan' ? 'masjidal' : 'timetable');

function saveChoice() {
  const own = new URLSearchParams({ print: choice.sheet });
  if (choice.sheet === 'month') own.set('month', choice.month);
  else {
    own.set('start', choice.start);
    own.set('days', choice.days);
    for (const name of ['design', 'times', 'suhoor']) own.set(name, choice[name]);
    for (const name of ['taraweeh', 'eid', 'note']) if (choice[name] || ours[name]) own.set(name, choice[name]);
  }
  own.set('ink', choice.ink);
  if (theme && /[#&?]theme=/.test(location.href)) own.set('theme', theme);
  if (choice.from) own.set('from', choice.from);
  history.replaceState(null, '', `${location.pathname}#${fromLink ? `${settingsLink()}&` : ''}${own}`);
}

// --- Times ---
const [published, dailyCopy] = await Promise.all([loadPublished(), loadDailyCopy()]);
const upload = loadUpload();
let masjidal = dailyCopy;
let problem = published.error ?? null;
let loading = true;
let rows = isUploadActive(upload, published) ? upload.rows : published.rows;
let schedule = rows.length ? scheduleFor(rows) : [];

// --- Sheets ---
const daily = Object.keys(dailyOffsets());
const linesFor = dates => printLines(dates, { schedule, published: masjidal?.days, source: sourceOf(), prayers, daily });
const range = (from, count) => Array.from({ length: count }, (_, i) => addDays(from, i));
const contact = () => [masjid.website, masjid.address, masjid.phone].filter(Boolean).join('  ·  ');
const clockIn = dates => clockChanges(addDays(dates[0], -1), masjid.timeZone).find(c => dates.includes(c.date));
const fridays = dates => jumuahOnFridays(dates, masjidal?.days, clockIn(dates)?.date);
const jumuah = dates => jumuahPeriods(fridays(dates).times)
  .map(({ from, times }, i) => `${times.map(formatTime).join(' and ')}${i ? ` from ${shortDate(from)}` : ''}`).join('; ');
const iqamahCell = (line, prayer) => el('td', { class: `iqamah${line.changed.includes(prayer) ? ' changed' : ''}` }, time(line.iqamah[prayer]));
const facts = items => el('dl', { class: 'facts' }, ...items.filter(([, value]) => value).map(([name, value]) => el('div', {}, el('dt', {}, name), el('dd', {}, value))));
const shaded = lines => (lines.some(l => l.changed.length) ? 'Boxed Iqamah times are new that day.' : null);

// A column down the side that groups the days before and after a clock change; empty without one
function clockSide(dates) {
  const periods = clockPeriods(dates, clockIn(dates));
  return {
    head: rows => (periods.length ? el('td', { class: 'clock-side', rowspan: rows }) : null),
    cell: date => {
      const period = periods.find(p => p.from === date);
      if (!period) return null;
      const name = period.summer ? 'Daylight saving time' : 'Standard time';
      return el('th', { class: `clock-side${period.summer ? ' summer' : ''}`, scope: 'rowgroup', rowspan: period.rows, title: name },
        el('span', {}, period.rows >= 6 ? name : period.summer ? 'DST' : ''));
    },
    row: date => (periods.length > 1 && periods[1].from === date ? 'clock-change' : ''),
  };
}
const clockFact = clock => clock && `${shortDate(clock.date)}, ${clock.minutes > 0 ? 'forward' : 'back'}`;
const rowClass = (...names) => names.filter(Boolean).join(' ') || null;

function monthSheet() {
  const [year, number] = choice.month.split('-').map(Number);
  const dates = range(`${choice.month}-01`, new Date(Date.UTC(year, number, 0)).getUTCDate());
  const lines = linesFor(dates);
  const side = clockSide(dates);
  const clock = clockIn(dates);
  const sheet = el('article', { class: `sheet month ${choice.ink}` },
    el('header', {}, el('div', {}, el('h1', {}, masjid.name), el('p', {}, contact())), el('h2', {}, monthLabel(choice.month))),
    facts([['Jumuah', jumuah(dates)], ['Clocks change', clockFact(clock)]]),
    el('table', {},
      el('thead', {},
        el('tr', {}, side.head(2), el('th', { rowspan: 2 }, 'Date'), el('th', { rowspan: 2 }, 'Day'), ...prayers.flatMap(p => [
          el('th', { colspan: 2, scope: 'colgroup' }, p), p === 'Fajr' ? el('th', { rowspan: 2 }, 'Sunrise') : null])),
        el('tr', {}, ...prayers.flatMap(() => [el('th', {}, 'Athan'), el('th', {}, 'Iqamah')]))),
      el('tbody', {}, ...lines.map(l => el('tr', { class: rowClass(weekday(l.date) === 'Fri' && 'friday', side.row(l.date)) },
        side.cell(l.date), el('th', { scope: 'row' }, String(Number(l.date.slice(8)))), el('td', {}, weekday(l.date)),
        ...prayers.flatMap(p => [el('td', {}, time(l.row?.[p])), iqamahCell(l, p), p === 'Fajr' ? el('td', { class: 'sunrise' }, time(l.row?.Sunrise)) : null]))))),
    el('footer', {}, shaded(lines)));
  return { sheet, lines };
}

// Fixed markup from print-art.js, never text from the address
const draws = markup => document.createRange().createContextualFragment(markup);
const art = { banner: () => [lattice('lattice-page'), banner], stars: () => [starColumn('stars-left'), starColumn('stars-right')], night: () => [nightSky], arch: () => [arch], simple: () => [] };
const shownIqamah = () => (choice.sheet === 'ramadan' && choice.times === 'athan' ? ['Isha'] : prayers);

// Each column: heading, the line under it, and the cell for a day
function ramadanColumns(lines) {
  const jumuahTimes = fridays(lines.map(l => l.date)).times;
  const write = choice.times === 'athan' ? fullTime : time; // every prayer's Iqamah leaves no room for AM and PM
  const athan = (prayer, attrs) => l => el('td', attrs, write(l.row?.[prayer]));
  const iqamah = prayer => l => iqamahCell(l, prayer);
  const jumuahOr = cell => l => { // Jumuah takes the place of Dhuhr on Fridays
    const [first] = jumuahTimes[l.date] ?? [];
    return Number.isFinite(first) ? el('td', { class: 'jumuah' }, write(first)) : cell(l);
  };
  const suhoor = ['Suhoor', 'ends', l => el('td', { class: 'fast' }, write(l.row?.Fajr - choice.suhoor)), 'fast'];
  const sunrise = ['Sunrise', 'Shuruq', athan('Sunrise', { class: 'sunrise' })];
  const days = [
    ['Ramadan', '', l => el('th', { scope: 'row' }, String(l.number))],
    ['Date', '', l => el('td', {}, shortDate(l.date))],
    ['Day', '', l => el('td', {}, weekday(l.date))],
  ];
  if (choice.times === 'iqamah') {
    return [...days, suhoor, ['Fajr', 'Iqamah', iqamah('Fajr')], sunrise, ['Dhuhr', 'Iqamah', jumuahOr(iqamah('Dhuhr'))], ['Asr', 'Iqamah', iqamah('Asr')],
      ['Iftar', 'Maghrib Athan', athan('Maghrib', { class: 'fast' }), 'fast'], ['Maghrib', 'Iqamah', iqamah('Maghrib')], ['Isha', 'Iqamah', iqamah('Isha')]];
  }
  // An Isha set for a while is written once, down the side of its days
  const spans = mergedRows(lines.map(l => l.iqamah.Isha), 5, lines.findIndex(l => l.date === clockIn(lines.map(x => x.date))?.date));
  const isha = l => {
    const rows = spans[l.number - 1];
    if (!rows) return null;
    return rows === 1 ? el('td', { class: 'iqamah' }, fullTime(l.iqamah.Isha))
      : el('td', { class: 'iqamah merged', rowspan: rows }, el('span', {}, fullTime(l.iqamah.Isha)));
  };
  return [...days, suhoor, ['Fajr', 'Athan', athan('Fajr')], sunrise, ['Dhuhr', 'Athan', jumuahOr(athan('Dhuhr'))], ['Asr', 'Athan', athan('Asr')],
    ['Maghrib', 'Iftar', athan('Maghrib', { class: 'fast' }), 'fast'], ['Isha', 'Iqamah', isha]];
}

function ramadanSheet() {
  const dates = range(choice.start, choice.days);
  const lines = linesFor(dates).map(l => ({ ...l, changed: l.changed.filter(p => shownIqamah().includes(p)) }));
  const columns = ramadanColumns(lines);
  const friday = jumuah(dates);
  const clock = clockIn(dates);
  const side = clockSide(dates);
  const ornament = choice.design === 'stars' ? rosette : choice.design === 'simple' ? moon : null;
  const sheet = el('article', { class: `sheet ramadan ${choice.design} ${choice.ink}` },
    ...art[choice.design]().map(draws),
    el('header', {},
      ornament ? draws(ornament) : null,
      el('div', { class: 'title' },
        el('p', { class: 'masjid' }, masjid.name),
        el('h1', {}, `Ramadan ${ramadanYear(choice.start)}`, el('span', { class: 'arabic', lang: 'ar', dir: 'rtl' }, 'رمضان كريم')),
        el('p', { class: 'dates' }, `${dateLabel(dates[0])} to ${dateLabel(dates.at(-1))}`)),
      choice.design === 'stars' ? draws(rosette) : null),
    facts([['Jumuah', friday], ['Taraweeh', choice.taraweeh], ['Eid prayer', choice.eid],
      ['Clocks change', clockFact(clock)]]),
    el('table', {},
      el('thead', {}, el('tr', {}, side.head(1), ...columns.map(([name, under, , kind]) => el('th', { scope: 'col', class: kind }, name, under ? el('small', {}, under) : null)))),
      el('tbody', {}, ...lines.map(l => el('tr', { class: rowClass(weekday(l.date) === 'Fri' && 'friday', side.row(l.date)) }, side.cell(l.date), ...columns.map(([, , cell]) => cell(l)))))),
    choice.note ? el('p', { class: 'note' }, choice.note) : null,
    el('footer', {},
      el('p', {}, [friday && 'On Fridays, the Dhuhr column shows the first Jumuah.', choice.times === 'iqamah' && shaded(lines),
        'The start of Ramadan and Eid depend on the moon.'].filter(Boolean).join(' ')),
      el('p', { class: 'contact' }, contact())));
  return { sheet, lines };
}

// --- Controls, not printed ---
const spans = dates => {
  const out = [];
  for (const date of dates) {
    const open = out.at(-1);
    if (open && addDays(open[1], 1) === date) open[1] = date; else out.push([date, date]);
  }
  return out.map(([a, b]) => (a === b ? shortDate(a) : `${shortDate(a)} to ${shortDate(b)}`)).join('; ');
};

function notices(lines) {
  const out = [];
  if (problem) out.push(createNotice('error', problem));
  if (loading) return [...out, createNotice('info', 'Reading the latest times from Masjidal…')];
  const found = printProblems(lines, shownIqamah());
  const theirs = sourceOf() === 'masjidal';
  if (found.noAthan.length) out.push(createNotice('warning', `No times yet for ${spans(found.noAthan)}.${masjid.guest ? ' Masjidal shares this month and the next, so come back closer to the date.' : ''}`));
  if (found.noIqamah.length) out.push(createNotice('warning', `No Iqamah ${theirs ? 'on Masjidal ' : ''}for some prayers on ${spans(found.noIqamah)}.`));
  if (found.early.length) out.push(createNotice('error', `Iqamah is before Athan on ${spans(found.early)}. Correct it ${theirs ? 'on Masjidal' : 'in the settings'} before printing.`));
  if (choice.sheet === 'ramadan' && masjidal) {
    const { repeated, missing } = fridays(lines.map(l => l.date));
    if (repeated.length) out.push(createNotice('warning', `Masjidal does not share Jumuah for ${spans(repeated)} yet, so the last known time is repeated. Check it before printing.`));
    if (missing.length) out.push(createNotice('warning', `No Jumuah time yet for ${spans(missing)}, so the Dhuhr column shows Dhuhr on those Fridays.`));
  }
  if (theirs && masjidal) {
    const read = new Date(masjidal.fetchedAt);
    out.push(createNotice('info', `Iqamah comes from Masjidal, read ${masjidal.live ? 'just now' : `on ${read.toLocaleDateString('en-US')}`}.`));
    const following = followingAthan(lines, shownIqamah().filter(p => !daily.includes(p)));
    if (following.length) {
      out.push(createNotice('warning', `On Masjidal, Iqamah moves with Athan from day to day for ${following.join(', ')}. If you meant to set times for these dates, enter them there first.`));
    }
  }
  return out;
}

function field(label, input, apply) {
  input.addEventListener('change', () => { apply(input.value); saveChoice(); draw(input.id); });
  return el('label', { for: input.id }, label, input);
}
const pick = (id, options, value) => {
  const select = el('select', { id }, ...options.map(([v, label]) => el('option', { value: v }, label)));
  select.value = value;
  return select;
};
function text(id, value, props) {
  const input = el('input', { id, ...props });
  input.value = value;
  return input;
}

function draw(focusId) {
  const { sheet, lines } = choice.sheet === 'ramadan' ? ramadanSheet() : monthSheet();
  document.getElementById('sheet').replaceChildren(sheet);
  document.title = `${masjid.name} ${choice.sheet === 'ramadan' ? `Ramadan ${ramadanYear(choice.start)}` : monthLabel(choice.month)}`;
  const months = [...new Set([...schedule.map(e => monthKey(e.row.date)), choice.month])].sort();
  const fields = [
    field('Print', pick('print-sheet', [['month', 'A month'], ['ramadan', 'Ramadan schedule']], choice.sheet), v => { choice.sheet = v; choice.from = null; }),
    ...(choice.sheet === 'month'
      ? [field('Month', pick('print-month', months.map(m => [m, monthLabel(m)]), choice.month), v => { choice.month = v; })]
      : [
        field('First day', text('print-start', choice.start, { type: 'date', required: true }), v => { if (parseDate(v)) choice.start = v; }),
        field('Days', pick('print-days', [['30', '30'], ['29', '29']], String(choice.days)), v => { choice.days = Number(v); }),
        field('Design', pick('print-design', DESIGNS, choice.design), v => { choice.design = v; }),
        field('Times', pick('print-times', TIMES, choice.times), v => { choice.times = v; }),
        field('Suhoor ends', pick('print-suhoor', SUHOOR, String(choice.suhoor)), v => { choice.suhoor = Number(v); }),
        field('Taraweeh', text('print-taraweeh', choice.taraweeh, { maxlength: 60, placeholder: 'Right after Isha' }), v => { choice.taraweeh = v.trim(); }),
        field('Eid prayer', text('print-eid', choice.eid, { maxlength: 100, placeholder: '8:00 AM, Takbiraat at 7:30 AM' }), v => { choice.eid = v.trim(); }),
        field('Note', text('print-note', choice.note, { maxlength: 300, placeholder: 'Iftar program, announcements…' }), v => { choice.note = v.trim(); }),
      ]),
    field('Ink', pick('print-ink', INKS, choice.ink), v => { choice.ink = v; }),
    field('Iqamah from', pick('print-from', SOURCES, sourceOf()), v => { choice.from = v; }),
  ];
  document.getElementById('controls').replaceChildren(
    el('nav', {}, el('a', { href: `./${fromLink ? `#${settingsLink()}` : ''}` }, '‹ Back to the timetable')),
    el('form', { onsubmit: e => e.preventDefault() }, ...fields),
    ...notices(lines),
    el('div', { class: 'actions' },
      el('button', { type: 'button', class: 'primary', onclick: () => window.print() }, 'Print or save as PDF'),
      el('button', { type: 'button', onclick: e => { saveChoice(); copyText(e.currentTarget, location.href); } }, 'Copy link to this sheet')));
  if (focusId) document.getElementById(focusId)?.focus();
}

window.addEventListener('hashchange', () => location.reload());
draw();
try {
  masjidal = await fetchMasjidal(masjidal);
  if (masjid.guest) {
    rows = rowsFromDays(masjidal.days);
    schedule = scheduleFor(rows);
  }
} catch (e) {
  console.warn('Live Masjidal times could not be read.', e);
  if (masjid.guest) problem = masjidalError(e);
}
loading = false;
draw(document.activeElement?.id);
