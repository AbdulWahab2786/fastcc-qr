// Isolated browser component test. No live SDK, account, HTTP server or external requests.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import ts from "typescript";
const {chromium} = createRequire(resolve(process.argv[2] || ".", "package.json"))("playwright-core");
const browser = await chromium.launch({channel:"chrome",headless:true});
try {
  const page = await browser.newPage({serviceWorkers:"block"});
  page.setDefaultTimeout(8000);
  await page.route("**/*",route=>route.abort());
  page.on("pageerror",err=>console.error(err.message));
  const modules = {};
  for(const [id,file] of Object.entries({
    react:"react/cjs/react.production.js",
    "react/jsx-runtime":"react/cjs/react-jsx-runtime.production.js",
    scheduler:"scheduler/cjs/scheduler.production.js",
    "react-dom":"react-dom/cjs/react-dom.production.js",
    "react-dom/client":"react-dom/cjs/react-dom-client.production.js",
  })) modules[id] = readFileSync("node_modules/"+file,"utf8");
  for(const [id,path] of Object.entries({
    "@/lib/billing/constants":"src/lib/billing/constants.ts",
    pricing:"src/components/PricingClient.tsx",
  })) modules[id] = ts.transpileModule(readFileSync(path,"utf8"),{fileName:path,compilerOptions:{
    module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,
  }}).outputText;

  await page.evaluate(modules=>{
    const cache = {
      "next/link":{default:"a"},
      "next/navigation":{useRouter:()=>({push:href=>{window.destination=href;},refresh:()=>{}})},
      "lucide-react":new Proxy({},{get:()=>()=>null}),
      "@/components/AnalyticsProvider":{trackEvent:()=>{}},
    };
    function require(id) {
      if(!(id in cache)) {
        cache[id]={};
        new Function("require","exports",modules[id])(require,cache[id]);
      }
      return cache[id];
    }
    window.calls=[];
    window.fetch = async (url,opts) => {
      window.calls.push([url,opts.method,JSON.parse(opts.body)]);
      if(url==="/api/billing/create-order") return Response.json({key:"fixture",orderId:"order_demo"});
      if(opts.method==="POST") return Response.json({error:"Verification pending."},{status:503});
      return Response.json({success:true,status:"active",plan:"pro"});
    };
    window.Razorpay=class {
      constructor(opts){ this.opts=opts; }
      on(){}
      open(){ this.opts.handler({razorpay_payment_id:"pay_demo",razorpay_order_id:this.opts.order_id,razorpay_signature:"fixture"}); }
    };
    const root=require("react-dom/client").createRoot(document.body);
    root.render(require("react").createElement(require("pricing").PricingClient,
      {isAuthenticated:true,currentPlan:"free",userEmail:"fixture@example.invalid"}));
  },modules);

  const upgrade = page.getByRole("button",{name:"Upgrade to Pro"});
  await upgrade.click();
  await page.getByRole("alert").waitFor();
  assert.equal(await upgrade.isDisabled(),true);
  assert.equal(await page.getByLabel("Razorpay payment ID").inputValue(),"pay_demo");
  await page.getByRole("button",{name:"Check and restore access"}).click();
  await page.waitForFunction(()=>window.destination==="/dashboard?upgraded=true");
  const calls=await page.evaluate(()=>window.calls);
  assert.deepEqual(calls.map(([url,method])=>[url,method]),[
    ["/api/billing/create-order","POST"],["/api/billing/verify","POST"],["/api/billing/verify","PUT"]
  ]);
  assert.deepEqual(calls[2][2],{razorpay_payment_id:"pay_demo"});
  console.log("PASS PricingClient in Chrome: one mock checkout, failed verification, same-ID recovery and dashboard navigation");
} finally { await browser.close(); }
