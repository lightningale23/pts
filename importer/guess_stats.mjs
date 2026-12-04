// Guessing stats: how often each multiple-choice letter (W X Y Z) is the answer, and which
// answers "identify all" (select-all) and ordering ("rank the following") questions tend to
// have, overall and by subject. For when you have no idea: the report ends with a cheat sheet.
//
//   node importer/guess_stats.mjs [--out FILE.md] [--min N]
//
// Reads data/questions.csv + data/visual-bonuses.csv (Science Bowl) and data/osb-questions.csv
// (Ocean Science Bowl) with the site's own parser (js/questions.js), and finds select-all and
// ordering questions the same way the touch-screen number buttons do (listPick in js/text.js).
// --min: smallest group shown in per-subject tables (default 30). Prints the report, or
// writes it to FILE.md.
import { readFileSync, writeFileSync } from 'node:fs';

globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
const js = new URL('../js/', import.meta.url);
const { parseQuestions } = await import(new URL('questions.js', js));
const { listPick } = await import(new URL('text.js', js));
const root = new URL('../', import.meta.url);

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const OUT = opt('--out', null);
const MIN = Number(opt('--min', 30));

const load = (file, comp) => parseQuestions(readFileSync(new URL(file, root), 'utf8')).map(q => ({ ...q, comp }));
const bank = [
  ...load('data/questions.csv', 'SB'),
  ...load('data/visual-bonuses.csv', 'SB'),
  ...load('data/osb-questions.csv', 'OSB'),
];

// ── statistics helpers ──────────────────────────────────────────────────
const LETTERS = ['W', 'X', 'Y', 'Z'];
const pct = (a, b) => (b ? (100 * a / b).toFixed(1) : '–');
const count = (xs, key) => { const m = new Map(); for (const x of xs) { const k = key(x); m.set(k, (m.get(k) || 0) + 1); } return m; };
// Complementary error function (Numerical Recipes erfcc, |error| < 1.2e-7).
function erfc(x) {
  const z = Math.abs(x), t = 1 / (1 + z / 2);
  const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806
    + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? r : 2 - r;
}
// p-value of a chi-square statistic with 3 degrees of freedom (4 letters vs. even odds).
const chi3p = x => erfc(Math.sqrt(x / 2)) + Math.sqrt(2 * x / Math.PI) * Math.exp(-x / 2);
function letterTest(counts) {
  const n = counts.reduce((a, b) => a + b, 0);
  const e = n / 4;
  const chi = counts.reduce((s, c) => s + (c - e) ** 2 / e, 0);
  return { n, p: n ? chi3p(chi) : 1 };
}
// p-value of a chi-square statistic with k degrees of freedom: Q(k/2, x/2), the regularized upper
// incomplete gamma function (series below a+1, continued fraction above; Numerical Recipes).
function lnGamma(z) {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let x = z, y = z, t = x + 5.5, ser = 1.000000000190015;
  t -= (x + 0.5) * Math.log(t);
  for (const k of c) ser += k / ++y;
  return -t + Math.log(2.5066282746310005 * ser / x);
}
function gammaQ(a, x) {
  if (x <= 0) return 1;
  if (x < a + 1) {
    let sum = 1 / a, del = sum, ap = a;
    for (let i = 0; i < 500 && Math.abs(del) > Math.abs(sum) * 1e-12; i++) { del *= x / ++ap; sum += del; }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - lnGamma(a));
  }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a); b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return Math.exp(-x + a * Math.log(x) - lnGamma(a)) * h;
}
// Counts against an even spread → { n, p }.
function evenTest(counts) {
  const n = counts.reduce((a, b) => a + b, 0), e = n / counts.length;
  const chi = counts.reduce((s, c) => s + (c - e) ** 2 / e, 0);
  return { n, p: n ? gammaQ((counts.length - 1) / 2, chi / 2) : 1 };
}
const fmtP = p => (p < 0.001 ? '<0.001' : p.toFixed(3));
const verdict = p => (p < 0.001 ? 'real bias' : p < 0.05 ? 'slight bias' : 'no real bias');
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map((h, i) => (i ? '---:' : '---')).join('|')}|`,
  ...rows.map(r => `| ${r.join(' | ')} |`)].join('\n');

const out = [];
const say = (...lines) => out.push(...lines);

// ── multiple choice ─────────────────────────────────────────────────────
const mc = bank.filter(q => q.choices && LETTERS.includes(q.answerLetter));
const letterCounts = qs => LETTERS.map(l => qs.filter(q => q.answerLetter === l).length);
const bestLetter = c => LETTERS[c.indexOf(Math.max(...c))];
function letterRow(label, qs) {
  const c = letterCounts(qs);
  const { n, p } = letterTest(c);
  return [label, n, ...c.map(x => `${pct(x, n)}%`), bestLetter(c), fmtP(p), verdict(p)];
}
const LHEAD = ['Group', 'Questions', 'W', 'X', 'Y', 'Z', 'Most often', 'p', 'Verdict'];
const bySubject = (qs, comp) => [...count(qs.filter(q => q.comp === comp), q => q.subject)]
  .filter(([, n]) => n >= MIN).sort((a, b) => b[1] - a[1]).map(([s]) => s);

say('# Guessing stats: W X Y Z and "identify all" questions', '',
  `Generated by \`node importer/guess_stats.mjs\` from ${bank.length.toLocaleString('en')} questions `
  + `(${mc.length.toLocaleString('en')} multiple choice). The p-value tests whether the letters could just be evenly `
  + 'spread (25% each) by chance: under 0.05 means the lean is probably real, but even a real lean is only a few '
  + 'points over 25%. Know the answer first; these are for when you truly have no idea.', '',
  '## 1. Multiple choice: which letter is right', '');

