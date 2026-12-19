-- FastCC QR — Pre-Cutover Backfill for Missing workspace_settings Rows
-- Run this BEFORE applying supabase/migrations/011_inspection_proofs.sql.
-- Safe & idempotent: initializes existing QR owners who have no workspace_settings row
-- with require_staff_pin = false (matching their pre-011 no-PIN behavior) while leaving
-- any owner who already configured workspace_settings untouched.

insert into public.workspace_settings (owner_id, require_staff_pin, pin_version)
select distinct q.user_id, false, 1
from public.qr_codes q
where q.user_id is not null
on conflict (owner_id) do nothing;
