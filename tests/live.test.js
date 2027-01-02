// Live rooms (js/live-game.js): who buzzed first, who still can, teams, rulings and the history players see.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const ls = new Map();
globalThis.localStorage = { getItem: k => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k) };
const { ReaderGame, ReadIds } = await import('../js/reader-game.js');
const { LiveRoom, buzzerOf, pressedAt, waitFor } = await import('../js/live-game.js');
const { loadReaderSettings, readerDefaults, DEFAULTS } = await import('../js/settings.js');
const { assignStages } = await import('../js/rounds.js');

const bank = [];
for (const n of [1, 2, 3]) for (const type of ['tossup', 'bonus']) bank.push({ id: `${type[0]}${n}`, set: 'A', round: '1', num: String(n), type, subject: 'Physics', format: 'sa', question: `${type} ${n}?`, answer: `ans ${type} ${n}`, level: 'HS' });
assignStages(bank);
const byId = new Map(bank.map(x => [x.id, x]));

let room, g, s;
function make(saved) {
  g = new ReaderGame(saved?.game);
  if (!saved) g.choose({ how: 'packet', set: 'A', round: '1' });
  room = new LiveRoom(g, saved);
  g.configure({ questions: bank, byId, settings: s });
}
const join = (id, side) => { room.join(id, { name: id.toUpperCase(), pic: '' }); if (side) room.setSide(id, side); };
const next = how => { const e = g.next(how); room.sync(); return e?.id; };
const buzz = (id, at = 100, now = at) => { room.press(id, { at, now }); return room.decide()?.id; };
const look = id => buzzerOf(room.state(), id);
beforeEach(() => { ls.clear(); ReadIds.set = null; s = loadReaderSettings(); make(); join('ann', 1); join('bob', 2); join('cat', 1); });

test('time to answer: 2 seconds in a live room, 7 for typed answers', () => {
  assert.equal(readerDefaults().liveAnswer, 2);
  assert.equal(DEFAULTS.answerTime, 7);
});

test('the earliest press wins, whichever message got here first', () => {
  next();
  assert.equal(room.press('bob', { at: 150, now: 160 }), true);
  assert.equal(room.press('ann', { at: 120, now: 190 }), false);
  assert.equal(room.decide().id, 'ann');
  assert.deepEqual(room.buzz.also, [{ id: 'bob', name: 'BOB', ms: 30 }]);
  assert.equal(look('ann').look, 'mine');
  assert.match(look('bob').text, /^ANN \(Team A\) was first, by 0\.03 s/);
  room.press('cat', { at: 300, now: 310 });     // too late, but the host sees it
  assert.equal(room.buzz.also.length, 2);
});

test('a wrong clock can only win by what the connection allows', () => {
  assert.equal(pressedAt(-5000, 1000, 80), 870);
  assert.equal(pressedAt(2000, 1000, 80), 1000);
  assert.equal(pressedAt(undefined, 1000, 80), 960);
  assert.equal(waitFor([40, 100, undefined]), 65);
  assert.equal(waitFor([5000]), 200);
  assert.equal(waitFor([]), 15);
});

test('wrong: that team is out and the other can buzz; right: nobody can, and its bonus is theirs', () => {
  next();
  buzz('ann');
  room.mark(1, 'neg');
  assert.equal(room.buzz, null);
  assert.deepEqual([look('ann').look, look('cat').look, look('bob').look], ['bad', 'bad', 'on']);
  assert.equal(buzz('cat'), undefined);
  assert.equal(buzz('bob'), 'bob');
  room.mark(2, 'right');
  assert.equal(room.why, 'over');
  assert.deepEqual([g.score(1), g.score(2)], [-4, 4]);
  assert.match(look('ann').text, /^BOB got it: \+4 for Team B/);
  assert.equal(next(), 'b1');
  assert.equal(room.why, 'bonus');
  assert.equal(buzz('bob'), undefined);
  assert.equal(look('bob').text, 'Your bonus. No need to buzz.');
  assert.equal(look('ann').text, 'Bonus for Team B.');
  room.mark(2, 'wrong');
  assert.equal(room.why, 'out');
  room.mark(2, 'right');
  assert.equal(g.score(2), 14);
  const st = room.playerStats();
  assert.deepEqual(st.get('ann'), { pts: -4, right: 0, neg: 1, wrong: 0 });
  assert.deepEqual(st.get('bob'), { pts: 4, right: 1, neg: 0, wrong: 0 });
});

test('both teams out: nobody got it; changing teams gives no second try', () => {
  next();
  buzz('ann'); room.mark(1, 'wrong');
  room.setSide('ann', 2);
  assert.equal(buzz('ann'), undefined);
  buzz('bob'); room.mark(2, 'wrong');
  assert.equal(room.why, 'out');
});

