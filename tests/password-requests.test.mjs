import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { createLocalDbClient } from '../src/lib/server/local-db.js';
import {
  DEFAULT_RESET_PASSWORD,
  TRUSTED_DEVICE_REQUIRED_MESSAGE,
  approvePasswordRequest,
  createPasswordRequest,
  forceResetPasswordByAdmin,
  getLatestPasswordResetNotice,
  getPendingPasswordRequestCount,
  hasPendingPasswordRequest,
  listPasswordRequests,
  rejectPasswordRequest
} from '../src/lib/server/password-requests.js';

const ids = {
  admin: '91000000-0000-4000-8000-000000000001',
  hr: '91000000-0000-4000-8000-000000000002',
  employee: '91000000-0000-4000-8000-000000000003',
  inactive: '91000000-0000-4000-8000-000000000004'
};

async function fixture(t) {
  const pg = new PGlite();
  t.after(() => pg.close());
  await pg.exec(await readFile(new URL('../supabase/local_schema.sql', import.meta.url), 'utf8'));
  const db = createLocalDbClient({ queryFn: (sql, params) => pg.query(sql, params) });
  await db.from('profiles').insert([
    { id: ids.admin, nip: 'ADM-1', full_name: 'Administrator', email: 'admin@test.invalid', role: 'administrator', is_active: true, must_change_password: false },
    { id: ids.hr, nip: 'HR-1', full_name: 'HR Manager', email: 'hr@test.invalid', role: 'admin_hr', is_active: true, must_change_password: false },
    { id: ids.employee, nip: 'EMP-1', full_name: 'Employee One', email: 'employee@test.invalid', role: 'karyawan', is_active: true, must_change_password: false },
    { id: ids.inactive, nip: 'EMP-2', full_name: 'Inactive Employee', email: 'inactive@test.invalid', role: 'karyawan', is_active: false, must_change_password: false }
  ]);
  await db.from('user_devices').insert([
    { user_id: ids.hr, device_id: 'trusted-hr', device_name: 'HR phone', is_trusted: true },
    { user_id: ids.employee, device_id: 'trusted-employee', device_name: 'Employee phone', is_trusted: true },
    { user_id: ids.employee, device_id: 'untrusted-employee', device_name: 'Other phone', is_trusted: false },
    { user_id: ids.inactive, device_id: 'trusted-inactive', device_name: 'Inactive phone', is_trusted: true }
  ]);
  const deps = {
    db,
    authAdmin: { calls: [], fail: false, async updateUserById(userId, payload) {
      this.calls.push({ userId, payload });
      return { error: this.fail ? new Error('auth unavailable') : null };
    } },
    notifications: [],
    audits: [],
    invalidations: [],
    async createNotification(payload) {
      this.notifications.push(payload);
      return await db.from('notifications').insert({
        user_id: payload.userId ?? null,
        target_role: payload.targetRole ?? null,
        title: payload.title,
        message: payload.message,
        type: payload.type,
        payload: payload.payload || {},
        is_read: false
      }).select().single().then((result) => result.data);
    },
    async createAuditLog(payload) {
      this.audits.push(payload);
      return db.from('audit_logs').insert({ actor_id: payload.actorId, action: payload.action, target_type: payload.targetType, target_id: payload.targetId, detail: payload.detail || null });
    },
    invalidateAuthCache(userId) { this.invalidations.push(`auth:${userId}`); },
    invalidateProfileCache() { this.invalidations.push('profiles'); }
  };
  return { db, deps, admin: { id: ids.admin, role: 'administrator', is_active: true }, nonAdmin: { id: ids.hr, role: 'admin_hr', is_active: true } };
}

async function request(f, requestType = 'forgot', userId = undefined, deviceId = 'trusted-employee') {
  return createPasswordRequest({ db: f.db, createNotification: f.deps.createNotification.bind(f.deps), requestType, nip: 'EMP-1', userId, deviceId, reason: 'Need help', requestIp: '127.0.0.1' });
}

test('forgot and change requests require active non-administrator accounts and exact trusted device IDs', async (t) => {
  const f = await fixture(t);
  const forgot = await request(f);
  assert.equal(forgot.request_type, 'forgot');
  assert.equal(forgot.requested_device_id, 'trusted-employee');
  assert.equal(f.deps.notifications[0].targetRole, 'administrator');
  assert.equal(await hasPendingPasswordRequest({ db: f.db, userId: ids.employee }), true);
  await assert.rejects(request(f), /sudah memiliki permintaan/i);

  await assert.rejects(request(f, 'change', ids.employee, ''), (error) => error.message === TRUSTED_DEVICE_REQUIRED_MESSAGE);
  await assert.rejects(request(f, 'change', ids.employee, 'missing'), (error) => error.message === TRUSTED_DEVICE_REQUIRED_MESSAGE);
  await assert.rejects(request(f, 'change', ids.employee, 'untrusted-employee'), (error) => error.message === TRUSTED_DEVICE_REQUIRED_MESSAGE);
  await assert.rejects(createPasswordRequest({ db: f.db, createNotification: f.deps.createNotification.bind(f.deps), requestType: 'forgot', nip: 'UNKNOWN', deviceId: 'none' }), /NIP tidak ditemukan/);
  await assert.rejects(createPasswordRequest({ db: f.db, createNotification: f.deps.createNotification.bind(f.deps), requestType: 'forgot', nip: 'EMP-2', deviceId: 'trusted-inactive' }), /Akun tidak aktif/);
  await assert.rejects(createPasswordRequest({ db: f.db, createNotification: f.deps.createNotification.bind(f.deps), requestType: 'forgot', nip: 'ADM-1', deviceId: 'whatever' }), /Administrator tidak dapat mengajukan/);
  await assert.rejects(createPasswordRequest({ db: f.db, createNotification: f.deps.createNotification.bind(f.deps), requestType: 'change', userId: ids.admin, deviceId: 'whatever' }), /Administrator tidak dapat mengajukan/);

  const hrChange = await createPasswordRequest({ db: f.db, createNotification: f.deps.createNotification.bind(f.deps), requestType: 'change', userId: ids.hr, deviceId: 'trusted-hr' });
  assert.equal(hrChange.request_type, 'change');
  assert.equal(await getPendingPasswordRequestCount({ db: f.db }), 2);
  assert.equal((await listPasswordRequests({ db: f.db, status: 'pending' })).length, 2);
});

