import { scanCSV, readRows } from './csv.js';
import { hash, shuffle, store } from './util.js';
import { yearHeld, compareSets } from './sets.js';
import { assignStages, STAGES, compareRounds, comparePacketOrder } from './rounds.js';

// Current DOE categories first; legacy ones (pre-2011 packets) are kept as-is.
// The six current National Science Bowl subjects, and the Ocean Science Bowl (NOSB) ones;
// random order draws evenly from these (each bank only has its own).
export const SB_SUBJECTS = ['Biology', 'Chemistry', 'Physics', 'Mathematics', 'Earth and Space', 'Energy'];
export const OSB_SUBJECTS = ['Biology', 'Chemistry', 'Geology', 'Physical Oceanography', 'Technology',
  'Social Sciences', 'Geography'];
export const MAIN_SUBJECTS = [...new Set([...SB_SUBJECTS, ...OSB_SUBJECTS])];

export const SUBJECT_ORDER = ['Biology', 'Chemistry', 'Physics', 'Mathematics', 'Earth and Space', 'Energy',
  'Geology', 'Physical Oceanography', 'Technology', 'Social Sciences', 'Geography', 'Theme',
  'General Science', 'Astronomy', 'Computer Science', 'Philosophy', 'Jokes'];

const SUBJECT_ALIASES = {
  bio: 'Biology', biology: 'Biology', 'life science': 'Biology', 'life sciences': 'Biology',
  chem: 'Chemistry', chemistry: 'Chemistry',
  phys: 'Physics', physics: 'Physics', 'physical science': 'Physics',
  math: 'Mathematics', maths: 'Mathematics', mathematics: 'Mathematics',
  'earth and space': 'Earth and Space', 'earth and space science': 'Earth and Space', 'earth & space': 'Earth and Space',
  'earth & space science': 'Earth and Space', ess: 'Earth and Space', 'earth science': 'Earth and Space',
  'earth/space': 'Earth and Space', astronomy: 'Astronomy',
  energy: 'Energy',
  'general science': 'General Science', 'gen sci': 'General Science',
  'computer science': 'Computer Science', cs: 'Computer Science',
  jokes: 'Jokes', joke: 'Jokes', philosophy: 'Philosophy',   // only in data/secret-questions.csv (Konami code on Help)
  // Ocean Science Bowl categories
  geology: 'Geology', geological: 'Geology', physical: 'Physical Oceanography', 'physical oceanography': 'Physical Oceanography',
  technology: 'Technology', 'social sciences': 'Social Sciences', 'social science': 'Social Sciences',
  'marine policy': 'Social Sciences', geography: 'Geography', theme: 'Theme',
};

export const SUBJECT_SHORT = {
  Biology: 'Bio', Chemistry: 'Chem', Physics: 'Physics', Mathematics: 'Math', 'Earth and Space': 'ESS',
  Energy: 'Energy', 'General Science': 'Gen', Astronomy: 'Astro', 'Computer Science': 'CS', Philosophy: 'Phil', Jokes: 'Jokes',
  Geology: 'Geology', 'Physical Oceanography': 'Physical', Technology: 'Tech', 'Social Sciences': 'Social Sci',
  Geography: 'Geography', Theme: 'Theme',
};

