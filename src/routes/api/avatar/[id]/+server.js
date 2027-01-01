import { supabaseAdmin } from '$lib/server/admin.js';
import { isOwnedAvatarPath } from '$lib/profile-photo.js';

export async function GET({ params, locals, url }) {
  const { user, profile: actor } = await locals.safeGetSession();
  if (!user || !actor?.is_active) return new Response(null, { status: 401 });
  if (actor.role === 'karyawan' && params.id !== user.id) return new Response(null, { status: 403 });
  if (!['karyawan', 'admin_hr', 'administrator'].includes(actor.role)) return new Response(null, { status: 403 });

  const { data: owner, error } = await supabaseAdmin.from('profiles')
    .select('role, photo_path').eq('id', params.id).maybeSingle();
  if (error) return new Response(null, { status: 500 });
  if (!owner || !isOwnedAvatarPath(owner.photo_path, params.id)) return new Response(null, { status: 404 });
  if (actor.role === 'admin_hr' && owner.role === 'administrator') return new Response(null, { status: 403 });

  if (url?.searchParams.get('edit') === '1') {
    if (actor.role !== 'karyawan' || params.id !== user.id) return new Response(null, { status: 403 });
    const { data: photo, error: downloadError } = await supabaseAdmin.storage.from('avatars').download(owner.photo_path);
    if (downloadError || !photo) return new Response(null, { status: 404 });
    return new Response(photo, {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
    });
  }

  const { data, error: signError } = await supabaseAdmin.storage.from('avatars')
    .createSignedUrl(owner.photo_path, 60);
  if (signError || !data?.signedUrl) return new Response(null, { status: 404 });
  return new Response(null, {
    status: 302,
    headers: { Location: data.signedUrl, 'Cache-Control': 'private, max-age=30' }
  });
}
