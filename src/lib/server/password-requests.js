export const DEFAULT_RESET_PASSWORD = 'password1234';
export const TRUSTED_DEVICE_REQUIRED_MESSAGE =
  'Permintaan hanya dapat dikirim dari Perangkat Utama yang valid. Silakan gunakan Perangkat Utama Anda atau hubungi administrator secara langsung.';

const REQUEST_TYPES = new Set(['forgot', 'change']);
const cleanText = (value, maxLength) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLength);

function requireAdministrator(actor) {
  if (!actor || actor.role !== 'administrator' || actor.is_active === false) {
    throw new Error('Hanya administrator aktif yang dapat meninjau permintaan atau mereset password.');
  }
}

function requireDependencies(deps) {
  if (!deps?.db || !deps?.authAdmin || typeof deps.createNotification !== 'function' || typeof deps.createAuditLog !== 'function') {
    throw new Error('Dependensi layanan password tidak lengkap.');
  }
}

async function readProfile(db, filterColumn, value) {
  const { data, error } = await db.from('profiles').select('id,nip,full_name,email,role,is_active,must_change_password')
    .eq(filterColumn, value).maybeSingle();
  if (error) throw new Error('Gagal membaca profil akun.');
  return data;
}

async function validateTrustedDevice(db, userId, deviceId) {
  const cleanDeviceId = cleanText(deviceId, 1000);
  if (!cleanDeviceId || cleanDeviceId.length > 255) throw new Error(TRUSTED_DEVICE_REQUIRED_MESSAGE);
  const { data, error } = await db.from('user_devices').select('device_id,device_name,is_trusted')
    .eq('user_id', userId).eq('device_id', cleanDeviceId).eq('is_trusted', true).maybeSingle();
  if (error || !data || data.is_trusted !== true || data.device_id !== cleanDeviceId) {
    throw new Error(TRUSTED_DEVICE_REQUIRED_MESSAGE);
  }
  return data;
}

async function notify(deps, payload, context) {
  try {
    const result = await deps.createNotification(payload);
    if (!result) console.error(`Notifikasi password gagal dibuat (${context}).`);
  } catch (error) {
    console.error(`Notifikasi password gagal dibuat (${context}):`, error?.message || error);
  }
}

async function audit(deps, payload) {
  try {
    await deps.createAuditLog(payload);
  } catch (error) {
    console.error('Audit password gagal dicatat:', error?.message || error);
  }
}

function resetNotice(profile) {
  return {
    userId: profile.id,
    title: 'Password akun Anda telah direset',
    message: `Password akun Anda telah direset menjadi "${DEFAULT_RESET_PASSWORD}". Anda wajib menggantinya saat login berikutnya.`,
    type: 'password_reset',
    payload: { must_change_password: true, reset_to_default: true }
  };
}

export async function createPasswordRequest({
  db,
  createNotification,
  requestType,
  nip,
  userId,
  deviceId,
  reason = null,
  requestIp = null
}) {
  if (!db || typeof createNotification !== 'function') throw new Error('Dependensi layanan password tidak lengkap.');
  if (!REQUEST_TYPES.has(requestType)) throw new Error('Jenis permintaan password tidak valid.');
  let profile;
  if (requestType === 'forgot') {
    const cleanNip = cleanText(nip, 1000);
    if (!cleanNip) throw new Error('NIP wajib diisi.');
    if (cleanNip.length > 50) throw new Error('NIP maksimal 50 karakter.');
    profile = await readProfile(db, 'nip', cleanNip);
    if (!profile) throw new Error('NIP tidak ditemukan. Periksa kembali atau hubungi administrator.');
  } else {
    if (!String(userId || '').trim()) throw new Error('Sesi akun tidak ditemukan. Silakan login kembali.');
    profile = await readProfile(db, 'id', String(userId).trim());
    if (!profile) throw new Error('Profil akun tidak ditemukan.');
  }

  if (profile.role === 'administrator') throw new Error('Administrator tidak dapat mengajukan permintaan reset password melalui alur ini.');
  if (!profile.is_active) throw new Error('Akun tidak aktif. Silakan hubungi administrator.');
  const device = await validateTrustedDevice(db, profile.id, deviceId);
  const { data: pending, error: pendingError } = await db.from('password_requests').select('id')
    .eq('user_id', profile.id).eq('status', 'pending').limit(1).maybeSingle();
  if (pendingError) throw new Error('Gagal memeriksa permintaan password yang masih berjalan.');
  if (pending) throw new Error('Anda sudah memiliki permintaan password yang menunggu keputusan administrator.');

  const request = {
    user_id: profile.id,
    nip: profile.nip,
    request_type: requestType,
    status: 'pending',
    reason: cleanText(reason, 300) || null,
    requested_device_id: device.device_id,
    requested_device_name: cleanText(device.device_name, 120) || null,
    request_ip: cleanText(requestIp, 64) || null
  };
  const { data, error } = await db.from('password_requests').insert(request).select().single();
  if (error) {
    if (error.code === '23505') throw new Error('Anda sudah memiliki permintaan password yang menunggu keputusan administrator.');
    throw new Error('Gagal menyimpan permintaan password. Silakan coba lagi.');
  }

  await notify({ createNotification }, {
    targetRole: 'administrator',
    title: 'Permintaan reset password baru',
    message: `${profile.full_name} (NIP ${profile.nip}) mengajukan permintaan ${requestType === 'forgot' ? 'lupa password' : 'ganti password'}.`,
    type: 'password_request',
    payload: { request_id: data.id, user_id: profile.id, nip: profile.nip, request_type: requestType }
  }, 'request creation');
  return data;
}

