import { Emitter, later, cancel } from './util.js';
import { tokenize, tokenDelay, spokenTokens, introTokens, listPick } from './text.js';
import { estimateMs, describeVoice } from './speech.js';
import { checkAnswer, answerParts } from './checker.js';
import { pictureNotice } from './questions.js';

// The game engine runs reading, buzzing, timers and scoring. In solo play it
// runs in your browser; in a multiplayer room it runs in the host's browser and
// every event it emits is broadcast to the other players.
//
// Events (all JSON-serializable):
//   question {meta, n, eligible}     token {i, tok}       readEnd {}
//   timer {kind, ms}                 timerStop {kind}
//   buzz {pid, name, frac, interrupt}                     live {pid, text}
//   judged {index, pid, name, text, correct, points, interrupt, timedOut, override?}
//   resume {locked}                  reveal {...}         scores {players, teams}
//   paused {} resumed {}             chat {pid, name, text, ts}   empty {}
//   read aloud: spoken {at}  said {from, start, gap, lag}  (speakAt / start: host clock, see js/net.js);
//   question, resume and resumed carry speakAt and minGap
export class GameEngine extends Emitter {
  constructor({ source, settings }) {
    super();
    this.source = source;
    this.settings = settings;
    this.players = new Map();
    this.phase = 'idle';
    this.timers = {};
    this.pendingBonus = null;
    this.paused = false;
    // Rooms: how far ahead (ms) the voices are told to start, so the message reaches every
    // player in time (set by RoomHost; 0 in practice).
    this.speechLead = () => 0;
    // and the slowest player's voice start-up time, which the host's voice leaves between sentences
    this.speechGap = () => 0;
  }

  // When the voices should start reading (performance.now() on this device; players convert it),
  // and how long the host's voice waits between sentences at least.
  speechTiming() {
    return { speakAt: Math.round((performance.now() + Math.max(0, this.speechLead() || 0)) * 10) / 10, minGap: Math.round(Math.max(0, this.speechGap() || 0)) };
  }

  // ── Players ──────────────────────────────────────────────────────────
  addPlayer(id, name, team = '', pic = '') {
    let p = this.players.get(id);
    if (p) { p.online = true; p.name = name || p.name; if (team) p.team = team; p.pic = pic; }
    else {
      p = { id, name: name || 'Player', team, pic, score: 0, tu: 0, neg: 0, wrong: 0, bonus: 0, bonusSeen: 0, buzzes: 0, online: true };
      this.players.set(id, p);
    }
    this.emitScores();
    return p;
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    p.online = false;
    if (this.phase === 'answering' && this.buzzer === id) this.submit(id, '', true);
    this.emitScores();
  }

  updatePlayer(id, patch) {
    const p = this.players.get(id);
    if (!p) return;
    if (patch.name) p.name = String(patch.name).slice(0, 24);
    if (patch.team != null) p.team = patch.team;
    if (patch.pic != null) p.pic = patch.pic;
    this.emitScores();
  }

  resetScores() {
    for (const p of this.players.values()) Object.assign(p, { score: 0, tu: 0, neg: 0, wrong: 0, bonus: 0, bonusSeen: 0, buzzes: 0 });
    this.emitScores();
  }

  lockKey(pid) {
    const p = this.players.get(pid);
    return this.settings.teams && p?.team ? `team:${p.team}` : pid;
  }

  scoresPayload() {
    const players = [...this.players.values()].map(p => ({ ...p }));
    const teams = {};
    if (this.settings.teams) {
      for (const p of players) if (p.team) teams[p.team] = (teams[p.team] || 0) + p.score;
    }
    return { players, teams };
  }

  emitScores() { this.emit('scores', this.scoresPayload()); }

