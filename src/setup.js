// Setup page: turns where a masjid's Athan times come from, and its settings, into a link and an embed
// code. Nothing is stored; the link holds everything. What is typed goes only to the service it is for:
// the key to Masjidal, or a city to the place search.
const version = new URL(import.meta.url).search;
const [
  { DAILY_PRAYERS, DEFAULT_OFFSETS, ROUND_TO },
  { dateInZone },
  { fetchLive },
  { ATHANS, HIGH_LATITUDE, METHODS },
  { CONTACT, DEFAULT_METHOD, PRAYERS: prayers, ROUNDINGS, WEEK_STARTS, WORDS, isTimeZone, keyProblem, readCoordinates, readFileLink, readLink, writeLink },
  { calculateTimes, loadFile, masjidalError, polarProblem },
  { readTimes },
  { COUNTRY_METHODS, findPlaces },
  { copyText, createDailyPicker, createNotice, dateLabel, el },
  { formatTime, parseDate, parseTime },
] = await Promise.all([
  import(`./masjid-config.js${version}`),
  import(`./dst.js${version}`),
  import(`./live.js${version}`),
  import(`./calculate.js${version}`),
  import(`./settings.js${version}`),
  import(`./data.js${version}`),
  import(`./printable.js${version}`),
  import(`./places.js${version}`),
  import(`./timetable-layout.js${version}`),
  import(`./timetable-utils.js${version}`),
  import(`./theme.js${version}`),
  import(`./version.js${version}`),
]);

const { settings: given } = readLink(location.search, location.hash);
const start = given?.guest ? given : { offsets: DEFAULT_OFFSETS, thresholds: {}, overrides: {}, weekStart: 'Sunday', seasons: [], daily: DAILY_PRAYERS, round: ROUND_TO, words: {} };
const inputs = {};
function field(id, label, value, props = {}, hint = null) {
  inputs[id] = el('input', { id, ...props });
  inputs[id].value = value ?? '';
  return el('label', { for: id }, label, inputs[id], hint ? el('small', {}, hint) : null);
}

const choose = (id, label, options, value, hint = null) => {
  inputs[id] = el('select', { id }, ...Object.entries(options).map(([v, name]) => el('option', { value: v }, name)));
  inputs[id].value = value;
  return el('label', { for: id }, label, inputs[id], hint ? el('small', {}, hint) : null);
};

// --- Where Athan times come from ---
const SOURCES = [
  ['masjidal', 'Masjidal', 'You have a Masjidal account'],
  ['location', 'Your location', 'Calculated, for any masjid and any service'],
  ['file', 'Your own timetable', 'A CSV file you keep online'],
];
let source = start.source ?? 'masjidal';
const place = start.place ?? { method: DEFAULT_METHOD, madhab: 'shafi', highLatitude: 'auto', adjust: {} };
const ownAngles = Array.isArray(place.method);

const zones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
const week = el('select', { id: 'week' }, ...WEEK_STARTS.map(d => el('option', { value: d }, d)));
week.value = start.weekStart;
const rounding = el('select', { id: 'rounding' }, ...ROUNDINGS.map(n => el('option', { value: n }, `${n} minutes`)));
rounding.value = String(start.round);
let { daily } = start;
const dailyBox = el('div');
const drawDaily = () => dailyBox.replaceChildren(createDailyPicker(prayers, daily, value => { daily = value; drawDaily(); }));
drawDaily();

