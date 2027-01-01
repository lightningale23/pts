import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAnswer, parseAnswerSpec, parseNumber } from '../js/checker.js';
import { normalizeRow } from '../js/questions.js';

const sa = (answer, extra = {}) => normalizeRow({ question: 'Q?', answer, type: 'tossup', subject: 'Biology', ...extra });
const mc = (answer) => normalizeRow({ question: 'Q?', answer, type: 'tossup', subject: 'Physics', w: 'Proton', x: 'Neutron', y: 'Electron', z: 'Positron' });
const ok = (q, g) => assert.equal(checkAnswer(q, g).correct, true, `"${g}" should be accepted for "${q.answer}"`);
const no = (q, g) => assert.equal(checkAnswer(q, g).correct, false, `"${g}" should be rejected for "${q.answer}"`);

test('multiple choice by letter or text', () => {
  const q = mc('Y) ELECTRON');
  assert.equal(q.answerLetter, 'Y');
  ok(q, 'y'); ok(q, 'Y'); ok(q, 'y) electron'); ok(q, 'electron'); ok(q, 'ELECTRON'); ok(q, '(y)');
  no(q, 'electon'); no(q, 'electrons'); no(q, 'x'); no(q, 'neutron'); no(q, 'positron'); no(q, 'w)'); no(q, 'y) neutron');
});

test('MC answer given as letter only', () => {
  const q = mc('Z');
  assert.equal(q.answerText, 'Positron');
  ok(q, 'z'); ok(q, 'positron'); no(q, 'proton');
});

test('accept / do not accept notes', () => {
  const q = sa('MITOCHONDRIA (ACCEPT: MITOCHONDRION; DO NOT ACCEPT: ORGANELLE)');
  ok(q, 'mitochondria'); ok(q, 'Mitochondrion'); ok(q, 'mitocondria'); no(q, 'organelle'); no(q, 'chloroplast');
});

test('optional words in parentheses', () => {
  const q = sa('(PRIMARY) MOTOR CORTEX');
  ok(q, 'motor cortex'); ok(q, 'primary motor cortex'); no(q, 'sensory cortex');
});

test('OR alternatives and accept column', () => {
  const q = sa('SODIUM OR NA', { accept: 'Na+' });
  ok(q, 'sodium'); ok(q, 'Na'); no(q, 'Ne'); no(q, 'potassium');
});

test('short answers need exact match', () => {
  const q = sa('NEON');
  ok(q, 'neon'); no(q, 'nein'); no(q, 'xenon');
});

test('numbers: equivalent forms and units', () => {
  ok(sa('0.5'), '1/2'); ok(sa('0.5'), '.5'); ok(sa('1/2'), '0.5');
  ok(sa('300,000'), '3 x 10^5'); ok(sa('3 × 10^8 METERS PER SECOND'), '3e8');
  ok(sa('12 METERS PER SECOND'), '12'); ok(sa('12 METERS PER SECOND'), '12 m/s');
  no(sa('12 METERS PER SECOND'), '13'); ok(sa('-4'), '−4'); no(sa('4'), '-4');
  ok(sa('25%'), '25%');
  assert.equal(parseNumber('3 x 10^-2').value, 0.03);
});

test('statement lists compare as sets', () => {
  const q = sa('1 AND 3');
  ok(q, '1, 3'); ok(q, '3 and 1'); ok(q, '1 3'); no(q, '1'); no(q, '1, 2, 3');
  const q2 = sa('2');
  no(q2, '2 and 3');
});

test('answer spec parsing', () => {
  const s = parseAnswerSpec('ADENOSINE TRIPHOSPHATE (ACCEPT: ATP)');
  assert.ok(s.alts.includes('adenosine triphosphate'));
  assert.ok(s.alts.includes('atp'));
});

test('empty answer is wrong', () => {
  no(sa('IRON'), '');
});

test('expressions after numbers must match; LaTeX times is understood', () => {
  const q = sa('$3x^2$', { accept: '3 X SQUARED' });
  ok(q, '3x^2'); ok(q, '3 x squared'); no(q, '3x^3'); no(q, '3');
  ok(sa('$3.0 \\times 10^8$ METERS PER SECOND'), '3 x 10^8');
  ok(sa('$3.0 \\times 10^8$'), '300,000,000');
  ok(sa('9.8 m/s^2'), '9.8');
  ok(sa('6', { accept: 'X = 6' }), 'x=6');
});

test('lenient: select-all-that-apply in any written form', () => {
  const q = sa('1 AND 2');
  ok(q, '12'); ok(q, '21'); ok(q, '1,2'); ok(q, '1 & 2'); ok(q, 'one and two'); ok(q, 'statements 1 and 2'); ok(q, '2 1');
  no(q, '1'); no(q, '123'); no(q, '13');
  const q3 = sa('1, 3, AND 4');
  ok(q3, '134'); ok(q3, '4 3 1'); no(q3, '14');
});

test('lenient: lead-ins, plurals, typos, word order of typos', () => {
  ok(sa('MITOCHONDRIA'), "it's mitochondria");
  ok(sa('MITOCHONDRIA'), 'the answer is mitochondria');
  ok(sa('CHLOROPLAST'), 'chloroplasts');
  ok(sa('ENZYME'), 'enzymes');
  ok(sa('PHOTOSYNTHESIS'), 'photosynthsis');
  ok(sa('CELLULAR RESPIRATION'), 'celular respiraton');
  ok(sa('OSMOSIS'), 'osmossis');
  ok(sa('IGNEOUS'), 'ignous');
  ok(sa('4'), 'four');
});

