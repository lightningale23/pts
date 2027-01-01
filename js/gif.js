// A small GIF writer, for profile pictures: a big GIF's frames, made small and square (js/picture.js), go back into
// one. One palette for the whole picture (median cut), and only what changed from frame to frame is written.

// frames: [{rgba: Uint8ClampedArray (w × h × 4, opaque), delay: ms}] → Uint8Array
export function encodeGif(w, h, frames) {
  const { palette, indexOf } = makePalette(frames);
  const out = [];
  const u16 = n => out.push(n & 255, n >> 8 & 255);
  const text = s => { for (const c of s) out.push(c.charCodeAt(0)); };
  text('GIF89a'); u16(w); u16(h); out.push(0xf7, 0, 0);            // 256 colors
  for (let i = 0; i < 256; i++) out.push(...(palette[i] || [0, 0, 0]));
  out.push(0x21, 0xff, 11); text('NETSCAPE2.0'); out.push(3, 1, 0, 0, 0);   // loops forever
  const SAME = 255;                                                 // the see-through color: as the last frame
  let prev = null;
  for (const f of frames) {
    const now = new Uint8Array(w * h), px = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < now.length; i++, j += 4) {
      now[i] = indexOf(f.rgba[j], f.rgba[j + 1], f.rgba[j + 2]);
      px[i] = prev && prev[i] === now[i] ? SAME : now[i];
    }
    out.push(0x21, 0xf9, 4, prev ? 5 : 4); u16(Math.max(2, Math.round(f.delay / 10))); out.push(SAME, 0);
    out.push(0x2c); u16(0); u16(0); u16(w); u16(h); out.push(0, 8);
    const data = lzw(px);
    for (let i = 0; i < data.length; i += 255) {
      const n = Math.min(255, data.length - i);
      out.push(n);
      for (let k = 0; k < n; k++) out.push(data[i + k]);
    }
    out.push(0);
    prev = now;
  }
  out.push(0x3b);
  return Uint8Array.from(out);
}

// Up to 255 colors: the colors used (5 bits a channel), split at the middle of the widest box again and again.
function makePalette(frames) {
  const count = new Uint32Array(32768);
  const key = (r, g, b) => (r >> 3) << 10 | (g >> 3) << 5 | b >> 3;
  for (const { rgba } of frames) for (let j = 0; j < rgba.length; j += 4) count[key(rgba[j], rgba[j + 1], rgba[j + 2])]++;
  const colors = [];
  for (let k = 0; k < count.length; k++) if (count[k]) colors.push([k >> 10, k >> 5 & 31, k & 31, count[k]]);
  const box = list => {
    let best = 0, channel = 0, n = 0;
    for (const c of list) n += c[3];
    for (let ch = 0; ch < 3; ch++) {
      let lo = 31, hi = 0;
      for (const c of list) { lo = Math.min(lo, c[ch]); hi = Math.max(hi, c[ch]); }
      if (hi - lo > best) { best = hi - lo; channel = ch; }
    }
    return { list, channel, weight: best * Math.sqrt(n) };
  };
  const boxes = [box(colors)];
  while (boxes.length < 255) {
    let i = 0;
    for (let k = 1; k < boxes.length; k++) if (boxes[k].weight > boxes[i].weight) i = k;
    if (!boxes[i].weight) break;
    const { list, channel } = boxes[i];
    list.sort((a, b) => a[channel] - b[channel]);
    const half = list.reduce((n, c) => n + c[3], 0) / 2;
    let n = 0, cut = 1;
    for (; cut < list.length; cut++) { n += list[cut - 1][3]; if (n >= half) break; }
    cut = Math.min(cut, list.length - 1);
    boxes.splice(i, 1, box(list.slice(0, cut)), box(list.slice(cut)));
  }
  const lut = new Uint8Array(32768);
  const wide = v => Math.round(v * 255 / 31);
  const palette = boxes.map(({ list }, i) => {
    const s = [0, 0, 0];
    let n = 0;
    for (const c of list) { lut[c[0] << 10 | c[1] << 5 | c[2]] = i; n += c[3]; for (let ch = 0; ch < 3; ch++) s[ch] += wide(c[ch]) * c[3]; }
    return s.map(v => Math.round(v / n));
  });
  return { palette, indexOf: (r, g, b) => lut[key(r, g, b)] };
}

// GIF's compression, 8 bits a pixel.
function lzw(px) {
  const out = [];
  let bits = 0, held = 0, size = 9, next = 258, table = new Map();
  const put = code => { held |= code << bits; bits += size; while (bits >= 8) { out.push(held & 255); held >>>= 8; bits -= 8; } };
  put(256);
  let cur = px[0];
  for (let i = 1; i < px.length; i++) {
    const k = cur << 8 | px[i], known = table.get(k);
    if (known !== undefined) { cur = known; continue; }
    put(cur);
    if (next < 4096) { if (next === 1 << size) size++; table.set(k, next++); }
    else { put(256); table = new Map(); next = 258; size = 9; }
    cur = px[i];
  }
  put(cur);
  put(257);
  if (bits) out.push(held & 255);
  return out;
}
