import { error } from '@sveltejs/kit';
import { supabaseAdmin } from '$lib/server/admin.js';
import { loadDashboard } from '$lib/server/dashboard.js';

export const load = async ({ url }) => {
  try {
    return await loadDashboard(supabaseAdmin, url.searchParams);
  } catch (cause) {
    if (cause instanceof RangeError) error(400, cause.message);
    console.error('Gagal memuat dashboard presensi:', cause);
    error(500, 'Data dashboard presensi tidak dapat dimuat. Silakan muat ulang halaman.');
  }
};