test('lenient: rounded numbers', () => {
  ok(sa('9.8'), '9.81');
  ok(sa('$3.0 \\times 10^8$'), '2.998 x 10^8');
  no(sa('9.8'), '9.6');
  no(sa('6'), '5.6');
});

test('multiple choice is strict: exact option text, letter, or an equal simple number', () => {
  const q = normalizeRow({ question: 'Q?', answer: 'X) HYDROCHLORIC ACID', type: 'tossup', subject: 'Chemistry', w: 'Acetic acid', x: 'Hydrochloric acid', y: 'Carbonic acid', z: 'Hydrofluoric acid' });
  ok(q, '(x)'); ok(q, 'X.'); ok(q, 'hydrochloric acid'); ok(q, 'Hydrochloric  Acid');
  no(q, "it's x"); no(q, 'hydrochloric'); no(q, 'hydrochloric acids'); no(q, 'hydrocloric acid'); no(q, 'w');
  const n = normalizeRow({ question: 'Q?', answer: 'Y) 1/2', type: 'tossup', subject: 'Mathematics', w: '1/3', x: '1/4', y: '1/2', z: '2/3' });
  ok(n, '1/2'); ok(n, '0.5'); ok(n, '.5'); ok(n, 'y');
  no(n, '2/4'); no(n, '1+1/2'); no(n, '0.50001');
  const f = normalizeRow({ question: 'Q?', answer: 'Z', type: 'tossup', subject: 'Mathematics', w: '$\\frac{1}{3}$', x: '2', y: '3', z: '$\\frac{3}{4}$' });
  ok(f, '3/4'); ok(f, '0.75'); no(f, '6/8');
  const e = normalizeRow({ question: 'Q?', answer: 'W) $H_2O$', type: 'tossup', subject: 'Chemistry', w: '$H_2O$', x: '$CO_2$', y: '$O_2$', z: '$N_2$' });
  ok(e, 'H2O'); ok(e, 'h2o'); no(e, 'water');
});

test('still strict where it matters', () => {
  no(sa('MITOSIS'), 'meiosis');
  no(sa('NA'), 'ne');
  no(sa('SODIUM'), 'sodium chloride');
  no(sa('NEON'), 'xenon');
  no(sa('HYDROCHLORIC ACID'), 'acid');
});

test('ordering questions compare sequences, not sets', () => {
  const ord = (answer) => normalizeRow({ question: 'Order the following 3 organisms in chronological order of appearance:\n1) oak trees\n2) lichen\n3) grass', answer, type: 'bonus', subject: 'Biology' });
  ok(ord('231'), '231'); ok(ord('231'), '2, 3, 1'); ok(ord('231'), '2 3 1'); ok(ord('2, 3, 1'), '231');
  no(ord('231'), '132'); no(ord('231'), '123'); no(ord('231'), '23');
  const rank = normalizeRow({ question: 'Rank the following 4 regions from lowest to highest frequency.', answer: '2, 4, 3, 1', type: 'bonus', subject: 'Physics' });
  ok(rank, '2431'); ok(rank, '2,4,3,1'); no(rank, '1234'); no(rank, '1342');
  const sel = normalizeRow({ question: 'Identify all of the following 3 quantities that are vectors:', answer: '2 and 3', type: 'bonus', subject: 'Physics' });
  ok(sel, '32'); ok(sel, '2, 3'); no(sel, '2');
  const only = normalizeRow({ question: 'Identify all of the following stages in which water turns from liquid to gas:', answer: '1 only', type: 'bonus', subject: 'Earth and Space' });
  ok(only, '1'); no(only, '12');
});

test('"All" answers: typing every statement number counts', () => {
  const q = normalizeRow({ question: 'Identify all of the following 3 intermolecular forces present between ammonia molecules:\n1) London dispersion\n2) Dipole-dipole\n3) Hydrogen bonding', answer: 'All', type: 'bonus', subject: 'Chemistry' });
  ok(q, 'all'); ok(q, '123'); ok(q, '1, 2, 3'); ok(q, '3 2 1'); ok(q, 'all three');
  no(q, '12'); no(q, '1 and 3');
  const full = normalizeRow({ question: 'Identify all of the following:\n1) a\n2) b\n3) c', answer: '1, 2, AND 3', type: 'bonus', subject: 'Biology' });
  ok(full, 'all'); ok(full, '123');
  const ord = normalizeRow({ question: 'Order the following from least to greatest:\n1) a\n2) b\n3) c', answer: '312', type: 'bonus', subject: 'Biology' });
  no(ord, 'all'); no(ord, '123');
});

