// index.html loads this file with ?v=<version>, set per deploy. Pass it on, so a new app.js can never
// be paired with older cached modules.
const version = new URL(import.meta.url).search;
const [
  { DAILY_PRAYERS, SEASONAL_RULES, TIMEZONE },
  { clockChanges, dateInZone, daysBetween },
  { checkPublished, publishedState },
  { fetchLive },
  { parseCSV, parseDate, parseTime, formatTime },
  { buildSchedule, dayOfWeek, iqamahChanges, weekStartOf },
  { ALL_MONTHS, createCSVUpload, createMasjidalLegend, createMonthPager, createNotice, createOffsetControls, createOffsetLegend, createSeasonalRules, createWeekStartSelector, dateLabel, downloadFile, monthKey, renderClockCard, renderTimetable },
] = await Promise.all([
  import(`./masjid-config.js${version}`),
  import(`./dst.js${version}`),
  import(`./published.js${version}`),
  import(`./live.js${version}`),
  import(`./timetable-utils.js${version}`),
  import(`./timetable-calc.js${version}`),
  import(`./timetable-layout.js${version}`),
]);

// --- Debug Toggle Logic ---
const DEBUG_KEY = 'debugMode';
window.debugEnabled = localStorage.getItem(DEBUG_KEY) === 'true';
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
  localStorage.setItem(DEBUG_KEY, window.debugEnabled);
  updateDebugButton();
  console.log(`Debug mode ${window.debugEnabled ? 'ENABLED' : 'DISABLED'}`);
});

// --- Theme Toggle Logic ---
const themeToggleBtn = document.getElementById('theme-toggle');
const THEME_KEY = 'timetableTheme';
const THEME_LABELS = { dark: '🌙 Dark', light: '☀️ Light', system: '🌗 System' };
function getSystemTheme() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function applyTheme() {
  const choice = localStorage.getItem(THEME_KEY) || 'system';
  document.documentElement.setAttribute('data-theme', choice === 'system' ? getSystemTheme() : choice);
  themeToggleBtn.textContent = THEME_LABELS[choice];
}
themeToggleBtn.addEventListener('click', () => {
  let current = localStorage.getItem(THEME_KEY) || 'system';
  let next = current === 'light' ? 'dark' : current === 'dark' ? 'system' : 'light';
  localStorage.setItem(THEME_KEY, next);
  applyTheme();
});
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if ((localStorage.getItem(THEME_KEY) || 'system') === 'system') applyTheme();
});
applyTheme();

// --- Config/state ---
const prayers = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
const defaultOffsets = { Fajr: 20, Dhuhr: 15, Asr: 10, Maghrib: 10, Isha: 10 };
const columnOrders = {
  'athan-offset-raw-iqamah': ['Athan', 'Offset', 'Raw', 'Iqamah'],
  'athan-raw-offset-iqamah': ['Athan', 'Raw', 'Offset', 'Iqamah'],
  'athan-iqamah-offset-raw': ['Athan', 'Iqamah', 'Offset', 'Raw'],
  'athan-iqamah-raw-offset': ['Athan', 'Iqamah', 'Raw', 'Offset'],
};
const columnOrder = columnOrders[localStorage.getItem('selectedColumnOrder')] ?? columnOrders['athan-offset-raw-iqamah'];

function readJSON(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function saveAndRender(key, value) {
  localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
  render();
}

// --- Timetable source ---
// An upload is tied to the published timetable it replaced. Once a newer one is published, that
// takes over again; otherwise a single upload would hide every later update on this device. The
// upload is kept, and can be switched back on.
const UPLOAD_KEY = 'uploadedCSV';
const UPLOAD_META_KEY = 'uploadedCSVMeta';

function fingerprint(text) {
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, 31) + text.charCodeAt(i)) | 0;
  return `${text.length}-${hash >>> 0}`;
}

async function loadPublished() {
  try {
    // no-cache still uses the cached copy, but only after checking that it is current
    const res = await fetch('./salah_timings.csv', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`the server answered ${res.status}.`);
    const text = await res.text();
    return { ...parseCSV(text), key: fingerprint(text) };
  } catch (e) {
    console.error(e);
    return { rows: [], warnings: [], key: null, error: `The published timetable could not be loaded: ${e.message}` };
  }
}

function loadUpload() {
  const text = localStorage.getItem(UPLOAD_KEY);
  if (!text) return null;
  try {
    return { ...parseCSV(text), ...readJSON(UPLOAD_META_KEY, {}) };
  } catch (e) {
    return { rows: [], warnings: [], error: e.message };
  }
}

// Daily copy of the Iqamah times published on Masjidal (see deploy.yml), shown straight away and then
// brought up to date by refreshFromMasjidal. The file only exists on the deployed site.
async function loadMasjidal() {
  try {
    const res = await fetch('./masjidal_iqamah.json', { cache: 'no-cache' });
    if (!res.ok) return null;
    const file = await res.json();
    return file?.fetchedAt && file.days ? file : null;
  } catch { return null; }
}

