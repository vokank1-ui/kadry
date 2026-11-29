// Service worker приложения: хранит копию приложения на телефоне, чтобы оно открывалось без интернета.
// Стратегия «сначала сеть»: есть интернет — берём свежую версию с GitHub и обновляем копию;
// нет интернета (или он не ответил за 4 секунды) — открываем сохранённую копию.
// Карточки здесь не хранятся (они в IndexedDB), запросы синхронизации к api.github.com сюда не попадают.

const CACHE = 'kadry-shell-v1';
const INDEX = new URL('./index.html', self.location).href;

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.add(new Request(INDEX, { cache: 'no-store' })))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return; // GitHub API и прочее — мимо
  e.respondWith(networkFirst(e, req));
});

async function networkFirst(e, req) {
  const cache = await caches.open(CACHE);
  // Все открытия страницы (/kadry/, /kadry/index.html, с параметрами) храним под одним ключом
  const key = req.mode === 'navigate' ? INDEX : req.url;
  const net = fetch(req.url, { cache: 'no-store' }).then(res => {
    if (res.ok) cache.put(key, res.clone());
    return res;
  });
  e.waitUntil(net.catch(() => {}));   // даже если ответили из копии, свежая версия докачается в фоне
  try {
    return await Promise.race([
      net,
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000)),
    ]);
  } catch {
    const hit = await cache.match(key, { ignoreSearch: true });
    if (hit) return hit;
    try { return await net; } catch {}
    return new Response('Немає інтернету, а збереженої копії застосунку ще немає. Відкрий застосунок один раз з інтернетом.',
      { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}
