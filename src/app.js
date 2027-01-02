// index.html loads this file with ?v=<version>, set per deploy. Pass it on, so a new app.js can never
// be paired with older cached modules.
const version = new URL(import.meta.url).search;
const [
  { clockChanges, dateInZone, daysBetween },
  { methodLabel },
  { checkPublished, publishedState },
  { parseCSV, formatTime },
  { dayOfWeek, iqamahChanges, weekStartOf },
  { changeMessage, nextChange },
  { PRAYERS: prayers, ROUNDINGS },
  {
    UPLOAD_KEY, UPLOAD_META_KEY, dailyOffsets, fetchMasjidal, fromLink, getSettings, isUploadActive, loadDailyCopy, loadPublished, loadUpload,
    forgetSettings, isCustomized, masjid, masjidalError, problems, rowsFromDays, saveLinkOnDevice, scheduleFor, seasonalRules, settingsLink, store, today: masjidToday, updateSettings, view: pageView,
  },
  { ALL_MONTHS, copyText, createFinder, createLegend, createMonthPager, createNotice, dateLabel, downloadFile, el, findMarks, monthKey, monthLabel, renderChangeCard, renderClockCard, renderTimetable, showFound },
  { createSettingsPanel },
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
  import(`./settings-panel.js${version}`),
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
  const { early, mismatch } = comparing() ? checkPublished(masjidal.days, rows, today) : { early: [] };
  const tab = document.getElementById('tab-timetable');
  tab.classList.toggle('attention', early.length > 0);
  tab.title = early.length ? 'An Iqamah on Masjidal is before Athan' : '';
  if (!comparing()) return [];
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
  button.textContent = 'Download the file';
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
const section = document.getElementById('panel-timetable');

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

/** Bring today into view inside the table, without moving the page. Nothing can be measured while it is hidden. */
function showToday() {
  const table = section.querySelector('.table-container');
  const row = table?.querySelector('.today-row');
  if (row) table.scrollTop = row.offsetTop - table.querySelector('thead').offsetHeight - row.offsetHeight * 2;
}

/** The Print & share tab. entries are the days shown in the timetable. */
function renderShare(entries, today) {
  if (embedded) return;
  const card = (title, text, action) => el('section', { class: 'share-card' }, el('h2', {}, title), el('p', {}, text), action);
  const link = (href, text, id) => el('a', { class: 'button-link', href, id }, text);
  const month = selectedMonth ?? monthKey(today);
  document.getElementById('panel-share').replaceChildren(
    card('🖨️ Print a month', 'One page, to hang up or hand out. You can pick the month there.', link(printLink('month', month), `Print ${monthLabel(month)}`)),
    card('🌙 Ramadan schedule', 'Suhoor, Iftar and prayer times in five designs, in color or black and white.', link(printLink('ramadan'), 'Open the Ramadan schedule')),
    card('📺 TV screen', 'Today’s times and a countdown, for a screen in the masjid.', link(`./tv.html${fromLink ? `#${settingsLink()}` : ''}`, 'Open the TV screen')),
    ...(entries.length ? [card('⬇️ Iqamah changes', `A CSV file for Masjidal with each date Iqamah changes, from today to the end of ${monthLabel(monthKey(entries.at(-1).row.date))}.`, exportButton(entries, today))] : []),
    card('🔗 Your settings', 'A link that opens this page with your settings, on any device.',
      el('button', { type: 'button', id: 'copy-settings', onclick: e => copyText(e.currentTarget, `${location.origin}${location.pathname}#${settingsLink()}`) }, 'Copy settings link')),
    masjid.guest
      ? card('🕌 Setup and embed', 'Change this masjid’s details, or put the timetable on its website.', link(`./setup.html#${settingsLink()}`, 'Edit setup or embed'))
      : card('🕌 Another masjid', 'Make the same timetable, prints and TV screen for a masjid of your choice.', link('./setup.html', 'Set up another masjid')));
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
    ...masjidalNotices(schedule.map(e => e.row), today),
    ...(legend ? [legend] : []),
    ...(finding ? [createFinder(days, finding.date, (date, id) => find(date && { ...finding, date }, id))] : []),
    table,
  ]));

  renderShare(entries, today);
  showToday();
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

function renderNotices(source, today) {
  const parts = embedded ? sourceNotices(source, today) : [
    ...sourceNotices(source, today),
    ...(masjid.guest && masjid.key && source.rows.length ? cutOffNotice(source.rows) : []),
    ...(masjid.place ? [el('p', { class: 'source-note' }, `Athan is calculated for ${masjid.place.latitude}, ${masjid.place.longitude} by ${methodLabel(masjid.place)}.`)] : []),
  ];
  document.getElementById('app').replaceChildren(...parts);
}

// --- Settings ---
const settingsPanel = embedded ? null : createSettingsPanel({
  prayers, words: masjid.words, roundings: ROUNDINGS, getSettings, seasonalRules,
  seasonsChanged: () => Boolean(getSettings().seasons) && !masjid.guest,
  onChange: values => { updateSettings(values); renderInPlace(); },
  onUpload: masjid.guest ? null : handleUpload,
  isCustom: isCustomized,
  onReset: fromLink ? null : () => { if (window.confirm('Go back to the masjid’s own settings on this device?')) forgetSettings(); },
  debug: { on: () => window.debugEnabled, set: on => { window.debugEnabled = on; store.set(DEBUG_KEY, on); } },
});
const openSettings = document.getElementById('open-settings');
openSettings.addEventListener('click', () => settingsPanel?.open());
openSettings.disabled = false; // not before it does something
document.getElementById('page-title').textContent = masjid.name;

// --- Tabs ---
const TAB_KEY = 'pageTab';
const tabs = [...document.querySelectorAll('[role="tab"]')];
function showTab(tab) {
  for (const t of tabs) {
    const selected = t === tab;
    t.setAttribute('aria-selected', String(selected));
    t.tabIndex = selected ? 0 : -1;
    t.disabled = false; // not before it does something
    document.getElementById(t.getAttribute('aria-controls')).hidden = !selected;
  }
  if (tab.id === 'tab-timetable') showToday();
}
for (const [i, tab] of tabs.entries()) {
  tab.addEventListener('click', () => {
    store.set(TAB_KEY, tab.id);
    showTab(tab);
    window.scrollTo(0, 0);
  });
  tab.addEventListener('keydown', e => {
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const to = tabs.at(next % tabs.length);
    to.focus();
    to.click();
  });
}
// The tab used last. Without Masjidal's cards there is little to show for today, so start with the timetable.
const firstTab = embedded ? 'tab-timetable' : store.get(TAB_KEY) ?? (masjid.widget && masjid.key ? 'tab-today' : 'tab-timetable');
showTab(tabs.find(t => t.id === firstTab) ?? tabs[0]);

let shownDay = null;
function render() {
  const today = masjidToday();
  // On a new day, a view that was on this month moves along with it
  if (shownDay && shownDay !== today && selectedMonth === monthKey(shownDay)) selectedMonth = null;
  shownDay = today;
  const source = usingUpload() ? upload : published;
  renderNotices(source, today);

  currentSchedule = source.rows.length ? scheduleFor(source.rows) : [];
  renderClock(source.rows, today);
  renderChange();
  if (!source.rows.length) {
    renderShare([], today);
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

async function stayCurrent() {
  if (document.visibilityState === 'hidden') return;
  const newDay = masjidToday() !== shownDay;
  if (newDay) renderInPlace(); // at once, without waiting for the network
  if (!newDay && Date.now() - refreshedAt < REFRESH_EVERY) return;
  refreshedAt = Date.now();
  if (!(masjid.guest && masjid.key)) { // those times all come from Masjidal
    const [latest, copy] = await Promise.all([loadPublished(), loadDailyCopy()]);
    if (copy && (!masjidal || copy.fetchedAt > masjidal.fetchedAt)) masjidal = copy;
    const changed = latest.rows.length && !latest.keptFrom
      && (published.keptFrom || JSON.stringify(latest.rows) !== JSON.stringify(published.rows));
    if (changed) {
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