const [published, savedMasjidal] = await Promise.all([loadPublished(), loadMasjidal()]);
let masjidal = savedMasjidal;
let upload = loadUpload();
let uploadError = null;
let selectedMonth = null;

const usingUpload = () => Boolean(upload?.rows.length) && (published.key === null || upload.replaces === published.key);

function setUploadActive(active) {
  const meta = { name: upload.name, replaces: active ? published.key : null };
  localStorage.setItem(UPLOAD_META_KEY, JSON.stringify(meta));
  Object.assign(upload, meta);
  selectedMonth = null;
  render();
}

function handleUpload(text, name) {
  try {
    const parsed = parseCSV(text); // check it before replacing anything
    localStorage.setItem(UPLOAD_KEY, text);
    upload = { ...parsed, name };
    uploadError = null;
    setUploadActive(true);
  } catch (e) {
    uploadError = `"${name}" was not loaded. ${e.message}`;
    render();
  }
}

function removeUpload() {
  localStorage.removeItem(UPLOAD_KEY);
  localStorage.removeItem(UPLOAD_META_KEY);
  upload = null;
  render();
}

function sourceNotices(source, today) {
  const notices = [];
  const { rows, warnings } = source;
  const range = rows.length ? `${dateLabel(rows[0].date)} to ${dateLabel(rows[rows.length - 1].date)}` : '';
  if (uploadError) notices.push(createNotice('error', uploadError));
  if (published.error) notices.push(createNotice('error', published.error));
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

// Read this month and the next from Masjidal itself, so a page refresh always shows the latest. If
// that fails, the daily copy stays.
async function refreshFromMasjidal() {
  const apiKey = document.querySelector('masjidal-widget[api-key]')?.getAttribute('api-key');
  if (!apiKey) return;
  const month = monthKey(dateInZone(new Date(), TIMEZONE));
  const [year, number] = month.split('-').map(Number);
  const nextMonth = new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 7);
  try {
    const { days } = await fetchLive([month, nextMonth], apiKey, { parseDate, parseTime });
    masjidal = { fetchedAt: new Date().toISOString(), live: true, days: { ...masjidal?.days, ...days } };
    redrawSection();
  } catch (e) {
    console.warn('Live Masjidal times could not be read, showing the daily copy.', e);
  }
}

const STALE_AFTER_DAYS = 3;
const COMPARE_KEY = 'compareMasjidal';
const comparing = () => Boolean(masjidal) && localStorage.getItem(COMPARE_KEY) !== 'false';

function describeRange({ prayer, from, to }) {
  return `${prayer}, ${from === to ? dateLabel(from) : `${dateLabel(from)} to ${dateLabel(to)}`}`;
}

