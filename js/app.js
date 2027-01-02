import { CONFIG } from './config.js';
import { $, $$, el, escapeHtml, qs, store, randomCode, timeAgo, grabSlider, whenIdle, breathe } from './util.js';
import { loadQuestions, loadExtras, isDoeFile, extrasAllowed, facets as computeFacets, QuestionSource, SUBJECT_SHORT, matchesFilters, setRounds, subcatKey, packetMode, questionForSearch, looksLikeId } from './questions.js';
import { GameEngine } from './engine.js';
import { GameView, starButton, visualFigure, reportButton, shareButton, googleButton, packetAnswerLine, pictureCreditLine } from './game-view.js';
import { Bookmarks } from './bookmarks.js';
import { STAGE_LABEL, comparePacketOrder } from './rounds.js';
import { SettingsPanel, loadSettings, saveSettings, loadRoomSettings, saveRoomSettings, DEFAULTS, useCompetition } from './settings.js';
import { Stats, renderStats } from './stats.js';
import { RoomHost, RoomClient } from './net.js';
import { describeVoice, speechRate } from './speech.js';
import { setVocabulary, addVocabulary, buildVocabulary } from './checker.js';
import { richText, plainText, setPronunciations, useRespellings } from './text.js';
import { setupChangelog } from './changelog.js';
import { startPresence } from './presence.js';
import { difficultyBadge, formatDifficulty, NOT_RATED, roundKey, parseIdNumbers, applyStored, installDifficultyTips } from './difficulty.js';
import { installGestures } from './gestures.js';
import { openExport } from './export.js';
import { Reader } from './reader.js';
import { drawList, parseList } from './list.js';
import { ReadIds, ReaderGame } from './reader-game.js';
import { LiveRoom } from './live-game.js';
import { LiveHost, LivePlayer } from './live.js';
import { initAccount, drawAccount, accountsOn, sync, roomKey } from './account.js';
import { avatar, openPicture } from './picture.js';
import { setName, setNodes, sourceNodes, packetsLink, orderPackets } from './sets.js';

// Science Bowl or Ocean Science Bowl: picked with the SB / OSB switch, remembered per browser.
const COMPS = CONFIG.competitions || { sb: { name: 'Science Bowl', short: 'SB', bankFiles: CONFIG.bankFiles, useSheet: true } };
const startComp = (() => {
  const c = new URLSearchParams(location.search).get('comp') || store.get('pts.comp', CONFIG.defaultCompetition || 'sb');
  return COMPS[c] ? c : 'sb';
})();
useCompetition(startComp);

const state = {
  comp: startComp,
  banks: {},         // loaded question banks, by competition
  ratings: null,     // difficulty averages of the current bank: { sets, rounds } (js/difficulty.js)
  questions: [],
  facets: { subjects: [], sets: [], levels: [], years: [] },
  settings: loadSettings(),
  mode: 'solo',      // solo | room
  role: null,        // host | player (rooms)
  engine: null,
  source: null,
  host: null,
  client: null,
  live: null,        // a live buzzer room (js/live.js): {role: 'host', host} or {role: 'player', page}; apart from mode, so Practice still works
  roomSettings: null,
  roomSummary: [],
  loaded: false,
};

// One ID per browser tab (kept across reloads so a player who refreshes rejoins with their score).
const pid = (() => {
  try {
    let id = sessionStorage.getItem('lockout.pid');
    if (!id) { id = `u${randomCode(10)}`; sessionStorage.setItem('lockout.pid', id); }
    return id;
  } catch { return `u${randomCode(10)}`; }
})();

// ── Actions the view triggers; they route to the engine or to the host ──
const actions = {
  buzz(at) { act('buzz', at); },
  submit(text) { act('answer', text); },
  live(text) { if (state.role === 'player' || state.role === 'host') act('live', text); },
  next() { act('next'); },
  skip() { act('skip'); },
  giveUp() { act('giveUp'); },
  togglePause() { act('pause'); },
  override(index, correct) { act('override', { index, correct }); },
  // Listen mode: the voice on this device paces the reading (practice, or the room's host).
  listenAt(i) { if (state.role !== 'player') state.engine?.listenAt(i); },
  listenEnd() { if (state.role !== 'player') state.engine?.listenEnd(); },
  listenSaid(info) { if (state.role === 'host') state.engine?.listenSaid(info); },
  // a player: how long this device's voice takes to start, so the host can leave room for it
  voiceLag(ms) {
    if (state.role !== 'player' || !Number.isFinite(ms) || Math.abs(ms - (state.sentLag ?? -1e9)) < 10) return;
    state.sentLag = ms;
    state.client?.send({ t: 'lag', ms: Math.round(ms) });
  },
};

function act(kind, arg) {
  if (state.role === 'player') {
    const c = state.client;
    if (kind === 'buzz') c.send({ t: 'buzz', ...(Number.isFinite(arg) ? { at: arg } : {}) });
    else if (kind === 'answer') c.send({ t: 'answer', text: arg });
    else if (kind === 'live') c.send({ t: 'live', text: arg });
    else if (kind === 'next') c.send({ t: 'next' });
    return;
  }
  const e = state.engine;
  if (!e) return;
  const me = state.mode === 'solo' ? 'me' : pid;
  switch (kind) {
    case 'buzz': e.buzz(me); break;
    case 'answer': e.submit(me, arg); break;
    case 'live': e.live(me, arg); break;
    case 'next':
      if (e.phase === 'empty') reconfigureSource();
      if (['idle', 'revealed', 'empty'].includes(e.phase)) e.next();
      break;
    case 'skip': if (e.phase !== 'idle' && e.phase !== 'empty') e.skip(); break;
    case 'giveUp': e.giveUp(); break;
    case 'pause': e.paused ? e.resume() : e.pause(); break;
    case 'override': e.override(arg.index, arg.correct); break;
  }
}

// ── View + stats hooks ──────────────────────────────────────────────────
const personal = () => (state.role === 'player' ? state.playerPersonal : state.mode === 'room' ? state.roomSettings : state.settings);
const view = new GameView({
  actions,
  hooks: {
    personal,
    lookup: id => state.byId?.get(id),
    // a player's picture in the scoreboard was tapped
    onPicture: p => openPicture({
      name: p.name, pic: p.pic, mine: p.id === view.me, onChange: () => { view.redrawFaces(); view.on_scores({ players: [...view.players.values()] }); },
      onRemove: state.role === 'host' && p.id !== pid ? () => state.host.removePicture(p.id) : null,
    }),
    onChat: () => { if (!chatOpen()) { chatUnread++; drawChatButton(); } },
    averages: q => (state.ratings ? { set: state.ratings.sets.get(q.set), round: state.ratings.rounds.get(roundKey(q.set, q.round)) } : null),
    onReveal(d, mine) {
      const q = d.q;
      return Stats.add({
        qid: q.id, subject: q.subject, type: d.kind || q.type, qtype: q.type, format: q.format, set: q.set, round: q.round, num: q.num,
        qtext: plainText(q.question).slice(0, 200), answer: q.choices && q.answerLetter ? `${q.answerLetter}) ${q.answerText}` : q.answer,
        mode: state.mode, comp: state.comp, ...mine,
      });
    },
    onRecordUpdate(rid, mine) { if (rid) Stats.update(rid, mine); },
  },
});

const panel = new SettingsPanel($('#settings-panel'), { onChange: onSettingsChange });
// Settings lists the DOE rounds' and practice banks' packets, subjects and counts only while they're turned on.
let shownFacets = null;
const settingsFacets = s => playFacets(s.filters);
function renderPanel(s) { shownFacets = settingsFacets(s); panel.render(s, shownFacets); }

function onSettingsChange(s, what) {
  if (what === 'speech' && !s.readAloud) view.stopListening();
  if (state.mode === 'solo') {
    saveSettings(s);
    if (what === 'filters') { if (settingsFacets(s) !== shownFacets) renderPanel(s); ensureExtras(); reconfigureSource(); }
  } else if (state.role === 'host') {
    saveSettings({ ...state.settings, sound: s.sound, voiceURI: s.voiceURI, voiceRate: s.voiceRate });
    saveRoomSettings(s);
    if (what === 'filters') { if (settingsFacets(s) !== shownFacets) renderPanel(s); ensureExtras(); }
    if (what === 'filters' || what === 'teams') reconfigureSource();
    if (what === 'rules' || what === 'teams') { state.engine.emitScores(); renderRoomBar(); }
    if (what === 'teams') { renderPanel(s); updatePoolCount(); }
    state.host.setSummary(summaryLines(s));
  }
}

// seen: played here, or read out loud to others on the Read page.
function statsCtx() { return { missed: Stats.missedIds(), seen: new Set([...Stats.seenIds(), ...ReadIds.all()]), saved: Bookmarks.ids() }; }

// The Read page (js/reader.js): reading the questions out loud to people in the same room.
const reader = new Reader({
  bank: () => (state.loaded && state.banks[state.comp] ? {
    comp: state.comp, questions: state.questions, byId: state.byId, facets: playFacets, ratings: state.ratings,
    loading: extrasLoading().length ? extrasName(extrasLoading()) : '',
  } : null),
  ensure: () => ensureExtras(),
  seen: statsCtx,
  openSettings: () => { if (phoneLayout()) setSheet('settings'); else $('#read-settings .set-tab')?.focus(); },
});

function reconfigureSource() {
  if (!state.source) return;
  const s = state.mode === 'solo' ? state.settings : state.roomSettings;
  state.source.configure(s, state.mode === 'solo' ? statsCtx() : {});
  updatePoolCount();
}

function updatePoolCount() {
  const s = state.source;
  if (!s) return;
  const mode = (state.mode === 'solo' ? state.settings : state.roomSettings).typeMode;
  const noun = mode === 'bonus' ? 'bonuses' : mode === 'visual' ? 'visual bonuses' : mode === 'mixed' ? 'Qs' : 'toss-ups';
  const f = s.settings.filters, loading = f.savedOnly ? extrasLoading() : extrasLoading().filter(k => f[k]);
  const more = loading.length ? ` Loading ${extrasName(loading)}…` : '';
  panel.setPoolCount((s.size ? `${s.size.toLocaleString()} ${noun} match.` : more ? '' : `No ${noun} match.`) + more);
}

// ── Solo ────────────────────────────────────────────────────────────────
function ensureSolo() {
  if (state.mode === 'solo' && state.engine) return;
  state.mode = 'solo';
  state.role = null;
  state.source = new QuestionSource(state.questions, state.settings, statsCtx());
  state.engine = new GameEngine({ source: state.source, settings: state.settings });
  state.engine.addPlayer('me', 'You');
  state.engine.on('*', (ev, d) => view.handle(ev, d));
  view.configure({ me: 'me', mode: 'solo', isHost: true });
  state.engine.emitScores();
  view.scoreLine.textContent = '';
  panel.roomMode = false;
  panel.readOnly = false;
  renderPanel(state.settings);
  updatePoolCount();
  $('#room-bar').hidden = true;
  $('#players-panel').hidden = true;
  if (!state.live) $('#chat-panel').hidden = true;    // a live room's stays on its page
}

function stopSolo() {
  if (state.mode === 'solo' && state.engine) state.engine.stop();
  state.engine = null;
  state.source = null;
}

// ── Rooms ───────────────────────────────────────────────────────────────
function summaryLines(s) {
  const f = s.filters;
  const typeLabel = { mixed: 'Mixed toss-ups and bonuses, all buzz-in', tb: 'Toss-ups with bonuses', tossup: 'Toss-ups only', bonus: 'Bonuses only', visual: 'Visual bonuses only' }[s.typeMode];
  return [
    `${COMPS[state.comp].name} Qs`,
    s.instant ? 'Whole question shown at once' : `Reading at ${s.wpm} wpm`,
    subjectSummary(f),
    typeLabel + (f.formats.length === 1 ? (f.formats[0] === 'mc' ? ', MC only' : ', SA only') : ''),
    packetSummary(f),
    f.stages?.length ? `Rounds: ${f.stages.map(k => STAGE_LABEL[k]).join(', ')}` : (f.rounds?.length ? '' : 'All rounds'),
    f.rounds?.length ? `Specific rounds: ${f.rounds.map(k => { const i = k.indexOf('|'), r = k.slice(i + 1); return `${setName(k.slice(0, i))} ${/^\d+$/.test(r) ? `Round ${r}` : r}`; }).join(', ')}` : '',
    state.facets.visuals && s.typeMode !== 'visual' ? (f.visuals === false ? 'No visual bonuses' : 'Visual bonuses on (with their pictures)') : '',
    f.doe && state.facets.offers?.doe ? 'DOE Qs included' : '',
    f.practice && state.facets.offers?.practice ? 'Practice banks included' : '',
    s.typeMode === 'mixed'
      ? `Scoring: +${s.tossupPts} per Q, −${s.interruptPenalty} per neg`
      : `Scoring: +${s.tossupPts} toss-up, +${s.bonusPts} bonus, −${s.interruptPenalty} per neg`,
    s.teams ? 'Teams on (A vs B)' : 'Every player for themselves',
    s.readAloud
      ? `Read aloud by ${describeVoice(s.voiceURI)?.name || 'the default voice'} at ${speechRate(s.voiceRate).toFixed(1)}×, for everyone; no text until the answer`
      : 'Questions are shown on screen, not read aloud',
  ].filter(Boolean);
}

