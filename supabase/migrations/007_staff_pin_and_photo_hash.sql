-- FastCC QR Phase A: Zero-Friction 4-Digit Staff PIN, Brute-Force Protection & Photo Hash

-- 1. Workspace-level Staff PIN settings (opt-in, defaults to false for guest/legacy compatibility)
create table if not exists public.workspace_settings (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  require_staff_pin boolean not null default false,
  pin_version integer not null default 1,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_workspace_settings_updated_at on public.workspace_settings;
create trigger trg_workspace_settings_updated_at
  before update on public.workspace_settings
  for each row
  execute function public.set_updated_at();

alter table public.workspace_settings enable row level security;

drop policy if exists "Owners select own workspace_settings" on public.workspace_settings;
create policy "Owners select own workspace_settings"
  on public.workspace_settings
  for select
  to authenticated
  using (auth.uid() = owner_id);

drop policy if exists "Owners insert own workspace_settings" on public.workspace_settings;
create policy "Owners insert own workspace_settings"
  on public.workspace_settings
  for insert
  to authenticated
  with check (auth.uid() = owner_id);

drop policy if exists "Owners update own workspace_settings" on public.workspace_settings;
create policy "Owners update own workspace_settings"
  on public.workspace_settings
  for update
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- 2. Staff PINs table (salted scrypt hashes only; zero anon policies)
create table if not exists public.staff_pins (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  staff_name text not null,
  pin_hash text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_staff_pins_owner_name
  on public.staff_pins (owner_id, lower(staff_name));

create index if not exists idx_staff_pins_owner_active
  on public.staff_pins (owner_id, is_active);

alter table public.staff_pins enable row level security;

drop policy if exists "Owners select own staff_pins" on public.staff_pins;
create policy "Owners select own staff_pins"
  on public.staff_pins
  for select
  to authenticated
  using (auth.uid() = owner_id);

drop policy if exists "Owners insert own staff_pins" on public.staff_pins;
create policy "Owners insert own staff_pins"
  on public.staff_pins
  for insert
  to authenticated
  with check (auth.uid() = owner_id);

drop policy if exists "Owners update own staff_pins" on public.staff_pins;
create policy "Owners update own staff_pins"
  on public.staff_pins
  for update
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "Owners delete own staff_pins" on public.staff_pins;
create policy "Owners delete own staff_pins"
  on public.staff_pins
  for delete
  to authenticated
  using (auth.uid() = owner_id);

-- 3. Server-only brute-force rate-limit table (no client RLS policies)
create table if not exists public.pin_verification_attempts (
  attempt_key text primary key,
  failed_count integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.pin_verification_attempts enable row level security;

-- 4. Duplicate photo hash & verified staff tracking on inspection_logs + last_scanned_by on qr_codes
alter table public.qr_codes
  add column if not exists last_scanned_by text;

alter table public.inspection_logs
  add column if not exists photo_hash text,
  add column if not exists is_duplicate_photo boolean not null default false,
  add column if not exists verified_staff_id uuid references public.staff_pins(id) on delete set null;

create index if not exists idx_inspection_logs_qr_photo_hash
  on public.inspection_logs (qr_code_id, photo_hash)
  where photo_hash is not null;

create index if not exists idx_inspection_logs_photo_hash
  on public.inspection_logs (photo_hash)
  where photo_hash is not null;

-- 5. Tighten inspection_logs INSERT RLS so PIN-locked QRs cannot be bypassed via direct REST calls,
-- while preserving zero-friction public inserts for guest & unlocked owner QRs.
drop policy if exists "Public insert inspection_logs for frontline workers" on public.inspection_logs;
create policy "Public insert inspection_logs when PIN not required"
  on public.inspection_logs
  for insert
  to anon, authenticated
  with check (
    exists (
      select 1
      from public.qr_codes q
      where q.id = qr_code_id
        and (
          q.user_id is null
          or coalesce(
            (
              select ws.require_staff_pin
              from public.workspace_settings ws
              where ws.owner_id = q.user_id
            ),
            false
          ) = false
        )
    )
  );

-- 6. Safe SECURITY DEFINER helper to read only PIN requirement metadata for /q/[id]
create or replace function public.get_qr_pin_requirement(p_owner_id uuid)
returns table (
  require_staff_pin boolean,
  pin_version integer
)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(ws.require_staff_pin, false) as require_staff_pin,
    coalesce(ws.pin_version, 1) as pin_version
  from (select p_owner_id as owner_id) q
  left join public.workspace_settings ws on ws.owner_id = q.owner_id;
$$;

grant execute on function public.get_qr_pin_requirement(uuid) to anon, authenticated;