const sbMC = mc.filter(q => q.comp === 'SB'), osbMC = mc.filter(q => q.comp === 'OSB');
const norm = s => String(s || '').trim();
// Choices that are all numbers ("Four numbers" below).
const num = s => { const m = norm(s).replace(/[$,]/g, '').replace(/\\times\s*10\^\{?(-?\d+)\}?/, 'e$1').match(/^-?\d*\.?\d+(?:e-?\d+)?/i); return m ? Number(m[0]) : NaN; };
const numeric = mc.filter(q => q.choices.every(c => Number.isFinite(num(c))) && new Set(q.choices.map(num)).size === 4);
const isNumeric = new Set(numeric);
say(table(LHEAD, [
  letterRow('**All**', mc),
  letterRow('Science Bowl', sbMC),
  letterRow('Ocean Science Bowl', osbMC),
  letterRow('SB toss-ups', sbMC.filter(q => q.type === 'tossup')),
  letterRow('SB bonuses', sbMC.filter(q => q.type === 'bonus')),
  letterRow('SB high school', sbMC.filter(q => q.level === 'HS')),
  letterRow('SB middle school', sbMC.filter(q => q.level === 'MS')),
  letterRow('SB, choices all numbers', sbMC.filter(q => isNumeric.has(q))),
  letterRow('SB, choices not all numbers', sbMC.filter(q => !isNumeric.has(q))),
])), say('');

say('### By subject (Science Bowl)', '', table(LHEAD, bySubject(mc, 'SB').map(s => letterRow(s, sbMC.filter(q => q.subject === s))))), say('');
say('### By subject (Ocean Science Bowl)', '', table(LHEAD, bySubject(mc, 'OSB').map(s => letterRow(s, osbMC.filter(q => q.subject === s))))), say('');

// Per set: which tournaments lean hardest (writers have habits).
const sets = [...count(sbMC, q => q.set)].filter(([, n]) => n >= 100).map(([s]) => {
  const qs = sbMC.filter(q => q.set === s), c = letterCounts(qs), { n, p } = letterTest(c);
  return { s, n, c, p };
}).sort((a, b) => a.p - b.p);
say('### Sets that lean the most (Science Bowl, 100+ MC questions)', '',
  'Writers have habits: a set with a strong lean is worth knowing if you play it, or more of the same writers.', '',
  table(LHEAD, sets.slice(0, 12).map(({ s, n, c, p }) => [s, n, ...c.map(x => `${pct(x, n)}%`), bestLetter(c), fmtP(p), verdict(p)])), '',
  `${sets.filter(x => x.p < 0.05).length} of ${sets.length} sets with 100+ MC questions have a lean at p < 0.05 `
  + `(about ${Math.round(sets.length * 0.05)} would by pure chance).`, '');

