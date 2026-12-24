import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spokenTokens, tokenize, setPronunciations, sayRespelling, useRespellings, tokenHtml } from '../js/text.js';

const say = (question, extra = {}) => spokenTokens(tokenize({ question, ...extra })).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();

test('respellings are off by default: the word is said and its guide skipped', () => {
  assert.equal(say('Which tissue, Parenchyma [pair-EN-kih-ma], stores starch?'), 'Which tissue, Parenchyma , stores starch?');
  assert.equal(say('The Beaufort (BOW-fort) scale.'), 'The Beaufort scale.');
  assert.equal(say('siliceous ooze (sih-LISH-ish ooze) forms'), 'siliceous ooze forms');
  assert.equal(say('infundibulum (read: in-fun-DIB-yuh-lum) of'), 'infundibulum of');
  assert.equal(say('A (non-polar) solvent.'), 'A (non-polar) solvent.');
  assert.equal(say('iron (III) oxide'), 'iron three oxide');
  setPronunciations('word,say\ncnidaria,nye-DAIR-ee-uh\n');
  assert.equal(say('Members of Cnidaria.'), 'Members of Cnidaria.');
  setPronunciations('');
  // math reading guides still work
  assert.equal(say('Find $x^2$ [read as: x squared] now.'), 'Find x squared now.');
});

test('with respellings on, a pronunciation guide is said in place of the word it is for', () => {
  useRespellings(true);
  assert.equal(say('Which tissue, Parenchyma [pair-EN-kih-ma], stores starch?'), 'Which tissue, pair-en-kim-ma , stores starch?');
  assert.equal(say('The Beaufort (BOW-fort) scale.'), 'The bow-fort scale.');
  assert.equal(say('the Tolman–Oppenheimer–Volkoff [TOHL-muhn OH-pen-high-muhr VOHL-kawf ] limit'), 'tohl-muhn oh-pen-high-muhr vohl-kawf limit');
  assert.equal(say('Brassica oleracea (BRASS-ih-kuh oh-luh-RAY-see-uh) is'), 'brass-ick-ka oh-luh-ray-see-uh is');
  assert.equal(say('a solution of acetic [uh-SEE-tic] acid'), 'a solution of us-see-tic acid');
  assert.equal(say('the de Broglie [de-BROY] wavelength'), 'the de-broy wavelength');
  assert.equal(say('infundibulum (read: in-fun-DIB-yuh-lum) of'), 'in-fun-dib-yul-lum of');
  assert.equal(say('Spacing of (111) [one-one-one] planes'), 'Spacing of one-one-one planes');
  assert.equal(say('Type Ic (one-C) supernova'), 'Type one-C supernova');
  const mc = say('Which is ground tissue?', { choices: ['Parenchyma [pair-EN-kih-ma]', 'Xylem', '', ''] });
  assert.ok(mc.includes('pair-en-kim-ma') && !/Parenchyma|EN/.test(mc), mc);
  useRespellings(false);
});

test('text that only looks like a guide is read as written', () => {
  useRespellings(true);
  assert.equal(say('A (non-polar) solvent.'), 'A (non-polar) solvent.');
  assert.equal(say('iron (III) oxide'), 'iron three oxide');
  // a guide that fits no word just before it: the word is said and the guide skipped
  assert.equal(say('Small [PEE-wee]-associated RNAs'), 'Small associated RNAs');
  useRespellings(false);
});

test('with respellings on, words on the pronunciation list are said as listed', () => {
  useRespellings(true);
  setPronunciations('word,say\n# notes\ncnidaria,nye-DAIR-ee-uh\ncepheid,SEF-ee-id\neuler,OY-ler\ndiels,deelz\n');
  assert.equal(say('Members of Cnidaria, and Cepheids.'), 'Members of nye-dair-ee-uh, and sef-ee-ids.');
  assert.equal(say('Euler’s formula and the Diels-Alder reaction'), 'oy-lers formula and the deelz Alder reaction');
  // the list (checked by ear) wins over a guide printed in the question
  assert.equal(say('Cnidaria (NIGH-dare-ee-uh) are'), 'nye-dair-ee-uh are');
  setPronunciations('');
  useRespellings(false);
});

