// The settings of the timetable page, in a panel at the side. Changes apply at once, and are never
// redrawn under someone's hands: only the parts that depend on a change are updated.
const version = new URL(import.meta.url).search;
const { dateLabel, el } = await import(`./timetable-layout.js${version}`);
const { formatTime, parseTime } = await import(`./timetable-utils.js${version}`);

const METHODS = [['weekly', 'One time each week'], ['daily', 'Follows Athan every day'], ['fixed', 'Fixed time']];
const FIXED = { Fajr: '5:00 AM', Dhuhr: '1:30 PM' }; // suggested when nothing was set before
const WEEK_STARTS = ['Sunday', 'Monday', 'Saturday'];
const clamp = (value, min, max) => Math.max(min, Math.min(max, Math.round(Number(value)) || 0));
const pad = n => String(n).padStart(2, '0');
const seasonDate = key => (key.length === 5 ? dateLabel(`2000-${key}`).replace(', 2000', '') : dateLabel(key));
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

const pick = (id, choices, value, onChange, props = {}) => {
  const select = el('select', { id, onchange: () => onChange(select.value), ...props }, ...choices.map(([v, label]) => el('option', { value: v }, label)));
  select.value = String(value);
  return select;
};
const row = (label, input, ...more) => el('div', { class: 'setting' }, el('label', { for: input.id }, label), input, ...more);

/** What a prayer's settings come to: weekly, daily or fixed. */
const methodOf = (prayer, { overrides, daily }) => (overrides[prayer]?.useFixed ? 'fixed' : daily.includes(prayer) ? 'daily' : 'weekly');

/** One prayer: how its Iqamah is set, and only the fields that method uses. */
function prayerSettings(prayer, name, { getSettings, onChange }) {
  const { offsets, overrides, thresholds } = getSettings();
  const limits = { neg: thresholds[prayer]?.neg ?? -2, pos: thresholds[prayer]?.pos ?? 3 };
  const number = (id, label, value, min, max, apply) => {
    const input = el('input', { type: 'number', id: `${id}-${prayer}`, 'aria-label': `${name}: ${label}`, min, max, step: 1, inputmode: 'numeric', value, onchange: () => {
      input.value = clamp(input.value, min, max);
      apply(Number(input.value));
    } });
    return input;
  };

  const offset = number('offset', 'minutes after Athan', offsets[prayer], 0, 60, value => onChange({ offsets: { ...getSettings().offsets, [prayer]: value } }));
  const step = (text, label, by) => el('button', { type: 'button', 'aria-label': `${name}: ${label}`, onclick: () => {
    offset.value = clamp(Math.round(Number(offset.value) / 5) * 5 + by, 0, 60);
    offset.dispatchEvent(new Event('change'));
  } }, text);

  const saved = parseTime(overrides[prayer]?.all ?? '');
  const minutes = Number.isFinite(saved) ? saved : parseTime(FIXED[prayer] ?? '5:00 PM');
  const setFixed = useFixed => ({ overrides: { ...getSettings().overrides, [prayer]: { useFixed, all: formatTime(parseTime(time.value)) } } });
  const time = el('input', { type: 'time', id: `fixed-${prayer}`, step: 300, 'aria-label': `${name}: fixed Iqamah`, value: `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`,
    onchange: () => { if (time.value) onChange(setFixed(true)); } });

  const setLimit = (side, value) => {
    limits[side] = value;
    onChange({ thresholds: { ...getSettings().thresholds, [prayer]: { ...limits } } });
  };
  const after = el('span', { class: 'after-athan' }, step('−', '5 minutes less', -5), offset, step('+', '5 minutes more', 5), ' min after Athan');
  const range = el('div', { class: 'limits' }, 'Up to ', number('early', 'minutes it may be early', -limits.neg, 0, 30, value => setLimit('neg', value ? -value : 0)),
    ' min less, ', number('late', 'minutes it may be late', limits.pos, 0, 30, value => setLimit('pos', value)), ' min more');
  const show = method => {
    time.hidden = method !== 'fixed';
    after.hidden = method === 'fixed';
    range.hidden = method !== 'weekly';
  };
  const method = pick(`method-${prayer}`, METHODS, methodOf(prayer, getSettings()), value => {
    const daily = getSettings().daily.filter(p => p !== prayer);
    show(value);
    onChange({ ...setFixed(value === 'fixed'), daily: value === 'daily' ? [...daily, prayer] : daily });
  }, { 'aria-label': `${name}: how Iqamah is set` });
  show(method.value);
  return el('div', { class: 'prayer-setting', role: 'group', 'aria-label': name }, el('b', {}, name), method, el('div', { class: 'amount' }, after, time), range);
}