// Option-based tells: things you can see in the choices themselves.
const isAllAbove = s => /^(all|both)\b.*\b(above|of these|of them|choices)\b|^all of the (above|preceding)/i.test(norm(s));
const isNoneAbove = s => /^(none|neither)\b.*\b(above|of these|of them|choices)\b|^none of the (above|preceding)/i.test(norm(s));
const tell = (label, qs, isRight, chance) => {
  const k = qs.filter(isRight).length;
  return [label, qs.length, `${pct(k, qs.length)}%`, chance];
};
const withAll = mc.filter(q => q.choices.some(isAllAbove));
const withNone = mc.filter(q => q.choices.some(isNoneAbove));
// Longest option (by visible length, a clear winner: 20% longer than the next).
const vis = s => norm(s).replace(/\$|\\[a-z]+|[{}^_]/gi, '').length;
const clearLongest = q => { const L = q.choices.map(vis), s = [...L].sort((a, b) => b - a); return s[0] >= 1.2 * s[1] && s[1] > 0 ? L.indexOf(s[0]) : -1; };
const clearShortest = q => { const L = q.choices.map(vis), s = [...L].sort((a, b) => a - b); return s[1] >= 1.2 * s[0] && s[0] > 0 ? L.indexOf(s[0]) : -1; };
const hasLongest = mc.filter(q => clearLongest(q) >= 0);
const hasShortest = mc.filter(q => clearShortest(q) >= 0);
const rankCounts = [0, 0, 0, 0];
for (const q of numeric) {
  const v = q.choices.map(num), sorted = [...v].sort((a, b) => a - b);
  rankCounts[sorted.indexOf(v[LETTERS.indexOf(q.answerLetter)])]++;
}
// "NOT / EXCEPT / LEAST" questions: is the odd one out somewhere special?
const negative = mc.filter(q => /\b(NOT|EXCEPT|LEAST)\b/.test(q.question));
// Repeated words: the option sharing the most words with the other three (the "centre" of the distractors).
const words = s => new Set(norm(s).toLowerCase().match(/[a-z]{3,}/g) || []);
const centre = q => {
  const W = q.choices.map(words);
  const score = W.map((w, i) => W.reduce((s, o, j) => s + (i === j ? 0 : [...w].filter(x => o.has(x)).length), 0));
  const best = Math.max(...score);
  return best > 0 && score.filter(x => x === best).length === 1 ? score.indexOf(best) : -1;
};
const hasCentre = mc.filter(q => q.choices.every(c => words(c).size >= 2) && centre(q) >= 0);
say('### Tells in the choices', '',
  table(['When the choices have…', 'Questions', 'Right', 'Chance'], [
    tell('"All of the above" (or "both"): it is right', withAll, q => isAllAbove(q.choices[LETTERS.indexOf(q.answerLetter)]), '25%'),
    tell('"None of the above": it is right', withNone, q => isNoneAbove(q.choices[LETTERS.indexOf(q.answerLetter)]), '25%'),
    tell('one clearly longest choice: it is right', hasLongest, q => clearLongest(q) === LETTERS.indexOf(q.answerLetter), '25%'),
    tell('one clearly shortest choice: it is right', hasShortest, q => clearShortest(q) === LETTERS.indexOf(q.answerLetter), '25%'),
    tell('one choice sharing the most words with the others: it is right', hasCentre, q => centre(q) === LETTERS.indexOf(q.answerLetter), '25%'),
  ]), '',
  `**Four numbers as choices** (${numeric.length} questions): the right one is the smallest ${pct(rankCounts[0], numeric.length)}%, `
  + `2nd smallest ${pct(rankCounts[1], numeric.length)}%, 2nd largest ${pct(rankCounts[2], numeric.length)}%, `
  + `largest ${pct(rankCounts[3], numeric.length)}% of the time `
  + `(p ${fmtP(letterTest(rankCounts).p)}).`, '',
  `**"NOT / EXCEPT / LEAST" questions** (${negative.length}): `
  + letterCounts(negative).map((c, i) => `${LETTERS[i]} ${pct(c, negative.length)}%`).join(', ')
  + ` (p ${fmtP(letterTest(letterCounts(negative)).p)}).`, '');

