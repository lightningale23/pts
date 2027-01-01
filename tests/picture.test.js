// Profile pictures: the account server's side (worker/presence/src/pictures.js) and how rooms pass them around (js/net.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS } from '../worker/presence/src/accounts.js';
import { sniff, readPicture, googlePicture, googlePictureUrl, PICTURES, PIC_ID } from '../worker/presence/src/pictures.js';
import { encodeGif } from '../js/gif.js';
import { RoomHost } from '../js/net.js';
import { GameEngine } from '../js/engine.js';
import { server } from './account-server.js';

LIMITS.rounds = 1;
const gif = (w = 4, h = 3) => encodeGif(w, h, [{ rgba: new Uint8ClampedArray(w * h * 4).fill(200), delay: 100 }]);
const jpeg = (w, h) => Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc0, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0, 0xff, 0xd9]);
const b64 = bytes => Buffer.from(bytes).toString('base64');

test('only real JPEGs and GIFs of a sensible size get in', () => {
  assert.deepEqual(sniff(gif()), { type: 'image/gif', w: 4, h: 3 });
  assert.deepEqual(sniff(jpeg(256, 300)), { type: 'image/jpeg', w: 256, h: 300 });
  for (const text of ['<svg xmlns="http://www.w3.org/2000/svg" onload="x()"/>', '<!doctype html><script>x()</script>', '\x89PNG\r\n\x1a\n and some more bytes', ''])
    assert.equal(readPicture(b64(Buffer.from(text))).error, 'bad-picture', text);
  assert.equal(readPicture('not base64!').error, 'bad-picture');
  assert.equal(readPicture(null).error, 'picture-too-big');
  assert.equal(readPicture(b64(jpeg(5000, 200))).error, 'picture-too-big');
  const huge = new Uint8Array(PICTURES.maxBytes + 1);
  huge.set(gif());
  assert.equal(readPicture(b64(huge)).error, 'picture-too-big');
});

test('a Google picture comes only from Google, as a small JPEG', async () => {
  assert.equal(googlePictureUrl('https://lh3.googleusercontent.com/a/AbC-d_1=s96-c'), 'https://lh3.googleusercontent.com/a/AbC-d_1=s256-c-rj');
  assert.equal(googlePictureUrl('https://lh3.googleusercontent.com/a/AbC'), 'https://lh3.googleusercontent.com/a/AbC=s256-c-rj');
  assert.equal(googlePictureUrl('https://lh5.googleusercontent.com/-x/AAA/s96-c/photo.jpg'), 'https://lh5.googleusercontent.com/-x/AAA/s256-c-rj/photo.jpg');
  for (const bad of ['', 'x', 'http://lh3.googleusercontent.com/a/b', 'https://evil.example/a', 'https://googleusercontent.com.evil.example/a', 'https://lh3.googleusercontent.com:8443/a'])
    assert.equal(googlePictureUrl(bad), null, bad);
  const at = 'https://lh3.googleusercontent.com/a/b=s96-c', from = (body, status = 200) => async () => new Response(body, { status });
  assert.equal((await googlePicture(at, from(jpeg(256, 256)))).type, 'image/jpeg');
  assert.equal(await googlePicture(at, from('<svg/>')), null);
  assert.equal(await googlePicture(at, from(jpeg(256, 256), 404)), null);
  assert.equal(await googlePicture(at, async () => { throw new Error('offline'); }), null);
});

