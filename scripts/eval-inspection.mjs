// node --test scripts/eval-inspection.mjs (Node 24). Never contacts Supabase.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";


const mock = {
  jspdf: "export class jsPDF {}",
  "@/lib/billing/constants":"export const getAuditPdfMaxLogs=()=>10",
  "next/headers": "export const cookies = async () => ({get:()=>({value:globalThis.fixture.cookie}),getAll:()=>[]}); export const headers = async()=>new Headers()",
  "next/server": "export class NextResponse extends Response { static json(body,init){const res=Response.json(body,init);res.cookies={set:(name,value)=>{globalThis.fixture.cookie=value}};return res;} } export const after=()=>{}",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.fixture.db",
  "@/lib/supabase/server": "export const createClient=async()=>globalThis.fixture.db",
  "@/lib/supabase/env": "export const hasSupabaseEnv=()=>true",
  "@/lib/agent-ops/webhook-dispatcher": "export const dispatchPendingWebhookDeliveries=()=>{}",
};
registerHooks({resolve(name, context, next) {
  if (Object.hasOwn(mock,name)) return { shortCircuit:true, url:"data:text/javascript,"+encodeURIComponent(mock[name]) };
  if(name.startsWith("@/")) return { shortCircuit:true, url:pathToFileURL("src/"+name.slice(2)+".ts").href };
  return next(name, context);
}});
process.env.WORKER_SESSION_SECRET="offline-fixture-only";
const { GET:accountExport }=await import("../src/app/api/account/export/route.ts");
const { exportAuditReportCsv }=await import("../src/lib/audit-report-export.ts");
const { POST:verify }=await import("../src/app/api/worker/verify-pin/route.ts");
const { POST }=await import("../src/app/api/worker/submit-inspection/route.ts");
const { GET }=await import("../src/app/api/inspection-photo/[id]/route.ts");
const { DELETE }=await import("../src/app/api/account/route.ts");
const { DELETE: deleteSingleQr }=await import("../src/app/api/qr/[id]/route.ts");
const { workerRecord }=await import("../src/lib/inspection-access.ts");
const { buildUpdatedWorkerSessionCookie, hashStaffPin }=await import("../src/lib/worker-session.ts");
const { inspectionLink }=await import("../src/lib/inspection-link.ts");
const image=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRwoAAAAASUVORK5CYII=","base64");
const owner="shopA", qr="asset", user={ id:owner,email:"a@example.invalid" };
const staff={id:"staff",staff_name:"Alex",owner_id:owner,is_active:true};

