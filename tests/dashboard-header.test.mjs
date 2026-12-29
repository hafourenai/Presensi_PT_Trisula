import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { compile } from 'svelte/compiler';
import { render } from 'svelte/server';
import * as serverRuntime from 'svelte/internal/server';

const layout = await readFile(new URL('../src/routes/+layout.svelte', import.meta.url), 'utf8');
const dashboard = await readFile(new URL('../src/routes/admin/dashboard/+page.svelte', import.meta.url), 'utf8');

// Render the real bell markup, isolating it from routing and authenticated network boundaries.
const menuIndex = layout.indexOf('bind:this={notificationMenu}');
const fragmentStart = layout.lastIndexOf('{#if isAdminOrOwner}', menuIndex);
const fragmentEnd = layout.indexOf('<div class="hidden text-right sm:block min-w-0">', menuIndex);
const fragment = layout.slice(fragmentStart, fragmentEnd);
const { js } = compile(`<script>
  let { isAdminOrOwner = true, isSuperAdmin = true, unreadNotificationCount = 0,
    notificationOpen = false, adminAlerts = [], Bell, ShieldAlert, X } = $props();
  let notificationMenu, notificationTrigger;
  const closeNotificationMenu = () => {};
  const notificationTime = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit' });
</script>${fragment}`, { filename: 'HeaderBellFixture.svelte', generate: 'server' });
const BellFixture = new Function('$', js.code.replace(/^import \* as \$ from 'svelte\/internal\/server';\r?\n/m, '').replace('export default ', 'return '))(serverRuntime);
function bell(props) {
  const icon = () => {};
  return render(BellFixture, { props: { Bell: icon, ShieldAlert: icon, X: icon, ...props } }).body.replace(/<!--[\s\S]*?-->/g, '');
}