// ── select-all ("identify all") questions ───────────────────────────────
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8 };
const WORDNUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
// The keyed answer's statement numbers in the order written ([] = none, every number = all), or
// null when it isn't a list of the numbers 1..n.
function keyedNumbers(q, n) {
  let a = String(q.answer).toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')   // writer tags, "(ACID AND ESTER)" glosses
    .split(/;|\bor\b|\baccept\b/)[0].trim();
  a = a.replace(/[.!]+$/, '').trim();
  if (/^(all|every)\b|^both( of them)?$/.test(a)) return Array.from({ length: n }, (_, i) => i + 1);
  if (/^(none|neither)\b|^0$|^zero$/.test(a)) return [];
  a = a.replace(/\b(i{1,3}|iv|vi{0,3}|v)\b/g, m => ROMAN[m]).replace(/\b(one|two|three|four|five|six)\b/g, m => WORDNUM[m]);
  a = a.replace(/\b(statements?|numbers?|choices?|and|only|both|just|items?|then)\b|[,&+<>]|->|→/g, ' ').trim();
  if (!/^[\d\s]+$/.test(a) || !a) return null;
  const nums = a.match(/\d+/g).flatMap(t => (t.length > 1 && n <= 9 ? t.split('') : [t])).map(Number);
  return nums.some(k => k < 1 || k > n) ? null : nums;
}
const keyedSet = (q, n) => { const k = keyedNumbers(q, n); return k && [...new Set(k)].sort((x, y) => x - y); };
const show = (set, n) => (set.length === 0 ? 'none' : set.length === n ? 'all' : set.length === 1 ? `${set[0]} only` : set.join(' & '));

const pickQs = bank.filter(q => listPick(q)?.mode === 'all').map(q => ({ q, n: listPick(q).n }));
const sa = [];
let unread = 0;
for (const { q, n } of pickQs) {
  const set = keyedSet(q, n);
  if (set) sa.push({ ...q, n, set, key: show(set, n) }); else unread++;
}
const sizes = [...count(sa, x => x.n)].sort((a, b) => a[0] - b[0]);

say('## 2. "Identify all" (select-all) questions', '',
  `${pickQs.length.toLocaleString('en')} questions ask you to pick all statements that apply from a numbered list `
  + `("Identify all of the following three…", "Which of the following…"); ${sa.length.toLocaleString('en')} have an answer `
  + `that reads as a list of numbers (${unread} keyed some other way are left out). `
  + `They're almost all Science Bowl short answer.`, '');

say('### How many statements are true', '',
  table(['Statements', 'Questions', 'None', '1 true', '2 true', '3 true', '4 true', '5+ true', 'Average true'],
    sizes.filter(([, c]) => c >= 10).map(([n, c]) => {
      const g = sa.filter(x => x.n === n), k = t => g.filter(x => x.set.length === t).length;
      return [n, c, `${pct(k(0), c)}%`, `${pct(k(1), c)}%`, `${pct(k(2), c)}%`, n >= 3 ? `${pct(k(3), c)}%` : '–',
        n >= 4 ? `${pct(k(4), c)}%` : '–', n >= 5 ? `${pct(g.filter(x => x.set.length >= 5).length, c)}%` : '–',
        (g.reduce((s, x) => s + x.set.length, 0) / c).toFixed(2)];
    })), '');

say('### How often each statement is true', '',
  'Is a statement more likely true because of where it sits in the list?', '',
  table(['Statements', '#1', '#2', '#3', '#4', '#5'], sizes.filter(([, c]) => c >= 30).map(([n, c]) => {
    const g = sa.filter(x => x.n === n);
    return [n, ...[1, 2, 3, 4, 5].map(k => (k <= n ? `${pct(g.filter(x => x.set.includes(k)).length, c)}%` : '–'))];
  })), '');

