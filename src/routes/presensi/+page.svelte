<script>
  import { onMount, onDestroy } from 'svelte';
  import { goto } from '$app/navigation';
  import {
    Camera,
    MapPin,
    LogIn,
    LogOut,
    Clock,
    CheckCircle,
    AlertTriangle,
    XCircle,
    RefreshCw,
    Send,
    Sparkles,
    ShieldAlert,
    Info,
    RotateCcw,
    Smartphone,
    Check
  } from '@lucide/svelte';
  import { getBrowserInfo, getOrCreateDeviceId } from '$lib/device.js';
  import { calculateDistance } from '$lib/geo.js';
  import { formatClockTime, getAttendanceWindow, getCheckoutWindow, getJakartaClockSeconds } from '$lib/attendance-time.js';

  let { data } = $props();

  let attendance = $state(data.attendance);
  let currentTime = $state('');
  let serverClockOffset = $state(0);
  let currentSeconds = $state(getJakartaClockSeconds());
  let timeInterval;

  // Device Sync State
  let deviceSyncLoading = $state(true);
  let deviceSyncData = $state(null);
  let deviceSyncError = $state('');
  let watchId = null;

  // Kamera & MediaPipe State
  let videoEl = $state(null);
  let canvasEl = $state(null);
  let stream = $state(null);
  let cameraActive = $state(false);
  let cameraLoading = $state(false);
  let cameraError = $state('');

  let faceDetector = null;
  let detectorReady = $state(false);
  let facesDetected = $state(0);
  let animationFrameId = null;

  // Foto & Presensi State
  let capturedPhoto = $state(null);
  let previewUrl = $state('');
  let submitting = $state(false);
  let submitResult = $state(null);
  let activeType = $state('in'); // 'in' or 'out'
  let attendanceCompleted = $state(false); // Flag untuk lock form setelah submit berhasil

  // GPS State & Anti-Fake GPS Signals
  let locationLoading = $state(false);
  let locationData = $state({
    lat: null,
    lng: null,
    accuracy: null,
    timestamp: null,
    isMock: false,
    altitude: null,
    speed: null
  });
  let locationError = $state('');
  let distanceToOffice = $state(null);

  // Status Presensi Hari Ini
  const hasCheckedIn = $derived(!!attendance?.check_in_at);
  const hasCheckedOut = $derived(!!attendance?.check_out_at);
  let currentDeviceInfo = $state({ deviceName: '', browser: '', os: '' });

  // Validasi waktu kerja
  function getCurrentMinutes() {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(new Date());
    return Number(parts.find((part) => part.type === 'hour')?.value || 0) * 60 +
      Number(parts.find((part) => part.type === 'minute')?.value || 0);
  }

  let currentMinutes = $state(getCurrentMinutes());
  const checkoutTime = $derived(formatClockTime(data.settings.work_end));
  const checkoutWindow = $derived(getCheckoutWindow({ currentSeconds, workEnd: data.settings.work_end }));
  const checkoutAllowed = $derived(hasCheckedIn && !hasCheckedOut && checkoutWindow.allowed);

  const timeStatus = $derived.by(() => {
    const window = getAttendanceWindow({
      currentMinutes,
      workStart: data.settings.work_start,
      workEnd: data.settings.work_end,
      toleranceMinutes: data.settings.late_tolerance_min
    });
    if (window.phase === 'closed') {
      return { allowed: false, message: `Presensi masuk sudah ditutup pada ${data.settings.work_end} WIB` };
    }
    if (window.phase === 'before_deadline') {
      return { allowed: true, message: `Presensi tersedia. Batas tepat waktu ${data.settings.work_start} WIB` };
    }
    if (window.phase === 'tolerance') {
      return { allowed: true, message: `Masa toleransi hingga ${data.settings.work_start} WIB + ${data.settings.late_tolerance_min} menit` };
    }
    return { allowed: true, message: `Terlambat ${window.lateMinutes} menit dari batas ${data.settings.work_start} WIB` };
  });

  function updateClock() {
    const now = new Date(Date.now() - serverClockOffset);
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).formatToParts(now);
    const h = parts.find(p => p.type === 'hour')?.value || '00';
    const m = parts.find(p => p.type === 'minute')?.value || '00';
    const s = parts.find(p => p.type === 'second')?.value || '00';
    currentTime = `${h}:${m}:${s}`;
    currentSeconds = getJakartaClockSeconds(now);
  }

  onMount(async () => {
    currentDeviceInfo = getBrowserInfo();
    serverClockOffset = Date.now() - data.serverNow;
    updateClock();
    timeInterval = setInterval(() => {
      updateClock();
      // Force re-evaluation of derived time validation
      currentMinutes = getCurrentMinutes();
    }, 1000);
    startLocationWatch();
    syncCurrentDevice();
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
    const isMocked = !!(pos.coords?.isMock || (pos.coords && 'mocked' in pos.coords && pos.coords.mocked));

    locationData = {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
      timestamp: pos.timestamp,
      isMock: isMocked,
      altitude: pos.coords.altitude,
      speed: pos.coords.speed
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
      locationError = 'Izin lokasi GPS ditolak oleh browser. Wajib mengaktifkan izin GPS untuk presensi.';
    } else {
      locationError = 'Gagal mendeteksi koordinat GPS perangkat.';
    }
  }

  async function syncCurrentDevice() {
    deviceSyncLoading = true;
    deviceSyncError = '';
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
      } else {
        deviceSyncError = json.message || 'Gagal memverifikasi status perangkat.';
      }
    } catch (e) {
      console.warn('Gagal sinkronisasi data device:', e);
      deviceSyncError = 'Tidak dapat memverifikasi perangkat saat ini. Periksa koneksi internet Anda.';
    } finally {
      deviceSyncLoading = false;
    }
  }

  async function initFaceDetector() {
    if (faceDetector) return;
    try {
      const vision = await import('@mediapipe/tasks-vision');
      const wasmFileset = await vision.FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
      );
      faceDetector = await vision.FaceDetector.createFromOptions(wasmFileset, {
        baseOptions: {
          modelAssetPath:
            'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
          delegate: 'GPU'
        },
        runningMode: 'VIDEO',
        minDetectionConfidence: 0.5
      });
      detectorReady = true;
    } catch (err) {
      console.warn('Fallback CPU untuk face detector:', err);
      try {
        const vision = await import('@mediapipe/tasks-vision');
        const wasmFileset = await vision.FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
        );
        faceDetector = await vision.FaceDetector.createFromOptions(wasmFileset, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
            delegate: 'CPU'
          },
          runningMode: 'VIDEO',
          minDetectionConfidence: 0.5
        });
        detectorReady = true;
      } catch (e) {
        console.error('Gagal menginisialisasi detektor wajah:', e);
      }
    }
  }

  async function startAttendanceFlow(type) {
    if (type === 'out' && !getCheckoutWindow({ currentSeconds, workEnd: data.settings.work_end }).allowed) {
      submitResult = { success: false, message: `Presensi pulang baru dapat diakses mulai pukul ${checkoutTime} WIB.` };
      return;
    }
    // Validasi waktu kerja
    if (type === 'in' && !timeStatus.allowed) {
      submitResult = {
        success: false,
        message: timeStatus.message
      };
      return;
    }

    activeType = type;
    capturedPhoto = null;
    previewUrl = '';
    submitResult = null;
    cameraError = '';
    cameraLoading = true;

    try {
      await initFaceDetector();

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

      // Hubungkan video stream
      setTimeout(() => {
        if (videoEl) {
          videoEl.srcObject = stream;
          videoEl.play();
          detectFaces();
        }
      }, 100);
    } catch (err) {
      cameraLoading = false;
      cameraActive = false;
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        cameraError = 'Izin kamera ditolak. Mohon aktifkan izin akses kamera pada browser Anda.';
      } else {
        cameraError = 'Kamera tidak dapat diakses atau sedang digunakan oleh aplikasi lain.';
      }
    }
  }

  function detectFaces() {
    if (!videoEl || !cameraActive || !faceDetector) return;

    if (videoEl.readyState >= 2) {
      const nowMs = performance.now();
      const detections = faceDetector.detectForVideo(videoEl, nowMs);
      facesDetected = detections.detections.length;
    }

    animationFrameId = requestAnimationFrame(detectFaces);
  }

  function stopCamera() {
    if (animationFrameId) cancelAnimationFrame(animationFrameId);
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      stream = null;
    }
    cameraActive = false;
    facesDetected = 0;
  }

  function capturePhoto() {
    if (!videoEl || facesDetected !== 1) return;

    const width = 480;
    const height = (videoEl.videoHeight / videoEl.videoWidth) * width || 360;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    // Draw video frame
    ctx.drawImage(videoEl, 0, 0, width, height);

    canvas.toBlob(
      (blob) => {
        capturedPhoto = blob;
        previewUrl = URL.createObjectURL(blob);
        stopCamera();
      },
      'image/jpeg',
      0.65 // Kompresi JPEG target < 50KB
    );
  }

  function retakePhoto() {
    capturedPhoto = null;
    previewUrl = '';
    startAttendanceFlow(activeType);
  }

  async function submitAttendance() {
    if (activeType === 'out' && !getCheckoutWindow({ currentSeconds, workEnd: data.settings.work_end }).allowed) {
      submitResult = { success: false, message: `Presensi pulang baru dapat diakses mulai pukul ${checkoutTime} WIB.` };
      return;
    }
    if (!capturedPhoto) return;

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
      if (locationData.timestamp !== null) formData.append('timestamp', locationData.timestamp.toString());
      if (locationData.isMock) formData.append('is_mock', 'true');
      if (locationData.altitude !== null) formData.append('altitude', locationData.altitude.toString());
      if (locationData.speed !== null) formData.append('speed', locationData.speed.toString());

      // Device identifiers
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
        attendanceCompleted = true; // Lock form setelah sukses
        // Update state lokal
        if (activeType === 'in') {
          attendance = {
            ...attendance,
            check_in_at: new Date().toISOString(),
            status: json.status,
            late_minutes: json.lateMinutes,
            check_in_distance_m: json.distanceM
          };
        } else {
          attendance = {
            ...attendance,
            check_out_at: new Date().toISOString(),
            early_leave_minutes: json.earlyLeaveMinutes,
            check_out_distance_m: json.distanceM
          };
        }
      }
    } catch (err) {
      submitting = false;
      submitResult = {
        success: false,
        message: 'Gagal mengirim data presensi ke server. Periksa jaringan Anda.'
      };
    }
  }
