// The Read page's game (js/reader.js draws it): someone reads the questions out loud to people in the same room,
// so there's no buzzer, no typed answers and no word-by-word reading. This keeps which question is up, what comes
// next (one packet in order, or random), who got what, and the scores. No page code: tested in tests/reader.test.js.
import { store } from './util.js';
import { QuestionSource, roundPickKey, facets, pickedSubjects, subcatKey, SUBJECT_ORDER } from './questions.js';
import { comparePacketOrder } from './rounds.js';

export const MAX_SIDES = 8;
const KEEP = 400;            // questions whose marks are kept one by one; older ones are folded into the score
const TRAIL = 200;           // how far Back goes

// Questions read out loud on this device: "Skip questions I've already heard" leaves them out, here and in practice.
const READ_KEY = 'pts.readIds.v1';
export const ReadIds = {
  set: null,
  all() { return (this.set ||= new Set(store.get(READ_KEY, []))); },
  add(id) {
    const all = this.all();
    if (!id || all.has(id)) return;
    all.add(id);
    store.set(READ_KEY, [...all].slice(-20000));
  },
};

// The settings QuestionSource gets. One packet: its questions in order, with the other filters (subjects, format...)
// still on; the packet and round choices of random reading don't apply. Toss-ups then bonuses: the packet's whole
// list, and ReaderGame decides which bonuses are read.
export function sourceSettings(s, pick) {
  if (pick.how !== 'packet') return { ...s, order: 'random' };
  return {
    ...s, order: 'packet', typeMode: s.typeMode === 'tb' ? 'mixed' : s.typeMode,
    filters: { ...s.filters, setMode: 'only', sets: [pick.set], notSets: [], stages: [], rounds: pick.round ? [roundPickKey(pick.set, pick.round)] : [] },
  };
}

// The subject picker (the Subjects button): a subject is off, whole, or narrowed to the subcategories picked in it.
// f.subjects / f.subcats mean the same as in Settings (subjectAllowed in js/questions.js).
export const subcatsOf = (f, subject) => (f.subcats || []).filter(k => k.startsWith(`${subject}|`)).map(k => k.slice(subject.length + 1));
export function pickSubject(f, subject, on) {
  f.subjects = (f.subjects || []).filter(x => x !== subject);
  f.subcats = (f.subcats || []).filter(k => !k.startsWith(`${subject}|`));
  if (on) f.subjects = [...f.subjects, subject];
}
export function pickSubcat(f, subject, name, on) {
  const key = subcatKey(subject, name), had = pickedSubjects(f).has(subject);
  f.subcats = (f.subcats || []).filter(k => k !== key);
  if (on) f.subcats = [...f.subcats, key];
  // taking off its last subcategory leaves the whole subject, not every subject
  if ((on || had) && !f.subjects?.includes(subject)) f.subjects = [...(f.subjects || []), subject];
}
// What's picked: [[subject, [subcategory, ...]], ...] in subject order; [] = everything.
export function pickedParts(f) {
  const at = s => { const i = SUBJECT_ORDER.indexOf(s); return i < 0 ? 99 : i; };
  return [...pickedSubjects(f)].sort((a, b) => at(a) - at(b)).map(s => [s, subcatsOf(f, s)]);
}

const samePair = (a, b) => a.set === b.set && a.round === b.round && a.num === b.num;
const kindName = (q, boss) => `${q.image ? 'Visual ' : ''}${q.type !== 'bonus' ? 'toss-up' : boss ? 'boss-up' : 'bonus'}`.replace(/^./, c => c.toUpperCase());
const defaultSides = () => [{ id: 1, name: 'Team A', adj: 0 }, { id: 2, name: 'Team B', adj: 0 }];

export class ReaderGame {
  constructor(saved = null) {
    const ok = saved?.v === 1 && Array.isArray(saved.played) && Array.isArray(saved.sides) && saved.sides.length;
    this.pick = ok ? { how: saved.pick?.how === 'random' ? 'random' : 'packet', set: saved.pick?.set || '', round: saved.pick?.round || '' } : { how: 'packet', set: '', round: '' };
    this.sides = ok ? saved.sides : defaultSides();
    this.played = ok ? saved.played : [];     // {k, id, kind, of?, marks: {side: {m, p, give?}}} in the order they were read
    this.byKey = new Map(this.played.map(e => [e.k, e]));
    this.cur = (ok && this.byKey.get(saved.cur)) || null;
    this.hist = ok ? saved.hist || [] : [];   // Back goes through these
    this.ahead = ok ? saved.ahead || [] : []; // random: questions Back left behind, next up again
    this.edits = (ok && saved.edits) || [];   // scores changed by hand: {k: the question that was up, side, from, to}
    this.maxSides = MAX_SIDES;
    this.done = ok && !!saved.done;
    this.list = [];
    this.source = null;
    this.byId = new Map();
    this.s = null;
  }

