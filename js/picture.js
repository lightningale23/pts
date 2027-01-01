// Profile pictures: choosing one (a photo, or a GIF that keeps moving), and showing them next to names in rooms.
// The Worker holds each picture under a random ID (worker/presence/src/pictures.js); rooms only pass the ID around,
// so a player can't make the others' browsers load any other address.
import { $, el, store } from './util.js';
import { CONFIG } from './config.js';
import { encodeGif } from './gif.js';

const HIDDEN = 'pts.hiddenPics.v1';      // IDs of pictures this person doesn't want to see
export const PIC_ID = /^[\w-]{22}$/;
export const cleanPic = id => (typeof id === 'string' && PIC_ID.test(id) ? id : '');
const hidden = () => store.get(HIDDEN, []) || [];
const hide = (id, on) => store.set(HIDDEN, [...hidden().filter(x => x !== id), ...(on ? [id] : [])].slice(-200));
const srcOf = id => `${CONFIG.accountApi}/pic/${id}`;

// ── Showing ─────────────────────────────────────────────────────────────
const hue = name => [...String(name)].reduce((h, c) => (h * 31 + c.codePointAt(0)) % 360, 7);

// A round picture, or the name's first letter on a color when there's none (or it can't be loaded).
export function avatar({ name = '', pic = '' }, { onclick = null, big = false, even = false } = {}) {
  const id = CONFIG.accountApi && cleanPic(pic), shown = id && (even || !hidden().includes(id));
  const box = el(onclick && id ? 'button' : 'i', {
    class: `avatar${big ? ' big' : ''}`, style: `--hue:${hue(name)}`,
    ...(onclick && id ? { type: 'button', onclick, title: `${name}'s picture`, 'aria-label': `${name}'s picture` } : { 'aria-hidden': 'true' }),
  }, el('span', { 'aria-hidden': 'true' }, [...String(name).trim()][0]?.toUpperCase() || '?'));
  if (!shown) return box;
  const img = el('img', { src: srcOf(id), alt: '', draggable: 'false', decoding: 'async', referrerpolicy: 'no-referrer' });
  img.addEventListener('error', () => img.remove());
  img.addEventListener('load', () => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = el('canvas', { width: img.naturalWidth, height: img.naturalHeight });   // a still: the GIF's first frame
    c.getContext('2d').drawImage(img, 0, 0);
    img.replaceWith(c);
  });
  box.append(img);
  return box;
}

// Tapping someone's picture: a bigger look, and hiding it (for you, or for the whole room if you're the host).
export function openPicture({ name, pic, mine = false, onRemove = null, onChange = () => {} }) {
  const d = $('#dialog'), off = hidden().includes(pic);
  const close = fn => () => { d.close(); fn?.(); };
  d.replaceChildren(el('div', { class: 'picture-view' },
    avatar({ name, pic }, { big: true }),
    el('h2', {}, name),
    el('div', { class: 'actions' },
      mine ? el('a', { class: 'btn', href: '#account', onclick: close() }, 'Change it')
        : el('button', { class: 'btn', type: 'button', onclick: close(() => { hide(pic, !off); onChange(); }) }, off ? 'Show this picture' : 'Hide this picture'),
      onRemove ? el('button', { class: 'btn', type: 'button', onclick: close(onRemove) }, 'Remove it for everyone') : null,
      el('button', { class: 'btn primary', type: 'button', onclick: () => d.close() }, 'Close'))));
  d.showModal();
}

// ── Choosing ────────────────────────────────────────────────────────────
const SIDE = 256;                                                   // photos
const GIF_TRIES = [[160, 60], [128, 45], [96, 30], [72, 20]];       // side, most frames: until it's small enough
const MAX_BYTES = 1.9e6, MAX_FILE = 40e6;
const fail = code => { throw new Error(code); };

// file → {base64} ready for the server, or null (canceled). Throws Error(code), see ERRORS in js/account.js.
export async function choosePicture(file) {
  if (file.size > MAX_FILE) fail('picture-file');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const gif = bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => fail('bad-picture'));
    if (!img.naturalWidth) fail('bad-picture');
    const canShrink = gif && typeof ImageDecoder === 'function' && await ImageDecoder.isTypeSupported('image/gif').catch(() => false);
    if (gif && !canShrink) {                                        // this browser can't take a GIF apart: it goes as it is
      if (bytes.length > MAX_BYTES || Math.max(img.naturalWidth, img.naturalHeight) > 1024) fail('big-gif');
      return { base64: await toBase64(file) };
    }
    const part = await cropDialog(img);
    if (!part) return null;
    return await part.busy(async () => ({ base64: await toBase64(gif ? await smallGif(bytes, part) : await smallPhoto(img, part)) }));
  } finally { URL.revokeObjectURL(url); }
}

