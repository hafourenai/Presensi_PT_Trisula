import { supabaseAdmin } from '$lib/server/admin.js';
import { monthRange } from '$lib/month-range.js';

export const load = async ({ locals, url }) => {
  const { user } = await locals.safeGetSession();

  const currentMonth = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()).slice(0, 7);
  const { month: monthParam, startDate, nextMonthStart } = monthRange(url.searchParams.get('bulan'), currentMonth);

  // Ambil data presensi user pada bulan terpilih
  const { data: list, error } = await supabaseAdmin
    .from('attendances')
    .select('*')
    .eq('user_id', user.id)
    .gte('work_date', startDate)
    .lt('work_date', nextMonthStart)
    .order('work_date', { ascending: false });

  if (error) {
    console.error('Gagal memuat riwayat presensi:', error);
    throw new Error('Riwayat presensi tidak dapat dimuat. Silakan muat ulang halaman.');
  }

  const records = list || [];

  // Hitung ringkasan
  const totalHadir = records.filter(r => r.status === 'tepat_waktu').length;
  const totalTerlambat = records.filter(r => r.status === 'terlambat').length;
  const totalTidakHadir = records.filter(r => r.status === 'tidak_hadir').length;

  return {
    monthParam,
    records,
    summary: {
      totalHadir,
      totalTerlambat,
      totalTidakHadir,
      totalSemua: records.length
    }
  };
};
