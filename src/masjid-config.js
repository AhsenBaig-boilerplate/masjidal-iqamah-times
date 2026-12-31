// Facts about the masjid, shared by the page and the build scripts.
export const TIMEZONE = 'America/Los_Angeles';
export const MASJIDAL_ID = 'QL0BWbdZ';
// Iqamah follows each day's Athan by the exact offset, instead of one rounded time for the week
export const DAILY_PRAYERS = ['Maghrib'];
// Set Iqamah times for part of the year, for every visitor. Dates are MM-DD to repeat every year, or
// YYYY-MM-DD for one time only. A later rule wins where two overlap.
export const SEASONAL_RULES = [
  { prayer: 'Isha', from: '12-19', to: '01-16', time: '6:30 PM' },
];
