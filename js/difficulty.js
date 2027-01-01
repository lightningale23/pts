// Difficulty ratings: every question has a number on a 0–10 scale (the hardest go past 10);
// rounds and sets get the average of their questions. Nothing comes from players' results, so
// every browser (and every room) sees the same numbers.
//
// What a number means (importer/difficulty/RUBRIC.md): roughly the share f of teams at an average
// online invitational that would get the question right more than half the time, with nobody else
// buzzing: d = 5·log10(1/f). 5 is about 1 team in 10, 10 about 1 in 100.
//
// Where the numbers come from: questions were rated against that rubric (by Claude; importer/difficulty/v2/)
// and the numbers stored in data/difficulty.csv, which the site loads (applyStored). A question without a
// stored rating shows NR, "Not rated" on hover (owner, 2026-12-23: no made-up estimates on the site).
// The linear model below used to fill those in; only the importer's tools and tests use it now. FEATURES
// describe the question and MODEL, fitted by importer/difficulty/fit.py to the stored ratings, turns
// them into a number. The features that matter most:
//   niche       the question's technical words: rare in everyday English (js/english-words.js)
//               AND rare in the bank (few questions ever mention them). Common-English words
//               like "calendar" or "snail" don't count, however rare in the bank; neither do
//               people's names in story questions ("Anurag throws...") or pronunciation guides.
//   answer      how technical and how rare the answer is, and how often the bank asks for it
//   calculation a number to work out, with how much there is to work with (given numbers,
//               math, radicals/π/fractions in the answer) and how long the setup is
//   format      multiple choice (the answer is on the screen) vs short answer; toss-up vs bonus;
//               middle vs high school; select-all and ordering lists; answers in parts
//   set         the set's questions as a whole (a set full of niche questions is a hard set)
//   ai          optional: how hard local AI models of different sizes found it (the "model ladder",
//               data/ai-difficulty.csv from importer/difficulty/ladder.mjs + ladder_fit.py). Used
//               only once fit.py has given it a weight; questions without a value get `aiMissing`.

import { listPick } from './text.js';
import { el } from './util.js';

// Fitted by importer/difficulty/fit.py (ridge regression on the stored ratings); don't edit by hand.
// MODEL-START
export const MODEL = {"intercept":1.0363,"weights":{"ms":-0.692,"bonus":0.3301,"mc":0.1234,"early":0.4769,"mid":0.8862,"late":1.2765,"other":0.4948,"math":0.0113,"phys":-0.2749,"chem":-0.181,"bio":-0.3534,"ess":0.1325,"energy":-0.5764,"cs":-0.8289,"niche":0.1727,"niche2":-0.0359,"tech":0.2255,"ansNiche":0.4821,"ansTech":-0.3847,"ansFam":0.0015,"mcAnsNiche":0.0377,"ansWords":0.527,"calc":-0.5296,"calcLen":0.3188,"calcNums":-0.1159,"calcMath":0.0866,"hardForm":-0.1136,"nums":0.0807,"len":0.1554,"listN":0.0558,"listAll":0.4574,"listOrder":0.2752,"parts":0.2122,"picture":0.7081,"negation":0.2736,"ansNums":0.1722,"saAnsNiche":0.4444,"bonusCalc":0.1527,"calcHardForm":0.117,"setNiche":4.21,"setTech":1.3416,"setLen":-0.655},"center":2.453,"stretch":1.559};
// MODEL-END

const STOP = new Set(`the and for are was were with that this which what from into its has have had been being
than then them they their there these those when where who whom whose why how not but all any each one two three
four five six both also only such can could would should will shall may might must per about above after again
against below between during before under over very more most less least other same some own out off our you your
his her him she he it of to in on at by an or as is be do does did a i if so no nor too us we me my
following called known used use uses using give name identify term type types refer refers
answer question choice statement statements correct true false best given number value units unit read`.split(/\s+/));

