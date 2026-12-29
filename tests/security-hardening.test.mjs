import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { createLocalDbClient } from '../src/lib/server/local-db.js';
import { extractClientIp } from '../src/lib/server/device-auth.js';
import { allowAuthAttempt } from '../src/lib/server/auth-rate-limit.js';
import { validateMapsUrl, isPublicAddress, createPublicLookup, resolveMapsUrl } from '../src/lib/server/maps-url.js';

const employeeId = '11111111-1111-4111-8111-111111111111';
const otherId = '22222222-2222-4222-8222-222222222222';
const read = (path) => readFile(new URL(`../src/${path}`, import.meta.url), 'utf8');
const strip = (source) => source.replace(/^import[\s\S]*?;\r?\n/gm, '').replace(/export /g, '');
const json = (body, options) => Response.json(body, options);
const fail = (status, data) => ({ status, ...data });

function dbResult(results, writes = []) {
  return { from(table) {
    const query = new Proxy({}, { get: (_, key) => key === 'then'
      ? (resolve) => resolve(results[table] || { data: null })
      : (...args) => { if (['insert', 'update', 'delete'].includes(key)) writes.push({ table, key, args }); return query; } });
    return query;
  } };
}

test('Maps allowlist rejects private IPs, credentials, alternate ports and lookalike hosts', () => {
  for (const url of ['http://127.0.0.1', 'http://169.254.169.254/latest/meta-data', 'https://[::1]/',
    'http://2130706433/', 'https://google.com.evil.test/maps', 'https://evilgoogle.com/maps',
    'https://google.com/other', 'https://goo.gl/other', 'ftp://maps.google.com/',
    'https://user:pass@maps.google.com/', 'https://maps.google.com:8443/', 'https://localhost/maps']) {
    assert.throws(() => validateMapsUrl(url), undefined, url);
  }
  for (const url of ['https://maps.app.goo.gl/abc', 'https://goo.gl/maps/abc', 'https://www.google.com/maps/place/Test',
    'https://maps.google.com/?q=Test', 'https://www.google.co.id/maps']) assert.equal(validateMapsUrl(url).href, url);
});

test('Maps socket DNS lookup rejects private, metadata, link-local and mapped addresses including mixed answers', async () => {
  for (const address of ['0.0.0.0', '10.1.2.3', '100.64.0.1', '127.0.0.1', '169.254.169.254',
    '172.16.1.1', '192.168.1.1', '198.18.0.1', '224.0.0.1', '::1', '::ffff:127.0.0.1', 'fd00::1', 'fe80::1']) {
    assert.equal(isPublicAddress(address), false, address);
    const lookup = createPublicLookup((_host, _options, cb) => cb(null, [{ address: '8.8.8.8', family: 4 }, { address, family: address.includes(':') ? 6 : 4 }]));
    await assert.rejects(new Promise((resolve, reject) => lookup('maps.google.com', {}, (error, value) => error ? reject(error) : resolve(value))));
  }
  const lookup = createPublicLookup((_host, _options, cb) => cb(null, [{ address: '8.8.8.8', family: 4 }]));
  assert.equal(await new Promise((resolve, reject) => lookup('maps.google.com', {}, (error, value) => error ? reject(error) : resolve(value))), '8.8.8.8');
  assert.equal(isPublicAddress('2607:f8b0:4000::1'), true);
});

function mapsRequests(steps, visited = []) {
  return (url) => (_url, options, callback) => {
    visited.push(url.href);
    assert.equal(options.agent, false);
    assert.equal(typeof options.lookup, 'function');
    assert.ok(options.signal instanceof AbortSignal);
    const req = new EventEmitter();
    req.end = () => queueMicrotask(() => {
      const step = steps.shift();
      if (step.error) { req.emit('error', step.error); return; }
      const res = new PassThrough();
      res.statusCode = step.status || 200;
      res.headers = { location: step.location };
      callback(res);
      res.end(step.body || '');
    });
    return req;
  };
}

