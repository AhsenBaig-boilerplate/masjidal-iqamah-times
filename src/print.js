// The printable month and Ramadan schedule. What to print is kept in the address, next to any settings
// from a link, so a finished sheet can be bookmarked or sent.
//   #print=ramadan&start=2027-02-08&days=30&taraweeh=8:15 PM&note=...&from=masjidal
//   #print=month&month=2027-02&from=timetable
const version = new URL(import.meta.url).search;
const [
  { RAMADAN },
  { PRAYERS: prayers },
  { dailyOffsets, fetchMasjidal, fromLink, isUploadActive, loadDailyCopy, loadPublished, loadUpload, masjid, masjidalError, rowsFromDays, scheduleFor, settingsLink, today: masjidToday },
  { addDays, expectedRamadan, jumuahTimes, printLines, printProblems, ramadanYear },
  { copyText, createNotice, dateLabel, el, monthKey, monthLabel },
  { formatTime, parseDate },
] = await Promise.all([
  import(`./masjid-config.js${version}`),
  import(`./settings.js${version}`),
  import(`./data.js${version}`),
  import(`./printable.js${version}`),
  import(`./timetable-layout.js${version}`),
  import(`./timetable-utils.js${version}`),
]);

const today = masjidToday();
const SOURCES = [['masjidal', 'Masjidal'], ['timetable', 'This timetable']];
const ours = masjid.guest ? { days: 30, start: '', taraweeh: '', note: '' } : RAMADAN;
const time = minutes => (Number.isFinite(minutes) ? formatTime(minutes).replace(/ [AP]M$/, '') : '—');
const weekday = date => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
const shortDate = date => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

// --- What to print ---
const params = new URLSearchParams(location.hash.slice(1));
const choice = {
  sheet: params.get('print') === 'ramadan' ? 'ramadan' : 'month',
  month: /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('month')) ? params.get('month') : today.slice(0, 7),
  from: SOURCES.some(([id]) => id === params.get('from')) ? params.get('from') : null,
  start: parseDate(params.get('start')) ?? (ours.start || expectedRamadan(today)),
  days: params.get('days') === '29' || (!params.has('days') && ours.days === 29) ? 29 : 30,
  taraweeh: (params.get('taraweeh') ?? ours.taraweeh).slice(0, 60),
  note: (params.get('note') ?? ours.note).slice(0, 300),
};
// Ramadan times are entered on Masjidal; a month otherwise shows this timetable
const sourceOf = () => choice.from ?? (choice.sheet === 'ramadan' ? 'masjidal' : 'timetable');

function saveChoice() {
  const own = new URLSearchParams({ print: choice.sheet });
  if (choice.sheet === 'month') own.set('month', choice.month);
  else {
    own.set('start', choice.start);
    own.set('days', choice.days);
    if (choice.taraweeh || ours.taraweeh) own.set('taraweeh', choice.taraweeh);
    if (choice.note || ours.note) own.set('note', choice.note);
  }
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
const contact = () => [masjid.address, masjid.website].filter(Boolean).join('  ·  ');
const jumuah = dates => jumuahTimes(dates, masjidal?.days).map(formatTime).join(' and ');
const iqamahCell = (line, prayer) => el('td', { class: `iqamah${line.changed.includes(prayer) ? ' changed' : ''}` }, time(line.iqamah[prayer]));
const facts = items => el('dl', { class: 'facts' }, ...items.filter(([, value]) => value).map(([name, value]) => el('div', {}, el('dt', {}, name), el('dd', {}, value))));
const shaded = lines => (lines.some(l => l.changed.length) ? 'Shaded Iqamah times are new that day.' : null);

function monthSheet() {
  const [year, number] = choice.month.split('-').map(Number);
  const dates = range(`${choice.month}-01`, new Date(Date.UTC(year, number, 0)).getUTCDate());
  const lines = linesFor(dates);
  const sheet = el('article', { class: 'sheet month' },
    el('header', {}, el('div', {}, el('h1', {}, masjid.name), el('p', {}, contact())), el('h2', {}, monthLabel(choice.month))),
    facts([['Jumuah', jumuah(dates)]]),
    el('table', {},
      el('thead', {},
        el('tr', {}, el('th', { rowspan: 2 }, 'Date'), el('th', { rowspan: 2 }, 'Day'), ...prayers.flatMap(p => [
          el('th', { colspan: 2, scope: 'colgroup' }, p), p === 'Fajr' ? el('th', { rowspan: 2 }, 'Sunrise') : null])),
        el('tr', {}, ...prayers.flatMap(() => [el('th', {}, 'Athan'), el('th', {}, 'Iqamah')]))),
      el('tbody', {}, ...lines.map(l => el('tr', { class: weekday(l.date) === 'Fri' ? 'friday' : null },
        el('th', { scope: 'row' }, String(Number(l.date.slice(8)))), el('td', {}, weekday(l.date)),
        ...prayers.flatMap(p => [el('td', {}, time(l.row?.[p])), iqamahCell(l, p), p === 'Fajr' ? el('td', { class: 'sunrise' }, time(l.row?.Sunrise)) : null]))))),
    el('footer', {}, shaded(lines)));
  return { sheet, lines };
}

const crescent = () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of ['M40 6a27 27 0 1 0 17 38A23 23 0 1 1 40 6Z', 'm48 17 2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6-4.5-4.2 6.1-.7Z']) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
};

