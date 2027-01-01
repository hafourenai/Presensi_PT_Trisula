<script>
  import { onMount } from 'svelte';
  import { enhance } from '$app/forms';
  import ProfileAvatar from '$lib/components/ProfileAvatar.svelte';
  import ProfilePhotoEditor from '$lib/components/ProfilePhotoEditor.svelte';
  import { User, Phone, MapPin, Briefcase, Building, Mail, Lock, CheckCircle2, AlertCircle, Pencil, Upload, Crop, Trash2, X } from '@lucide/svelte';
  import { getBrowserInfo, getOrCreateDeviceId } from '$lib/device.js';

  let { data, form } = $props();

  let loadingBio = $state(false);
  let loadingPhoto = $state(false);
  let loadingDeletePhoto = $state(false);
  let loadingPass = $state(false);
  let deviceId = $state('');
  let photoForm = $state(null);
  let photoInput = $state(null);
  let photoMenu = $state(null);
  let photoMenuOpen = $state(false);
  let photoUiError = $state('');
  let editorLoading = $state(false);
  let editorSource = $state('');
  let deleteConfirmOpen = $state(false);

  function closeEditor() {
    if (editorSource) URL.revokeObjectURL(editorSource);
    editorSource = '';
  }

  function handlePhotoSelection() {
    if (photoInput?.files?.length) photoForm?.requestSubmit();
  }

  function chooseUpload() {
    photoMenuOpen = false;
    photoUiError = '';
    photoInput?.click();
  }

  async function openEditor() {
    photoMenuOpen = false;
    photoUiError = '';
    editorLoading = true;
    try {
      const response = await fetch(`/api/avatar/${data.profile.id}?edit=1`, { cache: 'no-store' });
      if (!response.ok) throw new Error('Foto tidak dapat dibuka untuk diedit.');
      editorSource = URL.createObjectURL(await response.blob());
    } catch (error) {
      photoUiError = error.message || 'Foto tidak dapat dibuka untuk diedit.';
    } finally {
      editorLoading = false;
    }
  }

  function saveEditedPhoto(file) {
    try {
      const transfer = new DataTransfer();
      transfer.items.add(file);
      photoInput.files = transfer.files;
      photoForm.requestSubmit();
      closeEditor();
    } catch {
      photoUiError = 'Foto gagal disiapkan. Coba unggah ulang.';
    }
  }

  onMount(() => {
    deviceId = getOrCreateDeviceId();
    const outside = (event) => {
      if (photoMenuOpen && photoMenu && !photoMenu.contains(event.target)) photoMenuOpen = false;
    };
    const escape = (event) => { if (event.key === 'Escape') photoMenuOpen = false; };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
      closeEditor();
    };
  });
</script>

<svelte:head>
  <title>Profil & Biodata — Presensi Karyawan</title>
</svelte:head>

