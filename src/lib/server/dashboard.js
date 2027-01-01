import { buildDashboard } from '../dashboard.js';

// Supabase limits each response; paginate so the totals include every employee.
async function readAll(makeQuery) {
  const rows = [];
  for (;;) {
    const { data, error, count } = await makeQuery().range(rows.length, rows.length + 499);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data?.length || (count != null ? rows.length >= count : data.length < 500)) return rows;
  }
}

export async function loadDashboard(db, params, now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(now);
  const selectedDate = params.get('date') || today;
  const parsed = new Date(`${selectedDate}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(selectedDate) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== selectedDate) {
    throw new RangeError('Tanggal tidak valid.');
  }
  if (selectedDate > today) throw new RangeError('Pilih tanggal hari ini atau sebelumnya.');
  const monthStart = `${today.slice(0, 7)}-01`;
  const [employees, attendances, monthlyLate, departments, settingsResult, holidayResult] = await Promise.all([
    readAll(() => db.from('profiles')
      .select('id, nip, full_name, department_id, photo_path, updated_at', { count: 'exact' })
      .eq('role', 'karyawan').eq('is_active', true).order('id')),
    readAll(() => db.from('attendances')
      .select('id, user_id, status, check_in_at, check_out_at, check_in_distance_m, check_out_distance_m, late_minutes', { count: 'exact' })
      .eq('work_date', selectedDate).order('id')),
    readAll(() => db.from('attendances').select('id, user_id, late_minutes', { count: 'exact' })
      .gte('work_date', monthStart).lte('work_date', today).eq('status', 'terlambat').order('id')),
    readAll(() => db.from('departments').select('id, name', { count: 'exact' }).order('id')),
    db.from('settings').select('office_radius_m, work_days').eq('id', 1).single(),
    db.from('holidays').select('name').eq('holiday_date', selectedDate).maybeSingle()
  ]);
  if (settingsResult.error) throw settingsResult.error;
  if (holidayResult.error) throw holidayResult.error;
  if (!settingsResult.data?.work_days?.length || !(settingsResult.data.office_radius_m > 0)) {
    throw new Error('Pengaturan hari kerja atau radius belum tersedia.');
  }
  const departmentId = params.get('department') || '';
  if (departmentId && departmentId !== 'unassigned' && !departments.some(item => item.id === departmentId)) {
    throw new RangeError('Departemen tidak ditemukan.');
  }
  return {
    today, selectedDate, monthStart, departmentId,
    departments: departments.toSorted((a, b) => a.name.localeCompare(b.name, 'id-ID')),
    ...buildDashboard({ employees, attendances, monthlyLate, departments,
      settings: settingsResult.data, holiday: holidayResult.data, selectedDate, departmentId })
  };
}