test('respellings are given to the voice in a form it reads well', () => {
  assert.equal(sayRespelling('kal-SER-ee-uh'), 'kal-ser-ee-uh');
  assert.equal(sayRespelling('AL-kye-n'), 'al-kyen');
  // pieces that don't look like words get spelled out by some voices ("sih" as S I H)
  assert.equal(sayRespelling('sih-LISH-ish'), 'sil-lish-ish');
  assert.equal(sayRespelling('A-con-druh-PLAY-shuh'), 'A-con-drup-play-sha');
  assert.equal(sayRespelling('puh-REN-kih-muh'), 'puh-ren-kim-ma');
  assert.equal(sayRespelling('p-k-a'), 'p k a');
});

test('a reading guide is read instead of the math it describes', () => {
  assert.equal(say('Find $x^2$ [read as: x squared] now.'), 'Find x squared now.');
  assert.equal(say('the 3’ [three prime] end'), 'the three prime end');
});

test('a guide with no READ in front is read instead of the math before it (report #68)', () => {
  assert.equal(say('The polar graph r = sin(2θ) [r equals sine of 2 theta] touches the unit circle'),
    'The polar graph r equals sine of 2 theta touches the unit circle');
  assert.equal(say('If it has a $\\sqrt{3}$ [square root of three] ratio'), 'If it has a square root of three ratio');
  // only the math the guide says: "f(x) =" stays
  assert.equal(say('the function f(x) = $a^{x}$ [a to the x power].'), 'the function f(x) = a to the x power.');
  assert.equal(say('For $x^{3}$ ≡ 1 (mod 2401) [x cubed is equivalent to 1 modulo 2,401] how many'),
    'For x cubed is equivalent to 1 modulo 2,401 how many');
  assert.equal(say('-$E_{a}$/R and 1/A [NEGATIVE E SUB A OVER R AND 1 OVER A] are'), 'negative E sub A over R and 1 over A are');
  // brackets that don't say math, or that follow words, are left alone
  assert.equal(say('An ATP [adenosine triphosphate] molecule'), 'An ATP [adenosine triphosphate] molecule');
  assert.equal(say('Evaluate [1919 divided by 2020] please'), 'Evaluate [1919 divided by 2020] please');
});

test('Greek letters in plain text are said by name, and Ω and μ after a number as units', () => {
  assert.equal(say('between θ = 0 and an α-helix with ΔH'), 'between theta = 0 and an alpha-helix with delta H');
  assert.equal(say('A 2 Ω resistor, a 1 kΩ one and 1 Ω [ohm].'), 'A 2 ohms resistor, a 1 kilohm one and 1 ohm.');
  assert.equal(say('A 5 μF capacitor and a 10μC charge'), 'A 5 microfarads capacitor and a 10 microcoulombs charge');
  assert.equal(say('the angular frequency Ω and friction μ'), 'the angular frequency omega and friction mu');
});

test('a READ guide for math written as plain text is read instead of it', () => {
  assert.equal(say('the equations x squared + y squared +4x−6y = 0 [READ: x squared plus y squared plus 4 x minus 6 y equals 0 ] and x squared + y squared − 4x − 2y = 4 [READ: x squared plus y squared minus 4 x minus 2 y equals 4 ]?'),
    'the equations x squared plus y squared plus 4 x minus 6 y equals 0 and x squared plus y squared minus 4 x minus 2 y equals 4?');
  assert.equal(say('its O(n) [read: big O of n] runtime'), 'its big O of n runtime');
  assert.equal(say('2 HCl (read: two H-C-L) forms'), 'two H-C-L forms');
  // each list item keeps its own label
  assert.equal(say('ions:\n1) Na+ (read: sodium plus)\n2) K+ (read: potassium plus)'), 'ions: one, sodium plus two, potassium plus');
  assert.equal(say('3) 1,5-dimethylcyclohexene [read: one five die-methyl cyclo-hex-EEN]'), 'three, one five die-methyl cyclo-hex-een');
});

