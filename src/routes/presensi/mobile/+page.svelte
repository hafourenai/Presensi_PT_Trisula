<script>
  import { onMount, onDestroy } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/stores';
  import {
    Camera,
    MapPin,
    Clock,
    UserCircle,
    LogOut,
    History,
    CheckCircle,
    AlertTriangle,
    XCircle,
    RotateCcw,
    Send,
    Smartphone,
    Check
  } from 'lucide-svelte';
  import { getBrowserInfo, getOrCreateDeviceId } from '$lib/device.js';
  import { calculateDistance } from '$lib/geo.js';

  let { data } = $props();

  let attendance = $state(data.attendance);
  let currentTime = $state('');
  let currentDate = $state('');
  let currentDay = $state('');
  let serverClockOffset = $state(0);
  let timeInterval;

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

  // Status Presensi
  const hasCheckedIn = $derived(!!attendance?.check_in_at);
  const hasCheckedOut = $derived(!!attendance?.check_out_at);

  // Current path for active nav
  let currentPath = $state('');
  
  $effect(() => {
    currentPath = $page.url.pathname;
  });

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
    await syncCurrentDevice();
  });

  onDestroy(() => {
    if (timeInterval) clearInterval(timeInterval);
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
  <!-- Header -->
  <header class="portal-header">
    <div class="portal-header-brand">
      <div class="portal-logo">
        <img src="/logo.jpeg" alt="Trisula Security Service" />
      </div>
      <div class="portal-brand-text">
        <h1>Trisula Security Service</h1>
        <p>Portal Kehadiran</p>
      </div>
    </div>
    <div class="portal-header-actions">
      <a href="/profil" class="portal-icon-btn" aria-label="Profil">
        <UserCircle size={20} />
      </a>
      <form method="POST" action="/auth/logout">
        <button type="submit" class="portal-icon-btn" aria-label="Keluar">
          <LogOut size={20} />
        </button>
      </form>
    </div>
  </header>

  <!-- Main Content -->
  <main class="portal-main">
    <!-- Kartu Presensi Hari Ini -->
    <section class="portal-card-navy">
      <div class="card-navy-header">
        <div class="live-indicator"></div>
        <span class="card-navy-title">PRESENSI HARI INI (WIB)</span>
      </div>
      <div class="card-navy-date">
        <span class="day">{currentDay}</span>, {currentDate}
      </div>
      
      <!-- Jam Digital -->
      <div class="digital-clock">
        <Clock class="clock-icon" size={20} />
        <span class="clock-time">{currentTime || '--:--:--'}</span>
      </div>

      <!-- Info Jam Kerja -->
      <div class="work-schedule">
        <div class="schedule-item">
          <span class="schedule-label">Jam Masuk</span>
          <span class="schedule-time">{data.settings.work_start} WIB</span>
          <span class="schedule-tolerance">+{data.settings.late_tolerance_min} menit toleransi</span>
        </div>
        <div class="schedule-item">
          <span class="schedule-label">Jam Pulang</span>
          <span class="schedule-time">{data.settings.work_end} WIB</span>
        </div>
      </div>

      <!-- Lokasi Target -->
      <div class="location-info">
        <MapPin class="location-icon" size={16} />
        <div class="location-text">
          <span class="location-label">Lokasi Target</span>
          <span class="location-value">{data.settings.location_name} (Radius {data.settings.office_radius_m} m)</span>
        </div>
      </div>
    </section>

    <!-- Kartu Presensi Masuk & Pulang -->
    <div class="attendance-cards">
      <article class="attendance-card">
        <div class="card-header">
          <span class="card-title">PRESENSI MASUK</span>
          {#if hasCheckedIn}
            <span class="status-badge status-{attendance.status === 'tepat_waktu' ? 'ontime' : 'late'}">
              {attendance.status === 'tepat_waktu' ? 'Tepat Waktu' : 'Terlambat'}
            </span>
          {:else}
            <span class="status-badge status-pending">Belum Masuk</span>
          {/if}
        </div>
        <div class="card-time">{formatCheckTime(attendance?.check_in_at)}</div>
        <button
          type="button"
          class="card-camera-btn"
          disabled={hasCheckedIn || cameraActive}
          onclick={() => startAttendanceFlow('in')}
          aria-label="Ambil foto presensi masuk"
        >
          <Camera size={20} />
        </button>
      </article>

      <article class="attendance-card">
        <div class="card-header">
          <span class="card-title">PRESENSI PULANG</span>
          {#if hasCheckedOut}
            <span class="status-badge status-ontime">Selesai</span>
          {:else}
            <span class="status-badge status-pending">Belum Pulang</span>
          {/if}
        </div>
        <div class="card-time">{formatCheckTime(attendance?.check_out_at)}</div>
        <button
          type="button"
          class="card-camera-btn"
          disabled={!hasCheckedIn || hasCheckedOut || cameraActive}
          onclick={() => startAttendanceFlow('out')}
          aria-label="Ambil foto presensi pulang"
        >
          <Camera size={20} />
        </button>
      </article>
    </div>

    <!-- Device Info Card -->
    {#if deviceSyncData?.isTrusted}
      <div class="device-card">
        <Smartphone class="device-icon" size={16} />
        <span class="device-text">
          Perangkat terdaftar: <strong>{currentDeviceInfo.deviceName}</strong> ({currentDeviceInfo.browser} di {currentDeviceInfo.os})
        </span>
        <span class="device-badge">
          <Check size={12} />
          Utama
        </span>
      </div>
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

  <!-- Bottom Navigation -->
  <nav class="bottom-nav" aria-label="Navigasi utama">
    <a 
      href="/riwayat" 
      class="nav-item {currentPath === '/riwayat' ? 'nav-item-active' : ''}"
      aria-label="Riwayat"
    >
      <History size={24} />
      <span>Riwayat</span>
    </a>
    
    <div class="nav-item-center">
      <button
        type="button"
        class="nav-camera-btn"
        onclick={() => hasCheckedIn && !hasCheckedOut ? startAttendanceFlow('out') : startAttendanceFlow('in')}
        disabled={cameraActive || (hasCheckedIn && hasCheckedOut)}
        aria-label="Presensi"
      >
        <Camera size={24} />
      </button>
      <span class="nav-center-label {currentPath === '/presensi/mobile' ? 'nav-center-label-active' : ''}">Presensi</span>
    </div>
    
    <a 
      href="/profil" 
      class="nav-item {currentPath === '/profil' ? 'nav-item-active' : ''}"
      aria-label="Profil"
    >
      <UserCircle size={24} />
      <span>Profil</span>
    </a>
  </nav>
</div>

<style>
  .mobile-portal {
    min-height: 100vh;
    background: #F4F6FB;
    padding-bottom: calc(64px + env(safe-area-inset-bottom) + 16px);
    max-width: 480px;
    margin: 0 auto;
  }

  /* Header */
  .portal-header {
    background: #FFFFFF;
    padding: 12px 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    border-bottom: 1px solid #E2E6F0;
  }

  .portal-header-brand {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .portal-logo {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    overflow: hidden;
    flex-shrink: 0;
    border: 1px solid #E2E6F0;
  }

  .portal-logo img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  .portal-brand-text {
    min-width: 0;
  }

  .portal-brand-text h1 {
    font-size: 14px;
    font-weight: 700;
    color: #111A33;
    line-height: 1.2;
    margin: 0;
  }

  .portal-brand-text p {
    font-size: 11px;
    font-weight: 500;
    color: #525B73;
    margin: 2px 0 0 0;
  }

  .portal-header-actions {
    display: flex;
    gap: 8px;
    flex-shrink: 0;
  }

  .portal-icon-btn {
    width: 44px;
    height: 44px;
    border-radius: 14px;
    background: #FFFFFF;
    border: 1px solid #E2E6F0;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #525B73;
    transition: all 0.2s;
  }

  .portal-icon-btn:hover {
    background: #F4F6FB;
    color: #0B1D63;
  }

  /* Main Content */
  .portal-main {
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  /* Kartu Navy */
  .portal-card-navy {
    background: #0B1D63;
    border-radius: 24px;
    padding: 20px;
    color: #FFFFFF;
    box-shadow: 0 4px 12px rgba(11, 29, 99, 0.15);
  }

  .card-navy-header {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
  }

  .live-indicator {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #F2C65A;
    animation: pulse 2s ease-in-out infinite;
  }

  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.5; }
  }

  .card-navy-title {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.05em;
    color: #F2C65A;
  }

  .card-navy-date {
    font-size: 13px;
    font-weight: 500;
    color: rgba(255, 255, 255, 0.9);
    margin-bottom: 16px;
  }

  .card-navy-date .day {
    font-weight: 600;
  }

  /* Digital Clock */
  .digital-clock {
    background: rgba(255, 255, 255, 0.1);
    border: 1px solid rgba(255, 255, 255, 0.15);
    border-radius: 16px;
    padding: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    margin-bottom: 16px;
  }

  .clock-icon {
    color: #F2C65A;
    flex-shrink: 0;
  }

  .clock-time {
    font-size: 28px;
    font-weight: 700;
    font-family: 'Plus Jakarta Sans', monospace;
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.02em;
  }

  /* Work Schedule */
  .work-schedule {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-bottom: 16px;
    padding-bottom: 16px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.15);
  }

  .schedule-item {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .schedule-label {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.75);
  }

  .schedule-time {
    font-size: 13px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .schedule-tolerance {
    font-size: 10px;
    color: #F2C65A;
    font-weight: 500;
  }

  /* Location Info */
  .location-info {
    display: flex;
    align-items: flex-start;
    gap: 10px;
  }

  .location-icon {
    color: #F2C65A;
    flex-shrink: 0;
    margin-top: 2px;
  }

  .location-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .location-label {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.75);
  }

  .location-value {
    font-size: 13px;
    font-weight: 600;
  }

  /* Attendance Cards */
  .attendance-cards {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }

  .attendance-card {
    background: #FFFFFF;
    border-radius: 20px;
    padding: 16px;
    box-shadow: 0 2px 8px rgba(17, 26, 51, 0.06);
    border: 1px solid #E2E6F0;
  }

  .card-header {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-bottom: 12px;
  }

  .card-title {
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.05em;
    color: #525B73;
  }

  .status-badge {
    font-size: 10px;
    font-weight: 700;
    padding: 4px 10px;
    border-radius: 999px;
    width: fit-content;
  }

  .status-ontime {
    background: #EDF8F4;
    color: #1F7A5C;
  }

  .status-late {
    background: #FFF5CC;
    color: #765000;
  }

  .status-pending {
    background: #EEF2FA;
    color: #475569;
  }

  .card-time {
    font-size: 20px;
    font-weight: 700;
    color: #111A33;
    font-variant-numeric: tabular-nums;
    margin-bottom: 12px;
  }

  .card-camera-btn {
    width: 100%;
    height: 44px;
    border-radius: 14px;
    background: #0A2AA8;
    border: none;
    color: #FFFFFF;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: all 0.2s;
    box-shadow: 0 2px 6px rgba(10, 42, 168, 0.2);
  }

  .card-camera-btn:hover:not(:disabled) {
    background: #0B1D63;
    transform: translateY(-1px);
    box-shadow: 0 4px 10px rgba(10, 42, 168, 0.3);
  }

  .card-camera-btn:disabled {
    background: #E2E6F0;
    color: #94A3B8;
    cursor: not-allowed;
    box-shadow: none;
  }

  /* Device Card */
  .device-card {
    background: #EDF8F4;
    border-radius: 20px;
    padding: 16px;
    display: flex;
    align-items: center;
    gap: 10px;
    border: 1px solid rgba(31, 122, 92, 0.15);
  }

  .device-icon {
    color: #1F7A5C;
    flex-shrink: 0;
  }

  .device-text {
    flex: 1;
    font-size: 12px;
    color: #111A33;
    min-width: 0;
  }

  .device-text strong {
    font-weight: 700;
  }

  .device-badge {
    display: flex;
    align-items: center;
    gap: 4px;
    background: #FFFFFF;
    padding: 6px 12px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
    color: #1F7A5C;
    flex-shrink: 0;
    border: 1px solid rgba(31, 122, 92, 0.2);
  }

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

  /* Bottom Navigation */
  .bottom-nav {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    background: #FFFFFF;
    border-top: 1px solid #E5E7EB;
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    align-items: end;
    height: 64px;
    padding-bottom: env(safe-area-inset-bottom);
    box-shadow: 0 -4px 12px rgba(17, 26, 51, 0.04);
    max-width: 480px;
    margin: 0 auto;
    overflow: visible;
    z-index: 100;
  }

  .nav-item {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    color: #6B7280;
    text-decoration: none;
    min-height: 48px;
    padding: 8px 0;
    padding-bottom: 8px;
    transition: color 0.2s;
    position: relative;
  }

  .nav-item span {
    font-size: 12px;
    font-weight: 500;
    line-height: 1;
  }

  .nav-item-active {
    color: #0A2AA8;
  }

  .nav-item-active span {
    font-weight: 600;
  }

  .nav-item-center {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    position: relative;
    padding-bottom: 8px;
  }

  .nav-camera-btn {
    width: 56px;
    height: 56px;
    border-radius: 50%;
    background: #0A2AA8;
    border: 4px solid #FFFFFF;
    color: #FFFFFF;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 4px 16px rgba(10, 42, 168, 0.3);
    transition: all 0.2s;
    position: absolute;
    top: -28px;
    left: 50%;
    transform: translateX(-50%);
  }

  .nav-camera-btn:hover:not(:disabled) {
    background: #0B1D63;
    transform: translateX(-50%) translateY(-2px);
    box-shadow: 0 6px 20px rgba(10, 42, 168, 0.4);
  }

  .nav-camera-btn:active:not(:disabled) {
    transform: translateX(-50%) translateY(0px);
  }

  .nav-camera-btn:disabled {
    background: #CBD5E1;
    cursor: not-allowed;
    box-shadow: 0 4px 12px rgba(203, 213, 225, 0.3);
  }

  .nav-center-label {
    font-size: 12px;
    font-weight: 500;
    color: #6B7280;
    line-height: 1;
    margin-top: 32px;
  }

  .nav-center-label-active {
    color: #0A2AA8;
    font-weight: 600;
  }

  /* Responsive */
  @media (min-width: 480px) {
    .mobile-portal {
      border-left: 1px solid #E2E6F0;
      border-right: 1px solid #E2E6F0;
    }

    .portal-header,
    .bottom-nav {
      border-left: 1px solid #E2E6F0;
      border-right: 1px solid #E2E6F0;
    }
  }

  /* Ensure proper spacing on small screens */
  @media (max-width: 374px) {
    .nav-item span,
    .nav-center-label {
      font-size: 11px;
    }
    
    .nav-camera-btn {
      width: 52px;
      height: 52px;
      top: -26px;
    }
  }
</style>
