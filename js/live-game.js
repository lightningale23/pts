// A live room's game: a person reads the questions out loud and everyone's device is a buzzer (js/live.js has the
// connections and the players' page; the host's page is the Read page, js/reader.js). The questions, marks and scores
// are ReaderGame's (js/reader-game.js); this adds the players, their teams, who buzzed first and who still can.
// No page code: tested in tests/live.test.js.
import { pictureNotice } from './questions.js';

export const MAX_TEAMS = 24;      // people playing on their own count as a team of one
export const CHAT_KEPT = 50;      // chat messages a player joining, or getting back in, is sent
export const LATE_MS = 1000;      // a buzz pressed in time still counts if it gets here this soon after

const kindName = q => `${q.image ? 'Visual ' : ''}${q.type === 'bonus' ? 'bonus' : 'toss-up'}`.replace(/^./, c => c.toUpperCase());

export class LiveRoom {
  constructor(game, saved = null) {
    this.game = game;
    game.live = true;
    game.maxSides = MAX_TEAMS;
    this.players = new Map();   // id → {id, name, side: team or null, pic, online}
    for (const p of saved?.players || []) this.players.set(p.id, { id: p.id, name: p.name, side: p.side ?? null, pic: '', online: false });
    this.seq = 1;               // goes up whenever the buzzers start over, so a late buzz can't count for the next question
    this.buzz = null;           // who has the floor: {id, name, side, also: [{id, name, ms}]}
    this.pending = [];          // buzzes waiting to be compared
    this.shut = null;           // the buzzers are off: {why: 'time' | 'host', at}
    this.clock = null;          // {id, label, ms, end, over} on the host's performance.now()
    this.key = this.keyNow();
    this.chat = saved?.chat || [];   // the last messages: [{n, id, name, text, host}], n counting up
  }

  toJSON() { return { game: this.game.toJSON(), players: [...this.players.values()].map(({ id, name, side }) => ({ id, name, side })), chat: this.chat }; }

  get entry() { return this.game.done ? null : this.game.cur; }
  keyNow() { return this.game.done ? 'done' : this.game.cur?.k ?? 0; }
  side(id) { return this.game.sides.find(s => s.id === id); }

  // After anything changed: another question is up (the buzzers start over), or a team is gone.
  sync() {
    const key = this.keyNow();
    if (key !== this.key) {
      const was = this.game.byKey.get(this.key);
      if (was) was.shown = true;      // players can read it in the history now
      this.key = key;
      this.shut = null;
      this.again();
    }
    for (const p of this.players.values()) if (p.side != null && !this.side(p.side)) p.side = null;
    if (this.buzz && !this.side(this.buzz.side)) this.again();
  }
  again() { this.buzz = null; this.pending = []; this.seq++; }

  // ── Players ──────────────────────────────────────────────────────────
  join(id, { name, pic }) {
    const p = this.players.get(id);
    if (p) Object.assign(p, { name, pic, online: true });
    else this.players.set(id, { id, name, pic, side: null, online: true });
    for (const s of this.game.sides) if (s.solo === id) s.name = name;
  }
  leave(id) { const p = this.players.get(id); if (p) p.online = false; }
  remove(id) { this.players.delete(id); this.tidy(); }

  // A team's ID, or 'solo': on their own, as a team of one.
  setSide(id, to) {
    const p = this.players.get(id), g = this.game;
    if (!p) return false;
    if (to === 'solo') {
      let s = g.sides.find(x => x.solo === id);
      if (!s) { s = g.addSide(); if (!s) return false; s.name = p.name; s.solo = id; }
      to = s.id;
    }
    const s = this.side(to);
    if (!s || (s.solo && s.solo !== id)) return false;
    p.side = to;
    this.tidy();
    return true;
  }
  // A team of one that's been left, and never scored, goes.
  tidy() {
    const g = this.game, used = new Set([...this.players.values()].map(p => p.side));
    for (const s of [...g.sides]) {
      if (s.solo && !used.has(s.id) && !g.score(s.id) && !g.played.some(e => e.marks[s.id])) g.removeSide(s.id);
    }
  }

  // ── Chat ─────────────────────────────────────────────────────────────
  // A player's message, or the host's (id null, with the name the host goes by). Gives it back, or null if it's empty.
  say(id, text, name = this.players.get(id)?.name) {
    const t = String(text ?? '').trim().slice(0, 300);
    if (!t || (id != null && !this.players.has(id))) return null;
    const m = { n: (this.chat.at(-1)?.n || 0) + 1, id, name: name || 'Host', text: t, ...(id == null ? { host: true } : {}) };
    this.chat = [...this.chat, m].slice(-CHAT_KEPT);
    return m;
  }

