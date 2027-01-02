// The TV screen: today's times and a countdown, for a screen left on in the masjid.
//   tv.html#hijri=-1&jumuah=12:30 PM,1:10 PM&note=...&from=timetable&seconds=1&contrast=high
// Options are kept in the address, next to any settings from a link.
const version = new URL(import.meta.url).search;
const [
  { clockChanges, daysBetween },
  { CONTACT, PRAYERS: prayers },
  { fetchMasjidal, fromLink, loadDailyCopy, loadPublished, masjid, masjidalError, problems, rowsFromDays, scheduleFor, settingsLink, theme },
  { addDays, readTimes },
  { copyText, dateLabel, el },
  { formatTime, parseTime },
  { countdown, dayTimes, hijriLabel, iqamahChange, nextEvent, timeInZone },
] = await Promise.all([
  import(`./dst.js${version}`),
  import(`./settings.js${version}`),
  import(`./data.js${version}`),
  import(`./printable.js${version}`),
  import(`./timetable-layout.js${version}`),
  import(`./timetable-utils.js${version}`),
  import(`./tv-times.js${version}`),
  import(`./theme.js${version}`),
  import(`./version.js${version}`),
]);

const MINUTE = 60 * 1000;
const REFRESH_EVERY = 10 * MINUTE;
const ANNOUNCE_DAYS = 7;
const OLD_AFTER = 45 * MINUTE; // several refreshes have failed by then
document.title = `${masjid.name}: TV screen`;

