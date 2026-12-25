<script>
  import {
    Users,
    UserPlus,
    Upload,
    Search,
    Filter,
    ChevronLeft,
    ChevronRight,
    Eye,
    Shield,
    CheckCircle2,
    XCircle
  } from '@lucide/svelte';

  let { data } = $props();
</script>

<svelte:head>
  <title>Kelola Karyawan — Admin Portal</title>
</svelte:head>

<div class="space-y-6">
  <!-- Header -->
  <div class="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
    <div>
      <h1 class="text-xl font-bold tracking-tight text-text-primary sm:text-2xl">Daftar Karyawan</h1>
      <p class="mt-1 text-xs text-text-secondary">Kelola data kepegawaian dan akun presensi ({data.total} Karyawan)</p>
    </div>

    <div class="flex flex-wrap items-center gap-2.5">
      <a
        href="/admin/karyawan/impor"
        class="inline-flex items-center gap-1.5 rounded-xl border border-rule bg-white px-3.5 py-2.5 text-xs font-semibold text-text-primary shadow-xs hover:bg-paper transition"
      >
        <Upload class="h-4 w-4" />
        <span>Impor Massal</span>
      </a>

      <a
        href="/admin/karyawan/baru"
        class="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-brand-hover transition"
      >
        <UserPlus class="h-4 w-4" />
        <span>Tambah Karyawan</span>
      </a>
    </div>
  </div>

  <!-- Search & Filter Bar -->
  <div class="rounded-3xl border border-rule/90 bg-white p-4 shadow-xs">
    <form method="GET" class="grid grid-cols-1 gap-3 sm:grid-cols-4">
      <div class="relative sm:col-span-2">
        <Search class="absolute inset-y-0 left-3.5 my-auto h-4 w-4 text-text-muted" />
        <input
          type="text"
          name="q"
          value={data.filters.search}
          placeholder="Cari nama, NIP, atau email..."
          class="w-full rounded-xl border border-rule bg-paper/50 py-2.5 pl-10 pr-4 text-xs text-text-primary placeholder:text-text-muted hover:border-border-strong focus:border-brand focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand/10 transition"
        />
      </div>

      <div>
        <select
          name="dept"
          class="w-full rounded-xl border border-rule bg-paper/50 px-3 py-2.5 text-xs text-text-primary hover:border-border-strong focus:border-brand focus:bg-white focus:outline-none transition"
        >
          <option value="">Semua Departemen</option>
          {#each data.departments as d}
            <option value={d.id} selected={data.filters.dept === d.id}>{d.name}</option>
          {/each}
        </select>
      </div>

      <div>
        <select
          name="status"
          class="w-full rounded-xl border border-rule bg-paper/50 px-3 py-2.5 text-xs text-text-primary hover:border-border-strong focus:border-brand focus:bg-white focus:outline-none transition"
        >
          <option value="">Semua Status</option>
          <option value="active" selected={data.filters.status === 'active'}>Aktif</option>
          <option value="inactive" selected={data.filters.status === 'inactive'}>Nonaktif</option>
        </select>
      </div>
    </form>
  </div>

  <!-- Table Card -->
  <div class="rounded-3xl border border-rule/90 bg-white p-4 shadow-xs sm:p-6">
    <div class="overflow-x-auto rounded-xl border border-border-subtle">
      <table class="w-full min-w-[760px] text-left text-xs">
        <thead class="border-b border-surface-muted text-text-muted">
          <tr>
            <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Karyawan</th>
            <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Departemen</th>
            <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Lokasi Kerja</th>
            <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Role</th>
            <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Status</th>
            <th class="whitespace-nowrap px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider">Aksi</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-surface-muted text-text-primary">
          {#each data.employees as emp}
            <tr class="transition-colors hover:bg-paper/70">
              <td class="align-middle px-4 py-3.5 max-w-[200px] sm:max-w-[280px]">
                <div class="flex items-center gap-3 min-w-0">
                  <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft font-bold text-xs text-brand-hover border border-brand-soft">
                    {emp.full_name?.slice(0, 2) || 'KY'}
                  </div>
                  <div class="min-w-0 flex-1">
                    <p class="font-bold text-text-primary truncate">{emp.full_name}</p>
                    <p class="text-[11px] text-text-secondary truncate">{emp.nip} · {emp.email}</p>
                  </div>
                </div>
              </td>
              <td class="align-middle px-4 py-3.5 font-medium max-w-[140px] truncate">{emp.department?.name || '-'}</td>
              <td class="align-middle px-4 py-3.5 max-w-[150px] truncate">
                {#if emp.work_lat && emp.work_lng}
                  <span class="inline-flex items-center gap-1 rounded-md bg-brand-soft border border-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand-hover">
                    <span>{emp.work_location_name || 'Lokasi Khusus'}</span>
                  </span>
                {:else}
                  <span class="text-text-secondary text-[11px]">Kantor Pusat</span>
                {/if}
              </td>
              <td class="align-middle px-4 py-3.5">
                <span class="rounded-full bg-surface-muted px-2.5 py-0.5 text-[10px] font-bold text-text-primary capitalize">
                  {emp.role}
                </span>
              </td>
              <td class="align-middle px-4 py-3.5">
                {#if emp.is_active}
                  <span class="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                    <CheckCircle2 class="h-3.5 w-3.5 text-emerald-700" />
                    <span>Aktif</span>
                  </span>
                {:else}
                  <span class="inline-flex items-center gap-1 text-[11px] font-semibold text-text-secondary bg-surface-muted px-2 py-0.5 rounded-full">
                    <XCircle class="h-3.5 w-3.5 text-text-muted" />
                    <span>Nonaktif</span>
                  </span>
                {/if}
              </td>
              <td class="align-middle px-4 py-3.5 text-right">
                <a
                  href="/admin/karyawan/{emp.id}"
                  class="inline-flex items-center gap-1 rounded-lg border border-rule bg-white px-2.5 py-1 text-[11px] font-semibold text-text-primary hover:bg-paper"
                >
                  <Eye class="h-3.5 w-3.5" />
                  <span>Detail</span>
                </a>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

    <!-- Pagination -->
    {#if data.totalPages > 1}
      <div class="mt-6 flex items-center justify-between border-t border-surface-muted pt-4 text-xs text-text-secondary">
        <p>Halaman {data.page} dari {data.totalPages}</p>
        <div class="flex items-center gap-1">
          <a
            href="?page={Math.max(1, data.page - 1)}"
            class="rounded-lg border border-rule p-1.5 hover:bg-paper {data.page === 1 ? 'pointer-events-none opacity-40' : ''}"
          >
            <ChevronLeft class="h-4 w-4" />
          </a>
          <a
            href="?page={Math.min(data.totalPages, data.page + 1)}"
            class="rounded-lg border border-rule p-1.5 hover:bg-paper {data.page === data.totalPages ? 'pointer-events-none opacity-40' : ''}"
          >
            <ChevronRight class="h-4 w-4" />
          </a>
        </div>
      </div>
    {/if}
  </div>
</div>