const topKeys = (g, k = 5) => [...count(g, x => x.key)].sort((a, b) => b[1] - a[1]).slice(0, k);
const keyList = (g, k) => topKeys(g, k).map(([key, c]) => `${key} ${pct(c, g.length)}%`).join(', ');
const chanceOf = n => `${(100 / 2 ** n).toFixed(1)}%`;
say('### Most common answers', '',
  table(['Statements', 'Questions', 'Most common answers (share)', 'Blind-guess chance'],
    sizes.filter(([, c]) => c >= 10).map(([n, c]) => [n, c, keyList(sa.filter(x => x.n === n), 6), chanceOf(n)])), '');

// By subject, three- and four-statement questions (the common kinds).
for (const n of [3, 4]) {
  const g = sa.filter(x => x.n === n && x.comp === 'SB');
  const subs = [...count(g, x => x.subject)].filter(([, c]) => c >= MIN).sort((a, b) => b[1] - a[1]);
  say(`### By subject: ${n} statements (Science Bowl)`, '',
    table(['Subject', 'Questions', 'Best guess', 'Right', 'Next best', 'Average true'], subs.map(([s, c]) => {
      const sg = g.filter(x => x.subject === s), t = topKeys(sg, 3);
      return [s, c, `**${t[0][0]}**`, `${pct(t[0][1], c)}%`, t.slice(1).map(([k, m]) => `${k} ${pct(m, c)}%`).join(', '),
        (sg.reduce((a, x) => a + x.set.length, 0) / c).toFixed(2)];
    })), '');
}

// Toss-up vs bonus, 3 statements.
const g3 = sa.filter(x => x.n === 3);
say('### Toss-ups vs. bonuses (3 statements)', '',
  table(['Type', 'Questions', 'Most common answers'], [['Toss-up', 'tossup'], ['Bonus', 'bonus']].map(([label, t]) => {
    const g = g3.filter(x => x.type === t);
    return [label, g.length, keyList(g, 5)];
  })), '');

// ── ordering ("rank the following") questions ───────────────────────────
const isPerm = (k, n) => k && k.length === n && new Set(k).size === n;
const orderQs = bank.filter(q => listPick(q)?.mode === 'order').map(q => ({ q, n: listPick(q).n }));
const od = [];
let orderUnread = 0;
for (const { q, n } of orderQs) {
  // "ALL" etc. are select-all questions the stem test took for orderings; they aren't counted.
  const k = keyedNumbers(q, n);
  if (isPerm(k, n)) od.push({ ...q, n, seq: k, key: k.join(', ') }); else orderUnread++;
}
const oSizes = [...count(od, x => x.n)].sort((a, b) => a[0] - b[0]);
const fact = n => (n <= 1 ? 1 : n * fact(n - 1));
const perms = n => (n === 1 ? [[1]] : perms(n - 1).flatMap(p => Array.from({ length: n }, (_, i) => [...p.slice(0, i), n, ...p.slice(i)])));
const isIdentity = x => x.seq.every((v, i) => v === i + 1);
const isReverse = x => x.seq.every((v, i) => v === x.n - i);
const fixedPoints = x => x.seq.filter((v, i) => v === i + 1).length;
const direction = q => (/\b(increasing|ascending|lowest to highest|least to (greatest|most)|smallest to (largest|biggest)|shortest to longest|earliest|oldest to|first to last)\b/i.test(q.question) ? 'up'
  : /\b(decreasing|descending|highest to lowest|(greatest|most) to least|largest to smallest|longest to shortest|latest to|newest to|youngest to)\b/i.test(q.question) ? 'down' : '');

say('## 3. Ordering ("rank the following") questions', '',
  `${orderQs.length.toLocaleString('en')} questions ask you to put a numbered list in order ("Order the following from `
  + `lowest to highest…"); ${od.length.toLocaleString('en')} have an answer that is the whole list in some order `
  + `(${orderUnread} keyed some other way are left out).`, '');