function fixture(ownerId=owner, required=false) {
  const f=globalThis.fixture={
    tables:{
      qr_codes:[{id:qr,user_id:ownerId,short_code:"q123"}],
      staff_pins:[{...staff}],
      workspace_settings:[{owner_id:owner,require_staff_pin:required,pin_version:2}],
      inspection_logs:[],
    },
    files:new Map(),user,reads:0,deleted:false,fail:null,
  };
  f.db={
    auth:{
      getUser:async()=>({data:{user:f.user}}), signOut:async()=>{},
      admin:{deleteUser:async()=>{f.deleted=true;return {}}},
    },
    storage:{from(bucket){
      const prefix=bucket+"/";
      return {
        upload:async(path,bytes,{contentType})=>{
          if(f.fail==="upload")return {error:true};
          f.files.set(prefix+path,new Blob([bytes],{type:contentType}));
          return {data:{path}};
        },
        download:async(path)=>{f.reads++;return {data:f.files.get(prefix+path)}},
        list:async(dir,{offset,limit})=>{
          if(f.fail==="list")return {error:true};
          const names=new Map();
          for(const path of f.files.keys()){
            const p=prefix+dir+"/";
            if(!path.startsWith(p))continue;
            const [name,rest]=path.slice(p.length).split("/");
            names.set(name,{name,id:rest ? null : path});
          }
          return {data:[...names.values()].slice(offset,offset+limit)};
        },
        remove:async(paths)=>{
          if(f.fail==="remove")return {error:true};
          if(f.fail!=="stalled")for(const p of paths)f.files.delete(prefix+p);
          return {};
        },
      };
    }},
    from(table){
      let rows=f.tables[table]??[],del=false;
      return {
        range(a,b){rows=rows.slice(a,b+1);return this},
        select(){return this}, order(){return this}, limit(n){rows=rows.slice(0,n);return this},
        eq(k,v){rows=rows.filter(r=>r[k]===v);return this},
        in(k,v){rows=rows.filter(r=>v.includes(r[k]));return this},like(){return this},
        delete(){del=true;return this},update(){return this},
        insert(row){rows.push({...row,created_at:"2025-01-01",is_duplicate_photo:false});return this},
        maybeSingle(){return f.fail===table ? {error:true} : {data:rows[0]??null}},
        single(){return this.maybeSingle()},
        then(resolve){
          if(del)f.tables[table]=(f.tables[table]??[]).filter(r=>!rows.includes(r));
          resolve(f.fail===table ? {error:true} : {data:rows});
        },
      };
    },
  };
  return f;
}
function grant(workspace=owner,version=2){
  return buildUpdatedWorkerSessionCookie(undefined,workspace,{staffId:"staff",staffName:"cached",pinVersion:version});
}
function submit(extra={},photo=false){
  const form=new FormData();
  form.set("inspection",JSON.stringify({qrCodeId:qr,status:"pass",equipmentStatus:"ok",inspectorName:"Sam",...extra}));
  if(photo)form.set("photo",new File([image],"proof.png",{type:"image/png"}));
  return POST(new Request("http://localhost/",{method:"POST",body:form}));
}
function erase(){
  return DELETE(new Request("http://localhost/",{method:"DELETE",body:JSON.stringify({confirmEmail:user.email,confirmText:"DELETE"})}));
}
test("guest and explicit no-PIN inspections succeed",async()=>{
  for(const id of [null,owner]){
    const f=fixture(id);
    assert.equal((await submit()).status,200);
    assert.equal(f.tables.inspection_logs[0].inspector_name,"Sam");
  }
});
test("missing, failed and malformed policies stop uploads and inserts",async()=>{
  for(const setup of [f=>f.fail="workspace_settings", f=>f.tables.workspace_settings=[],f=>f.tables.workspace_settings[0].pin_version=null]){
    const f=fixture();setup(f);
    assert.equal((await submit({},true)).status,503);
    assert.equal(f.files.size+f.tables.inspection_logs.length,0);
  }
});
test("staff access requires active matching staff, workspace and version",async()=>{
  const f=fixture(owner,true);
  for(const cookie of [undefined,grant("shopB"),grant(owner,1)]){
    f.cookie=cookie;assert.equal((await submit()).status,401);
  }
  f.cookie=grant(); f.fail="staff_pins";
  assert.equal((await submit()).status,503);
  f.fail=null; f.tables.staff_pins[0].is_active=false;
  assert.equal((await submit()).status,401);
  f.tables.staff_pins[0].is_active=true;
  assert.equal((await submit()).status,200);
  assert.equal(f.tables.inspection_logs.length,1);
  assert.equal(f.tables.inspection_logs[0].inspector_name,"Alex");
});
test("photo is server fingerprinted and supervisor reads scoped to owner",async()=>{
  const f=fixture();
  assert.equal((await submit({photoHash:"unused"})).status,400);
  f.fail="upload";
  assert.equal((await submit({},true)).status,503);
  assert.equal(f.tables.inspection_logs.length,0);
  f.fail=null;
  assert.equal((await submit({},true)).status,200);
  const log=f.tables.inspection_logs[0];
  assert.equal(log.photo_hash,createHash("sha256").update(image).digest("hex"));
  const read=()=>GET(null,{params:Promise.resolve({id:log.id})});
  f.user={id:"shopB"};assert.equal((await read()).status,404);
  f.user=null;assert.equal((await read()).status,404);assert.equal(f.reads,0);
  f.user=user;const result=await read();assert.equal(result.status,200);
  assert.equal(result.headers.get("cache-control"),"private, no-store");
  assert.deepEqual(Buffer.from(await result.arrayBuffer()),image);
  log.photo_url="https://example.invalid/legacy";
  assert.equal(inspectionLink(log),null);assert.equal((await read()).status,404);
});
test("worker projection strips private fields and locked content",()=>{
  const qr={title:"SOP",user_id:"private",last_scanned_by:"private",config_json:{summary:"SOP",folder:"private",manager_whatsapp:"private"}};
  assert.doesNotMatch(JSON.stringify(workerRecord(qr,true)),/private|SOP/);
  assert.doesNotMatch(JSON.stringify(workerRecord(qr,false)),/private/);
  assert.equal(workerRecord(qr,false).config_json.summary,"SOP");
});
test("deletion fails closed, drains page zero on retry and preserves other shops",async()=>{
  for(const failure of ["list","remove","stalled"]){
    const f=fixture();await submit({},true);
    f.files.set("inspection-proofs-v2/shopB/qr/other",true);
    for(let i=0;i<205;i++)f.files.set("inspection-photos/q123/"+i+".jpg",true);
    f.fail=failure;assert.equal((await erase()).status,500);
    assert.equal(f.tables.qr_codes.length,1);assert.equal(f.deleted,false);
    f.fail=null;assert.equal((await erase()).status,200);assert.equal(f.deleted,true);
    assert.deepEqual([...f.files.keys()],["inspection-proofs-v2/shopB/qr/other"]);
  }
});

