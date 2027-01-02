// The Read page's game (js/reader-game.js): what comes next, who got what, and the scores.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const ls = new Map();
globalThis.localStorage = { getItem: k => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k) };
const { ReaderGame, ReadIds, pickSubject, pickSubcat, pickedParts } = await import('../js/reader-game.js');
const { listLink, parseList, listQuestions } = await import('../js/list.js');
const { loadReaderSettings, DEFAULTS } = await import('../js/settings.js');
const { assignStages } = await import('../js/rounds.js');
const { SYNCED_KEYS } = await import('../js/sync.js');

const q = (set, round, num, type, subject = 'Physics', more = {}) => ({ id: `${set}-${round}-${num}-${type[0]}`, set, round: String(round), num: String(num), type, subject, format: 'sa', question: `${type} ${num}?`, answer: 'X', level: 'HS', ...more });
const bank = [];
for (const r of [2, 1]) for (const n of [2, 1, 3]) for (const t of ['bonus', 'tossup']) bank.push(q('A', r, n, t, n === 2 ? 'Biology' : 'Physics'));
bank.push(q('A', 1, 4, 'bonus'), q('B', 1, 1, 'tossup'), q('B', 1, 1, 'bonus'), q('B', 1, 2, 'tossup'), q('B', 1, 2, 'bonus'));
assignStages(bank);
const byId = new Map(bank.map(x => [x.id, x]));

let s, g;
const set = (pick, saved) => { g = new ReaderGame(saved); if (pick) g.choose(pick); conf(); return g; };
const conf = ctx => g.configure({ questions: bank, byId, settings: s, ctx });
const next = how => { const e = g.next(how); return e && e.id; };
beforeEach(() => { ls.clear(); ReadIds.set = null; s = loadReaderSettings(); });

test('starts from the usual rules, in toss-up then bonus order', () => {
  assert.equal(s.typeMode, 'tb');
  assert.equal(s.tossupPts, DEFAULTS.tossupPts);
  assert.ok(SYNCED_KEYS.includes('pts.readerSettings.v1') && SYNCED_KEYS.includes('pts.readerSettings.v1.osb'));
});

test('one round in order: a bonus is read only when its toss-up was earned', () => {
  set({ how: 'packet', set: 'A', round: '1' });
  assert.equal(g.size, 7);
  assert.equal(next(), 'A-1-1-t');
  g.mark(1, 'right');
  assert.equal(next(), 'A-1-1-b');
  assert.deepEqual(g.eligible(), [1]);
  g.mark(2, 'right');                       // not theirs
  assert.equal(g.score(2), 0);
  g.mark(1, 'right');
  assert.equal(g.score(1), 14);
  assert.equal(next(), 'A-1-2-t');
  assert.equal(next(), 'A-1-3-t');          // nobody got #2: its bonus isn't read
  assert.equal(next('bonus'), 'A-1-3-b');   // unless asked for, and then anyone can have it
  assert.deepEqual(g.eligible(), [1, 2]);
  assert.equal(next(), 'A-1-4-b');          // a bonus with no toss-up in the bank isn't lost
  assert.equal(next(), null);
  assert.equal(g.done, true);
  assert.equal(g.back().id, 'A-1-4-b');
});

test('the earned bonus can be skipped; without scores every bonus is read', () => {
  set({ how: 'packet', set: 'A', round: '1' });
  next(); g.mark(2, 'right');
  assert.equal(next('skip'), 'A-1-2-t');
  s.keepScore = false;
  assert.equal(next(), 'A-1-2-b');
  assert.equal(next(), 'A-1-3-t');
});

test('the whole packet goes round by round', () => {
  set({ how: 'packet', set: 'A', round: '' });
  s.typeMode = 'tossup'; conf();
  const got = [];
  for (let id; (id = next());) got.push(id);
  assert.deepEqual(got, ['A-1-1-t', 'A-1-2-t', 'A-1-3-t', 'A-2-1-t', 'A-2-2-t', 'A-2-3-t']);
});

test('negs, wrong answers, and taking a mark back', () => {
  set({ how: 'packet', set: 'A', round: '1' });
  next();
  g.mark(1, 'neg'); g.mark(2, 'right');
  assert.deepEqual([g.score(1), g.score(2)], [-4, 4]);
  g.mark(1, 'right');                       // only one side can be right
  assert.deepEqual([g.score(1), g.score(2)], [4, 0]);
  g.mark(1, 'right');
  assert.equal(g.score(1), 0);
  g.mark(1, 'wrong');
  assert.equal(g.score(1), 0);
  s.negToOther = true;
  g.mark(1, 'neg');
  assert.deepEqual([g.score(1), g.score(2)], [0, 4]);
  g.addSide();                              // with three, nobody is "the other team"
  g.mark(1, 'neg'); g.mark(1, 'neg');
  assert.deepEqual([g.score(1), g.score(2), g.score(3)], [-4, 0, 0]);
});

