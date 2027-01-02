// index.html loads this file with ?v=<version>, set per deploy. Pass it on, so a new app.js can never
// be paired with older cached modules.
const version = new URL(import.meta.url).search;
const [
  { clockChanges, dateInZone, daysBetween },
  { methodLabel },
  { checkPublished, publishedState },
  { parseCSV, parseTime, formatTime },
  { dayOfWeek, iqamahChanges, weekStartOf },
  { changeMessage, nextChange },
  { PRAYERS: prayers, ROUNDINGS },
  {
    UPLOAD_KEY, UPLOAD_META_KEY, dailyOffsets, fetchMasjidal, fromLink, getSettings, isUploadActive, loadDailyCopy, loadPublished, loadUpload,
    masjid, masjidalError, problems, rowsFromDays, saveLinkOnDevice, scheduleFor, seasonalRules, settingsLink, store, today: masjidToday, updateSettings, view: pageView,
  },
  { ALL_MONTHS, copyText, createCSVUpload, createDailyPicker, createFinder, createLegend, createMonthPager, createNotice, createOffsetControls, createRoundingSelector, createSeasonalRules, createWeekStartSelector, dateLabel, downloadFile, el, findMarks, monthKey, renderChangeCard, renderClockCard, renderTimetable, showFound },
] = await Promise.all([
  import(`./dst.js${version}`),
  import(`./calculate.js${version}`),
  import(`./published.js${version}`),
  import(`./timetable-utils.js${version}`),
  import(`./timetable-calc.js${version}`),
  import(`./message.js${version}`),
  import(`./settings.js${version}`),
  import(`./data.js${version}`),
  import(`./timetable-layout.js${version}`),
  import(`./theme.js${version}`),
  import(`./version.js${version}`),
]);

const embedded = pageView === 'embed';
if (masjid.guest) document.title = `${masjid.name}: Athan & Iqamah times`;
window.addEventListener('hashchange', () => location.reload()); // another settings link was opened here

// --- Masjidal widgets ---
// Added here rather than in index.html, because a link can name another masjid's. Their fonts must
// load at page level: the widget's shadow DOM cannot load them itself.
function addWidgets() {
  if (embedded || !masjid.widget || !masjid.key) return;
  const widget = type => el('masjidal-widget', { async: true, 'widget-id': masjid.widget, type, 'api-key': masjid.key });
  document.getElementById('prayer-widget').append(widget('prayer'));
  document.getElementById('announcement-widget').append(widget('announcement'));
  document.head.append(
    el('link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }),
    el('link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Lato:wght@400;700&family=Amiri:wght@400;700&display=swap' }),
    el('script', { src: 'https://widgets.masjidal.com/timetable/v0/widget.js', async: true }));
}
addWidgets();

// --- Debug Toggle Logic ---
const DEBUG_KEY = 'debugMode';
window.debugEnabled = store.get(DEBUG_KEY) === 'true';
window.debugLog = (...args) => { if (window.debugEnabled) console.log(...args); };

const debugToggleBtn = document.getElementById('debug-toggle');
function updateDebugButton() {
  debugToggleBtn.textContent = window.debugEnabled ? '🐛 Debug: ON' : '🐛 Debug: OFF';
  debugToggleBtn.style.backgroundColor = window.debugEnabled ? '#10b981' : '';
  debugToggleBtn.style.color = window.debugEnabled ? '#fff' : '';
}
updateDebugButton();
debugToggleBtn.addEventListener('click', () => {
  window.debugEnabled = !window.debugEnabled;
  store.set(DEBUG_KEY, window.debugEnabled);
  updateDebugButton();
  console.log(`Debug mode ${window.debugEnabled ? 'ENABLED' : 'DISABLED'}`);
});

// --- Config/state ---
const columnOrders = {
  'athan-offset-raw-iqamah': ['Athan', 'Offset', 'Raw', 'Iqamah'],
  'athan-raw-offset-iqamah': ['Athan', 'Raw', 'Offset', 'Iqamah'],
  'athan-iqamah-offset-raw': ['Athan', 'Iqamah', 'Offset', 'Raw'],
  'athan-iqamah-raw-offset': ['Athan', 'Iqamah', 'Raw', 'Offset'],
};
const columnOrder = embedded ? ['Athan', 'Iqamah'] : columnOrders[store.get('selectedColumnOrder')] ?? columnOrders['athan-offset-raw-iqamah'];

// --- Timetable source ---
let [published, savedMasjidal] = await Promise.all([loadPublished(), loadDailyCopy()]);
let masjidal = savedMasjidal;
let upload = loadUpload();
let uploadError = null;
let masjidalProblem = null;
let selectedMonth = null;

