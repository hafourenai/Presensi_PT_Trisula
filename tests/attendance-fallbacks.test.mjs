import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as attendanceTime from '../src/lib/attendance-time.js';
import { calculateDistance } from '../src/lib/geo.js';

const office = { office_lat: -6.2, office_lng: 106.816666, office_radius_m: 100 };
const stripImports = (source) => source.replace(/^import .*;\r?\n/gm, '');

// Execute the actual loaders with only the database boundary replaced.
async function runLoader(route, { settings = office, profile = {}, error = null, reject = false } = {}) {
  const source = await readFile(new URL(`../src/routes/${route}/+page.server.js`, import.meta.url), 'utf8');
  const db = { from(table) {
    const query = new Proxy({}, { get: (_, key) => key === 'then'
      ? (resolve, fail) => reject && table === 'settings'
        ? fail(new Error('settings lookup failed'))
        : resolve(table === 'settings' ? { data: settings, error } : { data: null })
      : () => query });
    return query;
  } };
  const load = new Function('supabaseAdmin', stripImports(source).replace('export const load', 'const load') + '\nreturn load;')(db);
  return load({ locals: { safeGetSession: async () => ({ user: { id: 'employee' }, profile }) } });
}

test('mobile and desktop use the same strict label and tolerance defaults', async () => {
  for (const late_tolerance_min of [undefined, null, 0, 15, 100]) {
    const options = { settings: { ...office, late_tolerance_min } };
    const mobile = await runLoader('presensi/mobile', options);
    const desktop = await runLoader('presensi', options);
    assert.deepEqual(mobile.settings, desktop.settings);
    assert.equal(mobile.settings.location_name, 'Kantor Pusat');
    assert.equal(mobile.settings.late_tolerance_min, late_tolerance_min ?? 0);
    if (late_tolerance_min == null || late_tolerance_min === 0) {
      assert.equal(attendanceTime.getAttendanceWindow({
        currentMinutes: 481, workStart: mobile.settings.work_start,
        workEnd: mobile.settings.work_end, toleranceMinutes: mobile.settings.late_tolerance_min
      }).late, true);
    }
  }
});

test('both loaders reject failed settings lookups instead of returning fallback rules', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const route of ['presensi', 'presensi/mobile']) {
    await assert.rejects(runLoader(route, { error: { message: 'lookup failed' } }), /tidak dapat dimuat/);
    await assert.rejects(runLoader(route, { reject: true }), /settings lookup failed/);
  }
});

test('mobile rejects missing settings, profile and unverifiable work locations', async (t) => {
  t.mock.method(console, 'error', () => {});
  await assert.rejects(runLoader('presensi/mobile', { settings: null }), /tidak dapat dimuat/);
  await assert.rejects(runLoader('presensi/mobile', { profile: null }), /Lokasi presensi tidak dapat diverifikasi/);
  for (const settings of [
    {}, { ...office, office_lat: null }, { ...office, office_lng: undefined },
    { ...office, office_lat: 91 }, { ...office, office_lng: Number.NaN },
    { ...office, office_radius_m: 0 }
  ]) {
    await assert.rejects(runLoader('presensi/mobile', { settings }), /Lokasi presensi tidak dapat diverifikasi/);
  }
});

test('missing employee overrides use the configured office; explicit overrides remain intact', async () => {
  for (const profile of [
    { work_lat: null, work_lng: null, work_radius_m: null },
    { work_lat: -7, work_lng: 110, work_radius_m: 25, work_location_name: 'Cabang' }
  ]) {
    const mobile = await runLoader('presensi/mobile', { profile });
    const desktop = await runLoader('presensi', { profile });
    assert.deepEqual(mobile.settings, desktop.settings);
  }
  const zero = await runLoader('presensi/mobile', { settings: { ...office, office_lat: 0, office_lng: 0 } });
  assert.equal(zero.settings.office_lat, 0);
  assert.equal(zero.settings.office_lng, 0);
});

async function runCheckIn(settingsResult, profileOverrides = {}) {
  const source = await readFile(new URL('../src/routes/api/presensi/+server.js', import.meta.url), 'utf8');
  let uploads = 0;
  let attendanceWrites = 0;
  let payload;
  const db = {
    from(table) {
      let write = false;
      const query = new Proxy({}, { get(_, key) {
        if (key === 'then') return (resolve) => resolve(table === 'settings' ? settingsResult
          : table === 'user_devices' ? { data: [{ id: 'device-row', device_id: 'trusted', is_trusted: true }] }
          : { data: write ? { id: 'attendance' } : null });
        return (...args) => {
          if (key === 'insert' || key === 'update') {
            write = true;
            if (table === 'attendances') { attendanceWrites++; payload = args[0]; }
          }
          return query;
        };
      } });
      return query;
    },
    storage: { from: () => ({ upload: async () => { uploads++; return {}; } }) }
  };
  const names = ['json', 'supabaseAdmin', 'calculateDistance', ...Object.keys(attendanceTime), 'createAuditLog', 'alertUnrecognizedDevice'];
  const values = [
    (body, options) => Response.json(body, options), db, calculateDistance,
    ...Object.entries(attendanceTime).map(([name, value]) => name === 'getJakartaClockMinutes' ? () => 481 : value),
    async () => {}, async () => {}
  ];
  const post = new Function(...names, stripImports(source).replace('export async function POST', 'async function POST') + '\nreturn POST;')(...values);
  const form = new FormData();
  form.set('type', 'in');
  form.set('photo', new Blob(['photo'], { type: 'image/jpeg' }), 'in.jpg');
  form.set('device_id', 'trusted');
  form.set('lat', '0');
  form.set('lng', '0');
  const response = await post({
    request: new Request('http://localhost/api/presensi', { method: 'POST', body: form }),
    locals: { safeGetSession: async () => ({ user: { id: 'employee' }, profile: { role: 'karyawan', is_active: true, ...profileOverrides } }) },
    getClientAddress: () => '127.0.0.1'
  });
  return { response, uploads, attendanceWrites, payload };
}

test('API rejects missing settings and unverifiable target locations before photos or attendance writes', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const result of [
    { data: null }, { data: office, error: { message: 'lookup failed' } },
    { data: {} }, { data: { ...office, office_lat: null } },
    { data: { ...office, office_lng: 181 } }, { data: { ...office, office_radius_m: 0 } }
  ]) {
    const { response, uploads, attendanceWrites } = await runCheckIn(result);
    assert.equal(response.status, 500);
    assert.equal((await response.json()).success, false);
    assert.equal(uploads, 0);
    assert.equal(attendanceWrites, 0);
  }
});

test('API accepts verified zero coordinates and preserves zero-tolerance lateness', async () => {
  const { response, uploads, attendanceWrites, payload } = await runCheckIn({ data: { ...office, office_lat: 0, office_lng: 0 } });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).success, true);
  assert.equal(uploads, 1);
  assert.equal(attendanceWrites, 1);
  assert.equal(payload.check_in_distance_m, 0);
  assert.equal(payload.status, 'terlambat');
  assert.equal(payload.late_minutes, 1);
});
