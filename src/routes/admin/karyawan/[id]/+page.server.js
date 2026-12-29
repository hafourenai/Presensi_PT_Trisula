import { error, fail, redirect } from '@sveltejs/kit';
import { supabaseAdmin } from '$lib/server/admin.js';
import { createAuditLog } from '$lib/server/audit.js';
import { createNotification } from '$lib/server/notifications.js';
import { clearVerifiedAuthCache } from '$lib/server/auth-cache.js';
import { forceResetPasswordByAdmin } from '$lib/server/password-requests.js';

async function targetCanBeManaged(id) {
  const { data, error } = await supabaseAdmin.from('profiles').select('role').eq('id', id).single();
  return !error && data && data.role !== 'administrator';
}

export const load = async ({ params, locals }) => {
  const { profile: actor } = await locals.safeGetSession();
  const id = params.id;

  // Profil Karyawan
  const { data: employee, error: empErr } = await supabaseAdmin
    .from('profiles')
    .select('*, department:departments(name)')
    .eq('id', id)
    .single();

  if (empErr || !employee) {
    throw error(404, 'Karyawan tidak ditemukan.');
  }

  // Departemen List
  const { data: departments } = await supabaseAdmin
    .from('departments')
    .select('*')
    .order('name', { ascending: true });

  // 10 Riwayat Presensi Terakhir
  const { data: recentAttendances } = await supabaseAdmin
    .from('attendances')
    .select('*')
    .eq('user_id', id)
    .order('work_date', { ascending: false })
    .limit(10);

  // Daftar Perangkat Terdaftar (Anti-Joki)
  const { data: devices } = await supabaseAdmin
    .from('user_devices')
    .select('*')
    .eq('user_id', id)
    .order('is_trusted', { ascending: false })
    .order('last_used_at', { ascending: false });

  return {
    employee,
    isAdministrator: actor?.role === 'administrator',
    departments: departments || [],
    recentAttendances: recentAttendances || [],
    devices: devices || []
  };
};