async function getPendingRequest(db, requestId) {
  const { data, error } = await db.from('password_requests').select('*').eq('id', requestId).maybeSingle();
  if (error) throw new Error('Gagal membaca permintaan password.');
  if (!data || data.status !== 'pending') throw new Error('Permintaan tidak ditemukan atau sudah ditinjau.');
  const profile = await readProfile(db, 'id', data.user_id);
  if (!profile) throw new Error('Akun pemohon tidak ditemukan.');
  if (profile.role === 'administrator') throw new Error('Password administrator tidak dapat direset melalui alur ini.');
  return { request: data, profile };
}

async function setMustChangePassword(db, profileId) {
  const { error } = await db.from('profiles').update({ must_change_password: true }).eq('id', profileId);
  if (error) throw new Error('Password Auth telah direset, tetapi flag wajib ganti password gagal disimpan. Tindak lanjut administrator diperlukan.');
}

async function invalidateCaches(deps, userId) {
  try { await deps.invalidateAuthCache?.(userId); }
  catch (error) { console.error('Cache autentikasi gagal diinvalidate:', error?.message || error); }
  try { await deps.invalidateProfileCache?.(); }
  catch (error) { console.error('Cache profil gagal diinvalidate:', error?.message || error); }
}

export async function approvePasswordRequest({ deps, actor, requestId, adminNote = null }) {
  requireDependencies(deps);
  requireAdministrator(actor);
  const { request, profile } = await getPendingRequest(deps.db, requestId);
  const { error: authError } = await deps.authAdmin.updateUserById(profile.id, { password: DEFAULT_RESET_PASSWORD });
  if (authError) throw new Error('Gagal mereset password pada Auth server. Permintaan tetap pending dan flag akun tidak diubah.');
  await setMustChangePassword(deps.db, profile.id);
  const reviewedAt = new Date().toISOString();
  const { error: updateError } = await deps.db.from('password_requests').update({
    status: 'approved', reviewed_by: actor.id, reviewed_at: reviewedAt, admin_note: cleanText(adminNote, 500) || null
  }).eq('id', request.id).eq('status', 'pending');
  if (updateError) throw new Error('Password Auth telah direset dan flag telah dipasang, tetapi status permintaan gagal diperbarui. Periksa antrean administrator.');
  await notify(deps, resetNotice(profile), 'approval');
  await invalidateCaches(deps, profile.id);
  await audit(deps, { actorId: actor.id, action: 'approve_password_request', targetType: 'password_requests', targetId: request.id, detail: { user_id: profile.id, nip: profile.nip, request_type: request.request_type } });
  return { requestId: request.id, userId: profile.id };
}

