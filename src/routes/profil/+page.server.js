import { fail } from '@sveltejs/kit';
import { randomUUID } from 'node:crypto';
import { supabaseAdmin } from '$lib/server/admin.js';
import { isOwnedAvatarPath, isValidProfilePhoto, MAX_PROFILE_PHOTO_BYTES } from '$lib/profile-photo.js';
import { createAuditLog } from '$lib/server/audit.js';
import { createNotification } from '$lib/server/notifications.js';
import { createPasswordRequest, getLatestPasswordResetNotice, hasPendingPasswordRequest } from '$lib/server/password-requests.js';

export const load = async ({ locals }) => {
  const { user, profile } = await locals.safeGetSession();
  const canRequestPasswordChange = ['karyawan', 'admin_hr'].includes(profile?.role);
  const [hasPendingPassword, resetNotice, latestPasswordNotice] = await Promise.all([
    canRequestPasswordChange ? hasPendingPasswordRequest({ db: supabaseAdmin, userId: user.id }) : false,
    canRequestPasswordChange && profile?.must_change_password
      ? getLatestPasswordResetNotice({ db: supabaseAdmin, userId: user.id, mustChangePassword: true })
      : null,
    canRequestPasswordChange
      ? supabaseAdmin.from('notifications').select('*').eq('user_id', user.id)
          .in('type', ['password_reset', 'password_request_rejected'])
          .order('created_at', { ascending: false }).limit(1).maybeSingle()
      : Promise.resolve({ data: null })
  ]);

  return {
    profile,
    canRequestPasswordChange,
    hasPendingPassword,
    passwordNotice: latestPasswordNotice?.data || resetNotice
  };
};

export const actions = {
  deletePhoto: async ({ locals }) => {
    const { user, profile } = await locals.safeGetSession();
    if (!user || profile?.role !== 'karyawan' || !profile.is_active) {
      return fail(403, { errorPhoto: 'Hanya karyawan aktif yang dapat menghapus foto profil.' });
    }
    const { data: current, error: readError } = await supabaseAdmin.from('profiles')
      .select('photo_path').eq('id', user.id).single();
    if (readError) return fail(500, { errorPhoto: 'Foto profil gagal diperiksa.' });
    if (!isOwnedAvatarPath(current?.photo_path, user.id)) {
      return fail(400, { errorPhoto: 'Tidak ada foto profil yang dapat dihapus.' });
    }
    const { error: updateError } = await supabaseAdmin.from('profiles')
      .update({ photo_path: null, updated_at: new Date().toISOString() })
      .eq('id', user.id);
    if (updateError) return fail(500, { errorPhoto: 'Foto profil gagal dihapus.' });
    supabaseAdmin.invalidateCache?.('profiles');
    await supabaseAdmin.storage.from('avatars').remove([current.photo_path]);
    await createAuditLog({ actorId: user.id, action: 'delete_profile_photo', targetType: 'profiles', targetId: user.id });
    return { successDeletePhoto: true };
  },

  uploadPhoto: async ({ request, locals }) => {
    const { user, profile } = await locals.safeGetSession();
    if (!user || profile?.role !== 'karyawan' || !profile.is_active) {
      return fail(403, { errorPhoto: 'Hanya karyawan aktif yang dapat mengubah foto profil.' });
    }

    const formData = await request.formData();
    const file = formData.get('photo');
    if (!file || typeof file.arrayBuffer !== 'function' || file.size > MAX_PROFILE_PHOTO_BYTES) {
      return fail(400, { errorPhoto: 'Pilih foto JPEG berukuran maksimal 5 MB.' });
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!isValidProfilePhoto(file, bytes)) {
      return fail(400, { errorPhoto: 'Berkas harus berupa foto JPEG yang valid, maksimal 5 MB.' });
    }

    const path = `${user.id}/${randomUUID()}.jpg`;
    const { error: uploadError } = await supabaseAdmin.storage.from('avatars').upload(path, bytes, {
      contentType: 'image/jpeg', cacheControl: '60', upsert: false
    });
    if (uploadError) return fail(500, { errorPhoto: 'Foto profil gagal diunggah.' });

    const { error: updateError } = await supabaseAdmin.from('profiles')
      .update({ photo_path: path, updated_at: new Date().toISOString() })
      .eq('id', user.id);
    if (updateError) {
      await supabaseAdmin.storage.from('avatars').remove([path]);
      return fail(500, { errorPhoto: 'Foto profil gagal disimpan.' });
    }

    supabaseAdmin.invalidateCache?.('profiles');
    if (isOwnedAvatarPath(profile.photo_path, user.id)) {
      await supabaseAdmin.storage.from('avatars').remove([profile.photo_path]);
    }
    await createAuditLog({ actorId: user.id, action: 'update_profile_photo', targetType: 'profiles', targetId: user.id });
    return { successPhoto: true };
  },

  updateBiodata: async ({ request, locals }) => {
    const { user } = await locals.safeGetSession();
    const formData = await request.formData();
    const phone = String(formData.get('phone') || '').trim();
    const address = String(formData.get('address') || '').trim();

    const { error } = await supabaseAdmin
      .from('profiles')
      .update({
        phone: phone || null,
        address: address || null,
        updated_at: new Date().toISOString()
      })
      .eq('id', user.id);

    if (error) {
      return fail(500, { error: 'Gagal memperbarui biodata.' });
    }

    await createAuditLog({
      actorId: user.id,
      action: 'update_biodata',
      targetType: 'profiles',
      targetId: user.id
    });

    return { successBiodata: true };
  },

  requestPasswordChange: async ({ request, locals, getClientAddress }) => {
    const { user, profile } = await locals.safeGetSession();
    if (!user || !profile) return fail(401, { errorPassword: 'Sesi login tidak ditemukan.' });
    if (!['karyawan', 'admin_hr'].includes(profile.role)) {
      return fail(403, { errorPassword: 'Alur permintaan ganti password hanya tersedia untuk karyawan dan admin HR.' });
    }
    const formData = await request.formData();
    try {
      await createPasswordRequest({
        db: supabaseAdmin,
        createNotification,
        requestType: 'change',
        userId: user.id,
        deviceId: String(formData.get('device_id') || '').trim(),
        reason: String(formData.get('reason') || '').trim(),
        requestIp: getClientAddress?.() || null
      });
      return { successPasswordRequest: true };
    } catch (error) {
      return fail(400, { errorPassword: error.message });
    }
  },

  updatePassword: async ({ request, locals }) => {
    const { user, profile } = await locals.safeGetSession();
    if (!user || !profile) return fail(401, { errorPassword: 'Sesi login tidak ditemukan.' });
    if (['karyawan', 'admin_hr'].includes(profile.role)) {
      return fail(403, { errorPassword: 'Gunakan Ajukan Ganti Password dari Perangkat Utama Anda.' });
    }
    const formData = await request.formData();
    const password = String(formData.get('password') || '');
    const confirmPassword = String(formData.get('confirmPassword') || '');

    if (!password || password.length < 8) {
      return fail(400, { errorPassword: 'Kata sandi minimal 8 karakter.' });
    }
    if (password !== confirmPassword) {
      return fail(400, { errorPassword: 'Konfirmasi kata sandi tidak cocok.' });
    }

    const { error } = await supabaseAdmin.auth.admin.updateUserById(user.id, {
      password
    });

    if (error) {
      return fail(500, { errorPassword: 'Gagal memperbarui kata sandi.' });
    }

    await createAuditLog({
      actorId: user.id,
      action: 'change_password',
      targetType: 'auth',
      targetId: user.id
    });

    return { successPassword: true };
  }
};
