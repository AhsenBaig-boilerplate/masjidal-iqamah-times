// The printable month and Ramadan schedule. What to print is kept in the address, next to any settings
// from a link, so a finished sheet can be bookmarked or sent.
//   #print=ramadan&start=2027-02-08&days=30&design=night&ink=bw&times=athan&suhoor=5&taraweeh=...&eid=...&note=...
//   #print=month&month=2027-02&from=timetable
const version = new URL(import.meta.url).search;
const [
  { RAMADAN },
  { clockChanges },
  { CONTACT, PRAYERS: prayers, WORDS, readWords, writeWords },
  { dailyOffsets, fetchMasjidal, fromLink, isUploadActive, loadDailyCopy, loadPublished, loadUpload, masjid, masjidalError, rowsFromDays, scheduleFor, settingsLink, theme, today: masjidToday },
  { arch, banner, lattice, moon, nightSky, rosette, starColumn },
  { addDays, clockPeriods, expectedRamadan, followingAthan, jumuahOnFridays, jumuahPeriods, listOf, mergedRows, printLines, printProblems, ramadanYear, readTimes },
  { copyText, createNotice, dateLabel, el, monthKey, monthLabel },
  { formatTime, parseDate, parseTime },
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
  import(`./version.js${version}`),
]);

const today = masjidToday();
const SOURCES = [['masjidal', 'Masjidal'], ['timetable', 'This timetable']];
const DESIGNS = [['banner', 'Banner'], ['stars', 'Star border'], ['night', 'Night sky'], ['arch', 'Arch'], ['simple', 'Simple']];
const INKS = [['color', 'Color'], ['bw', 'Black and white']];
const TIMES = [['athan', 'Athan, with Isha Iqamah'], ['iqamah', 'Iqamah for every prayer']];
const ours = masjid.guest ? { ...RAMADAN, start: '', days: 30, suhoor: 0, taraweeh: '', eid: '', note: '' } : RAMADAN;
const fullTime = minutes => (Number.isFinite(minutes) ? formatTime(minutes) : '—');
const time = minutes => (Number.isFinite(minutes) ? formatTime(minutes).replace(/ [AP]M$/, '') : '—');
const weekday = date => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
const shortDate = date => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

// --- What to print ---
const params = new URLSearchParams(location.hash.slice(1));
const oneOf = (name, options) => (options.some(([id]) => id === params.get(name)) ? params.get(name) : String(ours[name]));
// Texts that can be changed on the page: [default, most characters]. null stands for the text worked out
// from the dates, so it keeps up with them until someone writes their own.
const TEXTS = {
  name: [masjid.name, 80],
  address: [masjid.address ?? '', CONTACT.address],
  site: [masjid.website ?? '', CONTACT.site],
  phone: [masjid.phone ?? '', CONTACT.phone],
  title: [null, 60],
  arabic: ['رمضان كريم', 40],
  footer: [null, 250],
  jumuah: [masjid.jumuah ?? '', CONTACT.jumuah],
  jumuah2: ['', CONTACT.jumuah],
  isha: ['', 20],
  isha2: ['', 20],
  taraweeh: [ours.taraweeh, 60],
  eid: [ours.eid, 100],
  note: [ours.note, 300],
};
// "isha" is the offset setting in a link, so the printed Isha has a name of its own
const PARAM = { isha: 'isha-time', isha2: 'isha-time2' };
const paramOf = name => PARAM[name] ?? name;
const choice = {
  sheet: params.get('print') === 'ramadan' ? 'ramadan' : 'month',
  month: /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('month')) ? params.get('month') : today.slice(0, 7),
  from: SOURCES.some(([id]) => id === params.get('from')) ? params.get('from') : null,
  start: parseDate(params.get('start')) ?? (ours.start || expectedRamadan(today)),
  days: params.get('days') === '29' || (!params.has('days') && ours.days === 29) ? 29 : 30,
  design: oneOf('design', DESIGNS),
  ink: oneOf('ink', INKS),
  times: oneOf('times', TIMES),
  suhoor: /^\d{1,2}$/.test(params.get('suhoor')) ? Math.min(60, Number(params.get('suhoor'))) : ours.suhoor,
  words: params.has('words') ? readWords(params.get('words')) : masjid.words,
  ...Object.fromEntries(Object.entries(TEXTS).map(([name, [standard, max]]) => [name, params.get(paramOf(name))?.slice(0, max) ?? standard])),
};
// Ramadan times are entered on Masjidal; a month otherwise shows this timetable
const sourceOf = () => (!masjid.key ? 'timetable' : null) ?? choice.from ?? (choice.sheet === 'ramadan' ? 'masjidal' : 'timetable');