  toJSON() {
    return { v: 1, pick: this.pick, sides: this.sides, played: this.played, cur: this.cur?.k ?? null, hist: this.hist.slice(-TRAIL), ahead: this.ahead.slice(-TRAIL), edits: this.edits, done: this.done };
  }

  // ── What's read ──────────────────────────────────────────────────────
  get packet() { return this.pick.how === 'packet'; }
  get tb() { return this.s?.typeMode === 'tb'; }
  q(e = this.cur) { return (e && this.byId.get(e.id)) || null; }

  // The bank, the settings and ctx ({seen, saved}), whenever one of them changes. The question that's up stays up.
  configure({ questions, byId, settings, ctx = {} }) {
    this.byId = byId;
    this.s = settings;
    const here = new Set(this.played.map(e => e.id));
    // this game's own questions stay in the list when questions already heard are skipped
    const seen = ctx.seen && new Set([...ctx.seen].filter(id => !here.has(id)));
    this.ctx = { ...ctx, seen };
    if (!this.source || this.bank !== questions) {
      this.bank = questions;
      if (!this.source) this.source = new QuestionSource([], settings);
      this.source.setBank(questions);
    }
    if (this.packet && !this.pick.set) { this.list = []; this.full = 0; return; }
    const want = sourceSettings(settings, this.pick);
    this.source.configure(want, { ...ctx, seen });
    this.list = this.packet ? this.source.order : [];
    // how many there would be without the filters, to say when they leave some of the packet out
    this.full = this.packet ? questions.reduce((n, q) => n + (q.set === this.pick.set && (!this.pick.round || q.round === this.pick.round)
      && (want.typeMode === 'mixed' || (want.typeMode === 'visual' ? q.image : q.type === want.typeMode)) ? 1 : 0), 0) : 0;
  }

  // A packet's (or round's) questions with every filter but the subjects: what the subject picker counts.
  // subjects: with them too (which rounds have any).
  matching({ set, round = '' }, subjects = false) {
    const s = this.s, filters = subjects ? s.filters : { ...s.filters, subjects: [], subcats: [] };
    return new QuestionSource(this.bank.filter(q => q.set === set), sourceSettings({ ...s, filters }, { how: 'packet', set, round }), this.ctx).pool;
  }
  subjectCounts() { const { subjects, subcats } = facets(this.matching(this.pick)); return { subjects, subcats }; }

  get size() { return this.packet ? this.list.length : this.source?.size || 0; }

  // Starting another packet, or random: nothing is up until Start. Scores stay.
  choose(pick) {
    Object.assign(this.pick, pick);
    this.cur = null;
    this.done = false;
    this.hist = [];
    this.ahead = [];
  }

  // Where the question that's up is in the packet; when the filters have since left it out, the place before the
  // one that follows it.
  get at() {
    const q = this.q();
    if (!q) return -1;
    const i = this.list.indexOf(q);
    if (i >= 0) return i;
    const after = this.list.findIndex(x => comparePacketOrder(x, q) > 0);
    return after < 0 ? this.list.length - 1 : after - 1;
  }

  entry(q, of = null) {
    // one packet: a question read before is the same one again, with its marks
    let e = this.packet ? this.played.findLast(x => x.id === q.id) : null;
    if (e) return e;
    if (!of && q.type === 'bonus' && this.packet) {
      const t = this.played.findLast(x => { const tq = this.byId.get(x.id); return tq?.type === 'tossup' && samePair(tq, q); });
      if (t) of = t.k;
    }
    e = { k: (this.played.at(-1)?.k || 0) + 1, id: q.id, kind: 'tossup', ...(of ? { of } : {}), marks: {} };
    // random questions are numbered as they're read, a bonus like its toss-up; a packet's have their own numbers
    if (!this.packet) e.n = (of && this.byKey.get(of)?.n) || Math.max(0, ...this.played.map(x => x.n || 0)) + 1;
    this.played.push(e);
    this.byKey.set(e.k, e);
    this.fold();
    return e;
  }

