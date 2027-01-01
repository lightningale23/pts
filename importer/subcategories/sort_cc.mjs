// Subcategories picked by Claude, the way the difficulty ratings are made (owner, 2027-01-01): `claude -p` on a
// computer where Claude Code is signed in, so it uses the subscription, one fresh call per 40 questions of a subject.
//
//   node importer/subcategories/sort_cc.mjs --sample            first: the hand-checked sample, prints how often it's right
//   node importer/subcategories/sort_cc.mjs --set "MIT 2027"    a new import's questions (several: "A;B")
//   node importer/subcategories/sort_cc.mjs --limit 4000        the questions the sorter was least sure of (unsure.txt)
//   python importer/tag_subcategories.py data/questions.csv --claude --write     puts the picks in a bank (each bank it touched)
//
// Options: --ids FILE, --model sonnet|haiku|opus (default sonnet), --size 40, --parallel 2, --hours H, --claude PATH, --dry-run.
// Picks go to cc/<model>-<time>-<n>.txt as "id|subcategory". Questions that have one are skipped, and hand-checked
// ones are never asked except with --sample, so after a usage limit just run it again.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { csvToObjects } from '../../js/csv.js';
import { parseQuestions, SUBCATEGORY_ORDER } from '../../js/questions.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '../..'), OUT = path.join(HERE, 'cc');
const o = { model: 'sonnet', size: 40, parallel: 2, claude: 'claude' };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (!argv[i].startsWith('--')) continue;
  const k = argv[i].slice(2), v = argv[i + 1];
  if (v === undefined || v.startsWith('--')) o[k] = true; else { o[k] = v; i++; }
}
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const SB = ['data/questions.csv', 'data/visual-bonuses.csv', 'data/doe-questions.csv', 'data/practice-questions.csv'];
const OSB_ONLY = new Set(['Fish & Sharks', 'Mammals, Reptiles & Birds', 'Invertebrates', 'Plankton, Algae & Microbes', 'Ecology & Habitats',
  'Seawater Composition', 'Gases, Carbon & Acidification', 'Nutrients & Cycles', 'Pollution & Contaminants']);
const all = new Map();
for (const [comp, files] of [['sb', SB], ['osb', ['data/osb-questions.csv']]]) {
  for (const f of files) for (const q of parseQuestions(read(f))) if (!all.has(q.id)) all.set(q.id, Object.assign(q, { comp }));
}
const namesFor = q => {
  const list = SUBCATEGORY_ORDER[q.subject] || [], osb = list.filter(n => OSB_ONLY.has(n));
  return osb.length ? list.filter(n => OSB_ONLY.has(n) === (q.comp === 'osb')) : list;
};

// Hand-checked questions: the subcategory, and the others that would be just as right ("also").
const checked = new Map(csvToObjects(read('importer/subcategories/checked.csv')).map(r =>
  [r.id, { name: r.subcategory, ok: [r.subcategory, ...(r.also || '').split(' / ')], sample: r.sample === 'yes' }]));
const done = new Set();
if (fs.existsSync(OUT)) for (const f of fs.readdirSync(OUT)) for (const l of fs.readFileSync(path.join(OUT, f), 'utf8').split('\n')) if (l) done.add(l.split('|')[0]);

let todo;
if (o.sample) todo = [...checked].filter(([, c]) => c.sample).map(([id]) => id);
else if (o.ids) todo = fs.readFileSync(o.ids, 'utf8').split(/\s+/);
else if (o.set) { const sets = new Set(String(o.set).split(';').map(s => s.trim())); todo = [...all.values()].filter(q => sets.has(q.set)).map(q => q.id); }
else todo = read('importer/subcategories/unsure.txt').split(/\s+/);
todo = todo.map(id => all.get(id)).filter(q => q && namesFor(q).length && (o.sample || (!checked.has(q.id) && !done.has(q.id))));
if (o.limit) todo = todo.slice(0, +o.limit);

