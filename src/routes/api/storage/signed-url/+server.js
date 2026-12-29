import { json } from '@sveltejs/kit';
import { supabaseAdmin } from '$lib/server/admin.js';

export async function GET({ url, locals }) {
  const { user, profile } = await locals.safeGetSession();
  if (!user || !profile || !profile.is_active) {
    return json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!['administrator', 'admin_hr', 'karyawan'].includes(profile.role)) {
    return json({ success: false, message: 'Akses ditolak.' }, { status: 403 });
  }

  const path = url.searchParams.get('path');
  const bucket = url.searchParams.get('bucket') || 'attendance-photos';

  const match = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(\d{4}-\d{2}-\d{2})\/(in|out)\.jpg$/i.exec(path || '');
  if (bucket !== 'attendance-photos' || !match) {
    return json({ success: false, message: 'Bucket atau path foto tidak valid.' }, { status: 400 });
  }
  // Reject cross-user employee requests before looking up attendance records.
  if (profile.role === 'karyawan' && !path.startsWith(`${user.id}/`)) {
    return json({ success: false, message: 'Akses ditolak.' }, { status: 403 });
  }

  const ownerId = match[1];
  const { data: attendance, error: attendanceError } = await supabaseAdmin
    .from('attendances').select('id').eq('user_id', ownerId).eq('work_date', match[2])
    .eq(match[3] === 'in' ? 'check_in_photo' : 'check_out_photo', path).maybeSingle();
  if (attendanceError) return json({ success: false, message: 'Akses foto tidak dapat diverifikasi.' }, { status: 500 });
  if (!attendance) return json({ success: false, message: 'Foto tidak ditemukan.' }, { status: 404 });
  if (profile.role === 'admin_hr') {
    const { data: owner, error: ownerError } = await supabaseAdmin.from('profiles').select('role').eq('id', ownerId).maybeSingle();
    if (ownerError || !owner || owner.role === 'administrator') {
      return json({ success: false, message: 'Akses ditolak.' }, { status: 403 });
    }
  }

  // Generate signed URL berumur pendek (60 detik)
  const { data, error } = await supabaseAdmin.storage
    .from(bucket)
    .createSignedUrl(path, 60);

  if (error || !data?.signedUrl) {
    return json({ success: false, message: 'Foto tidak ditemukan atau sudah dihapus.' }, { status: 404 });
  }

  return json({ success: true, url: data.signedUrl });
}
