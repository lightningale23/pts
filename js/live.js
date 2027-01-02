// Live buzzer rooms (Rooms → Start a live room): one person reads the questions out loud, in person or on a call, and
// everyone else's device is a buzzer. The rules are LiveRoom's (js/live-game.js). LiveHost connects the players to it
// (the host sees the Read page, js/reader.js); LivePlayer is the page players see. They join with the same code and
// form as any room: the host's 'welcome' says which kind it is.
import { el, later } from './util.js';
import { RoomServer, RoomClient } from './net.js';
import { buzzerOf, pressedAt, waitFor } from './live-game.js';
import { avatar } from './picture.js';
import { richText } from './text.js';
import { visualFigure } from './game-view.js';
import { play, wakeSound } from './sound.js';

const ROWS = 60;            // questions of history players are sent
const TEST_MS = 1500;       // a buzz with no question up shows this long

// 12 → "12", -4 → "−4"; signed: "+4"
export const points = (n, signed = false) => `${signed && n > 0 ? '+' : ''}${n}`.replace('-', '−');

// The line at the top, for host and players: the code, the invite link, and a way out.
export function roomBar({ code, link, role, extra = [], chat = null, leave }) {
  const label = (long, short) => [el('span', { class: 'l' }, long), el('span', { class: 's' }, short)];
  const copy = el('button', { class: 'btn small room-copy', type: 'button', title: 'Copy a link that opens this room' }, label('Copy invite link', 'Invite'));
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(link); copy.replaceChildren(...label('Link copied', 'Copied')); }
    catch { prompt('Copy this link:', link); }
  });
  return [el('span', { class: 'muted room-label' }, 'Live room'), el('span', { class: 'room-code', title: 'Room code' }, code), copy,
    role ? el('span', { class: 'muted room-role' }, role) : null, ...extra, el('span', { class: 'spacer' }), chat, leave].filter(Boolean);
}

// Which question it was, in a colored tag: "TU 3", "B 3", "BU 3" (boss-up).
export const tagOf = label => (/boss-up/i.test(label) ? 'BU' : /bonus/i.test(label) ? 'B' : 'TU');
const TAGS = { TU: 'Toss-up', B: 'Bonus', BU: 'Boss-up: a bonus anyone could answer, for toss-up points' };
export const tagNode = (tag, num = '') => el('span', { class: `q-tag ${tag.toLowerCase()}`, title: TAGS[tag] }, tag, num ? el('b', {}, num) : null);
const rowTag = label => tagNode(tagOf(label), /\d+$/.exec(label)?.[0]);

// How it went, in order: "A −4 → B 0". Players' names where there are any: "Maya A −4".
// acts: [{n: player or '', s: side, m, pts, give?}]
const RULED = { right: 'correct', neg: 'neg', wrong: 'incorrect' };
const shortTeam = name => name.replace(/^team\s+(?=\S)/i, '');
export function actsNodes(acts, teamName, none = '') {
  if (!acts.length) return none ? [el('span', { class: 'oc none' }, none)] : [];
  return acts.flatMap((a, i) => {
    const team = teamName(a.s), solo = !a.n || a.n === team;
    const value = a.m === 'neg' && a.give ? 'neg' : a.m ? points(a.pts, true) : '…';     // a neg that gave its points away took none
    const title = `${a.n && !solo ? `${a.n} (${team})` : team}: ${a.m ? RULED[a.m] : 'buzzed'}${a.give ? `, +${a.give} to the other team` : ''}`;
    return [i ? el('span', { class: 'oc-then', 'aria-hidden': 'true' }, '→') : null,
      el('span', { class: `oc ${a.m}`, title }, el('b', {}, solo ? shortTeam(team) : a.n), solo ? null : el('i', {}, shortTeam(team)), el('span', { class: 'oc-v' }, value))].filter(Boolean);
  });
}
// The history, newest first, with a bonus under its toss-up: [[row, its bonus], ...]. of: the ID of a bonus's toss-up.
export function groupRows(rows) {
  const groups = [];
  for (const r of rows) {
    const g = r.of && groups.find(x => x[0].id === r.of);
    if (g) g.push(r); else groups.push([r]);
  }
  return groups.reverse();
}
// The score after it: "24 – 16" for two teams, names (on a line of their own) with more.
export function totalsNode(totals, teams) {
  const list = teams.filter(t => totals[t.id] != null), two = list.length < 3;
  return el('span', { class: `lv-total${two ? '' : ' many'}`, title: `The score after it: ${list.map(t => `${t.name} ${points(totals[t.id])}`).join(', ')}` },
    two ? list.map(t => points(totals[t.id])).join(' – ') : list.map(t => el('span', {}, `${t.name} `, el('b', {}, points(totals[t.id])))));
}

