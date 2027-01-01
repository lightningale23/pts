// Accounts: the same stats, saved questions and settings on every device someone signs in on.
// Two kinds of Durable Object:
//   Directory (one)        username or Google account → account ID; signing up, in, and recovering
//   Account (one each)     one person's password hash, signed-in devices and synced data
// What the site calls (all POST with a JSON body sent as text/plain, so browsers skip the CORS preflight):
//   GET  /account/config                    → {google: <client ID or ''>}
//   POST /account/signup    {username, password, device}            → {token, me, recovery}
//   POST /account/signin    {username, password, device}            → {token, me}
//   POST /account/google    {idToken, nonce}                        → {token, me} | error 'no-account', and then
//                           {idToken, nonce, create: true, username, picture: false to go without Google's}
//   POST /account/recover   {username, code, password, device}      → {token, me, recovery}
// and, for a signed-in device (?u=<account ID> says which object; the token is in the body):
//   POST /account/sync      {since, tab, items: [[key, t, value|null]]} → {seq, items, refused}
//   POST /account/me | password | recovery | link | signout | delete
//   POST /account/picture   {data: base64 JPEG or GIF} or {remove: true}  → {me}   (pictures.js)
//   GET  /account/pic/<ID>  the picture itself, for anyone who has its random ID
//   wss  /account/live?u=…  first message {token, tab}; then {seq, prev, items} after every change
// Kept: the username, a salted password hash, the Google account's ID and email if it's connected, each
// device's browser name, the profile picture, and the synced data. No IP addresses are stored.
import { describeUA } from './visitors.js';
import { PICTURES, readPicture, googlePicture } from './pictures.js';

const enc = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const randomB64u = n => b64u(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async s => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const same = (a, b) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

export const LIMITS = {
  minPassword: 8, maxPassword: 200,
  failWindowMs: 15 * 60e3,
  maxFails: 20,              // wrong passwords for one account in the window
  maxIpFails: 40,            // ...and from one network (a school shares an address); memory only
  maxSignupsPerDay: 400,     // site-wide
  sessionDays: 180,          // a device not used for this long is signed out
  maxSessions: 30,
  maxSockets: 40,
  rounds: 6,                 // PBKDF2 × 100,000 each (the most Workers allow in one call)
  maxStats: 12000,           // results kept per account (each device keeps its newest 8,000)
  maxTotal: 15e6,            // characters of synced data per account
  maxBucket: 1e6,            // ...and per stored row (a row holds 2 MB)
  maxItems: 2000,            // changes in one request
  maxBody: 4e6,
};

// ── Passwords and names ─────────────────────────────────────────────────
async function stretch(password, salt, rounds) {
  let bits = enc.encode(password);
  for (let i = 0; i < rounds; i++) {
    const key = await crypto.subtle.importKey('raw', bits, 'PBKDF2', false, ['deriveBits']);
    bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256));
  }
  return b64u(bits);
}
async function hashPassword(password) {
  const salt = randomB64u(16);
  return { salt, rounds: LIMITS.rounds, hash: await stretch(password, fromB64u(salt), LIMITS.rounds) };
}
const passwordMatches = async (given, pw) => same(await stretch(given, fromB64u(pw.salt), pw.rounds), pw.hash);

export const cleanUsername = s => (typeof s === 'string' && /^[A-Za-z0-9](?:[A-Za-z0-9_.-]{1,22})[A-Za-z0-9]$/.test(s.trim()) ? s.trim() : null);
export function passwordProblem(password, username = '') {
  if (typeof password !== 'string' || password.length < LIMITS.minPassword) return 'short-password';
  if (password.length > LIMITS.maxPassword) return 'long-password';
  const p = password.toLowerCase();
  if (p === String(username).toLowerCase() || /^(.)\1+$/.test(p) || /^(password\d*|12345678\d*|qwertyui(op)?|iloveyou|sciencebowl)$/.test(p)) return 'weak-password';
  return null;
}

// Recovery code: 16 characters without look-alikes (80 bits), typed back in any case or spacing.
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789AB';   // 32 long; A and B twice costs next to nothing
const newCode = () => [...crypto.getRandomValues(new Uint8Array(16))].map(n => CODE_CHARS[n % 32]).join('').replace(/(.{4})(?=.)/g, '$1-');
const codeHash = code => sha256(`pts-recovery|${String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '')}`);