// Words that follow a person's name in story questions ("Anurag throws a ball").
const NARRATIVE = new Set(`is was has had wants wanted notices noticed finds found throws threw observes observed decides
decided places placed uses used takes took puts rolls rolled buys bought walks walked studies studied discovers discovered
measures measured drops dropped sees saw owns plays played makes made gets got tries tried needs holds held says said
ties tied pushes pushed feels felt grows grew dissolves dissolved checks checked scored types typed creates created builds
built draws drew picks picked tosses tossed flips flipped chooses chose lives loves likes thinks knows believes claims
realizes realized sets runs ran drives drove jumps jumped swims eats ate drinks licks frolicking is will would can
accidentally just really wishes wished starts started begins began goes went comes came looks looked shoots shot kicks
kicked fires fired mixes mixed heats heated cools cooled adds added pours poured connects connected attaches attached
designs designed models modeled plots plotted graphs graphed writes wrote reads computes computed calculates calculated
spins spun swings swung lifts lifted carries carried sends sent receives received`.split(/\s+/));

const MATH = /\$(?:\\\$|[^$])+\$/g;
const GUIDE = /\[[^\]]*\]|\((?:read|pronounced|say)[^)]*\)/gi;   // [read: ...], [tell-en-SEH-fuh-lawn]

// Ranks of everyday English words (1 = most common), from js/english-words.js.
export function englishRanks(list) {
  const m = new Map();
  String(list || '').split(' ').forEach((w, i) => { if (w && !m.has(w)) m.set(w, i + 1); });
  return m;
}

// How technical a word is, 0 (everyday) to 1 (not among the 25,000 commonest English words).
export function technical(w, english) {
  if (!english || !english.size) return 0.5;
  const r = english.get(w) ?? english.get(`${w}s`) ?? (w.endsWith('e') ? english.get(`${w}d`) : undefined);
  if (!r) return 1;
  return Math.max(0, Math.min(1, (Math.log10(r) - 3) / 1.4));   // rank 1,000 → 0, ~25,000 → 1
}

// Lower-case content words (math, guides, common words and people's names left out; plurals folded).
export function contentWords(text, english) {
  const s = String(text || '').replace(MATH, ' ').replace(GUIDE, ' ').replace(/\\\$/g, ' ');
  const toks = s.split(/[^A-Za-z'-]+/);
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    let w = toks[i];
    if (w.length < 3) continue;
    if (/^['-]|['-]$|'s$/.test(w)) w = w.replace(/^['-]+|'s$|['-]+$/g, '');
    const lower = w.toLowerCase();
    if (english && /^[A-Z][a-z]+$/.test(w) && !english.has(lower) && isName(toks, i)) continue;
    let v = lower;
    if (v.length > 4 && v.endsWith('s') && !/(ss|us|is)$/.test(v)) v = v.slice(0, -1);
    if (v.length > 2 && !STOP.has(v)) out.push(v);
  }
  return out;
}

// A capitalized word used as a person's name: followed by a story verb, or "X and Y".
function isName(toks, i) {
  const next = (toks[i + 1] || '').toLowerCase();
  if (NARRATIVE.has(next)) return true;
  if (next === 'and' && /^[A-Z][a-z]+$/.test(toks[i + 2] || '')) return true;
  if ((toks[i - 1] || '') === 'and' && /^[A-Z][a-z]+$/.test(toks[i - 2] || '')) return true;
  return false;
}

// The answer's own text: the option for multiple choice, else the key without
// parentheses, ACCEPT notes and alternates.
export function answerCore(q) {
  if (q.choices && q.answerText) return q.answerText;
  return String(q.answer || '')
    .replace(/\((?:[^()]|\([^()]*\))*\)|\[[^\]]*\]/g, ' ')
    .split(/\s*(?:;|\bACCEPT\b|\bDO NOT\b|\bOR\b|\(|\[)/)[0]
    .trim();
}

// A short answer that's a number or an expression to work out ("12", "3/4", "$2\sqrt{3}$ m/s"),
// or multiple choice whose options are all numbers.
export function isCalculation(q) {
  const a = answerCore(q);
  if (q.choices) return q.choices.filter(Boolean).length >= 3 && q.choices.every(c => !c || (/\d/.test(c) && contentWords(c).length <= 2));
  if (answerNumbers(q) >= 3 && !/^\s*\(?[1-9IV]+\s*[).:]/.test(a)) return true;   // a matrix, a list of values
  return /\d/.test(a) && contentWords(a).length <= 2 && !/^[1-9IV]+\s*[).:]/.test(a.trim());
}

