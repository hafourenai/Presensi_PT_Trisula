import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { clampPillCenter, nearestNavTab, isNavDrag, navDragSelection, navPillDrag } from '../src/lib/nav-pill-drag.js';

test('pill center clamps below, inside and above the track, including stretched/narrow tracks', () => {
  assert.equal(clampPillCenter(-100, 360, 104), 52);
  assert.equal(clampPillCenter(180, 360, 104), 180);
  assert.equal(clampPillCenter(500, 360, 104), 308);
  assert.equal(clampPillCenter(0, 360, 120), 60);
  assert.equal(clampPillCenter(500, 20, 104), 10);
  assert.equal(clampPillCenter(100, 0, 104), 0);
});

test('nearest tab resolves all centers, midpoint ties to the right and both outer edges', () => {
  for (const [position, index] of [[-200, 0], [0, 0], [60, 0], [119.999, 0], [120, 1],
    [180, 1], [239.999, 1], [240, 2], [300, 2], [360, 2], [900, 2]]) {
    assert.equal(nearestNavTab(position, 360), index, String(position));
  }
  assert.equal(nearestNavTab(100, 0), 0);
});

test('horizontal drag threshold preserves taps and selection ignores same-tab or cancelled drags', () => {
  assert.equal(isNavDrag(100, 107.99), false);
  assert.equal(isNavDrag(100, 108), true);
  assert.equal(isNavDrag(100, 92), true);
  assert.equal(isNavDrag(100, 100), false);
  for (let active = 0; active < 3; active++) {
    for (let target = 0; target < 3; target++) {
      assert.equal(navDragSelection(target, active, false), null);
      assert.equal(navDragSelection(target, active, true, true), null);
      assert.equal(navDragSelection(target, active, true), target === active ? null : target);
    }
  }
});

function surface() {
  const listeners = new Map();
  return {
    listeners,
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
    emit(type, fields = {}) {
      const event = { pointerId: 7, clientX: 200, isPrimary: true, button: 0, defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { this.stopped = true; }, ...fields };
      for (const fn of listeners.get(type) || []) fn(event);
      return event;
    }
  };
}

function harness(activeIndex = 1, onSelect) {
  const timers = new Map();
  let timerId = 0;
  const view = Object.assign(surface(), {
    setTimeout(fn) { timers.set(++timerId, fn); return timerId; }, clearTimeout(id) { timers.delete(id); }
  });
  const style = new Map();
  const pill = { offsetWidth: 104, style: { setProperty: (key, value) => style.set(key, value), removeProperty: (key) => style.delete(key) } };
  const attributes = new Map();
  const node = Object.assign(surface(), {
    ownerDocument: { defaultView: view }, querySelector: () => pill,
    getBoundingClientRect: () => ({ left: 20, width: 360 }), contains: (target) => target === item,
    setAttribute: (key, value) => attributes.set(key, value), removeAttribute: (key) => attributes.delete(key)
  });
  let captureId = null;
  let nativeClicks = 0;
  const item = {
    closest: () => item,
    setPointerCapture(id) { captureId = id; }, hasPointerCapture: (id) => captureId === id,
    releasePointerCapture(id) { captureId = null; node.emit('lostpointercapture', { pointerId: id }); },
    click() { if (!node.emit('click', { detail: 0 }).defaultPrevented) nativeClicks++; }
  };
  const previews = [];
  const selections = [];
  const options = { activeIndex, onPreview: (index) => previews.push(index), onSelect: (index) => { selections.push(index); return onSelect?.(index); } };
  const action = navPillDrag(node, options);
  return { node, view, item, style, attributes, previews, selections, action, options, timers,
    capture: () => captureId, nativeClicks: () => nativeClicks,
    down: (fields) => node.emit('pointerdown', { target: item, ...fields }),
    move: (fields) => view.emit('pointermove', fields), up: (fields) => view.emit('pointerup', fields) };
}

test('small movement remains a native tap on the captured anchor without preventing its click', () => {
  const h = harness();
  h.down();
  assert.equal(h.capture(), 7);
  assert.equal(h.move({ clientX: 207 }).defaultPrevented, false);
  assert.equal(h.up({ clientX: 207 }).defaultPrevented, false);
  assert.equal(h.capture(), null);
  assert.equal(h.node.emit('click', { detail: 1 }).defaultPrevented, false);
  assert.deepEqual(h.selections, []);
  h.action.destroy();
});

test('drag previews, stretches, snaps and selects once, then suppresses the trailing click', () => {
  const h = harness();
  h.down();
  assert.equal(h.move({ clientX: 330 }).defaultPrevented, true);
  assert.equal(h.previews.at(-1), 2);
  assert.equal(h.attributes.has('data-pill-dragging'), true);
  assert.ok(Number(h.style.get('--pill-stretch')) > 1);
  assert.ok(Number(h.style.get('--pill-stretch')) <= 1.12);
  assert.equal(h.up({ clientX: 330 }).defaultPrevented, true);
  assert.deepEqual(h.selections, [2]);
  assert.equal(h.style.get('--pill-x'), '300px');
  assert.equal(h.style.get('--pill-stretch'), '1');
  assert.equal(h.attributes.has('data-pill-dragging'), false);
  const click = h.node.emit('click', { detail: 1 });
  assert.equal(click.defaultPrevented, true);
  assert.equal(click.stopped, true);
  assert.equal(h.node.emit('click', { detail: 1 }).defaultPrevented, false);
  h.action.destroy();
});