  // ── Flow ─────────────────────────────────────────────────────────────
  next() {
    this.clearAllTimers();
    this.paused = false;
    let q, eligible = null;
    let open = false;
    if (this.pendingBonus) {
      ({ q, eligible, open = false } = this.pendingBonus);
      this.pendingBonus = null;
    } else {
      q = this.source.next();
      if (!q) { this.phase = 'empty'; this.emit('empty', {}); return; }
    }
    this.begin(q, eligible, open);
  }

  // open: a bonus nobody earned (packet order, see openBonus): anyone may answer it, for no points.
  begin(q, eligible, open = false) {
    this.q = q;
    this.open = !!open;
    // Read "Physics, Toss-up, Short answer" first, like a moderator (setting: announce).
    this.introLen = this.settings.announce === false ? 0 : 3;
    this.tokens = [...(this.introLen ? introTokens(q) : []), ...tokenize(q)];
    this.i = 0;
    // In mixed mode every question, bonuses included, is buzzed in like a toss-up.
    this.kind = this.settings.typeMode === 'mixed' ? 'tossup' : q.type;
    this.eligible = eligible;
    this.locked = new Set();
    this.buzzer = null;
    this.judgments = [];
    this.readDone = false;
    this.answered = false;
    this.phase = 'reading';
    if (this.kind === 'bonus' && !this.open) {
      for (const pid of eligible || [...this.players.keys()]) {
        const p = this.players.get(pid);
        if (p) p.bonusSeen++;
      }
      this.emitScores();
    }
    // Listen mode (read aloud): nothing is shown while the question is read. The host's
    // voice paces the reading: its view reports the position (listenAt) and the end
    // (listenEnd). A fallback timer ends the reading if the voice never does.
    this.listen = !!this.settings.readAloud;
    const speech = this.listen ? spokenTokens(this.tokens) : null;
    this.emit('question', {
      meta: metaOf(q), kind: this.kind, announce: this.introLen > 0, n: this.tokens.length, eligible, open: this.open,
      listen: this.listen, speech, rate: this.settings.voiceRate,
      // rooms: the host's voice, for everyone (players' devices find the same or the closest)
      voice: this.listen ? describeVoice(this.settings.voiceURI) : undefined,
      // where each answer choice starts, so the voice can pause before it
      breaks: this.listen ? choiceStarts(this.tokens) : undefined,
      // a device that can't (or won't) play the voice shows the question instead
      tokens: this.listen ? this.tokens : undefined,
      // read on screen: the whole question's shape, so the view can hold its space from the start
      // (rooms send players a copy with the words masked; js/net.js)
      layout: this.listen ? undefined : this.tokens,
      instant: !!this.settings.instant,
      ...(this.listen ? this.speechTiming() : {}),
    });
    if (this.listen) this.startListenFallback();
    else this.scheduleTick();
  }

  // ── Listen mode ──────────────────────────────────────────────────────
  startListenFallback() {
    cancel(this.timers.tick);
    const rest = spokenTokens(this.tokens.slice(this.i));
    const ms = estimateMs(rest, this.settings.voiceRate) * 2 + 8000;
    this.timers.tick = later(() => this.listenEnd(), ms);
  }

  listenAt(i) {
    if (!this.listen || this.phase !== 'reading' || this.paused || this.readDone) return;
    const before = this.i;
    this.i = Math.max(this.i, Math.min(this.tokens.length - 1, i | 0));
    // rooms: a player whose device can't play the voice shows the words as the host's voice reaches them
    if (this.i > before) this.emit('spoken', { at: this.i });
  }

  // The host's voice started a sentence: players keep their own voices in step with it.
  listenSaid({ from, start, gap, lag } = {}) {
    if (!this.listen || this.phase !== 'reading' || this.paused || this.readDone || !Number.isFinite(start)) return;
    this.emit('said', { from: from | 0, start: Math.round(start * 10) / 10, ...(Number.isFinite(gap) ? { gap: Math.round(gap) } : {}),
      ...(Number.isFinite(lag) ? { lag: Math.round(lag) } : {}) });
  }