const toBase64 = blob => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result.slice(r.result.indexOf(',') + 1));
  r.onerror = () => reject(new Error('bad-picture'));
  r.readAsDataURL(blob);
});
function square(side) {
  const c = el('canvas', { width: side, height: side }), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  // `part` is in shares of the picture, so it fits whatever size a frame comes in
  const draw = (src, w, h, { x, y, size }) => {
    const s = size * Math.min(w, h);
    g.fillStyle = '#fff';
    g.fillRect(0, 0, side, side);
    g.drawImage(src, x * w - s / 2, y * h - s / 2, s, s, 0, 0, side, side);
  };
  return { c, g, draw };
}
// Drawn again as a JPEG, so what a phone writes into a photo (where it was taken) is gone.
async function smallPhoto(img, part) {
  const { c, draw } = square(SIDE);
  draw(img, img.naturalWidth, img.naturalHeight, part);
  return await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88)) || fail('bad-picture');
}
async function smallGif(bytes, part) {
  const dec = new ImageDecoder({ data: bytes, type: 'image/gif' });
  try {
    await dec.tracks.ready;
    await dec.completed;
    const total = dec.tracks.selectedTrack.frameCount;
    for (const [side, most] of GIF_TRIES) {
      const { g, draw } = square(side), step = Math.max(1, Math.ceil(total / most)), frames = [];
      for (let i = 0; i < total; i++) {
        const { image } = await dec.decode({ frameIndex: i });
        const ms = (image.duration || 0) / 1000;
        if (i % step === 0) {
          draw(image, image.displayWidth, image.displayHeight, part);
          frames.push({ rgba: g.getImageData(0, 0, side, side).data, delay: 0 });
        }
        frames.at(-1).delay += ms >= 20 ? ms : 100;                 // browsers play faster ones at 10 a second too
        image.close();
      }
      const out = encodeGif(side, side, frames);
      if (out.length <= MAX_BYTES) return new Blob([out], { type: 'image/gif' });
    }
    return fail('big-gif');
  } catch (err) { if (err.message === 'big-gif') throw err; console.warn('GIF:', err); return fail('bad-picture'); }
  finally { dec.close(); }
}

// Drag and zoom what shows in the circle → {x, y, size, busy(fn)} (the middle and the side, as shares), or null.
// busy keeps the dialog up, saying so, while fn works.
function cropDialog(img) {
  return new Promise(resolve => {
    const d = $('#dialog'), W = img.naturalWidth, H = img.naturalHeight, box = 240;
    const at = { x: 0.5, y: 0.5, size: 1 };
    img.className = 'crop-img';
    img.alt = '';
    img.draggable = false;
    const clamp = (v, half) => Math.min(1 - half, Math.max(half, v));
    const draw = () => {
      const s = at.size * Math.min(W, H), k = box / s;
      at.x = clamp(at.x, s / 2 / W);
      at.y = clamp(at.y, s / 2 / H);
      Object.assign(img.style, { width: `${W * k}px`, height: `${H * k}px`, left: `${box / 2 - at.x * W * k}px`, top: `${box / 2 - at.y * H * k}px` });
    };
    const move = (dx, dy) => { const k = box / (at.size * Math.min(W, H)); at.x -= dx / k / W; at.y -= dy / k / H; draw(); };
    const frame = el('div', { class: 'crop-box', tabindex: '0', role: 'img', 'aria-label': 'Your picture. Drag, or use the arrow keys, to move it; pinch to zoom.' }, img);
    // one finger (or the mouse) drags; two fingers pinch to zoom, and move it by the point between them
    const down = new Map();
    const grip = () => { const p = [...down.values()].slice(0, 2), [a, b = a] = p; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, far: Math.hypot(a[0] - b[0], a[1] - b[1]) }; };
    frame.addEventListener('pointerdown', e => { down.set(e.pointerId, [e.clientX, e.clientY]); frame.setPointerCapture(e.pointerId); });
    frame.addEventListener('pointermove', e => {
      if (!down.has(e.pointerId)) return;
      const was = grip();
      down.set(e.pointerId, [e.clientX, e.clientY]);
      const now = grip();
      if (was.far && now.far) { zoom.value = zoom.value * now.far / was.far; at.size = 1 / zoom.value; }
      move(now.x - was.x, now.y - was.y);
    });
    for (const ev of ['pointerup', 'pointercancel']) frame.addEventListener(ev, e => { down.delete(e.pointerId); });
    frame.addEventListener('keydown', e => {
      const v = { ArrowLeft: [8, 0], ArrowRight: [-8, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key];
      if (v) { e.preventDefault(); move(...v); }
    });
    const zoom = el('input', { type: 'range', min: 1, max: 4, step: 'any', value: 1, 'aria-label': 'Zoom', oninput: e => { at.size = 1 / e.target.value; draw(); } });
    frame.addEventListener('wheel', e => { e.preventDefault(); zoom.value = +zoom.value - e.deltaY / 400; at.size = 1 / zoom.value; draw(); }, { passive: false });
    const use = el('button', { class: 'btn primary', type: 'button' }, 'Use this picture');
    const cancel = el('button', { class: 'btn', type: 'button', onclick: () => d.close() }, 'Cancel');
    let done = false;
    d.addEventListener('close', () => { if (!done) { done = true; resolve(null); } }, { once: true });
    use.addEventListener('click', () => {
      if (done) return;
      done = true;
      use.disabled = cancel.disabled = true;
      use.textContent = 'Working…';
      resolve({ ...at, busy: async fn => {
        await new Promise(r => setTimeout(r, 30));                  // let the button say so first
        try { return await fn(); } finally { if (d.contains(use)) d.close(); }
      } });
    });
    d.replaceChildren(el('div', { class: 'picture-view' }, el('h2', {}, 'Your picture'), frame,
      el('label', { class: 'crop-zoom' }, 'Zoom ', zoom), el('div', { class: 'actions' }, cancel, use)));
    draw();
    d.showModal();
  });
}
