-- FastCC QR Phase C (TASK-05): Agent-Ready Post-Audit Ops
-- Tables: workspace_api_keys, webhook_endpoints, webhook_deliveries, api_rate_limits
-- RPCs: claim_webhook_deliveries, record_webhook_delivery_result, prepare_webhook_delivery_replay, check_workspace_api_rate_limit
-- Trigger: trg_inspection_logs_z_enqueue_webhooks

-- 1. workspace_api_keys (prefix + SHA-256 hash only; plaintext never stored)
create table if not exists public.workspace_api_keys (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  key_prefix text not null check (char_length(key_prefix) between 12 and 32),
  key_hash text not null unique check (key_hash ~ '^[a-f0-9]{64}$'),
  scopes text[] not null default array['read']::text[]
    check (scopes <@ array['read', 'write']::text[] and cardinality(scopes) >= 1),
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_workspace_api_keys_owner
  on public.workspace_api_keys (owner_id, created_at desc);

create index if not exists idx_workspace_api_keys_prefix_active
  on public.workspace_api_keys (key_prefix)
  where revoked_at is null;

drop trigger if exists trg_workspace_api_keys_updated_at on public.workspace_api_keys;
create trigger trg_workspace_api_keys_updated_at
  before update on public.workspace_api_keys
  for each row
  execute function public.set_updated_at();

alter table public.workspace_api_keys enable row level security;

drop policy if exists "Owners select own workspace_api_keys" on public.workspace_api_keys;
create policy "Owners select own workspace_api_keys"
  on public.workspace_api_keys
  for select
  to authenticated
  using (auth.uid() = owner_id);

drop policy if exists "Owners insert own workspace_api_keys" on public.workspace_api_keys;
create policy "Owners insert own workspace_api_keys"
  on public.workspace_api_keys
  for insert
  to authenticated
  with check (
    auth.uid() = owner_id
    and public.get_effective_user_plan(auth.uid()) in ('pro', 'business')
  );

drop policy if exists "Owners update own workspace_api_keys" on public.workspace_api_keys;
create policy "Owners update own workspace_api_keys"
  on public.workspace_api_keys
  for update
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "Owners delete own workspace_api_keys" on public.workspace_api_keys;
create policy "Owners delete own workspace_api_keys"
  on public.workspace_api_keys
  for delete
  to authenticated
  using (auth.uid() = owner_id);

-- 2. webhook_endpoints (AES-256-GCM encrypted signing_secret + circuit breaker state)
create table if not exists public.webhook_endpoints (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'Ops Webhook' check (char_length(trim(name)) between 1 and 80),
  url text not null check (char_length(url) between 8 and 2048),
  signing_secret text not null,
  secret_last4 text not null check (char_length(secret_last4) = 4),
  subscribed_events text[] not null
    default array['inspection.logged', 'inspection.failed', 'duplicate_photo.flagged']::text[]
    check (
      subscribed_events <@ array['inspection.logged', 'inspection.failed', 'duplicate_photo.flagged']::text[]
      and cardinality(subscribed_events) >= 1
    ),
  enabled boolean not null default true,
  consecutive_failures integer not null default 0 check (consecutive_failures >= 0),
  circuit_open_until timestamptz,
  last_delivery_at timestamptz,
  last_status_code integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_webhook_endpoints_owner_active
  on public.webhook_endpoints (owner_id, enabled)
  where enabled = true;

drop trigger if exists trg_webhook_endpoints_updated_at on public.webhook_endpoints;
create trigger trg_webhook_endpoints_updated_at
  before update on public.webhook_endpoints
  for each row
  execute function public.set_updated_at();

alter table public.webhook_endpoints enable row level security;

drop policy if exists "Owners select own webhook_endpoints" on public.webhook_endpoints;
create policy "Owners select own webhook_endpoints"
  on public.webhook_endpoints
  for select
  to authenticated
  using (auth.uid() = owner_id);

drop policy if exists "Owners insert own webhook_endpoints" on public.webhook_endpoints;
create policy "Owners insert own webhook_endpoints"
  on public.webhook_endpoints
  for insert
  to authenticated
  with check (
    auth.uid() = owner_id
    and public.get_effective_user_plan(auth.uid()) in ('pro', 'business')
  );

drop policy if exists "Owners update own webhook_endpoints" on public.webhook_endpoints;
create policy "Owners update own webhook_endpoints"
  on public.webhook_endpoints
  for update
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "Owners delete own webhook_endpoints" on public.webhook_endpoints;
create policy "Owners delete own webhook_endpoints"
  on public.webhook_endpoints
  for delete
  to authenticated
  using (auth.uid() = owner_id);

-- 3. webhook_deliveries (Transactional Outbox + Delivery Audit Trail + Dead-Letter Queue)
create table if not exists public.webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  endpoint_id uuid not null references public.webhook_endpoints(id) on delete cascade,
  event_id uuid not null,
  event_type text not null check (
    event_type in ('inspection.logged', 'inspection.failed', 'duplicate_photo.flagged', 'webhook.test')
  ),
  inspection_log_id uuid references public.inspection_logs(id) on delete set null,
  qr_code_id uuid references public.qr_codes(id) on delete set null,
  idempotency_key text not null,
  payload jsonb not null,
  status text not null default 'pending' check (
    status in ('pending', 'delivering', 'delivered', 'retrying', 'dead_letter')
  ),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  max_attempts integer not null default 6 check (max_attempts >= 1),
  next_retry_at timestamptz default now(),
  claimed_at timestamptz,
  delivered_at timestamptz,
  response_status integer,
  latency_ms integer,
  last_error text,
  response_body_snippet text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint webhook_deliveries_endpoint_idempotency_unique unique (endpoint_id, idempotency_key)
);

create index if not exists idx_webhook_deliveries_claimable
  on public.webhook_deliveries (next_retry_at asc, created_at asc)
  where status in ('pending', 'retrying');

create index if not exists idx_webhook_deliveries_stale_delivering
  on public.webhook_deliveries (claimed_at asc)
  where status = 'delivering';

create index if not exists idx_webhook_deliveries_owner_created
  on public.webhook_deliveries (owner_id, created_at desc);

create index if not exists idx_webhook_deliveries_endpoint_created
  on public.webhook_deliveries (endpoint_id, created_at desc);

drop trigger if exists trg_webhook_deliveries_updated_at on public.webhook_deliveries;
create trigger trg_webhook_deliveries_updated_at
  before update on public.webhook_deliveries
  for each row
  execute function public.set_updated_at();

alter table public.webhook_deliveries enable row level security;

drop policy if exists "Owners select own webhook_deliveries" on public.webhook_deliveries;
create policy "Owners select own webhook_deliveries"
  on public.webhook_deliveries
  for select
  to authenticated
  using (auth.uid() = owner_id);

-- 4. Multi-instance fixed-window rate-limit counter for /api/v1/* and /api/mcp
create table if not exists public.api_rate_limits (
  bucket_key text primary key,
  request_count integer not null default 0,
  window_start timestamptz not null default now()
);

alter table public.api_rate_limits enable row level security;

-- 5. Atomic Transactional Outbox Trigger on inspection_logs INSERT
-- Fires AFTER sync_qr_equipment_status (alphabetical trigger ordering via _z_ prefix).
create or replace function public.enqueue_inspection_webhook_events()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_qr record;
  v_plan text;
  v_events text[] := array['inspection.logged']::text[];
  v_evt text;
  v_event_id uuid;
  v_idempotency_key text;
  v_clean_steps jsonb;
  v_has_signature boolean := false;
  v_folder text;
  v_payload jsonb;
begin
  select id, user_id, short_code, title, category, config_json
  into v_qr
  from public.qr_codes
  where id = new.qr_code_id;

  if not found or v_qr.user_id is null then
    return new;
  end if;

  v_plan := public.get_effective_user_plan(v_qr.user_id);
  if v_plan not in ('pro', 'business') then
    return new;
  end if;

  if new.equipment_status in ('faulty', 'maintenance') or new.status in ('fail', 'issue') then
    v_events := array_append(v_events, 'inspection.failed');
  end if;

  if coalesce(new.is_duplicate_photo, false) = true then
    v_events := array_append(v_events, 'duplicate_photo.flagged');
  end if;

  if jsonb_typeof(new.step_results) = 'object' then
    v_has_signature := (new.step_results ? '_signature_data_url')
      and coalesce(new.step_results->>'_signature_data_url', '') <> '';
    v_clean_steps := new.step_results - '_signature_data_url';
  else
    v_clean_steps := coalesce(new.step_results, '[]'::jsonb);
  end if;

  if jsonb_typeof(v_qr.config_json) = 'object' then
    v_folder := nullif(trim(coalesce(v_qr.config_json->>'folder', '')), '');
  end if;

  foreach v_evt in array v_events loop
    v_event_id := gen_random_uuid();
    v_idempotency_key := format('insp:%s:%s', new.id, v_evt);

    v_payload := jsonb_build_object(
      'id', v_event_id,
      'type', v_evt,
      'created_at', new.created_at,
      'idempotency_key', v_idempotency_key,
      'workspace_id', v_qr.user_id,
      'data', jsonb_build_object(
        'inspection_id', new.id,
        'qr_code_id', v_qr.id,
        'short_code', v_qr.short_code,
        'asset_title', v_qr.title,
        'asset_category', v_qr.category,
        'folder', coalesce(v_folder, 'Unassigned'),
        'inspector_name', new.inspector_name,
        'verified_staff_id', new.verified_staff_id,
        'status', new.status,
        'equipment_status', new.equipment_status,
        'notes', new.notes,
        'photo_url', new.photo_url,
        'photo_hash', new.photo_hash,
        'is_duplicate_photo', new.is_duplicate_photo,
        'has_signature', v_has_signature,
        'step_results', v_clean_steps,
        'submitted_at', new.created_at,
        'asset_url', 'https://qrfast.cc/q/' || v_qr.short_code,
        'studio_url', 'https://qrfast.cc/studio/' || v_qr.short_code
      )
    );

    insert into public.webhook_deliveries (
      owner_id,
      endpoint_id,
      event_id,
      event_type,
      inspection_log_id,
      qr_code_id,
      idempotency_key,
      payload,
      status,
      next_retry_at,
      last_error
    )
    select
      v_qr.user_id,
      ep.id,
      v_event_id,
      v_evt,
      new.id,
      v_qr.id,
      v_idempotency_key,
      v_payload,
      case
        when ep.circuit_open_until is not null and ep.circuit_open_until > now()
          then 'dead_letter'
        else 'pending'
      end,
      case
        when ep.circuit_open_until is not null and ep.circuit_open_until > now()
          then null
        else now()
      end,
      case
        when ep.circuit_open_until is not null and ep.circuit_open_until > now()
          then 'Circuit breaker open; deferred to dead-letter queue for manual replay'
        else null
      end
    from public.webhook_endpoints ep
    where ep.owner_id = v_qr.user_id
      and ep.enabled = true
      and v_evt = any(ep.subscribed_events)
    on conflict (endpoint_id, idempotency_key) do nothing;
  end loop;

  return new;
end;
$$;

drop trigger if exists trg_inspection_logs_z_enqueue_webhooks on public.inspection_logs;
create trigger trg_inspection_logs_z_enqueue_webhooks
  after insert on public.inspection_logs
  for each row
  execute function public.enqueue_inspection_webhook_events();

-- 6. Deadlock-free Claim RPC using FOR UPDATE OF d SKIP LOCKED + 60s stale lease recovery
create or replace function public.claim_webhook_deliveries(
  p_limit integer default 10,
  p_owner_id uuid default null
)
returns setof public.webhook_deliveries
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 10), 1), 100);
begin
  return query
  with candidates as (
    select d.id
    from public.webhook_deliveries d
    inner join public.webhook_endpoints ep on ep.id = d.endpoint_id
    where (p_owner_id is null or d.owner_id = p_owner_id)
      and ep.enabled = true
      and (ep.circuit_open_until is null or ep.circuit_open_until <= now())
      and (
        (d.status in ('pending', 'retrying') and d.next_retry_at <= now())
        or (d.status = 'delivering' and d.claimed_at < now() - interval '60 seconds')
      )
    order by d.next_retry_at asc nulls last, d.created_at asc
    limit v_limit
    for update of d skip locked
  ),
  claimed as (
    update public.webhook_deliveries d
    set
      status = 'delivering',
      claimed_at = now(),
      updated_at = now()
    from candidates c
    where d.id = c.id
    returning d.*
  )
  select * from claimed;
end;
$$;

revoke all on function public.claim_webhook_deliveries(integer, uuid) from public, anon, authenticated;
grant execute on function public.claim_webhook_deliveries(integer, uuid) to service_role;

-- 7. Atomic Delivery Result + Exponential Backoff + 5-Failure Circuit Breaker RPC
create or replace function public.record_webhook_delivery_result(
  p_delivery_id uuid,
  p_success boolean,
  p_response_status integer default null,
  p_latency_ms integer default null,
  p_last_error text default null,
  p_response_snippet text default null
)
returns public.webhook_deliveries
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.webhook_deliveries;
  v_next_attempt integer;
  v_backoff_seconds integer[];
  v_delay_seconds integer;
  v_new_status text;
  v_next_retry timestamptz;
begin
  select * into v_row
  from public.webhook_deliveries
  where id = p_delivery_id
  for update;

  if not found then
    raise exception 'Webhook delivery % not found', p_delivery_id;
  end if;

  v_next_attempt := v_row.attempt_count + 1;

  if p_success then
    update public.webhook_deliveries
    set
      status = 'delivered',
      attempt_count = v_next_attempt,
      delivered_at = now(),
      next_retry_at = null,
      claimed_at = null,
      response_status = p_response_status,
      latency_ms = p_latency_ms,
      last_error = null,
      response_body_snippet = left(p_response_snippet, 512),
      updated_at = now()
    where id = p_delivery_id
    returning * into v_row;

    update public.webhook_endpoints
    set
      consecutive_failures = 0,
      circuit_open_until = null,
      last_delivery_at = now(),
      last_status_code = p_response_status,
      updated_at = now()
    where id = v_row.endpoint_id;

    return v_row;
  end if;

  v_backoff_seconds := array[10, 60, 300, 1800, 7200];

  if v_next_attempt >= v_row.max_attempts then
    v_new_status := 'dead_letter';
    v_next_retry := null;
  else
    v_new_status := 'retrying';
    v_delay_seconds := v_backoff_seconds[least(v_next_attempt, array_length(v_backoff_seconds, 1))];
    v_next_retry := now() + make_interval(secs => (v_delay_seconds * (0.9 + random() * 0.2)));
  end if;

  update public.webhook_deliveries
  set
    status = v_new_status,
    attempt_count = v_next_attempt,
    next_retry_at = v_next_retry,
    claimed_at = null,
    response_status = p_response_status,
    latency_ms = p_latency_ms,
    last_error = left(coalesce(p_last_error, 'Webhook delivery failed'), 512),
    response_body_snippet = left(p_response_snippet, 512),
    updated_at = now()
  where id = p_delivery_id
  returning * into v_row;

  update public.webhook_endpoints
  set
    consecutive_failures = consecutive_failures + 1,
    circuit_open_until = case
      when consecutive_failures + 1 >= 5 then now() + interval '15 minutes'
      else circuit_open_until
    end,
    last_delivery_at = now(),
    last_status_code = p_response_status,
    updated_at = now()
  where id = v_row.endpoint_id;

  return v_row;
end;
$$;

revoke all on function public.record_webhook_delivery_result(uuid, boolean, integer, integer, text, text) from public, anon, authenticated;
grant execute on function public.record_webhook_delivery_result(uuid, boolean, integer, integer, text, text) to service_role;

-- 8. Atomic 1-Click DLQ Replay Prep RPC
create or replace function public.prepare_webhook_delivery_replay(
  p_delivery_id uuid,
  p_owner_id uuid
)
returns public.webhook_deliveries
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.webhook_deliveries;
begin
  select * into v_row
  from public.webhook_deliveries
  where id = p_delivery_id
    and owner_id = p_owner_id
  for update;

  if not found then
    return null;
  end if;

  update public.webhook_endpoints
  set
    enabled = true,
    consecutive_failures = 0,
    circuit_open_until = null,
    updated_at = now()
  where id = v_row.endpoint_id;

  update public.webhook_deliveries
  set
    status = 'pending',
    max_attempts = greatest(v_row.max_attempts, v_row.attempt_count + 6),
    next_retry_at = now(),
    claimed_at = null,
    last_error = null,
    updated_at = now()
  where id = p_delivery_id
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.prepare_webhook_delivery_replay(uuid, uuid) from public, anon, authenticated;
grant execute on function public.prepare_webhook_delivery_replay(uuid, uuid) to service_role;

-- 9. Atomic Multi-Instance Rate-Limiter RPC (1-minute fixed window)
create or replace function public.check_workspace_api_rate_limit(
  p_owner_id uuid,
  p_limit integer,
  p_window_seconds integer default 60
)
returns table (
  allowed boolean,
  remaining integer,
  reset_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bucket_key text;
  v_window_start timestamptz;
  v_window_end timestamptz;
  v_count integer;
begin
  v_window_start := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_window_end := v_window_start + make_interval(secs => p_window_seconds);
  v_bucket_key := format('api:%s:%s', p_owner_id, floor(extract(epoch from v_window_start))::bigint);

  insert into public.api_rate_limits (bucket_key, request_count, window_start)
  values (v_bucket_key, 1, v_window_start)
  on conflict (bucket_key) do update
    set request_count = public.api_rate_limits.request_count + 1
  returning request_count into v_count;

  if random() < 0.01 then
    delete from public.api_rate_limits
    where window_start < now() - interval '10 minutes';
  end if;

  allowed := v_count <= p_limit;
  remaining := greatest(0, p_limit - v_count);
  reset_at := v_window_end;
  return next;
end;
$$;

revoke all on function public.check_workspace_api_rate_limit(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.check_workspace_api_rate_limit(uuid, integer, integer) to service_role;