test('Maps validates every redirect and limits hops, response size and request failures', async () => {
  const visited = [];
  await assert.rejects(resolveMapsUrl('https://maps.app.goo.gl/abc', {
    requestFor: mapsRequests([{ status: 302, location: 'http://169.254.169.254/' }], visited)
  }), /domain Google Maps/);
  assert.equal(visited.length, 1);
  const result = await resolveMapsUrl('https://maps.app.goo.gl/abc', {
    requestFor: mapsRequests([{ status: 302, location: 'https://www.google.com/maps/place/Test' }, { body: 'coordinates' }])
  });
  assert.equal(result.html, 'coordinates');
  assert.equal(result.url, 'https://www.google.com/maps/place/Test');
  await assert.rejects(resolveMapsUrl('https://maps.app.goo.gl/abc', {
    requestFor: mapsRequests(Array.from({ length: 6 }, () => ({ status: 302, location: '/again' })))
  }), /terlalu banyak/);
  await assert.rejects(resolveMapsUrl('https://maps.app.goo.gl/abc', {
    requestFor: mapsRequests([{ body: Buffer.alloc(256 * 1024 + 1) }])
  }), /terlalu besar/);
  await assert.rejects(resolveMapsUrl('https://maps.app.goo.gl/abc', {
    requestFor: mapsRequests([{ error: new DOMException('Timed out', 'TimeoutError') }])
  }), /Timed out/);
});

test('Maps endpoint keeps direct coordinates and pin priority while rejecting unauthorized roles and URLs', async () => {
  let networkCalls = 0;
  const post = new Function('json', 'resolveMapsUrl', 'validateMapsUrl', strip(await read('routes/api/resolve-maps/+server.js')) + '\nreturn POST;')(
    json, async () => { networkCalls++; return { url: 'https://www.google.com/maps/@-6.2,106.8', html: '' }; }, validateMapsUrl
  );
  const run = (url, role = 'admin_hr') => post({ request: new Request('http://localhost/', { method: 'POST', body: JSON.stringify({ url }) }),
    locals: { safeGetSession: async () => ({ user: { id: employeeId }, profile: { role, is_active: true } }) } });
  assert.equal((await run('-6.2,106.8')).status, 200);
  const pin = await run('https://www.google.com/maps/@-6.1,106.1/data=!3d-6.2!4d106.8');
  assert.equal((await pin.json()).lat, -6.2);
  assert.equal((await run('https://evil.test/@-6.2,106.8')).status, 400);
  assert.equal((await run('-6.2,106.8', 'karyawan')).status, 403);
  assert.equal(networkCalls, 0);
});

test('signed photos reject bucket/path abuse and IDOR before signing and bind legitimate paths to attendance', async () => {
  let signs = 0;
  const path = `${employeeId}/2026-12-29/in.jpg`;
  const db = dbResult({ attendances: { data: { id: 'attendance' } }, profiles: { data: { role: 'karyawan' } } });
  db.storage = { from: () => ({ createSignedUrl: async () => { signs++; return { data: { signedUrl: 'https://storage.test/signed' } }; } }) };
  const get = new Function('json', 'supabaseAdmin', strip(await read('routes/api/storage/signed-url/+server.js')) + '\nreturn GET;')(json, db);
  const run = (photoPath, bucket = 'attendance-photos', role = 'karyawan', is_active = true) => get({
    url: new URL(`http://localhost/?${new URLSearchParams({ path: photoPath, bucket })}`),
    locals: { safeGetSession: async () => ({ user: { id: employeeId }, profile: { role, is_active } }) }
  });
  for (const bad of [`${employeeId}/../${otherId}/2026-12-29/in.jpg`, `${employeeId}/%2e%2e/secret`, '/etc/passwd', `${employeeId}\\secret`, `${employeeId}/2026-12-29/file.html`]) {
    assert.equal((await run(bad)).status, 400);
  }
  assert.equal((await run(path, 'secrets')).status, 400);
  assert.equal((await run(`${otherId}/2026-12-29/in.jpg`)).status, 403);
  assert.equal((await run(path, 'attendance-photos', 'unknown')).status, 403);
  assert.equal((await run(path, 'attendance-photos', 'karyawan', false)).status, 401);
  assert.equal(signs, 0);
  for (const role of ['karyawan', 'administrator', 'admin_hr']) assert.equal((await run(path, 'attendance-photos', role)).status, 200);
  assert.equal(signs, 3);
  db.from = dbResult({ attendances: { data: null } }).from;
  assert.equal((await run(path)).status, 404);
  db.from = dbResult({ attendances: { error: { code: 'offline' } } }).from;
  assert.equal((await run(path)).status, 500);
  db.from = dbResult({ attendances: { data: { id: 'attendance' } }, profiles: { data: { role: 'administrator' } } }).from;
  assert.equal((await run(path, 'attendance-photos', 'admin_hr')).status, 403);
  assert.equal(signs, 3);
});

