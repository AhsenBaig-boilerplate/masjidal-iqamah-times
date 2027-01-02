// DOM rendering: monthly timetable, pager, notices and settings controls.
// Dependencies are passed in by app.js, so every module is loaded under the same cache-busting version.

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const ALL_MONTHS = 'all';
const VIEWS = [['1', '1 month'], ['2', '2 months'], [ALL_MONTHS, 'All months']];

export const monthKey = dateKey => dateKey.slice(0, 7);
export const monthLabel = key => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;

export const dateLabel = key => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${Number(key.slice(8))}, ${key.slice(0, 4)}`;

/** Small element builder. Text is always set as text, never HTML, since cells come from uploads. */
export function el(tag, props = {}, ...children) {
	const node = document.createElement(tag);
	for (const [name, value] of Object.entries(props)) {
		if (value === undefined || value === null || value === false) continue;
		if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
		else if (name === 'class') node.className = value;
		else node.setAttribute(name, value === true ? '' : value);
	}
	node.append(...children.filter(c => c !== null && c !== undefined));
	return node;
}

/** Message bar with optional action buttons: actions = [{ label, onClick }]. */
export function createNotice(kind, text, actions = [], details = []) {
	const list = details.length > 0 && el('details', {},
		el('summary', {}, `${details.length} ${details.length === 1 ? 'item' : 'items'} to check`),
		el('ul', {}, ...details.slice(0, 50).map(d => el('li', {}, d)),
			details.length > 50 ? el('li', {}, `and ${details.length - 50} more`) : null));
	return el('div', { class: `notice notice-${kind}`, role: kind === 'error' ? 'alert' : 'status' },
		el('span', {}, text),
		...actions.map(a => el('button', { type: 'button', onclick: a.onClick }, a.label)),
		list || null);
}

/** Month pager. onSelect receives a month key, onView one of VIEWS. */
export function createMonthPager(months, selected, todayMonth, view, onSelect, onView) {
	const showAll = view === ALL_MONTHS;
	const index = showAll ? -1 : months.indexOf(selected);
	const wide = text => el('span', { class: 'wide' }, text); // left out on a phone
	const step = (id, label, text, target) => el('button', {
		type: 'button', id, 'aria-label': label, disabled: !target, onclick: () => onSelect(target, id),
	}, ...text);
	const select = el('select', {
		id: 'month-select', 'aria-label': 'First month to show', disabled: showAll, onchange: e => onSelect(e.target.value, 'month-select'),
	}, ...months.map(m => el('option', { value: m }, monthLabel(m))));
	select.value = selected;
	const viewSelect = el('select', {
		id: 'month-view', 'aria-label': 'Months to show at once', onchange: e => onView(e.target.value, 'month-view'),
	}, ...VIEWS.map(([value, label]) => el('option', { value }, label)));
	viewSelect.value = view;
	return el('nav', { class: 'month-pager', 'aria-label': 'Timetable month' },
		step('month-prev', 'Previous month', ['‹', wide(' Prev')], index > 0 ? months[index - 1] : null),
		select,
		step('month-next', 'Next month', [wide('Next '), '›'], index >= 0 ? months[index + 1] : null),
		step('month-today', 'Go to this month', ['Today'], !showAll && months.includes(todayMonth) && todayMonth !== selected ? todayMonth : null),
		viewSelect);
}

/** Icons in the Offset column, with the wording the key gives each one. */
export const OFFSET_ICONS = {
	'✅': 'In range',
	'⬅️': 'Below range',
	'➡️': 'Above range',
	'📌': 'Seasonal time',
	'⚠️': 'Set time is before Athan',
};

export function offsetFeedback(p) {
	if (p.season === 'used') return { icon: '📌', title: 'Set by a seasonal time.' };
	if (p.season === 'skipped') {
		return { icon: '⚠️', title: 'The seasonal time falls before Athan on this day, so the usual time is used.' };
	}
	if (p.fixed) {
		return p.moved
			? { icon: '⚠️', title: 'The fixed time falls before Athan on at least one day this week, so Iqamah was moved later for the whole week.' }
			: null;
	}
	const range = `${p.min} to ${p.max} min`;
	if (p.offset < p.min) {
		return { icon: '⬅️', title: `${p.offset} min is ${p.min - p.offset} min below the allowed ${range}. Widen "Early" by that much, or raise the offset.` };
	}
	if (p.offset > p.max) {
		return { icon: '➡️', title: `${p.offset} min is ${p.offset - p.max} min above the allowed ${range}. Widen "Late" by that much, or lower the offset.` };
	}
	return { icon: '✅', title: `${p.offset} min is within the allowed ${range}.` };
}

/** Render schedule entries (see buildSchedule) as a table inside a scroll container. */
export function renderTimetable(entries, { prayers, columnOrder, today, published = null, clockChanges = [], isWeekStart = () => false, publishedState = () => 'ok', words = {}, formatTime, dayOfWeek }) {
	const time = minutes => formatTime(minutes) || '—';
	// Masjidal's own Iqamah sits beside ours, for the prayers it publishes one for
	const columnsFor = Object.fromEntries(prayers.map(prayer => [prayer,
		published && entries.some(e => published[e.row.date]?.[prayer]?.iqamah !== undefined) ? [...columnOrder, 'Masjidal'] : columnOrder]));
	const columnCount = 3 + prayers.reduce((n, prayer) => n + columnsFor[prayer].length, 0); // + date, day, sunrise

	const topRow = el('tr', {},
		el('th', { rowspan: 2, scope: 'col', class: 'date-cell' }, 'Date'),
		el('th', { rowspan: 2, scope: 'col' }, 'Day'));
	const subRow = el('tr');
	for (const prayer of prayers) {
		topRow.append(el('th', { colspan: columnsFor[prayer].length, scope: 'colgroup', class: 'block-end' }, el('span', {}, words[prayer] ?? prayer)));
		if (prayer === 'Fajr') topRow.append(el('th', { rowspan: 2, scope: 'col', class: 'sunrise-head block-end' }, words.Sunrise ?? 'Sunrise'));
		columnsFor[prayer].forEach((column, i, all) => {
			subRow.append(el('th', { scope: 'col', class: i === all.length - 1 ? 'block-end' : null }, column === 'Raw' ? 'Raw Time' : words[column] ?? column));
		});
	}

	// Merge Iqamah cells down each week. A month heading interrupts the week it falls in, so the
	// time is shown again below it.
	const group = entry => `${entry.week} ${monthKey(entry.row.date)}`;
	const spansBy = key => {
		const keys = entries.map(key);
		return keys.map((k, i) => {
			if (i > 0 && keys[i - 1] === k) return 0;
			let end = i + 1;
			while (end < keys.length && keys[end] === k) end++;
			return end - i;
		});
	};
	const spans = spansBy(group);
	// One cell a week, except where Iqamah follows each day's Athan
	const iqamahSpans = Object.fromEntries(prayers.map(prayer => [prayer,
		spansBy(entry => `${group(entry)} ${entry.prayers[prayer].iqamah}`)]));
	// Masjidal can change its Iqamah on any day, so merge only days that share a time and a
	// highlight, so each colour covers exactly the days it is about.
	const publishedDay = (entry, prayer) => published?.[entry.row.date]?.[prayer] ?? {};
	const publishedSpans = Object.fromEntries(prayers.map(prayer => [prayer, spansBy(entry => {
		const day = publishedDay(entry, prayer);
		const ours = entry.prayers[prayer].iqamah;
		const state = publishedState(day, ours);
		return `${group(entry)} ${day.iqamah} ${state} ${state === 'different' ? ours : ''}`;
	})]));

	const body = el('tbody');
	entries.forEach((entry, i) => {
		const { date, Sunrise } = entry.row;
		if (i === 0 || monthKey(entries[i - 1].row.date) !== monthKey(date)) {
			body.append(el('tr', { class: 'month-row' },
				el('th', { colspan: columnCount, scope: 'colgroup' }, el('span', {}, monthLabel(date)))));
		}
		const clock = clockChanges.find(c => c.date === date);
		if (clock) {
			body.append(el('tr', { class: 'clock-row' },
				el('th', { colspan: columnCount, scope: 'colgroup' }, el('span', {}, `⏰ ${clockTitle(clock)}: clocks go ${clockMove(clock)}`))));
		}
		const day = dayOfWeek(date);
		const isToday = date === today;
		const tr = el('tr', {
			class: [day === 5 && 'friday-row', isWeekStart(date) && 'first-day-row', spans[i] > 0 && 'week-start', isToday && 'today-row'].filter(Boolean).join(' ') || null,
			'data-date': date,
			'aria-current': isToday ? 'date' : null,
		},
			el('td', { class: 'date-cell' }, String(Number(date.slice(8)))),
			el('td', {}, DAYS[day]));

		for (const prayer of prayers) {
			const p = entry.prayers[prayer];
			columnsFor[prayer].forEach((column, j, all) => {
				const span = column === 'Iqamah' ? iqamahSpans[prayer][i] : column === 'Masjidal' ? publishedSpans[prayer][i] : 1;
				if (span === 0) return; // covered by the merged cell above
				const td = el('td', { class: `${column.toLowerCase()}-cell${j === all.length - 1 ? ' block-end' : ''}` });
				if (span > 1) td.rowSpan = span;
				if (column === 'Masjidal') {
					const day = publishedDay(entry, prayer);
					const state = publishedState(day, p.iqamah);
					if (state !== 'ok') Object.assign(td.dataset, { mark: state, prayer });
					td.append(time(day.iqamah));
					if (state === 'early') {
						td.classList.add('too-early');
						td.title = 'Published before Athan';
					} else if (state === 'different') {
						td.classList.add('different');
						td.title = `Differs from our ${time(p.iqamah)}`;
					}
				} else if (column === 'Athan') td.append(time(p.athan));
				else if (column === 'Raw') td.append(time(p.raw));
				else if (column === 'Iqamah') td.append(time(p.iqamah));
				else if (p.offset === null) td.append('—');
				else {
					const sign = p.offset > 0 ? '+' : p.offset < 0 ? '−' : '';
					const feedback = offsetFeedback(p);
					if (feedback) Object.assign(td.dataset, { mark: feedback.icon, prayer });
					td.append(`${sign}${Math.abs(p.offset)} min`);
					if (feedback) td.append(' ', el('span', { class: 'offset-icon', role: 'img', title: feedback.title, 'aria-label': feedback.title }, feedback.icon));
				}
				tr.append(td);
			});
			if (prayer === 'Fajr') tr.append(el('td', { class: 'sunrise-cell block-end' }, time(Sunrise)));
		}
		body.append(tr);
	});

	const head = el('thead', {}, topRow, subRow);
	const container = el('div', { class: 'table-container', tabindex: 0, role: 'region', 'aria-label': 'Athan and Iqamah timetable' },
		el('table', { class: 'prayer-table' }, head, body));
	// The month stays in view below the heading, and prayer names beside the date, so the styles need their sizes
	new ResizeObserver(() => {
		container.style.setProperty('--head-height', `${head.offsetHeight}px`);
		container.style.setProperty('--date-width', `${topRow.firstElementChild.offsetWidth}px`);
	}).observe(head);
	return container;
}

export const clockTitle = change => `Daylight saving time ${change.minutes > 0 ? 'starts' : 'ends'}`;
const clockMove = change => `${change.minutes > 0 ? 'forward' : 'back'} ${Math.abs(change.minutes) === 60 ? '1 hour' : `${Math.abs(change.minutes)} minutes`}`;

/** Card for the next clock change. shift lists each prayer's Athan the day before and on the day. */
export function renderClockCard(target, { next, following, days, shift }) {
	if (!next) { target.replaceChildren(); return; }
	const direction = change => (change.minutes > 0 ? 'forward' : 'back');
	const when = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`;
	target.replaceChildren(el('section', { class: 'clock-card', 'aria-label': 'Daylight saving time' },
		el('h3', {}, `⏰ ${clockTitle(next)}`),
		el('p', { class: 'clock-date' }, `${DAYS[new Date(`${next.date}T00:00:00Z`).getUTCDay()]}, ${dateLabel(next.date)}`),
		el('p', {}, `${when}, clocks go ${clockMove(next)} overnight.`),
		shift.length ? el('details', { open: days <= 14 }, el('summary', {}, 'How Athan times move'), el('table', {},
			el('thead', {}, el('tr', {}, ...['Prayer', 'Day before', 'From that day'].map(h => el('th', { scope: 'col' }, h)))),
			el('tbody', {}, ...shift.map(s => el('tr', {}, el('th', { scope: 'row' }, s.prayer), el('td', {}, s.before), el('td', {}, s.after)))))) : null,
		following ? el('p', { class: 'clock-next' }, `After that, clocks go ${direction(following)} on ${dateLabel(following.date)}.`) : null));
}

