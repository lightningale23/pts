// The Read page: for someone who reads the questions out loud to people in the same room (a practice, a scrimmage).
// The whole question and its answer are up at once; the reader presses who got it, and the page keeps the score, the
// clocks and the place in the packet. What comes next and who got what is ReaderGame (js/reader-game.js); which
// questions, with the same filters as practice, is the settings panel (js/settings.js, its `reader` mode).
// The same page is the host's side of a live room (this.live, js/live.js): who buzzed shows above the scores, the
// clocks show on everyone's device, and the players are listed beside the question.
import { $, el, qs, store } from './util.js';
import { tokenize, tokensHtml, richText, plainText } from './text.js';
import { play, wakeSound } from './sound.js';
import { Bookmarks } from './bookmarks.js';
import { starButton, visualFigure, reportButton, shareButton, googleButton, moreActions, packetAnswerHtml, pictureCreditLine } from './game-view.js';
import { SettingsPanel, loadReaderSettings, saveReaderSettings, textSize } from './settings.js';
import { ReaderGame, pickSubject, pickSubcat, subcatsOf, pickedParts } from './reader-game.js';
import { SUBJECT_SHORT, SUBCATEGORY_SHORT } from './questions.js';
import { difficultyBadge, formatDifficulty, roundKey } from './difficulty.js';
import { copyText } from './game-view.js';
import { listLink } from './list.js';
import { installGestures } from './gestures.js';
import { openExport } from './export.js';
import { setName, setNodes, sourceNodes, packetsLink } from './sets.js';
import { roomBar, actsNodes, totalsNode, playerGroups, points, tagNode, tagOf, groupRows, rowHead } from './live.js';

const plural = (n, one) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
const roundName = r => (/^\d+$/.test(r) ? `Round ${r}` : r);
const kindName = q => `${q.image ? 'Visual ' : ''}${q.type === 'bonus' ? 'bonus' : 'toss-up'}`.replace(/^./, c => c.toUpperCase());
const ADD = { doe: 'DOE rounds', practice: 'Practice banks' };
const EYE = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/><path class="slash" d="M4 4l16 16"/></svg>';