test('HR employee actions cannot mutate administrator, missing or unverifiable targets', async () => {
  const writes = [];
  const db = dbResult({}, writes);
  const actions = new Function('supabaseAdmin', 'fail', 'createAuditLog', strip(await read('routes/admin/karyawan/[id]/+page.server.js')) + '\nreturn actions;')(db, fail, async () => {});
  const form = new FormData();
  form.set('deviceDbId', 'device');
  const event = { params: { id: otherId }, request: { formData: async () => form },
    locals: { safeGetSession: async () => ({ user: { id: employeeId }, profile: { role: 'admin_hr' } }) } };
  for (const result of [{ data: { role: 'administrator' } }, { data: null }, { error: { code: 'offline' } }]) {
    db.from = dbResult({ profiles: result }, writes).from;
    for (const name of ['updateStatus', 'updateLocation', 'setPrimaryDevice', 'deleteDevice', 'resetAllDevices']) {
      assert.equal((await actions[name](event)).status, 403, name);
    }
  }
  assert.equal(writes.length, 0);
  db.from = dbResult({ profiles: { data: { role: 'karyawan' } } }, writes).from;
  for (const name of ['updateStatus', 'updateLocation', 'setPrimaryDevice', 'deleteDevice', 'resetAllDevices']) {
    assert.notEqual((await actions[name](event)).status, 403, name);
  }
  assert.ok(writes.length > 0);
});

test('hook rejects missing/unknown profiles and protects admin loads, while adding compatible headers', async () => {
  for (const [role, path, expected] of [[null, '/admin/dashboard', 403], ['unknown', '/admin/dashboard', 403],
    ['karyawan', '/admin/dashboard', 403], ['admin_hr', '/admin/akun', 303], ['administrator', '/admin/dashboard', 200], ['karyawan', '/presensi/mobile', 200]]) {
    const profile = role ? { role, is_active: true } : null;
    const db = dbResult({ profiles: { data: profile } });
    const handle = new Function('createServerSupabaseClient', 'supabaseAdmin', 'portalConfig', 'portalForHost', 'portalUrl', 'env', 'error', 'redirect',
      strip(await read('hooks.server.js')) + '\nreturn handle;')(
      () => ({ auth: { getUser: async () => ({ data: { user: { id: employeeId } } }) } }), db,
      () => ({}), () => 'development', () => '', {}, (status, message) => Object.assign(new Error(message), { status }),
      (status, message) => Object.assign(new Error(message), { status })
    );
    const run = () => handle({ event: { locals: {}, url: new URL(`http://localhost${path}`), request: new Request(`http://localhost${path}`) }, resolve: async () => new Response('ok') });
    if (expected !== 200) await assert.rejects(run, (error) => error.status === expected);
    else {
      const response = await run();
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(response.headers.get('x-frame-options'), 'SAMEORIGIN');
      assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      assert.equal(response.headers.get('permissions-policy'), 'camera=(self), geolocation=(self), microphone=()');
      assert.equal(response.headers.get('content-security-policy'), null);
    }
  }
});

test('admin notification audiences exclude other users personal notices and administrator-only requests from HR', async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  await pg.exec('create table notifications(id int, user_id text, target_role text, title text, message text, type text, is_read boolean, created_at timestamp)');
  for (const [id, user, role] of [[1, employeeId, null], [2, otherId, null], [3, null, 'administrator'], [4, null, 'admin_hr']]) {
    await pg.query("insert into notifications values ($1,$2,$3,'notice','private','test',false,now())", [id, user, role]);
  }
  const db = createLocalDbClient({ queryFn: (sql, params) => pg.query(sql, params) });
  const load = new Function('supabaseAdmin', 'getPendingPasswordRequestCount', strip(await read('routes/+layout.server.js')) + '\nreturn load;')(db, async () => 0);
  for (const [role, ids] of [['admin_hr', [1, 4]], ['administrator', [1, 3, 4]]]) {
    const result = await load({ locals: { safeGetSession: async () => ({ user: { id: employeeId }, profile: { role } }) } });
    assert.deepEqual(result.adminNotifications.alerts.map((row) => row.id).sort(), ids);
    assert.equal(result.adminNotifications.unreadCount, ids.length);
  }
});