// ── Host ─────────────────────────────────────────────────────────────────
// Emits 'change' (redraw), 'buzz' (someone has the floor), 'chat' (a message), 'sys' (who came and went), 'ping', 'error'.
export class LiveHost extends RoomServer {
  constructor(room) {
    super();
    this.room = room;
    this.sent = '';
    this.sentRows = new Map();
    this.ids = '';
  }

  nameOf(id) { return this.room.players.get(id)?.name; }
  isAway(id) { return this.room.players.get(id)?.online === false; }
  say(id, text) { if (this.nameOf(id) != null) this.emit('sys', `${this.nameOf(id)} ${text}`); }

  onJoin(conn, id, { name, pic }) {
    const back = this.room.players.has(id);
    this.room.join(id, { name, pic });
    conn.send({ t: 'welcome', live: true, you: id, code: this.code, state: this.stateNow(), ...this.rowsNow(), chat: this.room.chat });
    this.changed();
    this.say(id, back ? 'is back.' : 'joined.');
  }
  onLeave(id) { this.room.leave(id); this.changed(); this.say(id, 'left.'); }

  onAction(conn, id, msg) {
    const now = performance.now();
    if (msg.t === 'buzz') {
      const first = this.room.press(id, { at: pressedAt(msg.at, now, conn.rtt), now, seq: msg.seq });
      if (first) later(() => this.decide(), waitFor(this.live().map(c => c.rtt)));
      else if (this.room.buzz) this.changed();
    } else if (msg.t === 'side') { this.room.setSide(id, msg.side); this.changed(); }
    else if (msg.t === 'chat') this.chat(id, msg.text);
    else if (msg.t === 'pic') { const p = this.room.players.get(id); if (p) { p.pic = this.picOf(id, msg.pic); this.changed(); } }
  }

  // id: the player, or null for the host (name: what the host goes by).
  chat(id, text, name) {
    const m = this.room.say(id, text, name);
    if (!m) return;
    this.broadcast({ t: 'chat', m });
    this.emit('chat', m);
  }

  decide() {
    const b = this.room.decide();
    if (!b) return;
    if (!this.room.entry) later(() => { if (this.room.buzz === b) { this.room.dropBuzz(); this.changed(); } }, TEST_MS);
    this.emit('buzz', b);
    this.changed();
  }

  // The host took someone out of the room. They can join again with the code.
  kick(id) {
    for (const c of this.conns) {
      if (c.pid !== id) continue;
      c.pid = null;
      try { c.send({ t: 'closed', why: 'The host took you out of the room.' }); } catch { /* closed */ }
      setTimeout(() => { try { c.close(); } catch { /* closed */ } }, 200);
    }
    this.room.remove(id);
    this.changed();
  }
  removePicture(id) { super.removePicture(id); const p = this.room.players.get(id); if (p) p.pic = ''; this.changed(); }

  setClock(clock) { this.room.clock = clock; this.changed(); }

  // clock.left: for a player whose clock isn't matched to the host's yet
  stateNow() {
    const s = this.room.state();
    if (s.clock) s.clock = { ...s.clock, left: s.clock.end - performance.now() };
    return s;
  }
  rowsNow() { const rows = this.room.rows().slice(-ROWS); return { ids: rows.map(r => r.id), rows }; }

  // Anything may have changed: players are sent what did.
  changed() {
    this.room.sync();
    const text = JSON.stringify(this.room.state());
    const { ids, rows } = this.rowsNow();
    const next = new Map(rows.map(r => [r.id, JSON.stringify(r)])), fresh = rows.filter(r => this.sentRows.get(r.id) !== next.get(r.id));
    const order = ids.join();
    if (text === this.sent && !fresh.length && order === this.ids) return;
    if (text !== this.sent) this.broadcast({ t: 'live', state: this.stateNow() });
    if (fresh.length || order !== this.ids) this.broadcast({ t: 'rows', ids, rows: fresh });
    Object.assign(this, { sent: text, sentRows: next, ids: order });
    this.emit('change');
  }
}

// ── Player ───────────────────────────────────────────────────────────────
const RING = 282.74;        // the ring's length (css .ring-fill)
const IMAGE = /^data\/visuals\/[\w-]+\.\w+$/;