// "All packets" / "Only these packets: MIT 2025, Texas 2026" / "All packets except 3"
function packetSummary(f) {
  const mode = packetMode(f);
  const list = (mode === 'except' ? f.notSets : f.sets) || [];
  if (mode === 'all' || !list.length) return 'All packets';
  const names = list.length <= 4 ? list.map(setName).join(', ') : `${list.length} packets`;
  return mode === 'except' ? `All packets except ${names}` : `Only these packets: ${names}`;
}

// "Subjects: Chem, Physics; Bio: Genetics & Molecular Biology, Ecology"
function subjectSummary(f) {
  const bySubject = new Map();
  for (const k of f.subcats || []) {
    const [subject, sub] = [k.slice(0, k.indexOf('|')), k.slice(k.indexOf('|') + 1)];
    if (!bySubject.has(subject)) bySubject.set(subject, []);
    bySubject.get(subject).push(sub);
  }
  const whole = f.subjects.filter(x => !bySubject.has(x)).map(x => SUBJECT_SHORT[x] || x);
  const parts = [whole.length ? `Subjects: ${whole.join(', ')}` : '',
    ...[...bySubject].map(([subject, list]) => `${SUBJECT_SHORT[subject] || subject}: ${list.join(', ')}`)].filter(Boolean);
  return parts.length ? parts.join('; ') : 'All subjects';
}

// The host's connection badge: the slowest player's.
function showHostPing({ players }) {
  if (!players.length) return setPing(undefined, 'Hosting: no players yet');
  // Show the slowest player who is answering; "lost" only if nobody is.
  const known = players.filter(p => typeof p.rtt === 'number');
  const lost = players.filter(p => p.rtt === null);
  const value = known.length ? Math.max(...known.map(p => p.rtt)) : (lost.length === players.length ? null : undefined);
  setPing(value, `Hosting. Slowest player connection shown.\n${players.map(p =>
    `${p.name}: ${p.rtt === null ? 'not responding' : p.rtt === undefined ? 'measuring…' : p.rtt + ' ms'}`).join('\n')}`);
}

async function createRoom(name) {
  setLobbyStatus('Creating room…');
  stopSolo();
  // Start from the settings of the last room you hosted (first room: your practice settings).
  // Sound and voice are yours, so they always follow your current practice settings.
  const rs = JSON.parse(JSON.stringify(loadRoomSettings() || state.settings));
  rs.sound = state.settings.sound;
  rs.voiceURI = state.settings.voiceURI;
  rs.voiceRate = state.settings.voiceRate;
  rs.filters.missedOnly = false;
  rs.filters.savedOnly = false;
  rs.filters.unseenOnly = false;
  state.roomSettings = rs;
  const source = new QuestionSource(state.questions, rs);
  const engine = new GameEngine({ source, settings: rs });
  const host = new RoomHost(engine);
  try {
    await host.open();
  } catch (err) {
    setLobbyStatus(err.message, true);
    return;
  }
  Object.assign(state, { mode: 'room', role: 'host', engine, source, host });
  engine.on('*', (ev, d) => view.handle(ev, d));
  host.on('sys', text => view.addChat('', text, true));
  host.on('error', err => showBanner(err.message));
  host.on('ping', showHostPing);
  setPing(undefined, 'Hosting: no players yet');
  view.configure({ me: pid, mode: 'room', isHost: true });
  engine.addPlayer(pid, name, '', myPic());
  panel.roomMode = true;
  panel.readOnly = false;
  renderPanel(rs);
  updatePoolCount();
  host.setSummary(summaryLines(rs));
  ensureExtras();
  view.addChat('', `Room ${host.code} is open. Share the code or the invite link.`, true);
  enterRoomUI();
}

async function joinRoom(code, name) {
  setLobbyStatus('Connecting…');
  const client = new RoomClient();
  state.sentLag = undefined;
  state.playerPersonal = { sound: state.settings.sound, voiceOn: true, voiceURI: state.settings.voiceURI, voiceRate: state.settings.voiceRate };
  client.on('msg', msg => {
    if (msg?.t === 'welcome' && msg.live) { if (state.pendingClient === client) enterLive(client, msg, name); }
    else if (state.live?.page?.client === client) state.live.page.handle(msg);
    else onHostMessage(msg);
  });
  client.on('closed', () => { if (state.client === client) endRoom('The host closed the room.'); });
  client.on('error', err => showBanner(err.message));
  client.on('ping', ({ rtt }) => { if (state.client === client) setPing(rtt, 'Round trip to the host'); });
  state.pendingClient = client;
  try {
    await client.join(code, { name, pid, pic: myPic(), key: sync.signedIn ? roomKey : null });
  } catch (err) {
    state.pendingClient = null;
    client.leave();
    setLobbyStatus(err.message, true);
    return;
  }
}

function onHostMessage(msg) {
  if (!msg) return;
  switch (msg.t) {
    case 'welcome': {
      stopSolo();
      Object.assign(state, { mode: 'room', role: 'player', client: state.pendingClient, roomSummary: msg.summary, roomTeams: msg.teams });
      state.client.code = msg.code || state.client.code;
      state.pendingClient = null;
      view.configure({ me: msg.you || pid, mode: 'room', isHost: false });
      view.loadSnapshot(msg.snapshot);
      panel.renderSummary(msg.summary, state.playerPersonal, onPlayerPersonal);
      view.addChat('', `You joined room ${state.client.code}.`, true);
      enterRoomUI();
      break;
    }
    case 'ev': view.handle(msg.ev, msg.data); break;
    case 'room':
      state.roomSummary = msg.summary;
      state.roomTeams = msg.teams;
      if (state.role === 'player') { panel.renderSummary(msg.summary, state.playerPersonal, onPlayerPersonal); renderRoomBar(); }
      break;
    case 'sys': view.addChat('', msg.text, true); break;
    case 'closed': endRoom('The host closed the room.'); break;
  }
}

function onPlayerPersonal(kind) {
  if (kind === 'mute') view.stopVoice();
  saveSettings({ ...state.settings, sound: state.playerPersonal.sound, voiceURI: state.playerPersonal.voiceURI, voiceRate: state.playerPersonal.voiceRate });
}

// ── Live rooms (js/live.js): someone reads out loud, everyone else has a buzzer ─
const liveKey = () => `pts.liveGame.v1${state.comp === 'sb' ? '' : `.${state.comp}`}`;
const LIVE_KEPT = 12 * 3600e3;   // how long the last one can be opened again
function lastLive() {
  const was = store.get(liveKey(), null);
  return was?.v === 1 && Date.now() - was.at < LIVE_KEPT ? was : null;
}

// was: the last room's game, to go on with it under the same code.
async function createLive(was = null) {
  setLobbyStatus(was ? `Opening room ${was.code} again…` : 'Creating room…');
  const room = new LiveRoom(new ReaderGame(was?.game), was);
  const host = new LiveHost(room);
  try { await host.open(was?.code); } catch (err) { setLobbyStatus(err.message, true); return; }
  const key = liveKey();
  state.live = { role: 'host', host };
  host.on('error', err => showBanner(err.message));
  host.on('ping', showHostPing);
  setPing(undefined, 'Hosting: no players yet');
  const name = $('#lobby-name').value.trim() || store.get('lockout.name', '');
  const save = () => store.set(key, { v: 1, code: host.code, at: Date.now(), ...room.toJSON() });
  state.live.say = text => { host.chat(null, text, name); return true; };
  openLiveChat($('#view-read .play-side'), $('#read-settings'));
  liveChat(room.chat, true);
  host.on('chat', m => { liveChat([m]); save(); });
  reader.setLive({
    host, chatButton: chatButton(), link: inviteLink(host.code), leave: () => confirmDialog('Close the room?', 'Everyone is sent out. You can open it again from the Rooms page, with the same score.', 'Close room', endLive),
    save,
    onPicture: p => openPicture({ name: p.name, pic: p.pic, onChange: () => reader.draw(), onRemove: () => host.removePicture(p.id) }),
  });
  if (was && was.code !== host.code) showBanner(`The old code was still in use, so the room has a new one: ${host.code}.`);
  showLive();
}

function enterLive(client, msg, name) {
  state.pendingClient = null;
  $('#view-live') || $('#main').append(el('section', { id: 'view-live', class: 'view', hidden: true }));
  const page = new LivePlayer({
    onChat: liveChat, chatButton: chatButton(),
    root: $('#view-live'), client, msg, link: inviteLink,
    who: () => ({ name, pid, pic: myPic(), key: sync.signedIn ? roomKey : null }),
    sound: () => state.settings.sound,
    onPing: rtt => setPing(rtt, 'Round trip to the host'),
    onPicture: p => openPicture({ name: p.name, pic: p.pic, mine: p.id === page.me, onChange: () => { page.playersSig = ''; page.draw(); } }),
    onEnd: message => { state.live = null; leftLive(message); },
  });
  state.live = { role: 'player', page, say: text => page.chat(text) };
  openLiveChat($('#view-live .play-side'));
  showLive();
}

function showLive() {
  setLobbyStatus('');
  if (location.hash !== '#rooms') location.hash = '#rooms'; else route();
}
function endLive() {
  state.live.host.close();
  state.live = null;
  reader.setLive(null);
  leftLive();
}
function leftLive(message) {
  $('#ping').hidden = true;
  closeChat();
  if (message) showBanner(message);
  if (location.hash === '#rooms') route();
}
// The chat is the same panel as in other rooms, moved to this room's page while it's open.
const chatPanel = $('#chat-panel'), chatHome = chatPanel.parentElement;
let chatSeen = null;      // the newest message here, so getting back in doesn't count the old ones as new
function openLiveChat(side, before = null) {
  side.insertBefore(chatPanel, before);
  chatPanel.hidden = false;
}
function liveChat(list, all = false) {
  if (all) view.clearChat();
  const newest = Math.max(chatSeen ?? 0, ...list.map(m => m.n));
  for (const m of list) {
    view.addChat(m.name, m.text, false, m.host);
    const mine = state.live?.role === 'host' ? m.host : m.id === (state.live?.page?.me ?? pid);
    if (chatSeen !== null && m.n > chatSeen && !mine && !chatOpen()) chatUnread++;
  }
  chatSeen = newest;
  drawChatButton();
}
// Any room is over: an empty chat, back on the practice page.
function closeChat() {
  chatPanel.hidden = true;
  if (chatPanel.parentElement !== chatHome) chatHome.insertBefore(chatPanel, $('#settings-panel'));   // first: a player's page is already empty
  view.clearChat();
  if (lastSheet === 'players' || lastSheet === 'chat') lastSheet = 'settings';
  chatUnread = 0;
  chatSeen = null;
  setSheet(null);
}
// The lobby: the last live room you hosted, if it can go on.
function drawLastLive() {
  const box = $('#lobby-again'), was = lastLive();
  if (!box) return;
  box.hidden = !was;
  if (!was) return;
  const game = new ReaderGame(was.game);
  box.replaceChildren(el('span', {}, `Your last live room, ${was.code}: ${game.sides.slice(0, 4).map(s => `${s.name} ${game.score(s.id)}`).join(', ')}${game.sides.length > 4 ? '…' : ''} (${timeAgo(was.at)}).`),
    el('button', { class: 'btn small', type: 'button', onclick: () => { if (canHost()) createLive(was); } }, 'Open it again'));
}
function canHost() {
  if (!state.loaded) setLobbyStatus('Questions are still loading. Try again in a moment.', true);
  return state.loaded;
}

