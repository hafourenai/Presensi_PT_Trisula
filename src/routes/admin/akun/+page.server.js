import { supabaseAdmin } from '$lib/server/admin.js';
import { fail } from '@sveltejs/kit';
import { createAuditLog } from '$lib/server/audit.js';
import { createNotification } from '$lib/server/notifications.js';
import { clearVerifiedAuthCache } from '$lib/server/auth-cache.js';
import {
  approvePasswordRequest as approvePasswordRequestService,
  forceResetPasswordByAdmin,
  listPasswordRequests,
  rejectPasswordRequest as rejectPasswordRequestService
} from '$lib/server/password-requests.js';

function passwordDeps() {
  return {
    db: supabaseAdmin,
    authAdmin: supabaseAdmin.auth.admin,
    createNotification,
    createAuditLog,
    invalidateAuthCache: () => clearVerifiedAuthCache(),
    invalidateProfileCache: () => supabaseAdmin.invalidateCache?.('profiles')
  };
}

function requireAdministrator(actor, user) {
  return Boolean(user && actor?.role === 'administrator');
}

export const load = async ({ locals }) => {
  const [{ data: accounts }, { data: devices }] = await Promise.all([
    supabaseAdmin
      .from('profiles')
      .select('*, department:departments(name)')
      .order('created_at', { ascending: false }),
    supabaseAdmin
      .from('user_devices')
      .select('id, user_id, device_name, is_trusted, last_used_at')
  ]);

  const { user, profile: actor } = await locals.safeGetSession();
  let pendingPasswordRequests = [];
  let recentPasswordRequests = [];
  if (requireAdministrator(actor, user)) {
    [pendingPasswordRequests, ...recentPasswordRequests] = await Promise.all([
      listPasswordRequests({ db: supabaseAdmin, status: 'pending', limit: 100 }),
      listPasswordRequests({ db: supabaseAdmin, status: 'approved', limit: 30 }),
      listPasswordRequests({ db: supabaseAdmin, status: 'rejected', limit: 30 })
    ]);
    recentPasswordRequests = recentPasswordRequests.flat().sort((a, b) => new Date(b.reviewed_at || b.created_at) - new Date(a.reviewed_at || a.created_at)).slice(0, 30);
  }

  return {
    accounts: accounts || [],
    devices: devices || [],
    isAdministrator: requireAdministrator(actor, user),
    pendingPasswordRequests,
    recentPasswordRequests
  };
};