test('header bell stays immediately before profile identity and outside the dashboard grid', async () => {
  assert.ok(menuIndex > layout.indexOf('<!-- Top Bar -->'));
  const identityIndex = layout.indexOf('{data.profile?.full_name}', menuIndex);
  assert.ok(identityIndex > fragmentEnd);
  assert.ok(identityIndex < layout.indexOf('title="Profil Saya"', menuIndex));
  assert.doesNotMatch(dashboard, /Pemberitahuan audit|panel notifications|notifications-title/);
  assert.match(dashboard, /\.activity \{ grid-column: span 7/);
  assert.match(dashboard, /\.side-column \{ grid-column: span 5/);
  const server = await readFile(new URL('../src/routes/admin/dashboard/+page.server.js', import.meta.url), 'utf8');
  assert.doesNotMatch(server, /from\('notifications'\)/);
});

test('bell badge omits zero, renders numeric counts, caps at 99+ and exposes disclosure state', () => {
  const empty = bell({});
  assert.doesNotMatch(empty, /class="notification-count"/);
  assert.match(empty, /aria-expanded="false"/);
  assert.match(empty, /aria-controls="admin-notification-popover"/);
  assert.match(empty, /aria-label="Notifikasi pelanggaran dan audit"/);
  assert.doesNotMatch(empty, /id="admin-notification-popover"/);
  for (const [count, label] of [[1, '1'], [23, '23'], [99, '99'], [120, '99+']]) {
    const html = bell({ unreadNotificationCount: count });
    assert.ok(html.includes(`${count} notifikasi belum dibaca`));
    assert.match(html, new RegExp(`class="notification-count"[^>]*>\\s*${label.replace('+', '\\+')}\\s*</span>`));
  }
  assert.equal(bell({ isAdminOrOwner: false, unreadNotificationCount: 100 }), '');
});

test('popover renders escaped audit items or a clean empty state and only authorized destination links', () => {
  const empty = bell({ notificationOpen: true });
  assert.match(empty, /aria-expanded="true"/);
  assert.match(empty, /id="admin-notification-popover"/);
  assert.match(empty, /Tidak ada peringatan baru/);
  assert.match(empty, /href="\/admin\/audit-log"/);
  const filled = bell({ notificationOpen: true, unreadNotificationCount: 1,
    adminAlerts: [{ id: 'notice', title: 'Perangkat <asing>', message: 'Periksa akun & lokasi.', created_at: '2026-12-29T01:00:00Z' }] });
  assert.match(filled, /Perangkat &lt;asing(?:>|&gt;)/);
  assert.doesNotMatch(filled, /<asing>/);
  assert.match(filled, /Periksa akun &amp; lokasi/);
  assert.doesNotMatch(filled, /Tidak ada peringatan baru/);
  const hr = bell({ notificationOpen: true, isSuperAdmin: false });
  assert.doesNotMatch(hr, /href="\/admin\/audit-log"/);
  assert.match(hr, /href="\/admin\/laporan"/);
});

test('outside pointer closes, inside pointer stays open, and Escape closes with focus restored', () => {
  const definitions = layout.slice(layout.indexOf('  function closeNotificationMenu'), layout.indexOf('  onMount('));
  const inside = {};
  let focused = 0;
  const handlers = new Function('notificationMenu', 'notificationTrigger', `let notificationOpen = true;
    ${definitions}
    return { outside: handleOutsidePointer, key: handleNotificationKeydown,
      open: () => notificationOpen = true, isOpen: () => notificationOpen };`
  )({ contains: (target) => target === inside }, { focus: () => focused++ });
  handlers.outside({ target: inside });
  assert.equal(handlers.isOpen(), true);
  handlers.outside({ target: {} });
  assert.equal(handlers.isOpen(), false);
  assert.equal(focused, 0);
  handlers.open();
  handlers.key({ key: 'Enter' });
  assert.equal(handlers.isOpen(), true);
  handlers.key({ key: 'Escape' });
  assert.equal(handlers.isOpen(), false);
  assert.equal(focused, 1);
  handlers.key({ key: 'Escape' });
  assert.equal(focused, 1);
  assert.match(layout, /removeEventListener\('pointerdown', handleOutsidePointer\)/);
  assert.match(layout, /removeEventListener\('keydown', handleNotificationKeydown\)/);
});

test('mobile popover is viewport-inset, long titles wrap, and pending-password badges remain in both sidebars', () => {
  assert.match(layout, /@media \(max-width: 639px\)[\s\S]*?\.notification-popover\s*\{\s*position: fixed;[\s\S]*?left: 12px;\s*right: 12px;\s*width: auto;/);
  assert.match(layout, /\.notification-list strong\s*\{[^}]*overflow-wrap: anywhere;/);
  assert.equal((layout.match(/\{#if pendingPasswordRequestCount > 0\}/g) || []).length, 2);
  assert.equal((layout.match(/pendingPasswordRequestCount > 99 \? '99\+'/g) || []).length, 2);
});

test('Belum presensi uses slate for both segment and legend while text and semantics retain readable colors', () => {
  assert.match(dashboard, /label: 'Belum presensi'[^\n]*color: 'var\(--dashboard-pending, var\(--text-muted\)\)'/);
  assert.match(dashboard, /--dashboard-pending: #94A3B8;/);
  assert.match(dashboard, /--brand-primary: #0F34A8;/);
  assert.match(dashboard, /--brand-hover: #0D2266;/);
  assert.match(dashboard, /\.legend-label\s*\{[^}]*color: var\(--text-secondary\)/);
  assert.equal((dashboard.match(/style:background=\{item.color\}/g) || []).length, 2);
  assert.doesNotMatch(dashboard, /#A6927E|#765D49|#F3ECE4|var\(--status-pending\)/i);
  assert.match(dashboard, /label: 'Terlambat'[^\n]*var\(--status-late\)/);
  assert.match(dashboard, /<CountUp value=\{metric.value\}/);
});
