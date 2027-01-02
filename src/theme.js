// Light, dark or system theme, shared by every page and remembered on the device. The script at the top
// of each page sets it before the first paint; this adds the button and follows changes.
const KEY = 'timetableTheme';
const LABELS = { dark: '🌙 Dark', light: '☀️ Light', system: '🌗 System' };
const NEXT = { light: 'dark', dark: 'system', system: 'light' };
const LINK = /([#&?])theme=(light|dark)\b&?/;
const system = window.matchMedia('(prefers-color-scheme: dark)');

const standard = document.documentElement.dataset.defaultTheme ?? 'system'; // the TV screen starts dark
const saved = () => {
  try { return LABELS[localStorage.getItem(KEY)] ? localStorage.getItem(KEY) : standard; } catch { return standard; }
};
let choice = LINK.exec(location.href)?.[2] ?? saved(); // a link can set the theme, until the button is used
const isDark = () => choice === 'dark' || (choice === 'system' && system.matches);

// The Masjidal cards only go by a setting in Masjidal or the time of day. They have a class for dark, on
// the root and, in announcements, on each panel too (.aw...), so keep all of them in step with the page.
// If Masjidal renames them, the cards just stay as they are.
const CARD_PARTS = '.prayer-widget-root, .ann-widget-root, .aw, .aw-compact, .aw-ribbon, .aw-modal';
function matchCard(card) {
  for (const root of card.shadowRoot?.querySelectorAll(CARD_PARTS) ?? []) {
    if (root.classList.contains('dark') !== isDark()) root.classList.toggle('dark', isDark());
  }
}
const cards = () => document.querySelectorAll('masjidal-widget');
window.customElements?.whenDefined('masjidal-widget').then(() => cards().forEach(card => {
  if (!card.shadowRoot) return;
  new MutationObserver(() => matchCard(card)).observe(card.shadowRoot, { subtree: true, childList: true, attributeFilter: ['class'] });
  matchCard(card);
}));

const button = document.getElementById('theme-toggle');
function apply() {
  document.documentElement.setAttribute('data-theme', isDark() ? 'dark' : 'light');
  button.textContent = LABELS[choice];
  button.setAttribute('aria-label', `Theme: ${choice}`);
  cards().forEach(matchCard);
}
button.addEventListener('click', () => {
  choice = NEXT[choice];
  try { localStorage.setItem(KEY, choice); } catch { /* lasts until the page closes */ }
  if (LINK.test(location.href)) history.replaceState(null, '', location.href.replace(LINK, '$1').replace(/[#&?]$/, ''));
  apply();
});
system.addEventListener('change', apply);
apply();
