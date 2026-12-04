// Touch shortcuts on the question (owner, 2026-12-04: "mobile shortcuts, like double tap to go to the next
// question"). The keys' counterparts for phones and tablets:
//   double tap        → Next (N)          swipe left  → Skip (S), or Next once the answer shows
//   swipe right       → Give up (G)       two-finger tap → Pause or resume (P)
// `recognizer` turns touch events into those gestures (pure, tested in tests/gestures.test.js);
// `installGestures` wires it to an element. Turned off on this device with pts.gestures.v1 = false
// (Settings → Reading, on touch screens).
import { store } from './util.js';

const KEY = 'pts.gestures.v1';
export const gesturesOn = () => store.get(KEY, true) !== false;
export const setGesturesOn = on => store.set(KEY, !!on);

export const TAP_MOVE = 12;        // px a tap may wander
export const TAP_MS = 300;         // longest press that still counts as a tap
export const DOUBLE_MS = 320;      // most time between the two taps of a double tap
export const DOUBLE_GAP = 40;      // px between the two taps
export const SWIPE_MIN = 70;       // px across for a swipe
export const SWIPE_MS = 700;       // longest swipe
export const EDGE = 24;            // px at the screen's sides left to the browser's own back/forward swipes

// Events in: {type: 'start' | 'move' | 'end' | 'cancel', t, touches: [{id, x, y}] (all fingers down after the
// event), changed: [{id, x, y}] (the fingers this event is about), width (screen width, for the edges)}.
// Returns a gesture name when one is complete, else null.
export function recognizer() {
  let fingers = new Map();   // id → {x0, y0, x, y}
  let start = 0, most = 0, moved = false, lastTap = null;
  const reset = () => { fingers = new Map(); most = 0; moved = false; };
  return function feed(ev) {
    if (ev.type === 'cancel') { reset(); lastTap = null; return null; }
    if (ev.type === 'start') {
      if (!fingers.size) { start = ev.t; moved = false; most = 0; }
      for (const c of ev.changed) fingers.set(c.id, { x0: c.x, y0: c.y, x: c.x, y: c.y });
      most = Math.max(most, fingers.size);
      return null;
    }
    for (const c of ev.changed) {
      const f = fingers.get(c.id);
      if (!f) continue;
      f.x = c.x; f.y = c.y;
      if (Math.hypot(f.x - f.x0, f.y - f.y0) > TAP_MOVE) moved = true;
    }
    if (ev.type === 'move' || ev.touches.length) return null;
    // the last finger is up
    const dur = ev.t - start;
    const list = [...fingers.values()];
    const n = most, wandered = moved;
    reset();
    if (n === 2 && !wandered && dur <= TAP_MS * 1.5) { lastTap = null; return 'twofingertap'; }
    if (n !== 1) { lastTap = null; return null; }
    const f = list[0];
    const dx = f.x - f.x0, dy = f.y - f.y0;
    if (!wandered && dur <= TAP_MS) {
      if (lastTap && ev.t - lastTap.t <= DOUBLE_MS && Math.hypot(f.x - lastTap.x, f.y - lastTap.y) <= DOUBLE_GAP) {
        lastTap = null;
        return 'doubletap';
      }
      lastTap = { t: ev.t, x: f.x, y: f.y };
      return null;
    }
    lastTap = null;
    const width = ev.width || Infinity;
    if (dur <= SWIPE_MS && Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > 2 * Math.abs(dy)
      && f.x0 > EDGE && f.x0 < width - EDGE) return dx < 0 ? 'swipeleft' : 'swiperight';
    return null;
  };
}

// Touches that start on something with its own use (buttons, the answer box, links, the picture, math that
// scrolls sideways, the buzzer and buttons at the bottom) aren't shortcuts.
const OWN_USE = '#dock, button, a, input, textarea, select, label, summary, .qvisual, .katex-display, .table-scroll, .reveal-actions';

// handle(name, event) does the action and returns a short label to flash on the question (or nothing).
// ok() says whether shortcuts apply right now (the page is showing, no dialog, not typing...).
export function installGestures(area, { handle, ok }) {
  const feed = recognizer();
  let skip = false;   // this touch began on something with its own use
  const pts = list => [...list].map(t => ({ id: t.identifier, x: t.clientX, y: t.clientY }));
  const send = (type, e) => feed({ type, t: e.timeStamp || performance.now(), touches: pts(e.touches), changed: pts(e.changedTouches), width: innerWidth });
  area.addEventListener('touchstart', e => {
    if (e.touches.length === e.changedTouches.length) skip = !gesturesOn() || !ok() || !!e.target.closest?.(OWN_USE);
    if (skip) { feed({ type: 'cancel' }); return; }
    send('start', e);
  }, { passive: true });
  area.addEventListener('touchmove', e => { if (!skip) send('move', e); }, { passive: true });
  area.addEventListener('touchcancel', () => feed({ type: 'cancel' }), { passive: true });
  area.addEventListener('touchend', e => {
    if (skip) return;
    const g = send('end', e);
    if (!g) return;
    // the second tap of a double tap: no click, no zoom, no word picked
    if (e.cancelable) e.preventDefault();
    const label = handle(g, e);
    if (label) flash(area, label);
  }, { passive: false });
}

// A short label in the middle of the question saying what the shortcut did ("Next", "Skipped"...).
let flashTimer = 0;
export function flash(area, text) {
  let f = area.querySelector(':scope > .gesture-flash');
  if (!f) {
    f = document.createElement('div');
    f.className = 'gesture-flash';
    f.setAttribute('aria-hidden', 'true');
    area.append(f);
  }
  f.textContent = text;
  f.classList.remove('show');
  void f.offsetWidth;   // restart the animation
  f.classList.add('show');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => f.classList.remove('show'), 700);
}
