// Service worker: pts keeps working with no internet once it has been opened online. This is how
// the iPhone/iPad home-screen app (Share → Add to Home Screen) works offline; it does the same for
// any browser. Strategy:
//  - The site's own files (page, css, js, data, icons, visual-bonus pictures): network first, so an
//    online visit always gets the latest site and questions; the copy is kept in the cache and used
//    when there's no connection (or no answer within a few seconds).
//  - Fonts and KaTeX from their CDNs: cache first (their URLs are versioned).
//  - Everything else (rooms, presence, reports, GitHub) isn't touched and simply fails offline.
// Installing caches everything needed to practice offline (~45 MB with the pictures). The cache
// name only changes if its layout does; files in it are refreshed as they're fetched online.
// When a module is added to js/, add it to SHELL (tests/sw.test.js checks).
const CACHE = 'pts-offline-v1';

const SHELL = [
  './', 'index.html', 'privacy.html', 'terms.html', 'manifest.webmanifest', 'css/style.css',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'js/account.js', 'js/app.js', 'js/bookmarks.js', 'js/changelog.js', 'js/checker.js', 'js/config.js', 'js/csv.js',
  'js/difficulty.js', 'js/engine.js', 'js/export.js', 'js/game-view.js', 'js/gestures.js', 'js/gif.js', 'js/list.js', 'js/live.js', 'js/live-game.js', 'js/mathval.js', 'js/net.js', 'js/presence.js', 'js/questions.js',
  'js/picture.js', 'js/reader.js', 'js/reader-game.js', 'js/report.js', 'js/rounds.js', 'js/sets.js', 'js/settings.js', 'js/sound.js', 'js/speech.js', 'js/stats.js', 'js/sync.js',
  'js/text.js', 'js/util.js',
];
// Big files: fetched at install only if not cached yet (online visits keep them fresh).
const DATA = [
  'data/questions.csv', 'data/doe-questions.csv', 'data/practice-questions.csv', 'data/visual-bonuses.csv', 'data/osb-questions.csv',
  'data/sample-questions.csv', 'data/pronunciations.csv', 'data/changelog.json', 'data/difficulty.csv', 'data/extra-words.txt',
];
// Stylesheets from CDNs; the fonts they use are cached with them.
const CDN_CSS = [
  'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:ital,wght@0,400;0,700;1,400&family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&display=swap',
  'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css',
];
const CDN = ['https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js'];
const CDN_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net'];
// Same-origin paths kept for offline use (dev.html, review/ etc. aren't).
const OWN = /^(|index\.html|privacy\.html|terms\.html|manifest\.webmanifest|css\/.*|js\/.*|icons\/.*|data\/.*)$/;

