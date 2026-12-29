import { json } from '@sveltejs/kit';
import { supabaseAdmin } from '$lib/server/admin.js';
import { calculateDistance } from '$lib/geo.js';
import { formatClockTime, getAttendanceWindow, getCheckoutWindow, getJakartaClockMinutes, getJakartaClockSeconds, parseClockMinutes } from '$lib/attendance-time.js';
import { createAuditLog } from '$lib/server/audit.js';
import { alertUnrecognizedDevice } from '$lib/server/notifications.js';

export async function POST({ request, locals, getClientAddress }) {
  const { user, profile } = await locals.safeGetSession();
  if (!user || !profile || !profile.is_active || profile.role !== 'karyawan') {
    return json({ success: false, message: 'Akses tidak sah atau sesi berakhir.' }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const type = formData.get('type'); // 'in' atau 'out'
    const photo = formData.get('photo'); // File JPEG
    const latValue = String(formData.get('lat') ?? '').trim();
    const lngValue = String(formData.get('lng') ?? '').trim();
    const accuracyValue = String(formData.get('accuracy') ?? '').trim();
    const lat = latValue ? Number(latValue) : null;
    const lng = lngValue ? Number(lngValue) : null;
    const accuracy = accuracyValue ? Number(accuracyValue) : null;
    if (
      !Number.isFinite(lat) || lat < -90 || lat > 90 ||
      !Number.isFinite(lng) || lng < -180 || lng > 180 ||
      (accuracy !== null && (!Number.isFinite(accuracy) || accuracy < 0))
    ) {
      return json({ success: false, message: 'Koordinat GPS wajib diisi dengan latitude dan longitude yang valid; akurasi GPS harus valid jika disertakan.' }, { status: 400 });
    }
    const clientTimestamp = formData.get('timestamp') ? parseInt(formData.get('timestamp'), 10) : null;
    const isMockClient = formData.get('is_mock') === 'true';
    const deviceId = formData.get('device_id') || 'unknown';
    const deviceName = formData.get('device_name') || 'Perangkat Web';
    const browser = formData.get('browser') || 'Unknown';
    const os = formData.get('os') || 'Unknown';

    const now = new Date();
    const userAgent = request.headers.get('user-agent') || '';
    let ipAddress = '127.0.0.1';
    try {
      ipAddress = getClientAddress();
    } catch {
      ipAddress = '127.0.0.1';
    }

    // Anti-Fake GPS / Anomaly Inspection
    const locationFlags = [];
    let isSuspicious = false;

    if (isMockClient) {
      isSuspicious = true;
      locationFlags.push('mock_provider_detected');
    }

    if (accuracy !== null) {
      if (accuracy < 1.5) {
        isSuspicious = true;
        locationFlags.push('suspicious_high_accuracy');
      } else if (accuracy > 1500) {
        locationFlags.push('low_accuracy_cell_tower');
      }
    }

    if (clientTimestamp) {
      const timeDiffSec = Math.abs(now.getTime() - clientTimestamp) / 1000;
      if (timeDiffSec > 30) {
        isSuspicious = true;
        locationFlags.push('gps_timestamp_mismatch');
      }
    }

    if (!type || !photo || (type !== 'in' && type !== 'out')) {
      return json({ success: false, message: 'Data presensi tidak lengkap.' }, { status: 400 });
    }
    if (!(photo instanceof Blob) || photo.type !== 'image/jpeg' || photo.size < 4 || photo.size > 5 * 1024 * 1024) {
      return json({ success: false, message: 'Foto presensi harus berupa JPEG dengan ukuran maksimal 5 MB.' }, { status: 400 });
    }
    const signature = new Uint8Array(await photo.slice(0, 3).arrayBuffer());
    if (signature[0] !== 0xff || signature[1] !== 0xd8 || signature[2] !== 0xff) {
      return json({ success: false, message: 'Isi foto presensi bukan JPEG yang valid.' }, { status: 400 });
    }

    // Ambil tanggal hari ini zona Jakarta WIB
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(now);
    const timeFormatter = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
    const timeFormatted = timeFormatter.format(now);

    // Guard checkout before any device, photo, or attendance writes; use server WIB time only.
    if (type === 'out') {
      const { data: checkoutSettings, error: checkoutSettingsError } = await supabaseAdmin
        .from('settings').select('work_end').eq('id', 1).single();
      if (checkoutSettingsError || !checkoutSettings) {
        console.error('Gagal membaca jadwal presensi pulang:', checkoutSettingsError || 'Pengaturan tidak ditemukan');
        return json({ success: false, message: 'Pengaturan jam pulang tidak dapat dibaca. Presensi belum dicatat.' }, { status: 500 });
      }
      const checkoutWindow = getCheckoutWindow({ currentSeconds: getJakartaClockSeconds(now), workEnd: checkoutSettings.work_end });
      const checkoutTime = formatClockTime(checkoutSettings.work_end);
      if (checkoutWindow.phase === 'invalid_configuration' || !checkoutTime) {
        console.error('Konfigurasi jam pulang tidak valid:', checkoutSettings.work_end);
        return json({ success: false, message: 'Konfigurasi jam pulang tidak valid. Hubungi administrator; presensi belum dicatat.' }, { status: 500 });
      }
      if (!checkoutWindow.allowed) {
        return json({ success: false, message: `Presensi pulang baru dapat diakses mulai pukul ${checkoutTime} WIB.` }, { status: 400 });
      }

      const { data: checkoutAttendance, error: checkoutAttendanceError } = await supabaseAdmin
        .from('attendances').select('check_in_at').eq('user_id', user.id).eq('work_date', today).maybeSingle();
      if (checkoutAttendanceError) {
        console.error('Gagal membaca presensi masuk hari ini:', checkoutAttendanceError);
        return json({ success: false, message: 'Data presensi hari ini tidak dapat diverifikasi. Presensi belum dicatat.' }, { status: 500 });
      }
      if (!checkoutAttendance?.check_in_at) {
        return json({ success: false, message: 'Anda belum melakukan presensi masuk hari ini.' }, { status: 400 });
      }
    }

    // Verifikasi & Bind Device (tidak pernah auto-register perangkat utama secara diam-diam)
    const { data: userDevices, error: devicesError } = await supabaseAdmin
      .from('user_devices')
      .select('*')
      .eq('user_id', user.id);

    if (devicesError) {
      console.error('Gagal memeriksa perangkat presensi:', devicesError);
      return json({ success: false, message: 'Status perangkat tidak dapat diverifikasi. Presensi belum dicatat.' }, { status: 500 });
    }

    const devices = userDevices || [];
    const primaryDevice = devices.find((d) => d.is_trusted);

    if (!primaryDevice) {
      return json(
        {
          success: false,
          needsRegistration: true,
          message: 'Perangkat utama akun Anda belum didaftarkan. Silakan konfirmasi pendaftaran perangkat terlebih dahulu.'
        },
        { status: 403 }
      );
    }

    let isUnrecognizedDevice = false;
    const matched = devices.find((d) => d.device_id === deviceId);

    if (matched) {
      const { error: deviceUpdateError } = await supabaseAdmin
        .from('user_devices')
        .update({ last_used_at: now.toISOString(), ip_address: ipAddress, device_name: deviceName || matched.device_name })
        .eq('id', matched.id);
      if (deviceUpdateError) {
        console.error('Gagal memperbarui perangkat presensi:', deviceUpdateError);
        return json({ success: false, message: 'Status perangkat tidak dapat disimpan. Presensi belum dicatat.' }, { status: 500 });
      }
      isUnrecognizedDevice = !matched.is_trusted;
      if (isUnrecognizedDevice) {
        locationFlags.push('unrecognized_device');
      }
    } else {
      // Device Berbeda / Tidak Dikenal -> Simpan ke user_devices dengan is_trusted = false
      isUnrecognizedDevice = true;
      locationFlags.push('unrecognized_device');

      const { error: deviceInsertError } = await supabaseAdmin.from('user_devices').insert({
        user_id: user.id,
        device_id: deviceId,
        device_name: deviceName,
        user_agent: userAgent,
        browser,
        os,
        ip_address: ipAddress,
        is_trusted: false,
        registered_at: now.toISOString(),
        last_used_at: now.toISOString()
      });
      if (deviceInsertError) {
        console.error('Gagal mencatat perangkat presensi:', deviceInsertError);
        return json({ success: false, message: 'Perangkat baru tidak dapat dicatat. Presensi belum dicatat.' }, { status: 500 });
      }

      await alertUnrecognizedDevice({
        user,
        profile,
        deviceId,
        deviceName,
        browser,
        os,
        ip: ipAddress,
        timeStr: timeFormatted,
        dateStr: today
      });
    }

    // Ambil settings kantor
    const { data: settings, error: settingsError } = await supabaseAdmin.from('settings').select('*').eq('id', 1).single();
    if (settingsError || !settings) {
      console.error('Gagal membaca pengaturan presensi:', settingsError || 'Pengaturan tidak ditemukan');
      return json({ success: false, message: 'Pengaturan presensi tidak dapat dibaca. Presensi belum dicatat.' }, { status: 500 });
    }
    const currentTotalMin = getJakartaClockMinutes(now);
    const workStart = settings.work_start ?? '08:00';
    const workEnd = settings.work_end ?? '16:00';
    const toleranceMinutes = settings.late_tolerance_min ?? 0;
    const timeWindow = getAttendanceWindow({
      currentMinutes: currentTotalMin,
      workStart,
      workEnd,
      toleranceMinutes
    });
    if (timeWindow.phase === 'invalid_configuration') {
      console.error('Konfigurasi jadwal presensi tidak valid:', { workStart, workEnd, toleranceMinutes });
      return json({ success: false, message: 'Konfigurasi jam kerja atau toleransi tidak valid. Hubungi administrator; presensi belum dicatat.' }, { status: 500 });
    }
    if (type === 'in' && timeWindow.phase === 'closed') {
      return json({ success: false, message: `Batas presensi masuk telah ditutup pada ${settings?.work_end || '16:00'} WIB.` }, { status: 400 });
    }

    // Tentukan koordinat target (utamakan profil khusus karyawan, fallback ke pengaturan kantor)
    const targetLat = profile?.work_lat ?? settings?.office_lat;
    const targetLng = profile?.work_lng ?? settings?.office_lng;
    const targetRadius = profile?.work_radius_m ?? (settings?.office_radius_m ?? 100);
    if (
      !Number.isFinite(targetLat) || targetLat < -90 || targetLat > 90 ||
      !Number.isFinite(targetLng) || targetLng < -180 || targetLng > 180 ||
      !Number.isFinite(targetRadius) || targetRadius <= 0
    ) {
      return json({ success: false, message: 'Lokasi presensi tidak dapat diverifikasi. Hubungi administrator; presensi belum dicatat.' }, { status: 500 });
    }

    // Verifikasi radius di server untuk presensi masuk dan pulang.
    const distanceM = calculateDistance(lat, lng, targetLat, targetLng);
    if (!Number.isFinite(distanceM)) {
      return json({ success: false, message: 'Perhitungan jarak GPS tidak valid. Presensi belum dicatat.' }, { status: 500 });
    }
    if (distanceM > targetRadius) {
      return json({ success: false, message: `Anda berada ${distanceM}m dari lokasi. Harus dalam radius ${targetRadius}m. Presensi belum dicatat.` }, { status: 400 });
    }

    // Path foto: {user_id}/{yyyy-mm-dd}/{in|out}.jpg
    const photoPath = `${user.id}/${today}/${type}.jpg`;
    const photoBuffer = await photo.arrayBuffer();

    // Upload ke Supabase Storage bucket 'attendance-photos'
    const { error: uploadError } = await supabaseAdmin.storage
      .from('attendance-photos')
      .upload(photoPath, photoBuffer, {
        contentType: 'image/jpeg',
        upsert: true
      });

    if (uploadError) {
      console.error('Upload foto presensi gagal:', uploadError);
      return json({ success: false, message: 'Gagal mengunggah foto presensi ke server.' }, { status: 500 });
    }

    // Cek rekaman presensi hari ini
    const { data: existing, error: existingError } = await supabaseAdmin
      .from('attendances')
      .select('*')
      .eq('user_id', user.id)
      .eq('work_date', today)
      .maybeSingle();

    if (existingError) {
      console.error('Gagal membaca presensi hari ini:', existingError);
      return json({ success: false, message: 'Data presensi hari ini tidak dapat diverifikasi. Presensi belum dicatat.' }, { status: 500 });
    }

    if (type === 'in') {
      if (existing && existing.check_in_at) {
        return json({ success: false, message: 'Anda sudah melakukan presensi masuk hari ini.' }, { status: 400 });
      }

      const status = timeWindow.late ? 'terlambat' : 'tepat_waktu';
      const lateMinutes = timeWindow.lateMinutes;
      if (!Number.isFinite(lateMinutes) || !Number.isInteger(lateMinutes) || lateMinutes < 0) {
        console.error('Perhitungan keterlambatan tidak valid:', { currentTotalMin, workStart, lateMinutes });
        return json({ success: false, message: 'Perhitungan keterlambatan tidak valid. Presensi belum dicatat.' }, { status: 500 });
      }
      if (distanceM !== null && !Number.isFinite(distanceM)) {
        return json({ success: false, message: 'Perhitungan jarak GPS tidak valid. Presensi belum dicatat.' }, { status: 500 });
      }

      const insertPayload = {
        user_id: user.id,
        work_date: today,
        check_in_at: now.toISOString(),
        check_in_photo: photoPath,
        check_in_lat: lat,
        check_in_lng: lng,
        check_in_accuracy: accuracy,
        check_in_distance_m: distanceM,
        check_in_device_id: deviceId,
        check_in_device_name: deviceName,
        is_unrecognized_device: isUnrecognizedDevice,
        status,
        late_minutes: lateMinutes,
        is_suspicious_location: isSuspicious,
        location_flags: locationFlags,
        updated_at: now.toISOString()
      };

      const attendanceWrite = existing
        ? await supabaseAdmin.from('attendances').update(insertPayload).eq('id', existing.id).select('id').single()
        : await supabaseAdmin.from('attendances').insert(insertPayload).select('id').single();

      if (attendanceWrite.error || !attendanceWrite.data) {
        console.error('Presensi masuk gagal disimpan:', attendanceWrite.error || 'Baris presensi tidak dikembalikan');
        return json(
          { success: false, message: 'Presensi masuk gagal disimpan. Data belum tercatat; silakan coba kembali.' },
          { status: 500 }
        );
      }

      await createAuditLog({
        actorId: user.id,
        action: 'check_in',
        targetType: 'attendances',
        detail: { status, lateMinutes, distanceM, isUnrecognizedDevice, deviceId, deviceName }
      });

      let responseMsg = status === 'tepat_waktu' ? 'Presensi Masuk Berhasil (Tepat Waktu)' : `Presensi Masuk Berhasil (Terlambat ${lateMinutes} Menit)`;
      if (isUnrecognizedDevice) {
        responseMsg += ' — Catatan: Anda menggunakan perangkat baru/berbeda. Notifikasi telah dikirimkan ke HR.';
      }

      return json({
        success: true,
        type: 'in',
        status,
        lateMinutes,
        distanceM,
        isUnrecognizedDevice,
        time: timeFormatted,
        message: responseMsg
      });
    } else {
      // type === 'out'
      if (!existing || !existing.check_in_at) {
        return json({ success: false, message: 'Anda belum melakukan presensi masuk hari ini.' }, { status: 400 });
      }

      if (existing.check_out_at) {
        return json({ success: false, message: 'Anda sudah melakukan presensi pulang hari ini.' }, { status: 400 });
      }

      const endTotalMin = parseClockMinutes(workEnd);
      let earlyLeaveMinutes = 0;
      if (currentTotalMin < endTotalMin) {
        earlyLeaveMinutes = endTotalMin - currentTotalMin;
      }
      if (!Number.isFinite(earlyLeaveMinutes) || !Number.isInteger(earlyLeaveMinutes) || earlyLeaveMinutes < 0) {
        console.error('Perhitungan pulang lebih awal tidak valid:', { currentTotalMin, workEnd, earlyLeaveMinutes });
        return json({ success: false, message: 'Perhitungan waktu pulang tidak valid. Presensi belum dicatat.' }, { status: 500 });
      }
      if (distanceM !== null && !Number.isFinite(distanceM)) {
        return json({ success: false, message: 'Perhitungan jarak GPS tidak valid. Presensi belum dicatat.' }, { status: 500 });
      }

      const combinedFlags = Array.from(new Set([...(existing.location_flags || []), ...locationFlags]));
      const combinedSuspicious = existing.is_suspicious_location || isSuspicious;
      const finalUnrecognized = existing.is_unrecognized_device || isUnrecognizedDevice;

      const attendanceWrite = await supabaseAdmin
        .from('attendances')
        .update({
          check_out_at: now.toISOString(),
          check_out_photo: photoPath,
          check_out_lat: lat,
          check_out_lng: lng,
          check_out_accuracy: accuracy,
          check_out_distance_m: distanceM,
          check_out_device_id: deviceId,
          is_unrecognized_device: finalUnrecognized,
          early_leave_minutes: earlyLeaveMinutes,
          is_suspicious_location: combinedSuspicious,
          location_flags: combinedFlags,
          updated_at: now.toISOString()
        })
        .eq('id', existing.id)
        .select('id')
        .single();

      if (attendanceWrite.error || !attendanceWrite.data) {
        console.error('Presensi pulang gagal disimpan:', attendanceWrite.error || 'Baris presensi tidak dikembalikan');
        return json(
          { success: false, message: 'Presensi pulang gagal disimpan. Data belum tercatat; silakan coba kembali.' },
          { status: 500 }
        );
      }

      await createAuditLog({
        actorId: user.id,
        action: 'check_out',
        targetType: 'attendances',
        detail: { earlyLeaveMinutes, distanceM, isUnrecognizedDevice }
      });

      let outMsg = 'Presensi Pulang Berhasil Dicatat';
      if (finalUnrecognized) {
        outMsg += ' — Catatan: Anda menggunakan perangkat baru/berbeda. Notifikasi telah dikirimkan ke HR.';
      }

      return json({
        success: true,
        type: 'out',
        earlyLeaveMinutes,
        distanceM,
        isUnrecognizedDevice: finalUnrecognized,
        time: timeFormatted,
        message: outMsg
      });
    }
  } catch (err) {
    console.error('Gagal mencatat presensi:', err);
    return json({ success: false, message: 'Terjadi kesalahan sistem internal.' }, { status: 500 });
  }
}
