import { escapeHtml } from './util.js';

// Split question text into reading tokens. $...$ math stays as a single token,
// newlines become line breaks, and multiple-choice options start on their own line.
// Token shape: { t: string, m?: true (math), br?: true (newline before), lab?: true (choice label),
//   key?: true (a direction word of an ordering question, shown highlighted) }
export function tokenize(q) {
  const out = [];
  pushText(out, q.question);
  markKeyWords(out, q.question);
  if (q.choices) {
    q.choices.forEach((c, i) => {
      if (!c) return;
      out.push({ t: `${'WXYZ'[i]})`, br: true, lab: true });
      pushText(out, c);
    });
  }
  return out;
}

// $...$ is math; \$ is a literal dollar sign ("costs \$5"). A closing $ can't follow a backslash.
export const MATH_SPLIT = /((?<!\\)\$[^$]*[^$\\]\$)/g;
const isMath = p => /^\$[^$]*[^$\\]\$$/.test(p) && !p.startsWith('\\');
const unescapeDollars = s => s.replace(/\\\$/g, '$');

function pushText(out, text) {
  const lines = String(text || '').split(/\r?\n/);
  lines.forEach((line, li) => {
    let first = true;
    let joined = false;   // the next token touches the one before it ("N$_{2}$", "$x^{2}$-")
    for (const part of line.split(MATH_SPLIT)) {
      if (!part) continue;
      if (isMath(part)) {
        const t = tok(part, li > 0 && first, true);
        if (joined) t.glue = true;
        out.push(t);
        first = false;
        joined = true;
        continue;
      }
      const words = unescapeDollars(part).split(/(\s+)/);
      words.forEach((w, wi) => {
        if (!w) return;
        if (/^\s+$/.test(w)) { joined = false; return; }
        const t = tok(w, li > 0 && first, false);
        if (joined && wi === 0) t.glue = true;
        out.push(t);
        first = false;
        joined = true;
      });
    }
  });
}

// Ordering questions ("Rank the following ... in order of increasing ..."): the direction
// words are easy to miss, so their tokens get `key: true` and show highlighted.
const ORDER_PLAIN = /\b(?:order(?:s|ed|ing)?|rank(?:s|ed|ing)?|arrang\w*|sort(?:s|ed)?)\b/i;
// Uses of "order" that aren't asking for an ordering.
const NOT_ORDERING = /\bin order (?:to|for)\b|\border of magnitude\b|\b(?:\w+-|zero|first|second|third|reaction|bond|higher|lower|leading)\s*order\b|\border of (?:the )?reaction\b|\b(?:what|the|overall|kinetic) order\b(?! of (?:increasing|decreasing))/gi;
const FROM_TO = String.raw`(?:least|most|first|last|\w{2,}est)`;
const KEY_PHRASES = [
  /\b(?:increasing|decreasing|ascending|descending|chronological|reverse(?= (?:order|chronological|alphabetical|numerical)))\b/g,
  // "lowest to highest", "least to greatest", "longest mean lifetime to shortest"
  new RegExp(String.raw`\b${FROM_TO}(?: \w+){0,3}? to (?:the )?(?:(?:most|least) [a-z][\w-]*|${FROM_TO})\b`, 'g'),
];
export function isOrderingQuestion(text) {
  const s = String(text || '').replace(MATH_SPLIT, ' ').replace(NOT_ORDERING, ' ');
  return ORDER_PLAIN.test(s) || new RegExp(String.raw`\bfrom (?:the )?${FROM_TO}(?: \w+){0,3}? to\b`, 'i').test(s);
}
// Select-all and ordering questions with a numbered list ("1) Pith 2) Xylem 3) Phloem", or
// I) II) III)): on touch screens they're answered by tapping the numbers (js/game-view.js).
// → { mode: 'order' | 'all', n, roman } or null.
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
const SELECT_STEM = /\ball\b|\bof the following\b[^.?]*\bwhich\b|\bwhich\b[^.?]*\bof the following\b|\bidentify (?:\w+ )?of the following\b/i;
const NOT_SELECT = /\banswer the following\b|\bfor each of the following\b|\bfollowing (?:\w+ )?questions\b/i;
export function listLabels(text) {
  const s = String(text || '').replace(MATH_SPLIT, m => ' '.repeat(m.length));
  const re = /(^|[\s;:,])(\(?)(\d{1,2}|[IVX]{1,4})([).])(?=\s|$)/g;
  const found = [];
  let m;
  while ((m = re.exec(s))) {
    const roman = !/\d/.test(m[3]);
    const v = roman ? ROMAN.indexOf(m[3]) + 1 : +m[3];
    if (v > 0) found.push({ v, roman, d: m[2] + m[4], at: m.index + m[1].length });
  }
  const first = found.find(f => f.v === 1);
  if (!first) return null;
  let n = 1;
  for (const f of found) if (f.at > first.at && f.v === n + 1 && f.roman === first.roman && f.d === first.d) n++;
  return n >= 2 && n <= ROMAN.length ? { n, roman: first.roman, start: first.at } : null;
}
export function listPick(q) {
  if (!q || q.format === 'mc' || q.choices?.some?.(Boolean)) return null;
  const text = String(q.question || '');
  const L = listLabels(text);
  if (!L) return null;
  const stem = text.slice(0, L.start).replace(MATH_SPLIT, ' ');
  const mode = isOrderingQuestion(stem) ? 'order'
    : SELECT_STEM.test(stem) && !NOT_SELECT.test(stem) ? 'all' : null;
  return mode ? { mode, n: L.n, roman: L.roman } : null;
}
// A question's tokens with the words masked (same widths, roughly): room players get this to
// hold the question's space on screen before it's read. Math stays (it sets line heights).
const maskChar = c => /[ijlftr]/.test(c) ? 'i' : /[mw]/.test(c) ? 'm' : /[a-z]/.test(c) ? 'n'
  : /[IJ]/.test(c) ? 'I' : /[MW]/.test(c) ? 'M' : /[A-Z]/.test(c) ? 'N' : /[0-9]/.test(c) ? '0' : c;
export function maskTokens(tokens) {
  return tokens.map(t => (t.m || t.lab || t.intro ? t : { ...t, t: [...t.t].map(c => (/[A-Za-z0-9]/.test(c) ? maskChar(c) : c)).join('') }));
}

// The answer typed for a list of picked numbers (1-based): "2, 1, 3", "I, III", or "None".
export function pickAnswer(pick, nums) {
  if (!nums.length) return pick.mode === 'all' ? 'None' : '';
  return nums.map(k => (pick.roman ? ROMAN[k - 1] : String(k))).join(', ');
}

function markKeyWords(tokens, text) {
  if (!isOrderingQuestion(text)) return;
  // the words, lowercased without punctuation, joined by single spaces; math stays out
  let line = '';
  const at = [];
  // only the question's own words, not the list of things to order ("2) Ascending loop of Henle")
  let end = tokens.findIndex((t, i) => i > 0 && /^\(?(?:1|I)[).:]$/.test(t.t));
  if (end < 0) end = tokens.length;
  tokens.slice(0, end).forEach((t, i) => {
    const w = t.m ? '' : t.t.toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (!w) { line += '| '; return; }
    at.push([line.length, line.length + w.length, i]);
    line += `${w} `;
    if (/[.,;:?!)\]]$/.test(t.t)) line += '| ';   // phrases don't run past punctuation
  });
  for (const re of KEY_PHRASES) {
    for (const m of line.matchAll(re)) {
      const a = m.index, b = a + m[0].length;
      for (const [s, e, i] of at) if (s < b && e > a) tokens[i].key = true;
    }
  }
}