test('request remains saved when administrator notification delivery fails', async (t) => {
  const f = await fixture(t);
  const saved = await createPasswordRequest({
    db: f.db,
    createNotification: async () => { throw new Error('notification backend unavailable'); },
    requestType: 'forgot',
    nip: 'EMP-1',
    deviceId: 'trusted-employee'
  });
  assert.equal(saved.status, 'pending');
  assert.equal(await hasPendingPasswordRequest({ db: f.db, userId: ids.employee }), true);
});

test('approval requires administrator, failed Auth leaves pending state untouched, success resets and invalidates caches', async (t) => {
  const f = await fixture(t);
  const req = await request(f);
  await assert.rejects(approvePasswordRequest({ deps: f.deps, actor: f.nonAdmin, requestId: req.id }), /Hanya administrator/);
  f.deps.authAdmin.fail = true;
  await assert.rejects(approvePasswordRequest({ deps: f.deps, actor: f.admin, requestId: req.id }), /Auth server.*tetap pending/);
  assert.equal((await f.db.from('profiles').select('must_change_password').eq('id', ids.employee).single()).data.must_change_password, false);
  assert.equal((await f.db.from('password_requests').select('status').eq('id', req.id).single()).data.status, 'pending');

  f.deps.authAdmin.fail = false;
  await approvePasswordRequest({ deps: f.deps, actor: f.admin, requestId: req.id, adminNote: 'Verified by admin' });
  assert.equal(f.deps.authAdmin.calls.at(-1).payload.password, DEFAULT_RESET_PASSWORD);
  assert.equal((await f.db.from('profiles').select('must_change_password').eq('id', ids.employee).single()).data.must_change_password, true);
  assert.equal((await f.db.from('password_requests').select('status,reviewed_by,admin_note').eq('id', req.id).single()).data.status, 'approved');
  const notice = await getLatestPasswordResetNotice({ db: f.db, userId: ids.employee, mustChangePassword: true });
  assert.match(notice.message, /password1234/);
  assert.equal(await getLatestPasswordResetNotice({ db: f.db, userId: ids.employee, mustChangePassword: false }), null);
  assert.deepEqual(f.deps.invalidations, [`auth:${ids.employee}`, 'profiles']);
  assert.equal(f.deps.audits.at(-1).action, 'approve_password_request');
  assert.doesNotMatch(JSON.stringify(f.deps.audits), /password1234/);
  const storedRequests = (await f.db.from('password_requests').select('*')).data;
  assert.doesNotMatch(JSON.stringify(storedRequests), /password1234/);
  assert.equal(f.deps.notifications.at(-1).payload.reset_to_default, true);
});

test('rejection and force reset enforce administrator-only review and never reset administrator', async (t) => {
  const f = await fixture(t);
  const rejected = await request(f);
  await assert.rejects(rejectPasswordRequest({ deps: f.deps, actor: f.nonAdmin, requestId: rejected.id }), /Hanya administrator/);
  await rejectPasswordRequest({ deps: f.deps, actor: f.admin, requestId: rejected.id, adminNote: 'Contact HR' });
  assert.equal((await f.db.from('password_requests').select('status').eq('id', rejected.id).single()).data.status, 'rejected');
  assert.equal(f.deps.notifications.at(-1).type, 'password_request_rejected');

  await assert.rejects(forceResetPasswordByAdmin({ deps: f.deps, actor: f.nonAdmin, userId: ids.employee }), /Hanya administrator/);
  await assert.rejects(forceResetPasswordByAdmin({ deps: f.deps, actor: f.admin, userId: ids.admin }), /administrator tidak dapat direset/i);
  const pending = await request(f, 'change', ids.employee);
  await forceResetPasswordByAdmin({ deps: f.deps, actor: f.admin, userId: ids.employee });
  assert.equal(f.deps.authAdmin.calls.at(-1).payload.password, DEFAULT_RESET_PASSWORD);
  assert.equal((await f.db.from('password_requests').select('status,admin_note').eq('id', pending.id).single()).data.status, 'approved');
  assert.equal((await f.db.from('profiles').select('must_change_password').eq('id', ids.employee).single()).data.must_change_password, true);
  assert.equal(f.deps.audits.at(-1).action, 'admin_force_reset_password');
  assert.equal(f.deps.invalidations.at(-1), 'profiles');
});

test('local schema contains one-pending-per-user uniqueness and request validation checks', async (t) => {
  const f = await fixture(t);
  await request(f);
  const second = await f.db.from('password_requests').insert({ user_id: ids.employee, nip: 'EMP-1', request_type: 'forgot' });
  assert.ok(second.error, 'partial unique index prevents a second pending request');
  const invalidType = await f.db.from('password_requests').insert({ user_id: ids.hr, nip: 'HR-1', request_type: 'admin' });
  assert.ok(invalidType.error, 'request_type CHECK rejects unknown values');
});
