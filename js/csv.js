import { breathe } from './util.js';

// RFC 4180 CSV parser: handles quoted fields, escaped quotes and newlines inside quotes.
// Built for large question banks (tens of thousands of rows): fields are cut out with
// slice()/indexOf() instead of being built up one character at a time.
// onRow gets each row's fields, blank rows left out.
export function scanCSV(text, onRow) {
  const give = r => { for (const v of r) if (v !== '' && v.trim() !== '') { onRow(r); return; } };
  let row = [];
  const n = text.length;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; // BOM
  let field = ''; // text gathered for a field that contained quotes
  let start = i;  // start of the current unquoted run
  while (i < n) {
    const c = text.charCodeAt(i);
    if (c === 34) { // " : copy the quoted run, turning "" into "
      field += text.slice(start, i);
      let j = i + 1;
      for (;;) {
        const q = text.indexOf('"', j);
        if (q < 0) { field += text.slice(j); i = n; break; }
        field += text.slice(j, q);
        if (text.charCodeAt(q + 1) === 34) { field += '"'; j = q + 2; } else { i = q + 1; break; }
      }
      start = i;
    } else if (c === 44) { // ,
      row.push(field + text.slice(start, i));
      field = '';
      start = ++i;
    } else if (c === 10 || c === 13) { // \n or \r\n
      row.push(field + text.slice(start, i));
      field = '';
      give(row);
      row = [];
      if (c === 13 && text.charCodeAt(i + 1) === 10) i++;
      start = ++i;
    } else {
      i++;
    }
  }
  const last = field + text.slice(start, n);
  if (last !== '' || row.length) { row.push(last); give(row); }
}

export function parseCSV(text) {
  const rows = [];
  scanCSV(text, r => rows.push(r));
  return rows;
}

// A CSV response's rows, handed over as text in pieces of whole rows while the file comes in, with pauses so
// the page stays responsive. Rows with characters past ASCII are decoded apart from the rest: a browser
// keeps text with even one such character (θ, −) at two bytes a letter, so the 19 MB bank took up 38.
export async function readRows(res, onText) {
  if (!res.body?.getReader) { onText(await res.text()); return; }
  const reader = res.body.getReader(), decoder = new TextDecoder('utf-8', { ignoreBOM: true });
  const split = new RowSplitter((bytes, from, to) => onText(decoder.decode(bytes.subarray(from, to))));
  let t = performance.now();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    split.add(value);
    while (split.step(() => performance.now() - t > SLICE_MS)) { await breathe(); t = performance.now(); }
    if (performance.now() - t > SLICE_MS) { await breathe(); t = performance.now(); }
  }
  split.end();
}
const SLICE_MS = 10;
const PIECE = 1 << 15;

class RowSplitter {
  constructor(give) { this.give = give; this.buf = new Uint8Array(0); this.i = 0; this.from = 0; this.row = 0; this.quoted = false; this.wide = false; }
  // after step() has returned false: what's left of buf is the start of an unfinished row
  add(chunk) {
    const rest = this.buf.subarray(this.row);
    if (rest.length) {
      const buf = new Uint8Array(rest.length + chunk.length);
      buf.set(rest);
      buf.set(chunk, rest.length);
      this.buf = buf;
    } else this.buf = chunk;
    this.i = rest.length;
    this.from = this.row = 0;
  }
  // Goes on until the chunk is used up (false) or `stop` says so (true: call it again).
  step(stop) {
    const { buf } = this, n = buf.length;
    let { i, from, row, quoted, wide } = this, more = false;
    while (i < n) {
      const c = buf[i++];
      if (c === 34) quoted = !quoted;
      else if (c > 127) wide = true;
      else if (c === 10 && !quoted) {
        if (wide) {
          if (row > from) this.give(buf, from, row);
          this.give(buf, row, i);
          from = i;
          wide = false;
        } else if (i - from >= PIECE) { this.give(buf, from, i); from = i; }
        row = i;
        if (from === i && stop()) { more = true; break; }
      }
    }
    if (!more && row > from) { this.give(buf, from, row); from = row; }
    Object.assign(this, { i, from, row, quoted, wide });
    return more;
  }
  end() { if (this.buf.length > this.row) this.give(this.buf, this.row, this.buf.length); }
}

// Returns array of objects keyed by lowercase, trimmed header names.
export function csvToObjects(text) {
  const rows = parseCSV(text);
  if (!rows.length) return [];
  const headers = rows[0].map(h => h.trim().toLowerCase());
  const out = new Array(rows.length - 1);
  for (let r = 1; r < rows.length; r++) {
    const src = rows[r];
    const o = {};
    for (let k = 0; k < headers.length; k++) {
      const h = headers[k];
      if (h) { const v = src[k]; o[h] = v ? v.trim() : ''; }
    }
    out[r - 1] = o;
  }
  return out;
}
