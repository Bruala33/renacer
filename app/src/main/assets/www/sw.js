const APP_CACHE = 'beatstar-app-v125b';
const MEDIA_CACHE = 'beatstar-media-permanent-v2';

// Cache-first for immutable/versioned static assets so Render egress drops to ~0 bytes on repeat loads.
const APP_CODE_EXT_RE = /\.(?:js|mjs|css|html)(?:$|\?)/i;
const MEDIA_EXT_RE = /\.(?:png|jpg|jpeg|webp|svg|ico|woff2?|ttf|mp3|ogg|wav|json)(?:$|\?)/i;

function isCacheableNonHtmlAsset(res) {
  if (!res || !res.ok || res.status !== 200 || res.type !== 'basic') return false;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return !ct.includes('text/html');
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  const keepCaches = new Set([APP_CACHE, MEDIA_CACHE]);
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => !keepCaches.has(k)).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (!req || req.method !== 'GET') return;

  const url = req.url || '';
  let parsed;
  try {
    parsed = new URL(url);
  } catch (_) {
    return;
  }

  // Only manage same-origin assets; never intercept APK downloads, heavy ONNX/WASM (handled via CDN), or dynamic APIs
  if (parsed.origin !== self.location.origin) return;
  const p = parsed.pathname || '';
  if (
    p.includes('/download/apk') ||
    p.includes('download_apk') ||
    p.endsWith('.apk') ||
    p.startsWith('/api/') ||
    p.includes('/assets/models/') ||
    p.includes('/assets/vendor/transformers/') ||
    p.endsWith('.onnx') ||
    p.endsWith('.wasm')
  ) {
    return;
  }

  // 1. HTML Navigation: Network-first with fast cache fallback so UI updates (like v121) apply immediately on Web
  if (req.mode === 'navigate' || p === '/' || p.endsWith('/index.html') || p.endsWith('/game.html')) {
    e.respondWith((async () => {
      const cache = await caches.open(APP_CACHE);
      try {
        const netRes = await fetch(req);
        if (netRes && netRes.ok && netRes.status === 200 && netRes.type === 'basic') {
          cache.put(req, netRes.clone()).catch(() => {});
          return netRes;
        }
      } catch (_) {}
      const cached = await cache.match(req, { ignoreSearch: true });
      return cached || new Response('Sin conexion', { status: 503 });
    })());
    return;
  }

  // 2. Permanent Media / Vendor / Catalog / Audio Cache (survives app updates so Render never re-sends heavy files)
  const isPermanentMedia =
    p.includes('/assets/vendor/') ||
    p.includes('/assets/') ||
    p.includes('/songs/') ||
    p.endsWith('/release_tags_map.json') ||
    p.endsWith('/manifest.json') ||
    MEDIA_EXT_RE.test(p);

  if (isPermanentMedia) {
    e.respondWith((async () => {
      const cache = await caches.open(MEDIA_CACHE);
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;

      try {
        const netRes = await fetch(req);
        if (isCacheableNonHtmlAsset(netRes)) {
          cache.put(req, netRes.clone()).catch(() => {});
        }
        return netRes;
      } catch (_) {
        return new Response('', { status: 504 });
      }
    })());
    return;
  }

  // 3. Versioned App Code (.js, .css): Cache-First in APP_CACHE
  if (APP_CODE_EXT_RE.test(p)) {
    e.respondWith((async () => {
      const cache = await caches.open(APP_CACHE);
      const cached = await cache.match(req);
      if (cached) return cached;

      try {
        const netRes = await fetch(req);
        if (isCacheableNonHtmlAsset(netRes)) {
          cache.put(req, netRes.clone()).catch(() => {});
        }
        return netRes;
      } catch (_) {
        return new Response('', { status: 504 });
      }
    })());
  }
});
