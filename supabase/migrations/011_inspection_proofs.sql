-- REVIEW ONLY. Requires 001–009, isolated from pending IPQC 010.
-- Reconcile missing policies and inventory legacy objects BEFORE enabling traffic.
begin;

drop policy if exists "Public read access on qr_codes" on public.qr_codes;
create policy "Read guest or own QR" on public.qr_codes
  for select to authenticated, anon using (user_id is null or user_id = auth.uid());
drop policy if exists "Public read access on sop_steps" on public.sop_steps;
create policy "Read guest or own steps" on public.sop_steps
  for select to authenticated, anon using (exists (
    select 1 from public.qr_codes q where q.id = qr_code_id
      and (q.user_id is null or q.user_id = auth.uid())
  ));
drop policy if exists "Public insert inspection_logs when PIN not required" on public.inspection_logs;
drop policy if exists "Public insert inspection_logs for frontline workers" on public.inspection_logs;
revoke insert on public.inspection_logs from public, anon, authenticated;
revoke execute on function public.get_qr_pin_requirement(uuid) from public, anon, authenticated;

-- Existing settings must be reviewed, never infer no-PIN on a failed lookup.
create function public.initialize_worker_policy() returns trigger language plpgsql
security definer set search_path = '' as $$
begin
  insert into public.workspace_settings(owner_id) values (new.id)
    on conflict (owner_id) do nothing;
  return new;
end;
$$;
create trigger initialize_worker_policy after insert on auth.users
  for each row execute function public.initialize_worker_policy();

create function public.invalidate_staff_sessions() returns trigger language plpgsql
security definer set search_path = '' as $$
begin
  update public.workspace_settings set pin_version = pin_version + 1 where owner_id = old.owner_id;
  return new;
end;
$$;
create trigger invalidate_staff_sessions after update of pin_hash, is_active on public.staff_pins
  for each row execute function public.invalidate_staff_sessions();

-- Do not turn an owned QR into a guest QR when an account is removed.
-- Keep each legacy storage prefix associated with the original QR.
create function public.preserve_inspection_scope() returns trigger language plpgsql
set search_path = '' as $$
begin
  if old.user_id is distinct from new.user_id or old.short_code is distinct from new.short_code then
    raise exception 'Remove QR before deleting account or changing scope';
  end if;
  return new;
end;
$$;
create trigger preserve_inspection_scope before update of user_id, short_code on public.qr_codes
  for each row execute function public.preserve_inspection_scope();

drop policy if exists "Public insert inspection-photos" on storage.objects;
drop policy if exists "Public select inspection-photos" on storage.objects;
update storage.buckets set public = false where id = 'inspection-photos';
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('inspection-proofs-v2', 'inspection-proofs-v2', false, 4194304,
  array['image/jpeg','image/png','image/webp']);

alter table public.inspection_logs drop constraint if exists inspection_logs_photo_url_https_check;
alter table public.inspection_logs add constraint inspection_photo_ref
  check (photo_url is null or photo_url = '/api/inspection-photo/' || id::text
    or photo_url ~* '^https://');
alter table public.inspection_logs add column verified_pin_version integer;

create function public.check_worker_log() returns trigger language plpgsql
set search_path = '' as $$
declare
  owner uuid;
  locked boolean := false;
  version integer;
begin
  select user_id into strict owner from public.qr_codes where id = new.qr_code_id for share;
  if owner is not null then
    select require_staff_pin, pin_version into strict locked, version
      from public.workspace_settings where owner_id = owner for share;
  end if;
  if locked then
    perform 1 from public.staff_pins where owner_id = owner and id = new.verified_staff_id
      and is_active and staff_name = new.inspector_name for share;
    if not found or version is distinct from new.verified_pin_version then
      raise exception 'Worker authorization changed';
    end if;
  elsif new.verified_staff_id is not null then
    raise exception 'Worker authorization changed';
  end if;

  new.is_duplicate_photo := false;
  if new.photo_url is not null or new.photo_hash is not null then
    if new.photo_url is distinct from '/api/inspection-photo/' || new.id::text
       or new.photo_hash is null or new.photo_hash !~ '^[0-9a-f]{64}$' then
      raise exception 'Invalid proof reference';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(coalesce(owner,new.qr_code_id)::text || new.photo_hash,0));
    select exists (
      select 1 from public.inspection_logs l join public.qr_codes q on q.id = l.qr_code_id
      where l.photo_hash = new.photo_hash and l.photo_url = '/api/inspection-photo/' || l.id::text
        and (q.user_id = owner or (owner is null and q.id = new.qr_code_id))
    ) into new.is_duplicate_photo;
  end if;
  return new;
end;
$$;
create trigger check_worker_log before insert on public.inspection_logs
  for each row execute function public.check_worker_log();

-- Suppress proof details in new event payloads without rewriting prior deliveries.
create function public.redact_webhook_proof() returns trigger language plpgsql
set search_path = '' as $$
begin
  new.payload := new.payload #- '{data,photo_url}' #- '{data,photo_hash}';
  return new;
end;
$$;
create trigger redact_webhook_proof before insert on public.webhook_deliveries
  for each row execute function public.redact_webhook_proof();

commit;
