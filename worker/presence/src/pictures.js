// Profile pictures: JPEG (photos, made small and square by the site, js/picture.js) or GIF. Each one is kept in a
// Durable Object of its own, named by a random ID, so its address says nothing about the account and a new picture
// gets a new address. Anyone with the address can see it (that's how the other players in a room do).
export const PICTURES = { maxBytes: 1.9e6, maxSide: 1024, perDay: 20 };   // a stored value holds 2 MB
export const PIC_ID = /^[\w-]{22}$/;

// What the bytes really are, whatever the sender says: {type, w, h}, or null for anything else.
export function sniff(b) {
  const at = (i, ...v) => v.every((x, k) => b[i + k] === x);
  if (b.length < 20) return null;
  if (at(0, 0x47, 0x49, 0x46, 0x38) && (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61) return { type: 'image/gif', w: b[6] | b[7] << 8, h: b[8] | b[9] << 8 };
  if (at(0, 0xff, 0xd8, 0xff)) {
    for (let i = 2; i + 9 < b.length && b[i] === 0xff;) {
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { type: 'image/jpeg', w: b[i + 7] << 8 | b[i + 8], h: b[i + 5] << 8 | b[i + 6] };
      i += 2 + (b[i + 2] << 8 | b[i + 3]);
    }
  }
  return null;
}

export function readPicture(base64) {
  if (typeof base64 !== 'string' || base64.length > PICTURES.maxBytes * 1.34 + 8) return { error: 'picture-too-big' };
  let bytes;
  try { const s = atob(base64); bytes = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i); }
  catch { return { error: 'bad-picture' }; }
  return checkPicture(bytes);
}
function checkPicture(bytes) {
  if (bytes.length > PICTURES.maxBytes) return { error: 'picture-too-big' };
  const is = sniff(bytes);
  if (!is || !is.w || !is.h) return { error: 'bad-picture' };
  if (Math.max(is.w, is.h) > PICTURES.maxSide) return { error: 'picture-too-big' };
  return { type: is.type, bytes };
}

// The picture of a Google account (the address comes from Google's signed token), as a 256 px JPEG: {type, bytes}, or null.
export function googlePictureUrl(address) {
  let u;
  try { u = new URL(address); } catch { return null; }
  if (u.protocol !== 'https:' || !/\.googleusercontent\.com$/.test(u.hostname) || u.port) return null;
  const old = u.pathname.replace(/\/s\d+(-c)?\/(?=[^/]*$)/, '/s256-c-rj/');         // older addresses: .../s96-c/photo.jpg
  return `${u.origin}${old !== u.pathname ? old : `${u.pathname.replace(/=[^=/]*$/, '')}=s256-c-rj`}`;
}
export async function googlePicture(address, get = fetch) {
  const url = googlePictureUrl(address);
  if (!url) return null;
  try {
    const r = await get(url, { redirect: 'manual', signal: AbortSignal.timeout(5000) });
    if (r.status !== 200 || Number(r.headers.get('content-length')) > PICTURES.maxBytes) return null;
    const p = checkPicture(new Uint8Array(await r.arrayBuffer()));
    return p.error ? null : p;
  } catch { return null; }
}

// Kept a day by browsers, so one that's taken down is gone soon; never treated as anything but a picture.
export const pictureHeaders = type => ({
  'content-type': type, 'cache-control': 'public, max-age=86400, immutable', 'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; sandbox", 'cross-origin-resource-policy': 'cross-origin', 'access-control-allow-origin': '*',
});
