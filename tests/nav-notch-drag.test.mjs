import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nearestNavTab, navNotchDrag } from '../src/lib/nav-notch-drag.js';

function surface() {
  const listeners = new Map();
  return {
    listeners,
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
    emit(type, values = {}) {
      const event = {
        pointerId: 1, clientX: 180, button: 0, isPrimary: true, detail: 1,
        defaultPrevented: false, preventDefault() { this.defaultPrevented = true; },
        stopImmediatePropagation() { this.stopped = true; }, ...values
      };
      for (const fn of listeners.get(type) || []) fn(event);
      return event;
    }
  };
}

function harness(activeIndex = 1) {
  const view = Object.assign(surface(), { setTimeout: () => 1, clearTimeout() {} });
  const styles = new Map();
  const attributes = new Set();
  const node = Object.assign(surface(), {
    ownerDocument: { defaultView: view },
    style: { setProperty: (key, value) => styles.set(key, value), removeProperty: (key) => styles.delete(key) },
    getBoundingClientRect: () => ({ left: 0, width: 360 }),
    contains: (target) => target === choice || target === indicator,
    setAttribute: (key) => attributes.add(key), removeAttribute: (key) => attributes.delete(key)
  });
  let captured = false;
  const choice = { closest: (selector) => selector === '.nav-choice' ? choice : null,
    setPointerCapture() { captured = true; }, hasPointerCapture: () => captured,
    releasePointerCapture(id) { captured = false; node.emit('lostpointercapture', { pointerId: id }); } };
  const indicator = { closest: (selector) => selector === '.nav-indicator' ? indicator : null,
    setPointerCapture() { captured = true; }, hasPointerCapture: () => captured,
    releasePointerCapture(id) { captured = false; node.emit('lostpointercapture', { pointerId: id }); } };
  const selected = [];
  const previews = [];
  const options = { activeIndex, onPreview: (index) => previews.push(index), onSelect: (index) => selected.push(index) };
  const action = navNotchDrag(node, options);
  return { node, view, choice, indicator, styles, attributes, selected, previews, options, action,
    down: (target = choice, clientX = 180) => node.emit('pointerdown', { target, clientX }),
    move: (clientX) => view.emit('pointermove', { clientX }),
    up: (clientX) => view.emit('pointerup', { clientX }) };
}

test('nearest destination clamps to the first and last menu', () => {
  for (const [x, expected] of [[-20, 0], [60, 0], [120, 1], [180, 1], [240, 2], [500, 2]]) {
    assert.equal(nearestNavTab(x, 360), expected);
  }
});

test('releasing a dragged bubble over another menu navigates immediately and suppresses its click', () => {
  const h = harness();
  h.down(h.indicator);
  assert.equal(h.move(300).defaultPrevented, true);
  assert.equal(h.previews.at(-1), 2);
  assert.equal(h.attributes.has('data-notch-dragging'), true);
  assert.equal(h.up(300).defaultPrevented, true);
  assert.deepEqual(h.selected, [2]);
  assert.equal(h.attributes.has('data-notch-pending'), true);
  assert.equal(h.node.emit('click').defaultPrevented, true);
  h.action.update({ ...h.options, activeIndex: 2 });
  assert.equal(h.styles.has('--notch-x'), false);
  assert.equal(h.attributes.has('data-notch-pending'), false);
  h.action.destroy();
});

test('small movements retain taps; tapping the raised bubble activates its current menu', () => {
  const h = harness();
  h.down(); h.move(187); h.up(187);
  assert.deepEqual(h.selected, []);
  assert.equal(h.node.emit('click').defaultPrevented, false);
  h.down(h.indicator); h.up(180);
  assert.deepEqual(h.selected, [1]);
  h.action.destroy();
});

test('returning to the current menu or cancelling a gesture does not navigate', () => {
  const h = harness();
  h.down(); h.move(300); h.move(180); h.up(180);
  assert.deepEqual(h.selected, []);
  assert.equal(h.styles.has('--notch-x'), false);
  h.down(); h.move(300); h.view.emit('pointercancel'); h.up(300);
  assert.deepEqual(h.selected, []);
  h.action.destroy();
});

test('secondary pointers cannot complete a drag, and destruction removes listeners', () => {
  const h = harness();
  h.node.emit('pointerdown', { target: h.choice, isPrimary: false });
  h.move(300); h.up(300);
  assert.deepEqual(h.selected, []);
  h.down(); h.view.emit('pointermove', { pointerId: 2, clientX: 300 });
  h.view.emit('pointerup', { pointerId: 2, clientX: 300 });
  assert.deepEqual(h.selected, []);
  h.action.destroy();
  assert.equal([...h.node.listeners.values(), ...h.view.listeners.values()].every((set) => set.size === 0), true);
});

test('completed navigation clears the temporary bubble position even before route props update', async () => {
  const h = harness();
  h.down(); h.move(300); h.up(300);
  assert.equal(h.styles.has('--notch-x'), true);
  await Promise.resolve();
  assert.equal(h.styles.has('--notch-x'), false);
  assert.equal(h.attributes.has('data-notch-pending'), false);
  h.action.destroy();
});