  // ── Buzzing ──────────────────────────────────────────────────────────
  // Why nobody can buzz right now ('' = the buzzers are on).
  get why() {
    const g = this.game, e = this.entry;
    if (this.buzz) return 'buzz';
    if (!e) return '';      // nothing's being read: buzzing is a test
    if (g.winner(e) != null) return 'over';
    if (this.bonusFor != null) return e.marks[this.bonusFor] ? 'out' : 'bonus';
    const sides = new Set([...this.players.values()].filter(p => p.online && p.side != null).map(p => p.side));
    if (sides.size && [...sides].every(id => e.marks[id])) return 'out';
    return this.shut ? this.shut.why : '';
  }
  // The team whose bonus is up.
  get bonusFor() {
    const g = this.game, e = this.entry;
    return e?.kind === 'bonus' ? g.winner(g.byKey.get(e.of)) : null;
  }
  // This player has had a go at this question, or their team has.
  isOut(p) { const m = this.entry?.marks || {}; return !!m[p.side] || !!this.entry?.buzz?.some(b => b.p === p.id && m[b.s]); }

  // at: when it was pressed, now: when it got here. True when it's the first one in: decide() compares it with any
  // others a moment later, so a slow connection doesn't lose to a later press on a fast one.
  press(id, { at, now, seq = this.seq }) {
    const p = this.players.get(id);
    if (!p || p.side == null || seq !== this.seq || this.isOut(p)) return false;
    if (this.buzz) {
      if (this.buzz.id !== id && !this.buzz.also.some(b => b.id === id)) this.buzz.also.push({ id, name: p.name, ms: Math.max(0, Math.round(at - this.buzz.at)) });
      return false;
    }
    const why = this.why;
    if (why && !(why === 'time' && at <= this.shut.at && now - this.shut.at < LATE_MS)) return false;
    if (this.pending.some(b => b.id === id)) return false;
    this.pending.push({ id, at });
    return this.pending.length === 1;
  }
  decide() {
    const list = this.pending.filter(b => this.players.has(b.id)).sort((a, b) => a.at - b.at);
    this.pending = [];
    if (!list.length || this.buzz) return null;
    const who = b => this.players.get(b.id), [first, ...rest] = list, p = who(first);
    this.buzz = { id: p.id, name: p.name, side: p.side, at: first.at, also: rest.map(b => ({ id: b.id, name: who(b).name, ms: Math.round(b.at - first.at) })) };
    this.shut = null;
    if (this.entry) (this.entry.buzz ||= []).push({ p: p.id, n: p.name, s: p.side });
    return this.buzz;
  }
  // The host: that buzz doesn't count.
  dropBuzz() {
    if (!this.buzz) return;
    this.entry?.buzz?.pop();
    this.again();
  }
  // Buzzers off and on.
  close(why, at) { if (!this.buzz) this.shut = { why, at }; }
  open() { if (this.shut) { this.shut = null; this.seq++; } }

  // Right, neg or wrong, for the team that has the floor or any other. Then the others can buzz again, unless it was right.
  mark(side, m) {
    const g = this.game;
    g.mark(side, m);
    if (this.buzz && (this.buzz.side === side || g.winner(this.entry) != null)) this.again();
  }

  // ── What was scored, by whom ─────────────────────────────────────────
  // A question's buzzes with their rulings, then marks the host gave without one. Two buzzes by one team (a ruling was
  // taken back): the last one has the mark.
  acts(e) {
    const list = (e.buzz || []).filter(b => this.side(b.s));
    return [...list.map((b, i) => ({ p: b.p, n: b.n, s: b.s, x: list.findLastIndex(y => y.s === b.s) === i ? e.marks[b.s] : null })),
      ...Object.entries(e.marks).filter(([s]) => !list.some(b => b.s === +s)).map(([s, x]) => ({ n: '', s: +s, x }))]
      .map(({ x, ...a }) => ({ ...a, m: x?.m || '', pts: x?.p || 0, ...(x?.give ? { give: x.give } : {}) }));
  }
  playerStats() {
    const out = new Map([...this.players.keys()].map(id => [id, { pts: 0, right: 0, neg: 0, wrong: 0 }]));
    for (const e of this.game.played) for (const a of this.acts(e)) {
      const s = a.m && out.get(a.p);
      if (s) { s.pts += a.pts; s[a.m]++; }
    }
    return out;
  }