// ── Google ──────────────────────────────────────────────────────────────
// The site gets a signed ID token from Google; this checks it was made by Google, for this site, for this try.
let keyCache = { at: 0, keys: [] };
export async function googleKeys(fresh = false) {
  if (fresh || Date.now() - keyCache.at > 3600e3 || !keyCache.keys.length) {
    const r = await fetch('https://www.googleapis.com/oauth2/v3/certs');
    if (!r.ok) throw new Error(`Google keys: HTTP ${r.status}`);
    keyCache = { at: Date.now(), keys: (await r.json()).keys || [] };
  }
  return keyCache.keys;
}
export async function verifyGoogle({ idToken, nonce, clientId, now = Date.now(), getKeys = googleKeys }) {
  try {
    if (!clientId || typeof idToken !== 'string' || idToken.length > 6000 || typeof nonce !== 'string' || nonce.length < 16) return null;
    const [h, p, s] = idToken.split('.');
    const text = x => new TextDecoder().decode(fromB64u(x));
    const head = JSON.parse(text(h)), c = JSON.parse(text(p));
    if (head.alg !== 'RS256') return null;
    const jwk = (await getKeys()).find(k => k.kid === head.kid) || (await getKeys(true)).find(k => k.kid === head.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, fromB64u(s), enc.encode(`${h}.${p}`)))) return null;
    if (c.aud !== clientId || !['accounts.google.com', 'https://accounts.google.com'].includes(c.iss)) return null;
    if (!(c.exp * 1000 > now) || c.nonce !== nonce || !c.sub) return null;
    return { sub: String(c.sub), email: String(c.email || '').slice(0, 200), picture: typeof c.picture === 'string' ? c.picture : '' };
  } catch { return null; }
}

const ok = body => [200, { ok: true, ...body }];
const no = (status, error, more) => [status, { ok: false, error, ...more }];
export const deviceName = ua => describeUA(ua).slice(0, 60) || 'Unknown device';

// ── The directory ───────────────────────────────────────────────────────
export class Directory {
  // account(uid) → that Account (a Durable Object stub, or an Account in tests); account(`pic:${id}`) holds a picture
  constructor({ storage, env = {}, account, now = () => Date.now(), getKeys = googleKeys }) {
    Object.assign(this, { storage, env, account, now, getKeys });
    this.ipFails = new Map();
  }

  // name: "u:<username, lower case>" or "g:<Google ID>". Only the first to ask gets it.
  async claim(name, uid) {
    const cur = await this.storage.get(name);
    if (cur) return cur === uid;
    await this.storage.put(name, uid);
    return true;
  }
  async release(name, uid) { if (await this.storage.get(name) === uid) await this.storage.delete(name); }

  recentFails(ip) {
    const t = this.now(), list = (this.ipFails.get(ip) || []).filter(x => t - x < LIMITS.failWindowMs);
    if (list.length) this.ipFails.set(ip, list); else this.ipFails.delete(ip);
    return list;
  }
  noteFail(ip) {
    if (this.ipFails.size > 5000) this.ipFails.clear();
    this.ipFails.set(ip, [...this.recentFails(ip), this.now()]);
  }
  async allowSignup() {
    const t = this.now(), times = ((await this.storage.get('signups')) || []).filter(x => t - x < 86400e3);
    if (times.length >= LIMITS.maxSignupsPerDay) return false;
    await this.storage.put('signups', [...times, t]);
    return true;
  }

  // names: what signs in to it, "u:..." and with Google "g:..." too
  async newAccount(names, info, device) {
    for (const name of names) if (await this.storage.get(name)) return no(409, name[0] === 'g' ? 'google-taken' : 'taken');
    if (!(await this.allowSignup())) return no(429, 'busy');
    const uid = randomB64u(16);
    const made = await this.account(uid).create({ uid, ...info }, device);
    for (const name of names) {
      if (await this.claim(name, uid)) continue;   // else someone took it meanwhile
      for (const n of names) await this.release(n, uid);
      await this.account(uid).wipe();
      return no(409, name[0] === 'g' ? 'google-taken' : 'taken');
    }
    return ok({ ...made, created: true });
  }