/** Times for part of the year: those set, and a form to add one. */
function seasonSettings({ prayers, seasonalRules, seasonsChanged, onChange }, redraw) {
  const rules = seasonalRules();
  const change = seasons => { onChange({ seasons }); redraw(); };
  const items = rules.map((rule, i) => el('li', {},
    el('span', {}, el('b', {}, `${rule.prayer} at ${formatTime(parseTime(rule.time))}`), el('br'),
      `${seasonDate(rule.from)} to ${seasonDate(rule.to)}${rule.from.length === 5 ? ', every year' : ''}`),
    el('button', { type: 'button', 'aria-label': `Remove seasonal time ${i + 1}, ${rule.prayer}`, onclick: () => change(rules.filter((_, j) => j !== i)) }, 'Remove')));
  const prayer = el('select', { id: 'season-prayer' }, ...prayers.map(p => el('option', { value: p }, p)));
  const date = id => el('input', { type: 'date', id, required: true });
  const from = date('season-from');
  const to = date('season-to');
  const time = el('input', { type: 'time', id: 'season-time', required: true });
  const yearly = el('input', { type: 'checkbox', id: 'season-yearly', checked: true });
  const check = () => to.setCustomValidity(from.value && to.value && to.value < from.value ? 'The end date is before the start date.' : '');
  from.addEventListener('change', check);
  to.addEventListener('change', check);
  const field = (label, input) => el('label', { for: input.id }, label, input);
  return [
    el('p', { class: 'hint' }, 'A set Iqamah for part of the year. It replaces the usual one on those dates.'),
    items.length ? el('ul', { class: 'season-list' }, ...items) : null,
    el('form', { class: 'season-form', onsubmit: e => {
      e.preventDefault();
      const day = input => (yearly.checked ? input.value.slice(5) : input.value);
      change([...rules, { prayer: prayer.value, from: day(from), to: day(to), time: formatTime(parseTime(time.value)) }]);
    } }, field('Prayer', prayer), field('Iqamah', time), field('From', from), field('To', to),
      el('label', { for: 'season-yearly', class: 'check' }, yearly, 'Every year'), el('button', { type: 'submit' }, 'Add')),
    seasonsChanged() ? el('button', { type: 'button', onclick: () => change(null) }, 'Undo my changes to seasonal times') : null,
  ].filter(Boolean);
}

/**
 * The panel, closed: { open }. options: prayers, words, roundings, getSettings, seasonalRules, seasonsChanged,
 * onChange(values), onUpload(text, name) or null, link(), onCopy(button), setupLink() and its label setupText,
 * isCustom() and onReset or null, debug: { on(), set(on) }.
 */