const o3 = od.filter(x => x.n === 3), o4 = od.filter(x => x.n === 4);
const permRow = (label, g) => {
  const c = perms(3).map(p => g.filter(x => x.key === p.join(', ')).length), { n, p } = evenTest(c);
  return [label, n, ...c.map(x => `${pct(x, n)}%`), fmtP(p)];
};
const P3 = perms(3).map(p => p.join(', '));
const subjects3 = [...count(o3.filter(x => x.comp === 'SB'), x => x.subject)].filter(([, c]) => c >= MIN).sort((a, b) => b[1] - a[1]);
say('### 3 items: how often each order is the answer', '',
  'A blind guess is 16.7% (1 in 6).', '',
  table(['Group', 'Questions', ...P3, 'p'], [
    permRow('**All**', o3),
    permRow('Toss-ups', o3.filter(x => x.type === 'tossup')),
    permRow('Bonuses', o3.filter(x => x.type === 'bonus')),
    permRow('Says increasing / lowest first', o3.filter(x => direction(x) === 'up')),
    permRow('Says decreasing / highest first', o3.filter(x => direction(x) === 'down')),
    ...subjects3.map(([s]) => permRow(s, o3.filter(x => x.comp === 'SB' && x.subject === s))),
  ]), '');

say('### Where each listed item ends up', '',
  'Is the list already in order, or reversed, more often than chance? Then, per listed item: how often it belongs '
  + 'first, last, or right where it was listed (even odds: 1 in n).', '',
  table(['Items', 'Questions', 'Listed in order already', 'Exactly reversed', 'Items already in place (avg)', 'Chance of each'],
    oSizes.filter(([, c]) => c >= 10).map(([n, c]) => {
      const g = od.filter(x => x.n === n);
      return [n, c, `${pct(g.filter(isIdentity).length, c)}%`, `${pct(g.filter(isReverse).length, c)}%`,
        (g.reduce((a, x) => a + fixedPoints(x), 0) / c).toFixed(2), `${pct(1, fact(n))}% (avg 1.00 in place)`];
    })), '');
for (const [n, c] of oSizes.filter(([, c]) => c >= 30)) {
  const g = od.filter(x => x.n === n);
  say(table([`${n} items: listed item`, 'Goes first', 'Goes last', 'Stays in its spot'],
    Array.from({ length: n }, (_, i) => i + 1).map(k => [`#${k}`, `${pct(g.filter(x => x.seq[0] === k).length, c)}%`,
      `${pct(g.filter(x => x.seq[n - 1] === k).length, c)}%`, `${pct(g.filter(x => x.seq[k - 1] === k).length, c)}%`])), '');
}

const oTop = (g, k) => [...count(g, x => x.key)].sort((a, b) => b[1] - a[1]).slice(0, k);
say('### Most common orders', '',
  table(['Items', 'Questions', 'Most common answers (share)', 'Blind-guess chance', 'p (vs. all orders equal)'],
    oSizes.filter(([, c]) => c >= 10).map(([n, c]) => {
      const g = od.filter(x => x.n === n);
      const cells = perms(n).map(p => g.filter(x => x.key === p.join(', ')).length);
      return [n, c, oTop(g, 6).map(([k, m]) => `${k} ${pct(m, c)}%`).join('; '), `${pct(1, fact(n))}%`,
        c >= 5 * fact(n) ? `${fmtP(evenTest(cells).p)} (${verdict(evenTest(cells).p)})` : 'too few'];
    })), '');
if (o4.length >= 30) {
  const subjects4 = [...count(o4.filter(x => x.comp === 'SB'), x => x.subject)].filter(([, c]) => c >= MIN).sort((a, b) => b[1] - a[1]);
  say('### By subject: 4 items (Science Bowl)', '',
    table(['Subject', 'Questions', 'Most common answers', 'Listed in order', 'Reversed'], subjects4.map(([s, c]) => {
      const g = o4.filter(x => x.comp === 'SB' && x.subject === s);
      return [s, c, oTop(g, 3).map(([k, m]) => `${k} ${pct(m, c)}%`).join('; '), `${pct(g.filter(isIdentity).length, c)}%`, `${pct(g.filter(isReverse).length, c)}%`];
    })), '');
}

