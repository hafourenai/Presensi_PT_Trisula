import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countUp, easeOutCubic, formatCount } from '../src/lib/count-up.js';

test('count-up easing clamps endpoints and eases out', () => {
  assert.equal(easeOutCubic(-1), 0);
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.equal(easeOutCubic(2), 1);
  assert.equal(easeOutCubic(0.5), 0.875);
});

test('count formatting preserves Indonesian numbers and invalid values are safe', () => {
  assert.equal(formatCount(1234), '1.234');
  assert.equal(formatCount(undefined), '0');
  assert.equal(formatCount(NaN), '0');
  assert.equal(formatCount(12.5, { maximumFractionDigits: 1 }), '12,5');
});

test('action restarts from zero, cancels frames, and honors changing reduced motion', () => {
  let next = 0;
  const frames = new Map();
  const media = { matches: false, addEventListener(_, fn) { this.listener = fn; }, removeEventListener() { this.listener = null; } };
  const node = { textContent: '', ownerDocument: { defaultView: {
    matchMedia: () => media,
    performance: { now: () => 0 },
    requestAnimationFrame(fn) { frames.set(++next, fn); return next; },
    cancelAnimationFrame(id) { frames.delete(id); }
  } } };
  const action = countUp(node, { value: 100 });
  assert.equal(node.textContent, '0');
  const frame = frames.get(next); frames.delete(next); frame(720);
  assert.equal(node.textContent, '100');
  action.update({ value: 40 });
  assert.equal(node.textContent, '0');
  media.matches = true; media.listener();
  assert.equal(node.textContent, '40');
  assert.equal(frames.size, 0);
  action.update({ value: 15 });
  assert.equal(node.textContent, '15');
  media.matches = false; media.listener();
  action.update({ value: 20 });
  action.destroy();
  assert.equal(frames.size, 0);
  assert.equal(media.listener, null);
});