function enterRoomUI() {
  showRoomTabs(true);
  $('#players-panel').hidden = false;
  $('#chat-panel').hidden = false;
  $('#room-bar').hidden = false;
  renderRoomBar();
  setLobbyStatus('');
  if (location.hash !== '#rooms') location.hash = '#rooms';
  else route();
}

// Signed in, the account's picture goes along into rooms; a change shows right away.
const myPic = () => (sync.signedIn && sync.state.me.pic) || '';
function onAccountChange() {
  if (!$('#view-stats').hidden) drawStats();
  drawLobbyMe();
  state.live?.page?.setPic(myPic());
  if (state.role === 'host') state.engine.updatePlayer(pid, { pic: myPic() });
  else if (state.role === 'player') state.client.send({ t: 'pic', pic: myPic() });
}
// Under the name on the Rooms page: how the others will see you.
function drawLobbyMe() {
  const box = $('#lobby-me');
  if (!box || !accountsOn()) return;
  const name = $('#lobby-name').value.trim() || store.get('lockout.name', '');
  const link = text => el('a', { href: '#account' }, text);
  box.replaceChildren(avatar({ name, pic: myPic() }), el('span', {}, ...(!sync.signedIn
    ? [link('Sign in'), ' to play with a picture, and to get your score back if you rejoin on another device.']
    : myPic() ? ['Other players see your picture. ', link('Change it')] : [link('Add a picture'), ' for other players to see.'])));
}

function inviteLink(code) {
  const u = new URL(location.href);
  u.hash = 'rooms';
  u.searchParams.set('room', code);
  return u.toString();
}

function renderRoomBar() {
  const bar = $('#room-bar');
  const code = state.role === 'host' ? state.host?.code : state.client?.code;
  if (!code) return;
  const teamsOn = state.role === 'host' ? state.roomSettings.teams : state.roomTeams;
  const myTeam = state.role === 'host' ? (state.engine.players.get(pid)?.team || '') : (view.myTeam || '');
  // long and short labels: phones show the short one (CSS), so the bar is one line
  const label = (long, short) => [el('span', { class: 'l' }, long), el('span', { class: 's' }, short)];
  const copyBtn = el('button', { class: 'btn small room-copy', type: 'button', title: 'Copy a link that opens this room' }, label('Copy invite link', 'Invite'));
  copyBtn.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(inviteLink(code)); copyBtn.replaceChildren(...label('Link copied', 'Copied')); }
    catch { prompt('Copy this link:', inviteLink(code)); }
  });
  const teamSel = teamsOn ? el('label', {}, 'Team ', el('select', {
    onchange: e => {
      const team = e.target.value;
      if (state.role === 'host') state.engine.updatePlayer(pid, { team });
      else state.client.send({ t: 'team', team });
    },
  }, ['', 'A', 'B'].map(t => el('option', { value: t, selected: t === myTeam }, t ? `Team ${t}` : 'Pick a team')))) : null;
  bar.replaceChildren(...[
    el('span', { class: 'muted room-label' }, 'Room'), el('span', { class: 'room-code', title: 'Room code' }, code),
    copyBtn,
    el('span', { class: 'muted room-role' }, state.role === 'host' ? "You're the host. Keep this tab open." : 'Connected'),
    teamSel,
    el('span', { class: 'spacer' }),
    chatButton(),
    el('button', { class: 'btn small', type: 'button', onclick: () => leaveRoom() }, label(state.role === 'host' ? 'Close room' : 'Leave room', state.role === 'host' ? 'Close' : 'Leave')),
  ].filter(Boolean));
  drawChatButton();
}

// Phones: the chat opens as a panel over the bottom of the screen from the room bar's Chat
// button, which counts messages that came in while it was closed. (Big screens show it beside the game.)
// The window's real height and the top bar's, for the phone layout (the stage fills the screen
// exactly). iOS home-screen apps count the status bar in CSS's 100vh / 100svh, so a page sized
// with them scrolled by the status bar's height; innerHeight is right everywhere.
function measureScreen() {
  const root = document.documentElement.style;
  root.setProperty('--app-h', `${innerHeight}px`);
  const bar = $('.topbar')?.offsetHeight;
  if (bar) root.setProperty('--topbar-h', `${bar}px`);
}
measureScreen();
addEventListener('resize', measureScreen);
addEventListener('orientationchange', () => setTimeout(measureScreen, 300));
addEventListener('pageshow', measureScreen);

// The tab bar is hidden while a text box has focus, and comes back when it loses it (css). A tap on a button low on the
// screen takes the focus first, so the bar came up under the finger and the button never got its click ("Join room" after
// typing the code): body.tap-hold keeps the bar away until the tap is done.
let holdEnd = 0;
addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' || !document.activeElement?.matches('input:not([type="checkbox"], [type="radio"], [type="range"]), textarea')) return;
  clearTimeout(holdEnd);
  document.body.classList.add('tap-hold');
}, true);
for (const ev of ['pointerup', 'pointercancel']) {
  addEventListener(ev, () => {
    if (!document.body.classList.contains('tap-hold')) return;
    clearTimeout(holdEnd);
    holdEnd = setTimeout(() => {
      document.body.classList.remove('tap-hold');
      if (!$('#view-play').hidden && !$('#reveal').hidden) view.revealIntoView();   // the buttons just moved up by the bar
    }, 300);
  }, true);
}

let chatUnread = 0;
const phoneLayout = () => matchMedia('(max-width: 820px)').matches;
const chatOpen = () => document.body.dataset.sheet === 'chat' || !phoneLayout();
function chatButton() {
  return el('button', { class: 'btn small room-chat', type: 'button', 'aria-expanded': 'false', onclick: () => setChatOpen(document.body.dataset.sheet !== 'chat') },
    'Chat', el('span', { class: 'chat-badge', hidden: true }));
}
function drawChatButton() {
  const n = chatUnread > 9 ? '9+' : String(chatUnread);
  const here = !$('.sheet-tab[data-sheet="chat"]').hidden;    // not on Practice while a live room is open
  for (const badge of $$('.chat-badge, .menu-badge')) { badge.textContent = n; badge.hidden = !chatUnread || (!here && badge.matches('.menu-badge')); }
  for (const b of $$('.room-chat')) {
    b.setAttribute('aria-label', chatUnread ? `Chat, ${chatUnread} new` : 'Chat');
    b.setAttribute('aria-expanded', String(document.body.dataset.sheet === 'chat'));
  }
}
function goToChat() { if (phoneLayout()) setChatOpen(true); $('#chat-input').focus(); }
function setChatOpen(open) { setSheet(open ? 'chat' : null); }

// Phones: Settings, This session and, in a room, Players and Chat aren't under the game (so the
// practice page doesn't scroll down to them); the top bar's menu button opens them in a panel.
// CSS shows the panel whose name is in body[data-sheet].
function setSheet(name) {
  if (name && $(`.sheet-tab[data-sheet="${name}"]`)?.hidden) name = 'settings';
  if (name) document.body.dataset.sheet = name; else delete document.body.dataset.sheet;
  for (const t of $$('.sheet-tab')) t.setAttribute('aria-selected', String(t.dataset.sheet === name));
  $('#menu-btn').setAttribute('aria-expanded', String(!!name));
  if (name === 'chat') { chatUnread = 0; const log = $('#chat-log'); log.scrollTop = log.scrollHeight; }
  drawChatButton();
}
let lastSheet = 'settings';
$('#menu-btn').addEventListener('click', () => {
  if (document.body.dataset.sheet) { setSheet(null); return; }
  setSheet(chatUnread && (state.mode === 'room' || state.live) && !$('.sheet-tab[data-sheet="chat"]').hidden ? 'chat' : lastSheet);
});
for (const t of $$('.sheet-tab')) t.addEventListener('click', () => { lastSheet = t.dataset.sheet; setSheet(t.dataset.sheet); });
$('#sheet-close').addEventListener('click', () => setSheet(null));
$('#sheet-backdrop').addEventListener('click', () => setSheet(null));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.dataset.sheet && !$('#dialog').open) setSheet(null); });
function showRoomTabs(on) { for (const t of $$('.sheet-tab[data-room]')) t.hidden = !on; }

// Top-right connection badge: green under 100 ms, yellow under 250 ms, red above.
// rtt undefined = waiting, null = no reply (connection lost).
function setPing(rtt, title) {
  const b = $('#ping');
  b.hidden = false;
  b.title = title || '';
  const level = rtt === undefined ? '' : rtt === null ? 'lost' : rtt < 100 ? 'good' : rtt < 250 ? 'ok' : 'bad';
  b.dataset.level = level;
  b.querySelector('.ping-ms').textContent = rtt === undefined ? '—' : rtt === null ? 'lost' : `${rtt} ms`;
}

function leaveRoom() {
  if (state.role === 'host') state.host.close();
  if (state.role === 'player') state.client.leave();
  endRoom();
}

function endRoom(message) {
  if (state.mode !== 'room') return;
  state.engine?.stop();
  Object.assign(state, { mode: 'solo', role: null, engine: null, source: null, host: null, client: null });
  $('#room-bar').hidden = true;
  $('#players-panel').hidden = true;
  showRoomTabs(false);
  closeChat();
  $('#ping').hidden = true;
  if (message) showBanner(message);
  if (location.hash === '#rooms') route(); else location.hash = '#rooms';
}

function setLobbyStatus(text, isError = false) {
  const s = $('#lobby-status');
  s.textContent = text;
  s.style.color = isError ? 'var(--bad)' : '';
}

// ── Question database page ──────────────────────────────────────────────
const PER_PAGE = [10, 20, 50, 100];
const db = { page: 0, per: PER_PAGE.includes(+store.get('pts.dbPerPage', 20)) ? +store.get('pts.dbPerPage', 20) : 20, pages: 1, focus: null };

function initDb() { $('#db-subject').value = ''; fillDb(); }

// The filters' lists; what's picked is kept (the DOE rounds and practice banks arrive after the rest).
function fillDb() {
  const subj = $('#db-subject'), prev = subj.value;
  subj.replaceChildren(el('option', { value: '' }, 'All'), ...state.facets.subjects.map(([s, n]) => el('option', { value: s }, `${s} (${n})`)));
  subj.value = [...subj.options].some(o => o.value === prev) ? prev : '';
  fillDbSubcats();
  fillDbSets();
  fillDbRounds();
  drawDbCount();
}
function drawDbCount() {
  const loading = extrasLoading();
  $('#db-count').textContent = `${state.questions.length.toLocaleString()} ${Object.keys(COMPS).length > 1 ? COMPS[state.comp].short + ' ' : ''}Qs in the bank.${loading.length ? ` Loading ${extrasName(loading)}…` : ''}`;
}

// Set filter: every set with its size and, once rated, its difficulty. The choice is kept.
function fillDbSets() {
  const sets = $('#db-set'), prev = sets.value;
  const setDiff = s => (state.ratings ? ` · ${state.ratings.sets.has(s) ? formatDifficulty(state.ratings.sets.get(s)) : NOT_RATED}` : '');
  sets.replaceChildren(el('option', { value: '' }, 'All'), ...state.facets.sets.map(([s, n]) => el('option', { value: s }, `${setName(s)} · ${qs(n)}${setDiff(s)}`)));
  sets.value = [...sets.options].some(o => o.value === prev) ? prev : '';
}

// Subcategory filter: the picked subject's subcategories, or all of them grouped by subject.
// Values are "Subject|Subcategory". The current choice is kept when it still applies.
function fillDbSubcats() {
  const sel = $('#db-subcat'), prev = sel.value, subject = $('#db-subject').value;
  const groups = (state.facets.subcats || []).filter(([s]) => !subject || s === subject);
  const opts = (s, list) => list.map(([name, n]) => el('option', { value: subcatKey(s, name) }, `${name} (${n.toLocaleString()})`));
  sel.replaceChildren(el('option', { value: '' }, 'All'),
    ...(subject ? groups.flatMap(([s, list]) => opts(s, list)) : groups.map(([s, list]) => el('optgroup', { label: s }, opts(s, list)))));
  sel.value = [...sel.options].some(o => o.value === prev) ? prev : '';
  sel.closest('label').hidden = !groups.length;
}