test('adding, changing and removing a picture; the old one is gone each time, and with the account', async () => {
  const s = server();
  const [, a] = await s.open('signup', { username: 'pat', password: 'a fine password' });
  assert.equal(a.me.pic, '');
  const one = (await s.mine(a.token, 'picture', { data: b64(gif()), tab: 'x' }))[1].me.pic;
  assert.match(one, PIC_ID);
  assert.ok(!a.token.includes(one));
  assert.deepEqual(s.sent.at(-1).slice(1), [{ pic: one }, 'x']);
  assert.equal((await s.account(`pic:${one}`).picture()).type, 'image/gif');
  const two = (await s.mine(a.token, 'picture', { data: b64(jpeg(256, 256)) }))[1].me.pic;
  assert.notEqual(two, one);
  assert.equal(await s.account(`pic:${one}`).picture(), null);
  assert.equal((await s.mine(a.token, 'picture', { data: b64(Buffer.from('hello there, not a picture')) }))[0], 400);
  assert.equal((await s.mine(a.token, 'me'))[1].me.pic, two);
  assert.equal((await s.mine(a.token, 'picture', { remove: true }))[1].me.pic, '');
  assert.equal(await s.account(`pic:${two}`).picture(), null);
  const three = (await s.mine(a.token, 'picture', { data: b64(gif()) }))[1].me.pic;
  await s.account(a.me.uid).dropPicture('something else');
  assert.equal((await s.mine(a.token, 'me'))[1].me.pic, three);
  await s.mine(a.token, 'delete', { current: 'a fine password' });
  assert.equal(await s.account(`pic:${three}`).picture(), null);
  assert.equal((await s.mine(`${a.me.uid}.nope`, 'picture', { data: b64(gif()) }))[0], 401);
});

test('a picture\'s ID is no way into an account, and changes are limited', async () => {
  const s = server();
  const [, a] = await s.open('signup', { username: 'pat', password: 'a fine password' });
  let pic;
  for (let i = 0; i < PICTURES.perDay; i++) pic = (await s.mine(a.token, 'picture', { data: b64(gif()) }))[1].me.pic;
  assert.equal((await s.mine(a.token, 'picture', { data: b64(gif()) }))[1].error, 'picture-limit');
  assert.equal((await s.mine(`${pic}.${a.token.split('.')[1]}`, 'me'))[0], 401);
  assert.equal(await s.account(a.me.uid).whoIs(a.token), 'pat');
  assert.equal(await s.account(a.me.uid).whoIs(`${a.me.uid}.guess`), '');
});

// A host with fake connections.
function room() {
  const engine = new GameEngine({ source: null, settings: {} });
  const host = new RoomHost(engine);
  const join = msg => {
    const h = {}, got = [], conn = { on: (ev, fn) => { h[ev] = fn; }, send: m => got.push(m), close() {} };
    host.accept(conn);
    h.open();
    h.data({ t: 'join', ...msg });
    return { got, say: m => h.data(m), leave: () => h.close(), you: got.find(m => m.t === 'welcome').you };
  };
  return { engine, host, join };
}
const PIC = 'abcdefghij_-KLMNOP1234';

test('rooms: everyone hears each player\'s picture ID, and nothing but an ID', () => {
  const { engine, host, join } = room();
  const a = join({ pid: 'a', name: 'Ann', pic: PIC });
  join({ pid: 'b', name: 'Bob', pic: 'https://evil.example/track.gif' });
  const last = () => Object.fromEntries(a.got.filter(m => m.ev === 'scores').at(-1).data.players.map(p => [p.name, p.pic]));
  assert.deepEqual(last(), { Ann: PIC, Bob: '' });
  a.say({ t: 'pic', pic: '' });
  assert.equal(last().Ann, '');
  a.say({ t: 'pic', pic: PIC });
  host.removePicture('a');
  a.say({ t: 'pic', pic: PIC });
  assert.equal(engine.players.get('a').pic, '');
});

test('rooms: the same account gets its score back on another device, but only once it has left', () => {
  const { engine, join } = room();
  const a = join({ pid: 'laptop', name: 'Ann', key: 'k1' });
  engine.players.get('laptop').score = 24;
  const second = join({ pid: 'tablet', name: 'Ann', key: 'k1' });     // both here: two players
  assert.equal(second.you, 'tablet');
  second.leave();
  a.leave();
  assert.equal(join({ pid: 'other', name: 'Ann', key: 'k2' }).you, 'other');
  assert.equal(join({ pid: 'other2', name: 'Ann' }).you, 'other2');
  const back = join({ pid: 'phone', name: 'Annie', key: 'k1' });
  assert.equal(back.you, 'laptop');
  assert.deepEqual([engine.players.get('laptop').score, engine.players.get('laptop').name, engine.players.get('laptop').online], [24, 'Annie', true]);
  assert.ok(!JSON.stringify(back.got).includes('k1'));                 // the others never see the key
});
