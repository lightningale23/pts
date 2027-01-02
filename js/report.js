// "Report" on a question: a short form whose answers become a GitHub issue on the site's repo
// (label `question-report`), sent through the Worker at CONFIG.reportApi so players need no
// GitHub account. If the Worker can't be reached, the player can open the same issue on GitHub.
// Reports for a question that already has an open issue are added to it as a comment.
import { $, el, store, NO_AUTOCORRECT } from './util.js';
import { CONFIG } from './config.js';
import { plainText } from './text.js';
import { sourceText } from './sets.js';
import { categoriesOf } from './questions.js';
import { ACCOUNT_KEY } from './sync.js';

const KEY = 'pts.reported.v1';   // { [questionId]: time reported }, so the button can say "Reported"

export const REASONS = [
  ['answer', 'The answer is wrong, or should accept another answer'],
  ['ruling', 'My answer was ruled wrong (or right) by mistake'],
  ['text', 'Typo, missing words or garbled text'],
  ['math', 'Math, formulas or symbols look broken'],
  ['choices', 'The answer choices are wrong or missing'],
  ['picture', 'It needs a picture or diagram that isn\'t shown'],
  ['category', 'Wrong subject or subcategory'],
  ['other', 'Something else'],
];
const REASON_LABEL = Object.fromEntries(REASONS);

export function wasReported(id) { return !!(store.get(KEY, {}) || {})[id]; }
// What this person reported, for the Account page (follows the account): { [questionId]: {at, issue, reason, comp, src} }
const MINE = 'pts.myReports.v1';
const NAMED = 'pts.reportName.v1';       // "Put my username on it", as last chosen
const account = () => { const a = store.get(ACCOUNT_KEY, null); return a?.token ? a : null; };
export function myReports() {
  const mine = store.get(MINE, {}) || {};
  // ones from before this list was kept: only the question and the time
  const older = Object.entries(store.get(KEY, {}) || {}).filter(([id]) => !mine[id]).map(([id, at]) => [id, { at }]);
  return [...Object.entries(mine), ...older].map(([id, r]) => ({ id, ...r })).sort((a, b) => b.at - a.at);
}
function keepMine(p, issue) {
  const mine = { ...(store.get(MINE, {}) || {}), [p.id]: { at: Date.now(), issue, reason: p.reason, comp: p.comp, src: [p.q.set, p.q.round, p.q.num].join('|') } };
  store.set(MINE, Object.fromEntries(Object.entries(mine).sort((a, b) => b[1].at - a[1].at).slice(0, 300)));
}
// → (report) → {number, state: open | fixed | closed} or null, from the site's public issues. GitHub allows 60 looks an
// hour from one network, so an answer is kept for 10 minutes.
const SEEN = 'pts.reports.issues.v1';
export async function reportStates() {
  let list = null;
  try { const c = JSON.parse(sessionStorage.getItem(SEEN)); if (Date.now() - c.at < 600e3) list = c.list; } catch { /* none kept */ }
  if (!list) {
    list = [];
    for (let page = 1; page <= 5; page++) {
      const r = await fetch(`https://api.github.com/repos/${CONFIG.repo}/issues?labels=question-report&state=all&per_page=100&page=${page}`, { headers: { accept: 'application/vnd.github+json' } });
      if (!r.ok) throw new Error(`GitHub ${r.status}`);
      const got = await r.json();
      list.push(...got.map(i => ({ n: i.number, id: /^Question (\w+):/.exec(i.title)?.[1] || '', s: i.state === 'open' ? 'open' : i.state_reason === 'not_planned' ? 'closed' : 'fixed', end: Date.parse(i.closed_at) || 0 })));
      if (got.length < 100) break;
    }
    try { sessionStorage.setItem(SEEN, JSON.stringify({ at: Date.now(), list })); } catch { /* full */ }
  }
  return rep => stateOf(rep, list);
}
export function stateOf(rep, list) {
  // by its number, else the issue about that question that was still open when it was reported
  const i = (rep.issue && list.find(x => x.n === rep.issue)) || list.filter(x => x.id === rep.id && (x.s === 'open' || x.end > rep.at)).at(-1);
  return i ? { number: i.n, state: i.s } : null;
}

function markReported(id) {
  const all = store.get(KEY, {}) || {};
  all[id] = Date.now();
  // keep the newest 500
  const keep = Object.entries(all).sort((a, b) => b[1] - a[1]).slice(0, 500);
  store.set(KEY, Object.fromEntries(keep));
}

