-- Jalankan sekali di Supabase SQL Editor setelah reset-test-data.mjs berhasil.
-- Menyisakan satu profil administrator dan pengaturan kantor.
begin;

do $$
begin
  if (select count(*) from public.profiles where role = 'administrator') <> 1
    or (select count(*) from public.profiles where role = 'administrator' and is_active) <> 1
    or (select count(*) from auth.users) <> 1
    or not exists (
      select 1 from auth.users u join public.profiles p on p.id = u.id
      where p.role = 'administrator' and p.is_active
    ) then
    raise exception 'Reset dibatalkan: Auth dan profil harus menyisakan satu administrator aktif';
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
