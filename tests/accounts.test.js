// Accounts on the Worker (worker/presence/src/accounts.js): signing in, Google, recovery, and syncing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, verifyGoogle, bucketFor, cleanUsername, passwordProblem } from '../worker/presence/src/accounts.js';

import { server } from './account-server.js';

LIMITS.rounds = 1;   // quicker

const stat = (rid, ts, more) => [`s:${rid}`, ts, { rid, ts, qid: 'q1', result: 'correct', ...more }];

test('sign up, sign in on another device (any capitals), wrong password, taken name', async () => {
  const s = server();
  const [st, a] = await s.open('signup', { username: 'Ada_L', password: 'analytical engine' });
  assert.equal(st, 200);
  assert.match(a.recovery, /^(\w{4}-){3}\w{4}$/);
  const [, b] = await s.open('signin', { username: 'ada_l', password: 'analytical engine' });
  assert.equal(b.me.username, 'Ada_L');
  assert.equal(b.me.devices.length, 2);
  assert.notEqual(a.token, b.token);
  assert.deepEqual((await s.open('signin', { username: 'ada_l', password: 'nope nope' })), [401, { ok: false, error: 'wrong' }]);
  assert.deepEqual((await s.open('signin', { username: 'nobody', password: 'nope nope' })), [401, { ok: false, error: 'wrong' }]);
  assert.equal((await s.open('signup', { username: 'ADA_L', password: 'something else' }))[1].error, 'taken');
  // nothing readable is stored
  const kept = JSON.stringify([...s.objects.values()].map(o => [...o.storage.m]));
  assert.ok(!kept.includes('analytical engine') && !kept.includes(a.recovery) && !kept.includes(a.token.split('.')[1]));
});

test('usernames and passwords that are turned down', () => {
  for (const u of ['ab', 'a b', '_abc', 'x'.repeat(25), '<b>hi</b>', '', null]) assert.equal(cleanUsername(u), null, String(u));
  assert.equal(cleanUsername(' toby.w-1 '), 'toby.w-1');
  assert.equal(passwordProblem('short'), 'short-password');
  assert.equal(passwordProblem('password1'), 'weak-password');
  assert.equal(passwordProblem('scienceguy', 'ScienceGuy'), 'weak-password');
  assert.equal(passwordProblem('quartz vein 9'), null);
});

test('guessing is limited', async () => {
  let t = 1.8e12;
  const s = server({ now: () => t });
  await s.open('signup', { username: 'target', password: 'right password' });
  for (let i = 0; i < LIMITS.maxFails; i++) assert.equal((await s.open('signin', { username: 'target', password: `guess ${i} xx` }, { ip: `2.2.2.${i}` }))[0], 401);
  assert.equal((await s.open('signin', { username: 'target', password: 'right password' }, { ip: '9.9.9.9' }))[1].error, 'locked');
  t += LIMITS.failWindowMs + 1;
  assert.equal((await s.open('signin', { username: 'target', password: 'right password' }))[0], 200);
});

test('the recovery code works once, changes the password and signs every device out', async () => {
  const s = server();
  const [, a] = await s.open('signup', { username: 'forgetful', password: 'first password' });
  assert.equal((await s.open('recover', { username: 'forgetful', code: 'AAAA-AAAA-AAAA-AAAA', password: 'second password' }))[0], 401);
  const [st, b] = await s.open('recover', { username: 'forgetful', code: a.recovery.toLowerCase().replace(/-/g, ' '), password: 'second password' });
  assert.equal(st, 200);
  assert.notEqual(b.recovery, a.recovery);
  assert.equal((await s.mine(a.token, 'me'))[0], 401);
  assert.equal((await s.mine(b.token, 'me'))[0], 200);
  assert.equal((await s.open('recover', { username: 'forgetful', code: a.recovery, password: 'third password' }))[0], 401);
  assert.equal((await s.open('signin', { username: 'forgetful', password: 'second password' }))[0], 200);
});