// Subcategories (the bank's `subcategory` column; importer/subcategories/README.md says what goes where),
// in the order the site lists them. Science Bowl and Ocean Science Bowl share subject names
// (Biology, Chemistry) but not subcategories; each bank only has its own.
export const SUBCATEGORY_ORDER = {
  Biology: ['Cell Biology', 'Biochemistry', 'Genetics & Molecular Biology', 'Anatomy & Physiology', 'Nervous System & Senses',
    'Immunology', 'Microbiology', 'Botany', 'Zoology', 'Ecology', 'Evolution & Classification',
    'Fish & Sharks', 'Mammals, Reptiles & Birds', 'Invertebrates', 'Plankton, Algae & Microbes', 'Ecology & Habitats'],
  Chemistry: ['Atomic Structure & Periodicity', 'Nuclear Chemistry', 'Bonding & Molecular Structure', 'Elements & Inorganic Chemistry',
    'Organic Chemistry', 'Stoichiometry & Reactions', 'Gases, Solutions & Phases', 'Thermochemistry', 'Kinetics & Equilibrium',
    'Acids & Bases', 'Electrochemistry', 'Lab & Analytical Chemistry',
    'Seawater Composition', 'Gases, Carbon & Acidification', 'Nutrients & Cycles', 'Pollution & Contaminants'],
  Physics: ['Motion & Forces', 'Energy & Momentum', 'Rotation', 'Fluids', 'Thermodynamics', 'Waves, Sound & Oscillations', 'Optics',
    'Electricity & Magnetism', 'Circuits & Electronics', 'Quantum & Relativity', 'Nuclear & Particle Physics'],
  Mathematics: ['Algebra', 'Sequences & Series', 'Geometry', 'Trigonometry', 'Calculus', 'Counting & Combinatorics',
    'Probability & Statistics', 'Number Theory', 'Linear Algebra & Vectors', 'Logic & Higher Math'],
  'Earth and Space': ['Stars & Nebulae', 'Galaxies & Cosmology', 'Solar System & Planets', 'Observing & Space Exploration',
    'Rocks & Minerals', 'Landforms & Surface Processes', 'Tectonics, Volcanoes & Earthquakes', 'Earth History & Fossils',
    'Weather & Climate', 'Oceans'],
  Energy: ['Energy Sources & Grid', 'Nuclear & Particle Physics', 'Materials & Batteries', 'Biology', 'Chemistry', 'Physics',
    'Computing & AI', 'Earth, Space & Environment', 'Mathematics'],
  'Computer Science': ['Algorithms & Theory', 'AI & Machine Learning', 'Hardware & Systems', 'Programming & Software',
    'Networks & Security'],
  Geology: ['Plate Tectonics & Seafloor', 'Marine Sediments', 'Coasts & Shorelines', 'Rocks, Minerals & Earth History'],
  'Physical Oceanography': ['Waves & Tides', 'Currents & Circulation', 'Atmosphere & Climate', 'Seawater Properties, Light & Ice'],
  Technology: ['Ships, Submersibles & Vehicles', 'Instruments & Sensors', 'Satellites & Remote Sensing', 'Energy & Engineering'],
  'Social Sciences': ['History & Exploration', 'Law & Policy', 'Fisheries & Economics', 'Environment & Society'],
};

// The subjects and subcategories a question can be filed under: [[subject, [subcategory...]]...]. (SUBCATEGORY_ORDER
// lists both competitions' together, so Ocean Science Bowl's own Biology and Chemistry ones are named here.)
const OSB_SHARED = {
  Biology: ['Fish & Sharks', 'Mammals, Reptiles & Birds', 'Invertebrates', 'Plankton, Algae & Microbes', 'Ecology & Habitats'],
  Chemistry: ['Seawater Composition', 'Gases, Carbon & Acidification', 'Nutrients & Cycles', 'Pollution & Contaminants'],
};
export function categoriesOf(comp) {
  if (comp === 'osb') return OSB_SUBJECTS.map(s => [s, OSB_SHARED[s] || SUBCATEGORY_ORDER[s] || []]);
  return [...SB_SUBJECTS, 'Computer Science'].map(s => [s, SUBCATEGORY_ORDER[s].filter(x => !OSB_SHARED[s]?.includes(x))]);
}

// Shorter labels for the settings chips (the full name is the chip's tooltip).
export const SUBCATEGORY_SHORT = {
  'Genetics & Molecular Biology': 'Genetics & Molecular',
  'Anatomy & Physiology': 'Anatomy & Phys', 'Evolution & Classification': 'Evolution & Taxonomy',
  'Atomic Structure & Periodicity': 'Atomic & Periodic', 'Bonding & Molecular Structure': 'Bonding & Structure',
  'Organic Chemistry': 'Organic', 'Gases, Solutions & Phases': 'Gases & Solutions', 'Stoichiometry & Reactions': 'Stoichiometry',
  'Lab & Analytical Chemistry': 'Lab & Analytical', 'Electricity & Magnetism': 'E&M', 'Probability & Statistics': 'Prob & Stats',
  'Linear Algebra & Vectors': 'Linear Algebra', 'Counting & Combinatorics': 'Counting', 'Logic & Higher Math': 'Logic & Higher',
  'Nervous System & Senses': 'Nerves & Senses', 'Elements & Inorganic Chemistry': 'Elements & Inorganic',
  'Waves, Sound & Oscillations': 'Waves & Sound', 'Circuits & Electronics': 'Circuits', 'Solar System & Planets': 'Solar System',
  'Observing & Space Exploration': 'Observing & Space', 'Landforms & Surface Processes': 'Landforms & Surface',
  'Tectonics, Volcanoes & Earthquakes': 'Tectonics & Quakes', 'Earth, Space & Environment': 'Earth & Space',
  'Earth History & Fossils': 'Earth History', 'Nuclear & Particle Physics': 'Nuclear & Particle',
  'Algorithms & Theory': 'Algorithms', 'Programming & Software': 'Programming',
  'Mammals, Reptiles & Birds': 'Mammals, Reptiles, Birds', 'Plankton, Algae & Microbes': 'Plankton & Algae',
  'Gases, Carbon & Acidification': 'Gases & Carbon', 'Pollution & Contaminants': 'Pollution',
  'Plate Tectonics & Seafloor': 'Tectonics & Seafloor', 'Rocks, Minerals & Earth History': 'Rocks & History',
  'Seawater Properties, Light & Ice': 'Seawater, Light & Ice', 'Ships, Submersibles & Vehicles': 'Ships & Subs',
  'Satellites & Remote Sensing': 'Satellites',
};

