// Parsing and formatting helpers. No DOM access, so everything here is unit-testable.

const MINUTES_PER_DAY = 24 * 60;

const HEADER_ALIASES = {
  Date: ['date', 'gregoriandate'],
  Fajr: ['fajr'],
  Sunrise: ['sunrise', 'shuruq', 'shurooq', 'ishraq'],
  Dhuhr: ['dhuhr', 'zuhr', 'duhr', 'zuhur', 'dhuhur'],
  Asr: ['asr'],
  Maghrib: ['maghrib', 'magrib'],
  Isha: ['isha', 'esha'],
};
const TIME_COLUMNS = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];

/** "4:08 PM", "4:08PM", "4:08 p.m.", "16:08", "16:08:00" -> minutes since midnight, or NaN. */
export function parseTime(str, column) {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?\.?\s*(?:m\.?)?$/i.exec(String(str ?? '').trim());
  if (!match) return NaN;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const period = match[3]?.toLowerCase();
  if (minute > 59 || hour > 23 || (period && (hour < 1 || hour > 12))) return NaN;

  if (period === 'p' && hour < 12) hour += 12;
  else if (period === 'a' && hour === 12) hour = 0;
  else if (!period && hour < 12) {
    // No AM/PM given: these prayers can only fall in the afternoon or evening.
    if (['Asr', 'Maghrib', 'Isha'].includes(column) || (column === 'Dhuhr' && hour < 10)) hour += 12;
  }
  return hour * 60 + minute;
}

export function formatTime(minutes) {
  if (!Number.isFinite(minutes)) return '';
  const total = ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hour = Math.floor(total / 60);
  return `${hour % 12 || 12}:${String(total % 60).padStart(2, '0')} ${hour >= 12 ? 'PM' : 'AM'}`;
}

/** Local calendar date -> "YYYY-MM-DD". */
export function toDateKey(date) {
  return makeDateKey(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

function makeDateKey(year, month, day) {
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Parse a date cell to "YYYY-MM-DD", or null. Dates stay plain calendar dates: running an ISO
 * string through `new Date()` reads it as UTC and shows the previous day anywhere west of it.
 */
export function parseDate(str, dayFirst = false) {
  const text = String(str ?? '').trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(text);
  if (m) return makeDateKey(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/.exec(text);
  if (m) {
    const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return dayFirst ? makeDateKey(year, +m[2], +m[1]) : makeDateKey(year, +m[1], +m[2]);
  }
  if (/[a-z]{3}/i.test(text) && /\d{4}|-\d{2}$/.test(text)) {
    const parsed = new Date(text);
    if (!Number.isNaN(parsed.getTime())) return toDateKey(parsed);
  }
  return null;
}

/** Split CSV text into records of cells, honouring quotes. Each record keeps its line number. */
function splitRecords(text, delimiter) {
  const records = [];
  let cells = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let startLine = 1;
  const endRecord = () => {
    cells.push(cell.trim());
    if (cells.some(Boolean)) records.push({ line: startLine, cells });
    cells = [];
    cell = '';
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\n') line++;
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) { cells.push(cell.trim()); cell = ''; }
    else if (ch === '\n') { endRecord(); startLine = line; }
    else cell += ch;
  }
  endRecord();
  return records;
}

/**
 * Parse a timetable CSV.
 * Returns { rows, warnings }; rows are sorted by date, one per day:
 *   { date: "YYYY-MM-DD", Fajr, Sunrise, Dhuhr, Asr, Maghrib, Isha }  (minutes, NaN if unreadable)
 * Throws with a readable message when the file cannot be used at all.
 */
export function parseCSV(input) {
  const text = String(input ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const headerLine = text.split('\n').find(l => l.trim()) ?? '';
  const delimiter = [',', ';', '\t'].reduce((best, d) =>
    headerLine.split(d).length > headerLine.split(best).length ? d : best);
  const [header, ...records] = splitRecords(text, delimiter);
  if (!header) throw new Error('The file is empty.');

  const names = header.cells.map(h => h.toLowerCase().replace(/[^a-z]/g, ''));
  const columnIndex = {};
  for (const [column, aliases] of Object.entries(HEADER_ALIASES)) {
    columnIndex[column] = names.findIndex(n => aliases.includes(n));
  }
  const missing = Object.keys(HEADER_ALIASES).filter(c => columnIndex[c] < 0 && c !== 'Sunrise');
  if (missing.length) throw new Error(`Missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.`);

  // 13/01/2027 can only be day-first; one such row settles the format for the whole file.
  const dateCells = records.map(r => r.cells[columnIndex.Date] ?? '');
  const parts = dateCells.map(c => /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}$/.exec(c)).filter(Boolean);
  const dayFirst = parts.some(m => +m[1] > 12) && !parts.some(m => +m[2] > 12);

  const warnings = [];
  const byDate = new Map();
  for (const { line, cells } of records) {
    const rawDate = cells[columnIndex.Date] ?? '';
    const date = parseDate(rawDate, dayFirst);
    if (!date) {
      warnings.push(`Line ${line}: skipped, date "${rawDate}" is not readable.`);
      continue;
    }
    if (byDate.has(date)) warnings.push(`Line ${line}: ${rawDate} appears more than once; the last one is used.`);
    const row = { date };
    for (const column of TIME_COLUMNS) {
      const value = cells[columnIndex[column]] ?? '';
      row[column] = parseTime(value, column);
      if (Number.isNaN(row[column]) && columnIndex[column] >= 0) {
        warnings.push(`Line ${line}: ${column} time ${value ? `"${value}" is not readable` : 'is missing'}.`);
      }
    }
    byDate.set(date, row);
  }
  if (!byDate.size) throw new Error('No rows with a readable date were found.');
  return { rows: [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1)), warnings };
}
