import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const schema = await readFile(new URL('../supabase/local_schema.sql', import.meta.url), 'utf8');
const reset = await readFile(new URL('../scripts/reset-test-data-local.sql', import.meta.url), 'utf8');
const adminId = 'a0000000-0000-4000-8000-000000000001';
const employeeId = 'a0000000-0000-4000-8000-000000000002';

test('test-data reset keeps only the administrator and office settings', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(schema);
  await db.exec(`
    insert into public.departments (name) values ('Legacy');
    insert into public.profiles (id, nip, full_name, email, role, department_id, photo_path)
    values
      ('${adminId}', 'ADM1', 'Admin', 'admin@example.com', 'administrator', (select id from public.departments limit 1), 'old-admin.jpg'),
      ('${employeeId}', 'EMP1', 'Employee', 'employee@example.com', 'karyawan', (select id from public.departments limit 1), 'old-employee.jpg');
    insert into public.user_devices (user_id, device_id) values ('${employeeId}', 'device');
    insert into public.notifications (user_id, title, message) values ('${employeeId}', 'Hello', 'Test');
    insert into public.password_requests (user_id, nip, request_type) values ('${employeeId}', 'EMP1', 'forgot');
    insert into public.audit_logs (actor_id, action) values ('${employeeId}', 'test');
    insert into public.holidays (holiday_date, name) values ('2027-01-01', 'Test');
  `);
  await db.exec(reset);
  for (const table of ['attendances', 'user_devices', 'notifications', 'password_requests', 'audit_logs', 'holidays', 'departments']) {
    const { rows } = await db.query(`select count(*)::int as count from public.${table}`);
    assert.equal(rows[0].count, 0, table);
  }
  const { rows: profiles } = await db.query('select id, role, department_id, photo_path from public.profiles');
  assert.deepEqual(profiles, [{ id: adminId, role: 'administrator', department_id: null, photo_path: null }]);
  const { rows: settings } = await db.query('select count(*)::int as count from public.settings');
  assert.equal(settings[0].count, 1);
});

test('test-data reset refuses to run without an active administrator', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(schema);
  await assert.rejects(db.exec(reset), /harus ada tepat satu administrator aktif/);
});
