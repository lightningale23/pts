// Who's on pts right now, for the dev page's Online tab (POST /dev/online, signed in only).
// Each open copy of the site holds one WebSocket; when it connects, the Worker notes its IP
// address, Cloudflare's rough location for that IP, a short browser/device label, and the page's
// random device ID and account hash (js/presence.js), and keeps them on that socket only. Nothing is written to storage or logged: when the tab closes, the
// socket and what was noted about it are gone.

// Headers the outer Worker sets on the request it hands the Durable Object. Any a visitor sends
// themselves are overwritten, so they can't fake another IP.
export const VISITOR_HEADERS = {
  ip: 'x-pts-ip', country: 'x-pts-country', region: 'x-pts-region', city: 'x-pts-city', relay: 'x-pts-relay',
};

// Networks whose addresses say nothing about who someone is: iCloud Private Relay (run by Cloudflare,
// Akamai and Fastly) and Cloudflare WARP. They hand one phone a new address on every connection, and
// strangers can share one.
const RELAY_ASNS = new Set([13335, 36183, 54113]);

// A socket that hasn't pinged for this long is dead. Pages ping every 30 s (at most every minute in a
// background tab), but an iPhone freezes a page it puts away and never closes its connection.
export const STALE_MS = 150000;

// The outer Worker: copies the visitor's IP (CF-Connecting-IP) and Cloudflare's location onto
// the request for the Durable Object.
export function tagRequest(request) {
  const headers = new Headers(request.headers);
  const cf = request.cf || {};
  headers.set(VISITOR_HEADERS.ip, request.headers.get('cf-connecting-ip') || '');
  headers.set(VISITOR_HEADERS.country, String(cf.country || ''));
  headers.set(VISITOR_HEADERS.region, String(cf.region || ''));
  headers.set(VISITOR_HEADERS.city, String(cf.city || ''));
  headers.set(VISITOR_HEADERS.relay, RELAY_ASNS.has(Number(cf.asn)) ? '1' : '');
  return new Request(request, { headers });
}

// "Chrome on Windows", "Safari on iPhone", ...
export function describeUA(ua) {
  ua = String(ua || '');
  if (!ua) return '';
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android'
    : /CrOS/.test(ua) ? 'Chromebook' : /Windows/.test(ua) ? 'Windows' : /Macintosh|Mac OS X/.test(ua) ? 'Mac'
    : /Linux/.test(ua) ? 'Linux' : '';
  const browser = /Edg(e|A|iOS)?\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera'
    : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox\/|FxiOS/.test(ua) ? 'Firefox'
    : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return [browser, os].filter(Boolean).join(' on ') || ua.slice(0, 60);
}

// A device ID or account hash as the page sends it ('' when it isn't one).
const cleanId = v => (/^[\w-]{16,64}$/.test(v || '') ? v : '');

// The Durable Object: what to keep on a new socket (a WebSocket attachment, at most 2 KB).
export function visitorFrom(request, now = Date.now()) {
  const h = k => String(request.headers.get(VISITOR_HEADERS[k]) || '').slice(0, 80);
  const q = new URL(request.url).searchParams;
  return {
    ip: h('ip'), country: h('country'), region: h('region'), city: h('city'), relay: h('relay') === '1',
    device: describeUA(request.headers.get('user-agent')).slice(0, 80),
    id: cleanId(q.get('d')), acct: cleanId(q.get('a')),
    since: now,
  };
}

// Has this socket gone quiet? `lastPing` is when Cloudflare last answered its ping (ms, or null).
export const isStale = (visitor, lastPing, now = Date.now()) =>
  now - Math.max(visitor?.since || 0, Number(lastPing) || 0) > STALE_MS;

// The network an address is on: an IPv4 address, or the first half (/64) of an IPv6 one, since every
// device on a home network has an IPv6 address of its own and changes it daily.
export function networkOf(ip) {
  ip = String(ip || '').toLowerCase();
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [a, b] = ip.split('::');
  const left = a ? a.split(':') : [], right = b ? b.split(':') : [];
  const all = b === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return all.slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':');
}

// What ties a socket to others of the same person: the browser's device ID, the account it's signed in
// to, and the network it's on. A relay's address only counts for a page too old to send a device ID.
function keysOf(v) {
  const keys = [];
  if (v.id) keys.push(`d:${v.id}`);
  if (v.acct) keys.push(`a:${v.acct}`);
  if (v.ip && !(v.relay && v.id)) keys.push(v.relay ? `r:${v.ip}` : `n:${networkOf(v.ip)}`);
  return keys;
}

// Sockets grouped into people: two sharing any key are one person (and so are two that each share one
// with a third). A socket nothing is known about counts on its own.
export function groupPeople(visitors) {
  const groups = new Map();      // key → its group {keys, sockets}
  const all = new Set();
  for (const raw of visitors) {
    const v = raw || {};
    const g = { keys: keysOf(v), sockets: [v] };
    for (const other of new Set(g.keys.map(k => groups.get(k)).filter(Boolean))) {
      g.keys.push(...other.keys);
      g.sockets.unshift(...other.sockets);
      all.delete(other);
    }
    for (const k of g.keys) groups.set(k, g);
    all.add(g);
  }
  return [...all];
}

// The online badge's number: people, not tabs or addresses.
export const countPeople = visitors => groupPeople(visitors).length;

// The list the dev page gets: one entry per person, longest-connected first. `me` ({id, acct}) is the
// browser asking, so its own entry can say so. The IDs themselves aren't sent.
export function summarize(visitors, now = Date.now(), me = {}) {
  const uniq = list => [...new Set(list.filter(Boolean))];
  const list = groupPeople(visitors).map(({ sockets }) => ({
    addresses: uniq(sockets.map(v => v.ip)).map(ip => ({ ip, relay: sockets.some(v => v.ip === ip && v.relay) })),
    places: uniq(sockets.map(v => [v.city, v.region, v.country].filter(Boolean).join(', '))),
    devices: uniq(sockets.map(v => v.device)),
    tabs: sockets.length,
    signedIn: sockets.some(v => v.acct),
    you: sockets.some(v => (me.id && v.id === me.id) || (me.acct && v.acct === me.acct)),
    since: Math.min(...sockets.map(v => v.since || now)),
  })).sort((a, b) => a.since - b.since);
  return { online: visitors.length, people: list.length, visitors: list, at: now };
}
