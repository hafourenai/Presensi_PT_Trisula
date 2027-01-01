import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
test('new accounts always follow Head Office and do not expose the password in URLs', async () => {
  const source = await readFile(new URL('../src/routes/admin/karyawan/baru/+page.server.js', import.meta.url), 'utf8');
  const page = await readFile(new URL('../src/routes/admin/karyawan/baru/+page.svelte', import.meta.url), 'utf8');
  assert.match(source, /department_id: null/);
  assert.match(source, /work_lat: null/);
  assert.match(source, /work_lng: null/);
  assert.doesNotMatch(source, /formData\.get\('work_lat'\)/);
  assert.match(page, /Head Office/);
  assert.doesNotMatch(page, /name="department_id"|name="work_lat"/);
  assert.doesNotMatch(source, /[?&]pwd=/);
});

test('onboarding admin HR diarahkan ke rute dashboard yang ada', async () => {
  const source = await readFile(new URL('../src/routes/ganti-password/+page.server.js', import.meta.url), 'utf8');
  assert.match(source, /redirect\(303, '\/admin\/dashboard'\)/);
  assert.doesNotMatch(source, /redirect\(303, '\/dashboard'\)/);
});

test('halaman detail tidak membaca sandi dari parameter URL', async () => {
  const server = await readFile(new URL('../src/routes/admin/karyawan/[id]/+page.server.js', import.meta.url), 'utf8');
  const page = await readFile(new URL('../src/routes/admin/karyawan/[id]/+page.svelte', import.meta.url), 'utf8');
  assert.doesNotMatch(server, /searchParams\.get\('pwd'\)/);
  assert.doesNotMatch(page, /data\.initialPwd/);
});
