import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { skeletonLayout } from '../src/lib/skeleton-layout.js';

test('dashboard skeleton mirrors dashboard cards, six-column table, and right panels', async () => {
  const skeleton = await readFile(new URL('../src/lib/components/PageSkeleton.svelte', import.meta.url), 'utf8');
  const dashboard = await readFile(new URL('../src/routes/admin/dashboard/+page.svelte', import.meta.url), 'utf8');
  assert.match(skeleton, /class="metrics dashboard-metrics"/);
  assert.match(skeleton, /class="dashboard-heading-skeleton"/);
  assert.match(skeleton, /class="dashboard-filter-row"/);
  assert.match(skeleton, /grid-template-columns: 8fr 4fr/);
  assert.match(skeleton, /dashboard-table-row \{[^}]*grid-template-columns: 2fr 1\.2fr \.6fr \.6fr 1fr \.7fr/);
  assert.match(dashboard, /<th scope="col">Karyawan<\/th><th scope="col">Status<\/th>/);
  assert.doesNotMatch(dashboard, /<th scope="col">Departemen<\/th>/);
});

test('navigation skeleton matches exact destination routes including detail pages', () => {
  const expected = {
    '/presensi/mobile': 'mobile', '/presensi': 'attendance', '/riwayat': 'history',
    '/profil': 'profile', '/admin/dashboard': 'dashboard', '/admin/akun': 'accounts',
    '/admin/karyawan': 'employees', '/admin/karyawan/employee-id': 'employee-detail',
    '/admin/laporan': 'reports', '/admin/audit-log': 'audit', '/admin/pengaturan': 'settings',
    '/login': 'fallback', '/ganti-password': 'fallback', '/unknown': 'fallback'
  };
  for (const [path, layout] of Object.entries(expected)) assert.equal(skeletonLayout(path), layout);
  assert.equal(skeletonLayout('/admin/karyawan/'), 'employees');
  assert.equal(skeletonLayout(undefined), 'fallback');
  assert.equal(skeletonLayout('/admin/karyawan-other'), 'fallback');
});