export class Reader {
  // bank() → what's loaded ({comp, questions, byId, facets(filters), ratings, loading}) or null; ensure() fetches the
  // question banks the filters need; seen() → {seen, saved} question IDs; openSettings() shows the panel on phones.
  constructor({ bank, ensure, seen, openSettings }) {
    Object.assign(this, { bank, ensure, seen, openSettings });
    this.settings = loadReaderSettings();
    this.panel = new SettingsPanel($('#read-settings'), { onChange: (s, what) => this.changed(s, what), reader: true });
    this.stage = $('#rd-stage');
    this.game = null;
    this.comp = null;
    this.clock = null;
    this.live = null;       // hosting a live room: {host (LiveHost), link, leave(), onPicture(player)}
    this.peek = false;      // the answer was asked for (when it's hidden)
    this.picking = true;    // phones: the packet and round choices are open
    $('#rd-clear').addEventListener('click', () => this.newGame());
    $('#rd-download').addEventListener('click', () => this.download());
    this.share = el('button', { class: 'link-btn share-btn', id: 'rd-share', type: 'button', title: 'Copy a link that shows this packet as a plain list, answers included', onclick: () => this.shareList() }, 'Share list');
    $('#rd-download').before(this.share);
    document.addEventListener('keydown', e => this.key(e));
    // moving through the buttons with Tab: Enter and Space press the button, as anywhere (hosting, they're shortcuts)
    document.addEventListener('keydown', e => { if (e.key === 'Tab') this.tabbing = true; }, true);
    document.addEventListener('pointerdown', () => { this.tabbing = false; }, true);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.stayAwake(); });
    Bookmarks.on('change', () => { if (!this.hidden) this.drawStar(); });
    installGestures(this.stage, {
      ok: () => !this.hidden && !$('#dialog').open && !document.body.dataset.sheet,
      handle: g => {
        if (g === 'doubletap' || g === 'swipeleft') return this.next() ? 'Next ›' : '';
        if (g === 'swiperight') return this.back() ? '‹ Back' : '';
        return '';
      },
    });
  }

  get hidden() { return $('#view-read').hidden; }
  get gameKey() { return `pts.reader.v1${this.comp === 'sb' ? '' : `.${this.comp}`}`; }
  save() {
    if (this.live) { this.live.save(); this.live.host.changed(); } else if (this.game) store.set(this.gameKey, this.game.toJSON());
  }
  get room() { return this.live?.host.room || null; }
  get keeps() { return !!this.live || this.settings.keepScore !== false; }

  // ── Hosting a live room ──────────────────────────────────────────────
  // live: {host, link, leave, save, onPicture, chatButton}; null when the room closes (the page's own game comes back).
  setLive(live) {
    this.stopClock();
    this.live = live;
    this.panel.liveRoom = !!live;
    this.comp = null;      // the game is set up again by refresh()
    $('#view-read').classList.toggle('live', !!live);
    for (const [id, at] of [['rd-live', '.rd-dock'], ['rd-players', '.play-side'], ['rd-room', '.play-side']]) {
      let box = $(`#${id}`);
      if (!box) $(`#view-read ${at}`).prepend(box = el('div', { id, class: { 'rd-room': 'room-bar', 'rd-live': 'rd-live', 'rd-players': 'panel rd-players' }[id] }));
      box.hidden = !live;
      if (!live) box.replaceChildren();
    }
    this.sig = {};
    this.byHand = false;    // the buttons to rule for any team are open
    this.editing = false;   // the players' teams can be changed
    if (!live) return;
    live.host.on('change', () => this.drawRoom());
    live.host.on('buzz', () => this.onBuzz());
    live.host.on('sys', text => { if (this.live === live) $('#rd-room .room-role').textContent = text; });
    $('#rd-room').replaceChildren(...roomBar({
      code: live.host.code, link: live.link, role: 'Keep this tab open.', chat: live.chatButton,
      leave: el('button', { class: 'btn small', type: 'button', onclick: () => live.leave() }, el('span', { class: 'l' }, 'Close room'), el('span', { class: 's' }, 'Close')),
    }));
  }
  onBuzz() {
    this.stopClock();
    if (this.settings.sound) play('buzz');
    if (this.settings.autoClock && this.game.cur && !this.game.done) { this.toggleClock('answer'); if (this.clock) this.clock.auto = true; }
  }
  // Something changed in the room: who's here, who buzzed, a team. Parts that look the same aren't drawn again, so a
  // button isn't swapped under the finger pressing it.
  drawRoom() {
    if (!this.live || this.comp == null) return;
    const room = this.room, st = room.state();
    const part = (name, what, draw) => { const now = JSON.stringify(what); if (this.sig[name] !== now) { this.sig[name] = now; draw(); } };
    const clocks = [!!st.buzz, st.q?.k, st.done];
    part('strip', [st.why, st.buzz, st.got, st.bonus, st.q?.k, st.done, st.teams.map(t => t.name), st.players.length, this.byHand], () => this.drawStrip(st));
    part('sides', [st.teams, st.q?.k, st.done, this.game.cur?.marks, st.buzz?.side, this.byHand], () => this.drawSides());
    part('clocks', clocks, () => this.drawClocks());
    part('controls', [st.q?.k, st.done, st.why, this.game.size], () => this.drawControls());
    part('history', room.rows(), () => this.drawHistory());
    part('players', [st.players, st.teams, st.buzz?.id, this.editing], () => this.drawPlayers(st));
  }

  // Who has the floor, with the three rulings; or whether the buzzers are on.
  drawStrip(st = this.room.state()) {
    const box = $('#rd-live'), g = this.game, team = id => st.teams.find(t => t.id === id)?.name || '';
    const btn = (text, key, fn, cls = '', title = '') => el('button', { class: `btn ${cls}`, type: 'button', title, onclick: fn }, text, key ? [' ', el('kbd', {}, key)] : null);
    const rule = (side, m, text, key) => btn(text, key, () => this.mark(side, m), `rd-rule ${m}`);
    // for someone with no device, or to change a ruling
    const hand = () => btn(this.byHand ? 'Done' : 'Rule by hand', '', () => { this.byHand = !this.byHand; this.drawRoom(); }, 'rd-hand', 'Mark any team, without a buzz, or change a ruling');
    const b = st.buzz, off = (text, ...more) => [el('p', { class: 'rd-who quiet' }, text), more.length ? el('div', { class: 'rd-rules' }, ...more) : ''];
    let parts;
    if (b) {
      parts = [el('p', { class: 'rd-who' }, el('b', {}, b.name), b.name !== team(b.side) ? el('span', {}, team(b.side)) : '',
        b.also.length ? el('small', {}, `then ${b.also.map(a => `${a.name} +${(a.ms / 1000).toFixed(2)} s`).join(', ')}`) : ''),
        el('div', { class: 'rd-rules' }, ...(st.q ? [rule(b.side, 'right', 'Correct', 'C'), rule(b.side, 'neg', 'Neg', 'N'), rule(b.side, 'wrong', 'Incorrect', 'I')] : []),
          btn('Clear', 'X', () => this.dropBuzz(), '', "This buzz doesn't count: turns the buzzers back on"))];
    } else if (!st.q) parts = off(st.players.length ? 'Try your buzzers.' : 'Waiting for players…');
    else if (st.bonus != null) {
      const m = g.cur.marks[st.bonus]?.m;
      parts = [el('p', { class: 'rd-who' }, el('span', {}, 'Bonus for'), el('b', {}, team(st.bonus)), m ? el('small', {}, m === 'right' ? 'Correct' : 'Incorrect') : ''),
        el('div', { class: 'rd-rules' }, rule(st.bonus, 'right', 'Correct', 'C'), rule(st.bonus, 'wrong', 'Incorrect', 'I'))];
      for (const x of parts[1].children) x.setAttribute('aria-pressed', String(x.classList.contains(m)));
    } else if (st.why === 'over') parts = off(`${st.got.n ? `${st.got.n}${st.got.n === team(st.got.s) ? '' : ` (${team(st.got.s)})`}` : team(st.got.s)} got it.`, hand());
    else if (st.why === 'out') parts = off('Nobody got it.', hand());
    else {
      parts = off(st.why === 'time' ? 'Time! Buzzers off.' : st.why ? 'Buzzers off.' : 'Buzzers on.',
        hand(), btn(st.why ? 'Turn on' : 'Turn off', 'O', () => this.toggleBuzzers()));
    }
    // phones: the answer is often behind these buttons, so it's here too while a ruling is due
    const q = g.q();
    if (q && (b || st.bonus != null) && (this.settings.showAnswer !== false || this.peek)) {
      parts.splice(1, 0, el('p', { class: 'rd-strip-key', html: q.choices && q.answerLetter ? `${q.answerLetter}) ${richText(q.answerText)}` : richText(q.answer) }));
    }
    box.classList.toggle('lit', !!b);
    box.replaceChildren(...parts);
  }
  dropBuzz() { this.room.dropBuzz(); this.stopClock(); this.save(); }
  toggleBuzzers() {
    const room = this.room;
    if (['time', 'host'].includes(room.why)) room.open(); else if (!room.why) room.close('host', performance.now());
    this.stopClock();
    this.save();
  }
  drawPlayers(st = this.room.state()) {
    const box = $('#rd-players'), host = this.live.host;
    if (box.contains(document.activeElement) && document.activeElement.matches('select')) { this.sig.players = ''; return; }   // drawn once the list closes
    const tools = !this.editing ? null : p => el('span', { class: 'lv-tools' },
      el('select', { 'aria-label': `${p.name}'s team`, title: 'Move to another team', onblur: () => this.drawRoom(), onchange: e => { const v = e.target.value; e.target.blur(); this.room.setSide(p.id, v === 'solo' ? 'solo' : +v); this.save(); } },
        p.side == null ? el('option', { value: '', selected: true }, 'No team') : '',
        st.teams.filter(t => !t.solo).map(t => el('option', { value: t.id, selected: t.id === p.side }, t.name)),
        el('option', { value: 'solo', selected: st.teams.find(t => t.id === p.side)?.solo === p.id }, 'On their own')),
      el('button', { class: 'btn small', type: 'button', title: 'Take out of the room', 'aria-label': `Take ${p.name} out of the room`, onclick: () => { host.kick(p.id); this.live.save(); } }, '✕'));
    box.replaceChildren(el('div', { class: 'rd-players-head' }, el('h2', {}, 'Players'),
      st.players.length ? el('button', { class: 'link-btn', type: 'button', onclick: () => { this.editing = !this.editing; this.drawRoom(); } }, this.editing ? 'Done' : 'Move or remove') : ''), ...playerGroups(st, { tools, onPicture: this.live.onPicture }));
  }

  // ── Coming and going ─────────────────────────────────────────────────
  // The page opens, or the questions changed (loaded, the other competition, more banks, the ratings).
  refresh() {
    const b = this.bank();
    if (!b) return;
    if (this.comp !== b.comp) {
      this.stopClock();
      this.comp = b.comp;
      this.settings = loadReaderSettings();
      this.game = this.live ? this.room.game : new ReaderGame(store.get(this.gameKey, null));
      this.picking = !this.game.cur;
    }
    if (this.hidden) return;   // drawn when it's opened
    this.setUp();
    this.drawPanel();
    this.draw();
  }
  leave() { this.focus(false); if (this.live) return; this.stopClock(); this.lock?.release?.().catch(() => {}); this.lock = null; }

  // Settings that came from another device.
  synced() {
    const next = loadReaderSettings();
    for (const k of Object.keys(this.settings)) if (!(k in next)) delete this.settings[k];
    Object.assign(this.settings, next);
    if (this.game) this.refresh();
  }

  setUp() {
    const b = this.bank();
    this.game.configure({ questions: b.questions, byId: b.byId, settings: this.settings, ctx: this.seen() });
  }
  drawPanel() {
    this.facets = this.bank().facets(this.settings.filters);
    this.panel.onePacket = this.game.packet;
    this.panel.render(this.settings, this.facets);
    this.drawPool();
  }
  drawPool() {
    const g = this.game, loading = this.bank().loading;
    const text = g.packet && !g.pick.set ? 'No packet picked' : g.size ? qs(g.size) : 'No Qs';
    this.panel.setPoolCount(text + (loading ? `. Loading ${loading}…` : ''));
  }

  changed(s, what) {
    saveReaderSettings(s);
    if (what === 'view') { this.draw(); return; }
    if (what !== 'filters') { this.drawSides(); this.drawClocks(); return; }
    this.ensure();
    if (this.game.done) { this.game.choose({}); this.picking = true; this.save(); }   // read to the end: what matches now starts over
    const facets = this.bank().facets(s.filters);
    const redraw = facets !== this.facets;
    this.setUp();
    if (redraw) this.drawPanel(); else this.drawPool();
    this.draw();
  }

  choose(pick) {
    this.stopClock();
    this.game.choose(pick);
    this.picking = true;
    this.save();
    this.setUp();
    this.drawPanel();
    this.draw();
  }

  // ── Moving ───────────────────────────────────────────────────────────
  moved(ok) {
    this.stopClock();
    this.peek = false;
    this.picking = false;
    this.byHand = false;
    this.save();
    this.draw();
    if (ok) this.toTop();
    return ok;
  }
  next(how = 'next') {
    const g = this.game;
    if (!g || g.done || !g.size) return false;
    wakeSound();
    const had = g.cur;
    const e = g.next(how);
    return this.moved(!!e || g.done !== !had);
  }
  back() { return this.game?.canBack ? this.moved(!!this.game.back()) : false; }
  jump(e) { this.game.jump(e); this.moved(true); }
  // phones: a new question starts at its top, whatever the last one was scrolled to
  toTop() {
    const top = this.stage.getBoundingClientRect().top - ($('.topbar')?.getBoundingClientRect().bottom || 0) - 8;
    if (top < 0) window.scrollBy({ top, behavior: 'instant' });
  }

  mark(side, m) {
    const g = this.game;
    const had = JSON.stringify(g.cur?.marks);
    if (this.live) this.room.mark(side, m); else g.mark(side, m);
    if (JSON.stringify(g.cur?.marks) === had) return;
    if (g.cur.marks[side]) this.stopClock();
    this.save();
    if (this.live) return;   // drawRoom has drawn it
    this.drawSides();
    this.drawClocks();
    this.drawControls();
    this.drawHistory();
  }

  // ── Clocks ───────────────────────────────────────────────────────────
  // One button, the clock that's due. Toss-up: time to buzz once it's read. Bonus: time to answer. In a live room, after
  // a buzz: time to answer (owner, 2027-01-02: 2 seconds there, and no such clock on the Read page).
  clocks() {
    const g = this.game, q = g.q(), s = this.settings;
    if (!q || g.done) return [];
    const bonusTime = q.image ? s.visualTime ?? 30 : s.bonusTime;
    if (this.room?.buzz) return [{ id: 'answer', label: 'Timer', what: 'to answer', s: s.liveAnswer, key: 'Space' }];
    const bonus = g.cur.kind === 'bonus';
    return [{ id: 'main', label: 'Timer', what: bonus ? 'for the bonus' : 'to buzz', s: q.type === 'bonus' ? bonusTime : s.buzzWindow, key: 'Space' }];
  }
  // Hosting: the clock goes to every player's page.
  tellClock() {
    if (!this.live) return;
    const c = this.clock;
    this.live.host.setClock(c && { id: c.id, label: c.label, ms: c.ms, end: c.end, over: c.over });
  }
  toggleClock(id) {
    if (this.clock?.id === id && !this.clock.over) { this.stopClock(); return; }
    const c = this.clocks().find(x => x.id === id);
    if (!c) return;
    this.stopClock();
    wakeSound();
    if (id === 'main') this.room?.open();
    this.clock = { id, label: c.label, ms: c.s * 1000, end: performance.now() + c.s * 1000, over: false, warned: c.s <= 10 };
    this.clock.timer = setInterval(() => this.tick(), 100);
    this.drawClocks();
    this.tellClock();
  }
  stopClock() {
    if (!this.clock) return;
    clearInterval(this.clock.timer);
    this.clock = null;
    if (this.game) this.drawClocks();
    this.tellClock();
  }
  tick() {
    const c = this.clock, left = c.end - performance.now();
    if (!c.warned && left <= 5000) { c.warned = true; if (this.settings.sound) play('tick'); }   // "5 seconds"
    if (left <= 0) {
      clearInterval(c.timer);
      c.over = true;
      if (this.settings.sound) play('time');
      if (c.id === 'main') this.room?.close('time', c.end);   // the time to buzz ran out
      this.drawClocks();
      this.tellClock();
      return;
    }
    const b = $(`#rd-clocks [data-clock="${c.id}"]`);
    if (!b) return;
    b.style.setProperty('--left', left / c.ms);
    b.querySelector('b').textContent = `${Math.ceil(left / 1000)} s`;
  }
  drawClocks() {
    $('#rd-clocks').replaceChildren(...this.clocks().map(c => {
      const on = this.clock?.id === c.id, over = on && this.clock.over;
      return el('button', {
        class: `btn rd-clock${on ? (over ? ' over' : ' on') : ''}`, type: 'button', dataset: { clock: c.id }, onclick: () => this.toggleClock(c.id),
        title: `${c.s} seconds ${c.what} (${c.key})`, 'aria-pressed': String(on && !over),
      }, el('span', {}, over ? 'Time!' : c.label), el('b', {}, over ? '' : `${on ? Math.ceil((this.clock.end - performance.now()) / 1000) : c.s} s`), c.key ? el('kbd', {}, c.key) : null);
    }));
  }

  // ── Drawing ──────────────────────────────────────────────────────────
  draw() {
    const g = this.game;
    if (!g) return;
    this.drawPick();
    this.drawQuestion();
    this.drawSides();
    this.drawClocks();
    this.drawControls();
    this.drawHistory();
    this.sig = {};
    this.drawRoom();
    if (g.cur || this.live) this.stayAwake();
  }

  where() { const p = this.game.pick; return `${setName(p.set)}${p.round ? `, ${roundName(p.round)}` : ''}`; }

  drawPick() {
    const g = this.game, b = this.bank(), f = this.settings.filters, fc = this.facets;
    const diff = d => (b.ratings && d != null ? ` · ${formatDifficulty(d)}` : '');
    const seg = el('div', { class: 'seg rd-how', role: 'radiogroup', 'aria-label': 'What to read' },
      [['packet', 'A packet'], ['random', 'Random']].map(([v, text]) => el('label', {},
        el('input', { type: 'radio', name: 'rd-how', value: v, checked: g.pick.how === v, onchange: () => this.choose({ how: v }) }), el('span', {}, text))));
    const box = $('#rd-pick');
    const parts = [seg];
    let goTo = null;
    if (g.packet) {
      const sets = fc.sets, known = sets.some(([s]) => s === g.pick.set);
      const more = Object.keys(ADD).filter(k => fc.offers?.[k] && !f[k]);
      const set = el('select', {
        id: 'rd-set',
        onchange: e => {
          const v = e.target.value;
          if (v[0] !== '+') { this.choose({ set: v, round: '' }); return; }
          f[v.slice(1)] = true;      // turns on the same switch the settings have
          this.changed(this.settings, 'filters');
          this.drawPanel();
        },
      }, el('option', { value: '' }, b.loading ? `Loading ${b.loading}…` : 'Pick a packet'),
        g.pick.set && !known ? el('option', { value: g.pick.set }, setName(g.pick.set)) : null,
        sets.map(([s, n]) => el('option', { value: s }, `${setName(s)} (${n.toLocaleString()})${diff(b.ratings?.sets.get(s))}`)),
        more.length ? el('optgroup', { label: 'More packets' }, more.map(k => el('option', { value: `+${k}` }, ADD[k]))) : null);
      set.value = g.pick.set;
      const rounds = fc.rounds?.get(g.pick.set) || [];
      const round = el('select', { id: 'rd-round', disabled: !g.pick.set, onchange: e => this.choose({ round: e.target.value }) },
        el('option', { value: '' }, rounds.length ? `All ${plural(rounds.length, 'round')}` : 'All rounds'),
        rounds.map(([r, n]) => el('option', { value: r }, `${roundName(r)} (${n})${diff(b.ratings?.rounds.get(roundKey(g.pick.set, r)))}`)));
      round.value = g.pick.round;
      parts.push(el('label', { class: 'field rd-set' }, el('span', { class: 'sr-only' }, 'Packet'), set), el('label', { class: 'field' }, el('span', { class: 'sr-only' }, 'Round'), round), this.subjectField());
      if (g.list.length && (g.cur || g.done)) goTo = this.goToList();
    } else {
      parts.push(this.subjectField(), el('p', { class: 'rd-random' },
        el('button', { class: 'link-btn', type: 'button', onclick: () => this.openSettings() }, 'Filters')));
    }
    // phones: once reading, one line with where you are and a way back to the choices
    const only = pickedParts(f).length ? this.subjectText() : '', at = g.packet && (g.q()?.round || g.pick.round);
    const line = el('p', { class: 'rd-line' }, el('b', {}, g.packet ? setNodes(g.pick.set) : 'Random Qs'), el('span', {}, [at ? roundName(at) : '', only].filter(Boolean).join(' · ')));
    box.classList.toggle('slim', !this.picking);
    box.replaceChildren(el('div', { class: 'rd-choices' }, parts), line, ...(goTo ? [goTo] : []),
      el('button', { class: 'btn small rd-change', type: 'button', onclick: () => { this.picking = true; this.drawPick(); } }, 'Change'));
  }

  // ── Subjects ─────────────────────────────────────────────────────────
  // "Physics, Biology: Genetics"; the same choice as Settings → Questions → Subjects, next to the packet.
  subjectText() {
    return pickedParts(this.settings.filters).map(([s, subs]) => `${SUBJECT_SHORT[s] || s}${subs.length > 2 ? `: ${subs.length} subcats` : subs.length ? `: ${subs.map(x => SUBCATEGORY_SHORT[x] || x).join(', ')}` : ''}`).join(', ') || 'All subjects';
  }
  subjectField() {
    const text = this.subjectText();
    return el('div', { class: 'field rd-subjects' }, el('span', { id: 'rd-subjects-l', class: 'sr-only' }, 'Subjects'),
      el('button', { type: 'button', id: 'rd-subjects', title: text, 'aria-haspopup': 'dialog', 'aria-labelledby': 'rd-subjects-l rd-subjects', disabled: this.game.packet && !this.game.pick.set, onclick: () => this.subjects() }, el('span', {}, text)));
  }
  // Each subject with its number of questions in what's being read; a subject that's on lists its subcategories.
  subjects() {
    const g = this.game, f = this.settings.filters, d = $('#dialog');
    const list = el('div', { class: 'rd-subject-list' }), count = el('p', { class: 'rd-subject-count', role: 'status' });
    const from = g.packet ? g.subjectCounts() : this.facets;
    const subcats = new Map(from.subcats);
    const pick = fn => { fn(); this.changed(this.settings, 'filters'); this.drawPanel(); draw(); };
    const chip = (attrs, checked, onPick, ...label) => el('label', { class: 'chip', ...attrs }, el('input', { type: 'checkbox', checked, onchange: e => pick(() => onPick(e.target.checked)) }), ...label);
    const draw = () => {
      const on = pickedParts(f).map(([s]) => s), at = document.activeElement?.closest?.('[data-k]')?.dataset.k;
      const names = [...from.subjects, ...on.filter(s => !from.subjects.some(([x]) => x === s)).map(s => [s, 0])];
      list.replaceChildren(
        el('div', { class: 'chips', role: 'group', 'aria-label': 'Subjects' },
          chip({ class: 'chip plain all-chip', dataset: { k: 'all' } }, !on.length, () => { f.subjects = []; f.subcats = []; }, 'All'),
          names.map(([s, n]) => chip({ dataset: { subject: s, k: s } }, on.includes(s), v => pickSubject(f, s, v), el('span', { class: 'dot' }), SUBJECT_SHORT[s] || s, el('span', { class: 'n' }, n.toLocaleString())))),
        ...on.map(s => {
          const picked = subcatsOf(f, s), have = subcats.get(s) || [];
          const all = [...have, ...picked.filter(x => !have.some(([y]) => y === x)).map(x => [x, 0])];
          return all.length ? el('div', { class: 'subcat-group' }, el('p', { class: 'subcat-subject' }, s),
            el('div', { class: 'chips', role: 'group', 'aria-label': `${s} subcategories` },
              chip({ class: 'chip small', dataset: { subject: s, k: `${s}|` } }, !picked.length, () => pickSubject(f, s, true), `All of ${SUBJECT_SHORT[s] || s}`),
              all.map(([x, n]) => chip({ class: 'chip small', title: x, dataset: { subject: s, k: `${s}|${x}` } }, picked.includes(x), v => pickSubcat(f, s, x, v), SUBCATEGORY_SHORT[x] || x, el('span', { class: 'n' }, n.toLocaleString()))))) : '';
        }));
      if (at) [...list.querySelectorAll('[data-k]')].find(x => x.dataset.k === at)?.querySelector('input').focus();
      count.textContent = g.size ? qs(g.size) : 'No Qs';
    };
    draw();
    d.replaceChildren(el('h2', {}, 'Subjects'), list,
      el('div', { class: 'actions rd-subject-done' }, count, el('button', { class: 'btn primary', type: 'button', onclick: () => d.close() }, 'Done')));
    d.showModal();
  }

  // Every question of the packet or round, to jump to one.
  goToList() {
    const g = this.game, cur = g.q();
    const groups = [];
    for (const q of g.list) {
      if (groups.at(-1)?.round !== q.round) groups.push({ round: q.round, list: [] });
      groups.at(-1).list.push(q);
    }
    const opts = list => list.map(q => el('option', { value: q.id, selected: q === cur }, `${kindName(q)} ${q.num} · ${q.subject}`));
    const sel = el('select', { onchange: e => { const q = this.bank().byId.get(e.target.value); if (q) { g.goTo(q); this.moved(true); } } },
      cur && !g.list.includes(cur) ? el('option', { value: cur.id, selected: true }, `${kindName(cur)} ${cur.num} · ${cur.subject}`) : null,
      groups.length > 1 ? groups.map(x => el('optgroup', { label: roundName(x.round) || 'Questions' }, opts(x.list))) : opts(groups[0].list));
    return el('label', { class: 'field rd-goto' }, el('span', { class: 'sr-only' }, 'Question'), sel);
  }

  drawQuestion() {
    const g = this.game, q = g.done ? null : g.q(), s = this.settings;
    const text = $('#rd-text');
    text.style.setProperty('--size', textSize() / 100);
    this.stage.dataset.subject = q?.subject || '';
    this.stage.dataset.how = g.pick.how;
    $('#rd-subject').textContent = q ? q.subject : g.done ? 'Finished' : '';
    $('#rd-kind').textContent = q ? `${g.label(g.cur)}, ${q.format === 'mc' ? 'multiple choice' : 'short answer'}` : '';
    $('#rd-source').replaceChildren(...(q ? [...sourceNodes(q), ...(packetsLink(q.set) ? [' ', packetsLink(q.set, true)] : [])] : []));
    const avg = q && this.bank().ratings;
    const badge = q && difficultyBadge(q.difficulty, { extra: avg ? [avg.rounds.get(roundKey(q.set, q.round)), avg.sets.get(q.set)].map((d, i) => (d != null ? `${i ? 'Set' : 'Round'}: ${formatDifficulty(d)}.` : '')).filter(Boolean).join(' ') : '' });
    $('#rd-diff').replaceChildren(...(badge ? [badge] : []));
    this.drawStar();
    const note = q && /(?:^|;\s*)reader note:\s*([^;]+)/i.exec(q.notes || '')?.[1];
    $('#rd-note').textContent = note ? `Note: ${note}` : '';
    $('#rd-note').hidden = !note;
    $('#rd-visual').replaceChildren(...(q?.image ? [visualFigure(q), el('p', { class: 'qnote' }, 'Show everyone')] : []));
    const answer = $('#rd-answer');
    answer.hidden = !q;
    if (!q) {
      answer.replaceChildren();
      text.replaceChildren(this.emptyState());
      return;
    }
    text.innerHTML = tokensHtml(tokenize(q));
    if (s.showAnswer === false && !this.peek) {
      answer.replaceChildren(el('button', { class: 'btn', type: 'button', onclick: () => { this.peek = true; this.drawQuestion(); } }, 'Show answer ', el('kbd', {}, 'A')));
      return;
    }
    const credit = pictureCreditLine(q);
    answer.replaceChildren(
      el('div', { class: 'rd-key', style: `--size:${textSize() / 100}` }, el('span', { class: 'reveal-label' }, 'Answer'),
        el('b', { html: q.choices && q.answerLetter ? `${q.answerLetter}) ${richText(q.answerText)}` : richText(q.answer) })),
      ...[q.accept ? el('p', { html: `<b>Accept:</b> ${richText(q.accept)}` }) : null,
        q.reject ? el('p', { class: 'rd-reject', html: `<b>Do not accept:</b> ${richText(q.reject)}` }) : null,
        packetAnswerHtml(q) ? el('p', { html: packetAnswerHtml(q) }) : null, credit].filter(Boolean),
      el('div', { class: 'reveal-actions' }, moreActions(size => [googleButton(q, size), shareButton(q, size), reportButton(q, {}, size)])));
  }

  drawStar() {
    const q = this.game && !this.game.done ? this.game.q() : null;
    $('#rd-star').replaceChildren(...(q ? [starButton(q)] : []));
  }

  emptyState() {
    const g = this.game, b = this.bank();
    const p = (...x) => el('p', { class: 'empty-state' }, ...x);
    if (g.done) {
      const up = this.nextRound();
      return el('div', {}, p(`End of ${this.where()}`),
        up ? el('p', {}, el('button', { class: 'btn primary', type: 'button', onclick: () => { this.choose({ round: up }); this.next(); } }, `Read ${roundName(up)}`)) : null);
    }
    const all = (cls = 'link-btn') => el('button', { class: cls, type: 'button', onclick: () => this.wholePacket() }, 'Read all');
    if (b.loading && !g.size) return p(`Loading ${b.loading}…`);
    if (g.cur) return p('Question not loaded.');
    if (g.packet && !g.pick.set) return p('');
    if (!g.size && g.packet && g.full) {
      const only = pickedParts(this.settings.filters).length && g.matching(g.pick).length;
      return el('div', {}, p(only ? `No ${this.subjectText()} in ${this.where()}` : 'Filtered out by your settings'), el('p', {}, all('btn')));
    }
    if (!g.size) return p('No questions match.');
    const left = g.full - g.list.length;
    return el('div', {},
      p(el('span', { class: 'keys-only' }, 'Press ', el('kbd', {}, this.live ? 'Enter' : 'N'), ' to start.'), el('span', { class: 'touch-only' }, 'Tap ', el('b', {}, 'Start'), '.')),
      g.packet && left > 0 ? p(`${left.toLocaleString()} filtered out. `, all()) : null);
  }
  // The round after this one that has questions to read.
  nextRound() {
    const { set, round } = this.game.pick;
    const list = (round && this.facets.rounds?.get(set)) || [];
    const i = list.findIndex(([r]) => r === round);
    if (i < 0) return null;
    const has = new Set(this.game.matching({ set }, true).map(q => q.round));
    return list.slice(i + 1).find(([r]) => has.has(r))?.[0];
  }
  // The packet as printed: drops what else the settings filter by.
  wholePacket() {
    Object.assign(this.settings.filters, { subjects: [], subcats: [], formats: [], level: '', savedOnly: false, unseenOnly: false, missedOnly: false, visuals: true });
    this.changed(this.settings, 'filters');
    this.drawPanel();
  }

  // Just the question, the scores and the buttons: no top bar, settings or packet choices (css: body.rd-focus).
  get focused() { return document.body.classList.contains('rd-focus'); }
  focus(on) {
    if (on === this.focused) return;
    document.body.classList.toggle('rd-focus', on);
    if (this.game) this.drawControls();
  }

  drawControls() {
    const g = this.game, q = g.q();
    const on = !!q && !g.done;
    const earned = on && g.wantsBonus(), could = on && !earned && g.canBonus();
    const btn = (label, key, fn, attrs = {}) => el('button', { class: 'btn', type: 'button', onclick: fn, ...attrs }, label, key ? [' ', el('kbd', {}, key)] : null);
    const live = !!this.live;
    const second = earned ? btn('Skip bonus', 'S', () => this.next('skip')) : could ? btn('Boss-up', live ? 'B' : 'U', () => this.next('bonus'), { title: `Read its bonus to everyone, for ${this.settings.tossupPts} points` }) : null;
    $('#rd-controls').replaceChildren(...[
      g.cur ? btn('Back', '←', () => this.back(), { disabled: !g.canBack }) : null,
      btn(!g.cur ? 'Start' : earned ? 'Bonus' : 'Next', live ? (earned ? 'B' : 'Enter') : 'N', () => this.next(), { class: 'btn primary', disabled: g.done || !g.size }),
      second,
      el('button', { class: 'btn rd-hide', type: 'button', html: EYE, title: 'Hide the menu and settings (H)', 'aria-label': 'Hide the menu and settings', 'aria-pressed': String(this.focused), onclick: () => this.focus(!this.focused) })].filter(Boolean));
  }

  drawSides() {
    const g = this.game, s = this.settings, box = $('#rd-sides'), status = $('#rd-status');
    const on = this.keeps;
    if (this.live && box.contains(document.activeElement) && document.activeElement.matches('input')) { if (this.sig) this.sig.sides = ''; return; }   // a score is being typed
    box.hidden = !on;
    status.textContent = '';
    if (!on) return;
    const e = g.done ? null : g.cur, can = e ? g.eligible(e) : [];
    if (e?.kind === 'bonus' && !this.live) {
      const w = g.winner(g.byKey.get(e.of));
      status.textContent = w != null ? `Bonus for ${g.sides.find(x => x.id === w).name}` : '';
    }
    const kinds = !e || (this.live && !this.byHand) ? [] : e?.kind === 'bonus' ? ['right', 'wrong'] : ['right', 'neg', 'wrong'];
    const words = this.live ? { right: 'Correct', neg: 'Neg', wrong: 'Incorrect' } : { right: 'Right', neg: 'Neg', wrong: 'Wrong' };
    box.dataset.n = g.sides.length;
    box.replaceChildren(...g.sides.map((side, i) => {
      const mine = e?.marks[side.id]?.m;
      const pts = { right: e?.kind === 'bonus' ? s.bonusPts : s.tossupPts, neg: s.interruptPenalty };
      const tip = { right: `${words.right}: +${pts.right}${i < 9 ? ` (${i + 1})` : ''}`, wrong: `${words.wrong}, no points`,
        neg: `Neg, wrong before the question was finished: ${s.negToOther && g.sides.length === 2 ? `+${pts.neg} to the other team` : `−${pts.neg}`}${i < 9 ? ` (Shift+${i + 1})` : ''}` };
      return el('div', { class: `rd-side${e && !can.includes(side.id) ? ' off' : ''}${this.room?.buzz?.side === side.id ? ' buzzing' : ''}`, role: 'group', 'aria-label': side.name },
        el('div', { class: 'rd-head' },
          el('button', { class: 'rd-name', type: 'button', title: 'Names, scores, more teams', onclick: () => this.teams(side.id) }, el('span', {}, side.name)),
          el('button', { class: 'rd-score', type: 'button', title: 'Change the score', 'aria-label': `${side.name}'s score: ${g.score(side.id)}. Change it`, onclick: x => this.editScore(side, x.currentTarget) }, points(g.score(side.id)))),
        kinds.length ? el('div', { class: 'rd-marks' }, kinds.map(m => el('button', {
          class: `btn small rd-mark ${m}`, type: 'button', title: tip[m], 'aria-pressed': String(mine === m), disabled: !can.includes(side.id),
          onclick: () => this.mark(side.id, m),
        }, words[m]))) : null);
    }));
  }

  // The score turns into a box to type in: Enter or leaving it saves, Esc doesn't.
  editScore(side, button) {
    const g = this.game, was = g.score(side.id);
    let done = false;
    const finish = save => {
      if (done) return;
      done = true;
      const v = Math.round(+input.value);
      if (save && input.value.trim() !== '' && v !== was) g.setScore(side.id, v);
      input.blur();
      input.remove();
      this.save();
      this.drawSides();
      if (!this.live) this.drawControls();
    };
    const input = el('input', { class: 'rd-score', type: 'number', step: 1, value: was, 'aria-label': `${side.name}'s score`, onblur: () => finish(true),
      onkeydown: e => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(e.key === 'Enter'); } } });
    button.replaceWith(input);
    input.focus();
    input.select();
  }

  drawHistory() {
    const g = this.game, list = $('#rd-history');
    const read = g.played.filter(e => g.q(e));
    $('#rd-clear').disabled = $('#rd-download').disabled = !read.length;
    $('#rd-history-h').textContent = this.live ? 'Who buzzed' : 'Questions read';
    const name = id => g.sides.find(s => s.id === id)?.name || '';
    const back = e => { this.jump(e); if (this.live) { this.byHand = true; this.drawRoom(); } if (document.body.dataset.sheet) $('#sheet-close').click(); };
    this.share.disabled = g.packet ? !g.pick.set : !read.length;
    if (this.live) {
      list.replaceChildren(...groupRows(this.room.rows().slice(-80)).map(group => el('li', { class: 'lv-row' }, group.map(r => {
        const inner = [rowHead(r, name), totalsNode(r.totals, g.sides), r.edit ? null : el('span', { class: 'lv-acts' }, actsNodes(r.acts, name, r.up ? '' : '—'))];
        return r.edit ? el('div', { class: 'lv-row-in' }, inner)
          : el('button', { class: 'lv-row-in', type: 'button', title: 'Back to this question', 'aria-current': r.up ? 'true' : null, onclick: () => back(g.byKey.get(+r.id.slice(1))) }, inner);
      }))));
      return;
    }
    // newest first, a bonus under its toss-up; a packet's rounds get a heading
    const rows = [];
    let at = null;
    for (const group of groupRows(read.slice(-80).map(e => ({ id: e.k, of: e.of, e })))) {
      const q = g.q(group[0].e), where = group[0].e.n ? '' : [setName(q.set), q.round && roundName(q.round)].filter(Boolean).join(', ');
      if (where && where !== at) rows.push(el('li', { class: 'rd-round' }, where));
      at = where;
      rows.push(el('li', { class: 'rd-group' }, group.map(({ e }) => this.pastRow(e, name, back))));
    }
    list.replaceChildren(...rows);
  }
  pastRow(e, name, back) {
    const g = this.game, q = g.q(e);
    return el('button', { class: 'rd-past', type: 'button', title: 'Back to this question', 'aria-current': e === g.cur && !g.done ? 'true' : null, onclick: () => back(e) },
      tagNode(tagOf(g.label(e)), g.num(e)),
      el('span', { class: 'sum' }, el('b', {}, SUBJECT_SHORT[q.subject] || q.subject), plainText(q.question).slice(0, 140)),
      el('span', { class: 'ocs' }, actsNodes(g.marksOf(e), name)));
  }

  // A link to the packet (or round, or the random questions read) as a plain list (js/list.js).
  async shareList() {
    const g = this.game, b = this.share;
    const link = listLink(g.packet ? { comp: this.comp, pick: g.pick, filters: this.settings.filters } : { comp: this.comp, ids: g.played.map(e => e.id) });
    if (!(await copyText(link))) { prompt('Copy this link:', link); return; }
    b.textContent = 'Link copied ✓';
    clearTimeout(this.shareTimer);
    this.shareTimer = setTimeout(() => { b.textContent = 'Share list'; }, 2000);
  }

  // ── Teams, scores, sessions ──────────────────────────────────────────
  // id: the team that was pressed; its name is ready to type over
  teams(id) {
    const g = this.game, d = $('#dialog');
    const done = () => { this.room?.tidy(); this.save(); this.drawSides(); this.drawControls(); this.drawHistory(); };
    const rows = el('div', { class: 'rd-teams' });
    const draw = () => rows.replaceChildren(...g.sides.map(s => el('div', { class: 'rd-team', dataset: { side: s.id } },
      el('input', { value: s.name, maxlength: 24, disabled: !!s.solo, 'aria-label': 'Name', autocomplete: 'off', spellcheck: 'false', oninput: e => { s.name = e.target.value.trim() || `Team ${s.id}`; done(); } }),
      el('input', { type: 'number', value: g.score(s.id), 'aria-label': `${s.name}'s score`, title: 'Change the score by hand', onchange: e => { g.setScore(s.id, Math.round(+e.target.value)); e.target.value = g.score(s.id); done(); } }),
      el('button', { class: 'btn small', type: 'button', 'aria-label': `Remove ${s.name}`, title: 'Remove', disabled: g.sides.length < 2, onclick: () => { g.removeSide(s.id); draw(); done(); } }, '✕'))),
      ...(g.sides.length < g.maxSides ? [el('button', { class: 'link-btn', type: 'button', onclick: () => { g.addSide(); draw(); done(); rows.querySelector('.rd-team:last-of-type input').select(); } }, 'Add a team')] : []));
    draw();
    d.replaceChildren(el('h2', {}, 'Teams and scores'), rows,
      el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', onclick: () => { d.close(); this.newGame(); } }, 'New game'),
        el('button', { class: 'btn primary', type: 'button', onclick: () => d.close() }, 'Done')));
    d.showModal();
    const box = rows.querySelector(`[data-side="${id}"] input:not(:disabled)`);
    box?.focus();
    box?.select();
  }

  newGame() {
    const d = $('#dialog');
    d.replaceChildren(el('h2', {}, 'Start a new game?'), el('p', {}, 'Clears the scores and this list.'),
      el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', onclick: () => d.close() }, 'Cancel'),
        el('button', { class: 'btn primary', type: 'button', onclick: () => { d.close(); this.game.reset(); this.save(); this.draw(); } }, 'New game')));
    d.showModal();
  }

  download() {
    const g = this.game;
    openExport({ title: 'Questions read', file: 'pts-read', sets: [{ label: 'Questions read', items: g.played.map(e => ({ q: g.q(e) })).filter(x => x.q) }] });
  }

  // ── Keys ─────────────────────────────────────────────────────────────
  key(e) {
    if (this.hidden || !this.game || $('#dialog').open || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.matches('input, textarea, select, [contenteditable]')) { if (e.key === 'Escape') e.target.blur(); return; }
    if (this.live && (e.key === 'Enter' || e.key === ' ') && this.tabbing && e.target.matches('button, a, summary')) return;
    const k = e.key.toLowerCase(), digit = /^Digit([1-9])$/.exec(e.code || '')?.[1];
    const g = this.game;
    if (this.live && this.liveKey(k)) { e.preventDefault(); e.target.blur?.(); return; }
    if (digit && this.keeps) { const s = g.sides[digit - 1]; if (s && g.cur) this.mark(s.id, e.shiftKey && g.cur.kind !== 'bonus' ? 'neg' : 'right'); }
    else if (k === ' ') this.toggleClock('main');
    else if (k === 'n' || k === 'arrowright') this.next();
    else if (k === 'arrowleft') this.back();
    else if (k === 's') this.next('skip');
    else if (k === 'u') { if (g.cur && !g.wantsBonus() && g.canBonus()) this.next('bonus'); }
    else if (k === 'h') this.focus(!this.focused);
    else if (k === 'escape' && this.focused) this.focus(false);
    else if (k === 'a') { if (this.settings.showAnswer === false && g.cur) { this.peek = !this.peek; this.drawQuestion(); } }
    else if (k === 'b') { const q = g.q(); if (q && !g.done) Bookmarks.toggle(q.id, q); }
    else return;
    e.preventDefault();
  }

  // The host's keys (owner, 2027-01-02): Space the clock that's due, Enter next, B the bonus, C / N / I the ruling.
  liveKey(k) {
    const room = this.room, e = room.entry;
    const to = room.buzz?.side ?? room.bonusFor;
    if (k === ' ') {
      const id = room.buzz ? 'answer' : 'main';
      if (this.clock?.auto && this.clock.id === id) this.stopClock();   // it started itself a moment ago: start it again, don't stop it
      this.toggleClock(id);
    } else if (k === 'enter') this.next();
    else if (k === 'b') { if (this.game.canBonus()) this.next('bonus'); }
    else if (k === 'c' || k === 'n' || k === 'i') {
      const m = { c: 'right', n: 'neg', i: 'wrong' }[k];
      if (e && to != null && !(m === 'neg' && e.kind === 'bonus') && e.marks[to]?.m !== m) this.mark(to, m);
    } else if (k === 'x') { if (room.buzz) this.dropBuzz(); }
    else if (k === 'o') { if (e && !room.buzz) this.toggleBuzzers(); }
    else return false;
    return true;
  }

  // The screen stays on while a question is being read (phones dim after half a minute).
  async stayAwake() {
    if (this.hidden || !(this.game?.cur || this.live) || (this.lock && !this.lock.released) || !navigator.wakeLock) return;
    try { this.lock = await navigator.wakeLock.request('screen'); if (this.hidden) this.leave(); } catch { /* low battery, or not allowed */ }
  }
}
