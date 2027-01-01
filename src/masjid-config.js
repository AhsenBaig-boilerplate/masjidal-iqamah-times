// Facts about the masjid, shared by the pages and the build scripts.
export const MASJID = {
  name: 'Masjid Visalia',
  address: '1317 S Divisadero St, Visalia, CA 93277',
  website: 'www.masjidvisalia.com',
  phone: '559-732-9973',
};
export const TIMEZONE = 'America/Los_Angeles';
export const MASJIDAL_ID = 'QL0BWbdZ';
// The website key is meant to be public: Masjidal limits it to the domains allowed for it there.
export const MASJIDAL_KEY = 'msj_pk_xr5nH6zSlPbNz40PhGRQyo8uasrlSnzJ0njKURo1DzU';
export const WIDGET_ID = 'RfxLX5HXTn9Ql6cbvrV-p';
export const DEFAULT_OFFSETS = { Fajr: 20, Dhuhr: 15, Asr: 10, Maghrib: 10, Isha: 10 };
// Defaults from here on; visitors can change each of them on the page or in a link.
// Iqamah follows each day's Athan by the exact offset, instead of one rounded time for the week
export const DAILY_PRAYERS = ['Maghrib'];
export const ROUND_TO = 5; // weekly Iqamah is a multiple of this many minutes
// Set Iqamah times for part of the year, for every visitor. Dates are MM-DD to repeat every year, or
// YYYY-MM-DD for one time only. A later rule wins where two overlap.
export const SEASONAL_RULES = [
  { prayer: 'Isha', from: '12-19', to: '01-16', time: '6:30 PM' },
];
// The printable Ramadan schedule, as it opens; all of this can also be changed on the page.
//   start: YYYY-MM-DD once announced. Empty uses the expected date from the Umm al-Qura calendar.
//   days: 29 or 30. suhoor: minutes before Fajr Athan that suhoor ends.
//   times: 'athan' for Athan with the Isha Iqamah, or 'iqamah' for the Iqamah of every prayer.
//   design: 'banner', 'stars', 'night', 'arch' or 'simple'. ink: 'color' or 'bw'.
export const RAMADAN = {
  start: '', days: 30, suhoor: 5, times: 'athan', taraweeh: 'Right after Isha', eid: '', note: '', design: 'banner', ink: 'color',
};
