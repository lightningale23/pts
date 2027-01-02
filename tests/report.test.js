import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { categoriesOf } from '../js/questions.js';
import { reportPayload, githubIssueUrl, stateOf } from '../js/report.js';
import { cleanReport, reportBody, issueTitle, handleReport } from '../worker/presence/src/report.js';

const q = {
  id: 'abc123', set: 'MIT 2025', round: '3', num: '12', type: 'tossup', format: 'mc', subject: 'Chemistry',
  question: 'Which is a noble gas?', choices: ['Argon', 'Iron', 'Tin', 'Lead'], answerLetter: 'W', answerText: 'Argon',
};

test('a report carries the question ID, the problem and the player answer', () => {
  const p = reportPayload(q, { reason: 'ruling', comment: '  should accept Ar ', given: 'Ar', ruled: 'wrong', comp: 'sb' });
  assert.equal(p.id, 'abc123');
  assert.equal(p.comment, 'should accept Ar');
  assert.equal(p.q.answer, 'W) Argon');
  const r = cleanReport(JSON.parse(JSON.stringify(p)));
  assert.equal(issueTitle(r), 'Question abc123: My answer was ruled wrong (or right) by mistake (MIT 2025 R3 #12)');
  const body = reportBody(r);
  assert.match(body, /\*\*Their answer:\*\* Ar \(ruled wrong\)/);
  assert.match(body, /> W\) Argon/);
  // the JSON block at the end reads back as the report
  const json = body.split('```json\n')[1].split('\n```')[0];
  assert.deepEqual(JSON.parse(json), r);
  assert.match(githubIssueUrl(p), /^https:\/\/github\.com\/lightningale23\/pts\/issues\/new\?labels=question-report&title=Question%20abc123/);
});

test('reports are checked and cleaned before they become issues', () => {
  assert.equal(cleanReport({ id: 'abc123', reason: 'nonsense' }), null);
  assert.equal(cleanReport({ id: '../x', reason: 'text' }), null);
  const r = cleanReport({ id: 'abc123', reason: 'other', comment: 'hi @someone ```', q: { question: 'x' } });
  assert.ok(!r.comment.includes('@s'), 'no @mentions');
  assert.ok(!reportBody(r).split('```json\n')[1].split('\n```')[0].includes('`'), 'the JSON block stays closed');
});

test('a second report on the same question is added to its open issue', async () => {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    calls.push([init.method || 'GET', url.replace('https://api.github.com/repos/lightningale23/pts', '')]);
    if (url.includes('/issues?')) return new Response(JSON.stringify([{ number: 7, title: 'Question abc123: Typo' }]));
    return new Response(JSON.stringify({ number: 7 }), { status: 201 });
  };
  try {
    const req = new Request('https://w/report', { method: 'POST', body: JSON.stringify(reportPayload(q, { reason: 'text', comp: 'sb' })) });
    const res = await handleReport(req, { GITHUB_TOKEN: 't' }, 'https://lightningale23.github.io', async () => true);
    assert.deepEqual(await res.json(), { ok: true, issue: 7, added: true });
    assert.deepEqual(calls[1], ['POST', '/issues/7/comments']);
    const limited = await handleReport(new Request('https://w/report', { method: 'POST', body: JSON.stringify(reportPayload(q, { reason: 'text' })) }),
      { GITHUB_TOKEN: 't' }, '', async () => false);
    assert.equal(limited.status, 429);
  } finally { globalThis.fetch = realFetch; }
});

test('a username goes on a report only after the account server says whose it is, and the sign-in never does', async () => {
  const sent = [], realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (init.method === 'POST') sent.push(init.body);
    return new Response(JSON.stringify(init.method === 'POST' ? { number: 9 } : []));
  };
  const send = (extra, who) => handleReport(new Request('https://w/report', { method: 'POST', body: JSON.stringify({ ...reportPayload(q, { reason: 'text', comp: 'sb' }), ...extra }) }),
    { GITHUB_TOKEN: 't' }, '', async () => true, who);
  try {
    await send({ account: { uid: 'u1', token: 'u1.secret' } }, async a => (a.token === 'u1.secret' ? 'ann' : ''));
    await send({ from: 'faker', account: { uid: 'u1', token: 'wrong' } }, async () => '');
    await send({ from: 'faker' }, async () => 'nobody asked');
    assert.equal((await send({ account: {} }, async () => { throw new Error('down'); })).status, 200);
  } finally { globalThis.fetch = realFetch; }
  assert.match(JSON.parse(sent[0]).body, /\*\*From:\*\* ann\n/);
  assert.equal(sent.length, 4);
  for (const s of sent) assert.ok(!/secret|faker|u1/.test(s));
  for (const s of sent.slice(1)) assert.ok(!s.includes('From:'));
});

test('what became of a report: by its issue number, or for older ones by the question and the time', () => {
  const list = [{ n: 30, id: 'abc', s: 'open', end: 0 }, { n: 20, id: 'abc', s: 'fixed', end: 500 }, { n: 10, id: 'abc', s: 'closed', end: 100 }];
  assert.deepEqual(stateOf({ id: 'abc', at: 50, issue: 10 }, list), { number: 10, state: 'closed' });
  assert.deepEqual(stateOf({ id: 'abc', at: 300 }, list), { number: 20, state: 'fixed' });
  assert.deepEqual(stateOf({ id: 'abc', at: 900 }, list), { number: 30, state: 'open' });
  assert.equal(stateOf({ id: 'zzz', at: 1 }, list), null);
});

test('a wrong-category report carries where the question should be', () => {
  const p = reportPayload(q, { reason: 'category', want: { subject: 'Physics', subcategory: 'Optics' }, comp: 'sb' });
  const r = cleanReport(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(r.want, { subject: 'Physics', subcategory: 'Optics' });
  assert.match(reportBody(r), /\*\*Should be:\*\* Physics, Optics\n/);
  assert.match(decodeURIComponent(githubIssueUrl(p)), /\*\*Should be:\*\* Physics, Optics/);
  // nothing picked, or another problem picked after it
  assert.ok(!('want' in cleanReport(reportPayload(q, { reason: 'category', want: { subject: '' } }))));
  assert.ok(!('want' in cleanReport({ ...p, reason: 'text' })));
  assert.ok(!('want' in reportPayload(q, { reason: 'text', want: { subject: 'Physics' } })));
});

test('the categories to pick from are the importer\'s, for each competition', () => {
  const py = readFileSync(new URL('../importer/subcategory_rules.py', import.meta.url), 'utf8');
  const [sb, osb] = py.slice(py.indexOf("'sb': {")).split("'osb': {");
  for (const [comp, src] of [['sb', sb], ['osb', osb]]) {
    const names = Object.fromEntries([...src.matchAll(/'([^']+)': \[([^\]]+)\]/g)].map(([, s, l]) => [s, [...l.matchAll(/'([^']+)'/g)].map(m => m[1])]));
    const got = categoriesOf(comp).filter(([, l]) => l.length);
    assert.equal(got.length, Object.keys(names).length);
    for (const [s, l] of got) assert.deepEqual([...l].sort(), names[s].sort(), `${comp} ${s}`);
  }
});