test('numerically equivalent answers when the key is written in LaTeX', () => {
  const r3 = sa('$\\frac{√3}{2}$');
  ok(r3, '√3/2'); ok(r3, 'sqrt(3)/2'); ok(r3, 'sqrt3/2'); ok(r3, '0.866'); ok(r3, '.8660');
  no(r3, '0.87'); no(r3, '0.9'); no(r3, '0.865'); no(r3, '3/2');
  ok(sa('$\\frac{15}{16}$'), '0.9375'); ok(sa('$\\frac{15}{16}$'), '15/16'); no(sa('$\\frac{15}{16}$'), '0.94');
  ok(sa('4π$^{2}$/27'), '4pi^2/27'); ok(sa('4π$^{2}$/27'), '1.462');
  ok(sa('3.3 × $10^{-17}$'), '3.3e-17'); ok(sa('3.3 × $10^{-17}$'), '3.3 x 10^-17');
  ok(sa('$\\frac{2√10}{3}$'), '2sqrt(10)/3'); ok(sa('$\\frac{2√10}{3}$'), '2.108');
  ok(sa('$2\\sqrt{3}$ METERS'), '2√3'); ok(sa('$2\\sqrt{3}$ METERS'), '3.46 meters'); ok(sa('$2\\sqrt{3}$ METERS'), '3.464');
  ok(sa('$\\frac{1}{2}$ (ACCEPT: 0.5)'), '1/2');
  no(sa('$3x^2$'), '3');
});

test('pi answers', () => {
  ok(sa('π'), 'pi'); ok(sa('π'), 'π'); ok(sa('π'), '3.14159'); no(sa('π'), '3');
  ok(sa('$\\frac{\\pi}{4}$'), 'pi/4'); ok(sa('$\\frac{\\pi}{4}$'), '0.785');
});

test('rounding leniency stays within 1%', () => {
  ok(sa('9.8'), '9.81'); no(sa('0.4'), '0.44'); no(sa('$3.3 \\times 10^{-17}$'), '3.63e-17'); no(sa('2 TIMES $10^{5}$'), '2.2e5');
});

test('Roman-numeral statements accept regular numbers', () => {
  const q = normalizeRow({ question: 'Identify all of the following three forces that are fictitious:\nI. Coriolis force\nII. Centrifugal force\nIII. Drag', answer: 'I AND II', type: 'tossup', subject: 'Physics' });
  ok(q, '12'); ok(q, '1 and 2'); ok(q, '2, 1'); ok(q, 'I and II'); ok(q, 'i, ii');
  no(q, '1'); no(q, '123'); no(q, 'I'); no(q, '13');
  const only = normalizeRow({ question: 'Select all of the following:\nI. a\nII. b\nIII. c', answer: 'II ONLY', type: 'tossup', subject: 'Biology' });
  ok(only, '2'); ok(only, 'II'); no(only, '12');
  const all = normalizeRow({ question: 'Identify all of the following:\nI. a\nII. b\nIII. c', answer: 'ALL', type: 'tossup', subject: 'Biology' });
  ok(all, '123'); ok(all, 'I, II, III'); no(all, '12');
  const ord = normalizeRow({ question: 'Order the following from smallest to largest:\nI. a\nII. b\nIII. c', answer: 'I, III, II', type: 'bonus', subject: 'Chemistry' });
  ok(ord, '132'); ok(ord, '1, 3, 2'); ok(ord, 'I, III, II'); no(ord, '123'); no(ord, '231');
});

test('numbered lists in ACCEPT stay whole, and every keyed list is tried', () => {
  const order = normalizeRow({ question: 'Order the following: 1) A; 2) B; 3) C; 4) D', answer: 'SILICA, FLORISIL, CHARCOAL, ALUMINA', accept: '4, 3, 2, 1', type: 'tossup', subject: 'Chemistry' });
  ok(order, '4, 3, 2, 1'); no(order, '4, 3, 1, 2');
  const both = sa('1 AND 3', { accept: '20 AND 110' });
  ok(both, '1 and 3'); ok(both, '20 and 110'); no(both, '1'); no(both, '20');
  const ratio = sa('6', { accept: '6:1 or Equivalent' });
  ok(ratio, '6'); ok(ratio, '6:1');
});

test('multiple choice ignores pronunciation guides in the options', () => {
  const q = normalizeRow({ question: 'Which amino acid?', answer: 'Z) Methionine', type: 'tossup', subject: 'Biology',
    w: 'Glutamine', x: 'Tryptophan (TRIP-tuh-fan)', y: 'Arginine (AAR-juh-neen)', z: 'Methionine (muh-THY-uh-neen)' });
  ok(q, 'z'); ok(q, 'Methionine'); ok(q, 'Z) Methionine'); no(q, 'Tryptophan'); no(q, 'x');
  const f = normalizeRow({ question: 'Which technique?', answer: 'X) Flow cytometry', type: 'tossup', subject: 'Biology',
    w: 'MALDI-TOF [MAHL-dee toff] mass spectrometry', x: 'Flow cytometry [sigh-TAW-muh-tree]', y: 'Immunoprecipitation', z: 'Affinity chromatography' });
  ok(f, 'flow cytometry'); ok(f, 'X'); no(f, 'MALDI-TOF mass spectrometry');
});

test('reading guides, ± and starred names in keys', () => {
  const s = sa('SAGITTARIUS A* [“A-star]', { reject: 'SAGITTARIUS A' });
  ok(s, 'Sagittarius A*'); no(s, 'Sagittarius A');
  const pm = sa('±5 [plus or minus five]', { reject: '5' });
  ok(pm, '±5'); no(pm, '5');
  ok(sa('O(n) (read: big o of n)'), 'O(n)');
  ok(sa('(0,0) AND (6, -4) [IN ANY ORDER]'), '(0,0) AND (6, -4)');
});

