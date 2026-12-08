/* CLATians offline support.
 *
 * - Scripts, styles, fonts and images built by Next (/_next/static/…) never
 *   change under the same URL, so they are served from cache first.
 * - The student app's pages ("/" and "/login") always try the network first;
 *   the last good copy is kept so the app still opens without internet,
 *   showing what the student last saw.
 * - Teacher, parent and admin pages, API calls and form posts are never cached.
 * - Files the student saved with "Save offline" (notes PDFs, images — any
 *   origin) are kept in their own cache and always served from it, so they open
 *   without internet. The app adds and removes them (app/lib/offline-downloads.ts).
 * - The page cache is wiped on logout (the app posts "lms-clear").
 */
const VERSION = "v2";
const STATIC = "lms-static-" + VERSION;
const PAGES = "lms-pages-" + VERSION;
const CACHED_PAGES = ["/", "/login"];
const DOWNLOADS = "lms-downloads"; // not versioned: the student's saved files survive app updates

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key !== STATIC && key !== PAGES && key !== DOWNLOADS) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data === "lms-clear") event.waitUntil(caches.delete(PAGES));
});

const OFFLINE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>CLATians</title><style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px 16px;box-sizing:border-box;background:#eef1fb;font-family:-apple-system,Roboto,sans-serif;color:#0f1729}
.c{max-width:400px;width:100%;border-radius:24px;padding:24px 18px;text-align:center;color:#fff;background:radial-gradient(circle at 100% 0%,rgba(245,166,35,.32),transparent 55%),linear-gradient(150deg,#0847c7 0%,#0847c7 55%,#0b5cff 100%);box-shadow:0 10px 28px rgba(11,92,255,.26)}
h1{margin:0 0 6px;font-size:21px}h1 span{color:#f5a623}p{margin:0;font-size:13.5px;opacity:.8;line-height:1.5}
button{margin-top:16px;width:100%;border:0;border-radius:14px;padding:13px;font-size:15px;font-weight:800;color:#0847c7;background:linear-gradient(135deg,#f5a623,#dd8f0d)}
</style></head><body><div class="c"><h1>No internet <span>right now</span></h1>
<p>CLATians will open by itself as soon as you're back online.</p>
<button onclick="location.reload()">Try again</button></div>
<script>addEventListener("online",function(){location.reload()});setInterval(function(){if(navigator.onLine)location.reload()},5000)</script>
</body></html>`;

function isStatic(url) {
  return url.pathname.startsWith("/_next/static/") || /\.(?:png|jpe?g|svg|webp|gif|ico|woff2?)$/i.test(url.pathname);
}

// Saved downloads are PDFs and images (see app/lib/offline-downloads.ts).
const isFileLike = (url) => /\.(?:pdf|png|jpe?g|webp|gif)$/i.test(url.pathname);

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;

  if (req.mode !== "navigate" && isFileLike(url)) {
    event.respondWith((async () => {
      // A file the student saved for offline reading: always the saved copy.
      const saved = await (await caches.open(DOWNLOADS)).match(req.url, { ignoreVary: true });
      if (saved) return saved;
      return sameOrigin ? staticFirst(req) : fetch(req);
    })());
    return;
  }
  if (!sameOrigin) return;

  if (isStatic(url)) {
    event.respondWith(staticFirst(req));
    return;
  }

  if (req.mode === "navigate" && CACHED_PAGES.includes(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(PAGES);
      try {
        const res = await fetch(req);
        if (res.ok && res.type === "basic" && !res.redirected) await cache.put(url.pathname, res.clone());
        // A redirect means the session changed (e.g. logged out) — drop the old copy.
        else if (res.type === "opaqueredirect" || res.redirected) await cache.delete(url.pathname);
        return res;
      } catch {
        const saved = (await cache.match(url.pathname)) || (await cache.match("/"));
        return saved || new Response(OFFLINE_HTML, { headers: { "Content-Type": "text/html; charset=utf-8" } });
      }
    })());
  }
});

/** Build files never change under the same URL: cache first, network once. */
async function staticFirst(req) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type === "basic") cache.put(req, res.clone());
  return res;
}