test('a READ guide that is only how to say a word, or an instruction, is skipped', () => {
  assert.equal(say('the intersection chord [READ: kord ] of the two circles'), 'the intersection chord of the two circles');
  assert.equal(say('The frame reads: [read slowly] 5 prime'), 'The frame reads: 5 prime');
  assert.equal(say('initiators: 1) AIBN [read out the letters] 2) TMSCl'), 'initiators: one, AIBN two, TMSCl');
});

test('degree signs and ion charges are read as such, not as exponents', () => {
  assert.equal(say('at $25^{\\circ}$C.'), 'at 25 degrees Celsius.');
  assert.equal(say('an angle of $45^{o}$'), 'an angle of 45 degrees');
  assert.equal(say('below 0° Celsius, 30°C'), 'below 0 degrees Celsius, 30 degrees Celsius');
  assert.equal(say('$100^{\\circ}\\text{C}$'), '100 degrees Celsius');
  assert.equal(say('the $\\Delta G^{\\circ}$ and $E^{o}$'), 'the Delta G naught and E naught');
  assert.equal(say('$\\text{Fe}^{3+}$ and Fe^3+ ions'), 'Fe 3 plus and Fe 3 plus ions');
  assert.equal(say('$\\text{CO}_{3}^{2-}$, $F^{-}$, $O^{2–}$'), 'CO 3 2 minus , F minus , O 2 minus');
  // exponents stay exponents
  assert.equal(say('$10^{-34}$'), '10 to the minus 34');
  assert.equal(say('$x^{2}$'), 'x squared');
  assert.equal(say('x^2 + 1'), 'x^2 + 1');
});

test('characters that stop some voices mid-word are removed', () => {
  assert.equal(say('the di\u0000erence in tension'), 'the dierence in tension');
  assert.equal(say('the ﬁrst ﬂow'), 'the first flow');
});

test('math touching a word stays attached, and \\$ is a dollar sign, not math', async () => {
  const { tokensHtml, richText, plainText } = await import('../js/text.js');
  const toks = tokenize({ question: 'Is N$_{2}$ or $x^{2}$-y bigger than CO$_{2}$?' });
  assert.deepEqual(toks.map(t => [t.t, !!t.glue]), [['Is', false], ['N', false], ['$_{2}$', true], ['or', false], ['$x^{2}$', false], ['-y', true], ['bigger', false], ['than', false], ['CO', false], ['$_{2}$', true], ['?', true]]);
  assert.ok(!/N<\/span> <span/.test(tokensHtml(toks)));
  const money = 'Cadburys cost \\$2 each, and Toblerones cost \\$3 each.';
  assert.deepEqual(tokenize({ question: money }).map(t => t.t), ['Cadburys', 'cost', '$2', 'each,', 'and', 'Toblerones', 'cost', '$3', 'each.']);
  assert.ok(!tokenize({ question: money }).some(t => t.m));
  assert.equal(richText('costs \\$5 and $x$'), `costs $5 and ${richText('$x$').trim()}`);
  assert.equal(plainText('costs \\$5.99, then \\$0.39'), 'costs $5.99, then $0.39');
});

test('nested LaTeX is read as words', async () => {
  const { speakMath } = await import('../js/text.js');
  assert.equal(speakMath('$\\lim_{x \\to 2} \\frac{x^{6}-64}{x^{2}-4}$'), 'the limit as x approaches 2 of x to the 6 minus 64 over x squared minus 4');
  assert.equal(speakMath('$\\int_{0}^{1} e^{x}\\,dx$'), 'the integral from 0 to 1 of e to the x dx');
  assert.equal(speakMath('$\\sqrt[3]{4}$'), 'the cube root of 4');
  assert.equal(speakMath('$\\binom{n}{2}$'), 'n choose 2');
  assert.equal(speakMath('$3^{3^{3}}$'), '3 to the 3 cubed');
  assert.equal(speakMath('$\\text{H}_{2}\\text{O}_{2} \\to 2\\text{OH}$'), 'H 2 O 2 yields 2 OH');
});