/** Copy text, showing on the button that it worked. */
export async function copyText(button, text) {
	const label = button.dataset.label ?? (button.dataset.label = button.textContent);
	try {
		await navigator.clipboard.writeText(text);
		button.textContent = 'Copied';
	} catch {
		window.prompt('Copy this:', text);
	}
	setTimeout(() => { button.textContent = label; }, 2000);
}

/** Card with the next Iqamah change and the message announcing it. differs lists prayers Masjidal shows otherwise. */
export function renderChangeCard(target, { change, days, text, differs }) {
	if (!change) { target.replaceChildren(); return; }
	// Keep what someone typed when the card is only refreshed with the same message
	const old = target.querySelector('textarea');
	const message = el('textarea', { class: 'change-message', rows: text.split('\n').length + 1, 'aria-label': 'Message, can be edited' });
	message.value = old && old.defaultValue === text ? old.value : text;
	message.defaultValue = text;
	if (old && old.defaultValue === text) message.value = old.value;
	const when = days === 1 ? 'Tomorrow' : `In ${days} days`;
	target.replaceChildren(el('section', { class: 'clock-card', 'aria-label': 'Next Iqamah change' },
		el('h3', {}, '📣 Next Iqamah change'),
		el('p', { class: 'clock-date' }, `${DAYS[new Date(`${change.date}T00:00:00Z`).getUTCDay()]}, ${dateLabel(change.date)}`),
		el('p', {}, `${when}. A message to share, which you can edit first:`),
		message,
		differs.length ? el('p', { class: 'change-differs' }, `Masjidal still shows a different time that day for ${differs.join(', ')}.`) : null,
		el('div', { class: 'card-actions' },
			el('button', { type: 'button', onclick: e => copyText(e.currentTarget, message.value) }, 'Copy message'),
			navigator.share ? el('button', { type: 'button', onclick: () => navigator.share({ text: message.value }).catch(() => {}) }, 'Share') : null)));
}

