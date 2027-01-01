import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { compile } from 'svelte/compiler';
import { render } from 'svelte/server';
import * as runtime from 'svelte/internal/server';
import { createLocalDbClient } from '../src/lib/server/local-db.js';
import { loadDashboard } from '../src/lib/server/dashboard.js';
import { attendanceTime, dashboardCsv, statusLabels } from '../src/lib/dashboard.js';

const source = await readFile(new URL('../src/routes/admin/dashboard/+page.svelte', import.meta.url), 'utf8');
const { js } = compile(source, { filename: 'Dashboard.svelte', generate: 'server' });
const icons = ['ArrowUpRight', 'Search', 'Clock', 'UserCheck', 'Calendar', 'MapPin', 'ShieldAlert', 'Download', 'ChevronLeft', 'ChevronRight'];
const component = new Function('$', 'CountUp', 'ProfileAvatar', 'attendanceTime', 'dashboardCsv', 'statusLabels', ...icons,
  js.code.replace(/^import [\s\S]*?;\r?\n/gm, '').replace('export default ', 'return ')
)(runtime, (payload, props) => { payload.out += String(props.value); }, () => {}, attendanceTime, dashboardCsv, statusLabels, ...icons.map(() => () => {}));
const html = data => render(component, { props: { data } }).body.replace(/<!--[\s\S]*?-->/g, '');
const uid = n => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const now = new Date('2026-12-18T03:00:00Z');