function masjidalNotices(rows, today) {
  if (!comparing()) return [];
  const { early, mismatch } = checkPublished(masjidal.days, rows, today);
  const fetched = dateInZone(new Date(masjidal.fetchedAt), TIMEZONE);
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
    saveAndRender(COMPARE_KEY, String(input.checked));
    document.getElementById('compare-masjidal').focus({ preventScroll: true });
  });
  const fetched = new Date(masjidal.fetchedAt);
  const age = masjidal.live
    ? `live, checked at ${fetched.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
    : `updated ${dateLabel(dateInZone(fetched, TIMEZONE))}`;
  label.append(input, ` Show Iqamah published on Masjidal (${age})`);
  return label;
}

// Masjidal keeps using the last Iqamah entered until the next one, so the file lists only the dates
// on which a time changes. Prayers that follow Athan daily are left out: Masjidal does those itself.
function exportButton(entries, today) {
  const exported = prayers.filter(p => !DAILY_PRAYERS.includes(p));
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
  const [next, following] = clockChanges(today, TIMEZONE);
  const index = next ? rows.findIndex(r => r.date === next.date) : -1;
  const shift = index > 0 ? prayers.map(prayer => ({
    prayer, before: formatTime(rows[index - 1][prayer]) || '—', after: formatTime(rows[index][prayer]) || '—',
  })) : [];
  renderClockCard(document.getElementById('clock-change'), { next, following, days: next ? daysBetween(today, next.date) : null, shift });
}

// --- Rendering ---
const VIEW_KEY = 'monthView';
const SEASONS_KEY = 'seasonalRules';
const section = document.createElement('section');
section.className = 'timetable-section';
document.getElementById('app-container').append(section);

// Redraw the timetable where it is, keeping the scroll position and focus
let redrawSection = () => {};

function renderSection(schedule, today, focusId) {
  redrawSection = () => {
    const { scrollLeft, scrollTop } = section.querySelector('.table-container'); // lost once redrawn
    const focused = section.contains(document.activeElement) ? document.activeElement.id : null;
    renderSection(schedule, today, focused);
    section.querySelector('.table-container').scrollTo(scrollLeft, scrollTop);
  };
  const months = [...new Set(schedule.map(e => monthKey(e.row.date)))];
  const todayMonth = monthKey(today);
  const saved = localStorage.getItem(VIEW_KEY);
  const view = ['1', '2', ALL_MONTHS].includes(saved) ? saved : '2';
  if (!months.includes(selectedMonth)) {
    // This month, or the closest one there is
    selectedMonth = months.findLast(m => m <= todayMonth) ?? months[0];
  }
  const start = months.indexOf(selectedMonth);
  const shown = view === ALL_MONTHS ? months : months.slice(start, start + Number(view));
  const entries = schedule.filter(e => shown.includes(monthKey(e.row.date)));
  const table = renderTimetable(entries, {
    prayers, columnOrder, today, formatTime, dayOfWeek, publishedState,
    isWeekStart: date => weekStartOf(date, localStorage.getItem('iqamahWeekStart') || 'Sunday') === date,
    published: comparing() ? masjidal.days : null,
    clockChangeDates: clockChanges(schedule[0].row.date, TIMEZONE, 6).map(c => c.date),
  });
  const offsetLegend = createOffsetLegend(entries, prayers);
  section.replaceChildren(
    createMonthPager(months, selectedMonth, todayMonth, view, (month, id) => {
      selectedMonth = month;
      renderSection(schedule, today, id);
    }, (value, id) => {
      localStorage.setItem(VIEW_KEY, value);
      renderSection(schedule, today, id);
    }),
    ...(masjidal ? [compareToggle()] : []),
    ...(comparing() ? [createMasjidalLegend()] : []),
    exportButton(entries, today),
    ...masjidalNotices(schedule.map(e => e.row), today),
    ...(offsetLegend ? [offsetLegend] : []),
    table,
  );

  // Bring today into view inside the table without moving the page
  const todayRow = table.querySelector('.today-row');
  if (todayRow) {
    const headHeight = table.querySelector('thead').offsetHeight;
    table.scrollTop = todayRow.offsetTop - headHeight - todayRow.offsetHeight * 2;
  }
  if (focusId) {
    const target = document.getElementById(focusId);
    (target.disabled ? document.getElementById('month-select') : target).focus({ preventScroll: true });
  }
}

function render() {
  const app = document.getElementById('app');
  const today = dateInZone(new Date(), TIMEZONE); // the masjid's date, wherever the page is opened
  const weekStart = localStorage.getItem('iqamahWeekStart') || 'Sunday';
  const offsets = { ...defaultOffsets, ...readJSON('iqamahPrayerOffsets', {}) };
  const thresholds = readJSON('iqamahPrayerThresholds', {});
  const overrides = readJSON('staticIqamahOverrides', {});
  const source = usingUpload() ? upload : published;

  const heading = document.createElement('h2');
  heading.textContent = 'Athan & Iqamah Timings Adjuster';
  app.replaceChildren(heading, ...sourceNotices(source, today));
  createCSVUpload(app, handleUpload);
  createWeekStartSelector(app, weekStart, value => saveAndRender('iqamahWeekStart', value));
  createOffsetControls(app, prayers, offsets, overrides, thresholds,
    (prayer, value) => saveAndRender('iqamahPrayerOffsets', { ...offsets, [prayer]: value }),
    (prayer, value) => saveAndRender('staticIqamahOverrides', { ...overrides, [prayer]: value }),
    (prayer, neg, pos) => saveAndRender('iqamahPrayerThresholds', { ...thresholds, [prayer]: { neg, pos } }),
    { parseTime, formatTime, dailyPrayers: DAILY_PRAYERS });
  const ownSeasons = readJSON(SEASONS_KEY, null);
  const seasonalRules = Array.isArray(ownSeasons) ? ownSeasons : SEASONAL_RULES;
  createSeasonalRules(app, prayers, seasonalRules,
    rules => saveAndRender(SEASONS_KEY, rules),
    Array.isArray(ownSeasons) ? () => { localStorage.removeItem(SEASONS_KEY); render(); } : null,
    { parseTime, formatTime });

  renderClock(source.rows, today);
  if (!source.rows.length) {
    section.replaceChildren(createNotice('warning', 'No timings loaded. Please upload a CSV file.'));
    return;
  }
  const fixedTimes = Object.fromEntries(prayers
    .filter(prayer => overrides[prayer]?.useFixed)
    .map(prayer => [prayer, parseTime(overrides[prayer].all)]));
  const seasons = seasonalRules.map(rule => ({ ...rule, minutes: parseTime(rule.time) }));
  const schedule = buildSchedule(source.rows, { prayers, weekStart, offsets, thresholds, fixedTimes, daily: DAILY_PRAYERS, seasons });
  window.debugLog('[SCHEDULE]', { weekStart, offsets, thresholds, overrides, seasons, schedule });
  renderSection(schedule, today);
}

render();
refreshFromMasjidal();