// Round filter: with no set picked it offers the stages (RR, Early DE...) across the
// bank; once a set is picked it also lists every round that set has (RR1, DE4, Finals 1...).
// Values are "s:<stage>" or "r:<round>". The current choice is kept when it still applies.
function fillDbRounds() {
  const sel = $('#db-stage'), prev = sel.value, set = $('#db-set').value;
  const opt = (value, text) => el('option', { value }, text);
  const stageOpts = list => list.map(([k, label, n]) => opt(`s:${k}`, `${label} (${n.toLocaleString()})`));
  if (!set) {
    sel.replaceChildren(opt('', 'All'), ...stageOpts(state.facets.stages || []));
  } else {
    const { stages, rounds } = setRounds(state.questions, set);
    sel.replaceChildren(opt('', 'All'),
      el('optgroup', { label: 'Stage' }, stageOpts(stages)),
      el('optgroup', { label: 'Round' }, rounds.map(([r, n]) => {
        const d = state.ratings?.rounds.get(roundKey(set, r));
        return opt(`r:${r}`, `${roundLabel(r)} (${n.toLocaleString()})${state.ratings ? ` · ${d != null ? formatDifficulty(d) : NOT_RATED}` : ''}`);
      })));
  }
  sel.value = [...sel.options].some(o => o.value === prev) ? prev : '';
}

const roundLabel = r => /^\d+$/.test(r) ? `Round ${r}` : r;

// Lower-cased search text per question, built once (the bank can hold tens of thousands).
const hayCache = new WeakMap();
function searchText(q) {
  let hay = hayCache.get(q);
  if (hay === undefined) {
    hay = `${q.question} ${(q.choices || []).join(' ')} ${q.answer} ${q.accept}`.toLowerCase();
    hayCache.set(q, hay);
  }
  return hay;
}

// A question's ID on its card, so players can find it again (search it on the Questions page)
// or tell others which question they mean.
const idLabel = q => el('span', { class: 'qid', title: 'Question ID: type it in the Questions page search to find this question' }, `ID ${q.id}`);

const kindName = q => (q.type === 'bonus' ? (q.image ? 'Visual bonus' : 'Bonus') : (q.image ? 'Visual toss-up' : 'Toss-up'));

