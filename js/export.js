import { $, el, escapeHtml, store } from './util.js';
import { richText, plainText } from './text.js';
import { packetAnswer, pictureNotice } from './questions.js';
import { setName, sourceText } from './sets.js';

// Download questions (Saved page, This session, Stats → past questions) as a PDF (the browser's
// print dialog: "Save as PDF"), a Word file, plain text, a spreadsheet or flashcards.
// An item is { q, given?, result?, points?, ts? }; q is a bank question (or a saved copy of one).

export const FORMATS = [
  { id: 'pdf', label: 'PDF', hint: 'Opens the print dialog: pick "Save as PDF", or print it.' },
  { id: 'docx', label: 'Word (.docx)', hint: 'Opens in Word, Google Docs or Pages. Pictures included.' },
  { id: 'txt', label: 'Text (.txt)', hint: 'Plain text; math written out (√2, x^2).' },
  { id: 'csv', label: 'Spreadsheet (.csv)', hint: 'One row per question, for Excel or Google Sheets.' },
  { id: 'tsv', label: 'Flashcards (.txt)', hint: 'Question, tab, answer: import into Quizlet or Anki.' },
];

const RESULT = { correct: 'right', incorrect: 'wrong', neg: 'neg', dead: 'not buzzed', gaveup: 'gave up', skipped: 'skipped', none: 'someone else answered' };
export const MISSED = new Set(['incorrect', 'neg', 'dead', 'gaveup']);

const roundName = r => (/^\d+$/.test(String(r)) ? `Round ${r}` : r);
const kind = q => (q.type === 'bonus' ? (q.image ? 'Visual bonus' : 'Bonus') : (q.image ? 'Visual toss-up' : 'Toss-up'));
export const sourceLine = q => sourceText(q);
export const headLine = q => [q.subject, kind(q), q.format === 'mc' ? 'Multiple choice' : 'Short answer'].filter(Boolean).join(' · ');
// "W) TEXT" for multiple choice, else the key as written.
export const answerOf = q => (q.choices && q.answerLetter ? `${q.answerLetter}) ${q.answerText}` : q.answer || '');
// Question text as plain lines (list items keep their own line).
export const plainLines = text => String(text || '').split('\n').map(plainText).filter(Boolean);
const choiceList = q => (q.choices || []).map((c, i) => (c ? [`${'WXYZ'[i]})`, c] : null)).filter(Boolean);
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
// "“X” (wrong)", or just "Gave up" / "Not buzzed" when nothing was typed.
const yours = it => (it.given ? `“${it.given}”${RESULT[it.result] ? ` (${RESULT[it.result]})` : ''}` : RESULT[it.result] ? cap(RESULT[it.result]) : '');

