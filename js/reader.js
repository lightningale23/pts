// The Read page: for someone who reads the questions out loud to people in the same room (a practice, a scrimmage).
// The whole question and its answer are up at once; the reader presses who got it, and the page keeps the score, the
// clocks and the place in the packet. What comes next and who got what is ReaderGame (js/reader-game.js); which
// questions, with the same filters as practice, is the settings panel (js/settings.js, its `reader` mode).
import { $, el, store } from './util.js';
import { tokenize, tokensHtml, richText, plainText } from './text.js';
import { play, wakeSound } from './sound.js';
import { Bookmarks } from './bookmarks.js';
import { starButton, visualFigure, reportButton, shareButton, googleButton, packetAnswerHtml, pictureCreditLine } from './game-view.js';
import { SettingsPanel, loadReaderSettings, saveReaderSettings, textSize } from './settings.js';
import { ReaderGame, MAX_SIDES, pickSubject, pickSubcat, subcatsOf, pickedParts } from './reader-game.js';
import { SUBJECT_SHORT, SUBCATEGORY_SHORT } from './questions.js';
import { difficultyBadge, formatDifficulty, roundKey } from './difficulty.js';
import { installGestures } from './gestures.js';
import { openExport } from './export.js';
import { setName, setNodes, sourceNodes, packetsLink } from './sets.js';