// Ordering questions: the direction words are highlighted (token.key).
const keys = q => tokenize({ question: q }).filter(t => t.key).map(t => t.t).join(' ');
test('ordering questions highlight their direction words', () => {
  assert.equal(keys('Rank the following three bonds in order of increasing bond polarity:\n1) C-F\n2) C-H'), 'increasing');
  assert.equal(keys('Order the following three planets from most to least spherical: 1) Earth 2) Jupiter 3) Saturn.'), 'most to least spherical:');
  assert.equal(keys('Place the following three geologic time divisions from longest to shortest:\n1) Era'), 'longest to shortest:');
  assert.equal(keys('Order the following three stages in reverse chronological order:'), 'reverse chronological');
  // the list of things to order isn't searched
  assert.equal(keys('Order the following from least to greatest absorption:\n1) Proximal tubule\n2) Ascending loop of Henle'), 'least to greatest');
});
test('words like increasing are not highlighted outside ordering questions', () => {
  assert.equal(keys('What happens to the rate when increasing the temperature?'), '');
  assert.equal(keys('In order to increase yield, which reagent is added in decreasing amounts?'), '');
  assert.equal(keys('What is the sum of the first 5 terms in the increasing geometric sequence with first term 2?'), '');
  assert.equal(keys('A reaction is first order; what happens with increasing concentration?'), '');
  assert.match(tokenHtml({ t: 'increasing', key: true }), /<mark class="key">increasing<\/mark>/);
});

test('listPick: select-all and ordering questions with numbered lists', async () => {
  const { listPick, pickAnswer, maskTokens } = await import('../js/text.js');
  const q = (question, format = 'sa') => ({ question, format });
  assert.deepEqual(listPick(q('Order the following 3 volcanoes by increasing angle of repose:\n1) Stratovolcano\n2) Shield volcano\n3) Cinder cones')), { mode: 'order', n: 3, roman: false });
  assert.deepEqual(listPick(q('Identify all of the following four superconductors that are Type I:\n1) Aluminum\n2) YBCO\n3) Zinc\n4) Cuprate')), { mode: 'all', n: 4, roman: false });
  assert.deepEqual(listPick(q('Which of the following are vector quantities:\nI. Electric field\nII. Force\nIII. Kinetic Energy')), { mode: 'all', n: 3, roman: true });
  assert.deepEqual(listPick(q('Which of the following substances can conduct electricity? I) Graphite II) HNO3 III) HCl')), { mode: 'all', n: 3, roman: true });
  // not lists to tap
  assert.deepEqual(listPick(q('Of the following 4 pairs of biomarkers and diseases, which are primarily predictive?\n1) HER2 and breast cancer\n2) BNP and heart failure\n3) Ki-67 and prostate cancer\n4) Lysozyme C and sarcoidosis')), { mode: 'all', n: 4, roman: false });
  assert.equal(listPick(q('For each of the following three mammals, identify the order to which it belongs:\n1) Rabbit\n2) Bat\n3) Dogs?')), null);
  assert.equal(listPick(q('Answer the following two questions about quartz:\n1) What polymorph forms?\n2) What is its formula?')), null);
  assert.equal(listPick(q('An aqueous solution of silver (I) acetate and iron (II) nitrate: what precipitates?')), null);
  assert.equal(listPick(q('What is 1. 2 times 3?')), null);
  assert.equal(listPick(q('Identify all of the following:\nW) a\nX) b\nY) c\nZ) d', 'mc')), null);
  assert.equal(pickAnswer({ mode: 'order', roman: false }, [2, 1, 3]), '2, 1, 3');
  assert.equal(pickAnswer({ mode: 'all', roman: true }, [1, 3]), 'I, III');
  assert.equal(pickAnswer({ mode: 'all', roman: false }, []), 'None');
  const masked = maskTokens(tokenize({ question: 'Mitochondria make $\\text{ATP}$ (1)' }));
  assert.deepEqual(masked.map(t => t.t), ['Miinnnnnniin', 'mnnn', '$\\text{ATP}$', '(0)']);
});