// options: { answers: 'inline' | 'key' | 'none', mine: boolean, title, date }
function defaults(o = {}) { return { answers: 'inline', mine: true, title: 'pts questions', date: today(), ...o }; }
export function today(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const countLine = (n, date) => `${n} question${n === 1 ? '' : 's'} · ${date}`;

const picNote = q => (pictureNotice(q) ? [pictureNotice(q).short] : []);

// What goes under a question (inline) or in the answer key: [label, text] pairs; texts may hold $math$.
function answerRows(it, o) {
  const q = it.q, rows = [['Answer', answerOf(q)]];
  if (q.accept) rows.push(['Also accepted', q.accept]);
  const pa = packetAnswer(q);
  if (pa) rows.push(["Corrected from the packet's answer", pa.answer + (pa.why ? ` (${pa.why})` : '')]);
  if (pictureNotice(q)?.credit) rows.push(['Picture', pictureNotice(q).credit]);
  if (o.mine && yours(it)) rows.push(['Your answer', yours(it)]);
  return rows;
}
const mineOnly = (it, o) => (o.mine && yours(it) ? [['Your answer', yours(it)]] : []);

// ── Plain text ───────────────────────────────────────────────────────────
export function toText(items, opts) {
  const o = defaults(opts);
  const out = [o.title, countLine(items.length, o.date), ''];
  const rows = (it) => (o.answers === 'inline' ? answerRows(it, o) : mineOnly(it, o));
  items.forEach((it, i) => {
    const q = it.q;
    out.push(`${i + 1}. ${headLine(q)}`);
    const src = [sourceLine(q), q.id ? `ID ${q.id}` : ''].filter(Boolean).join(' · ');
    if (src) out.push(src);
    if (q.image) out.push(`[Picture: ${pictureUrl(q.image)}]`, ...picNote(q));
    out.push(...plainLines(q.question));
    for (const [l, c] of choiceList(q)) out.push(`${l} ${plainText(c)}`);
    for (const [l, v] of rows(it)) out.push(`${l}: ${plainText(v)}`);
    out.push('');
  });
  if (o.answers === 'key' && items.length) {
    out.push('Answer key', '');
    items.forEach((it, i) => {
      const [[, a], ...rest] = answerRows({ ...it, given: '', result: '' }, o);
      out.push(`${i + 1}. ${plainText(a)}`, ...rest.map(([l, v]) => `   ${l}: ${plainText(v)}`));
    });
    out.push('');
  }
  return out.join('\n');
}

// ── Spreadsheet and flashcards ───────────────────────────────────────────
export function toCsv(items, opts) {
  const o = defaults(opts);
  const mine = o.mine && items.some(it => it.given || it.result);
  const cols = ['#', 'ID', 'Subject', 'Type', 'Format', 'Set', 'Round', 'Number', 'Question', 'W', 'X', 'Y', 'Z'];
  if (o.answers !== 'none') cols.push('Answer', 'Also accepted');
  if (mine) cols.push('Your answer', 'Result');
  const esc = v => (/[",\n\r]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''));
  const rows = items.map((it, i) => {
    const q = it.q, ch = q.choices || [];
    const r = [i + 1, q.id, q.subject, kind(q), q.format === 'mc' ? 'Multiple choice' : 'Short answer', setName(q.set), q.round ? roundName(q.round) : '', q.num,
      plainLines(q.question).join('\n'), ...[0, 1, 2, 3].map(k => (ch[k] ? plainText(ch[k]) : ''))];
    if (o.answers !== 'none') r.push(plainText(answerOf(q)), plainText(q.accept));
    if (mine) r.push(it.given || '', RESULT[it.result] || '');
    return r.map(esc).join(',');
  });
  return `﻿${[cols.join(','), ...rows].join('\r\n')}\r\n`;   // the BOM makes Excel read it as UTF-8
}

export function toFlashcards(items) {
  const flat = s => s.replace(/[\t\r\n]+/g, ' ').trim();
  return items.map(({ q }) => {
    const front = [...plainLines(q.question), ...choiceList(q).map(([l, c]) => `${l} ${plainText(c)}`)].join(' ');
    const back = plainText(answerOf(q)) + (q.accept ? ` (also: ${plainText(q.accept)})` : '');
    return `${flat(front)}\t${flat(back)}`;
  }).join('\n') + '\n';
}

// ── Printable page (PDF) ─────────────────────────────────────────────────
export function toHtml(items, opts) {
  const o = defaults(opts);
  const rows = rs => rs.map(([l, v]) => `<p class="px-ans"><b>${escapeHtml(l)}:</b> ${l === 'Your answer' ? escapeHtml(v) : richText(v)}</p>`).join('');
  const body = items.map((it, i) => {
    const q = it.q;
    const src = [sourceLine(q), q.id ? `ID ${q.id}` : ''].filter(Boolean).join(' · ');
    const choices = choiceList(q).map(([l, c]) => `<li><b>${l}</b> ${richText(c)}</li>`).join('');
    return `<section class="px-q"><p class="px-head"><b>${i + 1}.</b> ${escapeHtml(headLine(q))}${src ? `<span class="px-src">${escapeHtml(src)}</span>` : ''}</p>`
      + (q.image ? `<img class="px-img" src="${escapeHtml(pictureUrl(q.image))}" alt="">${picNote(q).map(n => `<p class="px-src">${escapeHtml(n)}</p>`).join('')}` : '')
      + `<p class="px-text">${richText(q.question)}</p>`
      + (choices ? `<ul class="px-choices">${choices}</ul>` : '')
      + rows(o.answers === 'inline' ? answerRows(it, o) : mineOnly(it, o))
      + '</section>';
  }).join('');
  const key = o.answers === 'key' && items.length
    ? `<section class="px-key"><h2>Answer key</h2><ol>${items.map(it => {
      const [[, a], ...rest] = answerRows({ ...it, given: '', result: '' }, o);
      return `<li>${richText(a)}${rest.map(([l, v]) => `<span class="px-extra">${escapeHtml(l)}: ${richText(v)}</span>`).join('')}</li>`;
    }).join('')}</ol></section>`
    : '';
  return `<header class="px-title"><h1>${escapeHtml(o.title)}</h1><p>${escapeHtml(countLine(items.length, o.date))}</p></header>${body}${key}`;
}

// ── Word (.docx): a small hand-written Office Open XML file, zipped without compression ──
const xml = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// A run of text; opts: bold, size (half-points), color, italic.
function run(text, { bold, size, color, italic } = {}) {
  const pr = (bold ? '<w:b/>' : '') + (italic ? '<w:i/>' : '') + (color ? `<w:color w:val="${color}"/>` : '') + (size ? `<w:sz w:val="${size}"/>` : '');
  return `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
}
function para(runs, { after = 60, before = 0, keepNext = false, indent = 0, pageBreak = false } = {}) {
  const pr = (keepNext ? '<w:keepNext/>' : '') + (pageBreak ? '<w:pageBreakBefore/>' : '')
    + `<w:spacing w:before="${before}" w:after="${after}"/>` + (indent ? `<w:ind w:left="${indent}"/>` : '');
  return `<w:p><w:pPr>${pr}</w:pPr>${[].concat(runs).join('')}</w:p>`;
}
function picture(rid, n, w, h) {
  const maxW = 5.5 * 914400, maxH = 4 * 914400;                     // EMU: 5.5 × 4 inches at most
  let cx = w * 9525, cy = h * 9525;                                   // 96 dpi
  const s = Math.min(1, maxW / cx, maxH / cy);
  cx = Math.round(cx * s); cy = Math.round(cy * s);
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Picture ${n}"/>`
    + '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
    + `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="picture${n}.png"/><pic:cNvPicPr/></pic:nvPicPr>`
    + `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
    + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>`
    + '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
}

// images: Map of q.id → { data: Uint8Array (PNG), w, h } (pixels). Returns the zip's bytes.
export function toDocx(items, opts, images = new Map()) {
  const o = defaults(opts);
  const GRAY = '666666';
  const media = [];
  const ps = [
    para(run(o.title, { bold: true, size: 36 }), { after: 40 }),
    para(run(countLine(items.length, o.date), { color: GRAY, size: 20 }), { after: 240 }),
  ];
  const answerParas = rows => rows.map(([l, v]) => para([run(`${l}: `, { bold: true }), run(l === 'Your answer' ? v : plainText(v))], { after: 40 }));
  items.forEach((it, i) => {
    const q = it.q;
    const src = [sourceLine(q), q.id ? `ID ${q.id}` : ''].filter(Boolean).join(' · ');
    ps.push(para([run(`${i + 1}. `, { bold: true }), run(headLine(q), { bold: true }), src ? run(`   ${src}`, { color: GRAY, size: 18 }) : ''],
      { before: i ? 240 : 0, keepNext: true }));
    const img = q.image && images.get(q.id);
    if (img) {
      const rid = `rIdImg${media.length + 1}`;
      media.push({ rid, name: `media/image${media.length + 1}.png`, data: img.data });
      ps.push(para(picture(rid, media.length, img.w, img.h), { keepNext: true }));
    } else if (q.image) ps.push(para(run(`[Picture: ${pictureUrl(q.image)}]`, { italic: true, color: GRAY })));
    for (const n of picNote(q)) ps.push(para(run(n, { italic: true, color: GRAY, size: 18 })));
    for (const line of plainLines(q.question)) ps.push(para(run(line)));
    for (const [l, c] of choiceList(q)) ps.push(para([run(`${l} `, { bold: true }), run(plainText(c))], { indent: 360 }));
    ps.push(...answerParas(o.answers === 'inline' ? answerRows(it, o) : mineOnly(it, o)));
  });
  if (o.answers === 'key' && items.length) {
    ps.push(para(run('Answer key', { bold: true, size: 28 }), { pageBreak: true, after: 160 }));
    items.forEach((it, i) => {
      const [[, a], ...rest] = answerRows({ ...it, given: '', result: '' }, o);
      ps.push(para([run(`${i + 1}. `, { bold: true }), run(plainText(a))], { after: rest.length ? 0 : 60 }));
      for (const [l, v] of rest) ps.push(para(run(`${l}: ${plainText(v)}`, { color: GRAY, size: 18 }), { indent: 360 }));
    });
  }
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
    + 'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${NS}><w:body>${ps.join('')}`
    + '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>';
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
    + '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault>'
    + '<w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
    + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>';
  const rel = (id, type, target) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
  const RELS = 'xmlns="http://schemas.openxmlformats.org/package/2006/relationships"';
  const files = [
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + '<Default Extension="png" ContentType="image/png"/>'
      + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
      + '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships ${RELS}>${rel('rId1', 'officeDocument', 'word/document.xml')}</Relationships>`],
    ['word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships ${RELS}>${rel('rIdStyles', 'styles', 'styles.xml')}`
      + `${media.map(m => rel(m.rid, 'image', m.name)).join('')}</Relationships>`],
    ['word/document.xml', document],
    ['word/styles.xml', styles],
    ...media.map(m => [`word/${m.name}`, m.data]),
  ];
  return zip(files);
}

// ── Zip (stored, no compression) ─────────────────────────────────────────
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
// files: [[name, string | Uint8Array]] → Uint8Array
export function zip(files) {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const [name, content] of files) {
    const nameBytes = enc.encode(name);
    const data = typeof content === 'string' ? enc.encode(content) : content;
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);               // names are UTF-8
    local.setUint16(8, 0, true);                    // stored
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, 0, true);
    cen.setUint16(12, time, true);
    cen.setUint16(14, date, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, data.length, true);
    cen.setUint32(24, data.length, true);
    cen.setUint16(28, nameBytes.length, true);
    cen.setUint32(42, offset, true);
    parts.push(new Uint8Array(local.buffer), nameBytes, data);
    central.push(new Uint8Array(cen.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const cenSize = central.reduce((a, b) => a + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cenSize, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let p = 0;
  for (const b of all) { out.set(b, p); p += b.length; }
  return out;
}

// ── In the browser ───────────────────────────────────────────────────────
function pictureUrl(src) {
  if (typeof location === 'undefined' || /^[a-z]+:/i.test(src)) return src;
  const u = new URL(src, location.href);
  return u.protocol === 'file:' ? src : u.href;     // the offline app's pictures have no web address
}

function download(name, data, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// A visual bonus's picture as PNG (Word files can't count on WebP); null if it can't be loaded.
function pngOf(src) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        c.getContext('2d').drawImage(img, 0, 0);
        c.toBlob(b => (b ? b.arrayBuffer().then(buf => resolve({ data: new Uint8Array(buf), w: c.width, h: c.height }), () => resolve(null)) : resolve(null)), 'image/png');
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// PDF: the questions go into #print-root, everything else is hidden while printing (css "Printing").
// Printing the page itself (not a pop-up or frame) works on phones too, and KaTeX is already loaded.
async function printItems(items, o, fileBase) {
  let root = $('#print-root');
  if (!root) { root = el('div', { id: 'print-root' }); document.body.append(root); }
  root.innerHTML = toHtml(items, o);
  await Promise.all([...root.querySelectorAll('img')].map(img => (img.complete ? null : new Promise(r => { img.onload = img.onerror = r; }))));
  const title = document.title;
  document.title = fileBase;                        // the suggested PDF file name
  document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); document.title = title; root.replaceChildren(); };
  window.addEventListener('afterprint', done, { once: true });
  window.print();
}

export async function exportItems(items, format, opts = {}) {
  const o = defaults(opts);
  const base = `${o.file || 'pts-questions'}-${o.date}`;
  if (format === 'pdf') return printItems(items, o, base);
  if (format === 'txt') return download(`${base}.txt`, toText(items, o), 'text/plain;charset=utf-8');
  if (format === 'csv') return download(`${base}.csv`, toCsv(items, o), 'text/csv;charset=utf-8');
  if (format === 'tsv') return download(`${base}-flashcards.txt`, toFlashcards(items), 'text/plain;charset=utf-8');
  if (format === 'docx') {
    const images = new Map();
    for (const it of items) if (it.q.image && !images.has(it.q.id)) { const p = await pngOf(it.q.image); if (p) images.set(it.q.id, p); }
    return download(`${base}.docx`, toDocx(items, o, images), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  }
}

const FORMAT_KEY = 'pts.export.v1';
const lastChoice = () => store.get(FORMAT_KEY, null) || {};

// The Download dialog. sets: [{ label, items }] (a "Which questions" choice when more than one);
// mine: the items carry the player's own answers. file: the file name's start ("pts-saved").
export function openExport({ title, sets, file, mine = false }) {
  const d = $('#dialog');
  const last = lastChoice();
  let fmt = FORMATS.some(f => f.id === last.format) ? last.format : 'pdf';
  const chip = (name, value, label, checked) => el('label', { class: 'chip' },
    el('input', { type: 'radio', name, value, checked }), label);
  const which = sets.length > 1 ? el('select', { class: 'export-which', 'aria-label': 'Which questions' },
    sets.map((s, i) => el('option', { value: i }, `${s.label} (${s.items.length})`))) : null;
  const missed = mine ? el('input', { type: 'checkbox' }) : null;
  const mineBox = mine ? el('input', { type: 'checkbox', checked: last.mine !== false }) : null;
  const ans0 = ['inline', 'key', 'none'].includes(last.answers) ? last.answers : 'inline';
  const answers = el('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Answers' },
    chip('exp-ans', 'inline', 'Under each question', ans0 === 'inline'),
    chip('exp-ans', 'key', 'Answer key at the end', ans0 === 'key'),
    chip('exp-ans', 'none', 'Leave out', ans0 === 'none'));
  const answersField = el('div', { class: 'export-field' }, el('span', { class: 'export-label' }, 'Answers'), answers);
  const hint = el('p', { class: 'export-hint' });
  const count = el('span', { class: 'export-count' });
  const go = el('button', { class: 'btn primary', type: 'button' }, 'Download');
  const fmts = el('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'File type' },
    FORMATS.map(f => chip('exp-fmt', f.id, f.label, f.id === fmt)));
  fmts.addEventListener('change', () => { fmt = fmts.querySelector('input:checked').value; draw(); });
  const chosen = () => {
    let items = sets[which ? +which.value : 0].items;
    if (missed?.checked) items = items.filter(it => MISSED.has(it.result));
    return items;
  };
  function draw() {
    hint.textContent = FORMATS.find(f => f.id === fmt).hint;
    answersField.hidden = fmt === 'tsv';
    const n = chosen().length;
    count.textContent = `${n} question${n === 1 ? '' : 's'}`;
    go.disabled = !n;
    go.textContent = fmt === 'pdf' ? 'Print / Save as PDF' : 'Download';
  }
  which?.addEventListener('change', draw);
  missed?.addEventListener('change', draw);
  go.addEventListener('click', async () => {
    const opts = { answers: answers.querySelector('input:checked')?.value || 'inline', mine: !!mineBox?.checked, title, file };
    store.set(FORMAT_KEY, { ...last, format: fmt, answers: opts.answers, ...(mineBox ? { mine: opts.mine } : {}) });
    const items = chosen();
    d.close();
    await exportItems(items, fmt, opts);
  });
  d.replaceChildren(...[
    el('h2', {}, `Download: ${title}`),
    which ? el('div', { class: 'export-field' }, el('span', { class: 'export-label' }, 'Which questions'), which) : null,
    mine ? el('label', { class: 'export-check' }, missed, ' Only ones I missed (wrong, neg or not buzzed)') : null,
    el('div', { class: 'export-field' }, el('span', { class: 'export-label' }, 'File type'), fmts, hint),
    answersField,
    mine ? el('label', { class: 'export-check' }, mineBox, ' Include what I answered') : null,
    el('div', { class: 'actions' }, count, el('span', { class: 'spacer' }),
      el('button', { class: 'btn', type: 'button', onclick: () => d.close() }, 'Cancel'), go)].filter(Boolean));
  draw();
  d.showModal();
}
