const layouts = {
  '/presensi/mobile': 'mobile', '/presensi': 'attendance', '/riwayat': 'history',
  '/profil': 'profile', '/admin/dashboard': 'dashboard', '/admin/akun': 'accounts',
  '/admin/karyawan': 'employees', '/admin/laporan': 'reports',
  '/admin/audit-log': 'audit', '/admin/pengaturan': 'settings'
};

export function skeletonLayout(pathname = '') {
  const path = pathname.replace(/\/+$/, '');
  if (/^\/admin\/karyawan\/[^/]+$/.test(path)) return 'employee-detail';
  return layouts[path] || 'fallback';
}