/** What can be marked in a day: the Masjidal colors, then the Offset icons. */
const MARKS = { early: 'Before Athan', different: 'Differs from our Iqamah', ...OFFSET_ICONS };

/** The days that carry each mark: { mark: [{ date, prayers: [{ prayer, note }] }] }, in date order. */
export function findMarks(entries, prayers, { published = null, publishedState = () => 'ok', formatTime }) {
	const found = Object.fromEntries(Object.keys(MARKS).map(mark => [mark, []]));
	for (const { row: { date }, prayers: day } of entries) {
		const add = (mark, prayer, note) => {
			const days = found[mark];
			if (days.at(-1)?.date !== date) days.push({ date, prayers: [] });
			days.at(-1).prayers.push({ prayer, note });
		};
		for (const prayer of prayers) {
			const theirs = published?.[date]?.[prayer] ?? {};
			const state = publishedState(theirs, day[prayer].iqamah);
			if (state === 'early') add('early', prayer, `Masjidal has ${formatTime(theirs.iqamah)}, before Athan at ${formatTime(theirs.athan)}.`);
			if (state === 'different') add('different', prayer, `Masjidal has ${formatTime(theirs.iqamah)}, ours is ${formatTime(day[prayer].iqamah)}.`);
			const feedback = day[prayer].offset === null ? null : offsetFeedback(day[prayer]);
			if (feedback) add(feedback.icon, prayer, feedback.title);
		}
	}
	return found;
}

