import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recognizer, DOUBLE_MS } from '../js/gestures.js';

// One finger: down at (x, y) at time t, up at (x2, y2) at t2.
function tap(feed, t, x, y, { t2 = t + 80, x2 = x, y2 = y, width = 400 } = {}) {
  feed({ type: 'start', t, touches: [{ id: 1, x, y }], changed: [{ id: 1, x, y }], width });
  if (x2 !== x || y2 !== y) feed({ type: 'move', t: (t + t2) / 2, touches: [{ id: 1, x: x2, y: y2 }], changed: [{ id: 1, x: x2, y: y2 }], width });
  return feed({ type: 'end', t: t2, touches: [], changed: [{ id: 1, x: x2, y: y2 }], width });
}

test('two quick taps in one place are a double tap', () => {
  const feed = recognizer();
  assert.equal(tap(feed, 0, 200, 300), null);
  assert.equal(tap(feed, 200, 205, 302), 'doubletap');
  // a third tap starts over
  assert.equal(tap(feed, 400, 205, 302), null);
});

test('taps too far apart in time or place are not a double tap', () => {
  let feed = recognizer();
  tap(feed, 0, 200, 300);
  assert.equal(tap(feed, 80 + DOUBLE_MS + 50, 200, 300), null);
  feed = recognizer();
  tap(feed, 0, 100, 300);
  assert.equal(tap(feed, 200, 250, 300), null);
  feed = recognizer();
  tap(feed, 0, 200, 300, { t2: 700 });   // a long press
  assert.equal(tap(feed, 800, 200, 300), null);
});

test('swipes left and right', () => {
  const feed = recognizer();
  assert.equal(tap(feed, 0, 300, 300, { x2: 150, y2: 320, t2: 250 }), 'swipeleft');
  assert.equal(tap(feed, 1000, 100, 300, { x2: 260, y2: 290, t2: 1250 }), 'swiperight');
});

test('scrolling, short drags, slow drags and edge swipes are not swipes', () => {
  const feed = recognizer();
  assert.equal(tap(feed, 0, 200, 400, { x2: 160, y2: 200, t2: 200 }), null);     // mostly vertical
  assert.equal(tap(feed, 1000, 200, 300, { x2: 160, y2: 300, t2: 1200 }), null); // too short
  assert.equal(tap(feed, 2000, 300, 300, { x2: 100, y2: 300, t2: 3500 }), null); // too slow
  assert.equal(tap(feed, 4000, 10, 300, { x2: 200, y2: 300, t2: 4200 }), null);  // from the screen's edge
  // a swipe between two taps breaks the double tap
  tap(feed, 5000, 200, 300);
  tap(feed, 5100, 300, 300, { x2: 150, y2: 300, t2: 5200 });
  assert.equal(tap(feed, 5250, 200, 300), null);
});

test('a two-finger tap', () => {
  const feed = recognizer();
  const a = { id: 1, x: 100, y: 300 }, b = { id: 2, x: 200, y: 310 };
  feed({ type: 'start', t: 0, touches: [a], changed: [a] });
  feed({ type: 'start', t: 20, touches: [a, b], changed: [b] });
  assert.equal(feed({ type: 'end', t: 120, touches: [b], changed: [a] }), null);
  assert.equal(feed({ type: 'end', t: 130, touches: [], changed: [b] }), 'twofingertap');
  // a pinch (fingers moving) is not
  feed({ type: 'start', t: 1000, touches: [a], changed: [a] });
  feed({ type: 'start', t: 1010, touches: [a, b], changed: [b] });
  feed({ type: 'move', t: 1100, touches: [a, { ...b, x: 260 }], changed: [{ ...b, x: 260 }] });
  feed({ type: 'end', t: 1150, touches: [{ ...b, x: 260 }], changed: [a] });
  assert.equal(feed({ type: 'end', t: 1160, touches: [], changed: [{ ...b, x: 260 }] }), null);
});
