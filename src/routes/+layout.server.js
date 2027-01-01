import { supabaseAdmin } from '$lib/server/admin.js';
import { getPendingPasswordRequestCount } from '$lib/server/password-requests.js';

export const load = async ({ locals }) => {
  const { session, user, profile } = await locals.safeGetSession();
  let adminNotifications = { unreadCount: 0, alerts: [] };
  let pendingPasswordRequestCount = 0;

  if (user && profile?.role === 'administrator') {
    try {
      pendingPasswordRequestCount = await getPendingPasswordRequestCount({ db: supabaseAdmin });
    } catch (error) {
      console.error('Gagal memuat jumlah permintaan password pending:', error);
    }
  }

  if (user && ['administrator', 'admin_hr'].includes(profile?.role)) {
    const targetFilter = profile.role === 'administrator'
      ? `target_role.eq.admin_hr,target_role.eq.administrator,user_id.eq.${user.id}`
      : `target_role.eq.admin_hr,user_id.eq.${user.id}`;
    const [unreadResult, alertsResult, badgeResult] = await Promise.all([
      supabaseAdmin
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .or(targetFilter)
        .eq('is_read', false),
      supabaseAdmin
        .from('notifications')
        .select('id, title, message, type, is_read, created_at')
        .or(targetFilter)
        .eq('is_read', false)
        .order('created_at', { ascending: false })
        .limit(8),
      supabaseAdmin
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .or(targetFilter)
        .eq('is_read', false)
    ]);

    const failedResult = unreadResult.error ? unreadResult : alertsResult.error ? alertsResult : badgeResult;
    if (failedResult.error) {
      console.error('Gagal memuat notifikasi admin:', failedResult.error);
      throw new Error('Notifikasi admin tidak dapat dimuat. Silakan muat ulang halaman.');
    }

    adminNotifications = {
      unreadCount: unreadResult.count || 0,
      alerts: alertsResult.data || [],
      unreadBadgeCount: badgeResult.count || 0
    };
  }

  return {
    session,
    user,
    profile,
    adminNotifications,
    pendingPasswordRequestCount
  };
};