function tok(t, br, m) {
  const o = { t };
  if (br) o.br = true;
  if (m) o.m = true;
  return o;
}

// Milliseconds to show a token at the given words-per-minute.
// The moderator's lead-in, read before the question: "Physics, Toss-up, Short answer".
// These tokens fill the header (with its subject colors) instead of the question text.
export function introTokens(q) {
  return [
    { t: q.subject, intro: 'subject' },
    { t: q.type === 'bonus' ? (q.image ? 'Visual bonus' : 'Bonus') : (q.image ? 'Visual toss-up' : 'Toss-up'), intro: 'kind' },
    { t: q.format === 'mc' ? 'Multiple choice' : 'Short answer', intro: 'format' },
  ];
}

export function tokenDelay(token, wpm) {
  const base = 60000 / Math.max(60, wpm);
  if (token.intro) return base * (token.t.split(/\s+/).length + 0.8);
  let f = 1;
  if (token.m) f = 1.8;
  else if (token.t.length > 9) f = 1.25;
  if (/[.?!;:]$/.test(token.t)) f += 0.6;
  if (token.lab) f += 0.5;
  return base * f;
}

export function renderMath(src) {
  const body = src.replace(/^\$|\$$/g, '');
  if (typeof window !== 'undefined' && window.katex) {
    try { return window.katex.renderToString(body, { throwOnError: false }); } catch { /* fall through */ }
  }
  return `<span class="math-raw">${escapeHtml(body)}</span>`;
}

export function tokenHtml(token) {
  let inner;
  if (token.key && !token.m) {
    const [, word, punct] = token.t.match(/^(.*?)([.,;:?!)\]]*)$/);   // "abundant:" → the colon stays plain
    inner = `<mark class="key">${escapeHtml(word)}</mark>${escapeHtml(punct)}`;
  } else inner = token.m ? renderMath(token.t) : escapeHtml(token.t);
  if (token.lab) return `<span class="choice-label">${inner}</span>`;
  return inner;
}

// The space between two words: inside the highlight when both are part of one key phrase.
export function spaceHtml(prev, t) {
  return prev?.key && t?.key && !/[.,;:?!)\]]$/.test(prev.t) ? '<mark class="key key-gap"> </mark>' : ' ';
}

// Render tokens as HTML. Choice lines are wrapped so they can be styled as a list.
export function tokensHtml(tokens) {
  let html = '';
  tokens = tokens.filter(t => !t.intro);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.br) html += t.lab ? '<br class="choice-break">' : '<br>';
    else if (i > 0 && !t.glue) html += spaceHtml(tokens[i - 1], t);
    html += `<span class="w">${tokenHtml(t)}</span>`;
  }
  return html;
}

// Render plain text that may contain $math$ (answers, database view).
export function richText(text) {
  return String(text || '').split(MATH_SPLIT)
    .map(p => isMath(p) ? renderMath(p) : escapeHtml(unescapeDollars(p)).replace(/\n/g, '<br>'))
    .join('');
}

// Plain-text version of a question for summaries and searches ("$\\sqrt{144}$" → "√144",
// "$\\frac{x+1}{2}$" → "(x+1)/2"). Nothing is dropped: a command with no symbol here keeps
// its name ("\\ln" → "ln"), and text outside $...$ stays exactly as written.
const SYMBOLS = {
  times: '×', cdot: '·', pm: '±', mp: '∓', div: '÷', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠',
  approx: '≈', equiv: '≡', sim: '∼', propto: '∝', infty: '∞', partial: '∂', nabla: '∇', int: '∫', oint: '∮',
  sum: 'Σ', prod: 'Π', to: '→', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒', leftrightarrow: '↔',
  rightleftharpoons: '⇌', circ: '∘', degree: '°', hbar: 'ℏ', ell: 'ℓ', ldots: '…', cdots: '⋯', dots: '…',
  lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', langle: '⟨', rangle: '⟩', in: '∈', cup: '∪', cap: '∩',
  subset: '⊂', angle: '∠', perp: '⊥', parallel: '∥', prime: '′', AA: 'Å', angstrom: 'Å',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η',
  theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π',
  rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
};
const ACCENTS = { hat: '̂', bar: '̄', dot: '̇', ddot: '̈', vec: '⃗', tilde: '̃', overline: '̄' };
const UNWRAP = new Set(['text', 'mathrm', 'textrm', 'textit', 'textbf', 'mathbf', 'mathit', 'mathbb', 'mathcal', 'operatorname', 'ce', 'mbox', 'boldsymbol', 'displaystyle']);
// Wrap in parentheses unless it is one number, one name or one symbol: "x+1" → "(x+1)".
const group = s => (/^\s*(?:[A-Za-z0-9.]+|.)\s*$/u.test(s) ? s.trim() : `(${s.trim()})`);
export function plainMath(src) {
  const s = String(src);
  let out = '';
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === '\\') {
      const cmd = s.slice(i + 1).match(/^[a-zA-Z]+/)?.[0];
      if (!cmd) {                                        // "\," "\;" "\!" spacing; "\{" "\%" literals
        const ch = s[i + 1] ?? '';
        out += /[,;:! ]/.test(ch) ? ' ' : ch;
        i += 2;
        continue;
      }
      i += cmd.length + 1;
      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
        const [a, j] = argAt(s, i), [b, k] = argAt(s, j);
        out += `${group(plainMath(a))}/${group(plainMath(b))}`;
        i = k;
      } else if (cmd === 'binom') {
        const [a, j] = argAt(s, i), [b, k] = argAt(s, j);
        out += `C(${plainMath(a)}, ${plainMath(b)})`;
        i = k;
      } else if (cmd === 'sqrt') {
        let n = '';
        if (s[i] === '[') {
          const close = s.indexOf(']', i);
          n = close > i ? s.slice(i + 1, close) : '';
          if (close > i) i = close + 1;
        }
        const [a, j] = argAt(s, i);
        const root = { 2: '√', 3: '∛', 4: '∜' }[plainMath(n).trim() || 2];
        out += `${root ?? `${group(plainMath(n))}-th root of `}${group(plainMath(a))}`;
        i = j;
      } else if (cmd === 'ket' || cmd === 'bra') {
        const [a, j] = argAt(s, i);
        out += cmd === 'ket' ? `|${plainMath(a)}⟩` : `⟨${plainMath(a)}|`;
        i = j;
      } else if (ACCENTS[cmd]) {
        const [a, j] = argAt(s, i);
        out += plainMath(a) + ACCENTS[cmd];
        i = j;
      } else if (UNWRAP.has(cmd)) {
        if (s.slice(i).trimStart()[0] === '{') {
          const [a, j] = argAt(s, i);
          out += plainMath(a);
          i = j;
        }
      } else if (cmd === 'left' || cmd === 'right' || cmd === 'big' || cmd === 'Big' || cmd === 'bigg' || cmd === 'Bigg') {
        if (s[i] === '.') i++;                           // "\right." is no delimiter
      } else if (cmd === 'quad' || cmd === 'qquad') {
        out += ' ';
      } else {
        out += SYMBOLS[cmd] ?? cmd;                      // \ln, \sin, \lim, \readas...: keep the name
        if (!SYMBOLS[cmd] && /^[A-Za-z0-9]/.test(s[i] ?? '')) out += ' ';
      }
    } else if (c === '^' || c === '_') {
      const [a, j] = argAt(s, i + 1);
      const inner = plainMath(a);
      out += c === '^' && /^\s*∘\s*$/.test(inner) ? '°' : c + group(inner);
      i = j;
    } else if (c === '{' || c === '}') {
      i++;
    } else if (c === '~') {                              // "0.5~\text{N}": a space
      out += ' ';
      i++;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}