// How many numbers the answer has to give (a matrix inverse has nine).
export function answerNumbers(q) {
  if (q.choices) return 0;
  return (String(q.answer || '').replace(/\[[^\]]*\]/g, ' ').match(/-?\d+(?:\.\d+)?(?:\s*\/\s*\d+)?/g) || []).length;
}

// An answer you'd have to work to get into its form: radicals, π, fractions, powers, logs.
export function hardForm(q) {
  const a = q.choices ? (q.answerText || '') : answerCore(q);
  return /sqrt|√|\\sqrt|\\pi|π|\bpi\b|\\frac|\d\s*\/\s*\d|[\d)}]\s*\^|\be\^|\bln\b|\blog\b|\\cdot|×\s*10/i.test(a);
}

// How many parts an answer key has ("1) X; 2) Y" → 2), else 0.
export function keyParts(answer) {
  const s = String(answer || '');
  if (!/^\s*\(?(?:1|I|A)\s*[).:–-]/.test(s)) return 0;
  const ROM = ['I', 'II', 'III', 'IV', 'V', 'VI'];
  let n = 1;
  for (const m of s.matchAll(/(?:^|[\s;,])\(?(\d|I{1,3}|IV|V|VI|[A-F])\s*[).:–]/g)) {
    const v = /\d/.test(m[1]) ? +m[1] : ROM.includes(m[1]) ? ROM.indexOf(m[1]) + 1 : m[1].charCodeAt(0) - 64;
    if (v === n + 1) n++;
  }
  return n >= 2 ? n : 0;
}

const numbersIn = text => (String(text || '').replace(GUIDE, ' ').match(/(?<![a-z])\d+(?:\.\d+)?/gi) || []).length;
const mathIn = text => (String(text || '').match(MATH) || []).length;
const SUBJECTS = { Mathematics: 'math', Physics: 'phys', Chemistry: 'chem', Biology: 'bio', 'Earth and Space': 'ess', Energy: 'energy', 'Computer Science': 'cs' };
const STAGES = ['early', 'mid', 'late', 'other'];
const top = (xs, k) => xs.sort((a, b) => b - a).slice(0, k);
const avg = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const round2 = x => Math.round(x * 100) / 100;

export const FEATURES = [
  'ms', 'bonus', 'mc', 'early', 'mid', 'late', 'other',
  'math', 'phys', 'chem', 'bio', 'ess', 'energy', 'cs',
  'niche', 'niche2', 'tech', 'ansNiche', 'ansTech', 'ansFam', 'mcAnsNiche', 'ansWords',
  'calc', 'calcLen', 'calcNums', 'calcMath', 'hardForm', 'nums',
  'len', 'listN', 'listAll', 'listOrder', 'parts', 'picture', 'negation',
  'ansNums', 'saAnsNiche', 'bonusCalc', 'calcHardForm', 'setNiche', 'setTech', 'setLen',
  'ai', 'aiMissing',
];

// Does the model use the AI ladder (so data/ai-difficulty.csv is worth loading)?
export const parseAiCsv = text => parseIdNumbers(text);

export const usesAi = (model = MODEL) => Boolean(model.weights.ai || model.weights.aiMissing);

// A CSV of id,number (data/difficulty.csv, data/ai-difficulty.csv) → Map(id → number).
export function parseIdNumbers(text) {
  const m = new Map();
  const s = String(text || '');
  for (let at = s.indexOf('\n') + 1, end; at > 0 && at < s.length; at = end + 1) {   // after the header line
    end = s.indexOf('\n', at);
    if (end < 0) end = s.length;
    const [id, v] = s.slice(at, end).split(',');
    if (id && v !== undefined && v.trim() !== '' && Number.isFinite(+v)) m.set(id.trim(), +v);
  }
  return m;
}