  async handle(path, body, { ip = '', ua = '' } = {}) {
    const device = deviceName(ua);
    if (path === '/account/signup') {
      const username = cleanUsername(body.username);
      if (!username) return no(400, 'bad-username');
      const bad = passwordProblem(body.password, username);
      if (bad) return no(400, bad);
      return this.newAccount([`u:${username.toLowerCase()}`], { username, password: body.password }, device);
    }
    if (path === '/account/google') {
      if (!this.env.GOOGLE_CLIENT_ID) return no(503, 'no-google');
      const g = await verifyGoogle({ ...body, clientId: this.env.GOOGLE_CLIENT_ID, now: this.now(), getKeys: this.getKeys });
      if (!g) return no(401, 'google-failed');
      const uid = await this.storage.get(`g:${g.sub}`);
      if (uid) return ok(await this.account(uid).openSession(device, g.picture));
      if (!body.create) return no(404, 'no-account', { email: g.email });
      const username = cleanUsername(body.username);      // every new account picks one (owner, 2027-01-01)
      if (!username) return no(400, 'bad-username');
      return this.newAccount([`g:${g.sub}`, `u:${username.toLowerCase()}`],
        { username, google: { sub: g.sub, email: g.email }, picture: body.picture === false ? null : g.picture }, device);
    }
    if (path === '/account/signin' || path === '/account/recover') {
      if (this.recentFails(ip).length >= LIMITS.maxIpFails) return no(429, 'locked');
      const username = cleanUsername(body.username);
      const uid = username && await this.storage.get(`u:${username.toLowerCase()}`);
      const res = !uid ? no(401, 'wrong')
        : path === '/account/signin' ? await this.account(uid).signIn(body.password, device)
        : await this.account(uid).recover(body.code, body.password, device);
      if (res[0] === 401) this.noteFail(ip);
      return res;
    }
    return no(404, 'not-found');
  }
}

// ── One account ─────────────────────────────────────────────────────────
// Synced data is a set of entries, key → value, each with the time it was changed (the newest change wins):
//   s:<rid>   one result (stats)            k:<storage key>      one setting of the site
//   b:<qid>   one saved question, or null   k:stats.cleared      results up to this time were reset
// They're stored many to a row (a day's results, 1/16 of the saved questions, all the settings), since the
// free plan counts rows written. Every push gets the next `seq`; each entry remembers the push it came in, so a
// device asks for what changed since the last seq it saw.
const dayOf = ts => new Date(ts).toISOString().slice(0, 10);
const shard = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return (h % 16).toString(16); };
const CLEARED = 'k:stats.cleared';
export function bucketFor(key, value, now = Date.now()) {
  if (typeof key !== 'string' || !/^[sbk]:[\w.:-]{1,80}$/.test(key)) return null;
  if (key[0] === 'k') return 'k';
  if (key[0] === 'b') return `b:${shard(key)}`;
  const ts = value && typeof value === 'object' && value.ts;
  return Number.isFinite(ts) && ts > 1.5e12 && ts < now + 2 * 86400e3 ? `s:${dayOf(ts)}` : null;
}
const MAX_VALUE = { s: 4000, b: 20000, k: 300000 };

export class Account {
  // directory() → the Directory; sockets: {send(message, exceptTab), close(sessionHash | null = all, exceptHash)}
  constructor({ storage, env = {}, directory, account, sockets = { send() {}, close() {} }, now = () => Date.now(), getKeys = googleKeys, getPicture = googlePicture }) {
    Object.assign(this, { storage, env, directory, account, sockets, now, getKeys, getPicture });
  }