export function plainText(text) {
  return String(text || '')
    .replace(/(?<!\\)\$([^$]*[^$\\])\$/g, (_, m) => plainMath(m))
    .replace(/\\\$/g, '$')
    .replace(/\s+/g, ' ')
    .trim();
}

// ── Text to speech ──────────────────────────────────────────────────────
const GREEK = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lambda', 'mu', 'nu', 'xi', 'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'chi', 'psi', 'omega',
  'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi', 'Sigma', 'Phi', 'Psi', 'Omega'];
// Symbols with a word of their own; any other command left at the end is skipped.
const SAY_SYMBOL = {
  div: 'divided by', approx: 'approximately', rightleftharpoons: 'in equilibrium with', leftrightarrow: 'in equilibrium with',
  partial: 'partial', nabla: 'del', in: 'in', propto: 'proportional to', max: 'max', min: 'min',
};

// LaTeX structures read as words, with nested braces handled: fractions, roots, integrals,
// sums, limits, binomials, accents. What's left (powers, subscripts, symbols) is read below.
const ROOTS = { 2: 'square', 3: 'cube', 4: 'fourth', 5: 'fifth' };
const FUNCS = { sin: 'sine', cos: 'cosine', tan: 'tangent', sec: 'secant', csc: 'cosecant', cot: 'cotangent', arcsin: 'arcsine', arccos: 'arccosine', arctan: 'arctangent', sinh: 'hyperbolic sine', cosh: 'hyperbolic cosine', tanh: 'hyperbolic tangent', ln: 'natural log', log: 'log', exp: 'exp', det: 'determinant' };
function braced(s, i) {                                  // s[i] is '{': [inside, index after '}']
  for (let d = 0, j = i; j < s.length; j++) {
    if (s[j] === '{') d++;
    else if (s[j] === '}' && --d === 0) return [s.slice(i + 1, j), j + 1];
  }
  return [s.slice(i + 1), s.length];
}
function argAt(s, i) {
  while (s[i] === ' ') i++;
  if (s[i] === '{') return braced(s, i);
  const cmd = s.slice(i).match(/^\\[a-zA-Z]+/);
  if (cmd) return [cmd[0], i + cmd[0].length];
  return [s[i] || '', i + 1];
}
function sayStructure(s, chem) {
  let out = '';
  for (let i = 0; i < s.length;) {
    if (s[i] === '^' && s[i + 1] === '{') {
      const [a, j] = braced(s, i + 1);
      out += /[\\^]/.test(a) ? ` to the ${speakMath(a)} ` : `^{${a}}`;   // 3^{3^{3}}: "3 to the 3 cubed"
      i = j; continue;
    }
    const cmd = s[i] === '\\' && s.slice(i).match(/^\\([a-zA-Z]+|[,;:! ])/);
    if (!cmd) { out += s[i++]; continue; }
    const name = cmd[1];
    let j = i + cmd[0].length, a, b;
    const S = t => sayStructure(t, chem);
    if (name === 'frac' || name === 'dfrac' || name === 'tfrac') { [a, j] = argAt(s, j); [b, j] = argAt(s, j); out += ` ${S(a)} over ${S(b)} `; }
    else if (name === 'binom') { [a, j] = argAt(s, j); [b, j] = argAt(s, j); out += ` ${S(a)} choose ${S(b)} `; }
    else if (name === 'sqrt') {
      let n = '';
      if (s[j] === '[') { const k = s.indexOf(']', j); n = s.slice(j + 1, k); j = k + 1; }
      [a, j] = argAt(s, j);
      out += ` the ${n ? (ROOTS[n] || `${n}th`) : 'square'} root of ${S(a)} `;
    } else if (/^(int|sum|prod|lim)$/.test(name)) {
      let lo = '', hi = '';
      for (let k = 0; k < 2; k++) {
        while (s[j] === ' ') j++;
        if (s[j] === '_') [lo, j] = argAt(s, j + 1);
        else if (s[j] === '^') [hi, j] = argAt(s, j + 1);
      }
      if (name === 'lim') out += ` the limit as ${S(lo.replace(/\\to|\\rightarrow|→/g, ' approaches '))} of `;
      else out += ` the ${{ int: 'integral', sum: 'sum', prod: 'product' }[name]}${lo ? ` from ${S(lo)}` : ''}${hi ? ` to ${S(hi)}` : ''} of `;
    } else if (/^(dot|ddot|hat|vec|bar|overline)$/.test(name)) {
      [a, j] = argAt(s, j);
      out += name === 'vec' ? ` vector ${S(a)} ` : ` ${S(a)} ${{ dot: 'dot', ddot: 'double dot', hat: 'hat', bar: 'bar', overline: 'bar' }[name]} `;
    } else if (/^(text|mathrm|operatorname|mathbf|mathit)$/.test(name)) { [a, j] = argAt(s, j); out += ` ${a} `; }
    else if (FUNCS[name]) out += ` ${FUNCS[name]} `;
    else if (/^(left|right|displaystyle|quad|qquad|langle|rangle|rfloor|rceil|[,;:! ])$/.test(name)) out += ' ';
    else if (name === 'lfloor') out += ' the floor of ';
    else if (name === 'hbar') out += ' h bar ';
    else if (name === 'pm') out += ' plus or minus ';
    else if (/^(cdots|ldots|dots)$/.test(name)) out += ' and so on ';
    else if (/^(to|rightarrow)$/.test(name)) out += chem ? ' yields ' : ' to ';
    else if (name === 'prime') out += ' prime ';
    else if (name === 'equiv') out += chem ? ' triple bond ' : ' is congruent to ';
    else if (Object.hasOwn(SAY_SYMBOL, name)) out += ` ${SAY_SYMBOL[name]} `;
    else out += cmd[0];                                   // \pi, \times, \le ...: read below
    i = j;
  }
  return out;
}