/** What each color and icon means, with its number of days. Pressing one finds its days in the table. */
export function createLegend(found, { comparing, selected, onSelect }) {
	const item = mark => {
		const count = found[mark].length;
		const masjidal = !(mark in OFFSET_ICONS);
		return el('button', {
			type: 'button', id: `mark-${Object.keys(MARKS).indexOf(mark)}`, class: `mark${masjidal ? ` legend-${mark}` : ''}`,
			'aria-pressed': String(mark === selected), disabled: count === 0, onclick: e => onSelect(mark === selected ? null : mark, e.currentTarget.id),
		}, `${masjidal ? '' : `${mark} `}${MARKS[mark]} `, el('b', {}, `${count} ${count === 1 ? 'day' : 'days'}`));
	};
	const offsets = Object.keys(OFFSET_ICONS).filter(mark => found[mark].length);
	if (!comparing && !offsets.length) return null;
	return el('div', { class: 'legends', role: 'group', 'aria-label': 'Find days in the table' },
		comparing ? el('p', { class: 'legend' }, 'Masjidal:', item('early'), item('different')) : null,
		offsets.length ? el('p', { class: 'legend' }, 'Offset:', ...offsets.map(item)) : null,
		selected ? null : el('p', { class: 'legend-hint' }, 'Press one to find its days.'));
}