  listenEnd() {
    if (!this.listen || this.phase !== 'reading' || this.paused || this.readDone) return;
    cancel(this.timers.tick);
    this.i = this.tokens.length;
    this.onReadEnd();
  }

  // Where to start reading again after a buzz or a pause: the word the voice was on.
  continueReading() {
    if (this.listen) { this.startListenFallback(); return; }
    this.scheduleTick();
  }

  // On-screen reading: a word at a time at the reading speed. Words are timed by the clock, not
  // by counting timers, so a timer that runs late (a host's background tab) catches up at once.
  scheduleTick(fresh = true) {
    if (this.paused || this.phase !== 'reading' || this.readDone) return;
    if (this.settings.instant) {
      while (this.i < this.tokens.length) this.emit('token', { i: this.i, tok: this.tokens[this.i++] });
      this.onReadEnd();
      return;
    }
    if (fresh || !Number.isFinite(this.due)) this.due = Date.now() + (this.i === 0 ? 500 : this.wordDelay(this.i - 1));
    cancel(this.timers.tick);
    this.timers.tick = later(() => this.tick(), Math.max(0, this.due - Date.now()));
  }

  wordDelay(i) { return tokenDelay(this.tokens[i], this.settings.wpm || 250); }

  tick() {
    if (this.phase !== 'reading' || this.paused || this.readDone) return;
    const now = Date.now();
    do {
      this.emit('token', { i: this.i, tok: this.tokens[this.i] });
      this.i++;
      if (this.i >= this.tokens.length) { this.onReadEnd(); return; }
      this.due += this.wordDelay(this.i - 1);
    } while (this.due <= now && this.phase === 'reading' && !this.paused);
    this.scheduleTick(false);
  }

  onReadEnd() {
    this.readDone = true;
    this.emit('readEnd', {});
    if (this.kind === 'tossup') this.startTimer('buzz', this.buzzWindowMs(), () => this.reveal('dead'));
    else this.startTimer('answer', this.bonusSeconds() * 1000, () => this.bonusTimeout());
  }

  // Time for a bonus: a visual bonus (one with a picture) gets its own, longer time.
  bonusSeconds() {
    const s = this.settings;
    return this.q?.image ? (s.visualTime ?? 30) : s.bonusTime;
  }

  // Time to answer after a buzz: a visual bonus (mixed mode) gets its own, longer time.
  answerSeconds() {
    const s = this.settings;
    return this.q?.image ? (s.visualAnswerTime ?? 14) : s.answerTime;
  }

  // A bonus read as a toss-up keeps the bonus's longer thinking time as its buzz window.
  buzzWindowMs() {
    return (this.q?.type === 'bonus' ? this.bonusSeconds() : this.settings.buzzWindow) * 1000;
  }

  bonusTimeout() {
    const answerer = (this.eligible || [])[0];
    if (answerer && this.players.has(answerer)) this.submit(answerer, '', true);
    else this.reveal('dead');
  }

  canBuzz(pid) {
    return this.kind === 'tossup' && this.phase === 'reading' && !this.paused &&
      this.players.has(pid) && !this.locked.has(this.lockKey(pid));
  }

  // heardAt: read aloud in a room, the word the player's own voice was on when they buzzed (the
  // host's voice may be a word or two further by the time the buzz arrives).
  buzz(pid, heardAt) {
    if (!this.canBuzz(pid)) return false;
    cancel(this.timers.tick);
    this.clearTimer('buzz');
    const p = this.players.get(pid);
    p.buzzes++;
    this.buzzer = pid;
    // Read aloud: a buzz once the voice is on the last word isn't an interrupt (the word is
    // all but said, and the device hears the end a moment after the audio stops).
    // A player's own position counts when it's close to the host's (a few words either way).
    const at = this.listen && !this.readDone && Number.isFinite(heardAt)
      ? Math.max(this.i - 12, Math.min(this.i + 3, this.tokens.length - 1, Math.round(heardAt))) : this.i;
    this.interrupt = !this.readDone && !(this.listen && at >= this.tokens.length - 1);
    // How far into the question itself (not the lead-in) the buzz came.
    const body = this.tokens.length - this.introLen;
    this.buzzFrac = body > 0 ? Math.min(1, Math.max(0, at - this.introLen) / body) : 1;
    this.phase = 'answering';
    this.emit('buzz', { pid, name: p.name, frac: this.buzzFrac, interrupt: this.interrupt, at });
    this.startTimer('answer', this.answerSeconds() * 1000, () => this.submit(pid, '', true));
    return true;
  }

