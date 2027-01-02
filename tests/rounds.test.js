import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignStages, classifyRound } from '../js/rounds.js';

const stagesFor = (set, labels, overrides) => {
  const qs = labels.map(round => ({ set, round }));
  assignStages(qs, overrides);
  return Object.fromEntries(qs.map(q => [q.round, q.stage]));
};

test('RR / DE tournaments: DE split into thirds, finals late', () => {
  const s = stagesFor('Texas', ['RR1', 'RR5', 'DE1', 'DE2', 'DE3', 'DE4', 'DE5', 'DE6', 'DE7', 'Finals1', 'Finals2']);
  assert.equal(s.RR1, 'rr'); assert.equal(s.RR5, 'rr');
  assert.deepEqual([s.DE1, s.DE2, s.DE3], ['early', 'early', 'early']);
  assert.deepEqual([s.DE4, s.DE5], ['mid', 'mid']);
  assert.deepEqual([s.DE6, s.DE7, s.Finals1, s.Finals2], ['late', 'late', 'late', 'late']);
});

test('DE numbering that does not start at 1, plus a seeding round', () => {
  const s = stagesFor('Enloe', ['Seeding', 'RR1', 'DE6', 'DE7', 'DE8', 'DE9', 'DE10', 'DE11', 'DE12']);
  assert.equal(s.Seeding, 'rr');
  assert.equal(s.DE6, 'early'); assert.equal(s.DE10, 'mid'); assert.equal(s.DE12, 'late');
});

test('Prelim / Playoff / Finals naming', () => {
  const s = stagesFor('SSBT', ['Prelim 1', 'Prelim 3', 'Playoff 1', 'Playoff 2', 'Playoff 3', 'Playoff 4', 'Playoff 5', 'Playoff 6', 'Playoff 7', 'Finals', 'Finals 2']);
  assert.equal(s['Prelim 1'], 'rr');
  assert.equal(s['Playoff 1'], 'early'); assert.equal(s['Playoff 4'], 'mid'); assert.equal(s['Playoff 7'], 'late');
  assert.equal(s.Finals, 'late'); assert.equal(s['Finals 2'], 'late');
});

test('numbered-only rounds: first 5 are RR by default, overridable', () => {
  const labels = Array.from({ length: 14 }, (_, i) => `Round ${i + 1}`);
  const s = stagesFor('Berkeley', labels);
  assert.equal(s['Round 5'], 'rr'); assert.equal(s['Round 6'], 'early'); assert.equal(s['Round 14'], 'late');
  const o = stagesFor('Berkeley', labels, { Berkeley: { rr: 7 } });
  assert.equal(o['Round 7'], 'rr'); assert.equal(o['Round 8'], 'early');
});

test('wildcard rounds count as the earliest elimination rounds; extras are Other', () => {
  const s = stagesFor('MIT', ['Round 1', 'Round 6', 'Round 7', 'Round 16', 'Wildcard Round 1']);
  assert.equal(s['Wildcard Round 1'], 'early');
  assert.equal(classifyRound('Replacements 1-3').kind, 'other');
  assert.equal(classifyRound('ESS Supplemental').kind, 'other');
  assert.equal(classifyRound('Round 3 Supplemental').kind, 'numbered');
  assert.equal(classifyRound('SE2').kind, 'elim');
});

test('setRounds lists one set\'s rounds in stage order, numerically', async () => {
  const { setRounds } = await import('../js/questions.js');
  const q = (set, round, stage) => ({ set, round, stage });
  const qs = [q('A', 'DE10', 'late'), q('A', 'RR10', 'rr'), q('A', 'RR2', 'rr'), q('A', 'RR2', 'rr'),
    q('A', 'Finals 1', 'late'), q('A', 'DE2', 'early'), q('B', 'RR1', 'rr'), q('A', '', 'other')];
  const r = setRounds(qs, 'A');
  assert.deepEqual(r.rounds, [['RR2', 2], ['RR10', 1], ['DE2', 1], ['DE10', 1], ['Finals 1', 1]]);
  assert.deepEqual(r.stages.map(s => [s[0], s[2]]), [['rr', 3], ['early', 1], ['late', 2], ['other', 1]]);
});

