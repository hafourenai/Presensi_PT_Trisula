<script>
  import { ArrowUpRight, Search, Users, Clock, UserCheck, Calendar, MapPin, ShieldAlert, ChevronLeft, ChevronRight, Bell, Info } from '@lucide/svelte';

  let { data } = $props();
  let query = $state('');
  let status = $state('all');
  let sort = $state('latest');
  let page = $state(0);
  const pageSize = 5;
  const time = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' });
  const date = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'long' });
  const number = new Intl.NumberFormat('id-ID');
  const metrics = $derived([
    { label: 'Karyawan aktif', value: data.totalActiveEmployees, note: 'Terdaftar dalam sistem', icon: Users },
    { label: 'Sudah hadir', value: data.summary.totalHadir, note: `${data.summary.hadirTepatWaktu} tepat waktu`, icon: UserCheck },
    { label: 'Terlambat', value: data.summary.terlambat, note: 'Memerlukan perhatian', icon: Clock },
    { label: 'Belum presensi', value: data.summary.belumPresensi, note: 'Menunggu check-in', icon: Calendar }
  ]);
  const distribution = $derived([
    { label: 'Tepat waktu', value: data.summary.hadirTepatWaktu, color: 'var(--status-ontime)' },
    { label: 'Terlambat', value: data.summary.terlambat, color: 'var(--status-late)' },
    { label: 'Belum presensi', value: data.summary.belumPresensi, color: 'var(--status-pending)' },
    { label: 'Tidak hadir', value: data.summary.tidakHadir, color: 'var(--status-absent)' }
  ]);
  const distributionTotal = $derived(distribution.reduce((sum, item) => sum + item.value, 0));
  const rows = $derived.by(() => {
    const term = query.trim().toLocaleLowerCase('id-ID');
    return data.recentAttendances.filter((item) => {
      const text = `${item.profile?.full_name || ''} ${item.profile?.nip || ''} ${item.profile?.department?.name || ''}`.toLocaleLowerCase('id-ID');
      return (!term || text.includes(term)) && (status === 'all' || item.status === status);
    }).toSorted((a, b) => sort === 'name'
      ? (a.profile?.full_name || '').localeCompare(b.profile?.full_name || '', 'id-ID')
      : new Date(b.check_in_at).getTime() - new Date(a.check_in_at).getTime());
  });
  const pages = $derived(Math.max(1, Math.ceil(rows.length / pageSize)));
  const currentPage = $derived(Math.min(page, pages - 1));
  const visible = $derived(rows.slice(currentPage * pageSize, (currentPage + 1) * pageSize));
  function resetPage() { page = 0; }
  function initials(name = '') { return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase() || 'KY'; }
  function cleanNotificationTitle(title = '') { return title.replace(/^\[(?:Peringatan|Info)\]\s*/i, ''); }
  function isWarningNotification(title = '') { return title.toLocaleLowerCase('id-ID').includes('tidak dikenal'); }
</script>

<svelte:head><title>Dashboard Kehadiran — Presensi Karyawan</title></svelte:head>

