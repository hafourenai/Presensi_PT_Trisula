export const NAV_DRAG_THRESHOLD = 8;

export function nearestNavTab(x, width, count = 3) {
  if (width <= 0 || count < 1) return 0;
  return Math.max(0, Math.min(count - 1, Math.floor(x / (width / count))));
}

export function navNotchDrag(node, options) {
  const view = node?.ownerDocument?.defaultView;
  if (!view) return { update() {}, destroy() {} };

  let gesture = null;
  let suppressClick = false;
  let clickTimer;
  let generation = 0;

  function clearClickSuppression() {
    suppressClick = false;
    view.clearTimeout(clickTimer);
  }

  function suppressTrailingClick() {
    clearClickSuppression();
    suppressClick = true;
    clickTimer = view.setTimeout(clearClickSuppression, 500);
  }

  function reset() {
    node.removeAttribute('data-notch-dragging');
    node.removeAttribute('data-notch-pending');
    node.style.removeProperty('--notch-x');
    options.onPreview(null);
  }

  function release(current) {
    try {
      if (current.target.hasPointerCapture?.(current.id)) current.target.releasePointerCapture(current.id);
    } catch { /* Capture may already be released by the browser. */ }
  }

  function cancel() {
    if (!gesture) return;
    const current = gesture;
    gesture = null;
    generation++;
    if (current.dragged) suppressTrailingClick();
    reset();
    release(current);
  }

  function down(event) {
    if (gesture || event.isPrimary === false || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const choice = event.target.closest?.('.nav-choice');
    const indicator = event.target.closest?.('.nav-indicator');
    const target = choice || indicator;
    if (!target || !node.contains(target)) return;
    clearClickSuppression();
    generation++;
    gesture = { id: event.pointerId, target, fromIndicator: Boolean(indicator), startX: event.clientX, dragged: false };
    try { target.setPointerCapture?.(event.pointerId); } catch { /* Window listeners cover unavailable capture. */ }
  }

  function move(event) {
    if (!gesture || event.pointerId !== gesture.id) return;
    gesture.dragged ||= Math.abs(event.clientX - gesture.startX) >= NAV_DRAG_THRESHOLD;
    if (!gesture.dragged) return;
    event.preventDefault();
    const rect = node.getBoundingClientRect();
    if (rect.width <= 0) return;
    const half = Math.min(26, rect.width / 2);
    const x = Math.max(half, Math.min(rect.width - half, event.clientX - rect.left));
    node.setAttribute('data-notch-dragging', '');
    node.style.setProperty('--notch-x', `${(x / rect.width) * 100}%`);
    options.onPreview(nearestNavTab(event.clientX - rect.left, rect.width));
  }

  function up(event) {
    if (!gesture || event.pointerId !== gesture.id) return;
    const current = gesture;
    gesture = null;
    release(current);

    if (!current.dragged) {
      if (current.fromIndicator) options.onSelect(options.activeIndex);
      return;
    }

    event.preventDefault();
    suppressTrailingClick();
    const rect = node.getBoundingClientRect();
    const targetIndex = nearestNavTab(event.clientX - rect.left, rect.width);
    node.removeAttribute('data-notch-dragging');
    node.style.setProperty('--notch-x', `${((targetIndex + 0.5) / 3) * 100}%`);
    if (targetIndex === options.activeIndex) { reset(); return; }
    node.setAttribute('data-notch-pending', '');
    options.onPreview(targetIndex);
    const selectionGeneration = generation;
    try {
      Promise.resolve(options.onSelect(targetIndex)).then(() => {
        if (selectionGeneration === generation) reset();
      }).catch(() => {
        if (selectionGeneration === generation) reset();
      });
    } catch { reset(); }
  }

  function cancelled(event) {
    if (gesture && event.pointerId === gesture.id) cancel();
  }

  function click(event) {
    if (!suppressClick || event.detail === 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    clearClickSuppression();
  }

  function preventNativeDrag(event) { event.preventDefault(); }
  function resized() { cancel(); reset(); }

  node.addEventListener('pointerdown', down);
  view.addEventListener('pointermove', move, { passive: false });
  view.addEventListener('pointerup', up);
  view.addEventListener('pointercancel', cancelled);
  node.addEventListener('lostpointercapture', cancelled);
  node.addEventListener('click', click, true);
  node.addEventListener('dragstart', preventNativeDrag);
  view.addEventListener('resize', resized);

  return {
    update(next) {
      const changed = next.activeIndex !== options.activeIndex;
      options = next;
      if (changed) { cancel(); generation++; reset(); }
    },
    destroy() {
      cancel();
      clearClickSuppression();
      node.removeEventListener('pointerdown', down);
      view.removeEventListener('pointermove', move);
      view.removeEventListener('pointerup', up);
      view.removeEventListener('pointercancel', cancelled);
      node.removeEventListener('lostpointercapture', cancelled);
      node.removeEventListener('click', click, true);
      node.removeEventListener('dragstart', preventNativeDrag);
      view.removeEventListener('resize', resized);
      reset();
    }
  };
}
