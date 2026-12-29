export const NAV_DRAG_THRESHOLD = 8;

export function clampPillCenter(center, trackWidth, pillWidth) {
  const width = Math.max(0, trackWidth);
  const half = Math.min(width, Math.max(0, pillWidth)) / 2;
  return Math.min(width - half, Math.max(half, center));
}

export function nearestNavTab(center, trackWidth, count = 3) {
  if (trackWidth <= 0 || count < 1) return 0;
  return Math.min(count - 1, Math.max(0, Math.floor(center / (trackWidth / count))));
}

export function isNavDrag(startX, currentX) {
  return Math.abs(currentX - startX) >= NAV_DRAG_THRESHOLD;
}

export function navDragSelection(targetIndex, activeIndex, dragged, cancelled = false) {
  return dragged && !cancelled && targetIndex !== activeIndex ? targetIndex : null;
}

// A client-only Svelte action; importing the module never reads browser globals.
export function navPillDrag(node, options) {
  if (!node?.ownerDocument?.defaultView) return { update() {}, destroy() {} };
  const pill = node.querySelector('.nav-bubble');
  const view = node.ownerDocument.defaultView;
  let gesture = null;
  let suppressClick = false;
  let clickTimer;
  let generation = 0;
  let destroyed = false;

  function clearClickSuppression() {
    suppressClick = false;
    view.clearTimeout(clickTimer);
  }

  function suppressTrailingClick() {
    clearClickSuppression();
    suppressClick = true;
    clickTimer = view.setTimeout(clearClickSuppression, 500);
  }

  function paint(center, stretch = 1) {
    const width = node.getBoundingClientRect().width;
    pill.style.setProperty('--pill-x', `${clampPillCenter(center, width, pill.offsetWidth * stretch)}px`);
    pill.style.setProperty('--pill-stretch', String(stretch));
    pill.style.setProperty('--pill-squash', String(1 - (stretch - 1) / 3));
  }

  function snap(index) {
    node.removeAttribute('data-pill-dragging');
    paint(node.getBoundingClientRect().width * (index + 0.5) / 3);
  }

  function reset() {
    options.onPreview(null);
    snap(options.activeIndex);
  }

  function release(capture) {
    try {
      if (capture.item.hasPointerCapture?.(capture.id)) capture.item.releasePointerCapture(capture.id);
    } catch { /* Capture may already be lost when the browser cancels a touch. */ }
  }

  function cancel() {
    if (!gesture) return;
    const capture = gesture;
    gesture = null;
    generation++;
    suppressTrailingClick();
    reset();
    release(capture);
  }

  function down(event) {
    if (gesture || event.isPrimary === false || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const item = event.target.closest('.nav-choice');
    if (!item || !node.contains(item)) return;
    clearClickSuppression();
    generation++;
    gesture = { id: event.pointerId, item, startX: event.clientX, lastX: event.clientX, dragged: false };
    // Capture on the original anchor so an ordinary tap retains its native click target.
    try { item.setPointerCapture?.(event.pointerId); } catch { /* Window listeners cover browsers without capture. */ }
  }

  function move(event) {
    if (!gesture || event.pointerId !== gesture.id) return;
    gesture.dragged ||= isNavDrag(gesture.startX, event.clientX);
    if (!gesture.dragged) return;
    event.preventDefault();
    const rect = node.getBoundingClientRect();
    const center = event.clientX - rect.left;
    const stretch = 1 + Math.min(0.12, Math.abs(event.clientX - gesture.lastX) / 300);
    gesture.lastX = event.clientX;
    node.setAttribute('data-pill-dragging', '');
    paint(center, stretch);
    options.onPreview(nearestNavTab(center, rect.width));
  }

  function up(event) {
    if (!gesture || event.pointerId !== gesture.id) return;
    const capture = gesture;
    gesture = null;
    release(capture);
    if (!capture.dragged) return;
    event.preventDefault();
    suppressTrailingClick();
    const rect = node.getBoundingClientRect();
    const target = nearestNavTab(event.clientX - rect.left, rect.width);
    const selection = navDragSelection(target, options.activeIndex, true);
    snap(target);
    if (selection === null) { options.onPreview(null); return; }
    options.onPreview(target);
    const selectionGeneration = generation;
    try {
      // Keep the center action in the pointerup gesture, without awaiting navigation first.
      Promise.resolve(options.onSelect(selection)).catch(() => {
        if (!destroyed && selectionGeneration === generation) reset();
      });
    } catch { reset(); }
  }

  function cancelled(event) {
    if (gesture && event.pointerId === gesture.id) cancel();
  }

  function click(event) {
    if (!suppressClick || event.detail === 0) return; // Keyboard and assistive clicks stay native.
    event.preventDefault();
    event.stopImmediatePropagation();
    clearClickSuppression();
  }

  function preventNativeDrag(event) { event.preventDefault(); }
  function keydown(event) {
    if (event.key !== ' ' || !event.target.closest('.nav-choice')) return;
    event.preventDefault();
    if (!event.repeat) event.target.closest('.nav-choice').click();
  }
  function resized() { cancel(); reset(); }

  reset();
  node.setAttribute('data-pill-ready', '');
  node.addEventListener('pointerdown', down);
  view.addEventListener('pointermove', move, { passive: false });
  view.addEventListener('pointerup', up);
  view.addEventListener('pointercancel', cancelled);
  node.addEventListener('lostpointercapture', cancelled);
  node.addEventListener('click', click, true);
  node.addEventListener('dragstart', preventNativeDrag);
  node.addEventListener('keydown', keydown);
  view.addEventListener('resize', resized);

  return {
    update(next) {
      const changed = next.activeIndex !== options.activeIndex;
      options = next;
      if (changed) { cancel(); generation++; reset(); }
    },
    destroy() {
      destroyed = true;
      cancel();
      clearClickSuppression();
      node.removeEventListener('pointerdown', down);
      view.removeEventListener('pointermove', move);
      view.removeEventListener('pointerup', up);
      view.removeEventListener('pointercancel', cancelled);
      node.removeEventListener('lostpointercapture', cancelled);
      node.removeEventListener('click', click, true);
      node.removeEventListener('dragstart', preventNativeDrag);
      node.removeEventListener('keydown', keydown);
      view.removeEventListener('resize', resized);
      node.removeAttribute('data-pill-ready');
      for (const name of ['--pill-x', '--pill-stretch', '--pill-squash']) pill.style.removeProperty(name);
    }
  };
}