/** Steps through the days that carry a mark. onStep receives a date, or null to stop. */
export function createFinder(days, date, onStep) {
	const index = days.findIndex(d => d.date === date);
	const step = (id, label, text, target) => el('button', {
		type: 'button', id, 'aria-label': label, disabled: !target, onclick: () => onStep(target.date, id),
	}, text);
	return el('div', { class: 'finder' },
		step('found-prev', 'Previous day found', '‹', days[index - 1]),
		el('div', { class: 'finder-day', role: 'status' },
			el('b', {}, `${DAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]}, ${dateLabel(date)}`), ` (${index + 1} of ${days.length})`,
			...days[index].prayers.map(({ prayer, note }) => el('span', {}, `${prayer}: ${note}`))),
		step('found-next', 'Next day found', '›', days[index + 1]),
		el('button', { type: 'button', id: 'found-clear', onclick: () => onStep(null) }, 'Clear'));
}

/** Mark the found days in the table, and with scroll bring the chosen one into view inside it. */
export function showFound(table, mark, days, date, scroll) {
	const dates = new Set(days.map(d => d.date));
	const rows = [...table.querySelectorAll('tr[data-date]')];
	for (const row of rows) {
		row.classList.toggle('found-row', dates.has(row.dataset.date));
		row.classList.toggle('found-now', row.dataset.date === date);
	}
	const cells = [...table.querySelectorAll('td[data-mark]')].filter(td => td.dataset.mark === mark);
	for (const cell of cells) cell.classList.add('found');
	if (!scroll) return;
	const row = rows.find(r => r.dataset.date === date);
	const { prayer } = days.find(d => d.date === date).prayers[0];
	// The cell may have started on an earlier day of the week
	const cell = cells.findLast(td => td.dataset.prayer === prayer && td.parentElement.dataset.date <= date);
	const left = row.querySelector('.date-cell').offsetWidth;
	table.scrollTop = row.offsetTop - table.querySelector('thead').offsetHeight - row.offsetHeight * 2;
	table.scrollLeft = cell.offsetLeft - left - Math.max(0, table.clientWidth - left - cell.offsetWidth) / 2;
}

/** Which prayers follow each day's Athan instead of having one time a week. */
export function createDailyPicker(prayers, daily, onChange) {
	return el('fieldset', { class: 'daily-picker' },
		el('legend', {}, 'Iqamah follows Athan every day'),
		...prayers.map(prayer => el('label', {}, el('input', {
			type: 'checkbox', id: `daily-${prayer}`, checked: daily.includes(prayer),
			onchange: e => onChange(prayers.filter(p => (p === prayer ? e.target.checked : daily.includes(p)))),
		}), ` ${prayer}`)),
		el('p', {}, 'The others get one rounded time for the whole week.'));
}

/** Save text as a file from the browser. */
export function downloadFile(name, text) {
	const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
	const link = el('a', { href: url, download: name });
	document.body.append(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}
