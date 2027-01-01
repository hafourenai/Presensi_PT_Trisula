import { json } from '@sveltejs/kit';
import { supabaseAdmin } from '$lib/server/admin.js';

function audienceFor(user, profile) {
  if (!user?.id || !['administrator', 'admin_hr'].includes(profile?.role)) return null;
  const roles = profile.role === 'administrator' ? ['admin_hr', 'administrator'] : ['admin_hr'];
  return `user_id.eq.${user.id},${roles.map(role => `and(user_id.is.null,target_role.eq.${role})`).join(',')}`;
}

export async function PATCH({ locals }) {
  const { user, profile } = await locals.safeGetSession();
  const audience = audienceFor(user, profile);
  if (!audience) return json({ error: 'Akses admin diperlukan.' }, { status: 403 });
  const { error } = await supabaseAdmin.from('notifications').update({ is_read: true }).or(audience).eq('is_read', false);
  if (error) {
    console.error('Gagal menandai notifikasi sudah dibaca:', error);
    return json({ error: 'Notifikasi tidak dapat diperbarui.' }, { status: 500 });
  }
  return json({ success: true });
}

export async function DELETE({ locals }) {
  const { user, profile } = await locals.safeGetSession();
  const audience = audienceFor(user, profile);
  if (!audience) return json({ error: 'Akses admin diperlukan.' }, { status: 403 });
  const { error } = await supabaseAdmin.from('notifications').delete().or(audience);
  if (error) {
    console.error('Gagal membersihkan notifikasi admin:', error);
    return json({ error: 'Notifikasi tidak dapat dibersihkan.' }, { status: 500 });
  }
  return json({ success: true });
}