const cut = (s, n) => { s = String(s ?? ''); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
function currentComp() {
  try { return new URLSearchParams(location.search).get('comp') || store.get('pts.comp', CONFIG.defaultCompetition || 'sb'); }
  catch { return 'sb'; }
}

// A link that opens the Questions page on this question (Share button). The competition is
// always named, so an OSB question opens in OSB even for someone whose site is set to SB.
export function questionLink(q, comp = currentComp()) {
  const u = new URL(location.href);
  u.search = '';
  u.searchParams.set('comp', comp);
  u.hash = `questions?id=${encodeURIComponent(q.id)}`;
  return u.toString();
}

// What gets sent: enough to find the question (its ID) and to read the problem without the site.
export function reportPayload(q, { reason, comment = '', given = '', ruled = '', where = 'practice', comp, want } = {}) {
  return {
    v: 1,
    id: q.id,
    comp: comp || currentComp(),
    reason,
    comment: cut(comment.trim(), 1000),
    given: given ? cut(given, 200) : '',
    ruled: ruled || '',
    where,
    ...(reason === 'category' && want?.subject ? { want: { subject: want.subject, subcategory: want.subcategory || '' } } : {}),
    q: {
      set: q.set || '', round: q.round || '', num: q.num || '', type: q.type || '', format: q.format || '',
      subject: q.subject || '', subcategory: q.subcat || q.subcategory || '',
      question: cut(q.question, 1500),
      choices: (q.choices || []).map(c => cut(c, 200)),
      answer: cut(q.choices && q.answerLetter ? `${q.answerLetter}) ${q.answerText}` : q.answer, 300),
      image: q.image || '',
    },
  };
}

export function issueTitle(p) {
  const src = [p.q.set, p.q.round ? (/^\d+$/.test(p.q.round) ? `R${p.q.round}` : p.q.round) : '', p.q.num ? `#${p.q.num}` : ''].filter(Boolean).join(' ');
  return cut(`Question ${p.id}: ${REASON_LABEL[p.reason] || p.reason}${src ? ` (${src})` : ''}`, 200);
}

// Where the player says the question belongs: "Chemistry, Organic Chemistry"
export const wantText = w => [w?.subject, w?.subcategory].filter(Boolean).join(', ');

// The same issue, opened by the player on GitHub (needs a GitHub account).
export function githubIssueUrl(p) {
  const body = [
    `**Problem:** ${REASON_LABEL[p.reason] || p.reason}`,
    p.want ? `**Should be:** ${wantText(p.want)}` : '',
    p.comment ? `**Details:** ${p.comment}` : '',
    p.given ? `**Their answer:** "${p.given}"${p.ruled ? ` (ruled ${p.ruled})` : ''}` : '',
    '',
    `Question \`${p.id}\` (${p.comp.toUpperCase()}): ${[p.q.set, p.q.round && `Round ${p.q.round}`, p.q.num && `#${p.q.num}`].filter(Boolean).join(', ')}`,
    `> ${plainText(cut(p.q.question, 600)).replace(/\n/g, '\n> ')}`,
    `Answer: ${p.q.answer}`,
    '',
    '```json',
    JSON.stringify({ ...p, q: { ...p.q, question: cut(p.q.question, 600) } }),
    '```',
  ].filter(s => s !== '').join('\n');
  const repo = CONFIG.repo || 'lightningale23/pts';
  return `https://github.com/${repo}/issues/new?labels=question-report&title=${encodeURIComponent(issueTitle(p))}&body=${encodeURIComponent(body)}`;
}

export async function sendReport(p) {
  if (!CONFIG.reportApi) throw new Error('no report address');
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl && setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(CONFIG.reportApi, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p), signal: ctl?.signal,
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok || !out.ok) throw new Error(out.error || `HTTP ${r.status}`);
    return out;
  } finally { clearTimeout(timer); }
}

// "Wrong subject or subcategory": one dropdown of everywhere the question could go, its own subject first.
// Values are "Subject|Subcategory" ("Subject|" = that subject, subcategory not known).
function categoryPick(q) {
  const cats = categoriesOf(currentComp()).sort((a, b) => (b[0] === q.subject) - (a[0] === q.subject));
  const names = cats.flatMap(([s, subs]) => [s, ...subs]);
  const plain = n => names.indexOf(n) === names.lastIndexOf(n);   // "Physics" is also one of Energy's
  return el('select', { id: 'report-want', 'aria-label': 'Where it should be' },
    el('option', { value: '' }, 'Should be…'),
    cats.map(([s, subs]) => el('optgroup', { label: s },
      subs.map(n => {
        const now = s === q.subject && n === (q.subcat || q.subcategory);
        return el('option', { value: `${s}|${n}`, disabled: now }, `${plain(n) ? n : `${s}: ${n}`}${now ? ' (now)' : ''}`);
      }),
      s === q.subject ? null : el('option', { value: `${s}|` }, subs.length ? `${s}: not sure which` : s))));
}

