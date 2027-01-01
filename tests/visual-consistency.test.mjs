import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

test('app.css defines the Trisula Royal Blue & Gold design tokens', async () => {
  const css = await readFile(new URL('../src/app.css', import.meta.url), 'utf8');
  assert.match(css, /--canvas:\s*#F4F6FB;/);
  assert.match(css, /--surface-muted:\s*#EEF2FA;/);
  assert.match(css, /--brand-primary:\s*#0028B5;/);
  assert.match(css, /--brand-accent:\s*#F5B400;/);
  assert.match(css, /--text-primary:\s*#0F172A;/);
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

test('dashboard uses a balanced Trisula palette and moves audit alerts out of the page', async () => {
  const dashboard = await readFile(new URL('../src/routes/admin/dashboard/+page.svelte', import.meta.url), 'utf8');
  const layout = await readFile(new URL('../src/routes/+layout.svelte', import.meta.url), 'utf8');
  assert.match(dashboard, /grid-template-columns: repeat\(12, minmax\(0, 1fr\)\)/);
  assert.match(dashboard, /\.activity \{ grid-column: span 7/);
  assert.match(dashboard, /\.side-column \{ grid-column: span 5/);
  assert.match(dashboard, /height: 42px/);
  assert.match(dashboard, /var\(--text-muted\)/);
  assert.doesNotMatch(dashboard, /Pemberitahuan audit|status-pending|notifications li|cleanNotificationTitle/);
  assert.match(layout, /aria-label="Notifikasi pelanggaran dan audit"/);
  assert.match(layout, /\/admin\/audit-log/);
});

test('mobile navigation cuts a moving semicircle for the selected destination', async () => {
  const layout = await readFile(new URL('../src/routes/+layout.svelte', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/app.css', import.meta.url), 'utf8');
  assert.doesNotMatch(layout, /nav-bubble|navPillDrag/);
  assert.match(layout, /class="nav-indicator"/);
  assert.match(layout, /use:navNotchDrag=/);
  assert.match(css, /\.nav-indicator \{[\s\S]*touch-action: none;/);
  assert.match(css, /mask-image: radial-gradient\(circle 37px at var\(--notch-x\) 0, transparent 36px, #000 37px\)/);
  assert.match(css, /\.nav-active-0 \{ --notch-x: 16\.6667%; \}/);
  assert.match(css, /\.nav-active-2 \{ --notch-x: 83\.3333%; \}/);
  assert.match(css, /@media \(hover: hover\) and \(pointer: fine\)/);
  assert.match(css, /\.nav-choice > :last-child \{[\s\S]*margin-top: auto;/);
  assert.match(layout, /href="\/riwayat"[\s\S]*href="\/presensi\/mobile"[\s\S]*href="\/profil"/);
  assert.match(layout, /triggerAttendanceAction\(\)/);
});

test('interactive cursor pointer and accessible navigation skeleton are configured', async () => {
  const css = await readFile(new URL('../src/app.css', import.meta.url), 'utf8');
  const layout = await readFile(new URL('../src/routes/+layout.svelte', import.meta.url), 'utf8');
  const skeleton = await readFile(new URL('../src/lib/components/PageSkeleton.svelte', import.meta.url), 'utf8');
  assert.match(css, /button:not\(:disabled\)[\s\S]*cursor:\s*pointer;/);
  assert.match(css, /\.skeleton-shimmer/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(layout, /navigating\.to/);
  assert.match(layout, /<PageSkeleton\s*\/>/);
  assert.match(skeleton, /role="status"/);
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

