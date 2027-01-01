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
    assert.equal(mobile.settings.location_name, 'Head Office');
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

test('both loaders reject missing settings, profile and unverifiable Head Office coordinates', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const route of ['presensi', 'presensi/mobile']) {
    await assert.rejects(runLoader(route, { settings: null }), /tidak dapat dimuat/);
    await assert.rejects(runLoader(route, { profile: null }), /Lokasi presensi tidak dapat diverifikasi/);
    for (const settings of [
      {}, { ...office, office_lat: null }, { ...office, office_lng: undefined },
      { ...office, office_lat: 91 }, { ...office, office_lng: Number.NaN },
      { ...office, office_radius_m: 0 }
    ]) {
      await assert.rejects(runLoader(route, { settings }), /Lokasi presensi tidak dapat diverifikasi/);
    }
    const legacyOverride = await runLoader(route, { profile: { work_lat: -91, work_lng: 106 } });
    assert.equal(legacyOverride.settings.office_lat, office.office_lat);
  }
});

test('all employees use the configured Head Office even with legacy location overrides', async () => {
  for (const profile of [
    { work_lat: null, work_lng: null, work_radius_m: null },
    { work_lat: -7, work_lng: 110, work_radius_m: 25, work_location_name: 'Cabang' }
  ]) {
    const mobile = await runLoader('presensi/mobile', { profile });
    const desktop = await runLoader('presensi', { profile });
    assert.deepEqual(mobile.settings, desktop.settings);
    assert.equal(mobile.settings.office_lat, office.office_lat);
    assert.equal(mobile.settings.office_radius_m, office.office_radius_m);
    assert.equal(mobile.settings.is_custom_location, false);
  }
  for (const route of ['presensi', 'presensi/mobile']) {
    const zero = await runLoader(route, { settings: { ...office, office_lat: 0, office_lng: 0 } });
    assert.equal(zero.settings.office_lat, 0);
    assert.equal(zero.settings.office_lng, 0);
  }
});

async function runAttendance(settingsResult, profileOverrides = {}, { type = 'in', fields = { lat: '0', lng: '0' }, currentSeconds = type === 'out' ? 57600 : 28860,
  photo = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9])], { type: 'image/jpeg' }) } = {}) {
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
          : { data: write ? { id: 'attendance' } : type === 'out' ? { id: 'attendance', check_in_at: '2026-12-29T01:00:00Z' } : null });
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
    ...Object.entries(attendanceTime).map(([name, value]) => name === 'getJakartaClockMinutes' ? () => Math.floor(currentSeconds / 60)
      : name === 'getJakartaClockSeconds' ? () => currentSeconds : value),
    async () => {}, async () => {}
  ];
  const post = new Function(...names, stripImports(source).replace('export async function POST', 'async function POST') + '\nreturn POST;')(...values);
  const form = new FormData();
  form.set('type', type);
  if (typeof photo === 'string') form.set('photo', photo);
  else form.set('photo', photo, `${type}.jpg`);
  form.set('device_id', 'trusted');
  for (const [key, value] of Object.entries(fields)) {
    if (value !== null) form.set(key, value);
  }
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
    const { response, uploads, attendanceWrites } = await runAttendance(result);
    assert.equal(response.status, 500);
    assert.equal((await response.json()).success, false);
    assert.equal(uploads, 0);
    assert.equal(attendanceWrites, 0);
  }
});

test('API accepts verified zero coordinates and preserves zero-tolerance lateness', async () => {
  const { response, uploads, attendanceWrites, payload } = await runAttendance({ data: { ...office, office_lat: 0, office_lng: 0 } });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).success, true);
  assert.equal(uploads, 1);
  assert.equal(attendanceWrites, 1);
  assert.equal(payload.check_in_distance_m, 0);
  assert.equal(payload.status, 'terlambat');
  assert.equal(payload.late_minutes, 1);
});

const zeroOffice = { ...office, office_lat: 0, office_lng: 0, work_end: '16:00' };

