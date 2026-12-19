-- FastCC QR IPQC Sprint 1 (TASK-06A): Additive IPQC Moulding Inspection Schema, Indexes & Owner Approval RLS
-- Note: Numbered 010 because 009_security_hardening.sql already exists in supabase/migrations/.

-- 1. Additive nullable columns on public.inspection_logs
alter table public.inspection_logs
  add column if not exists report_no text,
  add column if not exists batch_lot_no text,
  add column if not exists disposition text,
  add column if not exists ipqc_payload jsonb,
  add column if not exists approved_by_name text,
  add column if not exists approved_signature_data text,
  add column if not exists approved_at timestamptz;

alter table public.inspection_logs
  drop constraint if exists inspection_logs_disposition_check;

alter table public.inspection_logs
  add constraint inspection_logs_disposition_check
  check (disposition in ('accepted', 'hold', 'rejected'));

-- 2. Indexes for fast Batch/Lot and chronological filtering
create index if not exists idx_inspection_logs_qr_batch_lot
  on public.inspection_logs (qr_code_id, batch_lot_no);

create index if not exists idx_inspection_logs_qr_code_id
  on public.inspection_logs (qr_code_id, created_at desc);

-- 3. Owner-only UPDATE RLS policy on public.inspection_logs for 2nd-tier QA approval
drop policy if exists "Owner update inspection_logs" on public.inspection_logs;
create policy "Owner update inspection_logs"
  on public.inspection_logs
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.qr_codes q
      where q.id = qr_code_id
        and q.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.qr_codes q
      where q.id = qr_code_id
        and q.user_id = auth.uid()
    )
  );