export const actions = {
  updateStatus: async ({ params, request, locals }) => {
    const { user, profile: actor } = await locals.safeGetSession();
    if (!user || !actor || !['administrator', 'admin_hr'].includes(actor.role)) {
      return fail(403, { error: 'Akses ditolak.' });
    }

    const id = params.id;
    const formData = await request.formData();
    const isActive = formData.get('is_active') === 'true';

    // Cek target
    if (!await targetCanBeManaged(id)) {
      return fail(403, { error: 'Anda tidak dapat mengubah akun Administrator.' });
    }

    const { error: updErr } = await supabaseAdmin
      .from('profiles')
      .update({ is_active: isActive, updated_at: new Date().toISOString() })
      .eq('id', id);

    if (updErr) {
      return fail(500, { error: 'Gagal memperbarui status akun.' });
    }

    await createAuditLog({
      actorId: user.id,
      action: isActive ? 'activate_account' : 'deactivate_account',
      targetType: 'profiles',
      targetId: id
    });

    return { successStatus: true };
  },

  resetPassword: async ({ params, locals }) => {
    const { user, profile: actor } = await locals.safeGetSession();
    if (!user || actor?.role !== 'administrator') {
      return fail(403, { errorReset: 'Hanya Administrator yang dapat mereset password.' });
    }

    try {
      await forceResetPasswordByAdmin({
        deps: {
          db: supabaseAdmin,
          authAdmin: supabaseAdmin.auth.admin,
          createNotification,
          createAuditLog,
          invalidateAuthCache: () => clearVerifiedAuthCache(),
          invalidateProfileCache: () => supabaseAdmin.invalidateCache?.('profiles')
        },
        actor,
        userId: params.id,
        adminNote: 'Direset langsung oleh administrator dari halaman detail akun'
      });
      return { successReset: true };
    } catch (error) {
      return fail(400, { errorReset: error.message });
    }
  },

  updateLocation: async ({ params, request, locals }) => {
    const { user, profile: actor } = await locals.safeGetSession();
    if (!user || !actor || !['administrator', 'admin_hr'].includes(actor.role)) {
      return fail(403, { errorLocation: 'Akses ditolak.' });
    }

    const id = params.id;
    if (!await targetCanBeManaged(id)) return fail(403, { errorLocation: 'Akun target tidak dapat dikelola melalui alur ini.' });
    const formData = await request.formData();
    const work_location_name = String(formData.get('work_location_name') || '').trim() || null;
    const work_lat = formData.get('work_lat') ? parseFloat(String(formData.get('work_lat'))) : null;
    const work_lng = formData.get('work_lng') ? parseFloat(String(formData.get('work_lng'))) : null;
    const work_radius_m = formData.get('work_radius_m') ? parseInt(String(formData.get('work_radius_m')), 10) : null;

    if ((work_lat !== null && work_lng === null) || (work_lat === null && work_lng !== null)) {
      return fail(400, { errorLocation: 'Latitude dan Longitude harus diisi berpasangan atau dikosongkan keduanya.' });
    }

    const { error: updErr } = await supabaseAdmin
      .from('profiles')
      .update({
        work_location_name,
        work_lat,
        work_lng,
        work_radius_m,
        updated_at: new Date().toISOString()
      })
      .eq('id', id);

    if (updErr) {
      return fail(500, { errorLocation: `Gagal memperbarui lokasi kerja: ${updErr.message}` });
    }

    await createAuditLog({
      actorId: user.id,
      action: 'update_employee_work_location',
      targetType: 'profiles',
      targetId: id,
      detail: { work_location_name, work_lat, work_lng, work_radius_m }
    });

    return { successLocation: true };
  },

  deleteAccount: async ({ params, locals }) => {
    const { user, profile: actor } = await locals.safeGetSession();
    if (!user || !actor || actor.role !== 'administrator') {
      return fail(403, { errorDelete: 'Hanya Administrator yang dapat menghapus akun secara permanen.' });
    }

    const id = params.id;

    if (id === user.id) {
      return fail(400, { errorDelete: 'Anda tidak dapat menghapus akun Anda sendiri yang sedang aktif.' });
    }

    // Ambil data profil sebelum dihapus untuk detail audit log
    const { data: targetProfile } = await supabaseAdmin
      .from('profiles')
      .select('nip, full_name, email, role')
      .eq('id', id)
      .single();

    if (!targetProfile) {
      return fail(404, { errorDelete: 'Data karyawan tidak ditemukan.' });
    }

    if (targetProfile.role === 'administrator') {
      return fail(403, { errorDelete: 'Akun Administrator hanya dapat diubah melalui rotasi CLI.' });
    }

    // 1. Bersihkan file foto di storage bucket attendance-photos dan avatars jika ada
    try {
      const { data: attendanceFiles } = await supabaseAdmin.storage
        .from('attendance-photos')
        .list(id);
      if (attendanceFiles && attendanceFiles.length > 0) {
        const paths = attendanceFiles.map((f) => `${id}/${f.name}`);
        await supabaseAdmin.storage.from('attendance-photos').remove(paths);
      }

      const { data: avatarFiles } = await supabaseAdmin.storage
        .from('avatars')
        .list(id);
      if (avatarFiles && avatarFiles.length > 0) {
        const avatarPaths = avatarFiles.map((f) => `${id}/${f.name}`);
        await supabaseAdmin.storage.from('avatars').remove(avatarPaths);
      }
    } catch (storageErr) {
      console.warn('Gagal membersihkan storage user (diabaikan):', storageErr);
    }

    // 2. Hapus data presensi karyawan (jika cascade belum terpicu)
    await supabaseAdmin.from('attendances').delete().eq('user_id', id);

    // 3. Hapus profil database
    const { error: delProfileErr } = await supabaseAdmin
      .from('profiles')
      .delete()
      .eq('id', id);

    if (delProfileErr) {
      return fail(500, { errorDelete: `Gagal menghapus profil database: ${delProfileErr.message}` });
    }

    // 4. Hapus akun Supabase Auth
    const { error: delAuthErr } = await supabaseAdmin.auth.admin.deleteUser(id);
    if (delAuthErr) {
      console.warn('Gagal menghapus auth user:', delAuthErr);
    }

    // 5. Catat audit log
    await createAuditLog({
      actorId: user.id,
      action: 'delete_employee_account_permanent',
      targetType: 'profiles',
      targetId: id,
      detail: targetProfile
    });

    throw redirect(303, '/admin/karyawan?deleted=true');
  },

  setPrimaryDevice: async ({ params, request, locals }) => {
    const { user, profile: actor } = await locals.safeGetSession();
    if (!user || !actor || !['administrator', 'admin_hr'].includes(actor.role)) {
      return fail(403, { errorDevice: 'Akses ditolak.' });
    }
    const id = params.id;
    if (!await targetCanBeManaged(id)) return fail(403, { errorDevice: 'Akun target tidak dapat dikelola melalui alur ini.' });
    const formData = await request.formData();
    const deviceDbId = String(formData.get('deviceDbId') || '');
    if (!deviceDbId) return fail(400, { errorDevice: 'ID perangkat tidak valid.' });

    // Set semua perangkat karyawan ini ke is_trusted = false
    await supabaseAdmin
      .from('user_devices')
      .update({ is_trusted: false })
      .eq('user_id', id);

    // Jadikan perangkat target sebagai is_trusted = true
    const { error: updErr } = await supabaseAdmin
      .from('user_devices')
      .update({ is_trusted: true })
      .eq('id', deviceDbId)
      .eq('user_id', id);

    if (updErr) {
      return fail(500, { errorDevice: 'Gagal memperbarui status perangkat utama.' });
    }

    await createAuditLog({
      actorId: user.id,
      action: 'set_primary_device',
      targetType: 'user_devices',
      targetId: deviceDbId,
      detail: { employeeId: id }
    });

    return { successDevice: 'Perangkat berhasil ditetapkan sebagai Perangkat Utama.' };
  },

  deleteDevice: async ({ params, request, locals }) => {
    const { user, profile: actor } = await locals.safeGetSession();
    if (!user || !actor || !['administrator', 'admin_hr'].includes(actor.role)) {
      return fail(403, { errorDevice: 'Akses ditolak.' });
    }
    const id = params.id;
    if (!await targetCanBeManaged(id)) return fail(403, { errorDevice: 'Akun target tidak dapat dikelola melalui alur ini.' });
    const formData = await request.formData();
    const deviceDbId = String(formData.get('deviceDbId') || '');
    if (!deviceDbId) return fail(400, { errorDevice: 'ID perangkat tidak valid.' });

    const { error: delErr } = await supabaseAdmin
      .from('user_devices')
      .delete()
      .eq('id', deviceDbId)
      .eq('user_id', id);

    if (delErr) {
      return fail(500, { errorDevice: 'Gagal menghapus perangkat.' });
    }

    await createAuditLog({
      actorId: user.id,
      action: 'delete_user_device',
      targetType: 'user_devices',
      targetId: deviceDbId,
      detail: { employeeId: id }
    });

    return { successDevice: 'Perangkat berhasil dihapus dari sistem.' };
  },

  resetAllDevices: async ({ params, locals }) => {
    const { user, profile: actor } = await locals.safeGetSession();
    if (!user || !actor || !['administrator', 'admin_hr'].includes(actor.role)) {
      return fail(403, { errorDevice: 'Akses ditolak.' });
    }
    const id = params.id;
    if (!await targetCanBeManaged(id)) return fail(403, { errorDevice: 'Akun target tidak dapat dikelola melalui alur ini.' });

    const { error: delErr } = await supabaseAdmin
      .from('user_devices')
      .delete()
      .eq('user_id', id);

    if (delErr) {
      return fail(500, { errorDevice: 'Gagal mereset perangkat karyawan.' });
    }

    await createAuditLog({
      actorId: user.id,
      action: 'reset_all_user_devices',
      targetType: 'user_devices',
      detail: { employeeId: id }
    });

    return { successDevice: 'Semua perangkat berhasil direset. Karyawan akan diminta mengonfirmasi pendaftaran Perangkat Utama saat login berikutnya.' };
  }
};
