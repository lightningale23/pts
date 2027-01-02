// Sorts each tournament's rounds into stages: round robin, early / mid / late
// double elimination, or other.
//
// Labeled rounds are exact: RR/Prelim/Seeding/Swiss (SW1) are round robin; DE, Playoff,
// SE (single elimination) and Wildcard rounds are elimination rounds, split into
// thirds in order; anything called Final(s)/Semifinal/Quarterfinal/Championship is always late DE.
// Tournaments that only number their rounds ("Round 1" ... "Round 16") are an
// estimate: the first few (5 by default, set per tournament in config.js) count
// as round robin and the rest as elimination. When the playoffs have labels of their own (CSBL: Round 1-7, Playoff 1-3),
// every numbered round is round robin.

export const STAGES = [
  ['rr', 'RR'],
  ['early', 'Early DE'],
  ['mid', 'Mid DE'],
  ['late', 'Late DE'],
  ['other', 'Other'],
];
export const STAGE_LABEL = Object.fromEntries(STAGES);

export function classifyRound(label) {
  const l = String(label || '').toLowerCase().trim();
  const num = +(l.match(/\d+/)?.[0] ?? 0);
  if (!l) return { kind: 'other', n: 0 };
  if (/^(rr|round[\s-]*robin|prelim\w*|seeding|pool|swiss)\b|^(rr|sw)\s*\d/.test(l)) return { kind: 'rr', n: num };
  if (/\b(finals?|championship|tiebreak\w*|(quarter|semi)([\s-]*final)?s?)\b|^finals?\d/.test(l)) return { kind: 'final', n: num };
  if (/^wild\s*card/.test(l)) return { kind: 'elim', n: num, early: true };
  if (/^(de|double[\s-]*elim\w*|playoffs?|elim\w*|se|single[\s-]*elim\w*|bracket|knockout|ko)\s*\d|^(de|se)\d/.test(l)) {
    return { kind: 'elim', n: num };
  }
  if (/^(round\s*)?\d+\b/.test(l) && !/replace|tiebreak|extra|backup|spare|question/.test(l)) return { kind: 'numbered', n: num };
  return { kind: 'other', n: num };
}

// Adds q.stage to every question. overrides: { 'MIT 2025': { rr: 6 } }
export function assignStages(questions, overrides = {}, defaultRR = 5) {
  const bySet = new Map();
  for (const q of questions) {
    if (!bySet.has(q.set)) bySet.set(q.set, new Map());
    bySet.get(q.set).set(q.round, null);
  }
  for (const [set, rounds] of bySet) {
    const rrCount = overrides[set]?.rr ?? defaultRR;
    const elims = [];
    const finals = [];
    const labeled = [...rounds.keys()].some(l => { const c = classifyRound(l); return c.kind === 'elim' && !c.early; });
    for (const label of rounds.keys()) {
      const c = classifyRound(label);
      if (c.kind === 'numbered') {
        if (labeled || c.n <= rrCount) rounds.set(label, 'rr');
        else elims.push({ label, order: c.n });
      } else if (c.kind === 'elim') elims.push({ label, order: c.early ? -1000 + c.n : c.n });
      else if (c.kind === 'final') finals.push(label);
      else rounds.set(label, c.kind === 'rr' ? 'rr' : 'other');
    }
    // Split elimination rounds into thirds, in order.
    elims.sort((a, b) => a.order - b.order);
    const m = elims.length;
    const early = Math.ceil(m / 3);
    const mid = Math.ceil((m - early) / 2);
    elims.forEach((e, i) => rounds.set(e.label, i < early ? 'early' : i < early + mid ? 'mid' : 'late'));
    for (const f of finals) rounds.set(f, 'late');
  }
  for (const q of questions) q.stage = bySet.get(q.set)?.get(q.round) || 'other';
  return questions;
}

// The order rounds come in at a tournament, for lists of rounds and "packet order": stage (RR, early / mid / late
// DE, other), then by kind (round robin, numbered rounds, elimination rounds with wildcards first, then
// quarterfinals, semifinals, finals, championship, tiebreakers), then the label's numbers (RR2 before RR10) or date
// ("Jun 16 · Blair" before "Aug 11 · Albany").
// "Finals" sorted as text came before "Semifinals" (NASTI 2026).
const STAGE_ORDER = Object.fromEntries(STAGES.map(([k], i) => [k, i]));
const KIND_ORDER = { rr: 0, numbered: 1, elim: 2, final: 3, other: 4 };
const labelOrder = new Intl.Collator(undefined, { numeric: true }).compare;
const ranks = new Map();
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const dateOf = l => { const m = l.match(/^([a-z]{3}) (\d{1,2})\b/), i = m ? MONTHS.indexOf(m[1]) : -1; return i < 0 ? 1e6 : i * 100 + +m[2]; };
export function roundRank(label) {
  const key = String(label ?? '');
  let r = ranks.get(key);
  if (!r) {
    const c = classifyRound(key), l = key.toLowerCase();
    // Swiss rounds come after the round robin (CLASH MS 2026 has both)
    const tier = c.kind === 'rr' ? (/^sw/.test(l) ? 1 : 0) : c.kind !== 'final' ? 0 : /quarter/.test(l) ? 0 : /semi/.test(l) ? 1 : /tiebreak/.test(l) ? 4 : /championship/.test(l) ? 3 : 2;
    // a seeding round comes after the numbered round-robin rounds
    const n = c.kind === 'rr' && /^seeding/.test(l) && !c.n ? 1e6 : c.kind === 'elim' && c.early ? -1000 + c.n : c.kind === 'other' ? dateOf(l) : c.n;
    r = [KIND_ORDER[c.kind] ?? 4, tier, n];
    ranks.set(key, r);
  }
  return r;
}

// Two rounds of one set; stage is the round's stage (q.stage) when known.
export function compareRounds(a, b, stageA, stageB) {
  const s = (STAGE_ORDER[stageA] ?? 99) - (STAGE_ORDER[stageB] ?? 99);
  if (s) return s;
  const ra = roundRank(a), rb = roundRank(b);
  // "Round 6" in an elimination stage is an elimination round (assignStages), ordered with the playoffs
  const kind = (r, st) => (r[0] === KIND_ORDER.numbered && st && st !== 'rr' ? KIND_ORDER.elim : r[0]);
  return kind(ra, stageA) - kind(rb, stageB) || ra[1] - rb[1] || ra[2] - rb[2] || labelOrder(String(a ?? ''), String(b ?? ''));
}

// Two questions of one set in packet order: round, then number, the toss-up before its bonus.
export function comparePacketOrder(a, b) {
  return compareRounds(a.round, b.round, a.stage, b.stage) || labelOrder(String(a.num ?? ''), String(b.num ?? ''))
    || (a.type === b.type ? 0 : a.type === 'tossup' ? -1 : b.type === 'tossup' ? 1 : 0);
}
