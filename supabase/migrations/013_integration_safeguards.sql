-- Integration Safeguards (Requires 010, 011)
-- Account deletion write-fencing on workspace_settings (prevents concurrent uploads/inserts during deletion).
begin;

alter table public.workspace_settings
  add column if not exists deletion_started_at timestamptz;

create or replace function public.check_worker_log() returns trigger language plpgsql
set search_path = '' as $$
declare
  owner uuid;
  locked boolean := false;
  version integer;
  deleting_at timestamptz;
begin
  select user_id into strict owner from public.qr_codes where id = new.qr_code_id for share;
  if owner is not null then
    select require_staff_pin, pin_version, deletion_started_at
      into strict locked, version, deleting_at
      from public.workspace_settings where owner_id = owner for share;
    if deleting_at is not null then
      raise exception 'Workspace deletion in progress';
    end if;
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

create or replace function public.prevent_qr_write_during_deletion() returns trigger language plpgsql
set search_path = '' as $$
declare
  deleting_at timestamptz;
begin
  if new.user_id is not null then
    select deletion_started_at into deleting_at
      from public.workspace_settings where owner_id = new.user_id for share;
    if deleting_at is not null then
      raise exception 'Workspace deletion in progress';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists prevent_qr_write_during_deletion on public.qr_codes;
create trigger prevent_qr_write_during_deletion
  before insert or update on public.qr_codes
  for each row execute function public.prevent_qr_write_during_deletion();

commit;
