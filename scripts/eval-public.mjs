import assert from "node:assert/strict";
import { get } from "node:http";
import test from "node:test";

const forklift = "/templates/forklift-pre-shift-safety-mechanical-check";
const how = "/how-it-works";
const origin = "https://qrfast.cc";
const port = Number(process.env.FASTCC_TEST_PORT || 3011);

function request(path, host = "127.0.0.1") {
  return new Promise((resolve, reject) => {
    get({ hostname: "127.0.0.1", port, path, headers: { host } }, res => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", chunk => { body += chunk; });
      res.on("end", () => resolve({ body, status: res.statusCode, headers: res.headers }));
    }).on("error", reject);
  });
}

async function page(path) {
  const { body, status } = await request(path);
  assert.equal(status, 200, path);
  return body.replace(/<script\b[^]*?<\/script>/gi, "").replace(/\s+/g, " ");
}

test("public entry points and walkthrough links", async () => {
  for (const path of ["/", "/templates", how, forklift, "/pricing", "/compare/sopx", "/compare/clappia"]) {
    const html = await page(path);
    const canonical = html.match(/rel="canonical" href="([^"]+)"/)?.[1];
    assert.ok(canonical, "missing canonical " + path);
    assert.equal(new URL(canonical).href, origin + path);
    assert.ok(!/fraud.proof|tamper.evident stamp|FSSAI\s*\/\s*ISO audit PDFs|GPS-verified proof|\$199[^<.]{0,30}enterprise/i.test(html), "unsupported wording " + path);
    if (path === how || path === forklift) {
      for (const term of ["Synthetic example", "Draft", "Review each item", "Publish and print", "Worker scan", "Supervisor result", "Horn silent"]) {
        assert.ok(html.includes(term), path + " missing " + term);
      }
      assert.ok(html.includes('href="' + (path === how ? forklift : how) + '"'));
    }
    if (["/", "/compare/sopx", "/pricing"].includes(path)) assert.ok(/Standard/i.test(html) && /annual/i.test(html) && html.includes("199"));
    if (path === "/compare/clappia") assert.ok(/Link Sharing/i.test(html) && /guest/i.test(html) && /browser/i.test(html));
  }
});

test("sitemap, search bots and private routes", async () => {
  const xml = await page("/sitemap.xml");
  const urls = Array.from(xml.matchAll(/<loc>(.*?)<\/loc>/g), match => match[1]);
  assert.equal(new Set(urls).size, urls.length);
  for (const path of [how, forklift, "/templates"]) assert.ok(urls.includes(origin + path));
  assert.ok(urls.every(url => url.startsWith(origin + "/") && !/^\/(agent|q|studio|dashboard|api)(\/|$)/.test(new URL(url).pathname)));
  const robots = await page("/robots.txt");
  assert.ok(robots.includes("OAI-SearchBot") && robots.includes("Sitemap: " + origin + "/sitemap.xml"));
  for (const path of ["/agent", "/q/", "/studio/", "/dashboard", "/api/"]) assert.ok(robots.includes("Disallow: " + path));
});

test("alternate hosts permanently redirect without following external links", async () => {
  for (const host of ["www.qrfast.cc", "fastcc-qr.vercel.app"]) {
    const res = await request(how, host);
    assert.equal(res.status, 308);
    assert.equal(res.headers.location, origin + how);
  }
});

test("machine-readable guides point to public examples and match the pricing and guest comparison", async () => {
  for (const path of ["/llms.txt", "/llms-full.txt"]) {
    const guide = await page(path);
    for (const value of [origin + how, origin + forklift, "SOPX Standard", "199/month billed annually", "Link Sharing", "guest", "browser"]) {
      assert.ok(guide.includes(value), path + " missing " + value);
    }
    assert.ok(!guide.includes(origin + "/agent"));
  }
});
