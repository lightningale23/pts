// Download questions (js/export.js): text, spreadsheet, flashcards, printable HTML and the Word file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toText, toCsv, toFlashcards, toHtml, toDocx, zip, crc32, MISSED } from '../js/export.js';

const mc = {
  id: 'abc1', subject: 'Physics', type: 'tossup', format: 'mc', set: 'MIT 2025', round: '3', num: '4',
  question: 'Which is largest?', choices: ['$\\sqrt{2}$', '1', 'π', '3'], answer: 'Y) π', answerLetter: 'Y', answerText: 'π',
};
const sa = {
  id: 'def2', subject: 'Biology', type: 'bonus', format: 'sa', set: 'Texas 2026', round: 'Finals', num: '12',
  question: 'Order these:\n1) cell\n2) tissue', answer: '1, 2', accept: 'cell, tissue',
  notes: 'packet answer: 2, 1; why: cells come first',
};
const items = [{ q: mc, given: 'X', result: 'incorrect' }, { q: sa }];

test('text: questions, choices, answers under each one, math written out', () => {
  const t = toText(items, { title: 'Saved', date: '2026-12-06' });
  assert.match(t, /^Saved\n2 questions · 2026-12-06/);
  assert.match(t, /1\. Physics · Toss-up · Multiple choice\nMIT 2025, Round 3, #4 · ID abc1\nWhich is largest\?\nW\) √2\nX\) 1/);
  assert.match(t, /Answer: Y\) π\nYour answer: “X” \(wrong\)/);
  assert.match(t, /2\. Biology · Bonus · Short answer\nTexas 2026, Finals, #12/);
  assert.match(t, /Order these:\n1\) cell\n2\) tissue\nAnswer: 1, 2\nAlso accepted: cell, tissue\nCorrected from the packet's answer: 2, 1 \(cells come first\)/);
});

test('text: answer key at the end, or no answers, or without my answers', () => {
  const key = toText(items, { answers: 'key' });
  assert.ok(key.indexOf('Answer key') > key.indexOf('2) tissue'));
  assert.match(key, /Answer key\n\n1\. Y\) π\n2\. 1, 2\n {3}Also accepted: cell, tissue/);
  assert.match(key, /Which is largest\?[\s\S]*Your answer: “X” \(wrong\)[\s\S]*Answer key/);   // mine stays with the question
  const none = toText(items, { answers: 'none', mine: false });
  assert.doesNotMatch(none, /Answer|Your answer/);
});

test('csv: one row per question, quoted where needed, BOM for Excel', () => {
  const c = toCsv(items);
  assert.ok(c.startsWith('﻿#,ID,Subject,'));
  const lines = c.slice(1).split('\r\n');
  assert.equal(lines[0], '#,ID,Subject,Type,Format,Set,Round,Number,Question,W,X,Y,Z,Answer,Also accepted,Your answer,Result');
  assert.equal(lines[1], '1,abc1,Physics,Toss-up,Multiple choice,MIT 2025,Round 3,4,Which is largest?,√2,1,π,3,Y) π,,X,wrong');
  assert.match(c, /"Order these:\n1\) cell\n2\) tissue",,,,,"1, 2","cell, tissue",,/);
  assert.doesNotMatch(toCsv([{ q: mc }]), /Your answer/);      // no column when nothing was answered
});

test('flashcards: question tab answer, one line each', () => {
  const f = toFlashcards(items).split('\n');
  assert.equal(f[0], 'Which is largest? W) √2 X) 1 Y) π Z) 3\tY) π');
  assert.equal(f[1], 'Order these: 1) cell 2) tissue\t1, 2 (also: cell, tissue)');
});

test('printable html escapes text and lists the answer key', () => {
  const h = toHtml([{ q: { ...mc, question: 'Is 1 < 2 & 3?' } }], { answers: 'key', title: '<b>' });
  assert.match(h, /&lt;b&gt;/);
  assert.match(h, /Is 1 &lt; 2 &amp; 3\?/);
  assert.match(h, /class="px-key"/);
});

test('crc32 matches the standard check value', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xCBF43926);
});

// Read a stored zip back: names and contents, checking each CRC.
function unzip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  assert.equal(v.getUint32(end, true), 0x06054b50);
  const n = v.getUint16(end + 10, true);
  let p = v.getUint32(end + 16, true);
  const out = new Map();
  for (let i = 0; i < n; i++) {
    assert.equal(v.getUint32(p, true), 0x02014b50);
    const crc = v.getUint32(p + 16, true), size = v.getUint32(p + 20, true), nameLen = v.getUint16(p + 28, true), off = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
    const start = off + 30 + v.getUint16(off + 26, true);
    const data = bytes.subarray(start, start + size);
    assert.equal(crc32(data), crc, name);
    out.set(name, data);
    p += 46 + nameLen;
  }
  return out;
}

test('zip round-trips', () => {
  const files = unzip(zip([['a.txt', 'héllo'], ['b/c.bin', new Uint8Array([1, 2, 3])]]));
  assert.equal(new TextDecoder().decode(files.get('a.txt')), 'héllo');
  assert.deepEqual([...files.get('b/c.bin')], [1, 2, 3]);
});

test('docx: the parts Word needs, text escaped, pictures embedded', () => {
  const pic = { ...mc, id: 'vis1', image: 'data/visuals/vis1.webp', type: 'bonus', question: 'What is shown <here>?' };
  const png = new Uint8Array([137, 80, 78, 71]);
  const files = unzip(toDocx([...items, { q: pic }], { answers: 'key' }, new Map([['vis1', { data: png, w: 800, h: 400 }]])));
  assert.deepEqual([...files.keys()].sort(), ['[Content_Types].xml', '_rels/.rels', 'word/_rels/document.xml.rels', 'word/document.xml', 'word/media/image1.png', 'word/styles.xml']);
  const doc = new TextDecoder().decode(files.get('word/document.xml'));
  assert.match(doc, /What is shown &lt;here&gt;\?/);
  assert.match(doc, /r:embed="rIdImg1"/);
  assert.match(doc, /<w:pageBreakBefore\/>.*Answer key/);
  assert.match(new TextDecoder().decode(files.get('word/_rels/document.xml.rels')), /Id="rIdImg1"[^>]*Target="media\/image1.png"/);
  // A picture that couldn't be loaded becomes a link line.
  const noPic = new TextDecoder().decode(unzip(toDocx([{ q: pic }])).get('word/document.xml'));
  assert.match(noPic, /\[Picture: data\/visuals\/vis1.webp\]/);
});

test('missed means wrong, neg, not buzzed or gave up', () => {
  assert.deepEqual([...MISSED].sort(), ['dead', 'gaveup', 'incorrect', 'neg']);
});