test('commas inside numbers, names and brackets do not split alternates', () => {
  const tup = { answer: '(5,5,-5)', accept: '(1,1,-1)', question: 'Give a normal vector.' };
  assert.equal(checkAnswer(tup, '(1,1,-1)').correct, true);
  assert.equal(checkAnswer(tup, '1').correct, false);
  const chem = { answer: 'IMIDAZOLE', accept: 'Glyoxaline; 1,3-diazole', question: 'Name this ring.' };
  assert.equal(checkAnswer(chem, '1,3-diazole').correct, true);
  assert.equal(checkAnswer(chem, '1').correct, false);
  const big = { answer: '1,600,000 kJ', accept: '1,600,000,000 J; 1.6 * 10^9 J', question: 'How much energy?' };
  assert.equal(checkAnswer(big, '1600000000 J').correct, true);
  const names = { answer: 'ALL', accept: '1, 2, 3; ANHYDROBIOSIS, ANOXYBIOSIS, CRYOBIOSIS',
    question: 'Identify all of the following three that are forms of cryptobiosis: 1) Anhydrobiosis; 2) Anoxybiosis; 3) Cryobiosis' };
  assert.equal(checkAnswer(names, 'anhydrobiosis, anoxybiosis, cryobiosis').correct, true);
  assert.equal(checkAnswer(names, '1, 2, 3').correct, true);
});

test('the noun the question asks for can be left off (or added)', () => {
  const q = (question, answer, accept = '') => normalizeRow({ question, answer, accept, type: 'tossup', subject: 'Earth and Space' });
  const horizon = q('What soil horizon is dominated by organic matter?', 'O HORIZON');
  ok(horizon, 'O'); ok(horizon, 'O horizon'); no(horizon, 'E'); no(horizon, 'horizon');
  const effect = q('Name this effect in which the frequency of a wave shifts for a moving source.', 'DOPPLER EFFECT');
  ok(effect, 'Doppler'); no(effect, 'Compton');
  ok(q('What type of chemical bond holds the two strands of DNA together?', 'HYDROGEN BOND'), 'hydrogen');
  ok(q('What scale is used to measure earthquake magnitude?', 'RICHTER'), 'Richter scale');
  ok(q('In stellar structure, what is the balance between gas pressure and gravity called?', 'HYDROSTATIC EQUILIBRIUM', 'hydrostatic balance'), 'hydrostatic');
  // "in which" is not the question's noun: "capture" alone isn't ELECTRON CAPTURE
  no(q('What process is the inverse of beta-plus decay, in which an electron is absorbed by the nucleus?', 'ELECTRON CAPTURE'), 'capture');
});

test('a near miss that is another real term is not forgiven as a typo', async () => {
  const { setVocabulary } = await import('../js/checker.js');
  setVocabulary(['STRATOSPHERE', 'TROPOSPHERE', 'MESOSPHERE', 'MITOSIS', 'MEIOSIS', 'NUCLEUS', 'NUCLEOLUS', 'NUCLEI', 'MITOCHONDRION', 'MITOCHONDRIA']);
  try {
    const q = (answer) => normalizeRow({ question: 'Name it.', answer, type: 'tossup', subject: 'Biology' });
    no(q('STRATOSPHERE'), 'troposphere'); ok(q('STRATOSPHERE'), 'stratosfere');
    no(q('MEIOSIS'), 'mitosis'); ok(q('MEIOSIS'), 'meosis');
    no(q('NUCLEUS'), 'nucleolus'); ok(q('NUCLEUS'), 'nuclei');
    ok(q('MITOCHONDRIA'), 'mitochondrion');
  } finally { setVocabulary([]); }
});

test('numbered statements can be answered by name', () => {
  const q = (question, answer) => normalizeRow({ question, answer, type: 'bonus', subject: 'Physics' });
  const rank = q('By name or number, rank the following three types of radiation in terms of increasing ability to penetrate through barriers:\n1) Alpha\n2) Beta\n3) Gamma', '1, 2, 3');
  ok(rank, 'alpha, beta, gamma'); ok(rank, 'alpha beta gamma'); ok(rank, '123');
  no(rank, 'gamma, beta, alpha'); no(rank, 'alpha');
  const pick = q('Identify all of the following three structures found in a monocot root: 1) Pith; 2) Xylem; 3) Phloem.', '1 AND 3');
  ok(pick, 'pith and phloem'); ok(pick, 'phloem, pith'); no(pick, 'pith'); no(pick, 'xylem and phloem');
});

test('"all but ..." names the statements left out (report #77)', () => {
  const q = (question, answer) => normalizeRow({ question, answer, type: 'bonus', subject: 'Earth and Space' });
  const list = 'Identify all of the following three types of galaxies with a visible nucleus:\n1) Type I Seyfert\n2) Type II Seyfert\n3) Quasars.';
  const two = q(list, '1, 2');
  for (const a of ['all but quasar', 'All but quasars', 'all but 3', 'everything except 3', 'all of them except quasars', 'all except for 3']) ok(two, a);
  for (const a of ['all but 2', 'all but type I Seyfert', 'all but 1 and 2', 'all but blazars', 'all', 'all but 4']) no(two, a);
  no(q(list, '1, 2, 3'), 'all but 3');
  ok(q(list, '3 ONLY'), 'all but 1 and 2');
  const roman = q('Which of the following are true?\nI) One\nII) Two\nIII) Three', 'I AND III');
  ok(roman, 'all but II'); no(roman, 'all but III');
  no(q('Order the following three by size:\n1) Alpha\n2) Beta\n3) Gamma', '1, 2'), 'all but 3');
});

