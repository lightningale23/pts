// js/sync.js: this browser's stats, saved questions and settings against an account on the (in-process) Worker code.
// The other device is played by plain requests.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const ls = new Map();
globalThis.localStorage = { getItem: k => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k) };
const { Sync, SYNCED_KEYS } = await import('../js/sync.js');
const { Stats } = await import('../js/stats.js');
const { Bookmarks } = await import('../js/bookmarks.js');
const { store } = await import('../js/util.js');
const { LIMITS } = await import('../worker/presence/src/accounts.js');
const { server } = await import('./account-server.js');
LIMITS.rounds = 1;

let s, online, sync = null, other;
const q = id => ({ id, question: `Question ${id}`, answer: 'X' });
beforeEach(async () => {
  sync?.stop({ clear: true });
  ls.clear();
  Bookmarks.reload();
  s = server();
  online = true;
  const post = async (what, body, { uid }) => {
    if (!online) throw new Error('offline');
    const [status, out] = await s.account(uid).handle(`/account/${what}`, JSON.parse(JSON.stringify(body)));
    return { status, body: JSON.parse(JSON.stringify(out)) };
  };
  if (!sync) { sync = new Sync({ post: (...a) => sync.to(...a) }); sync.soon = () => {}; }   // tests run it by hand
  sync.to = post;
  const [, a] = await s.open('signup', { username: 'player', password: 'a fine password' });
  other = { ...a, since: 0, async push(items = []) { const r = (await s.mine(a.token, 'sync', { since: this.since, items, tab: 'other' }))[1]; this.since = r.seq; return r.items; } };
});
const signIn = async opts => { const [, r] = await s.open('signin', { username: 'player', password: 'a fine password' }); await sync.start(r, opts); return r; };

test('the first sign-in sends what the device has; later changes follow', async () => {
  Stats.add({ qid: 'a', result: 'correct' });
  Bookmarks.add('b', q('b'));
  store.set('pts.settings.v2', { wpm: 300, voiceURI: 'Samantha' });
  await signIn();
  const got = new Map((await other.push()).map(i => [i[0], i[2]]));
  assert.deepEqual([...got.keys()].map(k => k[0]).sort(), ['b', 'k', 's']);
  assert.deepEqual(got.get('k:pts.settings.v2'), { wpm: 300 });      // the voice stays on this device
  const rid = Stats.add({ qid: 'c', result: 'neg', points: -4 });
  Stats.update(rid, { result: 'correct', points: 4 });
  Bookmarks.remove('b');
  assert.equal(sync.pending, 2);
  await sync.run();
  assert.equal(sync.pending, 0);
  const next = new Map((await other.push()).map(i => [i[0], i[2]]));
  assert.equal(next.get(`s:${rid}`).result, 'correct');
  assert.equal(next.get('b:b'), null);
});

test('data on both sides is joined: results in order, the account\'s settings win, the voice is kept', async () => {
  const t = Date.now();
  await other.push([['s:r0', t, { rid: 'r0', ts: t - 5000, qid: 'z', result: 'correct' }], ['b:s1', t, { qid: 's1', ts: t, q: q('s1') }], ['k:pts.settings.v2', t, { wpm: 500 }], ['k:pts.reported.v1', t, { x: 1 }]]);
  store.set('pts.settings.v2', { wpm: 300, voiceURI: 'Samantha' });
  store.set('pts.reported.v1', { y: 2 });
  Stats.add({ qid: 'mine', result: 'neg' });
  Bookmarks.add('s2', q('s2'));
  const r = await s.open('signin', { username: 'player', password: 'a fine password' });
  assert.equal(sync.mustAsk(r[1].me), true);
  await signIn({ keep: true });
  await sync.run();
  assert.deepEqual(Stats.all().map(x => x.qid), ['z', 'mine']);
  assert.deepEqual([...Bookmarks.ids()].sort(), ['s1', 's2']);
  assert.deepEqual(store.get('pts.settings.v2'), { wpm: 500, voiceURI: 'Samantha' });
  const got = new Map((await other.push()).map(i => [i[0], i[2]]));
  assert.deepEqual(got.get('k:pts.reported.v1'), { x: 1, y: 2 });
  assert.ok(got.has('b:s2') && !got.has('k:pts.settings.v2'));
});

