const finite = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;

export function easeOutCubic(progress) {
  return 1 - (1 - Math.max(0, Math.min(1, progress))) ** 3;
}

export function formatCount(value, options = {}) {
  return new Intl.NumberFormat('id-ID', options).format(finite(value));
}

/** Animate only the visual span; the component exposes the final accessible value. */
export function countUp(node, initial) {
  const view = node.ownerDocument.defaultView;
  const motion = view.matchMedia('(prefers-reduced-motion: reduce)');
  let frame;
  let current = initial;
  const cancel = () => {
    if (frame !== undefined) view.cancelAnimationFrame(frame);
    frame = undefined;
  };
  const render = (value) => { node.textContent = formatCount(value, current.options); };
  const finish = () => { cancel(); render(current.value); };
  function start(parameters) {
    cancel();
    current = parameters;
    const target = finite(current.value);
    if (motion.matches || target === 0) { finish(); return; }
    const started = view.performance.now();
    render(0);
    const tick = (now) => {
      const progress = Math.min(1, Math.max(0, (now - started) / 720));
      const value = target * easeOutCubic(progress);
      render(progress === 1 ? target : (current.options?.maximumFractionDigits ? value : Math.round(value)));
      frame = progress < 1 ? view.requestAnimationFrame(tick) : undefined;
    };
    frame = view.requestAnimationFrame(tick);
  }
  const onMotionChange = () => { if (motion.matches) finish(); };
  motion.addEventListener('change', onMotionChange);
  start(initial);
  return {
    update: start,
    destroy() { cancel(); motion.removeEventListener('change', onMotionChange); }
  };
}
