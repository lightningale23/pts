import { el, store, grabSlider, NO_AUTOCORRECT } from './util.js';
import { SUBJECT_SHORT, SUBCATEGORY_SHORT, subcatKey, currentSubcats, SUBCATS_V, packetMode, roundPickKey } from './questions.js';
import { ttsSupported, englishVoices, speechRate } from './speech.js';
import { CONFIG } from './config.js';
import { difficultyBadge } from './difficulty.js';
import { setName, setNodes, setMatches, packetsLink } from './sets.js';
import { gesturesOn, setGesturesOn } from './gestures.js';

const KEY = 'pts.settings.v2';

export const DEFAULTS = {
  wpm: 260,
  instant: false,
  typeMode: 'mixed',       // mixed | tb | tossup | bonus | visual (visual bonuses only)
  order: 'random',         // random | packet
  // Packets: setMode all | only (f.sets) | except (f.notSets); unset = 'only' when sets lists any (packetMode).
  // rounds: specific rounds, "Set|Round" keys (packetAllowed in questions.js).
  filters: { subjects: [], subcats: [], subcatsV: SUBCATS_V, formats: [], sets: [], notSets: [], rounds: [], stages: [], level: '', yearMin: '', yearMax: '', missedOnly: false, unseenOnly: false, savedOnly: false,
    visuals: true,           // visual bonuses: questions with a picture (data/visual-bonuses.csv)
    doe: false,              // Department of Energy rounds (data/doe-questions.csv): only on the Questions page unless on
    practice: false },       // the big practice question banks (CONFIG practiceFiles): only on the Questions page unless on
  buzzWindow: 5,
  answerTime: 7,
  bonusTime: 20,
  visualTime: 30,          // seconds for a visual bonus (one with a picture)
  visualAnswerTime: 14,    // seconds to answer after buzzing on a visual bonus (mixed mode)
  tossupPts: 4,
  bonusPts: 10,
  interruptPenalty: 4,
  autoNext: 0,
  teams: false,
  sound: true,
  announce: true,
  readAloud: false,
  voiceURI: '',
  voiceRate: 1.2,          // read-aloud voice speed (1 = the voice's normal pace)
};

// Each competition (Science Bowl, Ocean Science Bowl) keeps its own settings: its subjects,
// sets and scoring differ. Science Bowl keeps the original storage keys.
let COMP = 'sb';
export function useCompetition(c) { COMP = c || 'sb'; }
const keyFor = base => (COMP === 'sb' ? base : `${base}.${COMP}`);
// Things about you rather than the game carry over the first time you open another competition.
const PERSONAL = ['wpm', 'instant', 'sound', 'announce', 'readAloud', 'voiceURI', 'voiceRate', 'autoNext'];

// Touch shortcuts on the question (js/gestures.js): a setting of this device, not of the game, so it isn't in
// DEFAULTS; shown only on touch screens.
function gestureCheck(what = 'Double tap the question for the next one, swipe left to skip, swipe right to give up, tap with two fingers to pause.') {
  if (typeof matchMedia !== 'function' || !matchMedia('(any-pointer: coarse)').matches) return '';
  return el('div', { class: 'row' },
    el('label', { class: 'check', title: what },
      el('input', { type: 'checkbox', checked: gesturesOn(), onchange: e => setGesturesOn(e.target.checked) }),
      el('span', {}, 'Touch shortcuts (double tap, swipes)')));
}

export function compDefaults(comp = COMP) {
  return { ...DEFAULTS, ...(CONFIG.competitions?.[comp]?.defaults || {}) };
}

// Typewriter (on-screen) reading speed range, words per minute.
export const WPM_MIN = 250, WPM_MAX = 1000;
export const clampWpm = w => Math.max(WPM_MIN, Math.min(WPM_MAX, Math.round(+w) || 260));

// Questions left out of games unless their switch is on: filter → how their packets' names start
// (also the start of their "Set|Round" keys).
export const EXTRA_SETS = { doe: 'DOE ', practice: 'Practice: ' };

export function fill(saved, D) {
  const s = { ...D, ...saved, filters: { ...D.filters, ...(saved.filters || {}) } };
  s.wpm = clampWpm(s.wpm);
  if (s.typeMode === 'all') s.typeMode = 'mixed';
  // Saved before these had their own switch, with one of their packets picked by name: that was asking for them.
  const f = s.filters, was = saved.filters || {};
  f.subcats = currentSubcats(f.subcats, was.subcatsV);
  f.subcatsV = SUBCATS_V;
  for (const [key, start] of Object.entries(EXTRA_SETS)) {
    const theirs = x => String(x).startsWith(start);
    if (was[key] === undefined && ((packetMode(f) === 'only' && f.sets.some(theirs)) || f.rounds.some(theirs))) f[key] = true;
  }
  return s;
}

export function loadSettings() {
  const D = compDefaults();
  let saved = store.get(keyFor(KEY), null);
  if (!saved && COMP !== 'sb') {
    const sb = store.get(KEY, {}) || {};
    saved = Object.fromEntries(PERSONAL.filter(k => k in sb).map(k => [k, sb[k]]));
  }
  return fill(saved || {}, D);
}
export function saveSettings(s) { store.set(keyFor(KEY), s); }

