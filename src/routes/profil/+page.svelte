<script>
  import { onMount } from 'svelte';
  import { enhance } from '$app/forms';
  import ProfileAvatar from '$lib/components/ProfileAvatar.svelte';
  import { User, Phone, MapPin, Briefcase, Building, Mail, Lock, CheckCircle2, AlertCircle } from '@lucide/svelte';
  import { getBrowserInfo, getOrCreateDeviceId } from '$lib/device.js';

  let { data, form } = $props();

  let loadingBio = $state(false);
  let loadingPhoto = $state(false);
  let loadingPass = $state(false);
  let deviceId = $state('');

  onMount(() => {
    deviceId = getOrCreateDeviceId();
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
    <div class="flex items-center gap-4 border-b border-surface-muted pb-6">
      <ProfileAvatar id={data.profile?.id} name={data.profile?.full_name} photoPath={data.profile?.photo_path} updatedAt={data.profile?.updated_at} className="h-16 w-16 rounded-2xl bg-brand-soft text-xl font-bold text-brand" />
      <div>
        <h2 class="text-lg font-bold text-text-primary">{data.profile?.full_name}</h2>
        <div class="mt-1 flex flex-wrap items-center gap-2">
          <span class="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 capitalize">{data.profile?.role}</span>
          <span data-nip class="text-xs text-text-muted">NIP: {data.profile?.nip}</span>
        </div>
      </div>
    </div>

    {#if data.profile?.role === 'karyawan'}
      <form method="POST" action="?/uploadPhoto" enctype="multipart/form-data" use:enhance={() => {
        loadingPhoto = true;
        return async ({ update }) => { loadingPhoto = false; await update(); };
      }} class="mt-5 flex flex-wrap items-end gap-3">
        <div class="min-w-[180px] flex-1">
          <label for="profile-photo" class="block text-xs font-semibold text-text-primary">Foto profil</label>
          <input id="profile-photo" name="photo" type="file" accept="image/jpeg" required class="mt-1.5 block w-full text-xs text-text-secondary file:mr-3 file:rounded-lg file:border-0 file:bg-brand-soft file:px-3 file:py-2 file:font-semibold file:text-brand" />
          <p class="mt-1 text-[11px] text-text-muted">JPEG, maksimal 5 MB.</p>
        </div>
        <button type="submit" disabled={loadingPhoto} class="rounded-xl bg-brand px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{loadingPhoto ? 'Mengunggah...' : 'Unggah foto'}</button>
      </form>
      {#if form?.successPhoto}<p class="mt-2 text-xs font-semibold text-emerald-700" role="status">Foto profil berhasil diperbarui.</p>{/if}
      {#if form?.errorPhoto}<p class="mt-2 text-xs font-semibold text-red-700" role="alert">{form.errorPhoto}</p>{/if}
    {/if}

    <div class="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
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
