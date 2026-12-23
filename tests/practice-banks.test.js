import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRow, matchesFilters, parseQuestions, QuestionSource, loadPractice } from '../js/questions.js';
import { DEFAULTS, fill } from '../js/settings.js';
import { CONFIG } from '../js/config.js';

const row = (set, num, type) => normalizeRow({ set, round: '1', num: String(num), type, subject: 'Physics', question: `${set} ${num} ${type}?`, answer: 'X' });
const main = [1, 2].flatMap(n => [row('MIT 2025', n, 'TOSS-UP'), row('MIT 2025', n, 'BONUS')]);
const practice = [1, 2, 3].flatMap(n => [row('Practice: Y', n, 'TOSS-UP'), row('Practice: Y', n, 'BONUS')]);
for (const q of practice) q.practice = true;
const all = [...main, ...practice];
const settings = filters => ({ ...DEFAULTS, filters: { ...DEFAULTS.filters, ...filters } });

test('practice question banks stay out of solo practice and rooms unless turned on', () => {
  assert.equal(DEFAULTS.filters.practice, false);
  for (const order of ['random', 'packet']) for (const typeMode of ['mixed', 'tb', 'tossup', 'bonus']) {
    const s = { ...settings({}), order, typeMode };
    const src = new QuestionSource(all, s);
    assert.equal(src.size, typeMode === 'mixed' ? 4 : 2, `${order} ${typeMode}`);
    for (let i = 0; i < 20; i++) assert.ok(!src.next().practice);
    // a bonus drawn for a toss-up isn't one of theirs either, even when the packet's own are used up
    for (let i = 0; i < 6; i++) assert.ok(!src.bonusFor({ ...main[0], num: '99' })?.practice);
  }
  assert.equal(new QuestionSource(all, settings({ practice: true })).size, 10);
});

test('a practice question the player saved comes up in "Only my saved questions"', () => {
  const ctx = { saved: new Set([practice[0].id]) };
  assert.equal(new QuestionSource(all, settings({ savedOnly: true }), ctx).size, 1);
  assert.equal(matchesFilters(practice[0], settings({ missedOnly: true }).filters, { missed: new Set([practice[0].id]) }), false);
});

test('settings saved with a practice bank picked by name keep reading it', () => {
  const load = filters => fill({ filters }, DEFAULTS).filters.practice;
  assert.equal(load({ sets: ['Practice: ScibowlDB'] }), true);
  assert.equal(load({ rounds: ['Practice: ScibowlDB|Physics'] }), true);
  assert.equal(load({ sets: ['MIT 2025'] }), false);
  assert.equal(load({ setMode: 'all', sets: ['Practice: ScibowlDB'] }), false);
  assert.equal(load({ sets: ['Practice: ScibowlDB'], practice: false }), false);
});

test('the practice file holds every "Practice: " set and nothing else', async () => {
  const read = f => parseQuestions(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
  const { bankFiles, practiceFiles } = CONFIG.competitions.sb;
  const names = new Set(practiceFiles.flatMap(read).map(q => q.set));
  assert.deepEqual([...names].sort(), ['Practice: Mira Loma', 'Practice: ScibowlDB', 'Practice: Stuyvesant Bank', 'Practice: scibowl.com']);
  assert.deepEqual(bankFiles.flatMap(read).filter(q => /^Practice: /.test(q.set)).length, 0);
  const ids = new Set();
  for (const q of [...bankFiles, ...practiceFiles, 'data/osb-questions.csv'].flatMap(read)) { assert.ok(!ids.has(q.id), `${q.id} twice`); ids.add(q.id); }
});

test('loadPractice marks its questions and skips ones the bank has', async t => {
  const csv = 'id,set,round,num,type,subject,question,answer\na1,Practice: Y,1,1,TOSS-UP,Physics,One?,X\nb2,Practice: Y,1,2,TOSS-UP,Physics,Two?,X\n';
  t.mock.method(globalThis, 'fetch', async () => new Response(csv));
  const qs = await loadPractice({ practiceFiles: ['p.csv'] }, { known: new Set(['a1']) });
  assert.deepEqual(qs.map(q => [q.id, q.practice]), [['b2', true]]);
});
