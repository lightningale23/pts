import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseQuestions, mcKey } from '../js/questions.js';

const BANKS = ['data/questions.csv', 'data/osb-questions.csv', 'data/visual-bonuses.csv'];

test('joke rounds the owner removed stay out of the banks (Princess Anne, Roundshare 2024)', () => {
  for (const file of BANKS) {
    const qs = parseQuestions(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
    const jokes = qs.filter(q => /princess\s*anne/i.test(q.round));
    assert.equal(jokes.length, 0, `${file}: ${jokes.map(q => q.id).join(' ')}`);
  }
});

test('a minus sign after the answer letter stays (report #40: "Z) -2" was shown as "Z) 2")', () => {
  const choices = ['1', '2', '-1', '-2'];
  assert.deepEqual(mcKey('Z) -2', choices), { letter: 'Z', text: '-2' });
  assert.deepEqual(mcKey('X) - 1/2', ['0', '-1/2', '1', '2']), { letter: 'X', text: '- 1/2' });
  assert.deepEqual(mcKey('W - ARGON', ['Argon', 'Iron', 'Tin', 'Lead']), { letter: 'W', text: 'ARGON' });
  assert.deepEqual(mcKey('(Y)', choices), { letter: 'Y', text: '-1' });
  assert.equal(mcKey('Water', choices), null);
  const neg = s => /^[-\u2212\u2013]/.test(String(s).trim());
  for (const file of BANKS) {
    const qs = parseQuestions(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
    const bad = qs.filter(q => q.choices && q.answerLetter && neg(q.choices['WXYZ'.indexOf(q.answerLetter)] || '') !== neg(q.answerText));
    assert.equal(bad.length, 0, `${file}: ${bad.map(q => q.id).join(' ')}`);
  }
});
