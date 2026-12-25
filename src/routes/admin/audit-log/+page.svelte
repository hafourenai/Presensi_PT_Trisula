<script>
  import { FileText, ShieldAlert, Clock, User } from '@lucide/svelte';

  let { data } = $props();
</script>

<svelte:head>
  <title>Audit Log Sistem — Super Admin</title>
</svelte:head>

<div class="space-y-6">
  <div>
    <h1 class="text-xl font-bold tracking-tight text-text-primary sm:text-2xl">Audit Log Sistem</h1>
    <p class="mt-1 text-xs text-text-secondary">
      Rekaman jejak aktivitas penting seluruh pengguna (login, logout, mutasi akun, presensi, ekspor data)
    </p>
  </div>

  <div class="rounded-3xl border border-rule/80 bg-white p-4 shadow-xs sm:p-6">
    <div class="overflow-x-auto rounded-xl border border-border-subtle">
      <table class="w-full min-w-[760px] text-left text-xs">
        <thead class="border-b border-surface-muted text-text-muted">
          <tr>
            <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Waktu (WIB)</th>
            <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Pelaku (Aktor)</th>
            <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Aksi</th>
            <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Target</th>
            <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Detail</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-surface-muted text-text-primary">
          {#each data.logs as log}
            <tr class="transition-colors hover:bg-paper/70">
              <td class="align-middle px-4 py-3 font-mono text-[11px] text-text-secondary whitespace-nowrap">
                {new Date(log.created_at).toLocaleString('id-ID')}
              </td>
              <td class="align-middle px-4 py-3 max-w-[140px] sm:max-w-[200px]">
                <p class="font-bold text-text-primary truncate">{log.actor?.full_name || 'Sistem / Anonim'}</p>
                {#if log.actor}
                  <p class="text-[10px] text-text-muted truncate">{log.actor?.nip} ({log.actor?.role})</p>
                {/if}
              </td>
              <td class="align-middle px-4 py-3 font-mono text-emerald-700 font-semibold whitespace-nowrap">{log.action}</td>
              <td class="align-middle px-4 py-3 text-[11px] text-text-secondary whitespace-nowrap">{log.target_type || '-'}</td>
              <td
                class="align-middle px-4 py-3 font-mono text-[10px] text-text-secondary max-w-[160px] sm:max-w-xs truncate"
                title={log.detail ? JSON.stringify(log.detail) : '-'}
              >
                {log.detail ? JSON.stringify(log.detail) : '-'}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </div>
</div>