test('going back to change a ruling changes the score and what comes next', () => {
  set({ how: 'packet', set: 'A', round: '1' });
  next(); next();
  assert.equal(g.back().id, 'A-1-1-t');
  g.mark(2, 'right');
  assert.equal(next(), 'A-1-1-b');
  assert.deepEqual(g.eligible(), [2]);
});

test('jumping to a question keeps marks, and Back returns', () => {
  set({ how: 'packet', set: 'A', round: '1' });
  next(); g.mark(1, 'right');
  g.goTo(byId.get('A-1-3-t'));
  assert.equal(g.back().id, 'A-1-1-t');
  assert.equal(g.cur.marks[1].m, 'right');
  g.goTo(byId.get('A-1-1-b'));              // jumped to, it's still the earner's bonus
  assert.deepEqual(g.eligible(), [1]);
  assert.equal(g.played.length, 3);
});

test('random: an earned bonus is its own, Back and Next return to the same questions', () => {
  set({ how: 'random' });
  s.filters.setMode = 'only'; s.filters.sets = ['B']; conf();
  const a = next();
  g.mark(1, 'right');
  const b = next();
  assert.equal(b, a.replace(/t$/, 'b'));
  const c = next();
  assert.ok(c !== a && /-t$/.test(c));      // not one already read while there are others
  assert.equal(g.back().id, b);
  assert.equal(g.back().id, a);
  g.mark(1, 'right');                       // taken back: its bonus is passed over
  assert.equal(next(), c);
});

test('random: a ruling changed later still brings the bonus', () => {
  set({ how: 'random' });
  const a = next(), b = next();
  g.back();
  g.mark(2, 'right');
  assert.match(next(), /-b$/);
  assert.equal(g.byKey.get(g.cur.of).id, a);
  assert.equal(next(), b);
});

test('filters apply to a packet too, and the page can tell how many they leave out', () => {
  set({ how: 'packet', set: 'A', round: '1' });
  next(); next();
  assert.equal(g.q().id, 'A-1-2-t');
  s.filters.subjects = ['Physics']; conf();
  assert.deepEqual([g.size, g.full], [5, 7]);
  assert.equal(g.q().id, 'A-1-2-t');        // what's up stays up
  assert.equal(next(), 'A-1-3-t');          // and reading goes on from there
});

test('the subject picker: a whole subject, parts of one, and back to everything', () => {
  const f = s.filters;
  assert.deepEqual(pickedParts(f), []);
  pickSubject(f, 'Physics', true);
  pickSubject(f, 'Biology', true);
  assert.deepEqual(pickedParts(f), [['Biology', []], ['Physics', []]]);
  pickSubcat(f, 'Physics', 'Optics', true);
  assert.deepEqual(pickedParts(f), [['Biology', []], ['Physics', ['Optics']]]);
  pickSubcat(f, 'Physics', 'Optics', false);          // the last one off: the whole subject again
  assert.deepEqual(pickedParts(f), [['Biology', []], ['Physics', []]]);
  f.subjects = []; f.subcats = ['Physics|Optics'];    // picked in Settings, without its subject
  pickSubcat(f, 'Physics', 'Optics', false);
  assert.deepEqual(pickedParts(f), [['Physics', []]]);
  pickSubcat(f, 'Physics', 'Optics', true);
  pickSubject(f, 'Physics', false);
  assert.deepEqual([f.subjects, f.subcats], [[], []]);
});

test('subjects and subcategories narrow a packet, and the picker still counts the rest', () => {
  const sub = { 'A-1-1-t': 'Optics', 'A-1-1-b': 'Fluids', 'A-1-3-t': 'Fluids', 'A-1-3-b': 'Optics' };
  const mine = bank.map(x => ({ ...x, subcat: sub[x.id] || '' }));
  const ids = new Map(mine.map(x => [x.id, x]));
  pickSubcat(s.filters, 'Physics', 'Optics', true);
  g = new ReaderGame();
  g.choose({ how: 'packet', set: 'A', round: '1' });
  const go = () => g.configure({ questions: mine, byId: ids, settings: s });
  go();
  assert.deepEqual(g.list.map(x => x.id), ['A-1-1-t', 'A-1-3-b']);
  const c = g.subjectCounts();
  assert.deepEqual(c.subjects, [['Biology', 2], ['Physics', 5]]);
  assert.deepEqual(c.subcats, [['Physics', [['Fluids', 2], ['Optics', 2]]]]);
  next(); g.mark(1, 'right');
  assert.equal(next(), 'A-1-3-b');                    // its own bonus is another subcategory
  assert.deepEqual(g.eligible(), [1, 2]);
  assert.deepEqual([...new Set(g.matching({ set: 'A' }, true).map(x => x.round))], ['1']);
});