test('plain text keeps all math, and Search Google keeps the whole question', async () => {
  const { plainText } = await import('../js/text.js');
  assert.equal(plainText('$\\frac{x^{6}-64}{x^{2}-4}$'), '(x^6-64)/(x^2-4)');
  assert.equal(plainText('$\\ln(\\lceil x \\rceil)$'), 'ln(⌈ x ⌉)');
  assert.equal(plainText('$\\sqrt[3]{4}$ and $\\sqrt{144}$'), '∛4 and √144');
  assert.equal(plainText('$25^{\\circ}\\text{C}$'), '25°C');
  assert.equal(plainText('$3\\ket{0} - 2i\\ket{1}$'), '3|0⟩ - 2i|1⟩');
  const { searchText, googleUrl } = await import('../js/game-view.js');
  const q = {
    question: 'x and y are chosen uniformly at random from the closed interval [0,2]. What is the probability that x $\\cdot$ y < 1? [READ: x times y]',
    choices: ['(2 ln(2) + 1)/4', '(2 ln(2) – 1)/4', '(ln(2) + 1)/2', '(ln(2) – 1)/2'],
  };
  assert.equal(searchText(q), 'x and y are chosen uniformly at random from the closed interval [0,2]. What is the probability that x · y < 1? [READ: x times y] W) (2 ln(2) + 1)/4 X) (2 ln(2) – 1)/4 Y) (ln(2) + 1)/2 Z) (ln(2) – 1)/2');
  const long = { question: 'word '.repeat(1000) + 'END' };
  assert.ok(decodeURIComponent(googleUrl(long).split('q=')[1]).endsWith('END'));
});

test('list labels and Roman numerals are said as numbers (report #23)', () => {
  // the voice said "I)" as the letter I and "II)" as 2 ("I, 2, 3"), and "Topoisomerase VI" as "V"
  assert.equal(say('Identify all of the following:\n1) Topoisomerase IV\n2) DNA Gyrase\n3) Topoisomerase VI'),
    'Identify all of the following: one, Topoisomerase four two, DNA Gyrase three, Topoisomerase six');
  assert.equal(say('Which are true:\nI) An inversion\nII) A rotation\nIII) A reflection'),
    'Which are true: one, An inversion two, A rotation three, A reflection');
  assert.equal(say('aromatic properties: I. 3 II. 6 III. 9 IV. 12'), 'aromatic properties: one, 3 two, 6 three, 9 four, 12');
  assert.equal(say('a sarcomere: (1) Myosin, (2) Actin'), 'a sarcomere: one, Myosin, two, Actin');
  // oxidation states, and a guide that only repeats the number
  assert.equal(say('Nickel (II) sulfide and copper(I) and vanadium (V) oxide'), 'Nickel two sulfide and copper one and vanadium five oxide');
  assert.equal(say('cytochrome b is in complex III [three].'), 'cytochrome b is in complex three .');
  assert.equal(say('MHC Class I [one]? Photosystem I, Type II and Factor X'), 'MHC Class one ? Photosystem one, Type two and Factor ten');
  // a lone I, V or X is a variable or a letter; XX is chromosomes; numbers in brackets aren't labels
  assert.equal(say('A wire carries a current I. If I go to planet X, what is V?'), 'A wire carries a current I. If I go to planet X, what is V?');
  assert.equal(say('the XX fetus'), 'the XX fetus');
  assert.equal(say('in equation (1), and the points (1, 8) and (2, 3)'), 'in equation (1), and the points (1, 8) and (2, 3)');
  assert.equal(say('quadruples: I) (3, 4, 12, 13) II) (6, 10, 15, 17)'), 'quadruples: one, (3, 4, 12, 13) two, (6, 10, 15, 17)');
  assert.equal(say('$x^{y}$ + $y^{x}$ = 4. What is x?').endsWith('= 4. What is x?'), true);
});

test('LaTeX symbols have words, and spacing commands are silent', () => {
  assert.equal(say('$\\text{N}_{2}\\text{O}_{4} \\rightleftharpoons 2\\text{NO}_{2}$'), 'N 2 O 4 in equilibrium with 2 NO 2');
  assert.equal(say('$2\\text{H}_{2} + \\text{O}_{2} \\to 2\\text{H}_{2}\\text{O}$'), '2 H 2 plus O 2 yields 2 H 2 O');
  assert.equal(say('$6 \\div 3$'), '6 divided by 3');
  assert.equal(say('$5~\\text{N}$ and $\\{1, 2\\}$'), '5 N and 1, 2');
  assert.equal(say('$\\psi$ and $\\eta$'), 'psi and eta');
});
