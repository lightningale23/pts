import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseQuestions, mcKey } from '../js/questions.js';

const BANKS = ['data/questions.csv', 'data/doe-questions.csv', 'data/practice-questions.csv', 'data/osb-questions.csv', 'data/visual-bonuses.csv'];

test('joke rounds the owner removed stay out of the banks (Princess Anne, Roundshare 2024)', () => {
  for (const file of BANKS) {
    const qs = parseQuestions(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
    const jokes = qs.filter(q => /princess\s*anne/i.test(q.round));
    assert.equal(jokes.length, 0, `${file}: ${jokes.map(q => q.id).join(' ')}`);
  }
});

test('secret questions (Konami code on Help): their own file, none in the main bank, every one rated', async () => {
  const { CONFIG } = await import('../js/config.js');
  const files = CONFIG.competitions.sb.secretFiles;
  assert.deepEqual(files, ['data/secret-questions.csv']);
  const read = f => parseQuestions(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
  const secret = read(files[0]);
  assert.ok(secret.length >= 50, `${secret.length} secret questions`);
  const main = new Set(BANKS.flatMap(f => read(f).map(q => q.id)));
  assert.deepEqual(secret.filter(q => main.has(q.id)).map(q => q.id), []);
  for (const id of ['w3p386', '1q7den9', 'tz2h2z', 'cep0vg']) assert.ok(secret.some(q => q.id === id), id);
  assert.equal(secret.filter(q => q.subject === 'Jokes').length, 9);   // their own categories
  assert.equal(secret.filter(q => q.subject === 'Philosophy').length, secret.length - 9);
  const lines = readFileSync(new URL('../data/difficulty.csv', import.meta.url), 'utf8').split(/\r?\n/);
  const rated = new Set(lines.map(l => l.split(',')[0]));
  assert.deepEqual(secret.filter(q => !rated.has(q.id)).map(q => q.id), []);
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

test('no \\ce{...} in the banks: the site\'s KaTeX has no mhchem, so it would show as an error', () => {
  for (const f of ['questions', 'doe-questions', 'practice-questions', 'osb-questions', 'visual-bonuses', 'secret-questions']) {
    assert.ok(!readFileSync(new URL(`../data/${f}.csv`, import.meta.url), 'utf8').includes('\\ce{'), f);
  }
});

test('questions missing a picture or an equation (CONFIG.hiddenIds) stay in the bank file but off the site', async () => {
  const { CONFIG } = await import('../js/config.js');
  const { loadQuestions } = await import('../js/questions.js');
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(readFileSync(new URL('../data/questions.csv', import.meta.url), 'utf8'));
  try {
    const cfg = { ...CONFIG, bankFiles: ['data/questions.csv'], sheetCsvUrl: '', sheetId: '' };
    const all = new Set((await loadQuestions({ ...cfg, hiddenIds: [] })).questions.map(q => q.id));
    const shown = new Set((await loadQuestions(cfg)).questions.map(q => q.id));
    assert.equal(CONFIG.hiddenIds.length, 10);
    for (const id of CONFIG.hiddenIds) assert.ok(all.has(id) && !shown.has(id), id);
    assert.equal(shown.size, all.size - CONFIG.hiddenIds.length);
    // these make sense without their picture (owner, 2026-12-25)
    for (const id of ['1g0s7k5', '1i8ad5x', 'ungkgw', 'z4l6b6', '3hu2lv']) assert.ok(shown.has(id), id);
  } finally { globalThis.fetch = real; }
});
