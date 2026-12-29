import assert from 'node:assert/strict';
import { test } from 'node:test';
import { skeletonLayout } from '../src/lib/skeleton-layout.js';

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
