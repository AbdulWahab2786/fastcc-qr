// Node 24, with @electric-sql/pglite installed in a separate fixture directory.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
const { PGlite } = createRequire(resolve(process.argv[2] ?? ".", "package.json"))("@electric-sql/pglite");

test("011 synthetic roles, policy checks, workspace duplicate scope and staff revocation", async()=>{
  const db = new PGlite();
  const a="00000000-0000-4000-8000-000000000001", b="00000000-0000-4000-8000-000000000002";
  const staff="00000000-0000-4000-8000-000000000003";
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth; create schema storage;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql as $$ select '${a}'::uuid $$;
      create table public.workspace_settings(owner_id uuid primary key, require_staff_pin boolean default false, pin_version int default 1);
      create table public.staff_pins(id uuid, owner_id uuid,staff_name text,is_active boolean,pin_hash text);
      create table public.qr_codes(id uuid, user_id uuid, short_code text);
      create table public.sop_steps(qr_code_id uuid);
      create table public.inspection_logs(id uuid,qr_code_id uuid,verified_staff_id uuid,inspector_name text,photo_hash text,photo_url text,is_duplicate_photo boolean);
      create table public.webhook_deliveries(payload jsonb);
      create function public.get_qr_pin_requirement(uuid) returns boolean language sql as $$ select false $$;
      create table storage.buckets(id text,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
      create table storage.objects(id uuid);
      alter table public.qr_codes enable row level security;
      alter table public.sop_steps enable row level security;
      grant select on public.qr_codes,public.sop_steps to authenticated;
      grant insert on public.inspection_logs to anon;
    `);
    await db.exec(readFileSync("supabase/migrations/011_inspection_proofs.sql","utf8"));
    await db.exec(`
      insert into auth.users values ('${a}'), ('${b}');
      insert into public.qr_codes values ('${a}','${a}','a'), ('${b}','${b}','b');
      insert into public.sop_steps values ('${a}'), ('${b}');
      set role authenticated;
    `);
    assert.deepEqual((await db.query("select qr_code_id from public.sop_steps")).rows,[{qr_code_id:a}]);
    await db.exec("reset role");
    assert.equal((await db.query("select has_table_privilege('anon','public.inspection_logs','insert') as direct")).rows[0].direct,false);
    const submit=async(qr,pin=null,version=null)=>(await db.query(`
      with ref as (select gen_random_uuid() id)
      insert into public.inspection_logs(id,qr_code_id,verified_staff_id,verified_pin_version,inspector_name,photo_hash,photo_url)
      select id,$1,$2,$3,'Alex',repeat('a',64),'/api/inspection-photo/'||id::text from ref
      returning is_duplicate_photo`,[qr,pin,version])).rows[0].is_duplicate_photo;
    assert.equal(await submit(a),false);
    assert.equal(await submit(b),false);
    assert.equal(await submit(a),true);
    await db.exec(`
      update public.workspace_settings set require_staff_pin = true where owner_id='${a}';
      insert into public.staff_pins values ('${staff}','${a}','Alex',true,'synthetic');
    `);
    await assert.rejects(submit(a),/authorization changed/);
    assert.equal(await submit(a,staff,1),true);
    await db.exec("update public.staff_pins set pin_hash='rotated'");
    await assert.rejects(submit(a,staff,1),/authorization changed/);
    assert.equal(await submit(a,staff,2),true);
    await db.exec("delete from public.workspace_settings");
    await assert.rejects(submit(a),/no rows/);
  } finally { await db.close(); }
});