<div class="mx-auto max-w-3xl space-y-6">
  <div>
    <h1 class="text-xl font-bold tracking-tight text-text-primary sm:text-2xl">Profil & Biodata</h1>
    <p class="mt-1 text-xs text-text-secondary">Informasi data kepegawaian dan pengaturan akun Anda</p>
  </div>

  <!-- Read-only Kepegawaian Card -->
  <div class="rounded-3xl border border-rule/80 bg-white p-6 shadow-xs sm:p-8">
    <div class="flex items-center gap-5 border-b border-surface-muted pb-6">
      <div class="relative shrink-0" bind:this={photoMenu}>
        <ProfileAvatar id={data.profile?.id} name={data.profile?.full_name} photoPath={data.profile?.photo_path} updatedAt={data.profile?.updated_at} className="h-20 w-20 rounded-[22px] bg-brand-soft text-xl font-bold text-brand ring-1 ring-rule" />
        {#if data.profile?.role === 'karyawan'}
          <button type="button" aria-label="Ubah foto profil" aria-expanded={photoMenuOpen} aria-controls="profile-photo-menu" onclick={() => photoMenuOpen = !photoMenuOpen} class="absolute -bottom-2 -right-2 grid h-9 w-9 place-items-center rounded-full border-[3px] border-white bg-brand text-white shadow-lg transition hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
            <Pencil class="h-4 w-4" />
          </button>
          {#if photoMenuOpen}
            <div id="profile-photo-menu" class="absolute left-0 top-[calc(100%+14px)] z-30 w-44 overflow-hidden rounded-2xl border border-rule bg-white p-1.5 shadow-xl">
              <button type="button" onclick={chooseUpload} disabled={loadingPhoto} class="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-text-primary hover:bg-paper disabled:opacity-50"><Upload class="h-4 w-4 text-brand" /> Unggah foto</button>
              <button type="button" onclick={openEditor} disabled={!data.profile?.photo_path || loadingPhoto || editorLoading} class="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-text-primary hover:bg-paper disabled:opacity-40"><Crop class="h-4 w-4 text-brand" /> Edit foto</button>
              <div class="my-1 border-t border-rule"></div>
              <button type="button" onclick={() => { photoMenuOpen = false; deleteConfirmOpen = true; }} disabled={!data.profile?.photo_path || loadingPhoto} class="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-40"><Trash2 class="h-4 w-4" /> Hapus foto</button>
            </div>
          {/if}
        {/if}
      </div>
      <div class="min-w-0">
        <h2 class="text-lg font-bold text-text-primary">{data.profile?.full_name}</h2>
        <div class="mt-1 flex flex-wrap items-center gap-2">
          <span class="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 capitalize">{data.profile?.role}</span>
          <span data-nip class="text-xs text-text-muted">NIP: {data.profile?.nip}</span>
        </div>
        {#if data.profile?.role === 'karyawan'}<p class="mt-2 text-[11px] text-text-muted">Ketuk ikon pensil untuk mengatur foto.</p>{/if}
      </div>
    </div>

    {#if data.profile?.role === 'karyawan'}
      <form bind:this={photoForm} method="POST" action="?/uploadPhoto" enctype="multipart/form-data" use:enhance={() => {
        loadingPhoto = true;
        return async ({ update }) => { await update(); loadingPhoto = false; if (photoInput) photoInput.value = ''; };
      }} class="sr-only">
        <label for="profile-photo">Pilih foto profil JPEG</label>
        <input bind:this={photoInput} id="profile-photo" name="photo" type="file" accept="image/jpeg" required onchange={handlePhotoSelection} />
      </form>
      {#if loadingPhoto || editorLoading}<p class="mt-4 text-xs font-medium text-text-secondary" role="status">{editorLoading ? 'Membuka editor foto...' : 'Menyimpan foto...'}</p>{/if}
      {#if form?.successPhoto || form?.successDeletePhoto}<p class="mt-4 text-xs font-semibold text-emerald-700" role="status">{form?.successDeletePhoto ? 'Foto profil berhasil dihapus.' : 'Foto profil berhasil diperbarui.'}</p>{/if}
      {#if form?.errorPhoto || photoUiError}<p class="mt-4 text-xs font-semibold text-red-700" role="alert">{form?.errorPhoto || photoUiError}</p>{/if}
    {/if}

    <div class="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
      <div class="rounded-2xl bg-paper/70 p-4 border border-surface-muted">
        <span class="text-text-muted">Lokasi Kerja</span>
        <p class="mt-1 font-semibold text-text-primary">Head Office</p>
      </div>
      <div class="rounded-2xl bg-paper/70 p-4 border border-surface-muted">
        <span class="text-text-muted">Jabatan</span>
        <p class="mt-1 font-semibold text-text-primary">{data.profile?.position || 'Belum diatur'}</p>
      </div>
      <div class="rounded-2xl bg-paper/70 p-4 border border-surface-muted">
        <span class="text-text-muted">Alamat Email</span>
        <p class="mt-1 font-semibold text-text-primary">{data.profile?.email}</p>
      </div>
      <div class="rounded-2xl bg-paper/70 p-4 border border-surface-muted">
        <span class="text-text-muted">Tanggal Bergabung</span>
        <p class="mt-1 font-semibold text-text-primary">{data.profile?.join_date || 'Belum diatur'}</p>
      </div>
    </div>
  </div>

  {#if editorSource}
    <ProfilePhotoEditor source={editorSource} onSave={saveEditedPhoto} onCancel={closeEditor} />
  {/if}

  {#if deleteConfirmOpen}
    <div class="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/65 p-4">
      <div class="w-full max-w-sm rounded-[28px] bg-white p-6 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="delete-photo-title">
        <div class="flex items-start justify-between gap-4">
          <div>
            <h3 id="delete-photo-title" class="text-base font-bold text-text-primary">Hapus foto profil?</h3>
            <p class="mt-2 text-xs leading-relaxed text-text-secondary">Foto akan dihapus dari akun Anda. Inisial nama akan ditampilkan sebagai pengganti.</p>
          </div>
          <button type="button" aria-label="Batal hapus foto" onclick={() => deleteConfirmOpen = false} class="rounded-full p-2 text-text-secondary hover:bg-paper"><X class="h-4 w-4" /></button>
        </div>
        {#if form?.errorPhoto}<p class="mt-4 text-xs font-semibold text-red-700" role="alert">{form.errorPhoto}</p>{/if}
        <form method="POST" action="?/deletePhoto" use:enhance={() => {
          loadingDeletePhoto = true;
          return async ({ result, update }) => { await update(); loadingDeletePhoto = false; if (result.type === 'success') deleteConfirmOpen = false; };
        }} class="mt-6 flex gap-2">
          <button type="button" onclick={() => deleteConfirmOpen = false} class="flex-1 rounded-xl border border-rule px-4 py-2.5 text-xs font-semibold text-text-secondary">Batal</button>
          <button type="submit" disabled={loadingDeletePhoto} class="flex-1 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{loadingDeletePhoto ? 'Menghapus...' : 'Hapus foto'}</button>
        </form>
      </div>
    </div>
  {/if}

  <!-- Form Ubah Biodata (Telepon & Alamat) -->
  <div class="rounded-3xl border border-rule/80 bg-white p-6 shadow-xs sm:p-8">
    <h3 class="text-sm font-bold text-text-primary">Perbarui Kontak & Alamat</h3>

    {#if form?.successBiodata}
      <div class="mt-4 flex items-center gap-2 rounded-2xl bg-emerald-50 p-4 text-xs font-semibold text-emerald-800 border border-emerald-200">
        <CheckCircle2 class="h-4 w-4 text-emerald-600" />
        <span>Biodata berhasil diperbarui.</span>
      </div>
    {/if}

    <form
      method="POST"
      action="?/updateBiodata"
      use:enhance={() => {
        loadingBio = true;
        return async ({ update }) => {
          loadingBio = false;
          await update();
        };
      }}
      class="mt-4 space-y-4"
    >
      <div>
        <label for="phone" class="block text-xs font-semibold uppercase tracking-wider text-text-primary">Nomor Telepon / WhatsApp</label>
        <input
          id="phone"
          name="phone"
          type="tel"
          value={data.profile?.phone || ''}
          placeholder="0812xxxxxxxx"
          class="mt-1.5 w-full rounded-xl border border-rule bg-paper/50 px-4 py-3 text-xs text-text-primary hover:border-border-strong focus:border-brand focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand/10"
        />
      </div>

      <div>
        <label for="address" class="block text-xs font-semibold uppercase tracking-wider text-text-primary">Alamat Tempat Tinggal</label>
        <textarea
          id="address"
          name="address"
          rows="3"
          placeholder="Alamat lengkap domisili"
          class="mt-1.5 w-full rounded-xl border border-rule bg-paper/50 px-4 py-3 text-xs text-text-primary hover:border-border-strong focus:border-brand focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand/10"
        >{data.profile?.address || ''}</textarea>
      </div>

      <button
        type="submit"
        disabled={loadingBio}
        class="rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-brand disabled:opacity-50"
      >
        {loadingBio ? 'Menyimpan...' : 'Simpan Kontak'}
      </button>
    </form>
  </div>

  <!-- Password request for employees and admin_hr; direct Auth update remains administrator-only. -->
  <div class="rounded-3xl border border-rule/80 bg-white p-6 shadow-xs sm:p-8">
    <h3 class="text-sm font-bold text-text-primary">{data.canRequestPasswordChange ? 'Permintaan Ganti Password' : 'Ubah Kata Sandi Akun'}</h3>

    {#if data.passwordNotice}
      <div class="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950" role="status">
        <p class="font-bold">{data.passwordNotice.type === 'password_request_rejected' ? 'Permintaan password ditolak' : 'Informasi password'}</p>
        <p class="mt-1">{data.passwordNotice.message}</p>
      </div>
    {/if}

    {#if form?.successPassword || form?.successPasswordRequest}
      <div class="mt-4 flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800" role="status">
        <CheckCircle2 class="h-4 w-4 text-emerald-600" />
        <span>{form?.successPasswordRequest ? 'Permintaan ganti password berhasil dikirim kepada administrator.' : 'Kata sandi berhasil diperbarui.'}</span>
      </div>
    {/if}

    {#if form?.errorPassword}
      <div class="mt-4 flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-800" role="alert">
        <AlertCircle class="h-4 w-4 text-red-600" />
        <span>{form.errorPassword}</span>
      </div>
    {/if}

    {#if data.canRequestPasswordChange}
      {#if data.hasPendingPassword === null}
        <p class="mt-4 rounded-2xl border border-rule bg-paper p-4 text-xs text-text-secondary" role="status">Status permintaan password belum dapat dimuat. Silakan muat ulang halaman untuk mencoba lagi.</p>
      {:else if data.hasPendingPassword}
        <div class="mt-4 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-xs font-medium text-sky-950" role="status">Permintaan ganti password Anda sedang menunggu keputusan administrator. Pengajuan baru dinonaktifkan sampai permintaan ini selesai.</div>
      {:else}
        <p class="mt-2 text-xs leading-relaxed text-text-secondary">Pengajuan hanya dapat dikirim dari Perangkat Utama terverifikasi. Jika disetujui, password akan direset ke password1234 dan wajib diganti saat login berikutnya.</p>
        <form method="POST" action="?/requestPasswordChange" use:enhance={({ formData }) => {
          formData.set('device_id', deviceId || getOrCreateDeviceId());
          loadingPass = true;
          return async ({ update }) => { loadingPass = false; await update(); };
        }} class="mt-4 space-y-4">
          <input type="hidden" name="device_id" value={deviceId} />
          <div>
            <label for="password-reason" class="block text-xs font-semibold uppercase tracking-wider text-text-primary">Alasan (opsional)</label>
            <textarea id="password-reason" name="reason" rows="3" maxlength="300" placeholder="Catatan singkat untuk administrator" class="mt-1.5 w-full rounded-xl border border-rule bg-paper/50 px-4 py-3 text-xs text-text-primary placeholder:text-text-muted focus:border-brand focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand/10"></textarea>
          </div>
          <button type="submit" disabled={loadingPass} class="rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-brand disabled:opacity-50">{loadingPass ? 'Mengirim...' : 'Ajukan Ganti Password'}</button>
        </form>
      {/if}
    {:else}
      <form method="POST" action="?/updatePassword" use:enhance={() => {
        loadingPass = true;
        return async ({ update }) => { loadingPass = false; await update(); };
      }} class="mt-4 space-y-4">
        <div>
          <label for="password" class="block text-xs font-semibold uppercase tracking-wider text-text-primary">Kata Sandi Baru</label>
          <input id="password" name="password" type="password" required minlength="8" placeholder="Minimal 8 karakter" class="mt-1.5 w-full rounded-xl border border-rule bg-paper/50 px-4 py-3 text-xs text-text-primary hover:border-border-strong focus:border-brand focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand/10" />
        </div>
        <div>
          <label for="confirmPassword" class="block text-xs font-semibold uppercase tracking-wider text-text-primary">Konfirmasi Kata Sandi</label>
          <input id="confirmPassword" name="confirmPassword" type="password" required minlength="8" placeholder="Ulangi kata sandi baru" class="mt-1.5 w-full rounded-xl border border-rule bg-paper/50 px-4 py-3 text-xs text-text-primary hover:border-border-strong focus:border-brand focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand/10" />
        </div>
        <button type="submit" disabled={loadingPass} class="rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-brand disabled:opacity-50">{loadingPass ? 'Menyimpan...' : 'Perbarui Kata Sandi'}</button>
      </form>
    {/if}
  </div>
</div>
