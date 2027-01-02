// A packet as a plain list, opened from a link (Read page → Share list): #list?set=MIT 2025&round=3[&s=Physics&s=Biology|Botany]
// for a packet, or #list?ids=... for random questions that were read. Nothing to press but the answers.
import { $, el } from './util.js';
import { tokenize, tokensHtml, richText } from './text.js';
import { subjectAllowed } from './questions.js';
import { comparePacketOrder } from './rounds.js';
import { setName } from './sets.js';
import { tagNode } from './live.js';

const MAX_IDS = 150;      // a link much longer than this gets cut off by some chat apps
const CHUNK = 40;         // questions drawn at a time, so a whole packet doesn't freeze the page

// pick: {set, round}, filters: {subjects, subcats}; or ids.
export function listLink({ comp, pick, filters = {}, ids }) {
  const u = new URL(location.href), p = new URLSearchParams();
  if (ids) p.set('ids', ids.slice(-MAX_IDS).join(','));
  else {
    p.set('set', pick.set);
    if (pick.round) p.set('round', pick.round);
    const only = [...(filters.subjects || []), ...(filters.subcats || [])];
    for (const x of only) p.append('s', x);     // one each: names have commas in them
  }
  u.search = '';
  u.searchParams.set('comp', comp);
  u.hash = `list?${p}`;
  return u.toString();
}

// What a link's "?..." asks for. extras: the banks it needs that aren't always loaded (ensureExtras in js/app.js).
export function parseList(text) {
  const p = new URLSearchParams(text || ''), set = p.get('set') || '', only = p.getAll('s').filter(Boolean);
  return {
    set, round: p.get('round') || '', ids: (p.get('ids') || '').split(',').filter(Boolean),
    filters: { subjects: only.filter(x => !x.includes('|')), subcats: only.filter(x => x.includes('|')) },
    extras: { doe: set.startsWith('DOE '), practice: set.startsWith('Practice: ') },
  };
}
export function listQuestions(want, questions, byId) {
  if (want.ids.length) return want.ids.map(id => byId.get(id)).filter(Boolean);
  return questions.filter(q => q.set === want.set && (!want.round || q.round === want.round) && subjectAllowed(q, want.filters)).sort(comparePacketOrder);
}

const roundName = r => (/^\d+$/.test(r) ? `Round ${r}` : r);
let drawn = '', answers = true;

// bank: {comp, questions, byId, loading} or null while it loads
export function drawList(bank) {
  const want = parseList(location.hash.split('?')[1]);
  let view = $('#view-list');
  if (!view) $('#main').append(view = el('section', { id: 'view-list', class: 'view' }));
  const list = bank ? listQuestions(want, bank.questions, bank.byId) : [];
  const waiting = !bank || (bank.loading && (want.ids.length ? list.length < want.ids.length : !list.length));
  const sig = `${location.hash}|${bank?.comp}|${list.length}|${waiting}`;
  if (sig === drawn && view.childElementCount) return;
  drawn = sig;
  const title = want.ids.length ? 'Questions read' : [setName(want.set), want.round && roundName(want.round)].filter(Boolean).join(', ');
  const toggle = el('button', { class: 'btn small', type: 'button', onclick: () => { answers = !answers; show(); } });
  const show = () => { view.classList.toggle('no-answers', !answers); toggle.textContent = answers ? 'Hide answers' : 'Show answers'; };
  const body = el('div', { class: 'pl-body' });
  view.replaceChildren(el('div', { class: 'pl' }, el('div', { class: 'pl-head' }, el('h1', {}, title || 'Questions'), list.length ? toggle : ''), body));
  show();
  if (!list.length) { body.append(el('p', { class: 'empty-state' }, waiting ? 'Loading…' : 'No questions here.')); return; }

  // a toss-up and its bonus go in one box
  const groups = [];
  for (const q of list) {
    const last = groups.at(-1), t = last?.[0];
    if (q.type === 'bonus' && last?.length === 1 && t?.type === 'tossup' && (want.ids.length || (t.round === q.round && t.num === q.num))) last.push(q);
    else groups.push([q]);
  }
  const item = (q, n) => el('div', { class: 'pl-q' }, tagNode(q.type === 'bonus' ? 'B' : 'TU', n),
    el('div', {}, el('p', { class: 'pl-sub' }, q.subject), el('div', { class: 'pl-text', html: tokensHtml(tokenize(q)) }),
      q.image ? el('img', { class: 'pl-pic', src: q.image, alt: '', loading: 'lazy' }) : '',
      el('p', { class: 'pl-ans', html: q.choices && q.answerLetter ? `${q.answerLetter}) ${richText(q.answerText)}` : richText(q.answer) })));
  let i = 0, round = null;
  const more = () => {
    if (drawn !== sig) return;
    const part = document.createDocumentFragment();
    for (const end = Math.min(groups.length, i + CHUNK); i < end; i++) {
      const g = groups[i];
      if (!want.ids.length && !want.round && g[0].round !== round) part.append(el('h2', {}, roundName(round = g[0].round) || 'Questions'));
      part.append(el('div', { class: 'pl-group' }, g.map(q => item(q, want.ids.length ? i + 1 : q.num))));
    }
    body.append(part);
    if (i < groups.length) setTimeout(more, 0);
  };
  more();
}
