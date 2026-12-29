import { supabaseAdmin } from '$lib/server/admin.js';

export const load = async ({ locals }) => {
  const { user, profile } = await locals.safeGetSession();

  // Ambil data hari ini (WIB)
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta'
  }).format(new Date());

  const [attendanceResult, settingsResult] = await Promise.all([
    supabaseAdmin
      .from('attendances')
      .select('*')
      .eq('user_id', user.id)
      .eq('work_date', today)
      .maybeSingle(),
    supabaseAdmin.from('settings').select('*').eq('id', 1).single()
  ]);

  if (attendanceResult.error || settingsResult.error || !settingsResult.data) {
    console.error('Gagal memuat data presensi hari ini:', attendanceResult.error || settingsResult.error);
    throw new Error('Data presensi hari ini tidak dapat dimuat. Silakan muat ulang halaman.');
  }

  const attendance = attendanceResult.data;
  const settings = settingsResult.data;

  // Tentukan lokasi target (prioritas profil khusus, fallback settings kantor)
  const office_lat = profile?.work_lat ?? settings.office_lat;
  const office_lng = profile?.work_lng ?? settings.office_lng;
  const office_radius_m = profile?.work_radius_m ?? (settings.office_radius_m ?? 100);
  if (
    !profile ||
    !Number.isFinite(office_lat) || office_lat < -90 || office_lat > 90 ||
    !Number.isFinite(office_lng) || office_lng < -180 || office_lng > 180 ||
    !Number.isFinite(office_radius_m) || office_radius_m <= 0
  ) {
    throw new Error('Lokasi presensi tidak dapat diverifikasi. Hubungi administrator.');
  }
  const location_name = profile?.work_location_name || 'Kantor Pusat';

  return {
    today,
    serverNow: Date.now(),
    attendance,
    settings: {
      work_start: settings?.work_start || '08:00',
      work_end: settings?.work_end || '16:00',
      office_lat,
      office_lng,
      office_radius_m,
      late_tolerance_min: settings?.late_tolerance_min || 0,
      location_name,
      is_custom_location: !!(profile?.work_lat && profile?.work_lng)
    }
  };
};