function renderDb() {
  const term = $('#db-q').value.trim().toLowerCase();
  // A search that is just a question ID shows that question, whatever the other filters say.
  const byId = questionForSearch(term, state.byId);
  const words = byId ? [] : term.split(/\s+/).filter(Boolean);
  const subject = $('#db-subject').value, subcat = $('#db-subcat').value, type = $('#db-type').value, set = $('#db-set').value;
  const diff = diffRange();
  const roundSel = $('#db-stage').value;
  const stage = roundSel.startsWith('s:') ? roundSel.slice(2) : '';
  const round = roundSel.startsWith('r:') ? roundSel.slice(2) : '';
  const matching = byId ? [byId] : packetOrder().filter(q => {
    if (stage && q.stage !== stage) return false;
    if (round && q.round !== round) return false;
    if (subject && q.subject !== subject) return false;
    if (subcat && subcatKey(q.subject, q.subcat) !== subcat) return false;
    if (type && (type === 'visual' ? !q.image : q.type !== type)) return false;
    if (set && q.set !== set) return false;
    if (!words.length) return true;
    const hay = searchText(q);
    return words.every(w => hay.includes(w));
  });
  // The slider's columns show the difficulties of what the other filters leave; then its range applies.
  drawDiffHist(byId ? [] : matching);
  const hits = diff ? matching.filter(q => typeof q.difficulty === 'number' && q.difficulty >= diff[0] && q.difficulty <= diff[1]) : matching;
  // Packet order: each set's rounds in the tournament's order (semifinals before finals), each round by number,
  // the toss-up before its bonus (visual bonuses live in their own file, so they'd otherwise come last).
  const sort = $('#db-sort').value;
  if (!byId) sortQuestions(hits, sort);
  // Opened from a question's set/round: go to the page that holds that question.
  const focus = db.focus;
  if (!extrasLoading().length || hits.some(q => q.id === focus)) db.focus = null;   // (it may be in a bank still on its way)
  const focusAt = focus ? hits.findIndex(q => q.id === focus) : -1;
  if (focusAt >= 0) db.page = Math.floor(focusAt / db.per);
  const pages = Math.max(1, Math.ceil(hits.length / db.per));
  db.page = Math.min(db.page, pages - 1);
  const slice = hits.slice(db.page * db.per, (db.page + 1) * db.per);
  // Highlight the search in one pass (so a later word can't match inside an earlier <mark>):
  // the whole phrase where it appears as typed, otherwise each word; 1-2 letter words
  // ("a", "of") only when they're all there is. Never inside tags or entities like &amp;.
  const esc = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const hlWords = [...new Set(words.filter(w => w.length > 2).length ? words.filter(w => w.length > 2) : words)]
    .sort((a, b) => b.length - a.length);
  const hlRe = words.length ? new RegExp(`(${[term.replace(/\s+/g, ' '), ...hlWords].map(w => esc(w).replace(/ /g, '\\s+')).join('|')})`, 'gi') : null;
  const hl = html => {
    if (!hlRe) return html;
    return html.replace(/(>|^)([^<]*)/g, (m, a, text) => a + text.split(/(&[#a-z0-9]+;)/i)
      .map(part => (part.startsWith('&') && part.endsWith(';') ? part : part.replace(hlRe, '<mark>$1</mark>'))).join(''));
  };
  $('#db-results').replaceChildren(...(slice.length ? slice.map(q => el('li', { class: `db-item${q.id === focus ? ' focused' : ''}`, dataset: { subject: q.subject, qid: q.id } },
    // .head and .where group the header for phones (one layout for every card); on big screens they're display: contents
    el('div', { class: 'top' },
      el('span', { class: 'head' },
        el('span', { class: 'subj' }, q.subject),
        q.subcat ? el('span', { class: 'subcat' }, q.subcat) : null),
      el('span', { class: 'where' }, kindLabel(q), idLabel(q), sourceLink(q), packetsLink(q.set)),
      difficultyBadge(q.difficulty),
      shareButton(q, 'tiny'), reportButton(q, { where: 'questions' }, 'tiny'), starButton(q)),
    q.image ? visualFigure(q) : null,
    el('p', { html: hl(richText(q.question)) }),
    q.choices ? el('ul', { class: 'choices' }, q.choices.map((c, i) => c ? el('li', { html: `<b>${'WXYZ'[i]})</b> ${hl(richText(c))}` }) : null)) : null,
    cardFoot(q, 'questions', el('details', {}, el('summary', {}, 'Show answer'),
      el('p', { class: 'ans', html: hl(q.choices && q.answerLetter ? `${q.answerLetter}) ${richText(q.answerText)}` : richText(q.answer)) }),
      q.accept ? el('p', { html: `Also accepted: ${hl(richText(q.accept))}` }) : null,
      packetAnswerLine(q), pictureCreditLine(q))),
    el('div', { class: 'actions' },
      el('button', { class: 'btn small', type: 'button', onclick: () => playOne(q) }, 'Read this one'),
      googleButton(q)))) :
    [el('li', { class: 'stats-empty' }, looksLikeId(term)
      ? extrasLoading().length ? `Still loading ${extrasName(extrasLoading())}…` : `No ${COMPS[state.comp].name} question has the ID “${term.replace(/^(?:id\s*[:#]?|#)\s*/, '')}”.${Object.keys(COMPS).length > 1 ? ` If it's ${Object.keys(COMPS).filter(k => k !== state.comp).map(k => `${/^[aeiou]/i.test(COMPS[k].name) ? 'an' : 'a'} ${COMPS[k].name}`).join(' or ')} question, switch at the top of the page.` : ''}`
      : 'No questions match. Try fewer words or clear a filter.')]));
  db.pages = pages;
  const first = hits.length ? db.page * db.per + 1 : 0;
  const last = Math.min(hits.length, (db.page + 1) * db.per);
  $('#db-summary').replaceChildren(byId ? `Question ID ${byId.id}` : hits.length
    ? `${first.toLocaleString()}–${last.toLocaleString()} of ${qs(hits.length)}`
    : 'No Qs found',
    // with a set picked: how hard the set (and the round) is
    ...(!byId && set ? [
      el('span', { class: 'diff-ctx' }, setNodes(set), ' ', difficultyBadge(state.ratings ? state.ratings.sets.get(set) ?? null : undefined, { what: 'set' })),
      round && state.ratings ? el('span', { class: 'diff-ctx' }, `${roundLabel(round)} `, difficultyBadge(state.ratings.rounds.get(roundKey(set, round)) ?? null, { what: 'round' })) : null,
      packetsLink(set),
    ].filter(Boolean) : []));
  // Phones keep the filters behind a button, which says how many are on.
  const on = [subject, subcat, type, set, roundSel, diff].filter(Boolean).length;
  $('#db-more')?.replaceChildren('Filters', ...(on ? [' ', el('span', { class: 'n' }, on)] : []));
  $('#db-per').value = String(db.per);
  $('#db-pager-top').replaceChildren(...pagerControls(pages, 'top'));
  $('#db-pager').replaceChildren(...pagerControls(pages, 'bottom'));
  if (focusAt >= 0) $(`#db-results [data-qid="${CSS.escape(focus)}"]`)?.scrollIntoView({ block: 'center', behavior: 'instant' });
}

// Packet order of the whole bank: packets newest first (orderPackets), each from its first question to its last
// (comparePacketOrder). Worked out once per bank; a search goes through the questions in this order, so what it finds
// is in it already.
let packetOrdered = { of: null, list: null, years: null };
function packetOrder() {
  if (packetOrdered.of !== state.questions) {
    const bySet = new Map(), years = new Map();
    for (const q of state.questions) {
      const s = bySet.get(q.set);
      if (s) s.push(q); else bySet.set(q.set, [q]);
      years.set(q.set, Math.max(years.get(q.set) || 0, +q.year || 0));
    }
    packetOrdered = { of: state.questions, years, list: orderPackets(years).flatMap(s => bySet.get(s).sort(comparePacketOrder)) };
  }
  return packetOrdered.list;
}

// Sort by (the Sort dropdown, or ⇅ to step through it; '' is packet order, newest packets first). Ties keep packet
// order, which they're in already (packetOrder).
function sortQuestions(qs, sort) {
  if (!sort) return;
  const subj = new Map(state.facets.subjects.map(([s], i) => [s, i]));
  const setAt = sort === 'old' || sort === 'set' ? new Map(orderPackets(packetOrdered.years, sort).map((s, i) => [s, i])) : null;
  const bySet = (a, b) => setAt.get(a.set) - setAt.get(b.set);
  const by = {
    easy: (a, b) => (a.difficulty ?? 99) - (b.difficulty ?? 99),
    hard: (a, b) => (b.difficulty ?? -1) - (a.difficulty ?? -1),
    old: bySet,
    set: bySet,
    subject: (a, b) => (subj.get(a.subject) ?? 99) - (subj.get(b.subject) ?? 99),
  }[sort];
  if (by) qs.sort(by);   // stable: ties stay in packet order
}

// Difficulty range slider (two thumbs on one track). Off until the bank has been rated; the
// top end is the bank's highest rating rounded up, and the top thumb there means "no limit".
function diffRange() {
  const lo = $('#db-diff-lo'), hi = $('#db-diff-hi');
  if (lo.disabled || (+lo.value <= 0 && +hi.value >= +hi.max)) return null;
  return [+lo.value, +hi.value >= +hi.max ? Infinity : +hi.value];
}

// The slider's columns: how many questions fall in each tenth of a point of difficulty (the slider's
// step). Heights are square roots of the counts, so the few very hard questions still show as columns.
const DIFF_BINS_PER_POINT = 10;
function drawDiffHist(list) {
  const box = $('#db-diff-hist'), top = +$('#db-diff-hi').max;
  const n = Math.round(top * DIFF_BINS_PER_POINT), w = 1 / DIFF_BINS_PER_POINT;
  const counts = new Array(n).fill(0);
  // ratings have two decimals; the nudge keeps 0.30 in the 0.3 column (0.3 / 0.1 is 2.999...)
  if (state.ratings) for (const q of list) if (typeof q.difficulty === 'number') counts[Math.max(0, Math.min(n - 1, Math.floor(q.difficulty * DIFF_BINS_PER_POINT + 1e-6)))]++;
  const peak = Math.sqrt(Math.max(1, ...counts));
  if (box.children.length !== n) box.replaceChildren(...counts.map(() => el('i')));
  [...box.children].forEach((bar, i) => {
    const c = counts[i];
    bar.style.height = c ? `max(2px, ${(Math.sqrt(c) / peak) * 100}%)` : '0';
    bar.dataset.lo = (i * w).toFixed(1);
    bar.title = `${(i * w).toFixed(1)}–${((i + 1) * w).toFixed(1)}: ${qs(c)}`;
  });
  drawDiffRange();
}

function drawDiffRange() {
  const lo = $('#db-diff-lo'), hi = $('#db-diff-hi'), top = +hi.max;
  const a = +lo.value, b = +hi.value;
  // a column is in the range when its lower edge is
  for (const bar of $('#db-diff-hist').children) bar.classList.toggle('in', !lo.disabled && +bar.dataset.lo >= a - 1e-9 && (b >= top || +bar.dataset.lo <= b + 1e-9));
  const fill = $('#db-diff-fill');
  fill.style.left = `${(a / top) * 100}%`;
  fill.style.right = `${100 - (b / top) * 100}%`;
  // the lower thumb goes on top once it's past the middle, so two thumbs at one end can still be separated
  lo.style.zIndex = a > top / 2 ? 3 : 1;
  hi.style.zIndex = 2;
  const out = $('#db-diff-out');
  out.textContent = lo.disabled ? 'rating…' : a <= 0 && b >= top ? 'Any'
    : b >= top ? `${a.toFixed(1)} and up` : a <= 0 ? `up to ${b.toFixed(1)}` : `${a.toFixed(1)} – ${b.toFixed(1)}`;
  lo.setAttribute('aria-valuetext', a.toFixed(1));
  hi.setAttribute('aria-valuetext', b >= top ? 'no limit' : b.toFixed(1));
}

function setDiffScale(max) {
  const lo = $('#db-diff-lo'), hi = $('#db-diff-hi');
  const top = Math.max(10, Math.ceil(max));
  const wasFull = +hi.value >= +hi.max;
  for (const r of [lo, hi]) { r.max = String(top); r.disabled = false; }
  hi.defaultValue = String(top);   // what Clear filters goes back to
  if (wasFull) hi.value = String(top);
  drawDiffRange();
}

// A card's "Set, Round, #num": a button that shows that round of that set, in order,
// on the page that holds this question.
// "Toss-up, SA" on a card.
function kindLabel(q) {
  const mc = q.format === 'mc';
  return el('span', { class: 'kind', title: `${kindName(q)}, ${mc ? 'multiple choice' : 'short answer'}` }, `${kindName(q)}, ${mc ? 'MC' : 'SA'}`);
}

// The bottom of a card: the answer, and on phones a ⋯ button whose menu holds what big screens show as buttons.
function cardFoot(q, where, answer) {
  const more = el('button', { class: 'more-btn', type: 'button', title: 'More', 'aria-label': 'More', 'aria-expanded': 'false', onclick: () => toggleCardMenu(more, q, where) }, '⋯');
  return el('div', { class: 'card-foot' }, answer, more);
}

let cardMenu = null;   // the open one: { menu, btn }
function closeCardMenu() {
  if (!cardMenu) return;
  cardMenu.menu.remove();
  cardMenu.btn.setAttribute('aria-expanded', 'false');
  cardMenu = null;
}
function toggleCardMenu(btn, q, where) {
  const wasOpen = cardMenu?.btn === btn;
  closeCardMenu();
  if (wasOpen) return;
  const own = state.byId?.get(q.id);
  const menu = el('div', { class: 'card-menu', role: 'group', 'aria-label': 'More' },
    own ? el('button', { class: 'btn', type: 'button', onclick: () => playOne(own) }, 'Read this one') : null,
    q.question ? googleButton(q) : null,
    shareButton(q), reportButton(q, { where }), packetsLink(q.set), idLabel(q));
  // Anything but Share (it says "Link copied") closes it. Capture: these buttons stop their clicks from going further.
  menu.addEventListener('click', e => { if (e.target.closest('a, button:not(.share-btn)')) setTimeout(closeCardMenu); }, true);
  btn.after(menu);
  btn.setAttribute('aria-expanded', 'true');
  cardMenu = { menu, btn };
  // No room under it (the tab bar is down there): open upward.
  const floor = innerHeight - (document.querySelector('.tabs')?.offsetHeight || 0);
  menu.classList.toggle('up', menu.getBoundingClientRect().bottom > floor - 8);
}
document.addEventListener('pointerdown', e => { if (cardMenu && !e.target.closest('.card-menu, .more-btn')) closeCardMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && cardMenu) { cardMenu.btn.focus(); closeCardMenu(); } });

function sourceLink(q) {
  if (!q.set) return el('span', { class: 'src' }, sourceNodes(q));
  return el('button', {
    class: 'src src-link', type: 'button',
    title: q.round ? `Show all of ${setName(q.set)}, ${roundLabel(q.round)}` : `Show all of ${setName(q.set)}`,
    onclick: () => showInRound(q),
  }, sourceNodes(q));
}

function showInRound(q) {
  $('#db-filters').reset();
  drawDiffRange();
  const sets = $('#db-set');
  if ([...sets.options].some(o => o.value === q.set)) sets.value = q.set;
  fillDbSubcats();
  fillDbRounds();
  const stage = $('#db-stage');
  if (q.round && [...stage.options].some(o => o.value === `r:${q.round}`)) stage.value = `r:${q.round}`;
  db.focus = q.id;
  renderDb();
}

// Page numbers around the current page, with the first and last always shown:
// 1 … 4 5 [6] 7 8 … 1457
function pageWindow(cur, pages, spread = 2) {
  const nums = new Set([0, pages - 1]);
  for (let i = cur - spread; i <= cur + spread; i++) if (i >= 0 && i < pages) nums.add(i);
  const sorted = [...nums].sort((a, b) => a - b);
  const out = [];
  sorted.forEach((n, i) => {
    if (i && n - sorted[i - 1] > 1) out.push(n - sorted[i - 1] === 2 ? n - 1 : null); // fill a single gap, else "…"
    out.push(n);
  });
  return out;
}

function goToPage(p, where) {
  const page = Math.max(0, Math.min(db.pages - 1, p));
  if (page === db.page) return;
  db.page = page;
  renderDb();
  // Keep the reader at the top of the new page, just under the filters.
  if (where !== 'keep') $('#db-bar').scrollIntoView({ block: 'start', behavior: 'instant' });
}

function pagerControls(pages, where) {
  if (pages <= 1) return [];
  const cur = db.page;
  const btn = (label, page, attrs = {}) => el('button', {
    class: 'btn small', type: 'button', disabled: page < 0 || page >= pages || page === cur,
    onclick: () => goToPage(page), ...attrs }, label);
  const nums = pageWindow(cur, pages).map(n => n === null
    ? el('span', { class: 'gap', 'aria-hidden': 'true' }, '…')
    : el('button', {
      class: `btn small page${n === cur ? ' current' : ''}`, type: 'button',
      'aria-label': `Page ${n + 1}`, 'aria-current': n === cur ? 'page' : null,
      onclick: () => goToPage(n) }, (n + 1).toLocaleString()));
  const jump = el('form', { class: 'jump', onsubmit: e => {
    e.preventDefault();
    const v = parseInt(e.target.elements.page.value, 10);
    if (v) goToPage(v - 1);
  } },
    el('label', {}, 'Go to page ',
      el('input', { name: 'page', type: 'number', min: 1, max: pages, inputmode: 'numeric', placeholder: String(cur + 1), 'aria-label': `Page number, 1 to ${pages}` })),
    el('span', {}, ` of ${pages.toLocaleString()}`),
    el('button', { class: 'btn small', type: 'submit' }, 'Go'));
  return [
    el('div', { class: 'pages' },
      btn('« First', 0, { 'aria-label': 'First page', disabled: cur === 0 }),
      btn('‹ Prev', cur - 1, { 'aria-label': 'Previous page', disabled: cur === 0 }),
      ...nums,
      btn('Next ›', cur + 1, { 'aria-label': 'Next page', disabled: cur >= pages - 1 }),
      btn('Last »', pages - 1, { 'aria-label': 'Last page', disabled: cur >= pages - 1 })),
    jump,
  ];
}

// ── Saved (bookmarked) questions ─────────────────────────────────────────
function drawSaved() {
  const root = $('#saved-root');
  const items = Bookmarks.list().map(b => ({ b, q: state.byId?.get(b.qid) || b.q })).filter(x => x.q);
  const practice = el('button', {
    class: 'btn primary', type: 'button', disabled: !items.some(x => state.byId?.has(x.b.qid)),
    onclick: () => {
      state.settings.filters.savedOnly = true;
      state.settings.filters.missedOnly = false;
      saveSettings(state.settings);
      if (state.mode === 'solo' && state.engine) { renderPanel(state.settings); reconfigureSource(); }
      location.hash = '#practice';
    },
  }, `Practice saved Qs (${items.length})`);
  const download = el('button', {
    class: 'btn', type: 'button', disabled: !items.length, title: 'Save these questions as a PDF, Word, text or spreadsheet file',
    onclick: () => openExport({ title: 'Saved questions', file: 'pts-saved', sets: [{ label: 'Saved', items: items.map(x => ({ q: x.q })) }] }),
  }, 'Download');
  const clearAll = el('button', {
    class: 'btn', type: 'button', disabled: !items.length,
    onclick: () => confirmDialog('Remove all bookmarks?', sync.signedIn ? 'This clears every saved question in your account, on all your devices.' : 'This clears every saved question in this browser.', 'Remove all', () => Bookmarks.clear()),
  }, 'Remove all');
  const head = el('div', { class: 'saved-head' },
    el('h1', {}, 'Saved'),
    el('p', { class: 'lede', style: 'margin:0' }, items.length
      ? `${qs(items.length)}, saved in this browser.`
      : 'Questions you bookmark show up here.'),
    el('div', { class: 'actions' }, practice, download, clearAll));
  if (!items.length) {
    root.replaceChildren(head, el('div', { class: 'stats-empty' },
      el('p', {}, el('span', { class: 'keys-only' }, 'Press the star next to a question, or the B key while practicing,'), el('span', { class: 'touch-only' }, 'Tap the star next to a question'), ' to save it for later.'),
      el('a', { class: 'btn primary', href: '#practice' }, 'Start practicing')));
    return;
  }
  root.replaceChildren(head, el('ol', { class: 'db-results' }, items.map(({ b, q }) => el('li', { class: 'db-item', dataset: { subject: q.subject } },
    el('div', { class: 'top' },
      el('span', { class: 'head' },
        el('span', { class: 'subj' }, q.subject)),
      el('span', { class: 'where' }, kindLabel(q), idLabel(q), el('span', { class: 'src' }, sourceNodes(q, `saved ${new Date(b.ts).toLocaleDateString()}`)), packetsLink(q.set)),
      difficultyBadge(state.byId?.get(q.id)?.difficulty),
      shareButton(q, 'tiny'), reportButton(q, { where: 'saved' }, 'tiny'), starButton(q)),
    q.image ? visualFigure({ ...q, notes: state.byId?.get(q.id)?.notes || q.notes }) : null,
    q.question ? el('p', { html: richText(q.question) }) : el('p', { class: 'meta' }, 'Question text will appear once it has been read in full.'),
    q.choices ? el('ul', { class: 'choices' }, q.choices.map((c, i) => c ? el('li', { html: `<b>${'WXYZ'[i]})</b> ${richText(c)}` }) : null)) : null,
    cardFoot(q, 'saved', q.answer ? el('details', {}, el('summary', {}, 'Show answer'),
      el('p', { class: 'ans', html: q.choices && q.answerLetter ? `${q.answerLetter}) ${richText(q.answerText)}` : richText(q.answer) }),
      q.accept ? el('p', { html: `Also accepted: ${richText(q.accept)}` }) : null,
      packetAnswerLine(state.byId?.get(q.id) || q), pictureCreditLine(state.byId?.get(q.id) || q)) : null),
    state.byId?.has(q.id) || q.question ? el('div', { class: 'actions' },
      state.byId?.has(q.id) ? el('button', { class: 'btn small', type: 'button', onclick: () => playOne(state.byId.get(q.id)) }, 'Read this one') : null,
      q.question ? googleButton(q) : null) : null))));
}

// The Saved tab shows how many there are ("Saved (3)"; a badge on the phone tab bar).
function drawSavedCount() {
  const count = document.querySelector('.tabs a[data-route="saved"] .tab-count');
  if (count) { count.textContent = Bookmarks.size || ''; count.hidden = !Bookmarks.size; }
}
drawSavedCount();
Bookmarks.on('change', () => {
  if (!$('#view-saved').hidden) drawSaved();
  drawSavedCount();
  if (state.mode === 'solo' && state.settings.filters.savedOnly) reconfigureSource();
});

function playOne(q) {
  if (state.mode === 'room' && state.role === 'player') { showBanner('Leave the room to read questions on your own.'); return; }
  if (state.mode === 'solo') ensureSolo();
  state.source.enqueue(q);
  location.hash = state.mode === 'room' ? '#rooms' : '#practice';
  const e = state.engine;
  if (e.phase === 'reading' || e.phase === 'answering') e.skip();
  else { e.pendingBonus = null; e.next(); }
}

// ── Routing ─────────────────────────────────────────────────────────────
function show(id) {
  for (const v of $$('.view')) v.hidden = v.id !== id;
}

function openList() {
  const loading = extrasLoading();
  drawList(state.loaded && state.banks[state.comp] ? { comp: state.comp, questions: state.questions, byId: state.byId, loading: loading.length > 0 } : null);
}
const redrawList = () => { if (lastRoute === 'list') openList(); };

let lastRoute = null;
function route() {
  const r = (location.hash.slice(1) || 'practice').split('?')[0];
  // A new tab starts at its top (on phones the tabs are at the bottom, where the page was scrolled to).
  if (lastRoute !== null && r !== lastRoute) { window.scrollTo(0, 0); if (document.body.dataset.sheet) setSheet(null); }
  lastRoute = r;
  ensureExtras();   // before the page is drawn, so it can say what's still loading
  const hosting = state.live?.role === 'host';
  if (r === 'read' && hosting) { location.replace('#rooms'); return; }   // the Read page is the live room's until it closes
  if (r !== 'read') reader.leave();
  // The menu's Players and Chat are the room's. In a live room a player's page has the rest on it: only the chat opens there.
  const playing = state.live?.role === 'player' && r === 'rooms';
  for (const t of $$('.sheet-tab')) {
    const room = t.matches('[data-room]');
    t.hidden = playing ? t.dataset.sheet !== 'chat' : room && (state.live ? r !== 'rooms' : state.mode !== 'room' || r === 'read');
  }
  drawChatButton();
  // Leaving solo practice mid-question pauses the reading.
  if (r !== 'practice' && state.mode === 'solo' && state.engine?.phase === 'reading') state.engine.pause();
  // (?. here and in account.js: for a few minutes after an update these scripts can meet an older saved page)
  const meTabs = $('#me-tabs');
  if (meTabs) meTabs.hidden = !['stats', 'account', 'help'].includes(r);
  document.body.dataset.route = r;
  for (const a of $$('.tabs a, .me-tabs a')) if (a.dataset.route === r) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  if (r === 'practice') {
    show('view-play');
    if (state.loaded && state.mode === 'solo') ensureSolo();
  } else if (r === 'read') {
    show('view-read');
    reader.refresh();
  } else if (r === 'rooms') {
    if (hosting) { show('view-read'); reader.refresh(); }
    else if (state.live) { show('view-live'); state.live.page.draw(); }
    else if (state.mode === 'room') show('view-play');
    else {
      show('view-rooms');
      $('#lobby-name').value ||= store.get('lockout.name', '') || sync.state?.me?.username || '';
      drawLobbyMe();
      drawLastLive();
      const code = new URLSearchParams(location.search).get('room');
      if (code && !$('#lobby-code').value) $('#lobby-code').value = code;
    }
  } else if (r === 'list') {      // a shared packet (js/list.js)
    openList();
    show('view-list');
  } else if (r === 'questions') {
    // #questions?id=1qy21vz (the Share button's link) opens the page searched for that question, scrolled to it.
    const id = new URLSearchParams(location.hash.split('?')[1] || '').get('id');
    if (id) { $('#db-q').value = id; db.page = 0; db.focus = id; history.replaceState(null, '', `${location.pathname}${location.search}#questions`); }
    show('view-questions');
    if (state.loaded) renderDb();
  }
  else if (r === 'stats') { show('view-stats'); drawStats(); }
  else if (r === 'saved') { show('view-saved'); drawSaved(); }
  else if (r === 'account' && accountsOn()) { show('view-account'); drawAccount(); }
  else if (r === 'help') { show('view-help'); updateOfflineStatus(); }
  else { location.hash = '#practice'; return; }
  document.title = `${CONFIG.siteName} — ${COMPS[state.comp].name} practice`;
}

// Help → Without internet: whether everything needed offline is saved yet (asks sw.js).
let offlineTimer = null;
function askWorker(sw) {
  return new Promise(resolve => {
    const sc = navigator.serviceWorker;
    const finish = v => { sc.removeEventListener('message', got); clearTimeout(t); resolve(v); };
    const got = e => { if (e.data?.type === 'offline-status') finish(e.data); };
    const t = setTimeout(() => finish(null), 3000);
    sc.addEventListener('message', got);
    sc.startMessages?.();
    sw.postMessage({ type: 'offline-status' });
  });
}
async function updateOfflineStatus() {
  const box = $('#offline-status');
  clearTimeout(offlineTimer);
  if (!box || $('#view-help').hidden) return;
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) {
    box.textContent = "This browser can't save pts for offline use.";
    return;
  }
  const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
  const sw = reg && (reg.active || reg.waiting || reg.installing);
  const s = sw ? await askWorker(sw) : null;
  box.classList.toggle('ready', !!s && s.have >= s.total);
  if (s && s.have >= s.total) {
    box.innerHTML = `<b>✓ Ready to use offline.</b> Every question and all ${s.pics.toLocaleString()} visual-bonus pictures are saved on this device.`
      + (s.extras ? '' : " Math symbols and fonts aren't saved yet; they'll finish the next time pts is open with internet.");
    if (!s.extras) offlineTimer = setTimeout(updateOfflineStatus, 5000);
    return;
  }
  box.innerHTML = s
    ? `<b>Saving for offline use: ${Math.floor(100 * s.have / s.total)}%</b> (${s.have} of ${s.total} files). Keep pts open with internet until this says it's ready.`
    : navigator.onLine === false
      ? "<b>Not saved for offline use yet.</b> Open pts once with internet."
      : '<b>Saving for offline use…</b> Keep pts open with internet until this says it\'s ready.';
  offlineTimer = setTimeout(updateOfflineStatus, 2000);
}

function drawStats() {
  renderStats($('#stats-root'), {
    comp: state.comp, compName: Object.keys(COMPS).length > 1 ? COMPS[state.comp].name : '',
    lookup: id => state.byId?.get(id),
    missedCount: (ids => { let n = 0; for (const q of state.questions) if (ids.has(q.id) && extrasAllowed(q, { ...state.settings.filters, savedOnly: false })) n++; return n; })(Stats.missedIds()),
    onPracticeMissed() {
      state.settings.filters.missedOnly = true;
      state.settings.filters.savedOnly = false;
      state.settings.filters.unseenOnly = false;
      saveSettings(state.settings);
      if (state.mode === 'solo' && state.engine) { renderPanel(state.settings); reconfigureSource(); }
      location.hash = '#practice';
    },
    onDownload: downloadPast,
    where: !accountsOn() ? null : sync.signedIn ? 'synced with your account.'
      : el('span', {}, 'saved in this browser. ', el('a', { href: '#account' }, 'Sign in'), ' to have them on all your devices.'),
    onReset() {
      confirmDialog('Reset all stats?', sync.signedIn ? 'This deletes every saved result in your account, on all your devices. It can’t be undone.' : 'This deletes every saved result in this browser. It can’t be undone.', 'Reset stats', () => { Stats.clear(); drawStats(); });
    },
  });
}

// Stats → Download questions: the questions you've played (latest try of each), oldest first.
function pastItems() {
  const latest = new Map();
  for (const r of Stats.all()) if ((r.comp || 'sb') === state.comp && r.qid) { latest.delete(r.qid); latest.set(r.qid, r); }
  return [...latest.values()].map(r => ({
    ts: r.ts, result: r.result, given: r.given || '', points: r.points,
    q: state.byId?.get(r.qid) || { id: r.qid, subject: r.subject, type: r.qtype || r.type, format: r.format, set: r.set, round: r.round, num: r.num, question: r.qtext, answer: r.answer },
  }));
}
function downloadPast() {
  const all = pastItems();
  const since = days => { const t = new Date(); t.setHours(0, 0, 0, 0); return t.getTime() - (days - 1) * 864e5; };
  const sets = [
    { label: 'Today', items: all.filter(it => it.ts >= since(1)) },
    { label: 'The past 7 days', items: all.filter(it => it.ts >= since(7)) },
    { label: 'The last 100', items: all.slice(-100) },
    { label: 'Everything', items: all },
  ];
  openExport({ title: 'Questions I played', file: 'pts-played', sets, mine: true });
}
$('#history-download')?.addEventListener('click', () => openExport({
  title: 'This session', file: 'pts-session', mine: true, sets: [{ label: 'This session', items: view.sessionItems() }],
}));

function confirmDialog(title, body, okLabel, onOk) {
  const d = $('#dialog');
  d.replaceChildren(el('h2', {}, title), el('p', {}, body), el('div', { class: 'actions' },
    el('button', { class: 'btn', type: 'button', onclick: () => d.close() }, 'Cancel'),
    el('button', { class: 'btn primary', type: 'button', onclick: () => { d.close(); onOk(); } }, okLabel)));
  d.showModal();
}

function showBanner(text) {
  const b = $('#banner');
  b.replaceChildren(el('span', {}, text), ' ', el('button', { class: 'link-btn', type: 'button', onclick: () => { b.hidden = true; } }, 'Dismiss'));
  b.hidden = false;
}

// ── Keyboard ────────────────────────────────────────────────────────────
// / in a live room: the chat (the rest of its keys are in js/reader.js and js/live.js)
document.addEventListener('keydown', e => {
  if (e.key !== '/' || !state.live || lastRoute !== 'rooms' || $('#dialog').open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.matches('input, textarea, select, [contenteditable]')) return;
  e.preventDefault();
  goToChat();
});
document.addEventListener('keydown', e => {
  if ($('#view-play').hidden || $('#dialog').open) return;
  const t = e.target;
  if (t.id === 'answer') { if (e.key === 'Escape') t.blur(); return; }
  if (t.matches('input, textarea, select, [contenteditable]')) { if (e.key === 'Escape') t.blur(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); view.pressBuzz(); }
  else if (k === 'n') { e.preventDefault(); actions.next(); }
  else if (k === 's' && state.role !== 'player') { e.preventDefault(); actions.skip(); }
  else if (k === 'g' && state.role !== 'player') { e.preventDefault(); actions.giveUp(); }
  else if (k === 'p' && state.role !== 'player') { e.preventDefault(); actions.togglePause(); }
  else if (k === 'b') { e.preventDefault(); view.toggleBookmark(); }
  else if (k === 'r' && state.mode === 'solo' && view.phase === 'revealed') {
    const j = [...(view.judgments || [])].reverse().find(x => x && x.pid === 'me' && !x.correct);
    if (j) actions.override(j.index, true);
  } else if (e.key === '/' && state.mode === 'room') { e.preventDefault(); goToChat(); }
});

// Touch shortcuts on the question (js/gestures.js): double tap = Next, swipe left = Skip (Next once the answer
// shows), swipe right = Give up, two-finger tap = Pause. Like the keys, Skip / Give up / Pause are the host's in rooms.
installGestures($('#stage'), {
  ok: () => !$('#view-play').hidden && !$('#dialog').open && !document.body.dataset.sheet && document.activeElement !== $('#answer'),
  handle(g) {
    const host = state.role !== 'player';
    const live = view.phase === 'reading' || view.phase === 'answering';
    const canNext = ['idle', 'revealed', 'empty'].includes(view.phase);
    if (g === 'doubletap' || (g === 'swipeleft' && canNext)) {
      if (!canNext) return '';
      const label = view.phase === 'revealed' ? 'Next ›' : 'Start';
      actions.next();
      return label;
    }
    if (!host) return '';
    if (g === 'swipeleft' && live) { actions.skip(); return 'Skipped ›'; }
    if (g === 'swiperight' && live) { actions.giveUp(); return 'Gave up'; }
    if (g === 'twofingertap' && state.engine) {
      const was = state.engine.paused;
      actions.togglePause();
      return state.engine.paused === was ? '' : was ? 'Resumed' : 'Paused';
    }
    return '';
  },
});

// "?" on any page: the keyboard shortcuts (the list from the Help page) in a dialog.
document.addEventListener('keydown', e => {
  if (e.key !== '?' || $('#dialog').open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.matches('input, textarea, select, [contenteditable]')) return;
  e.preventDefault();
  const d = $('#dialog');
  const keys = $('#help-keys').cloneNode(true);
  keys.id = '';
  d.replaceChildren(el('h2', {}, 'Keyboard shortcuts'), keys,
    el('div', { class: 'actions' }, el('button', { class: 'btn primary', type: 'button', onclick: () => d.close() }, 'Close')));
  d.showModal();
});

// Easter egg (owner, 2026-12-04): the Konami code on the Help page (↑ ↑ ↓ ↓ ← → ← → B A; on a touch screen
// eight swipes, then two taps) adds the questions in the competition's secretFiles (data/secret-questions.csv:
// joke questions and Prometheus's philosophy / ethics / economics questions). Entering it again takes them out.
// The file is fetched only while they're on, so nobody else downloads it; the choice lives in pts.secretQuestions.
const SECRET_KEY = 'pts.secretQuestions';
// The message about it floats near the bottom of the screen (not the top banner: the arrow keys have scrolled the
// page, so the top is out of view), then fades out.
let toastTimer = 0;
function secretToast(text) {
  let t = $('#secret-toast');
  if (!t) { t = el('div', { id: 'secret-toast', class: 'secret-toast', role: 'status' }); document.body.append(t); }
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 4500);
}
// A short burst of confetti when they're unlocked: plain elements with a CSS animation (.confetti), gone after ~4 s.
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div');
  box.className = 'confetti';
  box.setAttribute('aria-hidden', 'true');
  const colors = ['#f5c542', '#e8505b', '#4cc38a', '#4a90e2', '#b57edc', '#ff9f43'];
  for (let i = 0; i < 80; i++) {
    const p = document.createElement('i');
    p.style.cssText = `left:${Math.random() * 100}%;background:${colors[i % colors.length]};--dx:${((Math.random() - 0.5) * 30).toFixed(1)}vw;`
      + `--r:${Math.round(Math.random() * 1080 - 540)}deg;animation-delay:${(Math.random() * 0.5).toFixed(2)}s;`
      + `animation-duration:${(2 + Math.random() * 1.3).toFixed(2)}s`;
    box.append(p);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 4000);
}
const secretOn = () => store.get(SECRET_KEY, false) === true;
{
  const CODE = ['up', 'up', 'down', 'down', 'left', 'right', 'left', 'right', 'b', 'a'];
  let at = 0;
  const step = k => {
    if ($('#view-help').hidden || !COMPS[state.comp]?.secretFiles?.length) { at = 0; return; }
    at = k === CODE[at] ? at + 1 : (k === CODE[0] ? 1 : 0);
    if (at < CODE.length) return;
    at = 0;
    const on = !secretOn();
    store.set(SECRET_KEY, on);
    for (const k2 of Object.keys(state.banks)) delete state.banks[k2];   // reload with or without the extra file
    if (on) confetti();
    secretToast(on ? '↑↑↓↓←→←→BA: secret questions unlocked (Jokes and Philosophy). Enter the code again to hide them.'
      : 'Secret questions hidden again.');
    load();
  };
  const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', b: 'b', B: 'b', a: 'a', A: 'a' };
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input, textarea, select, [contenteditable]')) return;
    if (KEYS[e.key]) step(KEYS[e.key]); else at = 0;
  });
  // Touch: a swipe counts as an arrow, a tap as B then A (only right after the eight swipes).
  let t0 = null;
  document.addEventListener('touchstart', e => { t0 = e.touches.length === 1 ? e.touches[0] : null; }, { passive: true });
  document.addEventListener('touchend', e => {
    if (!t0 || $('#view-help').hidden) return;
    const t = e.changedTouches[0], dx = t.clientX - t0.clientX, dy = t.clientY - t0.clientY;
    t0 = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 30) { if (at >= 8) step(CODE[at]); else at = 0; return; }
    step(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  }, { passive: true });
}