test('API rejects missing, blank, nonfinite and out-of-range GPS for check-in and checkout before upload/write', async () => {
  for (const type of ['in', 'out']) {
    for (const fields of [
      {}, { lat: '0' }, { lng: '0' }, { lat: '', lng: '0' }, { lat: '0', lng: '   ' },
      { lat: 'NaN', lng: '0' }, { lat: '0', lng: 'invalid' },
      { lat: 'Infinity', lng: '0' }, { lat: '0', lng: '-Infinity' },
      { lat: '-90.0001', lng: '0' }, { lat: '90.0001', lng: '0' },
      { lat: '0', lng: '-180.0001' }, { lat: '0', lng: '180.0001' }
    ]) {
      const { response, uploads, attendanceWrites } = await runAttendance({ data: zeroOffice }, {}, { type, fields });
      assert.equal(response.status, 400, `${type}: ${JSON.stringify(fields)}`);
      const body = await response.json();
      assert.equal(body.success, false);
      assert.match(body.message, /Koordinat GPS wajib/);
      assert.equal(uploads, 0);
      assert.equal(attendanceWrites, 0);
    }
  }
});

test('API enforces office radius for check-in and checkout, including its boundary', async () => {
  for (const type of ['in', 'out']) {
    for (const [lat, distance, allowed] of [['0.00045', 50, true], ['0.000899', 100, true], ['0.00091', 101, false]]) {
      const { response, uploads, attendanceWrites, payload } = await runAttendance(
        { data: zeroOffice }, {}, { type, fields: { lat, lng: '0' } }
      );
      assert.equal(response.status, allowed ? 200 : 400);
      const body = await response.json();
      assert.equal(body.success, allowed);
      assert.equal(uploads, allowed ? 1 : 0);
      assert.equal(attendanceWrites, allowed ? 1 : 0);
      if (allowed) assert.equal(payload[type === 'in' ? 'check_in_distance_m' : 'check_out_distance_m'], distance);
      else assert.match(body.message, /Harus dalam radius 100m/);
    }
  }
});

test('API ignores legacy location overrides and enforces the Head Office radius', async () => {
  const profile = { work_lat: -6.2, work_lng: 106.8, work_radius_m: 25, work_location_name: 'WFH' };
  for (const type of ['in', 'out']) {
    for (const [lat, allowed] of [['0.0001', true], ['0.001', false]]) {
      const result = await runAttendance({ data: zeroOffice }, profile, { type, fields: { lat, lng: '0' } });
      assert.equal(result.response.status, allowed ? 200 : 400);
      assert.equal(result.uploads, allowed ? 1 : 0);
      assert.equal(result.attendanceWrites, allowed ? 1 : 0);
    }
  }
});

test('API accepts inclusive latitude/longitude limits and the canonical 100m default radius', async () => {
  for (const [lat, lng] of [[-90, -180], [90, 180]]) {
    const { response } = await runAttendance({ data: { ...zeroOffice, office_lat: lat, office_lng: lng } }, {}, {
      fields: { lat: String(lat), lng: String(lng) }
    });
    assert.equal(response.status, 200);
  }
  const { office_radius_m, ...settings } = zeroOffice;
  for (const [lat, allowed] of [['0.00045', true], ['0.00091', false]]) {
    const result = await runAttendance({ data: settings }, {}, { fields: { lat, lng: '0' } });
    assert.equal(result.response.status, allowed ? 200 : 400);
  }
});

test('GPS hardening preserves fake-GPS signals and checkout time lock', async () => {
  const { response, payload } = await runAttendance({ data: zeroOffice }, {}, {
    fields: { lat: '0', lng: '0', accuracy: '1', is_mock: 'true', timestamp: '1' }
  });
  assert.equal(response.status, 200);
  assert.equal(payload.is_suspicious_location, true);
  assert.deepEqual(payload.location_flags, ['mock_provider_detected', 'suspicious_high_accuracy', 'gps_timestamp_mismatch']);
  const locked = await runAttendance({ data: zeroOffice }, {}, { type: 'out', currentSeconds: 57599 });
  assert.equal(locked.response.status, 400);
  assert.match((await locked.response.json()).message, /Presensi pulang baru dapat diakses mulai pukul 16:00 WIB/);
  assert.equal(locked.uploads, 0);
  assert.equal(locked.attendanceWrites, 0);
});

test('API rejects non-file, oversized, wrong-MIME and forged JPEG uploads before storage or attendance writes', async () => {
  for (const type of ['in', 'out']) {
    for (const photo of [
      'not-a-file', new Blob([], { type: 'image/jpeg' }),
      new Blob(['not JPEG'], { type: 'image/jpeg' }),
      new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: 'text/html' }),
      new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: 'image/jpeg' })
    ]) {
      const result = await runAttendance({ data: zeroOffice }, {}, { type, photo });
      assert.equal(result.response.status, 400);
      assert.equal(result.uploads, 0);
      assert.equal(result.attendanceWrites, 0);
    }
  }
});
