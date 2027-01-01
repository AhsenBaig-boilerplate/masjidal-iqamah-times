// Setup page: turns a masjid's Masjidal website key and its settings into a link and an embed code.
// Nothing is stored or sent anywhere but Masjidal; the link holds everything.
const version = new URL(import.meta.url).search;
const [
  { DAILY_PRAYERS, DEFAULT_OFFSETS, ROUND_TO },
  { dateInZone },
  { fetchLive },
  { CONTACT, PRAYERS: prayers, ROUNDINGS, WEEK_STARTS, WORDS, isTimeZone, keyProblem, readLink, writeLink },
  { masjidalError },
  { copyText, createDailyPicker, createNotice, el },
  { formatTime, parseDate, parseTime },
] = await Promise.all([
  import(`./masjid-config.js${version}`),
  import(`./dst.js${version}`),
  import(`./live.js${version}`),
  import(`./settings.js${version}`),
  import(`./data.js${version}`),
  import(`./timetable-layout.js${version}`),
  import(`./timetable-utils.js${version}`),
  import(`./theme.js${version}`),
]);

const { settings: given } = readLink(location.search, location.hash);
const start = given?.guest ? given : { offsets: DEFAULT_OFFSETS, thresholds: {}, overrides: {}, weekStart: 'Sunday', seasons: [], daily: DAILY_PRAYERS, round: ROUND_TO, words: {} };
const inputs = {};
function field(id, label, value, props = {}, hint = null) {
  inputs[id] = el('input', { id, ...props });
  inputs[id].value = value ?? '';
  return el('label', { for: id }, label, inputs[id], hint ? el('small', {}, hint) : null);
}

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
const readForm = () => ({
  guest: true,
  key: inputs.key.value.trim(),
  widget: inputs.widget.value.trim(),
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
  inputs.key.setCustomValidity(keyProblem(inputs.key.value.trim()) ?? '');
  inputs.tz.setCustomValidity(isTimeZone(inputs.tz.value.trim()) ? '' : 'Choose a time zone from the list, such as America/Chicago.');
};

const output = (label, value) => el('div', { class: 'setup-output' }, el('b', {}, label), el('pre', {}, value),
  el('button', { type: 'button', onclick: e => copyText(e.currentTarget, value) }, `Copy ${label.toLowerCase()}`));

async function create(event) {
  event.preventDefault();
  const settings = readForm();
  const base = new URL('./', location.href).href;
  const link = `${base}#${writeLink(settings)}`;
  const embed = `<iframe src="${`${base}#${writeLink(settings, { view: 'embed' })}`.replace(/&/g, '&amp;')}" title="Athan and Iqamah times" style="width:100%;height:700px;border:0"></iframe>`;
  result.replaceChildren(createNotice('info', 'Checking the key with Masjidal…'));
  const today = dateInZone(new Date(), settings.timeZone);
  let check;
  try {
    const { days } = await fetchLive([today.slice(0, 7)], settings.key, { parseDate, parseTime });
    check = createNotice('info', `The key works. Athan today: ${prayers.map(p => `${p} ${formatTime(days[today][p].athan)}`).join(', ')}. Check that these are your masjid's times.`);
  } catch (e) {
    check = createNotice('error', `${masjidalError(e)} The link below starts working once that is fixed.`);
  }
  history.replaceState(null, '', `${location.pathname}#${writeLink(settings)}`);
  result.replaceChildren(check, output('Link', link), output('Embed code', embed),
    el('div', { class: 'card-actions' },
      el('a', { class: 'button-link', href: link }, 'Open the timetable'),
      el('a', { class: 'button-link', href: `./print.html#${writeLink(settings)}&print=month` }, 'Print a month')));
}

const form = el('form', { class: 'setup-form', onsubmit: create, oninput: validate },
  el('div', { class: 'setup-fields' },
    field('name', 'Masjid name', start.name, { required: true, maxlength: 80, autocomplete: 'organization' }),
    field('key', 'Masjidal website key', start.key, { required: true, placeholder: 'msj_pk_…', autocomplete: 'off', spellcheck: 'false' }, 'Masjidal account: Integrations, API Keys. Never use a key that starts with msj_sk_.'),
    field('widget', 'Widget ID (optional)', start.widget, { pattern: '[A-Za-z0-9_\\-]{6,64}', autocomplete: 'off', spellcheck: 'false' }, 'Adds your Masjidal prayer and announcement widgets. It is the widget-id in the embed code Masjidal gives you.'),
    field('tz', 'Time zone', start.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone, { required: true, list: 'zones', autocomplete: 'off' }),
    el('label', { for: 'week' }, 'New Iqamah times start on', week),
    el('label', { for: 'rounding' }, 'Round weekly Iqamah to', rounding),
    field('address', 'Address (optional)', start.address, { maxlength: CONTACT.address, autocomplete: 'street-address' }, 'Address, website and phone appear on printed sheets.'),
    field('site', 'Website (optional)', start.site, { maxlength: CONTACT.site }),
    field('phone', 'Phone (optional)', start.phone, { maxlength: CONTACT.phone, type: 'tel' })),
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
  el('p', {}, 'You need a Masjidal account with your Athan settings in it. There is nothing to sign up for here: the link you get holds your settings.'),
  el('ol', {},
    el('li', {}, 'In Masjidal, open Integrations, then API Keys.'),
    el('li', {}, 'Add ', el('b', {}, location.hostname), ' to the allowed domains of your website key.'),
    el('li', {}, 'Fill in the form and create your link.')),
  form, result,
  el('p', { class: 'setup-note' }, 'Anyone with the link can see your times and make their own version of it. To change yours, open the link, edit and copy it again.'));
validate();