// A picked subcategory is stored in the filters as "Subject|Subcategory".
export const subcatKey = (subject, subcat) => `${subject}|${subcat}`;

// 2027-01-01: the Science Bowl list was redrawn. Picks saved with the old names become what those names covered.
// RENAMED are names that are gone; SPLIT kept their name but gave some of their questions to a new subcategory.
const RENAMED = {
  'Biology|Cell Biology & Biochemistry': ['Cell Biology', 'Biochemistry'],
  'Physics|Mechanics': ['Motion & Forces', 'Energy & Momentum', 'Rotation'],
  'Physics|Waves & Sound': ['Waves, Sound & Oscillations'],
  'Physics|Modern Physics': ['Quantum & Relativity', 'Nuclear & Particle Physics'],
  'Earth and Space|Astronomy': ['Stars & Nebulae', 'Galaxies & Cosmology', 'Observing & Space Exploration'],
  'Earth and Space|Solar System': ['Solar System & Planets'],
  'Earth and Space|Plate Tectonics & Earth Interior': ['Tectonics, Volcanoes & Earthquakes'],
  'Earth and Space|Oceans & Water': ['Oceans'],
  'Energy|Earth & Environment': ['Earth, Space & Environment'],
  'Computer Science|Algorithms & Data Structures': ['Algorithms & Theory'],
  'Computer Science|Programming, Theory & Security': ['Programming & Software', 'Networks & Security'],
};
const SPLIT = {
  'Biology|Anatomy & Physiology': ['Nervous System & Senses', 'Immunology'],
  'Chemistry|Atomic Structure & Periodicity': ['Nuclear Chemistry'],
  'Chemistry|Bonding & Molecular Structure': ['Elements & Inorganic Chemistry'],
  'Physics|Electricity & Magnetism': ['Circuits & Electronics'],
  'Mathematics|Algebra': ['Sequences & Series'],
  'Mathematics|Probability & Statistics': ['Counting & Combinatorics'],
  'Earth and Space|Rocks & Minerals': ['Landforms & Surface Processes'],
};
export const SUBCATS_V = 2;
// `v`: the list version the picks were saved with (filters.subcatsV; missing = before the change).
export function currentSubcats(keys, v) {
  const out = new Set();
  for (const k of keys || []) {
    const subject = k.slice(0, k.indexOf('|'));
    if (!RENAMED[k]) out.add(k);
    for (const name of RENAMED[k] || (v >= SUBCATS_V ? [] : SPLIT[k]) || []) out.add(subcatKey(subject, name));
  }
  return [...out];
}

export function normalizeSubject(s) {
  const k = (s || '').trim().toLowerCase();
  if (!k) return 'Uncategorized';
  if (SUBJECT_ALIASES[k]) return SUBJECT_ALIASES[k];
  return k.replace(/\b\w/g, c => c.toUpperCase());
}

// One copy of each packet name, round, number..., however many questions have it.
const names = new Map();
const shared = s => { const x = names.get(s); if (x !== undefined) return x; names.set(s, s); return s; };

const pick = (o, ...keys) => { for (const k of keys) if (o[k] != null && o[k] !== '') return o[k]; return ''; };

// Turn a raw sheet row into a normalized question object (or null if unusable).
// A multiple-choice key "Z) -2", "W. TEXT", "(X)", "Y - TEXT" → {letter, text}, or null. A dash after the
// letter is a minus sign when the option itself starts with one ("Z) -2" is -2, not 2; report #40).
export function mcKey(answer, choices = []) {
  const m = String(answer).trim().match(/^\(?([WXYZ])\)?(?:([).:\s-]+)(.*))?$/i);
  if (!m) return null;
  const letter = m[1].toUpperCase();
  const option = (choices['WXYZ'.indexOf(letter)] || '').trim();
  let text = m[3] || '';
  const dash = (m[2] || '').match(/-\s*$/);
  if (dash && text && /^[-\u2212\u2013]/.test(option)) text = dash[0] + text;
  return { letter, text: (text || option).trim() };
}