const input24 = text => {
  const minutes = parseTime(text);
  return Number.isFinite(minutes) ? `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}` : '';
};
const number = (id, label, value, min, max) => {
  inputs[id] = el('input', { id, type: 'number', min, max, step: 1, required: true, 'aria-label': label });
  inputs[id].value = value;
  return el('td', {}, inputs[id]);
};
const prayerRows = prayers.map(p => {
  const { neg = -2, pos = 3 } = start.thresholds[p] ?? {};
  inputs[`${p}-fixed`] = el('input', { id: `${p}-fixed`, type: 'time', 'aria-label': `${p} fixed Iqamah` });
  inputs[`${p}-fixed`].value = start.overrides[p]?.useFixed ? input24(start.overrides[p].all) : '';
  return el('tr', {}, el('th', { scope: 'row' }, p),
    number(`${p}-offset`, `${p} minutes after Athan`, start.offsets[p], 0, 60),
    number(`${p}-neg`, `${p} early limit`, neg, -30, 0), number(`${p}-pos`, `${p} late limit`, pos, 0, 30),
    el('td', {}, inputs[`${p}-fixed`]));
});

const result = el('div', { class: 'setup-result', 'aria-live': 'polite' });
const readPlace = () => ({
  ...readCoordinates(inputs.at.value),
  method: inputs.method.value === 'angles' ? [Number(inputs['angle-fajr'].value), Number(inputs['angle-isha'].value)] : inputs.method.value,
  madhab: inputs.madhab.value,
  highLatitude: inputs['high-latitude'].value,
  adjust: Object.fromEntries(ATHANS.map(a => [a, Number(inputs[`adjust-${a}`].value)]).filter(([, minutes]) => minutes)),
});
const readForm = () => ({
  guest: true,
  source,
  ...(source === 'masjidal' ? { key: inputs.key.value.trim(), widget: inputs.widget.value.trim() } : {}),
  ...(source === 'location' ? { place: readPlace() } : {}),
  ...(source === 'file' ? { csv: readFileLink(inputs.csv.value.trim()) } : {}),
  name: inputs.name.value.trim(),
  timeZone: inputs.tz.value.trim(),
  weekStart: week.value,
  offsets: Object.fromEntries(prayers.map(p => [p, Number(inputs[`${p}-offset`].value)])),
  thresholds: Object.fromEntries(prayers.map(p => [p, { neg: Number(inputs[`${p}-neg`].value), pos: Number(inputs[`${p}-pos`].value) }])),
  overrides: Object.fromEntries(prayers.filter(p => inputs[`${p}-fixed`].value).map(p => [p, { useFixed: true, all: formatTime(parseTime(inputs[`${p}-fixed`].value)) }])),
  seasons: start.seasons,
  daily,
  round: Number(rounding.value),
  words: Object.fromEntries(WORDS.map(w => [w, inputs[`word-${w}`].value.trim()]).filter(([w, own]) => own && own !== w)),
  ...Object.fromEntries(Object.keys(CONTACT).map(name => [name, inputs[name].value.trim()])),
});

const validate = () => {
  // Only the chosen source's fields count; disabled ones are not checked by the browser
  for (const [id, box] of Object.entries(sourceFields)) {
    box.hidden = id !== source;
    box.disabled = id !== source;
  }
  angles.hidden = inputs.method.value !== 'angles';
  for (const name of ['angle-fajr', 'angle-isha']) inputs[name].disabled = angles.hidden;
  inputs.at.setCustomValidity(readCoordinates(inputs.at.value) ? '' : 'Find your city above, or enter a latitude and longitude such as 51.5074, -0.1278.');
  inputs.jumuah.setCustomValidity(!inputs.jumuah.value.trim() || readTimes(inputs.jumuah.value, 'Dhuhr', parseTime) ? '' : 'Write times like 12:30 PM, 1:10 PM.');
  inputs.csv.setCustomValidity(readFileLink(inputs.csv.value.trim()) ? '' : 'Enter a link that starts with https://.');
  inputs.key.setCustomValidity(keyProblem(inputs.key.value.trim()) ?? '');
  inputs.tz.setCustomValidity(isTimeZone(inputs.tz.value.trim()) ? '' : 'Choose a time zone from the list, such as America/Chicago.');
};

