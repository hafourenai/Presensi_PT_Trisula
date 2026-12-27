<script>
  import { enhance } from '$app/forms';
  import { ShieldCheck, UserCheck, UserX, Shield, CheckCircle2, AlertCircle, Trash2, MapPin, Smartphone, ShieldAlert } from '@lucide/svelte';

  let { data, form } = $props();

  let targetDeleteAccount = $state(null);
  let deleteNipInput = $state('');
  let isDeleting = $state(false);
  let isPasswordAction = $state(false);

  function formatWib(value) {
    if (!value) return '-';
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: false
    }).format(new Date(value)) + ' WIB';
  }
</script>

<svelte:head>
  <title>Monitoring Semua Akun — Super Admin</title>
</svelte:head>

<div class="space-y-6">
  <div>
    <h1 class="text-xl font-bold tracking-tight text-text-primary sm:text-2xl">Monitoring Semua Akun</h1>
    <p class="mt-1 text-xs text-text-secondary">
      Kontrol otoritas, manajemen role (Administrator, Pemilik, Admin HR, Karyawan), lokasi penempatan, dan penghapusan akun dari database
    </p>
  </div>

  {#if form?.successPasswordAction}
    <div class="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800" role="status">{form.successPasswordAction}</div>
  {/if}

  {#if form?.successRole}
    <div class="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">
      Role akun berhasil diperbarui.
    </div>
  {/if}

  {#if form?.successDelete}
    <div class="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">
      Akun <strong>{form.deletedName}</strong> dan seluruh riwayat presensinya telah berhasil dihapus permanen dari database.
    </div>
  {/if}

  {#if form?.successResetDevice}
    <div class="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">
      Perangkat akun berhasil direset. Perangkat berikutnya yang digunakan akun akan otomatis menjadi Perangkat Utama.
    </div>
  {/if}

  {#if form?.error}
    <div class="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-800">
      {form.error}
    </div>
  {/if}

  {#if data.isAdministrator}
    <section class="rounded-3xl border border-rule/80 bg-white p-4 shadow-xs sm:p-6" aria-labelledby="password-requests-title">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-surface-muted pb-4">
        <div>
          <h2 id="password-requests-title" class="text-sm font-bold text-text-primary">Permintaan Reset / Ganti Password</h2>
          <p class="mt-1 text-xs text-text-secondary">Tinjau permintaan pengguna sebelum mereset ke password default.</p>
        </div>
        <span class="rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand-hover">{data.pendingPasswordRequests.length} menunggu</span>
      </div>

      {#if data.pendingPasswordRequests.length === 0}
        <div class="py-8 text-center text-xs text-text-secondary">Tidak ada permintaan password yang menunggu keputusan.</div>
      {:else}
        <div class="divide-y divide-surface-muted">
          {#each data.pendingPasswordRequests as item (item.id)}
            {@const target = data.accounts.find((account) => account.id === item.user_id)}
            <article class="grid gap-4 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.8fr)]">
              <div class="min-w-0 space-y-2 text-xs">
                <div class="flex flex-wrap items-center gap-2">
                  <strong class="text-sm text-text-primary">{target?.full_name || 'Akun tidak ditemukan'}</strong>
                  <span class="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-bold text-text-primary">{target?.role || 'unknown'}</span>
                  <span class="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-brand-hover">{item.request_type === 'forgot' ? 'Lupa Password' : 'Ganti Password'}</span>
                </div>
                <p class="text-text-secondary">NIP: <strong class="text-text-primary">{item.nip}</strong> · Diajukan {formatWib(item.created_at)}</p>
                {#if item.reason}<p class="break-words text-text-secondary"><strong class="text-text-primary">Alasan:</strong> {item.reason}</p>{/if}
                <p class="break-all text-text-secondary">Perangkat: <strong class="text-text-primary">{item.requested_device_name || 'Perangkat Utama'}</strong>{item.request_ip ? ` · IP: ${item.request_ip}` : ''}</p>
              </div>
              <div class="min-w-0">
                <form method="POST" action="?/approvePasswordRequest" use:enhance={() => {
                  isPasswordAction = true;
                  return async ({ update }) => { isPasswordAction = false; await update(); };
                }} class="space-y-2">
                  <input type="hidden" name="request_id" value={item.id} />
                  <label class="sr-only" for={`approve-note-${item.id}`}>Catatan administrator untuk {item.nip}</label>
                  <input id={`approve-note-${item.id}`} name="admin_note" maxlength="500" placeholder="Catatan singkat (opsional)" class="w-full rounded-xl border border-rule bg-paper/50 px-3 py-2 text-xs text-text-primary focus:border-brand focus:bg-white focus:outline-none" />
                  <div class="flex flex-wrap gap-2">
                    <button type="submit" disabled={isPasswordAction} onclick={(event) => {
                      if (!confirm(`Terima permintaan ${item.nip} dan reset password menjadi "password1234"? Pengguna wajib menggantinya saat login berikutnya.`)) event.preventDefault();
                    }} class="rounded-xl bg-brand px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-60">{isPasswordAction ? 'Memproses...' : 'Terima & Reset'}</button>
                    <button type="submit" formaction="?/rejectPasswordRequest" disabled={isPasswordAction} onclick={(event) => {
                      if (!confirm(`Tolak permintaan password dari ${item.nip}?`)) event.preventDefault();
                    }} class="rounded-xl border border-rule bg-white px-3.5 py-2 text-xs font-semibold text-text-secondary hover:bg-paper disabled:opacity-60">Tolak</button>
                  </div>
                </form>
              </div>
            </article>
          {/each}
        </div>
      {/if}

      <details class="mt-3 border-t border-surface-muted pt-3">
        <summary class="cursor-pointer text-xs font-semibold text-text-secondary">Riwayat terbaru ({data.recentPasswordRequests.length})</summary>
        {#if data.recentPasswordRequests.length === 0}
          <p class="py-4 text-xs text-text-muted">Belum ada permintaan yang diproses.</p>
        {:else}
          <div class="mt-2 divide-y divide-surface-muted">
            {#each data.recentPasswordRequests as item (item.id)}
              {@const target = data.accounts.find((account) => account.id === item.user_id)}
              <div class="flex flex-wrap items-start justify-between gap-2 py-3 text-xs">
                <div class="min-w-0">
                  <p class="font-semibold text-text-primary">{target?.full_name || item.nip} · {item.nip}</p>
                  <p class="mt-0.5 text-text-secondary">{item.status === 'approved' ? 'Disetujui' : 'Ditolak'}{item.admin_note ? ` · ${item.admin_note}` : ''}</p>
                </div>
                <time class="shrink-0 text-[11px] text-text-muted">{formatWib(item.reviewed_at || item.created_at)}</time>
              </div>
            {/each}
          </div>
        {/if}
      </details>
    </section>
  {/if}

  <div class="rounded-3xl border border-rule/80 bg-white p-4 shadow-xs sm:p-6">
    <div class="overflow-x-auto rounded-xl border border-border-subtle">
      <table class="w-full min-w-[760px] text-left text-xs">
        <thead class="border-b border-surface-muted text-text-muted">
          <tr>
            <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Identitas Pengguna</th>
            <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Lokasi Kerja</th>
            <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Perangkat Anti-Joki</th>
            <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Status Login</th>
            <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Role Akses</th>
            <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Status Akun</th>
            <th class="whitespace-nowrap px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider">Manajemen Akun</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-surface-muted text-text-primary">
          {#each data.accounts as acc}
            {@const userDevs = (data.devices || []).filter((d) => d.user_id === acc.id)}
            {@const hasUntrusted = userDevs.some((d) => !d.is_trusted)}
            <tr class="transition-colors hover:bg-paper/70">
              <td class="align-middle px-4 py-3.5 max-w-[200px] sm:max-w-[280px]">
                <p class="font-bold text-text-primary truncate">{acc.full_name}</p>
                <p class="text-[11px] text-text-muted truncate">{acc.nip} · {acc.email}</p>
              </td>
              <td class="align-middle px-4 py-3.5 max-w-[140px] truncate">
                {#if acc.work_lat && acc.work_lng}
                  <span class="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    <MapPin class="h-3 w-3" />
                    <span>{acc.work_location_name || 'Khusus'}</span>
                  </span>
                {:else}
                  <span class="text-text-muted text-[11px]">Kantor Pusat</span>
                {/if}
              </td>
              <td class="align-middle px-4 py-3.5 whitespace-nowrap">
                {#if userDevs.length === 0}
                  <span class="text-text-muted text-[11px]">Belum Ada</span>
                {:else}
                  <div class="flex items-center gap-1.5">
                    {#if hasUntrusted}
                      <span class="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                        <ShieldAlert class="h-3 w-3" />
                        <span>{userDevs.length} Device (Ada Asing)</span>
                      </span>
                    {:else}
                      <span class="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        <Smartphone class="h-3 w-3" />
                        <span>{userDevs.length} Utama</span>
                      </span>
                    {/if}
                    <form method="POST" action="?/resetDevices" use:enhance class="inline-block">
                      <input type="hidden" name="targetId" value={acc.id} />
                      <button
                        type="submit"
                        onclick={(e) => {
                          if (!confirm(`Reset seluruh perangkat untuk ${acc.full_name}?`)) {
                            e.preventDefault();
                          }
                        }}
                        class="rounded border border-rule bg-white px-1.5 py-0.5 text-[10px] font-semibold text-text-secondary hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition"
                        title="Reset perangkat terdaftar"
                      >
                        Reset
                      </button>
                    </form>
                  </div>
                {/if}
              </td>
              <td class="align-middle px-4 py-3.5 whitespace-nowrap">
                <p class="text-[11px] text-text-secondary">
                  {acc.last_login_at ? new Date(acc.last_login_at).toLocaleString('id-ID') : 'Belum pernah'}
                </p>
                {#if acc.must_change_password}
                  <span class="inline-block rounded-md bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-700">Wajib Ganti Sandi</span>
                {/if}
              </td>
              <td class="align-middle px-4 py-3.5 whitespace-nowrap">
                <span class="rounded-full bg-surface-muted px-2.5 py-0.5 text-[10px] font-bold text-text-primary capitalize">
                  {acc.role}
                </span>
              </td>
              <td class="align-middle px-4 py-3.5 whitespace-nowrap">
                {#if acc.is_active}
                  <span class="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                    <UserCheck class="h-3.5 w-3.5" />
                    <span>Aktif</span>
                  </span>
                {:else}
                  <span class="inline-flex items-center gap-1 text-[11px] font-semibold text-red-500">
                    <UserX class="h-3.5 w-3.5" />
                    <span>Nonaktif</span>
                  </span>
                {/if}
              </td>
              <td class="align-middle px-4 py-3.5 text-right whitespace-nowrap">
                <div class="inline-flex items-center gap-2">
                  {#if acc.role === 'administrator'}
                    <span class="text-[11px] font-medium text-text-secondary">Dikelola melalui CLI rotasi</span>
                  {:else}
                    <form method="POST" action="?/updateRole" use:enhance class="inline-flex items-center gap-1.5">
                      <input type="hidden" name="targetId" value={acc.id} />
                      <select
                        name="newRole"
                        class="rounded-lg border border-rule bg-white px-2 py-1 text-[11px] text-text-primary"
                      >
                        <option value="karyawan" selected={acc.role === 'karyawan'}>Karyawan</option>
                        <option value="admin_hr" selected={acc.role === 'admin_hr'}>Admin HR</option>
                      </select>
                      <button
                        type="submit"
                        class="rounded-lg bg-brand px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-hover"
                      >
                        Simpan
                      </button>
                    </form>

                    <form method="POST" action="?/forceResetPassword" use:enhance={() => {
                      isPasswordAction = true;
                      return async ({ update }) => { isPasswordAction = false; await update(); };
                    }} class="inline-flex">
                      <input type="hidden" name="user_id" value={acc.id} />
                      <button type="submit" disabled={isPasswordAction} onclick={(event) => {
                        if (!confirm(`Reset password ${acc.full_name} menjadi "password1234"? must_change_password akan diaktifkan dan pengguna wajib mengganti password saat login berikutnya.`)) event.preventDefault();
                      }} class="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60">Reset Password</button>
                    </form>

                    <button
                      type="button"
                      onclick={() => {
                        targetDeleteAccount = acc;
                        deleteNipInput = '';
                      }}
                      title="Hapus Akun Permanen"
                      class="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 class="h-3.5 w-3.5" />
                    </button>
                  {/if}
                </div>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </div>

  <!-- Modal Konfirmasi Hapus Akun -->
  {#if targetDeleteAccount}
    <div class="fixed inset-0 z-50 flex items-center justify-center bg-text-primary/40 p-4 backdrop-blur-xs">
      <div class="w-full max-w-md rounded-3xl border border-red-200 bg-white p-6 shadow-2xl space-y-4">
        <div class="flex items-center gap-2 text-red-600 font-bold text-sm">
          <Trash2 class="h-5 w-5 shrink-0" />
          <span>Hapus Akun dari Database</span>
        </div>

        <p class="text-xs text-text-secondary leading-relaxed">
          Anda akan menghapus akun <strong class="text-text-primary">{targetDeleteAccount.full_name}</strong> (<span class="font-mono">{targetDeleteAccount.nip}</span>) beserta seluruh riwayat presensi & file terkait. Tindakan ini <strong>tidak dapat dibatalkan</strong>.
        </p>

        <div class="space-y-2 rounded-2xl bg-red-50 p-3.5 text-xs text-red-900">
          <p>Ketik NIP <strong class="font-mono text-red-700">{targetDeleteAccount.nip}</strong> untuk konfirmasi:</p>
          <input
            type="text"
            bind:value={deleteNipInput}
            placeholder="Ketik NIP di sini..."
            class="w-full rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-mono text-text-primary focus:border-red-500 focus:outline-none"
          />
        </div>

        <div class="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onclick={() => {
              targetDeleteAccount = null;
              deleteNipInput = '';
            }}
            class="rounded-xl border border-rule px-4 py-2 text-xs font-semibold text-text-secondary hover:bg-paper"
          >
            Batal
          </button>

          <form
            method="POST"
            action="?/deleteAccount"
            use:enhance={() => {
              isDeleting = true;
              return async ({ update }) => {
                isDeleting = false;
                targetDeleteAccount = null;
                await update();
              };
            }}
          >
            <input type="hidden" name="targetId" value={targetDeleteAccount.id} />
            <button
              type="submit"
              disabled={deleteNipInput !== targetDeleteAccount.nip || isDeleting}
              class="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-40"
            >
              {isDeleting ? 'Menghapus...' : 'Hapus Total'}
            </button>
          </form>
        </div>
      </div>
    </div>
  {/if}
</div>