// The heavy part, in slices (see difficultyJob): word statistics of the whole bank, then each
// question's features, then the model.
function* difficultySteps(questions, english, model, ai = null, stored = null) {
  const qs = questions.filter(Boolean);
  if (!qs.length) return { sets: new Map(), rounds: new Map() };
  const CHUNK = 1500;
  const df = new Map(), answers = new Map();
  const entries = (text, i, out) => {
    for (const w of contentWords(text, english)) {
      let e = df.get(w);
      if (!e) df.set(w, (e = { n: 0, last: -1, rare: 0, tech: technical(w, english) }));
      if (e.last !== i) { e.last = i; e.n++; }
      if (out) out.push(e);
    }
    return out;
  };
  const words = [];
  for (let i = 0; i < qs.length; i++) {
    if (i % CHUNK === 0) yield;
    const q = qs[i];
    const core = answerCore(q);
    const stem = entries(q.question, i, []);
    const ans = entries(core, i, []);
    if (q.choices) for (const c of q.choices) entries(c, i, null);
    const key = core.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (key) answers.set(key, (answers.get(key) || 0) + 1);
    words.push({ stem, ans, key });
  }
  // Bank rarity: 1 for a word in one question, 0.5 in about 7, 0 in 50 or more (a topic the
  // bank asks about that often is standard material). Scaled to a bank of SB's size.
  const scale = 42000 / qs.length;
  for (const e of df.values()) e.rare = Math.max(0, Math.min(1, 1 - Math.log(e.n * scale) / Math.log(50)));

  const feats = [];
  for (let i = 0; i < qs.length; i++) {
    if (i % CHUNK === 0) yield;
    feats.push(featuresOf(qs[i], words[i], answers, ai));
  }
  // The set's questions as a whole (shrunk toward the bank for small sets).
  const bySet = new Map();
  qs.forEach((q, i) => { const a = bySet.get(q.set) || []; a.push(i); bySet.set(q.set, a); });
  const setMean = k => {
    const all = avg(feats.map(f => f[k]));
    return new Map([...bySet].map(([s, is]) => [s, (avg(is.map(i => feats[i][k])) - all) * is.length / (is.length + 20)]));
  };
  const setNiche = setMean('niche'), setTech = setMean('tech'), setLen = setMean('len');
  yield;
  qs.forEach((q, i) => {
    feats[i].setNiche = setNiche.get(q.set);
    feats[i].setTech = setTech.get(q.set);
    feats[i].setLen = setLen.get(q.set);
    if (model.capture) model.capture.set(q.id, feats[i]);
    else q.difficulty = stored?.has(q.id) ? stored.get(q.id) : scoreOf(feats[i], model);
  });
  return averages(qs);
}