// Room settings are kept apart from solo practice, so the next room you host starts
// with the rules, filters and timers you used last time. Returns null before your first room.
const ROOM_KEY = 'pts.roomSettings.v1';
export function loadRoomSettings() {
  const saved = store.get(keyFor(ROOM_KEY), null);
  if (!saved || typeof saved !== 'object') return null;
  return fill(saved, compDefaults());
}
export function saveRoomSettings(s) { store.set(keyFor(ROOM_KEY), s); }

// The Read page (js/reader.js) has its own settings too: what to read, and how the page looks to the person reading.
const READER_KEY = 'pts.readerSettings.v1';
// liveAnswer: seconds to answer after a buzz in a live room (said out loud, so less than answerTime, for typing).
// autoClock: that clock starts by itself on a buzz.
export const readerDefaults = () => ({ ...compDefaults(), typeMode: 'tb', showAnswer: true, keepScore: true, negToOther: false, liveAnswer: 2, autoClock: false });
export function loadReaderSettings() {
  const D = readerDefaults();
  const saved = store.get(keyFor(READER_KEY), null);
  return fill(saved && typeof saved === 'object' ? saved : {}, D);
}
export function saveReaderSettings(s) { store.set(keyFor(READER_KEY), s); }

// How big the Read page's question is, in percent: this device's own (a phone and a laptop want different ones).
const TEXT_KEY = 'pts.readerText.v1';
export const TEXT_MIN = 80, TEXT_MAX = 220;
export const textSize = () => Math.max(TEXT_MIN, Math.min(TEXT_MAX, +store.get(TEXT_KEY, 100) || 100));
export const setTextSize = n => store.set(TEXT_KEY, Math.max(TEXT_MIN, Math.min(TEXT_MAX, n)));

const STAGE_HELP = {
  rr: 'Round robin (also prelims and seeding rounds)',
  early: 'First third of the elimination rounds',
  mid: 'Middle third of the elimination rounds',
  late: 'Last third of the elimination rounds, plus finals',
  other: 'Replacement and supplemental packets',
};

const TYPE_MODES = [
  ['mixed', 'Mixed', 'Toss-ups and bonuses shuffled together; buzz on every one.'],
  ['tb', 'Toss-ups, then bonuses', 'Like a real round: get a toss-up right to earn its bonus.'],
  ['tossup', 'Toss-ups only', 'Just toss-ups.'],
  ['bonus', 'Bonuses only', 'Just bonuses.'],
  ['visual', 'Visual bonuses only', 'Just the bonuses that come with a picture.'],
];

// The same, for someone reading to others.
const READER_TYPES = {
  mixed: 'Everyone can answer every question.',
  tb: 'Like a real round.',
  tossup: '',
  bonus: 'Bonuses anyone can answer, for toss-up points.',
  visual: 'Bonuses with a picture, as boss-ups.',
};
const READER_TYPE_NAMES = { bonus: 'Boss-ups only' };

// The panel's tabs. Settings → Reading / Questions / Packets / Scoring.
const TABS = [
  ['reading', 'Reading'],
  ['questions', 'Questions'],
  ['packets', 'Packets'],
  ['scoring', 'Scoring'],
];
const TAB_KEY = 'pts.settingsTab.v1';

// Timing and scoring numbers (Scoring tab), reset together by "Back to the defaults".
const RULE_KEYS = ['buzzWindow', 'answerTime', 'bonusTime', 'visualTime', 'visualAnswerTime', 'tossupPts', 'bonusPts', 'interruptPenalty', 'autoNext'];

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Voice speed for read-aloud (listen) mode, 0.5x to 2x.
function rateSlider(current, onPick) {
  const r = speechRate(current);
  const val = el('span', { class: 'val' }, `${r.toFixed(1)}×`);
  return el('div', { class: 'voice-rate-row' },
    el('p', { class: 'field-title' }, el('label', { for: 'set-voice-rate' }, 'Voice speed'), val),
    slider(el('input', {
      id: 'set-voice-rate', type: 'range', min: 0.5, max: 2, step: 0.1, value: r,
      oninput: e => { val.textContent = `${(+e.target.value).toFixed(1)}×`; },
      onchange: e => onPick(+e.target.value),
    })));
}

// A range input in a box that takes the pointer anywhere along it (grabSlider in util.js).
function slider(input) {
  const box = el('div', { class: 'slider' }, input);
  grabSlider(box, [input]);
  return box;
}

// Dropdown of the device's English voices; fills in when the browser finishes loading them.
function voicePicker(current, onPick) {
  const sel = el('select', { id: 'set-voice', onchange: e => onPick(e.target.value) });
  const fill = () => {
    const voices = englishVoices();
    sel.replaceChildren(el('option', { value: '' }, 'Default voice'),
      ...voices.map(v => el('option', { value: v.voiceURI, selected: v.voiceURI === current }, `${v.name} (${v.lang})`)));
  };
  fill();
  if (ttsSupported) window.speechSynthesis.addEventListener?.('voiceschanged', fill, { once: true });
  return sel;
}

