// pts presence: one Durable Object holds a WebSocket from every open copy of the site and
// tells them all how many people that is (not tabs or addresses; see visitors.js) whenever it changes.
//   wss://<worker>/online     the site's connection (gets {"online": N} messages)
//   https://<worker>/online   the count once, as JSON
//   POST https://<worker>/report   a question report from the site → a GitHub issue (see report.js)
//   POST https://<worker>/dev/...  the dev page's password and sessions (see devauth.js)
//   POST https://<worker>/dev/online  (signed in) who is connected: IP, rough location, browser
//                                     (see visitors.js; kept only on the open socket, never stored)
//   POST https://<worker>/dev/picture  (signed in) {id}: takes down a profile picture
//   https://<worker>/account/...   accounts: signing in and syncing between devices (see accounts.js;
//                                     two more Durable Object classes, AccountDirectory and AccountData)
// Connections use the hibernation API, so an idle connection costs nothing; the site's
// keep-alive "ping" is answered by Cloudflare without waking the object.
import { DurableObject } from 'cloudflare:workers';
import { handleReport, corsHeaders } from './report.js';
import { DevAuth } from './devauth.js';
import { tagRequest, visitorFrom, summarize, countPeople, isStale, STALE_MS } from './visitors.js';
import { Directory, Account, LIMITS as ACCOUNT } from './accounts.js';
import { PIC_ID, pictureHeaders } from './pictures.js';

const json = (body, origin) => new Response(JSON.stringify(body), {
  headers: { 'content-type': 'application/json', 'access-control-allow-origin': origin || '*', 'cache-control': 'no-store' },
});

export class Presence extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  info(ws) { try { return ws.deserializeAttachment(); } catch { return null; } }

  // Everyone connected, without the sockets dropDead has given up on.
  visitors(except) {
    return this.ctx.getWebSockets().filter(ws => ws !== except).map(ws => this.info(ws)).filter(v => !v?.gone);
  }

  // Gives up on sockets that stopped pinging (a phone that froze the page or changed networks). Closing
  // one can take a while when nobody is at the other end, so it's marked too. A page that was only
  // asleep sees the close when it wakes and connects again.
  dropDead() {
    const now = Date.now();
    for (const ws of this.ctx.getWebSockets()) {
      const v = this.info(ws);
      if (v?.gone || !isStale(v, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime(), now)) continue;
      try { ws.serializeAttachment({ ...v, gone: true }); ws.close(4000, 'no ping'); } catch { /* closing */ }
    }
  }

  // While anyone is connected, look for dead sockets every STALE_MS.
  async alarm() {
    const before = this.count();
    this.dropDead();
    this.broadcast({ before });
    if (this.visitors().length) await this.ctx.storage.setAlarm(Date.now() + STALE_MS);
  }

  // People, not tabs (countPeople in visitors.js).
  count(except) { return countPeople(this.visitors(except)); }

  // Tell every tab the count, but only when it changed; `only` (a new tab) is told either way.
  broadcast({ except, before, only } = {}) {
    const n = this.count(except);
    const msg = JSON.stringify({ online: n });
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except || (n === before && ws !== only)) continue;
      try { ws.send(msg); } catch { /* closing */ }
    }
  }

  // Site-wide limit on reports, so a stuck button or a flood can't fill the issue list.
  // Keeps only the times of recent reports (nothing about who sent them).
  async allowReport() {
    const now = Date.now();
    const times = ((await this.ctx.storage.get('reportTimes')) || []).filter(t => now - t < 86400e3);
    const lastHour = times.filter(t => now - t < 3600e3).length;
    if (lastHour >= 40 || times.length >= 200) return false;
    times.push(now);
    await this.ctx.storage.put('reportTimes', times);
    return true;
  }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === '/dev/online' || path === '/dev/picture') return this.devOnline(request, path);
    if (path.startsWith('/dev/')) {
      const [status, body] = await new DevAuth(this.ctx.storage, this.env).handle(request);
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    }
    if (path === '/report-allow') return new Response(JSON.stringify({ ok: await this.allowReport() }));
    if (request.headers.get('Upgrade') !== 'websocket') return json({ online: this.count() }, request.headers.get('Origin'));
    const before = this.count();
    this.dropDead();
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment(visitorFrom(request));
    this.broadcast({ before, only: pair[1] });
    if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(Date.now() + STALE_MS);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  // The dev page's Online tab: who is connected right now (signed-in sessions only).
  async devOnline(request, path) {
    const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    if (request.method !== 'POST') return reply(405, { ok: false, error: 'POST' });
    const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!(await new DevAuth(this.ctx.storage, this.env).verify(token))) return reply(401, { ok: false, error: 'signed-out' });
    if (path === '/dev/picture') {
      const id = String((await request.json().catch(() => ({})))?.id || '');
      const holder = PIC_ID.test(id) && accountStub(this.env, `pic:${id}`);
      const owner = holder && await holder.pictureOwner();
      if (!owner) return reply(404, { ok: false, error: 'no such picture' });
      await accountStub(this.env, owner).dropPicture(id);
      await holder.wipe();
      return reply(200, { ok: true });
    }
    const me = await request.json().catch(() => null);   // the asking browser's own IDs (presenceIds in js/presence.js)
    const before = this.count();
    this.dropDead();
    this.broadcast({ before });
    return reply(200, { ok: true, ...summarize(this.visitors(), Date.now(), { id: String(me?.d || ''), acct: String(me?.a || '') }) });
  }

  async webSocketMessage(ws, message) {
    if (message === 'count') ws.send(JSON.stringify({ online: this.count() }));
  }

  // A tab left: the count before counts it whether or not getWebSockets() still lists it.
  left(ws) {
    const mine = this.info(ws);
    if (mine?.gone) return;      // already taken off the count
    this.broadcast({ except: ws, before: countPeople([...this.visitors(ws), mine]) });
  }

  async webSocketClose(ws) { this.left(ws); }
  async webSocketError(ws) { this.left(ws); }
}