  live(pid, text) {
    const ok = (this.phase === 'answering' && pid === this.buzzer) ||
      (this.kind === 'bonus' && this.phase === 'reading' && (!this.eligible || this.eligible.includes(pid)));
    if (ok) this.emit('live', { pid, text: String(text).slice(0, 200) });
  }

  submit(pid, text, timedOut = false) {
    if (this.kind === 'tossup') {
      if (this.phase !== 'answering' || pid !== this.buzzer) return false;
    } else {
      if (this.phase !== 'reading' || this.answered) return false;
      if (this.eligible ? !this.eligible.includes(pid) : !this.players.has(pid)) return false;
    }
    this.clearTimer('answer');
    const res = checkAnswer(this.q, text);
    const p = this.players.get(pid);
    const s = this.settings;
    const points = this.kind === 'tossup'
      ? (res.correct ? s.tossupPts : (this.interrupt ? -s.interruptPenalty : 0))
      : (res.correct && !this.open ? s.bonusPts : 0);
    if (p) {
      p.score += points;
      if (this.kind === 'tossup') { if (res.correct) p.tu++; else if (this.interrupt) p.neg++; else p.wrong++; }
      else if (this.open) { /* practice only: not in the bonus tally */ }
      else if (res.correct) p.bonus++; else p.wrong++;
    }
    const j = {
      index: this.judgments.length, pid, name: p?.name || '?', text: String(text || '').slice(0, 200),
      correct: res.correct, close: !res.correct && res.reason === 'close', points, kind: this.kind,
      ...(res.reason === 'unsimplified' ? { unsimplified: true } : {}),
      ...(res.parts ? { parts: res.parts.map(x => x.correct) } : {}),
      interrupt: this.kind === 'tossup' && this.interrupt, timedOut, ...(this.open ? { open: true } : {}), frac: this.kind === 'tossup' ? this.buzzFrac : null,
    };
    this.judgments.push(j);
    this.emit('judged', j);
    this.emitScores();

    if (this.kind === 'tossup') {
      if (res.correct) { this.queueBonus(pid); this.reveal('correct'); }
      else {
        this.locked.add(this.lockKey(pid));
        this.buzzer = null;
        if (this.anyoneCanStillBuzz()) {
          this.phase = 'reading';
          this.emit('resume', { locked: [...this.locked], at: this.i, ...(this.listen && !this.readDone ? this.speechTiming() : {}) });
          if (!this.readDone) this.continueReading();
          else this.startTimer('buzz', this.buzzWindowMs(), () => this.reveal('dead'));
        } else this.reveal('incorrect');
      }
    } else {
      this.answered = true;
      this.reveal(res.correct ? 'correct' : 'incorrect');
    }
    return true;
  }

  anyoneCanStillBuzz() {
    for (const p of this.players.values()) if (p.online && !this.locked.has(this.lockKey(p.id))) return true;
    return false;
  }

  queueBonus(pid) {
    if (this.settings.typeMode !== 'tb' || this.kind !== 'tossup') return;
    this.pendingBonus = null;   // an open bonus waiting (see queueOpenBonus) gives way to the earned one
    const b = this.source.bonusFor(this.q);
    if (!b) return;
    const team = this.settings.teams && this.players.get(pid)?.team;
    const eligible = team ? [...this.players.values()].filter(p => p.team === team).map(p => p.id) : [pid];
    this.pendingBonus = { q: b, eligible, forPid: pid };
  }