// --- Options ---
const params = new URLSearchParams(location.hash.slice(1));
const options = {
  hijri: /^-?[0-2]$/.test(params.get('hijri')) ? Number(params.get('hijri')) : 0,
  jumuah: (params.get('jumuah') ?? masjid.jumuah ?? '').slice(0, CONTACT.jumuah),
  note: (params.get('note') ?? '').slice(0, 200),
  from: params.get('from') === 'timetable' ? 'timetable' : 'masjidal',
  seconds: params.get('seconds') === '1',
  contrast: params.get('contrast') === 'high' ? 'high' : '',
};
function address(shownTheme = /[#&?]theme=/.test(location.href) && theme) {
  const all = new URLSearchParams(fromLink ? settingsLink() : '');
  if (options.hijri) all.set('hijri', options.hijri);
  if (options.jumuah !== (masjid.jumuah ?? '')) all.set('jumuah', options.jumuah);
  if (options.note) all.set('note', options.note);
  if (options.from === 'timetable' && masjid.key) all.set('from', options.from);
  if (options.seconds) all.set('seconds', 1);
  if (options.contrast) all.set('contrast', options.contrast);
  if (shownTheme) all.set('theme', shownTheme);
  return `${location.pathname}${all.size ? `#${all}` : ''}`;
}

// --- Times ---
let published = { rows: [] };
let masjidal = null;
let schedule = new Map();
let readAt = null; // when the times were last read from where they come from
let problem = null;
let clockOff = 0;
let drawn = null; // the minute last worked out; null after anything changed

function prepare() {
  const rows = published.rows;
  schedule = new Map((rows.length ? scheduleFor(rows) : []).map(entry => [entry.row.date, entry]));
}
const dayOf = date => dayTimes(date, {
  entry: schedule.get(date), published: masjidal?.days[date], source: options.from,
  jumuah: options.jumuah ? readTimes(options.jumuah, 'Dhuhr', parseTime) : null,
});

async function load() {
  const [latest, copy] = await Promise.all([loadPublished(), loadDailyCopy()]);
  if (latest.rows.length) published = latest;
  problem = latest.error ?? null;
  if (copy && !(masjidal?.fetchedAt > copy.fetchedAt)) masjidal = copy;
  if (masjidal) readAt = Date.parse(masjidal.fetchedAt);
  else if (latest.rows.length && masjid.csv) readAt = latest.keptFrom ? Date.parse(latest.keptFrom) : Date.now();
  prepare();
}
async function readMasjidal() {
  if (!masjid.key) return;
  try {
    masjidal = await fetchMasjidal(masjidal);
    readAt = Date.now();
    if (masjid.guest) published = { rows: rowsFromDays(masjidal.days) };
    problem = null;
    prepare();
  } catch (e) {
    console.warn('Live Masjidal times could not be read.', e);
    if (masjid.guest) problem = masjidalError(e);
  }
}

/** How far this device's clock is from the server's, in milliseconds. A wrong clock means a wrong countdown. */
async function checkClock() {
  try {
    const sent = Date.now();
    const res = await fetch(`./version.json?clock=${sent}`, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    const server = Date.parse(res.headers.get('date'));
    if (Number.isFinite(server)) clockOff = (sent + Date.now()) / 2 - server;
  } catch { /* offline: keep what was found before */ }
}

// --- Screen ---
const word = name => masjid.words[name] ?? name;
const longDate = date => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' });
const time = minutes => {
  if (!Number.isFinite(minutes)) return ['—'];
  const [clock, half] = formatTime(minutes).split(' ');
  return [clock, el('small', {}, half)];
};
const screen = document.getElementById('screen');
const clock = el('p', { class: 'clock' });
const dates = el('p', { class: 'dates' });
const next = el('section', { class: 'next' });
const table = el('div', { class: 'times' });
const news = el('div', { class: 'news' });
screen.append(
  el('div', { class: 'side' }, el('h1', {}, masjid.name), clock, dates, next),
  table, news);

const replace = (node, key, ...children) => { // only touch the page when something changed
  if (node.dataset.key === key) return;
  node.dataset.key = key;
  node.replaceChildren(...children);
};

const nth = n => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const LABEL = {
  athan: name => [`${word(name)} ${word('Athan')}`, 'in'],
  iqamah: name => [`${word(name)} ${word('Iqamah')}`, 'in'],
  jumuah: (name, { number, of }) => [`${of > 1 ? `${nth(number)} ` : ''}${word('Jumuah')}`, 'in'],
  sunrise: () => [word('Sunrise'), 'in'],
};

function drawTable(day, event, today) {
  const key = JSON.stringify([day, event, today]);
  const friday = day.jumuah.length > 0;
  const row = (name, label, athan, iqamah) => el('div', { class: `row${event?.name === name ? ' current' : ''}${name === 'Sunrise' ? ' sunrise' : ''}`, role: 'row' },
    el('span', { role: 'rowheader' }, label), el('span', { role: 'cell' }, ...time(athan)), el('span', { role: 'cell', class: 'iqamah' }, ...iqamah));
  replace(table, key,
    el('div', { class: 'row head', role: 'row' },
      el('span', { role: 'columnheader' }, day.date === today ? 'Today' : day.date > today ? 'Tomorrow' : 'Tonight'),
      el('span', { role: 'columnheader' }, word('Athan')), el('span', { role: 'columnheader' }, word('Iqamah'))),
    ...prayers.flatMap(p => [
      row(p, p === 'Dhuhr' && friday ? word('Jumuah') : word(p), day.athan[p], time(p === 'Dhuhr' && friday ? (event?.kind === 'jumuah' ? event.minutes : day.jumuah[0]) : day.iqamah[p])),
      ...(p === 'Fajr' ? [row('Sunrise', word('Sunrise'), day.athan.Sunrise, [])] : []),
    ]));
}

const howLong = ms => (ms < 120 * MINUTE ? `${Math.round(ms / MINUTE)} minutes` : ms < 48 * 60 * MINUTE ? `${Math.round(ms / (60 * MINUTE))} hours` : `${Math.round(ms / (24 * 60 * MINUTE))} days`);

function drawNews(today, now) {
  const items = [];
  const fridayDate = Array.from({ length: 7 }, (_, i) => addDays(today, i)).find(d => new Date(`${d}T00:00:00Z`).getUTCDay() === 5);
  const jumuah = dayOf(fridayDate)?.jumuah ?? [];
  if (jumuah.length) items.push(['', word('Jumuah'), jumuah.map(formatTime).join('  ·  ')]);
  const change = iqamahChange(dayOf, today, ANNOUNCE_DAYS);
  if (change) items.push(['change', `New ${word('Iqamah')} from ${longDate(change.date)}`, Object.entries(change.times).map(([p, t]) => `${word(p)} ${formatTime(t)}`).join('  ·  ')]);
  const [shift] = clockChanges(addDays(today, 1), masjid.timeZone, 1);
  if (shift && daysBetween(today, shift.date) <= ANNOUNCE_DAYS) {
    items.push(['change', longDate(shift.date), `Clocks go ${shift.minutes > 0 ? 'forward' : 'back'} ${Math.abs(shift.minutes) === 60 ? '1 hour' : `${Math.abs(shift.minutes)} minutes`}`]);
  }
  if (options.note) items.push(['note', '', options.note]);
  if (Math.abs(clockOff) > 2 * MINUTE) items.push(['warning', 'Check the time on this device', `Its clock is ${howLong(Math.abs(clockOff))} ${clockOff > 0 ? 'fast' : 'slow'}`]);
  if (readAt && now - readAt > OLD_AFTER) {
    const read = timeInZone(readAt, masjid.timeZone);
    items.push(['warning', 'No connection', `Times last read ${read.date === today ? 'today' : longDate(read.date)} at ${formatTime(read.hour * 60 + read.minute)}`]);
  }
  if (problems.length) items.push(['warning', 'Part of this link could not be used', problems.join(' ')]);
  replace(news, JSON.stringify(items), ...items.map(([kind, title, text]) => el('p', { class: `item ${kind}` }, title ? el('b', {}, title) : null, text)));
}

let event = null;
/** The parts that change by the minute or with the times. */
function drawMinute(now, at) {
  replace(dates, `${at.date}${options.hijri}`, longDate(at.date), el('br'), hijriLabel(at.date, options.hijri));
  // A few pixels' drift keeps the picture from burning into the screen
  screen.style.translate = `${(at.minute % 5) - 2}px ${(Math.floor(at.minute / 5) % 5) - 2}px`;
  // Yesterday's Isha can be after midnight, and the day ends with tomorrow's Fajr
  const days = [-1, 0, 1].map(n => dayOf(addDays(at.date, n))).filter(Boolean);
  event = dayOf(at.date) ? nextEvent(days, now, masjid.timeZone) : null;
  drawNews(at.date, now);
  const shown = days.find(d => d.date === event?.date);
  if (!shown) {
    const text = problem ?? (loading ? 'Loading times…' : 'There are no times for today.');
    replace(next, `message${text}`, el('p', { class: 'message' }, text));
    replace(table, 'none');
    return;
  }
  drawTable(shown, event, at.date);
  const [label, joint] = LABEL[event.kind](event.name, event);
  replace(next, `${event.kind}${event.name}${event.at}${event.now}`, ...(event.now
    ? [el('p', {}, 'It is time for'), el('p', { class: 'count' }, label)]
    : [el('p', {}, `${label} ${joint}`), el('p', { class: 'count', role: 'timer' })]));
  next.classList.toggle('now', event.now);
}

function draw() {
  const now = Date.now();
  const at = timeInZone(now, masjid.timeZone);
  const two = n => String(n).padStart(2, '0');
  replace(clock, `${at.hour}:${at.minute}:${options.seconds ? at.second : ''}`,
    `${at.hour % 12 || 12}:${two(at.minute)}`, options.seconds ? el('span', { class: 'seconds' }, `:${two(at.second)}`) : '', el('small', {}, at.hour < 12 ? 'AM' : 'PM'));
  const minute = `${at.date} ${at.hour}:${at.minute}`;
  if (drawn !== minute) {
    drawn = minute;
    drawMinute(now, at);
  }
  if (event && !event.now) next.querySelector('.count').textContent = countdown(event.at - now);
}
/** Work everything out again, after the times or options changed. */
function redraw() {
  drawn = null;
  draw();
}

// --- Options panel: shown by moving the pointer, touching the screen or pressing a key ---
const panel = document.getElementById('options');
const openButton = document.getElementById('open-options');
const set = (name, value) => { options[name] = value; history.replaceState(null, '', address()); redraw(); };
function option(id, label, input, apply) {
  input.addEventListener('change', () => apply(input));
  return el('label', { for: id }, label, input);
}
const pick = (id, choices, value) => {
  const select = el('select', { id }, ...choices.map(([v, name]) => el('option', { value: v }, name)));
  select.value = String(value);
  return select;
};
const jumuahInput = el('input', { id: 'tv-jumuah', maxlength: CONTACT.jumuah, placeholder: masjid.key ? 'From Masjidal' : '12:30 PM, 1:10 PM', value: options.jumuah });
document.getElementById('option-fields').append(...[
  option('tv-hijri', 'Hijri date', pick('tv-hijri', [[-2, '2 days earlier'], [-1, '1 day earlier'], [0, 'As calculated'], [1, '1 day later'], [2, '2 days later']], options.hijri), i => set('hijri', Number(i.value))),
  option('tv-jumuah', word('Jumuah'), jumuahInput, i => {
    i.setCustomValidity(!i.value.trim() || readTimes(i.value, 'Dhuhr', parseTime) ? '' : 'Write times like 12:30 PM, 1:10 PM.');
    if (i.reportValidity()) set('jumuah', i.value.trim());
  }),
  masjid.key ? option('tv-from', word('Iqamah'), pick('tv-from', [['masjidal', 'From Masjidal'], ['timetable', 'From this timetable']], options.from), i => set('from', i.value)) : null,
  option('tv-note', 'Message', el('input', { id: 'tv-note', maxlength: 200, value: options.note, placeholder: 'Please silence your phone' }), i => set('note', i.value.trim())),
  option('tv-seconds', 'Clock', pick('tv-seconds', [['', 'Hours and minutes'], ['1', 'With seconds']], options.seconds ? '1' : ''), i => set('seconds', i.value === '1')),
  option('tv-contrast', 'Colors', pick('tv-contrast', [['', 'Light or dark'], ['high', 'High contrast']], options.contrast), i => { set('contrast', i.value); showContrast(); }),
].filter(Boolean));
function showContrast() {
  document.documentElement.toggleAttribute('data-contrast', Boolean(options.contrast));
  if (options.contrast) document.documentElement.dataset.contrast = options.contrast;
  document.getElementById('theme-toggle').hidden = Boolean(options.contrast); // it would change nothing
}
showContrast();
document.getElementById('full-screen').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {});
});
document.getElementById('copy-link').addEventListener('click', e => copyText(e.currentTarget, location.origin + address(document.documentElement.dataset.theme === 'light' && 'light')));
document.getElementById('back').href = `./${fromLink ? `#${settingsLink()}` : ''}`;
panel.append(...document.querySelectorAll('body > .version-bar, body > .version-notes'));