// One question's features (see FEATURES). w: its words as entries from the bank's word table;
// ai: Map(id → model ladder difficulty), or null when there's no ladder data at all.
function featuresOf(q, w, answers, ai) {
  const mc = q.format === 'mc' ? 1 : 0;
  const seen = new Set(), vals = [];
  let techN = 0;
  for (const e of w.stem) {
    if (seen.has(e)) continue;
    seen.add(e);
    vals.push(e.tech * e.rare);
    if (e.tech >= 0.7) techN++;
  }
  const niches = top(vals, 2);
  const calc = isCalculation(q) ? 1 : 0;
  const ansVals = calc ? [] : [...new Set(w.ans)];
  const len = Math.log(1 + w.stem.length + numbersIn(q.question) + mathIn(q.question));
  const nums = Math.min(8, numbersIn(q.question));
  const pick = listPick(q);
  const parts = keyParts(q.answer);
  const subj = SUBJECTS[q.subject];
  const f = {
    ms: q.level === 'MS' ? 1 : 0, bonus: q.type === 'bonus' ? 1 : 0, mc,
    niche: niches[0] || 0, niche2: niches[1] || 0,
    tech: Math.min(6, techN) / 6,
    ansNiche: ansVals.length ? Math.max(...ansVals.map(e => e.tech * e.rare)) : 0,
    ansTech: ansVals.length ? Math.max(...ansVals.map(e => e.tech)) : 0,
    ansFam: calc ? 0 : Math.log(1 + (w.key ? answers.get(w.key) || 0 : 0)),
    ansWords: Math.min(5, ansVals.length) / 5,
    calc, calcLen: calc * len, calcNums: calc * nums, calcMath: calc * Math.min(6, mathIn(q.question)),
    hardForm: calc && hardForm(q) ? 1 : 0, nums,
    len, listN: pick ? pick.n : 0, listAll: pick?.mode === 'all' ? 1 : 0, listOrder: pick?.mode === 'order' ? 1 : 0,
    parts: parts ? parts - 1 : 0, picture: q.image ? 1 : 0,
    negation: /\b(NOT|LEAST|EXCEPT|FALSE)\b/.test(q.question) ? 1 : 0,
    ansNums: Math.min(9, answerNumbers(q)) / 9,
    setNiche: 0, setTech: 0, setLen: 0,
    ai: 0, aiMissing: 0,
  };
  if (ai && ai.size) {
    const v = ai.get(q.id);
    if (typeof v === 'number') f.ai = v; else f.aiMissing = 1;
  }
  f.mcAnsNiche = mc * f.ansNiche;
  f.saAnsNiche = (1 - mc) * (1 - calc) * f.ansNiche;   // a rare answer you have to come up with yourself
  f.bonusCalc = f.bonus * calc;
  f.calcHardForm = calc * f.hardForm * len;
  for (const s of STAGES) f[s] = q.stage === s ? 1 : 0;
  for (const s of Object.values(SUBJECTS)) f[s] = subj === s ? 1 : 0;
  return f;
}

// The model's number for a set of features, put on the 0–10 scale. Below 1 it bends toward 0
// without reaching it, so the easiest questions keep their order; there's no top.
const weightLists = new WeakMap();
export function scoreOf(f, model = MODEL) {
  let ws = weightLists.get(model);
  if (!ws) weightLists.set(model, (ws = Object.entries(model.weights)));
  let r = model.intercept;
  for (const [k, w] of ws) r += w * (f[k] || 0);
  const d = model.center + (r - model.center) * model.stretch;
  return round2(d >= 1 ? d : Math.exp(d - 1));
}

// Features of every question, for importer/difficulty/fit.py (no model applied).
export function bankFeatures(questions, english, ai = null) {
  const out = new Map();
  const it = difficultySteps(questions, english, { intercept: 0, weights: {}, center: 0, stretch: 1, capture: out }, ai);
  let r;
  do r = it.next(); while (!r.done);
  return out;
}

// Rates every question (sets q.difficulty) and returns the averages for sets and rounds:
// { sets: Map(set → number), rounds: Map(roundKey(set, round) → number) }.
// english: englishRanks(list) of js/english-words.js; ai: parseAiCsv(data/ai-difficulty.csv) or null.
// stored: parseIdNumbers(data/difficulty.csv), the ratings every question was given (a stored rating wins).
export function rateDifficulty(questions, english, model = MODEL, ai = null, stored = null) {
  return difficultyJob(questions, english, model, ai, stored).finish();
}

// Sets q.difficulty on the questions with a stored rating (the others keep none) and returns the
// averages; null when none has one.
export function applyStored(questions, stored) {
  const qs = questions.filter(Boolean);
  if (!stored || !qs.some(q => stored.has(q.id))) return null;
  for (const q of qs) q.difficulty = stored.get(q.id) ?? null;   // null = not rated; undefined = ratings not loaded yet
  return averages(qs);
}