const plural = (n, one) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
const roundName = r => (/^\d+$/.test(r) ? `Round ${r}` : r);
const kindName = q => `${q.image ? 'Visual ' : ''}${q.type === 'bonus' ? 'bonus' : 'toss-up'}`.replace(/^./, c => c.toUpperCase());
const MARKS = { right: ['Right', 'right'], neg: ['Neg', 'neg'], wrong: ['Wrong', 'wrong'] };
const ADD = { doe: 'Show the Department of Energy rounds too', practice: 'Show the practice question banks too' };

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
    this.peek = false;      // the answer was asked for (when it's hidden)
    this.picking = true;    // phones: the packet and round choices are open
    $('#rd-clear').addEventListener('click', () => this.newGame());
    $('#rd-download').addEventListener('click', () => this.download());
    document.addEventListener('keydown', e => this.key(e));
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
  save() { if (this.game) store.set(this.gameKey, this.game.toJSON()); }

  // ── Coming and going ─────────────────────────────────────────────────
  // The page opens, or the questions changed (loaded, the other competition, more banks, the ratings).
  refresh() {
    const b = this.bank();
    if (!b) return;
    if (this.comp !== b.comp) {
      this.stopClock();
      this.comp = b.comp;
      this.settings = loadReaderSettings();
      this.game = new ReaderGame(store.get(this.gameKey, null));
      this.picking = !this.game.cur;
    }
    if (this.hidden) return;   // drawn when it's opened
    this.setUp();
    this.drawPanel();
    this.draw();
  }
  leave() { this.stopClock(); this.lock?.release?.().catch(() => {}); this.lock = null; }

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
    const text = g.packet && !g.pick.set ? 'Pick a packet to read.'
      : g.size ? `${plural(g.size, 'question')} ${g.packet ? `in ${this.where()}` : ''} match these settings.`.replace(/ {2,}/g, ' ') : 'No questions match these settings.';
    this.panel.setPoolCount(text + (loading ? ` Loading ${loading}…` : ''));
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
    g.mark(side, m);
    if (JSON.stringify(g.cur?.marks) === had) return;
    if (g.cur.marks[side]) this.stopClock();
    this.save();
    this.drawSides();
    this.drawClocks();
    this.drawControls();
    this.drawHistory();
  }

  // ── Clocks ───────────────────────────────────────────────────────────
  // Toss-up: time to buzz once it's read, and time to answer after a buzz. Bonus: time to answer.
  clocks() {
    const g = this.game, q = g.q(), s = this.settings;
    if (!q || g.done) return [];
    const bonusTime = q.image ? s.visualTime ?? 30 : s.bonusTime;
    if (g.cur.kind === 'bonus') return [{ id: 'main', label: 'To answer', s: bonusTime, key: 'Space' }];
    return [{ id: 'main', label: 'To buzz', s: q.type === 'bonus' ? bonusTime : s.buzzWindow, key: 'Space' },
      { id: 'answer', label: 'To answer', s: q.image ? s.visualAnswerTime ?? 14 : s.answerTime, key: 'T' }];
  }
  toggleClock(id) {
    if (this.clock?.id === id && !this.clock.over) { this.stopClock(); return; }
    const c = this.clocks().find(x => x.id === id);
    if (!c) return;
    this.stopClock();
    wakeSound();
    this.clock = { id, ms: c.s * 1000, end: performance.now() + c.s * 1000, over: false, warned: c.s <= 10 };
    this.clock.timer = setInterval(() => this.tick(), 100);
    this.drawClocks();
  }
  stopClock() {
    if (!this.clock) return;
    clearInterval(this.clock.timer);
    this.clock = null;
    if (this.game) this.drawClocks();
  }
  tick() {
    const c = this.clock, left = c.end - performance.now();
    if (!c.warned && left <= 5000) { c.warned = true; if (this.settings.sound) play('tick'); }   // "5 seconds"
    if (left <= 0) {
      clearInterval(c.timer);
      c.over = true;
      if (this.settings.sound) play('time');
      this.drawClocks();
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
        title: `Time ${c.label.toLowerCase()}: ${c.s} seconds (${c.key}). Press again to stop.`, 'aria-pressed': String(on && !over),
      }, el('span', {}, over ? 'Time!' : c.label), el('b', {}, over ? '' : `${on ? Math.ceil((this.clock.end - performance.now()) / 1000) : c.s} s`), el('kbd', {}, c.key));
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
    if (g.cur) this.stayAwake();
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
      parts.push(el('label', { class: 'field rd-set' }, 'Packet', set), el('label', { class: 'field' }, 'Round', round), this.subjectField());
      if (g.list.length && (g.cur || g.done)) goTo = this.goToList();
    } else {
      parts.push(this.subjectField(), el('p', { class: 'rd-random' }, g.size ? `From ${plural(g.size, 'question')}. ` : 'No questions match your settings. ',
        el('button', { class: 'link-btn', type: 'button', onclick: () => this.openSettings() }, 'Choose packets and more')));
    }
    // phones: once reading, one line with where you are and a way back to the choices
    const only = pickedParts(f).length ? this.subjectText() : '', at = g.packet && (g.q()?.round || g.pick.round);
    const line = el('p', { class: 'rd-line' }, el('b', {}, g.packet ? setNodes(g.pick.set) : 'Random questions'), el('span', {}, [at ? roundName(at) : '', only].filter(Boolean).join(' · ')));
    box.classList.toggle('slim', !this.picking);
    box.replaceChildren(el('div', { class: 'rd-choices' }, parts), line, ...(goTo ? [goTo] : []),
      el('button', { class: 'btn small rd-change', type: 'button', onclick: () => { this.picking = true; this.drawPick(); } }, 'Change'));
  }

  // ── Subjects ─────────────────────────────────────────────────────────
  // "Physics, Biology: Genetics"; the same choice as Settings → Questions → Subjects, next to the packet.
  subjectText() {
    return pickedParts(this.settings.filters).map(([s, subs]) => `${SUBJECT_SHORT[s] || s}${subs.length > 2 ? `: ${subs.length} subcategories` : subs.length ? `: ${subs.map(x => SUBCATEGORY_SHORT[x] || x).join(', ')}` : ''}`).join(', ') || 'All subjects';
  }
  subjectField() {
    const text = this.subjectText();
    return el('div', { class: 'field rd-subjects' }, el('span', { id: 'rd-subjects-l' }, 'Subjects'),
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
      count.textContent = g.size ? `${plural(g.size, 'question')} to read.` : 'No questions match. Pick something else, or All.';
    };
    draw();
    d.replaceChildren(el('h2', {}, 'Subjects to read'), el('p', {}, `${g.packet ? `From ${this.where()}. ` : ''}Pick a subject to see its subcategories.`), list,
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
    return el('label', { class: 'field rd-goto' }, el('span', {}, 'Question'), sel);
  }

  drawQuestion() {
    const g = this.game, q = g.done ? null : g.q(), s = this.settings;
    const text = $('#rd-text');
    text.style.setProperty('--size', textSize() / 100);
    this.stage.dataset.subject = q?.subject || '';
    this.stage.dataset.how = g.pick.how;
    $('#rd-subject').textContent = q ? q.subject : g.done ? 'Finished' : 'Ready';
    $('#rd-kind').textContent = q ? `${kindName(q)}${g.packet && q.num ? ` ${q.num}` : ''}, ${q.format === 'mc' ? 'multiple choice' : 'short answer'}` : '';
    $('#rd-source').replaceChildren(...(q ? [...sourceNodes(q), ...(packetsLink(q.set) ? [' ', packetsLink(q.set)] : [])] : []));
    const avg = q && this.bank().ratings;
    const badge = q && difficultyBadge(q.difficulty, { extra: avg ? [avg.rounds.get(roundKey(q.set, q.round)), avg.sets.get(q.set)].map((d, i) => (d != null ? `${i ? 'Set' : 'Round'}: ${formatDifficulty(d)}.` : '')).filter(Boolean).join(' ') : '' });
    $('#rd-diff').replaceChildren(...(badge ? [badge] : []));
    this.drawStar();
    const note = q && /(?:^|;\s*)reader note:\s*([^;]+)/i.exec(q.notes || '')?.[1];
    $('#rd-note').textContent = note ? `Note for the reader: ${note}` : '';
    $('#rd-note').hidden = !note;
    $('#rd-visual').replaceChildren(...(q?.image ? [visualFigure(q), el('p', { class: 'qnote' }, 'Show everyone the picture. Press it to make it bigger.')] : []));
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
      el('div', { class: 'reveal-actions' }, googleButton(q), shareButton(q), reportButton(q)));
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
      return el('div', {}, p(`That's the end of ${this.where()}.`),
        up ? el('p', {}, el('button', { class: 'btn primary', type: 'button', onclick: () => { this.choose({ round: up }); this.next(); } }, `Read ${roundName(up)}`)) : null);
    }
    if (g.cur) return p(b.loading ? `Loading ${b.loading}…` : "The question you were on isn't loaded. Press Next to go on.");
    if (g.packet && !g.pick.set) return el('div', {}, p('Read questions out loud to people in the room with you. You see the whole question and its answer, press who got it, and the score is kept here.'), p('Pick a packet above, or switch to Random.'));
    if (!g.size && g.packet && g.full && !b.loading) {
      const only = pickedParts(this.settings.filters).length && g.matching(g.pick).length;
      return el('div', {}, p(only ? `${this.where()} has nothing in ${this.subjectText()}.` : `Your settings leave out all of ${this.where()}. `),
        el('p', {}, el('button', { class: 'btn', type: 'button', onclick: () => this.wholePacket() }, 'Read all of it')));
    }
    if (!g.size) return p(b.loading ? `Loading ${b.loading}…` : 'No questions match these settings. Drop some of the filters listed at the bottom of the settings.');
    const left = g.full - g.list.length;
    return el('div', {},
      p(g.packet ? `${this.where()}: ${plural(g.list.length, 'question')}${pickedParts(this.settings.filters).length ? ` (${this.subjectText()})` : ''}.` : `Random questions, from ${plural(g.size, 'question')}.`),
      g.packet && left > 0 ? p(`The subjects and settings you picked leave out ${plural(left, 'question')} of it. `, el('button', { class: 'link-btn', type: 'button', onclick: () => this.wholePacket() }, 'Read all of it')) : null,
      p(el('span', { class: 'keys-only' }, 'Press ', el('kbd', {}, 'N'), ' or '), el('span', { class: 'touch-only' }, 'Tap '), el('b', {}, 'Start'), ' for the first question.'));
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

  drawControls() {
    const g = this.game, q = g.q();
    const on = !!q && !g.done;
    const earned = on && g.wantsBonus(), could = on && !earned && g.canBonus();
    const btn = (label, key, fn, attrs = {}) => el('button', { class: 'btn', type: 'button', onclick: fn, ...attrs }, label, key ? [' ', el('kbd', {}, key)] : null);
    const second = earned ? btn('Skip bonus', 'S', () => this.next('skip')) : could ? btn('Read its bonus', '', () => this.next('bonus'), { title: 'Nobody got the toss-up: read its bonus anyway' }) : null;
    $('#rd-controls').replaceChildren(...[
      btn('Back', '←', () => this.back(), { disabled: !g.canBack }),
      btn(!g.cur ? 'Start' : earned ? 'Bonus' : 'Next', 'N', () => this.next(), { class: 'btn primary', disabled: g.done || !g.size }),
      second].filter(Boolean));
  }

  drawSides() {
    const g = this.game, s = this.settings, box = $('#rd-sides'), status = $('#rd-status');
    const on = s.keepScore !== false;
    box.hidden = !on;
    status.textContent = '';
    if (!on) return;
    const e = g.done ? null : g.cur, can = e ? g.eligible(e) : [];
    if (e?.kind === 'bonus') {
      const w = g.winner(g.byKey.get(e.of));
      status.textContent = w != null ? `Bonus for ${g.sides.find(x => x.id === w).name}.` : e.of ? 'Nobody earned this bonus: anyone can answer.' : 'This bonus is read without its toss-up: anyone can answer.';
    }
    const kinds = e?.kind === 'bonus' ? ['right', 'wrong'] : ['right', 'neg', 'wrong'];
    box.dataset.n = g.sides.length;
    box.replaceChildren(...g.sides.map((side, i) => {
      const mine = e?.marks[side.id]?.m;
      const pts = { right: e?.kind === 'bonus' ? s.bonusPts : s.tossupPts, neg: s.interruptPenalty };
      const tip = { right: `Right: +${pts.right}${i < 9 ? ` (${i + 1})` : ''}`, wrong: 'Wrong, no points',
        neg: `Neg, wrong before the question was finished: ${s.negToOther && g.sides.length === 2 ? `+${pts.neg} to the other team` : `−${pts.neg}`}${i < 9 ? ` (Shift+${i + 1})` : ''}` };
      return el('div', { class: `rd-side${e && !can.includes(side.id) ? ' off' : ''}`, role: 'group', 'aria-label': side.name },
        el('button', { class: 'rd-name', type: 'button', title: 'Names, scores, more teams', onclick: () => this.teams() },
          el('span', {}, side.name), el('b', {}, String(g.score(side.id)).replace('-', '−'))),
        el('div', { class: 'rd-marks' }, kinds.map(m => el('button', {
          class: `btn small rd-mark ${m}`, type: 'button', title: tip[m], 'aria-pressed': String(mine === m), disabled: !can.includes(side.id),
          onclick: () => this.mark(side.id, m),
        }, MARKS[m][0]))));
    }));
  }

  drawHistory() {
    const g = this.game, list = $('#rd-history');
    const read = g.played.filter(e => g.q(e));
    $('#rd-clear').disabled = $('#rd-download').disabled = !read.length;
    list.replaceChildren(...read.slice(-80).reverse().map(e => {
      const q = g.q(e);
      const marks = g.sides.filter(s => e.marks[s.id]);
      const best = marks.some(s => e.marks[s.id].m === 'right') ? 'correct' : marks.some(s => e.marks[s.id].m === 'neg') ? 'neg' : marks.length ? 'incorrect' : '';
      return el('li', {}, el('button', { class: 'rd-past', type: 'button', title: 'Back to this question', onclick: () => { this.jump(e); if (document.body.dataset.sheet) $('#sheet-close').click(); } },
        el('span', { class: `res ${best}` }),
        el('span', { class: 'sum' }, el('b', {}, `${q.subject}${q.type === 'bonus' ? ' bonus' : ''}`), plainText(q.question).slice(0, 140)),
        el('span', { class: 'pts' }, marks.map(s => `${s.name} ${MARKS[e.marks[s.id].m][1]}`).join(', '))));
    }));
  }

  // ── Teams, scores, sessions ──────────────────────────────────────────
  teams() {
    const g = this.game, d = $('#dialog');
    const done = () => { this.save(); this.drawSides(); this.drawControls(); this.drawHistory(); };
    const rows = el('div', { class: 'rd-teams' });
    const draw = () => rows.replaceChildren(...g.sides.map(s => el('div', { class: 'rd-team' },
      el('input', { value: s.name, maxlength: 24, 'aria-label': 'Name', autocomplete: 'off', spellcheck: 'false', oninput: e => { s.name = e.target.value.trim() || `Team ${s.id}`; done(); } }),
      el('input', { type: 'number', value: g.score(s.id), 'aria-label': `${s.name}'s score`, title: 'Change the score by hand', onchange: e => { g.setScore(s.id, Math.round(+e.target.value)); e.target.value = g.score(s.id); done(); } }),
      el('button', { class: 'btn small', type: 'button', 'aria-label': `Remove ${s.name}`, title: 'Remove', disabled: g.sides.length < 2, onclick: () => { g.removeSide(s.id); draw(); done(); } }, '✕'))),
      ...(g.sides.length < MAX_SIDES ? [el('button', { class: 'link-btn', type: 'button', onclick: () => { g.addSide(); draw(); done(); rows.querySelector('.rd-team:last-of-type input').select(); } }, 'Add a team or player')] : []));
    draw();
    d.replaceChildren(el('h2', {}, 'Teams and scores'), el('p', {}, 'Rename them, fix a score, or add more: a name can be a team or one person.'), rows,
      el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', onclick: () => { d.close(); this.newGame(); } }, 'New game'),
        el('button', { class: 'btn primary', type: 'button', onclick: () => d.close() }, 'Done')));
    d.showModal();
  }

  newGame() {
    const d = $('#dialog');
    d.replaceChildren(el('h2', {}, 'Start a new game?'), el('p', {}, 'Every score goes back to 0 and the list of questions read is cleared. Team names stay.'),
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
    const k = e.key.toLowerCase(), digit = /^Digit([1-9])$/.exec(e.code || '')?.[1];
    const g = this.game;
    if (digit && this.settings.keepScore !== false) { const s = g.sides[digit - 1]; if (s && g.cur) this.mark(s.id, e.shiftKey && g.cur.kind !== 'bonus' ? 'neg' : 'right'); }
    else if (k === ' ') this.toggleClock('main');
    else if (k === 't') this.toggleClock(this.clocks().at(-1)?.id);
    else if (k === 'n' || k === 'arrowright') this.next();
    else if (k === 'arrowleft') this.back();
    else if (k === 's') this.next('skip');
    else if (k === 'a') { if (this.settings.showAnswer === false && g.cur) { this.peek = !this.peek; this.drawQuestion(); } }
    else if (k === 'b') { const q = g.q(); if (q && !g.done) Bookmarks.toggle(q.id, q); }
    else return;
    e.preventDefault();
  }

  // The screen stays on while a question is being read (phones dim after half a minute).
  async stayAwake() {
    if (this.hidden || !this.game?.cur || (this.lock && !this.lock.released) || !navigator.wakeLock) return;
    try { this.lock = await navigator.wakeLock.request('screen'); if (this.hidden) this.leave(); } catch { /* low battery, or not allowed */ }
  }
}