test('signing out a device, changing the password, deleting the account', async () => {
  const s = server();
  const [, a] = await s.open('signup', { username: 'many', password: 'password one!' });
  const [, b] = await s.open('signin', { username: 'many', password: 'password one!' });
  const [, c] = await s.open('signin', { username: 'many', password: 'password one!' });
  const other = (await s.mine(a.token, 'me'))[1].me.devices.filter(d => !d.here);
  await s.mine(a.token, 'signout', { device: other[0].id });
  assert.equal([(await s.mine(b.token, 'me'))[0], (await s.mine(c.token, 'me'))[0]].filter(x => x === 401).length, 1);
  assert.equal((await s.mine(a.token, 'password', { current: 'wrong one!!', next: 'password two!' }))[1].error, 'wrong');
  assert.equal((await s.mine(a.token, 'password', { current: 'password one!', next: 'password two!' }))[1].me.devices.length, 1);
  assert.equal((await s.mine(a.token, 'delete', { current: 'password one!' }))[0], 401);
  assert.equal((await s.mine(a.token, 'delete', { current: 'password two!' }))[0], 200);
  assert.equal((await s.mine(a.token, 'me'))[0], 401);
  assert.equal(s.account(a.me.uid).storage.m.size, 0);
  assert.equal((await s.open('signup', { username: 'many', password: 'someone new' }))[0], 200);   // the name is free again
});

// ── Google ──
const b64 = x => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
async function google() {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' };
  const sign = async (claims, head = { alg: 'RS256', kid: 'k1' }) => {
    const body = `${b64(head)}.${b64({ iss: 'https://accounts.google.com', aud: 'client-1', sub: '42', email: 'a@gmail.com', nonce: 'n'.repeat(20), exp: Date.now() / 1000 + 3600, ...claims })}`;
    return `${body}.${Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, Buffer.from(body))).toString('base64url')}`;
  };
  return { sign, getKeys: async () => [jwk] };
}

test('a Google token counts only if Google signed it, for this site, for this try, and it is still good', async () => {
  const g = await google(), other = await google();
  const check = (idToken, more) => verifyGoogle({ idToken, nonce: 'n'.repeat(20), clientId: 'client-1', getKeys: g.getKeys, ...more });
  assert.deepEqual(await check(await g.sign({})), { sub: '42', email: 'a@gmail.com', picture: '' });
  assert.equal(await check(await other.sign({})), null);
  assert.equal(await check(await g.sign({ aud: 'client-2' })), null);
  assert.equal(await check(await g.sign({ iss: 'https://evil.example' })), null);
  assert.equal(await check(await g.sign({ exp: Date.now() / 1000 - 10 })), null);
  assert.equal(await check(await g.sign({ nonce: 'm'.repeat(20) })), null);
  assert.equal(await check(await g.sign({}, { alg: 'none', kid: 'k1' })), null);
  assert.equal(await check(await g.sign({}), { clientId: '' }), null);
  assert.equal(await check('a.b.c'), null);
});

test('Google: asks before making an account, connects to a username account, and adds a password', async () => {
  const g = await google(), s = server({ env: { GOOGLE_CLIENT_ID: 'client-1' }, getKeys: g.getKeys });
  const body = async claims => ({ idToken: await g.sign(claims), nonce: 'n'.repeat(20) });
  assert.deepEqual((await s.open('google', await body({})))[1], { ok: false, error: 'no-account', email: 'a@gmail.com' });
  assert.equal((await s.open('google', { ...(await body({})), create: true }))[1].error, 'bad-username');
  await s.open('signup', { username: 'Taken', password: 'another one 1' });
  assert.equal((await s.open('google', { ...(await body({})), create: true, username: 'taken' }))[1].error, 'taken');
  const [, a] = await s.open('google', { ...(await body({})), create: true, username: 'chromebook' });
  assert.equal(a.me.google, 'a@gmail.com');
  assert.equal(a.me.username, 'chromebook');
  assert.equal(a.me.password, false);
  assert.equal((await s.open('signup', { username: 'Chromebook', password: 'another one 1' }))[1].error, 'taken');
  assert.equal((await s.open('signin', { username: 'chromebook', password: 'undefined' }))[1].error, 'wrong');
  assert.equal((await s.open('google', { ...(await body({})), create: true, username: 'again' }))[1].me.username, 'chromebook');
  assert.equal((await s.open('google', await body({})))[1].me.uid, a.me.uid);
  const added = (await s.mine(a.token, 'password', { next: 'for school 1' }))[1];
  assert.ok(added.recovery);
  assert.equal((await s.open('signin', { username: 'chromebook', password: 'for school 1' }))[1].me.uid, a.me.uid);
  const [, u] = await s.open('signup', { username: 'second', password: 'another one 2' });
  assert.equal((await s.mine(u.token, 'link', await body({})))[1].error, 'google-taken');
  assert.equal((await s.mine(u.token, 'link', await body({ sub: '43', email: 'b@gmail.com' })))[1].me.google, 'b@gmail.com');
  assert.equal((await s.open('google', await body({ sub: '43' })))[1].me.uid, u.me.uid);
});

