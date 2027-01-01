<script>
  import { onMount } from 'svelte';
  import '../app.css';
  import { page, navigating } from '$app/state';
  import { goto } from '$app/navigation';
  import { navNotchDrag } from '$lib/nav-notch-drag.js';
  import PageSkeleton from '$lib/components/PageSkeleton.svelte';
  import ProfileAvatar from '$lib/components/ProfileAvatar.svelte';
  import { triggerAttendanceAction } from '$lib/attendance-action.js';
  import {
    LayoutDashboard,
    Camera,
    History,
    Users,
    FileSpreadsheet,
    ShieldCheck,
    Settings,
    FileText,
    LogOut,
    UserCircle,
    Bell,
    ShieldAlert,
    Menu,
    X
  } from '@lucide/svelte';

  let { data, children } = $props();

  let sidebarOpen = $state(false);
  let notificationOpen = $state(false);
  let notificationMenu = $state(null);
  let notificationTrigger = $state(null);
  const unreadNotificationCount = $derived(data?.adminNotifications?.unreadCount ?? 0);
  let notificationBadgeCount = $state(0);
  const adminAlerts = $derived(data?.adminNotifications?.alerts ?? []);
  let notificationBusy = $state(false);
  const notificationTime = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });

  function closeNotificationMenu() {
    notificationOpen = false;
  }

  async function openNotifications() {
    notificationOpen = !notificationOpen;
    if (!notificationOpen || !notificationBadgeCount || notificationBusy) return;
    notificationBadgeCount = 0;
    notificationBusy = true;
    try {
      const response = await fetch('/api/admin/notifications', { method: 'PATCH' });
      if (!response.ok) throw new Error('Notifikasi belum dapat diperbarui.');
    } catch (cause) {
      console.error(cause);
    } finally {
      notificationBusy = false;
    }
  }

  async function clearNotifications() {
    if (notificationBusy || !adminAlerts.length) return;
    notificationBusy = true;
    try {
      const response = await fetch('/api/admin/notifications', { method: 'DELETE' });
      if (!response.ok) throw new Error('Notifikasi belum dapat dibersihkan.');
      await goto(page.url, { invalidateAll: true, replaceState: true, noScroll: true, keepFocus: true });
    } catch (cause) {
      console.error(cause);
    } finally {
      notificationBusy = false;
    }
  }

  $effect(() => {
    data?.adminNotifications?.unreadBadgeCount;
    if (!notificationOpen) notificationBadgeCount = data?.adminNotifications?.unreadBadgeCount ?? 0;
  });

  function handleOutsidePointer(event) {
    if (notificationMenu && !notificationMenu.contains(event.target)) closeNotificationMenu();
  }

  function handleNotificationKeydown(event) {
    if (event.key === 'Escape' && notificationOpen) {
      closeNotificationMenu();
      notificationTrigger?.focus();
    }
  }

  onMount(() => {
    document.addEventListener('pointerdown', handleOutsidePointer);
    document.addEventListener('keydown', handleNotificationKeydown);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointer);
      document.removeEventListener('keydown', handleNotificationKeydown);
    };
  });

  $effect(() => {
    page.url.pathname;
    notificationOpen = false;
  });

  const role = $derived(data?.profile?.role);
  const isKaryawan = $derived(role === 'karyawan');
  const isAdminOrOwner = $derived(['administrator', 'admin_hr'].includes(role));
  const isSuperAdmin = $derived(role === 'administrator');
  const pendingPasswordRequestCount = $derived(data?.pendingPasswordRequestCount ?? 0);

  // Halaman mandiri (tanpa shell sidebar)
  const isAuthPage = $derived(
    page.url.pathname === '/login' || page.url.pathname === '/ganti-password'
  );

  let navPreviewIndex = $state(null);
  const activeNavIndex = $derived(page.url.pathname === '/riwayat' ? 0 : page.url.pathname === '/profil' ? 2 : 1);

  function selectNavTab(index) {
    if (index === 1 && page.url.pathname === '/presensi/mobile') {
      triggerAttendanceAction();
      return;
    }
    return goto(['/riwayat', '/presensi/mobile', '/profil'][index]);
  }