test('dashboard uses database rows for working day, no check-in, and holiday; renders each state', async t => {
  const pg = new PGlite();
  t.after(() => pg.close());
  await pg.exec(await readFile(new URL('../supabase/local_schema.sql', import.meta.url), 'utf8'));
  const db = createLocalDbClient({ queryFn: (sql, params) => pg.query(sql, params), cacheTtlMs: 0 });
  await pg.query('INSERT INTO departments(id, name) VALUES ($1, $2)', [uid(100), 'Operasional']);
  for (let i = 1; i <= 6; i++) {
    await pg.query(`INSERT INTO profiles(id,nip,full_name,email,role,is_active,department_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7)`, [uid(i), `00${i}`, `Karyawan ${i}`, `e${i}@example.test`,
      i === 6 ? 'admin_hr' : 'karyawan', i !== 5, i === 4 ? null : uid(100)]);
  }
  async function attendance(employee, day, status, minutes = 0, outside = false) {
    await pg.query(`INSERT INTO attendances(user_id,work_date,status,late_minutes,check_in_at,
      check_in_lat,check_in_lng,check_in_accuracy,check_in_distance_m)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [uid(employee), day, status, minutes,
      status === 'tidak_hadir' ? null : `${day}T01:15:00Z`,
      status === 'tidak_hadir' ? null : -6.2, status === 'tidak_hadir' ? null : 106.8,
      status === 'tidak_hadir' ? null : 10, status === 'tidak_hadir' ? null : outside ? 101 : 100]);
  }
  await attendance(1, '2026-12-18', 'tepat_waktu');
  await attendance(2, '2026-12-18', 'terlambat', 15, true);
  await attendance(4, '2026-12-18', 'tidak_hadir');
  await attendance(5, '2026-12-18', 'terlambat', 99);
  await attendance(6, '2026-12-18', 'terlambat', 99);
  for (let i = 1; i <= 4; i++) await attendance(i, '2026-12-16', 'terlambat', i * 10);
  await attendance(1, '2026-11-30', 'terlambat', 99);
  const load = (query = '') => loadDashboard(db, new URLSearchParams(query), now);

  await t.test('working day: every active employee, correct order, totals, GPS and top three', async () => {
    const data = await load();
    assert.equal(data.totalActiveEmployees, 4);
    assert.deepEqual(data.rows.map(row => row.profile.nip), ['003', '002', '001', '004']);
    assert.deepEqual(data.summary, { hadirTepatWaktu: 1, terlambat: 1, totalHadir: 2, belumPresensi: 1, tidakHadir: 1, diLuarRadius: 1 });
    assert.equal(data.rows.find(row => row.id === uid(1)).outsideRadius, false, 'exact radius boundary is allowed');
    assert.deepEqual(data.topLateList.map(row => [row.id, row.count]), [[uid(2), 2], [uid(4), 1], [uid(3), 1]]);
    const output = html(data);
    assert.equal((output.match(/width:\s*25%/g) || []).length, 4);
    assert.match(output, /08\.15/);
    assert.match(output, /003/);
    assert.match(output, /Ekspor rekap/);
    assert.match(output, /Sering Terlambat/);
  });
  await t.test('working day without check-in: everyone remains visible and pending', async () => {
    const data = await load('date=2026-12-17');
    assert.equal(data.summary.totalHadir, 0);
    assert.equal(data.summary.belumPresensi, 4);
    assert.equal(data.rows.length, 4);
    const output = html(data);
    assert.match(output, /Belum ada check-in pada tanggal ini/);
    const distributionBar = output.match(/<div class="distribution-bar[^>]*>[\s\S]*?<\/div>/)?.[0];
    assert.ok(distributionBar);
    assert.equal((distributionBar.match(/width:\s*100%/g) || []).length, 1);
    assert.doesNotMatch(distributionBar, /width:\s*0%/);
    assert.equal(data.topLateList[0].count, 2, 'ranking stays in current month despite selected date');
  });
  await t.test('holiday table and weekend: no missing attendance count or fabricated segments', async () => {
    await pg.query('INSERT INTO holidays(holiday_date,name) VALUES ($1,$2)', ['2026-12-15', 'Libur perusahaan']);
    for (const day of ['2026-12-15', '2026-12-13']) {
      const data = await load(`date=${day}`);
      assert.equal(data.isHoliday, true);
      assert.equal(data.summary.belumPresensi, 0);
      assert.equal(data.rows.length, 4);
      assert.ok(data.rows.every(row => row.status === 'hari_libur'));
      const output = html(data);
      assert.match(output, /Hari libur/);
      assert.doesNotMatch(output, /class="distribution-bar"/);
    }
    await attendance(1, '2026-12-15', 'tepat_waktu');
    const data = await load('date=2026-12-15');
    assert.equal(data.summary.totalHadir, 1, 'actual holiday check-ins remain visible');
    assert.equal(data.summary.belumPresensi, 0);
  });
  await t.test('department scope applies to rows, cards and ranking', async () => {
    const data = await load(`department=${uid(100)}`);
    assert.equal(data.totalActiveEmployees, 3);
    assert.equal(data.summary.tidakHadir, 0);
    assert.ok(data.topLateList.every(row => row.id !== uid(4)));
    const unassigned = await load('department=unassigned');
    assert.equal(unassigned.rows.length, 1);
    assert.equal(unassigned.rows[0].id, uid(4));
  });
  await t.test('CSV includes all filtered rows, WIB and escaped spreadsheet input', async () => {
    const data = await load();
    const csv = dashboardCsv(data.rows, data.selectedDate);
    assert.equal(csv.split('\r\n').length, 5);
    assert.match(csv, /"08\.15"/);
    const dangerous = { ...data.rows[0], profile: { full_name: '=HYPERLINK("x")', nip: '001' } };
    assert.match(dashboardCsv([dangerous], data.selectedDate), /"'=HYPERLINK\(""x""\)"/);
  });
  await t.test('invalid date and department fail explicitly', async () => {
    for (const query of ['date=2026-02-30', 'date=garbage', 'date=2026-12-19', 'department=missing']) {
      await assert.rejects(load(query), RangeError);
    }
  });
  await t.test('empty database scope renders a clear empty state', async () => {
    await pg.query('UPDATE profiles SET is_active = false');
    const data = await load();
    assert.equal(data.rows.length, 0);
    assert.equal(data.totalActiveEmployees, 0);
    const output = html(data);
    assert.match(output, /Belum ada karyawan aktif/);
    assert.match(output, /Belum ada data kehadiran/);
    assert.doesNotMatch(output, /class="distribution-bar"/);
  });
});

test('dashboard pagination reads beyond Supabase response limits and rejects query failures', async () => {
  const employees = Array.from({ length: 1003 }, (_, i) => ({ id: uid(i), nip: `${i}`, full_name: `Employee ${i}` }));
  const requests = [];
  function database(failTable) {
    return { from(table) {
      let start = 0;
      const query = new Proxy({}, { get: (_, key) => {
        if (key === 'then') return resolve => {
          requests.push([table, start]);
          resolve({ data: table === 'profiles' ? employees.slice(start, start + 200)
            : table === 'settings' ? { work_days: [1, 2, 3, 4, 5], office_radius_m: 100 }
            : table === 'holidays' ? null : [], count: table === 'profiles' ? employees.length : 0,
          error: table === failTable ? new Error('Database unavailable') : null });
        };
        return (...args) => { if (key === 'range') start = args[0]; return query; };
      } });
      return query;
    } };
  }
  const data = await loadDashboard(database(), new URLSearchParams(), now);
  assert.equal(data.totalActiveEmployees, 1003);
  assert.equal(data.summary.belumPresensi, 1003);
  assert.deepEqual(requests.filter(([table]) => table === 'profiles').map(([, start]) => start), [0, 200, 400, 600, 800, 1000]);
  await assert.rejects(loadDashboard(database('holidays'), new URLSearchParams(), now), /Database unavailable/);
});