// Accounts (accounts.js): these two classes only connect it to Cloudflare's storage and sockets.
const accountStub = (env, uid) => env.ACCOUNTS.get(env.ACCOUNTS.idFromName(uid));
const directoryStub = env => env.DIRECTORY.get(env.DIRECTORY.idFromName('all'));
const reply = ([status, body]) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
async function readBody(request) {
  const text = await request.text();
  if (text.length > ACCOUNT.maxBody) return null;
  try { const b = JSON.parse(text); return b && typeof b === 'object' ? b : null; } catch { return null; }
}

export class AccountDirectory extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.dir = new Directory({ storage: ctx.storage, env, account: uid => accountStub(env, uid) });
  }
  claim(name, uid) { return this.dir.claim(name, uid); }
  release(name, uid) { return this.dir.release(name, uid); }
  async fetch(request) {
    const body = await readBody(request);
    if (!body) return reply([400, { ok: false, error: 'bad-json' }]);
    return reply(await this.dir.handle(new URL(request.url).pathname, body, {
      ip: request.headers.get('cf-connecting-ip') || '', ua: request.headers.get('user-agent') || '',
    }));
  }
}

export class AccountData extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    const info = ws => { try { return ws.deserializeAttachment() || {}; } catch { return {}; } };
    this.acct = new Account({
      storage: ctx.storage, env, directory: () => directoryStub(env), account: id => accountStub(env, id),
      sockets: {
        send: (message, exceptTab) => {
          const text = JSON.stringify(message);
          for (const ws of ctx.getWebSockets()) {
            const a = info(ws);
            if (a.session && a.tab !== exceptTab) try { ws.send(text); } catch { /* closing */ }
          }
        },
        close: session => {
          for (const ws of ctx.getWebSockets()) if (session === null || info(ws).session === session) try { ws.close(4001, 'signed out'); } catch { /* closing */ }
        },
      },
    });
  }
  // called by the directory once it has found the account
  create(info, device) { return this.acct.create(info, device); }
  signIn(password, device) { return this.acct.signIn(password, device); }
  recover(code, password, device) { return this.acct.recover(code, password, device); }
  openSession(device, picture) { return this.acct.openSession(device, picture); }
  wipe() { return this.acct.wipe(); }
  keepPicture(owner, type, bytes) { return this.acct.keepPicture(owner, type, bytes); }
  dropPicture(id) { return this.acct.dropPicture(id); }
  whoIs(token) { return this.acct.whoIs(token); }
  async pictureOwner() { return (await this.acct.picture())?.owner || ''; }

  async fetch(request) {
    if (request.headers.get('Upgrade') === 'websocket') {
      if (!(await this.ctx.storage.get('acct'))) return reply([404, { ok: false, error: 'not-found' }]);
      if (this.ctx.getWebSockets().length >= ACCOUNT.maxSockets) return reply([429, { ok: false, error: 'busy' }]);
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    if (request.method === 'GET') {
      const pic = await this.acct.picture();
      return pic ? new Response(pic.bytes, { headers: pictureHeaders(pic.type) }) : new Response('no such picture\n', { status: 404 });
    }
    const body = await readBody(request);
    if (!body) return reply([400, { ok: false, error: 'bad-json' }]);
    return reply(await this.acct.handle(new URL(request.url).pathname, body));
  }
  // A socket hears nothing until it has sent its token.
  async webSocketMessage(ws, message) {
    let m = null;
    try { m = typeof message === 'string' && message.length < 500 ? JSON.parse(message) : null; } catch { /* not JSON */ }
    const session = m && await this.acct.verify(m.token);
    if (!session) { ws.close(4001, 'signed out'); return; }
    ws.serializeAttachment({ session, tab: String(m.tab || '').slice(0, 40) });
    ws.send(JSON.stringify({ seq: (await this.acct.index()).seq }));
  }
  async webSocketClose() { /* nothing to tidy */ }
  async webSocketError() { /* nothing to tidy */ }
}