const usingUpload = () => isUploadActive(upload, published);

function setUploadActive(active) {
  const meta = { name: upload.name, replaces: active ? published.key : null };
  store.set(UPLOAD_META_KEY, JSON.stringify(meta));
  Object.assign(upload, meta);
  selectedMonth = null;
  render();
}

function handleUpload(text, name) {
  try {
    const parsed = parseCSV(text); // check it before replacing anything
    if (!store.set(UPLOAD_KEY, text)) throw new Error('This browser did not allow it to be saved.');
    upload = { ...parsed, name };
    uploadError = null;
    setUploadActive(true);
  } catch (e) {
    uploadError = `"${name}" was not loaded. ${e.message}`;
    render();
  }
}

function removeUpload() {
  store.remove(UPLOAD_KEY);
  store.remove(UPLOAD_META_KEY);
  upload = null;
  render();
}

function sourceNotices(source, today) {
  const notices = [];
  const { rows, warnings } = source;
  const range = rows.length ? `${dateLabel(rows[0].date)} to ${dateLabel(rows[rows.length - 1].date)}` : '';
  if (fromLink && !masjid.guest && !embedded) {
    notices.push(createNotice('info', 'Showing settings from a link. Your own saved settings are not changed.', [
      { label: 'Save on this device', onClick: saveLinkOnDevice },
      { label: 'Use my settings', onClick: () => location.replace(location.pathname) },
    ]));
  }
  if (problems.length) notices.push(createNotice('warning', `Part of this link could not be used. ${problems.join(' ')}`));
  if (masjidalProblem) notices.push(createNotice('error', masjidalProblem));
  if (uploadError) notices.push(createNotice('error', uploadError));
  if (published.error) notices.push(createNotice('error', published.error));
  if (published.keptFrom) notices.push(createNotice('warning', `The timetable could not be read just now. Showing the one from ${dateLabel(dateInZone(new Date(published.keptFrom), masjid.timeZone))}.`));
  if (usingUpload()) {
    notices.push(createNotice('info', `Showing your uploaded file${upload.name ? ` ${upload.name}` : ''} (${range}), on this device only.`,
      published.rows.length ? [{ label: 'Use published timetable', onClick: () => setUploadActive(false) }] : []));
  } else if (upload) {
    notices.push(createNotice('info', 'Showing the published timetable. A file you uploaded earlier is still saved on this device.', [
      ...(upload.rows.length ? [{ label: 'Use my upload', onClick: () => setUploadActive(true) }] : []),
      { label: 'Remove it', onClick: removeUpload },
    ]));
  }
  if (warnings.length) notices.push(createNotice('warning', 'Some of this file could not be read.', [], warnings));
  if (rows.length && !rows.some(r => r.date === today)) {
    notices.push(createNotice('warning', `There are no times for today. This timetable covers ${range}.`));
  }
  return notices;
}

// Bring the Masjidal times up to date. If that fails, the daily copy stays; another masjid has no copy,
// so there the reason is shown.
async function refreshFromMasjidal() {
  if (!masjid.key) return;
  try {
    masjidal = await fetchMasjidal(masjidal);
    if (masjid.guest) published.rows = rowsFromDays(masjidal.days);
    masjidalProblem = null;
  } catch (e) {
    console.warn('Live Masjidal times could not be read.', e);
    if (!masjid.guest || masjidal?.live) return; // times read while the page was open stay
    masjidalProblem = `${masjidalError(e)}${masjidal ? ` Showing the times read on ${dateLabel(dateInZone(new Date(masjidal.fetchedAt), masjid.timeZone))}.` : ''}`;
  }
  if (masjid.guest) renderInPlace();
  else {
    redrawSection();
    renderChange();
  }
}

const STALE_AFTER_DAYS = 3;
const COMPARE_KEY = 'compareMasjidal';
const comparing = () => Boolean(masjidal) && !embedded && store.get(COMPARE_KEY) !== 'false';

function describeRange({ prayer, from, to }) {
  return `${prayer}, ${from === to ? dateLabel(from) : `${dateLabel(from)} to ${dateLabel(to)}`}`;
}