test('no typo tolerance between different numbers', () => {
  const q = normalizeRow({ question: 'How many seconds would it take?', answer: '√2', type: 'tossup', subject: 'Physics' });
  no(q, '2sqrt2'); no(q, '2 sqrt 2'); ok(q, 'sqrt 2'); ok(q, 'root 2'); ok(q, '1.414');
  const v = normalizeRow({ question: 'What vitamin is this?', answer: 'VITAMIN B12', type: 'tossup', subject: 'Biology' });
  ok(v, 'vitamn b12'); no(v, 'vitamin b6');
});

test('a dropped minus sign is not a typo', () => {
  const q = normalizeRow({ question: 'What is the integral of tan x?', answer: '-ln|cos x| + C', accept: 'ln sec x + C', type: 'bonus', subject: 'Mathematics' });
  ok(q, '-ln|cos x| + C'); ok(q, 'ln|sec x| + C'); no(q, 'ln|cos x| + C');
  const x = normalizeRow({ question: 'What is this ray called?', answer: 'X-RAY', type: 'tossup', subject: 'Physics' });
  ok(x, 'xray'); ok(x, 'x ray');
});

test('expressions with variables are compared by value', () => {
  const w = normalizeRow({ question: 'What is its new angular speed?', answer: 'ω/4', type: 'tossup', subject: 'Physics' });
  for (const g of ['1/4 omega', 'omega/4', '0.25ω', '1/4ω', 'w/4', 'omega over 4', 'one fourth omega', 'quarter omega']) ok(w, g);
  for (const g of ['4ω', 'ω/2', 'omega/2', '1/4']) no(w, g);
  const k = normalizeRow({ question: 'What is the kinetic energy?', answer: '$\\frac{1}{2}mv^{2}$', type: 'tossup', subject: 'Physics' });
  ok(k, '1/2 mv^2'); ok(k, 'mv^2/2'); ok(k, '0.5 m v^2'); no(k, 'mv^2'); no(k, '1/2 mv');
  const m = normalizeRow({ question: 'What is the ratio?', answer: 'm/M', type: 'tossup', subject: 'Physics' });
  ok(m, 'm/M'); no(m, 'M/m');
  const c = normalizeRow({ question: 'What compound is this?', answer: '$\\text{CaCO}_{3}$', type: 'tossup', subject: 'Chemistry' });
  no(c, 'CaCO4');
});

test('a degree sign written in LaTeX', () => {
  const q = normalizeRow({ question: 'What is the phase angle to the nearest degree?', answer: '$60^{\\circ}$', type: 'bonus', subject: 'Physics' });
  ok(q, '60'); ok(q, '60 degrees'); ok(q, '60°'); no(q, '61'); no(q, '-60');
});

test('a dollar amount (\\$) and an nth root in LaTeX', () => {
  const d = normalizeRow({ question: 'What was the average price?', answer: '\\$4.80', type: 'tossup', subject: 'Mathematics' });
  ok(d, '4.80'); ok(d, '$4.80'); ok(d, '4.8'); no(d, '4.08');
  const r = normalizeRow({ question: 'By what factor does it change?', answer: '$\\sqrt[3]{2}$ (READ: THE CUBE ROOT OF TWO)', type: 'bonus', subject: 'Physics' });
  ok(r, '2^(1/3)'); ok(r, 'cube root of 2'); ok(r, '1.26'); no(r, 'sqrt 2');
});

test('select-all: "None" for a key of "None of them", every number for "All", one-line lists', () => {
  const q = (answer, question) => sa(answer, { question });
  const three = 'Identify all of the following three planets that are gas giants:\n1) Venus\n2) Mars\n3) Earth';
  ok(q('None of them', three), 'None'); ok(q('NEITHER', three), 'none'); no(q('1 AND 3', three), 'None');
  const all = 'Identify all of the following 3 compounds that have a non-zero bond order:\n1) A\n2) B\n3) C';
  ok(q('ALL', all), '1, 2, 3'); no(q('ALL', all), '1, 2');
  // statements on one line, numbered I) II) III)
  const inline = 'Which of the following substances can conduct electricity? I) Graphite II) HNO3 (aq) III) HCl (g) IV) NaCl (s)';
  ok(q('I and II', inline), 'I, II'); ok(q('ALL', inline), 'I, II, III, IV'); no(q('I and II', inline), 'I, III');
});

test('ordering: "in order to" and "bond order" do not make a list an ordering', () => {
  const q = sa('2 AND 3', { question: 'Identify all of the following that are needed in order to form a bond:\n1) X\n2) Y\n3) Z' });
  ok(q, '3, 2');
  const o = sa('2, 1, 3', { question: 'Order the following 3 volcanoes in terms of increasing angle of repose:\n1) Stratovolcano\n2) Shield volcano\n3) Cinder cones' });
  ok(o, '2, 1, 3'); no(o, '1, 2, 3');
});

// ── Questions in parts (visual bonuses and multi-part bonuses) ──
const parts = (question, answer, extra = {}) => normalizeRow({ question, answer, type: 'bonus', subject: 'Chemistry', ...extra });