export function createSettingsPanel(options) {
  const { prayers, words, roundings, getSettings, seasonalRules, onUpload, onReset, debug } = options;
  const summaries = [];
  const change = values => {
    options.onChange(values);
    refresh();
  };
  const refresh = () => {
    for (const [node, text] of summaries) node.textContent = text();
    if (onReset) reset.hidden = !options.isCustom();
  };
  let current = 'prayers';
  const section = (id, title, summary, ...content) => {
    const line = el('small', {});
    summaries.push([line, summary]);
    return el('details', { id: `settings-${id}`, name: 'settings', open: id === current, ontoggle: e => { if (e.currentTarget.open) current = id; } },
      el('summary', {}, el('span', {}, title, line)), el('div', { class: 'settings-content' }, ...content));
  };
  const describe = prayer => {
    const settings = getSettings();
    const method = methodOf(prayer, settings);
    return `${words[prayer] ?? prayer} ${method === 'fixed' ? settings.overrides[prayer].all : `+${settings.offsets[prayer]}${method === 'daily' ? ' daily' : ''}`}`;
  };

  const reset = el('button', { type: 'button', onclick: () => onReset() }, 'Undo all my changes');
  const body = el('div', { class: 'settings-body' });
  const build = () => {
    const { round, weekStart } = getSettings();
    summaries.length = 0;
    const seasons = el('div', {});
    const drawSeasons = () => seasons.replaceChildren(...seasonSettings({ ...options, onChange: change }, drawSeasons));
    drawSeasons();
    const file = el('input', { type: 'file', id: 'csvfile', accept: '.csv,text/csv', onchange: async () => {
      if (file.files[0]) onUpload(await file.files[0].text(), file.files[0].name);
    } });
    const log = el('input', { type: 'checkbox', id: 'debug-toggle', checked: debug.on(), onchange: () => debug.set(log.checked) });
    body.replaceChildren(
      section('prayers', '🕌 Iqamah times', () => prayers.map(describe).join(' · '),
        ...prayers.map(p => prayerSettings(p, words[p] ?? p, { getSettings, onChange: change })),
        row('Round weekly Iqamah to', pick('rounding', roundings.map(n => [n, `${n} minutes`]), round, value => change({ round: Number(value) }))),
        el('p', { class: 'hint' }, 'A weekly Iqamah is never more than the “less” limit early. It passes the “more” limit only in weeks when Athan moves a lot.')),
      section('seasons', '📌 Seasonal times', () => (seasonalRules().length ? count(seasonalRules().length, 'time') + ' set' : 'None set'), seasons),
      section('timetable', '📅 Week and timetable', () => `New times start on ${getSettings().weekStart}`,
        row('Week starts on', pick('week-start', WEEK_STARTS.map(d => [d, d]), weekStart, value => change({ weekStart: value }))),
        onUpload ? row('Use your own timetable (CSV)', file, el('p', { class: 'hint' }, 'It is shown on this device only.')) : null),
      section('share', '🔗 Share', () => 'A link with these settings, or your own masjid',
        el('p', { class: 'hint' }, 'The link opens this page with these settings, on any device.'),
        el('div', { class: 'card-actions' },
          el('button', { type: 'button', id: 'copy-settings', onclick: e => options.onCopy(e.currentTarget) }, 'Copy settings link'),
          el('a', { class: 'button-link', id: 'setup-link', href: options.setupLink(), onclick: e => { e.currentTarget.href = options.setupLink(); } }, options.setupText))),
      section('advanced', '🛠️ Advanced', () => 'For finding problems',
        el('label', { class: 'check', for: log.id }, log, 'Write details to the browser’s console')));
    refresh();
  };

  const close = el('button', { type: 'button', class: 'icon-button', 'aria-label': 'Close settings', onclick: () => dialog.close() }, '✕');
  const dialog = el('dialog', { id: 'settings', 'aria-labelledby': 'settings-title', onclick: e => { if (e.target === dialog) dialog.close(); } },
    el('div', { class: 'settings-head' }, el('h2', { id: 'settings-title' }, '⚙️ Settings'), close),
    body,
    el('div', { class: 'settings-foot' }, el('span', {}, 'Changes show right away'), onReset ? reset : null,
      el('button', { type: 'button', class: 'primary', onclick: () => dialog.close() }, 'Done')));
  document.body.append(dialog);
  return {
    open() {
      build();
      dialog.showModal();
      body.scrollTop = 0;
    },
  };
}