const word = name => choice.words[name] ?? name;
// Masjid details belong to the settings in another masjid's link, so they go back with it
function pageLink(names) {
  const all = new URLSearchParams(fromLink ? settingsLink() : '');
  for (const name of names) if (choice[name] !== TEXTS[name][0]) all.set(paramOf(name), choice[name]);
  if (writeWords(choice.words) !== writeWords(masjid.words)) all.set('words', writeWords(choice.words));
  return all;
}

const pageResetLink = () => `${fromLink ? `${settingsLink()}&` : ''}print=${choice.sheet}${choice.sheet === 'month' ? `&month=${choice.month}` : ''}`;

function saveChoice() {
  const own = new URLSearchParams({ print: choice.sheet });
  if (choice.sheet === 'month') own.set('month', choice.month);
  else {
    own.set('start', choice.start);
    own.set('days', choice.days);
    for (const name of ['design', 'times', 'suhoor']) own.set(name, choice[name]);
  }
  own.set('ink', choice.ink);
  if (theme && /[#&?]theme=/.test(location.href)) own.set('theme', theme);
  if (choice.from) own.set('from', choice.from);
  const all = pageLink(Object.keys(TEXTS));
  own.forEach((value, name) => all.set(name, value));
  history.replaceState(null, '', `${location.pathname}#${all}`);
}

// --- Times ---
const [published, dailyCopy] = await Promise.all([loadPublished(), loadDailyCopy()]);
const upload = loadUpload();
let masjidal = dailyCopy;
let problem = published.error ?? null;
let loading = Boolean(masjid.key);
let rows = isUploadActive(upload, published) ? upload.rows : published.rows;
let schedule = rows.length ? scheduleFor(rows) : [];

// --- Sheets ---
const daily = Object.keys(dailyOffsets());
const range = (from, count) => Array.from({ length: count }, (_, i) => addDays(from, i));
const contact = () => [choice.site, choice.address, choice.phone].filter(Boolean).join('  ·  ');
const clockIn = dates => clockChanges(addDays(dates[0], -1), masjid.timeZone).find(c => dates.includes(c.date));
// A time typed on the page, and the one after a clock change, which is the same unless typed too
const typed = (name, prayer) => {
  const first = readTimes(choice[name], prayer, parseTime);
  return first && { before: first, after: readTimes(choice[`${name}2`], prayer, parseTime) ?? first };
};
const typedOn = (times, date, clock) => (clock && date >= clock.date ? times.after : times.before);
function fridays(dates) {
  const own = typed('jumuah', 'Dhuhr');
  const clock = clockIn(dates);
  if (!own) return jumuahOnFridays(dates, masjidal?.days, clock?.date);
  return { times: Object.fromEntries(dates.filter(d => weekday(d) === 'Fri').map(d => [d, typedOn(own, d, clock)])), repeated: [], missing: [] };
}
function linesFor(dates) {
  const lines = printLines(dates, { schedule, published: masjidal?.days, source: sourceOf(), prayers, daily });
  const own = choice.sheet === 'ramadan' && typed('isha', 'Isha');
  if (!own) return lines;
  const without = list => list.filter(p => p !== 'Isha');
  return lines.map(l => ({ ...l, iqamah: { ...l.iqamah, Isha: typedOn(own, l.date, clockIn(dates))[0] }, changed: without(l.changed), follows: without(l.follows) }));
}
const jumuah = dates => jumuahPeriods(fridays(dates).times)
  .map(({ from, times }, i) => `${listOf(times.map(formatTime))}${i ? ` from ${shortDate(from)}` : ''}`).join('; ');
const iqamahCell = (line, prayer) => el('td', { class: `iqamah${line.changed.includes(prayer) ? ' changed' : ''}` }, time(line.iqamah[prayer]));
const facts = items => el('dl', { class: 'facts' }, ...items.filter(([, value]) => value).map(([name, value]) => el('div', {}, el('dt', {}, name), el('dd', {}, value))));
const shaded = lines => (lines.some(l => l.changed.length) ? `Boxed ${word('Iqamah')} times are new that day.` : null);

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

const autoTitle = () => (choice.sheet === 'ramadan' ? `${word('Ramadan')} ${ramadanYear(choice.start)}` : monthLabel(choice.month));
const titleText = () => choice.title || autoTitle();

function monthSheet() {
  const [year, number] = choice.month.split('-').map(Number);
  const dates = range(`${choice.month}-01`, new Date(Date.UTC(year, number, 0)).getUTCDate());
  const lines = linesFor(dates);
  const side = clockSide(dates);
  const clock = clockIn(dates);
  const sheet = el('article', { class: `sheet month ${choice.ink}` },
    el('header', {}, el('div', {}, el('h1', {}, choice.name), el('p', {}, contact())), el('h2', {}, titleText())),
    facts([[word('Jumuah'), jumuah(dates)], ['Clocks change', clockFact(clock)]]),
    el('table', {},
      el('thead', {},
        el('tr', {}, side.head(2), el('th', { rowspan: 2 }, 'Date'), el('th', { rowspan: 2 }, 'Day'), ...prayers.flatMap(p => [
          el('th', { colspan: 2, scope: 'colgroup' }, word(p)), p === 'Fajr' ? el('th', { rowspan: 2 }, word('Sunrise')) : null])),
        el('tr', {}, ...prayers.flatMap(() => [el('th', {}, word('Athan')), el('th', {}, word('Iqamah'))]))),
      el('tbody', {}, ...lines.map(l => el('tr', { class: rowClass(weekday(l.date) === 'Fri' && 'friday', side.row(l.date)) },
        side.cell(l.date), el('th', { scope: 'row' }, String(Number(l.date.slice(8)))), el('td', {}, weekday(l.date)),
        ...prayers.flatMap(p => [el('td', {}, time(l.row?.[p])), iqamahCell(l, p), p === 'Fajr' ? el('td', { class: 'sunrise' }, time(l.row?.Sunrise)) : null]))))),
    choice.note ? el('p', { class: 'note' }, choice.note) : null,
    el('footer', {}, choice.footer ?? shaded(lines)));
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
  // The same time for some days in a row is written once, as in the timetable. Friday keeps a row of its own.
  const clockAt = lines.findIndex(l => l.date === clockIn(lines.map(x => x.date))?.date);
  const grouped = (value, cell) => {
    const spans = mergedRows(lines.map((l, i) => (!Number.isFinite(value(l)) ? null : weekday(l.date) === 'Fri' ? `Friday ${i}` : value(l))), 3, clockAt);
    return l => {
      const rows = spans[l.number - 1];
      if (!rows) return null;
      const td = cell(l);
      if (rows > 1) {
        td.rowSpan = rows;
        td.classList.add('grouped');
      }
      return td;
    };
  };
  const athan = (prayer, attrs) => grouped(l => l.row?.[prayer], l => el('td', attrs, write(l.row?.[prayer])));
  const iqamah = prayer => grouped(l => l.iqamah[prayer], l => iqamahCell(l, prayer));
  const jumuahOr = cell => l => { // Jumuah takes the place of Dhuhr on Fridays
    const [first] = jumuahTimes[l.date] ?? [];
    return Number.isFinite(first) ? el('td', { class: 'jumuah' }, write(first)) : cell(l);
  };
  const suhoor = [word('Suhoor'), 'ends', grouped(l => l.row?.Fajr, l => el('td', { class: 'fast' }, write(l.row?.Fajr - choice.suhoor))), 'fast'];
  const sunrise = [word('Sunrise'), choice.words.Sunrise ? '' : 'Shuruq', athan('Sunrise', { class: 'sunrise' })];
  const days = [
    [word('Ramadan'), '', l => el('th', { scope: 'row' }, String(l.number))],
    ['Date', '', l => el('td', {}, shortDate(l.date))],
    ['Day', '', l => el('td', {}, weekday(l.date))],
  ];
  if (choice.times === 'iqamah') {
    return [...days, suhoor, [word('Fajr'), word('Iqamah'), iqamah('Fajr')], sunrise, [word('Dhuhr'), word('Iqamah'), jumuahOr(iqamah('Dhuhr'))], [word('Asr'), word('Iqamah'), iqamah('Asr')],
      [word('Iftar'), `${word('Maghrib')} ${word('Athan')}`, athan('Maghrib', { class: 'fast' }), 'fast'], [word('Maghrib'), word('Iqamah'), iqamah('Maghrib')], [word('Isha'), word('Iqamah'), iqamah('Isha')]];
  }
  // An Isha set for a while is written once, down the side of its days
  const spans = mergedRows(lines.map(l => l.iqamah.Isha), 5, clockAt);
  const isha = l => {
    const rows = spans[l.number - 1];
    if (!rows) return null;
    return rows === 1 ? el('td', { class: 'iqamah' }, fullTime(l.iqamah.Isha))
      : el('td', { class: 'iqamah merged', rowspan: rows }, el('span', {}, fullTime(l.iqamah.Isha)));
  };
  return [...days, suhoor, [word('Fajr'), word('Athan'), athan('Fajr')], sunrise, [word('Dhuhr'), word('Athan'), jumuahOr(athan('Dhuhr'))], [word('Asr'), word('Athan'), athan('Asr')],
    [word('Maghrib'), word('Iftar'), athan('Maghrib', { class: 'fast' }), 'fast'], [word('Isha'), word('Athan'), athan('Isha')], [word('Isha'), word('Iqamah'), isha]];
}

// An Isha that is one time all month is worth saying at the top too
const allMonth = lines => {
  const times = new Set(lines.map(l => l.iqamah.Isha));
  const [only] = times;
  return times.size === 1 && Number.isFinite(only) ? `${formatTime(only)} every night` : null;
};

const autoFooter = (lines, friday) => [
  friday && `On Fridays, the ${word('Dhuhr')} column shows ${/ and /.test(friday) ? 'the first ' : ''}${word('Jumuah')}.`,
  choice.times === 'iqamah' && shaded(lines),
  choice.suhoor ? `${word('Suhoor')} ends ${choice.suhoor} ${choice.suhoor === 1 ? 'minute' : 'minutes'} before ${word('Fajr')} ${word('Athan')}.` : `${word('Suhoor')} ends at ${word('Fajr')} ${word('Athan')}.`,
  `The start of ${word('Ramadan')} and Eid depend on the moon${choice.site || choice.phone ? `: check ${choice.site || choice.phone}` : ''}.`,
].filter(Boolean).join(' ');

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
        el('p', { class: 'masjid' }, choice.name),
        el('h1', {}, titleText(), choice.arabic ? el('span', { class: 'arabic', lang: 'ar', dir: 'rtl' }, choice.arabic) : null),
        el('p', { class: 'dates' }, `${dateLabel(dates[0])} to ${dateLabel(dates.at(-1))}`)),
      choice.design === 'stars' ? draws(rosette) : null),
    facts([[word('Jumuah'), friday], [`${word('Isha')} ${word('Iqamah')}`, allMonth(lines)], [word('Taraweeh'), choice.taraweeh], [word('Eid prayer'), choice.eid],
      ['Clocks change', clockFact(clock)]]),
    el('table', {},
      el('thead', {}, el('tr', {}, side.head(1), ...columns.map(([name, under, , kind]) => el('th', { scope: 'col', class: kind }, name, under ? el('small', {}, under) : null)))),
      el('tbody', {}, ...lines.map(l => el('tr', { class: rowClass(weekday(l.date) === 'Fri' && 'friday', side.row(l.date)) }, side.cell(l.date), ...columns.map(([, , cell]) => cell(l)))))),
    choice.note ? el('p', { class: 'note' }, choice.note) : null,
    el('footer', {},
      el('p', {}, choice.footer ?? autoFooter(lines, friday)),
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
  for (const [name, label] of [['jumuah', 'Jumuah'], ['jumuah2', 'Jumuah'], ['isha', 'Isha'], ['isha2', 'Isha']]) {
    if (choice[name] && !readTimes(choice[name], label === 'Isha' ? 'Isha' : 'Dhuhr', parseTime)) out.push(createNotice('error', `The ${label} time "${choice[name]}" is not a time, so it is not used. Write it like 7:30 PM.`));
  }
  const found = printProblems(lines, shownIqamah());
  const theirs = sourceOf() === 'masjidal';
  if (found.noAthan.length) out.push(createNotice('warning', `No times yet for ${spans(found.noAthan)}.${masjid.guest && masjid.key ? ' Masjidal shares this month and the next, so come back closer to the date.' : ''}`));
  if (found.noIqamah.length) out.push(createNotice('warning', `No Iqamah ${theirs ? 'on Masjidal ' : ''}for some prayers on ${spans(found.noIqamah)}.`));
  if (found.early.length) out.push(createNotice('error', `Iqamah is before Athan on ${spans(found.early)}. Correct it ${choice.isha ? 'here or ' : ''}${theirs ? 'on Masjidal' : 'in the settings'} before printing.`));
  if (!masjid.key && !choice.jumuah && lines.some(l => weekday(l.date) === 'Fri')) {
    out.push(createNotice('info', `Type your Jumuah time above to print it${choice.sheet === 'ramadan' ? ' in place of Dhuhr on Fridays' : ''}.`));
  }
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

const open = new Set(); // groups of fields left open
function group(id, label, ...fields) {
  const box = el('details', { id, open: open.has(id), ontoggle: () => (box.open ? open.add(id) : open.delete(id)) },
    el('summary', {}, label), el('div', { class: 'fields' }, ...fields));
  return box;
}
/** A field for one of TEXTS. auto is what an empty title or untouched footer shows. */
const textField = (name, label, { auto = '', ...props } = {}) => field(label,
  text(`print-${name}`, choice[name] ?? auto, { maxlength: TEXTS[name][1], ...props }),
  value => { choice[name] = TEXTS[name][0] === null && (value === auto || (name === 'title' && !value.trim())) ? null : value.trim(); });

// Shrink a long name or title until it fits its header. The designs without a fixed height get 26 mm.
function fitTitle() {
  const title = document.querySelector('.ramadan .title');
  if (!title) return;
  const header = title.parentElement;
  const mm = 96 / 25.4;
  for (let fit = 1; fit >= 0.4; fit -= 0.05) {
    title.style.setProperty('--fit', fit.toFixed(2));
    const style = getComputedStyle(header);
    const fixed = ['banner', 'night', 'arch'].includes(choice.design);
    const room = fixed ? header.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) : 26 * mm;
    if (title.scrollHeight <= room + 1 && title.scrollWidth <= title.clientWidth + 1) break;
  }
}

