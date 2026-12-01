create extension if not exists pg_cron;
create extension if not exists pg_net;

create table public.workout_push_config (
  id boolean primary key default true check (id),
  cron_token uuid not null default gen_random_uuid(),
  vapid jsonb
);
insert into public.workout_push_config default values;

create table public.workout_push_devices (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  subscription jsonb not null,
  remind_at time not null,
  timezone text not null,
  last_sent date
);
alter table public.workout_push_config enable row level security;
alter table public.workout_push_devices enable row level security;
revoke all on public.workout_push_config, public.workout_push_devices from public, anon, authenticated;
grant select, update on public.workout_push_config to service_role;
grant select, insert, update, delete on public.workout_push_devices to service_role;

select cron.schedule('homebase-workout-push', '*/10 * * * *', $job$
  select net.http_post(
    url := 'https://xzeshoksqfmxehrwijqo.supabase.co/functions/v1/workout-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-workout-job', c.cron_token),
    body := jsonb_build_object('action', 'dispatch', 'endpoint', d.endpoint, 'date', local_time::date))
  from public.workout_push_devices d cross join public.workout_push_config c
  cross join lateral (select now() at time zone d.timezone as local_time) t
  where local_time >= local_time::date + d.remind_at
    and local_time < local_time::date + d.remind_at + interval '20 minutes'
    and d.last_sent is distinct from local_time::date
$job$);