// Help: an "On this page" list beside the text (big screens), grouped like the page's .help-part
// sections, marking the section in view; on small screens a "Jump to a section" menu instead.
function helpContents() {
  const nav = $('#help-toc');
  if (!nav) return;
  const go = h => {
    if (h.tagName === 'SUMMARY') h.parentElement.open = true;
    h.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
  const items = [];   // [heading, button]
  const groups = $$('#help-body .help-part').map(part => ({
    label: part.dataset.label,
    heads: $$('h2, .changelog > summary', part).map(h => {
      const b = el('button', { type: 'button' }, h.textContent.trim());
      b.addEventListener('click', () => go(h));
      items.push([h, b]);
      return [h, b];
    }),
  })).filter(g => g.heads.length);
  const jump = el('select', { class: 'help-jump', 'aria-label': 'Jump to a section' },
    el('option', { value: '' }, 'Jump to a section…'),
    groups.map(g => el('optgroup', { label: g.label },
      g.heads.map(([h, b]) => el('option', { value: String(items.findIndex(it => it[1] === b)) }, h.textContent.trim())))));
  jump.addEventListener('change', () => {
    const it = items[+jump.value];
    jump.value = '';
    if (it) go(it[0]);
  });
  nav.replaceChildren(el('h2', {}, 'On this page'), jump,
    ...groups.map(g => el('div', { class: 'toc-group' }, el('h3', {}, g.label), el('ol', {}, g.heads.map(([, b]) => el('li', {}, b))))));
  const mark = () => {
    if ($('#view-help').hidden || !items.length) return;
    // the last heading above the top third of the window
    let cur = items[0];
    for (const it of items) if (it[0].getBoundingClientRect().top < innerHeight / 3) cur = it;
    for (const [, b] of items) b.setAttribute('aria-current', String(b === cur[1]));
  };
  addEventListener('scroll', mark, { passive: true });
  addEventListener('hashchange', () => requestAnimationFrame(mark));
  mark();
}

// ── Wiring ──────────────────────────────────────────────────────────────
function useTheme() {
  const saved = store.get('lockout.theme', null);
  if (saved) document.documentElement.dataset.theme = saved; else delete document.documentElement.dataset.theme;
}
function initTheme() {
  useTheme();
  $('#theme-toggle').addEventListener('click', () => {
    const cur = document.documentElement.dataset.theme ||
      (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    store.set('lockout.theme', next);
  });
}

function wireLobby() {
  const nameOk = () => {
    const name = $('#lobby-name').value.trim();
    if (!name) { setLobbyStatus('Enter your name first.', true); $('#lobby-name').focus(); return null; }
    store.set('lockout.name', name);
    return name;
  };
  $('#lobby-name').addEventListener('input', drawLobbyMe);
  $('#lobby-create').addEventListener('click', () => {
    const name = nameOk();
    if (!name) return;
    if (!state.loaded) { setLobbyStatus('Questions are still loading. Try again in a moment.', true); return; }
    createRoom(name);
  });
  $('#lobby-live')?.addEventListener('click', () => { if (canHost()) createLive(); });
  $('#lobby-join').addEventListener('click', () => {
    const name = nameOk();
    if (!name) return;
    const code = $('#lobby-code').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) { setLobbyStatus('Enter the room code from the host.', true); $('#lobby-code').focus(); return; }
    joinRoom(code, name);
  });
  $('#lobby-code').addEventListener('keydown', e => { if (e.key === 'Enter') $('#lobby-join').click(); });
  $('#chat-form').addEventListener('submit', e => {
    e.preventDefault();
    const input = $('#chat-input');
    const text = input.value.trim();
    if (text && state.live && !state.live.say(text)) return;   // the connection is lost: keep what was typed
    input.value = '';
    input.blur(); // back to the game, so space buzzes again
    if (!text || state.live) return;
    if (state.role === 'player') state.client.send({ t: 'chat', text });
    else if (state.role === 'host') state.engine.chat(pid, text);
  });
}

function wireDb() {
  let timer;
  $('#db-set').addEventListener('input', fillDbRounds); // runs before the form's own input handler below
  $('#db-subject').addEventListener('input', fillDbSubcats);
  // ⇅ steps to the next sort order (Shift: the one before), like picking it in the dropdown.
  $('#db-sort-next').addEventListener('click', e => {
    const sel = $('#db-sort'), n = sel.options.length;
    sel.selectedIndex = (sel.selectedIndex + (e.shiftKey ? n - 1 : 1)) % n;
    sel.dispatchEvent(new Event('input', { bubbles: true }));
  });
  // The two difficulty thumbs can meet but not cross.
  const lo = $('#db-diff-lo'), hi = $('#db-diff-hi');
  grabSlider($('#db-diff'), [lo, hi]);   // the whole slider takes the pointer, not just the heads
  lo.addEventListener('input', () => { if (+lo.value > +hi.value) lo.value = hi.value; drawDiffRange(); });
  hi.addEventListener('input', () => { if (+hi.value < +lo.value) hi.value = lo.value; drawDiffRange(); });
  drawDiffRange();
  $('#db-filters').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { db.page = 0; renderDb(); }, 150); });
  $('#db-filters').addEventListener('reset', () => setTimeout(drawDiffRange));
  $('#db-more')?.addEventListener('click', e => e.currentTarget.setAttribute('aria-expanded', String($('#db-filters').classList.toggle('open'))));
  $('#db-clear').addEventListener('click', () => {
    $('#db-filters').reset();
    drawDiffRange();
    fillDbSubcats();
    fillDbRounds();
    db.page = 0;
    renderDb();
    $('#db-q').focus();
  });
  $('#db-per').addEventListener('change', e => {
    const per = +e.target.value;
    const firstShown = db.page * db.per; // stay on the page that holds the first question you were looking at
    db.per = per;
    db.page = Math.floor(firstShown / per);
    store.set('pts.dbPerPage', per);
    renderDb();
  });
  // ← / → page through results when you're not typing in a box.
  document.addEventListener('keydown', e => {
    if ($('#view-questions').hidden || $('#dialog').open) return;
    if (e.target.matches('input, textarea, select, [contenteditable]') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); goToPage(db.page - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); goToPage(db.page + 1); }
    else if (e.key === '/') { e.preventDefault(); $('#db-q').focus(); $('#db-q').select(); }
  });
  $('#db-filters').addEventListener('submit', e => e.preventDefault());
}

