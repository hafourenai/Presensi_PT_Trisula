import pg from 'pg';
import { request } from './lib/supabase.mjs';
import { bootstrapAdmin } from './lib/bootstrap-admin.mjs';
import { rotateAdmin } from './lib/rotate-admin.mjs';
import { mirrorBootstrapAdmin, mirrorRotation, withLocalClient } from './lib/local-admin-sync.mjs';

const { Pool } = pg;
const inputText = await new Promise((resolve, reject) => {
  let raw = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => { raw += chunk; });
  process.stdin.on('end', () => resolve(raw));
  process.stdin.on('error', reject);
});
const input = {};
for (const line of inputText.split(/\\r?\\n/)) {
  if (!line) continue;
  const separator = line.indexOf('=');
  if (separator < 1) continue;
  input[line.slice(0, separator)] = Buffer.from(line.slice(separator + 1), 'base64').toString('utf8');
}

const databaseUrl = process.env.DATABASE_URL?.trim();
const fail = (message) => { throw new Error(message); };
const rows = async (path) => {
  const result = await request(path);
  if (!result.ok) fail(`Supabase request gagal (HTTP ${result.status}).`);
  return result.data || [];
};
const profileById = async (id) => (await rows(`/rest/v1/profiles?${new URLSearchParams({ select: 'id,nip,full_name,email,role,is_active,must_change_password', id: `eq.${id}`, limit: '1' })}`))[0];

try {
  if (input.action === 'list') {
    const accounts = await rows('/rest/v1/profiles?select=id,nip,full_name,email,role,is_active,must_change_password&role=in.(administrator,admin_hr)&order=role.asc,nip.asc');
    const exists = accounts.some((account) => account.role === 'administrator');
    console.log(`Administrator singleton: ${exists ? 'SUDAH ADA' : 'BELUM ADA'}`);
    console.log('ID | NIP | Nama | Email | Role | Aktif | Wajib ganti password');
    for (const account of accounts) console.log(`${account.id} | ${account.nip} | ${account.full_name} | ${account.email} | ${account.role} | ${account.is_active} | ${account.must_change_password}`);
  } else if (input.action === 'bootstrap') {
    const existing = await rows('/rest/v1/profiles?select=id&role=eq.administrator&limit=1');
    if (existing.length) fail('Administrator sudah ada. Constraint singleton menolak administrator kedua; gunakan opsi Rotate administrator.');
    const env = {
      INITIAL_ADMIN_EMAIL: input.email,
      INITIAL_ADMIN_NIP: input.nip,
      INITIAL_ADMIN_NAME: input.name,
      INITIAL_ADMIN_PASSWORD: input.password
    };
    const status = await bootstrapAdmin(env, request);
    if (databaseUrl) await withLocalClient(databaseUrl, (client) => mirrorBootstrapAdmin(client, request, input.email));
    console.log(status === 'created' ? 'Administrator dibuat.' : 'Administrator sudah tersedia tanpa perubahan.');
  } else if (input.action === 'rotate') {
    const env = {
      ROTATION_ADMIN_EMAIL: input.email,
      ROTATION_ADMIN_NIP: input.nip,
      ROTATION_ADMIN_NAME: input.name,
      ROTATION_ADMIN_PASSWORD: input.password || '',
      PREVIOUS_ADMIN_ROLE: input.previousRole,
      DEACTIVATE_PREVIOUS_ADMIN: 'false'
    };
    const result = await rotateAdmin(env, request);
    if (databaseUrl) await withLocalClient(databaseUrl, (client) => mirrorRotation(client, request, {
      candidateId: result.candidateId,
      previousRole: input.previousRole,
      deactivatePrevious: false
    }));
    console.log('Rotasi administrator berhasil. Administrator baru wajib mengganti password.');
  } else if (input.action === 'update') {
    const current = await profileById(input.id);
    if (!current || current.role !== 'administrator') fail('Administrator target tidak ditemukan.');
    const patch = {};
    if (input.name) patch.full_name = input.name;
    if (input.nip) patch.nip = input.nip;
    if (input.email) patch.email = input.email.toLowerCase();
    const authPatch = {};
    if (input.email) authPatch.email = input.email.toLowerCase();
    if (input.password) authPatch.password = input.password;
    if (Object.keys(authPatch).length) {
      if (input.email) authPatch.email_confirm = true;
      const auth = await request(`/auth/v1/admin/users/${current.id}`, { method: 'PUT', body: authPatch });
      if (!auth.ok) fail(`Supabase Auth menolak pembaruan (HTTP ${auth.status}); profil belum diubah.`);
    }
    if (Object.keys(patch).length) {
      const saved = await request(`/rest/v1/profiles?id=eq.${current.id}`, { method: 'PATCH', body: patch, headers: { Prefer: 'return=minimal' } });
      if (!saved.ok) fail(`Auth telah diperbarui, tetapi profil gagal diperbarui (HTTP ${saved.status}); periksa dan rekonsiliasi manual.`);
      if (databaseUrl) {
        const client = new Pool({ connectionString: databaseUrl });
        try {
          const assignments = [];
          const params = [];
          for (const [column, value] of Object.entries(patch)) {
            params.push(value);
            assignments.push(`${column} = $${params.length}`);
          }
          params.push(current.id);
          await client.query(`UPDATE public.profiles SET ${assignments.join(', ')}, updated_at = now() WHERE id = $${params.length}::uuid`, params);
        } finally { await client.end(); }
      }
    }
    console.log('Data administrator diperbarui.');
  } else if (input.action === 'inspect-delete' || input.action === 'delete') {
    const identifier = String(input.identifier || '').trim();
    const query = new URLSearchParams({ select: 'id,nip,full_name,email,role,is_active,must_change_password', limit: '1' });
    if (/^[0-9a-f-]{36}$/i.test(identifier)) query.set('id', `eq.${identifier}`);
    else if (identifier.includes('@')) query.set('email', `eq.${identifier.toLowerCase()}`);
    else query.set('nip', `eq.${identifier}`);
    const target = (await rows(`/rest/v1/profiles?${query}`))[0];
    if (!target || !['administrator', 'admin_hr'].includes(target.role)) fail('Akun admin tidak ditemukan.');
    if (target.role === 'administrator') fail('Akun dengan role administrator tidak dapat dihapus melalui menu ini. Jalankan opsi Rotate terlebih dahulu agar constraint singleton dan trigger dihormati.');
    console.log(`Target: ${target.id} | ${target.nip} | ${target.full_name} | ${target.email} | ${target.role} | aktif=${target.is_active}`);
    if (input.action === 'inspect-delete') process.exit(0);
    const deletedAuth = await request(`/auth/v1/admin/users/${target.id}`, { method: 'DELETE' });
    if (!deletedAuth.ok) fail(`Supabase Auth menolak penghapusan (HTTP ${deletedAuth.status}); profil belum dihapus.`);
    if (databaseUrl) {
      const client = new Pool({ connectionString: databaseUrl });
      try { await client.query('DELETE FROM public.profiles WHERE id = $1::uuid', [target.id]); }
      catch { fail('Auth telah dihapus, tetapi penghapusan profil lokal gagal karena relasi/kendala database. Periksa PostgreSQL lokal.'); }
      finally { await client.end(); }
    }
    console.log('Akun Auth dihapus; profil cloud dan (bila dikonfigurasi) lokal mengikuti cascade/cleanup database.');
  } else fail('Perintah tidak dikenal.');
} catch (error) {
  console.error(error?.message || 'Operasi gagal.');
  process.exitCode = 1;
}