export function normalizeRow(r) {
  const question = pick(r, 'question', 'text', 'stem');
  const answer = pick(r, 'answer', 'answers');
  if (!question || !answer) return null;

  const typeRaw = pick(r, 'type', 'kind').toLowerCase().replace(/[^a-z]/g, '');
  const type = typeRaw.startsWith('b') ? 'bonus' : 'tossup';

  const choices = ['w', 'x', 'y', 'z'].map(l => pick(r, l, `choice ${l}`, `${l})`));
  const fmtRaw = pick(r, 'format').toLowerCase();
  const isMC = fmtRaw ? /mult|mc|choice/.test(fmtRaw) : choices.some(Boolean);

  const q = {
    set: shared(pick(r, 'set', 'source', 'packet', 'tournament')),
    year: shared(pick(r, 'year')),
    level: (pick(r, 'level', 'division') || '').toUpperCase().startsWith('M') ? 'MS' : (pick(r, 'level', 'division') ? 'HS' : ''),
    round: shared(pick(r, 'round')),
    num: shared(pick(r, 'num', 'number', 'question number', '#')),
    type,
    subject: normalizeSubject(pick(r, 'subject', 'category')),
    subcat: shared(pick(r, 'subcategory', 'subcat', 'topic')),
    format: isMC ? 'mc' : 'sa',
    question,
    choices: isMC ? choices : null,
    answer,
    accept: pick(r, 'accept', 'alternates', 'also accept'),
    reject: pick(r, 'reject', 'do not accept'),
    notes: pick(r, 'notes'),
    // Visual bonuses (data/visual-bonuses.csv): the picture shown with the question.
    image: pick(r, 'image', 'picture'),
  };
  if (!q.image) delete q.image;
  q.year = yearHeld(q.set) || q.year;
  if (!q.year) { const m = q.set.match(/\b(19|20)\d{2}\b/); if (m) q.year = m[0]; }

  // Multiple choice: work out the correct letter + text.
  if (q.choices) {
    const m = mcKey(answer, q.choices);
    if (m) {
      q.answerLetter = m.letter;
      q.answerText = m.text;
    } else {
      const idx = q.choices.findIndex(c => c && c.toLowerCase() === answer.trim().toLowerCase());
      if (idx >= 0) { q.answerLetter = 'WXYZ'[idx]; q.answerText = q.choices[idx]; }
    }
  }
  q.id = pick(r, 'id') || hash([q.set, q.round, q.num, q.type, q.question].join('|'));
  return q;
}

// A bank's questions from its CSV, given as text in one piece or several (whole rows each).
class Bank {
  constructor() { this.seen = new Map(); this.questions = []; this.headers = null; this.row = {}; }
  add(csvText) { scanCSV(csvText, fields => this.addRow(fields)); }
  addRow(fields) {
    const { headers, row, seen } = this;
    if (!headers) { this.headers = fields.map(h => h.trim().toLowerCase()); return; }
    for (let k = 0; k < headers.length; k++) if (headers[k]) { const v = fields[k]; row[headers[k]] = v ? v.trim() : ''; }
    const q = normalizeRow(row);
    if (!q) return;
    const prev = seen.get(q.id);
    if (prev) {
      if (prev.question === q.question && prev.answer === q.answer) return; // the same question twice
      // Two different questions whose derived IDs collide (likely somewhere in a bank of
      // tens of thousands): keep both, giving the second a longer ID.
      q.id = `${q.id}-${hash([q.question, q.answer, q.round, q.num].join('|'))}`;
      if (seen.has(q.id)) return;
    }
    seen.set(q.id, q);
    this.questions.push(q);
  }
}

export function parseQuestions(csvText) {
  const bank = new Bank();
  bank.add(csvText);
  return bank.questions;
}

// ── Loading ─────────────────────────────────────────────────────────────
const CACHE_KEY = 'lockout.sheetCache.v1';