test('a device joining the account keeps its saved questions, even ones taken off the account; one that was in it before doesn\'t', async () => {
  Bookmarks.add('gone', q('gone'));
  Bookmarks.add('here', q('here'));
  Bookmarks.map.get('gone').ts -= 60000;      // saved a minute ago, before the account took it off
  const t = Date.now() - 5000;
  await other.push([['b:gone', t, { qid: 'gone', ts: t, q: q('gone') }], ['b:there', t, { qid: 'there', ts: t, q: q('there') }]]);
  await other.push([['b:gone', t + 1, null]]);
  await signIn({ keep: true });
  assert.deepEqual([...Bookmarks.ids()].sort(), ['gone', 'here', 'there']);
  assert.equal(sync.pending, 0);
  assert.ok((await other.push()).some(i => i[0] === 'b:gone' && i[2]));
  sync.stop();
  await other.push([['b:gone', Date.now() + 5000, null]]);
  await signIn();
  assert.deepEqual([...Bookmarks.ids()].sort(), ['here', 'there']);
});

test('"not mine" replaces the device\'s data with the account\'s', async () => {
  const t = Date.now();
  await other.push([['s:r0', t, { rid: 'r0', ts: t, qid: 'z', result: 'correct' }]]);
  Stats.add({ qid: 'someone else', result: 'neg' });
  Bookmarks.add('s2', q('s2'));
  store.set('lockout.name', 'Someone');
  await signIn({ keep: false });
  assert.deepEqual(Stats.all().map(x => x.qid), ['z']);
  assert.equal(Bookmarks.size, 0);
  assert.equal(store.get('lockout.name', null), null);
  assert.deepEqual(await other.push(), []);
});

test('offline changes wait, and a newer one on another device wins', async () => {
  await signIn();
  online = false;
  store.set('lockout.theme', 'dark');
  Bookmarks.add('off', q('off'));
  await sync.run();
  assert.equal(sync.status, 'offline');
  assert.equal(sync.pending, 2);
  await other.push([['k:lockout.theme', Date.now() + 1000, 'light']]);
  online = true;
  await sync.run();
  assert.equal(sync.pending, 0);
  assert.equal(store.get('lockout.theme'), 'light');
  assert.ok((await other.push()).some(i => i[0] === 'b:off'));
});

test('reset stats goes to every device; live messages are applied without asking', async () => {
  Stats.add({ qid: 'a', result: 'correct' });
  await signIn();
  await other.push();
  const t = Date.now() + 5;
  await other.push([['k:stats.cleared', t, t]]);
  sync.heard(s.sent.at(-1)[1]);
  assert.deepEqual(Stats.all(), []);
  assert.equal(sync.state.seq, other.since);
  // and the other way
  await other.push([['s:n', t + 10, { rid: 'n', ts: t + 10, qid: 'n', result: 'correct' }]]);
  await sync.run();
  assert.equal(Stats.all().length, 1);
  await new Promise(r => setTimeout(r, 30));
  Stats.clear();
  await sync.run();
  assert.ok((await other.push()).some(i => i[0] === 'k:stats.cleared'));
  assert.equal([...s.objects.values()][0].storage.m.has(`d:s:${new Date(t).toISOString().slice(0, 10)}`), false);
});

test('signed out from another device: nothing is lost, and the changes go out after signing in again', async () => {
  const mine = await signIn();
  await s.mine(other.token, 'signout', { others: true });
  Bookmarks.add('kept', q('kept'));
  await sync.run();
  assert.equal(sync.signedIn, false);
  assert.equal(sync.pending, 1);
  assert.equal(sync.mustAsk({ ...mine.me, seq: 5 }), false);
  await signIn();
  assert.ok((await other.push()).some(i => i[0] === 'b:kept'));
});

test('a big first sync goes in pieces and arrives whole', async () => {
  const t = Date.now() - 1e7;
  Stats.save(Array.from({ length: 1000 }, (_, i) => ({ rid: `x${i}`, ts: t + i, qid: `q${i}`, result: 'correct' })));
  await signIn();
  assert.equal(sync.pending, 0);
  assert.equal((await other.push()).filter(i => i[0][0] === 's').length, 1000);
});

test('signing out keeps or clears this device', async () => {
  Bookmarks.add('b', q('b'));
  store.set('lockout.name', 'Me');
  await signIn();
  sync.stop();
  assert.equal(Bookmarks.size, 1);
  await signIn();
  sync.stop({ clear: true });
  assert.equal(Bookmarks.size, 0);
  assert.ok(SYNCED_KEYS.every(k => store.get(k, null) === null));
});
