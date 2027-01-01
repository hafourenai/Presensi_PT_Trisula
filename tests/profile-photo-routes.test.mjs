import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { isOwnedAvatarPath, isValidProfilePhoto, MAX_PROFILE_PHOTO_BYTES } from '../src/lib/profile-photo.js';

const employeeId = '11111111-1111-4111-8111-111111111111';
const otherId = '22222222-2222-4222-8222-222222222222';
const path = `${employeeId}/${otherId}.jpg`;
const stripImports = (source) => source.replace(/^import .*;\r?\n/gm, '');

test('avatar endpoint limits employees to their own private photo and signs admin reads', async () => {
  const source = await readFile(new URL('../src/routes/api/avatar/[id]/+server.js', import.meta.url), 'utf8');
  let signs = 0;
  let downloads = 0;
  const db = {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: 'karyawan', photo_path: path } }) }) }) }),
    storage: { from: () => ({
      createSignedUrl: async () => { signs++; return { data: { signedUrl: 'https://example.test/avatar' } }; },
      download: async () => { downloads++; return { data: new Blob(['jpeg'], { type: 'image/jpeg' }) }; }
    }) }
  };
  const GET = new Function('supabaseAdmin', 'isOwnedAvatarPath', stripImports(source).replace('export async function GET', 'async function GET') + '\nreturn GET;')(db, isOwnedAvatarPath);
  const request = (role, id = employeeId, edit = false) => GET({ params: { id }, url: new URL(`https://app.test/api/avatar/${id}${edit ? '?edit=1' : ''}`), locals: { safeGetSession: async () => ({ user: { id: employeeId }, profile: { role, is_active: true } }) } });
  assert.equal((await request('karyawan', otherId)).status, 403);
  assert.equal(signs, 0);
  const own = await request('karyawan');
  assert.equal(own.status, 302);
  assert.equal(own.headers.get('location'), 'https://example.test/avatar');
  assert.equal((await request('administrator')).status, 302);
  assert.equal(signs, 2);
  assert.equal((await request('administrator', employeeId, true)).status, 403);
  assert.equal(downloads, 0);
  const edited = await request('karyawan', employeeId, true);
  assert.equal(edited.status, 200);
  assert.equal(edited.headers.get('cache-control'), 'private, no-store');
  assert.equal(await edited.text(), 'jpeg');
  assert.equal(downloads, 1);
});

test('photo deletion clears the owned path and removes the private object', async () => {
  const source = await readFile(new URL('../src/routes/profil/+page.server.js', import.meta.url), 'utf8');
  let savedPath;
  let removedPath;
  const db = {
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: { photo_path: path } }) }) }),
      update: (values) => { savedPath = values.photo_path; return { eq: async () => ({ error: null }) }; }
    }),
    storage: { from: () => ({ remove: async (paths) => { removedPath = paths[0]; return { error: null }; } }) },
    invalidateCache() {}
  };
  const actions = new Function('fail', 'supabaseAdmin', 'isOwnedAvatarPath', 'createAuditLog',
    stripImports(source).replace('export const load', 'const load').replace('export const actions', 'const actions') + '\nreturn actions;')(
      (status, body) => ({ status, ...body }), db, isOwnedAvatarPath, async () => {}
    );
  const event = (role) => ({ locals: { safeGetSession: async () => ({ user: { id: employeeId }, profile: { role, is_active: true } }) } });
  assert.equal((await actions.deletePhoto(event('administrator'))).status, 403);
  const result = await actions.deletePhoto(event('karyawan'));
  assert.equal(result.successDeletePhoto, true);
  assert.equal(savedPath, null);
  assert.equal(removedPath, path);
});

test('photo upload rejects invalid files before storage and saves a validated private path', async () => {
  const source = await readFile(new URL('../src/routes/profil/+page.server.js', import.meta.url), 'utf8');
  let uploads = 0;
  let savedPath;
  const db = {
    storage: { from: () => ({ upload: async (path) => { uploads++; return { error: null }; }, remove: async () => ({ error: null }) }) },
    from: () => ({ update: (values) => { savedPath = values.photo_path; return { eq: async () => ({ error: null }) }; } }),
    invalidateCache() {}
  };
  const actions = new Function('fail', 'randomUUID', 'supabaseAdmin', 'isOwnedAvatarPath', 'isValidProfilePhoto', 'MAX_PROFILE_PHOTO_BYTES', 'createAuditLog',
    stripImports(source).replace('export const load', 'const load').replace('export const actions', 'const actions') + '\nreturn actions;')(
      (status, body) => ({ status, ...body }), () => otherId, db, isOwnedAvatarPath, isValidProfilePhoto, MAX_PROFILE_PHOTO_BYTES, async () => {}
    );
  const run = async (bytes, type) => {
    const data = new FormData();
    data.set('photo', new File([bytes], 'photo.jpg', { type }));
    return actions.uploadPhoto({ request: { formData: async () => data }, locals: { safeGetSession: async () => ({ user: { id: employeeId }, profile: { role: 'karyawan', is_active: true } }) } });
  };
  assert.equal((await run('not a photo', 'image/jpeg')).status, 400);
  assert.equal(uploads, 0);
  const result = await run(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9]), 'image/jpeg');
  assert.equal(result.successPhoto, true);
  assert.equal(uploads, 1);
  assert.equal(savedPath, path);
});