<div class="attendance-dashboard">
  <header class="dashboard-heading">
    <div>
      <p class="eyebrow">Ringkasan operasional</p>
      <h1>Dashboard kehadiran</h1>
      <p class="subtitle">{date.format(new Date(`${data.today}T12:00:00+07:00`))} · Waktu Indonesia Barat</p>
    </div>
    <a class="action" href="/admin/laporan">Buka laporan <ArrowUpRight size={16} /></a>
  </header>

  <section class="metrics" aria-label="Ringkasan kehadiran hari ini">
    {#each metrics as metric}
      <article class="panel metric">
        <div class="metric-label"><h2>{metric.label}</h2><metric.icon size={16} strokeWidth={1.6} /></div>
        <p class="metric-value">{number.format(metric.value)}</p>
        <p class="muted">{metric.note}</p>
      </article>
    {/each}
  </section>

  <div class="content-grid">
    <section class="panel activity" aria-labelledby="activity-title">
      <div class="section-heading activity-heading">
        <div><h2 id="activity-title">Aktivitas presensi terbaru</h2><p class="muted">Pencarian dan filter pada 10 check-in terbaru hari ini.</p></div>
        <a class="text-link" href="/admin/laporan">Lihat semua <ArrowUpRight size={14} /></a>
      </div>
      <div class="table-toolbar">
        <label class="search"><Search size={16} /><span class="sr-only">Cari nama, NIP, atau departemen</span><input type="search" bind:value={query} oninput={resetPage} placeholder="Cari nama, NIP, departemen…" /></label>
        <div class="filters">
          <label><span class="sr-only">Filter status</span><select bind:value={status} onchange={resetPage}><option value="all">Semua status</option><option value="tepat_waktu">Tepat waktu</option><option value="terlambat">Terlambat</option></select></label>
          <label><span class="sr-only">Urutan presensi</span><select bind:value={sort} onchange={resetPage}><option value="latest">Terbaru</option><option value="name">Nama A–Z</option></select></label>
        </div>
      </div>
      <div class="table-scroll">
        <table>
          <caption class="sr-only">Sepuluh check-in terbaru, dengan filter lokal dan lima baris per halaman</caption>
          <thead><tr><th scope="col">Karyawan</th><th scope="col">Departemen</th><th scope="col">Status</th><th scope="col" aria-sort={sort === 'latest' ? 'descending' : 'none'}>Masuk (WIB)</th><th scope="col">Catatan</th></tr></thead>
          <tbody>
            {#each visible as item (item.id)}
              <tr>
                <td><div class="employee"><span class="avatar">{initials(item.profile?.full_name)}</span><div class="person"><strong>{item.profile?.full_name || 'Tanpa nama'}</strong><span>{item.profile?.nip || '—'}</span></div></div></td>
                <td>{item.profile?.department?.name || '—'}</td>
                <td><span class:late={item.status === 'terlambat'} class="status">{item.status === 'tepat_waktu' ? 'Tepat waktu' : item.status === 'terlambat' ? `Terlambat ${item.late_minutes || 0}m` : 'Tidak hadir'}</span></td>
                <td class="numeric">{item.check_in_at ? time.format(new Date(item.check_in_at)) : '—'}</td>
                <td><div class="flags">{#if item.is_unrecognized_device}<span>Perangkat asing</span>{/if}{#if item.is_suspicious_location}<span>Lokasi mencurigakan</span>{/if}{#if !item.is_unrecognized_device && !item.is_suspicious_location}<span class="muted">—</span>{/if}</div></td>
              </tr>
            {:else}
              <tr class="empty-row"><td colspan="5"><div class="empty"><span class="empty-icon"><Search size={21} /></span><p>{query || status !== 'all' ? 'Tidak ada presensi yang sesuai filter.' : 'Belum ada check-in hari ini.'}</p><small>{query || status !== 'all' ? 'Coba ubah kata kunci atau filter status.' : 'Data check-in karyawan akan tampil di sini.'}</small>{#if query || status !== 'all'}<button class="text-link" onclick={() => { query = ''; status = 'all'; page = 0; }}>Hapus filter</button>{/if}</div></td></tr>
            {/each}
          </tbody>
        </table>
      </div>
      <footer class="pagination">
        <span aria-live="polite">{rows.length ? `${currentPage * pageSize + 1}–${Math.min(rows.length, (currentPage + 1) * pageSize)} dari ${rows.length}` : '0 hasil'}</span>
        <div><button aria-label="Halaman sebelumnya" disabled={currentPage === 0} onclick={() => page = currentPage - 1}><ChevronLeft size={16} /></button><span>{currentPage + 1} / {pages}</span><button aria-label="Halaman berikutnya" disabled={currentPage >= pages - 1} onclick={() => page = currentPage + 1}><ChevronRight size={16} /></button></div>
      </footer>
    </section>

    <aside class="side-column">
      <section class="panel distribution" aria-labelledby="distribution-title">
        <div class="section-heading"><div><h2 id="distribution-title">Kehadiran hari ini</h2><p class="muted">Distribusi status presensi</p></div><span class="date-label">HARI INI</span></div>
        <div class="attendance-total"><strong>{number.format(data.summary.totalHadir)}</strong><span>karyawan sudah hadir</span></div>
        <div class="distribution-bar" aria-hidden="true">
          {#each distribution as item}
            {#if item.value > 0}<span style:width={`${item.value / (distributionTotal || 1) * 100}%`} style:background={item.color}></span>{/if}
          {/each}
        </div>
        <ul class="distribution-legend">
          {#each distribution as item}
            <li><span class="legend-label"><i style:background={item.color}></i>{item.label}</span><strong>{number.format(item.value)}</strong></li>
          {/each}
        </ul>
        <div class="signals"><span><MapPin size={14} /> {data.summary.diLuarRadius} di luar radius</span><span><ShieldAlert size={14} /> {data.summary.perangkatTidakDikenal} perangkat asing</span></div>
      </section>

      <section class="panel ranking" aria-labelledby="ranking-title">
        <div class="section-heading ranking-heading"><div><h2 id="ranking-title">Keterlambatan terbanyak</h2><p class="muted">Bulan berjalan</p></div><Clock size={17} /></div>
        {#if data.topLateList.length}
          <ol class="ranking-list">
            {#each data.topLateList as item, index}
              <li><span class="rank">{index + 1}</span><div class="person"><strong>{item.name}</strong><span>{item.dept}</span></div><div class="late-count"><strong>{item.count} kali</strong><span>{item.totalMinutes} menit</span></div></li>
            {/each}
          </ol>
        {:else}
          <div class="empty compact"><span class="empty-icon"><UserCheck size={20} /></span><p>Belum ada keterlambatan bulan ini.</p></div>
        {/if}
      </section>

      {#if data.latestNotifications.length}
        <section class="panel notifications" aria-labelledby="notifications-title">
          <div class="section-heading notifications-heading"><h2 id="notifications-title">Pemberitahuan audit</h2><Bell size={16} /></div>
          <ul>
            {#each data.latestNotifications as notification}
              {@const warning = isWarningNotification(notification.title)}
              <li>
                <div class="notification-copy">
                  <span class:warning class="audit-badge">
                    {#if warning}<ShieldAlert size={12} />{:else}<Info size={12} />{/if}
                    {warning ? 'Peringatan' : 'Info'}
                  </span>
                  <strong>{cleanNotificationTitle(notification.title)}</strong>
                  <p>{notification.message}</p>
                </div>
                <time datetime={notification.created_at}>{time.format(new Date(notification.created_at))} WIB</time>
              </li>
            {/each}
          </ul>
        </section>
      {/if}
    </aside>
  </div>
</div>

<style>
  .attendance-dashboard { color: var(--text-primary); max-width: 1360px; margin: 0 auto; display: flex; flex-direction: column; gap: 20px; }
  .dashboard-heading, .section-heading, .metric-label, .table-toolbar, .pagination, .pagination > div { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  .dashboard-heading { flex-wrap: wrap; margin-bottom: 2px; }
  .section-heading { align-items: flex-start; }
  .eyebrow { color: var(--text-muted-accessible); font-size: 10px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
  h1 { font-size: clamp(22px, 2.6vw, 29px); letter-spacing: -.04em; font-weight: 700; margin: 2px 0 4px; }
  h2 { font-size: 13px; font-weight: 700; }
  .subtitle, .muted { color: var(--text-secondary); font-size: 12px; line-height: 1.55; }
  .action { display: inline-flex; align-items: center; gap: 10px; background: var(--brand-primary); color: var(--surface); padding: 10px 14px; border-radius: 12px; font-size: 12px; font-weight: 650; transition: background .18s ease; }
  .action:hover { background: var(--brand-hover); }
  .metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
  .panel { background: var(--surface); border: 1px solid var(--border-subtle); border-radius: 18px; box-shadow: var(--shadow-warm); min-width: 0; }
  .metric { padding: 16px 18px; }
  .metric-label { color: var(--text-secondary); gap: 8px; }
  .metric-label :global(svg) { color: var(--text-muted-accessible); }
  .metric-value { color: var(--text-primary); font-size: 30px; font-weight: 700; line-height: 1; letter-spacing: -.04em; margin: 14px 0 6px; font-variant-numeric: tabular-nums; }

  .content-grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 20px; align-items: start; }
  .activity { grid-column: span 8; min-width: 0; }
  .side-column { grid-column: span 4; display: flex; flex-direction: column; gap: 16px; min-width: 0; }
  .table-scroll { overflow-x: auto; }
  .distribution, .ranking, .notifications { padding: 18px 20px; }
  .section-heading .muted { margin-top: 2px; }
  .date-label { display: inline-flex; align-items: center; border-radius: 999px; background: var(--surface-muted); color: var(--brand-primary); padding: 2px 10px; font-size: 10px; font-weight: 700; letter-spacing: .1em; }
  .attendance-total { display: flex; align-items: baseline; gap: 10px; margin: 16px 0 12px; }
  .attendance-total strong { color: var(--text-primary); font-size: 30px; font-weight: 700; letter-spacing: -.04em; line-height: 1; font-variant-numeric: tabular-nums; }
  .attendance-total span { color: var(--text-secondary); font-size: 12px; }
  .distribution-bar { display: flex; gap: 2px; height: 11px; border-radius: 999px; overflow: hidden; background: var(--surface-muted); }
  .distribution-bar span { min-width: 2px; }
  .distribution-legend { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 20px; margin-top: 16px; font-size: 12px; }
  .distribution-legend li, .legend-label { display: flex; align-items: center; gap: 8px; }
  .distribution-legend li { justify-content: space-between; }
  .distribution-legend li > strong { font-variant-numeric: tabular-nums; }
  .legend-label { min-width: 0; white-space: nowrap; color: var(--text-secondary); }
  .legend-label i { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
  .signals { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--border-subtle); font-size: 11px; color: var(--text-secondary); }
  .signals span { display: inline-flex; align-items: center; gap: 6px; }
  .signals :global(svg), .ranking-heading :global(svg), .notifications-heading :global(svg) { color: var(--text-muted-accessible); }

  .ranking-list { margin-top: 8px; }
  .ranking-list li { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--border-subtle); }
  .ranking-list li:last-child { border: 0; padding-bottom: 0; }
  .rank { color: var(--text-muted-accessible); font: 12px 'Plus Jakarta Sans', sans-serif; font-variant-numeric: tabular-nums; }
  .person { min-width: 0; flex: 1; }
  .person strong, .person span, .late-count strong, .late-count span { display: block; }
  .person strong { font-size: 12px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .person span, .late-count span { color: var(--text-muted-accessible); font-size: 11px; margin-top: 2px; font-variant-numeric: tabular-nums; }
  .late-count { text-align: right; flex-shrink: 0; font-variant-numeric: tabular-nums; }
  .late-count strong { color: var(--status-late-text); font-size: 12px; }

  .activity-heading { padding: 18px 20px 14px; flex-wrap: wrap; }
  .text-link { display: inline-flex; align-items: center; gap: 6px; color: var(--brand-primary); font-size: 12px; font-weight: 650; cursor: pointer; white-space: nowrap; }
  .text-link:hover { color: var(--brand-hover); text-decoration: underline; }
  .table-toolbar { padding: 0 20px 14px; flex-wrap: wrap; }
  .search { display: flex; align-items: center; gap: 8px; height: 40px; border: 1px solid var(--border-strong); border-radius: 12px; padding: 0 11px; color: var(--text-muted-accessible); flex: 1; max-width: 340px; min-width: 180px; }
  input { width: 100%; min-width: 0; height: 38px; font: inherit; font-size: 12px; color: var(--text-primary); background: transparent; }
  input::placeholder { color: var(--text-muted-accessible); opacity: 1; }
  input:focus { outline: none; }
  .search:focus-within { border-color: var(--brand-primary); outline: 3px solid color-mix(in srgb, var(--brand-primary) 20%, transparent); outline-offset: 1px; }
  .filters { display: flex; gap: 8px; }
  select { min-width: 122px; height: 40px; background: var(--surface); color: var(--text-primary); border: 1px solid var(--border-strong); border-radius: 12px; padding: 0 10px; font-size: 12px; }
  select:focus-visible { border-color: var(--brand-primary); outline: 3px solid color-mix(in srgb, var(--brand-primary) 20%, transparent); outline-offset: 1px; }
  table { width: 100%; border-collapse: collapse; text-align: left; font-size: 12px; }
  th { height: 42px; color: var(--text-secondary); background: var(--table-header); font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; padding: 10px 16px; white-space: nowrap; border-bottom: 1px solid var(--border-subtle); }
  td { padding: 12px 16px; border-bottom: 1px solid var(--border-subtle); vertical-align: middle; }
  tbody tr:last-child td { border-bottom: 0; }
  tbody tr:not(.empty-row):hover { background: var(--canvas); }
  .employee { display: flex; gap: 10px; align-items: center; min-width: 150px; }
  .avatar { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 11px; background: var(--brand-soft); color: var(--brand-primary); font-size: 10px; font-weight: 700; flex-shrink: 0; }
  .employee .person span { font-variant-numeric: tabular-nums; }
  .status { display: inline-block; white-space: nowrap; background: var(--status-ontime-bg); color: var(--status-ontime); padding: 4px 9px; border-radius: 999px; font-size: 11px; font-weight: 650; }
  .status.late { background: var(--status-late-bg); color: var(--status-late-text); }
  .numeric { color: var(--text-primary); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .flags { display: flex; flex-direction: column; gap: 4px; color: var(--status-late-text); font-size: 11px; }
  .empty { min-height: 216px; padding: 24px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; color: var(--text-secondary); font-size: 12px; text-align: center; }
  .empty p { color: var(--text-primary); font-weight: 650; }
  .empty small { color: var(--text-muted-accessible); font-size: 11px; }
  .empty-icon { width: 44px; height: 44px; display: grid; place-items: center; margin-bottom: 4px; border-radius: 14px; background: var(--surface-muted); color: var(--text-muted-accessible); }
  .empty.compact { min-height: 116px; padding: 16px; }
  .pagination { padding: 10px 20px; border-top: 1px solid var(--border-subtle); color: var(--text-muted-accessible); font-size: 11px; font-variant-numeric: tabular-nums; }
  .pagination > div { gap: 10px; }
  .pagination button { padding: 6px; border: 1px solid var(--border-strong); border-radius: 10px; color: var(--text-secondary); background: var(--surface); cursor: pointer; }
  .pagination button:disabled { opacity: .45; cursor: default; }

  .notifications ul { max-height: 420px; overflow-y: auto; margin-top: 8px; }
  .notifications li { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; border-top: 1px solid var(--border-subtle); padding: 14px 8px; margin-inline: -8px; font-size: 12px; transition: background-color .16s ease; }
  .notifications li:hover { background: var(--canvas); }
  .notification-copy { min-width: 0; flex: 1; }
  .notifications strong { display: block; margin-top: 6px; color: var(--text-primary); font-weight: 650; }
  .notifications p { color: var(--text-secondary); margin-top: 3px; line-height: 1.55; }
  .notifications time { white-space: nowrap; padding-top: 2px; color: var(--text-secondary); font-size: 10px; font-variant-numeric: tabular-nums; }
  .audit-badge { display: inline-flex; align-items: center; gap: 4px; border-radius: 999px; background: var(--status-pending-bg); color: var(--status-pending-text); padding: 3px 8px; font-size: 10px; font-weight: 700; }
  .audit-badge.warning { background: var(--status-late-bg); color: var(--status-late-text); }
  a:focus-visible, button:focus-visible, select:focus-visible { outline: 3px solid color-mix(in srgb, var(--brand-primary) 35%, transparent); outline-offset: 2px; }

  @media (max-width: 1100px) {
    .content-grid { grid-template-columns: 1fr; }
    .activity, .side-column { grid-column: 1; }
    .side-column { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); align-items: start; }
  }
  @media (max-width: 900px) { .metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 560px) {
    .attendance-dashboard { gap: 16px; }
    .metric { padding: 14px; }
    .metric-label h2 { font-size: 11px; }
    .metric-value { font-size: 26px; }
    .distribution, .ranking, .notifications { padding: 16px; }
    .distribution-legend { gap: 10px; font-size: 11px; }
    .activity-heading, .table-toolbar { padding-inline: 14px; }
    .table-toolbar { align-items: stretch; }
    .search { max-width: none; }
    .filters { width: 100%; }
    .filters label, .filters select { flex: 1; width: 100%; min-width: 0; }
    .table-scroll table { min-width: 620px; }
    .notifications li { gap: 6px; }
  }
</style>