function masjidalNotices(rows, today) {
  if (!comparing()) return [];
  const { early, mismatch } = checkPublished(masjidal.days, rows, today);
  const fetched = dateInZone(new Date(masjidal.fetchedAt), masjid.timeZone);
  const notices = [];
  if (early.length) {
    notices.push(createNotice('error', `Iqamah is published before Athan on Masjidal. Please correct it there: ${early.map(describeRange).join('; ')}.`));
  }
  if (mismatch.length) {
    notices.push(createNotice('warning', 'Some Athan times on Masjidal differ from this timetable.', [], mismatch.map(describeRange)));
  }
  if (daysBetween(fetched, today) > STALE_AFTER_DAYS) {
    notices.push(createNotice('warning', `Masjidal times have not updated since ${dateLabel(fetched)}, so they may be out of date.`));
  }
  return notices;
}

function compareToggle() {
  const label = document.createElement('label');
  label.className = 'compare-toggle';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.id = 'compare-masjidal';
  input.checked = comparing();
  input.addEventListener('change', () => {
    store.set(COMPARE_KEY, String(input.checked));
    render();
    document.getElementById('compare-masjidal').focus({ preventScroll: true });
  });
  const fetched = new Date(masjidal.fetchedAt);
  const age = masjidal.live
    ? `live, checked at ${fetched.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
    : `updated ${dateLabel(dateInZone(fetched, masjid.timeZone))}`;
  label.append(input, ` Show Iqamah published on Masjidal (${age})`);
  return label;
}

// Masjidal keeps using the last Iqamah entered until the next one, so the file lists only the dates
// on which a time changes. Prayers that follow Athan daily are left out: Masjidal does those itself.
function exportButton(entries, today) {
  const exported = prayers.filter(p => !(p in dailyOffsets()));
  const changes = iqamahChanges(entries, exported, today);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'export-button';
  button.textContent = 'Download Iqamah changes';
  button.title = 'CSV of the dates on which Iqamah changes, from today to the last month shown';
  button.disabled = !changes.length;
  button.addEventListener('click', () => {
    const usDate = date => `${date.slice(5, 7)}/${date.slice(8)}/${date.slice(0, 4)}`;
    const lines = [['Date', ...exported], ...changes.map(c => [usDate(c.date), ...exported.map(p => formatTime(c.times[p]))])];
    downloadFile(`iqamah-changes-${changes[0].date}.csv`, `${lines.map(l => l.join(',')).join('\r\n')}\r\n`);
  });
  return button;
}

function renderClock(rows, today) {
  const [next, following] = clockChanges(today, masjid.timeZone);
  const index = next ? rows.findIndex(r => r.date === next.date) : -1;
  const shift = index > 0 ? prayers.map(prayer => ({
    prayer, before: formatTime(rows[index - 1][prayer]) || '—', after: formatTime(rows[index][prayer]) || '—',
  })) : [];
  renderClockCard(document.getElementById('clock-change'), { next, following, days: next ? daysBetween(today, next.date) : null, shift });
}

// --- Rendering ---
const VIEW_KEY = 'monthView';
const section = document.createElement('section');
section.className = 'timetable-section';
document.getElementById('app-container').append(section);

// The mark being looked for in the table, and the day it is on
let finding = null;

// Redraw the timetable where it is, keeping the scroll position and focus
let redrawSection = () => {};

const printLink = (sheet, month) => `./print.html#${[
  fromLink && settingsLink(), `print=${sheet}`, month && `month=${month}`].filter(Boolean).join('&')}`;

let currentSchedule = [];
function renderChange() {
  const today = masjidToday();
  const daily = dailyOffsets();
  const change = embedded ? null : nextChange(currentSchedule, prayers.filter(p => !(p in daily)), today); // daily ones always change
  const theirs = masjidal?.days[change?.date];
  renderChangeCard(document.getElementById('next-change'), {
    change,
    days: change && daysBetween(today, change.date),
    text: change && changeMessage({
      name: masjid.name, change, prayers, daily, words: masjid.words, entry: currentSchedule.find(e => e.row.date === change.date),
    }),
    differs: prayers.filter(p => !(p in daily) && Number.isFinite(theirs?.[p]?.iqamah) && theirs[p].iqamah !== change.times[p]),
  });
}

function renderSection(schedule, today, focusId, jump = false) {
  redrawSection = () => {
    const { scrollLeft, scrollTop } = section.querySelector('.table-container'); // lost once redrawn
    const focused = section.contains(document.activeElement) ? document.activeElement.id : null;
    renderSection(schedule, today, focused);
    section.querySelector('.table-container').scrollTo(scrollLeft, scrollTop);
  };
  const months = [...new Set(schedule.map(e => monthKey(e.row.date)))];
  const todayMonth = monthKey(today);
  const saved = store.get(VIEW_KEY);
  const view = embedded && !saved ? '1' : ['1', '2', ALL_MONTHS].includes(saved) ? saved : '2';
  if (!months.includes(selectedMonth)) {
    // This month, or the closest one there is
    selectedMonth = months.findLast(m => m <= todayMonth) ?? months[0];
  }
  const start = months.indexOf(selectedMonth);
  const shown = view === ALL_MONTHS ? months : months.slice(start, start + Number(view));
  const entries = schedule.filter(e => shown.includes(monthKey(e.row.date)));
  const table = renderTimetable(entries, {
    prayers, columnOrder, today, words: masjid.words, formatTime, dayOfWeek, publishedState,
    isWeekStart: date => weekStartOf(date, getSettings().weekStart) === date,
    published: comparing() ? masjidal.days : null,
    clockChanges: clockChanges(schedule[0].row.date, masjid.timeZone, 6),
  });
  const found = embedded ? {} : findMarks(entries, prayers, { published: comparing() ? masjidal.days : null, publishedState, formatTime });
  const days = found[finding?.mark] ?? [];
  if (!days.length) finding = null;
  else if (!days.some(d => d.date === finding.date)) finding.date = (days.find(d => d.date >= today) ?? days[0]).date;
  const find = (next, id) => {
    const button = section.querySelector('.mark[aria-pressed="true"]')?.id;
    const { scrollLeft, scrollTop } = section.querySelector('.table-container');
    finding = next;
    renderSection(schedule, today, id ?? button, Boolean(next));
    if (!next) section.querySelector('.table-container').scrollTo(scrollLeft, scrollTop); // stay where they were looking
  };
  const legend = embedded ? null : createLegend(found, {
    comparing: comparing(), selected: finding?.mark, onSelect: (mark, id) => find(mark && { mark }, id),
  });
  const pager = createMonthPager(months, selectedMonth, todayMonth, view, (month, id) => {
    selectedMonth = month;
    renderSection(schedule, today, id);
  }, (value, id) => {
    store.set(VIEW_KEY, value);
    renderSection(schedule, today, id);
  });
  section.replaceChildren(...(embedded ? [pager, table] : [
    pager,
    ...(masjidal ? [compareToggle()] : []),
    el('div', { class: 'section-actions' },
      exportButton(entries, today),
      el('a', { class: 'button-link', href: printLink('month', selectedMonth) }, 'Print this month'),
      el('a', { class: 'button-link', href: printLink('ramadan') }, 'Ramadan schedule'),
      el('a', { class: 'button-link', href: `./tv.html${fromLink ? `#${settingsLink()}` : ''}` }, 'TV screen')),
    ...masjidalNotices(schedule.map(e => e.row), today),
    ...(legend ? [legend] : []),
    ...(finding ? [createFinder(days, finding.date, (date, id) => find(date && { ...finding, date }, id))] : []),
    table,
  ]));

  // Bring today into view inside the table without moving the page
  const todayRow = table.querySelector('.today-row');
  if (todayRow) {
    const headHeight = table.querySelector('thead').offsetHeight;
    table.scrollTop = todayRow.offsetTop - headHeight - todayRow.offsetHeight * 2;
  }
  if (finding) showFound(table, finding.mark, days, finding.date, jump);
  if (focusId) {
    const target = document.getElementById(focusId);
    const other = { 'found-prev': 'found-next', 'found-next': 'found-prev' }[focusId]; // at either end
    (!target || target.disabled ? document.getElementById(other) ?? document.getElementById('month-select') : target).focus({ preventScroll: true });
  }
}

// Another masjid's months come from Masjidal, which ends next month, often in the middle of a week
function cutOffNotice(rows) {
  const last = rows[rows.length - 1].date;
  const start = weekStartOf(last, getSettings().weekStart);
  return daysBetween(start, last) < 6
    ? [createNotice('info', `Masjidal shares times up to ${dateLabel(last)}. Iqamah from ${dateLabel(start)} may change once the rest of that week is available.`)] : [];
}

function renderControls(app, source, today) {
  const { weekStart, offsets, thresholds, overrides, seasons, daily, round } = getSettings();
  const change = values => { updateSettings(values); render(); };
  const heading = el('h2', {}, masjid.guest ? masjid.name : 'Athan & Iqamah Timings Adjuster');
  app.replaceChildren(heading, ...sourceNotices(source, today), ...(masjid.guest && masjid.key && source.rows.length ? cutOffNotice(source.rows) : []));
  if (masjid.place) app.append(el('p', { class: 'source-note' }, `Athan is calculated for ${masjid.place.latitude}, ${masjid.place.longitude} by ${methodLabel(masjid.place)}.`));
  if (!masjid.guest) createCSVUpload(app, handleUpload);
  createWeekStartSelector(app, weekStart, value => change({ weekStart: value }));
  app.append(createRoundingSelector(ROUNDINGS, round, value => change({ round: value })));
  createOffsetControls(app, prayers, offsets, overrides, thresholds,
    (prayer, value) => change({ offsets: { ...offsets, [prayer]: value } }),
    (prayer, value) => change({ overrides: { ...overrides, [prayer]: value } }),
    (prayer, neg, pos) => change({ thresholds: { ...thresholds, [prayer]: { neg, pos } } }),
    { parseTime, formatTime, dailyPrayers: daily });
  app.append(createDailyPicker(prayers, daily, value => change({ daily: value })));
  createSeasonalRules(app, prayers, seasonalRules(),
    rules => change({ seasons: rules }),
    seasons && !masjid.guest ? () => change({ seasons: null }) : null,
    { parseTime, formatTime });
  const address = () => `${location.origin}${location.pathname}#${settingsLink()}`;
  app.append(el('section', { class: 'sharing' },
    el('b', {}, 'Share these settings'),
    el('p', {}, 'The link opens this page with the settings above, on any device.'),
    el('div', { class: 'card-actions' },
      el('button', { type: 'button', id: 'copy-settings', onclick: e => copyText(e.currentTarget, address()) }, 'Copy settings link'),
      el('a', { class: 'button-link', href: masjid.guest ? `./setup.html#${settingsLink()}` : './setup.html' },
        masjid.guest ? 'Edit setup or embed' : 'Use this for another masjid'))));
}