// ── cheat sheet ─────────────────────────────────────────────────────────
const bestOf = qs => { const c = letterCounts(qs); return { l: bestLetter(c), p: pct(Math.max(...c), qs.length), test: letterTest(c) }; };
const sbBest = bestOf(sbMC), osbBest = bestOf(osbMC);
const worst = qs => { const c = letterCounts(qs); const m = Math.min(...c); return { l: LETTERS[c.indexOf(m)], p: pct(m, qs.length) }; };
const subjLines = bySubject(mc, 'SB').map(s => { const b = bestOf(sbMC.filter(q => q.subject === s)); return `${s} **${b.l}** (${b.p}%${b.test.p < 0.05 ? '' : ', weak'})`; });
const best3 = topKeys(g3, 3), g4 = sa.filter(x => x.n === 4), best4 = topKeys(g4, 3), g2 = sa.filter(x => x.n === 2), best2 = topKeys(g2, 2);
const subj3 = [...count(g3.filter(x => x.comp === 'SB'), x => x.subject)].filter(([, c]) => c >= MIN).sort((a, b) => b[1] - a[1])
  .map(([s]) => { const t = topKeys(g3.filter(x => x.comp === 'SB' && x.subject === s), 1)[0]; return `${s} **${t[0]}**`; });
const allRate = withAll.filter(q => isAllAbove(q.choices[LETTERS.indexOf(q.answerLetter)])).length / (withAll.length || 1);
const noneRate = withNone.filter(q => isNoneAbove(q.choices[LETTERS.indexOf(q.answerLetter)])).length / (withNone.length || 1);
const shortRate = hasShortest.filter(q => clearShortest(q) === LETTERS.indexOf(q.answerLetter)).length / (hasShortest.length || 1);
const centreRate = hasCentre.filter(q => centre(q) === LETTERS.indexOf(q.answerLetter)).length / (hasCentre.length || 1);
const negC = letterCounts(negative), negBest = bestLetter(negC);
const textBest = bestOf(sbMC.filter(q => !isNumeric.has(q)));
const mostTrue3 = [1, 2, 3].sort((a, b) => g3.filter(x => x.set.includes(b)).length - g3.filter(x => x.set.includes(a)).length)[0];
const o3c = P3.map(k => o3.filter(x => x.key === k).length);
const o3best = P3[o3c.indexOf(Math.max(...o3c))], o3worst = P3[o3c.indexOf(Math.min(...o3c))];
const firstOf = (g, n) => { const c = Array.from({ length: n }, (_, i) => g.filter(x => x.seq[0] === i + 1).length); return [c.indexOf(Math.max(...c)) + 1, pct(Math.max(...c), g.length)]; };
const lastOf = (g, n) => { const c = Array.from({ length: n }, (_, i) => g.filter(x => x.seq[n - 1] === i + 1).length); return [c.indexOf(Math.max(...c)) + 1, pct(Math.max(...c), g.length)]; };
const o3subj = subjects3.map(([s]) => {
  const g = o3.filter(x => x.comp === 'SB' && x.subject === s), c = P3.map(k => g.filter(x => x.key === k).length);
  return evenTest(c).p < 0.05 ? `${s} **${P3[c.indexOf(Math.max(...c))]}** (${pct(Math.max(...c), g.length)}%), avoid ${P3[c.indexOf(Math.min(...c))]}` : null;
}).filter(Boolean);
const o3p = evenTest(o3c).p;
const o4p = evenTest(perms(4).map(p => o4.filter(x => x.key === p.join(', ')).length)).p;
// Knowing which item goes first: the more common order of the other two.
const o3given = [1, 2, 3].map(f => {
  const g = o3.filter(x => x.seq[0] === f), t = oTop(g, 1)[0];
  return `${f} first → **${t[0]}** (${pct(t[1], g.length)}% of those)`;
});
const avg3 = (g3.reduce((a, x) => a + x.set.length, 0) / g3.length).toFixed(1);