  // Long sessions: the oldest questions' points move into the score itself.
  fold() {
    while (this.played.length > KEEP) {
      const e = this.played.shift();
      this.byKey.delete(e.k);
      for (const s of this.sides) s.adj += this.pointsOf(e, s.id);
    }
  }

  // 'bonus': the one a team earned, theirs alone. Any other bonus is a boss-up: read to everyone like a toss-up, for a
  // toss-up's points, negs included, so its kind is 'tossup'. Settled once something is marked on it.
  kindOf(e) {
    const q = this.q(e), mode = this.s.typeMode;
    if (q?.type !== 'bonus' || mode === 'mixed') return 'tossup';
    return this.winner(this.byKey.get(e.of)) != null || (mode === 'tb' && this.s.keepScore === false && !this.live) ? 'bonus' : 'tossup';
  }
  isBoss(e) { return this.q(e)?.type === 'bonus' && e.kind !== 'bonus'; }
  num(e) { return e.n || this.q(e)?.num || ''; }
  label(e) { const q = this.q(e); return q ? `${kindName(q, this.isBoss(e))}${this.num(e) ? ` ${this.num(e)}` : ''}` : 'Question'; }

  show(e) {
    if (!Object.keys(e.marks).length) e.kind = this.kindOf(e);
    this.cur = e; this.done = false; ReadIds.add(e.id);
    return e;
  }

  // Whether a bonus follows the toss-up that's up: someone got it, or nobody is keeping score.
  wantsBonus(e = this.cur) {
    return this.canBonus(e) && ((this.s.keepScore === false && !this.live) || this.winner(e) != null);
  }
  canBonus(e = this.cur) {
    const q = this.q(e);
    if (!this.tb || q?.type !== 'tossup' || this.done) return false;
    if (!this.packet) return true;
    const b = this.list[this.at + 1];
    return !!b && b.type === 'bonus' && samePair(b, q);
  }

  // how: 'next'; 'bonus' (read the toss-up's bonus although nobody earned it); 'skip' (leave out the earned bonus).
  // Returns the question's entry, or null at the end of the packet or when nothing matches.
  next(how = 'next') {
    if (this.done) return null;
    const cur = this.cur, q = this.q();
    const bonus = how === 'bonus' ? this.canBonus() : how === 'skip' ? false : this.wantsBonus();
    let e = null;
    if (this.packet) {
      let i = this.at + 1;
      if (this.tb && q?.type === 'tossup' && !bonus) while (this.list[i]?.type === 'bonus' && samePair(this.list[i], q)) i++;
      if (i >= this.list.length) { this.done = !!this.list.length; return null; }
      e = this.entry(this.list[i]);
    } else {
      let up = this.byKey.get(this.ahead.at(-1));
      if (up && cur && up.of === cur.k && !bonus) { this.ahead.pop(); up = this.byKey.get(this.ahead.at(-1)); }
      if (bonus && up?.of !== cur.k) {
        const b = this.source.bonusFor(q);
        if (b) e = this.entry(b, cur.k);
      }
      if (!e && up) { this.ahead.pop(); e = up; }
      if (!e) { const d = this.draw(); if (d) e = this.entry(d); }
      if (!e) return null;
    }
    if (cur) this.hist.push(cur.k);
    return this.show(e);
  }

  // A random question, not one already read in this game while there are others.
  draw() {
    const had = new Set(this.played.map(e => e.id));
    let q = null;
    for (let i = Math.min(300, this.source.size); i >= 0; i--) {
      q = this.source.next();
      if (!q || !had.has(q.id)) break;
    }
    return q;
  }

  get canBack() { return this.done || this.hist.some(k => this.byKey.has(k)); }
  back() {
    if (this.done) { this.done = false; return this.cur; }
    while (this.hist.length) {
      const e = this.byKey.get(this.hist.pop());
      if (!e) continue;
      if (!this.packet && this.cur) this.ahead.push(this.cur.k);
      return this.show(e);
    }
    return null;
  }

  // Any question of the packet (the Question list), or one already read (the session list).
  goTo(q) { return this.jump(this.entry(q)); }
  jump(e) {
    if (!e || (e === this.cur && !this.done)) return e;
    if (this.cur) (this.packet ? this.hist : this.ahead).push(this.cur.k);
    return this.show(e);
  }

  // ── Who got what ─────────────────────────────────────────────────────
  winner(e) { return this.sides.find(s => e?.marks[s.id]?.m === 'right')?.id ?? null; }