// On a narrow screen, show the whole sheet smaller. Printing is not affected.
function fitSheet() {
  const box = document.getElementById('sheet');
  box.style.removeProperty('--zoom'); // measure at full size
  fitTitle();
  const width = box.firstElementChild.offsetWidth;
  if (width > box.clientWidth) box.style.setProperty('--zoom', (box.clientWidth / width).toFixed(4));
}

function draw(focusId) {
  const ramadan = choice.sheet === 'ramadan';
  const { sheet, lines } = ramadan ? ramadanSheet() : monthSheet();
  const dates = lines.map(l => l.date);
  document.getElementById('sheet').replaceChildren(sheet);
  fitSheet();
  document.fonts?.ready.then(fitSheet);
  document.title = `${choice.name} ${titleText()}`;
  const months = [...new Set([...schedule.map(e => monthKey(e.row.date)), choice.month])].sort();
  const clock = clockIn(dates);
  const fromMasjidal = { placeholder: masjid.key ? 'From Masjidal' : '12:30 PM, 1:10 PM' };
  const sameTime = { placeholder: 'Same as before' };
  const fields = [
    field('Print', pick('print-sheet', [['month', 'A month'], ['ramadan', 'Ramadan schedule']], choice.sheet), v => { choice.sheet = v; choice.from = null; choice.title = null; choice.footer = null; }),
    ...(ramadan ? [
      field('First day', text('print-start', choice.start, { type: 'date', required: true }), v => { if (parseDate(v)) choice.start = v; }),
      field('Days', pick('print-days', [['30', '30'], ['29', '29']], String(choice.days)), v => { choice.days = Number(v); }),
      field('Design', pick('print-design', DESIGNS, choice.design), v => { choice.design = v; }),
    ] : [field('Month', pick('print-month', months.map(m => [m, monthLabel(m)]), choice.month), v => { choice.month = v; })]),
    field('Ink', pick('print-ink', INKS, choice.ink), v => { choice.ink = v; }),
    masjid.key ? field('Iqamah from', pick('print-from', SOURCES, sourceOf()), v => { choice.from = v; }) : null,
    group('print-more', ramadan ? '🕌 Jumuah, Isha, Taraweeh, Eid and note' : '🕌 Jumuah and note',
      textField('jumuah', clock ? 'Jumuah before clocks change' : 'Jumuah', fromMasjidal),
      clock ? textField('jumuah2', 'Jumuah after clocks change', sameTime) : null,
      ...(ramadan ? [
        textField('isha', clock ? 'Isha before clocks change' : 'Isha Iqamah', { placeholder: sourceOf() === 'masjidal' ? 'From Masjidal' : 'From this timetable' }),
        clock ? textField('isha2', 'Isha after clocks change', sameTime) : null,
        textField('taraweeh', 'Taraweeh', { placeholder: 'Right after Isha' }),
        textField('eid', 'Eid prayer', { placeholder: '8:00 AM, Takbiraat at 7:30 AM' }),
        field('Times shown', pick('print-times', TIMES, choice.times), v => { choice.times = v; }),
        field('Suhoor ends, minutes before Fajr', text('print-suhoor', String(choice.suhoor), { type: 'number', min: 0, max: 60, step: 1 }), v => { choice.suhoor = Math.max(0, Math.min(60, Math.round(Number(v)) || 0)); }),
      ] : []),
      textField('note', 'Note', { placeholder: 'Iftar program, announcements…' })),
    group('print-details', '📝 Masjid details, title and footer',
      textField('name', 'Masjid name', { required: true }),
      textField('address', 'Address'), textField('site', 'Website'), textField('phone', 'Phone'),
      textField('title', 'Title', { auto: autoTitle() }),
      ramadan ? textField('arabic', 'Arabic greeting', { dir: 'rtl', lang: 'ar' }) : null,
      textField('footer', 'Line at the bottom', { auto: (ramadan ? autoFooter(lines, jumuah(dates)) : shaded(lines)) ?? '' })),
    group('print-words', '🔤 Your spelling of prayers and headings',
      ...WORDS.map(w => field(w, text(`print-word-${w.replace(' ', '-')}`, choice.words[w] ?? '', { maxlength: 20, placeholder: w }), v => {
        const { [w]: _, ...others } = choice.words;
        choice.words = { ...others, ...readWords(`${w}:${v.replace(/[,:]/g, ' ')}`) };
      }))),
  ];
  document.getElementById('controls').replaceChildren(
    el('nav', {}, el('a', { href: `./${masjid.guest ? `#${pageLink(['name', ...Object.keys(CONTACT)])}` : fromLink ? `#${settingsLink()}` : ''}` }, '‹ Back to the timetable')),
    el('form', { onsubmit: e => e.preventDefault() }, ...fields),
    ...notices(lines),
    el('div', { class: 'actions' },
      el('button', { type: 'button', class: 'primary', onclick: () => window.print() }, '🖨️ Print or save as PDF'),
      el('button', { type: 'button', onclick: e => { saveChoice(); copyText(e.currentTarget, location.href); } }, 'Copy link to this sheet'),
      el('button', { type: 'button', onclick: () => { location.hash = pageResetLink(); } }, 'Undo my changes')));
  if (focusId) document.getElementById(focusId)?.focus();
}

window.addEventListener('hashchange', () => location.reload());
let boxWidth = innerWidth;
window.addEventListener('resize', () => {
  if (boxWidth === innerWidth) return; // a phone's address bar coming or going
  boxWidth = innerWidth;
  fitSheet();
});
draw();
if (masjid.key) try {
  masjidal = await fetchMasjidal(masjidal);
  if (masjid.guest) {
    rows = rowsFromDays(masjidal.days);
    schedule = scheduleFor(rows);
  }
} catch (e) {
  console.warn('Live Masjidal times could not be read.', e);
  if (masjid.guest) problem = masjidalError(e);
}
if (loading) {
  loading = false;
  draw(document.activeElement?.id);
}