test('a question in parts takes the parts with any separators or labels', () => {
  const q = parts('Answer the following:\n1) What is A?\n2) What is B?\n3) What is the name of this structure?', '1) H; 2) M; 3) Pearlite');
  for (const g of ['h, m, pearlite', 'H; M; Pearlite', 'h m pearlite', '1) h 2) m 3) pearlite', '1. h 2. m 3. perlite', 'I) h II) m III) pearlite', '1 h 2 m 3 pearlite', '1) H; 2) M; 3) Pearlite'])
    ok(q, g);
  for (const g of ['h, n, pearlite', 'h, m', 'pearlite', 'm, h, pearlite', '1) h 3) pearlite', ''])
    no(q, g);
  const r = checkAnswer(q, 'h, n, pearlite');
  assert.deepEqual(r.parts.map(p => p.correct), [true, false, true]);
  assert.deepEqual(r.parts.map(p => p.given), ['h', 'n', 'pearlite']);
});

test('part labels in the key: 1 –, 1:, I), and signs kept', () => {
  ok(parts('Q?', '1 – QUARKS ; 2 – STRONG'), 'quarks, strong');
  ok(parts('Q?', '1: Op-Amp ; 2: Two'), 'op amp, 2');
  ok(parts('Q?', 'I) Analemma; II) Eccentricity and obliquity ; III) Obliquity'), 'analemma; eccentricity and obliquity; obliquity');
  const ox = parts('Identify the oxidation number of each of the following three atoms:\n1) C1\n2) C2\n3) O', '1) +3; 2) -3; 3) -2');
  ok(ox, '+3, -3, -2'); ok(ox, '3 -3 -2'); no(ox, '3, 3, 2'); no(ox, '3, +3, 2');
  ok(parts('Q?', '1 – 3 ONLY; 2 – 2.4'), '3, 2.4');   // "2.4" isn't a label
  // not parts: labels out of order, coordinates, a single answer
  for (const a of ['1. Inflation 3. Recombination 2. Reionization', '(1, 8) and (4, 7)', '(x - 2)(x + 3)(x + 4)', 'PEARLITE'])
    assert.equal(checkAnswer(parts('Q?', a), 'zzz').parts, undefined, a);
});

test('parts with multiple choice, statement lists and ordering', () => {
  const q = parts('1) What is the point group of this molecule?\n2) Identify all of the following three symmetry elements that this molecule contains:\n1) Inversion center\n2) C2 axis\n3) C4 axis',
    '1) D6h; 2) 1 AND 2');
  ok(q, 'D6h, 1 and 2'); ok(q, 'd6h 1, 2'); ok(q, 'D6h; 2, 1'); no(q, 'D6h, 1 and 3'); no(q, 'D6h, 1');
  const mcq = parts('1) What element is it?\n2) Which of the following is true?\nW) Alpha\nX) B-V increases because B-band flux is suppressed\nY) Gamma\nZ) Delta',
    '1) Carbon ; 2) X) B-V increases because B-band flux is suppressed', { accept: 'Nitrogen' });
  ok(mcq, 'carbon, x'); ok(mcq, 'carbon x'); ok(mcq, 'nitrogen, X'); ok(mcq, '1) carbon 2) B-V increases because B-band flux is suppressed');
  no(mcq, 'carbon, w'); no(mcq, 'carbon, alpha'); no(mcq, 'carbon');
  const bare = parts('1) Name it.\n2) Which is it?\nW) Methylation\nX) Acetylation\nY) Other\nZ) None', '1) 1 and 3; 2) W');
  ok(bare, '1 and 3, w'); ok(bare, '1, 3, methylation'); no(bare, '1 and 3, x');
  const ord = parts('I) What is the boundary called?\nII) Order the following 3 types of glacial ice by increasing air content:\n1) Neve\n2) Firn\n3) Snow',
    'I) Equilibrium line; II) 2, 1, 3');
  ok(ord, 'equilibrium line, 2, 1, 3'); ok(ord, 'equilibrium line; 213'); no(ord, 'equilibrium line, 1, 2, 3');
});

test('ACCEPT alternates of a question in parts go with their part', () => {
  const q = parts('1) Q? 2) Q? 3) Q?', 'I) Lateral geniculate nucleus; II) Geniculocalcarine tract ; III) Macular sparing', { accept: 'Optic radiation; LGN' });
  ok(q, 'lateral geniculate nucleus, optic radiation, macular sparing');
  ok(q, 'LGN, geniculocalcarine tract, macular sparing');
  const t = parts('1) What is this? 2) What is the tension?', '1) Tensegrity ; 2) (Mg + T)/3', { accept: 'Tensional integrity; floating compression' });
  ok(t, 'tensional integrity, (Mg+T)/3'); ok(t, 'tensegrity; (T + Mg)/3'); no(t, 'tensegrity; (Mg - T)/3'); no(t, 'tensional integrity');
});