  // ── signing in ──
  // picture: the Google picture's address, or null = they said no to it
  async create({ uid, username = '', password = '', google = null, picture = '' }, device) {
    const acct = { uid, username, google, created: this.now() };
    if (picture === null) acct.pic = '';
    let recovery;
    if (password) { acct.pw = await hashPassword(password); recovery = newCode(); acct.rec = await codeHash(recovery); }
    await this.storage.put('acct', acct);
    return { ...(await this.openSession(device, picture)), ...(recovery ? { recovery } : {}) };
  }
  async openSession(device, picture = '') {
    const googlePic = await this.firstPicture(picture);
    const acct = await this.storage.get('acct');
    const secret = randomB64u(24), hash = await sha256(secret), t = this.now();
    const live = Object.entries(await this.sessions()).sort((a, b) => b[1].seen - a[1].seen).slice(0, LIMITS.maxSessions - 1);
    await this.storage.put('sessions', { ...Object.fromEntries(live), [hash]: { at: t, seen: t, device } });
    return { token: `${acct.uid}.${secret}`, me: await this.me(acct, hash), ...(googlePic ? { googlePic } : {}) };
  }
  async sessions() {
    const all = (await this.storage.get('sessions')) || {}, t = this.now();
    return Object.fromEntries(Object.entries(all).filter(([, s]) => t - s.seen < LIMITS.sessionDays * 86400e3));
  }
  async me(acct, hash) {
    const idx = await this.index();
    const devices = Object.entries(await this.sessions()).sort((a, b) => b[1].seen - a[1].seen)
      .map(([h, s]) => ({ id: h.slice(0, 12), device: s.device, at: s.at, seen: s.seen, here: h === hash }));
    return { uid: acct.uid, username: acct.username, google: acct.google?.email || (acct.google ? 'Google' : ''), password: !!acct.pw, pic: acct.pic || '', created: acct.created, devices, seq: idx.seq };
  }
  // → the session's hash, or null
  async verify(token) {
    const secret = String(token || '').split('.')[1];
    if (!secret) return null;
    const hash = await sha256(secret), all = await this.sessions(), s = Object.hasOwn(all, hash) && all[hash];
    if (!s) return null;
    if (this.now() - s.seen > 86400e3) { s.seen = this.now(); await this.storage.put('sessions', all); }
    return hash;
  }

  // Runs a check that can fail (password, recovery code). The try is counted before it's checked, so a burst of
  // guesses sent at once can't slip past the limit, and taken back if it was right.
  async guarded(check) {
    const t = this.now(), fails = ((await this.storage.get('fails')) || []).filter(x => t - x < LIMITS.failWindowMs);
    if (fails.length >= LIMITS.maxFails) return no(429, 'locked');
    await this.storage.put('fails', [...fails, t]);
    if (!(await check())) return no(401, 'wrong');
    const all = (await this.storage.get('fails')) || [], i = all.indexOf(t);
    if (i >= 0) await this.storage.put('fails', all.filter((_, k) => k !== i));
    return null;
  }
  passwordOk(acct, given) {
    return this.guarded(async () => !!acct?.pw && typeof given === 'string' && given.length <= LIMITS.maxPassword && passwordMatches(given, acct.pw));
  }
  async signIn(password, device) {
    const bad = await this.passwordOk(await this.storage.get('acct'), password);
    return bad || ok(await this.openSession(device));
  }
  async recover(code, password, device) {
    const acct = await this.storage.get('acct');
    const weak = passwordProblem(password, acct?.username);
    if (weak) return no(400, weak);
    const bad = await this.guarded(async () => !!acct?.rec && same(await codeHash(code), acct.rec));
    if (bad) return bad;
    const recovery = newCode();                  // a code works once
    acct.pw = await hashPassword(password);
    acct.rec = await codeHash(recovery);
    await this.storage.put('acct', acct);
    await this.storage.delete('fails');
    await this.endSessions(() => true);
    return ok({ ...(await this.openSession(device)), recovery });
  }
  // Signs out the devices `which(hash)` picks and hangs up on them.
  async endSessions(which) {
    const all = await this.sessions(), gone = Object.keys(all).filter(which);
    for (const h of gone) delete all[h];
    await this.storage.put('sessions', all);
    for (const h of gone) this.sockets.close(h);
  }
  async wipe() {
    this.sockets.close(null);
    const pic = (await this.storage.get('acct'))?.pic;
    await this.storage.deleteAll();
    if (pic) await this.account(`pic:${pic}`).wipe();
  }

  // ── the profile picture ──
  // In the picture's own object:
  keepPicture(owner, type, bytes) { return this.storage.put('pic', { owner, type, bytes }); }
  async picture() { return (await this.storage.get('pic')) || null; }
  // In the account's: a new one (bytes), or none. Its other devices hear about it.
  async setPicture(type, bytes, tab = '') {
    const acct = await this.storage.get('acct'), old = acct.pic;
    acct.pic = bytes ? randomB64u(16) : '';
    if (bytes) await this.account(`pic:${acct.pic}`).keepPicture(acct.uid, type, bytes);
    await this.storage.put('acct', acct);
    if (old) await this.account(`pic:${old}`).wipe();
    this.sockets.send({ pic: acct.pic }, String(tab));
  }
  // The Google account's picture, until they pick their own: only for an account that never had one (acct.pic is
  // '' once a picture was removed or turned down). → true if it was added now. If Google doesn't send it, the next
  // Google sign-in tries again.
  async firstPicture(url) {
    const never = async () => (await this.storage.get('acct'))?.pic === undefined;
    if (!url || !(await never())) return false;
    const p = await this.getPicture(url);
    if (!p || p.error || !(await never())) return false;
    await this.setPicture(p.type, p.bytes);
    return true;
  }
  // Taken down from the dev page.
  async dropPicture(id) { if ((await this.storage.get('acct'))?.pic === id) await this.setPicture(); }
  // The username of whoever holds this token ('' = signed out, or an older account with only Google).
  async whoIs(token) { return (await this.verify(token)) ? (await this.storage.get('acct')).username || '' : ''; }

