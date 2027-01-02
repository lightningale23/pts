// The service worker (sw.js) must cache every module the site loads and every CDN file
// index.html uses, or the site breaks offline.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

const lists = new Function('self', `${read('sw.js')}\nreturn { SHELL, DATA, CDN, CDN_CSS };`)({ addEventListener() {} });

function moduleGraph(entry) {
  const seen = new Set();
  const visit = file => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const m of read(file).matchAll(/^\s*import\s[^'"]*['"](\.[^'"]+)['"]/gm)) {
      visit(path.posix.join(path.posix.dirname(file), m[1]));
    }
  };
  visit(entry);
  return [...seen];
}

test('every module app.js loads is cached', () => {
  const missing = moduleGraph('js/app.js').filter(f => !lists.SHELL.includes(f));
  assert.deepEqual(missing, []);
});

test('index.html starts loading every module app.js needs', () => {
  const listed = [...read('index.html').matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map(m => m[1]).sort();
  assert.deepEqual(listed, moduleGraph('js/app.js').filter(f => f !== 'js/app.js').sort());
});

test('every cached file exists', () => {
  for (const f of [...lists.SHELL, ...lists.DATA]) {
    if (f === './') continue;
    assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  }
});

test('every CDN file index.html uses is cached', () => {
  const html = read('index.html');
  const urls = [...html.matchAll(/<(?:link[^>]*rel="stylesheet"[^>]*|link[^>]*)href="(https:[^"]+)"|<script[^>]*src="(https:[^"]+)"/g)]
    .map(m => (m[1] || m[2]).replace(/&amp;/g, '&'))
    .filter(u => !u.endsWith('googleapis.com') && !u.endsWith('gstatic.com'));
  assert.ok(urls.length >= 3);
  for (const u of urls) assert.ok([...lists.CDN, ...lists.CDN_CSS].includes(u), u);
});

test('the bank files in config.js are cached', async () => {
  const { CONFIG } = await import('../js/config.js');
  for (const c of Object.values(CONFIG.competitions)) for (const f of [...c.bankFiles, ...(c.practiceFiles || []), ...(c.extraWords ? [c.extraWords] : [])]) assert.ok(lists.DATA.includes(f), f);
});

// The worker's fetch handler, run here against a made-up server and cache.
function worker(server) {
  const handlers = {}, saved = new Map(), asked = [];
  const cache = { match: async k => saved.get(k)?.clone(), put: async (k, r) => { saved.set(k, new Response(await r.arrayBuffer(), { headers: r.headers })); } };
  const self = { addEventListener: (type, fn) => { handlers[type] = fn; }, registration: { scope: 'https://x.test/pts/' }, location: { origin: 'https://x.test' } };
  const fetch = async (url, init = {}) => { asked.push([url, init.headers?.['If-None-Match'], init.cache]); return server(url, init.headers?.['If-None-Match']); };
  new Function('self', 'caches', 'fetch', read('sw.js'))(self, { open: async () => cache }, fetch);
  const get = async (path, mode = 'cors') => {
    let answer;
    const waits = [];
    handlers.fetch({ request: { method: 'GET', url: `https://x.test/pts/${path}`, mode }, respondWith: p => { answer = p; }, waitUntil: p => waits.push(p) });
    const text = await (await answer).text();
    await Promise.all(waits);
    return text;
  };
  return { get, asked };
}

test('the worker asks for a file only if it changed, and keeps the new one when it did', async () => {
  let text = 'one', tag = 'W/"1"', up = true;
  const { get, asked } = worker((url, known) => {
    if (!up) throw new TypeError('offline');
    return known === tag ? new Response(null, { status: 304 }) : new Response(text, { headers: { etag: tag } });
  });
  assert.equal(await get('data/questions.csv'), 'one');
  assert.equal(await get('data/questions.csv'), 'one');
  assert.deepEqual(asked.map(a => a[1]), [undefined, 'W/"1"']);
  [text, tag] = ['two', 'W/"2"'];
  assert.equal(await get('data/questions.csv'), 'two');
  up = false;
  assert.equal(await get('data/questions.csv'), 'two');   // no internet: the newest saved copy
});

test("the page is checked with the server like the scripts, never taken from the browser's own cache", async () => {
  let tag = 'W/"1"';
  const { get, asked } = worker((url, known) => (known === tag ? new Response(null, { status: 304 }) : new Response(tag, { headers: { etag: tag } })));
  await get('', 'navigate');
  tag = 'W/"2"';
  assert.equal(await get('?room=ABCD', 'navigate'), 'W/"2"');
  assert.equal(await get('', 'navigate'), 'W/"2"');
  assert.deepEqual(asked.map(a => a[2]), ['no-cache', 'no-store', 'no-store']);
  assert.ok(asked.every(a => a[0] === 'https://x.test/pts/index.html'));
});
