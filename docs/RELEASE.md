# FastCC QR | Local review only

**Hold release.** This detached worktree starts at local main 24c1828b619c50c51c28b6356e5265dbb3961a5c, origin AbdulWahab2786/fastcc-qr. The checkout at E:\HK QR is excluded. During work, local main independently advanced to 2d37bcd (IPQC Sprint 1). This evidence applies only to the isolated base. No production, customer, dashboard or billing-provider data was accessed. No publish, push, merge or deployment.

## Task ledger

| Phase | Review material | Decision |
|---|---|---|
| 0 | Clean detached baseline and local evidence | 007, 008, 009 present in Git. Deployment revision and database state unknown. |
| 1 | [Inspection runbook](inspection.md) and 011 | Require positive workspace policy, active staff when configured, private owner photo reads, server fingerprints, confirmed cleanup and retriable deletion. No guest cloud photos. |
| 2 | [Billing runbook](billing.md) and 012 | Recover through Pricing using the same payment ID. Hold ambiguous legacy grants for reconciliation. |
| 3 | [Counsel handoff](legal/review.md), [Terms](legal/terms.md), [Privacy](legal/privacy.md), [worker notice](legal/worker.md), [DPA](legal/dpa.md), [checkout](legal/billing.md) | Draft only. Existing operator wording is unverified. Acceptance history remains proposed. Separate copy changes in phase 3. PricingClient copy is coupled to billing and worker notices to inspections. |
| 4 | How It Works and forklift pre-shift template | Two linked synthetic examples. No new public routes. Agent authentication and noindex retained. |
| 5 | Synthetic tests and independent review | Ownerless photos, incomplete exports and missing confirmation reference addressed after review. Final results and exact paths are in the evidence directory. |

## Local verification

Use Node 24 and a fresh checkout with no real credentials. On Windows use npm.cmd ci --offline --ignore-scripts --no-audit --no-fund with the populated dependency cache. For the external fixtures use npm.cmd install --prefix $pg --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.3.14 and the equivalent under $ui for playwright-core@1.56.1 with Chrome installed. Keep both outside the source tree. Evidence is in E:\FastCC-evidence-24c1828. See its commands.ps1.txt for the recorded sequence, changed-files.txt for the exact manifest and phase patches for review.

Baseline agent-ops passed 5/5. Before Next generated types, tsc reported missing LayoutProps. After generation tsc passed. Baseline lint failed CookieConsentBanner hydration and warned on dashboard navigation. Baseline build passed. Hydration now distinguishes the server snapshot from a browser with no choice. No tracker credentials were used. Browser tests use the isolated production build on loopback port 3011 and a fresh headless profile, with external requests blocked. Screenshots are under ui. The repository's Antigravity browser helper was unavailable. The test uses Playwright instead.

The migration-chain test loads only the explicit committed 001–009 plus 011 and 012. PGlite substitutes synthetic auth and storage tables and native UUID support for pgcrypto. Role and application fixtures cannot certify hosted behavior. Browser demo confirmation is local. Billing UI uses an isolated component with mocked checkout. The export test uses synthetic stable rows. Paginated export is not a transactional snapshot during concurrent changes.

## Approval gates

- [ ] Compare the deployed revision, active migrations, grants, bucket settings and secrets configuration against an authorised inventory. No live check was attempted. Reconcile missing workspace policies before cutover. Confirm staff verification, session revocation, signup, guest and no-PIN scans, camera, owner dashboard, exports and deletion with isolated hosted identities.
- [ ] Keep separately committed IPQC 010 out of this release. Do not run a blanket migration command. Manually reconcile WorkerScanClient, DashboardClient, StudioClient, CookieConsentBanner and src/types/database.ts with local work before combining branches. Recheck related QR schema and MCP consumers. Rerun all suites after integration.
- [ ] Follow inspection.md and billing.md under separate approvals. Review legacy ownership, object inventory, cache and webhook history, guest configuration, duplicate limitations, safe retries and orphan reconciliation. Serialize deletion against new writes and verify cleanup after requests drain before allowing self-service deletion. Do not restore public access on rollback.
- [ ] Validate payment reconciliation and parallel verification with test-mode provider evidence and independent database connections. Preserve the receipt ledger on rollback. Confirm restricted support, refunds, disputes and pass replacement policy.
- [ ] Verify operator and merchant identity, terms, processor contracts, retention, transfer details, worker language and consent withdrawal. Obtain founder and Indian technology counsel signoff. Test versioned acceptance and honour prior commitments before publication.
- [ ] Production analytics and Search Console are unknown. There are no measured AI referrals, citations or ranking results here. After approval, record Search Console page/query clicks, impressions and dates separately from manual AI observations with engine, date, exact prompt, cited URL and quotation. Start with the forklift workflow, guest submission and protected staff questions. Exclude private pages and customer content.