function ramadanSheet() {
  const dates = range(choice.start, choice.days);
  const lines = linesFor(dates);
  const columns = ['Ramadan', 'Day', 'Date', 'Suhoor ends', 'Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Iftar', 'Maghrib', 'Isha'];
  const sheet = el('article', { class: 'sheet ramadan' },
    el('header', {},
      crescent(),
      el('div', {}, el('p', { class: 'masjid' }, masjid.name), el('h1', {}, `Ramadan ${ramadanYear(choice.start)}`),
        el('p', {}, `${dateLabel(dates[0])} to ${dateLabel(dates.at(-1))}`)),
      el('p', { class: 'arabic', lang: 'ar', dir: 'rtl' }, 'رمضان كريم')),
    facts([['Jumuah', jumuah(dates)], ['Taraweeh', choice.taraweeh]]),
    el('table', {},
      el('thead', {}, el('tr', {}, ...columns.map(c => el('th', { class: c === 'Suhoor ends' || c === 'Iftar' ? 'fast' : null }, c)))),
      el('tbody', {}, ...lines.map(l => el('tr', { class: weekday(l.date) === 'Fri' ? 'friday' : null },
        el('th', { scope: 'row' }, String(l.number)), el('td', {}, weekday(l.date)), el('td', {}, shortDate(l.date)),
        el('td', { class: 'fast' }, time(l.row?.Fajr)), iqamahCell(l, 'Fajr'), el('td', { class: 'sunrise' }, time(l.row?.Sunrise)),
        iqamahCell(l, 'Dhuhr'), iqamahCell(l, 'Asr'),
        el('td', { class: 'fast' }, time(l.row?.Maghrib)), iqamahCell(l, 'Maghrib'), iqamahCell(l, 'Isha'))))),
    choice.note ? el('p', { class: 'note' }, choice.note) : null,
    el('footer', {},
      el('span', {}, ['Suhoor ends at Fajr Athan, iftar is at Maghrib Athan. Other columns are Iqamah.', shaded(lines),
        'Start and end depend on the moon.'].filter(Boolean).join(' ')),
      el('span', {}, contact())));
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
  const found = printProblems(lines, prayers);
  const theirs = sourceOf() === 'masjidal';
  if (found.noAthan.length) out.push(createNotice('warning', `No times yet for ${spans(found.noAthan)}.${masjid.guest ? ' Masjidal shares this month and the next, so come back closer to the date.' : ''}`));
  if (found.noIqamah.length) out.push(createNotice('warning', `No Iqamah ${theirs ? 'on Masjidal ' : ''}for some prayers on ${spans(found.noIqamah)}.`));
  if (found.early.length) out.push(createNotice('error', `Iqamah is before Athan on ${spans(found.early)}. Correct it ${theirs ? 'on Masjidal' : 'in the settings'} before printing.`));
  if (theirs && masjidal) {
    const read = new Date(masjidal.fetchedAt);
    out.push(createNotice('info', `Iqamah comes from Masjidal, read ${masjidal.live ? 'just now' : `on ${read.toLocaleDateString('en-US')}`}.${choice.sheet === 'ramadan' ? ' Masjidal repeats the last Iqamah entered, so check that your Ramadan times are in before printing.' : ''}`));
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
        field('Taraweeh', text('print-taraweeh', choice.taraweeh, { maxlength: 60, placeholder: 'After Isha, or a time' }), v => { choice.taraweeh = v.trim(); }),
        field('Note', text('print-note', choice.note, { maxlength: 300, placeholder: 'Eid prayer, iftar program…' }), v => { choice.note = v.trim(); }),
      ]),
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