  // Packet order with toss-ups then bonuses: when nobody earns a toss-up's bonus, the packet's bonus is
  // still read next, open to everyone for no points (reading a packet shouldn't skip its bonuses).
  queueOpenBonus() {
    if (this.pendingBonus || this.settings.typeMode !== 'tb' || this.kind !== 'tossup' || this.q?.type !== 'tossup') return;
    const b = this.source.openBonus?.(this.q);
    if (b) this.pendingBonus = { q: b, eligible: null, open: true };
  }

  reveal(outcome) {
    this.clearAllTimers();
    this.phase = 'revealed';
    this.paused = false;
    this.queueOpenBonus();
    this.lastReveal = {
      outcome,
      kind: this.kind,
      q: this.q,
      tokens: this.tokens,
      judgments: this.judgments,
      hasBonus: !!this.pendingBonus,
    };
    this.emit('reveal', this.lastReveal);
    if (this.settings.autoNext > 0) {
      this.timers.auto = later(() => { if (this.phase === 'revealed') this.next(); }, this.settings.autoNext * 1000);
    }
  }

  // Change a ruling after the fact ("I was right" / "I was wrong" / host ruling).
  override(index, correct) {
    const j = this.judgments?.[index];
    if (!j || j.voided || j.correct === correct) return false;
    const s = this.settings;
    const newPts = j.kind === 'tossup' ? (correct ? s.tossupPts : (j.interrupt ? -s.interruptPenalty : 0)) : (correct && !j.open ? s.bonusPts : 0);
    const p = this.players.get(j.pid);
    if (p) {
      p.score += newPts - j.points;
      if (j.kind === 'tossup') {
        if (correct) { p.tu++; if (j.interrupt) p.neg--; else p.wrong--; }
        else { p.tu--; if (j.interrupt) p.neg++; else p.wrong++; }
      } else if (!j.open) { p.bonus += correct ? 1 : -1; p.wrong += correct ? -1 : 1; }
    }
    Object.assign(j, { correct, points: newPts, override: true, close: false });
    // Ruled right after the fact: in a real match the question ended there, so
    // anyone who buzzed later gets their points (or penalty) taken back.
    if (j.kind === 'tossup' && correct) {
      for (const later of this.judgments.slice(index + 1)) {
        if (!later || later.voided || later.kind !== 'tossup') continue;
        const lp = this.players.get(later.pid);
        if (lp) {
          lp.score -= later.points;
          if (later.correct) lp.tu--; else if (later.interrupt) lp.neg--; else lp.wrong--;
        }
        Object.assign(later, { voided: true, points: 0, override: true });
        this.emit('judged', later);
      }
      if (this.pendingBonus && this.pendingBonus.forPid !== j.pid) this.pendingBonus = null;
    }
    if (j.kind === 'tossup' && correct && (!this.pendingBonus || this.pendingBonus.open) && this.q?.type === 'tossup') this.queueBonus(j.pid);
    if (j.kind === 'tossup' && !correct && this.pendingBonus?.forPid === j.pid) this.pendingBonus = null;
    if (this.phase === 'revealed') this.queueOpenBonus();
    this.emit('judged', j);
    this.emitScores();
    if (this.lastReveal) this.lastReveal.hasBonus = !!this.pendingBonus;
    this.emit('pending', { hasBonus: !!this.pendingBonus });
    return true;
  }

  // Show the answer now and stay on this question (Next moves on).
  giveUp() {
    if (this.phase === 'reading' || this.phase === 'answering') this.reveal('gaveup');
  }

  // Skipping a question being read moves on to whatever follows it (in packet order, a toss-up's bonus);
  // Skip once the answer is showing also skips a bonus waiting after it.
  skip() {
    if (this.phase === 'reading' || this.phase === 'answering') this.reveal('skipped');
    else this.pendingBonus = null;
    this.next();
  }