export function sheetUrl(cfg) {
  if (cfg.sheetCsvUrl) return cfg.sheetCsvUrl;
  if (cfg.sheetId) {
    return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(cfg.sheetId)}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(cfg.sheetTab || 'Questions')}`;
  }
  return '';
}

function fetchBank(file, force) {
  const res = fetch(file, { cache: force ? 'reload' : 'default' }).then(r => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r;
  });
  res.catch(() => {}); // reported by whoever awaits it
  return res;
}
async function readBank(response) {
  const bank = new Bank();
  await readRows(await response, text => bank.add(text));
  return bank.questions;
}

// The Department of Energy rounds' files: their questions are marked `doe`.
export const isDoeFile = file => /\bdoe-/.test(file);

// The questions that are left out of games unless turned on, when they're needed (js/app.js, ensureExtras):
// the practice question banks (cfg.practiceFiles, each question marked `practice`) and the Department of
// Energy rounds (cfg.doeFiles, marked `doe`); see extrasAllowed. known: what the bank already has, by ID.
export async function loadExtras(cfg, { force = false, known = new Map() } = {}) {
  const hidden = new Set(cfg.excludeSubjects || []), hiddenIds = new Set(cfg.hiddenIds || []);
  const out = [];
  const files = [...(cfg.doeFiles || []).map(f => ['doe', f]), ...(cfg.practiceFiles || []).map(f => ['practice', f])];
  for (const [mark, res] of files.map(([m, file]) => [m, fetchBank(file, force)])) {
    for (const q of await readBank(res)) {
      if (known.has(q.id) || hidden.has(q.subject) || hiddenIds.has(q.id)) continue;
      q[mark] = true;
      out.push(q);
    }
  }
  assignStages(out, cfg.roundStages || {}, cfg.defaultRoundRobinRounds || 5);
  return out;
}

// Loads the question bank files in the repo, plus the Google Sheet if one is set up,
// and merges them (a question in both counts once). Falls back to the samples.
export async function loadQuestions(cfg, { force = false } = {}) {
  const lists = [];
  const sources = [];
  const warnings = [];

  const files = (cfg.bankFiles || []).map(file => [file, fetchBank(file, force)]); // all at once, read in order
  for (const [file, res] of files) {
    try {
      const qs = await readBank(res);
      const doe = isDoeFile(file);
      if (doe) for (const q of qs) q.doe = true; // left out of games unless filters.doe is on
      lists.push(qs);
      const visual = qs.length && qs.every(q => q.image);
      const secret = (cfg.secretFiles || []).includes(file);
      sources.push(`${qs.length.toLocaleString()} ${visual ? 'visual bonuses' : secret ? 'secret questions' : doe ? 'from official Department of Energy rounds' : 'from tournament packets'}`);
    } catch (err) {
      warnings.push(`Couldn't load ${file} (${err.message || err}).`);
    }
  }

  if (sheetUrl(cfg)) {
    const sheet = await loadSheet(cfg, force);
    if (sheet.questions) {
      lists.push(sheet.questions);
      sources.push(`${sheet.questions.length.toLocaleString()} from the Google Sheet${sheet.note ? ` (${sheet.note})` : ''}`);
    }
    if (sheet.warning) warnings.push(sheet.warning);
  }

  let questions = [];
  const seen = new Set();
  for (const q of lists.flat()) if (!seen.has(q.id)) { seen.add(q.id); questions.push(q); }

  // Categories the site doesn't use (e.g. joke "General Science" questions).
  const hidden = new Set(cfg.excludeSubjects || []);
  const hiddenIds = new Set(cfg.hiddenIds || []);
  questions = questions.filter(q => !hidden.has(q.subject) && !hiddenIds.has(q.id));

  if (!questions.length) {
    const fb = await fetchFallback(cfg);
    questions = fb.questions;
    sources.push('sample questions');
  }
  assignStages(questions, cfg.roundStages || {}, cfg.defaultRoundRobinRounds || 5);
  return {
    questions,
    source: sources.join(', '),
    updated: Date.now(),
    warning: warnings.length ? warnings.join(' ') : undefined,
  };
}

async function loadSheet(cfg, force) {
  const url = sheetUrl(cfg);
  const cached = store.get(CACHE_KEY, null);
  const fresh = cached && cached.url === url && Date.now() - cached.t < cfg.cacheMinutes * 60e3;
  if (fresh && !force) return { questions: parseQuestions(cached.csv), note: 'saved copy' };
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const csv = await res.text();
    if (/^\s*</.test(csv)) throw new Error('got a web page instead of CSV; check the sheet is shared or published');
    const questions = parseQuestions(csv);
    store.set(CACHE_KEY, { url, t: Date.now(), csv }); // may fail silently on very large sheets
    return { questions };
  } catch (err) {
    console.warn('Sheet load failed:', err);
    if (cached && cached.url === url) {
      return { questions: parseQuestions(cached.csv), note: 'offline copy', warning: `Couldn't reach the Google Sheet (${err.message || err}); using the last saved copy.` };
    }
    return { questions: null, warning: `Couldn't load the Google Sheet (${err.message || err}).` };
  }
}

async function fetchFallback(cfg) {
  const res = await fetch(cfg.fallbackCsv);
  const csv = await res.text();
  return { questions: parseQuestions(csv) };
}

