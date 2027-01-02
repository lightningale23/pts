import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { csvToObjects } from '../js/csv.js';
import { normalizeRow, facets } from '../js/questions.js';
import { knownSets, setName, packetsUrl, yearHeld, setMatches, sourceText, compareSets, orderPackets } from '../js/sets.js';

const read = f => csvToObjects(fs.readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const inBanks = new Set(['questions.csv', 'doe-questions.csv', 'practice-questions.csv', 'osb-questions.csv', 'visual-bonuses.csv', 'secret-questions.csv']
  .flatMap(f => read(f).map(r => r.set)));

test('every set in the banks is in js/sets.js, and nothing else is', () => {
  const known = new Set(knownSets());
  assert.deepEqual([...inBanks].filter(s => !known.has(s)), [], 'sets with no line in js/sets.js');
  assert.deepEqual([...known].filter(s => !inBanks.has(s)), [], 'lines in js/sets.js for sets no bank has');
});

test('shown names are different from each other and keep to the format', () => {
  const names = knownSets().map(setName);
  assert.equal(new Set(names).size, names.length);
  for (const s of knownSets()) {
    const n = setName(s);
    assert.match(n, /^[^()]+$/, n);
    if (yearHeld(s)) assert.ok(n.includes(yearHeld(s)), `${n} should say ${yearHeld(s)}`);
    const url = packetsUrl(s);
    if (url) assert.equal(new URL(url).protocol, 'https:', s);
  }
});

test('names carry the number and the year held', () => {
  assert.equal(setName('BASH'), 'BASH 2025');
  assert.equal(setName('AVES 2026'), 'AVES 2 2026');
  assert.equal(setName('DOE MS Set 14'), 'DOE MS Set 14 2020');
  assert.equal(setName('MIT 2025'), 'MIT 2025');
  assert.equal(setName('Some New Set'), 'Some New Set');
  assert.equal(setName('constructor'), 'constructor');
  assert.equal(packetsUrl('Some New Set'), '');
  assert.equal(sourceText({ set: 'BASH', round: '3', num: '14' }), 'BASH 2025, Round 3, #14');
  assert.equal(sourceText({ set: '', round: 'RR1', num: '' }), 'RR1');
});

test('a packet is found by the bank name and by the shown one', () => {
  assert.ok(setMatches('DASONI 2 2025', 'dasoni 2 2025'));
  assert.ok(setMatches('DASONI 2 2025', '2026'));
  assert.ok(setMatches('Packets 2026', 'yale'));
  assert.ok(!setMatches('BASH', 'mit'));
});

test('questions sort by the year held; lists follow the shown names', () => {
  const row = { type: 'TOSS-UP', subject: 'Biology', format: 'Short Answer', question: 'Which organ pumps blood?', answer: 'HEART' };
  const q = (set, year = '') => normalizeRow({ ...row, set, year, round: '1', num: '1', id: set });
  assert.equal(q('DASONI 2 2025', '2025').year, '2026');
  assert.equal(q('BASH').year, '2025');
  assert.equal(q('MIT 2023', '2023').year, '2023');
  const list = facets([q('Packets 2026'), q('MIT 2023'), q('BASH')]).sets.map(([s]) => s);
  assert.deepEqual(list, ['BASH', 'MIT 2023', 'Packets 2026']);
  assert.ok(compareSets('DOE Set 2', 'DOE Set 10') < 0);
});

test('packets come newest first, oldest first or A–Z; no year after the rest, DOE and practice banks last', () => {
  const years = new Map([['Practice: ScibowlDB', 2015], ['DOE Set 2', 2012], ['DOE Set 10', 2016], ['GWHS', 0], ['MIT 2024', 2024], ['BASIS Peoria', 0],
    ['Texas 2026', 2026], ['AVES 2026', 2026], ['DOE CSUN Regionals', 0]]);
  assert.deepEqual(orderPackets(years), ['AVES 2026', 'Texas 2026', 'MIT 2024', 'BASIS Peoria', 'GWHS', 'DOE Set 10', 'DOE Set 2', 'DOE CSUN Regionals', 'Practice: ScibowlDB']);
  assert.deepEqual(orderPackets(years, 'old').slice(0, 7), ['MIT 2024', 'AVES 2026', 'Texas 2026', 'BASIS Peoria', 'GWHS', 'DOE Set 2', 'DOE Set 10']);
  assert.deepEqual(orderPackets(years, 'set').slice(0, 6), ['AVES 2026', 'BASIS Peoria', 'GWHS', 'MIT 2024', 'Texas 2026', 'DOE CSUN Regionals']);
});
