begin;

do $$
begin
  if (select count(*) from public.profiles where role = 'administrator') <> 1
    or (select count(*) from public.profiles where role = 'administrator' and is_active) <> 1 then
    raise exception 'Reset dibatalkan: harus ada tepat satu administrator aktif';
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