// Buttons side by side, one of them on (radio inputs, so arrow keys move between them).
let segId = 0;
function segmented(label, options, current, onPick, { disabled = false } = {}) {
  const name = `seg-${++segId}`;
  return el('div', { class: 'seg', role: 'radiogroup', 'aria-label': label },
    options.map(([value, text, title]) => el('label', { title },
      el('input', { type: 'radio', name, value, checked: value === current, disabled, onchange: () => onPick(value) }),
      el('span', {}, text))));
}

// Renders the settings panel. Calls onChange(settings, what) whenever something changes.
// Four tabs, each short enough to see at once; the footer says what the choices leave
// (the active filters, each with ✕ to drop it) and how many questions match.
export class SettingsPanel {
  // reader: the Read page's settings, where a person reads. Its inputs need IDs of their own (idp), since the
  // practice panel is on the page too.
  constructor(root, { onChange, reader = false }) {
    this.root = root;
    this.reader = reader;
    this.idp = reader ? 'rset' : 'set';
    this.onChange = onChange;
    this.readOnly = false;
    this.roomMode = false;
    this.liveRoom = false;    // reader: hosting a live room (js/live.js)
    this.onePacket = false;   // reader: one packet is being read, so which packets to draw from isn't a choice
    this.tab = store.get(TAB_KEY, 'reading');
    if (!TABS.some(([k]) => k === this.tab)) this.tab = 'reading';
    this.poolText = '';
  }

