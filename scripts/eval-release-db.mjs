// Node 24. Synthetic Supabase schema only, with an explicit release allowlist.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import test from "node:test";

const { PGlite } = createRequire(resolve(process.argv[2] ?? ".", "package.json"))("@electric-sql/pglite");
const migrations = [
  "001_init", "002_ai_sop_and_forms", "003_dashboard_rls", "004_storage_and_scans",
  "005_billing_and_limits", "006_equipment_status", "007_staff_pin_and_photo_hash",
  "008_agent_ops_api_webhooks", "009_security_hardening",
  "010_ipqc_moulding_inspection", "011_inspection_proofs", "012_captured_pass",
  "013_integration_safeguards",
];

test("integrated migration chain 001-013 on synthetic auth and storage", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create schema storage;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
      create function auth.role() returns text language sql as $$ select current_user::text $$;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(id uuid primary key, bucket_id text);
      alter table storage.objects enable row level security;
    `);
    for (const name of migrations) {
      // PGlite provides gen_random_uuid natively but does not bundle pgcrypto.
      const sql = readFileSync("supabase/migrations/" + name + ".sql","utf8")
        .replace('create extension if not exists "pgcrypto";', "");
      await db.exec(sql);
      console.log(name);
    }
    const { rows } = await db.query("select id,public from storage.buckets order by id");
    assert.deepEqual(rows, [{id:"inspection-photos",public:false},{id:"inspection-proofs-v2",public:false}]);
    const ownerRes = await db.query("insert into auth.users values (gen_random_uuid()) returning id");
    const ownerId = ownerRes.rows[0].id;
    assert.equal((await db.query("select count(*) from public.workspace_settings join public.user_plans on owner_id = user_id")).rows[0].count, 1);
    assert.equal((await db.query("select count(*) from pg_policies where schemaname='storage' and policyname like '%inspection-photos%'")).rows[0].count, 0);

    // Verify IPQC 010 columns + 011 proof trigger + 013 deletion fence coexist cleanly.
    const qrRes = await db.query(
      "insert into public.qr_codes (user_id, short_code, title, type) values ($1, 'ipqctst1', 'IMM-01', 'sop') returning id",
      [ownerId],
    );
    const qrId = qrRes.rows[0].id;
    const logRes = await db.query(
      `with ref as (select gen_random_uuid() id)
       insert into public.inspection_logs (
         id, qr_code_id, inspector_name, status, equipment_status,
         photo_hash, photo_url, report_no, batch_lot_no, disposition, ipqc_payload
       )
       select id, $1, 'Asha', 'issue', 'maintenance',
              repeat('b', 64), '/api/inspection-photo/' || id::text,
              'IPQC-20261219-ABCD', 'LOT-42', 'hold', '{"summary":{"inspected_pcs":20,"rejected_pcs":1,"accepted_pcs":19,"rejection_pct":5}}'::jsonb
       from ref
       returning id, is_duplicate_photo, disposition`,
      [qrId],
    );
    assert.equal(logRes.rows[0].is_duplicate_photo, false);
    assert.equal(logRes.rows[0].disposition, "hold");

    // Verify invalid IPQC disposition rejected by 010 check constraint.
    await assert.rejects(
      db.query(
        `insert into public.inspection_logs (qr_code_id, inspector_name, status, equipment_status, disposition)
         values ($1, 'Asha', 'pass', 'ok', 'invalid')`,
        [qrId],
      ),
      /disposition/i,
    );

    // Verify 013 deletion fence blocks both inspection_logs inserts and qr_codes writes.
    await db.query(
      "update public.workspace_settings set deletion_started_at = now() where owner_id = $1",
      [ownerId],
    );
    await assert.rejects(
      db.query(
        `insert into public.inspection_logs (qr_code_id, inspector_name, status, equipment_status)
         values ($1, 'Asha', 'pass', 'ok')`,
        [qrId],
      ),
      /Workspace deletion in progress/,
    );
    await assert.rejects(
      db.query(
        "insert into public.qr_codes (user_id, short_code, title, type) values ($1, 'ipqctst2', 'IMM-02', 'sop')",
        [ownerId],
      ),
      /Workspace deletion in progress/,
    );

    // Verify 013 billing verify rate limiter RPC enforces limit and is service_role only.
    assert.equal(
      (await db.query("select has_function_privilege('anon','public.check_billing_verify_rate_limit(uuid,integer,integer)','execute') as ok")).rows[0].ok,
      false,
    );
    assert.equal(
      (await db.query("select has_function_privilege('authenticated','public.check_billing_verify_rate_limit(uuid,integer,integer)','execute') as ok")).rows[0].ok,
      false,
    );
    assert.equal(
      (await db.query("select has_function_privilege('service_role','public.check_billing_verify_rate_limit(uuid,integer,integer)','execute') as ok")).rows[0].ok,
      true,
    );
    for (let i = 0; i < 10; i++) {
      const r = await db.query("select allowed from public.check_billing_verify_rate_limit($1, 10, 60)", [ownerId]);
      assert.equal(r.rows[0].allowed, true);
    }
    const over = await db.query("select allowed from public.check_billing_verify_rate_limit($1, 10, 60)", [ownerId]);
    assert.equal(over.rows[0].allowed, false);
    console.log("010+011+012+013 integration assertions passed");
  } finally {
    await db.close();
  }
});
