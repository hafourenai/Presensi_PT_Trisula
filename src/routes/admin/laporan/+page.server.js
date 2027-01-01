import { supabaseAdmin } from '$lib/server/admin.js';

export const load = async ({ url }) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

  const startDate = url.searchParams.get('startDate') || `${today.slice(0, 7)}-01`;
  const endDate = url.searchParams.get('endDate') || today;
  const employeeId = url.searchParams.get('employeeId') || '';
  const status = url.searchParams.get('status') || '';
  const outsideOnly = url.searchParams.get('outsideOnly') === 'true';

  // Query presensi untuk satu Head Office.
  let query = supabaseAdmin
    .from('attendances')
    .select('*, profile:profiles(id, nip, full_name, role, position)')
    .gte('work_date', startDate)
    .lte('work_date', endDate)
    .order('work_date', { ascending: false });

  if (employeeId) {
    query = query.eq('user_id', employeeId);
  }

  if (status) {
    query = query.eq('status', status);
  }

  const results = await Promise.all([
    supabaseAdmin.from('profiles').select('id, nip, full_name, role, position').order('full_name'),
    supabaseAdmin.from('settings').select('office_radius_m').eq('id', 1).single(),
    query
  ]);

  const failedResult = results.find((result) => result.error);
  if (failedResult) {
    console.error('Gagal memuat data laporan presensi:', failedResult.error);
    throw new Error('Data laporan presensi tidak dapat dimuat. Silakan muat ulang halaman.');
  }

  const [{ data: employees }, { data: settings }, { data: list }] = results;
  const radiusM = settings?.office_radius_m || 100;
  let attendances = list || [];

  // Filter di luar radius (check-in atau check-out melampaui radius batas)
  if (outsideOnly) {
    attendances = attendances.filter(
      (r) =>
        (r.check_in_distance_m !== null && r.check_in_distance_m > radiusM) ||
        (r.check_out_distance_m !== null && r.check_out_distance_m > radiusM)
    );
  }

  // Agregasi Rekap per Karyawan (FR-L4)
  const recapMap = new Map();

  for (const r of attendances) {
    const uid = r.user_id;
    if (!recapMap.has(uid)) {
      recapMap.set(uid, {
        userId: uid,
        nip: r.profile?.nip || '-',
        fullName: r.profile?.full_name || 'Tanpa Nama',
        position: r.profile?.position || '-',
        totalDays: 0,
        presentCount: 0,
        onTimeCount: 0,
        lateCount: 0,
        totalLateMinutes: 0,
        absentCount: 0,
        earlyLeaveCount: 0,
        totalEarlyLeaveMinutes: 0,
        outsideRadiusCount: 0
      });
    }

    const row = recapMap.get(uid);
    row.totalDays += 1;

    if (r.status === 'tepat_waktu') {
      row.presentCount += 1;
      row.onTimeCount += 1;
    } else if (r.status === 'terlambat') {
      row.presentCount += 1;
      row.lateCount += 1;
      row.totalLateMinutes += r.late_minutes || 0;
    } else if (r.status === 'tidak_hadir') {
      row.absentCount += 1;
    }

    if (r.early_leave_minutes && r.early_leave_minutes > 0) {
      row.earlyLeaveCount += 1;
      row.totalEarlyLeaveMinutes += r.early_leave_minutes;
    }

    const isOutside =
      (r.check_in_distance_m !== null && r.check_in_distance_m > radiusM) ||
      (r.check_out_distance_m !== null && r.check_out_distance_m > radiusM);
    if (isOutside) {
      row.outsideRadiusCount += 1;
    }
  }

  const recap = Array.from(recapMap.values()).map((row) => ({
    ...row,
    attendanceRate: row.totalDays > 0 ? Math.round((row.presentCount / row.totalDays) * 100) : 0
  }));

  return {
    attendances,
    recap,
    employees: employees || [],
    filters: {
      startDate,
      endDate,
      employeeId,
      status,
      outsideOnly
    },
    radiusM
  };
};
