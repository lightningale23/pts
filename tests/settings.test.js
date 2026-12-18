import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampWpm, WPM_MIN, WPM_MAX, compDefaults, fillSettings } from '../js/settings.js';

test('typewriter reading speed stays within 250 to 1000 wpm', () => {
  assert.equal(WPM_MIN, 250);
  assert.equal(WPM_MAX, 1000);
  assert.equal(clampWpm(100), 250);   // saved under the old 100 minimum
  assert.equal(clampWpm(650), 650);
  assert.equal(clampWpm(1500), 1000);
  assert.equal(clampWpm(undefined), 260);
});

test('visual bonus time: 14 s by default; a saved 30 (the old default) moves to 14 once, other choices stay', () => {
  const D = compDefaults('sb');
  assert.equal(D.visualTime, 14);
  assert.equal(fillSettings({ visualTime: 30 }, D).visualTime, 14);
  assert.equal(fillSettings({ visualTime: 45 }, D).visualTime, 45);
  assert.equal(fillSettings({}, D).visualTime, 14);
  const now = fillSettings({ visualTime: 30 }, D);
  assert.equal(now.rulesV, 2);
  assert.equal(fillSettings({ ...now, visualTime: 30 }, D).visualTime, 30, 'chosen after the change: kept');
});
