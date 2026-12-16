-- FastCC QR Phase 1 Security Hardening Migration

-- 1. Revoke public/authenticated/anon execute on apply_verified_razorpay_plan
--    Plan upgrades must only happen server-side via service_role after Razorpay verification.
revoke execute on function public.apply_verified_razorpay_plan(text, text, text, timestamptz) from public, authenticated, anon;

-- 2. Prevent cross-tenant plan enumeration in get_effective_user_plan
--    Keep execute granted to authenticated because qr_codes/agent-ops RLS calls get_effective_user_plan(auth.uid()),
--    and service_role (where auth.uid() is null) calls it for any owner_id.
create or replace function public.get_effective_user_plan(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when auth.uid() is not null and p_user_id is distinct from auth.uid() then 'free'
    else coalesce(
      (
        select case
          when plan in ('pro', 'business')
            and (plan_expires_at is null or plan_expires_at > now())
          then plan
          else 'free'
        end
        from public.user_plans
        where user_id = p_user_id
      ),
      'free'
    )
  end;
$$;

-- 3. Immutable billing_payments table to prevent Razorpay payment/order replay
--    RLS enabled with zero client policies (service_role only).
create table if not exists public.billing_payments (
  razorpay_payment_id text primary key,
  razorpay_order_id text unique not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  plan text not null,
  amount_paise integer not null,
  created_at timestamptz not null default now()
);

alter table public.billing_payments enable row level security;

-- 4. Restrict inspection-photos bucket to safe image MIME types and 5 MiB max size
update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'],
    file_size_limit = 5242880
where id = 'inspection-photos';

-- 5. Enforce https:// scheme on inspection_logs.photo_url at DB level
alter table public.inspection_logs
  drop constraint if exists inspection_logs_photo_url_https_check;

alter table public.inspection_logs
  add constraint inspection_logs_photo_url_https_check
  check (photo_url is null or photo_url ~* '^https://');

-- 6. Tighten sop_steps SELECT RLS so anon cannot read steps for PIN-locked QRs
drop policy if exists "Public read access on sop_steps" on public.sop_steps;
create policy "Public read access on sop_steps"
  on public.sop_steps
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.qr_codes q
      where q.id = sop_steps.qr_code_id
        and (
          q.user_id is null
          or q.user_id = auth.uid()
          or coalesce(
            (select r.require_staff_pin from public.get_qr_pin_requirement(q.user_id) r limit 1),
            false
          ) = false
        )
    )
  );
