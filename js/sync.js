// Keeps this browser's stats, saved questions and settings the same as the account's (js/account.js signs in).
// The Worker (worker/presence/src/accounts.js) holds entries, key → value, newest change wins:
//   s:<rid>  a result    b:<qid>  a saved question (null = taken off)    k:<storage key>  a setting
// Everything still lives in localStorage, so the site works the same signed out or with no internet: a change is
// noted in `dirty` (key → when), sent a moment later, and kept there until the Worker has it. What other devices
// changed comes back with each send, and right away over a WebSocket while the page is open.
import { Emitter, store, changes } from './util.js';
import { Stats } from './stats.js';
import { Bookmarks } from './bookmarks.js';

export const ACCOUNT_KEY = 'pts.account.v1';
const KEY = ACCOUNT_KEY;       // { uid, token, me, seq, dirty: {key: time} }
const LAST = 'pts.account.last';    // the account this browser's data was last part of (kept after signing out)
const CLEARED = 'k:stats.cleared';
const STATS_KEY = 'lockout.stats.v1', SAVED_KEY = 'pts.bookmarks.v1';

// Storage keys that follow the account. Not synced: how this device's voices behave (voicePace), the page's own
// state (open settings tab), caches, and the dev pages.
export const SYNCED_KEYS = [
  'pts.settings.v2', 'pts.settings.v2.osb', 'pts.roomSettings.v1', 'pts.roomSettings.v1.osb', 'pts.readerSettings.v1', 'pts.readerSettings.v1.osb',
  'lockout.name', 'lockout.theme', 'pts.comp', 'pts.dbPerPage', 'pts.export.v1', 'pts.gestures.v1', 'pts.reported.v1', 'pts.secretQuestions',
  'pts.myReports.v1', 'pts.reportName.v1', 'pts.hiddenPics.v1',
];
const LISTS = ['pts.reported.v1', 'pts.myReports.v1'];   // {id: ...}: joined, not one or the other
const isSettings = key => /^pts\.(settings|roomSettings)\./.test(key);

const PUSH_MS = 2500;               // a burst of changes goes in one request
const CHUNK = 400, CHUNK_CHARS = 400000;
const IDLE_CLOSE_MS = 5 * 60000;    // a tab left in the background hangs up

// The value an entry would have now; undefined = nothing to send.
function valueOf(key, stats) {
  const id = key.slice(2);
  if (key === CLEARED) return store.get('pts.statsCleared', 0) || undefined;
  if (key[0] === 's') return stats().get(id);
  if (key[0] === 'b') return Bookmarks.map.get(id) ?? null;
  const v = store.get(id, null);
  if (v === null) return undefined;
  if (isSettings(id)) { const { voiceURI, ...rest } = v; return rest; }   // voices differ by device, so each keeps its own
  return v;
}

export class Sync extends Emitter {
  // post(path, body, {uid, keepalive}) → {status, body} (throws when the server can't be reached); openSocket(uid) → WebSocket
  constructor({ post, openSocket = null, now = () => Date.now() }) {
    super();
    Object.assign(this, { post, openSocket, now });
    this.tab = Math.random().toString(36).slice(2);
    this.applying = false;
    this.status = 'idle';           // idle | syncing | ok | offline
    this.retry = 0;
    changes.on('key', k => { if (SYNCED_KEYS.includes(k)) this.note(`k:${k}`); });
    changes.on('stat', rid => this.note(`s:${rid}`));
    changes.on('saved', qid => this.note(`b:${qid}`));
    changes.on('cleared', t => {
      if (this.applying || !this.state) return;
      store.set('pts.statsCleared', t);
      // results waiting to be sent are gone too
      this.edit(st => { for (const k of Object.keys(st.dirty)) if (k[0] === 's') delete st.dirty[k]; });
      this.note(CLEARED);
    });
  }

  get state() { return store.get(KEY, null); }
  get signedIn() { return !!this.state?.token; }
  get pending() { return Object.keys(this.state?.dirty || {}).length; }
  // Read, change, write: other tabs share this.
  edit(fn) { const st = this.state; if (!st) return null; fn(st); store.set(KEY, st); return st; }
  setStatus(s) { this.status = s; this.emit('status', s); }