// The model's ratings in slices (importer tools):
// job.step(ms) works for about ms milliseconds and returns the result once done (else null);
// job.finish() does the rest at once.
export function difficultyJob(questions, english, model = MODEL, ai = null, stored = null) {
  const it = difficultySteps(questions, english, model, ai, stored);
  let result = null;
  const run = until => {
    if (result) return result;
    do {   // at least one slice per call
      const r = it.next();
      if (r.done) result = r.value;
    } while (!result && performance.now() < until);
    return result;
  };
  return {
    get result() { return result; },
    step: ms => run(performance.now() + ms),
    finish: () => run(Infinity),
  };
}

export const roundKey = (set, round) => `${set}\u0001${round}`;

// Difficulty of each set and each round of a set: the average of its questions, adjusted for its
// mix. Bonuses rate harder than toss-ups and some subjects harder than others, and sets differ in
// how many of each they have (missing visual bonuses, a set with no Energy), so each question
// counts by how far it is from the bank's average for its subject and type, and the bank's
// average is added back. A set of ordinary questions in any mix comes out at the bank's average.
// raw: the plain averages as well ({ raw: { sets, rounds } }).
export function averages(questions, { raw = false } = {}) {
  const rated = questions.filter(q => typeof q.difficulty === 'number');
  const cellOf = q => `${q.subject}\u0001${q.type}`;
  const cells = new Map();
  // The tournament sets are the yardstick: the Department of Energy rounds and the practice banks are
  // measured against them, so the other sets' averages don't move because those are there.
  const main = rated.filter(q => !q.practice && !q.doe), base = main.length ? main : rated;
  let all = 0;
  const count = q => { const c = cells.get(cellOf(q)) || [0, 0]; c[0] += q.difficulty; c[1]++; cells.set(cellOf(q), c); };
  for (const q of base) { count(q); all += q.difficulty; }
  if (base !== rated) { const known = new Set(cells.keys()); for (const q of rated) if (!known.has(cellOf(q))) count(q); }
  const bank = base.length ? all / base.length : 0;
  const sets = new Map(), rounds = new Map(), rawSets = new Map(), rawRounds = new Map();
  const add = (m, k, d) => { const a = m.get(k) || [0, 0]; a[0] += d; a[1]++; m.set(k, a); };
  for (const q of rated) {
    const [cs, cn] = cells.get(cellOf(q));
    const off = q.difficulty - cs / cn;
    add(sets, q.set, off);
    add(rounds, roundKey(q.set, q.round), off);
    if (raw) { add(rawSets, q.set, q.difficulty); add(rawRounds, roundKey(q.set, q.round), q.difficulty); }
  }
  const mean = (m, base) => new Map([...m].map(([k, [s, n]]) => [k, round2(base + s / n)]));
  const out = { sets: mean(sets, bank), rounds: mean(rounds, bank) };
  if (raw) out.raw = { sets: mean(rawSets, 0), rounds: mean(rawRounds, 0) };
  return out;
}

// "5.46" for display.
export const formatDifficulty = d => (typeof d === 'number' ? d.toFixed(2) : '');

// A band name for a number (tooltips and screen readers).
export function difficultyBand(d) {
  return d < 1.5 ? 'easy' : d < 3 ? 'standard' : d < 5 ? 'tough' : d < 7 ? 'hard' : d < 9 ? 'very hard' : 'extreme';
}

export const DIFFICULTY_NOTE = 'About how many teams would get it: 0 every team, 5 about 1 in 10, 10 about 1 in 100.';

// How many teams it takes for one to get it: d = 5·log10(1/f), so 1/f = 10^(d/5).
// "7.5" (one decimal under 100, whole numbers above).
export function formatOneIn(d) {
  const n = 10 ** (d / 5);
  return n < 100 ? n.toFixed(1) : Math.round(n).toLocaleString('en-US');
}

const SET_NOTE = 'Average of its questions, adjusted for their mix.';

