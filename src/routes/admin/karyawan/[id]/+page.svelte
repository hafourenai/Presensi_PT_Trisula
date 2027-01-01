<script>
  import { enhance } from '$app/forms';
  import ProfileAvatar from '$lib/components/ProfileAvatar.svelte';
  import {
    ArrowLeft,
    KeyRound,
    UserCheck,
    UserX,
    Clock,
    XCircle,
    History,
    ShieldAlert,
    MapPin,
    Trash2,
    Smartphone,
    Laptop,
    ShieldCheck,
    Check
  } from '@lucide/svelte';

  let { data, form } = $props();

  let isResettingPassword = $state(false);
  let showDeleteConfirm = $state(false);
  let deleteInputConfirm = $state('');
  let isDeleting = $state(false);

  function formatTime(isoString) {
    if (!isoString) return '--:--';
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(isoString));
  }

  function formatDateIndo(dateStr) {
    const date = new Date(dateStr);
    return new Intl.DateTimeFormat('id-ID', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    }).format(date);
  }

  function formatDateTime(isoString) {
    if (!isoString) return '-';
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(isoString)) + ' WIB';
  }
</script>

<svelte:head>
  <title>Detail Karyawan — {data.employee.full_name}</title>
</svelte:head>

<div class="mx-auto max-w-4xl space-y-6">
  <div class="flex items-center gap-3">
    <a href="/admin/karyawan" class="rounded-xl border border-rule bg-white p-2 text-text-secondary hover:bg-paper">
      <ArrowLeft class="h-4 w-4" />
    </a>
    <div>
      <h1 class="text-xl font-bold tracking-tight text-text-primary sm:text-2xl">{data.employee.full_name}</h1>
      <p class="mt-0.5 text-xs text-text-secondary"><span data-nip>NIP: {data.employee.nip}</span> · Head Office</p>
    </div>
  </div>

  {#if form?.successReset}
    <div class="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800" role="status">
      Password direset menjadi <strong class="font-mono text-sm text-emerald-900">"password1234"</strong>. Pengguna wajib menggantinya saat login berikutnya.
    </div>
  {/if}

  {#if form?.successDevice}
    <div class="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">
      {form.successDevice}
    </div>
  {/if}

  {#if form?.successPosition}
    <div class="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800" role="status">Jabatan berhasil diperbarui.</div>
  {/if}

  {#if form?.errorPosition}
    <div class="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-800" role="alert">{form.errorPosition}</div>
  {/if}

  {#if form?.errorReset || form?.errorDelete || form?.errorDevice || form?.error}
    <div class="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-800">
      {form.errorReset || form.errorDelete || form.errorDevice || form.error}
    </div>
  {/if}

  <div class="grid grid-cols-1 gap-6 lg:grid-cols-3">
    <!-- Profil & Kontrol Akun -->
    <div class="space-y-6 lg:col-span-1">
      <div class="rounded-3xl border border-rule/80 bg-white p-6 shadow-xs">
        <div class="text-center">
          <ProfileAvatar id={data.employee.id} name={data.employee.full_name} photoPath={data.employee.photo_path} updatedAt={data.employee.updated_at} className="mx-auto h-20 w-20 rounded-2xl bg-brand-soft text-2xl font-bold text-brand" />
          <h3 class="mt-4 font-bold text-text-primary">{data.employee.full_name}</h3>
          <p class="text-xs text-text-secondary">{data.employee.position || 'Karyawan'}</p>
          <div class="mt-2 flex justify-center gap-2">
            <span class="rounded-full bg-surface-muted px-2.5 py-0.5 text-[10px] font-bold text-text-primary capitalize">{data.employee.role}</span>
            {#if data.employee.is_active}
              <span class="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">Aktif</span>
            {:else}
              <span class="rounded-full bg-red-50 px-2.5 py-0.5 text-[10px] font-bold text-red-700">Nonaktif</span>
            {/if}
          </div>
        </div>

        <div class="mt-6 space-y-3 border-t border-surface-muted pt-4 text-xs">
          <div>
            <span class="text-text-muted">Email:</span>
            <p class="font-semibold text-text-primary break-all">{data.employee.email}</p>
          </div>
          <div>
            <span class="text-text-muted">Telepon / WhatsApp:</span>
            <p class="font-semibold text-text-primary break-all">{data.employee.phone || '-'}</p>
          </div>
          <div>
            <span class="text-text-muted">Alamat:</span>
            <p class="font-semibold text-text-primary break-all">{data.employee.address || '-'}</p>
          </div>
          <div>
            <span class="text-text-muted">Terakhir Login:</span>
            <p class="font-semibold text-text-primary">{data.employee.last_login_at ? new Date(data.employee.last_login_at).toLocaleString('id-ID') : 'Belum pernah login'}</p>
          </div>
        </div>

        <!-- Aksi Aktifkan / Nonaktifkan -->
        <div class="mt-6 border-t border-surface-muted pt-4">
          <form method="POST" action="?/updateStatus">
            <input type="hidden" name="is_active" value={data.employee.is_active ? 'false' : 'true'} />
            <button
              type="submit"
              class="w-full flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold transition {data.employee.is_active ? 'bg-red-50 text-red-700 hover:bg-red-100' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'}"
            >
              {#if data.employee.is_active}
                <UserX class="h-4 w-4" />
                <span>Nonaktifkan Akun</span>
              {:else}
                <UserCheck class="h-4 w-4" />
                <span>Aktifkan Akun</span>
              {/if}
            </button>
          </form>
        </div>
      </div>

      <!-- Reset Password Card -->
      <div class="rounded-3xl border border-rule/80 bg-white p-6 shadow-xs">
        <h4 class="text-xs font-bold text-text-primary uppercase tracking-wider">Reset Password Akun</h4>
        <p class="mt-1 text-[11px] leading-relaxed text-text-secondary">
          Password akan direset menjadi <strong class="font-mono text-text-primary">"password1234"</strong>. Pengguna wajib membuat password baru saat login berikutnya.
        </p>
        {#if data.isAdministrator && data.employee.role !== 'administrator'}
          <form method="POST" action="?/resetPassword" use:enhance={() => {
            isResettingPassword = true;
            return async ({ update }) => { isResettingPassword = false; await update(); };
          }} class="mt-4">
            <button type="submit" disabled={isResettingPassword} onclick={(event) => {
              if (!confirm(`Reset password ${data.employee.full_name} menjadi "password1234"? Pengguna wajib menggantinya saat login berikutnya.`)) event.preventDefault();
            }} class="w-full rounded-xl bg-brand py-2.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-wait disabled:opacity-60">
              {isResettingPassword ? 'Mereset...' : 'Reset ke "password1234"'}
            </button>
          </form>
        {:else}
          <p class="mt-3 rounded-xl border border-surface-muted bg-paper/70 p-3 text-[11px] text-text-secondary">{data.employee.role === 'administrator' ? 'Password Administrator tidak dapat direset melalui halaman ini.' : 'Hanya Administrator yang dapat mereset password akun.'}</p>
        {/if}
      </div>

      <!-- Hapus Akun Permanen (Khusus Administrator) -->
      <div class="rounded-3xl border border-red-200/80 bg-red-50/30 p-6 shadow-xs">
        <h4 class="text-xs font-bold text-red-900 uppercase tracking-wider flex items-center gap-1.5">
          <Trash2 class="h-4 w-4 text-red-600" />
          <span>Hapus Akun Permanen</span>
        </h4>
        <p class="mt-1 text-[11px] text-red-700 leading-relaxed">
          Menghapus akun karyawan dari database dan Supabase Auth beserta seluruh data riwayat presensi terkait. Tindakan ini tidak dapat dibatalkan.
        </p>

        {#if !showDeleteConfirm}
          <button
            type="button"
            onclick={() => (showDeleteConfirm = true)}
            class="mt-4 w-full rounded-xl border border-red-200 bg-white py-2.5 text-xs font-semibold text-red-600 hover:bg-red-50"
          >
            Hapus Akun dari Database
          </button>
        {:else}
          <div class="mt-4 space-y-3 rounded-2xl bg-white p-4 border border-red-200">
            <p class="text-[11px] text-text-primary">
              Ketik <strong class="font-mono text-red-700">{data.employee.nip}</strong> untuk mengonfirmasi penghapusan:
            </p>
            <input
              type="text"
              bind:value={deleteInputConfirm}
              placeholder="Ketik NIP karyawan..."
              class="w-full rounded-xl border border-red-200 px-3 py-2 text-xs font-mono text-text-primary focus:border-red-500 focus:outline-none"
            />

            <div class="flex items-center gap-2">
              <button
                type="button"
                onclick={() => {
                  showDeleteConfirm = false;
                  deleteInputConfirm = '';
                }}
                class="flex-1 rounded-xl border border-rule py-2 text-xs font-semibold text-text-secondary hover:bg-paper"
              >
                Batal
              </button>
              <form method="POST" action="?/deleteAccount" class="flex-1" use:enhance={() => {
                isDeleting = true;
                return async ({ update }) => {
                  isDeleting = false;
                  await update();
                };
              }}>
                <button
                  type="submit"
                  disabled={deleteInputConfirm !== data.employee.nip || isDeleting}
                  class="w-full rounded-xl bg-red-600 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-40"
                >
                  {isDeleting ? 'Menghapus...' : 'Hapus Total'}
                </button>
              </form>
            </div>
          </div>
        {/if}
      </div>
    </div>

    <!-- Kolom Kanan: Pengaturan Lokasi & Riwayat Presensi -->
    <div class="space-y-6 lg:col-span-2">
      <div class="rounded-3xl border border-rule/80 bg-white p-6 shadow-xs">
        <h3 class="flex items-center gap-2 text-sm font-bold text-text-primary"><MapPin class="h-4 w-4 text-brand" />Lokasi Kerja</h3>
        <p class="mt-2 text-xs text-text-secondary">Head Office · titik koordinat dan radius mengikuti Pengaturan kantor.</p>
        {#if data.employee.role === 'karyawan'}
          <form method="POST" action="?/updatePosition" class="mt-5 border-t border-surface-muted pt-4">
            <label for="employee-position" class="block text-xs font-semibold text-text-primary">Jabatan</label>
            <div class="mt-2 flex gap-2">
              <input id="employee-position" name="position" type="text" maxlength="100" value={data.employee.position || ''} placeholder="Contoh: Staf Administrasi" class="min-w-0 flex-1 rounded-xl border border-rule px-3 py-2 text-xs text-text-primary" />
              <button type="submit" class="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white">Simpan</button>
            </div>
          </form>
        {/if}
      </div>

      <!-- Daftar Perangkat Terdaftar (Anti-Joki) -->
      <div class="rounded-3xl border border-rule/80 bg-white p-6 shadow-xs">
        <div class="flex items-center justify-between border-b border-surface-muted pb-4">
          <div>
            <h3 class="text-sm font-bold text-text-primary flex items-center gap-1.5">
              <Smartphone class="h-4 w-4 text-emerald-600" />
              <span>Daftar Perangkat Terdaftar (Anti-Joki)</span>
            </h3>
            <p class="text-xs text-text-secondary">
              Sistem mencatat identitas unik setiap perangkat yang mengakses akun karyawan ini
            </p>
          </div>
          {#if data.devices && data.devices.length > 0}
            <form method="POST" action="?/resetAllDevices">
              <button
                type="submit"
                onclick={(e) => {
                  if (!confirm('Yakin ingin mereset semua perangkat terdaftar karyawan ini? Karyawan akan diminta mengonfirmasi pendaftaran Perangkat Utama saat login berikutnya.')) {
                    e.preventDefault();
                  }
                }}
                class="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 transition"
              >
                Reset Semua Perangkat
              </button>
            </form>
          {/if}
        </div>

        {#if !data.devices || data.devices.length === 0}
          <div class="py-8 text-center text-xs text-text-muted">
            <Smartphone class="mx-auto h-8 w-8 text-border-strong" />
            <p class="mt-2 font-medium text-text-secondary">Belum ada perangkat yang terdaftar di database.</p>
            <p class="mt-1 text-[11px] text-text-muted">
              Karyawan akan diminta mengonfirmasi pendaftaran <strong>Perangkat Utama</strong> saat aktivasi akun atau login berikutnya.
            </p>
          </div>
        {:else}
          <div class="mt-4 divide-y divide-surface-muted text-xs">
            {#each data.devices as dev}
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5">
                <div class="min-w-0 flex-1 space-y-1">
                  <div class="flex items-center gap-2">
                    <p class="font-bold text-text-primary truncate">{dev.device_name || 'Perangkat'}</p>
                    {#if dev.is_trusted}
                      <span class="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        <Check class="h-3 w-3" />
                        Perangkat Utama
                      </span>
                    {:else}
                      <span class="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                        <ShieldAlert class="h-3 w-3" />
                        Perangkat Berbeda / Asing
                      </span>
                    {/if}
                  </div>
                  <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-text-secondary">
                    <span>Sistem: <strong class="text-text-primary">{dev.browser || '-'} / {dev.os || '-'}</strong></span>
                    <span>IP: <strong class="text-text-primary">{dev.ip_address || '-'}</strong></span>
                    <span>Aktif: <strong class="text-text-primary">{formatDateTime(dev.last_used_at)}</strong></span>
                  </div>
                  <p class="text-[10px] text-text-muted font-mono truncate">ID: {dev.device_id}</p>
                </div>

                <div class="flex items-center gap-2 shrink-0">
                  {#if !dev.is_trusted}
                    <form method="POST" action="?/setPrimaryDevice">
                      <input type="hidden" name="deviceDbId" value={dev.id} />
                      <button
                        type="submit"
                        class="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 transition"
                      >
                        Jadikan Utama
                      </button>
                    </form>
                  {/if}
                  <form method="POST" action="?/deleteDevice">
                    <input type="hidden" name="deviceDbId" value={dev.id} />
                    <button
                      type="submit"
                      class="rounded-lg border border-rule bg-white p-1.5 text-text-secondary hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition"
                      title="Hapus perangkat ini"
                    >
                      <Trash2 class="h-3.5 w-3.5" />
                    </button>
                  </form>
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </div>

      <!-- Riwayat Presensi Karyawan -->
      <div class="rounded-3xl border border-rule/80 bg-white p-6 shadow-xs">
        <div class="flex items-center justify-between border-b border-surface-muted pb-4">
          <div>
            <h3 class="text-sm font-bold text-text-primary">Riwayat Presensi Terbaru</h3>
            <p class="text-xs text-text-secondary">10 aktivitas presensi terakhir karyawan ini</p>
          </div>
        </div>

        {#if data.recentAttendances.length === 0}
          <div class="py-12 text-center text-xs text-text-muted">
            <History class="mx-auto h-8 w-8 text-border-strong" />
            <p class="mt-2">Belum ada catatan presensi untuk karyawan ini.</p>
          </div>
        {:else}
          <div class="mt-4 divide-y divide-surface-muted text-xs">
            {#each data.recentAttendances as item}
              <div class="flex items-center justify-between gap-3 py-3">
                <div class="min-w-0 flex-1">
                  <p class="font-bold text-text-primary truncate">{formatDateIndo(item.work_date)}</p>
                  <div class="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-text-secondary">
                    <span class="whitespace-nowrap">Masuk: <strong class="text-text-primary">{formatTime(item.check_in_at)}</strong></span>
                    <span class="whitespace-nowrap">Pulang: <strong class="text-text-primary">{formatTime(item.check_out_at)}</strong></span>
                  </div>
                </div>

                <div class="text-right shrink-0">
                  {#if item.status === 'tepat_waktu'}
                    <span class="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 whitespace-nowrap">Tepat Waktu</span>
                  {:else if item.status === 'terlambat'}
                    <span class="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 whitespace-nowrap">Terlambat {item.late_minutes}m</span>
                  {:else}
                    <span class="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700 whitespace-nowrap">Tidak Hadir</span>
                  {/if}
                  {#if item.check_in_distance_m !== null}
                    <p class="text-[10px] text-text-muted mt-1 whitespace-nowrap">{item.check_in_distance_m}m dari kantor</p>
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  </div>
</div>