  // ── what a signed-in device asks for ──
  async handle(path, body) {
    const hash = await this.verify(body.token);
    if (!hash) return no(401, 'signed-out');
    if (path === '/account/sync') return this.sync(body);
    const acct = await this.storage.get('acct');
    const mine = async more => ok({ me: await this.me(await this.storage.get('acct'), hash), ...more });
    switch (path) {
      case '/account/me': return mine();
      case '/account/signout': {
        // {device: id} one device, {others: true} all but this one, else this one
        await this.endSessions(h => (body.others ? h !== hash : body.device ? h.slice(0, 12) === body.device : h === hash));
        return body.others || body.device ? mine() : ok({});
      }
      case '/account/password': {
        // change it, or add a username and password to an account made with Google
        const username = acct.username || cleanUsername(body.username);
        if (!username) return no(400, 'bad-username');
        const weak = passwordProblem(body.next, username);
        if (weak) return no(400, weak);
        if (acct.pw) {
          const bad = await this.passwordOk(acct, body.current);
          if (bad) return bad;
        } else if (!(await this.directory().claim(`u:${username.toLowerCase()}`, acct.uid))) return no(409, 'taken');
        let recovery;
        if (!acct.rec) { recovery = newCode(); acct.rec = await codeHash(recovery); }
        acct.username = username;
        acct.pw = await hashPassword(body.next);
        await this.storage.put('acct', acct);
        await this.endSessions(h => h !== hash);
        return mine(recovery ? { recovery } : {});
      }
      case '/account/recovery': {
        const bad = await this.passwordOk(acct, body.current);
        if (bad) return bad;
        const recovery = newCode();
        acct.rec = await codeHash(recovery);
        await this.storage.put('acct', acct);
        return mine({ recovery });
      }
      case '/account/link': {
        if (!this.env.GOOGLE_CLIENT_ID) return no(503, 'no-google');
        const g = await verifyGoogle({ ...body, clientId: this.env.GOOGLE_CLIENT_ID, now: this.now(), getKeys: this.getKeys });
        if (!g) return no(401, 'google-failed');
        if (!(await this.directory().claim(`g:${g.sub}`, acct.uid))) return no(409, 'google-taken');
        if (acct.google && acct.google.sub !== g.sub) await this.directory().release(`g:${acct.google.sub}`, acct.uid);
        acct.google = { sub: g.sub, email: g.email };
        await this.storage.put('acct', acct);
        return mine(await this.firstPicture(g.picture) ? { googlePic: true } : {});
      }
      case '/account/picture': {
        if (body.remove) { await this.setPicture('', null, body.tab); return mine(); }
        const t = this.now(), times = ((await this.storage.get('picTimes')) || []).filter(x => t - x < 86400e3);
        if (times.length >= PICTURES.perDay) return no(429, 'picture-limit');
        const p = readPicture(body.data);
        if (p.error) return no(400, p.error);
        await this.storage.put('picTimes', [...times, t]);
        await this.setPicture(p.type, p.bytes, body.tab);
        return mine();
      }
      case '/account/delete': {
        if (acct.pw) {
          const bad = await this.passwordOk(acct, body.current);
          if (bad) return bad;
        }
        if (acct.username) await this.directory().release(`u:${acct.username.toLowerCase()}`, acct.uid);
        if (acct.google) await this.directory().release(`g:${acct.google.sub}`, acct.uid);
        await this.wipe();
        return ok({});
      }
      default: return no(404, 'not-found');
    }
  }

  // ── sync ──
  async index() { return (await this.storage.get('idx')) || { seq: 0, cleared: 0, b: {} }; }   // b: bucket → [seq, entries, size]

