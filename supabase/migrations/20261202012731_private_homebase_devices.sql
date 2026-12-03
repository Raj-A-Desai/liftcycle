create table public.homebase_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users(id) on delete cascade
);
create table public.homebase_device_keys (
  key_hash text primary key check (key_hash ~ '^[a-f0-9]{64}$'),
  user_id uuid not null references public.homebase_owner(user_id) on delete cascade,
  expires_at timestamptz
);
create index homebase_device_keys_user_idx on public.homebase_device_keys(user_id);
alter table public.homebase_owner enable row level security;
alter table public.homebase_device_keys enable row level security;
revoke all on public.homebase_owner, public.homebase_device_keys from public, anon, authenticated;
grant select on public.homebase_owner to service_role;
grant select, insert, update, delete on public.homebase_device_keys to service_role;
-- Bind legacy sessions to the existing personal workspace. Empty or ambiguous installations stay unbound.
insert into public.homebase_owner (user_id)
select s.user_id from public.user_app_state s join auth.users u on u.id = s.user_id
where u.email_confirmed_at is not null and (select count(*) from public.user_app_state) = 1;
