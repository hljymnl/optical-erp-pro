// optical-erp Service Worker - 简单离线缓存（network-first 策略）
const CACHE_NAME = 'optical-erp-v1';
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/ui.js',
  './js/app.js',
  './data/seed.json'
];

// Install：预缓存所有入口资源，并立即激活
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
      .catch((err) => console.warn('[SW] install precache failed:', err))
  );
});

// Activate：清理旧缓存，并接管所有客户端
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// Fetch：仅 GET + http(s) 同源请求走 network-first，失败 fallback 到缓存
self.addEventListener('fetch', (event) => {
  const req = event.request;

  // 只处理 GET 请求
  if (req.method !== 'GET') return;

  // 只处理 http/https 协议（忽略 chrome-extension / file 等）
  const url = new URL(req.url);
  if (!/^https?:$/.test(url.protocol)) return;

  // 非必要不缓存跨域请求
  const isSameOrigin = url.origin === location.origin;

  event.respondWith(
    fetch(req)
      .then((response) => {
        // 只缓存同源成功响应
        if (isSameOrigin && response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return response;
      })
      .catch(() =>
        caches.match(req).then((cached) => cached || caches.match('./index.html'))
      )
  );
});
