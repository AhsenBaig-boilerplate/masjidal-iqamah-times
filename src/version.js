// Keeps an open page on the newest version, and shows which version this is. Every page loads it.
//
// Each deploy names its build in the page and in version.json. When they differ, the page moves to
// ?v=<build>, an address no cache has seen. Releases under /v/<version>/ stay as they are; their times
// are still today's, because every deploy replaces them (see scripts/build-site.js).
const params = new URL(import.meta.url).search;
const { createNotice, el } = await import(`./timetable-layout.js${params}`);

const BUILD = new URLSearchParams(params).get('v') ?? 'dev';
const VERSION = document.querySelector('meta[name="version"]')?.content ?? 'dev';
const LOCAL = VERSION === 'dev';
const [, folder, PINNED, file] = /^(.*\/)v\/([^/]+)\/([^/]*)$/.exec(location.pathname) ?? [];
const SITE_ROOT = folder ?? location.pathname.replace(/[^/]*$/, '');
const PAGE = file ?? location.pathname.slice(SITE_ROOT.length);
const EMBEDDED = document.documentElement.classList.contains('embed');

const CHECK_EVERY = 5 * 60 * 1000;
const IDLE_AFTER = 2 * 60 * 1000;

// --- Footer ---
const status = el('span', { class: 'version-status', role: 'status' });
const footer = el('footer', { class: 'version-bar' },
  el('span', {}, LOCAL ? 'Development copy' : `Version ${VERSION.split('+')[0]}`), status);
footer.title = `Build ${BUILD}`;
if (!EMBEDDED) document.body.append(footer);
const clock = () => new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/** Another version's address for this page, with the same settings. */
function addressOf(path) {
  const query = new URLSearchParams(location.search);
  query.delete('v');
  return `${SITE_ROOT}${path}${PAGE}${query.size ? `?${query}` : ''}${location.hash}`;
}

// Bold is the only mark used. Text is added as text, never as HTML.
const richText = text => text.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map(part => (part.startsWith('**') ? el('b', {}, part.slice(2, -2)) : part));

async function showReleases() {
  let list;
  try {
    const res = await fetch(`${SITE_ROOT}releases.json`, { cache: 'no-cache' });
    if (!res.ok) return;
    list = await res.json();
  } catch { return; } // offline: nothing to choose from
  const { latest, releases, notes: log } = list;
  const [number, later] = latest.split('+'); // "1.0.0+abc1234" has changes since 1.0.0

  const entries = log.filter(e => e.notes.length);
  if (entries.length) {
    const notes = el('div', { class: 'version-notes', id: 'version-notes', hidden: true }, ...entries.flatMap(({ version, date, notes: lines }) => [
      el('h3', {}, version === 'Unreleased' ? 'Latest changes' : `Version ${version}${date ? `, ${date}` : ''}`), el('ul', {}, ...lines.map(line => el('li', {}, ...richText(line))))]));
    footer.append(el('button', {
      type: 'button', 'aria-expanded': 'false', 'aria-controls': 'version-notes',
      onclick: e => { notes.hidden = !notes.hidden; e.currentTarget.setAttribute('aria-expanded', String(!notes.hidden)); },
    }, "What's new"));
    footer.after(notes);
  }
  // With nothing newer than the one release there is, there is no choice to offer
  const choices = [['', `Latest (${number}${later ? ', with later changes' : ''})`],
    ...releases.filter(r => later || PINNED || r.version !== number).map(r => [r.path, `${r.version}${r.date ? `, ${r.date}` : ''}`])];
  if (choices.length < 2) return;
  const select = el('select', { id: 'version-select', onchange: () => location.assign(addressOf(select.value)) },
    ...choices.map(([path, name]) => el('option', { value: path }, name)));
  select.value = PINNED ? `v/${PINNED}/` : '';
  footer.append(el('label', { for: 'version-select' }, 'Use version', select));
}

// --- Updates ---
let lastTouch = -Infinity;
let unsaved = false; // typed into something that a reload would lose
for (const type of ['pointerdown', 'keydown', 'input']) addEventListener(type, () => { lastTouch = Date.now(); }, { capture: true, passive: true });
addEventListener('input', e => { if (e.target.closest?.('.setup-form, textarea')) unsaved = true; }, true);

const notice = el('div', { class: 'update-bar', hidden: true });
document.body.append(notice);
let offered = null;

function moveTo(build) {
  const url = new URL(location.href);
  url.searchParams.set('v', build);
  location.replace(url);
}

async function checkForUpdate() {
  let live;
  try {
    const res = await fetch(`${SITE_ROOT}version.json?t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`The server answered ${res.status}.`);
    live = await res.json();
  } catch {
    status.textContent = navigator.onLine ? 'Could not check for updates' : 'Offline';
    return;
  }
  if (!live?.build || live.build === BUILD) {
    status.textContent = `Up to date, checked at ${clock()}`;
    return;
  }
  status.textContent = 'Update ready';
  // If this page came from a move to that build, a server is still sending the old one: do not loop
  const tried = new URLSearchParams(location.search).get('v') === live.build;
  if (!tried && !unsaved && Date.now() - lastTouch > IDLE_AFTER) return void moveTo(live.build);
  if (EMBEDDED || offered === live.build) return;
  offered = live.build;
  notice.replaceChildren(createNotice('info', 'A new version of this page is ready.', [{ label: 'Update now', onClick: () => moveTo(live.build) }]));
  notice.hidden = false;
}

// Tidy the address after a move
const here = new URL(location.href);
if (here.searchParams.get('v') === BUILD) {
  here.searchParams.delete('v');
  history.replaceState(null, '', here);
}

if (!LOCAL) {
  // Keeps a copy of this version for when there is no connection (sw.js)
  navigator.serviceWorker?.register('./sw.js', { updateViaCache: 'none' }).catch(e => console.warn('No offline copy.', e));
  showReleases();
  if (PINNED) {
    status.textContent = 'An earlier version';
    if (!EMBEDDED) {
      document.body.prepend(el('div', { class: 'pinned-bar' }, createNotice('warning',
        `This is version ${PINNED}. Its times are up to date, but later fixes and features are missing. Links you copy here stay on this version.`,
        [{ label: 'Go to the latest', onClick: () => location.assign(addressOf('')) }])));
    }
  } else {
    setTimeout(checkForUpdate, 3000);
    setInterval(checkForUpdate, CHECK_EVERY);
    addEventListener('online', checkForUpdate);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkForUpdate(); });
  }
}
