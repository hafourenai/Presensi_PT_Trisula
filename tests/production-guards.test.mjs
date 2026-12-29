import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { getPendingPasswordRequestCount, hasPendingPasswordRequest } from '../src/lib/server/password-requests.js';

async function harness() {
  const read = (path) => readFile(new URL(`../src/${path}`, import.meta.url), 'utf8');
  const strip = (source) => source.replace(/^import[\s\S]*?;\r?\n/gm, '').replace(/export /g, '');
  let cookies;
  const create = new Function('createServerClient', 'publicEnv', 'privateEnv', 'getAuthCookieFingerprint',
    strip(await read('lib/server/supabase.js')) + '\nreturn createServerSupabaseClient;')(
    (_url, _key, options) => { cookies = options.cookies; return { auth: {
      getUser: async () => ({ data: { user: null } }), signOut() {}, updateUser() {}
    } }; }, {}, {}, () => ''
  );
  const handle = new Function('createServerSupabaseClient', 'supabaseAdmin', 'portalConfig', 'portalForHost', 'portalUrl', 'env', 'error', 'redirect',
    strip(await read('hooks.server.js')) + '\nreturn handle;')(
    create, {}, () => ({}), () => 'development', () => '', {}, Error, (_status, path) => new Error(path)
  );
  const writes = [];
  const event = { locals: {}, request: new Request('http://localhost/login'), url: new URL('http://localhost/login'),
    cookies: { getAll: () => [], set: (...args) => writes.push(args) } };
  return { handle, event, writes, set: () => cookies.setAll([{ name: 'session', value: 'secret', options: {} }]) };
}

test('hook allows cookies during resolve and blocks callbacks after response or failure', async () => {
  for (const fail of [false, true]) {
    const h = await harness();
    const run = () => h.handle({ event: h.event, resolve: async () => {
      h.set();
      if (fail) throw new Error('render failed');
      return new Response('ok');
    } });
    if (fail) await assert.rejects(run, /render failed/); else await run();
    assert.equal(h.event.locals.authCookiesWritable, false);
    assert.equal(h.writes.length, 1);
    assert.equal(h.writes[0][2].path, '/');
    let lateCalls = 0;
    h.event.cookies.set = () => { lateCalls++; throw new Error('Cannot use `cookies.set(...)` after the response has been generated'); };
    assert.doesNotThrow(h.set);
    assert.equal(lateCalls, 0, 'late callbacks must not reach SvelteKit cookies.set');
  }
});

test('cookie race is caught while unrelated cookie errors remain visible', async () => {
  const h = await harness();
  await h.handle({ event: h.event, resolve: async () => {
    h.event.cookies.set = () => { throw new Error('invalid options'); };
    assert.throws(h.set, /invalid options/);
    h.event.cookies.set = () => { throw new Error('Cannot use `cookies.set(...)` after the response has been generated'); };
    assert.doesNotThrow(h.set);
    return new Response('ok');
  } });
});

test('password read errors log only code/message; profile returns unknown and count still rejects', async (t) => {
  const logs = [];
  t.mock.method(console, 'error', (...args) => logs.push(args));
  for (const rejects of [false, true]) {
    const error = { code: '42P01', message: 'relation password_requests does not exist', details: 'sensitive payload' };
    const query = new Proxy({}, { get: (_, key) => key === 'then'
      ? (resolve, reject) => rejects ? reject(error) : resolve({ error })
      : () => query });
    const db = { from: () => query };
    assert.equal(await hasPendingPasswordRequest({ db, userId: 'employee' }), null);
    await assert.rejects(() => getPendingPasswordRequestCount({ db }), /Gagal menghitung/);
  }
  assert.equal(logs.length, 4);
  for (const entry of logs) {
    assert.deepEqual(entry[1], { code: '42P01', message: 'relation password_requests does not exist' });
    assert.doesNotMatch(JSON.stringify(entry), /sensitive payload/);
  }
  const page = await readFile(new URL('../src/routes/profil/+page.svelte', import.meta.url), 'utf8');
  assert.match(page, /data.hasPendingPassword === null/);
});
