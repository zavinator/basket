// Hraní bez internetu. S internetem se stránka vždy ptá serveru, takže nová verze naběhne hned při dalším spuštění.
// Ostatní soubory mají v adrese otisk obsahu, jednou stažené se proto berou z paměti a po aktualizaci se stáhnou jen změněné.
const CACHE = 'basket';
/** Jak dlouho se čeká na server, než se použije uložená stránka [ms]. */
const PATIENCE = 3000;
const PAGE = new URL('./', self.location).href;
const stamped = (url) => /\?v=|-[\w-]{8}\.\w+$/.test(url);

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(PAGE)) return;
  if (request.mode === 'navigate') event.respondWith(page());
  else if (stamped(request.url)) event.respondWith(file(request));
  else event.respondWith(fetch(request).catch(async (error) => (await caches.match(request)) ?? Promise.reject(error)));
});

async function page() {
  const fresh = fetch(PAGE, { cache: 'no-cache' });
  const stored = await caches.match(PAGE);
  if (!stored) return fresh;
  const late = new Promise((resolve) => setTimeout(resolve, PATIENCE, stored));
  return Promise.race([fresh.then((r) => (r.ok ? r : stored)), late]).catch(() => stored);
}

async function file(request) {
  const stored = await caches.match(request);
  if (stored) return stored;
  const response = await fetch(request);
  if (response.ok) await (await caches.open(CACHE)).put(request, response.clone());
  return response;
}

/**
 * Hra se celá načetla: `own` jsou jména jejího skriptu a stylů, `used` soubory, které k tomu potřebovala, `known` všechny, které může chtít později.
 * Stránka se uloží až teď a jen k souborům, které k ní patří, takže bez internetu nikdy nenaběhne napůl stažená verze.
 */
self.addEventListener('message', (event) => event.waitUntil((async () => {
  const { own, used, known } = event.data;
  const cache = await caches.open(CACHE);
  await Promise.all(used.map(async (url) => (await cache.match(url)) ?? cache.add(url)));
  const response = await fetch(PAGE, { cache: 'no-cache' });
  const html = response.ok ? await response.clone().text() : '';
  // mezitím mohla vyjít nová verze, ta se uloží, až se sama načte
  if (!own.every((name) => html.includes(name))) return;
  await cache.put(PAGE, response);
  const keep = new Set([PAGE, ...used, ...known]);
  for (const request of await cache.keys()) if (!keep.has(request.url)) await cache.delete(request);
})()));
