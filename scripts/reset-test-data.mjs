import { createClient } from '@supabase/supabase-js';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { environment } from './lib/supabase.mjs';

const { url, secretKey } = environment();
const projectRef = new URL(url).hostname.split('.')[0];
const db = createClient(url, secretKey, { auth: { autoRefreshToken: false, persistSession: false } });
const execute = process.argv.includes('--execute');
const expectedRef = process.argv.find((arg) => arg.startsWith('--project-ref='))?.slice('--project-ref='.length);
const pool = process.env.DATABASE_URL ? new pg.Pool({ connectionString: process.env.DATABASE_URL }) : null;

async function listAuthUsers() {
  const users = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`Gagal memeriksa akun Auth (HTTP ${error.status || '?'})`);
    users.push(...data.users);
    if (data.users.length < 1000) return users;
  }
}

async function listObjects(bucket, prefix = '') {
  const paths = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db.storage.from(bucket).list(prefix, { limit: 1000, offset });
    if (error) throw new Error(`Gagal memeriksa bucket ${bucket} (HTTP ${error.status || '?'})`);
    for (const entry of data) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id == null && entry.metadata == null) paths.push(...await listObjects(bucket, path));
      else paths.push(path);
    }
    if (data.length < 1000) return paths;
  }
}

async function main() {
  const [profilesResult, users, attendancePhotos, avatars] = await Promise.all([
    db.from('profiles').select('id,is_active', { count: 'exact' }).eq('role', 'administrator'),
    listAuthUsers(),
    listObjects('attendance-photos'),
    listObjects('avatars')
  ]);
  if (profilesResult.error) throw new Error(`Gagal memeriksa profil (${profilesResult.error.code || 'error'})`);
  const admins = profilesResult.data;
  if (profilesResult.count !== 1 || !admins[0].is_active || !users.some((user) => user.id === admins[0].id)) {
    throw new Error('Reset dibatalkan: harus ada tepat satu profil administrator aktif dengan akun Auth yang cocok.');
  }
  const keepId = admins[0].id;
  const removeUsers = users.filter((user) => user.id !== keepId);
  let localCounts = null;
  if (pool) {
    const { rows: localAdmins } = await pool.query("select id, is_active from public.profiles where role = 'administrator'");
    if (localAdmins.length !== 1 || !localAdmins[0].is_active || localAdmins[0].id !== keepId) {
      throw new Error('Reset dibatalkan: administrator PostgreSQL VPS tidak cocok dengan administrator Supabase.');
    }
    const { rows } = await pool.query(`
      select
        (select count(*) from public.profiles where role <> 'administrator')::int as employees,
        (select count(*) from public.attendances)::int as attendances,
        (select count(*) from public.audit_logs)::int as audit_logs,
        (select count(*) from public.departments)::int as departments
    `);
    localCounts = rows[0];
  }
  console.log(`Project: ${projectRef}`);
  console.log(`Administrator dipertahankan: 1`);
  console.log(`Akun Auth yang akan dihapus: ${removeUsers.length}`);
  console.log(`Foto presensi yang akan dihapus: ${attendancePhotos.length}`);
  console.log(`Avatar yang akan dihapus: ${avatars.length}`);
  console.log(localCounts ? `PostgreSQL VPS: ${localCounts.employees} akun lain, ${localCounts.attendances} presensi, ${localCounts.audit_logs} audit log, ${localCounts.departments} departemen` : 'PostgreSQL VPS: tidak terhubung');
  if (!execute) {
    console.log(`Pratinjau saja. Jalankan dari container VPS dengan --execute --project-ref=${projectRef}.`);
    console.log('Data tabel Supabase Cloud dibersihkan dengan skrip SQL terpisah.');
    return;
  }
  if (expectedRef !== projectRef) throw new Error('Reset dibatalkan: project-ref tidak cocok.');
  if (!pool) throw new Error('Reset dibatalkan: DATABASE_URL VPS tidak tersedia.');

  for (const [bucket, paths] of [['attendance-photos', attendancePhotos], ['avatars', avatars]]) {
    for (let index = 0; index < paths.length; index += 100) {
      const { error } = await db.storage.from(bucket).remove(paths.slice(index, index + 100));
      if (error) throw new Error(`Gagal menghapus objek dari ${bucket} (HTTP ${error.status || '?'})`);
    }
  }
  const localSql = await readFile(new URL('./reset-test-data-local.sql', import.meta.url), 'utf8');
  const connection = await pool.connect();
  try {
    await connection.query(localSql);
  } catch (error) {
    await connection.query('rollback');
    throw error;
  } finally {
    connection.release();
  }
  for (const user of removeUsers) {
    const { error } = await db.auth.admin.deleteUser(user.id, false);
    if (error) throw new Error(`Gagal menghapus akun Auth (HTTP ${error.status || '?'})`);
  }
  const remainingUsers = await listAuthUsers();
  if (remainingUsers.length !== 1 || remainingUsers[0].id !== keepId) {
    throw new Error('Verifikasi gagal: jumlah akun Auth bukan satu administrator.');
  }
  const { rows: verified } = await pool.query(`
    select
      (select count(*) from public.profiles)::int as profiles,
      (select count(*) from public.attendances)::int as attendances,
      (select count(*) from public.audit_logs)::int as audit_logs,
      (select count(*) from public.departments)::int as departments
  `);
  if (verified[0].profiles !== 1 || verified[0].attendances !== 0 || verified[0].audit_logs !== 0 || verified[0].departments !== 0
    || (await listObjects('attendance-photos')).length !== 0 || (await listObjects('avatars')).length !== 0) {
    throw new Error('Verifikasi gagal: masih ada data uji di PostgreSQL VPS atau Storage.');
  }
  console.log('PostgreSQL VPS, Auth, dan Storage bersih. Jalankan skrip SQL Cloud untuk membersihkan tabel Supabase lama.');
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(async () => { await pool?.end(); });