// The report form, in the site's dialog. onDone() runs after a report is sent.
export function openReport(q, { given = '', ruled = '', where = 'practice', onDone } = {}) {
  if (!q?.id) return;
  const d = $('#dialog');
  const reasons = REASONS.filter(([k]) => (k !== 'ruling' || given) && (k !== 'choices' || q.format === 'mc'));
  const form = el('form', { class: 'report-form', method: 'dialog' });
  const comment = el('textarea', {
    ...NO_AUTOCORRECT, autocapitalize: 'sentences', id: 'report-comment', rows: 3, maxlength: 1000,
    placeholder: 'What’s wrong? For example: “should also accept ATP” or “choice Y is cut off”.',
  });
  const status = el('p', { class: 'report-status', role: 'status' });
  const me = account();
  const named = me?.me?.username ? el('label', { class: 'check report-named' },
    el('input', { type: 'checkbox', checked: !!store.get(NAMED, false) }), ` Put my username (${me.me.username}) on it. Reports are public on GitHub.`) : null;
  const send = el('button', { class: 'btn primary', type: 'submit' }, 'Send report');
  const src = sourceText(q);
  const want = categoryPick(q);
  want.hidden = true;
  form.append(...[
    el('h2', {}, 'Report a problem'),
    el('p', { class: 'meta' }, `${q.subject || ''} ${q.type === 'bonus' ? 'bonus' : 'toss-up'}${src ? `, ${src}` : ''} (ID ${q.id})`),
    el('fieldset', { class: 'report-reasons' }, el('legend', { class: 'sr-only' }, 'What’s wrong?'),
      reasons.flatMap(([k, label]) => [el('label', {},
        el('input', { type: 'radio', name: 'reason', value: k, required: true, checked: k === 'ruling' && ruled === 'wrong' }),
        ' ', label), k === 'category' ? want : null])),
    el('label', { class: 'report-comment-label', for: 'report-comment' }, 'Details (optional)'),
    comment,
    given ? el('p', { class: 'meta' }, `Your answer “${given}” is sent with the report.`) : null,
    named,
    status,
    el('div', { class: 'actions' },
      el('button', { class: 'btn', type: 'button', onclick: () => d.close() }, 'Cancel'),
      send)].filter(Boolean));
  form.addEventListener('change', () => { want.hidden = form.querySelector('input[name=reason]:checked')?.value !== 'category'; });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const reason = form.querySelector('input[name=reason]:checked')?.value;
    if (!reason) { status.textContent = 'Pick what’s wrong first.'; return; }
    if (reason === 'other' && !comment.value.trim()) { status.textContent = 'Say what’s wrong in the details box.'; comment.focus(); return; }
    const [subject, subcategory] = want.value.split('|');
    const p = reportPayload(q, { reason, comment: comment.value, given, ruled, where, want: { subject, subcategory } });
    const withName = !!named?.querySelector('input').checked;
    if (named) store.set(NAMED, withName);
    send.disabled = true;
    status.textContent = 'Sending…';
    try {
      const sent = await sendReport(withName ? { ...p, account: { uid: me.uid, token: me.token } } : p);
      markReported(q.id);
      keepMine(p, sent.issue);
      try { sessionStorage.removeItem(SEEN); } catch { /* ignore */ }
      onDone?.();
      form.replaceChildren(el('h2', {}, 'Thanks!'),
        el('p', {}, 'Your report was sent. It will be looked at and the question fixed.',
          me ? ' You can see what happened to it on your account page.' : ''),
        el('div', { class: 'actions' }, el('button', { class: 'btn primary', type: 'button', onclick: () => d.close() }, 'Close')));
    } catch {
      send.disabled = false;
      status.replaceChildren('Couldn’t send the report from here. ',
        el('a', { href: githubIssueUrl(p), target: '_blank', rel: 'noopener', onclick: () => { markReported(q.id); onDone?.(); } }, 'Open it on GitHub instead'),
        ' (needs a free GitHub account).');
    }
  });
  d.replaceChildren(form);
  d.showModal();
}