export async function rejectPasswordRequest({ deps, actor, requestId, adminNote = null }) {
  requireDependencies(deps);
  requireAdministrator(actor);
  const { request, profile } = await getPendingRequest(deps.db, requestId);
  const { error } = await deps.db.from('password_requests').update({
    status: 'rejected', reviewed_by: actor.id, reviewed_at: new Date().toISOString(), admin_note: cleanText(adminNote, 500) || null
  }).eq('id', request.id).eq('status', 'pending');
  if (error) throw new Error('Gagal menolak permintaan password.');
  await notify(deps, {
    userId: profile.id,
    title: 'Permintaan password tidak disetujui',
    message: cleanText(adminNote, 500) ? `Permintaan password Anda tidak disetujui. Catatan administrator: ${cleanText(adminNote, 500)}` : 'Permintaan password Anda tidak disetujui. Hubungi administrator jika membutuhkan bantuan.',
    type: 'password_request_rejected',
    payload: { request_id: request.id, status: 'rejected' }
  }, 'rejection');
  await audit(deps, { actorId: actor.id, action: 'reject_password_request', targetType: 'password_requests', targetId: request.id, detail: { user_id: profile.id, nip: profile.nip, request_type: request.request_type } });
  return { requestId: request.id, userId: profile.id };
}

export async function forceResetPasswordByAdmin({ deps, actor, userId, adminNote = null }) {
  requireDependencies(deps);
  requireAdministrator(actor);
  const profile = await readProfile(deps.db, 'id', String(userId || '').trim());
  if (!profile) throw new Error('Akun target tidak ditemukan.');
  if (profile.role === 'administrator') throw new Error('Password administrator tidak dapat direset melalui alur ini.');
  const { error: authError } = await deps.authAdmin.updateUserById(profile.id, { password: DEFAULT_RESET_PASSWORD });
  if (authError) throw new Error('Gagal mereset password pada Auth server. Data profil dan permintaan tidak diubah.');
  await setMustChangePassword(deps.db, profile.id);
  const note = cleanText(adminNote, 500) || 'Direset langsung oleh administrator';
  const { error: requestError } = await deps.db.from('password_requests').update({
    status: 'approved', reviewed_by: actor.id, reviewed_at: new Date().toISOString(), admin_note: note
  }).eq('user_id', profile.id).eq('status', 'pending');
  if (requestError) throw new Error('Password Auth telah direset dan flag telah dipasang, tetapi permintaan pending gagal diselesaikan.');
  await notify(deps, resetNotice(profile), 'force reset');
  await invalidateCaches(deps, profile.id);
  await audit(deps, { actorId: actor.id, action: 'admin_force_reset_password', targetType: 'profiles', targetId: profile.id, detail: { nip: profile.nip, resolved_pending_request: true } });
  return { userId: profile.id };
}

export async function listPasswordRequests({ db, status = null, limit = 100 }) {
  if (!db) throw new Error('Database password tidak tersedia.');
  let query = db.from('password_requests').select('*');
  if (status) query = query.eq('status', status);
  const { data, error } = await query.order('created_at', { ascending: false }).limit(Math.max(1, Math.min(Number(limit) || 100, 500)));
  if (error) throw new Error('Gagal memuat daftar permintaan password.');
  return data || [];
}

export async function getPendingPasswordRequestCount({ db }) {
  if (!db) throw new Error('Database password tidak tersedia.');
  try {
    const { count, error } = await db.from('password_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending');
    if (error) throw error;
    return count || 0;
  } catch (error) {
    console.error('getPendingPasswordRequestCount failed:', { code: error?.code, message: error?.message });
    throw new Error('Gagal menghitung permintaan password pending.');
  }
}

export async function getLatestPasswordResetNotice({ db, userId, mustChangePassword }) {
  if (!db || !userId || !mustChangePassword) return null;
  try {
    const { data, error } = await db.from('notifications').select('*').eq('user_id', userId).eq('type', 'password_reset')
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    return data || null;
  } catch (error) {
    console.error('Gagal membaca pemberitahuan reset password:', error?.message || error);
    return null;
  }
}

export async function hasPendingPasswordRequest({ db, userId }) {
  if (!db || !userId) return false;
  try {
    const { data, error } = await db.from('password_requests').select('id').eq('user_id', userId).eq('status', 'pending').limit(1).maybeSingle();
    if (error) throw error;
    return Boolean(data);
  } catch (error) {
    console.error('hasPendingPasswordRequest failed:', { code: error?.code, message: error?.message });
    // Unknown is distinct from no pending request; the profile must not offer a new request.
    return null;
  }
}
