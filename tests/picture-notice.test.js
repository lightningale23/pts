// The notice under pictures drawn or labeled with AI (pictureNotice in js/questions.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseQuestions, pictureNotice } from '../js/questions.js';
import { metaOf } from '../js/engine.js';

const qs = parseQuestions(readFileSync(new URL('../data/visual-bonuses.csv', import.meta.url), 'utf8'));
const byId = new Map(qs.map(q => [q.id, q]));

test('every drawn picture and added photo has the notice, the packets’ own pictures have none', () => {
  const shown = qs.filter(pictureNotice);
  assert.equal(shown.length, qs.filter(q => /picture (re)?drawn for the site|(^|; )(photo|image): /.test(q.notes)).length);
  assert.ok(shown.length >= 38);
  assert.equal(pictureNotice({ notes: 'writer: AB', image: 'x.webp' }), null);
});

test('photos are not called AI-made, and their credit stays out of what is sent before the answer', () => {
  assert.equal(metaOf(byId.get('16tya1n')).picNote, 'Real photo, picked and labeled with AI');
  assert.equal(metaOf(byId.get('13z4fjc')).picNote, 'Real photo, picked and cropped with AI');
  assert.equal(metaOf(byId.get('dla9wa')).picNote, 'Real image, picked and labeled with AI');
  assert.match(metaOf(byId.get('13sgfq0')).picNote, /^Drawn with AI/);
  assert.match(pictureNotice(byId.get('16tya1n')).credit, /Carlin J\. Green, USGS \(public domain\).*azurite-and-malachite$/);
  assert.match(pictureNotice(byId.get('13sgfq0')).credit, /Argonne/);
});
