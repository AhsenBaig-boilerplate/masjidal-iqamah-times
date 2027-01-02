// Finding a masjid's city on the setup page. Nothing else on the site uses this service: the link
// keeps the coordinates, so a masjid's page does not depend on it. No DOM access.
const API = 'https://geocoding-api.open-meteo.com/v1/search';

/** Methods in common use by country, as a starting point. Elsewhere the default is offered. */
export const COUNTRY_METHODS = {
  US: 'NorthAmerica', CA: 'NorthAmerica', PK: 'Karachi', IN: 'Karachi', BD: 'Karachi', AF: 'Karachi',
  SA: 'UmmAlQura', AE: 'Dubai', KW: 'Kuwait', QA: 'Qatar', EG: 'Egyptian', IR: 'Tehran', TR: 'Turkey',
  SG: 'Singapore', MY: 'Singapore', ID: 'Singapore',
};

/** Usable places in an answer: [{ label, latitude, longitude, timeZone, country }]. */
export const parsePlaces = payload => (Array.isArray(payload?.results) ? payload.results : [])
  .filter(p => p.name && Number.isFinite(p.latitude) && Number.isFinite(p.longitude))
  .map(p => ({
    label: [p.name, p.admin1, p.country].filter((part, i, all) => part && all.indexOf(part) === i).join(', '),
    latitude: p.latitude,
    longitude: p.longitude,
    timeZone: p.timezone,
    country: p.country_code,
  }));

export async function findPlaces(text) {
  const res = await fetch(`${API}?${new URLSearchParams({ name: text, count: 6, language: 'en', format: 'json' })}`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`The place search answered ${res.status}.`);
  return parsePlaces(await res.json());
}
