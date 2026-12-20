-- FastCC QR: Product Library, Workspace Ops Memory & Product-Tagged Inspection Logs

-- 1. public.ipqc_products
create table if not exists public.ipqc_products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  part_no text,
  client_name text,
  specs_json jsonb not null default '{}'::jsonb,
  dimensions_json jsonb not null default '[]'::jsonb,
  fitment_json jsonb not null default '[]'::jsonb,
  master_sample_photo_url text,
  master_sample_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_ipqc_products_user_name
  on public.ipqc_products (user_id, name);

alter table public.ipqc_products enable row level security;

drop policy if exists "Owner select ipqc_products" on public.ipqc_products;
create policy "Owner select ipqc_products"
  on public.ipqc_products
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "Owner insert ipqc_products" on public.ipqc_products;
create policy "Owner insert ipqc_products"
  on public.ipqc_products
  for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Owner update ipqc_products" on public.ipqc_products;
create policy "Owner update ipqc_products"
  on public.ipqc_products
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Owner delete ipqc_products" on public.ipqc_products;
create policy "Owner delete ipqc_products"
  on public.ipqc_products
  for delete
  to authenticated
  using (user_id = auth.uid());

-- 2. public.workspace_ops_memory
create table if not exists public.workspace_ops_memory (
  user_id uuid primary key references auth.users(id) on delete cascade,
  company_name text,
  industry text,
  default_languages text[],
  manager_whatsapp text,
  default_report_mode text,
  preferences_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.workspace_ops_memory enable row level security;

drop policy if exists "Owner select workspace_ops_memory" on public.workspace_ops_memory;
create policy "Owner select workspace_ops_memory"
  on public.workspace_ops_memory
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "Owner insert workspace_ops_memory" on public.workspace_ops_memory;
create policy "Owner insert workspace_ops_memory"
  on public.workspace_ops_memory
  for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Owner update workspace_ops_memory" on public.workspace_ops_memory;
create policy "Owner update workspace_ops_memory"
  on public.workspace_ops_memory
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Owner delete workspace_ops_memory" on public.workspace_ops_memory;
create policy "Owner delete workspace_ops_memory"
  on public.workspace_ops_memory
  for delete
  to authenticated
  using (user_id = auth.uid());

-- 3. Safe SECURITY DEFINER read-only RPC for worker scan pages
create or replace function public.get_qr_product_library(p_short_code text)
returns table (
  id uuid,
  user_id uuid,
  name text,
  part_no text,
  client_name text,
  specs_json jsonb,
  dimensions_json jsonb,
  fitment_json jsonb,
  master_sample_photo_url text,
  master_sample_ref text,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    p.user_id,
    p.name,
    p.part_no,
    p.client_name,
    p.specs_json,
    p.dimensions_json,
    p.fitment_json,
    p.master_sample_photo_url,
    p.master_sample_ref,
    p.created_at,
    p.updated_at
  from public.qr_codes q
  join public.ipqc_products p
    on p.user_id = q.user_id
  where q.short_code = p_short_code
    and q.user_id is not null
    and (
      q.config_json->>'qc_mode' = 'ipqc'
      or q.config_json->'ipqc'->>'machine_mode' = 'true'
    )
  order by p.name asc, p.created_at desc;
$$;

revoke all on function public.get_qr_product_library(text) from public;
grant execute on function public.get_qr_product_library(text) to anon, authenticated;

-- 4. Additive product_name column & index on public.inspection_logs
alter table public.inspection_logs
  add column if not exists product_name text;

create index if not exists idx_inspection_logs_qr_product_name
  on public.inspection_logs (qr_code_id, product_name);