export const actions = {
  approvePasswordRequest: async ({ request, locals }) => {
    const { user, profile: actor } = await locals.safeGetSession();
    if (!requireAdministrator(actor, user)) return fail(403, { error: 'Hanya Administrator yang dapat menyetujui permintaan password.' });
    const formData = await request.formData();
    const requestId = String(formData.get('request_id') || '').trim();
    if (!requestId) return fail(400, { error: 'Permintaan password tidak valid.' });
    try {
      await approvePasswordRequestService({ deps: passwordDeps(), actor, requestId, adminNote: String(formData.get('admin_note') || '').trim() });
      return { successPasswordAction: 'Permintaan disetujui. Password direset menjadi "password1234" dan pengguna wajib menggantinya saat login berikutnya.' };
    } catch (error) {
      return fail(400, { error: error.message });
    }
  },

  rejectPasswordRequest: async ({ request, locals }) => {
    const { user, profile: actor } = await locals.safeGetSession();
    if (!requireAdministrator(actor, user)) return fail(403, { error: 'Hanya Administrator yang dapat menolak permintaan password.' });
    const formData = await request.formData();
    const requestId = String(formData.get('request_id') || '').trim();
    if (!requestId) return fail(400, { error: 'Permintaan password tidak valid.' });
    try {
      await rejectPasswordRequestService({ deps: passwordDeps(), actor, requestId, adminNote: String(formData.get('admin_note') || '').trim() });
      return { successPasswordAction: 'Permintaan password telah ditolak.' };
    } catch (error) {
      return fail(400, { error: error.message });
    }
  },

  forceResetPassword: async ({ request, locals }) => {
    const { user, profile: actor } = await locals.safeGetSession();
    if (!requireAdministrator(actor, user)) return fail(403, { error: 'Hanya Administrator yang dapat mereset password.' });
    const formData = await request.formData();
    const userId = String(formData.get('user_id') || '').trim();
    if (!userId) return fail(400, { error: 'Target akun tidak valid.' });
    try {
      await forceResetPasswordByAdmin({ deps: passwordDeps(), actor, userId });
      return { successPasswordAction: 'Password akun direset menjadi "password1234". Pengguna wajib menggantinya saat login berikutnya.' };
    } catch (error) {
      return fail(400, { error: error.message });
    }
  },

  updateRole: async ({ request, locals }) => {
    const { user, profile: actor } = await locals.safeGetSession();
    if (!user || actor?.role !== 'administrator') {
      return fail(403, { error: 'Hanya Super Administrator yang berwenang.' });
    }

    const formData = await request.formData();
    const targetId = String(formData.get('targetId') || '');
    const newRole = String(formData.get('newRole') || '');

    if (!targetId || !['admin_hr', 'karyawan'].includes(newRole)) {
      return fail(400, { error: 'Data tidak lengkap.' });
    }

    const { data: targetProfile } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', targetId)
      .single();

    if (!targetProfile) {
      return fail(404, { error: 'Akun tidak ditemukan.' });
    }

    if (targetProfile.role === 'administrator') {
      return fail(403, { error: 'Akun Administrator hanya dapat diubah melalui rotasi CLI.' });
    }

    const { error: updErr } = await supabaseAdmin
      .from('profiles')
      .update({ role: newRole, updated_at: new Date().toISOString() })
      .eq('id', targetId);

    if (updErr) {
      return fail(500, { error: 'Gagal memperbarui role akun.' });
    }

    await createAuditLog({
      actorId: user.id,
      action: 'change_user_role',
      targetType: 'profiles',
      targetId,
      detail: { newRole }
    });

    return { successRole: true };
  },

  deleteAccount: async ({ request, locals }) => {
    const { user, profile: actor } = await locals.safeGetSession();
    if (!user || actor?.role !== 'administrator') {
      return fail(403, { error: 'Hanya Administrator yang berwenang menghapus akun.' });
    }

    const formData = await request.formData();
    const targetId = String(formData.get('targetId') || '');

    if (!targetId) {
      return fail(400, { error: 'Target akun tidak valid.' });
    }

    if (targetId === user.id) {
      return fail(400, { error: 'Anda tidak dapat menghapus akun Anda sendiri yang sedang aktif.' });
    }

    const { data: targetProfile } = await supabaseAdmin
      .from('profiles')
      .select('nip, full_name, email, role')
      .eq('id', targetId)
      .single();

    if (!targetProfile) {
      return fail(404, { error: 'Akun tidak ditemukan.' });
    }

    if (targetProfile.role === 'administrator') {
      return fail(403, { error: 'Akun Administrator hanya dapat diubah melalui rotasi CLI.' });
    }

    // Bersihkan file storage foto presensi & avatar
    try {
      const { data: attendanceFiles } = await supabaseAdmin.storage
        .from('attendance-photos')
        .list(targetId);
      if (attendanceFiles && attendanceFiles.length > 0) {
        const paths = attendanceFiles.map((f) => `${targetId}/${f.name}`);
        await supabaseAdmin.storage.from('attendance-photos').remove(paths);
      }

      const { data: avatarFiles } = await supabaseAdmin.storage
        .from('avatars')
        .list(targetId);
      if (avatarFiles && avatarFiles.length > 0) {
        const avatarPaths = avatarFiles.map((f) => `${targetId}/${f.name}`);
        await supabaseAdmin.storage.from('avatars').remove(avatarPaths);
      }
    } catch (storageErr) {
      console.warn('Gagal membersihkan storage user (diabaikan):', storageErr);
    }

    // Hapus presensi
    await supabaseAdmin.from('attendances').delete().eq('user_id', targetId);

    // Hapus profil
    const { error: delProfileErr } = await supabaseAdmin
      .from('profiles')
      .delete()
      .eq('id', targetId);

    if (delProfileErr) {
      return fail(500, { error: `Gagal menghapus profil: ${delProfileErr.message}` });
    }

    // Hapus auth
    await supabaseAdmin.auth.admin.deleteUser(targetId);

    // Audit log
    await createAuditLog({
      actorId: user.id,
      action: 'delete_employee_account_permanent',
      targetType: 'profiles',
      targetId,
      detail: targetProfile
    });

    return { successDelete: true, deletedName: targetProfile.full_name };
  },

  resetDevices: async ({ request, locals }) => {
    const { user, profile: actor } = await locals.safeGetSession();
    if (!user || actor?.role !== 'administrator') {
      return fail(403, { error: 'Hanya Super Administrator yang berwenang.' });
    }

    const formData = await request.formData();
    const targetId = String(formData.get('targetId') || '');
    if (!targetId) {
      return fail(400, { error: 'Target akun tidak valid.' });
    }

    const { error: delErr } = await supabaseAdmin
      .from('user_devices')
      .delete()
      .eq('user_id', targetId);

    if (delErr) {
      return fail(500, { error: 'Gagal mereset perangkat akun.' });
    }

    await createAuditLog({
      actorId: user.id,
      action: 'reset_all_user_devices',
      targetType: 'user_devices',
      detail: { employeeId: targetId }
    });

    return { successResetDevice: true };
  }
};