test('dragging to the center selects it from another route but returning to the active center never refires attendance', () => {
  const away = harness(0);
  away.down({ clientX: 80 }); away.move({ clientX: 200 }); away.up({ clientX: 200 });
  assert.deepEqual(away.selections, [1]);
  away.action.destroy();
  const active = harness(1);
  active.down(); active.move({ clientX: 330 }); active.move({ clientX: 200 }); active.up();
  assert.deepEqual(active.selections, []);
  assert.equal(active.previews.at(-1), null);
  assert.equal(active.style.get('--pill-x'), '180px');
  assert.equal(active.node.emit('click', { detail: 1 }).defaultPrevented, true);
  active.action.destroy();
});

test('pointer cancellation and unexpected lost capture snap back without selecting any tab', () => {
  for (const type of ['pointercancel', 'lostpointercapture']) {
    const h = harness(2);
    h.down({ clientX: 320 }); h.move({ clientX: 60 });
    (type === 'pointercancel' ? h.view : h.node).emit(type);
    assert.equal(h.style.get('--pill-x'), '300px');
    assert.equal(h.previews.at(-1), null);
    assert.equal(h.capture(), null);
    h.up({ clientX: 60 });
    assert.deepEqual(h.selections, []);
    h.action.destroy();
  }
});

test('edge drags remain inside the track and fallback window listeners handle missing pointer capture', () => {
  const h = harness();
  h.item.setPointerCapture = undefined;
  h.down(); h.move({ clientX: -500 });
  assert.ok(parseFloat(h.style.get('--pill-x')) >= 104 * 1.12 / 2);
  h.move({ clientX: 1000 });
  assert.ok(parseFloat(h.style.get('--pill-x')) <= 360 - 104 * 1.12 / 2);
  h.up({ clientX: 1000 });
  assert.deepEqual(h.selections, [2]);
  h.action.destroy();
});

test('secondary/modified pointers do not drag and unrelated pointer events cannot complete another gesture', () => {
  const h = harness();
  for (const fields of [{ isPrimary: false }, { button: 2 }, { ctrlKey: true }, { metaKey: true }]) {
    h.down(fields); h.move({ clientX: 330 }); h.up({ clientX: 330 });
  }
  assert.deepEqual(h.selections, []);
  h.down(); h.move({ clientX: 330, pointerId: 8 }); h.up({ clientX: 330, pointerId: 8 });
  assert.equal(h.capture(), 7);
  h.move({ clientX: 330 }); h.up({ clientX: 330 });
  assert.deepEqual(h.selections, [2]);
  h.action.destroy();
});

test('keyboard clicks remain usable during suppression and the next real tap is never swallowed', () => {
  const h = harness();
  h.down(); h.move({ clientX: 330 }); h.up({ clientX: 330 });
  assert.equal(h.node.emit('click', { detail: 0 }).defaultPrevented, false);
  for (const key of ['Tab', 'Enter']) assert.equal(h.node.emit('keydown', { key, target: h.item }).defaultPrevented, false);
  assert.equal(h.node.emit('keydown', { key: ' ', target: h.item }).defaultPrevented, true);
  assert.equal(h.nativeClicks(), 1);
  h.down(); h.up();
  assert.equal(h.node.emit('click', { detail: 1 }).defaultPrevented, false);
  h.action.destroy();
});

test('route changes, resize, failed navigation and destruction reset/clean the action', async () => {
  const h = harness(1, () => Promise.reject(new Error('navigation cancelled')));
  h.down(); h.move({ clientX: 330 }); h.up({ clientX: 330 });
  await Promise.resolve();
  assert.equal(h.style.get('--pill-x'), '180px');
  h.down(); h.move({ clientX: 330 });
  h.action.update({ ...h.options, activeIndex: 0 });
  assert.equal(h.style.get('--pill-x'), '60px');
  assert.equal(h.capture(), null);
  h.down(); h.move({ clientX: 330 }); h.view.emit('resize');
  assert.equal(h.style.get('--pill-x'), '60px');
  h.action.destroy();
  assert.equal(h.timers.size, 0);
  assert.equal([...h.node.listeners.values(), ...h.view.listeners.values()].every((set) => set.size === 0), true);
  assert.equal(h.attributes.has('data-pill-ready'), false);
  assert.equal(h.style.size, 0);
  assert.doesNotThrow(() => navPillDrag(null, h.options).destroy());
});

test('layout keeps semantic links, route aria-current and the existing attendance entry point; CSS honors reduced motion', async () => {
  const layout = await readFile(new URL('../src/routes/+layout.svelte', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/app.css', import.meta.url), 'utf8');
  assert.match(layout, /use:navPillDrag=/);
  assert.match(layout, /return goto\(\['\/riwayat', '\/presensi\/mobile', '\/profil'\]\[index\]\)/);
  assert.match(layout, /index === 1 && page.url.pathname === '\/presensi\/mobile'[\s\S]*?triggerAttendanceAction\(\)/);
  assert.match(layout, /onclick=\{\(event\) => \{ if \(page.url.pathname === '\/presensi\/mobile'\)[\s\S]*?triggerAttendanceAction\(\)/);
  assert.equal((layout.match(/aria-current=/g) || []).length, 3);
  assert.match(css, /touch-action: none/);
  assert.match(css, /-webkit-touch-callout: none/);
  assert.match(css, /\[data-pill-dragging\] \.nav-bubble \{ transition: none; \}/);
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'), css.indexOf('.attendance-hero {'));
  assert.match(reduced, /transition: none !important/);
  assert.doesNotMatch(reduced, /scaleX|scaleY/);
});