// How a math expression should sound: "$3x^2$" → "3 x squared", "$\frac{1}{2}$" → "1 over 2".
export function speakMath(src) {
  let m = String(src).replace(/^\$|\$$/g, '').replace(/~|\\[{} ]/g, ' ').replace(/\\%/g, '%')   // "5~\text{N}", "\{1, 2\}"
    .replace(/\\var(epsilon|theta|phi|rho|sigma|pi|kappa)\b/g, '\\$1');
  m = sayStructure(sayDegreesAndCharges(m), /\\(text|mathrm)\{/.test(m) || /→/.test(m))
    .replace(/'/g, ' prime ')
    .replace(/→/g, ' yields ');
  m = m
    .replace(/\^\{?2\}?(?![\d])/g, ' squared ')
    .replace(/\^\{?3\}?(?![\d])/g, ' cubed ')
    .replace(/\^\{([^{}]*)\}/g, ' to the $1 ')
    .replace(/\^(-?\w+)/g, ' to the $1 ')
    .replace(/_\{([^{}]*)\}/g, ' $1 ')
    .replace(/_\s*(\w)/g, ' $1 ')
    .replace(/\\(times|cdot)/g, ' times ')
    .replace(/\\(le|leq)\b/g, ' less than or equal to ')
    .replace(/\\(ge|geq)\b/g, ' greater than or equal to ')
    .replace(/\\(ne|neq)\b/g, ' not equal to ')
    .replace(/\\infty/g, ' infinity ')
    .replace(new RegExp(`\\\\(${GREEK.join('|')})\\b`, 'g'), ' $1 ')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[{}_]/g, ' ')
    .replace(/=/g, ' equals ')
    .replace(/\+/g, ' plus ')
    .replace(/(\s|^)-(?=\s*\d|\s*[a-z])/gi, '$1 minus ')
    .replace(/\s-\s/g, ' minus ')
    .replace(/</g, ' less than ')
    .replace(/>/g, ' greater than ')
    .replace(/\//g, ' over ');
  return m.replace(/\s+/g, ' ').trim();
}

// Degree signs and ion charges, in LaTeX or plain text:
//   "30^{\circ}C", "30°C", "45^{o}" -> "30 degrees Celsius", "45 degrees"
//   "\Delta H^{\circ}", "E^{o}"     -> "Delta H naught", "E naught" (standard state)
//   "Fe^{3+}", "Fe^3+", "SO_{4}^{2-}", "F^{-}" -> "Fe 3 plus", "SO 4 2 minus", "F minus"
// (an exponent stays an exponent: "x^2 + 1", "10^{-34}", "2^{10}+1")
const DEG = String.raw`(?:\^\s*\{\s*(?:\\circ|o|\\degree)\s*\}|\^\s*(?:\\circ|\\degree)(?![A-Za-z])|\^o(?![A-Za-z])|\\degree(?![A-Za-z])|°)`;
const DEG_RE = new RegExp(`([0-9A-Za-z)}]?)\\s*${DEG}\\s*(?:\\\\text\\{\\s*([CFK])\\s*\\}|\\\\mathrm\\{\\s*([CFK])\\s*\\}|([CFK])(?![A-Za-z]))?`, 'g');
const SCALE = { C: 'Celsius', F: 'Fahrenheit', K: 'kelvin' };
export function sayDegreesAndCharges(src) {
  return String(src)
    .replace(DEG_RE, (all, prev, t1, t2, t3) => {
      const unit = t1 || t2 || t3;
      if (/\d/.test(prev) || unit) return `${prev} degrees${unit ? ` ${SCALE[unit]}` : ''} `;
      if (/[A-Za-z)}]/.test(prev)) return `${prev} naught `;           // ΔH°, E°: standard state
      return `${prev} degrees `;
    })
    // a charge: digits then a sign, and nothing after it (in braces, or at the end of a word)
    .replace(/\^\s*\{\s*(\d*)\s*([+\-−–])\s*\}/g, (_, n, sign) => ` ${n} ${sign === '+' ? 'plus' : 'minus'} `)
    .replace(/\^(\d*)([+\-−–])(?=$|[\s,.;:)\]?!])/g, (_, n, sign) => ` ${n} ${sign === '+' ? 'plus' : 'minus'} `);
}

export function spokenForm(token) {
  if (token.intro) return `${token.t},`;
  if (token.m) return speakMath(token.t);
  if (token.lab) return `${token.t.replace(')', '')},`;
  return token.t;
}