test('parts labeled A, B, C (report #65)', () => {
  const q = parts('Answer the following two questions about light bulbs.\nA. Rank the following light bulb types from most energy-efficient to least energy-efficient:\n1) CFL\n2) Halogen\n3) LED\n4) Incandescent\nB. What is this coating made from?',
    'A. 3), 1), 2), 4) B. Phosphors');
  const r = checkAnswer(q, '3124, fluorescence');
  assert.equal(r.correct, false);
  assert.deepEqual(r.parts.map(p => [p.label, p.correct]), [['A', true], ['B', false]]);
  ok(q, '3124, phosphors'); ok(q, 'a) 3, 1, 2, 4 b) phosphor'); ok(q, '1) 3124 2) phosphors'); ok(q, 'LED, CFL, halogen, incandescent; phosphors');
  no(q, '1234, phosphors');
  // alternates labeled with their part go to that part
  const s = parts('A) What is this shape called?\nB) What is its dual?', 'A) SIMPLEX; B) TETRAHEDRON', { accept: 'A) N-SIMPLEX', reject: 'A) TETRAHEDRON' });
  ok(s, 'simplex, tetrahedron'); ok(s, 'n-simplex; tetrahedron'); no(s, 'tetrahedron; tetrahedron');
  // numbered lists inside a lettered part
  ok(parts('A) Name the pairings. B) Identify nucleotides 1-4.', 'A) 1: WATSON-CRICK 2: HOOGSTEEN B) 1: A, 2: T 3: G 4: C'), '1: WATSON-CRICK 2: HOOGSTEEN; 1: A, 2: T 3: G 4: C');
});

test('a number word in the key takes the number', () => {
  ok(sa('Two'), '2'); ok(sa('TWO'), 'two'); no(sa('Two'), '3'); no(sa('TWO THIRDS'), '2');
});

test('"and" between listed answers is optional', () => {
  ok(sa('KAMACITE AND TAENITE'), 'kamacite taenite'); ok(sa('KAMACITE AND TAENITE'), 'kamacite, taenite'); no(sa('KAMACITE AND TAENITE'), 'kamacite');
});

test('a math answer has to be worked out, give or take a step (report #49)', () => {
  const q = sa('25/24');
  ok(q, '25/24'); ok(q, '1.0417'); ok(q, '50/48'); ok(q, '25 / 24');
  no(q, '1/sqrt(1-49/25^2)'); no(q, '1/sqrt(1 - 49/625)');
  assert.equal(checkAnswer(q, '1/sqrt(1-49/25^2)').reason, 'unsimplified');
  const r3 = sa('$\\frac{\\sqrt{3}}{2}$');
  ok(r3, '1/2 sqrt 3'); ok(r3, 'sqrt(3)/2'); ok(r3, '√3/2');
  ok(sa('$3 \\times 10^{8}$'), '3e8'); ok(sa('$3 \\times 10^{8}$'), '300000000');
});

test('a function argument is not optional text (report #54)', () => {
  const q = sa('2R ln(3)');
  ok(q, '2R ln 3'); ok(q, '2 R ln(3)'); ok(q, 'R ln 9');
  no(q, '2R'); no(q, 'R');
  const r = sa('5 SQRT(2)');
  ok(r, '5 sqrt 2'); no(r, '5');
  ok(sa('(PRIMARY) MOTOR CORTEX'), 'motor cortex');
});

test('a slash between words that share the rest of the answer means or (report #53)', () => {
  const q = sa('Curie point/temperature');
  ok(q, 'curie point'); ok(q, 'curie temperature'); no(q, 'curie'); no(q, 'temperature');
  const t = sa('BACK/REVERSE TITRATION');
  ok(t, 'back titration'); ok(t, 'reverse titration'); no(t, 'titration');
  ok(sa('drag OR air friction / resistance'), 'air resistance');
  // a bare x/y can mean both
  no(sa('Cranial/Caudal'), 'cranial');
});

test('the constant of integration is optional on integral questions (report #70)', () => {
  const integral = (answer, extra = {}) => sa(answer, { question: 'What is the indefinite integral of the natural log of x with respect to x?', subject: 'Mathematics', ...extra });
  const q = integral('x*ln(x) - x + C');
  ok(q, 'xlnx - x'); ok(q, 'x ln x - x'); ok(q, 'x ln(x) - x + C'); ok(q, 'x(lnx - 1)');
  no(q, 'x ln x'); no(q, 'x ln x - x + 5'); no(q, 'ln x - x');
  // a key without the C takes it too
  ok(integral('-ln(cos(x))'), '-ln(cos x) + C');
  // ...unless the packet says DO NOT ACCEPT the answer without it
  const strict = integral('$e^{e^x}$ + C', { reject: '$e^{e^x}$' });
  no(strict, 'e^(e^x)'); ok(strict, 'e^(e^x) + C');
  // not on other questions
  no(sa('x*ln(x) - x + C', { subject: 'Mathematics' }), 'x ln x - x');
});

test('a function written against its variable ("xlnx", "sinx")', () => {
  const q = sa('x*sin(x)', { subject: 'Mathematics' });
  ok(q, 'xsinx'); ok(q, 'x sinx'); no(q, 'xcosx');
});

test('fractions typed or printed as one character (½, 3½)', () => {
  const q = answer => normalizeRow({ set: 's', round: '1', num: '1', type: 'TOSS-UP', subject: 'Mathematics', question: 'What is it?', answer });
  for (const [key, given] of [['½', '1/2'], ['½', '0.5'], ['½', '½'], ['1/2', '½'], ['3.5', '3½'], ['2¾', '11/4'], ['¼ cup', '1/4 cup']]) assert.equal(checkAnswer(q(key), given).correct, true, `${key} <- ${given}`);
  assert.equal(checkAnswer(q('½'), '2').correct, false);
});

