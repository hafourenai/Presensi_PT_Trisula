<script>
  import { onMount, onDestroy } from 'svelte';
  import { goto } from '$app/navigation';
  import {
    Camera,
    MapPin,
    LogIn,
    LogOut,
    UserCircle,
    CheckCircle,
    AlertTriangle,
    XCircle,
    RotateCcw,
    Send,
    Smartphone,
    Check
  } from '@lucide/svelte';
  import { getBrowserInfo, getOrCreateDeviceId } from '$lib/device.js';
  import { calculateDistance } from '$lib/geo.js';
  import { getAttendanceWindow, getCheckoutWindow, getJakartaClockSeconds, parseClockSeconds } from '$lib/attendance-time.js';
  import { registerAttendanceAction } from '$lib/attendance-action.js';

  let { data } = $props();

  let attendance = $state(data.attendance);
  let currentTime = $state('');
  let currentDate = $state('');
  let currentDay = $state('');
  let serverClockOffset = $state(0);
  let timeInterval;
  let unregisterAttendanceAction;

  // Kamera State
  let videoEl = $state(null);
  let stream = $state(null);
  let cameraActive = $state(false);
  let cameraLoading = $state(false);
  let cameraError = $state('');

  // Foto & Presensi State
  let capturedPhoto = $state(null);
  let previewUrl = $state('');
  let submitting = $state(false);
  let submitResult = $state(null);
  let activeType = $state('in'); // 'in' or 'out'

  // GPS State
  let locationLoading = $state(false);
  let locationData = $state({
    lat: null,
    lng: null,
    accuracy: null
  });
  let locationError = $state('');
  let distanceToOffice = $state(null);
  let watchId = null;

  // Device Info
  let currentDeviceInfo = $state({ deviceName: '', browser: '', os: '' });
  let deviceSyncData = $state(null);
  let attendanceFeedback = $state('');
  let currentSeconds = $state(getJakartaClockSeconds());

  // Status Presensi
  const hasCheckedIn = $derived(!!attendance?.check_in_at);
  const hasCheckedOut = $derived(!!attendance?.check_out_at);
  const attendanceWindow = $derived(getAttendanceWindow({
    currentMinutes: Math.floor(currentSeconds / 60),
    workStart: data.settings.work_start,
    workEnd: data.settings.work_end,
    toleranceMinutes: data.settings.late_tolerance_min
  }));
  const checkoutWindow = $derived(getCheckoutWindow({ currentSeconds, workEnd: data.settings.work_end }));

  function handleAttendanceAction() {
    attendanceFeedback = '';
    if (hasCheckedIn && hasCheckedOut) {
      attendanceFeedback = 'Presensi hari ini sudah lengkap.';
      return;
    }
    if (!hasCheckedIn) {
      if (!attendanceWindow.allowed || currentSeconds >= parseClockSeconds(data.settings.work_end)) {
        attendanceFeedback = `Presensi masuk ditutup pukul ${formatScheduleTime(data.settings.work_end)} WIB.`;
        return;
      }
      startAttendanceFlow('in');
      return;
    }
    if (!checkoutWindow.allowed) {
      attendanceFeedback = `Presensi pulang dibuka pukul ${formatScheduleTime(data.settings.work_end)} WIB.`;
      return;
    }
    startAttendanceFlow('out');
  }


  function updateClock() {
    const now = new Date(Date.now() - serverClockOffset);
    
    // Format jam HH:MM:SS
    const timeParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).formatToParts(now);
    
    const h = timeParts.find(p => p.type === 'hour')?.value || '00';
    const m = timeParts.find(p => p.type === 'minute')?.value || '00';
    const s = timeParts.find(p => p.type === 'second')?.value || '00';
    currentTime = `${h}:${m}:${s}`;
    currentSeconds = getJakartaClockSeconds(now);

    // Format hari dan tanggal
    const dateFormatter = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
    const fullDate = dateFormatter.format(now);
    const parts = fullDate.split(', ');
    currentDay = parts[0];
    currentDate = parts[1];
  }

  onMount(async () => {
    currentDeviceInfo = getBrowserInfo();
    serverClockOffset = Date.now() - data.serverNow;
    updateClock();
    timeInterval = setInterval(updateClock, 1000);
    startLocationWatch();
    unregisterAttendanceAction = registerAttendanceAction(handleAttendanceAction);
    await syncCurrentDevice();
  });

  onDestroy(() => {
    if (timeInterval) clearInterval(timeInterval);
    unregisterAttendanceAction?.();
    if (watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId);
    }
    stopCamera();
  });

  function startLocationWatch() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      locationError = 'Perangkat tidak mendukung geolokasi GPS.';
      return;
    }

    locationLoading = true;
    locationError = '';

    navigator.geolocation.getCurrentPosition(handlePositionUpdate, handlePositionError, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 0
    });

    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    watchId = navigator.geolocation.watchPosition(handlePositionUpdate, handlePositionError, {
      enableHighAccuracy: true,
      timeout: 20000,
      maximumAge: 3000
    });
  }

  function handlePositionUpdate(pos) {
    locationLoading = false;
    locationData = {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy
    };

    if (data.settings?.office_lat && data.settings?.office_lng) {
      distanceToOffice = calculateDistance(
        pos.coords.latitude,
        pos.coords.longitude,
        data.settings.office_lat,
        data.settings.office_lng
      );
    }
  }

  function handlePositionError(err) {
    locationLoading = false;
    if (err.code === 1) {
      locationError = 'Izin lokasi GPS ditolak. Aktifkan izin GPS untuk melanjutkan.';
    } else {
      locationError = 'Gagal mendeteksi koordinat GPS.';
    }
  }

  async function syncCurrentDevice() {
    try {
      const devInfo = getBrowserInfo();
      const devId = getOrCreateDeviceId();
      const res = await fetch('/api/device/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId: devId,
          deviceName: devInfo.deviceName,
          browser: devInfo.browser,
          os: devInfo.os
        })
      });
      const json = await res.json();
      if (json.success) {
        if (json.needsRegistration) {
          await goto('/ganti-password');
          return;
        }
        deviceSyncData = json;
      }
    } catch (e) {
      console.warn('Gagal sinkronisasi device:', e);
    }
  }

  async function startAttendanceFlow(type) {
    const nowSeconds = getJakartaClockSeconds(new Date(Date.now() - serverClockOffset));
    const window = getAttendanceWindow({
      currentMinutes: Math.floor(nowSeconds / 60),
      workStart: data.settings.work_start,
      workEnd: data.settings.work_end,
      toleranceMinutes: data.settings.late_tolerance_min
    });
    const checkout = getCheckoutWindow({ currentSeconds: nowSeconds, workEnd: data.settings.work_end });
    if (type === 'in' && (!window.allowed || nowSeconds >= parseClockSeconds(data.settings.work_end))) {
      attendanceFeedback = `Presensi masuk ditutup pukul ${formatScheduleTime(data.settings.work_end)} WIB.`;
      return;
    }
    if (type === 'out' && !checkout.allowed) {
      attendanceFeedback = `Presensi pulang dibuka pukul ${formatScheduleTime(data.settings.work_end)} WIB.`;
      return;
    }
    attendanceFeedback = '';
    activeType = type;
    capturedPhoto = null;
    previewUrl = '';
    submitResult = null;
    cameraError = '';
    cameraLoading = true;

    try {
      const constraints = {
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 }
        },
        audio: false
      };

      stream = await navigator.mediaDevices.getUserMedia(constraints);
      cameraActive = true;
      cameraLoading = false;

      setTimeout(() => {
        if (videoEl) {
          videoEl.srcObject = stream;
          videoEl.play();
        }
      }, 100);
    } catch (err) {
      cameraLoading = false;
      cameraActive = false;
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        cameraError = 'Izin kamera ditolak. Aktifkan izin akses kamera pada browser.';
      } else {
        cameraError = 'Kamera tidak dapat diakses.';
      }
    }
  }

  function stopCamera() {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      stream = null;
    }
    cameraActive = false;
  }

  function capturePhoto() {
    if (!videoEl) return;

    const width = 480;
    const height = (videoEl.videoHeight / videoEl.videoWidth) * width || 360;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(videoEl, 0, 0, width, height);

    canvas.toBlob(
      (blob) => {
        capturedPhoto = blob;
        previewUrl = URL.createObjectURL(blob);
        stopCamera();
      },
      'image/jpeg',
      0.65
    );
  }

  function retakePhoto() {
    capturedPhoto = null;
    previewUrl = '';
    startAttendanceFlow(activeType);
  }

  async function submitAttendance() {
    if (!capturedPhoto) return;

    // Cek lokasi terlebih dahulu
    if (locationData.lat === null) {
      submitResult = {
        success: false,
        message: 'Lokasi GPS belum terdeteksi. Pastikan GPS aktif dan izin diberikan.'
      };
      return;
    }

    if (distanceToOffice !== null && distanceToOffice > data.settings.office_radius_m) {
      submitResult = {
        success: false,
        message: `Anda berada ${distanceToOffice}m dari lokasi. Harus dalam radius ${data.settings.office_radius_m}m.`
      };
      return;
    }

    submitting = true;
    submitResult = null;

    try {
      const deviceInfo = getBrowserInfo();
      const deviceId = getOrCreateDeviceId();

      const formData = new FormData();
      formData.append('type', activeType);
      formData.append('photo', capturedPhoto, `${activeType}.jpg`);
      if (locationData.lat !== null) formData.append('lat', locationData.lat.toString());
      if (locationData.lng !== null) formData.append('lng', locationData.lng.toString());
      if (locationData.accuracy !== null) formData.append('accuracy', locationData.accuracy.toString());

      formData.append('device_id', deviceId);
      formData.append('device_name', deviceInfo.deviceName);
      formData.append('browser', deviceInfo.browser);
      formData.append('os', deviceInfo.os);

      const res = await fetch('/api/presensi', {
        method: 'POST',
        body: formData
      });

      const json = await res.json();
      if (json.needsRegistration) {
        await goto('/ganti-password');
        return;
      }
      
      submitResult = json;
      submitting = false;

      if (json.success) {
        if (activeType === 'in') {
          attendance = {
            ...attendance,
            check_in_at: new Date().toISOString(),
            status: json.status,
            late_minutes: json.lateMinutes
          };
        } else {
          attendance = {
            ...attendance,
            check_out_at: new Date().toISOString()
          };
        }
        
        // Tutup kamera dan reset foto setelah 2 detik
        setTimeout(() => {
          capturedPhoto = null;
          previewUrl = '';
        }, 2000);
      }
    } catch (err) {
      submitting = false;
      submitResult = {
        success: false,
        message: 'Gagal mengirim data. Periksa koneksi internet.'
      };
    }
  }

  function formatScheduleTime(value) {
    const totalSeconds = parseClockSeconds(value);
    if (!Number.isInteger(totalSeconds)) return String(value || '--:--:--');
    const hours = Math.floor(totalSeconds / 3600).toString().padStart(2, '0');
    const minutes = Math.floor((totalSeconds % 3600) / 60).toString().padStart(2, '0');
    const seconds = (totalSeconds % 60).toString().padStart(2, '0');
    return `${hours}:${minutes}:${seconds}`;
  }

  function formatCheckTime(isoString) {
    if (!isoString) return '--:--';
    const date = new Date(isoString);
    const parts = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit'
    }).formatToParts(date);
    const h = parts.find(p => p.type === 'hour')?.value || '00';
    const m = parts.find(p => p.type === 'minute')?.value || '00';
    return `${h}:${m}`;
  }
