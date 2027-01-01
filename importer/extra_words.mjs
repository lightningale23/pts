// The answer checker's words that are only in the question banks loaded on demand (the Department of Energy
// rounds and the practice banks), written to data/extra-words.txt so the site has them without those banks:
// a typo that spells another term is ruled the same whether they've been loaded or not.
// Run after changing those banks: node importer/extra_words.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseQuestions, isDoeFile } from '../js/questions.js';
import { setVocabulary, buildVocabulary } from '../js/checker.js';
import { CONFIG } from '../js/config.js';

const path = f => new URL(`../${f}`, import.meta.url);
function wordsOf(files) {
  setVocabulary(files.flatMap(f => parseQuestions(readFileSync(path(f), 'utf8'))).flatMap(q => [q.answer, q.accept, ...(q.choices || [])]));
  return buildVocabulary();
}
export function extraWords() {
  const { bankFiles, practiceFiles } = CONFIG.competitions.sb;
  const main = wordsOf(bankFiles.filter(f => !isDoeFile(f)));
  return [...wordsOf([...bankFiles.filter(isDoeFile), ...practiceFiles])].filter(w => !main.has(w)).sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const words = extraWords();
  writeFileSync(path(CONFIG.competitions.sb.extraWords), `${words.join('\n')}\n`);
  console.log(`${words.length} words`);
}
