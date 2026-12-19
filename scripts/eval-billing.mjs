// Node 24, isolated in-memory PostgreSQL. No credentials or network.
import { createRequire, registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { createHmac } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";

const { PGlite } = createRequire(resolve(process.argv[2] || ".", "package.json"))("@electric-sql/pglite");
const db = new PGlite();
const user = "00000000-0000-4000-8000-000000000001";
const read = path => readFileSync(path,"utf8");
const migration = "012_captured_pass.sql";
const fixture = "supabase/migrations/" + migration;

await db.exec(`
  create schema auth;
  create role anon; create role authenticated; create role service_role bypassrls;
  create table auth.users (id uuid primary key);
  insert into auth.users values ('${user}');
  ${read("supabase/migrations/005_billing_and_limits.sql").split("drop trigger")[0]}
  ${read("supabase/migrations/009_security_hardening.sql").split("-- 3.")[1].split("-- 4.")[0].replace(/^.*\r?\n/, "")}
  grant select, insert, update on public.user_plans, public.billing_payments to service_role;
  insert into public.billing_payments values ('pay_old','order_old','${user}','pro',99900,now());
  ${read(fixture)}
  set role service_role;
`);

const args = ["p_user","p_payment","p_order","p_plan","p_amount","p_currency","p_created"];
let lostReply = false;
globalThis.billingFixture = {
  user,
  enforceRateLimit: false,
  async rpc(name, params) {
    if (name === "check_billing_verify_rate_limit") {
      if (globalThis.billingFixture.enforceRateLimit) {
        return { data: [{ allowed: false, remaining: 0, reset_at: new Date(Date.now() + 30000).toISOString() }] };
      }
      return { data: [{ allowed: true, remaining: 9, reset_at: new Date(Date.now() + 60000).toISOString() }] };
    }
    assert.equal(name, "grant_captured_pass");
    const result = await db.query("select public.grant_captured_pass($1,$2,$3,$4,$5,$6,$7) as grant_result", args.map(k => params[k]));
    if (lostReply) throw new Error("Interrupted after commit");
    return { data: result.rows[0].grant_result };
  },
};
const stubs = {
  "@/lib/supabase/env": "export const hasSupabaseEnv = () => true",
  "@/lib/supabase/server": "export const createClient = () => ({auth:{getUser:()=>({data:{user:{id:globalThis.billingFixture.user}}})}})",
  "@/lib/supabase/admin": "export const createAdminClient = () => globalThis.billingFixture",
  "@/lib/billing/razorpay": "export const getRazorpayEnv = () => ({keySecret:'fixture'}), buildRazorpayAuthHeader = () => 'mock'",
};
registerHooks({
  resolve(specifier, context, next) {
    if (Object.hasOwn(stubs,specifier)) return {shortCircuit:true,url:"data:text/javascript,"+encodeURIComponent(stubs[specifier])};
    if (specifier.startsWith("@/")) return next(pathToFileURL(resolve("src",specifier.slice(2)+".ts")).href, context);
    return next(specifier,context);
  }
});
const {POST,PUT} = await import("../src/app/api/billing/verify/route.ts");

const payment = {id:"pay_demo",order_id:"order_demo",status:"captured",captured:true,currency:"INR",amount:99900,amount_refunded:0,created_at:Math.ceil(Date.now()/1000)+5};
const order = {id:"order_demo",notes:{user_id:user,plan:"pro",app:"fastcc-qr"},amount:99900,currency:"INR",amount_paid:99900,amount_due:0,status:"paid"};
globalThis.fetch = async (url, options) => {
  assert.equal(options.method ?? "GET","GET");
  if (url === "https://api.razorpay.com/v1/payments/"+payment.id) return Response.json(payment);
  if (url === "https://api.razorpay.com/v1/orders/"+payment.order_id) return Response.json(order);
  throw new Error("Unexpected request");
};
function call(handler, extra={}) {
  const body = handler===PUT ? { razorpay_payment_id:payment.id } : {
    razorpay_payment_id:payment.id, razorpay_order_id:order.id, plan:"pro",
    razorpay_signature:createHmac("sha256","fixture").update(order.id+"|"+payment.id).digest("hex")
  };
  return handler(new Request("http://localhost/api/billing/verify",{method:handler===PUT?"PUT":"POST",body:JSON.stringify({...body,...extra})}));
}
const rows = async sql => (await db.query(sql)).rows;
const grants = () => rows("select * from public.billing_payments where entitlement_expires_at is not null");
await test("service-only grant and exact provider checks", async () => {
  for (const role of ["anon","authenticated"]) {
    const [r] = await rows(`select has_function_privilege('${role}', 'public.grant_captured_pass(uuid,text,text,text,integer,text,bigint)','execute') as allowed`);
    assert.equal(r.allowed,false);
  }
  assert.equal((await call(POST,{razorpay_signature:"bad"})).status,400);
  for (const [target,field,value] of [[order.notes,"user_id","other"],[order.notes,"plan","business"],[order,"currency","USD"],[payment,"amount",1],[payment,"currency","USD"],[payment,"captured",false],[payment,"amount_refunded",1],[payment,"order_id","order_other"]]) {
    const before = target[field];
    target[field]=value;
    assert.equal((await call(PUT)).status,409);
    target[field]=before;
  }
  assert.deepEqual(await grants(),[]);
});
await test("unresolved legacy receipt held without automatic grant",async()=>{
  payment.id="pay_old"; payment.order_id=order.id="order_old";
  assert.equal((await call(PUT)).status,409);
  assert.deepEqual(await grants(),[]);
  payment.id="pay_demo"; payment.order_id=order.id="order_demo";
});
await test("internal write rollback then lost response and repeat recovery grant exactly once",async()=>{
  await db.exec(`reset role;
    create function fail_write() returns trigger language plpgsql as $$begin raise exception 'synthetic interruption'; end;$$;
    create trigger interrupt before update on user_plans for each row execute function fail_write();
    set role service_role;`);
  assert.equal((await call(POST)).status,503);
  assert.deepEqual(await rows("select * from billing_payments where razorpay_payment_id='pay_demo'"),[]);
  await db.exec("reset role; drop trigger interrupt on user_plans; set role service_role;");
  lostReply = true;
  assert.equal((await call(PUT)).status,503);
  lostReply = false;
  const [original] = await grants();
  assert.ok(original);
  const [plan] = await rows("select * from public.user_plans");
  assert.equal(plan.plan,"pro");
  assert.equal(plan.razorpay_payment_id,"pay_demo");
  assert.deepEqual(plan.plan_expires_at,original.entitlement_expires_at);
  for (const handler of [POST,PUT,PUT]) {
    const result = await (await call(handler)).json();
    assert.equal(result.status,"active");
    assert.equal(Date.parse(result.planExpiresAt),plan.plan_expires_at.getTime());
  }
  assert.deepEqual(await grants(),[original]);
  assert.deepEqual(await rows("select * from public.user_plans"),[plan]);
});
await test("expired pass is never renewed by replay, approved legacy grant needs fresh provider evidence",async()=>{
  await db.exec("update billing_payments set entitlement_expires_at = now() - interval '1 hour' where razorpay_payment_id='pay_demo'; update user_plans set plan_expires_at = now() - interval '1 hour';");
  assert.equal((await call(PUT)).status,409);
  assert.equal((await rows("select count(*)::integer as n from user_plans where plan_expires_at>now()"))[0].n,0);
  payment.id="pay_old"; payment.order_id=order.id="order_old";
  await db.exec("update billing_payments set recovery_approved=true where razorpay_payment_id='pay_old';");
  payment.status="authorized";
  assert.equal((await call(PUT)).status,409);
  payment.status="captured";
  assert.equal((await (await call(PUT)).json()).status,"applied");
  assert.equal((await (await call(PUT)).json()).status,"active");
  assert.equal((await grants()).length,2);
});
await test("rate limited billing verify requests return 429 with Retry-After", async () => {
  globalThis.billingFixture.enforceRateLimit = true;
  try {
    const res = await call(PUT);
    assert.equal(res.status, 429);
    assert.ok(res.headers.get("Retry-After"));
  } finally {
    globalThis.billingFixture.enforceRateLimit = false;
  }
});
await db.close();