  render(settings, facets) {
    this.s = settings;
    const s = settings;
    const P = this.idp;
    const tabs = TABS.filter(([k]) => k !== 'packets' || !this.onePacket);
    const f = s.filters;
    f.subcats ||= [];
    f.stages ||= [];
    f.rounds ||= [];
    f.notSets ||= [];
    const change = (what = 'filters') => { this.onChange(s, what); drawFoot(); };
    // Redraws everything (after a ✕ or a reset), keeping the open tab.
    const redraw = what => { this.render(s, facets); this.onChange(s, what); };

    const num = (key, label, min, max, unit, help) => el('div', { class: 'row num-row' },
      el('label', { for: `${P}-${key}`, title: help }, label),
      el('span', { class: 'num-box' },
        el('input', {
          id: `${P}-${key}`, type: 'number', inputmode: 'numeric', min, max, value: s[key],
          onchange: e => { const v = Math.max(min, Math.min(max, +e.target.value || 0)); e.target.value = v; s[key] = v; drawRulesNote(); change('rules'); },
        }),
        el('span', { class: 'unit' }, unit)));
    const check = (label, get, set, what = 'filters', help) => el('div', { class: 'row' },
      el('label', { class: 'check', title: help },
        el('input', { type: 'checkbox', checked: get(), onchange: e => { set(e.target.checked); change(what); } }), el('span', {}, label)));
    const group = (title, ...children) => el('div', { class: 'group' },
      title ? el('p', { class: 'group-title' }, title) : null, ...children);
    const hint = text => el('p', { class: 'hint' }, text);

    // A row of chips where nothing picked means all: an "All" chip comes first and is lit
    // when none are picked; tapping it clears the picks.
    const pickChips = ({ label, items, get, set, after }) => {
      const allIn = el('input', { type: 'checkbox' });
      const inputs = new Map();
      const sync = () => { const v = get(); allIn.checked = !v.length; for (const [k, i] of inputs) i.checked = v.includes(k); };
      const changed = () => { sync(); after?.(); change(); };
      allIn.addEventListener('change', () => { set([]); changed(); });
      const box = el('div', { class: 'chips', role: 'group', 'aria-label': label },
        el('label', { class: 'chip plain all-chip' }, allIn, 'All'),
        items.map(it => {
          const input = el('input', {
            type: 'checkbox',
            onchange: e => { const v = get(); set(e.target.checked ? [...v, it.key] : v.filter(x => x !== it.key)); changed(); },
          });
          inputs.set(it.key, input);
          return el('label', { class: it.subject ? 'chip' : 'chip plain', title: it.title, dataset: it.subject ? { subject: it.subject } : null },
            input, it.subject ? el('span', { class: 'dot' }) : null, it.text, it.n != null ? el('span', { class: 'n' }, it.n) : null);
        }));
      sync();
      return box;
    };

    // ── Reading: how the question reaches you ─────────────────────────────
    const wpmVal = el('span', { class: 'val' }, s.instant ? 'instant' : `${s.wpm} wpm`);
    const onScreen = el('div', { class: 'sub', hidden: !!s.readAloud && ttsSupported },
      el('p', { class: 'field-title' }, el('label', { for: 'set-wpm' }, 'Reading speed'), wpmVal),
      slider(el('input', {
        id: 'set-wpm', type: 'range', min: WPM_MIN, max: WPM_MAX, step: 10, value: s.wpm, disabled: s.instant,
        oninput: e => { s.wpm = +e.target.value; wpmVal.textContent = `${s.wpm} wpm`; },
        onchange: () => change('speed'),
      })),
      el('div', { class: 'scale', 'aria-hidden': 'true' }, el('span', {}, 'slower'), el('span', {}, 'faster')),
      check('Show the whole question at once', () => s.instant, v => {
        s.instant = v; wpmVal.textContent = v ? 'instant' : `${s.wpm} wpm`;
        this.root.querySelector('#set-wpm').disabled = v;
      }, 'speed'));
    const aloud = el('div', { class: 'sub', hidden: !s.readAloud || !ttsSupported },
      hint(this.roomMode
        ? 'Everyone in the room hears this voice at this speed. The text shows after the answer.'
        : 'You hear the question; the text shows after the answer.'),
      el('p', { class: 'field-title' }, el('label', { for: 'set-voice' }, 'Voice')),
      voicePicker(s.voiceURI, v => { s.voiceURI = v; change('personal'); }),
      rateSlider(s.voiceRate, v => { s.voiceRate = v; change('personal'); }));
    const sizeVal = el('span', { class: 'val' }, `${textSize()}%`);
    const reading = this.reader ? el('div', {},
      group('What you see',
        el('p', { class: 'field-title' }, el('label', { for: `${P}-size` }, 'Text size'), sizeVal),
        slider(el('input', {
          id: `${P}-size`, type: 'range', min: TEXT_MIN, max: TEXT_MAX, step: 10, value: textSize(),
          oninput: e => { setTextSize(+e.target.value); sizeVal.textContent = `${textSize()}%`; this.onChange(s, 'view'); },
        })),
        check('Show the answer with the question', () => s.showAnswer !== false, v => { s.showAnswer = v; }, 'view',
          'Off: the answer stays hidden until you press Show answer, so you can play along.')),
      group(null,
        this.liveRoom ? null : check('Keep score', () => s.keepScore !== false, v => { s.keepScore = v; }, 'view',
          'Buttons for who got it, and the score. Off: just the questions, and every toss-up is followed by its bonus.'),
        check('Sound when time is up', () => s.sound, v => { s.sound = v; }, 'view'),
        gestureCheck('Double tap the question or swipe left for the next one, swipe right to go back.'))) : el('div', {},
      group('How questions are read',
        ttsSupported
          ? segmented('How questions are read', [['screen', 'On screen'], ['aloud', 'Read aloud']], s.readAloud ? 'aloud' : 'screen', v => {
              s.readAloud = v === 'aloud';
              aloud.hidden = !s.readAloud;
              onScreen.hidden = s.readAloud;
              change('speech');
            })
          : hint("This browser can't read aloud. Try Chrome, Edge or Safari."),
        onScreen, aloud),
      group(null,
        check('Read the subject and type first', () => s.announce !== false, v => { s.announce = v; }, 'speed',
          'Starts each question with its lead-in, like "Physics, Toss-up, Short answer".'),
        check('Sound effects', () => s.sound, v => { s.sound = v; }, 'personal'),
        gestureCheck()));

    // ── Questions: which questions ────────────────────────────────────────
    const typeHint = hint('');
    const drawTypeHint = () => { typeHint.textContent = (this.reader ? READER_TYPES[s.typeMode] : TYPE_MODES.find(([v]) => v === s.typeMode)?.[2]) || ''; };
    drawTypeHint();
    const typeLocked = this.roomMode && s.teams;
    // chips of which one is on (radio inputs, so arrow keys move between them)
    const radioChips = (label, name, options, current, onPick, disabled) => el('div', { class: 'chips', role: 'radiogroup', 'aria-label': label },
      options.map(([v, text]) => el('label', { class: 'chip plain' },
        el('input', { type: 'radio', name, value: v, checked: current === v, disabled, onchange: () => onPick(v) }),
        text)));
    const typeChips = radioChips('Question types', `${P}-type`,
      TYPE_MODES.filter(([v]) => v !== 'visual' || facets.visuals || s.typeMode === 'visual').map(([v, text]) => [v, (this.reader && READER_TYPE_NAMES[v]) || text]), s.typeMode,
      v => { s.typeMode = v; drawTypeHint(); change(); }, typeLocked);

    // Subcategories (Genetics, Optics...): grouped by subject. With subjects ticked, only
    // those subjects' groups show (plus any subject that already has subcategories picked).
    const subcatGroups = el('div', { class: 'subcat-groups' });
    const subcatTitle = el('span', {});
    const subcatLabel = () => `Subcategories${f.subcats.length ? ` (${f.subcats.length} picked)` : ''}`;
    const drawSubcats = () => {
      subcatTitle.textContent = subcatLabel();
      const pickedSubj = new Set(f.subcats.map(k => k.slice(0, k.indexOf('|'))));
      const show = (facets.subcats || []).filter(([subject]) =>
        !f.subjects.length || f.subjects.includes(subject) || pickedSubj.has(subject));
      subcatGroups.replaceChildren(...show.map(([subject, list]) => el('div', { class: 'subcat-group' },
        el('p', { class: 'subcat-subject', dataset: { subject } }, subject),
        el('div', { class: 'chips', role: 'group', 'aria-label': `${subject} subcategories` },
          list.map(([name, n]) => {
            const key = subcatKey(subject, name);
            return el('label', { class: 'chip small', dataset: { subject }, title: name },
              el('input', {
                type: 'checkbox', checked: f.subcats.includes(key),
                onchange: e => {
                  f.subcats = e.target.checked ? [...f.subcats, key] : f.subcats.filter(x => x !== key);
                  subcatTitle.textContent = subcatLabel();
                  change();
                },
              }),
              SUBCATEGORY_SHORT[name] || name, el('span', { class: 'n' }, n));
          })))));
    };
    drawSubcats();
    const subcats = facets.subcats?.length ? el('details', { class: 'more', open: f.subcats.length > 0 },
      el('summary', {}, subcatTitle),
      el('div', { class: 'more-body' },
        hint('Pick parts of a subject to practice only those. Other subjects you pick stay whole.'),
        subcatGroups,
        el('button', { class: 'link-btn', type: 'button', onclick: () => { f.subcats = []; drawSubcats(); change(); } }, 'Clear subcategories'))) : null;

    // Turning the DOE rounds or practice banks off also drops them from the picked packets and rounds.
    const setExtra = (key, v) => {
      f[key] = v;
      if (!v) for (const k of ['sets', 'notSets', 'rounds']) f[k] = f[k].filter(x => !String(x).startsWith(EXTRA_SETS[key]));
    };
    const questions = el('div', {},
      group('Subjects',
        pickChips({
          label: 'Subjects',
          items: facets.subjects.map(([name, n]) => ({ key: name, text: SUBJECT_SHORT[name] || name, n, subject: name, title: name })),
          get: () => f.subjects, set: v => { f.subjects = v; }, after: drawSubcats,
        }),
        subcats),
      group('Type', typeChips, typeHint,
        typeLocked ? hint('Team games always use mixed mode.') : null),
      group('Format',
        pickChips({ label: 'Format', items: [{ key: 'sa', text: 'Short answer' }, { key: 'mc', text: 'Multiple choice' }],
          get: () => f.formats, set: v => { f.formats = v; } })),
      facets.levels.length > 1 ? group('Level',
        radioChips('Level', `${P}-level`, [['', 'All'], ['HS', 'High school'], ['MS', 'Middle school']], f.level || '', v => { f.level = v; change(); })) : null,
      group(null,
        facets.visuals ? check(`Visual bonuses (${facets.visuals.toLocaleString()}, with a picture)`, () => f.visuals !== false, v => { f.visuals = v; }, 'filters',
          'Bonuses that come with a picture (a diagram, graph, photo...), shown while the question is read, like the handout in a real round.') : null,
        facets.offers?.doe ? check(`Department of Energy questions${facets.doe ? ` (${facets.doe.toLocaleString()})` : ''}`, () => f.doe === true, v => setExtra('doe', v), 'filters',
          'Official sample sets and old regional rounds. Off: they are only on the Questions page.') : null,
        facets.offers?.practice ? check(`Practice question banks${facets.practice ? ` (${facets.practice.toLocaleString()})` : ''}`, () => f.practice === true, v => setExtra('practice', v), 'filters',
          'Big collections of practice questions, not from tournaments. Off: they are only on the Questions page.') : null,
        this.roomMode || this.reader ? null : check('Only questions I missed', () => f.missedOnly, v => { f.missedOnly = v; }),
        this.roomMode ? null : check(this.reader ? "Skip questions I've already read or heard" : "Skip questions I've already heard", () => f.unseenOnly, v => { f.unseenOnly = v; }),
        this.roomMode ? null : check('Only my saved questions', () => f.savedOnly, v => { f.savedOnly = v; if (v) f.missedOnly = false; })));

    // ── Packets: which sets and rounds, and in what order ────────────────
    const stageLabel = new Map((facets.stages || []).map(([key, label]) => [key, label]));
    const stageChips = facets.stages?.length > 1 ? pickChips({
      label: 'Stages',
      items: facets.stages.map(([key, label, n]) => ({ key, text: label, n, title: STAGE_HELP[key] })),
      get: () => f.stages, set: v => { f.stages = v; },
    }) : null;

    // Specific rounds (Round 3, RR2, DE5...): grouped by packet, like subcategories under Subjects. The groups
    // are the packets the Packets choice reads (plus any with rounds picked); each opens to its rounds.
    const roundTitle = el('span', {});
    const roundLabel = () => `Specific rounds${f.rounds.length ? ` (${f.rounds.length} picked)` : ''}`;
    const roundGroups = el('div', { class: 'round-groups' });
    let roundNeedle = '';
    const roundGroup = (set, open) => {
      const list = facets.rounds.get(set) || [];
      const count = el('span', { class: 'n' });
      const drawCount = () => {
        const k = f.rounds.filter(x => x.startsWith(`${set}|`)).length;
        count.textContent = k ? ` · ${k} picked` : ` · ${plural(list.length, 'round')}`;
      };
      drawCount();
      const chips = el('div', { class: 'chips', role: 'group', 'aria-label': `${setName(set)} rounds` });
      const fill = () => {
        if (chips.childElementCount) return;
        chips.replaceChildren(...list.map(([round, n]) => {
          const key = roundPickKey(set, round);
          return el('label', { class: 'chip small plain' },
            el('input', {
              type: 'checkbox', checked: f.rounds.includes(key),
              onchange: e => {
                f.rounds = e.target.checked ? [...f.rounds, key] : f.rounds.filter(x => x !== key);
                drawCount();
                roundTitle.textContent = roundLabel();
                change();
              },
            }),
            /^\d+$/.test(round) ? `Round ${round}` : round, el('span', { class: 'n' }, n));
        }));
      };
      if (open) fill();
      return el('details', { class: 'round-set', open, ontoggle: e => { if (e.target.open) fill(); } },
        el('summary', {}, setNodes(set), count), chips);
    };
    const drawRounds = () => {
      roundTitle.textContent = roundLabel();
      if (!facets.rounds) return;
      const picked = new Set(f.rounds.map(k => k.slice(0, k.indexOf('|'))));
      const mode = packetMode(f);
      const only = mode === 'only' && f.sets.length ? new Set(f.sets) : null;
      const except = mode === 'except' ? new Set(f.notSets) : null;
      const names = facets.sets.map(([name]) => name).filter(name => facets.rounds.has(name) &&
        (picked.has(name) || ((!only || only.has(name)) && !except?.has(name))) &&
        setMatches(name, roundNeedle));
      const openAll = names.length <= 3;
      roundGroups.replaceChildren(...names.map(name => roundGroup(name, openAll || picked.has(name))));
      if (!names.length) roundGroups.append(hint('No packets match.'));
    };
    drawRounds();
    const rounds = facets.rounds?.size ? el('details', { class: 'more', open: f.rounds.length > 0 },
      el('summary', {}, roundTitle),
      el('div', { class: 'more-body' },
        hint('Pick rounds to read just those rounds of a packet. Packets ticked under "Only these" still play whole.'),
        el('input', { ...NO_AUTOCORRECT, class: 'set-search', type: 'search', placeholder: 'Find a packet', 'aria-label': 'Find a packet for rounds', oninput: e => { roundNeedle = e.target.value; drawRounds(); } }),
        roundGroups,
        el('button', { class: 'link-btn', type: 'button', onclick: () => { f.rounds = []; drawRounds(); change(); } }, 'Clear rounds'))) : null;

    // Packets: all of them, only the ticked ones, or all but the ticked ones (packetMode in questions.js).
    // 'only' ticks are f.sets and 'except' ticks f.notSets, kept apart so switching back keeps them.
    const tickList = () => (packetMode(f) === 'except' ? f.notSets : f.sets);
    const setTicks = list => { if (packetMode(f) === 'except') f.notSets = list; else f.sets = list; };
    let setNeedle = '';
    const shownSets = () => facets.sets.filter(([name]) => setMatches(name, setNeedle));
    const setList = el('div', { class: 'set-list' });
    const drawSets = () => {
      const ticks = tickList();
      const shown = shownSets();
      setList.replaceChildren(...shown.map(([name, n]) => el('label', {},
          el('input', {
            type: 'checkbox', checked: ticks.includes(name),
            onchange: e => { setTicks(e.target.checked ? [...tickList(), name] : tickList().filter(x => x !== name)); setsChanged(); },
          }),
          el('span', {}, setNodes(name), ' ', el('span', { class: 'n' }, `· ${n.toLocaleString()}`),
            // the set's difficulty; app.js fills the slot once the bank has been rated
            difficultyBadge(facets.difficulty ? facets.difficulty.sets.get(name) ?? null : undefined, { what: 'set' }) || el('span', { class: 'diff-slot', dataset: { set: name } })),
          packetsLink(name, true))));
      if (!shown.length) setList.append(hint('No packets match.'));
    };
    const tickNote = hint('');
    const drawTickNote = () => {
      const mode = packetMode(f), n = tickList().length;
      tickNote.textContent = mode === 'except'
        ? (n ? `Leaving out ${plural(n, 'packet')}. Tick the ones to leave out.` : 'Tick the packets to leave out.')
        : (n ? `Reading ${plural(n, 'packet')}. Tick the ones to read.` : 'Tick the packets to read (none ticked = all).');
    };
    const setsBody = el('div', { class: 'sub' }, tickNote,
      el('input', { ...NO_AUTOCORRECT, class: 'set-search', type: 'search', placeholder: 'Find a packet', 'aria-label': 'Find a packet', oninput: e => { setNeedle = e.target.value; drawSets(); } }),
      setList,
      el('div', { class: 'set-actions' },
        el('button', { class: 'link-btn', type: 'button', title: 'Tick every packet in the list (only those the search shows)', onclick: () => tickShown(true) }, 'Tick all'),
        el('button', { class: 'link-btn', type: 'button', title: 'Untick every packet in the list (only those the search shows)', onclick: () => tickShown(false) }, 'Untick all')));
    const drawSetMode = () => { setsBody.hidden = packetMode(f) === 'all'; drawTickNote(); };
    const setsChanged = () => { drawTickNote(); drawRounds(); change(); };
    const tickShown = on => {
      const shown = new Set(shownSets().map(([name]) => name));
      setTicks(on ? [...new Set([...tickList(), ...shown])] : tickList().filter(x => !shown.has(x)));
      drawSets();
      setsChanged();
    };
    drawSets();
    drawSetMode();

    const packets = el('div', {},
      this.reader ? null : group('Order',
        segmented('Order', [['random', 'Random'], ['packet', 'Packet order', 'Each packet from its first question to its last']], s.order, v => { s.order = v; change(); })),
      facets.sets.length ? group('Packets',
        segmented('Which packets', [['all', 'All'], ['only', 'Only these'], ['except', 'All except']], packetMode(f), v => {
          f.setMode = v; drawSetMode(); drawSets(); setsChanged();
        }),
        setsBody) : null,
      stageChips || rounds ? group('Rounds', stageChips, rounds) : null);

    // ── Scoring: timing and points ────────────────────────────────────────
    const D = this.reader ? readerDefaults() : compDefaults();
    // someone reading has no typed answers to time; only a live room times the answer after a buzz
    const ruleKeys = this.reader ? [...RULE_KEYS.filter(k => !['autoNext', 'answerTime', 'visualAnswerTime'].includes(k)), ...(this.liveRoom ? ['liveAnswer', 'autoClock'] : [])] : RULE_KEYS;
    const rulesNote = el('div', { class: 'rules-note' });
    const drawRulesNote = () => rulesNote.replaceChildren(ruleKeys.some(k => s[k] !== D[k])
      ? el('button', { class: 'link-btn', type: 'button', onclick: () => { for (const k of ruleKeys) s[k] = D[k]; redraw('rules'); } }, 'Back to the standard rules')
      : hint('These are the standard rules.'));
    const scoring = el('div', {},
      group('Time',
        num('buzzWindow', 'To buzz after a toss-up', 1, 60, 's'),
        this.reader ? null : num('answerTime', 'To answer after buzzing', 2, 60, 's'),
        this.liveRoom ? num('liveAnswer', 'To answer after buzzing', 1, 60, 's') : null,
        num('bonusTime', 'For a bonus', 3, 120, 's', 'In mixed mode, how long players have to buzz after a bonus is read. In other modes, how long the bonus winner has to answer.'),
        facets.visuals ? num('visualTime', 'For a visual bonus', 3, 120, 's', 'The same, for a bonus that comes with a picture.') : null,
        facets.visuals && !this.reader ? num('visualAnswerTime', 'To answer after buzzing on a visual bonus', 2, 120, 's', 'In mixed mode, how long you have to answer once you buzz on a bonus that comes with a picture.') : null,
        this.reader ? null : num('autoNext', 'Next question after', 0, 30, 's', 'Goes on to the next question by itself this many seconds after the answer. 0 = wait for Next.'),
        this.liveRoom ? check('Start the time to answer when someone buzzes', () => s.autoClock === true, v => { s.autoClock = v; drawRulesNote(); }, 'rules',
          'Off: you start it yourself, for example after saying who buzzed.') : null,
        this.reader ? null : hint('0 for “Next question after” waits for you to press Next.')),
      group('Points',
        num('tossupPts', 'Toss-up', 0, 50, 'pts'),
        num('bonusPts', 'Bonus', 0, 50, 'pts'),
        num('interruptPenalty', 'Neg (wrong interrupt)', 0, 50, 'pts'),
        this.reader ? check('A neg gives its points to the other team', () => s.negToOther === true, v => { s.negToOther = v; }, 'rules',
          'The official rule. Off: a neg takes points off the team that buzzed. Only with exactly two teams.') : null),
      this.roomMode ? group('Teams', check('Teams (A vs B)', () => s.teams, v => { s.teams = v; if (v) s.typeMode = 'mixed'; }, 'teams')) : null,
      rulesNote);

    // ── Tabs ──────────────────────────────────────────────────────────────
    const bodies = { reading, questions, packets, scoring };
    const tabBtns = {};
    const panels = {};
    for (const [key, label] of tabs) {
      tabBtns[key] = el('button', {
        type: 'button', role: 'tab', class: 'set-tab', id: `${P}-tab-${key}`, 'aria-controls': `${P}-panel-${key}`,
        onclick: () => this.showTab(key),
      }, el('span', {}, label), el('span', { class: 'set-tab-n', hidden: true }));
      panels[key] = el('div', { role: 'tabpanel', class: 'set-panel', id: `${P}-panel-${key}`, 'aria-labelledby': `${P}-tab-${key}` }, bodies[key]);
    }
    const tablist = el('div', {
      class: 'set-tabs', role: 'tablist', 'aria-label': 'Settings',
      onkeydown: e => {
        const keys = tabs.map(([k]) => k);
        const i = keys.indexOf(this.tab);
        const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: keys.length - 1 }[e.key];
        if (j == null) return;
        e.preventDefault();
        const next = keys[(j + keys.length) % keys.length];
        this.showTab(next);
        tabBtns[next].focus();
      },
    }, Object.values(tabBtns));
    this.tabBtns = tabBtns;
    this.panels = panels;