test('a boss-up: the bonus of a toss-up nobody got goes to everyone, for a toss-up\'s points', () => {
  set({ how: 'packet', set: 'A', round: '1' });
  next();
  assert.ok(g.canBonus());
  assert.equal(next('bonus'), 'A-1-1-b');
  assert.equal(g.label(g.cur), 'Boss-up 1');
  assert.deepEqual(g.eligible(), [1, 2]);
  g.mark(2, 'neg'); g.mark(1, 'right');
  assert.deepEqual([g.score(1), g.score(2)], [s.tossupPts, -s.interruptPenalty]);
  assert.deepEqual(g.marksOf(g.cur).map(x => [x.s, x.m]), [[2, 'neg'], [1, 'right']]);   // in the order they answered
  g.back(); g.mark(1, 'right'); g.next();
  assert.equal(g.score(1), 2 * s.tossupPts);      // already scored as a boss-up: stays one
  assert.equal(next(), 'A-1-2-t');
  g.next('bonus'); g.back(); g.mark(1, 'right'); g.next();
  assert.equal(g.label(g.cur), 'Bonus 2');        // nothing marked on it yet: now it's the earned bonus
  s.typeMode = 'bonus'; g.choose({}); conf(); g.next();
  g.next(); g.next();
  assert.equal(g.label(g.cur), 'Boss-up 3');
});

test('random questions are numbered as they are read, a bonus like its toss-up', () => {
  set({ how: 'random' });
  next(); g.mark(1, 'right');
  next(); next();
  assert.deepEqual(g.played.map(e => g.label(e)), ['Toss-up 1', 'Bonus 1', 'Toss-up 2']);
});

test('a shared list: what the link asks for comes back', () => {
  globalThis.location = new URL('https://x.test/pts/?comp=osb&room=AB#read');
  const back = link => { const u = new URL(link); assert.equal(u.search, '?comp=sb'); return parseList(u.hash.split('?')[1]); };
  const filters = { subjects: ['Physics'], subcats: ['Biology|Plankton, Algae & Microbes'] };
  const want = back(listLink({ comp: 'sb', pick: { set: 'A', round: '1' }, filters }));
  assert.deepEqual([want.set, want.round, want.filters, want.ids], ['A', '1', filters, []]);
  assert.deepEqual(listQuestions(want, bank, byId).map(x => x.id), ['A-1-1-t', 'A-1-1-b', 'A-1-3-t', 'A-1-3-b', 'A-1-4-b']);
  assert.deepEqual(listQuestions(back(listLink({ comp: 'sb', ids: ['B-1-2-t', 'A-1-1-b'] })), bank, byId).map(x => x.id), ['B-1-2-t', 'A-1-1-b']);
});

test('mixed: a bonus is anyone\'s, for toss-up points', () => {
  s.typeMode = 'mixed';
  set({ how: 'packet', set: 'A', round: '1' });
  next(); next();
  assert.equal(g.q().type, 'bonus');
  g.mark(2, 'right');
  assert.equal(g.score(2), 4);
});

test('a reload picks up where it was', () => {
  set({ how: 'packet', set: 'A', round: '1' });
  next(); g.mark(1, 'right'); next(); g.sides[0].name = 'Ours'; g.setScore(2, 30);
  const was = JSON.parse(JSON.stringify(g));
  set(null, was);
  assert.equal(g.q().id, 'A-1-1-b');
  assert.deepEqual([g.sides[0].name, g.score(1), g.score(2)], ['Ours', 4, 30]);
  assert.equal(g.back().id, 'A-1-1-t');
  set(null, { v: 9 });
  assert.equal(g.sides.length, 2);
});

test('scores set by hand, more sides, a new game', () => {
  set({ how: 'packet', set: 'A', round: '1' });
  next(); g.mark(1, 'right'); g.setScore(1, 10);
  assert.equal(g.score(1), 10);
  g.mark(1, 'right');
  assert.equal(g.score(1), 6);
  assert.equal(g.addSide().name, 'Team C');
  g.mark(3, 'right'); g.removeSide(3);
  assert.equal(g.winner(g.cur), null);
  g.reset();
  assert.deepEqual([g.score(1), g.played.length, g.q().id], [0, 1, 'A-1-1-t']);
});

test('a long session keeps its score when old questions are let go', () => {
  s.typeMode = 'tossup';
  set({ how: 'random' });
  for (let i = 0; i < 450; i++) { next(); g.mark(1, 'right'); }
  assert.equal(g.score(1), 1800);
  assert.equal(g.played.length, 400);
});

test('questions read before are skipped when asked, but not this game\'s own', () => {
  set({ how: 'packet', set: 'A', round: '1' });
  next();
  s.filters.unseenOnly = true;
  conf({ seen: new Set([...ReadIds.all(), 'A-1-2-t']) });
  assert.ok(ReadIds.all().has('A-1-1-t'));
  assert.ok(g.list.some(x => x.id === 'A-1-1-t'));
  assert.ok(!g.list.some(x => x.id === 'A-1-2-t'));
});
