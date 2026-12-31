// index.html loads this file with ?v=<version>. Pass it on, so a deploy can never pair a new app.js
// with older cached modules.
const version = new URL(import.meta.url).search;
const [
  { parseCSV, parseTime, formatTime, toDateKey },
  { buildSchedule, dayOfWeek },
  { ALL_MONTHS, createCSVUpload, createMonthPager, createNotice, createOffsetControls, createWeekStartSelector, dateLabel, monthKey, renderTimetable },
] = await Promise.all([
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
const defaultOffsets = { Fajr: 20, Dhuhr: 0, Asr: 10, Maghrib: 10, Isha: 10 };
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

const published = await loadPublished();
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

// --- Rendering ---
const section = document.createElement('section');
section.className = 'timetable-section';
document.getElementById('app-container').append(section);

function renderSection(schedule, today, focusId) {
  const months = [...new Set(schedule.map(e => monthKey(e.row.date)))];
  const todayMonth = monthKey(today);
  if (selectedMonth !== ALL_MONTHS && !months.includes(selectedMonth)) {
    // This month, or the closest one there is
    selectedMonth = months.findLast(m => m <= todayMonth) ?? months[0];
  }
  const showAll = selectedMonth === ALL_MONTHS;
  const entries = showAll ? schedule : schedule.filter(e => monthKey(e.row.date) === selectedMonth);
  const table = renderTimetable(entries, { prayers, columnOrder, today, showMonth: showAll, formatTime, dayOfWeek });
  section.replaceChildren(
    createMonthPager(months, selectedMonth, todayMonth, (month, id) => {
      selectedMonth = month;
      renderSection(schedule, today, id);
    }),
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
  const today = toDateKey(new Date());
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
    { parseTime, formatTime });

  if (!source.rows.length) {
    section.replaceChildren(createNotice('warning', 'No timings loaded. Please upload a CSV file.'));
    return;
  }
  const fixedTimes = Object.fromEntries(prayers
    .filter(prayer => overrides[prayer]?.useFixed)
    .map(prayer => [prayer, parseTime(overrides[prayer].all)]));
  const schedule = buildSchedule(source.rows, { prayers, weekStart, offsets, thresholds, fixedTimes });
  window.debugLog('[SCHEDULE]', { weekStart, offsets, thresholds, overrides, schedule });
  renderSection(schedule, today);
}

render();