</script>

<svelte:head>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous">
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&display=swap" rel="stylesheet">
</svelte:head>

{#if navigating.to}
  <div class="navigation-skeleton" aria-live="polite">
    <PageSkeleton />
  </div>
{/if}

{#if isAuthPage || !data?.user}
  {@render children()}
{:else}
  <div class="flex h-svh overflow-hidden bg-paper font-['Plus_Jakarta_Sans',sans-serif] text-text-primary antialiased">
    <!-- Desktop Sidebar (Khusus Admin / Pemilik / HR) -->
    {#if isAdminOrOwner}
      <aside class="hidden h-svh w-64 shrink-0 flex-col border-r border-rule/90 bg-white lg:flex">
        <!-- Brand -->
        <div class="flex h-16 shrink-0 items-center gap-3 border-b border-surface-muted px-6">
          <div class="brand-logo-frame h-10 w-10 rounded-xl p-1.5 shadow-sm">
            <img src="/logo.jpeg" alt="Trisula Security Service" class="object-contain" />
          </div>
          <div>
            <h2 class="text-sm font-bold tracking-tight text-text-primary">Admin Portal</h2>
            <div class="flex items-center gap-1.5 mt-0.5">
              <span class="inline-block h-1.5 w-1.5 rounded-full bg-brand"></span>
              <p class="text-[10px] font-bold text-brand-hover uppercase tracking-wider">{role}</p>
            </div>
          </div>
        </div>

        <!-- Navigation Links -->
        <nav class="flex-1 space-y-1.5 overflow-y-auto p-4 text-xs font-medium">
          <div class="pb-1">
            <p class="px-3 text-[10px] font-bold uppercase tracking-wider text-text-muted">Operasional</p>
          </div>

          <a
            href="/admin/dashboard"
            class="flex items-center gap-3 rounded-xl px-3.5 py-2.5 transition {page.url.pathname === '/admin/dashboard' ? 'bg-brand-soft text-brand-hover font-semibold shadow-xs' : 'text-text-secondary hover:bg-paper hover:text-text-primary'}"
          >
            <LayoutDashboard class="h-4 w-4" />
            <span>Dashboard</span>
          </a>

          <a
            href="/admin/karyawan"
            class="flex items-center gap-3 rounded-xl px-3.5 py-2.5 transition {page.url.pathname.startsWith('/admin/karyawan') ? 'bg-brand-soft text-brand-hover font-semibold shadow-xs' : 'text-text-secondary hover:bg-paper hover:text-text-primary'}"
          >
            <Users class="h-4 w-4" />
            <span>Kelola Karyawan</span>
          </a>

          <a
            href="/admin/laporan"
            class="flex items-center gap-3 rounded-xl px-3.5 py-2.5 transition {page.url.pathname.startsWith('/admin/laporan') ? 'bg-brand-soft text-brand-hover font-semibold shadow-xs' : 'text-text-secondary hover:bg-paper hover:text-text-primary'}"
          >
            <FileSpreadsheet class="h-4 w-4" />
            <span>Laporan & Rekap</span>
          </a>

          {#if isSuperAdmin}
            <div class="pt-4 pb-1">
              <p class="px-3 text-[10px] font-bold uppercase tracking-wider text-text-muted">Kontrol Sistem</p>
            </div>

            <a
              href="/admin/akun"
              class="flex items-center gap-3 rounded-xl px-3.5 py-2.5 transition {page.url.pathname.startsWith('/admin/akun') ? 'bg-brand-soft text-brand-hover font-semibold shadow-xs' : 'text-text-secondary hover:bg-paper hover:text-text-primary'}"
            >
              <ShieldCheck class="h-4 w-4" />
              <span class="flex-1">Monitoring Akun</span>
              {#if pendingPasswordRequestCount > 0}
                <span class="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold tabular-nums text-rose-800" aria-label={`${pendingPasswordRequestCount} permintaan password menunggu`}>{pendingPasswordRequestCount > 99 ? '99+' : pendingPasswordRequestCount}</span>
              {/if}
            </a>

            <a
              href="/admin/audit-log"
              class="flex items-center gap-3 rounded-xl px-3.5 py-2.5 transition {page.url.pathname.startsWith('/admin/audit-log') ? 'bg-brand-soft text-brand-hover font-semibold shadow-xs' : 'text-text-secondary hover:bg-paper hover:text-text-primary'}"
            >
              <FileText class="h-4 w-4" />
              <span>Audit Log</span>
            </a>

            <a
              href="/admin/pengaturan"
              class="flex items-center gap-3 rounded-xl px-3.5 py-2.5 transition {page.url.pathname.startsWith('/admin/pengaturan') ? 'bg-brand-soft text-brand-hover font-semibold shadow-xs' : 'text-text-secondary hover:bg-paper hover:text-text-primary'}"
            >
              <Settings class="h-4 w-4" />
              <span>Pengaturan Jam & GPS</span>
            </a>
          {/if}
        </nav>

        <!-- User Info & Logout -->
        <div class="shrink-0 border-t border-surface-muted p-4">
          <div class="flex items-center justify-between gap-3">
            <a href="/profil" class="flex items-center gap-2.5 truncate hover:opacity-80">
              <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-hover font-bold text-xs uppercase border border-brand-soft">
                {data.profile?.full_name?.slice(0, 2) || 'AD'}
              </div>
              <div class="truncate text-left">
                <p class="truncate text-xs font-semibold text-text-primary">{data.profile?.full_name}</p>
                <p class="truncate text-[11px] text-text-secondary">{data.profile?.email}</p>
              </div>
            </a>
            <form method="POST" action="/auth/logout">
              <button
                type="submit"
                class="rounded-xl border border-rule bg-white p-2 text-text-muted transition hover:bg-red-50 hover:text-red-600"
                title="Keluar"
              >
                <LogOut class="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </aside>

      <!-- Mobile Drawer for Admin -->
      {#if sidebarOpen}
        <div class="fixed inset-0 z-50 flex lg:hidden">
          <button
            class="fixed inset-0 bg-text-primary/40 backdrop-blur-xs"
            onclick={() => (sidebarOpen = false)}
            aria-label="Tutup menu"
          ></button>
          <div class="relative flex w-72 max-w-xs flex-1 flex-col bg-white p-6 shadow-2xl overflow-y-auto">
            <div class="flex items-center justify-between border-b border-surface-muted pb-4 shrink-0">
              <div class="flex items-center gap-3 min-w-0">
                <div class="brand-logo-frame h-9 w-9 rounded-xl p-1">
                  <img src="/logo.jpeg" alt="Trisula Security Service" class="object-contain" />
                </div>
                <div class="min-w-0">
                  <h3 class="font-bold text-text-primary text-sm truncate">Admin Portal</h3>
                  <p class="text-[10px] text-brand-hover font-semibold uppercase truncate">{role}</p>
                </div>
              </div>
              <button onclick={() => (sidebarOpen = false)} class="rounded-lg p-1.5 text-text-muted hover:bg-surface-muted shrink-0">
                <X class="h-5 w-5" />
              </button>
            </div>

            <nav class="mt-4 flex-1 space-y-1 text-xs font-medium">
              <div class="pb-1">
                <p class="px-3 text-[10px] font-bold uppercase tracking-wider text-text-muted">Operasional</p>
              </div>
              <a
                href="/admin/dashboard"
                onclick={() => (sidebarOpen = false)}
                class="flex items-center gap-3 rounded-xl px-3.5 py-2.5 {page.url.pathname === '/admin/dashboard' ? 'bg-brand-soft text-brand-hover font-semibold' : 'text-text-secondary'}"
              >
                <LayoutDashboard class="h-4 w-4" />
                <span>Dashboard</span>
              </a>
              <a
                href="/admin/karyawan"
                onclick={() => (sidebarOpen = false)}
                class="flex items-center gap-3 rounded-xl px-3.5 py-2.5 {page.url.pathname.startsWith('/admin/karyawan') ? 'bg-brand-soft text-brand-hover font-semibold' : 'text-text-secondary'}"
              >
                <Users class="h-4 w-4" />
                <span>Kelola Karyawan</span>
              </a>
              <a
                href="/admin/laporan"
                onclick={() => (sidebarOpen = false)}
                class="flex items-center gap-3 rounded-xl px-3.5 py-2.5 {page.url.pathname.startsWith('/admin/laporan') ? 'bg-brand-soft text-brand-hover font-semibold' : 'text-text-secondary'}"
              >
                <FileSpreadsheet class="h-4 w-4" />
                <span>Laporan & Rekap</span>
              </a>

              {#if isSuperAdmin}
                <div class="pt-4 pb-1">
                  <p class="px-3 text-[10px] font-bold uppercase tracking-wider text-text-muted">Kontrol Sistem</p>
                </div>
                <a
                  href="/admin/akun"
                  onclick={() => (sidebarOpen = false)}
                  class="flex items-center gap-3 rounded-xl px-3.5 py-2.5 {page.url.pathname.startsWith('/admin/akun') ? 'bg-brand-soft text-brand-hover font-semibold' : 'text-text-secondary'}"
                >
                  <ShieldCheck class="h-4 w-4" />
                  <span class="flex-1">Monitoring Akun</span>
                  {#if pendingPasswordRequestCount > 0}
                    <span class="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold tabular-nums text-rose-800" aria-label={`${pendingPasswordRequestCount} permintaan password menunggu`}>{pendingPasswordRequestCount > 99 ? '99+' : pendingPasswordRequestCount}</span>
                  {/if}
                </a>
                <a
                  href="/admin/audit-log"
                  onclick={() => (sidebarOpen = false)}
                  class="flex items-center gap-3 rounded-xl px-3.5 py-2.5 {page.url.pathname.startsWith('/admin/audit-log') ? 'bg-brand-soft text-brand-hover font-semibold' : 'text-text-secondary'}"
                >
                  <FileText class="h-4 w-4" />
                  <span>Audit Log</span>
                </a>
                <a
                  href="/admin/pengaturan"
                  onclick={() => (sidebarOpen = false)}
                  class="flex items-center gap-3 rounded-xl px-3.5 py-2.5 {page.url.pathname.startsWith('/admin/pengaturan') ? 'bg-brand-soft text-brand-hover font-semibold' : 'text-text-secondary'}"
                >
                  <Settings class="h-4 w-4" />
                  <span>Pengaturan Jam & GPS</span>
                </a>
              {/if}
            </nav>

            <div class="border-t border-surface-muted pt-4">
              <form method="POST" action="/auth/logout">
                <button
                  type="submit"
                  class="flex w-full items-center justify-center gap-2 rounded-xl bg-red-50 py-2.5 text-xs font-semibold text-red-600"
                >
                  <LogOut class="h-4 w-4" />
                  <span>Keluar dari Akun</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      {/if}
    {/if}

    <!-- Main Content Area -->
    <div class="flex h-svh flex-1 flex-col min-w-0 overflow-hidden {isAdminOrOwner ? 'bg-paper/60' : 'bg-paper'}">
      <!-- Top Bar -->
      <header class="flex h-16 shrink-0 items-center justify-between border-b border-rule bg-white px-4 sm:px-6 lg:px-8">
        <div class="flex items-center gap-3">
          {#if isAdminOrOwner}
            <button
              onclick={() => (sidebarOpen = true)}
              class="rounded-xl border border-rule p-2 text-text-secondary hover:bg-paper lg:hidden"
              aria-label="Buka Menu"
            >
              <Menu class="h-5 w-5" />
            </button>
            <div class="flex items-center gap-2 lg:hidden">
              <div class="brand-logo-frame h-8 w-8 rounded-lg p-1">
                <img src="/logo.jpeg" alt="Trisula Security Service" class="object-contain" />
              </div>
              <span class="text-xs font-bold uppercase tracking-wider text-text-primary">Admin Portal</span>
            </div>
            <div class="hidden lg:flex items-center gap-2">
              <span class="text-xs font-medium text-text-muted">Workspace /</span>
              <span class="text-xs font-semibold text-text-primary capitalize">{page.url.pathname.split('/')[2] || 'Dashboard'}</span>
            </div>
          {:else}
            <div class="flex items-center gap-2.5">
              <div class="brand-logo-frame h-10 w-10 rounded-xl p-1 shadow-sm">
                <img src="/logo.jpeg" alt="Trisula Security Service" class="object-contain" />
              </div>
              <div>
                <span class="text-sm font-bold text-text-primary block leading-tight">Trisula Security Service</span>
                <span class="text-[10px] text-brand-hover font-semibold tracking-wide">Portal Kehadiran</span>
              </div>
            </div>
          {/if}
        </div>

        <div class="flex items-center gap-3 min-w-0">
          {#if isAdminOrOwner}
            <div class="relative shrink-0" bind:this={notificationMenu}>
              <button
                type="button"
                class="notification-trigger"
                bind:this={notificationTrigger}
                aria-label="Notifikasi pelanggaran dan audit"
                aria-expanded={notificationOpen}
                aria-controls="admin-notification-popover"
                onclick={openNotifications}
              >
                <Bell class="h-[18px] w-[18px]" />
                {#if notificationBadgeCount > 0}
                  <span class="notification-count" aria-label={`${notificationBadgeCount} notifikasi belum dibaca`}>
                    {notificationBadgeCount > 99 ? '99+' : notificationBadgeCount}
                  </span>
                {/if}
              </button>
              {#if notificationOpen}
                <section id="admin-notification-popover" class="notification-popover" aria-label="Notifikasi pelanggaran dan audit">
                  <header class="notification-popover__header">
                    <div><h2>Notifikasi</h2><p>{unreadNotificationCount} belum dibaca</p></div>
                    <div class="notification-actions">
                      {#if adminAlerts.length}<button type="button" class="notification-clear" disabled={notificationBusy} onclick={clearNotifications}>Bersihkan</button>{/if}
                      <button type="button" class="notification-close" aria-label="Tutup notifikasi" onclick={() => { closeNotificationMenu(); notificationTrigger?.focus(); }}><X class="h-4 w-4" /></button>
                    </div>
                  </header>
                  {#if adminAlerts.length}
                    <ul class="notification-list">
                      {#each adminAlerts as alert (alert.id)}
                        <li>
                          <span class="notification-severity"><ShieldAlert class="h-3.5 w-3.5" />Peringatan</span>
                          <strong>{alert.title}</strong>
                          <p>{alert.message}</p>
                          <time datetime={alert.created_at}>{notificationTime.format(new Date(alert.created_at))} WIB</time>
                        </li>
                      {/each}
                    </ul>
                  {:else}
                    <p class="notification-empty">Tidak ada peringatan baru.</p>
                  {/if}
                  {#if isSuperAdmin}
                    <a class="notification-footer" href="/admin/audit-log" onclick={closeNotificationMenu}>Lihat semua audit log <span aria-hidden="true">→</span></a>
                  {:else}
                    <a class="notification-footer" href="/admin/laporan" onclick={closeNotificationMenu}>Lihat laporan presensi <span aria-hidden="true">→</span></a>
                  {/if}
                </section>
              {/if}
            </div>
          {/if}
          <div class="hidden text-right sm:block min-w-0">
            <p class="text-xs font-semibold text-text-primary truncate max-w-[140px] md:max-w-[200px]">{data.profile?.full_name}</p>
            <p class="text-[11px] {isAdminOrOwner ? 'text-brand font-medium' : 'text-text-secondary'} capitalize truncate">{data.profile?.role}</p>
          </div>
          <a
            href="/profil"
            class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand hover:bg-paper border border-rule font-bold text-xs transition"
            title="Profil Saya"
          >
            {#if isKaryawan}
              <ProfileAvatar id={data.profile?.id} name={data.profile?.full_name} photoPath={data.profile?.photo_path} updatedAt={data.profile?.updated_at} className="h-full w-full rounded-full text-xs" />
            {:else}
              <UserCircle class="h-5 w-5" />
            {/if}
          </a>
          {#if isKaryawan}
            <form method="POST" action="/auth/logout" class="shrink-0">
              <button
                type="submit"
                class="rounded-xl border border-rule bg-white p-2 text-text-muted transition hover:bg-red-50 hover:text-red-600"
                title="Keluar"
              >
                <LogOut class="h-4 w-4" />
              </button>
            </form>
          {/if}
        </div>
      </header>

      <!-- Page Content -->
      <main class="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 {isKaryawan ? 'pb-28 sm:pb-8' : 'pb-8'}">
        {@render children()}
      </main>

      <!-- Navigasi bawah karyawan -->
      {#if isKaryawan}
        <nav
          aria-label="Navigasi karyawan"
          class="employee-bottom-nav nav-active-{page.url.pathname === '/riwayat' ? 0 : page.url.pathname === '/profil' ? 2 : 1} fixed right-0 bottom-0 left-0 z-40 grid grid-cols-3 sm:hidden"
          use:navNotchDrag={{ activeIndex: activeNavIndex, onPreview: (index) => navPreviewIndex = index, onSelect: selectNavTab }}
        >
          <span class="nav-indicator" aria-hidden="true"></span>
          <a
            href="/riwayat"
            draggable="false"
            aria-current={page.url.pathname === '/riwayat' ? 'page' : undefined}
            class="nav-choice {page.url.pathname === '/riwayat' ? 'nav-choice-active' : ''} {navPreviewIndex === 0 ? 'nav-choice-preview' : ''}"
          >
            <span class="nav-icon"><History class="h-5 w-5" /></span>
            <span>Riwayat</span>
          </a>
          <a
            href="/presensi/mobile"
            draggable="false"
            aria-label={page.url.pathname === '/presensi/mobile' ? 'Mulai atau lanjutkan presensi hari ini' : 'Buka presensi'}
            aria-current={page.url.pathname === '/presensi/mobile' ? 'page' : undefined}
            onclick={(event) => { if (page.url.pathname === '/presensi/mobile') { event.preventDefault(); triggerAttendanceAction(); } }}
            class="nav-choice {page.url.pathname === '/presensi/mobile' ? 'nav-choice-active' : ''} {navPreviewIndex === 1 ? 'nav-choice-preview' : ''}"
          >
            <span class="nav-icon"><Camera class="h-6 w-6" /></span>
            <span>Presensi</span>
          </a>
          <a
            href="/profil"
            aria-current={page.url.pathname === '/profil' ? 'page' : undefined}
            draggable="false"
            class="nav-choice {page.url.pathname === '/profil' ? 'nav-choice-active' : ''} {navPreviewIndex === 2 ? 'nav-choice-preview' : ''}"
          >
            <span class="nav-icon"><UserCircle class="h-5 w-5" /></span>
            <span>Profil</span>
          </a>
        </nav>
      {/if}
    </div>
  </div>
{/if}

<style>
  .notification-trigger {
    position: relative;
    display: grid;
    width: 38px;
    height: 38px;
    place-items: center;
    border: 1px solid var(--border-subtle);
    border-radius: 12px;
    background: var(--surface);
    color: var(--text-secondary);
    transition: background-color .16s ease, color .16s ease, border-color .16s ease;
  }
  .notification-trigger:hover, .notification-trigger[aria-expanded='true'] {
    border-color: var(--border-strong);
    background: var(--surface-muted);
    color: var(--brand-primary);
  }
  .notification-count {
    position: absolute;
    top: -5px;
    right: -6px;
    min-width: 18px;
    height: 18px;
    padding: 0 4px;
    display: grid;
    place-items: center;
    border: 2px solid var(--surface);
    border-radius: 999px;
    background: #B42318;
    color: white;
    font-size: 9px;
    line-height: 1;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }
  .notification-popover {
    position: absolute;
    z-index: 60;
    top: calc(100% + 10px);
    right: 0;
    width: min(380px, calc(100vw - 24px));
    max-height: min(560px, calc(100svh - 88px));
    overflow: auto;
    border: 1px solid var(--border-subtle);
    border-radius: 16px;
    background: var(--surface);
    box-shadow: 0 16px 42px rgb(15 23 42 / 16%);
  }
  .notification-popover__header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    padding: 16px 18px 12px;
    border-bottom: 1px solid var(--border-subtle);
  }
  .notification-popover__header h2 { color: var(--text-primary); font-size: 14px; font-weight: 700; }
  .notification-popover__header p { margin-top: 2px; color: var(--text-secondary); font-size: 11px; font-variant-numeric: tabular-nums; }
  .notification-actions { display: flex; align-items: center; gap: 8px; }
  .notification-clear { padding: 6px 9px; border: 1px solid var(--border-strong); border-radius: 9px; color: var(--brand-primary); font-size: 10px; font-weight: 700; }
  .notification-clear:hover { background: var(--surface-muted); }
  .notification-clear:disabled { opacity: .5; cursor: wait; }
  .notification-close { display: grid; width: 30px; height: 30px; place-items: center; border-radius: 9px; color: var(--text-muted); }
  .notification-close:hover { background: var(--surface-muted); color: var(--text-primary); }
  .notification-list { max-height: 410px; overflow-y: auto; }
  .notification-list li { display: grid; gap: 5px; padding: 14px 18px; border-bottom: 1px solid var(--border-subtle); }
  .notification-list li:last-child { border-bottom: 0; }
  .notification-severity { display: inline-flex; align-items: center; gap: 5px; width: fit-content; color: var(--status-late-text); font-size: 10px; font-weight: 700; }
  .notification-list strong { color: var(--text-primary); font-size: 12px; line-height: 1.4; overflow-wrap: anywhere; }
  .notification-list li p { color: var(--text-secondary); font-size: 11px; line-height: 1.5; overflow-wrap: anywhere; }
  .notification-list time { color: var(--text-muted); font-size: 10px; font-variant-numeric: tabular-nums; }
  .notification-empty { padding: 28px 18px; color: var(--text-secondary); text-align: center; font-size: 12px; }
  .notification-footer { display: flex; align-items: center; justify-content: space-between; padding: 12px 18px; border-top: 1px solid var(--border-subtle); color: var(--brand-primary); font-size: 11px; font-weight: 700; }
  .notification-footer:hover { background: var(--surface-muted); }
  .notification-trigger:focus-visible, .notification-close:focus-visible, .notification-clear:focus-visible, .notification-footer:focus-visible { outline: 3px solid color-mix(in srgb, var(--brand-primary) 30%, transparent); outline-offset: 2px; }
  @media (max-width: 639px) {
    .notification-popover {
      position: fixed;
      top: 72px;
      left: 12px;
      right: 12px;
      width: auto;
      max-height: calc(100svh - 84px);
    }
  }
</style>