// ── Filtering & question order ──────────────────────────────────────────
export function facets(questions) {
  const count = (fn) => {
    const m = new Map();
    for (const q of questions) { const k = fn(q); if (k) m.set(k, (m.get(k) || 0) + 1); }
    return m;
  };
  const subjects = count(q => q.subject);
  const sortedSubjects = [...subjects.keys()].sort((a, b) => {
    const ia = SUBJECT_ORDER.indexOf(a), ib = SUBJECT_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  });
  // Subcategories per subject: [[subject, [[subcat, n], ...]], ...] in subject order.
  const subcats = new Map();
  for (const q of questions) {
    if (!q.subcat) continue;
    if (!subcats.has(q.subject)) subcats.set(q.subject, new Map());
    const m = subcats.get(q.subject);
    m.set(q.subcat, (m.get(q.subcat) || 0) + 1);
  }
  const subcatOrder = (subject, a, b) => {
    const order = SUBCATEGORY_ORDER[subject] || [];
    const ia = order.indexOf(a), ib = order.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  };
  return {
    subjects: sortedSubjects.map(s => [s, subjects.get(s)]),
    subcats: sortedSubjects.filter(s => subcats.has(s))
      .map(s => [s, [...subcats.get(s)].sort((a, b) => subcatOrder(s, a[0], b[0]))]),
    sets: [...count(q => q.set)].sort((a, b) => compareSets(a[0], b[0])), // A–Z, 2 before 10
    levels: [...count(q => q.level)],
    stages: STAGES.map(([k, label]) => [k, label, questions.filter(q => q.stage === k).length]).filter(x => x[2]),
    rounds: roundsBySet(questions),
    years: [...count(q => q.year)].sort(),
    visuals: questions.reduce((n, q) => n + (q.image ? 1 : 0), 0),
  };
}

// Every set's rounds in the order they're played: Map set → [[round, n], ...] (for Settings → Rounds).
function roundsBySet(questions) {
  const bySet = new Map();
  for (const q of questions) {
    if (!q.set || !q.round) continue;
    if (!bySet.has(q.set)) bySet.set(q.set, new Map());
    const m = bySet.get(q.set);
    const r = m.get(q.round);
    if (r) r.n++; else m.set(q.round, { n: 1, stage: q.stage });
  }
  return new Map([...bySet].map(([set, m]) => [set,
    [...m].sort((a, b) => compareRounds(a[0], b[0], a[1].stage, b[1].stage)).map(([r, v]) => [r, v.n])]));
}

// Subjects and subcategories work together: a subject with subcategories picked gives only
// those subcategories (whether or not the subject itself is ticked); any other subject is
// in when it's ticked. Nothing picked at all means every subject.
const subcatCache = new WeakMap();
function subcatFilter(list) {
  let c = subcatCache.get(list);
  if (!c) {
    c = { keys: new Set(list), subjects: new Set(list.map(k => k.slice(0, k.indexOf('|')))) };
    subcatCache.set(list, c);
  }
  return c;
}

export function subjectAllowed(q, f) {
  const subjects = f.subjects?.length ? f.subjects : null;
  if (f.subcats?.length) {
    const sc = subcatFilter(f.subcats);
    if (sc.subjects.has(q.subject)) return sc.keys.has(subcatKey(q.subject, q.subcat));
    return !!subjects && subjects.includes(q.subject);
  }
  return !subjects || subjects.includes(q.subject);
}

// The subjects a player picked, counting subjects they picked subcategories of.
export function pickedSubjects(f) {
  return new Set([...(f.subjects || []), ...(f.subcats?.length ? subcatFilter(f.subcats).subjects : [])]);
}

// Packets: all of them (setMode 'all'), only the ticked ones ('only', f.sets) or all but the ticked
// ones ('except', f.notSets). Settings saved before the choice existed have just f.sets: 'only' when
// it lists any. 'only' with nothing ticked means all, like the other "none picked = all" groups.
export function packetMode(f) {
  const m = f?.setMode;
  if (m === 'all' || m === 'only' || m === 'except') return m;
  return f?.sets?.length ? 'only' : 'all';
}

// Specific rounds ("Set|Round" keys in f.rounds) work like subcategories: a packet with rounds picked
// gives only those rounds, whatever its stage or whether it's ticked. Other packets stay whole (within
// the stage chips) only when packets are picked with "Only these"; otherwise picking rounds means just
// those rounds.
export const roundPickKey = (set, round) => `${set}|${round}`;
const roundCache = new WeakMap();
function roundFilter(list) {
  let c = roundCache.get(list);
  if (!c) {
    c = { keys: new Set(list), sets: new Set(list.map(k => k.slice(0, k.indexOf('|')))) };
    roundCache.set(list, c);
  }
  return c;
}

export function packetAllowed(q, f) {
  const mode = packetMode(f);
  const only = mode === 'only' && f.sets?.length ? f.sets : null;
  const except = mode === 'except' && f.notSets?.length ? f.notSets : null;
  const stageOk = !f.stages?.length || f.stages.includes(q.stage);
  if (f.rounds?.length) {
    const rc = roundFilter(f.rounds);
    if (rc.sets.has(q.set)) return rc.keys.has(roundPickKey(q.set, q.round));
    return !!only && only.includes(q.set) && stageOk;
  }
  if (only && !only.includes(q.set)) return false;
  if (except && except.includes(q.set)) return false;
  return stageOk;
}

// Visual bonuses (questions with a picture) are in unless the player turned them off.
export const visualsAllowed = (q, f) => !q.image || f.visuals !== false;