const output = (label, value) => el('div', { class: 'setup-output' }, el('b', {}, label), el('pre', {}, value),
  el('button', { type: 'button', onclick: e => copyText(e.currentTarget, value) }, `Copy ${label.toLowerCase()}`));

/** Read today's times from the chosen source. Returns notices: how it went, and anything to look at. */
async function check(settings) {
  const today = dateInZone(new Date(), settings.timeZone);
  const athans = day => `${prayers.map(p => `${p} ${formatTime(day[p]) || 'none'}`).join(', ')}.`;
  if (source === 'masjidal') {
    try {
      const { days } = await fetchLive([today.slice(0, 7)], settings.key, { parseDate, parseTime });
      return [createNotice('info', `The key works. Athan today: ${athans(Object.fromEntries(prayers.map(p => [p, days[today][p].athan])))} Check that these are your masjid's times.`)];
    } catch (e) {
      return [createNotice('error', `${masjidalError(e)} The link below starts working once that is fixed.`)];
    }
  }
  try {
    const { rows, warnings = [] } = source === 'location' ? { rows: await calculateTimes(settings.place, settings.timeZone) } : await loadFile(settings.csv);
    const row = rows.find(r => r.date === today);
    const noon = row?.Dhuhr;
    const polar = source === 'location' && polarProblem(rows);
    return [
      row ? createNotice('info', `Athan today: ${athans(row)} ${source === 'location' ? 'Compare these with your official times. If they differ, change the method or adjust the minutes.' : `The file covers ${dateLabel(rows[0].date)} to ${dateLabel(rows.at(-1).date)}.`}`)
        : createNotice('warning', `The file was read, but has no times for today. It covers ${dateLabel(rows[0].date)} to ${dateLabel(rows.at(-1).date)}.`),
      // Dhuhr is close to midday everywhere; the widest real gap is about three hours, in western China
      ...(Number.isFinite(noon) && Math.abs(noon - 12.5 * 60) > 180 ? [createNotice('error', `Dhuhr at ${formatTime(noon)} looks wrong. Check that the time zone matches the ${source === 'location' ? 'location' : 'file'}.`)] : []),
      ...(polar ? [createNotice('warning', polar)] : []),
      ...(warnings.length ? [createNotice('warning', 'Some of this file could not be read.', [], warnings)] : []),
    ];
  } catch (e) {
    return [createNotice('error', `${source === 'file' ? 'The file was not loaded' : 'The times were not calculated'}: ${e.message} The link below starts working once that is fixed.`)];
  }
}

async function create(event) {
  event.preventDefault();
  const settings = readForm();
  const base = new URL('./', location.href).href;
  const link = `${base}#${writeLink(settings)}`;
  const embed = `<iframe src="${`${base}#${writeLink(settings, { view: 'embed' })}`.replace(/&/g, '&amp;')}" title="Athan and Iqamah times" style="width:100%;height:700px;border:0"></iframe>`;
  result.replaceChildren(createNotice('info', 'Checking the times…'));
  const checks = await check(settings);
  history.replaceState(null, '', `${location.pathname}#${writeLink(settings)}`);
  result.replaceChildren(...checks, output('Link', link), output('Embed code', embed),
    el('div', { class: 'card-actions' },
      el('a', { class: 'button-link', href: link }, 'Open the timetable'),
      el('a', { class: 'button-link', href: `./print.html#${writeLink(settings)}&print=month` }, 'Print a month'),
      el('a', { class: 'button-link', href: `./tv.html#${writeLink(settings)}` }, 'TV screen')));
}