    // ── Footer: what's narrowing the questions, and how many match ───────
    // Each active filter: [tab, label, clear]. Tapping one opens its tab; ✕ drops it.
    const active = () => {
      const out = [];
      if (f.subjects.length) out.push(['questions', f.subjects.map(x => SUBJECT_SHORT[x] || x).join(', '), () => { f.subjects = []; }]);
      if (f.subcats.length) out.push(['questions', plural(f.subcats.length, 'subcategory', 'subcategories'), () => { f.subcats = []; }]);
      if (f.formats.length === 1) out.push(['questions', f.formats[0] === 'mc' ? 'Multiple choice' : 'Short answer', () => { f.formats = []; }]);
      if (f.level && facets.levels.length > 1) out.push(['questions', f.level === 'MS' ? 'Middle school' : 'High school', () => { f.level = ''; }]);
      if (facets.visuals && f.visuals === false && s.typeMode !== 'visual') out.push(['questions', 'No visual bonuses', () => { f.visuals = true; }]);
      if (facets.offers?.doe && f.doe) out.push(['questions', 'DOE on', () => { setExtra('doe', false); }]);
      if (facets.offers?.practice && f.practice) out.push(['questions', 'Practice banks on', () => { setExtra('practice', false); }]);
      if (!this.roomMode) {
        if (f.missedOnly && !this.reader) out.push(['questions', 'Missed', () => { f.missedOnly = false; }]);
        if (f.unseenOnly) out.push(['questions', 'Not heard yet', () => { f.unseenOnly = false; }]);
        if (f.savedOnly) out.push(['questions', 'Saved', () => { f.savedOnly = false; }]);
      }
      if (this.onePacket) return out;
      const mode = packetMode(f);
      if (mode === 'only' && f.sets.length) out.push(['packets', f.sets.length === 1 ? setName(f.sets[0]) : `Only ${f.sets.length} packets`, () => { f.setMode = 'all'; }]);
      if (mode === 'except' && f.notSets.length) out.push(['packets', `All but ${plural(f.notSets.length, 'packet')}`, () => { f.setMode = 'all'; }]);
      if (f.stages.length && stageChips) out.push(['packets', f.stages.map(k => stageLabel.get(k) || k).join(', '), () => { f.stages = []; }]);
      if (f.rounds.length) out.push(['packets', plural(f.rounds.length, 'round'), () => { f.rounds = []; }]);
      return out;
    };
    this.poolEl = el('p', { class: 'pool-count', role: 'status' }, this.poolText);
    const pills = el('div', { class: 'pills' });
    const drawFoot = () => {
      const list = active();
      pills.replaceChildren(...list.map(([tab, label, clear]) => el('span', { class: 'pill' },
        el('button', { type: 'button', class: 'pill-go', title: `Change this (${TABS.find(([k]) => k === tab)[1]} tab)`, onclick: () => this.showTab(tab) }, label),
        el('button', { type: 'button', class: 'pill-x', 'aria-label': `Remove ${label}`, title: 'Remove', onclick: () => { clear(); redraw('filters'); } }, '✕'))),
        ...(list.length > 1 ? [el('button', { type: 'button', class: 'link-btn', onclick: () => { for (const [, , clear] of list) clear(); redraw('filters'); } }, 'Clear all')] : []));
      pills.hidden = !list.length;
      for (const [key] of tabs) {
        const n = list.filter(([tab]) => tab === key).length;
        const badge = tabBtns[key].querySelector('.set-tab-n');
        badge.textContent = n || '';
        badge.hidden = !n;
        tabBtns[key].setAttribute('aria-label', n ? `${TABS.find(([k]) => k === key)[1]}, ${plural(n, 'filter')} on` : TABS.find(([k]) => k === key)[1]);
      }
    };
    drawFoot();
    drawRulesNote();
    const foot = el('div', { class: 'settings-foot' }, pills, this.poolEl);