  // Who can be marked on the question that's up: everyone, or the team that earned the bonus (plus anyone marked on
  // it before the toss-up's ruling was changed).
  eligible(e = this.cur) {
    const ids = this.sides.map(s => s.id);
    if (e?.kind !== 'bonus') return ids;
    const w = this.winner(this.byKey.get(e.of));
    return w == null ? ids : ids.filter(id => id === w || e.marks[id]);
  }

  // m: 'right' | 'neg' | 'wrong'; the same mark again takes it off. Only one side can be right.
  mark(side, m) {
    const e = this.cur;
    if (!e || this.done || !this.eligible(e).includes(side)) return;
    if (e.marks[side]?.m === m) { delete e.marks[side]; return; }
    const s = this.s;
    if (m === 'right') for (const id of Object.keys(e.marks)) if (e.marks[id].m === 'right') delete e.marks[id];
    const give = m === 'neg' && s.negToOther && this.sides.length === 2;
    e.marks[side] = {
      m, p: m === 'right' ? (e.kind === 'bonus' ? s.bonusPts : s.tossupPts) : m === 'neg' && !give ? -s.interruptPenalty : 0,
      ...(give ? { give: s.interruptPenalty } : {}),
      n: Math.max(0, ...Object.values(e.marks).map(x => x.n || 0)) + 1,     // who answered first, second...
    };
  }
  // A question's marks in the order they were given: [{s: side, m, pts, give?}]
  marksOf(e) {
    return Object.entries(e.marks).filter(([s]) => this.sides.some(x => x.id === +s)).sort((a, b) => (a[1].n || 0) - (b[1].n || 0))
      .map(([s, x]) => ({ s: +s, m: x.m, pts: x.p, ...(x.give ? { give: x.give } : {}) }));
  }

  pointsOf(e, side) {
    let n = 0;
    for (const [id, x] of Object.entries(e.marks)) n += +id === side ? x.p : x.give || 0;
    return n;
  }
  score(side) { return (this.sides.find(s => s.id === side)?.adj || 0) + this.played.reduce((n, e) => n + this.pointsOf(e, side), 0); }

  // The score after each thing that changed it, newest last: [{e: entry} | {edit}, totals: {side: score}]. Worked out
  // backwards from the score now, so a ruling changed later moves every total after it.
  timeline() {
    const list = this.edits.filter(x => !this.byKey.has(x.k)).map(edit => ({ edit }));
    for (const e of this.played) list.push({ e }, ...this.edits.filter(x => x.k === e.k).map(edit => ({ edit })));
    const now = Object.fromEntries(this.sides.map(s => [s.id, this.score(s.id)]));
    for (const x of list.reverse()) {
      x.totals = { ...now };
      for (const id of Object.keys(now)) now[id] -= x.e ? this.pointsOf(x.e, +id) : x.edit.side === +id ? x.edit.to - x.edit.from : 0;
    }
    return list.reverse();
  }

  addSide() {
    if (this.sides.length >= this.maxSides) return null;
    const id = Math.max(0, ...this.sides.map(s => s.id)) + 1;
    const used = new Set(this.sides.map(s => s.name));
    const s = { id, name: 'ABCDEFGHIJKLMNOP'.split('').map(l => `Team ${l}`).find(n => !used.has(n)) || `Team ${id}`, adj: 0 };
    this.sides.push(s);
    return s;
  }
  removeSide(id) {
    if (this.sides.length < 2) return;
    this.sides = this.sides.filter(s => s.id !== id);
    this.edits = this.edits.filter(x => x.side !== id);
    for (const e of this.played) delete e.marks[id];
  }
  setScore(id, value) {
    const s = this.sides.find(x => x.id === id);
    const from = this.score(id);
    if (!s || !Number.isFinite(value) || value === from) return;
    s.adj += value - from;
    const k = this.cur?.k || 0, last = this.edits.at(-1);
    if (last && last.k === k && last.side === id) { last.to = value; if (last.from === value) this.edits.pop(); }   // still being put right
    else this.edits.push({ k, side: id, from, to: value });
  }

  // Scores to 0 and a fresh list of what was read; the question that's up stays, unmarked.
  reset() {
    for (const s of this.sides) s.adj = 0;
    for (const e of this.played) { e.marks = {}; delete e.buzz; }
    this.edits = [];
    this.played = this.cur ? [this.cur] : [];
    if (this.cur) delete this.cur.of;
    this.byKey = new Map(this.played.map(e => [e.k, e]));
    if (this.cur) this.cur.kind = this.kindOf(this.cur);
    this.hist = [];
    this.ahead = [];
  }
}
