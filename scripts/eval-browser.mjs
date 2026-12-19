import {createRequire} from "node:module";
import assert from "node:assert/strict";
import {resolve} from "node:path";
const evidence=resolve(process.argv[2]);
const {chromium}=createRequire(resolve(evidence,"package.json"))("playwright-core");
const base="http://127.0.0.1:3011";
(async()=>{
 const browser=await chromium.launch({channel:"chrome",headless:true});
 const page=await browser.newPage({baseURL:base,serviceWorkers:"block"});
 page.setDefaultTimeout(9000);
 await page.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
 let doctor=false;
 const shot=name=>page.screenshot({path:evidence+"/"+name+".png",fullPage:true});
 try{
 for(const url of ["/","/templates"]){
 const res=await page.goto(url,{timeout:60000});
 assert.equal(res.status(),200);
 assert.match(await page.title(),/FastCC QR/i);
 console.log("doctor",url,await page.title());
 }
 doctor=true;
 await page.getByRole("button",{name:"Cookie Preferences",exact:true}).first().click();
 await page.getByRole("button",{name:"Reject Non-Essential"}).click();
 const choice=()=>page.evaluate(()=>localStorage.getItem("fastcc_cookie_consent"));
 assert.equal(await choice(),"essential");
 await page.reload();
 assert.equal(await choice(),"essential");
 console.log("essential persisted");
 await page.getByRole("button",{name:"Daily",exact:true}).first().click();
 await page.locator('input[type="search"],input[placeholder*="Search"]').first().fill("Forklift");
 const forklift="/templates/forklift-pre-shift-safety-mechanical-check";
 await shot("directory");
 await page.locator('a[href="'+forklift+'"]').first().click();
 await page.locator("#forklift-example").waitFor();
 await shot("detail");
 await page.locator('#forklift-example:visible a[href="/how-it-works"]').click();
 await page.waitForURL("**/how-it-works");
 await page.locator('#forklift-example:visible a[href="'+forklift+'"]').click();
 await page.waitForURL("**"+forklift);
 await page.locator('a[href*="seoTemplate="]:visible').first().click();
 await page.waitForURL("**/?seoTemplate=*");
 await page.locator('input[value*="Forklift"]').first().waitFor();
 await shot("workbench");
 console.log("walkthrough and template loaded");
 }catch(err){console.error(err);console.log(await page.locator("body").innerText().then(x=>x.slice(0,450)));process.exitCode=1;await shot("problem")}
 if(!doctor){await browser.close();return}
 try{
 await page.goto("/q/demo",{timeout:60000});
 const buttons=page.locator("button[aria-pressed]");
 await buttons.nth(1).click();
 assert.equal(await buttons.nth(1).getAttribute("aria-pressed"),"true");
 await buttons.first().click();
 const checks=page.locator("button[aria-pressed].min-h-12");
 assert.ok(await checks.count());
 for(const check of await checks.all())await check.click();
 await page.locator("#worker-name").fill("Test Inspector");
 await page.locator('[role="radio"]').first().click();
 await shot("worker-before");
 await page.locator('form button[type=submit]').last().click();
 await page.getByText("Test Inspector",{exact:true}).first().waitFor();
 await shot("worker-after");
 console.log("worker demo confirmation",await page.locator("body").innerText().then(x=>x.slice(0,320)));
 }catch(err){console.error(err);process.exitCode=1;await shot("worker-problem")}
 finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