export class LivePlayer {
  // root: the page; who() → {name, pid, pic, key} to join with; sound() → whether it's on; onEnd(message) when the room is
  // over for this player; onPing(rtt); onPicture(player); onChat(messages, all): new ones, or all there are after getting (back) in;
  // chatButton: for the line at the top
  constructor({ root, client, msg, who, link, sound, onEnd, onPing, onPicture, onChat, chatButton }) {
    Object.assign(this, { root, who, sound, onEnd, onPing, onPicture, onChat, chatButton, code: msg.code, rows: new Map(), ids: [] });
    this.link = link(msg.code);
    this.build();
    this.use(client);
    this.welcome(msg);
    this.onKey = e => this.key(e);
    this.onShow = () => { if (!document.hidden) this.stayAwake(); };
    document.addEventListener('keydown', this.onKey);
    document.addEventListener('visibilitychange', this.onShow);
    this.stayAwake();
  }

  // ── The connection ───────────────────────────────────────────────────
  use(client) {
    this.client = client;
    client.on('closed', () => { if (this.client === client) this.reconnect(); });
    client.on('ping', ({ rtt }) => {
      if (this.client !== client) return;
      this.onPing(rtt);
      if (rtt === null) this.reconnect();
    });
  }
  welcome(msg) {
    this.me = msg.you;
    this.code = msg.code || this.code;
    this.away = false;
    this.rows.clear();
    this.onRows(msg);
    this.onState(msg.state);
    this.onChat(msg.chat || [], true);
  }
  // Messages from the host. True when this was one of ours.
  handle(msg) {
    if (msg.t === 'live') this.onState(msg.state);
    else if (msg.t === 'rows') { this.onRows(msg); this.drawHistory(); }
    else if (msg.t === 'chat') this.onChat([msg.m]);
    else if (msg.t === 'closed') this.end(msg.why || 'The host closed the room.');
  }

  // A phone that went to sleep, Wi-Fi that dropped, or the host's page reloading: join again, as the same player.
  async reconnect() {
    if (this.away || this.over) return;
    this.away = true;
    this.client?.leave();
    this.client = null;
    this.onPing(null);
    this.draw();
    for (const wait of [300, 1500, 3000, 5000, 8000, 10000, 15000, 20000, 30000]) {
      await new Promise(done => setTimeout(done, wait));
      if (this.over) return;
      const client = new RoomClient();
      let hello = null;
      client.on('msg', msg => {
        if (msg?.t === 'welcome') { if (this.over || !msg.live) client.leave(); else { hello = msg; this.use(client); this.welcome(msg); } }
        else if (hello && this.client === client && msg) this.handle(msg);
      });
      try { await client.join(this.code, this.who()); return; }
      catch { client.leave(); }
    }
    this.end('Lost the connection to the room. Join again with its code.');
  }

  leave() { this.end(); }
  end(message) {
    if (this.over) return;
    this.over = true;
    this.client?.leave();
    clearInterval(this.timer);
    document.removeEventListener('keydown', this.onKey);
    document.removeEventListener('visibilitychange', this.onShow);
    this.lock?.release?.().catch(() => {});
    this.root.replaceChildren();
    this.onEnd(message);
  }
  // False while the connection is lost: the message wasn't sent.
  chat(text) { if (this.away || !this.client) return false; this.client.send({ t: 'chat', text }); return true; }
  setPic(pic) { this.client?.send({ t: 'pic', pic }); }

  // The screen stays on: a dark phone can't buzz.
  async stayAwake() {
    if (this.over || (this.lock && !this.lock.released) || !navigator.wakeLock) return;
    try { this.lock = await navigator.wakeLock.request('screen'); if (this.over) this.lock.release(); } catch { /* low battery, or not allowed */ }
  }