    const fieldset = el('fieldset', { disabled: this.readOnly },
      this.readOnly ? hint('The host controls the room settings.') : null,
      tablist, ...Object.values(panels));

    this.root.replaceChildren(el('h2', {}, this.roomMode || this.liveRoom ? 'Room settings' : this.reader ? 'Reading settings' : 'Settings'), fieldset, foot);
    this.showTab(panels[this.tab] ? this.tab : 'reading', false);
  }

  showTab(key, remember = true) {
    if (!this.panels?.[key]) return;
    this.tab = key;
    if (remember) store.set(TAB_KEY, key);
    for (const [k, btn] of Object.entries(this.tabBtns)) {
      const on = k === key;
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.tabIndex = on ? 0 : -1;
      this.panels[k].hidden = !on;
    }
    // keep the tabs in view when a long tab gave way to a short one
    if (remember) {
      const scroller = this.root.closest('.play-side');
      const sheet = getComputedStyle(this.root).position === 'fixed' ? this.root : null;
      if (sheet) sheet.scrollTop = 0;
      else if (scroller && scroller.scrollTop > this.root.offsetTop) scroller.scrollTop = this.root.offsetTop;
    }
  }

  // What a non-host player sees in a room: a plain description of the host's settings.
  renderSummary(lines, personalSettings, onPersonalChange) {
    this.poolEl = null;
    this.root.replaceChildren(
      el('h2', {}, 'Room settings'),
      el('p', { class: 'readonly-note' }, 'The host controls these.'),
      el('ul', { style: 'margin:0; padding-left:18px' }, lines.map(l => el('li', {}, l))),
      el('div', { class: 'row', style: 'margin-top:12px; border-top:1px solid var(--rule); padding-top:12px' },
        el('label', {}, el('input', {
          type: 'checkbox', checked: personalSettings.sound,
          onchange: e => { personalSettings.sound = e.target.checked; onPersonalChange(); },
        }), ' Sound effects')),
      gestureCheck(),
      ttsSupported ? el('div', { class: 'row' },
        el('label', {}, el('input', {
          type: 'checkbox', checked: personalSettings.voiceOn !== false,
          onchange: e => { personalSettings.voiceOn = e.target.checked; if (!e.target.checked) onPersonalChange('mute'); else onPersonalChange(); },
        }), ' Play the read-aloud voice on this device')) : '');
  }

  setPoolCount(text) { this.poolText = text; if (this.poolEl) this.poolEl.textContent = text; }
}
