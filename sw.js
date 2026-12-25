const CACHE = 'life-rpg-v26';
const PRECACHE = [
  './',
  './index.html',
  './new.html',
  './manifest.json' // 圖示的清單：先抓新的，不然瀏覽器可能又拿十分鐘內存的舊的
];

let began = 0; // 這一版從什麼時候開始下載

self.addEventListener('install', e => {
  began = Date.now();
  // reload：不看瀏覽器那份 10 分鐘的暫存，不然會把剛換掉的舊頁面又存一次
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(PRECACHE.map(u => new Request(u, { cache: 'reload' })))));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter(k => k !== CACHE);
    await Promise.all(old.map(k => caches.delete(k)));
    await self.clients.claim();
    // v21 以前的頁面不會自己換新版：剛打開的話，幫它重開一次（下載超過 10 秒就算了，人可能已經在用，下次打開就是新的）
    if (!old.some(k => /^life-rpg-v(\d|1\d|2[01])$/.test(k)) || Date.now() - began > 10000) return;
    for (const c of await self.clients.matchAll({ type: 'window' })) {
      const p = new URL(c.url).pathname;
      if (/\/((index|life_tracker)\.html)?$/.test(p)) c.navigate(p).catch(() => {}); // 不等它：要等這裡做完，新頁面才拿得到
    }
  })());
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);

  // CDN assets: cache-first
  if (url.hostname.includes('jsdelivr') || url.hostname.includes('cdn.') || url.hostname.includes('gstatic.com')) {
    e.respondWith(
      caches.match(e.request).then(cached =>
        cached || fetch(e.request).then(res => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } // 先複製再存：等快取打開才複製，內容已經被頁面讀走了
          return res;
        })
      )
    );
    return;
  }

  // App HTML: stale-while-revalidate (serve cache instantly, update in background)
  if (e.request.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/')) {
    e.respondWith(
      caches.open(CACHE).then(async cache => {
        const cached = await cache.match(e.request);
        // no-cache：每次都跟伺服器對一下有沒有變，沒變只要一個來回；斷線又剛好在換新版，就先給存著的那份
        const fetchPromise = fetch(e.request, { cache: 'no-cache' }).then(res => {
          if (res.ok) cache.put(e.request, res.clone());
          return res;
        }).catch(() => cached || cache.match(e.request, { ignoreSearch: true }));
        return cached || fetchPromise;
      })
    );
    return;
  }

  // Other assets (icon, manifest): cache-first
  e.respondWith(
    caches.match(e.request).then(cached =>
      cached || fetch(e.request).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } // 先複製再存：等快取打開才複製，內容已經被頁面讀走了
        return res;
      })
    )
  );
});