test('two sign-ups at once for one username: one gets it, and nothing of the other is left', async () => {
  const g = await google(), s = server({ env: { GOOGLE_CLIENT_ID: 'client-1' }, getKeys: g.getKeys });
  const join = async sub => (await s.open('google', { idToken: await g.sign({ sub }), nonce: 'n'.repeat(20), create: true, username: 'same' }))[1];
  const both = await Promise.all([join('1'), join('2')]), lost = both.findIndex(r => !r.ok);
  assert.equal(both[lost].error, 'taken');
  assert.equal(both[1 - lost].me.username, 'same');
  const idToken = await g.sign({ sub: String(lost + 1) });
  assert.equal((await s.open('google', { idToken, nonce: 'n'.repeat(20), create: true, username: 'other' }))[1].me.username, 'other');
});

test('the Google picture is used until they have picked, removed or turned one down', async () => {
  const g = await google(), asked = [];
  let sends = true;
  const jpg = { type: 'image/jpeg', bytes: new Uint8Array([1, 2, 3]) };
  const s = server({ env: { GOOGLE_CLIENT_ID: 'client-1' }, getKeys: g.getKeys, getPicture: async u => { asked.push(u); return sends ? jpg : null; } });
  const go = async (sub, more = {}) => (await s.open('google', { idToken: await g.sign({ sub, picture: `https://pic/${sub}` }), nonce: 'n'.repeat(20), ...more }))[1];
  const a = await go('1', { create: true, username: 'one1' });
  assert.ok(a.googlePic && a.me.pic);
  assert.deepEqual(asked, ['https://pic/1']);
  assert.equal((await s.account(`pic:${a.me.pic}`).picture()).type, 'image/jpeg');
  assert.equal((await go('1')).me.pic, a.me.pic);
  await s.mine(a.token, 'picture', { remove: true });
  assert.equal((await go('1')).me.pic, '');
  assert.equal((await go('2', { create: true, username: 'two2', picture: false })).me.pic, '');
  assert.equal((await go('2')).me.pic, '');
  sends = false;                                   // Google didn't send it: the next sign-in tries again
  assert.equal((await go('3', { create: true, username: 'three3' })).me.pic, '');
  sends = true;
  assert.ok((await go('3')).googlePic);
  const [, u] = await s.open('signup', { username: 'four4', password: 'another one 2' });
  const link = (await s.mine(u.token, 'link', { idToken: await g.sign({ sub: '4', picture: 'https://pic/4' }), nonce: 'n'.repeat(20) }))[1];
  assert.ok(link.googlePic && link.me.pic);
});

test('without a client ID, Google sign-in is off', async () => {
  assert.equal((await server().open('google', { idToken: 'x', nonce: 'y' }))[1].error, 'no-google');
});

// ── Sync ──
async function two() {
  const s = server();
  const [, a] = await s.open('signup', { username: 'sync', password: 'both devices' });
  const [, b] = await s.open('signin', { username: 'sync', password: 'both devices' });
  const push = (d, since, items = []) => s.mine(d.token, 'sync', { since, items, tab: d.token.slice(-5) }).then(r => r[1]);
  return { s, a, b, push };
}