say('## Cheat sheet', '',
  '> Only when you have no clue. On a toss-up, only a wrong interrupt costs anything (4 points to the other team): '
  + 'wait until the question has been read to the end, then a guess is free. Bonuses never cost points.', '',
  '**Multiple choice**', '',
  `- Science Bowl: **${sbBest.l}** is right most often (${sbBest.p}%, p ${fmtP(sbBest.test.p)}); `
  + `**${worst(sbMC).l}** least (${worst(sbMC).p}%). Ocean Science Bowl: **${osbBest.l}** (${osbBest.p}%, p ${fmtP(osbBest.test.p)}).`,
  `- By subject: ${subjLines.join('; ')}.`,
  `- OSB subjects have too few questions to tell apart: use **${osbBest.l}**.`,
  `- Four numbers as choices: the right one is a middle value ${pct(rankCounts[1] + rankCounts[2], numeric.length)}% of the time; `
  + `skip the smallest and the largest. (Choices that aren't numbers still lean **${textBest.l}**, ${textBest.p}%.)`,
  `- "NOT / EXCEPT / LEAST" questions: **${negBest}** (${pct(Math.max(...negC), negative.length)}%), the odd one out is often last.`,
  `- One choice that shares the most words with the other three: right ${(100 * centreRate).toFixed(0)}% of the time. `
  + `A clearly shortest choice: only ${(100 * shortRate).toFixed(0)}%.`,
  withAll.length >= 30 ? `- "All of the above": right ${(100 * allRate).toFixed(0)}% of the time.` : null,
  withNone.length >= 30 ? `- "None of the above": right ${(100 * noneRate).toFixed(0)}% of the time.` : null,
  '',
  '**"Identify all" (select-all)**', '',
  `- 3 statements: say **${best3[0][0]}** (${pct(best3[0][1], g3.length)}%); then ${best3.slice(1).map(([k, c]) => `${k} (${pct(c, g3.length)}%)`).join(', ')}. `
  + `On average ${avg3} of 3 are true; a blind guess is 12.5%.`,
  `  Exactly 2 true ${pct(g3.filter(x => x.set.length === 2).length, g3.length)}% of the time; statement ${mostTrue3} is the most often true.`,
  g4.length >= 30 ? `- 4 statements: **${best4[0][0]}** (${pct(best4[0][1], g4.length)}%); then ${best4.slice(1).map(([k, c]) => `${k} (${pct(c, g4.length)}%)`).join(', ')}. Exactly 2 true ${pct(g4.filter(x => x.set.length === 2).length, g4.length)}%.` : null,
  g2.length >= 30 ? `- 2 statements: **${best2[0][0]}** (${pct(best2[0][1], g2.length)}%), then ${best2[1][0]} (${pct(best2[1][1], g2.length)}%).` : null,
  `- 3 statements by subject: ${subj3.join('; ')}.`,
  '- If you know one statement for sure, keep it and guess the rest by the "How often each statement is true" table in the findings.',
  '',
  '**Ordering ("rank the following")**', '',
  `- Orderings are close to random (3 items p ${fmtP(o3p)}${o4.length >= 30 ? `, 4 items p ${fmtP(o4p)}` : ''}): `
  + 'the edge from guessing well is small. Work out what you can first.',
  `- 3 items: say **${o3best}** (${pct(Math.max(...o3c), o3.length)}%, vs. 16.7% by chance); `
  + `the list as written (**1, 2, 3**) is the least likely (${pct(o3.filter(isIdentity).length, o3.length)}%).`,
  `- If you know which item goes first: ${o3given.join('; ')}.`,
  o3subj.length ? `- Subjects with a real lean (3 items): ${o3subj.join('; ')}. The others have none.` : null,
  o4.length >= 30 ? `- 4 items: no order stands out (the most common is ${pct(oTop(o4, 1)[0][1], o4.length)}% vs. 4.2% by chance); `
  + `just don't answer the list as written (${pct(o4.filter(isIdentity).length, o4.length)}%).` : null,
  '');

const text = out.filter(l => l !== null).join('\n').replace(/\n{3,}/g, '\n\n');
if (OUT) { writeFileSync(OUT, text); console.log(`wrote ${OUT}`); } else console.log(text);