</script>

<svelte:head>
  <title>Portal Kehadiran — Trisula Security Service</title>
</svelte:head>

<div class="mobile-portal">
  <!-- Main Content -->
  <main class="portal-main">
    <!-- Kartu Presensi Hari Ini -->
    <section class="portal-card-navy">
      <div class="card-navy-header"><span class="live-indicator" aria-hidden="true"></span><span class="card-navy-title">PRESENSI HARI INI (WIB)</span></div>
      <div class="card-navy-date"><span class="day">{currentDay}</span>, {currentDate}</div>
      <div class="digital-clock" aria-label={`Waktu sekarang ${currentTime || '--:--:--'} WIB`}>
        <span class="clock-main">{(currentTime || '--:--:--').slice(0, 5)}</span><span class="clock-seconds">:{(currentTime || '--:--:--').slice(6, 8)}</span><span class="clock-zone">WIB</span>
      </div>
      <div class="work-schedule">
        <div class="schedule-item"><span class="schedule-label">Jam Masuk</span><span class="schedule-time">{formatScheduleTime(data.settings.work_start)} WIB</span><span class="schedule-tolerance">+{data.settings.late_tolerance_min} menit toleransi</span></div>
        <div class="schedule-item"><span class="schedule-label">Jam Pulang</span><span class="schedule-time">{formatScheduleTime(data.settings.work_end)} WIB</span></div>
      </div>
      <div class="location-info"><span class="location-icon-wrap"><MapPin class="location-icon" size={16} /></span><div class="location-text"><span class="location-label">Lokasi Target</span><span class="location-value">{data.settings.location_name} (Radius {data.settings.office_radius_m} m)</span></div></div>
    </section>

    {#if attendanceFeedback}
      <p class="attendance-feedback" role="status">{attendanceFeedback}</p>
    {/if}

    <!-- Read-only attendance status tiles -->
    <div class="attendance-cards">
      <article class="attendance-card">
        <div class="card-header"><span class="card-title">PRESENSI MASUK</span><span class="card-icon card-icon-in"><LogIn size={16} /></span></div>
        {#if hasCheckedIn}<span class="status-badge status-{attendance.status === 'tepat_waktu' ? 'ontime' : 'late'}"><i></i>{attendance.status === 'tepat_waktu' ? 'Tepat Waktu' : 'Terlambat'}</span>{:else}<span class="status-badge status-pending"><i></i>Belum Masuk</span>{/if}
        <div class="card-time">{formatCheckTime(attendance?.check_in_at)}</div>
        <span class="attendance-progress {hasCheckedIn ? 'is-filled in-filled' : ''}" aria-hidden="true"></span>
      </article>
      <article class="attendance-card">
        <div class="card-header"><span class="card-title">PRESENSI PULANG</span><span class="card-icon card-icon-out"><LogOut size={16} /></span></div>
        {#if hasCheckedOut}<span class="status-badge status-ontime"><i></i>Selesai</span>{:else}<span class="status-badge status-pending"><i></i>Belum Pulang</span>{/if}
        <div class="card-time">{formatCheckTime(attendance?.check_out_at)}</div>
        <span class="attendance-progress {hasCheckedOut ? 'is-filled' : ''}" aria-hidden="true"></span>
      </article>
    </div>

    <!-- Device Info Card -->
    {#if deviceSyncData?.isTrusted}
      <div class="device-card"><span class="device-icon-wrap"><Smartphone class="device-icon" size={17} /></span><span class="device-text"><span>Perangkat terdaftar</span><strong>{currentDeviceInfo.deviceName}</strong></span><span class="device-badge"><Check size={12} /><span>Perangkat Utama</span></span></div>
    {:else if deviceSyncData}
      <div class="device-card device-card-warning"><span class="device-icon-wrap"><Smartphone class="device-icon" size={17} /></span><span class="device-text"><span>Perangkat terdaftar</span><strong>{deviceSyncData.primaryDevice?.device_name || 'Perangkat utama lain'}</strong></span><span class="device-badge device-badge-warning"><AlertTriangle size={12} /><span>Perangkat Berbeda</span></span></div>
    {/if}

    <!-- Modal Kamera -->
    {#if cameraActive || previewUrl}
      <div class="camera-modal">
        <div class="camera-modal-backdrop" onclick={() => { stopCamera(); capturedPhoto = null; previewUrl = ''; }}></div>
        <div class="camera-modal-content">
          {#if cameraActive}
            <div class="camera-view">
              <video bind:this={videoEl} autoplay playsinline muted class="camera-video"></video>
              <div class="camera-overlay">
                <div class="camera-guide"></div>
                <p class="camera-hint">Posisikan wajah di dalam bingkai</p>
              </div>
            </div>
            <div class="camera-actions">
              <button type="button" class="btn-secondary" onclick={stopCamera}>Batal</button>
              <button type="button" class="btn-primary" onclick={capturePhoto}>
                <Camera size={18} />
                Ambil Foto
              </button>
            </div>
          {:else if previewUrl}
            <div class="photo-preview">
              <img src={previewUrl} alt="Pratinjau Presensi" />
            </div>
            
            {#if submitResult}
              <div class="submit-result {submitResult.success ? 'result-success' : 'result-error'}">
                {#if submitResult.success}
                  <CheckCircle size={20} />
                {:else}
                  <XCircle size={20} />
                {/if}
                <span>{submitResult.message}</span>
              </div>
            {/if}

            <div class="camera-actions">
              <button type="button" class="btn-secondary" onclick={retakePhoto} disabled={submitting}>
                <RotateCcw size={18} />
                Foto Ulang
              </button>
              <button type="button" class="btn-primary" onclick={submitAttendance} disabled={submitting}>
                {#if submitting}
                  <span class="spinner"></span>
                  Mengirim...
                {:else}
                  <Send size={18} />
                  Kirim Presensi
                {/if}
              </button>
            </div>
          {/if}

          {#if cameraError}
            <div class="camera-error">
              <AlertTriangle size={20} />
              <p>{cameraError}</p>
            </div>
          {/if}
        </div>
      </div>
    {/if}
  </main>

</div>

<style>
  .mobile-portal { min-height: 100vh; background: #F4F6FB; padding-bottom: calc(104px + env(safe-area-inset-bottom)); max-width: 480px; margin: 0 auto; }
  .portal-main { padding: 12px 14px 18px; display: flex; flex-direction: column; gap: 12px; }
  .portal-card-navy { position: relative; isolation: isolate; overflow: hidden; border: 1px solid rgba(255,255,255,.09); border-radius: 22px; padding: 15px; color: #fff; background: linear-gradient(135deg,#0D2266 0%,#071338 100%); box-shadow: 0 10px 24px rgba(7,19,56,.16); }
  .portal-card-navy::before { content: ''; position: absolute; z-index: 2; top: 0; left: 50%; width: 72px; height: 2px; transform: translateX(-50%); background: #D6AD55; }
  .portal-card-navy::after { content: ''; position: absolute; z-index: 0; top: -54px; right: -52px; width: 170px; height: 170px; border: 1px solid rgba(255,255,255,.055); border-radius: 50%; box-shadow: 0 0 0 18px rgba(255,255,255,.025),0 0 0 38px rgba(255,255,255,.018); pointer-events: none; }
  .portal-card-navy > * { position: relative; z-index: 1; }
  .card-navy-header { display:flex; align-items:center; gap:8px; margin-bottom:4px; }
  .live-indicator { width:7px; height:7px; border-radius:50%; background:#D9B35B; box-shadow:0 0 0 3px rgba(217,179,91,.14); }
  .card-navy-title { font-size:10px; font-weight:800; letter-spacing:.12em; color:#F2D99A; }
  .card-navy-date { color:#DCE7FA; font-size:12px; margin-bottom:6px; }
  .card-navy-date .day { font-weight:650; }
  .digital-clock { display:flex; align-items:baseline; justify-content:center; gap:3px; margin:4px 0 12px; color:#fff; font-variant-numeric:tabular-nums; white-space:nowrap; }
  .clock-main { font-size:clamp(37px,11vw,46px); font-weight:800; line-height:1; letter-spacing:-.045em; }
  .clock-seconds { color:#D5DFEF; font-size:20px; font-weight:650; }
  .clock-zone { align-self:center; margin-left:5px; border:1px solid rgba(255,255,255,.13); border-radius:999px; padding:4px 7px; background:rgba(2,8,28,.32); color:#E1E8F3; font-size:9px; font-weight:750; letter-spacing:.08em; }
  .work-schedule { position:relative; display:grid; grid-template-columns:1fr 1fr; gap:10px; margin:0 0 11px; padding:10px 11px; border:1px solid rgba(255,255,255,.09); border-radius:14px; background:rgba(255,255,255,.06); }
  .work-schedule::after { content:''; position:absolute; top:10px; bottom:10px; left:50%; width:1px; background:rgba(255,255,255,.11); }
  .schedule-item { display:flex; min-width:0; flex-direction:column; gap:3px; }
  .schedule-label { color:#C4D0E4; font-size:10px; }
  .schedule-time { color:#fff; font-size:clamp(10px,3vw,12px); font-weight:750; font-variant-numeric:tabular-nums; white-space:nowrap; }
  .schedule-tolerance { color:#F0D28D; font-size:9px; font-weight:600; }
  .location-info { display:flex; align-items:center; gap:8px; }
  .location-icon-wrap { display:grid; width:28px; height:28px; flex:none; place-items:center; border:1px solid rgba(255,255,255,.1); border-radius:9px; background:rgba(255,255,255,.07); }
  .location-icon { color:#E2C476; }
  .location-text { display:flex; min-width:0; flex-direction:column; gap:1px; }
  .location-label { color:#C4D0E4; font-size:9px; }
  .location-value { color:#fff; font-size:11px; font-weight:650; }
  .attendance-feedback { margin:0; border:1px solid #CBD5E1; border-radius:12px; padding:9px 12px; background:#fff; color:#334155; font-size:11px; font-weight:650; }
  .attendance-cards { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
  .attendance-card { position:relative; display:flex; min-width:0; min-height:126px; flex-direction:column; align-items:flex-start; padding:12px; overflow:hidden; border:1px solid #E2E8F0; border-radius:16px; background:#fff; box-shadow:0 2px 5px rgba(15,23,42,.035),0 8px 18px rgba(15,23,42,.035); }
  .card-header { display:flex; width:100%; align-items:center; justify-content:space-between; gap:6px; margin-bottom:9px; }
  .card-title { color:#475569; font-size:9px; font-weight:800; letter-spacing:.075em; white-space:nowrap; }
  .card-icon { display:grid; width:27px; height:27px; flex:none; place-items:center; border-radius:9px; }
  .card-icon-in { color:#234AB3; background:#EAF0FF; }
  .card-icon-out { color:#64748B; background:#F1F5F9; }
  .status-badge { display:inline-flex; align-items:center; gap:5px; width:fit-content; border-radius:999px; padding:4px 7px; font-size:9px; font-weight:700; white-space:nowrap; }
  .status-badge i { width:5px; height:5px; border-radius:50%; background:currentColor; }
  .status-ontime { background:#E6F5EF; color:#17684E; }
  .status-late { background:#FFF5CC; color:#765000; }
  .status-pending { background:#EEF2FA; color:#475569; }
  .card-time { margin-top:9px; color:#0F172A; font-size:clamp(16px,4.6vw,20px); font-weight:750; font-variant-numeric:tabular-nums; white-space:nowrap; }
  .attendance-progress { width:100%; height:2px; margin-top:auto; border-radius:99px; background:#E2E8F0; }
  .attendance-progress.is-filled { background:#0F34A8; }
  .attendance-progress.in-filled { background:#0F34A8; }
  .attendance-progress:not(.in-filled).is-filled { background:#1F7A5C; }
  .device-card { position:relative; display:flex; min-height:62px; align-items:center; gap:9px; overflow:hidden; padding:10px 11px 10px 14px; border:1px solid #D1FAE5; border-radius:16px; background:#fff; box-shadow:0 4px 12px rgba(15,23,42,.045); }
  .device-card::before { content:''; position:absolute; top:9px; bottom:9px; left:0; width:3px; border-radius:0 4px 4px 0; background:#34A879; }
  .device-icon-wrap { display:grid; width:34px; height:34px; flex:none; place-items:center; border-radius:11px; background:#EAF8F1; }
  .device-icon { color:#1F7A5C; }
  .device-text { display:flex; min-width:0; flex:1; flex-direction:column; gap:2px; color:#475569; font-size:10px; }
  .device-text strong { overflow:hidden; color:#0F172A; font-size:11px; font-weight:700; text-overflow:ellipsis; white-space:nowrap; }
  .device-badge { display:inline-flex; flex:none; align-items:center; gap:4px; border:1px solid #A7F3D0; border-radius:999px; padding:5px 7px; background:#ECFDF5; color:#17684E; font-size:9px; font-weight:750; white-space:nowrap; }
  .device-card-warning { border-color:#F2D4A1; }
  .device-card-warning::before { background:#B7791F; }
  .device-badge-warning { border-color:#E8C45A; background:#FFF8E1; color:#765000; }

  /* Camera Modal */
  .camera-modal {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }

  .camera-modal-backdrop {
    position: absolute;
    inset: 0;
    background: rgba(17, 26, 51, 0.8);
    backdrop-filter: blur(4px);
  }

  .camera-modal-content {
    position: relative;
    width: 100%;
    max-width: 420px;
    background: #FFFFFF;
    border-radius: 24px;
    overflow: hidden;
    box-shadow: 0 20px 50px rgba(17, 26, 51, 0.3);
  }

  .camera-view {
    position: relative;
    aspect-ratio: 4/3;
    background: #000;
  }

  .camera-video {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .camera-overlay {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    padding: 24px;
    pointer-events: none;
  }

  .camera-guide {
    width: 180px;
    height: 240px;
    border: 3px dashed rgba(255, 255, 255, 0.6);
    border-radius: 50%;
    margin-top: auto;
    margin-bottom: auto;
  }

  .camera-hint {
    color: #FFFFFF;
    font-size: 13px;
    font-weight: 600;
    text-align: center;
    text-shadow: 0 2px 8px rgba(0, 0, 0, 0.5);
  }

  .photo-preview {
    aspect-ratio: 4/3;
    overflow: hidden;
  }

  .photo-preview img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .submit-result {
    padding: 16px;
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 13px;
    font-weight: 600;
  }

  .result-success {
    background: #EDF8F4;
    color: #1F7A5C;
  }

  .result-error {
    background: #FEE2E2;
    color: #991B1B;
  }

  .camera-actions {
    padding: 16px;
    display: flex;
    gap: 12px;
  }

  .btn-secondary,
  .btn-primary {
    flex: 1;
    height: 48px;
    border-radius: 16px;
    font-size: 14px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    transition: all 0.2s;
    border: none;
  }

  .btn-secondary {
    background: #F4F6FB;
    color: #525B73;
    border: 1px solid #E2E6F0;
  }

  .btn-secondary:hover:not(:disabled) {
    background: #E2E6F0;
  }

  .btn-primary {
    background: #0A2AA8;
    color: #FFFFFF;
    box-shadow: 0 4px 12px rgba(10, 42, 168, 0.25);
  }

  .btn-primary:hover:not(:disabled) {
    background: #0B1D63;
    transform: translateY(-1px);
    box-shadow: 0 6px 16px rgba(10, 42, 168, 0.35);
  }

  .btn-primary:disabled,
  .btn-secondary:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .spinner {
    width: 16px;
    height: 16px;
    border: 2px solid rgba(255, 255, 255, 0.3);
    border-top-color: #FFFFFF;
    border-radius: 50%;
    animation: spin 0.6s linear infinite;
  }

  @keyframes spin {
    to { transform: rotate(360deg); }
  }

  .camera-error {
    padding: 16px;
    background: #FEE2E2;
    color: #991B1B;
    display: flex;
    align-items: flex-start;
    gap: 10px;
    font-size: 13px;
  }

  /* Responsive */
  @media (min-width: 480px) {
    .mobile-portal {
      border-left: 1px solid #E2E6F0;
      border-right: 1px solid #E2E6F0;
    }
  }
</style>