  async sync({ since = 0, items = [], tab = '' }) {
    if (!Array.isArray(items) || items.length > LIMITS.maxItems) return no(400, 'bad-items');
    const idx = await this.index(), now = this.now(), prev = idx.seq, seq = prev + 1;
    if (!Number.isFinite(since) || since > prev) since = 0;
    const loaded = new Map(), changed = new Set();
    const load = async name => {
      if (!loaded.has(name)) loaded.set(name, (idx.b[name] && await this.storage.get(`d:${name}`)) || {});
      return loaded.get(name);
    };
    const took = [], refused = [], lost = new Set();
    for (const it of items) {
      const [key, when, value] = Array.isArray(it) ? it : [];
      const name = bucketFor(key, value, now);
      const size = value == null ? 0 : JSON.stringify(value).length;
      if (!name || !Number.isFinite(when) || size > MAX_VALUE[key[0]] || (key[0] !== 'b' && value == null)) { refused.push(key); continue; }
      if (key[0] === 's' && value.ts <= idx.cleared) { refused.push(key); continue; }
      const total = Object.values(idx.b).reduce((n, b) => n + b[2], 0);
      const had = idx.b[name]?.[2] || 0;
      if (had + size > LIMITS.maxBucket || total + size > LIMITS.maxTotal) { refused.push(key); continue; }
      const t = Math.min(when, now + 60e3), bucket = await load(name), cur = Object.hasOwn(bucket, key) ? bucket[key] : null;
      if (cur && cur[1] > t) { lost.add(key); continue; }        // another device changed it later: it hears about that below
      bucket[key] = [seq, t, value ?? null];
      const old = cur?.[2] == null ? 0 : JSON.stringify(cur[2]).length;
      idx.b[name] = [seq, (idx.b[name]?.[1] || 0) + (cur ? 0 : 1), had + size - old];
      changed.add(name);
      took.push([key, t, value ?? null]);
      if (key === CLEARED) await this.clearStats(idx, loaded, changed, +value || 0, seq);
    }
    if (changed.size) {
      await this.pruneStats(idx, changed);
      idx.seq = seq;
      for (const name of changed) await this.storage.put(`d:${name}`, loaded.get(name));
      await this.storage.put('idx', idx);
      const message = { seq, prev, items: took };
      this.sockets.send(JSON.stringify(message).length < 60000 ? message : { seq }, String(tab));
    }
    // Everything newer than the device has seen, except what it just sent.
    const mine = new Set(took.map(x => x[0])), out = [];
    for (const [name, [s]] of Object.entries(idx.b)) {
      if (s <= since && !lost.size) continue;
      for (const [key, [es, t, v]] of Object.entries(await load(name))) {
        if ((es > since && !mine.has(key)) || lost.has(key)) out.push([key, t, v]);
      }
    }
    return ok({ seq: idx.seq, items: out, refused });
  }

  // Stats were reset: drop every result up to that time.
  async clearStats(idx, loaded, changed, upTo, seq) {
    if (upTo <= idx.cleared) return;
    idx.cleared = Math.min(upTo, this.now() + 60e3);
    for (const name of Object.keys(idx.b).filter(n => n.startsWith('s:'))) {
      const day = name.slice(2), last = dayOf(idx.cleared);
      if (day > last) continue;
      const bucket = loaded.get(name) || (await this.storage.get(`d:${name}`)) || {};
      const keep = Object.fromEntries(Object.entries(bucket).filter(([, e]) => e[2].ts > idx.cleared));
      const n = Object.keys(keep).length;
      if (n) { loaded.set(name, keep); idx.b[name] = [seq, n, JSON.stringify(keep).length]; changed.add(name); }
      else { loaded.delete(name); changed.delete(name); delete idx.b[name]; await this.storage.delete(`d:${name}`); }
    }
  }
  // Too many results: the oldest days go.
  async pruneStats(idx, changed) {
    const days = Object.keys(idx.b).filter(n => n.startsWith('s:')).sort();
    let n = days.reduce((a, d) => a + idx.b[d][1], 0);
    while (n > LIMITS.maxStats && days.length > 1) {
      const d = days.shift();
      n -= idx.b[d][1];
      delete idx.b[d];
      changed.delete(d);
      await this.storage.delete(`d:${d}`);
    }
  }
}