// Pronunciation guides ("[pair-EN-kih-ma]", "(BOW-fort)", "[TOHL-muhn OH-pen-high-muhr ]")
// tell a human reader how to say the word before them. Browser voices can't take phonetic
// hints, but they read a plain respelling well, so the guide (in lowercase: some voices spell
// out capitals) is said in place of the word. Reading guides ("[read as: 3 x squared]",
// "(read: big O of n)") are kept: they say how to read math aloud.
const READING_WORDS = /\b(read|reads|as|the|of|over|times|squared|cubed|minus|plus|equals|to|and|or|prime|naught|sub|super|power|root|quantity|accept|do|not|i\.e|e\.g|see|note)\b/i;
function isPronunciation(open, inner) {
  const body = inner.trim();
  // (only whole words count as reading words: "see" in "uh-SEE-tic" is a syllable)
  if (!body || !/^[A-Za-z’' -]+$/.test(body) || body.split(/\s+/).some(w => !w.includes('-') && READING_WORDS.test(w))) return false;
  if (/^(?:[IVX]+|[A-Z]{1,4})$/.test(body)) return false;              // iron (III), (ABA)
  const caps = /(^|[\s-])[A-Z]{2,}(?=$|[\s-])/.test(body);        // a stressed syllable: "EN", "BOW"
  const hyphens = (body.match(/-/g) || []).length;
  // 'weak': "(deelz-ahl-der)" or "(non-polar)" in parentheses. Only used when it plainly fits
  // the word before it; otherwise the text is read as written.
  return open === '[' ? caps || hyphens >= 1 : (caps || hyphens >= 2 ? true : hyphens >= 1 ? 'weak' : false);
}
// Words a span may hold beyond the guide's own word count: particles ("de", "van't"), the
// first half of a split hyphenated word ("Diels-"), an oxidation state ("(II)").
const PARTICLES = /^(de|du|da|di|del|della|van|van[’']t|von|der|den|ter|ten|le|la|du|st\.?)$/i;
const extraWord = (t, next) => (PARTICLES.test(t) && /^[A-Z]/.test(next || '')) || /-$/.test(t) || /^\(?[IVX]+\)?[,.;:]?$/.test(t);

// Characters a voice can choke on (a stray NUL stops some voices mid-word) or reads oddly.
const LIGS = { 'ﬀ': 'ff', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬃ': 'ffi', 'ﬄ': 'ffl', 'ﬅ': 'ft', 'ﬆ': 'st' };
export function speakableText(s) {
  return sayGreek(sayDegreesAndCharges(String(s || ''))).replace(/[ﬀ-ﬆ]/g, c => LIGS[c] || '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\ue000-\uf8ff]/g, '');
}

// Greek letters in plain text ("r = sin(2θ)", "α-helix", "ΔH") are said by name: some voices said
// "Greek small letter theta" (report #68). After a number, Ω is ohms and μ before a unit is micro.
const GREEK_SAY = {
  α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'epsilon', ϵ: 'epsilon', ζ: 'zeta', η: 'eta', θ: 'theta', ι: 'iota',
  κ: 'kappa', λ: 'lambda', μ: 'mu', ν: 'nu', ξ: 'xi', π: 'pi', ρ: 'rho', σ: 'sigma', ς: 'sigma', τ: 'tau', υ: 'upsilon',
  φ: 'phi', ϕ: 'phi', χ: 'chi', ψ: 'psi', ω: 'omega', Γ: 'gamma', Δ: 'delta', Θ: 'theta', Λ: 'lambda', Ξ: 'xi', Π: 'pi',
  Σ: 'sigma', Φ: 'phi', Ψ: 'psi', Ω: 'omega', '∆': 'delta', 'µ': 'mu', 'Ω': 'omega',
};
const MICRO = { m: 'meter', g: 'gram', L: 'liter', l: 'liter', s: 'second', F: 'farad', C: 'coulomb', A: 'amp',
  V: 'volt', N: 'newton', J: 'joule', W: 'watt', T: 'tesla', H: 'henry', M: 'molar', mol: 'mole' };
// "5 Ω" → "5 ohms", "1 kΩ" → "1 kilohm", "9.6 μF" → "9.6 microfarads" (number = what comes before the unit)
function unitName(unit, number) {
  const one = /(^|[^\d.])1$/.test(number);
  const name = unit.endsWith('Ω') ? `${{ k: 'kil', M: 'meg' }[unit[0]] || ''}ohm` : `micro${MICRO[unit.slice(1)]}`;
  return one || name.endsWith('molar') ? name : name.replace(/y$/, 'ie') + 's';
}
const UNIT_TOKEN = /^([kM]?Ω|μ(?:mol|[mgLlsFCAVNJWTHM]))([,.;:)?!]*)$/;
function sayGreek(s) {
  if (!/[α-ωϵϕΓΔΘΛΞΠΣΦΨΩ∆µΩ]/.test(s)) return s;
  s = s.replace(/µ/g, 'μ').replace(/Ω/g, 'Ω');
  return s
    .replace(/(\d+(?:\.\d+)?)\s*([kM]?Ω|μ(?:mol|[mgLlsFCAVNJWTHM]))(?![A-Za-z])/g, (_, d, u) => `${d} ${unitName(u, d)}`)
    .replace(/[α-ωϵϕΓΔΘΛΞΠΣΦΨΩ∆µΩ]/g, (c, at, str) => {
      const name = GREEK_SAY[c];
      if (!name) return c;
      return `${at > 0 && /[A-Za-z0-9]/.test(str[at - 1]) ? ' ' : ''}${name}${/[A-Za-z0-9]/.test(str[at + 1] || '') ? ' ' : ''}`;
    });
}

// A guide or list respelling as the voice should get it. Voices read each hyphenated piece
// as a word, and spell out pieces that don't look like English ("sih" -> "S I H"), so:
//  - short vowels written "ih", "eh", "uh" take the next consonant, which keeps them short
//    and readable: "sih-LISH-us" -> "sil-lish-us", "BRASS-ih-kuh" -> "brass-ick-ka"
//  - a final "uh" is written "a" ("PLAY-shuh" -> "play-sha"); a final "ih" is "ee"
//  - a lone capital is a letter name ("one-C", and "A-con" starts with "ay")
//  - everything else is lowercase, since some voices spell out capitalized pieces
//  - a lone lowercase consonant joins the piece before ("AL-kye-n" -> "al-kyen")
export function sayRespelling(guide) {
  return String(guide).trim().replace(/[’']/g, '').split(/\s+/).map(word => {
    const parts = word.split('-').filter(Boolean);
    if (parts.length > 1 && parts.every(p => p.length === 1)) return parts.join(' ').toLowerCase();   // "p-k-a": letters
    const ps = [];
    for (const p of parts) {
      if (ps.length && /^[^aeiouyA-Z]$/.test(p)) ps[ps.length - 1] += p; else ps.push(p);
    }
    return ps.map((p, k) => {
      if (/^[A-Z]$/.test(p)) return p;
      let syl = p.toLowerCase();
      const next = (ps[k + 1] || '').toLowerCase();
      const onset = (next.match(/^(sh|ch|th|ph|zh|[^aeiouy])/) || [''])[0];
      if (/(^|[^aeiou])(ih|eh|uh)$/.test(syl)) {
        if (/^[rwyh]/.test(onset)) {
          // (closing with r, w, y or h would change the vowel: "puh-REN" stays)
        } else if (onset) {
          const close = onset === 'k' || (onset === 'c' && !/^c[eiy]/.test(next)) ? 'ck' : onset === 'c' ? 's' : onset;
          syl = syl.slice(0, -1) + close;                       // "sih" + "lish" -> "sil"
        } else if (k === ps.length - 1 && syl.length > 2) {
          syl = syl.replace(/uh$/, 'a').replace(/ih$/, 'ee');   // "shuh" -> "sha"
        }
      }
      return syl;
    }).join('-');
  }).join(' ');
}

// The site's pronunciation list (data/pronunciations.csv): word -> respelling.
let LEXICON = new Map();
// Respellings (packet guides and the list) are off for now: too many pieces were spelled out
// letter by letter. Off, the voice says the word as written and skips its guide.
let RESPELL = false;
export function useRespellings(on) { RESPELL = !!on; }
export function setPronunciations(csvText) {
  const map = new Map();
  for (const line of String(csvText || '').split(/\r?\n/)) {
    const m = line.match(/^\s*([^#,\s][^,]*?)\s*,\s*([^,]+?)\s*$/);
    if (m && m[1].toLowerCase() !== 'word') map.set(m[1].toLowerCase(), sayRespelling(m[2]));
  }
  LEXICON = map;
  return map.size;
}

// "Cepheids," -> "sef-ee-idz," (plurals and possessives of listed words too).
const WORD_CH = 'A-Za-zÀ-ÿ';
function fromLexicon(text) {
  if (!LEXICON.size) return null;
  const m = String(text).match(new RegExp(`^([^${WORD_CH}]*)([${WORD_CH}][${WORD_CH}'’-]*[${WORD_CH}])([^${WORD_CH}]*)$`));
  if (!m) return null;
  const [, pre, word, post] = m;
  const look = w => {
    const poss = /['’]s$/.test(w) ? 's' : '';                         // "Euler’s" -> "oy-lers"
    const k = w.toLowerCase().replace(/['’]s$/, '');
    if (LEXICON.has(k)) return LEXICON.get(k) + poss;
    if (/s$/.test(k) && LEXICON.has(k.slice(0, -1))) return LEXICON.get(k.slice(0, -1)) + 's';
    return null;
  };
  const whole = look(word);
  if (whole) return pre + whole + post;
  if (word.includes('-')) {                                            // "Diels-Alder"
    const parts = word.split('-');
    const said = parts.map(look);
    if (said.some(Boolean)) return pre + parts.map((p, i) => said[i] || p).join(' ') + post;
  }
  return null;
}

// Does a guide's first sound fit the word's first letters? ("nye-DAIR" for Cnidaria, "zy" for xylem)
const SILENT = { cn: 'n', gn: 'n', kn: 'n', pn: 'n', ps: 's', pt: 't', mn: 'n', ct: 't', ph: 'f', rh: 'r', wh: 'w', x: 'z' };
const GUIDE_SILENT = { kn: 'n', gn: 'n', wr: 'r', ph: 'f' };
const ALIKE = { c: 'ks', k: 'c', g: 'j', j: 'hy', p: 'f', w: 'v', v: 'w', s: 'zc', z: 'xs', q: 'k', t: 'c' };
function startsAlike(word, guide) {
  const w = word.toLowerCase().replace(/^[^a-z0-9]+/, '');
  let g = guide.toLowerCase().replace(/^[^a-z]+/, '');
  if (!w || !g) return false;
  if (GUIDE_SILENT[g.slice(0, 2)]) g = GUIDE_SILENT[g.slice(0, 2)] + g.slice(2);   // "knee-ANN-der-thols"
  if (w[0] === 'k' && g[0] === 'n' && w[1] !== 'n') return false;
  if (/^\d/.test(w)) return true;
  if (/^[aeiouy]/.test(w) && /^[aeiouyhw]/.test(g)) return true;          // vowels drift: "eu" = "yoo"
  const two = w.match(/^(cn|gn|kn|pn|ps|pt|mn|ct|ph|rh|wh|x)/);
  if (two && g.startsWith(SILENT[two[1]])) return true;
  if (w.startsWith('ch') && /^(sh|ch|k)/.test(g)) return true;
  return g[0] === w[0] || (ALIKE[w[0]] || '').includes(g[0]);
}
const letterCount = s => (String(s).match(/[A-Za-zÀ-ÿ]/g) || []).length;
// Math written as plain text: numbers, operators, single letters ("x"), "squared"
const mathyText = s => {
  const t = String(s || '').trim();
  if (!t) return false;
  return /[\d=+−–×÷·⋅^*/<>≤≥≪≫≈∝∼≡√∛π|⇌→←∑∏∫α-ωϵϕΓΔΘΛΞΠΣΦΨΩ∆µΩ]|^[()[\]{},]+[.;:]?$|\[[A-Za-z0-9+−-]{1,6}\]|^(?:ln|log|exp|a?(?:sin|cos|tan|sec|csc|cot)h?|arc(?:sin|cos|tan))$|(^|[^A-Za-z])-|-($|[^A-Za-z])|[A-Za-z]\(|^\(?[A-Za-z]{1,2}\)/.test(t) ||
    /^\(?(?:[A-Z][a-z]?){2,}\)?[,.;:]?$/.test(t) ||                     // a formula: HCl, NaOH
    /^\(?[A-Za-z]\)?[,.;:]?$/.test(t) || /^(squared|cubed|sqrt)[,.;:]?$/i.test(t);
};
// A guide with no "READ:" in front: plain words that say math, right after the math ("$\sqrt{3}$
// [square root of three]", "r = sin(2θ) [r equals sine of 2 theta]"; ~600 questions, report #68).
// It is read instead of the math, like a READ guide, so the voice doesn't say both.
const SAYS_MATH = /\b(equals?|squared|cubed|over|times|plus|minus|sine|cosine|tangent|secant|cosecant|cotangent|a?(?:sin|cos|tan)h?|arc(?:sin|cos|tan)|ln|log|logarithm|root|sub|naught|nought|prime|quantity|factorial|divided|fraction|numerator|denominator|integral|derivative|partial|power|modulo|absolute|magnitude|inverse|infinity|alpha|beta|gamma|delta|epsilon|zeta|theta|kappa|lambda|mu|mew|nu|xi|rho|sigma|tau|phi|chi|psi|omega|pi|divides)\b/i;
const saysMath = inner => /^[A-Za-z0-9 ,.'’-]+$/.test(inner.trim()) && SAYS_MATH.test(inner);
// Is this token math the guide could be about? A lone "a" or "I" is a word unless the guide says it.
const mathToken = (tok, guideWords) => !!tok && !tok.intro && !tok.lab &&
  (tok.m || (mathyText(tok.t) && !(/^[aA][,.;:]?$/.test(tok.t) && !guideWords.has('a')) &&
    !(/^I[,.;:]?$/.test(tok.t) && !guideWords.has('i') && !guideWords.has('one'))));
const DIGIT_WORDS = { zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' };
// The math a guide covers starts where the guide does: "f(x) = $a^{x}$ [a to the x power]" is only
// about $a^{x}$. Found by the guide's first word (past "the"); the whole run when nothing fits.
// ("For $x^{3}$ ≡ 1 (mod 2401) [x cubed is equivalent to 1 modulo 2,401]": a short word that isn't
// math, here "(mod", can sit inside what the guide covers, so a few tokens further back are looked at.)
function guideStart(tokens, start, i, said, rewritten) {
  const first = (said.toLowerCase().match(/[a-z]+|\d+/g) || []).find(w => w !== 'the');
  if (!first) return start;
  const want = DIGIT_WORDS[first] || first;
  const fits = n => {
    const sp = speakableText(spokenForm(tokens[n])).toLowerCase().trim();
    if ((want === 'negative' || want === 'minus') && /^[-−–]/.test(sp)) return true;
    if ((want === 'open' || want === 'quantity') && /^[([]/.test(sp)) return true;
    const w = (sp.match(/[a-z]+|\d+/g) || ['']).find(x => x !== 'the') || '';
    return w === want || (want.length === 1 && w[0] === want && /^\d/.test(w) === /^\d/.test(want));
  };
  for (let n = start; n < i; n++) if (fits(n)) return n;
  // (the farthest fit: "3 $\text{Cu}^{2+}$ + 2 Al → 3 Cu + 2 $\text{Al}^{3+}$ [three C-U two plus ...]"; a word just
  // before the math can be where it starts: "Calcium I (read: calcium one)")
  let found = start;
  for (let n = start - 1; n >= 0 && start - n <= 8; n--) {
    if (tokens[n + 1].br || tokens[n].intro || tokens[n].lab || rewritten(n)) break;
    const math = tokens[n].m || mathyText(tokens[n].t);
    if (fits(n) && (math || n === start - 1)) found = n;
    if (!math && !/^\(?[A-Za-z]{1,3}\)?$/.test(tokens[n].t)) break;
  }
  return found;
}
// A guide in capitals ("[NEGATIVE E SUB A OVER R]"): words in lowercase, which voices read as words
// (some spell out capitals); single letters stay capitals, so "A" is the letter, not "a".
const guideCase = said => (/[a-z]/.test(said) ? said : said.replace(/[A-Z]{2,}/g, w => w.toLowerCase()));

// Remove a bracket that isn't read, keeping what's before and after it.
function dropBracket(out, tokens, i, j, at, close) {
  const before = tokens[i].t.slice(0, at), lastTok = tokens[j].t;
  const after = speakableText(lastTok.slice(lastTok.indexOf(close) + 1));
  for (let m = i; m <= j; m++) out[m] = '';
  out[i] = speakableText(before);
  out[j] = (out[j] ? out[j] + ' ' : '') + after;
}

// One spoken string per token, so speech can restart from the word where reading resumed.
export function spokenTokens(tokens) {
  const out = tokens.map(t => speakableText(spokenForm(t)));
  const base = out.slice();
  const rewritten = n => out[n] !== base[n];             // already said by an earlier guide
  const guided = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.intro || t.m) continue;
    const open = t.t.match(/[[(]/);
    if (!open || open.index > 0 && /[A-Za-z]/.test(t.t[open.index - 1])) {
      // a guide right after the word with no space: "Parenchyma[pair-EN-kih-ma]"
      if (!open) continue;
    }
    // find the closing bracket within the next few tokens
    const close = open[0] === '[' ? ']' : ')';
    let j = i, text = t.t.slice(open.index + 1);
    while (!text.includes(close) && j + 1 < tokens.length && j - i < 80) { j++; text += ' ' + tokens[j].t; }   // (a reading can be long)
    const k = text.indexOf(close);
    if (k < 0) continue;
    const inner = text.slice(0, k);
    // "$3x^2$ [read as: 3 x squared]": the guide is how the math should sound, so it is
    // read instead of the math just before it (rather than both).
    let inner2 = inner;
    // "[read slowly]": an instruction to the reader, not something to say
    if (/^\s*(?:read\s+(?:slowly|carefully|twice|clearly|out\b|digits|each|the\s+letters|letters|individually)|reader[’']?s?\s+note|note\s+to\s+(?:the\s+)?reader)/i.test(inner)) {
      dropBracket(out, tokens, i, j, open.index, close);
      i = j;
      continue;
    }
    let reading = inner.match(/^\s*(?:(?:read|reads|say)\s*(?::|\bas\b\s*:?|\s(?=\S))|pronounced?\s*:?)\s*(.+?)\s*$/i);
    const saidWords = new Set((reading ? reading[1] : inner).toLowerCase().match(/[a-z]+|\d+/g) || []);
    const unmarked = !reading && open[0] === '[' && saysMath(inner) &&
      (mathyText(t.t.slice(0, open.index)) || (!t.t.slice(0, open.index).trim() && !t.br && mathToken(tokens[i - 1], saidWords)));
    if (unmarked) reading = [inner, inner.trim()];
    let sayWord = false;
    if (reading) {
      const before = t.t.slice(0, open.index);
      const lastTok = tokens[j].t;
      const after = lastTok.slice(lastTok.indexOf(close) + 1);
      // What the reading is for: $math$ just before, or math written out in plain text
      // ("x squared + y squared +4x−6y = 0 [READ: x squared plus y squared plus 4 x ...]").
      let start = i;
      if (!before.trim() || mathyText(before)) {
        // (never past a list label like "2)" or the start of a line: those belong to other items)
        while (start > 0 && i - start < 30 && !tokens[start].br) {
          const prev = tokens[start - 1];
          if (!prev.glue && /^\(?(?:\d{1,2}|[IVX]{1,4}|[a-hWXYZ])[).:]$/.test(prev.t)) break;   // ("$O_{2}$(g)" is a phase)
          const joins = unmarked && /^(and|or)$/.test(prev.t) && saidWords.has(prev.t) && start > 1 && mathToken(tokens[start - 2], saidWords);
          if (rewritten(start - 1) || (!joins && !mathToken(prev, saidWords))) break;
          start--;
        }
      }
      // (a stressed syllable in capitals, "cyclo-hex-EEN", would be spelled out: lowercase it)
      const said = guideCase(reading[1]).replace(/\S*[a-z]-[A-Z]{2,}\S*|\S*[A-Z]{2,}-[a-z]\S*/g, w => w.toLowerCase());
      if (start < i) start = guideStart(tokens, start, i, said, rewritten);
      // (an opening bracket just before goes with it: "( $\frac{1}{2}$, $-\frac{1}{4}$) [one-half comma ...]")
      if (start < i && start > 0 && /^[([]$/.test(tokens[start - 1].t) && !rewritten(start - 1)) start--;
      if (unmarked && !(start < i || mathyText(before))) continue;
      // A guide of a word or two for the first symbol of longer math ("γ = 5/3 [gamma]") says only that symbol.
      if (unmarked && start < i - 1 && said.split(/\s+/).length <= 2 &&
          base.slice(start, i).join(' ').split(/\s+/).filter(Boolean).length > said.split(/\s+/).length + 1) {
        const sym = (base[start].toLowerCase().match(/[a-z]+|\d+/) || [''])[0];
        if (sym && sym === (said.toLowerCase().match(/[a-z]+|\d+/) || [''])[0]) {
          out[start] = speakableText(said);
          for (let n = i; n <= j; n++) out[n] = '';
          out[i] = speakableText(`${before} ${after}`.trim());
        }
        i = j;
        continue;
      }
      if (start < i || mathyText(before)) {
        // An equation in one token can start before the guide does: "$g(x)=\sqrt{x(x-7)}$ [square root of ...]"
        // keeps "g(x) equals".
        const firstSaid = (said.toLowerCase().match(/[a-z]+|\d+/g) || []).find(w => w !== 'the');
        const startWords = start < i ? base[start].split(/\s+/) : [];
        const k = firstSaid ? startWords.findIndex(w => w.toLowerCase().replace(/[^a-z0-9]/g, '') === (DIGIT_WORDS[firstSaid] || firstSaid)) : -1;
        const lead = k > 0 && unmarked ? startWords.slice(0, k).join(' ').replace(/(^|\s)the$/i, '').trim() : '';
        for (let n = start; n <= j; n++) out[n] = '';
        if (/\bequals$/.test(lead) && start < i) out[start] = lead;
        // ("The fraction cos2(x) ... [the fraction with numerator ...]": not "the the")
        const prevWord = out.slice(0, i).filter(Boolean).pop() || '';
        const say = /\bthe$/i.test(prevWord) ? said.replace(/^the\s+/i, '') : said;
        out[i] = speakableText(`${mathyText(before) ? '' : before} ${say}${after}`.trim());
        i = j;
        continue;
      }
      // After a word: how to say that word ("chord [READ: kord]"), a pronunciation guide.
      const words = reading[1].split(/\s+/);
      const saying = words.length <= 3 && /^[A-Za-z’' -]+$/.test(reading[1]) && !words.some(w => READING_WORDS.test(w)) && /[A-Za-z]/.test(before || tokens[i - 1]?.t || '');
      if (saying) { sayWord = true; inner2 = reading[1]; }
      else {
        // something else to read out ("[READ: big O of n]" with no math before it): read it
        for (let n = i; n <= j; n++) out[n] = '';
        out[i] = speakableText(`${before} ${said}${after}`.trim());
        i = j;
        continue;
      }
    }
    const kind = sayWord || isPronunciation(open[0], inner);
    if (!kind) continue;
    const before = t.t.slice(0, open.index);            // "Parenchyma" in "Parenchyma[pair-EN-kih-ma]"
    const lastTok = tokens[j].t;
    const after = speakableText(lastTok.slice(lastTok.indexOf(close) + 1).replace(/^-/, ' '));
    if (!RESPELL) {                                      // say the word, skip the guide
      if (kind === 'weak') continue;                     // ("(deelz-ahl-der)" may not be a guide: read as written)
      for (let m = i; m <= j; m++) out[m] = '';
      out[i] = speakableText(before);
      out[j] = (out[j] ? out[j] + ' ' : '') + after;
      i = j;
      continue;
    }
    // The words the guide is for: those just before it whose length fits the guide and whose
    // first sound matches ("Brassica oleracea (BRASS-ih-kuh oh-luh-RAY-see-uh)").
    let said = sayRespelling(inner2);
    const gl = letterCount(inner2), guideWords = said.split(' ').length;
    let best = null;
    for (let n = 0; n <= 4; n++) {                       // n = whole tokens taken from before this one
      const start = i - n;
      if (start < 0) break;
      if (n > 0 && (tokens[start].intro || tokens[start].m || tokens[start].lab)) break;
      const words = [...tokens.slice(start, i).map(x => x.t), before].filter(w => letterCount(w));
      if (words.filter((w, k) => !extraWord(w, words[k + 1])).length > guideWords) break;
      const span = words.join(' ').trim();
      if (!letterCount(span)) continue;
      const ratio = letterCount(span) / Math.max(1, gl);
      if (ratio < 0.45 || ratio > 2.2 || !startsAlike(span, inner2)) continue;
      const score = Math.abs(Math.log(ratio));
      if (!best || score < best.score) best = { start, score };
    }
    // A code, symbol or number just before ("X0 [X-oh]", "(111) [one-one-one]", "Km [kay-emm]",
    // "$R^{2}$ [R-two]"): the guide says how to read it.
    if (!best && kind !== 'weak') {
      const prev = letterCount(before) || /\d/.test(before) ? null : tokens[i - 1];
      const code = x => x.m || /\d|[^\x00-\x7f]/.test(x.t) || letterCount(x.t) <= 3;
      if (before && (/\d|[^\x00-\x7f]/.test(before) || letterCount(before) <= 3)) best = { start: i, score: 1 };
      else if (prev && !prev.intro && !prev.lab && code(prev)) best = { start: i - 1, score: 1 };
    }
    if (!best && (kind === 'weak' || sayWord)) continue;   // doesn't fit a word: read it as written
    for (let m = i; m <= j; m++) out[m] = '';
    if (best) {
      // a word on the site's list is said as listed: the list is checked by ear, guides vary
      const spanText = [...tokens.slice(best.start, i).map(x => x.t), before].join(' ').trim();
      const listed = !/\s/.test(spanText) && fromLexicon(spanText);
      if (listed) said = listed;
      const first = best.start < i ? tokens[best.start].t : before;
      const lead = (first.match(/^[“"‘']*/) || [''])[0];
      for (let m = best.start; m < i; m++) out[m] = '';
      out[best.start] = speakableText(lead) + said;
      for (let m = best.start; m <= j; m++) guided[m] = true;
    } else {
      out[i] = speakableText(before);                     // can't tell which word it's for: say the word
    }
    out[j] = (out[j] ? out[j] + ' ' : '') + after;
    i = j;
  }
  // "2 Ω resistor", "5 μF": a unit after a number ("Ω" alone is omega); "1 Ω [ohm]" says it once
  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i], prev = tokens[i - 1];
    const m = !t.m && !t.intro && !t.lab && out[i] && !prev.m && /\d$/.test(prev.t) && t.t.replace(/µ/g, 'μ').replace(/Ω/g, 'Ω').match(UNIT_TOKEN);
    if (!m) continue;
    out[i] = unitName(m[1], prev.t) + m[2];
    if (/^\[ohms?\]/i.test(tokens[i + 1]?.t || '')) { out[i] += speakableText(tokens[i + 1].t.replace(/^\[ohms?\]/i, '')); out[i + 1] = ''; }
  }
  // "$30^{\circ}$C": the scale is the next token
  for (let i = 0; i + 1 < tokens.length; i++) {
    const m = /degrees\s*$/.test(out[i] || '') && (out[i + 1] || '').match(/^([CFK])([,.;:)?!]*)$/);
    if (m) out[i + 1] = SCALE[m[1]] + m[2];
  }
  // Words on the site's pronunciation list
  for (let i = 0; RESPELL && i < tokens.length; i++) {
    const t = tokens[i];
    if (guided[i] || t.intro || t.m || t.lab || !out[i]) continue;
    const said = fromLexicon(out[i]);
    if (said) out[i] = said;
  }
  sayNumerals(tokens, out, guided);
  return out;
}

// Roman numerals and list labels, said as numbers. Voices guess: "I)" came out as the letter I
// while "II)" was "2" ("I, 2, 3"), and "Topoisomerase VI" as "V" (report #23).
//  - a list label ("1)", "(2)", "I)", "II.") is said "one,", "two,"...
//  - II-XIX in the text is a number ("Topoisomerase VI", "complex III", "nickel (II)"): never
//    "XX" (chromosomes). A lone I, V or X is a variable ("current I", "planet X") unless a word
//    before it makes it a number ("Type I", "Photosystem I", "Factor X") or it's an oxidation
//    state after an element ("copper (I)", "vanadium(V)").
//  - a guide that only says the number again ("complex III [three]") is dropped.
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
  'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const ROMAN_NUMS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV',
  'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];
const romanValue = s => { const v = ROMAN_NUMS.indexOf(s); return v > 0 ? v : 0; };
const NUMBERED_BY = {
  I: /^(?:type|class|complex|photosystem|population|phase|stage|group|factor|region|grade|level|part|chapter|section|zone|quadrant|meiosis|mitosis|prophase|metaphase|anaphase|telophase|polymerase|topoisomerase|collagen|angiotensin|h|hii?|period|round|generation|form|domain|site|unit|band|lane|era|ice|isomerase)$/,
  V: /^(?:type|class|complex|stage|group|factor|grade|level|part|chapter|section|zone|annexin|collagen|domain|form|phase)$/,
  X: /^(?:type|class|complex|stage|group|factor|grade|level|part|chapter|section|collagen|domain)$/,
};
const ELEMENT = /^(?:iron|copper|silver|gold|mercury|tin|lead|nickel|cobalt|chromium|manganese|vanadium|titanium|cerium|platinum|palladium|thallium|osmium|ruthenium|rhodium|iridium|tungsten|molybdenum|uranium|plutonium|arsenic|antimony|bismuth|phosphorus|sulfur|nitrogen|chlorine|iodine|bromine|europium|samarium|gallium|indium|germanium|zinc|cadmium|Fe|Cu|Ag|Au|Hg|Sn|Pb|Ni|Co|Cr|Mn|V|Ti|Ce|Pt|Pd|Tl|Os|Ru|Rh|Ir|W|Mo|U|Pu|As|Sb|Bi|Eu|Sm|Ga|In|Ge)$/i;
const bareWord = s => String(s || '').replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
function sayNumerals(tokens, out, guided) {
  let lastLabel = 0, lastForm = '';
  const prevText = i => { for (let k = i - 1; k >= 0; k--) if (tokens[k].t) return tokens[k].t; return ''; };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.intro || t.m || t.lab || guided[i] || !out[i] || out[i].trim() !== speakableText(spokenForm(t)).trim()) continue;
    const before = prevText(i);
    // a list label
    const lab = t.t.match(/^(\()?(\d{1,2}|[IVX]{1,5})([).])$/);
    if (lab && !(lab[1] && ELEMENT.test(bareWord(before)))) {
      const v = /\d/.test(lab[2]) ? +lab[2] : romanValue(lab[2]);
      const form = `${lab[1] || ''}${lab[3]}`;           // ")", "(" + ")", or "."
      const next = v === lastLabel + 1 && lastLabel > 0 && form === lastForm;
      // "1)" is how lists are written; "4." and "(1)" only count at the start of a line, after a
      // colon, or as the next label of a list in the same style ("= 4." ends a sentence)
      const listy = form === ')' || t.br || next || (v === 1 && /[:;?]$|^(?:following|these)$/i.test(before));
      // "X)" and "V)" are answer choices unless they follow IX) / IV); "15)" in "(3, 4, 15)" is a number
      const letter = /^[VX]$/.test(lab[2]) && !next;
      let open = 0;
      for (let k = i - 1; k >= 0 && !tokens[k].lab && !tokens[k].intro && !/^\(?(?:\d{1,2}|[IVX]{1,5})[).]$/.test(tokens[k].t); k--) {
        open += (tokens[k].t.match(/[([]/g) || []).length - (tokens[k].t.match(/[)\]]/g) || []).length;
        if (tokens[k].br) break;
      }
      const inside = !lab[1] && !t.br && open > 0;
      if (v >= 1 && v <= 20 && listy && !letter && !inside) {
        out[i] = `${NUMBER_WORDS[v]},`;
        lastLabel = v;
        lastForm = form;
        continue;
      }
    }
    // a numeral in the text: "VI", "(III)", "IV,", "copper(I)"
    const m = t.t.match(/^([("“[]*)((?:[A-Za-z]+)?\()?([IVX]{1,5})(\)?)([)"”\],.;:?!]*)$/);
    if (!m) continue;
    const v = romanValue(m[3]);
    if (!v || v === 20) continue;
    const glued = m[2] && m[2] !== '(' ? m[2].slice(0, -1) : '';   // "copper" in "copper(I)"
    const inParens = !!m[4] && (!!m[2] || /\($/.test(m[1]));
    let ok = m[3].length > 1;
    if (!ok) {
      const word = bareWord(before).toLowerCase();
      ok = (NUMBERED_BY[m[3]]?.test(word) && !/^[(]/.test(t.t)) || (inParens && ELEMENT.test(glued || bareWord(before)));
    }
    if (!ok) continue;
    const lead = inParens && !m[2] ? m[1].slice(0, -1) : m[1];   // "(II)" is said "two", without the brackets
    out[i] = `${lead}${glued ? `${glued} ` : ''}${NUMBER_WORDS[v]}${m[4] && !inParens ? m[4] : ''}${m[5]}`;
    // "[three]", "(one)", "[read: three]" right after: the number again
    const next = tokens[i + 1]?.t || '';
    const g = next.match(/^[[(]\s*(?:read\s*:?\s*)?([A-Za-z-]+)\s*[\])]([,.;:?!]*)$/i);
    if (g && g[1].toLowerCase().replace(/-/g, ' ') === NUMBER_WORDS[v] && out[i + 1] && !guided[i + 1]) out[i + 1] = g[2];
  }
}