  // ── What the host says ───────────────────────────────────────────────
  onState(st) {
    const was = this.st;
    this.st = st;
    this.pressed = false;
    if (st.clock) {
      const end = this.client.clock.toLocal(st.clock.end) ?? performance.now() + st.clock.left;
      const same = this.clock?.key === `${st.clock.id}|${st.clock.end}`;
      this.clock = { key: `${st.clock.id}|${st.clock.end}`, label: st.clock.label, ms: st.clock.ms, end: same ? this.clock.end : end, over: st.clock.over, warned: same ? this.clock.warned : st.clock.ms <= 10000 };
    } else this.clock = null;
    this.sounds(was, st);
    this.draw();
  }
  sounds(was, st) {
    if (!was || !this.sound()) return;
    if (st.buzz && was.buzz?.id !== st.buzz.id) {
      play(st.buzz.id === this.me ? 'buzz' : 'buzz-other');
      if (st.buzz.id === this.me) navigator.vibrate?.(60);
    } else if (was.buzz && !st.buzz && st.q && was.q?.k === st.q.k) {
      if (st.why === 'over') play('correct'); else if (st.players.some(p => p.out && !was.players.find(x => x.id === p.id)?.out)) play('wrong');
    }
    if (st.clock?.over && !was.clock?.over) play('time');
  }
  onRows({ ids, rows }) {
    for (const r of rows || []) this.rows.set(r.id, r);
    this.ids = ids || this.ids;
    for (const id of this.rows.keys()) if (!this.ids.includes(id)) this.rows.delete(id);
  }

  // ── Buzzing ──────────────────────────────────────────────────────────
  buzz() {
    if (this.away || this.pressed || !this.st || buzzerOf(this.st, this.me).look !== 'on') return;
    wakeSound();
    const c = this.client;
    this.pressed = true;
    c.send({ t: 'buzz', seq: this.st.seq, at: c.clock.toHost(performance.now()) ?? undefined });
    this.drawBuzzer();
    // the host never answered: let them try again
    const st = this.st;
    setTimeout(() => { if (this.pressed && this.st === st) { this.pressed = false; this.drawBuzzer(); } }, 2000);
  }
  pick(side) { wakeSound(); this.choosing = false; this.client?.send({ t: 'side', side }); }