test('a late buzz never counts for the next question', () => {
  next();
  const seq = room.seq;
  next();
  assert.equal(room.press('ann', { at: 100, now: 100, seq }), false);
  assert.equal(room.press('ann', { at: 100, now: 100, seq: room.seq }), true);
});

test('time ran out: only a buzz pressed before it still counts; starting the clock turns the buzzers back on', () => {
  next();
  room.close('time', 1000);
  assert.equal(room.press('ann', { at: 1001, now: 1020 }), false);
  assert.equal(room.press('bob', { at: 990, now: 1040 }), true);
  assert.equal(room.decide().id, 'bob');
  room.dropBuzz();
  room.close('time', 2000);
  assert.equal(look('ann').text, 'Time is up.');
  room.open();
  assert.equal(buzz('ann', 3000), 'ann');
  next();
  room.close('host', 1);
  assert.equal(buzz('ann', 0, 2), undefined);
});

test('a buzz the host clears leaves no trace; before the first question it is only a test', () => {
  assert.equal(buzz('ann'), 'ann');
  assert.equal(look('ann').text, 'Your buzzer works.');
  room.dropBuzz();
  next();
  buzz('ann');
  room.dropBuzz();
  assert.deepEqual(room.rows().at(-1).acts, []);
  assert.equal(look('ann').look, 'on');
});

test('teams: pick one on joining, change it, or play alone', () => {
  join('dan');
  assert.equal(look('dan').text, 'Pick a team to play.');
  next();
  assert.equal(buzz('dan'), undefined);
  assert.equal(room.setSide('dan', 99), false);
  room.setSide('dan', 'solo');
  const solo = g.sides.at(-1);
  assert.deepEqual([solo.name, solo.solo], ['DAN', 'dan']);
  assert.equal(room.setSide('ann', solo.id), false);          // not hers
  assert.equal(buzz('dan'), 'dan');
  room.mark(solo.id, 'right');
  room.setSide('dan', 1);
  assert.ok(g.sides.includes(solo), 'it has points, so it stays');
  join('eve'); room.setSide('eve', 'solo'); room.setSide('eve', 2);
  assert.equal(g.sides.length, 3, 'never scored, so it goes');
  g.removeSide(1); room.sync();
  assert.equal(room.players.get('ann').side, null);
});

test('the history: who buzzed, the score after each, and hand changes where they were made', () => {
  next(); buzz('ann'); room.mark(1, 'neg'); buzz('bob'); room.mark(2, 'right');
  next(); g.setScore(1, 10);
  next();
  const rows = room.rows();
  assert.deepEqual(rows.map(r => r.totals), [{ 1: -4, 2: 4 }, { 1: -4, 2: 4 }, { 1: 10, 2: 4 }, { 1: 10, 2: 4 }]);
  assert.deepEqual(rows[0].acts, [{ p: 'ann', n: 'ANN', s: 1, m: 'neg', pts: -4 }, { p: 'bob', n: 'BOB', s: 2, m: 'right', pts: 4 }]);
  assert.deepEqual(rows[2].edit, { s: 1, from: -4, to: 10 });
  // players get a question's text once it's been left, never while it's up
  assert.equal(rows[0].answer, 'ans tossup 1');
  assert.ok(rows[3].up && !rows[3].text && !rows[3].answer);
  assert.ok(!JSON.stringify(room.state()).includes('ans '));
  // a ruling changed later moves the totals after it
  g.back(); g.back(); room.sync();
  room.mark(2, 'right');     // taken off
  assert.deepEqual(room.rows().at(-1).totals, { 1: 10, 2: 0 });
});

test('the room can be opened again with its players, teams and score', () => {
  next(); buzz('ann'); room.mark(1, 'right');
  const saved = JSON.parse(JSON.stringify(room.toJSON()));
  make(saved);
  assert.equal(g.score(1), 4);
  assert.equal(room.players.get('ann').online, false);
  room.join('ann', { name: 'Ann', pic: '' });
  assert.equal(room.players.get('ann').side, 1);
  assert.equal(room.playerStats().get('ann').right, 1);
});

test('chat: trimmed, numbered, kept for people who join later, and only from people in the room', () => {
  assert.equal(room.say('ann', '   '), null);
  assert.equal(room.say('zed', 'hi'), null);
  assert.deepEqual(room.say('ann', '  good luck '), { n: 1, id: 'ann', name: 'ANN', text: 'good luck' });
  assert.deepEqual(room.say(null, 'starting', 'Toby'), { n: 2, id: null, name: 'Toby', text: 'starting', host: true });
  assert.equal(room.say(null, 'x'.repeat(400)).text.length, 300);
  for (let i = 0; i < 60; i++) room.say('bob', `m${i}`);
  assert.equal(room.chat.length, 50);
  make(JSON.parse(JSON.stringify(room.toJSON())));
  assert.equal(room.say('bob', 'back').n, 64);
});