let shownDay = null;
function render() {
  const today = masjidToday();
  // On a new day, a view that was on this month moves along with it
  if (shownDay && shownDay !== today && selectedMonth === monthKey(shownDay)) selectedMonth = null;
  shownDay = today;
  const source = usingUpload() ? upload : published;
  const app = document.getElementById('app');
  if (embedded) app.replaceChildren(...sourceNotices(source, today));
  else renderControls(app, source, today);

  currentSchedule = source.rows.length ? scheduleFor(source.rows) : [];
  renderClock(source.rows, today);
  renderChange();
  if (!source.rows.length) {
    const loading = masjid.guest && masjid.key && !masjidalProblem;
    section.replaceChildren(...(loading ? [createNotice('info', 'Loading times from Masjidal…')]
      : masjid.guest ? [] : [createNotice('warning', 'No timings loaded. Please upload a CSV file.')]));
    return;
  }
  window.debugLog('[SCHEDULE]', { settings: getSettings(), schedule: currentSchedule });
  renderSection(currentSchedule, today);
}

/** Render again where the page is, keeping the focus and, on the same day, the place in the table. */
function renderInPlace() {
  const focused = document.activeElement?.id;
  const sameDay = shownDay === masjidToday();
  const { scrollLeft = 0, scrollTop = 0 } = section.querySelector('.table-container') ?? {};
  render();
  if (sameDay) section.querySelector('.table-container')?.scrollTo(scrollLeft, scrollTop);
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
}

