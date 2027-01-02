// Lets the site open without a connection. scripts/build-site.js fills in the build and its files.
//
//   Pages come from the network, so a new version is never hidden; the saved copy is for when there is no
//   connection, or none that answers. Files named after their build never change, so the saved copy is used.
//   Times are not handled here: src/data.js keeps the last ones it read, and the pages say how old they are.
const BUILD = 'dev';
const FILES = [];

const SCOPE = new URL('./', self.location).href;
const PREFIX = `site|${new URL(SCOPE).pathname}|`; // each release under /v/ has its own worker and copy
const CACHE = PREFIX + BUILD;
const SLOW = 8000;

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await Promise.all(FILES.map(async file => {
    const page = file.endsWith('.html');
    const response = await fetch(new URL(page ? `${file}?sw=${BUILD}` : file, SCOPE), page ? { cache: 'no-store' } : {});
    if (!response.ok) throw new Error(`${file}: ${response.status}`);
    // Just after a deploy a server can still send the page before it, which would not match these files
    if (page && !(await response.clone().text()).includes(`version = '${BUILD}'`)) throw new Error(`${file} is not from ${BUILD}`);
    await cache.put(new URL(file, SCOPE), response);
  }));
  await self.skipWaiting();
})()));

self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
  await self.clients.claim();
})()));

const saved = url => caches.match(url, { cacheName: CACHE });

async function page(request, file) {
  const copy = await saved(new URL(file, SCOPE));
  if (!copy) return fetch(request);
  const network = fetch(request);
  network.catch(() => {}); // may fail after the copy was used
  try {
    const response = await Promise.race([network, new Promise((_, reject) => { setTimeout(() => reject(new Error('slow')), SLOW); })]);
    return response.status >= 500 ? copy : response;
  } catch { return copy; }
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(SCOPE)) return;
  const path = request.url.slice(SCOPE.length).replace(/#.*/, '');
  if (path.startsWith('v/')) return;
  const file = path.replace(/\?.*/, '') || 'index.html';
  if (request.mode === 'navigate') {
    if (FILES.includes(file)) event.respondWith(page(request, file));
  } else if (FILES.includes(path)) event.respondWith(saved(request.url).then(copy => copy ?? fetch(request)));
});
