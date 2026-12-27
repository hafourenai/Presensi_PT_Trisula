begin;

create table if not exists public.password_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  nip text not null,
  request_type text not null check (request_type in ('forgot', 'change')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reason text,
  requested_device_id text,
  requested_device_name text,
  request_ip text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists password_requests_one_pending_per_user_idx
  on public.password_requests (user_id) where status = 'pending';
create index if not exists password_requests_status_created_idx
  on public.password_requests (status, created_at desc);
create index if not exists password_requests_user_created_idx
  on public.password_requests (user_id, created_at desc);

alter table public.password_requests enable row level security;
revoke all on public.password_requests from public, anon, authenticated;
grant select on public.password_requests to authenticated;
grant select, insert, update, delete on public.password_requests to service_role;

create policy "Users can view own password requests"
  on public.password_requests
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Administrator can manage password requests"
  on public.password_requests
  for all
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = (select auth.uid())
        and profiles.role = 'administrator'
        and profiles.is_active
    )
  )
  with check (
    exists (
      select 1 from public.profiles
      where profiles.id = (select auth.uid())
        and profiles.role = 'administrator'
        and profiles.is_active
    )
  );

-- notifications.target_role is unconstrained TEXT in both existing schemas;
-- no constraint change is needed for target_role = 'administrator'.

create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists password_requests_updated on public.password_requests;
create trigger password_requests_updated before update on public.password_requests
for each row execute function private.touch_updated_at();

notify pgrst, 'reload schema';
commit;