  note(key) {
    if (this.applying || !this.state) return;
    this.edit(st => { st.dirty[key] = this.now(); });
    this.soon();
  }
  soon(ms = PUSH_MS) {
    if (!this.signedIn) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.run(), ms);
  }

  // ── Signing in and out ──
  // What this browser has that an account could take in.
  localCounts() { return { stats: Stats.all().length, saved: Bookmarks.size }; }
  // True when signing in to `me` should ask what to do with what's on this device.
  mustAsk(me) {
    const { stats, saved } = this.localCounts();
    return me.seq > 0 && stats + saved > 0 && store.get(LAST, '') !== me.uid;
  }

  // keep: this device's results, saved questions and settings join the account (where the account has a
  // setting already, the account's wins); otherwise they're replaced by the account's.
  async start({ token, me }, { keep = true } = {}) {
    const old = this.state;
    const join = keep && store.get(LAST, '') !== me.uid;   // data the account has never seen
    if (!keep) this.wipeLocal();
    else this.giveIds();
    const saved = store.set(KEY, { uid: me.uid, token, me, seq: 0, dirty: old?.uid === me.uid ? old.dirty : {}, first: true, join });
    if (!saved) throw new Error('no-storage');
    store.set(LAST, me.uid);
    this.emit('account');
    await this.run();
    this.connect();
  }
  stop({ clear = false } = {}) {
    clearTimeout(this.timer);
    store.remove(KEY);
    this.hangUp();
    if (clear) { this.wipeLocal(); store.remove(LAST); }
    this.setStatus('idle');
    this.emit('account');
  }
  // The Worker no longer knows this device (signed out from another one, or unused for months). What it
  // hasn't sent stays noted for the next sign-in.
  signedOutElsewhere() {
    if (!this.signedIn) return;
    this.edit(st => { st.token = null; });
    this.hangUp();
    this.setStatus('idle');
    this.emit('account');
  }
  wipeLocal() {
    this.applying = true;
    try {
      store.remove(STATS_KEY);
      store.remove('pts.statsCleared');
      for (const k of SYNCED_KEYS) store.remove(k);
      Bookmarks.merge([...Bookmarks.map.keys()].map(k => [k, null]));
    } finally { this.applying = false; }
    this.emit('applied', { keys: SYNCED_KEYS, stats: true });
  }
  giveIds() {                       // results from before they had IDs
    const list = Stats.all();
    let n = 0;
    for (const r of list) if (!r.rid) { r.rid = `${(r.ts || 0).toString(36)}x${(n++).toString(36)}`; }
    if (n) Stats.save(list);
  }

  // ── Sending and receiving ──
  // One run at a time, also between tabs.
  run() {
    if (!this.signedIn) return Promise.resolve();
    if (this.running) { this.again = true; return this.running; }
    clearTimeout(this.timer);
    const go = () => this.pass();
    const locks = globalThis.navigator?.locks;
    this.running = (locks ? locks.request('pts-sync', go) : go())
      .then(() => { this.retry = 0; if (this.signedIn) this.setStatus('ok'); })
      .catch(err => {
        if (err?.message !== 'offline') console.warn('Sync:', err);
        this.setStatus('offline');
        this.retry = Math.min(this.retry + 1, 6);
        this.soon(5000 * 2 ** this.retry);
      })
      .finally(() => { this.running = null; if (this.again) { this.again = false; this.soon(200); } });
    return this.running;
  }

  async pass() {
    if (!this.signedIn) return;
    this.setStatus('syncing');
    for (let round = 0; round < 200; round++) {
      const st = this.state;
      if (!st?.token) return;
      // the first time, hear everything the account has before sending anything
      const { items, sent, rest } = st.first ? { items: [], sent: {}, rest: true } : this.collect(st);
      const res = await this.post('sync', { token: st.token, since: st.first ? 0 : st.seq, tab: this.tab, items }, { uid: st.uid });
      if (res.status === 401) { this.signedOutElsewhere(); return; }
      if (res.status !== 200) throw new Error(res.body?.error || `HTTP ${res.status}`);
      if (this.state?.uid !== st.uid) return;            // signed out meanwhile
      this.edit(s => { for (const [k, t] of Object.entries(sent)) if (s.dirty[k] === t) delete s.dirty[k]; });
      this.apply(res.body.items);
      if (st.first) this.noteMissing(new Map(res.body.items.map(([k, t, v]) => [k, { t, v }])));
      this.edit(s => { s.seq = res.body.seq; delete s.first; delete s.join; s.at = this.now(); });
      if (!rest) return;
    }
  }

  // The next changes to send. `sent`: the keys with the time noted, to cross off once they're in.
  collect(st) {
    let map = null;
    const stats = () => (map ||= new Map(Stats.all().map(r => [r.rid, r])));
    const items = [], sent = {};
    let chars = 0, rest = false;
    for (const [key, t] of Object.entries(st.dirty)) {
      if (items.length >= CHUNK || chars > CHUNK_CHARS) { rest = true; break; }
      const v = valueOf(key, stats);
      sent[key] = t;
      if (v === undefined) continue;
      items.push([key, t, v]);
      chars += JSON.stringify(v).length;
    }
    return { items, sent, rest };
  }

  // Entries from the account. A change made here that hasn't been sent yet wins if it's newer.
  apply(items) {
    if (!items?.length) return;
    const { dirty = {}, join = false } = this.state || {}, done = [];
    const stats = [], saved = [], keys = [], again = [];
    let cleared = 0;
    this.applying = true;
    try {
      for (const [key, t, v] of items) {
        if (dirty[key] > t) continue;
        if (key in dirty) done.push(key);
        const id = key.slice(2);
        if (key === CLEARED) { cleared = +v || 0; store.set('pts.statsCleared', cleared); }
        else if (key[0] === 's') { if (v) stats.push(v); }
        else if (key[0] === 'b') {
          // taken off on another device, but saved again here since (while signed out), or saved on a device
          // that's only now joining the account
          if (!v && (join ? Bookmarks.has(id) : Bookmarks.map.get(id)?.ts > t)) again.push(key);
          else saved.push([id, v]);
        }
        else if (SYNCED_KEYS.includes(id) && v != null) {
          const mine = store.get(id, null);
          let next = v;
          if (isSettings(id)) next = { ...v, voiceURI: mine?.voiceURI || '' };
          if (LISTS.includes(id) && mine) {                 // a list from each device: keep both
            next = { ...v, ...mine };
            if (Object.keys(next).length > Object.keys(v).length) again.push(key);
          }
          if (JSON.stringify(next) !== JSON.stringify(mine)) { store.set(id, next); keys.push(id); }
        }
      }
      if (stats.length || cleared) Stats.merge(stats, cleared);
      if (saved.length) Bookmarks.merge(saved);
    } finally { this.applying = false; }
    if (done.length) this.edit(st => { for (const k of done) delete st.dirty[k]; });
    for (const k of again) this.note(k);
    this.emit('applied', { keys, stats: stats.length > 0 || cleared > 0 });
  }

  // After the first look at the account: what this device has and the account doesn't gets sent.
  noteMissing(theirs) {
    this.edit(st => {
      const add = (key, t) => { if (!theirs.has(key) && !(key in st.dirty)) st.dirty[key] = t || this.now(); };
      for (const r of Stats.all()) add(`s:${r.rid}`, r.ts);
      for (const b of Bookmarks.map.values()) add(`b:${b.qid}`, b.ts);
      for (const k of SYNCED_KEYS) if (store.get(k, null) !== null) add(`k:${k}`);
    });
  }

  // Leaving the page: send what's waiting without waiting for the answer (browsers allow 64 KB).
  flush() {
    const st = this.state;
    if (!st?.token || st.first || !Object.keys(st.dirty).length || this.running) return;
    const { items } = this.collect(st);
    if (!items.length || JSON.stringify(items).length > 50000) return;
    // still noted here, so if it didn't get through the next visit sends it (sending twice is harmless)
    this.post('sync', { token: st.token, since: st.seq, tab: this.tab, items }, { uid: st.uid, keepalive: true }).catch(() => {});
  }

  // ── Hearing about other devices' changes right away ──
  connect() {
    if (!this.openSocket || this.ws || !this.signedIn || globalThis.document?.hidden) return;
    clearTimeout(this.wsTimer);
    const st = this.state;
    let ws;
    try { ws = this.openSocket(st.uid); } catch { return; }
    this.ws = ws;
    let keep = null;
    ws.onopen = () => {
      ws.send(JSON.stringify({ token: st.token, tab: this.tab }));
      keep = setInterval(() => { try { ws.send('ping'); } catch { /* closed */ } }, 30000);
      this.wsRetry = 0;
    };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } this.heard(m); };
    ws.onclose = e => {
      clearInterval(keep);
      if (this.ws !== ws) return;
      this.ws = null;
      if (e?.code === 4001) { this.run(); return; }      // signed out: the next send finds out for sure
      if (!this.signedIn || globalThis.document?.hidden) return;
      this.wsRetry = Math.min((this.wsRetry || 0) + 1, 6);
      this.wsTimer = setTimeout(() => this.connect(), 3000 * 2 ** this.wsRetry);
    };
  }
  heard(m) {
    if (typeof m.pic === 'string') { this.edit(st => { st.me.pic = m.pic; }); this.emit('account'); return; }   // a new profile picture
    const st = this.state;
    if (!st?.token || !(m.seq > st.seq) || st.first) return;
    if (m.items && m.prev === st.seq && !this.running) {
      this.apply(m.items);
      this.edit(s => { s.seq = m.seq; s.at = this.now(); });
    } else this.run();
  }
  hangUp() { const ws = this.ws; this.ws = null; clearTimeout(this.wsTimer); try { ws?.close(); } catch { /* ignore */ } }

  // Browser events: reconnect, catch up, flush, and follow what other tabs do.
  install() {
    let idle = null;
    addEventListener('online', () => { this.run(); this.connect(); });
    addEventListener('pagehide', () => this.flush());
    document.addEventListener('visibilitychange', () => {
      clearTimeout(idle);
      if (document.hidden) { this.flush(); idle = setTimeout(() => this.hangUp(), IDLE_CLOSE_MS); }
      else if (this.signedIn) { if (!this.ws || this.pending) this.run(); this.connect(); }
    });
    addEventListener('storage', e => {
      if (e.key === KEY) { const was = this.wasIn; this.wasIn = this.signedIn; if (was !== this.wasIn) { if (this.wasIn) this.connect(); else this.hangUp(); this.emit('account'); } }
      else if (e.key === SAVED_KEY) Bookmarks.reload();
      else if (e.key === STATS_KEY) this.emit('applied', { keys: [], stats: true });
      else if (SYNCED_KEYS.includes(e.key)) this.emit('applied', { keys: [e.key], stats: false });
    });
    this.wasIn = this.signedIn;
    this.on('account', () => { this.wasIn = this.signedIn; });
    if (this.signedIn) { this.run(); this.connect(); }
  }
}
