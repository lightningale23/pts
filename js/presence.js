// The "online" badge in the top bar: how many people have pts open right now.
// It needs the small presence Worker in worker/presence (CONFIG.presenceUrl); without it,
// or if it can't be reached, the badge stays hidden.
import { CONFIG } from './config.js';
import { store, randomCode } from './util.js';

const KEEPALIVE_MS = 30000;          // answered by Cloudflare without waking the Worker
const IDLE_CLOSE_MS = 5 * 60000;     // a tab left in the background stops counting after 5 minutes
const SILENT_MS = 90000;             // no answer to a ping for this long: the connection is dead
const DEVICE_KEY = 'pts.deviceId.v1';

// Who this is, so one person counts once however often their address changes (a phone on iCloud Private
// Relay gets a new one with every connection): a random ID this browser keeps, and a hash of the
// signed-in account, the same on all its devices.
let device = '';
export async function presenceIds() {
  device = device || store.get(DEVICE_KEY, '');
  if (!device) store.set(DEVICE_KEY, device = randomCode(22));
  const uid = store.get('pts.account.v1', null)?.uid;
  let a = '';
  if (uid) try {
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`pts-online|${uid}`));
    a = [...new Uint8Array(h)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
  } catch { /* no crypto here */ }
  return { d: device, a };
}

export function startPresence(badge) {
  const url = CONFIG.presenceUrl;
  if (!badge || !url || typeof WebSocket === 'undefined') return;
  const num = badge.querySelector('.online-n');
  let ws = null, heard = 0, opening = false, retry = 0, keep = null, idleTimer = null, reconnectTimer = null;

  const show = n => {
    num.textContent = String(n);
    badge.title = `${n} ${n === 1 ? 'person' : 'people'} on pts right now (you included)`;
    badge.setAttribute('aria-label', badge.title);
    badge.hidden = false;
  };

  // A phone that changed networks or slept can hold a dead connection for minutes without being told.
  const dropIfDead = () => {
    if (!ws || Date.now() - heard < SILENT_MS) return false;
    const old = ws;
    old.onopen = old.onmessage = old.onclose = null;
    clearInterval(keep);
    ws = null;
    try { old.close(); } catch { /* ignore */ }
    return true;
  };

  const connect = async () => {
    clearTimeout(reconnectTimer);
    if (ws || opening || document.hidden) return;
    opening = true;
    const ids = await presenceIds();
    opening = false;
    if (document.hidden) return;
    try { ws = new WebSocket(`${url}?${new URLSearchParams(ids)}`); } catch { return; }
    heard = Date.now();
    ws.onopen = () => {
      retry = 0;
      keep = setInterval(() => {
        if (dropIfDead()) { connect(); return; }
        try { ws?.send('ping'); } catch { /* closed */ }
      }, KEEPALIVE_MS);
    };
    ws.onmessage = e => {
      heard = Date.now();
      try { const m = JSON.parse(e.data); if (Number.isFinite(m.online)) show(m.online); } catch { /* "pong" */ }
    };
    ws.onclose = () => {
      clearInterval(keep);
      ws = null;
      badge.hidden = true;
      if (document.hidden) return;
      // try again, waiting longer each time (up to 2 minutes)
      retry++;
      reconnectTimer = setTimeout(connect, Math.min(120000, 2000 * 2 ** Math.min(retry, 6)));
    };
  };
  const close = () => { try { ws?.close(); } catch { /* ignore */ } };

  document.addEventListener('visibilitychange', () => {
    clearTimeout(idleTimer);
    if (document.hidden) idleTimer = setTimeout(close, IDLE_CLOSE_MS);
    else { retry = 0; dropIfDead(); connect(); }
  });
  addEventListener('pagehide', close);
  connect();
}