test("verified PIN issues a session for this QR owner and allows a signed inspection",async()=>{
  const f=fixture(owner,true);
  f.tables.staff_pins[0].pin_hash=hashStaffPin("3141");
  const request=()=>new Request("http://localhost/",{
    method:"POST",body:JSON.stringify({qrCodeId:qr,pin:"3141"}),
  });
  f.fail="workspace_settings";
  assert.equal((await verify(request())).status,500);
  assert.equal(f.cookie,undefined);
  f.fail=null;
  assert.equal((await verify(request())).status,200);
  assert.ok(f.cookie);
  assert.equal((await submit({},true)).status,200);
  assert.equal(f.tables.inspection_logs[0].verified_staff_id,staff.id);
  assert.equal(f.tables.inspection_logs[0].verified_pin_version,2);
});

test("account export scopes rows, CSV and JSON replace legacy URLs and omit proof hashes",async(t)=>{
  const f=fixture();
  const current=f.tables.qr_codes[0];
  current.title="Forklift";
  f.tables.qr_codes.push({id:"other",user_id:"shopB",title:"Foreign"});
  await submit({},true);
  const log=f.tables.inspection_logs[0];
  f.tables.inspection_logs.push(
    {...log,id:"legacy",photo_url:"https://example.invalid/legacy"},
    {...log,id:"unrelated",qr_code_id:"other",notes:"Foreign"},
  );
  const result=await accountExport();
  assert.equal(result.status,200);
  assert.equal(result.headers.get("cache-control"),"no-store");
  const json=await result.json();
  assert.deepEqual(json.inspection_logs.map(row=>row.photo_url),[log.photo_url,null]);
  assert.doesNotMatch(JSON.stringify(json),/Foreign|example.invalid\/legacy/);
  assert.ok(json.inspection_logs.every(row=>row.photo_hash===null));
  f.user=null;
  assert.equal((await accountExport()).status,401);

  let download;
  t.mock.method(URL,"createObjectURL",blob=>{download=blob;return "blob:fixture"});
  globalThis.document={createElement:()=>({click(){}}),body:{appendChild(){},removeChild(){}}};
  try {
    exportAuditReportCsv(current,f.tables.inspection_logs.slice(0,2));
    const csv=await download.text();
    assert.ok(csv.includes(log.photo_url));
    assert.ok(!csv.includes(log.photo_hash));
    assert.doesNotMatch(csv,/https:/);
  } finally { delete globalThis.document; }
});

test("guest QR rejects a proof file, still accepts inspection without a photo",async()=>{
  const f=fixture(null);
  const response=await submit({},true);
  assert.equal(response.status,422);
  assert.match((await response.json()).error,/Guest QRs cannot store photos/);
  assert.equal(f.files.size,0);
  assert.equal(f.tables.inspection_logs.length,0);
  assert.equal((await submit()).status,200);
});
test("uncertain confirmation returns the private proof reference for reconciliation",async()=>{
  const f=fixture();
  f.fail="inspection_logs";
  const response=await submit({},true);
  assert.equal(response.status,503);
  const {reference}=await response.json();
  assert.match(reference,/^[a-f0-9-]{36}$/);
  assert.ok(f.files.has("inspection-proofs-v2/shopA/asset/"+reference));
});
test("account export collects all pages and fails on unavailable plan data",async()=>{
  const f=fixture();
  for(let i=0;i<521;i++){
    const id="asset-"+i;
    f.tables.qr_codes.push({id,user_id:owner});
    f.tables.inspection_logs.push({id:"log-"+i,qr_code_id:id});
  }
  const response=await accountExport();
  assert.equal(response.status,200);
  const payload=await response.json();
  assert.equal(payload.qr_codes.length,522);
  assert.equal(new Set(payload.inspection_logs.map(log=>log.id)).size,521);
  f.fail="user_plans";
  assert.equal((await accountExport()).status,503);
});

