<script>
  import { RotateCcw, RotateCw, X } from '@lucide/svelte';

  let { source, onSave, onCancel } = $props();
  const size = 260;
  const outputSize = 512;
  let imageElement;
  let imageWidth = $state(0);
  let imageHeight = $state(0);
  let zoom = $state(1);
  let rotation = $state(0);
  let offsetX = $state(0);
  let offsetY = $state(0);
  let drag = null;
  let rendering = $state(false);
  let editorError = $state('');

  const rotatedWidth = $derived(rotation % 180 === 0 ? imageWidth : imageHeight);
  const rotatedHeight = $derived(rotation % 180 === 0 ? imageHeight : imageWidth);
  const baseScale = $derived(rotatedWidth && rotatedHeight ? Math.max(size / rotatedWidth, size / rotatedHeight) : 1);
  const displayWidth = $derived(imageWidth * baseScale * zoom);
  const displayHeight = $derived(imageHeight * baseScale * zoom);

  function clampOffsets(x, y) {
    const maxX = Math.max(0, (rotatedWidth * baseScale * zoom - size) / 2);
    const maxY = Math.max(0, (rotatedHeight * baseScale * zoom - size) / 2);
    offsetX = Math.max(-maxX, Math.min(maxX, x));
    offsetY = Math.max(-maxY, Math.min(maxY, y));
  }

  function rotate(degrees) {
    rotation = (rotation + degrees + 360) % 360;
    offsetX = 0;
    offsetY = 0;
  }

  function pointerDown(event) {
    if (!imageWidth || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX - offsetX, y: event.clientY - offsetY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function pointerMove(event) {
    if (!drag || drag.id !== event.pointerId) return;
    clampOffsets(event.clientX - drag.x, event.clientY - drag.y);
  }

  function pointerUp(event) {
    if (drag?.id === event.pointerId) drag = null;
  }

  async function save() {
    if (!imageElement || !imageWidth || rendering) return;
    rendering = true;
    editorError = '';
    try {
      const canvas = document.createElement('canvas');
      canvas.width = outputSize;
      canvas.height = outputSize;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Editor foto tidak tersedia di browser ini.');
      const factor = outputSize / size;
      context.fillStyle = '#fff';
      context.fillRect(0, 0, outputSize, outputSize);
      context.translate(outputSize / 2 + offsetX * factor, outputSize / 2 + offsetY * factor);
      context.rotate(rotation * Math.PI / 180);
      context.scale(baseScale * zoom * factor, baseScale * zoom * factor);
      context.drawImage(imageElement, -imageWidth / 2, -imageHeight / 2);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
      if (!blob) throw new Error('Foto gagal diproses.');
      onSave(new File([blob], 'foto-profil.jpg', { type: 'image/jpeg' }));
    } catch (error) {
      editorError = error.message || 'Foto gagal diproses.';
    } finally {
      rendering = false;
    }
  }
</script>

<svelte:window onkeydown={(event) => { if (event.key === 'Escape') onCancel(); }} />

<div class="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/65 p-4" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
  <div class="w-full max-w-sm rounded-[28px] bg-white p-5 shadow-2xl sm:p-6" role="dialog" aria-modal="true" aria-labelledby="photo-editor-title">
    <div class="flex items-start justify-between gap-4">
      <div>
        <h3 id="photo-editor-title" class="text-base font-bold text-text-primary">Edit foto profil</h3>
        <p class="mt-1 text-xs text-text-secondary">Geser foto untuk mengatur bagian yang terlihat.</p>
      </div>
      <button type="button" aria-label="Tutup editor foto" onclick={onCancel} class="rounded-full p-2 text-text-secondary hover:bg-paper"><X class="h-4 w-4" /></button>
    </div>

    <div class="photo-stage relative mx-auto mt-5 aspect-square w-full max-w-[260px] overflow-hidden rounded-2xl bg-paper" onpointerdown={pointerDown} onpointermove={pointerMove} onpointerup={pointerUp} onpointercancel={pointerUp} role="img" aria-label="Pratinjau foto yang dapat digeser">
      <img bind:this={imageElement} src={source} alt="" draggable="false" onload={(event) => { imageWidth = event.currentTarget.naturalWidth; imageHeight = event.currentTarget.naturalHeight; }} class="photo-image" style:width={`${displayWidth}px`} style:height={`${displayHeight}px`} style:transform={`translate(calc(-50% + ${offsetX}px), calc(-50% + ${offsetY}px)) rotate(${rotation}deg)`} />
      <span class="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-white/60"></span>
    </div>

    <div class="mt-5 flex items-center gap-3">
      <label for="photo-zoom" class="shrink-0 text-xs font-semibold text-text-primary">Perbesar</label>
      <input id="photo-zoom" type="range" min="1" max="2.5" step="0.05" value={zoom} oninput={(event) => { zoom = Number(event.currentTarget.value); clampOffsets(offsetX, offsetY); }} class="w-full accent-brand" />
    </div>
    <div class="mt-4 flex gap-2">
      <button type="button" onclick={() => rotate(-90)} class="flex flex-1 items-center justify-center gap-2 rounded-xl border border-rule px-3 py-2.5 text-xs font-semibold text-text-primary hover:bg-paper"><RotateCcw class="h-4 w-4" /> Putar kiri</button>
      <button type="button" onclick={() => rotate(90)} class="flex flex-1 items-center justify-center gap-2 rounded-xl border border-rule px-3 py-2.5 text-xs font-semibold text-text-primary hover:bg-paper"><RotateCw class="h-4 w-4" /> Putar kanan</button>
    </div>
    {#if editorError}<p class="mt-3 text-xs font-semibold text-red-700" role="alert">{editorError}</p>{/if}
    <div class="mt-5 flex gap-2 border-t border-rule pt-4">
      <button type="button" onclick={onCancel} class="flex-1 rounded-xl border border-rule px-4 py-2.5 text-xs font-semibold text-text-secondary">Batal</button>
      <button type="button" onclick={save} disabled={!imageWidth || rendering} class="flex-1 rounded-xl bg-brand px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{rendering ? 'Memproses...' : 'Simpan foto'}</button>
    </div>
  </div>
</div>

<style>
  .photo-stage { cursor: grab; touch-action: none; }
  .photo-stage:active { cursor: grabbing; }
  .photo-image { position: absolute; top: 50%; left: 50%; max-width: none; user-select: none; pointer-events: none; }
</style>