async function handleAccounts(request, env, origin, url) {
  const cors = { ...corsHeaders(origin), 'access-control-allow-methods': 'GET, POST, OPTIONS', 'cache-control': 'no-store' };
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const what = url.pathname.slice('/account/'.length);
  const uid = url.searchParams.get('u') || '';
  const send = res => new Response(res.body, { status: res.status, headers: { 'content-type': 'application/json', ...cors } });
  if (what === 'config') return send(reply([200, { ok: true, google: env.GOOGLE_CLIENT_ID || '' }]));
  if (what.startsWith('pic/')) {
    const id = what.slice(4);
    if (request.method !== 'GET' || !PIC_ID.test(id)) return new Response('no such picture\n', { status: 404 });
    return accountStub(env, `pic:${id}`).fetch(request);
  }
  if (what === 'live') {
    if (request.headers.get('Upgrade') !== 'websocket' || !/^[\w-]{22}$/.test(uid)) return send(reply([400, { ok: false, error: 'bad-request' }]));
    return accountStub(env, uid).fetch(request);
  }
  if (request.method !== 'POST') return send(reply([405, { ok: false, error: 'POST' }]));
  if (Number(request.headers.get('content-length')) > ACCOUNT.maxBody) return send(reply([413, { ok: false, error: 'too-long' }]));
  if (/^(signup|signin|google|recover)$/.test(what)) return send(await directoryStub(env).fetch(request));
  if (!/^(sync|me|password|recovery|link|signout|delete|picture)$/.test(what) || !/^[\w-]{22}$/.test(uid)) return send(reply([404, { ok: false, error: 'not-found' }]));
  return send(await accountStub(env, uid).fetch(request));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const dev = /^\/dev\/(login|check|password|logout|online|picture)$/.test(url.pathname);
    const account = url.pathname.startsWith('/account/');
    if (url.pathname !== '/online' && url.pathname !== '/report' && !dev && !account) return new Response('pts presence\n', { status: 404 });
    const origin = request.headers.get('Origin') || '';
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    // (local testing from http://localhost is always allowed)
    if (allowed.length && origin && !allowed.includes(origin) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      return new Response('origin not allowed\n', { status: 403 });
    }
    if (account) return handleAccounts(request, env, origin, url);
    const site = env.PRESENCE.get(env.PRESENCE.idFromName('site'));
    if (dev) {
      const cors = { ...corsHeaders(origin), 'access-control-allow-headers': 'content-type, authorization' };
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      const res = await site.fetch(request);
      return new Response(res.body, { status: res.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors } });
    }
    if (url.pathname === '/report') {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });
      return handleReport(request, env, origin, async () => (await (await site.fetch('https://do/report-allow')).json()).ok,
        a => (/^[\w-]{22}$/.test(a?.uid) ? accountStub(env, a.uid).whoIs(a.token) : ''));
    }
    return site.fetch(request.headers.get('Upgrade') === 'websocket' ? tagRequest(request) : request);
  },
};