const groups = new Map();
for (const q of todo) { const k = `${q.comp}|${q.subject}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(q); }
const calls = [];
for (const list of groups.values()) for (let i = 0; i < list.length; i += +o.size) calls.push(list.slice(i, i + +o.size));
console.log(`${todo.length} questions in ${calls.length} calls to ${o.model}`);

// The guide's own section for the subject (README.md), or its Ocean Science Bowl one.
const guide = q => {
  const parts = read('importer/subcategories/README.md').split(/^## /m), want = q.comp === 'osb' ? 'Ocean Science Bowl' : q.subject;
  return (parts.find(p => p.startsWith(want)) || '').split('\n').slice(1).join('\n').trim();
};
const letter = i => String.fromCharCode(65 + i);
const SYSTEM = 'You sort quiz questions into subcategories. Each question goes where its answer\'s topic is, not where a word in its '
  + 'lead-in points. Reply with one line per question, its number and the letter of the one best subcategory ("12 C"), and nothing else.';
function prompt(qs) {
  const names = namesFor(qs[0]);
  const text = qs.map((q, i) => `${i + 1}. ${q.question.slice(0, 1200)}${q.choices ? ` [${Object.values(q.choices).join(' | ')}]` : ''}\nAnswer: ${q.answer.slice(0, 200)}`).join('\n\n');
  return `Subject: ${qs[0].subject}${qs[0].comp === 'osb' ? ' (Ocean Science Bowl)' : ' (Science Bowl)'}\n\nSubcategories:\n${names.map((n, i) => `${letter(i)}. ${n}`).join('\n')}\n\nWhat goes where:\n${guide(qs[0])}\n\nQuestions:\n\n${text}`;
}
if (!calls.length) process.exit(0);
if (o['dry-run']) { console.log(`${SYSTEM}\n\n${prompt(calls[0]).slice(0, 3000)}\n... Nothing sent (--dry-run).`); process.exit(0); }

// Claude Code runs in an empty folder, so the repo's CLAUDE.md isn't read into every call.
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'pts-sort-')), SYS = path.join(WORK, 'system.txt');
fs.writeFileSync(SYS, SYSTEM);
function run(text) {
  return new Promise(resolve => {
    const args = ['-p', '--model', o.model, '--system-prompt-file', SYS, '--output-format', 'json', '--no-session-persistence', '--strict-mcp-config', '--tools', ''];
    const win = process.platform === 'win32';   // claude.cmd goes through cmd.exe, which drops an empty argument unless it's quoted
    const p = spawn(win ? `"${o.claude}"` : o.claude, win ? args.map(a => `"${a}"`) : args, { cwd: WORK, shell: win, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { err += d; });
    p.on('error', e => resolve({ error: e.message }));
    p.stdin.on('error', () => {});
    p.on('close', code => {
      let j = null;
      try { j = JSON.parse(out); } catch { /* not JSON */ }
      resolve(code !== 0 || !j || j.is_error ? { error: String(j?.result || err || out || `exit ${code}`).slice(0, 300) } : { result: String(j.result || '') });
    });
    p.stdin.end(text);
  });
}
const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, ''), deadline = Date.now() + (+o.hours || 1e6) * 3600000;
let next = 0, got = 0, same = 0, stopped = '';
const wrong = [];
async function worker() {
  while (!stopped && next < calls.length && Date.now() < deadline) {
    const n = next++, qs = calls[n], names = namesFor(qs[0]), r = await run(prompt(qs));
    if (r.error) { stopped = r.error; break; }
    const lines = [];
    for (const m of r.result.matchAll(/^\s*(\d+)[.):]?\s+([A-Z])\b/gm)) {
      const q = qs[m[1] - 1], name = names[m[2].charCodeAt(0) - 65];
      if (!q || !name) continue;
      lines.push(`${q.id}|${name}`);
      if (o.sample) { if (checked.get(q.id).ok.includes(name)) same++; else wrong.push(`${q.id} ${q.subject}: ${checked.get(q.id).name} (by hand), ${name} (${o.model})`); }
    }
    got += lines.length;
    if (!o.sample) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${o.model}-${stamp}-${n}.txt`), `${lines.join('\n')}\n`); }
    console.log(`call ${n + 1}/${calls.length}: ${lines.length} of ${qs.length} read (${got} so far)`);
  }
}
await Promise.all(Array.from({ length: Math.max(1, +o.parallel) }, worker));
fs.rmSync(WORK, { recursive: true, force: true });
if (o.sample) console.log(`${wrong.join('\n')}\nSame as the hand label: ${same} of ${got} (${(100 * same / Math.max(1, got)).toFixed(1)}%)`);
if (stopped) console.log(`Stopped: ${stopped}\nRun it again later; it carries on where it stopped.`);
