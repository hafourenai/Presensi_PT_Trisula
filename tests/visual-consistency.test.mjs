import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

test('app.css defines the shared Warm Terracotta & Cream design tokens', async () => {
  const css = await readFile(new URL('../src/app.css', import.meta.url), 'utf8');
  assert.match(css, /--canvas:\s*#FAF6F0;/);
  assert.match(css, /--surface-muted:\s*#F5EDE2;/);
  assert.match(css, /--brand-primary:\s*#9E3E1A;/);
  assert.match(css, /--text-primary:\s*#2A1F1A;/);
  assert.match(css, /--status-ontime:\s*#1F7A5C;/);
  assert.match(css, /\.app-theme/);
});

test('app.html mounts the global app-theme class on body', async () => {
  const html = await readFile(new URL('../src/app.html', import.meta.url), 'utf8');
  assert.match(html, /<body[^>]*class="[^"]*app-theme[^"]*"/);
});

test('login and password activation use shared auth-page and auth-card styling', async () => {
  const login = await readFile(new URL('../src/routes/login/+page.svelte', import.meta.url), 'utf8');
  const changePwd = await readFile(new URL('../src/routes/ganti-password/+page.svelte', import.meta.url), 'utf8');
  assert.match(login, /class="[^"]*auth-page/);
  assert.match(login, /class="[^"]*auth-card/);
  assert.match(changePwd, /class="[^"]*auth-page/);
  assert.match(changePwd, /class="[^"]*auth-card/);
});

test('shared layout applies unified header and mobile navigation highlights', async () => {
  const layout = await readFile(new URL('../src/routes/+layout.svelte', import.meta.url), 'utf8');
  assert.doesNotMatch(layout, /border-emerald-100/);
  assert.doesNotMatch(layout, /bg-emerald-50\/80/);
});

test('dashboard uses compact warm table headers, 8/4 grid and semantic audit badges', async () => {
  const dashboard = await readFile(new URL('../src/routes/admin/dashboard/+page.svelte', import.meta.url), 'utf8');
  assert.match(dashboard, /grid-template-columns: repeat\(12, minmax\(0, 1fr\)\)/);
  assert.match(dashboard, /grid-column: span 8/);
  assert.match(dashboard, /height: 42px/);
  assert.match(dashboard, /max-height: 420px/);
  assert.match(dashboard, /cleanNotificationTitle/);
  assert.doesNotMatch(dashboard, /text-blue-|text-indigo-|text-sky-|text-slate-|text-gray-/);
});

test('mobile navigation has a sliding active bubble across Riwayat, Presensi and Profil', async () => {
  const layout = await readFile(new URL('../src/routes/+layout.svelte', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/app.css', import.meta.url), 'utf8');
  assert.match(layout, /class="nav-bubble"/);
  assert.match(css, /transform: translateX\(calc\(var\(--active-index\) \* 100%\)\)/);
  assert.match(layout, /href="\/riwayat"[\s\S]*href="\/presensi"[\s\S]*href="\/profil"/);
});

test('interactive cursor pointer and navigation loading indicator are configured', async () => {
  const css = await readFile(new URL('../src/app.css', import.meta.url), 'utf8');
  const layout = await readFile(new URL('../src/routes/+layout.svelte', import.meta.url), 'utf8');
  assert.match(css, /button:not\(:disabled\)[\s\S]*cursor:\s*pointer;/);
  assert.match(css, /\.nav-loading-bar/);
  assert.match(layout, /navigating\.to/);
  assert.match(layout, /class="nav-loading-bar"/);
});

test('admin dashboard uses balanced two-column content grid without nested page padding', async () => {
  const dashboard = await readFile(new URL('../src/routes/admin/dashboard/+page.svelte', import.meta.url), 'utf8');
  assert.match(dashboard, /class="content-grid"/);
  assert.match(dashboard, /class="side-column"/);
  assert.doesNotMatch(dashboard, /\.attendance-dashboard\s*\{[^}]*padding:/);
});

test('settings form aligns three-column inputs and uses concise single-line labels', async () => {
  const settings = await readFile(new URL('../src/routes/admin/pengaturan/+page.svelte', import.meta.url), 'utf8');
  assert.match(settings, />Tambahan Toleransi \(Menit\)</);
  assert.match(settings, />Radius \(Meter\)</);
  assert.match(settings, /class="flex flex-col"/);
  assert.match(settings, /mt-auto/);
});