  key(e) {
    if (this.root.hidden || document.querySelector('#dialog')?.open || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.target.matches('input, textarea, select, [contenteditable]')) return;
    if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); this.buzz(); }
  }

  // ── Drawing ──────────────────────────────────────────────────────────
  build() {
    const svg = '<svg class="lamp-ring" viewBox="0 0 100 100" aria-hidden="true"><circle class="ring-track" cx="50" cy="50" r="45"/><circle class="ring-fill" cx="50" cy="50" r="45"/></svg>';
    const ui = this.ui = {
      bar: el('div', { class: 'room-bar' }), teams: el('div', { class: 'lv-teams', role: 'group', 'aria-label': 'Scores' }),
      q: el('header', { class: 'qmeta lv-q' }), pic: el('div', { class: 'lv-pic' }), clock: el('p', { class: 'lv-clock', 'aria-live': 'off' }),
      // pressed on the way down, not when let go: a click comes up to a tenth of a second later
      lamp: el('button', { class: 'lamp lv-lamp', type: 'button', onpointerdown: e => { if (e.button > 0) return; this.buzz(); }, onclick: e => { if (!e.detail) this.buzz(); } },
        el('span', { class: 'lv-ring', html: svg }), el('span', { class: 'lamp-bulb' }), el('span', { class: 'lamp-label' })),
      status: el('p', { class: 'lv-status', role: 'status' }), pick: el('div', { class: 'lv-pick' }), history: el('ol', { class: 'history-list lv-list' }), players: el('div', { class: 'lv-players' }),
    };
    ui.label = ui.lamp.querySelector('.lamp-label');
    ui.ring = ui.lamp.querySelector('.ring-fill');
    ui.stage = el('article', { class: 'stage lv-stage' }, ui.q, ui.pic, ui.pick, el('div', { class: 'lv-pad' }, ui.clock, ui.lamp, ui.status));
    this.root.replaceChildren(el('div', { class: 'play-grid lv-grid' },
      el('div', { class: 'play-main' }, ui.bar, ui.teams, ui.stage),
      el('aside', { class: 'play-side lv-side' }, el('section', { class: 'panel lv-history' }, el('h2', {}, 'Who buzzed'), ui.history), el('section', { class: 'panel' }, el('h2', {}, 'Players'), ui.players))));
    this.timer = setInterval(() => this.tick(), 100);
  }

  draw() {
    const st = this.st, ui = this.ui, me = st.players.find(p => p.id === this.me), team = st.teams.find(t => t.id === me?.side);
    const bar = JSON.stringify([this.code, team?.name, this.choosing]);
    if (bar !== this.barSig) {
      this.barSig = bar;
      ui.bar.replaceChildren(...roomBar({
        code: this.code, link: this.link,
        extra: team ? [el('button', { class: 'btn small lv-change', type: 'button', onclick: () => { this.choosing = !this.choosing; this.draw(); } },
          el('span', { class: 'l' }, this.choosing ? 'Keep my team' : 'Change team'), el('span', { class: 's' }, this.choosing ? 'Keep' : 'Team'))] : [],
        chat: this.chatButton,
        leave: el('button', { class: 'btn small', type: 'button', onclick: () => this.leave() }, el('span', { class: 'l' }, 'Leave room'), el('span', { class: 's' }, 'Leave')),
      }));
    }
    const teams = st.teams.filter(t => !t.solo || st.players.some(p => p.side === t.id) || t.score);
    // many people on their own: one line that scrolls on a phone, mine first
    if (teams.length > 4) teams.sort((a, b) => (b.id === team?.id) - (a.id === team?.id) || b.score - a.score);
    ui.teams.classList.toggle('many', teams.length > 4);
    ui.teams.replaceChildren(...teams.map(t => el('div', { class: `lv-team${t.id === team?.id ? ' mine' : ''}${st.buzz?.side === t.id ? ' buzzing' : ''}` },
      el('span', {}, t.name), el('b', {}, points(t.score)))));
    const q = st.q;
    ui.stage.dataset.subject = q?.subject || '';
    ui.q.replaceChildren(el('span', { class: 'subject-chip' }, q ? q.subject : st.done ? 'Finished' : 'Ready'),
      el('span', { class: 'qkind' }, q ? `${q.label}, ${q.mc ? 'multiple choice' : 'short answer'}` : ''));
    const image = q?.image && IMAGE.test(q.image) ? q.image : '';
    if (image !== this.image) {
      this.image = image;
      ui.pic.replaceChildren(...(image ? [visualFigure({ image, type: 'bonus' }), q.note ? el('p', { class: 'pic-note' }, q.note) : ''] : []));
    }
    this.drawPick(me, team);
    this.drawBuzzer();
    this.drawClock();
    this.drawPlayers();
    this.drawHistory();
  }

  // Joining a team: right after joining the room, or Change team.
  drawPick(me, team) {
    const st = this.st, open = !team || this.choosing;
    this.ui.stage.classList.toggle('picking', open);
    const sig = open ? JSON.stringify([st.teams.map(t => [t.id, t.name, t.solo]), st.players.map(p => [p.name, p.side]), team?.id]) : '';
    if (sig === this.pickSig) return;
    this.pickSig = sig;
    if (!open) { this.ui.pick.replaceChildren(); return; }
    const names = id => st.players.filter(p => p.side === id).map(p => p.name).join(', ');
    const button = (side, name, who, on) => el('button', { class: 'lv-pick-btn', type: 'button', 'aria-pressed': String(!!on), onclick: () => this.pick(side) }, el('b', {}, name), el('span', {}, who));
    this.ui.pick.replaceChildren(el('h2', {}, 'Pick your team'),
      el('div', { class: 'lv-pick-list' }, ...st.teams.filter(t => !t.solo).map(t => button(t.id, t.name, names(t.id) || 'Nobody yet', t.id === team?.id)),
        button('solo', 'On my own', 'A score of your own', !!team?.solo)));
    if (team) for (const b of this.ui.pick.querySelectorAll('.lv-pick-btn')) b.addEventListener('click', () => this.draw());
  }

  drawBuzzer() {
    const ui = this.ui, b = this.away ? { look: 'off', label: '', text: 'Reconnecting…' } : buzzerOf(this.st, this.me);
    const look = this.pressed && b.look === 'on' ? 'sent' : b.look;
    ui.lamp.dataset.state = { on: 'ready', sent: 'other', mine: 'lit', other: 'other', off: 'locked', bonus: 'good', good: 'good', bad: 'locked' }[look];
    ui.lamp.disabled = look !== 'on';
    ui.label.textContent = b.label;
    ui.lamp.setAttribute('aria-label', look === 'on' ? 'Buzz (space)' : b.text);
    ui.status.replaceChildren(b.text, look === 'on' && this.st.q ? el('span', { class: 'keys-only' }, el('kbd', {}, 'Space')) : '');
  }

  tick() {
    const c = this.clock;
    if (!c || c.over || this.root.hidden) return;
    const left = c.end - performance.now();
    if (!c.warned && left <= 5000) { c.warned = true; if (this.sound()) play('tick'); }
    this.drawClock();
  }
  drawClock() {
    const c = this.clock, ui = this.ui, left = c ? Math.max(0, c.end - performance.now()) : 0;
    ui.ring.style.strokeDashoffset = c && !c.over ? RING * (1 - Math.min(1, left / c.ms)) : RING;
    const text = !c ? '' : c.over ? 'Time!' : `${c.label} ${Math.ceil(left / 1000)} s`;
    if (ui.clock.textContent === text) return;
    ui.clock.classList.toggle('over', !!c?.over);
    ui.clock.replaceChildren(...(!c ? [] : c.over ? [el('b', {}, 'Time!')] : [el('span', {}, c.label), ' ', el('b', {}, `${Math.ceil(left / 1000)} s`)]));
  }

  drawPlayers() {
    const st = this.st, sig = JSON.stringify([st.players, st.teams, st.buzz?.id]);
    if (sig === this.playersSig) return;
    this.playersSig = sig;
    this.ui.players.replaceChildren(...playerGroups(st, { me: this.me, onPicture: this.onPicture }));
  }

  drawHistory() {
    const st = this.st, name = id => st.teams.find(t => t.id === id)?.name || '';
    const list = this.ids.map(id => this.rows.get(id)).filter(r => r && !(r.up && !r.acts.length));
    const sig = JSON.stringify([list, st.teams.map(t => t.name)]);
    if (sig === this.historySig) return;
    this.historySig = sig;
    const open = new Set([...this.ui.history.querySelectorAll('details[open]')].map(d => d.dataset.id));
    this.ui.history.replaceChildren(...(list.length ? groupRows(list).map(g => el('li', { class: 'lv-row' }, g.map(r => historyRow(r, st.teams, name, open.has(r.id))))) : [el('li', { class: 'lv-none' }, 'Nothing yet.')]));
  }
}