// The Department of Energy rounds and the practice question banks stay out of solo practice and rooms
// unless turned on (filters.doe, filters.practice; both off by default).
// A question the player saved themselves still comes up in "Only my saved questions".
export const extrasAllowed = (q, f) => f.savedOnly === true
  || ((!q.practice || f.practice === true) && (!q.doe || f.doe === true));

export function matchesFilters(q, f, ctx = {}) {
  if (!extrasAllowed(q, f)) return false;
  if (!visualsAllowed(q, f)) return false;
  if (!subjectAllowed(q, f)) return false;
  if (f.formats?.length && !f.formats.includes(q.format)) return false;
  if (!packetAllowed(q, f)) return false;
  if (f.level && q.level && q.level !== f.level) return false;
  if (f.yearMin && q.year && +q.year < +f.yearMin) return false;
  if (f.yearMax && q.year && +q.year > +f.yearMax) return false;
  if (f.missedOnly && ctx.missed && !ctx.missed.has(q.id)) return false;
  if (f.unseenOnly && ctx.seen && ctx.seen.has(q.id)) return false;
  if (f.savedOnly && ctx.saved && !ctx.saved.has(q.id)) return false;
  return true;
}

// Questions page search by ID: the question a search names, if the search is just its ID
// ("1qy21vz", also "ID 1qy21vz", "id: 1qy21vz", "#1qy21vz", any case). byId: Map id → question.
export function questionForSearch(term, byId) {
  const t = String(term || '').trim().toLowerCase();
  if (!t || /\s/.test(t.replace(/^(?:id\s*[:#]?|#)\s*/, '')) || !byId) return null;
  return byId.get(t) || byId.get(t.replace(/^(?:id\s*[:#]?|#)\s*/, '')) || null;
}

// Whether a search that found nothing looks like a question ID (letters and digits, 4-12
// long, at least one digit, maybe "-2" on the end), so the page can say no question has it.
// The answer the packet printed, when the bank's key was corrected: "packet answer: X" in the
// notes (always last), optionally followed by "; why: ...". The text up to "; why:" is the old
// key, so a multi-part one ("1: ALL; 2: 2 AND 3") stays whole.
export function packetAnswer(q) {
  const notes = String(q?.notes || '');
  const m = notes.match(/(?:^|;\s*)packet answer:\s*/i);
  if (!m) return null;
  const rest = notes.slice(m.index + m[0].length);
  const cut = rest.search(/;\s*why:\s*/i);
  const answer = (cut < 0 ? rest : rest.slice(0, cut)).trim();
  const why = cut < 0 ? '' : rest.slice(cut).replace(/^;\s*why:\s*/i, '').trim();
  return answer ? { answer, why } : null;
}

// Pictures Claude drew, or photos it picked and labeled, when the packet had none (importer/drawn_visuals/):
// `short` goes under the picture from the start, so it gives nothing away; `credit` (a photo's or
// figure's source, whose title can name the answer) is for after the answer. null for packets' own pictures.
export function pictureNotice(q) {
  const notes = q?.image ? String(q.notes || '') : '';
  const src = notes.match(/(?:^|;\s*)((photo|image): .*?https?:\/\/\S+)/);
  if (src) return { short: `Real ${src[2]}, ${/\blabeled\b/.test(src[1]) ? 'labeled' : 'chosen'} by Claude`, credit: src[1][0].toUpperCase() + src[1].slice(1) };
  const drawn = notes.match(/(?:^|;\s*)picture (?:re)?drawn for the site(?: after (.*?\(doi [^)]+\)))?/);
  if (!drawn) return null;
  return { short: 'Image reconstructed by Claude', credit: drawn[1] ? `Picture drawn after ${drawn[1]}` : '' };
}

export function looksLikeId(term) {
  const t = String(term || '').trim().toLowerCase().replace(/^(?:id\s*[:#]?|#)\s*/, '');
  return /^[a-z0-9]{4,12}(?:-\d+)?$/.test(t) && /\d/.test(t);
}

// The rounds one set has, for the Round filter once a set is picked: the stages it
// covers and every round label it prints, in the tournament's order (compareRounds: RR, then DE..., semifinals
// before finals, RR2 before RR10).
export function setRounds(questions, set) {
  const stageN = new Map(), rounds = new Map();
  for (const q of questions) {
    if (q.set !== set) continue;
    if (q.stage) stageN.set(q.stage, (stageN.get(q.stage) || 0) + 1);
    if (!q.round) continue;
    const r = rounds.get(q.round);
    if (r) r.n++; else rounds.set(q.round, { n: 1, stage: q.stage });
  }
  return {
    stages: STAGES.filter(([k]) => stageN.has(k)).map(([k, label]) => [k, label, stageN.get(k)]),
    rounds: [...rounds].sort((a, b) => compareRounds(a[0], b[0], a[1].stage, b[1].stage))
      .map(([r, v]) => [r, v.n]),
  };
}

const roundKey = (q) => `${q.set}|${q.round}|${q.num}`;
// One shared collator: far faster than localeCompare() when sorting tens of thousands of questions.
const numericCompare = new Intl.Collator(undefined, { numeric: true }).compare;

// Hands the engine one question at a time according to the settings.
export class QuestionSource {
  constructor(all, settings, ctx = {}) {
    this.setBank(all);
    this.queue = [];      // explicitly requested questions (from the database page)
    this.configure(settings, ctx);
  }

  // The questions to draw from; configure() again afterwards.
  setBank(all) {
    this.all = all;
    this.byPair = new Map();
    for (const q of all) if (q.type === 'bonus') this.byPair.set(roundKey(q), q);
  }

  configure(settings, ctx = {}) {
    this.settings = settings;
    this.ctx = ctx;
    const f = settings.filters || {};
    const mode = settings.typeMode || 'mixed';
    const wantType = mode === 'visual' ? (q => q.type === 'bonus' && !!q.image)
      : mode === 'bonus' ? (q => q.type === 'bonus')
      : (mode === 'mixed' || mode === 'all') ? (() => true)
      : (q => q.type === 'tossup');
    // "Visual bonuses only" wants them whatever the Visual bonuses checkbox says.
    const pf = mode === 'visual' ? { ...f, visuals: true } : f;
    this.pool = this.all.filter(q => wantType(q) && matchesFilters(q, pf, ctx));
    this.order = settings.order === 'packet'
      ? this.pool.slice().sort((a, b) => numericCompare(a.set, b.set) || comparePacketOrder(a, b))
      : [];
    this.cursor = 0;
    this.buildSubjectDecks(f);
    this.usedBonuses = new Set();
  }

  // Random order picks a subject first (each equally likely), then a question from
  // that subject, so a subject with many more questions in the bank doesn't come up
  // more often. Only the six main subjects take part unless the player picked others
  // (e.g. Computer Science) themselves.
  buildSubjectDecks(f) {
    const groups = new Map();
    for (const q of this.pool) {
      if (!groups.has(q.subject)) groups.set(q.subject, []);
      groups.get(q.subject).push(q);
    }
    const picked = pickedSubjects(f);
    let keys = [...groups.keys()].filter(k => MAIN_SUBJECTS.includes(k) || picked.has(k));
    if (!keys.length) keys = [...groups.keys()];
    this.decks = keys.map(k => ({ subject: k, all: groups.get(k), order: shuffle(groups.get(k)), i: 0 }));
  }

  get size() {
    if (this.settings.order === 'packet') return this.pool.length;
    return (this.decks || []).reduce((n, d) => n + d.all.length, 0);
  }

  enqueue(q) { this.queue.push(q); }

  next() {
    if (this.queue.length) return this.queue.shift();
    if (this.settings.order !== 'packet') {
      if (!this.decks?.length) return null;
      const deck = this.decks[Math.floor(Math.random() * this.decks.length)];
      if (deck.i >= deck.order.length) { deck.order = shuffle(deck.all); deck.i = 0; } // used them all: reshuffle
      return deck.order[deck.i++];
    }
    if (!this.order.length) return null;
    if (this.cursor >= this.order.length) this.cursor = 0;
    return this.order[this.cursor++];
  }

  // Packet order with "Toss-ups, then bonuses": the bonus the packet prints after a toss-up nobody
  // got, so reading a packet doesn't skip it (the engine plays it open to everyone, for no points).
  openBonus(tossup) {
    if (this.settings.order !== 'packet' || tossup?.type !== 'tossup' || !tossup.set || !tossup.num) return null;
    const f = this.settings.filters || {};
    const b = this.byPair.get(roundKey(tossup));
    return b && visualsAllowed(b, f) && subjectAllowed(b, f) ? b : null;
  }

  // Bonus for a correctly answered toss-up: the paired bonus from the same packet
  // when there is one, otherwise a random bonus in the same subject.
  bonusFor(tossup) {
    const f = this.settings.filters || {};
    let paired = tossup.set && tossup.num ? this.byPair.get(roundKey(tossup)) : null;
    if (paired && !visualsAllowed(paired, f)) paired = null;   // visual bonuses turned off
    if (paired && paired.subject === tossup.subject) return paired;
    const candidates = this.all.filter(q => q.type === 'bonus' && q.subject === tossup.subject &&
      !this.usedBonuses.has(q.id) && matchesFilters(q, { ...f, subjects: [tossup.subject], missedOnly: false }, this.ctx));
    if (!candidates.length) return paired || null;
    const b = candidates[Math.floor(Math.random() * candidates.length)];
    this.usedBonuses.add(b.id);
    return b;
  }
}