setupChangelog($('#changelog'));
$('#chat-close').addEventListener('click', () => setChatOpen(false));
helpContents();
startPresence($('#online'));

// How hard terms are said when questions are read aloud (data/pronunciations.csv), if on.
if (CONFIG.respellings) {
  useRespellings(true);
  fetch('data/pronunciations.csv').then(r => (r.ok ? r.text() : '')).then(setPronunciations).catch(() => {});
}

async function load(force = false) {
  const comp = state.comp, c = COMPS[comp];
  if (!state.loaded) $('#q-text').innerHTML = '<p class="empty-state">Loading questions…</p>';
  try {
    let res = !force && state.banks[comp];
    if (!res) {
      // The Department of Energy rounds come along only if this player has them on; otherwise when needed (ensureExtras).
      const files = c.bankFiles || CONFIG.bankFiles, doeFiles = files.filter(isDoeFile), doe = state.settings.filters.doe === true;
      res = await loadQuestions({
        ...CONFIG, bankFiles: [...files.filter(f => doe || !isDoeFile(f)), ...(secretOn() ? c.secretFiles || [] : [])], secretFiles: c.secretFiles,
        sheetCsvUrl: c.useSheet ? CONFIG.sheetCsvUrl : '', sheetId: c.useSheet ? CONFIG.sheetId : '',
      }, { force });
      res.byId = new Map(res.questions.map(q => [q.id, q]));
      // the banks left out of games unless turned on: null = not loaded, 'loading', or how many questions it has
      res.extras = {};
      if (doeFiles.length) res.extras.doe = doe ? res.questions.reduce((n, q) => n + (q.doe ? 1 : 0), 0) : null;
      if (c.practiceFiles?.length) res.extras.practice = null;
      facetsOf(res);
      await breathe();
    }
    state.banks[comp] = res;
    if (comp !== state.comp) return; // switched again while this was loading
    useBank(res, comp);
    useVocabulary(res, c);
    // difficulty slider: this bank's scale, or off (Any) until it has been rated
    if (state.ratings) setDiffScale(res.questions.reduce((m, q) => Math.max(m, q.difficulty || 0), 0));
    else {
      for (const r of [$('#db-diff-lo'), $('#db-diff-hi')]) { r.value = r === $('#db-diff-lo') ? '0' : r.max; r.disabled = true; }
      drawDiffRange();
    }
    state.loaded = true;
    if (res.warning) showBanner(res.warning);
    initDb();
    if (state.mode === 'solo') { stopSolo(); }
    route();
    if (state.mode === 'room' && state.role === 'host') { state.source.setBank(state.questions); reconfigureSource(); }
    if (!res.ratings) rateBank(res, comp);
    ensureExtras();
  } catch (err) {
    console.error(err);
    $('#q-text').innerHTML = `<p class="empty-state">Couldn't load questions: ${escapeHtml(err.message)}. Reload the page to try again.</p>`;
  }
}