test('what one device sends, the other gets, once; its own changes are not sent back', async () => {
  const { s, a, b, push } = await two(), t = Date.now();
  let r = await push(a, 0, [stat('r1', t), ['b:q9', t, { qid: 'q9', ts: t }], ['k:lockout.theme', t, 'dark']]);
  assert.deepEqual([r.seq, r.items, r.refused], [1, [], []]);
  r = await push(b, 0);
  assert.deepEqual(r.items.map(i => i[0]).sort(), ['b:q9', 'k:lockout.theme', 's:r1']);
  assert.deepEqual((await push(b, 1)).items, []);
  // b hears about it live too
  assert.equal(s.sent.length, 1);
  assert.deepEqual([s.sent[0][1].seq, s.sent[0][1].prev, s.sent[0][1].items.length], [1, 0, 3]);
  // taking a saved question off reaches the other device
  await push(b, 1, [['b:q9', t + 5, null]]);
  assert.deepEqual((await push(a, 1)).items, [['b:q9', t + 5, null]]);
});

test('the newest change wins, whichever device sends first', async () => {
  const { a, b, push } = await two(), t = Date.now();
  await push(a, 0, [['k:lockout.theme', t, 'dark']]);
  const r = await push(b, 1, [['k:lockout.theme', t - 1000, 'light']]);      // made earlier, sent later
  assert.deepEqual(r.items, [['k:lockout.theme', t, 'dark']]);
  await push(b, 1, [['k:lockout.theme', t + 1000, 'light']]);
  assert.deepEqual((await push(a, 1)).items.map(i => i[2]), ['light']);
});

test('resetting stats clears the older results everywhere and keeps newer ones', async () => {
  const { s, a, b, push } = await two(), t = Date.now(), day = 86400e3;
  await push(a, 0, [stat('old', t - 3 * day), stat('today', t - 1000), stat('after', t + 1000)]);
  await push(a, 1, [['k:stats.cleared', t, t]]);
  const r = await push(b, 0);
  assert.deepEqual(r.items.map(i => i[0]).sort(), ['k:stats.cleared', 's:after']);
  assert.deepEqual((await push(b, r.seq, [stat('late', t - 500)])).refused, ['s:late']);   // another device's old result
  assert.ok(![...s.account(a.me.uid).storage.m.keys()].includes(`d:s:${new Date(t - 3 * day).toISOString().slice(0, 10)}`));
});

test('bad entries are refused without stopping the good ones, and big accounts are trimmed', async () => {
  const { s, a, push } = await two(), t = Date.now();
  const r = await push(a, 0, [['x:1', t, 1], ['s:n', t, { rid: 'n' }], ['k:big', t, 'x'.repeat(4e5)], ['s:__proto__', t, { ts: t }], ['k:ok', t, 1], null]);
  assert.equal(r.refused.length, 4);
  assert.deepEqual((await push(a, 0)).items.filter(i => i[0][0] === 'k'), [['k:ok', t, 1]]);
  const was = LIMITS.maxStats;
  LIMITS.maxStats = 5;
  try {
    for (let d = 0; d < 4; d++) await push(a, 0, [0, 1, 2].map(i => stat(`d${d}${i}`, t - (9 - d) * 86400e3 + i)));
    const left = (await push(a, 0)).items.filter(i => /^s:d/.test(i[0])).map(i => i[0]);
    assert.ok(left.length <= 5 && left.every(k => k > 's:d2'), left.join());
  } finally { LIMITS.maxStats = was; }
  assert.equal((await s.mine(a.token.slice(0, -2) + 'zz', 'sync', {}))[0], 401);
});

test('a day of results shares a row; saved questions spread over 16', () => {
  const t = Date.UTC(2027, 0, 1, 12);
  assert.equal(bucketFor('s:a', { ts: t }, t), 's:2027-01-01');
  assert.equal(bucketFor('s:a', { ts: t + 9 * 86400e3 }, t), null);
  assert.match(bucketFor('b:1qy21vz', null, t), /^b:[0-9a-f]$/);
  assert.equal(bucketFor('k:pts.settings.v2', {}, t), 'k');
});