  pause() {
    if (this.phase !== 'reading' || this.paused) return;
    this.paused = true;
    cancel(this.timers.tick);
    for (const kind of ['buzz', 'answer']) {
      const t = this.timers[kind];
      if (t) { this.pausedTimer = { kind, remaining: Math.max(500, t.end - Date.now()), fn: t.fn }; this.clearTimer(kind); }
    }
    this.emit('paused', {});
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.emit('resumed', { at: this.i, ...(this.listen && !this.readDone && !this.pausedTimer ? this.speechTiming() : {}) });
    if (this.pausedTimer) {
      const { kind, remaining, fn } = this.pausedTimer;
      this.pausedTimer = null;
      this.startTimer(kind, remaining, fn);
    } else this.continueReading();
  }

  chat(pid, text) {
    const p = this.players.get(pid);
    const t = String(text || '').trim().slice(0, 300);
    if (t) this.emit('chat', { pid, name: p?.name || '?', text: t, ts: Date.now() });
  }

  stop() {
    this.clearAllTimers();
    this.phase = 'idle';
  }

  // ── Timers ───────────────────────────────────────────────────────────
  startTimer(kind, ms, fn) {
    this.clearTimer(kind, true);
    const t = { fn, end: Date.now() + ms };
    t.handle = later(() => { delete this.timers[kind]; fn(); }, ms);
    this.timers[kind] = t;
    this.emit('timer', { kind, ms });
  }

  clearTimer(kind, silent = false) {
    const t = this.timers[kind];
    if (!t) return;
    cancel(t.handle);
    delete this.timers[kind];
    if (!silent) this.emit('timerStop', { kind });
  }

  clearAllTimers() {
    cancel(this.timers.tick);
    cancel(this.timers.auto);
    delete this.timers.tick;
    delete this.timers.auto;
    this.clearTimer('buzz');
    this.clearTimer('answer');
    this.pausedTimer = null;
  }

  // Everything a player who joins mid-question needs to catch up.
  snapshot() {
    const t = this.timers.buzz || this.timers.answer;
    return {
      phase: this.phase,
      paused: this.paused,
      meta: this.q ? metaOf(this.q) : null,
      kind: this.kind,
      announce: (this.introLen || 0) > 0,
      n: this.tokens?.length || 0,
      listen: !!this.listen,
      tokens: this.phase === 'revealed' || this.listen ? [] : (this.tokens || []).slice(0, this.i),
      eligible: this.eligible,
      open: !!this.open,
      buzzer: this.buzzer,
      buzzerName: this.buzzer ? this.players.get(this.buzzer)?.name : null,
      timer: t ? { kind: this.timers.buzz ? 'buzz' : 'answer', ms: t.end - Date.now() } : null,
      reveal: this.phase === 'revealed' ? this.lastReveal : null,
      scores: this.scoresPayload(),
    };
  }
}

// Token indices where an answer choice begins: W) X) Y) Z), and numbered statements
// ("1) Pith; 2) Xylem" or one per line) in select-all and ordering questions.
export function choiceStarts(tokens) {
  const out = [];
  tokens.forEach((t, i) => {
    if (t.intro) return;
    if (t.lab || /^\(?(?:[1-9]|I{1,3}|IV|V|VI)[).]$/.test(t.t) || (t.br && /^\(?(?:[1-9]|I{1,3}|IV|V)[).]/.test(t.t))) out.push(i);
  });
  return out;
}

export function metaOf(q) {
  const parts = answerParts(q);
  return { id: q.id, subject: q.subject, type: q.type, format: q.format, set: q.set, round: q.round, num: q.num, level: q.level, image: q.image,
    ...(pictureNotice(q) ? { picNote: pictureNotice(q).short } : {}),
    // a question in parts ("1) ...; 2) ...") is typed, not tapped: one button would answer one part
    ...(parts ? { parts: parts.length, ...(typeof parts[0].label === 'string' ? { partLabels: parts.map(p => p.label) } : {}) } : { pick: listPick(q) }) };
}
