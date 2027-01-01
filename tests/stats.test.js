// Saved results: adding one goes at the end of the saved text, and another tab's changes are picked up.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const saved = new Map();
let full = false;
globalThis.localStorage = {
  getItem: k => saved.get(k) ?? null,
  setItem: (k, v) => { if (full) throw new Error('full'); saved.set(k, String(v)); },
  removeItem: k => saved.delete(k),
};
const { Stats } = await import('../js/stats.js');
const KEY = 'lockout.stats.v1';
const stored = () => JSON.parse(saved.get(KEY));
const ids = list => list.map(r => r.qid).join(' ');

test('results are added, changed and cleared', () => {
  Stats.add({ qid: 'a', result: 'correct' });
  const rid = Stats.add({ qid: 'b', result: 'neg', given: 'x]"' });
  Stats.add({ qid: 'c', result: 'dead' });
  assert.equal(ids(stored()), 'a b c');
  assert.deepEqual(stored(), Stats.all());
  Stats.update(rid, { result: 'correct' });
  assert.equal(stored()[1].result, 'correct');
  assert.deepEqual([...Stats.missedIds()], ['c']);
  Stats.clear();
  assert.deepEqual(Stats.all(), []);
  Stats.add({ qid: 'd' });
  assert.equal(ids(stored()), 'd');
});

test("another tab's results are kept", () => {
  saved.set(KEY, JSON.stringify([{ qid: 'theirs' }]));
  Stats.add({ qid: 'mine' });
  assert.equal(ids(stored()), 'theirs mine');
});

test('a full list drops its oldest results', () => {
  for (const n of [7999, 8000, 8003]) {
    saved.set(KEY, JSON.stringify(Array.from({ length: n }, (_, i) => ({ qid: `q${i}`, given: '√' }))));
    Stats.add({ qid: 'new' });
    const list = stored();
    assert.equal(list.length, 8000);
    assert.equal(list[0].qid, `q${n - 7999}`);
    assert.equal(list.at(-1).qid, 'new');
    assert.deepEqual(list, Stats.all());
  }
});

test('a result that could not be saved is not shown as saved', () => {
  saved.set(KEY, '[]');
  full = true;
  Stats.add({ qid: 'lost' });
  full = false;
  assert.deepEqual(Stats.all(), []);
});