// The hover card's lines for a number: { head, band, teams, note }, kept short.
export function difficultyTip(d, { what = 'question', extra = '' } = {}) {
  const band = difficultyBand(d);
  const n = 10 ** (d / 5);
  const teams = `${n < 1.05 ? 'Nearly every team' : `1 in ${formatOneIn(d)} teams`}${what === 'question' ? '' : ' (typical question)'}`;
  const head = what === 'question' ? '' : what === 'set' ? 'Set' : 'Round';
  return { head, band: band.charAt(0).toUpperCase() + band.slice(1), teams, note: [what === 'question' ? '' : SET_NOTE, extra].filter(Boolean).join(' ') };
}

export const NOT_RATED = 'NR';

// The gold difficulty number. what: 'question' | 'round' | 'set'. Hovering it (tapping on a touch
// screen) shows a card with the band and the share of teams (installDifficultyTips). null = not rated: a gray
// NR whose card says so; undefined = not known (yet): no badge.
export function difficultyBadge(d, { what = 'question', extra = '' } = {}) {
  if (d === null) return el('span', { class: 'diff nr', 'aria-label': 'Not rated', dataset: { d: 'nr' } }, NOT_RATED);
  if (typeof d !== 'number') return null;
  const t = difficultyTip(d, { what, extra });
  const text = `${t.head ? `${t.head} difficulty` : 'Difficulty'} ${formatDifficulty(d)}: ${t.band.toLowerCase()}, ${t.teams} get it right.${t.note ? ` ${t.note}` : ''}`;
  return el('span', { class: 'diff', 'aria-label': text, dataset: { d: String(d), what, extra } }, formatDifficulty(d));
}

// One hover card for every difficulty badge on the page (instead of the browser's title tooltip).
export function installDifficultyTips(doc = document) {
  const tip = el('div', { class: 'diff-tip', role: 'tooltip', 'aria-hidden': 'true', hidden: true });
  doc.body.append(tip);
  let current = null, lastPointer = 'mouse';
  const badgeOf = t => (t instanceof Element ? t.closest('.diff[data-d]') : null);
  const hide = () => { current = null; tip.hidden = true; };
  const show = badge => {
    const d = +badge.dataset.d;
    const t = badge.dataset.d === 'nr' ? null : difficultyTip(d, { what: badge.dataset.what, extra: badge.dataset.extra });
    if (!t) tip.replaceChildren('Not rated');
    else tip.replaceChildren(
      el('div', { class: 'diff-tip-head' }, el('b', { class: 'diff' }, formatDifficulty(d)), el('span', {}, t.band), t.head ? el('small', {}, t.head) : ''),
      el('div', { class: 'diff-tip-teams' }, t.teams),
      t.note ? el('div', { class: 'diff-tip-note' }, t.note) : '');
    current = badge;
    tip.hidden = false;
    const r = badge.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    const vw = doc.documentElement.clientWidth;
    const below = r.top - h - 10 < 8;
    const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, vw - w - 8));
    tip.style.left = `${left}px`;
    tip.style.top = `${below ? r.bottom + 10 : r.top - h - 10}px`;
    tip.style.setProperty('--arrow-x', `${Math.max(12, Math.min(r.left + r.width / 2 - left, w - 12))}px`);
    tip.classList.toggle('below', below);
  };
  doc.addEventListener('pointerdown', e => { lastPointer = e.pointerType || 'mouse'; }, true);
  doc.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse') return;
    const b = badgeOf(e.target);
    if (b && b !== current) show(b);
  });
  doc.addEventListener('pointerout', e => {
    if (e.pointerType !== 'mouse' || !current) return;
    if (badgeOf(e.target) === current && !current.contains(e.relatedTarget)) hide();
  });
  doc.addEventListener('click', e => {   // touch: tap a number to see its card, tap anywhere to close it
    if (lastPointer === 'mouse') return;
    const b = badgeOf(e.target);
    if (b && b !== current) show(b); else if (current) hide();
  });
  doc.addEventListener('keydown', e => { if (e.key === 'Escape' && current) hide(); });
  addEventListener('scroll', () => { if (current) hide(); }, true);
  addEventListener('resize', () => { if (current) hide(); });
}
