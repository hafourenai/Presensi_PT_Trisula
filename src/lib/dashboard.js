export const statusLabels = {
  belum_presensi: 'Belum presensi', terlambat: 'Terlambat', tepat_waktu: 'Tepat waktu',
  tidak_hadir: 'Tidak hadir', hari_libur: 'Hari libur'
};
const statusOrder = { belum_presensi: 0, terlambat: 1, tepat_waktu: 2, tidak_hadir: 3, hari_libur: 4 };

export function buildDashboard({ employees, attendances, monthlyLate, departments, settings, holiday, selectedDate, departmentId }) {
  const weekday = new Date(`${selectedDate}T12:00:00+07:00`).getUTCDay() || 7;
  const isHoliday = Boolean(holiday) || !settings.work_days.includes(weekday);
  const holidayName = holiday?.name || (isHoliday ? 'Di luar jadwal hari kerja' : '');
  const departmentNames = new Map(departments.map(item => [item.id, item.name]));
  const records = new Map(attendances.map(item => [item.user_id, item]));
  const rows = employees
    .filter(employee => !departmentId || (departmentId === 'unassigned' ? !employee.department_id : employee.department_id === departmentId))
    .map(employee => {
      const record = records.get(employee.id);
      const outsideRadius = [record?.check_in_distance_m, record?.check_out_distance_m]
        .some(distance => distance != null && distance > settings.office_radius_m);
      return {
        id: employee.id, profile: employee,
        department: departmentNames.get(employee.department_id) || 'Tanpa departemen',
        status: record?.status || (isHoliday ? 'hari_libur' : 'belum_presensi'),
        check_in_at: record?.check_in_at || null, check_out_at: record?.check_out_at || null,
        late_minutes: record?.late_minutes || 0, outsideRadius,
        location: outsideRadius ? 'Di luar radius GPS' : record?.check_in_distance_m != null || record?.check_out_distance_m != null
          ? 'Dalam radius kantor' : 'Belum ada data lokasi'
      };
    })
    .sort((a, b) => statusOrder[a.status] - statusOrder[b.status] || a.profile.full_name.localeCompare(b.profile.full_name, 'id-ID'));
  const count = status => rows.filter(row => row.status === status).length;
  const summary = {
    hadirTepatWaktu: count('tepat_waktu'), terlambat: count('terlambat'),
    totalHadir: count('tepat_waktu') + count('terlambat'), belumPresensi: count('belum_presensi'),
    tidakHadir: count('tidak_hadir'), diLuarRadius: rows.filter(row => row.outsideRadius).length
  };
  const employeeMap = new Map(rows.map(row => [row.id, row]));
  const lateCounts = new Map();
  for (const item of monthlyLate) {
    const employee = employeeMap.get(item.user_id);
    if (!employee) continue;
    const entry = lateCounts.get(item.user_id) || {
      id: item.user_id, name: employee.profile.full_name, department: employee.department, count: 0, totalMinutes: 0
    };
    entry.count++;
    entry.totalMinutes += item.late_minutes || 0;
    lateCounts.set(item.user_id, entry);
  }
  const topLateList = [...lateCounts.values()]
    .sort((a, b) => b.count - a.count || b.totalMinutes - a.totalMinutes || a.name.localeCompare(b.name, 'id-ID'))
    .slice(0, 3);
  return { rows, summary, totalActiveEmployees: rows.length, topLateList, isHoliday, holidayName };
}

const clock = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export function attendanceTime(value) { return value ? clock.format(new Date(value)) : '—'; }

export function dashboardCsv(rows, selectedDate) {
  const cell = value => {
    const text = String(value ?? '');
    const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const lines = [
    ['Tanggal', 'Nama', 'NIP', 'Departemen', 'Status', 'Masuk (WIB)', 'Pulang (WIB)', 'Lokasi'],
    ...rows.map(row => [selectedDate, row.profile.full_name, row.profile.nip, row.department,
      statusLabels[row.status], attendanceTime(row.check_in_at), attendanceTime(row.check_out_at), row.location])
  ];
  return '\uFEFF' + lines.map(line => line.map(cell).join(',')).join('\r\n');
}