function historyRow(r, teams, name, open) {
  const total = totalsNode(r.totals, teams);
  if (r.edit) return el('div', { class: 'lv-row-in' }, rowHead(r, name), total);
  const head = [rowHead(r, name), total, el('span', { class: 'lv-acts' }, actsNodes(r.acts, name, '—'))];
  if (!r.text) return el('div', { class: 'lv-row-in' }, head);
  return el('details', { dataset: { id: r.id }, open }, el('summary', { class: 'lv-row-in' }, head),
    el('div', { class: 'body' }, el('p', { html: richText(r.text) }),
      r.choices ? el('ul', { class: 'choices' }, r.choices.map((c, i) => (c ? el('li', { html: `<b>${'WXYZ'[i]})</b> ${richText(c)}` }) : null))) : null,
      el('p', { class: 'ans', html: richText(r.answer) })));
}
// A row's first line: its tag and subject, or a score the host changed.
export const rowHead = (r, name) => (r.edit ? el('span', { class: 'lv-what' }, `${name(r.edit.s)}: ${points(r.edit.from)} → ${points(r.edit.to)}`)
  : el('span', { class: 'lv-what' }, rowTag(r.label), r.subject || ''));

// Everyone in the room by team, with what they've scored. tools(player): the host's controls for one.
export function playerGroups(st, { me = null, onPicture = null, tools = null } = {}) {
  const row = p => el('li', { class: `lv-player${p.online ? '' : ' away'}${st.buzz?.id === p.id ? ' buzzing' : ''}` },
    avatar(p, { onclick: onPicture ? () => onPicture(p) : null }),
    el('span', { class: 'lv-name' }, p.name, p.id === me ? el('i', {}, ' (you)') : p.online ? '' : el('i', {}, ' (away)')),
    el('span', { class: 'lv-stat', title: `${p.right} correct, ${p.neg} neg${p.neg === 1 ? '' : 's'}, ${p.wrong} incorrect` }, `${p.right}/${p.neg}/${p.wrong}`), el('b', {}, points(p.pts)),
    tools ? tools(p) : null);
  const groups = [...st.teams.filter(t => !t.solo).map(t => [t.name, st.players.filter(p => p.side === t.id)]),
    ['On their own', st.players.filter(p => st.teams.find(t => t.id === p.side)?.solo)], ['Picking a team', st.players.filter(p => p.side == null)]].filter(([, list]) => list.length);
  if (!groups.length) return [el('p', { class: 'lv-none' }, 'Nobody has joined yet.')];
  return [el('p', { class: 'lv-legend' }, 'Correct / neg / incorrect, points'), ...groups.map(([name, list]) => el('div', { class: 'lv-group' }, el('h3', {}, name), el('ul', {}, list.map(row))))];
}