// The Department of Energy rounds and the practice question banks: 45% of the questions, and most players have
// them turned off. They're fetched once something needs them: their switch is on (here or in the room you host),
// the Questions page is open, or the Saved or Stats page (or "Only my saved questions") has a question that isn't
// in the rest of the bank.
const EXTRA_NAMES = { doe: 'the DOE rounds', practice: 'the practice banks' };
const extrasName = keys => keys.map(k => EXTRA_NAMES[k]).join(' and ');
const extrasLoading = () => Object.entries(state.banks[state.comp]?.extras || {}).filter(([, n]) => n === 'loading').map(([k]) => k);

function ensureExtras() {
  const res = state.banks[state.comp];
  if (!state.loaded || !res?.extras) return;
  const missing = Object.keys(res.extras).filter(k => res.extras[k] === null);
  if (!missing.length) return;
  const f = lastRoute === 'read' || (lastRoute === 'rooms' && state.live?.role === 'host') ? reader.settings.filters
    : (state.role === 'host' ? state.roomSettings : state.role === 'player' ? null : state.settings)?.filters || {};
  const unknown = ids => { for (const id of ids) if (id && !res.byId.has(id)) return true; return false; };
  const all = lastRoute === 'questions'
    || ((lastRoute === 'saved' || f.savedOnly) && unknown(Bookmarks.ids()))
    || (lastRoute === 'stats' && unknown(Stats.all().filter(r => (r.comp || 'sb') === state.comp).map(r => r.qid)));
  const want = lastRoute === 'list' ? parseList(location.hash.split('?')[1]) : null;
  const keys = missing.filter(k => all || f[k] === true || want?.extras[k] || (want && unknown(want.ids)));
  if (keys.length) addExtras(res, state.comp, keys);
}

async function addExtras(res, comp, keys) {
  const c = COMPS[comp], mark = v => { for (const k of keys) res.extras[k] = v; };
  mark('loading');
  drawDbCount();
  let extra;
  try {
    extra = await loadExtras({ ...CONFIG, doeFiles: keys.includes('doe') ? (c.bankFiles || CONFIG.bankFiles).filter(isDoeFile) : [],
      practiceFiles: keys.includes('practice') ? c.practiceFiles : [] }, { known: res.byId });
  } catch (err) {
    mark(null);   // tried again the next time they're needed
    if (state.comp === comp) { drawDbCount(); updatePoolCount(); reader.refresh(); redrawList(); showBanner(`Couldn't load ${extrasName(keys)} (${err.message || err}). The rest of the questions are fine.`); }
    return;
  }
  if (state.banks[comp] !== res) return;   // reloaded meanwhile
  for (const k of keys) {
    res.extras[k] = extra.reduce((n, q) => n + (q[k] ? 1 : 0), 0);
    res.source += `, ${res.extras[k].toLocaleString()} from ${k === 'doe' ? 'official Department of Energy rounds' : 'practice question banks'}`;
  }
  const isNew = extra.filter(q => !res.byId.has(q.id));   // (the other one may have arrived meanwhile)
  for (const q of isNew) res.byId.set(q.id, q);
  res.questions = [...res.questions, ...isNew];
  res.facets = res.playFacets = null;
  if (res.ratings) res.ratings = applyStored(res.questions, await loadStored()) || res.ratings;
  await breathe();
  facetsOf(res);
  await breathe();
  if (state.comp !== comp || state.banks[comp] !== res) return;
  useBank(res, comp);
  fillDb();
  if (!$('#view-questions').hidden) renderDb();
  if (!$('#view-saved').hidden) drawSaved();
  if (!$('#view-stats').hidden) drawStats();
  reader.refresh();
  redrawList();
  if (!state.source) return;
  // A game under way keeps its place unless its settings can draw on the new questions.
  state.source.setBank(state.questions);
  const s = state.mode === 'solo' ? state.settings : state.roomSettings;
  if (keys.some(k => s.filters[k]) || s.filters.savedOnly) reconfigureSource();
  renderPanel(s);
  updatePoolCount();
}

const facetsOf = res => (res.facets ||= Object.assign(computeFacets(res.questions), extraCounts(res)));
// offers: the switches Settings shows. doe, practice: how many questions they have, 0 until they're loaded.
const extraCounts = ({ extras }) => ({ offers: { doe: 'doe' in extras, practice: 'practice' in extras }, doe: +extras.doe || 0, practice: +extras.practice || 0 });

// What Settings lists: everything but the DOE rounds and practice banks that are off. Worked out once per
// bank and choice, so the same choice gives the same object (onSettingsChange compares them).
function playFacets(f) {
  const res = state.banks[state.comp], all = state.facets;
  const pick = { doe: f.doe === true || !all?.doe, practice: f.practice === true || !all?.practice };
  if (!res || (pick.doe && pick.practice)) return all;
  const key = `${pick.doe}|${pick.practice}`, made = (res.playFacets ||= new Map());
  if (!made.has(key)) made.set(key, Object.assign(computeFacets(res.questions.filter(q => extrasAllowed(q, pick))), { offers: all.offers, doe: all.doe, practice: all.practice }));
  const out = made.get(key);
  if (state.ratings) out.difficulty = state.ratings;
  return out;
}

// Points the page at a loaded bank: the questions, the lookup, the answer checker's words, the lists.
function useBank(res, comp) {
  state.questions = res.questions;
  state.byId = res.byId;
  state.facets = facetsOf(res);
  state.ratings = res.ratings || null;
  if (state.ratings) state.facets.difficulty = state.ratings;
  const missing = Object.keys(res.extras).filter(k => typeof res.extras[k] !== 'number');
  $('#help-source').textContent = `${res.questions.length.toLocaleString()} ${COMPS[comp].name} questions loaded: ${res.source}. Each question shows its packet and round.${
    missing.length ? ` ${extrasName(missing).replace(/^./, c => c.toUpperCase())} load when you open the Questions page or turn them on.` : ''}`;
}

// The answer checker's words: a typo that spells another term isn't forgiven. Built while the browser is idle, or
// when an answer needs it. CONFIG extraWords: words that are only in the banks that load on demand, so a ruling
// doesn't depend on whether they've been loaded.
const extraWords = {};
function useVocabulary(res, c) {
  const qs = res.questions;
  setVocabulary(function* texts() { for (const q of qs) { yield q.answer; if (q.accept) yield q.accept; if (q.choices) yield* q.choices; } });
  whenIdle(more => state.banks[state.comp] === res && !buildVocabulary(more));
  if (!c.extraWords) return;
  extraWords[c.extraWords] ||= fetch(c.extraWords).then(r => (r.ok ? r.text() : '')).then(t => t.split(/\s+/).filter(Boolean)).catch(() => []);
  extraWords[c.extraWords].then(words => { if (state.banks[state.comp] === res) addVocabulary(words); });
}

// Difficulty ratings (js/difficulty.js): stored for each rated question in data/difficulty.csv. Questions
// without one (new imports) show NR (not rated).
let storedRatings = null;
const loadStored = () => (storedRatings ||= fetch('data/difficulty.csv').then(r => (r.ok ? r.text() : '')).then(parseIdNumbers).catch(() => new Map()));

async function rateBank(res, comp) {
  if (res.rating) return;
  res.rating = true;
  const stored = await loadStored();
  await breathe();
  if (state.banks[comp] !== res) return;   // reloaded meanwhile
  const done = applyStored(res.questions, stored);
  if (!done) return;
  res.ratings = done;
  if (state.comp === comp) applyRatings(done);
}

function applyRatings(r) {
  state.ratings = r;
  state.facets.difficulty = r;
  for (const f of state.banks[state.comp]?.playFacets?.values() || []) f.difficulty = r;
  setDiffScale(state.questions.reduce((m, q) => Math.max(m, q.difficulty || 0), 0));
  // Set and round lists (keeping what's picked), then the open pages.
  fillDbSets();
  fillDbRounds();
  for (const slot of $$('.diff-slot[data-set]')) {
    const badge = difficultyBadge(r.sets.get(slot.dataset.set) ?? null, { what: 'set' });
    if (badge) slot.replaceWith(badge);
  }
  if (!$('#view-questions').hidden) renderDb();
  if (!$('#view-saved').hidden) drawSaved();
  if (view.phase === 'revealed' && view.q) view.showDifficulty(view.q);
  reader.refresh();
}

// ── Science Bowl / Ocean Science Bowl switch ────────────────────────────
function renderCompSwitch() {
  const box = $('#comp-switch');
  const keys = Object.keys(COMPS);
  box.hidden = keys.length < 2;
  box.replaceChildren(...keys.map(k => el('button', {
    type: 'button', 'aria-pressed': String(k === state.comp), title: COMPS[k].name,
    onclick: () => switchComp(k),
  }, COMPS[k].short || k.toUpperCase())));
  document.documentElement.dataset.comp = state.comp;
  $('#tagline-comp') && ($('#tagline-comp').textContent = COMPS[state.comp].name);
}

async function switchComp(k) {
  if (k === state.comp || !COMPS[k]) return;
  if (state.mode === 'room' || state.live) { showBanner('Leave the room first to switch between Science Bowl and Ocean Science Bowl.'); return; }
  stopSolo();
  state.comp = k;
  store.set('pts.comp', k);
  // A ?comp= from a shared link would otherwise win again on reload (and in reports).
  const u = new URL(location.href);
  if (u.searchParams.has('comp')) { u.searchParams.delete('comp'); history.replaceState(null, '', u); }
  useCompetition(k);
  state.settings = loadSettings();
  state.loaded = false;
  db.page = 0;
  $('#db-filters').reset();
  renderCompSwitch();
  await load();
  Bookmarks.emit('change', Bookmarks.size);
}

// Changes from the account's other devices (or another tab), already in localStorage: js/sync.js.
// keys: the storage keys that changed; stats: results did.
function onSynced({ keys, stats }) {
  if (keys.includes('lockout.theme')) useTheme();
  if (keys.includes('lockout.name')) { $('#lobby-name').value = store.get('lockout.name', ''); drawLobbyMe(); }
  if (keys.some(k => k.startsWith('pts.settings.v2'))) {
    // the game holds on to this object, so it's changed in place; a round in packet order only
    // starts over if which questions to read changed
    const s = state.settings, next = loadSettings();
    const which = x => JSON.stringify([x.filters, x.typeMode, x.order]);
    const same = which(s) === which(next), all = JSON.stringify(s) === JSON.stringify(next);
    for (const k of Object.keys(s)) if (!(k in next)) delete s[k];
    Object.assign(s, next);
    if (!all && state.mode === 'solo' && state.engine) {
      renderPanel(s);
      ensureExtras();
      if (same) updatePoolCount(); else reconfigureSource();
    }
  }
  if (keys.some(k => k.startsWith('pts.readerSettings.'))) reader.synced();
  if (stats && !$('#view-stats').hidden) drawStats();
}

function boot() {
  $('#site-name').textContent = CONFIG.siteName;
  renderCompSwitch();
  initTheme();
  installDifficultyTips();
  wireLobby();
  wireDb();
  $('#reload-questions').addEventListener('click', async e => {
    e.target.disabled = true;
    await load(true);
    e.target.disabled = false;
  });
  window.addEventListener('hashchange', route);
  window.addEventListener('beforeunload', e => {
    if ((state.role === 'host' && state.engine?.players.size > 1) || state.live?.host?.room.players.size) { e.preventDefault(); e.returnValue = ''; }
  });
  initAccount({ onApplied: onSynced, onChange: onAccountChange });
  route();
  const loaded = load().then(() => Bookmarks.emit('change', Bookmarks.size));
  // Works offline after one visit (sw.js), e.g. as an iPhone home-screen app. Once the questions are in: on a
  // first visit it saves the whole site, which would compete with them for the connection.
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !new URLSearchParams(location.search).has('nosw')) {
    loaded.finally(() => navigator.serviceWorker.register('sw.js').catch(err => console.warn('Offline support unavailable:', err)));
  }
}

boot();
window.ptsUp = true;   // index.html loads everything again when this is missing

// Exposed for debugging in the browser console.
window.lockout = { state, Stats, DEFAULTS, matchesFilters };