  // ── What players are sent ────────────────────────────────────────────
  label(e) {
    const q = this.game.q(e);
    return q ? `${kindName(q)}${this.game.packet && q.num ? ` ${q.num}` : ''}` : 'Question';
  }
  state() {
    const g = this.game, e = this.entry, q = g.q(e), stats = this.playerStats();
    const got = e && this.acts(e).find(a => a.m === 'right');
    return {
      seq: this.seq, why: this.why, done: g.done,
      q: q ? { k: e.k, label: this.label(e), subject: q.subject, mc: q.format === 'mc', ...(q.image ? { image: q.image, note: pictureNotice(q)?.short || '' } : {}) } : null,
      bonus: this.bonusFor, got: got || null, buzz: this.buzz && { ...this.buzz, at: undefined }, clock: this.clock,
      teams: g.sides.map(s => ({ id: s.id, name: s.name, score: g.score(s.id), ...(s.solo ? { solo: s.solo } : {}) })),
      players: [...this.players.values()].map(p => ({ ...p, out: this.isOut(p), ...stats.get(p.id) })),
    };
  }
  // The history, oldest first: every question read with who buzzed, and the score after it. The question's text and
  // answer come once the host has moved on from it.
  rows() {
    const g = this.game;
    return g.timeline().map(({ e, edit, totals }) => {
      if (edit) return { id: `x${g.edits.indexOf(edit)}`, edit: { s: edit.side, from: edit.from, to: edit.to }, totals };
      const q = g.q(e), up = e === this.entry;
      return {
        id: `q${e.k}`, label: this.label(e), subject: q?.subject || '', acts: this.acts(e), totals, ...(up ? { up } : {}),
        ...(q && e.shown && !up ? { text: q.question, choices: q.choices || null, answer: q.choices && q.answerLetter ? `${q.answerLetter}) ${q.answerText}` : q.answer } : {}),
      };
    });
  }

  // For the lobby: "Team A 24, Team B 16".
  scoreLine() { return this.game.sides.map(s => `${s.name} ${this.game.score(s.id)}`).join(', '); }
}

// ── A player's buzzer ────────────────────────────────────────────────────
// What it shows, from the host's state: {look: on | mine | other | off | good | bad, label, text}. me: this player's ID.
export function buzzerOf(st, me) {
  const p = st.players.find(x => x.id === me), team = id => st.teams.find(t => t.id === id)?.name || 'another team';
  const mine = p?.side, b = st.buzz;
  if (!p || mine == null) return { look: 'off', label: '', text: 'Pick a team to play.' };
  if (b) {
    if (b.id === me) return { look: 'mine', label: 'You!', text: st.q ? 'Say your answer.' : 'Your buzzer works.' };
    const late = b.also.find(x => x.id === me);
    const who = b.name === team(b.side) ? b.name : `${b.name} (${team(b.side)})`;
    return { look: 'other', label: b.name, text: late ? `${who} was first, by ${(Math.max(late.ms, 10) / 1000).toFixed(2)} s.` : `${who} buzzed.` };
  }
  if (!st.q) return { look: 'on', label: 'Buzz', text: st.done ? "That's the end of the packet." : 'Nothing is being read yet. Try your buzzer.' };
  if (st.why === 'over') {
    const g = st.got, us = g.s === mine;
    return { look: us ? 'good' : 'off', label: us ? 'Correct' : '', text: `${g.n || team(g.s)} got it${g.pts ? `: +${g.pts}` : ''}${g.n && g.n !== team(g.s) ? ` for ${team(g.s)}` : ''}.` };
  }
  if (st.why === 'bonus') return st.bonus === mine ? { look: 'bonus', label: 'Bonus', text: 'Your bonus. No need to buzz.' } : { look: 'off', label: '', text: `Bonus for ${team(st.bonus)}.` };
  if (st.why === 'out') return { look: 'off', label: '', text: 'Nobody got it.' };
  if (p.out) return { look: 'bad', label: 'Out', text: 'Your team has had its try at this one.' };
  if (st.why === 'time') return { look: 'off', label: '', text: 'Time is up.' };
  if (st.why) return { look: 'off', label: '', text: 'The host turned the buzzers off.' };
  return { look: 'on', label: 'Buzz', text: 'Buzz when you know it.' };
}

// When a buzz was pressed, on the host's clock. The player's device says (ClockSync); what it says is held to what its
// connection allows, so a wrong clock can't win a race by much. rtt: the connection's last round trip.
export function pressedAt(at, now, rtt) {
  const trip = Number.isFinite(rtt) ? rtt : 150;
  if (!Number.isFinite(at)) return now - trip / 2;
  return Math.min(now, Math.max(now - Math.min(600, trip + 50), at));
}
// How long to wait for other buzzes that were pressed at the same time: the slowest player's way here.
export function waitFor(rtts) { return Math.min(200, Math.round(Math.max(0, ...rtts.filter(Number.isFinite)) / 2) + 15); }