test("workerRecord preserves IPQC config while stripping private fields",()=>{
  const qrRow={
    id:"00000000-0000-4000-8000-000000000099",
    short_code:"sc0099",
    title:"IMM-01",
    user_id:"private-owner",
    last_scanned_by:"private-worker",
    config_json:{
      qc_mode:"ipqc",
      production_paused:true,
      manager_whatsapp:"+919999999999",
      folder:"private-folder",
      ipqc_specs:{product_name_part_no:"Cap 28mm",std_weight_g:"12.5",master_sample_photo_url:"/api/qr/00000000-0000-4000-8000-000000000099/master-sample?v=11111111-1111-4111-8111-111111111111"},
    },
  };
  const projected=workerRecord(qrRow,false);
  assert.equal(projected.config_json.qc_mode,"ipqc");
  assert.equal(projected.config_json.production_paused,true);
  assert.equal(projected.config_json.ipqc_specs.product_name_part_no,"Cap 28mm");
  assert.doesNotMatch(JSON.stringify(projected),/private-|9999999999/);
  assert.doesNotMatch(JSON.stringify(workerRecord(qrRow,true)),/ipqc|Cap 28mm|private-/);
});

test("IPQC submission validates, sanitizes, and stores private proof through multipart form",async()=>{
  const f=fixture();
  const res=await submit({
    batch_lot_no:"LOT-2026-A",
    disposition:"hold",
    report_no:"IPQC-20261219-TEST",
    ipqc_payload:{
      production:{shift:"Shift B",sample_qty:20,operator_inspector:"Ramesh"},
      summary:{inspected_pcs:20,rejected_pcs:2},
      remarks:{observation_action_taken:"Flash on cav 2",held_qty:40},
    },
  },true);
  assert.equal(res.status,200);
  const body=await res.json();
  assert.equal(body.report_no,"IPQC-20261219-TEST");
  const log=f.tables.inspection_logs[0];
  assert.equal(log.disposition,"hold");
  assert.equal(log.equipment_status,"maintenance");
  assert.equal(log.status,"issue");
  assert.equal(log.batch_lot_no,"LOT-2026-A");
  assert.equal(log.ipqc_payload.summary.accepted_pcs,18);
  assert.equal(log.ipqc_payload.summary.rejection_pct,10);
  assert.ok(log.photo_url.startsWith("/api/inspection-photo/"));
});

test("deletion fence rejects concurrent submissions with 409 and single QR delete cleans private prefix",async()=>{
  const f=fixture();
  f.tables.workspace_settings[0].deletion_started_at="2026-12-19T12:00:00.000Z";
  assert.equal((await submit({},true)).status,409);
  assert.equal(f.files.size,0);
  assert.equal(f.tables.inspection_logs.length,0);

  // Single QR deletion requires valid UUID, drains only that QR's private prefix, keeps legacy & other shops.
  const qrUuid="00000000-0000-4000-8000-000000000055";
  f.tables.qr_codes=[{id:qrUuid,user_id:owner,short_code:"single1"}];
  f.files.set(`inspection-proofs-v2/${owner}/${qrUuid}/p1`,new Blob([image],{type:"image/png"}));
  f.files.set(`inspection-proofs-v2/shopB/${qrUuid}/p2`,new Blob([image],{type:"image/png"}));
  f.files.set("inspection-photos/single1/legacy.jpg",new Blob([image],{type:"image/jpeg"}));
  const delRes=await deleteSingleQr(new Request("http://localhost/",{method:"DELETE"}),{params:Promise.resolve({id:qrUuid})});
  assert.equal(delRes.status,200);
  assert.equal(f.tables.qr_codes.length,0);
  assert.equal(f.files.has(`inspection-proofs-v2/${owner}/${qrUuid}/p1`),false);
  assert.equal(f.files.has(`inspection-proofs-v2/shopB/${qrUuid}/p2`),true);
  assert.equal(f.files.has("inspection-photos/single1/legacy.jpg"),true);
});