// --- Staying current while the page is left open, as on a screen in the masjid ---
const REFRESH_EVERY = 15 * 60 * 1000;
let refreshedAt = Date.now();
// Rendering replaces the settings, so wait until nobody is typing in them
const typing = () => document.activeElement?.matches('#app input:not([type="checkbox"]), #app select');

async function stayCurrent() {
  if (document.visibilityState === 'hidden' || typing()) return;
  const newDay = masjidToday() !== shownDay;
  if (newDay) renderInPlace(); // at once, without waiting for the network
  if (!newDay && Date.now() - refreshedAt < REFRESH_EVERY) return;
  refreshedAt = Date.now();
  if (!(masjid.guest && masjid.key)) { // those times all come from Masjidal
    const [latest, copy] = await Promise.all([loadPublished(), loadDailyCopy()]);
    if (copy && (!masjidal || copy.fetchedAt > masjidal.fetchedAt)) masjidal = copy;
    const changed = latest.rows.length && !latest.keptFrom
      && (published.keptFrom || JSON.stringify(latest.rows) !== JSON.stringify(published.rows));
    if (changed && typing()) refreshedAt = 0; // started typing meanwhile: try again soon
    else if (changed) {
      published = latest;
      renderInPlace();
    }
  }
  await refreshFromMasjidal();
}

render();
refreshFromMasjidal();
setInterval(stayCurrent, 20 * 1000);
document.addEventListener('visibilitychange', stayCurrent);
window.addEventListener('online', () => { refreshedAt = 0; stayCurrent(); });
