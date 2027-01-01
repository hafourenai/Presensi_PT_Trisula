<script>
  import CountUp from '$lib/components/CountUp.svelte';
  import ProfileAvatar from '$lib/components/ProfileAvatar.svelte';
  import { attendanceTime, dashboardCsv, statusLabels } from '$lib/dashboard.js';
  import { ArrowUpRight, Search, Clock, UserCheck, Calendar, MapPin, ShieldAlert, Download, ChevronLeft, ChevronRight } from '@lucide/svelte';
  let { data } = $props();
  let query = $state('');
  let status = $state('all');
  let page = $state(0);
  const pageSize = 10;
  const date = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'full' });
  const month = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', month: 'long', year: 'numeric' });
  const metrics = $derived([
    { label: 'Hadir', tone: 'present', value: data.summary.totalHadir, note: data.totalActiveEmployees ? `${Math.round(data.summary.totalHadir / data.totalActiveEmployees * 100)}% dari karyawan aktif` : 'Belum ada karyawan aktif', icon: UserCheck },
    { label: 'Terlambat', tone: 'late', value: data.summary.terlambat, note: `${data.summary.terlambat} dari ${data.summary.totalHadir} yang hadir`, icon: Clock },
    { label: 'Belum Presensi', tone: 'pending', value: data.summary.belumPresensi, note: data.isHoliday ? 'Hari libur' : 'Belum melakukan check-in', icon: Calendar },
    { label: 'Perlu Dicek', tone: 'review', value: data.summary.diLuarRadius, note: 'Di luar radius GPS', icon: ShieldAlert }
  ]);
  const distribution = $derived([
    { label: 'Tepat waktu', value: data.summary.hadirTepatWaktu, color: 'var(--status-ontime)' },
    { label: 'Terlambat', value: data.summary.terlambat, color: 'var(--status-late)' },
    { label: 'Belum presensi', value: data.summary.belumPresensi, color: 'var(--dashboard-pending, var(--text-muted))' },
    { label: 'Tidak hadir', value: data.summary.tidakHadir, color: 'var(--status-absent)' }
  ]);
  const distributionTotal = $derived(distribution.reduce((sum, item) => sum + item.value, 0));
  const rows = $derived.by(() => {
    const term = query.trim().toLocaleLowerCase('id-ID');
    return data.rows.filter(item => {
      const text = `${item.profile.full_name} ${item.profile.nip} ${item.department}`.toLocaleLowerCase('id-ID');
      return (!term || text.includes(term)) && (status === 'all' || item.status === status);
    });
  });
  const pages = $derived(Math.max(1, Math.ceil(rows.length / pageSize)));
  const currentPage = $derived(Math.min(page, pages - 1));
  const visible = $derived(rows.slice(currentPage * pageSize, (currentPage + 1) * pageSize));
  const reportUrl = $derived(`/admin/laporan?startDate=${data.monthStart}&endDate=${data.today}&status=terlambat`);
  function resetPage() { page = 0; }
  function exportRecap() {
    const url = URL.createObjectURL(new Blob([dashboardCsv(rows, data.selectedDate)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `rekap-presensi-${data.selectedDate}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
</script>

<svelte:head><title>Dashboard Kehadiran — Presensi Karyawan</title></svelte:head>
<div class="attendance-dashboard">
  <header class="dashboard-heading">
    <div class="heading-identity"><span class="heading-icon"><Calendar size={23} strokeWidth={1.7} /></span><div><h1>Dashboard Kehadiran</h1><p class="subtitle">{date.format(new Date(`${data.selectedDate}T12:00:00+07:00`))} · WIB</p></div></div>
    <div class="header-actions">
      <form method="GET" class="date-filters">
        <label>Tanggal<input aria-label="Pilih tanggal" type="date" name="date" value={data.selectedDate} max={data.today} required /></label>
        <label>Departemen<select name="department" value={data.departmentId}><option value="">Semua departemen</option>{#each data.departments as department}<option value={department.id}>{department.name}</option>{/each}<option value="unassigned">Tanpa departemen</option></select></label>
        <button class="filter-button" type="submit">Terapkan</button>
      </form>
      <button class="action" onclick={exportRecap} disabled={!rows.length} title="Ekspor seluruh hasil pencarian dan filter, termasuk halaman berikutnya"><Download size={16} /> Ekspor rekap</button>
    </div>
  </header>
  {#if data.isHoliday}
    <div class="day-notice" role="status"><Calendar size={18} /><div><strong>Hari libur · {data.holidayName}</strong><p>Karyawan tanpa check-in tidak dihitung sebagai belum presensi.</p></div></div>
  {:else if data.totalActiveEmployees && !data.summary.totalHadir}
    <div class="day-notice" role="status"><Clock size={18} /><div><strong>Belum ada check-in pada tanggal ini.</strong><p>Seluruh karyawan aktif tetap ditampilkan untuk pemantauan.</p></div></div>
  {/if}
  <section class="metrics" aria-label="Ringkasan kehadiran tanggal terpilih">
    {#each metrics as metric}
      <article class="panel metric {metric.tone}">
        <div class="metric-label"><span class="metric-icon"><metric.icon size={22} strokeWidth={1.8} /></span><h2>{metric.label}</h2></div>
        <p class="metric-value"><CountUp value={metric.value} />{#if metric.tone === 'present'}<span class="metric-denominator"> / {data.totalActiveEmployees}</span>{/if}</p>
        <p class="muted">{metric.note}</p>
      </article>
    {/each}
  </section>
  <div class="content-grid">
    <section class="panel activity" data-row-count={visible.length} aria-labelledby="activity-title">
      <div class="section-heading activity-heading"><div><h2 id="activity-title">Status karyawan</h2><p class="muted">Seluruh karyawan aktif · prioritas belum presensi, terlambat, lalu tepat waktu.</p></div><span class="employee-count">{data.totalActiveEmployees} karyawan</span></div>
      <div class="table-toolbar">
        <label class="search"><Search size={16} /><span class="sr-only">Cari nama, NIP, atau departemen</span><input type="search" bind:value={query} oninput={resetPage} placeholder="Cari nama, NIP, departemen…" /></label>
        <div class="filters"><label><span class="sr-only">Filter status</span><select bind:value={status} onchange={resetPage}><option value="all">Semua status</option>{#each Object.entries(statusLabels) as [value, label]}<option {value}>{label}</option>{/each}</select></label></div>
      </div>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (Scrollable table must be keyboard-accessible.) -->
      <div class="table-scroll" tabindex="0" role="region" aria-label="Tabel status karyawan, geser untuk melihat semua kolom">
        <table>
          <caption class="sr-only">Semua karyawan aktif pada tanggal terpilih, sepuluh baris per halaman. Jam dalam WIB.</caption>
          <thead><tr><th scope="col">Karyawan</th><th scope="col">Status</th><th scope="col">Masuk</th><th scope="col">Pulang</th><th scope="col">Lokasi</th><th scope="col">Aksi</th></tr></thead>
          <tbody>
            {#each visible as item (item.id)}
              <tr>
                <td><div class="employee"><span class="avatar" class:avatar-late={item.status === 'terlambat'} class:avatar-present={item.status === 'tepat_waktu'}><ProfileAvatar id={item.id} name={item.profile.full_name} photoPath={item.profile.photo_path} updatedAt={item.profile.updated_at} className="h-full w-full rounded-full" /></span><div class="person"><strong title={item.profile.full_name}>{item.profile.full_name}</strong><span>NIP: {item.profile.nip}</span></div></div></td>
                <td><span class="status" class:late={item.status === 'terlambat'} class:pending={item.status === 'belum_presensi' || item.status === 'hari_libur'} class:absent={item.status === 'tidak_hadir'}>{statusLabels[item.status]}{#if item.status === 'terlambat'} · {item.late_minutes}m{/if}</span></td>
                <td class="numeric">{attendanceTime(item.check_in_at)}</td><td class="numeric">{attendanceTime(item.check_out_at)}</td>
                <td><span class="location" class:outside={item.outsideRadius} class:located={!item.outsideRadius && item.location === 'Dalam radius kantor'}>{item.location}</span></td>
                <td><a class="detail-link" href={`/admin/karyawan/${item.id}`} aria-label={`Lihat detail ${item.profile.full_name}`}>Detail</a></td>
              </tr>
            {:else}
              <tr class="empty-row"><td colspan="6"><div class="empty"><span class="empty-icon"><Search size={21} /></span><p>{query || status !== 'all' ? 'Tidak ada karyawan yang sesuai filter.' : 'Belum ada karyawan aktif untuk ditampilkan.'}</p><small>{query || status !== 'all' ? 'Coba ubah kata kunci atau filter status.' : data.departmentId ? 'Pilih departemen lain atau semua departemen.' : 'Karyawan aktif yang terdaftar akan muncul di sini.'}</small>{#if query || status !== 'all'}<button class="text-link" onclick={() => { query = ''; status = 'all'; page = 0; }}>Hapus filter</button>{/if}</div></td></tr>
            {/each}
          </tbody>
        </table>
      </div>
      <footer class="pagination"><span aria-live="polite">{rows.length ? `${currentPage * pageSize + 1}–${Math.min(rows.length, (currentPage + 1) * pageSize)} dari ${rows.length}` : '0 hasil'} · WIB</span><div><button aria-label="Halaman sebelumnya" disabled={currentPage === 0} onclick={() => page = currentPage - 1}><ChevronLeft size={16} /></button><span>{currentPage + 1} / {pages}</span><button aria-label="Halaman berikutnya" disabled={currentPage >= pages - 1} onclick={() => page = currentPage + 1}><ChevronRight size={16} /></button></div></footer>
    </section>
    <aside class="side-column">
      <section class="panel distribution" aria-labelledby="distribution-title">
        <div class="section-heading"><div><h2 id="distribution-title">{data.selectedDate === data.today ? 'Kehadiran Hari Ini' : 'Kehadiran tanggal terpilih'}</h2><p class="muted">{data.isHoliday ? 'Hari libur' : 'Distribusi status karyawan aktif'}</p></div></div>
        <div class="attendance-total"><strong><CountUp value={data.summary.totalHadir} /></strong><span>dari {data.totalActiveEmployees} karyawan hadir</span></div>
        {#if distributionTotal}<div class="distribution-bar" aria-hidden="true">{#each distribution as item}{#if item.value > 0}<span style:width={`${item.value / distributionTotal * 100}%`} style:background={item.color}></span>{/if}{/each}</div>
        {:else}<p class="chart-empty">{data.isHoliday ? 'Hari libur — tidak ada status kehadiran tercatat.' : 'Belum ada data kehadiran untuk ditampilkan.'}</p>{/if}
        <ul class="distribution-legend">{#each distribution as item}<li><span class="legend-label"><i style:background={item.color}></i>{item.label}</span><strong><CountUp value={item.value} /></strong></li>{/each}</ul>
        <div class="signals"><span><MapPin size={14} /> <CountUp value={data.summary.diLuarRadius} /> di luar radius GPS</span></div>
      </section>
      <section class="panel ranking" aria-labelledby="ranking-title">
        <div class="section-heading ranking-heading"><div><h2 id="ranking-title">Sering Terlambat</h2><p class="muted">3 teratas · {month.format(new Date(`${data.today}T12:00:00+07:00`))}</p></div><a class="text-link" href={reportUrl}>Lihat semua <ArrowUpRight size={14} /></a></div>
        {#if data.topLateList.length}
          <ol class="ranking-list">
            {#each data.topLateList as item, index}
              <li>
                <span class="rank">{index + 1}</span>
                <span class="avatar" class:avatar-late={index === 0}><ProfileAvatar id={item.id} name={item.name} className="h-full w-full rounded-full" /></span>
                <div class="person"><strong title={item.name}>{item.name}</strong><span>{item.department}</span></div>
                <div class="late-count"><strong><CountUp value={item.count} /> kali</strong><span><CountUp value={item.totalMinutes} /> menit</span><div class="rank-track" aria-hidden="true"><i style:width={`${item.count / data.topLateList[0].count * 100}%`}></i></div></div>
              </li>
            {/each}
          </ol>
        {:else}<div class="empty compact"><span class="empty-icon"><UserCheck size={20} /></span><p>Belum ada keterlambatan bulan ini.</p></div>{/if}
      </section>
    </aside>
  </div>
</div>
<style>
  .attendance-dashboard { --brand-primary: #0F34A8; --brand-hover: #0D2266; --dashboard-pending: #94A3B8; color: var(--text-primary); max-width: 1360px; margin: 0 auto; display: flex; flex-direction: column; gap: 24px; }
  .dashboard-heading, .section-heading, .metric-label, .table-toolbar, .pagination, .pagination > div { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  .dashboard-heading { flex-wrap: wrap; margin-bottom: 2px; }
  .section-heading { align-items: flex-start; }
  .heading-identity { display: flex; align-items: center; gap: 14px; min-width: 0; }
  .heading-icon { display: grid; place-items: center; width: 48px; height: 48px; flex-shrink: 0; border-radius: 14px; color: var(--text-secondary); background: var(--surface-muted); }
  h1 { font-size: clamp(22px, 2.6vw, 29px); letter-spacing: -.04em; font-weight: 700; margin: 2px 0 4px; }
  h2 { font-size: 15px; font-weight: 700; }
  .subtitle, .muted { color: var(--text-secondary); font-size: 12px; line-height: 1.55; }
  .action { display: inline-flex; align-items: center; gap: 10px; background: var(--brand-primary); color: var(--surface); padding: 10px 14px; border-radius: 12px; font-size: 12px; font-weight: 650; transition: background .18s ease; }
  .action:hover { background: var(--brand-hover); }
  .metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
  .panel { background: var(--surface); border: 1px solid var(--border-subtle); border-radius: 18px; min-width: 0; }
  .metric { --metric-color: var(--brand-primary); --metric-tint: var(--brand-soft); display: flex; flex-direction: column; min-height: 180px; padding: 22px; background: linear-gradient(115deg, var(--surface) 25%, color-mix(in srgb, var(--metric-tint) 65%, var(--surface))); }
  .metric.present { --metric-color: var(--status-ontime); --metric-tint: var(--status-ontime-bg); }
  .metric.late { --metric-color: var(--status-late-text); --metric-tint: var(--status-late-bg); }
  .metric.review { --metric-color: var(--status-absent); --metric-tint: var(--status-absent-bg); }
  .metric-label { justify-content: flex-start; color: var(--text-primary); gap: 14px; min-height: 44px; }
  .metric-label h2 { font-size: 15px; line-height: 1.25; }
  .metric-icon { display: grid; place-items: center; width: 44px; height: 44px; flex-shrink: 0; border-radius: 12px; color: var(--metric-color); background: var(--metric-tint); }
  .metric-denominator { font-weight: 650; }
  .metric-value { color: var(--text-primary); font-size: clamp(28px, 2.5vw, 36px); font-weight: 700; line-height: 1.15; letter-spacing: -.04em; margin: auto 0 10px; padding-top: 18px; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .metric > .muted { min-height: 19px; margin: 0; }

  .content-grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 20px; align-items: start; }
  .activity { grid-column: span 8; min-width: 0; align-self: stretch; display: flex; flex-direction: column; }
  .side-column { grid-column: span 4; display: grid; grid-template-rows: auto auto; align-content: start; gap: 16px; min-width: 0; }
  .activity[data-row-count='0'], .activity[data-row-count='1'], .activity[data-row-count='2'], .activity[data-row-count='3'] { min-height: 530px; }
  .activity[data-row-count='4'] { min-height: 620px; }
  .activity[data-row-count='5'] { min-height: 710px; }
  .activity[data-row-count='6'] { min-height: 800px; }
  .activity[data-row-count='7'] { min-height: 890px; }
  .activity[data-row-count='8'] { min-height: 980px; }
  .activity[data-row-count='9'] { min-height: 1070px; }
  .activity[data-row-count='10'] { min-height: 1160px; }
  .table-scroll { overflow-x: auto; }
  .distribution, .ranking { padding: 22px; }
  .section-heading .muted { margin-top: 2px; }
  .employee-count { display: inline-flex; align-items: center; border-radius: 999px; background: var(--surface-muted); color: var(--brand-primary); padding: 2px 10px; font-size: 10px; font-weight: 700; letter-spacing: .1em; }
  .attendance-total { display: flex; align-items: baseline; gap: 10px; margin: 24px 0 18px; flex-wrap: wrap; }
  .attendance-total strong { color: var(--text-primary); font-size: 30px; font-weight: 700; letter-spacing: -.04em; line-height: 1; font-variant-numeric: tabular-nums; }
  .attendance-total span { color: var(--text-secondary); font-size: 12px; }
  .distribution-bar { display: flex; height: 14px; border-radius: 999px; overflow: hidden; background: var(--surface-muted); }
  .distribution-bar span { flex-shrink: 0; }
  .distribution-legend { display: grid; grid-template-columns: 1fr 1fr; gap: 16px 20px; margin-top: 22px; font-size: 12px; }
  .distribution-legend li, .legend-label { display: flex; align-items: center; gap: 8px; }
  .distribution-legend li { justify-content: space-between; }
  .distribution-legend li > strong { font-variant-numeric: tabular-nums; }
  .legend-label { min-width: 0; white-space: nowrap; color: var(--text-secondary); }
  .legend-label i { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
  .signals { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--border-subtle); font-size: 11px; color: var(--text-secondary); }
  .signals span { display: inline-flex; align-items: center; gap: 6px; }
  .signals :global(svg), .ranking-heading :global(svg) { color: var(--text-muted-accessible); }

  .ranking-list { margin-top: 14px; }
  .ranking-list li { display: flex; align-items: center; gap: 10px; padding: 16px 0; }
  .ranking-list li:last-child { border: 0; padding-bottom: 0; }
  .rank { display: grid; place-items: center; width: 24px; height: 28px; flex-shrink: 0; border-radius: 7px; background: var(--surface-muted); color: var(--text-secondary); font-size: 12px; font-variant-numeric: tabular-nums; }
  .person { min-width: 0; flex: 1; }
  .person strong, .person span, .late-count strong, .late-count span { display: block; }
  .person strong { font-size: 12px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .person span, .late-count span { color: var(--text-muted-accessible); font-size: 11px; margin-top: 2px; font-variant-numeric: tabular-nums; }
  .late-count { text-align: right; flex-shrink: 0; font-variant-numeric: tabular-nums; }
  .late-count strong { color: var(--status-late-text); font-size: 12px; }

  .activity-heading { padding: 22px 20px 16px; flex-wrap: wrap; }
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
  th { height: 42px; color: var(--text-secondary); background: var(--table-header); font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; padding: 10px 12px; white-space: nowrap; border-bottom: 1px solid var(--border-subtle); }
  td { padding: 22px 12px; border-bottom: 1px solid var(--border-subtle); vertical-align: middle; }
  tbody tr:last-child td { border-bottom: 0; }
  tbody tr:not(.empty-row):hover { background: var(--canvas); }
  .employee { display: flex; gap: 10px; align-items: center; min-width: 160px; }
  .avatar { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; background: var(--brand-soft); color: var(--brand-primary); font-size: 10px; font-weight: 700; flex-shrink: 0; }
  .status { display: inline-block; white-space: nowrap; background: var(--status-ontime-bg); color: var(--status-ontime); padding: 6px 9px; border-radius: 8px; font-size: 11px; font-weight: 650; }
  .status.late { background: var(--status-late-bg); color: var(--status-late-text); }
  .numeric { color: var(--text-primary); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .empty { min-height: 216px; padding: 24px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; color: var(--text-secondary); font-size: 12px; text-align: center; }
  .empty p { color: var(--text-primary); font-weight: 650; }
  .empty small { color: var(--text-muted-accessible); font-size: 11px; }
  .empty-icon { width: 44px; height: 44px; display: grid; place-items: center; margin-bottom: 4px; border-radius: 14px; background: var(--surface-muted); color: var(--text-muted-accessible); }
  .empty.compact { min-height: 116px; padding: 16px; }
  .pagination { margin-top: auto; padding: 16px 20px; border-top: 1px solid var(--border-subtle); color: var(--text-muted-accessible); font-size: 11px; font-variant-numeric: tabular-nums; }
  .pagination > div { gap: 10px; }
  .pagination button { padding: 6px; border: 1px solid var(--border-strong); border-radius: 10px; color: var(--text-secondary); background: var(--surface); cursor: pointer; }
  .pagination button:disabled { opacity: .45; cursor: default; }

  a:focus-visible, button:focus-visible, select:focus-visible { outline: 3px solid color-mix(in srgb, var(--brand-primary) 35%, transparent); outline-offset: 2px; }

  @media (max-width: 1100px) {
    .content-grid { grid-template-columns: 1fr; }
    .activity, .side-column { grid-column: 1; }
    .side-column { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); align-items: start; }
  }
  @media (max-width: 900px) { .metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 560px) {
    .attendance-dashboard { gap: 16px; }
    .metric { min-height: 150px; padding: 14px; }
    .metric-label { gap: 8px; align-items: center; min-height: 36px; }
    .metric-label h2 { font-size: 12px; }
    .metric-icon { width: 30px; height: 30px; border-radius: 9px; }
    .metric-icon :global(svg) { width: 17px; height: 17px; }
    .heading-icon { display: none; }
    .metric-value { font-size: clamp(24px, 7vw, 30px); padding-top: 12px; margin-bottom: 7px; }
    .distribution, .ranking { padding: 16px; }
    .distribution-legend { gap: 10px; font-size: 11px; }
    .activity-heading, .table-toolbar { padding-inline: 14px; }
    .table-toolbar { align-items: stretch; }
    .search { max-width: none; }
    .filters { width: 100%; }
    .filters label, .filters select { flex: 1; width: 100%; min-width: 0; }
    .table-scroll table { min-width: 800px; }
  }
  .header-actions, .date-filters { display: flex; flex-wrap: wrap; gap: 10px; align-items: end; }
  .date-filters label { display: flex; flex-direction: column; gap: 5px; font-size: 11px; color: var(--text-secondary); }
  .date-filters input { border: 1px solid var(--border-strong); border-radius: 12px; padding: 0 10px; height: 40px; background: var(--surface); }
  .filter-button { height: 40px; padding: 0 14px; border: 1px solid var(--border-strong); border-radius: 12px; background: var(--surface); color: var(--brand-primary); font-size: 12px; cursor: pointer; }
  .action { min-height: 40px; cursor: pointer; }
  .action:disabled { opacity: .5; cursor: default; }
  .day-notice { display: flex; align-items: center; gap: 12px; padding: 14px 18px; border: 1px solid var(--border-subtle); border-radius: 14px; background: var(--brand-soft); color: var(--brand-primary); font-size: 12px; }
  .day-notice p { color: var(--text-secondary); margin-top: 3px; }
  .day-notice :global(svg) { flex-shrink: 0; }
  .status.pending { background: var(--surface-muted); color: var(--text-secondary); }
  .status.absent { background: var(--surface-muted); color: var(--status-absent); }
  .location { display: inline-block; min-width: 96px; padding: 6px 9px; border-radius: 8px; background: var(--surface-muted); color: var(--text-secondary); font-size: 11px; }
  .location.outside { color: var(--status-absent); background: var(--status-absent-bg); }
  .location.located { color: var(--status-ontime); background: var(--status-ontime-bg); }
  .chart-empty { padding: 12px; border-radius: 10px; background: var(--surface-muted); color: var(--text-secondary); font-size: 12px; }
  .ranking-heading { flex-wrap: wrap; gap: 8px; }
  .rank-track { width: 70px; height: 5px; border-radius: 999px; background: var(--surface-muted); margin-top: 7px; overflow: hidden; }
  .rank-track i { display: block; height: 100%; border-radius: inherit; background: var(--status-late); }
  .avatar.avatar-late { color: var(--status-late-text); background: var(--status-late-bg); }
  .avatar.avatar-present { color: var(--status-ontime); background: var(--status-ontime-bg); }
  .detail-link { display: inline-flex; align-items: center; justify-content: center; min-height: 38px; padding: 8px 12px; border: 1px solid var(--border-strong); border-radius: 10px; color: var(--text-primary); font-size: 12px; font-weight: 600; }
  .detail-link:hover { background: var(--surface-muted); border-color: var(--brand-primary); }
  .table-scroll:focus-visible, .date-filters input:focus-visible { outline: 2px solid var(--brand-primary); outline-offset: -2px; }
  @media (max-width: 560px) {
    .header-actions, .date-filters { width: 100%; }
    .date-filters label { flex: 1; min-width: 130px; }
    .date-filters select { width: 100%; min-width: 0; }
    .rank-track { width: 60px; }
  }
</style>