function toggleOptions(open) {
  panel.hidden = !open;
  document.documentElement.classList.toggle('options-open', open);
  openButton.setAttribute('aria-expanded', String(open));
  (open ? document.getElementById('full-screen') : openButton).focus();
}
openButton.addEventListener('click', () => toggleOptions(panel.hidden));
document.getElementById('close-options').addEventListener('click', () => toggleOptions(false));
let hideTimer;
for (const type of ['pointermove', 'pointerdown', 'keydown']) {
  addEventListener(type, e => {
    if (e.key === 'Escape' && !panel.hidden) toggleOptions(false);
    document.documentElement.classList.add('awake');
    if (type === 'keydown' && panel.hidden && document.activeElement === document.body) {
      e.preventDefault(); // the first press only shows the button; otherwise OK on a TV remote would press it too
      openButton.focus();
    }
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      document.documentElement.classList.remove('awake');
      if (document.activeElement === openButton) openButton.blur();
    }, 5000);
  });
}

// --- Keeping it running ---
async function keepScreenOn() {
  try { await navigator.wakeLock?.request('screen'); } catch { /* not allowed here: the device's own setting decides */ }
}
let loading = true;
let refreshing = false;
async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    checkClock().then(redraw);
    await load();
    redraw();
    await readMasjidal();
  } finally {
    loading = false;
    refreshing = false;
  }
  redraw();
}
keepScreenOn();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { keepScreenOn(); refresh(); } });
addEventListener('online', refresh);
addEventListener('hashchange', () => location.reload());
setInterval(refresh, REFRESH_EVERY);
setInterval(draw, 250); // four times a second, so no second is skipped
window.screenStarted = true; // see tv.html
draw();
refresh();
