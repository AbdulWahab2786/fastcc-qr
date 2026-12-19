-- Review separately from IPQC. Requires 005 and 009. Pause old checkout writers during cutover.
begin;
alter table public.billing_payments
  add column entitlement_expires_at timestamptz,
  add column recovery_approved boolean not null default false;

-- Record only demonstrable historical grants. A different current plan is ambiguous.
update public.billing_payments b set entitlement_expires_at = u.plan_expires_at
from public.user_plans u
where b.user_id = u.user_id and b.razorpay_payment_id = u.razorpay_payment_id
  and b.razorpay_order_id = u.razorpay_order_id and b.plan = u.plan
  and u.plan_expires_at is not null;

-- Tag historical payments with no receipt for review, even after a later upgrade.
create table public.billing_pass_cutover (
  singleton boolean primary key default true check (singleton), cutoff timestamptz not null
);
alter table public.billing_pass_cutover enable row level security;
revoke all on public.billing_pass_cutover from public, anon, authenticated;
grant select on public.billing_pass_cutover to service_role;
insert into public.billing_pass_cutover (cutoff) values (now());

create function public.grant_captured_pass(
  p_user uuid, p_payment text, p_order text, p_plan text, p_amount integer,
  p_currency text, p_created bigint
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  receipt public.billing_payments%rowtype;
  current_pass public.user_plans%rowtype;
  expiry timestamptz;
  inserted boolean;
begin
  if p_currency is distinct from 'INR' or p_plan is null or p_plan not in ('pro','business')
    or p_amount is distinct from (case p_plan when 'pro' then 99900 else 299900 end)
    or p_created is null or p_created <= 0 then
    raise exception 'Invalid pass';
  end if;

  insert into public.user_plans (user_id) values (p_user) on conflict do nothing;
  select * into strict current_pass from public.user_plans where user_id = p_user for update;

  insert into public.billing_payments (razorpay_payment_id, razorpay_order_id, user_id, plan, amount_paise)
    values (p_payment, p_order, p_user, p_plan, p_amount)
    on conflict do nothing;
  inserted := found;
  select * into receipt from public.billing_payments where razorpay_payment_id = p_payment for update;
  if not found or receipt.user_id <> p_user or receipt.razorpay_order_id <> p_order
    or receipt.plan <> p_plan or receipt.amount_paise <> p_amount then
    return jsonb_build_object('status', 'review');
  end if;

  if receipt.entitlement_expires_at is not null then
    return jsonb_build_object('status', case
      when receipt.entitlement_expires_at <= now() then 'expired'
      when current_pass.razorpay_payment_id = p_payment and current_pass.razorpay_order_id = p_order
        and current_pass.plan = p_plan and current_pass.plan_expires_at = receipt.entitlement_expires_at
        then 'active'
      else 'review' end, 'expiresAt', receipt.entitlement_expires_at);
  end if;

  -- Older receipts may already have been consumed before the ledger existed.
  if (not inserted or to_timestamp(p_created) < (select cutoff from public.billing_pass_cutover where singleton)
    or not exists (select 1 from public.billing_pass_cutover where singleton))
    and not receipt.recovery_approved then
    return jsonb_build_object('status', 'review');
  end if;
  if current_pass.razorpay_payment_id = p_payment or current_pass.razorpay_order_id = p_order then
    return jsonb_build_object('status', 'review');
  end if;
  if current_pass.plan <> 'free' and (current_pass.plan_expires_at is null or current_pass.plan_expires_at > now())
    and not (current_pass.plan = 'pro' and p_plan = 'business') then
    return jsonb_build_object('status', 'review');
  end if;

  expiry := now() + interval '720 hours';
  update public.user_plans set plan = p_plan, razorpay_order_id = p_order,
    razorpay_payment_id = p_payment, plan_expires_at = expiry
    where user_id = p_user;
  if not found then raise exception 'Plan write failed'; end if;
  update public.billing_payments set entitlement_expires_at = expiry, recovery_approved = false
    where razorpay_payment_id = p_payment;
  if not found then raise exception 'Receipt write failed'; end if;
  return jsonb_build_object('status', 'applied', 'expiresAt', expiry);
end;
$$;

revoke all on function public.grant_captured_pass(uuid,text,text,text,integer,text,bigint)
  from public, anon, authenticated;
grant execute on function public.grant_captured_pass(uuid,text,text,text,integer,text,bigint)
  to service_role;
commit;