</script>

<svelte:head>
  <title>Presensi Harian — Presensi Karyawan</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
  <!-- Peringatan Utama di Paling Atas jika Perangkat Berbeda -->
  {#if !deviceSyncLoading && deviceSyncData && !deviceSyncData.isTrusted}
    <div class="rounded-2xl border-2 border-rose-300 bg-rose-50 p-4 text-xs shadow-xs space-y-2">
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-start gap-2.5 text-rose-950">
          <ShieldAlert class="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <h4 class="font-bold text-rose-900 text-xs">Peringatan: Perangkat Berbeda Terdeteksi</h4>
            <p class="mt-1 text-[11px] text-rose-800 leading-relaxed">
              Akun Anda terdaftar di: <strong>{deviceSyncData.primaryDevice?.device_name || 'Perangkat Utama Lain'}</strong>.
              <br />
              Saat ini Anda mengakses dari: <strong>{currentDeviceInfo.deviceName}</strong>.
            </p>
          </div>
        </div>
        <span class="shrink-0 rounded-full bg-rose-200 px-2.5 py-0.5 text-[10px] font-bold text-rose-800">
          Device Berbeda
        </span>
      </div>
      <p class="text-[10px] font-medium text-rose-700 bg-rose-100/70 p-2 rounded-lg">
        Aktivitas login dan presensi dari perangkat ini dicatat sebagai <strong>Perangkat Asing</strong> dan dilaporkan ke HR. Jika Anda mengganti HP/laptop, hubungi HR untuk mereset perangkat terdaftar.
      </p>
    </div>
  {/if}

  <!-- Header Widget & Live Clock -->
  <div class="attendance-hero relative overflow-hidden rounded-3xl px-4 py-4 text-white shadow-xl sm:px-6 sm:py-5">
    <div class="relative z-10 space-y-3">
      <div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p class="hero-kicker"><span class="live-dot" aria-hidden="true"></span>Presensi Hari Ini (WIB)</p>
          <p class="mt-1 text-sm text-white/90 font-medium">
            {new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeZone: 'Asia/Jakarta' }).format(new Date())}
          </p>
        </div>
        <div class="flex items-center justify-center gap-2.5 rounded-xl bg-white/10 px-4 py-2.5 backdrop-blur-md border border-white/15">
          <Clock class="h-4 w-4 text-amber-300 shrink-0" />
          <span class="font-mono text-xl font-bold tracking-tight text-white tabular-nums">{currentTime || '--:--:--'}</span>
        </div>
      </div>

      <div class="border-t border-white/10"></div>

      <div class="grid grid-cols-2 items-start gap-3">
        <div class="flex items-start gap-2 min-w-0">
          <LogIn size={14} class="shrink-0 mt-0.5 text-amber-300" />
          <div class="flex flex-col gap-0.5 min-w-0">
            <span class="text-xs text-white/75">Jam Masuk</span>
            <strong class="text-[13px] font-semibold text-white tabular-nums whitespace-nowrap">{data.settings.work_start} WIB</strong>
            <small class="text-[10px] text-amber-200">+{data.settings.late_tolerance_min} menit toleransi</small>
          </div>
        </div>
        <div class="flex items-start gap-2 min-w-0">
          <LogOut size={14} class="shrink-0 mt-0.5 text-amber-300" />
          <div class="flex flex-col gap-0.5 min-w-0">
            <span class="text-xs text-white/75">Jam Pulang</span>
            <strong class="text-[13px] font-semibold text-white tabular-nums whitespace-nowrap">{data.settings.work_end} WIB</strong>
          </div>
        </div>
      </div>

      <div class="flex items-start gap-2 min-w-0 pt-2 border-t border-white/10">
        <MapPin size={14} class="shrink-0 mt-0.5 text-amber-300" />
        <div class="flex flex-col gap-0.5 min-w-0">
          <span class="text-xs text-white/75">Lokasi Target</span>
          <strong class="text-[13px] font-semibold text-white">{data.settings.location_name} (Radius {data.settings.office_radius_m}m)</strong>
        </div>
      </div>
    </div>
  </div>

  <div class="attendance-status-grid">
    <article class="attendance-status-card">
      <header>
        <span>Presensi Masuk</span>
        {#if hasCheckedIn}
          <span class="attendance-pill {attendance.status === 'tepat_waktu' ? 'ontime' : 'late'}">{attendance.status === 'tepat_waktu' ? 'Tepat Waktu' : `Terlambat ${attendance.late_minutes}m`}</span>
        {:else}<span class="attendance-pill pending">Belum Masuk</span>{/if}
      </header>
      <div class="flex items-center justify-between gap-2 mt-4">
        <p class="text-xl font-bold text-text-primary tabular-nums leading-none whitespace-nowrap">{hasCheckedIn ? new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }).format(new Date(attendance.check_in_at)) + ' WIB' : '--:--'}</p>
        <button class="attendance-camera" type="button" aria-label="Ambil foto presensi masuk" onclick={() => startAttendanceFlow('in')} disabled={hasCheckedIn || !timeStatus.allowed || cameraLoading}><Camera size={18} /></button>
      </div>
      {#if hasCheckedIn && attendance.check_in_distance_m !== null}<p class="attendance-distance">Jarak: {attendance.check_in_distance_m} m dari kantor</p>{/if}
      {#if hasCheckedIn && attendance.is_unrecognized_device}<span class="attendance-device-warning"><AlertTriangle size={12} />Perangkat Baru</span>{/if}
    </article>

    <article class="attendance-status-card">
      <header>
        <span>Presensi Pulang</span>
        {#if hasCheckedOut}<span class="attendance-pill ontime">Selesai</span>{:else}<span class="attendance-pill pending">Belum Pulang</span>{/if}
      </header>
      <div class="flex items-center justify-between gap-2 mt-4">
        <p class="text-xl font-bold text-text-primary tabular-nums leading-none whitespace-nowrap">{hasCheckedOut ? new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }).format(new Date(attendance.check_out_at)) + ' WIB' : '--:--'}</p>
        <button class="attendance-camera" type="button" aria-label="Ambil foto presensi pulang" onclick={() => startAttendanceFlow('out')} disabled={!hasCheckedIn || hasCheckedOut || !checkoutWindow.allowed || cameraLoading}><Camera size={18} /></button>
      </div>
      {#if hasCheckedOut && attendance.check_out_distance_m !== null}<p class="attendance-distance">Jarak: {attendance.check_out_distance_m} m dari kantor</p>{/if}
      {#if hasCheckedIn && !hasCheckedOut && !checkoutWindow.allowed && checkoutTime}<p class="attendance-distance text-amber-700">Dibuka pukul {checkoutTime} WIB</p>{/if}
    </article>
  </div>

  <!-- Device Info & Anti-Joki Status Card -->
  {#if deviceSyncLoading}
    <div class="rounded-2xl border border-rule/80 bg-white p-4 shadow-xs" aria-label="Memeriksa status perangkat">
      <div class="skeleton-shimmer h-4 w-2/3 rounded-md" aria-hidden="true"></div>
      <div class="skeleton-shimmer mt-3 h-3 w-1/2 rounded-md" aria-hidden="true"></div>
      <span class="sr-only">Memeriksa status perangkat pada database...</span>
    </div>
  {:else if deviceSyncData?.isTrusted}
    <!-- Perangkat Utama Terverifikasi -->
    <div class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-4 text-xs shadow-xs">
      <div class="flex min-w-0 flex-1 items-center gap-2 text-text-primary leading-snug">
        <Smartphone class="h-4 w-4 shrink-0 text-emerald-600" />
        <span class="min-w-0">Perangkat terdaftar: <strong>{currentDeviceInfo.deviceName || 'Perangkat Utama'}</strong></span>
      </div>
      <span class="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
        <Check class="h-3 w-3" />
        <span>Perangkat Utama</span>
      </span>
    </div>
  {:else if deviceSyncError}
    <div class="flex items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs shadow-xs text-amber-900">
      <div class="flex items-center gap-2">
        <AlertTriangle class="h-4 w-4 shrink-0 text-amber-600" />
        <span>{deviceSyncError}</span>
      </div>
      <button
        type="button"
        onclick={syncCurrentDevice}
        class="shrink-0 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
      >
        Coba Lagi
      </button>
    </div>
  {/if}

  <!-- GPS Status & Real-time Radius Badge -->
  <div class="rounded-2xl border {distanceToOffice !== null ? (distanceToOffice <= data.settings.office_radius_m ? 'border-emerald-200 bg-white' : 'border-amber-300 bg-amber-50/40') : 'border-rule/80 bg-white'} p-4 text-xs shadow-xs space-y-2.5">
    <div class="flex items-center justify-between">
      <div class="flex items-center gap-2 font-semibold text-text-primary">
        <MapPin class="h-4 w-4 {distanceToOffice !== null && distanceToOffice <= data.settings.office_radius_m ? 'text-emerald-600' : 'text-amber-600'}" />
        <span>Status Lokasi GPS Real-time</span>
      </div>
      <button
        type="button"
        onclick={startLocationWatch}
        class="inline-flex shrink-0 items-center gap-1 rounded-full border border-brand/20 bg-white px-2.5 py-1 font-semibold text-brand hover:bg-brand-soft active:bg-brand-soft text-[11px]"
      >
        <RefreshCw class="h-3 w-3 {locationLoading ? 'animate-spin' : ''}" />
        <span>{locationLoading ? 'Mencari...' : 'Perbarui GPS'}</span>
      </button>
    </div>

    {#if locationLoading && locationData.lat === null}
      <div class="space-y-2" role="status" aria-label="Mengunci sinyal GPS">
        <div class="skeleton-shimmer h-3 w-3/4 rounded-md"></div>
        <div class="skeleton-shimmer h-3 w-1/2 rounded-md"></div>
        <span class="sr-only">Mengunci sinyal satelit GPS perangkat...</span>
      </div>
    {:else if locationData.lat !== null}
      <div class="space-y-1.5 text-[11px]">
        <div class="flex items-start justify-between gap-3">
          <span class="min-w-0 text-text-secondary">Jarak ke {data.settings.location_name}:</span>
          {#if distanceToOffice !== null}
            <strong class="min-w-0 text-right tabular-nums {distanceToOffice <= data.settings.office_radius_m ? 'text-emerald-700' : 'text-amber-700 font-bold'}">
              {distanceToOffice} meter ({distanceToOffice <= data.settings.office_radius_m ? `Dalam radius ${data.settings.office_radius_m}m` : `Di luar radius ${data.settings.office_radius_m}m`})
            </strong>
          {:else}
            <span class="text-text-muted">Menghitung...</span>
          {/if}
        </div>

        <div class="flex items-start justify-between gap-3">
          <span class="shrink-0 text-text-secondary">Akurasi Sinyal GPS:</span>
          <span class="min-w-0 text-right tabular-nums font-medium {locationData.accuracy <= 30 ? 'text-emerald-700' : locationData.accuracy <= 100 ? 'text-brand-hover' : 'text-amber-700'}">
            ±{Math.round(locationData.accuracy || 0)}m
            {#if locationData.accuracy <= 30}
              (Sangat Akurat)
            {:else if locationData.accuracy <= 100}
              (Cukup Akurat)
            {:else}
              (Sinyal Kasar / Sedang Mengunci)
            {/if}
          </span>
        </div>

        {#if locationData.accuracy > 100}
          <div class="mt-1 flex items-start gap-1.5 rounded-lg bg-white/80 p-3 text-xs leading-relaxed text-amber-900">
            <Info class="h-3.5 w-3.5 shrink-0 text-amber-700 mt-0.5" />
            <div>
              <strong>Petunjuk Akurasi:</strong> Jika menggunakan perangkat ponsel, pastikan mode GPS <em>"Akurasi Tinggi"</em> aktif dan berada di area terbuka agar sinyal satelit GPS dapat terkunci maksimal.
            </div>
          </div>
        {/if}
      </div>
    {:else}
      <p class="text-[11px] font-medium text-red-600">{locationError || 'Lokasi GPS belum terdeteksi. Izinkan akses GPS pada browser Anda.'}</p>
    {/if}
  </div>

  <!-- Kamera & Action Section -->
  <div class="rounded-3xl border border-rule/80 bg-white p-6 shadow-sm">
    {#if cameraError}
      <div class="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <div class="flex items-center gap-2 font-semibold">
          <ShieldAlert class="h-5 w-5 text-red-600" />
          <span>Izin Akses Kamera Diperlukan</span>
        </div>
        <p class="mt-1 text-xs leading-relaxed text-red-700">
          {cameraError} Untuk melakukan presensi, mohon klik ikon gembok di address bar browser dan izinkan akses kamera, kemudian coba lagi.
        </p>
        <button
          onclick={() => startAttendanceFlow(activeType)}
          class="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
        >
          <RefreshCw class="h-3.5 w-3.5" />
          <span>Coba Lagi</span>
        </button>
      </div>
    {/if}

    {#if submitResult}
      <div class="mb-6 rounded-2xl p-5 {submitResult.success ? 'border border-emerald-200 bg-emerald-50 text-emerald-900' : 'border border-red-200 bg-red-50 text-red-900'}">
        <div class="flex items-center gap-2 font-bold">
          {#if submitResult.success}
            <CheckCircle class="h-5 w-5 text-emerald-600" />
            <span>Presensi Berhasil!</span>
          {:else}
            <XCircle class="h-5 w-5 text-red-600" />
            <span>Gagal Mencatat Presensi</span>
          {/if}
        </div>
        <p class="mt-1 text-xs leading-relaxed">{submitResult.message}</p>
        {#if submitResult.success && submitResult.distanceM !== null}
          <p class="mt-2 text-xs font-medium text-text-primary">
            Terdeteksi pada jarak {submitResult.distanceM} meter dari titik {data.settings.location_name}
            {#if submitResult.distanceM > data.settings.office_radius_m}
              <span class="text-amber-600">(Di luar radius {data.settings.office_radius_m}m)</span>
            {:else}
              <span class="text-emerald-600">(Dalam radius izin presensi)</span>
            {/if}
          </p>
        {/if}
      </div>
    {/if}

    <!-- View Live Camera -->
    {#if cameraActive}
      <div class="relative overflow-hidden rounded-2xl bg-black">
        <video
          bind:this={videoEl}
          autoplay
          playsinline
          muted
          class="h-72 w-full object-cover sm:h-96"
        ></video>

        <!-- Face Detection Overlay -->
        <div class="absolute inset-0 pointer-events-none flex flex-col justify-between p-4">
          <div class="flex justify-end">
            <div class="flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold backdrop-blur-md {facesDetected === 1 ? 'bg-emerald-500/80 text-white shadow-lg shadow-emerald-500/30' : 'bg-red-500/80 text-white shadow-lg shadow-red-500/30'}">
              <span class="h-2 w-2 rounded-full {facesDetected === 1 ? 'bg-white animate-ping' : 'bg-white'}"></span>
              {#if facesDetected === 1}
                <span>Wajah Terdeteksi (Siap)</span>
              {:else if facesDetected === 0}
                <span>Wajah Tidak Terdeteksi</span>
              {:else}
                <span>Terlalu Banyak Wajah ({facesDetected})</span>
              {/if}
            </div>
          </div>

          <!-- Oval guide -->
          <div class="mx-auto h-48 w-36 rounded-[50%] border-2 border-dashed {facesDetected === 1 ? 'border-emerald-400' : 'border-white/50'} sm:h-60 sm:w-44"></div>

          <div class="text-center">
            <p class="text-xs font-medium text-white/90 drop-shadow-md">
              Posisikan wajah Anda tepat di dalam bingkai
            </p>
          </div>
        </div>
      </div>

      <div class="mt-4 flex gap-3">
        <button
          onclick={stopCamera}
          class="flex-1 min-h-[48px] rounded-xl border border-rule py-3 text-xs font-semibold text-text-primary hover:bg-paper transition active:scale-[0.98]"
        >
          Batal
        </button>
        <button
          onclick={capturePhoto}
          disabled={facesDetected !== 1}
          class="flex-1 min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-xs font-bold text-white shadow-lg shadow-emerald-600/25 hover:bg-emerald-700 active:scale-[0.98] transition disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Camera class="h-4 w-4" />
          <span>Ambil Foto</span>
        </button>
      </div>
    {:else if previewUrl && !attendanceCompleted}
      <!-- Photo Preview Screen -->
      <div class="text-center">
        <p class="mb-3 text-xs font-semibold text-text-secondary">Pratinjau Foto Presensi</p>
        <div class="relative mx-auto overflow-hidden rounded-2xl border border-rule max-w-xs shadow-md">
          <img src={previewUrl} alt="Pratinjau Presensi" class="w-full object-cover" />
        </div>

        <div class="mt-5 flex gap-3">
          <button
            onclick={retakePhoto}
            disabled={submitting}
            class="flex-1 min-h-[48px] flex items-center justify-center gap-1.5 rounded-xl border border-rule py-3 text-xs font-semibold text-text-primary hover:bg-paper active:scale-[0.98] transition disabled:opacity-50"
          >
            <RotateCcw class="h-4 w-4" />
            <span>Foto Ulang</span>
          </button>
          <button
            onclick={submitAttendance}
            disabled={submitting}
            class="flex-1 min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 py-3 text-xs font-bold text-white shadow-lg shadow-emerald-600/25 hover:from-emerald-700 hover:to-teal-700 active:scale-[0.98] transition disabled:cursor-not-allowed disabled:opacity-60"
          >
            {#if submitting}
              <div class="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"></div>
              <span>Mengirim...</span>
            {:else}
              <Send class="h-4 w-4" />
              <span>Kirim Presensi</span>
            {/if}
          </button>
        </div>
      </div>
    {:else}
      <!-- Action Buttons When Camera Inactive -->
      <div class="space-y-4">
        {#if !hasCheckedIn && !attendanceCompleted}
          <button
            onclick={() => startAttendanceFlow('in')}
            disabled={cameraLoading || !timeStatus.allowed}
            class="flex w-full min-h-[52px] items-center justify-center gap-2 rounded-2xl border border-transparent bg-brand p-5 text-sm font-bold text-white shadow-lg shadow-brand/20 transition hover:bg-brand-hover active:scale-[0.99] focus:ring-4 focus:ring-brand/20 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-500 disabled:opacity-100 disabled:shadow-none"
          >
            {#if cameraLoading && activeType === 'in'}
              <div class="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent"></div>
              <span>Menyiapkan Kamera...</span>
            {:else}
              <Camera class="h-5 w-5" />
              <span>Presensi Masuk Sekarang</span>
            {/if}
          </button>
          {#if !timeStatus.allowed}
            <p class="text-center text-xs text-amber-600 font-medium">{timeStatus.message}</p>
          {/if}
        {:else if !hasCheckedOut && !attendanceCompleted}
          <button
            onclick={() => startAttendanceFlow('out')}
            disabled={cameraLoading || !checkoutAllowed}
            class="flex w-full min-h-[52px] items-center justify-center gap-2 rounded-2xl border border-transparent bg-brand p-5 text-sm font-bold text-white shadow-lg shadow-brand/20 transition hover:bg-brand-hover active:scale-[0.99] focus:ring-4 focus:ring-brand/20 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-500 disabled:opacity-100 disabled:shadow-none"
          >
            {#if cameraLoading && activeType === 'out'}
              <div class="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent"></div>
              <span>Menyiapkan Kamera...</span>
            {:else}
              <Camera class="h-5 w-5" />
              <span>Presensi Pulang Sekarang</span>
            {/if}
          </button>
          {#if hasCheckedIn && !hasCheckedOut && !checkoutWindow.allowed && checkoutTime}
            <p class="text-center text-xs font-medium text-amber-700">Presensi pulang dibuka pukul {checkoutTime} WIB.</p>
          {/if}
        {:else}
          <div class="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 text-center">
            <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle class="h-6 w-6" />
            </div>
            <h4 class="mt-3 font-bold text-emerald-900">Presensi Hari Ini Lengkap</h4>
            <p class="mt-1 text-xs text-emerald-700">
              Anda telah menyelesaikan presensi masuk dan pulang untuk hari ini. Terima kasih atas kerja keras Anda!
            </p>
          </div>
        {/if}
      </div>
    {/if}
  </div>
</div>
