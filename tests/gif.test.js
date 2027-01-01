// The GIF writer for profile pictures (js/gif.js), read back with a small decoder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeGif } from '../js/gif.js';

function decode(b) {
  const w = b[6] | b[7] << 8, h = b[8] | b[9] << 8, pal = b.slice(13, 13 + 768);
  let i = 781, delay = 0, see = -1;
  const frames = [], canvas = new Uint8Array(w * h * 3);
  while (b[i] !== 0x3b) {
    if (b[i] === 0x21) {
      if (b[i + 1] === 0xf9) { delay = (b[i + 4] | b[i + 5] << 8) * 10; see = b[i + 3] & 1 ? b[i + 6] : -1; }
      i += 2; while (b[i]) i += b[i] + 1; i++; continue;
    }
    assert.equal(b[i], 0x2c); i += 11;
    const data = []; while (b[i]) { data.push(...b.slice(i + 1, i + 1 + b[i])); i += b[i] + 1; } i++;
    let size = 9, pos = 0, dict, last = null; const px = [];
    const read = () => { let c = 0; for (let k = 0; k < size; k++, pos++) c |= (data[pos >> 3] >> (pos & 7) & 1) << k; return c; };
    const reset = () => { dict = Array.from({ length: 258 }, (_, k) => [k]); size = 9; last = null; };
    for (;;) {
      const c = read();
      if (c === 256) { reset(); continue; }
      if (c === 257) break;
      const e = c < dict.length ? dict[c] : [...last, last[0]];
      for (const v of e) px.push(v);
      if (last && dict.length < 4096) dict.push([...last, e[0]]);
      if (dict.length === 1 << size && size < 12) size++;
      last = e;
    }
    assert.equal(px.length, w * h);
    px.forEach((v, k) => { if (v !== see) canvas.set(pal.slice(v * 3, v * 3 + 3), k * 3); });
    frames.push({ delay, rgb: canvas.slice() });
  }
  return { w, h, frames };
}

test('frames come back with their colors, times and sizes', () => {
  const w = 90, h = 70;
  const frame = n => {
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgba.set([(x * 3 + n * 40) & 255, (y * 3) & 255, (x * y + n) % 97, 255], (y * w + x) * 4);
    return rgba;
  };
  const frames = [0, 1, 2].map(n => ({ rgba: frame(n), delay: 50 + n * 30 }));
  const back = decode(encodeGif(w, h, [...frames, { ...frames[2], delay: 5 }]));
  assert.deepEqual([back.w, back.h, back.frames.map(f => f.delay)], [w, h, [50, 80, 110, 20]]);
  frames.forEach((f, n) => {
    let off = 0;
    for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) off += Math.abs(f.rgba[i * 4 + c] - back.frames[n].rgb[i * 3 + c]);
    assert.ok(off / (w * h * 3) < 12, `frame ${n}: off by ${off / (w * h * 3)} on average`);
  });
});

test('a few flat colors are kept (nearly) exact, and a still part costs little', () => {
  const w = 100, h = 100, one = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) one.set(i % 100 < 50 ? [255, 0, 0, 255] : [255, 255, 255, 255], i * 4);
  const gif = encodeGif(w, h, Array.from({ length: 20 }, () => ({ rgba: one, delay: 100 })));
  assert.deepEqual([...decode(gif).frames[19].rgb.slice(0, 3)], [255, 0, 0]);
  assert.ok(gif.length < 8000, `${gif.length} bytes`);
});