test('Swiss rounds count as round robin; quarter- and semifinals as late DE', () => {
  assert.equal(classifyRound('Swiss 3').kind, 'rr');
  assert.equal(classifyRound('Quarterfinals').kind, 'final');
  assert.equal(classifyRound('Semifinals').kind, 'final');
  const st = stagesFor('X', ['Swiss 1', 'DE1', 'DE2', 'DE3', 'Quarterfinals', 'Semifinals', 'Finals 1']);
  assert.equal(st['Swiss 1'], 'rr');
  assert.equal(st['Quarterfinals'], 'late');
  assert.equal(st['Semifinals'], 'late');
});

test('rounds in the tournament\'s order: semifinals before finals, wildcards before DE (NASTI 2026)', async () => {
  const { compareRounds, comparePacketOrder } = await import('../js/rounds.js');
  const { setRounds } = await import('../js/questions.js');
  const labels = ['Finals', 'DE1', 'RR9', 'Semifinals', 'RR1', 'Quarterfinals', 'Finals 2', 'Finals 1', 'Wildcard Round 1', 'DE10', 'DE2'];
  const st = stagesFor('X', labels);
  assert.deepEqual(labels.slice().sort((a, b) => compareRounds(a, b, st[a], st[b])),
    ['RR1', 'RR9', 'Wildcard Round 1', 'DE1', 'DE2', 'DE10', 'Quarterfinals', 'Semifinals', 'Finals', 'Finals 1', 'Finals 2']);
  const qs = ['Finals', 'Semifinals', 'RR1'].flatMap(r => [{ set: 'N', round: r, stage: r === 'RR1' ? 'rr' : 'late', num: '2', type: 'bonus' },
    { set: 'N', round: r, stage: r === 'RR1' ? 'rr' : 'late', num: '10', type: 'tossup' },
    { set: 'N', round: r, stage: r === 'RR1' ? 'rr' : 'late', num: '2', type: 'tossup' }]);
  assert.deepEqual(setRounds(qs, 'N').rounds.map(r => r[0]), ['RR1', 'Semifinals', 'Finals']);
  assert.deepEqual(qs.sort(comparePacketOrder).slice(0, 4).map(q => `${q.round} ${q.num} ${q.type}`),
    ['RR1 2 tossup', 'RR1 2 bonus', 'RR1 10 tossup', 'Semifinals 2 tossup']);
});

test('odd round names still come in the order they were played', async () => {
  const { compareRounds } = await import('../js/rounds.js');
  const inOrder = labels => {
    const st = stagesFor('X', labels);
    return labels.slice().sort((a, b) => compareRounds(a, b, st[a], st[b]));
  };
  const check = list => assert.deepEqual(inOrder(list.slice().sort()), list);
  check(['RR1', 'RR3', 'SE1', 'Quarters', 'Semis', 'Finals']);                                // NSI2 2024
  check(['RR1', 'RR3', 'SW1', 'SW5', 'Finals', 'Replacements']);                              // CLASH MS 2026
  check(['Round 1', 'Round 5', 'Round 6', 'Round 7', 'Playoff 1', 'Playoff 2', 'Playoff 3']); // CSBL
  check(['Jun 16 · Blair', 'Jun 30 · Blair', 'Jul 14 · Blair', 'Aug 11 · Albany', 'Sep 8 · RM', 'Sep 15 · Blair', 'Stuy Biology']); // Question Exchange
  assert.equal(classifyRound('80 Question Energy Packet').kind, 'other');
  assert.equal(stagesFor('X', ['Round 1', 'Round 6', 'Playoff 1'])['Round 6'], 'rr');
});