test('IP extraction ignores untrusted proxy headers and auth throttles are bounded per action/IP/window', async () => {
  const request = new Request('http://localhost', { headers: { 'x-forwarded-for': '1.2.3.4', 'cf-connecting-ip': '5.6.7.8' } });
  assert.equal(extractClientIp(request), '127.0.0.1');
  assert.equal(extractClientIp(request, () => { throw new Error('unavailable'); }), '127.0.0.1');
  assert.equal(extractClientIp(request, () => '10.0.0.2'), '10.0.0.2');
  for (let i = 0; i < 30; i++) assert.equal(allowAuthAttempt('login', 'test-ip', 1000), true);
  assert.equal(allowAuthAttempt('login', 'test-ip', 1000), false);
  assert.equal(allowAuthAttempt('login', 'different-ip', 1000), true);
  for (let i = 0; i < 5; i++) assert.equal(allowAuthAttempt('forgot', 'test-ip', 1000), true);
  assert.equal(allowAuthAttempt('forgot', 'test-ip', 1000), false);
  assert.equal(allowAuthAttempt('login', 'test-ip', 61000), true);
  const actions = new Function('allowAuthAttempt', 'extractClientIp', 'fail', strip(await read('routes/login/+page.server.js')) + '\nreturn actions;')(() => false, extractClientIp, fail);
  for (const name of ['login', 'forgotPassword']) {
    const result = await actions[name]({ request: { formData: () => { throw new Error('must throttle before parsing'); } }, getClientAddress: () => 'test-ip' });
    assert.equal(result.status, 429);
  }
});

test('device sync rejects invalid JSON/types/lengths and failed verification without trusting or writing a device', async () => {
  const writes = [];
  const post = new Function('json', 'supabaseAdmin', 'extractClientIp', strip(await read('routes/api/device/sync/+server.js')) + '\nreturn POST;')(
    json, dbResult({ user_devices: { error: { code: 'offline' } } }, writes), extractClientIp
  );
  const locals = { safeGetSession: async () => ({ user: { id: employeeId }, profile: { role: 'karyawan', is_active: true } }) };
  for (const input of ['broken', 'null', '[]', '{}', '{"deviceId":{}}', JSON.stringify({ deviceId: 'x'.repeat(256) }), JSON.stringify({ deviceId: 'valid', deviceName: [] })]) {
    assert.equal((await post({ request: new Request('http://localhost', { method: 'POST', body: input }), locals })).status, 400);
  }
  assert.equal((await post({ request: new Request('http://localhost', { method: 'POST', body: '{"deviceId":"valid"}' }), locals })).status, 500);
  assert.equal(writes.length, 0);
});

test('audit failures are observable and Telegram transport logs do not disclose token-bearing errors', async () => {
  const logs = [];
  const logger = { error: (...args) => logs.push(args) };
  const audit = new Function('supabaseAdmin', 'console', strip(await read('lib/server/audit.js')) + '\nreturn createAuditLog;')(
    dbResult({ audit_logs: { error: { code: 'offline', details: 'sensitive' } } }), logger
  );
  await audit({ action: 'test' });
  assert.equal(logs[0][1].code, 'offline');
  const telegram = new Function('supabaseAdmin', 'fetch', 'console', 'process', strip(await read('lib/server/telegram.js')) + '\nreturn sendTelegramAlert;')(
    dbResult({ settings: { data: { telegram_bot_token: 'token-canary', telegram_chat_id: 'chat' } } }),
    async (_url, options) => { assert.ok(options.signal instanceof AbortSignal); throw new Error('https://api.telegram.org/bottoken-canary/sendMessage'); }, logger, { env: {} }
  );
  assert.equal((await telegram('test')).success, false);
  assert.doesNotMatch(JSON.stringify(logs), /token-canary|sensitive/);
});

test('Telegram device alerts escape user-controlled HTML while retaining the message template', async () => {
  let message;
  const alert = new Function('supabaseAdmin', 'sendTelegramAlert', strip(await read('lib/server/notifications.js')) + '\nreturn alertUnrecognizedDevice;')(
    dbResult({ notifications: { data: { id: 'notice' } } }), async (value) => { message = value; }
  );
  await alert({ user: { id: employeeId }, profile: { full_name: '<a href="evil">Fake HR</a>', nip: '<b>1</b>', department_name: 'A&B' },
    deviceName: '<a href="evil">click</a>', browser: '<b>fake</b>', os: '<i>os</i>', dateStr: '2026-12-29', timeStr: '08:00' });
  assert.doesNotMatch(message, /<a href/);
  assert.match(message, /&lt;a href=/);
  assert.match(message, /A&amp;B/);
  assert.match(message, /<b>\[PERINGATAN/);
});