test('a LaTeX key takes the answer the way a player types it', () => {
  ok(sa('$\\frac{\\pi}{3}$, $\\frac{5\\pi}{3}$'), 'pi/3, 5pi/3');
  ok(sa('$\\pm 5$'), '+-5'); ok(sa('$\\pm 5$'), '±5'); ok(sa('$\\pm 5$'), '+/- 5');
  ok(sa('$1 \\pm \\sqrt{3}$'), '1 +- sqrt(3)'); no(sa('$1 \\pm \\sqrt{3}$'), '1 + sqrt(3)');
  ok(sa('$x = \\frac{27}{10}$'), 'x = 27/10');
  ok(sa('$-8, \\frac{1}{5}, 0$'), '-8, 1/5, 0'); no(sa('$-8, \\frac{1}{5}, 0$'), '8, 1/5, 0');
  ok(sa('$\\frac{3\\pi}{8}$ AND $67.5^\\circ$'), '3pi/8 and 67.5');
  ok(sa('$[-8, -5]$'), '[-8, -5]'); no(sa('$[-8, -5]$'), '[-8, 5]');   // math brackets aren't a reading guide
  ok(sa('$18\\mathbf{i} + 11\\mathbf{j}$'), '18i + 11j');
  const q = normalizeRow({ question: 'Q?', type: 'tossup', subject: 'Physics', w: '$5.0\\text{ m/s}^2$', x: '$0~\\text{V/m}$', y: '1', z: '2', answer: 'W) $5.0\\text{ m/s}^2$' });
  ok(q, '5.0 m/s^2'); no(q, '0 V/m');
});

test('formulas and ion charges against LaTeX keys', () => {
  ok(sa('$\\text{H}_{2}\\text{O}$'), 'H2O'); ok(sa('H₂O'), 'H2O');
  ok(sa('$\\text{Ca}^{2+}$'), 'Ca2+'); no(sa('$\\text{Ca}^{2+}$'), 'Ca^2-');
  ok(sa('$2\\text{H}_{2} + \\text{O}_{2} \\to 2\\text{H}_{2}\\text{O}$'), '2H2 + O2 -> 2H2O');
});

test('a number is not a number times π or a root', () => {
  no(sa('$2\\pi$'), '2'); no(sa('2π'), '2'); no(sa('$32\\pi^3$'), '32'); ok(sa('$2\\pi$'), '2pi');
  no(sa('$-2 \\pm i$'), '-2'); no(sa('$3\\sqrt{x}$'), '3'); no(sa('$\\frac{1+\\sqrt{5}}{2}$'), '1+sqrt5/2');
  ok(sa('9.8 m/s^2'), '9.8');
});

test('charges and hybridizations typed without a caret, times typed as *', () => {
  ok(sa('$\\text{OH}^{-}$'), 'OH-'); no(sa('$\\text{OH}^{-}$'), 'OH+');
  ok(sa('$\\text{SO}_{4}^{2-}$'), 'SO42-'); no(sa('$\\text{SO}_{4}^{2-}$'), 'SO43-');
  ok(sa('$\\text{Na}^{+}$ AND $\\text{K}^{+}$'), 'na+ and k+');
  ok(sa('$\\text{sp}^{3}\\text{d}^{2}$'), 'sp3d2'); no(sa('$\\text{sp}^{3}\\text{d}^{2}$'), 'sp3d');
  ok(sa('$1s^{2} 2s^{2} 2p^{6}$'), '1s2 2s2 2p6'); no(sa('$1s^{2} 2s^{2} 2p^{6}$'), '1s2 2s2 2p5');
  no(sa('$10^{3} \\text{ J}$'), '103 J'); no(sa('$x^{2}$'), 'x2');
  const q = normalizeRow({ question: 'Q?', type: 'tossup', subject: 'Chemistry', w: '$\\text{K}^{+}$', x: '$\\text{K}^{-}$', y: '$3.7 \\times 10^{4}$', z: '2', answer: 'W) $\\text{K}^{+}$' });
  ok(q, 'K+'); no(q, 'K-');
  ok({ ...q, answer: 'Y) $3.7 \\times 10^{4}$', answerLetter: 'Y', answerText: '$3.7 \\times 10^{4}$' }, '3.7*10^4');
});

test('the vocabulary can be built a bit at a time, and words added to it', async () => {
  const { setVocabulary, buildVocabulary, addVocabulary } = await import('../js/checker.js');
  const texts = [];
  for (let i = 0; i < 900; i++) texts.push(`W) ${'abcdefghij'[i % 10].repeat(5)}${'klmnopqrst'[(i / 10 | 0) % 10]}s, the ${'uvwxyz'[i % 6]}enon-$\\alpha$ rays`);
  try {
    setVocabulary(texts);
    const all = [...buildVocabulary()];
    setVocabulary(() => texts);
    addVocabulary(['zirconium']);
    let calls = 0, got = null;
    while (!got) { got = buildVocabulary(() => false); calls++; }
    assert.ok(calls > 2);
    assert.deepEqual([...got].sort(), [...all, 'zirconium'].sort());
    assert.equal(buildVocabulary(), got);
  } finally { setVocabulary([]); }
});
