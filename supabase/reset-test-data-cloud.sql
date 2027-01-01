-- Jalankan sekali di Supabase SQL Editor setelah reset-test-data.mjs berhasil.
-- Menyisakan satu profil administrator dan pengaturan kantor.
begin;

do $$
declare
  auth_count int;
  admin_count int;
  active_admin_count int;
  linked_admin_count int;
begin
  select count(*) into auth_count from auth.users;
  select count(*) into admin_count from public.profiles where role = 'administrator';
  select count(*) into active_admin_count from public.profiles where role = 'administrator' and is_active;
  select count(*) into linked_admin_count
  from auth.users u join public.profiles p on p.id = u.id
  where p.role = 'administrator' and p.is_active;
  if auth_count <> 1 or admin_count <> 1 or active_admin_count <> 1 or linked_admin_count <> 1 then
    raise exception 'Reset dibatalkan (Auth: %, profil admin: %, admin aktif: %, admin terkait Auth: %). Jalankan npm run db:reset:test -- --execute dari VPS sebelum SQL ini.',
      auth_count, admin_count, active_admin_count, linked_admin_count;
  end if;
end
$$;

truncate table public.attendances, public.user_devices, public.notifications,
  public.password_requests, public.audit_logs, public.holidays restart identity;
delete from public.profiles where role <> 'administrator';
update public.profiles
set department_id = null, photo_path = null,
    work_location_name = null, work_lat = null, work_lng = null, work_radius_m = null
where role = 'administrator';
delete from public.departments;

commit;

select
  (select count(*) from auth.users) as auth_users,
  (select count(*) from public.profiles) as profiles,
  (select count(*) from public.attendances) as attendances,
  (select count(*) from public.audit_logs) as audit_logs,
  (select count(*) from public.departments) as departments,
  (select count(*) from public.settings) as settings;
