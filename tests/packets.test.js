import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRow, matchesFilters, packetMode, packetAllowed, roundPickKey, facets, QuestionSource } from '../js/questions.js';
import { assignStages } from '../js/rounds.js';

const rows = [];
for (const set of ['A 2025', 'B 2025', 'C 2026']) {
  for (const round of ['1', '2', '8', 'Finals']) {
    for (const type of ['TOSS-UP', 'BONUS']) rows.push(normalizeRow({ set, round, num: '1', type, subject: 'Physics', question: `${set} ${round} ${type}?`, answer: 'X' }));
  }
}
assignStages(rows);
const pick = f => new Set(rows.filter(q => matchesFilters(q, f)).map(q => `${q.set}/${q.round}`));

test('packet choice: all, only these, all except these', () => {
  assert.equal(packetMode({}), 'all');
  assert.equal(packetMode({ sets: ['A 2025'] }), 'only', 'settings saved before the choice: a list means only those');
  assert.equal(pick({ setMode: 'all', sets: ['A 2025'] }).size, 12, 'All ignores the ticks');
  assert.deepEqual([...pick({ setMode: 'only', sets: ['A 2025'] })].every(x => x.startsWith('A 2025')), true);
  assert.equal(pick({ setMode: 'only', sets: [] }).size, 12, 'nothing ticked = all');
  const except = pick({ setMode: 'except', notSets: ['A 2025', 'C 2026'], sets: ['C 2026'] });
  assert.deepEqual([...except].map(x => x.split('/')[0]).filter((x, i, a) => a.indexOf(x) === i), ['B 2025']);
});

test('specific rounds: a packet with rounds picked gives only those rounds', () => {
  const f = { rounds: [roundPickKey('A 2025', '2'), roundPickKey('A 2025', 'Finals')] };
  assert.deepEqual([...pick(f)].sort(), ['A 2025/2', 'A 2025/Finals']);
  // ...plus packets ticked under "Only these", whole (within the stage chips)
  assert.deepEqual([...pick({ ...f, setMode: 'only', sets: ['B 2025'] })].sort(),
    ['A 2025/2', 'A 2025/Finals', 'B 2025/1', 'B 2025/2', 'B 2025/8', 'B 2025/Finals']);
  assert.deepEqual([...pick({ ...f, setMode: 'only', sets: ['B 2025'], stages: ['late'] })].sort(),
    ['A 2025/2', 'A 2025/Finals', 'B 2025/Finals'], 'stages limit the whole packets, not the picked rounds');
  // "All except" doesn't turn other packets back on, and picked rounds win over leaving their packet out
  assert.deepEqual([...pick({ ...f, setMode: 'except', notSets: ['A 2025'] })].sort(), ['A 2025/2', 'A 2025/Finals']);
  assert.equal(packetAllowed(rows[0], {}), true);
});

test('facets list every set\'s rounds in the order they are played', () => {
  assert.deepEqual(facets(rows).rounds.get('B 2025').map(([r]) => r), ['1', '2', '8', 'Finals']);
  assert.deepEqual(facets(rows).rounds.get('B 2025')[0], ['1', 2]);
});

test('packet order of picked rounds reads each toss-up then its bonus', () => {
  const src = new QuestionSource(rows, { typeMode: 'mixed', order: 'packet', filters: { rounds: [roundPickKey('C 2026', '8'), roundPickKey('C 2026', '1')] } });
  assert.deepEqual(src.order.map(q => `${q.round} ${q.type}`), ['1 tossup', '1 bonus', '8 tossup', '8 bonus']);
});
