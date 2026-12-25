<script>
  import '../app.css';
  import { page, navigating } from '$app/state';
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
    Building2,
    Menu,
    X
  } from '@lucide/svelte';

  let { data, children } = $props();

  let sidebarOpen = $state(false);

  const role = $derived(data?.profile?.role);
  const isKaryawan = $derived(role === 'karyawan');
  const isAdminOrOwner = $derived(['administrator', 'admin_hr'].includes(role));
  const isSuperAdmin = $derived(role === 'administrator');

  // Halaman mandiri (tanpa shell sidebar)
  const isAuthPage = $derived(
    page.url.pathname === '/login' || page.url.pathname === '/ganti-password'
  );
</script>

<svelte:head>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous">
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&display=swap" rel="stylesheet">
</svelte:head>

{#if navigating.to}
  <div class="nav-loading-bar" aria-hidden="true"></div>
  <aside class="nav-loading-spinner" aria-live="polite" aria-label="Memuat halaman...">
    <span class="spinner-icon" aria-hidden="true"></span>
    <span>Memuat...</span>
  </aside>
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
          <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-brand-hover to-brand text-white shadow-md shadow-brand/20">
            <Building2 class="h-5 w-5" />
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
              <span>Monitoring Akun</span>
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
                <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-brand-hover to-brand text-white">
                  <Building2 class="h-5 w-5" />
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
                  <span>Monitoring Akun</span>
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
              <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-white shadow-xs">
                <Building2 class="h-4 w-4" />
              </div>
              <span class="text-xs font-bold uppercase tracking-wider text-text-primary">Admin Portal</span>
            </div>
            <div class="hidden lg:flex items-center gap-2">
              <span class="text-xs font-medium text-text-muted">Workspace /</span>
              <span class="text-xs font-semibold text-text-primary capitalize">{page.url.pathname.split('/')[2] || 'Dashboard'}</span>
            </div>
          {:else}
            <div class="flex items-center gap-2.5">
              <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-white shadow-xs"><Building2 class="h-5 w-5" /></div>
              <div>
                <span class="text-sm font-bold text-text-primary block leading-tight">Presensi Karyawan</span>
                <span class="text-[10px] text-brand-hover font-semibold tracking-wide">Portal Kehadiran</span>
              </div>
            </div>
          {/if}
        </div>

        <div class="flex items-center gap-3 min-w-0">
          <div class="hidden text-right sm:block min-w-0">
            <p class="text-xs font-semibold text-text-primary truncate max-w-[140px] md:max-w-[200px]">{data.profile?.full_name}</p>
            <p class="text-[11px] {isAdminOrOwner ? 'text-brand font-medium' : 'text-text-secondary'} capitalize truncate">{data.profile?.role}</p>
          </div>
          <a
            href="/profil"
            class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand hover:bg-paper border border-rule font-bold text-xs transition"
            title="Profil Saya"
          >
            <UserCircle class="h-5 w-5" />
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
      <main class="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 {isKaryawan ? 'pb-24 sm:pb-8' : 'pb-8'}">
        {@render children()}
      </main>

      <!-- Bottom Bar (Mobile Karyawan - Thumb-Friendly Elevated Bar) -->
      {#if isKaryawan}
        <nav
          aria-label="Navigasi karyawan"
          class="employee-bottom-nav fixed right-0 bottom-0 left-0 z-40 grid h-[76px] grid-cols-3 items-center border-t border-rule/80 bg-white/95 px-3 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg sm:hidden"
          style={`--active-index: ${page.url.pathname === '/riwayat' ? 0 : page.url.pathname === '/profil' ? 2 : 1}`}
        >
          <span class="nav-bubble" aria-hidden="true"></span>
          <a
            href="/riwayat"
            aria-current={page.url.pathname === '/riwayat' ? 'page' : undefined}
            class="nav-choice {page.url.pathname === '/riwayat' ? 'nav-choice-active' : ''}"
          >
            <History class="h-5 w-5" />
            <span>Riwayat</span>
          </a>
          <a
            href="/presensi"
            aria-current={page.url.pathname === '/presensi' ? 'page' : undefined}
            class="nav-choice {page.url.pathname === '/presensi' ? 'nav-choice-active' : ''}"
          >
            <Camera class="h-5 w-5" />
            <span>Presensi</span>
          </a>
          <a
            href="/profil"
            aria-current={page.url.pathname === '/profil' ? 'page' : undefined}
            class="nav-choice {page.url.pathname === '/profil' ? 'nav-choice-active' : ''}"
          >
            <UserCircle class="h-5 w-5" />
            <span>Profil</span>
          </a>
        </nav>
      {/if}
    </div>
  </div>
{/if}