// --- Finding a place ---
inputs.city = el('input', { id: 'city', type: 'search', autocomplete: 'off', placeholder: 'City or postal code', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); search(); } } });
const found = el('div', { class: 'setup-places', 'aria-live': 'polite' });
function usePlace({ label, latitude, longitude, timeZone, country }) {
  inputs.at.value = `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
  if (isTimeZone(timeZone)) inputs.tz.value = timeZone;
  if (country) inputs.method.value = COUNTRY_METHODS[country] ?? DEFAULT_METHOD;
  found.replaceChildren(el('p', {}, `Using ${label}. ${country ? 'The time zone and a common method for that country are filled in; check both.' : 'Check the time zone and the method.'}`));
  validate();
}
async function search() {
  const text = inputs.city.value.trim();
  if (!text) return;
  found.replaceChildren(el('p', {}, 'Searching…'));
  try {
    const places = await findPlaces(text);
    found.replaceChildren(...(places.length ? places.map(p => el('button', { type: 'button', onclick: () => usePlace(p) }, p.label))
      : [el('p', {}, 'Nothing found. Try the city alone, or enter the coordinates below.')]));
  } catch (e) {
    console.warn(e);
    found.replaceChildren(el('p', {}, 'The search did not work. Enter the coordinates below instead; map apps show them for any place.'));
  }
}
const locate = () => navigator.geolocation.getCurrentPosition(
  ({ coords }) => usePlace({ label: 'where you are now', latitude: coords.latitude, longitude: coords.longitude, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
  () => found.replaceChildren(el('p', {}, 'Your location could not be read. Search for the city instead.')));

const angle = (id, label, value) => field(id, label, value, { type: 'number', min: 5, max: 25, step: 0.1, required: true });
const angles = el('div', { class: 'setup-fields' },
  angle('angle-fajr', 'Fajr angle', ownAngles ? place.method[0] : 15), angle('angle-isha', 'Isha angle', ownAngles ? place.method[1] : 15));
const sourceFields = {
  masjidal: el('fieldset', {},
    el('ol', {},
      el('li', {}, 'In Masjidal, open Integrations, then API Keys.'),
      el('li', {}, 'Add ', el('b', {}, location.hostname), ' to the allowed domains of your website key.')),
    el('div', { class: 'setup-fields' },
      field('key', 'Masjidal website key', start.key, { required: true, placeholder: 'msj_pk_…', autocomplete: 'off', spellcheck: 'false' }, 'Never use a key that starts with msj_sk_.'),
      field('widget', 'Widget ID (optional)', start.widget, { pattern: '[A-Za-z0-9_\\-]{6,64}', autocomplete: 'off', spellcheck: 'false' }, 'Adds your Masjidal prayer and announcement widgets. It is the widget-id in the embed code Masjidal gives you.'))),
  location: el('fieldset', {},
    el('label', { for: 'city' }, 'Find your city'),
    el('div', { class: 'setup-search' }, inputs.city,
      el('button', { type: 'button', onclick: search }, 'Search'),
      navigator.geolocation ? el('button', { type: 'button', onclick: locate }, 'Use where I am') : null),
    found,
    el('div', { class: 'setup-fields' },
      field('at', 'Latitude, longitude', start.place ? `${place.latitude}, ${place.longitude}` : '', { required: true, autocomplete: 'off', placeholder: '51.5074, -0.1278' }),
      choose('method', 'Calculation method', { ...METHODS, angles: 'Your own angles' }, ownAngles ? 'angles' : place.method),
      choose('madhab', 'Asr', { shafi: "Standard (Shafi'i, Maliki, Hanbali)", hanafi: 'Hanafi (later)' }, place.madhab),
      choose('high-latitude', 'Fajr and Isha far from the equator', HIGH_LATITUDE, place.highLatitude, 'Matters where the night is short or never fully dark.')),
    angles,
    el('details', { open: Object.keys(place.adjust).length > 0 },
      el('summary', {}, 'Adjust Athan by a few minutes'),
      el('div', { class: 'setup-adjust' }, ...ATHANS.map(a => field(`adjust-${a}`, a, place.adjust[a] ?? 0, { type: 'number', min: -30, max: 30, step: 1, required: true })))),
    el('p', { class: 'setup-note' }, 'City search by ', el('a', { href: 'https://open-meteo.com/' }, 'Open-Meteo'), ', with places from ', el('a', { href: 'https://www.geonames.org/' }, 'GeoNames'), '. Times by ', el('a', { href: 'https://github.com/batoulapps/adhan-js' }, 'Adhan'), '.')),
  file: el('fieldset', {},
    el('div', { class: 'setup-fields' },
      field('csv', 'Link to your CSV file', start.csv, { required: true, type: 'url', placeholder: 'https://', autocomplete: 'off', spellcheck: 'false' }, 'Anyone with your link can open this file.')),
    el('p', {}, 'The file needs a row for each day and these columns: Date, Fajr, Sunrise, Dhuhr, Asr, Maghrib, Isha. These are Athan times; Iqamah is worked out below. ',
      el('a', { href: './salah_timings.csv', download: 'example-timetable.csv' }, 'Download an example'),
      '. Its host must let other sites read it, as GitHub does. Changes to the file show up by themselves.')),
};
const sourcePicker = el('fieldset', { class: 'setup-source' },
  el('legend', {}, 'Where do your Athan times come from?'),
  ...SOURCES.map(([id, name, hint]) => el('label', { for: `source-${id}` },
    el('input', { type: 'radio', name: 'source', id: `source-${id}`, value: id, checked: source === id, onchange: () => { source = id; result.replaceChildren(); validate(); } }),
    el('span', {}, el('b', {}, name), el('small', {}, hint)))));

const form = el('form', { class: 'setup-form', onsubmit: create, oninput: validate },
  sourcePicker,
  ...Object.values(sourceFields),
  el('div', { class: 'setup-fields' },
    field('name', 'Masjid name', start.name, { required: true, maxlength: 80, autocomplete: 'organization' }),
    field('tz', 'Time zone', start.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone, { required: true, list: 'zones', autocomplete: 'off' }),
    el('label', { for: 'week' }, 'New Iqamah times start on', week),
    el('label', { for: 'rounding' }, 'Round weekly Iqamah to', rounding),
    field('address', 'Address (optional)', start.address, { maxlength: CONTACT.address, autocomplete: 'street-address' }, 'Address, website and phone appear on printed sheets.'),
    field('site', 'Website (optional)', start.site, { maxlength: CONTACT.site }),
    field('phone', 'Phone (optional)', start.phone, { maxlength: CONTACT.phone, type: 'tel' }),
    field('jumuah', 'Jumuah (optional)', start.jumuah, { maxlength: CONTACT.jumuah, placeholder: '12:30 PM, 1:10 PM' }, 'One time or several, with commas between. Shown on the TV screen and printed sheets. With Masjidal, leave it empty to use the times there.')),
  el('datalist', { id: 'zones' }, ...zones.map(z => el('option', { value: z }))),
  el('div', { class: 'setup-table' }, el('table', {},
    el('thead', {}, el('tr', {}, ...['Prayer', 'Minutes after Athan', 'Early', 'Late', 'Or a fixed time'].map(h => el('th', { scope: 'col' }, h)))),
    el('tbody', {}, ...prayerRows))),
  dailyBox,
  el('p', {}, 'A weekly Iqamah is never earlier than the Early limit allows, and passes Late only in weeks when Athan moves a lot.'),
  el('details', { open: Object.keys(start.words).length > 0 },
    el('summary', {}, 'Your spelling of prayers and headings'),
    el('div', { class: 'setup-fields words' }, ...WORDS.map(w => field(`word-${w}`, w, start.words[w], { maxlength: 20, placeholder: w })))),
  el('button', { type: 'submit' }, 'Create my link'));

document.getElementById('app').append(
  el('h2', {}, 'Set up Iqamah times for your masjid'),
  el('p', {}, 'There is nothing to sign up for: the link you get holds your settings.'),
  form, result,
  el('p', { class: 'setup-note' }, 'Anyone with the link can see your times and make their own version of it. To change yours, open the link, edit and copy it again.'));
validate();