const scope = () => new URL(self.registration.scope);
const abs = p => new URL(p, scope()).href;
const ownPath = url => (url.startsWith(scope().href) ? url.slice(scope().href.length).split(/[?#]/)[0] : null);

async function put(cache, key, res, old) {
  if (!res || !res.ok || res.type === 'opaque') return;
  const tag = res.headers.get('etag');
  if (old && tag && old.headers.get('etag') === tag) return; // unchanged; skip rewriting 13 MB
  await cache.put(key, res);
}

async function fetchInto(cache, url, { ifMissing = false } = {}) {
  const old = await cache.match(url);
  if (ifMissing && old) return old;
  const res = await fetch(url, { cache: 'no-cache', mode: url.startsWith(self.location.origin) ? 'same-origin' : 'cors' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  await put(cache, url, res.clone(), old);
  return res;
}

// Pictures of visual bonuses named in the visual bonus file that aren't cached yet.
async function cacheVisuals(cache, csv) {
  const paths = [...new Set(csv.match(/data\/visuals\/[\w-]+\.\w+/g) || [])];
  for (let i = 0; i < paths.length; i += 8) {
    await Promise.allSettled(paths.slice(i, i + 8).map(p => fetchInto(cache, abs(p), { ifMissing: true })));
  }
}

// A stylesheet and the font files it points to.
async function cacheCss(cache, url) {
  const res = await fetchInto(cache, url, { ifMissing: true });
  const css = await res.clone().text();
  const fonts = [...css.matchAll(/url\(\s*['"]?([^'")]+\.woff2)['"]?\s*\)/g)].map(m => new URL(m[1], url).href);
  await Promise.allSettled(fonts.map(f => fetchInto(cache, f, { ifMissing: true })));
}

// How much of what's needed offline is saved (Help → Without internet shows it).
// Core = the site, the banks and the pictures; extras = math and fonts from CDNs.
async function offlineStatus() {
  const cache = await caches.open(CACHE);
  const have = new Set((await cache.keys()).map(r => r.url));
  const vis = await cache.match(abs('data/visual-bonuses.csv'));
  const pics = vis ? [...new Set((await vis.text()).match(/data\/visuals\/[\w-]+\.\w+/g) || [])] : [];
  const core = [...SHELL, ...DATA, ...pics].map(abs);
  const extras = [...CDN, ...CDN_CSS];
  const count = list => list.filter(u => have.has(u)).length;
  return { have: count(core), total: core.length, pics: pics.length, extras: count(extras) === extras.length };
}

self.addEventListener('message', event => {
  if (event.data?.type !== 'offline-status' || !event.source) return;
  event.waitUntil((async () => {
    const s = await offlineStatus();
    event.source.postMessage({ type: 'offline-status', ...s });
    // Math or fonts missing (their CDN was unreachable at install): try again now.
    if (!s.extras && self.navigator?.onLine !== false) await cacheExtras(await caches.open(CACHE));
  })());
});

let extrasBusy = null;
function cacheExtras(cache) {
  return (extrasBusy ||= Promise.allSettled([
    ...CDN.map(u => fetchInto(cache, u, { ifMissing: true })),
    ...CDN_CSS.map(u => cacheCss(cache, u)),
  ]).finally(() => { extrasBusy = null; }));
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Needed to practice offline: if one fails, installing is tried again on the next visit.
    await Promise.all(SHELL.map(p => fetchInto(cache, abs(p))));
    await Promise.all(DATA.map(p => fetchInto(cache, abs(p), { ifMissing: true })));
    // Nice to have: fonts, math, pictures.
    await Promise.allSettled([
      cacheExtras(cache),
      cache.match(abs('data/visual-bonuses.csv')).then(r => r && r.text()).then(t => t && cacheVisuals(cache, t)),
    ]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('pts-offline-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

const timeout = (p, ms) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('timeout')), ms);
  p.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
});

// The server's file if it's newer than the saved copy, else null: it's asked with the copy's ETag and answers
// 304 with no body when nothing changed. (no-store: this cache is the saved copy; the browser's own doesn't need
// the 19 MB bank too, and with cache: 'no-cache' it was downloaded again whenever the browser had dropped its copy.)
async function ifNewer(url, cached) {
  const tag = cached?.headers.get('etag');
  if (!tag) return fetch(url, { cache: 'no-cache' });
  const res = await fetch(url, { cache: 'no-store', headers: { 'If-None-Match': tag } });
  return res.status === 304 || (res.ok && res.headers.get('etag') === tag) ? null : res;
}

async function networkFirst(event, key) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(key, { ignoreSearch: true });
  if (cached && self.navigator && self.navigator.onLine === false) return cached;
  try {
    // With a saved copy, don't wait long for a bad connection (headers only; the body streams).
    // Every file, the page too, is checked with the server each time (a cheap 304 when unchanged), so the browser's
    // own cache (10 minutes on GitHub Pages) can't hand out an old page next to new scripts right after an update:
    // that left the site blank on 2027-01-02.
    const res = await timeout(ifNewer(key, cached), cached ? 6000 : 120000);
    if (!res) return cached;
    const tag = res.headers.get('etag');
    if (res.ok && !(tag && cached?.headers.get('etag') === tag)) {
      const copy = res.clone();   // only when it's kept: a copy nobody reads holds the whole file in memory
      event.waitUntil((async () => {
        await put(cache, key, copy, cached);
        if (key.endsWith('data/visual-bonuses.csv')) await cacheVisuals(cache, await (await cache.match(key)).text());
      })());
    }
    return res;
  } catch (err) {
    if (cached) return cached;
    if (event.request.mode === 'navigate') {
      const page = await cache.match(abs('index.html'));
      if (page) return page;
    }
    throw err;
  }
}

async function cacheFirst(event) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(event.request.url);
  if (cached) return cached;
  const res = await fetch(event.request);
  if (res.ok && res.type !== 'opaque') event.waitUntil(cache.put(event.request.url, res.clone()));
  return res;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const path = ownPath(req.url);
  if (path != null) {
    if (req.mode === 'navigate' && (path === '' || path === 'index.html')) {
      event.respondWith(networkFirst(event, abs('index.html')));
    } else if (OWN.test(path) && path !== '') {
      event.respondWith(networkFirst(event, abs(path)));
    }
  } else if (CDN_HOSTS.includes(url.hostname) && (url.hostname !== 'cdn.jsdelivr.net' || url.pathname.startsWith('/npm/katex@'))) {
    event.respondWith(cacheFirst(event));
  }
});
